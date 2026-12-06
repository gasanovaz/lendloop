/**
 * Web Crypto HMAC-SHA256 signing & constant-time verification.
 * Runs in both Convex default runtime (V8 Web Crypto) and Node 20+ without native deps.
 *
 * Canonical signing input: `${timestampSec}.${method}.${path}.${rawBody}`
 * Header format:
 *   X-LendLoop-Timestamp: <unix seconds>
 *   X-LendLoop-Signature: sha256=<lowercase hex>
 */

export const SIGNATURE_HEADER = "x-lendloop-signature";
export const TIMESTAMP_HEADER = "x-lendloop-timestamp";
export const IDEMPOTENCY_HEADER = "x-idempotency-key";

/** Default ±5 minute replay protection window. */
export const DEFAULT_MAX_SKEW_SECONDS = 300;

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i]!.toString(16).padStart(2, "0");
  }
  return out;
}

/** Constant-time string comparison over equal-length UTF-8 byte sequences. */
export function timingSafeEqualHex(a: string, b: string): boolean {
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  if (left.length !== right.length || left.length === 0) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < left.length; i++) {
    diff |= left[i]! ^ right[i]!;
  }
  return diff === 0;
}

export function buildCanonicalPayload(params: {
  timestampSec: string;
  method: string;
  path: string;
  rawBody: string;
}): string {
  return `${params.timestampSec}.${params.method.toUpperCase()}.${params.path}.${params.rawBody}`;
}

export async function signHmacSha256(
  secret: string,
  canonicalPayload: string
): Promise<string> {
  if (!secret || secret.length < 16) {
    throw new Error("HMAC secret is missing or shorter than 16 characters.");
  }
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(canonicalPayload));
  return `sha256=${toHex(sig)}`;
}

export async function verifySignedRequest(params: {
  secret: string | undefined;
  method: string;
  path: string;
  rawBody: string;
  signatureHeader: string | null;
  timestampHeader: string | null;
  nowSec?: number;
  maxSkewSec?: number;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  // Fail-closed: never accept unsigned traffic when secret is unconfigured
  if (!params.secret || params.secret.trim().length < 16) {
    return {
      ok: false,
      status: 503,
      error: "Webhook authentication is not configured on the server.",
    };
  }
  if (!params.signatureHeader || !params.timestampHeader) {
    return {
      ok: false,
      status: 401,
      error: "Missing HMAC signature or timestamp headers.",
    };
  }
  if (!/^\d{9,12}$/.test(params.timestampHeader.trim())) {
    return { ok: false, status: 401, error: "Malformed timestamp header." };
  }

  const ts = Number(params.timestampHeader.trim());
  const now = params.nowSec ?? Math.floor(Date.now() / 1000);
  const maxSkew = params.maxSkewSec ?? DEFAULT_MAX_SKEW_SECONDS;
  if (Math.abs(now - ts) > maxSkew) {
    return {
      ok: false,
      status: 401,
      error: "Request timestamp outside acceptable replay window.",
    };
  }

  const normalizedSig = params.signatureHeader.trim().toLowerCase();
  if (!/^sha256=[0-9a-f]{64}$/.test(normalizedSig)) {
    return { ok: false, status: 401, error: "Malformed signature format." };
  }

  const canonical = buildCanonicalPayload({
    timestampSec: params.timestampHeader.trim(),
    method: params.method,
    path: params.path,
    rawBody: params.rawBody,
  });
  const expected = await signHmacSha256(params.secret, canonical);
  if (!timingSafeEqualHex(expected, normalizedSig)) {
    return { ok: false, status: 401, error: "Invalid HMAC signature." };
  }
  return { ok: true };
}
