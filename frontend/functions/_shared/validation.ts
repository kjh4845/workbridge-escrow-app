import { RequestError } from "./http";

const TOKEN_DECIMALS = 6;

export function requiredString(value: unknown, field: string) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new RequestError(400, "BAD_REQUEST", `${field} is required.`);
  }
  return value.trim();
}

export function optionalString(value: unknown) {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

export function requiredIsoDate(value: unknown, field: string) {
  const text = requiredString(value, field);
  const timestamp = Date.parse(text);
  if (!Number.isFinite(timestamp)) {
    throw new RequestError(400, "BAD_REQUEST", `${field} must be a valid date.`);
  }
  return text;
}

export function requiredFutureIsoDate(value: unknown, field: string) {
  const text = requiredIsoDate(value, field);
  if (Date.parse(text) <= Date.now()) {
    throw new RequestError(400, "BAD_REQUEST", `${field} must be in the future.`);
  }
  return text;
}

export function requiredLanguage(value: unknown) {
  if (value !== "ko" && value !== "en") {
    throw new RequestError(400, "BAD_REQUEST", "language must be ko or en.");
  }
  return value;
}

export function parseTokenAmount(value: unknown, field: string) {
  const text = requiredString(value, field).replace(/,/g, "");
  if (!/^\d+(\.\d{1,6})?$/.test(text)) {
    throw new RequestError(400, "BAD_REQUEST", `${field} must be a positive token amount with up to 6 decimals.`);
  }

  const [whole, fraction = ""] = text.split(".");
  const amount = BigInt(whole) * 10n ** BigInt(TOKEN_DECIMALS) + BigInt(fraction.padEnd(TOKEN_DECIMALS, "0"));
  if (amount <= 0n) {
    throw new RequestError(400, "BAD_REQUEST", `${field} must be greater than zero.`);
  }
  return amount;
}

export function tokenAmountToStorage(value: unknown, field: string) {
  return parseTokenAmount(value, field).toString();
}

export function assertMilestoneTotalMatchesBudget(milestones: Array<{ payoutAmount: string }>, budgetAmount: string) {
  const budget = BigInt(budgetAmount);
  const total = milestones.reduce((sum, milestone) => sum + BigInt(milestone.payoutAmount), 0n);
  if (total !== budget) {
    throw new RequestError(400, "BAD_REQUEST", "Milestone total must match the budget amount exactly.");
  }
}
