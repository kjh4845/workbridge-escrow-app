import { normalizeAddress } from "../../../_shared/auth";
import { type Env, type UserProfileRow, mapUserProfile } from "../../../_shared/db";
import { handleError, json, RequestError } from "../../../_shared/http";

export const onRequestGet: PagesFunction<Env> = async ({ env, params }) => {
  try {
    const walletOrSlug = param(params.walletOrSlug).trim();
    if (!walletOrSlug) {
      throw new RequestError(400, "BAD_REQUEST", "walletOrSlug is required.");
    }

    const walletAddress = normalizeAddress(walletOrSlug);
    const row = walletAddress
      ? await env.DB.prepare("SELECT * FROM user_profiles WHERE wallet_address = ?").bind(walletAddress).first<UserProfileRow>()
      : await env.DB.prepare("SELECT * FROM user_profiles WHERE slug = ?").bind(walletOrSlug).first<UserProfileRow>();

    if (row) {
      return json({ profile: mapUserProfile(row) });
    }
    if (walletAddress) {
      const now = new Date().toISOString();
      return json({
        profile: mapUserProfile({
          wallet_address: walletAddress,
          slug: null,
          display_name: null,
          poster_type: null,
          bio: null,
          website_url: null,
          preferred_token: "MockUSDC",
          created_at: now,
          updated_at: now
        }, true)
      });
    }

    throw new RequestError(404, "NOT_FOUND", "Profile was not found.");
  } catch (cause) {
    return handleError(cause);
  }
};

function param(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value || "";
}
