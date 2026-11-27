// AdMob rewarded-ad Server-Side Verification (SSV).
// https://developers.google.com/admob/android/ssv
// Signature = ECDSA P-256 / SHA-256 over the query string preceding "&signature=",
// DER-encoded, web-safe base64. Public keys are published as SPKI (base64).

export const ADMOB_KEYS_URL = "https://www.gstatic.com/admob/reward/verifier-keys.json";

type KeySet = { keys: { keyId: number; base64: string }[] };
let cache: { at: number; keys: Map<string, CryptoKey> } | null = null;

export async function loadKeys(fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<Map<string, CryptoKey>> {
  if (cache && now - cache.at < 6 * 3600_000) return cache.keys;
  const res = await fetchImpl(ADMOB_KEYS_URL);
  if (!res.ok) throw new Error(`failed to fetch AdMob keys: ${res.status}`);
  const set = await res.json() as KeySet;
  const keys = new Map<string, CryptoKey>();
  for (const k of set.keys) keys.set(String(k.keyId), await importSpki(k.base64));
  cache = { at: now, keys };
  return keys;
}

export function _resetKeyCache() { cache = null; }

export async function importSpki(b64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("spki", b64ToBytes(b64), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
}

export type SsvPayload = {
  userId: string;
  transactionId: string;
  rewardAmount: number;
  timestamp: number;
  adUnit: string;
};

/** Verifies the callback URL. Returns the parsed payload or throws. */
export async function verifySsv(url: URL, keys: Map<string, CryptoKey>, opts: { maxAgeMs?: number; now?: number } = {}): Promise<SsvPayload> {
  const raw = url.search.startsWith("?") ? url.search.slice(1) : url.search;
  const sigIdx = raw.indexOf("&signature=");
  if (sigIdx < 0) throw new Error("missing signature");
  const message = raw.slice(0, sigIdx);
  const params = url.searchParams;
  const signature = params.get("signature");
  const keyId = params.get("key_id");
  if (!signature || !keyId) throw new Error("missing signature or key_id");

  const key = keys.get(keyId);
  if (!key) throw new Error(`unknown key_id ${keyId}`);

  const ok = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" }, key, derToRaw(b64ToBytes(signature)), new TextEncoder().encode(message),
  );
  if (!ok) throw new Error("invalid signature");

  const timestamp = Number(params.get("timestamp"));
  const now = opts.now ?? Date.now();
  if (!Number.isFinite(timestamp) || Math.abs(now - timestamp) > (opts.maxAgeMs ?? 3600_000)) {
    throw new Error("stale callback");
  }
  return {
    userId: params.get("user_id") ?? "",
    transactionId: params.get("transaction_id") ?? "",
    rewardAmount: Number(params.get("reward_amount") ?? 0),
    timestamp,
    adUnit: params.get("ad_unit") ?? "",
  };
}

export function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const std = b64.replace(/-/g, "+").replace(/_/g, "/");
  const padded = std + "=".repeat((4 - (std.length % 4)) % 4);
  const bin = atob(padded);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** Converts a DER ECDSA signature (SEQUENCE{INTEGER r, INTEGER s}) to raw r||s (64 bytes). */
export function derToRaw(der: Uint8Array): Uint8Array<ArrayBuffer> {
  let i = 0;
  if (der[i++] !== 0x30) throw new Error("bad DER: no sequence");
  let len = der[i++];
  if (len & 0x80) i += len & 0x7f; // long-form length (not expected for P-256, but tolerate)
  const readInt = (): Uint8Array => {
    if (der[i++] !== 0x02) throw new Error("bad DER: no integer");
    const n = der[i++];
    let v = der.slice(i, i + n);
    i += n;
    while (v.length > 32 && v[0] === 0) v = v.slice(1); // strip sign padding
    if (v.length > 32) throw new Error("bad DER: integer too long");
    const out = new Uint8Array(32);
    out.set(v, 32 - v.length);
    return out;
  };
  const r = readInt();
  const s = readInt();
  const raw = new Uint8Array(64);
  raw.set(r, 0);
  raw.set(s, 32);
  return raw;
}
