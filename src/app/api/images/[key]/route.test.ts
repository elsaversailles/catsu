// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "@/test/fixtures";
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
import { GET, PUT } from "./route";

const key = "project:static-website-aws:task-1";
const ctx = (k = key) => ({ params: Promise.resolve({ key: encodeURIComponent(k) }) }) as unknown as Parameters<typeof GET>[1];
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const put = (body: Uint8Array, headers: Record<string, string> = { "content-type": "image/jpeg" }, options = {}, k = key) =>
  PUT(apiRequest("PUT", `/api/images/${encodeURIComponent(k)}`, body, { headers, ...options }), ctx(k));

describe("/api/images/[key]", () => {
  it("returns 401 without a session and 403 for a foreign Origin", async () => {
    h.userId = null;
    expect((await put(jpeg)).status).toBe(401);
    expect((await GET(apiRequest("GET", "/api/images/x"), ctx())).status).toBe(401);
    h.userId = "a";
    expect((await put(jpeg, undefined, { origin: "https://evil.example" })).status).toBe(403);
  });

  it("stores a JPEG and returns the same bytes with cache headers", async () => {
    expect((await put(jpeg)).status).toBe(204);
    const res = await GET(apiRequest("GET", "/api/images/x"), ctx());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(res.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(jpeg);
  });

  it("hides user A's image from user B", async () => {
    h.userId = "b";
    expect((await GET(apiRequest("GET", "/api/images/x"), ctx())).status).toBe(404);
  });

  it("rejects bad keys, wrong types, non-JPEG bytes and oversize images", async () => {
    expect((await put(jpeg, undefined, {}, "bad key")).status).toBe(400);
    expect((await put(jpeg, { "content-type": "image/png" })).status).toBe(415);
    expect((await put(new Uint8Array([1, 2, 3, 4]))).status).toBe(400);
    const big = new Uint8Array(1024 * 1024 + 1);
    big.set([0xff, 0xd8, 0xff]);
    expect((await put(big)).status).toBe(413);
  });
});