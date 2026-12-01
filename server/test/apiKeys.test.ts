import { describe, expect, it } from "vitest";
import { generateApiKey, hashApiKey, isWellFormedApiKey, sameHash } from "../src/core/auth.ts";

describe("agency API keys", () => {
  it("generates well-formed, unique keys", () => {
    const a = generateApiKey();
    const b = generateApiKey();
    expect(isWellFormedApiKey(a)).toBe(true);
    expect(a).not.toBe(b);
  });

  it("hashes deterministically to 64 hex chars and never returns the key", () => {
    const k = generateApiKey();
    expect(hashApiKey(k)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashApiKey(k)).toBe(hashApiKey(k));
    expect(hashApiKey(k)).not.toContain(k);
  });

  it("rejects malformed keys before any lookup", () => {
    for (const bad of ["", "ccc_", "abc", `ccc_${"x".repeat(42)}`, `ccc_${"x".repeat(43)}'; drop table x;--`]) {
      expect(isWellFormedApiKey(bad)).toBe(false);
    }
  });

  it("compares hashes in constant time and handles length mismatch", () => {
    const h = hashApiKey(generateApiKey());
    expect(sameHash(h, h)).toBe(true);
    expect(sameHash(h, hashApiKey(generateApiKey()))).toBe(false);
    expect(sameHash(h, "ab")).toBe(false);
  });
});
