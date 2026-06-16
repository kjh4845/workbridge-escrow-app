import { requireAuth } from "../../../_shared/auth";
import { type AgreementLinkRow, type Env, mapAgreementLink } from "../../../_shared/db";
import { handleError, json } from "../../../_shared/http";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const auth = await requireAuth(request, env);
    const { results } = await env.DB.prepare(
      `
      SELECT * FROM agreement_links
      WHERE arbiter_address = ?
      ORDER BY created_at DESC
      LIMIT 100
    `
    ).bind(auth.address).all<AgreementLinkRow>();

    return json({ agreementLinks: (results || []).map(mapAgreementLink) });
  } catch (cause) {
    return handleError(cause);
  }
};
