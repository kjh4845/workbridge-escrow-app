import { requireAuth } from "../../_shared/auth";
import { type Env, mapThread, type ThreadRow } from "../../_shared/db";
import { handleError, json } from "../../_shared/http";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const auth = await requireAuth(request, env);
    const { results } = await env.DB.prepare(
      `
      SELECT * FROM chat_threads
      WHERE (poster_address = ? OR freelancer_address = ?)
        AND converted_agreement_id IS NULL
      ORDER BY last_message_at DESC
      LIMIT 100
    `
    ).bind(auth.address, auth.address).all<ThreadRow>();

    return json({ threads: (results || []).map(mapThread) });
  } catch (cause) {
    return handleError(cause);
  }
};
