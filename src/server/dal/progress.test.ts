// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeSnapshot } from "@/test/fixtures";
import { createTestDb, insertUser } from "@/test/test-db";
import { deleteProgress, getProgress, saveProgress } from "./progress";

let ctx: Awaited<ReturnType<typeof createTestDb>>;

beforeAll(async () => {
  ctx = await createTestDb();
  await insertUser(ctx.db, "a");
  await insertUser(ctx.db, "b");
});
afterAll(() => ctx.close());

describe("progress DAL", () => {
  it("round-trips a snapshot and bumps the revision", async () => {
    const { db } = ctx;
    expect(await saveProgress(db, "a", "static-website", "aws", 0, makeSnapshot())).toEqual({ ok: true, revision: 1 });
    expect(await saveProgress(db, "a", "static-website", "aws", 1, makeSnapshot("static-website", "aws", { answers: { x: "y" } }))).toEqual({
      ok: true,
      revision: 2,
    });
    const record = await getProgress(db, "a", "static-website", "aws");
    expect(record?.revision).toBe(2);
    expect(record?.snapshot.answers).toEqual({ x: "y" });
    expect(record?.snapshot.revision).toBe(2);
    expect(record?.snapshot).not.toHaveProperty("dirty");
  });

  it("rejects a stale base revision with the server copy", async () => {
    const result = await saveProgress(ctx.db, "a", "static-website", "aws", 1, makeSnapshot());
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.current?.revision).toBe(2);
    }
  });

  it("keeps users apart", async () => {
    const { db } = ctx;
    expect(await getProgress(db, "b", "static-website", "aws")).toBeNull();
    // B writing with A's revision creates B's own row; A's is untouched.
    expect(await saveProgress(db, "b", "static-website", "aws", 2, makeSnapshot("static-website", "aws", { answers: { b: "b" } }))).toEqual({
      ok: true,
      revision: 1,
    });
    expect((await getProgress(db, "a", "static-website", "aws"))?.snapshot.answers).toEqual({ x: "y" });
    await deleteProgress(db, "b", "static-website", "aws");
    expect(await getProgress(db, "a", "static-website", "aws")).not.toBeNull();
    expect(await getProgress(db, "b", "static-website", "aws")).toBeNull();
  });
});