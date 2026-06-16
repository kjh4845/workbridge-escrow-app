import { requireAuth, normalizeAddress } from "../../_shared/auth";
import { type Env, mapMilestone, mapPost, type MilestoneRow, type PostRow } from "../../_shared/db";
import { handleError, json, readJsonText, RequestError } from "../../_shared/http";

export const onRequestGet: PagesFunction<Env> = async ({ env, params }) => {
  try {
    const postId = param(params.postId);
    const post = await env.DB.prepare("SELECT * FROM contract_posts WHERE id = ?").bind(postId).first<PostRow>();
    if (!post || !["open", "in_discussion"].includes(post.status)) {
      throw new RequestError(404, "NOT_FOUND", "Contract post was not found.");
    }

    const { results } = await env.DB.prepare(
      "SELECT * FROM contract_post_milestones WHERE post_id = ? ORDER BY sort_order ASC"
    ).bind(postId).all<MilestoneRow>();

    return json({ post: mapPost(post, results || []) });
  } catch (cause) {
    return handleError(cause);
  }
};

export const onRequestPatch: PagesFunction<Env> = async ({ request, env, params }) => {
  try {
    const postId = param(params.postId);
    const bodyText = await readJsonText(request);
    const auth = await requireAuth(request, env, bodyText);
    const body = JSON.parse(bodyText) as { status?: "draft" | "open" | "closed"; selectedThreadId?: string };

    const post = await env.DB.prepare("SELECT * FROM contract_posts WHERE id = ?").bind(postId).first<PostRow>();
    if (!post) throw new RequestError(404, "NOT_FOUND", "Contract post was not found.");
    if (normalizeAddress(post.poster_address) !== auth.address) {
      throw new RequestError(403, "FORBIDDEN", "Only the original poster can update this post.");
    }

    const nextStatus = body.status || post.status;
    if (!["draft", "open", "closed", "in_discussion", "converted"].includes(nextStatus)) {
      throw new RequestError(400, "BAD_REQUEST", "status is not supported.");
    }

    await env.DB.prepare(
      "UPDATE contract_posts SET status = ?, selected_thread_id = COALESCE(?, selected_thread_id), updated_at = ? WHERE id = ?"
    ).bind(nextStatus, body.selectedThreadId || null, new Date().toISOString(), postId).run();

    return json({ ok: true });
  } catch (cause) {
    return handleError(cause);
  }
};

function param(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value || "";
}
