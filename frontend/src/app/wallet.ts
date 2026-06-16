import {
  createPublicClient,
  createWalletClient,
  custom,
  formatUnits,
  getAddress,
  http,
  parseEventLogs,
  type Address,
  type EIP1193Provider,
  type Hash
} from "viem";
import { useEffect, useState } from "react";
import { chain, contractConfig, escrowAbi, mockUsdcAbi, parseTokenAmount, tokenDecimals } from "./contracts";

declare global {
  interface Window {
    ethereum?: EIP1193Provider & {
      on?: (event: string, listener: (...args: unknown[]) => void) => void;
      removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
    };
  }
}

export type WalletState = {
  address?: Address;
  chainId?: number;
  isSepolia: boolean;
  hasProvider: boolean;
  isApiAuthenticated: boolean;
  isApiAuthenticating: boolean;
  error?: string;
  connect: () => Promise<void>;
  authenticateApi: () => Promise<void>;
  disconnect: () => Promise<void>;
  switchToSepolia: () => Promise<void>;
  refresh: () => Promise<void>;
};

export type TokenState = {
  symbol: string;
  balance: bigint;
  allowance: bigint;
};

export type AgreementView = {
  id: bigint;
  title: string;
  client: Address;
  freelancer: Address;
  arbiter: Address;
  amount: bigint;
  fundedAmount: bigint;
  feeRecipient: Address;
  feeBps: number;
  status: number;
  milestoneCount: bigint;
  paidGrossAmount: bigint;
  refundedAmount: bigint;
  createdAt: bigint;
  deadline: bigint;
  requirementsURI: string;
};

export type MilestoneView = {
  id: bigint;
  title: string;
  acceptanceCriteria: string;
  amount: bigint;
  dueDate: bigint;
  status: number;
  submissionURI: string;
  reasonURI: string;
  resolutionURI: string;
  paidGrossAmount: bigint;
  refundedAmount: bigint;
};

export type CreateAgreementInput = {
  title: string;
  freelancerAddress: string;
  arbiterAddress: string;
  amount: string;
  deadline: string;
  requirementsURI: string;
  milestones: Array<{
    title: string;
    acceptanceCriteria: string;
    amount: string;
    dueDate: string;
  }>;
};

export type CreateAgreementResult = {
  hash: Hash;
  agreementId: string;
};

export type SignedApiRequest = {
  method: string;
  path: string;
  bodyText?: string;
};

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as Address;

type ApiSession = {
  address: string;
  token: string;
  expiresAt: string;
};

const apiSessionStorageKey = "workbridge.apiSession.v1";
const pendingApiSessions = new Map<string, Promise<Record<string, string>>>();
let apiSessionVersion = 0;

export function useWallet(): WalletState {
  const [address, setAddress] = useState<Address>();
  const [chainId, setChainId] = useState<number>();
  const [error, setError] = useState<string>();
  const [isApiAuthenticated, setIsApiAuthenticated] = useState(false);
  const [isApiAuthenticating, setIsApiAuthenticating] = useState(false);
  const hasProvider = typeof window !== "undefined" && Boolean(window.ethereum);

  async function refresh() {
    if (!window.ethereum) return;
    const [accounts, rawChainId] = await Promise.all([
      window.ethereum.request({ method: "eth_accounts" }) as Promise<string[]>,
      window.ethereum.request({ method: "eth_chainId" }) as Promise<string>
    ]);
    const nextAddress = accounts[0] ? getAddress(accounts[0]) : undefined;
    setAddress(nextAddress);
    setChainId(Number.parseInt(rawChainId, 16));
    setIsApiAuthenticated(Boolean(nextAddress && readApiSession(nextAddress)));
  }

  async function authenticateApiFor(targetAddress: Address | undefined = address) {
    if (!targetAddress) throw new Error("Connect wallet first.");
    setIsApiAuthenticating(true);
    try {
      await createSessionApiHeaders(targetAddress);
      setIsApiAuthenticated(true);
    } finally {
      setIsApiAuthenticating(false);
    }
  }

  async function connect() {
    setError(undefined);
    if (!window.ethereum) {
      setError("MetaMask provider was not found.");
      return;
    }
    try {
      const accounts = (await window.ethereum.request({
        method: "wallet_requestPermissions",
        params: [{ eth_accounts: {} }]
      }).then(() => window.ethereum?.request({ method: "eth_accounts" }))) as string[] | undefined;
      const rawChainId = (await window.ethereum.request({ method: "eth_chainId" })) as string;
      const nextAddress = accounts?.[0] ? getAddress(accounts[0]) : undefined;
      setAddress(nextAddress);
      setChainId(Number.parseInt(rawChainId, 16));

      if (nextAddress) {
        await authenticateApiFor(nextAddress);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Wallet connection failed.");
      setIsApiAuthenticated(false);
    }
  }

  async function disconnect() {
    setError(undefined);
    clearApiSession();
    pendingApiSessions.clear();
    setIsApiAuthenticated(false);
    setAddress(undefined);
    if (window.ethereum) {
      try {
        await window.ethereum.request({
          method: "wallet_revokePermissions",
          params: [{ eth_accounts: {} }]
        });
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Wallet disconnect failed.");
      }
    }
  }

  async function switchToSepolia() {
    setError(undefined);
    if (!window.ethereum) return;
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: `0x${chain.id.toString(16)}` }]
      });
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Network switch failed.");
    }
  }

  useEffect(() => {
    void refresh();
    if (!window.ethereum?.on) return;

    const onAccountsChanged = (accounts: unknown) => {
      const next = Array.isArray(accounts) && typeof accounts[0] === "string" ? getAddress(accounts[0]) : undefined;
      if (!next || !readApiSession(next)) clearApiSession();
      setAddress(next);
      setIsApiAuthenticated(Boolean(next && readApiSession(next)));
    };
    const onChainChanged = (value: unknown) => {
      if (typeof value === "string") setChainId(Number.parseInt(value, 16));
    };
    window.ethereum.on("accountsChanged", onAccountsChanged);
    window.ethereum.on("chainChanged", onChainChanged);
    return () => {
      window.ethereum?.removeListener?.("accountsChanged", onAccountsChanged);
      window.ethereum?.removeListener?.("chainChanged", onChainChanged);
    };
  }, []);

  return {
    address,
    chainId,
    isSepolia: chainId === chain.id,
    hasProvider,
    isApiAuthenticated,
    isApiAuthenticating,
    error,
    connect,
    authenticateApi: () => authenticateApiFor(),
    disconnect,
    switchToSepolia,
    refresh
  };
}

export async function readTokenState(address: Address) {
  const { publicClient } = getClients();
  assertConfigured();
  const [symbol, balance, allowance] = await Promise.all([
    publicClient.readContract({
      address: contractConfig.mockUsdcAddress as Address,
      abi: mockUsdcAbi,
      functionName: "symbol"
    }),
    publicClient.readContract({
      address: contractConfig.mockUsdcAddress as Address,
      abi: mockUsdcAbi,
      functionName: "balanceOf",
      args: [address]
    }),
    publicClient.readContract({
      address: contractConfig.mockUsdcAddress as Address,
      abi: mockUsdcAbi,
      functionName: "allowance",
      args: [address, contractConfig.escrowAddress as Address]
    })
  ]);
  return { symbol, balance, allowance };
}

export async function mintMockUsdc(address: Address, amount: string): Promise<Hash> {
  const { walletClient } = getClients();
  assertConfigured();
  return walletClient.writeContract({
    account: address,
    address: contractConfig.mockUsdcAddress as Address,
    abi: mockUsdcAbi,
    functionName: "mint",
    args: [address, parseTokenAmount(amount)],
    chain
  });
}

export async function approveEscrow(address: Address, amount: string): Promise<Hash> {
  const { walletClient } = getClients();
  assertConfigured();
  return walletClient.writeContract({
    account: address,
    address: contractConfig.mockUsdcAddress as Address,
    abi: mockUsdcAbi,
    functionName: "approve",
    args: [contractConfig.escrowAddress as Address, parseTokenAmount(amount)],
    chain
  });
}

export async function createAgreement(address: Address, input: CreateAgreementInput): Promise<CreateAgreementResult> {
  const { publicClient, walletClient } = getClients();
  assertConfigured();

  const hash = await walletClient.writeContract({
    account: address,
    address: contractConfig.escrowAddress as Address,
    abi: escrowAbi,
    functionName: "createAgreement",
    args: [
      input.title.trim(),
      getAddress(input.freelancerAddress),
      input.arbiterAddress.trim() ? getAddress(input.arbiterAddress) : ZERO_ADDRESS,
      parseTokenAmount(input.amount),
      dateInputToUnix(input.deadline),
      input.requirementsURI.trim(),
      input.milestones.map((milestone) => ({
        title: milestone.title.trim(),
        acceptanceCriteria: milestone.acceptanceCriteria.trim(),
        amount: parseTokenAmount(milestone.amount),
        dueDate: dateInputToUnix(milestone.dueDate)
      }))
    ],
    chain
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  const [created] = parseEventLogs({
    abi: escrowAbi,
    eventName: "AgreementCreated",
    logs: receipt.logs
  });
  if (!created) throw new Error("AgreementCreated event was not found.");

  return {
    hash,
    agreementId: created.args.agreementId.toString()
  };
}

export async function readAgreement(agreementId: string): Promise<AgreementView> {
  const { publicClient } = getClients();
  assertConfigured();
  const raw = await publicClient
    .readContract({
      address: contractConfig.escrowAddress as Address,
      abi: escrowAbi,
      functionName: "getAgreement",
      args: [BigInt(agreementId)]
    })
    .catch((cause) => {
      if (cause instanceof Error && (cause.message.includes("0x9cc59cb9") || cause.message.includes("AgreementNotFound"))) {
        throw new Error("AGREEMENT_NOT_FOUND");
      }
      throw cause;
    });
  return {
    id: raw.id,
    title: raw.title,
    client: raw.client,
    freelancer: raw.freelancer,
    arbiter: raw.arbiter,
    amount: raw.amount,
    fundedAmount: raw.fundedAmount,
    feeRecipient: raw.feeRecipient,
    feeBps: raw.feeBps,
    status: raw.status,
    milestoneCount: raw.milestoneCount,
    paidGrossAmount: raw.paidGrossAmount,
    refundedAmount: raw.refundedAmount,
    createdAt: raw.createdAt,
    deadline: raw.deadline,
    requirementsURI: raw.requirementsURI
  };
}

export async function fundAgreement(address: Address, agreementId: string): Promise<Hash> {
  const { walletClient } = getClients();
  assertConfigured();
  return walletClient.writeContract({
    account: address,
    address: contractConfig.escrowAddress as Address,
    abi: escrowAbi,
    functionName: "fundAgreement",
    args: [BigInt(agreementId)],
    chain
  });
}

export async function readMilestones(agreementId: string, milestoneCount: bigint): Promise<MilestoneView[]> {
  const { publicClient } = getClients();
  assertConfigured();
  const count = Number(milestoneCount);
  const milestones = await Promise.all(
    Array.from({ length: count }, (_, index) =>
      publicClient.readContract({
        address: contractConfig.escrowAddress as Address,
        abi: escrowAbi,
        functionName: "getMilestone",
        args: [BigInt(agreementId), BigInt(index + 1)]
      })
    )
  );
  return milestones.map((raw) => ({
    id: raw.id,
    title: raw.title,
    acceptanceCriteria: raw.acceptanceCriteria,
    amount: raw.amount,
    dueDate: raw.dueDate,
    status: raw.status,
    submissionURI: raw.submissionURI,
    reasonURI: raw.reasonURI,
    resolutionURI: raw.resolutionURI,
    paidGrossAmount: raw.paidGrossAmount,
    refundedAmount: raw.refundedAmount
  }));
}

export async function submitMilestone(
  address: Address,
  agreementId: string,
  milestoneId: bigint,
  submissionURI: string
): Promise<Hash> {
  const { walletClient } = getClients();
  assertConfigured();
  return walletClient.writeContract({
    account: address,
    address: contractConfig.escrowAddress as Address,
    abi: escrowAbi,
    functionName: "submitMilestone",
    args: [BigInt(agreementId), milestoneId, submissionURI],
    chain
  });
}

export async function approveMilestone(address: Address, agreementId: string, milestoneId: bigint): Promise<Hash> {
  const { walletClient } = getClients();
  assertConfigured();
  return walletClient.writeContract({
    account: address,
    address: contractConfig.escrowAddress as Address,
    abi: escrowAbi,
    functionName: "approveMilestone",
    args: [BigInt(agreementId), milestoneId],
    chain
  });
}

export async function requestMilestoneRevision(
  address: Address,
  agreementId: string,
  milestoneId: bigint,
  reasonURI: string
): Promise<Hash> {
  const { walletClient } = getClients();
  assertConfigured();
  return walletClient.writeContract({
    account: address,
    address: contractConfig.escrowAddress as Address,
    abi: escrowAbi,
    functionName: "requestMilestoneRevision",
    args: [BigInt(agreementId), milestoneId, reasonURI],
    chain
  });
}

export async function raiseMilestoneDispute(
  address: Address,
  agreementId: string,
  milestoneId: bigint,
  reasonURI: string
): Promise<Hash> {
  const { walletClient } = getClients();
  assertConfigured();
  return walletClient.writeContract({
    account: address,
    address: contractConfig.escrowAddress as Address,
    abi: escrowAbi,
    functionName: "raiseMilestoneDispute",
    args: [BigInt(agreementId), milestoneId, reasonURI],
    chain
  });
}

export async function resolveMilestoneDispute(
  address: Address,
  agreementId: string,
  milestoneId: bigint,
  freelancerAmount: string,
  clientRefundAmount: string,
  resolutionURI: string
): Promise<Hash> {
  const { walletClient } = getClients();
  assertConfigured();
  return walletClient.writeContract({
    account: address,
    address: contractConfig.escrowAddress as Address,
    abi: escrowAbi,
    functionName: "resolveMilestoneDispute",
    args: [BigInt(agreementId), milestoneId, parseTokenAmount(freelancerAmount), parseTokenAmount(clientRefundAmount), resolutionURI],
    chain
  });
}

export async function claimOverdueMilestoneRefund(address: Address, agreementId: string, milestoneId: bigint): Promise<Hash> {
  const { walletClient } = getClients();
  assertConfigured();
  return walletClient.writeContract({
    account: address,
    address: contractConfig.escrowAddress as Address,
    abi: escrowAbi,
    functionName: "claimOverdueMilestoneRefund",
    args: [BigInt(agreementId), milestoneId],
    chain
  });
}

export async function createSignedApiHeaders(address: Address, request: SignedApiRequest): Promise<Record<string, string>> {
  if (!window.ethereum) throw new Error("MetaMask provider was not found.");

  const method = request.method.toUpperCase();
  const path = request.path.split("?")[0] || "/";
  const bodyText = request.bodyText || "";
  const timestamp = Date.now().toString();
  const nonce = crypto.randomUUID();
  const bodySha256 = await sha256Hex(bodyText);
  const normalizedAddress = address.toLowerCase();
  const message = [
    "WorkBridge API request",
    `Address: ${normalizedAddress}`,
    `Method: ${method}`,
    `Path: ${path}`,
    `Timestamp: ${timestamp}`,
    `Nonce: ${nonce}`,
    `Body-SHA256: ${bodySha256}`
  ].join("\n");

  const signature = (await (window.ethereum.request as (args: { method: string; params?: unknown[] }) => Promise<unknown>)({
    method: "personal_sign",
    params: [message, address]
  })) as string;

  return {
    "x-workbridge-address": normalizedAddress,
    "x-workbridge-signature": signature,
    "x-workbridge-nonce": nonce,
    "x-workbridge-timestamp": timestamp,
    "x-workbridge-body-sha256": bodySha256
  };
}

export async function createSessionApiHeaders(address: Address): Promise<Record<string, string>> {
  const cached = readApiSession(address);
  if (cached) return sessionHeaders(cached.token);

  const sessionAddress = address.toLowerCase();
  const sessionVersion = apiSessionVersion;
  const pending = pendingApiSessions.get(sessionAddress);
  if (pending) return pending;

  const requestSession = (async () => {
    const bodyText = "{}";
    const signedHeaders = await createSignedApiHeaders(address, { method: "POST", path: "/api/auth/session", bodyText });
    const response = await fetch("/api/auth/session", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...signedHeaders
      },
      body: bodyText
    });
    const body = (await response.json().catch(() => undefined)) as Partial<ApiSession> | { error?: { message?: string } } | undefined;
    if (!response.ok) {
      const message = body && "error" in body && body.error?.message ? body.error.message : "Session request failed.";
      throw new Error(message);
    }
    if (!body || !("token" in body) || !body.token || !("expiresAt" in body) || !body.expiresAt) {
      throw new Error("Session response was invalid.");
    }

    const next: ApiSession = {
      address: sessionAddress,
      token: body.token,
      expiresAt: body.expiresAt
    };
    if (sessionVersion !== apiSessionVersion) {
      throw new Error("Session request was cancelled.");
    }
    writeApiSession(next);
    return sessionHeaders(next.token);
  })().finally(() => {
    pendingApiSessions.delete(sessionAddress);
  });

  pendingApiSessions.set(sessionAddress, requestSession);
  return requestSession;
}

export function clearApiSession() {
  apiSessionVersion += 1;
  localStorage.removeItem(apiSessionStorageKey);
}

function readApiSession(address: Address) {
  try {
    const raw = localStorage.getItem(apiSessionStorageKey);
    if (!raw) return undefined;
    const session = JSON.parse(raw) as ApiSession;
    const expiresAt = Date.parse(session.expiresAt);
    if (session.address !== address.toLowerCase() || !session.token || !Number.isFinite(expiresAt) || expiresAt - Date.now() < 60_000) {
      return undefined;
    }
    return session;
  } catch {
    return undefined;
  }
}

function writeApiSession(session: ApiSession) {
  localStorage.setItem(apiSessionStorageKey, JSON.stringify(session));
}

function sessionHeaders(token: string) {
  return {
    "x-workbridge-session": token
  };
}

export function formatToken(value: bigint | undefined) {
  if (value === undefined) return "-";
  return formatUnits(value, tokenDecimals);
}

export function isContractConfigured() {
  return Boolean(contractConfig.mockUsdcAddress && contractConfig.escrowAddress);
}

function assertConfigured() {
  if (!isContractConfigured()) {
    throw new Error("Contract addresses are not configured.");
  }
}

function dateInputToUnix(value: string) {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) throw new Error("Invalid date.");
  return BigInt(Math.floor(timestamp / 1000));
}

function getClients() {
  if (!window.ethereum) throw new Error("MetaMask provider was not found.");
  return {
    publicClient: getPublicClient(),
    walletClient: createWalletClient({ chain, transport: custom(window.ethereum) })
  };
}

function getPublicClient() {
  return createPublicClient({ chain, transport: http(chain.rpcUrls.default.http[0]) });
}

async function sha256Hex(value: string) {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
