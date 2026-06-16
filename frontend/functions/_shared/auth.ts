import { verifyMessage, type Address } from "viem";
import type { Env } from "./db";
import { RequestError } from "./http";

export type AuthContext = {
  address: string;
};

const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;
export const API_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export async function requireAuth(request: Request, env: Env, bodyText = ""): Promise<AuthContext> {
  const session = request.headers.get("x-workbridge-session")?.trim() || bearerToken(request);
  if (session) return requireSessionAuth(env, session);

  const address = normalizeAddress(request.headers.get("x-workbridge-address"));
  const signature = request.headers.get("x-workbridge-signature");
  const nonce = request.headers.get("x-workbridge-nonce")?.trim();
  const timestamp = request.headers.get("x-workbridge-timestamp")?.trim();
  const bodySha256 = request.headers.get("x-workbridge-body-sha256")?.trim();

  if (!address || !signature || !nonce || !timestamp || !bodySha256) {
    throw new RequestError(401, "UNAUTHORIZED", "Wallet signature is required.");
  }

  const requestTime = Number(timestamp);
  if (!Number.isFinite(requestTime) || Math.abs(Date.now() - requestTime) > MAX_CLOCK_SKEW_MS) {
    throw new RequestError(401, "UNAUTHORIZED", "Wallet signature timestamp is expired.");
  }

  const computedBodySha256 = await sha256Hex(bodyText);
  if (bodySha256 !== computedBodySha256) {
    throw new RequestError(401, "UNAUTHORIZED", "Wallet signature body hash does not match this request.");
  }

  const expected = authMessageForRequest(request, address, nonce, timestamp, bodySha256);
  const valid = await verifyMessage({
    address: address as Address,
    message: expected,
    signature: signature as `0x${string}`
  });

  if (!valid) {
    throw new RequestError(401, "UNAUTHORIZED", "Wallet signature is invalid.");
  }

  try {
    await env.DB.prepare("INSERT INTO auth_nonces (nonce, wallet_address, message_hash) VALUES (?, ?, ?)").bind(
      nonce,
      address,
      await sha256Hex(expected)
    ).run();
  } catch {
    throw new RequestError(401, "UNAUTHORIZED", "Wallet signature nonce was already used.");
  }

  return { address };
}

export async function createApiSession(env: Env, address: string) {
  await ensureAuthSessions(env);
  const token = randomSessionToken();
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + API_SESSION_TTL_MS).toISOString();

  await env.DB.prepare(
    `
    INSERT INTO auth_sessions (token_hash, wallet_address, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `
  ).bind(tokenHash, normalizeAddress(address), expiresAt, now.toISOString()).run();

  return { token, expiresAt };
}

async function requireSessionAuth(env: Env, token: string): Promise<AuthContext> {
  await ensureAuthSessions(env);
  const tokenHash = await sha256Hex(token);
  const session = await env.DB.prepare(
    `
    SELECT wallet_address, expires_at, revoked_at
    FROM auth_sessions
    WHERE token_hash = ?
  `
  ).bind(tokenHash).first<{ wallet_address: string; expires_at: string; revoked_at: string | null }>();

  if (!session || session.revoked_at) {
    throw new RequestError(401, "UNAUTHORIZED", "Session is invalid.");
  }
  if (Date.parse(session.expires_at) <= Date.now()) {
    throw new RequestError(401, "UNAUTHORIZED", "Session is expired.");
  }

  return { address: normalizeAddress(session.wallet_address) };
}

async function ensureAuthSessions(env: Env) {
  await env.DB.prepare(
    `
    CREATE TABLE IF NOT EXISTS auth_sessions (
      token_hash TEXT PRIMARY KEY,
      wallet_address TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      revoked_at TEXT
    )
  `
  ).run();
  await env.DB.prepare(
    `
    CREATE INDEX IF NOT EXISTS idx_auth_sessions_wallet_expires
    ON auth_sessions(wallet_address, expires_at DESC)
  `
  ).run();
}

function bearerToken(request: Request) {
  const authorization = request.headers.get("authorization")?.trim();
  if (!authorization?.toLowerCase().startsWith("bearer ")) return "";
  return authorization.slice(7).trim();
}

function randomSessionToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function authMessageForRequest(
  request: Request,
  address: string,
  nonce: string,
  timestamp: string,
  bodySha256: string
) {
  const url = new URL(request.url);
  return [
    "WorkBridge API request",
    `Address: ${address}`,
    `Method: ${request.method.toUpperCase()}`,
    `Path: ${url.pathname}`,
    `Timestamp: ${timestamp}`,
    `Nonce: ${nonce}`,
    `Body-SHA256: ${bodySha256}`
  ].join("\n");
}

export function normalizeAddress(value: string | null | undefined) {
  const trimmed = value?.trim().toLowerCase();
  if (!trimmed || !/^0x[a-f0-9]{40}$/.test(trimmed)) return "";
  return trimmed;
}

export async function sha256Hex(value: string | ArrayBuffer) {
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
