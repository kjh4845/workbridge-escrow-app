import { requireAuth } from "../../_shared/auth";
import { type Env, type FileMetadataRow, type FileUploadIntentRow, mapFileMetadata } from "../../_shared/db";
import { handleError, json, readJsonText, RequestError } from "../../_shared/http";
import { requiredString } from "../../_shared/validation";

type CompleteBody = {
  fileId: string;
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    if (!env.FILES) {
      throw new RequestError(500, "INTERNAL_ERROR", "R2 bucket is not configured.");
    }
    const bodyText = await readJsonText(request);
    const auth = await requireAuth(request, env, bodyText);
    const body = JSON.parse(bodyText) as CompleteBody;
    const fileId = requiredString(body.fileId, "fileId");

    const intent = await env.DB.prepare("SELECT * FROM file_upload_intents WHERE id = ?")
      .bind(fileId)
      .first<FileUploadIntentRow>();
    if (!intent) throw new RequestError(404, "NOT_FOUND", "Upload intent was not found.");
    if (intent.owner_address !== auth.address) {
      throw new RequestError(403, "FORBIDDEN", "Only the upload owner can complete this upload.");
    }
    if (!intent.uploaded_at) throw new RequestError(409, "CONFLICT", "File has not been uploaded yet.");

    const object = await env.FILES.head(intent.r2_key);
    if (!object) throw new RequestError(409, "CONFLICT", "Uploaded object was not found.");

    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(
        `
        INSERT INTO file_metadata (
          id, owner_address, purpose, related_type, related_id, r2_key, content_type, size, sha256, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      ).bind(
        intent.id,
        intent.owner_address,
        intent.purpose,
        intent.related_type,
        intent.related_id,
        intent.r2_key,
        intent.content_type,
        object.size || intent.size,
        intent.sha256,
        now
      ),
      env.DB.prepare("UPDATE file_upload_intents SET completed_at = ? WHERE id = ?").bind(now, fileId)
    ]);

    const row = await env.DB.prepare("SELECT * FROM file_metadata WHERE id = ?").bind(fileId).first<FileMetadataRow>();
    if (!row) throw new RequestError(500, "INTERNAL_ERROR", "File metadata was not saved.");

    return json({ file: mapFileMetadata(row), fileURI: `/api/files/${encodeURIComponent(fileId)}` }, { status: 201 });
  } catch (cause) {
    return handleError(cause);
  }
};
