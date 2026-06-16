import { normalizeAddress, requireAuth } from "../../_shared/auth";
import { type AgreementLinkRow, type Env, type PostRow, type ThreadRow, mapAgreementLink } from "../../_shared/db";
import { handleError, json, readJsonText, RequestError } from "../../_shared/http";
import { requiredString } from "../../_shared/validation";
import { createPublicClient, getAddress, http, parseEventLogs, type Address, type Hash } from "viem";
import { sepolia } from "viem/chains";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const DEFAULT_CHAIN_ID = sepolia.id;

const agreementVerificationAbi = [
  {
    type: "event",
    name: "AgreementCreated",
    inputs: [
      { name: "agreementId", type: "uint256", indexed: true },
      { name: "client", type: "address", indexed: true },
      { name: "freelancer", type: "address", indexed: true },
      { name: "arbiter", type: "address", indexed: false },
      { name: "amount", type: "uint256", indexed: false },
      { name: "milestoneCount", type: "uint256", indexed: false },
      { name: "feeRecipient", type: "address", indexed: false },
      { name: "feeBps", type: "uint16", indexed: false },
      { name: "title", type: "string", indexed: false }
    ]
  },
  {
    type: "function",
    name: "getAgreement",
    stateMutability: "view",
    inputs: [{ name: "agreementId", type: "uint256" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "id", type: "uint256" },
          { name: "title", type: "string" },
          { name: "client", type: "address" },
          { name: "freelancer", type: "address" },
          { name: "arbiter", type: "address" },
          { name: "amount", type: "uint256" },
          { name: "fundedAmount", type: "uint256" },
          { name: "feeRecipient", type: "address" },
          { name: "feeBps", type: "uint16" },
          { name: "status", type: "uint8" },
          { name: "milestoneCount", type: "uint256" },
          { name: "paidGrossAmount", type: "uint256" },
          { name: "refundedAmount", type: "uint256" },
          { name: "createdAt", type: "uint64" },
          { name: "deadline", type: "uint64" },
          { name: "requirementsURI", type: "string" }
        ]
      }
    ]
  }
] as const;

type CreateAgreementLinkBody = {
  agreementId: string;
  postId: string;
  threadId: string;
  arbiterAddress: string;
  chainId: number;
  escrowAddress: string;
  createdTxHash: string;
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const bodyText = await readJsonText(request);
    const auth = await requireAuth(request, env, bodyText);
    const body = JSON.parse(bodyText) as CreateAgreementLinkBody;
    const input = validateCreateAgreementLink(body);

    const post = await env.DB.prepare("SELECT * FROM contract_posts WHERE id = ?").bind(input.postId).first<PostRow>();
    if (!post || !["open", "in_discussion"].includes(post.status) || post.converted_agreement_id) {
      throw new RequestError(404, "NOT_FOUND", "Contract post was not found.");
    }
    if (normalizeAddress(post.poster_address) !== auth.address) {
      throw new RequestError(403, "FORBIDDEN", "Only the original poster can link this Agreement.");
    }

    const thread = await env.DB.prepare("SELECT * FROM chat_threads WHERE id = ?").bind(input.threadId).first<ThreadRow>();
    if (!thread || thread.post_id !== input.postId) {
      throw new RequestError(404, "NOT_FOUND", "Chat thread was not found for this post.");
    }
    if (normalizeAddress(thread.poster_address) !== auth.address) {
      throw new RequestError(403, "FORBIDDEN", "Only the thread poster can link this Agreement.");
    }

    const freelancerAddress = normalizeAddress(thread.freelancer_address);
    if (!freelancerAddress) {
      throw new RequestError(400, "BAD_REQUEST", "Thread freelancer address is invalid.");
    }
    if (input.arbiterAddress !== ZERO_ADDRESS && (input.arbiterAddress === auth.address || input.arbiterAddress === freelancerAddress)) {
      throw new RequestError(400, "BAD_REQUEST", "Arbiter must be different from client and freelancer.");
    }

    await verifyAgreementOnChain(env, input, {
      clientAddress: auth.address,
      freelancerAddress
    });

    const now = new Date().toISOString();
    const statements = [
      env.DB.prepare(
        `
        INSERT INTO agreement_links (
          agreement_id, post_id, thread_id, client_address, freelancer_address, arbiter_address,
          chain_id, escrow_address, created_tx_hash, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      ).bind(
        input.agreementId,
        input.postId,
        input.threadId,
        auth.address,
        freelancerAddress,
        input.arbiterAddress,
        input.chainId,
        input.escrowAddress,
        input.createdTxHash,
        now
      ),
      env.DB.prepare(
        `
        UPDATE contract_posts
        SET status = 'converted', selected_thread_id = ?, converted_agreement_id = ?, updated_at = ?
        WHERE id = ? AND poster_address = ?
      `
      ).bind(input.threadId, input.agreementId, now, input.postId, auth.address),
      env.DB.prepare("UPDATE chat_threads SET converted_agreement_id = ? WHERE id = ?")
        .bind(input.agreementId, input.threadId)
    ];

    await env.DB.batch(statements);

    const row = await env.DB.prepare("SELECT * FROM agreement_links WHERE agreement_id = ?")
      .bind(input.agreementId)
      .first<AgreementLinkRow>();
    if (!row) throw new RequestError(500, "INTERNAL_ERROR", "Agreement link was not saved.");
    return json({ agreementLink: mapAgreementLink(row) }, { status: 201 });
  } catch (cause) {
    return handleError(cause);
  }
};

function validateCreateAgreementLink(body: CreateAgreementLinkBody) {
  const agreementId = requiredString(body.agreementId, "agreementId");
  const postId = requiredString(body.postId, "postId");
  const threadId = requiredString(body.threadId, "threadId");
  const arbiterAddress = normalizeAddress(body.arbiterAddress);
  const escrowAddress = normalizeAddress(body.escrowAddress);
  const chainId = Number(body.chainId);
  const createdTxHash = requiredString(body.createdTxHash, "createdTxHash");

  if (!arbiterAddress) {
    throw new RequestError(400, "BAD_REQUEST", "arbiterAddress must be a valid wallet address.");
  }
  if (!escrowAddress) {
    throw new RequestError(400, "BAD_REQUEST", "escrowAddress must be a valid wallet address.");
  }
  if (!Number.isInteger(chainId) || chainId <= 0) {
    throw new RequestError(400, "BAD_REQUEST", "chainId must be a positive integer.");
  }
  if (!/^0x[a-fA-F0-9]{64}$/.test(createdTxHash)) {
    throw new RequestError(400, "BAD_REQUEST", "createdTxHash must be a transaction hash.");
  }

  return {
    agreementId,
    postId,
    threadId,
    arbiterAddress,
    chainId,
    escrowAddress,
    createdTxHash: createdTxHash.toLowerCase()
  };
}

async function verifyAgreementOnChain(
  env: Env,
  input: ReturnType<typeof validateCreateAgreementLink>,
  expected: { clientAddress: string; freelancerAddress: string }
) {
  const configuredChainId = Number(env.CHAIN_ID || DEFAULT_CHAIN_ID);
  if (!Number.isInteger(configuredChainId) || configuredChainId !== DEFAULT_CHAIN_ID) {
    throw new RequestError(500, "INTERNAL_ERROR", "Server chain configuration is invalid.");
  }
  if (input.chainId !== configuredChainId) {
    throw new RequestError(400, "BAD_REQUEST", "Agreement chain does not match the configured network.");
  }

  const configuredEscrowAddress = normalizeAddress(env.ESCROW_ADDRESS);
  if (!configuredEscrowAddress) {
    throw new RequestError(500, "INTERNAL_ERROR", "Server escrow configuration is missing.");
  }
  if (input.escrowAddress !== configuredEscrowAddress) {
    throw new RequestError(400, "BAD_REQUEST", "Agreement escrow address does not match the configured contract.");
  }

  const rpcUrl = env.SEPOLIA_RPC_URL?.trim();
  if (!rpcUrl) {
    throw new RequestError(500, "INTERNAL_ERROR", "Sepolia RPC configuration is missing.");
  }

  const agreementId = parseAgreementId(input.agreementId);
  const escrowAddress = getAddress(configuredEscrowAddress) as Address;
  const clientAddress = getAddress(expected.clientAddress);
  const freelancerAddress = getAddress(expected.freelancerAddress);
  const arbiterAddress = getAddress(input.arbiterAddress);
  const createdTxHash = input.createdTxHash as Hash;
  const publicClient = createPublicClient({
    chain: sepolia,
    transport: http(rpcUrl)
  });

  const receipt = await publicClient.getTransactionReceipt({ hash: createdTxHash }).catch(() => {
    throw new RequestError(400, "BAD_REQUEST", "Agreement creation transaction was not found.");
  });
  if (receipt.status !== "success") {
    throw new RequestError(400, "BAD_REQUEST", "Agreement creation transaction did not succeed.");
  }
  if (normalizeAddress(receipt.to) !== configuredEscrowAddress) {
    throw new RequestError(400, "BAD_REQUEST", "Agreement creation transaction was not sent to the configured escrow.");
  }

  const [createdEvent] = parseEventLogs({
    abi: agreementVerificationAbi,
    eventName: "AgreementCreated",
    logs: receipt.logs.filter((log) => normalizeAddress(log.address) === configuredEscrowAddress)
  }).filter((event) => event.args.agreementId === agreementId);

  if (!createdEvent) {
    throw new RequestError(400, "BAD_REQUEST", "AgreementCreated event was not found for this Agreement.");
  }
  if (
    normalizeAddress(createdEvent.args.client) !== normalizeAddress(clientAddress) ||
    normalizeAddress(createdEvent.args.freelancer) !== normalizeAddress(freelancerAddress) ||
    normalizeAddress(createdEvent.args.arbiter) !== normalizeAddress(arbiterAddress)
  ) {
    throw new RequestError(400, "BAD_REQUEST", "AgreementCreated event roles do not match this post and thread.");
  }

  const agreement = await publicClient.readContract({
    address: escrowAddress,
    abi: agreementVerificationAbi,
    functionName: "getAgreement",
    args: [agreementId]
  }).catch(() => {
    throw new RequestError(400, "BAD_REQUEST", "Agreement was not found on the configured escrow.");
  });

  if (
    agreement.id !== agreementId ||
    normalizeAddress(agreement.client) !== normalizeAddress(clientAddress) ||
    normalizeAddress(agreement.freelancer) !== normalizeAddress(freelancerAddress) ||
    normalizeAddress(agreement.arbiter) !== normalizeAddress(arbiterAddress)
  ) {
    throw new RequestError(400, "BAD_REQUEST", "On-chain Agreement roles do not match this post and thread.");
  }
}

function parseAgreementId(value: string) {
  if (!/^[1-9][0-9]*$/.test(value)) {
    throw new RequestError(400, "BAD_REQUEST", "agreementId must be a positive integer.");
  }
  return BigInt(value);
}
