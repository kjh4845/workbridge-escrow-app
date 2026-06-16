import { createApiSession, requireAuth } from "../../_shared/auth";
import { type Env } from "../../_shared/db";
import { handleError, json, readJsonText, RequestError } from "../../_shared/http";

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    if (hasSessionAuth(request)) {
      throw new RequestError(401, "UNAUTHORIZED", "A fresh wallet signature is required to create an API session.");
    }
    const bodyText = await readJsonText(request);
    const auth = await requireAuth(request, env, bodyText);
    const session = await createApiSession(env, auth.address);

    return json({
      address: auth.address,
      token: session.token,
      expiresAt: session.expiresAt
    });
  } catch (cause) {
    return handleError(cause);
  }
};

function hasSessionAuth(request: Request) {
  const session = request.headers.get("x-workbridge-session")?.trim();
  const authorization = request.headers.get("authorization")?.trim().toLowerCase();
  return Boolean(session || authorization?.startsWith("bearer "));
}
