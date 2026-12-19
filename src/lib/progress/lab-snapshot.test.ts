import { describe, expect, it } from "vitest";
import {
  isRestorable,
  LAB_STATE_VERSION,
  matchesShape,
  pickNewer,
  readLocalSnapshot,
  removeLocalSnapshot,
  SNAPSHOT_MAX_BYTES,
  snapshotKey,
  writeLocalSnapshot,
  type LabSnapshot,
} from "./lab-snapshot";

const make = (overrides: Partial<LabSnapshot> = {}): LabSnapshot => ({
  format: 1,
  labId: "static-website",
  provider: "aws",
  stateVersion: 1,
  sim: { buckets: [], siteTitle: "x" },
  answers: { a: "b" },
  reflection: { intro: "", hardest: "", rewarding: "" },
  startedAt: 1,
  captured: ["a"],
  place: "service",
  recent: ["s3"],
  updatedAt: 10,
  revision: 0,
  dirty: true,
  ...overrides,
});

describe("lab snapshot", () => {
  it("round-trips through localStorage and removes", () => {
    const snapshot = make();
    expect(writeLocalSnapshot(snapshot)).toBe(true);
    expect(readLocalSnapshot("static-website", "aws")).toEqual(snapshot);
    removeLocalSnapshot("static-website", "aws");
    expect(readLocalSnapshot("static-website", "aws")).toBeNull();
  });

  it("starts every lab at version 1", () => {
    const versions = Object.values(LAB_STATE_VERSION).flatMap((entry) => Object.values(entry));
    expect(versions).toHaveLength(32);
    expect(versions.every((version) => version === 1)).toBe(true);
  });

  it("rejects a wrong version, labs and providers", () => {
    const fresh = { buckets: [], siteTitle: "" };
    expect(isRestorable(make(), "static-website", "aws", fresh)).toBe(true);
    expect(isRestorable(make({ stateVersion: 99 }), "static-website", "aws", fresh)).toBe(false);
    expect(isRestorable(make(), "static-website", "azure", fresh)).toBe(false);
  });

  it("checks the sim shape", () => {
    const fresh = { buckets: [], siteTitle: "" };
    expect(matchesShape({ buckets: [1], siteTitle: "a" }, fresh)).toBe(true);
    expect(matchesShape({ buckets: [] }, fresh)).toBe(false);
    expect(matchesShape({ buckets: [], siteTitle: "", extra: 1 }, fresh)).toBe(false);
    expect(matchesShape({ buckets: {}, siteTitle: "" }, fresh)).toBe(false);
    expect(matchesShape([], fresh)).toBe(false);
    expect(matchesShape(null, fresh)).toBe(false);
  });

  it("returns null for corrupt or incomplete data", () => {
    window.localStorage.setItem(snapshotKey("static-website", "aws"), "{not json");
    expect(readLocalSnapshot("static-website", "aws")).toBeNull();
    window.localStorage.setItem(snapshotKey("static-website", "aws"), JSON.stringify({ format: 1 }));
    expect(readLocalSnapshot("static-website", "aws")).toBeNull();
  });

  it("picks the newer copy and handles nulls", () => {
    const older = make({ updatedAt: 1 });
    const newer = make({ updatedAt: 2 });
    expect(pickNewer(older, newer)).toBe(newer);
    expect(pickNewer(newer, older)).toBe(newer);
    expect(pickNewer(older, null)).toBe(older);
    expect(pickNewer(null, newer)).toBe(newer);
    expect(pickNewer(null, null)).toBeNull();
  });

  it("does not write an oversized snapshot", () => {
    const big = make({ sim: { blob: "x".repeat(SNAPSHOT_MAX_BYTES) } });
    expect(writeLocalSnapshot(big)).toBe(false);
    expect(readLocalSnapshot("static-website", "aws")).toBeNull();
  });
});
