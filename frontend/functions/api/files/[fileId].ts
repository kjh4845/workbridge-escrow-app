import { requireAuth } from "../../_shared/auth";
import { type Env, type FileMetadataRow } from "../../_shared/db";
import { assertFileReadPermission, validatePurpose, validateRelatedType } from "../../_shared/files";
import { handleError, RequestError } from "../../_shared/http";

export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  try {
    if (!env.FILES) {
      throw new RequestError(500, "INTERNAL_ERROR", "R2 bucket is not configured.");
    }
    const fileId = param(params.fileId);
    if (!fileId) throw new RequestError(400, "BAD_REQUEST", "fileId is required.");

    const file = await env.DB.prepare("SELECT * FROM file_metadata WHERE id = ?")
      .bind(fileId)
      .first<FileMetadataRow>();
    if (!file || !file.r2_key) throw new RequestError(404, "NOT_FOUND", "File was not found.");

    const purpose = validatePurpose(file.purpose);
    const relatedType = validateRelatedType(file.related_type);
    const auth = purpose === "requirements" && relatedType === "post"
      ? undefined
      : await requireAuth(request, env);
    await assertFileReadPermission(env, auth, purpose, relatedType, file.related_id);

    const object = await env.FILES.get(file.r2_key);
    if (!object) throw new RequestError(404, "NOT_FOUND", "File object was not found.");

    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("etag", object.httpEtag);
    headers.set("cache-control", "private, max-age=60");
    if (!headers.has("content-type") && file.content_type) headers.set("content-type", file.content_type);

    return new Response(object.body, { headers });
  } catch (cause) {
    return handleError(cause);
  }
};

function param(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value || "";
}
