import { normalizeAddress, type AuthContext } from "./auth";
import { type AgreementLinkRow, type Env, type PostRow } from "./db";
import { RequestError } from "./http";

export type FilePurpose = "requirements" | "submission" | "dispute_reason" | "resolution";
export type RelatedType = "post" | "agreement" | "milestone" | "dispute";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const UPLOAD_TTL_MS = 10 * 60 * 1000;

const ALLOWED_CONTENT_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/plain",
  "text/markdown",
  "application/json",
  "application/zip"
]);

export function validatePurpose(value: unknown): FilePurpose {
  if (value === "requirements" || value === "submission" || value === "dispute_reason" || value === "resolution") {
    return value;
  }
  throw new RequestError(400, "BAD_REQUEST", "purpose is not supported.");
}

export function validateRelatedType(value: unknown): RelatedType {
  if (value === "post" || value === "agreement" || value === "milestone" || value === "dispute") {
    return value;
  }
  throw new RequestError(400, "BAD_REQUEST", "relatedType is not supported.");
}

export function validateContentType(value: unknown) {
  const contentType = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!ALLOWED_CONTENT_TYPES.has(contentType)) {
    throw new RequestError(400, "BAD_REQUEST", "contentType is not supported.");
  }
  return contentType;
}

export function validateUploadSize(value: unknown) {
  const size = Number(value);
  if (!Number.isInteger(size) || size <= 0 || size > MAX_UPLOAD_BYTES) {
    throw new RequestError(400, "BAD_REQUEST", "size must be between 1 byte and 10MB.");
  }
  return size;
}

export function validateSha256(value: unknown) {
  if (value === undefined || value === null || value === "") return undefined;
  const sha256 = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (!/^[a-f0-9]{64}$/.test(sha256)) {
    throw new RequestError(400, "BAD_REQUEST", "sha256 must be a hex encoded SHA-256 digest.");
  }
  return sha256;
}

export async function assertUploadPermission(
  env: Env,
  auth: AuthContext,
  purpose: FilePurpose,
  relatedType: RelatedType,
  relatedId: string
) {
  if (purpose === "requirements") {
    if (relatedType === "post") {
      if (relatedId === "new") return;
      const post = await env.DB.prepare("SELECT * FROM contract_posts WHERE id = ?").bind(relatedId).first<PostRow>();
      if (!post) throw new RequestError(404, "NOT_FOUND", "Contract post was not found.");
      if (normalizeAddress(post.poster_address) !== auth.address) {
        throw new RequestError(403, "FORBIDDEN", "Only the post owner can upload requirements.");
      }
      return;
    }
    if (relatedType === "agreement" || relatedType === "milestone") {
      const link = await agreementLinkForRelatedId(env, relatedId);
      if (normalizeAddress(link.client_address) !== auth.address) {
        throw new RequestError(403, "FORBIDDEN", "Only the Agreement client can upload requirements.");
      }
      return;
    }
  }

  const link = await agreementLinkForRelatedId(env, relatedId);
  const client = normalizeAddress(link.client_address);
  const freelancer = normalizeAddress(link.freelancer_address);
  const arbiter = normalizeAddress(link.arbiter_address);

  if (purpose === "submission" && freelancer === auth.address) return;
  if (purpose === "dispute_reason" && (client === auth.address || freelancer === auth.address)) return;
  if (purpose === "resolution" && arbiter === auth.address) return;

  throw new RequestError(403, "FORBIDDEN", "This wallet cannot upload this file.");
}

export async function assertFileReadPermission(
  env: Env,
  auth: AuthContext | undefined,
  purpose: FilePurpose,
  relatedType: RelatedType,
  relatedId: string
) {
  if (purpose === "requirements" && relatedType === "post") return;
  if (!auth) throw new RequestError(401, "UNAUTHORIZED", "Wallet signature is required.");

  const link = await agreementLinkForRelatedId(env, relatedId);
  const allowed = [link.client_address, link.freelancer_address, link.arbiter_address].map((address) => normalizeAddress(address));
  if (!allowed.includes(auth.address)) {
    throw new RequestError(403, "FORBIDDEN", "This wallet cannot read this file.");
  }
}

export function agreementIdFromRelatedId(relatedId: string) {
  return relatedId.split(":")[0];
}

async function agreementLinkForRelatedId(env: Env, relatedId: string) {
  const agreementId = agreementIdFromRelatedId(relatedId);
  const link = await env.DB.prepare("SELECT * FROM agreement_links WHERE agreement_id = ?")
    .bind(agreementId)
    .first<AgreementLinkRow>();
  if (!link) throw new RequestError(404, "NOT_FOUND", "Agreement link was not found.");
  return link;
}
