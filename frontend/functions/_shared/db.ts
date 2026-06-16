export type Env = {
  DB: D1Database;
  FILES?: R2Bucket;
  CHAIN_ID?: string;
  ESCROW_ADDRESS?: string;
  SEPOLIA_RPC_URL?: string;
};

export type PostRow = {
  id: string;
  poster_address: string;
  title: string;
  category_group: string;
  category: string;
  budget_amount: string;
  budget_token: "MockUSDC";
  deadline: string;
  requirements_file_id: string | null;
  requirements_uri: string;
  summary: string;
  preferred_arbiter_address: string;
  status: "draft" | "open" | "in_discussion" | "converted" | "closed";
  language: "ko" | "en";
  selected_thread_id: string | null;
  converted_agreement_id: string | null;
  created_at: string;
  updated_at: string;
};

export type MilestoneRow = {
  id: string;
  post_id: string;
  title: string;
  deliverable: string;
  acceptance_criteria: string;
  payout_amount: string;
  due_date: string;
  sort_order: number;
  created_at: string;
};

export type ThreadRow = {
  id: string;
  post_id: string;
  poster_address: string;
  freelancer_address: string;
  converted_agreement_id: string | null;
  created_at: string;
  last_message_at: string;
};

export type MessageRow = {
  id: string;
  thread_id: string;
  post_id: string;
  sender_address: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
};

export type AgreementLinkRow = {
  agreement_id: string;
  post_id: string;
  thread_id: string;
  client_address: string;
  freelancer_address: string;
  arbiter_address: string;
  chain_id: number;
  escrow_address: string;
  created_tx_hash: string;
  created_at: string;
};

export type UserProfileRow = {
  wallet_address: string;
  slug: string | null;
  display_name: string | null;
  poster_type: "company" | "individual" | null;
  bio: string | null;
  website_url: string | null;
  preferred_token: "MockUSDC";
  created_at: string;
  updated_at: string;
};

export type FileMetadataRow = {
  id: string;
  owner_address: string;
  purpose: "requirements" | "submission" | "dispute_reason" | "resolution";
  related_type: "post" | "agreement" | "milestone" | "dispute";
  related_id: string;
  r2_key: string | null;
  external_uri: string | null;
  content_type: string | null;
  size: number | null;
  sha256: string | null;
  created_at: string;
};

export type FileUploadIntentRow = {
  id: string;
  owner_address: string;
  purpose: "requirements" | "submission" | "dispute_reason" | "resolution";
  related_type: "post" | "agreement" | "milestone" | "dispute";
  related_id: string;
  r2_key: string;
  content_type: string;
  size: number;
  sha256: string | null;
  expires_at: string;
  created_at: string;
  uploaded_at: string | null;
  completed_at: string | null;
};

export function mapPost(row: PostRow, milestones?: MilestoneRow[]) {
  return {
    id: row.id,
    posterAddress: row.poster_address,
    title: row.title,
    categoryGroup: row.category_group,
    category: row.category,
    budgetAmount: row.budget_amount,
    budgetToken: row.budget_token,
    deadline: row.deadline,
    requirementsFileId: row.requirements_file_id || undefined,
    requirementsURI: row.requirements_uri,
    summary: row.summary,
    preferredArbiterAddress: row.preferred_arbiter_address,
    status: row.status,
    language: row.language,
    selectedThreadId: row.selected_thread_id || undefined,
    convertedAgreementId: row.converted_agreement_id || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    milestones: milestones?.map(mapMilestone)
  };
}

export function mapMilestone(row: MilestoneRow) {
  return {
    id: row.id,
    postId: row.post_id,
    title: row.title,
    deliverable: row.deliverable,
    acceptanceCriteria: row.acceptance_criteria,
    payoutAmount: row.payout_amount,
    dueDate: row.due_date,
    sortOrder: row.sort_order
  };
}

export function mapThread(row: ThreadRow) {
  return {
    id: row.id,
    postId: row.post_id,
    posterAddress: row.poster_address,
    freelancerAddress: row.freelancer_address,
    convertedAgreementId: row.converted_agreement_id || undefined,
    createdAt: row.created_at,
    lastMessageAt: row.last_message_at
  };
}

export function mapMessage(row: MessageRow) {
  return {
    id: row.id,
    threadId: row.thread_id,
    postId: row.post_id,
    senderAddress: row.sender_address,
    body: row.body,
    createdAt: row.created_at,
    editedAt: row.edited_at || undefined,
    deletedAt: row.deleted_at || undefined
  };
}

export function mapAgreementLink(row: AgreementLinkRow) {
  return {
    agreementId: row.agreement_id,
    postId: row.post_id,
    threadId: row.thread_id,
    clientAddress: row.client_address,
    freelancerAddress: row.freelancer_address,
    arbiterAddress: row.arbiter_address,
    chainId: row.chain_id,
    escrowAddress: row.escrow_address,
    createdTxHash: row.created_tx_hash,
    createdAt: row.created_at
  };
}

export function mapUserProfile(row: UserProfileRow, isDefault = false) {
  return {
    walletAddress: row.wallet_address,
    slug: row.slug || undefined,
    displayName: row.display_name || undefined,
    posterType: row.poster_type || undefined,
    bio: row.bio || undefined,
    websiteUrl: row.website_url || undefined,
    preferredToken: row.preferred_token,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    isDefault
  };
}

export function mapFileMetadata(row: FileMetadataRow) {
  return {
    id: row.id,
    ownerAddress: row.owner_address,
    purpose: row.purpose,
    relatedType: row.related_type,
    relatedId: row.related_id,
    r2Key: row.r2_key || undefined,
    externalURI: row.external_uri || undefined,
    contentType: row.content_type || undefined,
    size: row.size || undefined,
    sha256: row.sha256 || undefined,
    createdAt: row.created_at
  };
}
