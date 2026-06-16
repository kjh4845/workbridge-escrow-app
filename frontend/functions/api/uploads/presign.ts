import { requireAuth } from "../../_shared/auth";
import { type Env } from "../../_shared/db";
import {
  assertUploadPermission,
  UPLOAD_TTL_MS,
  validateContentType,
  validatePurpose,
  validateRelatedType,
  validateSha256,
  validateUploadSize
} from "../../_shared/files";
import { handleError, json, readJsonText } from "../../_shared/http";
import { requiredString } from "../../_shared/validation";

type PresignBody = {
  purpose: unknown;
  relatedType: unknown;
  relatedId: unknown;
  contentType: unknown;
  size: unknown;
  sha256?: unknown;
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const bodyText = await readJsonText(request);
    const auth = await requireAuth(request, env, bodyText);
    const body = JSON.parse(bodyText) as PresignBody;
    const purpose = validatePurpose(body.purpose);
    const relatedType = validateRelatedType(body.relatedType);
    const relatedId = requiredString(body.relatedId, "relatedId");
    const contentType = validateContentType(body.contentType);
    const size = validateUploadSize(body.size);
    const sha256 = validateSha256(body.sha256);

    await assertUploadPermission(env, auth, purpose, relatedType, relatedId);

    const fileId = crypto.randomUUID();
    const r2Key = `${purpose}/${auth.address}/${fileId}`;
    const expiresAt = new Date(Date.now() + UPLOAD_TTL_MS).toISOString();

    await env.DB.prepare(
      `
      INSERT INTO file_upload_intents (
        id, owner_address, purpose, related_type, related_id, r2_key, content_type, size, sha256, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `
    ).bind(fileId, auth.address, purpose, relatedType, relatedId, r2Key, contentType, size, sha256 || null, expiresAt).run();

    return json({
      fileId,
      uploadUrl: `/api/uploads/${encodeURIComponent(fileId)}`,
      method: "PUT",
      headers: { "content-type": contentType },
      expiresAt,
      fileURI: `/api/files/${encodeURIComponent(fileId)}`
    });
  } catch (cause) {
    return handleError(cause);
  }
};
