import type { AgreementLink, ChatMessage, ChatThread, ContractPost, UserProfile } from "../shared/types";

export type PostFilters = {
  q?: string;
  categoryGroup?: string;
  category?: string;
  status?: string;
  limit?: number;
};

export type CreatePostInput = {
  title: string;
  categoryGroup: string;
  category: string;
  budgetAmount: string;
  deadline: string;
  requirementsURI: string;
  summary: string;
  preferredArbiterAddress: string;
  language: "ko" | "en";
  status: "draft" | "open";
  milestones: Array<{
    title: string;
    deliverable: string;
    acceptanceCriteria: string;
    payoutAmount: string;
    dueDate: string;
  }>;
};

export type PresignUploadInput = {
  purpose: "requirements" | "submission" | "dispute_reason" | "resolution";
  relatedType: "post" | "agreement" | "milestone" | "dispute";
  relatedId: string;
  contentType: string;
  size: number;
  sha256?: string;
};

export type CreateAgreementLinkInput = {
  agreementId: string;
  postId: string;
  threadId: string;
  arbiterAddress: string;
  chainId: number;
  escrowAddress: string;
  createdTxHash: string;
};

export type MeSummary = {
  posts: number;
  posterThreads: number;
  freelancerThreads: number;
  clientAgreements: number;
  freelancerAgreements: number;
  arbiterAgreements: number;
};

export async function getPosts(filters: PostFilters = {}) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value) params.set(key, String(value));
  });
  const query = params.toString();
  return request<{ posts: ContractPost[] }>(`/api/posts${query ? `?${query}` : ""}`);
}

export async function getPost(postId: string) {
  return request<{ post: ContractPost }>(`/api/posts/${encodeURIComponent(postId)}`);
}

export async function createPost(input: CreatePostInput, authHeaders: HeadersInit) {
  return request<{ post: ContractPost }>("/api/posts", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...authHeaders
    },
    body: JSON.stringify(input)
  });
}

export async function updatePostStatus(postId: string, status: "draft" | "open" | "closed", authHeaders: HeadersInit) {
  return request<{ ok: true }>(`/api/posts/${encodeURIComponent(postId)}`, {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      ...authHeaders
    },
    body: JSON.stringify({ status })
  });
}

export async function getThreads(authHeaders: HeadersInit) {
  return request<{ threads: ChatThread[] }>("/api/me/threads", {
    headers: authHeaders
  });
}

export async function getMePosts(authHeaders: HeadersInit) {
  return request<{ posts: ContractPost[] }>("/api/me/posts", {
    headers: authHeaders
  });
}

export async function getMeSummary(authHeaders: HeadersInit) {
  return request<{ summary: MeSummary }>("/api/me/summary", {
    headers: authHeaders
  });
}

export async function getMeAgreementLinks(path: string, authHeaders: HeadersInit) {
  return request<{ agreementLinks: AgreementLink[] }>(path, {
    headers: authHeaders
  });
}

export async function startThread(postId: string, authHeaders: HeadersInit) {
  return request<{ thread: ChatThread }>("/api/chats", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...authHeaders
    },
    body: JSON.stringify({ postId })
  });
}

export async function getMessages(threadId: string, authHeaders: HeadersInit) {
  return request<{ messages: ChatMessage[] }>(`/api/chats/${encodeURIComponent(threadId)}/messages`, {
    headers: authHeaders
  });
}

export async function sendMessage(threadId: string, body: string, authHeaders: HeadersInit) {
  return request<{ message: ChatMessage }>(`/api/chats/${encodeURIComponent(threadId)}/messages`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...authHeaders
    },
    body: JSON.stringify({ body })
  });
}

export async function getProfile(walletOrSlug: string) {
  return request<{ profile: UserProfile }>(`/api/profiles/${encodeURIComponent(walletOrSlug)}`);
}

export async function getProfilePosts(walletOrSlug: string) {
  return request<{ posts: ContractPost[] }>(`/api/profiles/${encodeURIComponent(walletOrSlug)}/posts`);
}

export async function updateMyProfile(input: Partial<UserProfile>, authHeaders: HeadersInit) {
  return request<{ profile: UserProfile }>("/api/me/profile", {
    method: "PUT",
    headers: {
      "content-type": "application/json",
      ...authHeaders
    },
    body: JSON.stringify(input)
  });
}

export async function presignUpload(input: PresignUploadInput, authHeaders: HeadersInit) {
  return request<{ fileId: string; uploadUrl: string; method: "PUT"; headers: Record<string, string>; expiresAt: string; fileURI: string }>(
    "/api/uploads/presign",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...authHeaders
      },
      body: JSON.stringify(input)
    }
  );
}

export async function completeUpload(fileId: string, authHeaders: HeadersInit) {
  return request<{ file: unknown; fileURI: string }>("/api/uploads/complete", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...authHeaders
    },
    body: JSON.stringify({ fileId })
  });
}

export async function createAgreementLink(input: CreateAgreementLinkInput, authHeaders: HeadersInit) {
  return request<{ agreementLink: AgreementLink }>("/api/agreement-links", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...authHeaders
    },
    body: JSON.stringify(input)
  });
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const body = await response.json().catch(() => undefined);
  if (!response.ok) {
    const message =
      body && typeof body === "object" && "message" in body
        ? String(body.message)
        : body && typeof body === "object" && "error" in body && typeof body.error === "object" && body.error && "message" in body.error
          ? String(body.error.message)
          : response.statusText;
    throw new Error(message || "Request failed.");
  }
  return body as T;
}
