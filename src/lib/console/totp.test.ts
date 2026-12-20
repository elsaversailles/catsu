import { describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  generateSecret,
  otpauthUri,
  parseOtpauthUri,
  secondsLeft,
  totpCode,
  verifyConsecutiveCodes,
} from "./totp";

// RFC 6238 test secret: the ASCII string "12345678901234567890".
const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

describe("totp", () => {
  it("matches the RFC 6238 test vectors (six digits)", () => {
    expect(totpCode(RFC_SECRET, 59_000)).toBe("287082");
    expect(totpCode(RFC_SECRET, 1_111_111_109_000)).toBe("081804");
    expect(totpCode(RFC_SECRET, 1_234_567_890_000)).toBe("005924");
  });

  it("round-trips base32 and generates usable secrets", () => {
    const secret = generateSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Encode(base32Decode(secret)!)).toBe(secret);
    expect(base32Decode("not base32!")).toBeNull();
  });

  it("counts down the seconds in each 30-second window", () => {
    expect(secondsLeft(0)).toBe(30);
    expect(secondsLeft(29_000)).toBe(1);
    expect(secondsLeft(30_000)).toBe(30);
  });

  it("accepts two consecutive codes, in order, from the last two windows", () => {
    const now = Date.parse("2026-12-20T10:00:45.000Z");
    const earlier = totpCode(RFC_SECRET, now - 30_000);
    const current = totpCode(RFC_SECRET, now);
    expect(verifyConsecutiveCodes(RFC_SECRET, earlier, current, now)).toBe(true);
    expect(verifyConsecutiveCodes(RFC_SECRET, current, earlier, now)).toBe(false);
    expect(verifyConsecutiveCodes(RFC_SECRET, earlier, earlier, now)).toBe(false);
    // Typing the second code a window late still works; two windows late does not.
    expect(verifyConsecutiveCodes(RFC_SECRET, earlier, current, now + 30_000)).toBe(true);
    expect(verifyConsecutiveCodes(RFC_SECRET, earlier, current, now + 90_000)).toBe(false);
  });

  it("builds and parses the link inside the QR code", () => {
    const uri = otpauthUri({ issuer: "Amazon Web Services", account: "root-phone@123456789012", secret: RFC_SECRET });
    expect(uri.startsWith("otpauth://totp/Amazon%20Web%20Services:root-phone%40123456789012?")).toBe(true);
    expect(parseOtpauthUri(uri)).toEqual({
      issuer: "Amazon Web Services",
      account: "root-phone@123456789012",
      secret: RFC_SECRET,
    });
    expect(parseOtpauthUri("https://example.com")).toBeNull();
    expect(parseOtpauthUri("otpauth://totp/x?secret=!!")).toBeNull();
  });
});
