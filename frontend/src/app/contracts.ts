import { getAddress, parseUnits, type Address } from "viem";
import { sepolia } from "viem/chains";

export const chain = sepolia;
export const tokenDecimals = 6;
export const defaultMintAmount = "1000";

export const contractConfig = {
  chainId: Number(import.meta.env.VITE_CHAIN_ID || sepolia.id),
  mockUsdcAddress: normalizeOptionalAddress(import.meta.env.VITE_MOCK_USDC_ADDRESS),
  escrowAddress: normalizeOptionalAddress(import.meta.env.VITE_ESCROW_ADDRESS),
  explorerBaseUrl: import.meta.env.VITE_EXPLORER_BASE_URL || "https://sepolia.etherscan.io"
};

export const mockUsdcAbi = [
  {
    type: "function",
    name: "symbol",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "string" }]
  },
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }]
  },
  {
    type: "function",
    name: "allowance",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" }
    ],
    outputs: [{ name: "", type: "uint256" }]
  },
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" }
    ],
    outputs: [{ name: "", type: "bool" }]
  },
  {
    type: "function",
    name: "mint",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" }
    ],
    outputs: []
  }
] as const;

export const escrowAbi = [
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
    name: "createAgreement",
    stateMutability: "nonpayable",
    inputs: [
      { name: "title", type: "string" },
      { name: "freelancer", type: "address" },
      { name: "arbiter", type: "address" },
      { name: "amount", type: "uint256" },
      { name: "deadline", type: "uint64" },
      { name: "requirementsURI", type: "string" },
      {
        name: "milestoneInputs",
        type: "tuple[]",
        components: [
          { name: "title", type: "string" },
          { name: "acceptanceCriteria", type: "string" },
          { name: "amount", type: "uint256" },
          { name: "dueDate", type: "uint64" }
        ]
      }
    ],
    outputs: [{ name: "agreementId", type: "uint256" }]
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
  },
  {
    type: "function",
    name: "fundAgreement",
    stateMutability: "nonpayable",
    inputs: [{ name: "agreementId", type: "uint256" }],
    outputs: []
  },
  {
    type: "function",
    name: "getMilestone",
    stateMutability: "view",
    inputs: [
      { name: "agreementId", type: "uint256" },
      { name: "milestoneId", type: "uint256" }
    ],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "id", type: "uint256" },
          { name: "title", type: "string" },
          { name: "acceptanceCriteria", type: "string" },
          { name: "amount", type: "uint256" },
          { name: "dueDate", type: "uint64" },
          { name: "status", type: "uint8" },
          { name: "submissionURI", type: "string" },
          { name: "reasonURI", type: "string" },
          { name: "resolutionURI", type: "string" },
          { name: "paidGrossAmount", type: "uint256" },
          { name: "refundedAmount", type: "uint256" }
        ]
      }
    ]
  },
  {
    type: "function",
    name: "submitMilestone",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agreementId", type: "uint256" },
      { name: "milestoneId", type: "uint256" },
      { name: "submissionURI", type: "string" }
    ],
    outputs: []
  },
  {
    type: "function",
    name: "approveMilestone",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agreementId", type: "uint256" },
      { name: "milestoneId", type: "uint256" }
    ],
    outputs: []
  },
  {
    type: "function",
    name: "requestMilestoneRevision",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agreementId", type: "uint256" },
      { name: "milestoneId", type: "uint256" },
      { name: "reasonURI", type: "string" }
    ],
    outputs: []
  },
  {
    type: "function",
    name: "raiseMilestoneDispute",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agreementId", type: "uint256" },
      { name: "milestoneId", type: "uint256" },
      { name: "reasonURI", type: "string" }
    ],
    outputs: []
  },
  {
    type: "function",
    name: "resolveMilestoneDispute",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agreementId", type: "uint256" },
      { name: "milestoneId", type: "uint256" },
      { name: "freelancerAmount", type: "uint256" },
      { name: "clientRefundAmount", type: "uint256" },
      { name: "resolutionURI", type: "string" }
    ],
    outputs: []
  },
  {
    type: "function",
    name: "claimOverdueMilestoneRefund",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agreementId", type: "uint256" },
      { name: "milestoneId", type: "uint256" }
    ],
    outputs: []
  }
] as const;

export function parseTokenAmount(value: string) {
  return parseUnits(value || "0", tokenDecimals);
}

export function explorerTxUrl(hash: string) {
  return `${contractConfig.explorerBaseUrl.replace(/\/$/, "")}/tx/${hash}`;
}

function normalizeOptionalAddress(value: string | undefined): Address | undefined {
  if (!value) return undefined;
  try {
    return getAddress(value);
  } catch {
    return undefined;
  }
}
