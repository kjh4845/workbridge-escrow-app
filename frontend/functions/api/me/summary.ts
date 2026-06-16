import { requireAuth } from "../../_shared/auth";
import { type Env } from "../../_shared/db";
import { handleError, json } from "../../_shared/http";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const auth = await requireAuth(request, env);
    const [
      posts,
      posterThreads,
      freelancerThreads,
      clientAgreements,
      freelancerAgreements,
      arbiterAgreements
    ] = await Promise.all([
      count(
        env,
        `
        SELECT COUNT(*) AS count
        FROM contract_posts
        WHERE poster_address = ?
          AND status IN ('open', 'in_discussion')
          AND converted_agreement_id IS NULL
      `,
        auth.address
      ),
      count(
        env,
        `
        SELECT COUNT(*) AS count
        FROM chat_threads
        WHERE poster_address = ?
          AND converted_agreement_id IS NULL
      `,
        auth.address
      ),
      count(
        env,
        `
        SELECT COUNT(*) AS count
        FROM chat_threads
        WHERE freelancer_address = ?
          AND converted_agreement_id IS NULL
      `,
        auth.address
      ),
      count(env, "SELECT COUNT(*) AS count FROM agreement_links WHERE client_address = ?", auth.address),
      count(env, "SELECT COUNT(*) AS count FROM agreement_links WHERE freelancer_address = ?", auth.address),
      count(env, "SELECT COUNT(*) AS count FROM agreement_links WHERE arbiter_address = ?", auth.address)
    ]);

    return json({
      summary: {
        posts,
        posterThreads,
        freelancerThreads,
        clientAgreements,
        freelancerAgreements,
        arbiterAgreements
      }
    });
  } catch (cause) {
    return handleError(cause);
  }
};

async function count(env: Env, sql: string, address: string) {
  const row = await env.DB.prepare(sql).bind(address).first<{ count: number }>();
  return row?.count || 0;
}
