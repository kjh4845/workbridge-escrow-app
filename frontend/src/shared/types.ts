export type Language = "ko" | "en";

export type ContractPostStatus = "draft" | "open" | "in_discussion" | "converted" | "closed";

export type ContractPostMilestone = {
  id: string;
  postId: string;
  title: string;
  deliverable: string;
  acceptanceCriteria: string;
  payoutAmount: string;
  dueDate: string;
  sortOrder: number;
};

export type ContractPost = {
  id: string;
  posterAddress: string;
  title: string;
  categoryGroup: string;
  category: string;
  budgetAmount: string;
  budgetToken: "MockUSDC";
  deadline: string;
  requirementsFileId?: string;
  requirementsURI: string;
  summary: string;
  preferredArbiterAddress: string;
  status: ContractPostStatus;
  language: Language;
  selectedThreadId?: string;
  convertedAgreementId?: string;
  createdAt: string;
  updatedAt: string;
  milestones?: ContractPostMilestone[];
};

export type ChatThread = {
  id: string;
  postId: string;
  posterAddress: string;
  freelancerAddress: string;
  convertedAgreementId?: string;
  createdAt: string;
  lastMessageAt: string;
};

export type ChatMessage = {
  id: string;
  threadId: string;
  postId: string;
  senderAddress: string;
  body: string;
  createdAt: string;
  editedAt?: string;
  deletedAt?: string;
};

export type AgreementLink = {
  agreementId: string;
  postId: string;
  threadId: string;
  clientAddress: string;
  freelancerAddress: string;
  arbiterAddress: string;
  chainId: number;
  escrowAddress: string;
  createdTxHash: string;
  createdAt: string;
};

export type UserProfile = {
  walletAddress: string;
  slug?: string;
  displayName?: string;
  posterType?: "company" | "individual";
  bio?: string;
  websiteUrl?: string;
  preferredToken: "MockUSDC";
  createdAt?: string;
  updatedAt?: string;
  isDefault?: boolean;
};
