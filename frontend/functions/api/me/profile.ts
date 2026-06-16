import { requireAuth } from "../../_shared/auth";
import { type Env, type UserProfileRow, mapUserProfile } from "../../_shared/db";
import { handleError, json, readJsonText, RequestError } from "../../_shared/http";
import { optionalString } from "../../_shared/validation";

type UpdateProfileBody = {
  slug?: string;
  displayName?: string;
  posterType?: "company" | "individual";
  bio?: string;
  websiteUrl?: string;
  preferredToken?: "MockUSDC";
};

export const onRequestPut: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const bodyText = await readJsonText(request);
    const auth = await requireAuth(request, env, bodyText);
    const body = JSON.parse(bodyText) as UpdateProfileBody;
    const input = validateProfile(body);
    const now = new Date().toISOString();

    await env.DB.prepare(
      `
      INSERT INTO user_profiles (
        wallet_address, slug, display_name, poster_type, bio, website_url, preferred_token, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'MockUSDC', ?, ?)
      ON CONFLICT(wallet_address) DO UPDATE SET
        slug = excluded.slug,
        display_name = excluded.display_name,
        poster_type = excluded.poster_type,
        bio = excluded.bio,
        website_url = excluded.website_url,
        preferred_token = excluded.preferred_token,
        updated_at = excluded.updated_at
    `
    ).bind(
      auth.address,
      input.slug,
      input.displayName,
      input.posterType,
      input.bio,
      input.websiteUrl,
      now,
      now
    ).run();

    const row = await env.DB.prepare("SELECT * FROM user_profiles WHERE wallet_address = ?")
      .bind(auth.address)
      .first<UserProfileRow>();
    if (!row) throw new RequestError(500, "INTERNAL_ERROR", "Profile was not saved.");

    return json({ profile: mapUserProfile(row) });
  } catch (cause) {
    return handleError(cause);
  }
};

function validateProfile(body: UpdateProfileBody) {
  const slug = optionalString(body.slug);
  if (slug && !/^[a-z0-9][a-z0-9-]{2,38}[a-z0-9]$/.test(slug)) {
    throw new RequestError(400, "BAD_REQUEST", "slug must be 4-40 lowercase letters, numbers, or hyphens.");
  }

  const posterType = body.posterType === "company" || body.posterType === "individual" ? body.posterType : undefined;
  const websiteUrl = optionalString(body.websiteUrl);
  if (websiteUrl) {
    try {
      const parsed = new URL(websiteUrl);
      if (parsed.protocol !== "https:") throw new Error("invalid protocol");
    } catch {
      throw new RequestError(400, "BAD_REQUEST", "websiteUrl must be an HTTPS URL.");
    }
  }

  const displayName = clamp(optionalString(body.displayName), 80);
  const bio = clamp(optionalString(body.bio), 500);

  return {
    slug: slug || null,
    displayName: displayName || null,
    posterType: posterType || null,
    bio: bio || null,
    websiteUrl: websiteUrl || null
  };
}

function clamp(value: string | undefined, maxLength: number) {
  if (!value) return undefined;
  return value.length > maxLength ? value.slice(0, maxLength) : value;
}
