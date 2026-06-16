import { sha256Hex } from "../../_shared/auth";
import { type Env, type FileUploadIntentRow } from "../../_shared/db";
import { handleError, json, RequestError } from "../../_shared/http";

export const onRequestPut: PagesFunction<Env> = async ({ request, env, params }) => {
  try {
    if (!env.FILES) {
      throw new RequestError(500, "INTERNAL_ERROR", "R2 bucket is not configured.");
    }
    const fileId = param(params.fileId);
    if (!fileId) throw new RequestError(400, "BAD_REQUEST", "fileId is required.");

    const intent = await env.DB.prepare("SELECT * FROM file_upload_intents WHERE id = ?")
      .bind(fileId)
      .first<FileUploadIntentRow>();
    if (!intent) throw new RequestError(404, "NOT_FOUND", "Upload intent was not found.");
    if (intent.completed_at) throw new RequestError(409, "CONFLICT", "Upload was already completed.");
    if (Date.parse(intent.expires_at) <= Date.now()) throw new RequestError(403, "FORBIDDEN", "Upload URL expired.");

    const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() || "";
    if (contentType !== intent.content_type) {
      throw new RequestError(400, "BAD_REQUEST", "content-type does not match the upload intent.");
    }

    const contentLength = Number(request.headers.get("content-length") || 0);
    if (!Number.isInteger(contentLength) || contentLength !== intent.size) {
      throw new RequestError(400, "BAD_REQUEST", "content-length does not match the upload intent.");
    }
    if (!request.body) throw new RequestError(400, "BAD_REQUEST", "Upload body is required.");

    const bytes = await request.arrayBuffer();
    if (bytes.byteLength !== intent.size) {
      throw new RequestError(400, "BAD_REQUEST", "Upload size does not match the upload intent.");
    }
    if (intent.sha256) {
      const digest = await sha256Hex(bytes);
      if (digest !== intent.sha256) {
        throw new RequestError(400, "BAD_REQUEST", "Upload sha256 does not match the upload intent.");
      }
    }

    await env.FILES.put(intent.r2_key, bytes, {
      httpMetadata: { contentType: intent.content_type },
      customMetadata: {
        fileId: intent.id,
        ownerAddress: intent.owner_address,
        purpose: intent.purpose,
        relatedType: intent.related_type,
        relatedId: intent.related_id
      }
    });

    await env.DB.prepare("UPDATE file_upload_intents SET uploaded_at = ? WHERE id = ?")
      .bind(new Date().toISOString(), fileId)
      .run();

    return json({ ok: true, fileId });
  } catch (cause) {
    return handleError(cause);
  }
};

function param(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value || "";
}
