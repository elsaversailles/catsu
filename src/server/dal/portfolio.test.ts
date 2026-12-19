// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeProject, makeSnapshot } from "@/test/fixtures";
import { createTestDb, insertUser } from "@/test/test-db";
import { putImage, getImage } from "./images";
import { clearPortfolio, getPortfolio, importLocalData, saveProfile, saveProject } from "./portfolio";
import { getProgress, saveProgress } from "./progress";

let ctx: Awaited<ReturnType<typeof createTestDb>>;

beforeAll(async () => {
  ctx = await createTestDb();
  await insertUser(ctx.db, "a");
  await insertUser(ctx.db, "b");
});
afterAll(() => ctx.close());

describe("portfolio DAL", () => {
  it("saves, replaces by id, and orders by completion", async () => {
    const { db } = ctx;
    await saveProject(db, "a", makeProject("static-website", "aws", { projectTitle: "old" }));
    await saveProject(db, "a", makeProject("static-website", "aws", { projectTitle: "new" }));
    await saveProject(db, "a", makeProject("secure-account", "aws", { completedAt: "2026-02-01T00:00:00.000Z" }));
    const { projects, profile } = await getPortfolio(db, "a");
    expect(profile).toBeNull();
    expect(projects.map((p) => p.id)).toEqual(["secure-account-aws", "static-website-aws"]);
    expect(projects[1].projectTitle).toBe("new");
  });

  it("does not show one user's data to another", async () => {
    await saveProfile(ctx.db, "a", { displayName: "A", headline: "h" });
    expect(await getPortfolio(ctx.db, "b")).toEqual({ profile: null, projects: [] });
  });

  it("import keeps the newer project and never overwrites an existing profile", async () => {
    const { db } = ctx;
    const result = await importLocalData(db, "a", {
      profile: { displayName: "Imported", headline: "x" },
      projects: [
        makeProject("static-website", "aws", { projectTitle: "older", completedAt: "2025-01-01T00:00:00.000Z" }),
        makeProject("budget-alerts", "aws", { completedAt: "2026-03-01T00:00:00.000Z" }),
      ],
      labs: [],
    });
    expect(result).toEqual({ projects: 1, labs: 0 });
    const { projects, profile } = await getPortfolio(db, "a");
    expect(profile?.displayName).toBe("A");
    expect(projects.find((p) => p.id === "static-website-aws")?.projectTitle).toBe("new");
    expect(projects.some((p) => p.id === "budget-alerts-aws")).toBe(true);

    const newer = await importLocalData(db, "a", {
      projects: [makeProject("static-website", "aws", { projectTitle: "newest", completedAt: "2027-01-01T00:00:00.000Z" })],
      labs: [],
    });
    expect(newer.projects).toBe(1);
    expect((await getPortfolio(db, "a")).projects.find((p) => p.id === "static-website-aws")?.projectTitle).toBe("newest");
  });

  it("import takes the profile when the account has none, and merges labs by updatedAt", async () => {
    const { db } = ctx;
    await importLocalData(db, "b", {
      profile: { displayName: "B", headline: "" },
      projects: [],
      labs: [makeSnapshot("static-website", "aws", { updatedAt: 5_000 })],
    });
    expect((await getPortfolio(db, "b")).profile?.displayName).toBe("B");
    const older = await importLocalData(db, "b", {
      projects: [],
      labs: [makeSnapshot("static-website", "aws", { updatedAt: 4_000, answers: { z: "z" } })],
    });
    expect(older.labs).toBe(0);
    const newer = await importLocalData(db, "b", {
      projects: [],
      labs: [makeSnapshot("static-website", "aws", { updatedAt: 6_000, answers: { z: "z" } })],
    });
    expect(newer.labs).toBe(1);
    const record = await getProgress(db, "b", "static-website", "aws");
    expect(record?.revision).toBe(2);
    expect(record?.snapshot.answers).toEqual({ z: "z" });
  });

  it("clearPortfolio removes projects, profile and images for that user only", async () => {
    const { db } = ctx;
    await putImage(db, "a", "project:static-website-aws:t1", new Uint8Array([0xff, 0xd8, 0xff]));
    await putImage(db, "b", "project:static-website-aws:t1", new Uint8Array([0xff, 0xd8, 0xff]));
    await saveProgress(db, "a", "static-website", "aws", 0, makeSnapshot());
    await clearPortfolio(db, "a");
    expect(await getPortfolio(db, "a")).toEqual({ profile: null, projects: [] });
    expect(await getImage(db, "a", "project:static-website-aws:t1")).toBeNull();
    expect(await getImage(db, "b", "project:static-website-aws:t1")).not.toBeNull();
    expect((await getPortfolio(db, "b")).profile).not.toBeNull();
  });
});