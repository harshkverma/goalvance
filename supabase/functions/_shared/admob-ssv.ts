export const ADMOB_KEYS_URL =
  "https://www.gstatic.com/admob/reward/verifier-keys.json";

type KeySet = {
  keys: { keyId: number; base64: string }[];
};

let cache: {
  at: number;
  keys: Map<string, CryptoKey>;
} | null = null;

export async function loadKeys(
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
): Promise<Map<string, CryptoKey>> {
  if (cache && now - cache.at < 6 * 3600_000) {
    return cache.keys;
  }

  const res = await fetchImpl(ADMOB_KEYS_URL);

  if (!res.ok) {
    throw new Error(
      `failed to fetch AdMob keys: ${res.status}`,
    );
  }

  const set = (await res.json()) as KeySet;
  const keys = new Map<string, CryptoKey>();

  for (const k of set.keys) {
    keys.set(
      String(k.keyId),
      await importSpki(k.base64),
    );
  }

  cache = { at: now, keys };

  return keys;
}

export function _resetKeyCache() {
  cache = null;
}

export async function importSpki(
  b64: string,
): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "spki",
    b64ToBytes(b64),
    {
      name: "ECDSA",
      namedCurve: "P-256",
    },
    false,
    ["verify"],
  );
}

export type SsvPayload = {
  userId: string;
  transactionId: string;
  rewardAmount: number;
  timestamp: number;
  adUnit: string;
};

export async function verifySsv(
  url: URL,
  keys: Map<string, CryptoKey>,
  opts: {
    maxAgeMs?: number;
    now?: number;
  } = {},
): Promise<SsvPayload> {
  const raw = url.search.startsWith("?")
    ? url.search.slice(1)
    : url.search;

  const sigIdx = raw.indexOf("&signature=");

  if (sigIdx < 0) {
    throw new Error("missing signature");
  }

  // Preserve the original parameter order.
  // Decode once to match Google's signed message.
  const message = decodeURIComponent(
    raw.slice(0, sigIdx),
  );

  const signedParams = new URLSearchParams(
    raw.slice(0, sigIdx),
  );

  const signatureParams = new URLSearchParams(
    raw.slice(sigIdx + 1),
  );

  const signature = signatureParams.get("signature");
  const keyId = signatureParams.get("key_id");

  if (
    !signature ||
    !keyId ||
    Array.from(signatureParams.keys()).join(",") !==
      "signature,key_id"
  ) {
    throw new Error("invalid signature parameters");
  }

  const key = keys.get(keyId);

  if (!key) {
    throw new Error(`unknown key_id ${keyId}`);
  }

  const rawSignature = derToRaw(
    b64ToBytes(signature),
  );

  const verified = await crypto.subtle.verify(
    {
      name: "ECDSA",
      hash: "SHA-256",
    },
    key,
    rawSignature,
    new TextEncoder().encode(message),
  );

  if (!verified) {
    throw new Error("invalid signature");
  }

  // Ensure encoded delimiters cannot introduce
  // ambiguous signed reward parameters.
  const decodedParams = new URLSearchParams(message);

  for (const name of [
    "user_id",
    "transaction_id",
    "reward_amount",
    "timestamp",
    "ad_unit",
  ]) {
    const original = signedParams.getAll(name);
    const decoded = decodedParams.getAll(name);

    if (
      original.length > 1 ||
      decoded.length !== original.length ||
      decoded[0] !== original[0]
    ) {
      throw new Error("ambiguous callback parameters");
    }
  }

  const timestampValue = signedParams.get("timestamp");
  const timestamp = Number(timestampValue);
  const now = opts.now ?? Date.now();

  if (
    !timestampValue ||
    !Number.isFinite(timestamp) ||
    Math.abs(now - timestamp) >
      (opts.maxAgeMs ?? 3600_000)
  ) {
    throw new Error("stale callback");
  }

  return {
    userId: signedParams.get("user_id") ?? "",
    transactionId:
      signedParams.get("transaction_id") ?? "",
    rewardAmount: Number(
      signedParams.get("reward_amount") ?? 0,
    ),
    timestamp,
    adUnit: signedParams.get("ad_unit") ?? "",
  };
}

export function b64ToBytes(
  b64: string,
): Uint8Array<ArrayBuffer> {
  const std = b64
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  const padded =
    std + "=".repeat((4 - (std.length % 4)) % 4);

  const bin = atob(padded);

  return Uint8Array.from(
    bin,
    (c) => c.charCodeAt(0),
  );
}

export function derToRaw(
  der: Uint8Array,
): Uint8Array<ArrayBuffer> {
  let i = 0;

  if (der[i++] !== 0x30) {
    throw new Error("bad DER: no sequence");
  }

  const len = der[i++];

  if (len & 0x80) {
    i += len & 0x7f;
  }

  const readInt = (): Uint8Array => {
    if (der[i++] !== 0x02) {
      throw new Error("bad DER: no integer");
    }

    const n = der[i++];
    let v = der.slice(i, i + n);

    i += n;

    while (v.length > 32 && v[0] === 0) {
      v = v.slice(1);
    }

    if (v.length > 32) {
      throw new Error("bad DER: integer too long");
    }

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