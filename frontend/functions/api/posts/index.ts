import { requireAuth, normalizeAddress } from "../../_shared/auth";
import { type Env, mapPost, type PostRow } from "../../_shared/db";
import { handleError, json, readJsonText, RequestError } from "../../_shared/http";
import {
  assertMilestoneTotalMatchesBudget,
  optionalString,
  requiredFutureIsoDate,
  requiredLanguage,
  requiredString,
  tokenAmountToStorage
} from "../../_shared/validation";
import { categoryGroups, type CategoryGroup } from "../../../src/shared/categories";

type CreatePostBody = {
  title: string;
  categoryGroup: CategoryGroup;
  category: string;
  budgetAmount: string;
  deadline: string;
  requirementsURI: string;
  summary: string;
  preferredArbiterAddress: string;
  status?: "draft" | "open";
  language: "ko" | "en";
  milestones: Array<{
    title: string;
    deliverable: string;
    acceptanceCriteria: string;
    payoutAmount: string;
    dueDate: string;
  }>;
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const url = new URL(request.url);
    const conditions: string[] = [];
    const bindings: Array<string | number> = [];

    const status = url.searchParams.get("status");
    if (status && status !== "open") {
      throw new RequestError(400, "BAD_REQUEST", "Only open contract posts can be listed publicly.");
    }
    conditions.push("status = 'open'");

    const poster = normalizeAddress(url.searchParams.get("poster"));
    if (poster) {
      conditions.push("poster_address = ?");
      bindings.push(poster);
    }

    const categoryGroup = url.searchParams.get("categoryGroup");
    if (categoryGroup) {
      conditions.push("category_group = ?");
      bindings.push(categoryGroup);
    }

    const category = url.searchParams.get("category");
    if (category) {
      conditions.push("category = ?");
      bindings.push(category);
    }

    const q = url.searchParams.get("q")?.trim();
    if (q) {
      conditions.push("(title LIKE ? OR summary LIKE ?)");
      bindings.push(`%${q}%`, `%${q}%`);
    }

    const limit = clampLimit(url.searchParams.get("limit"));
    bindings.push(limit);

    const query = `
      SELECT * FROM contract_posts
      WHERE ${conditions.join(" AND ")}
      ORDER BY created_at DESC
      LIMIT ?
    `;

    const { results } = await env.DB.prepare(query).bind(...bindings).all<PostRow>();
    return json({ posts: (results || []).map((row) => mapPost(row)) });
  } catch (cause) {
    return handleError(cause);
  }
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const bodyText = await readJsonText(request);
    const auth = await requireAuth(request, env, bodyText);
    const body = JSON.parse(bodyText) as CreatePostBody;
    const input = validateCreatePost(body);

    const postId = crypto.randomUUID();
    const now = new Date().toISOString();
    const statements = [
      env.DB.prepare(
        `
        INSERT INTO contract_posts (
          id, poster_address, title, category_group, category, budget_amount, budget_token,
          deadline, requirements_uri, summary, preferred_arbiter_address, status, language,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'MockUSDC', ?, ?, ?, ?, ?, ?, ?, ?)
      `
      ).bind(
        postId,
        auth.address,
        input.title,
        input.categoryGroup,
        input.category,
        input.budgetAmount,
        input.deadline,
        input.requirementsURI,
        input.summary,
        input.preferredArbiterAddress,
        input.status,
        input.language,
        now,
        now
      ),
      ...input.milestones.map((milestone, index) =>
        env.DB.prepare(
          `
          INSERT INTO contract_post_milestones (
            id, post_id, title, deliverable, acceptance_criteria, payout_amount, due_date, sort_order
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `
        ).bind(
          crypto.randomUUID(),
          postId,
          milestone.title,
          milestone.deliverable,
          milestone.acceptanceCriteria,
          milestone.payoutAmount,
          milestone.dueDate,
          index + 1
        )
      )
    ];

    await env.DB.batch(statements);

    return json({ post: { id: postId, ...input, posterAddress: auth.address, budgetToken: "MockUSDC", createdAt: now, updatedAt: now } }, { status: 201 });
  } catch (cause) {
    return handleError(cause);
  }
};

function validateCreatePost(body: CreatePostBody) {
  const categoryGroup = requiredString(body.categoryGroup, "categoryGroup") as CategoryGroup;
  const allowedCategories = categoryGroups[categoryGroup];
  if (!allowedCategories) {
    throw new RequestError(400, "BAD_REQUEST", "categoryGroup is not supported.");
  }

  const category = requiredString(body.category, "category");
  if (!allowedCategories.includes(category)) {
    throw new RequestError(400, "BAD_REQUEST", "category does not belong to categoryGroup.");
  }

  const preferredArbiterInput = optionalString(body.preferredArbiterAddress);
  const preferredArbiterAddress = preferredArbiterInput ? normalizeAddress(preferredArbiterInput) : "";
  if (preferredArbiterInput && !preferredArbiterAddress) {
    throw new RequestError(400, "BAD_REQUEST", "preferredArbiterAddress must be a valid wallet address.");
  }

  if (!Array.isArray(body.milestones) || body.milestones.length === 0) {
    throw new RequestError(400, "BAD_REQUEST", "At least one milestone is required.");
  }

  const deadline = requiredFutureIsoDate(body.deadline, "deadline");
  const deadlineTime = Date.parse(deadline);
  const milestones = body.milestones.map((milestone) => ({
    title: requiredString(milestone.title, "milestone.title"),
    deliverable: requiredString(milestone.deliverable, "milestone.deliverable"),
    acceptanceCriteria: requiredString(milestone.acceptanceCriteria, "milestone.acceptanceCriteria"),
    payoutAmount: tokenAmountToStorage(milestone.payoutAmount, "milestone.payoutAmount"),
    dueDate: requiredFutureIsoDate(milestone.dueDate, "milestone.dueDate")
  }));
  if (milestones.some((milestone) => Date.parse(milestone.dueDate) > deadlineTime)) {
    throw new RequestError(400, "BAD_REQUEST", "milestone.dueDate must be on or before deadline.");
  }

  const budgetAmount = tokenAmountToStorage(body.budgetAmount, "budgetAmount");
  assertMilestoneTotalMatchesBudget(milestones, budgetAmount);

  return {
    title: requiredString(body.title, "title"),
    categoryGroup,
    category,
    budgetAmount,
    deadline,
    requirementsURI: optionalString(body.requirementsURI) || "",
    summary: requiredString(body.summary, "summary"),
    preferredArbiterAddress,
    status: optionalString(body.status) === "draft" ? "draft" : "open",
    language: requiredLanguage(body.language),
    milestones
  };
}

function clampLimit(value: string | null) {
  const parsed = Number(value || 20);
  if (!Number.isFinite(parsed)) return 20;
  return Math.min(Math.max(Math.trunc(parsed), 1), 100);
}
