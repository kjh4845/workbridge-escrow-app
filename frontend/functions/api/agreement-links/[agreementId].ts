import { normalizeAddress, requireAuth } from "../../_shared/auth";
import { type AgreementLinkRow, type Env, mapAgreementLink } from "../../_shared/db";
import { handleError, json, RequestError } from "../../_shared/http";

export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  try {
    const auth = await requireAuth(request, env);
    const agreementId = param(params.agreementId);
    if (!agreementId) {
      throw new RequestError(400, "BAD_REQUEST", "agreementId is required.");
    }

    const row = await env.DB.prepare("SELECT * FROM agreement_links WHERE agreement_id = ?")
      .bind(agreementId)
      .first<AgreementLinkRow>();
    if (!row) {
      throw new RequestError(404, "NOT_FOUND", "Agreement link was not found.");
    }

    const allowed = [
      row.client_address,
      row.freelancer_address,
      row.arbiter_address
    ].map((address) => normalizeAddress(address));
    if (!allowed.includes(auth.address)) {
      throw new RequestError(403, "FORBIDDEN", "This wallet cannot read this Agreement link.");
    }

    return json({ agreementLink: mapAgreementLink(row) });
  } catch (cause) {
    return handleError(cause);
  }
};

function param(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value || "";
}
