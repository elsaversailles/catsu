// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest, makeSnapshot, ORIGIN } from "@/test/fixtures";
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
import { DELETE, GET, PUT } from "./route";

const path = "/api/progress/static-website/aws";
const ctx = (labId = "static-website", provider = "aws") =>
  ({ params: Promise.resolve({ labId, provider }) }) as unknown as Parameters<typeof GET>[1];
const put = (body: unknown, options?: Parameters<typeof apiRequest>[3], c = ctx()) =>
  PUT(apiRequest("PUT", path, body, options), c);

describe("/api/progress/[labId]/[provider]", () => {
  it("returns 401 without a session", async () => {
    h.userId = null;
    expect((await GET(apiRequest("GET", path), ctx())).status).toBe(401);
    expect((await put({ baseRevision: 0, snapshot: makeSnapshot() })).status).toBe(401);
    expect((await DELETE(apiRequest("DELETE", path), ctx())).status).toBe(401);
  });

  it("returns 403 for a missing or foreign Origin on non-GET", async () => {
    const body = { baseRevision: 0, snapshot: makeSnapshot() };
    expect((await put(body, { origin: null })).status).toBe(403);
    expect((await put(body, { origin: "https://evil.example" })).status).toBe(403);
    expect((await DELETE(apiRequest("DELETE", path, undefined, { origin: "https://evil.example" }), ctx())).status).toBe(403);
  });

  it("round-trips a PUT then GET for the same user", async () => {
    expect(ORIGIN).toBe("http://localhost:3000");
    const saved = await put({ baseRevision: 0, snapshot: makeSnapshot() });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ revision: 1 });
    const res = await GET(apiRequest("GET", path), ctx());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.revision).toBe(1);
    expect(body.snapshot.answers).toEqual({ "task-1": "an answer" });
  });

  it("gives user B a 404 and lets B write without touching A", async () => {
    h.userId = "b";
    expect((await GET(apiRequest("GET", path), ctx())).status).toBe(404);
    const saved = await put({ baseRevision: 1, snapshot: makeSnapshot("static-website", "aws", { answers: { b: "b" } }) });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ revision: 1 });
    h.userId = "a";
    const body = await (await GET(apiRequest("GET", path), ctx())).json();
    expect(body.snapshot.answers).toEqual({ "task-1": "an answer" });
  });

  it("returns 409 with the server copy on a stale revision", async () => {
    const res = await put({ baseRevision: 0, snapshot: makeSnapshot() });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.revision).toBe(1);
    expect(body.snapshot.answers).toEqual({ "task-1": "an answer" });
  });

  it("returns 400 for an unknown lab, a bad provider and a mismatched snapshot", async () => {
    const body = { baseRevision: 0, snapshot: makeSnapshot() };
    expect((await put(body, undefined, ctx("nope"))).status).toBe(400);
    expect((await put(body, undefined, ctx("static-website", "gcp"))).status).toBe(400);
    expect((await put({ baseRevision: 0, snapshot: makeSnapshot("secure-account", "aws") })).status).toBe(400);
    expect((await put({ baseRevision: "x" })).status).toBe(400);
  });

  it("returns 413 for an oversize snapshot", async () => {
    const big = makeSnapshot("static-website", "aws", { sim: { blob: "x".repeat(300 * 1024) } });
    expect((await put({ baseRevision: 1, snapshot: big })).status).toBe(413);
  });

  it("returns 413 when the snapshot is over the limit but the body is within the envelope", async () => {
    const big = makeSnapshot("static-website", "aws", { sim: { blob: "x".repeat(258 * 1024) } });
    expect((await put({ baseRevision: 1, snapshot: big })).status).toBe(413);
  });

  it("requires a JSON content type", async () => {
    const res = await PUT(apiRequest("PUT", path, undefined, { headers: { "content-type": "text/plain" } }), ctx());
    expect(res.status).toBe(415);
  });

  it("DELETE removes the row", async () => {
    expect((await DELETE(apiRequest("DELETE", path), ctx())).status).toBe(204);
    expect((await GET(apiRequest("GET", path), ctx())).status).toBe(404);
  });
});