// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest, makeProject, makeSnapshot } from "@/test/fixtures";
import { createTestDb, insertUser } from "@/test/test-db";

const h = vi.hoisted(() => ({ db: null as unknown, userId: null as string | null }));

vi.mock("@/server/env", () => ({ getEnv: () => ({ BETTER_AUTH_URL: "http://localhost:3000" }) }));
vi.mock("@/server/db/client", () => ({ getDb: () => h.db }));
vi.mock("@/server/session", async () => {
  const { HttpError } = await import("@/server/http");
  return {
    requireUser: async () => {
      if (!h.userId) {
        throw new HttpError(401, "Not signed in");
      }
      return { id: h.userId };
    },
  };
});

let close: () => Promise<void>;
beforeAll(async () => {
  const test = await createTestDb();
  h.db = test.db;
  close = test.close;
  await insertUser(test.db, "a");
  await insertUser(test.db, "b");
});
afterAll(() => close());
beforeEach(() => {
  h.userId = "a";
});
import { putImage } from "@/server/dal/images";
import type { Db } from "@/server/db/client";
import { POST as importPost } from "./import/route";
import { PUT as profilePut } from "./profile/route";
import { PUT as projectPut } from "./projects/[projectId]/route";
import { DELETE, GET } from "./route";

const projectCtx = (projectId: string) =>
  ({ params: Promise.resolve({ projectId }) }) as unknown as Parameters<typeof projectPut>[1];

describe("/api/portfolio", () => {
  it("returns 401 without a session on every route", async () => {
    h.userId = null;
    expect((await GET(apiRequest("GET", "/api/portfolio"))).status).toBe(401);
    expect((await DELETE(apiRequest("DELETE", "/api/portfolio"))).status).toBe(401);
    expect((await profilePut(apiRequest("PUT", "/api/portfolio/profile", { displayName: "x", headline: "y" }))).status).toBe(401);
    expect((await importPost(apiRequest("POST", "/api/portfolio/import", { projects: [], labs: [] }))).status).toBe(401);
    expect(
      (await projectPut(apiRequest("PUT", "/api/portfolio/projects/static-website-aws", makeProject()), projectCtx("static-website-aws"))).status,
    ).toBe(401);
  });

  it("returns 403 for a foreign Origin", async () => {
    const opts = { origin: "https://evil.example" };
    expect((await DELETE(apiRequest("DELETE", "/api/portfolio", undefined, opts))).status).toBe(403);
    expect((await profilePut(apiRequest("PUT", "/api/portfolio/profile", { displayName: "x", headline: "y" }, opts))).status).toBe(403);
    expect((await importPost(apiRequest("POST", "/api/portfolio/import", { projects: [], labs: [] }, opts))).status).toBe(403);
  });

  it("saves a profile and a project, and reads them back only for that user", async () => {
    expect((await profilePut(apiRequest("PUT", "/api/portfolio/profile", { displayName: "Ada", headline: "Cloud" }))).status).toBe(200);
    expect(
      (await projectPut(apiRequest("PUT", "/api/portfolio/projects/static-website-aws", makeProject()), projectCtx("static-website-aws"))).status,
    ).toBe(200);
    const mine = await (await GET(apiRequest("GET", "/api/portfolio"))).json();
    expect(mine.profile).toEqual({ displayName: "Ada", headline: "Cloud" });
    expect(mine.projects).toHaveLength(1);
    h.userId = "b";
    expect(await (await GET(apiRequest("GET", "/api/portfolio"))).json()).toEqual({ profile: null, projects: [] });
  });

  it("validates project path, body and size", async () => {
    const put = (id: string, body: unknown) =>
      projectPut(apiRequest("PUT", `/api/portfolio/projects/${id}`, body), projectCtx(id));
    expect((await put("secure-account-aws", makeProject())).status).toBe(400);
    expect((await put("static-website-aws", makeProject("static-website", "aws", { id: "wrong" }))).status).toBe(400);
    expect((await put("static-website-aws", { nope: true })).status).toBe(400);
    expect((await put("static-website-aws", makeProject("static-website", "aws", { rationale: "x".repeat(70 * 1024) }))).status).toBe(413);
  });

  it("import merges and reports counts; oversize import is 413", async () => {
    h.userId = "b";
    const res = await importPost(
      apiRequest("POST", "/api/portfolio/import", {
        profile: { displayName: "B", headline: "" },
        projects: [makeProject()],
        labs: [makeSnapshot("secure-account", "aws")],
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ imported: { projects: 1, labs: 1 } });
    const again = await importPost(
      apiRequest("POST", "/api/portfolio/import", { projects: [makeProject()], labs: [makeSnapshot("secure-account", "aws")] }),
    );
    expect(await again.json()).toEqual({ imported: { projects: 0, labs: 0 } });
    const big = await importPost(
      apiRequest("POST", "/api/portfolio/import", { projects: [], labs: [makeSnapshot("secure-account", "aws", { sim: "x".repeat(2.1 * 1024 * 1024) })] }),
    );
    expect(big.status).toBe(413);
  });

  it("DELETE removes projects, profile and images", async () => {
    h.userId = "b";
    await putImage(h.db as Db, "b", "project:static-website-aws:t1", new Uint8Array([0xff, 0xd8, 0xff]));
    expect((await DELETE(apiRequest("DELETE", "/api/portfolio"))).status).toBe(204);
    expect(await (await GET(apiRequest("GET", "/api/portfolio"))).json()).toEqual({ profile: null, projects: [] });
    const { getImage } = await import("@/server/dal/images");
    expect(await getImage(h.db as Db, "b", "project:static-website-aws:t1")).toBeNull();
  });
});