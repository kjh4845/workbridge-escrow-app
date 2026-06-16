import { requireAuth, normalizeAddress } from "../../_shared/auth";
import { type Env, mapThread, type PostRow, type ThreadRow } from "../../_shared/db";
import { handleError, json, readJsonText, RequestError } from "../../_shared/http";
import { requiredString } from "../../_shared/validation";

type CreateThreadBody = {
  postId: string;
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const bodyText = await readJsonText(request);
    const auth = await requireAuth(request, env, bodyText);
    const body = JSON.parse(bodyText) as CreateThreadBody;
    const postId = requiredString(body.postId, "postId");

    const post = await env.DB.prepare("SELECT * FROM contract_posts WHERE id = ?").bind(postId).first<PostRow>();
    if (!post || !["open", "in_discussion"].includes(post.status)) {
      throw new RequestError(404, "NOT_FOUND", "Contract post was not found.");
    }

    const posterAddress = normalizeAddress(post.poster_address);
    if (auth.address === posterAddress) {
      throw new RequestError(400, "BAD_REQUEST", "Poster cannot start a freelancer inquiry to their own post.");
    }

    const existing = await env.DB.prepare(
      "SELECT * FROM chat_threads WHERE post_id = ? AND freelancer_address = ?"
    ).bind(postId, auth.address).first<ThreadRow>();
    if (existing) {
      return json({ thread: mapThread(existing) });
    }

    const threadId = crypto.randomUUID();
    const now = new Date().toISOString();

    await env.DB.prepare(
      `
        INSERT INTO chat_threads (id, post_id, poster_address, freelancer_address, created_at, last_message_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `
    ).bind(threadId, postId, posterAddress, auth.address, now, now).run();

    return json(
      {
        thread: {
          id: threadId,
          postId,
          posterAddress,
          freelancerAddress: auth.address,
          createdAt: now,
          lastMessageAt: now
        }
      },
      { status: 201 }
    );
  } catch (cause) {
    return handleError(cause);
  }
};
