/**
 * Time-based one-time passwords (RFC 6238) for the MFA lab. The same maths a
 * real authenticator app runs, so codes from the simulated phone match what the
 * simulated console expects. Synchronous, so the simulator can stay pure.
 */

export const TOTP_STEP_SECONDS = 30;
const DIGITS = 6;
const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/* ---------------------------------------------------------------------- */
/* Base32 (RFC 4648), the encoding authenticator apps use for secrets     */
/* ---------------------------------------------------------------------- */

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(text: string): Uint8Array | null {
  const clean = text.replace(/[\s=]/g, "").toUpperCase();
  if (!clean || /[^A-Z2-7]/.test(clean)) {
    return null;
  }
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of clean) {
    value = (value << 5) | BASE32_ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Uint8Array.from(bytes);
}

/** A random 160-bit secret, the size AWS and most services issue. */
export function generateSecret(): string {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  return base32Encode(bytes);
}

/* ---------------------------------------------------------------------- */
/* SHA-1 and HMAC-SHA-1                                                   */
/* ---------------------------------------------------------------------- */

const rotateLeft = (value: number, shift: number) => (value << shift) | (value >>> (32 - shift));

function sha1(message: Uint8Array): Uint8Array {
  const paddedLength = Math.ceil((message.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(message);
  padded[message.length] = 0x80;
  const view = new DataView(padded.buffer);
  const bitLength = message.length * 8;
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 2 ** 32));
  view.setUint32(paddedLength - 4, bitLength >>> 0);

  let h0 = 0x67452301;
  let h1 = 0xefcdab89;
  let h2 = 0x98badcfe;
  let h3 = 0x10325476;
  let h4 = 0xc3d2e1f0;
  const w = new Uint32Array(80);

  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4);
    }
    for (let i = 16; i < 80; i += 1) {
      w[i] = rotateLeft(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    for (let i = 0; i < 80; i += 1) {
      let f: number;
      let k: number;
      if (i < 20) {
        f = (b & c) | (~b & d);
        k = 0x5a827999;
      } else if (i < 40) {
        f = b ^ c ^ d;
        k = 0x6ed9eba1;
      } else if (i < 60) {
        f = (b & c) | (b & d) | (c & d);
        k = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        k = 0xca62c1d6;
      }
      const next = (rotateLeft(a, 5) + f + e + k + w[i]) | 0;
      e = d;
      d = c;
      c = rotateLeft(b, 30);
      b = a;
      a = next;
    }
    h0 = (h0 + a) | 0;
    h1 = (h1 + b) | 0;
    h2 = (h2 + c) | 0;
    h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0;
  }

  const digest = new Uint8Array(20);
  const out = new DataView(digest.buffer);
  [h0, h1, h2, h3, h4].forEach((word, index) => out.setUint32(index * 4, word >>> 0));
  return digest;
}

function hmacSha1(key: Uint8Array, message: Uint8Array): Uint8Array {
  const block = new Uint8Array(64);
  block.set(key.length > 64 ? sha1(key) : key);
  const inner = new Uint8Array(64 + message.length);
  const outer = new Uint8Array(64 + 20);
  for (let i = 0; i < 64; i += 1) {
    inner[i] = block[i] ^ 0x36;
    outer[i] = block[i] ^ 0x5c;
  }
  inner.set(message, 64);
  outer.set(sha1(inner), 64);
  return sha1(outer);
}

/* ---------------------------------------------------------------------- */
/* TOTP                                                                   */
/* ---------------------------------------------------------------------- */

/** The 30-second window a moment falls in. */
export const timeStep = (atMs: number) => Math.floor(atMs / 1000 / TOTP_STEP_SECONDS);

/** Whole seconds until the current code changes (1 to 30). */
export const secondsLeft = (atMs: number) => TOTP_STEP_SECONDS - (Math.floor(atMs / 1000) % TOTP_STEP_SECONDS);

function codeForStep(key: Uint8Array, step: number): string {
  const counter = new Uint8Array(8);
  const view = new DataView(counter.buffer);
  view.setUint32(0, Math.floor(step / 2 ** 32));
  view.setUint32(4, step >>> 0);
  const hash = hmacSha1(key, counter);
  const offset = hash[19] & 0x0f;
  const binary =
    ((hash[offset] & 0x7f) << 24) | (hash[offset + 1] << 16) | (hash[offset + 2] << 8) | hash[offset + 3];
  return String(binary % 10 ** DIGITS).padStart(DIGITS, "0");
}

/** The six-digit code an authenticator app shows for `secret` at a moment. */
export function totpCode(secret: string, atMs: number): string {
  const key = base32Decode(secret);
  return key ? codeForStep(key, timeStep(atMs)) : "------";
}

/**
 * True when `code1` and `code2` are two consecutive codes, in order. AWS asks
 * for both so it knows the device keeps the right time. The pair may come from
 * up to two windows ago, which leaves room to type the second code.
 */
export function verifyConsecutiveCodes(secret: string, code1: string, code2: string, atMs: number): boolean {
  const key = base32Decode(secret);
  if (!key) {
    return false;
  }
  const now = timeStep(atMs);
  for (let first = now - 2; first <= now - 1; first += 1) {
    if (codeForStep(key, first) === code1 && codeForStep(key, first + 1) === code2) {
      return true;
    }
  }
  return false;
}

/* ---------------------------------------------------------------------- */
/* otpauth:// links, the payload inside an authenticator QR code          */
/* ---------------------------------------------------------------------- */

export interface OtpAccount {
  issuer: string;
  account: string;
  secret: string;
}

export function otpauthUri({ issuer, account, secret }: OtpAccount): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  const query = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: String(DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

/** Reads an otpauth:// link back into an account, or null when it isn't a valid TOTP link. */
export function parseOtpauthUri(uri: string): OtpAccount | null {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return null;
  }
  if (url.protocol !== "otpauth:" || url.hostname !== "totp") {
    return null;
  }
  const secret = url.searchParams.get("secret") ?? "";
  if (!base32Decode(secret)) {
    return null;
  }
  const label = decodeURIComponent(url.pathname.replace(/^\//, ""));
  const separator = label.indexOf(":");
  const issuer = url.searchParams.get("issuer") ?? (separator >= 0 ? label.slice(0, separator) : "");
  const account = (separator >= 0 ? label.slice(separator + 1) : label).trim();
  return { issuer: issuer.trim(), account, secret };
}
