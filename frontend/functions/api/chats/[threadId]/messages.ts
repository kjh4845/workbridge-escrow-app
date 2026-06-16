import { requireAuth } from "../../../_shared/auth";
import { type Env, mapMessage, type MessageRow, type ThreadRow } from "../../../_shared/db";
import { handleError, json, readJsonText, RequestError } from "../../../_shared/http";
import { requiredString } from "../../../_shared/validation";

type SendMessageBody = {
  body: string;
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  try {
    const auth = await requireAuth(request, env);
    const threadId = param(params.threadId);
    const thread = await loadAuthorizedThread(env, threadId, auth.address);

    const { results } = await env.DB.prepare(
      "SELECT * FROM chat_messages WHERE thread_id = ? AND deleted_at IS NULL ORDER BY created_at ASC"
    ).bind(thread.id).all<MessageRow>();

    return json({ messages: (results || []).map(mapMessage) });
  } catch (cause) {
    return handleError(cause);
  }
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env, params }) => {
  try {
    const bodyText = await readJsonText(request);
    const auth = await requireAuth(request, env, bodyText);
    const threadId = param(params.threadId);
    const thread = await loadAuthorizedThread(env, threadId, auth.address);
    const body = JSON.parse(bodyText) as SendMessageBody;
    const text = requiredString(body.body, "body");

    const messageId = crypto.randomUUID();
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(
        `
        INSERT INTO chat_messages (id, thread_id, post_id, sender_address, body, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `
      ).bind(messageId, thread.id, thread.post_id, auth.address, text, now),
      env.DB.prepare("UPDATE chat_threads SET last_message_at = ? WHERE id = ?").bind(now, thread.id)
    ]);

    return json(
      {
        message: {
          id: messageId,
          threadId: thread.id,
          postId: thread.post_id,
          senderAddress: auth.address,
          body: text,
          createdAt: now
        }
      },
      { status: 201 }
    );
  } catch (cause) {
    return handleError(cause);
  }
};

async function loadAuthorizedThread(env: Env, threadId: string, address: string) {
  const thread = await env.DB.prepare("SELECT * FROM chat_threads WHERE id = ?").bind(threadId).first<ThreadRow>();
  if (!thread) throw new RequestError(404, "NOT_FOUND", "Chat thread was not found.");
  if (thread.poster_address !== address && thread.freelancer_address !== address) {
    throw new RequestError(403, "FORBIDDEN", "Only the poster and freelancer can access this thread.");
  }
  return thread;
}

function param(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value || "";
}

