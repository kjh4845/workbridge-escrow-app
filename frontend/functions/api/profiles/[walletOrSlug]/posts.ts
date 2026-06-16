import { normalizeAddress } from "../../../_shared/auth";
import { type Env, mapPost, type PostRow, type UserProfileRow } from "../../../_shared/db";
import { handleError, json, RequestError } from "../../../_shared/http";

export const onRequestGet: PagesFunction<Env> = async ({ env, params }) => {
  try {
    const walletOrSlug = param(params.walletOrSlug).trim();
    if (!walletOrSlug) {
      throw new RequestError(400, "BAD_REQUEST", "walletOrSlug is required.");
    }

    let walletAddress = normalizeAddress(walletOrSlug);
    if (!walletAddress) {
      const profile = await env.DB.prepare("SELECT * FROM user_profiles WHERE slug = ?")
        .bind(walletOrSlug)
        .first<UserProfileRow>();
      if (!profile) throw new RequestError(404, "NOT_FOUND", "Profile was not found.");
      walletAddress = normalizeAddress(profile.wallet_address);
    }

    const { results } = await env.DB.prepare(
      `
      SELECT * FROM contract_posts
      WHERE poster_address = ? AND status = 'open'
      ORDER BY created_at DESC
      LIMIT 50
    `
    ).bind(walletAddress).all<PostRow>();

    return json({ posts: (results || []).map((row) => mapPost(row)) });
  } catch (cause) {
    return handleError(cause);
  }
};

function param(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value || "";
}
