import { requireAuth } from "../../_shared/auth";
import { type Env, mapPost, type PostRow } from "../../_shared/db";
import { handleError, json } from "../../_shared/http";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const auth = await requireAuth(request, env);
    const { results } = await env.DB.prepare(
      `
      SELECT * FROM contract_posts
      WHERE poster_address = ?
        AND status IN ('open', 'in_discussion')
        AND converted_agreement_id IS NULL
      ORDER BY created_at DESC
      LIMIT 100
    `
    ).bind(auth.address).all<PostRow>();

    return json({ posts: (results || []).map((row) => mapPost(row)) });
  } catch (cause) {
    return handleError(cause);
  }
};
