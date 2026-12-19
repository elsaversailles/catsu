import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { S3Console } from "@/components/console/s3-console";
import { fillReflection, guide, renderConsole, type User } from "@/components/console/test-helpers";
import type { AccountValue } from "@/lib/account/account-provider";
import { OWNER_KEY } from "@/lib/account/local-data";
import {
  createBucket,
  createInitialSimState,
  labTasks,
  policyTemplate,
  putBucketPolicy,
  recordVisit,
  setBlockPublicAccess,
  setWebsiteHosting,
  uploadIndexPage,
  type S3SimState,
  type SimResult,
} from "@/lib/console/s3-sim";
import { readLocalSnapshot, writeLocalSnapshot, type LabSnapshot } from "@/lib/progress/lab-snapshot";
import { CloudLab } from "./cloud-console";

vi.mock("@/lib/capture", () => ({
  captureTarget: () => document.body,
  captureElement: vi.fn(async () => "data:image/jpeg;base64,SCREENSHOT"),
}));

const account = vi.hoisted(() => ({ value: null as AccountValue | null }));
vi.mock("@/lib/account/account-provider", () => ({ useAccount: () => account.value }));

const USER_ID = "user-1";
const BUCKET = "ana-portfolio-site";
const NOW = "2026-01-01T00:00:00.000Z";
const lab = <CloudLab labId="static-website" provider="aws" tour={false} console={S3Console} />;

const unwrap = (result: SimResult): S3SimState => {
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.state;
};
const withBucket = () =>
  unwrap(createBucket(createInitialSimState(), { name: BUCKET, region: "us-east-1", blockPublicAccess: true }, NOW));

function finishedSim(): S3SimState {
  let state = withBucket();
  state = unwrap(uploadIndexPage(state, BUCKET, { siteTitle: "Ana", tagline: "Cloud learner", storageClass: "STANDARD" }, NOW));
  state = unwrap(setWebsiteHosting(state, BUCKET, { enabled: true, indexDocument: "index.html" }));
  state = unwrap(setBlockPublicAccess(state, BUCKET, false));
  state = unwrap(putBucketPolicy(state, BUCKET, policyTemplate(BUCKET)));
  return recordVisit(state, BUCKET);
}

function snapshot(overrides: Partial<LabSnapshot>): LabSnapshot {
  return {
    format: 1,
    labId: "static-website",
    provider: "aws",
    stateVersion: 1,
    sim: createInitialSimState(),
    answers: {},
    reflection: { intro: "", hardest: "", rewarding: "" },
    startedAt: 1,
    captured: [],
    place: "service",
    recent: ["s3"],
    updatedAt: 1,
    revision: 0,
    dirty: false,
    ...overrides,
  };
}

type Reply = { status: number; body?: unknown };
interface Call {
  method: string;
  url: string;
  body: unknown;
}
let calls: Call[] = [];
let getReply: Reply = { status: 404 };
let putReplies: Reply[] = [];

const progressCalls = (method: string) =>
  calls.filter((call) => call.method === method && call.url.startsWith("/api/progress/"));

beforeEach(() => {
  calls = [];
  getReply = { status: 404 };
  putReplies = [];
  account.value = {
    status: "signed-in",
    user: { id: USER_ID, name: "Ana", email: "ana@example.com", image: null },
    signIn: vi.fn(async () => {}),
    signOut: vi.fn(async () => true),
  };
  // This browser already belongs to the account, so no import dialog appears.
  window.localStorage.setItem(OWNER_KEY, USER_ID);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ method, url: input, body: init?.body ? JSON.parse(init.body as string) : null });
      let reply: Reply = { status: 200, body: {} };
      if (input === "/api/portfolio" && method === "GET") {
        reply = { status: 200, body: { profile: null, projects: [] } };
      } else if (input.startsWith("/api/progress/")) {
        if (method === "GET") {
          reply = getReply;
        } else if (method === "PUT") {
          reply = putReplies.shift() ?? { status: 200, body: { revision: 1 } };
        } else {
          reply = { status: 204 };
        }
      }
      return new Response(reply.status === 204 ? null : JSON.stringify(reply.body ?? {}), { status: reply.status });
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function createBucketInConsole(user: User) {
  await user.click(screen.getAllByRole("button", { name: /Amazon S3/ })[0]);
  await user.click(screen.getAllByRole("button", { name: "Create bucket" })[0]);
  await user.type(screen.getByRole("textbox", { name: "Bucket name" }), BUCKET);
  await user.click(screen.getByRole("button", { name: "Create bucket" }));
}

describe("lab progress in the account", () => {
  it("resumes from the account when its copy is newer", async () => {
    writeLocalSnapshot(snapshot({ updatedAt: 1, place: "home", recent: [] }));
    getReply = {
      status: 200,
      body: {
        snapshot: snapshot({ sim: withBucket(), updatedAt: 5, revision: 4 }),
        revision: 4,
      },
    };
    renderConsole(lab);
    expect(await screen.findByRole("button", { name: BUCKET })).toBeInTheDocument();
    expect(readLocalSnapshot("static-website", "aws")?.revision).toBe(4);
    expect(progressCalls("PUT")).toHaveLength(0);
  });

  it("resumes a newer unsynced copy from this browser and sends it", async () => {
    writeLocalSnapshot(snapshot({ sim: withBucket(), updatedAt: 10, revision: 3, dirty: true }));
    getReply = { status: 200, body: { snapshot: snapshot({ updatedAt: 5, revision: 3 }), revision: 3 } };
    putReplies = [{ status: 200, body: { revision: 4 } }];
    renderConsole(lab);
    expect(await screen.findByRole("button", { name: BUCKET })).toBeInTheDocument();
    expect(await guide().findByText("Saved to your account")).toBeInTheDocument();
    const [put] = progressCalls("PUT");
    expect(put.body).toMatchObject({ baseRevision: 3, snapshot: { updatedAt: 10 } });
    expect(readLocalSnapshot("static-website", "aws")).toMatchObject({ revision: 4, dirty: false });
  });

  it("sends one PUT after changes settle", async () => {
    renderConsole(lab);
    await screen.findByRole("heading", { level: 1, name: /Console Home/ });
    // Real timers: Cloudscape and user-event stall under fake ones. The opening
    // of S3 and the new bucket are two changes; they must arrive as one PUT.
    const user = userEvent.setup();
    await createBucketInConsole(user);
    expect(progressCalls("PUT")).toHaveLength(0);
    await vi.waitFor(() => expect(progressCalls("PUT")).toHaveLength(1), { timeout: 5000 });
    await act(() => new Promise((resolve) => setTimeout(resolve, 2500)));
    const puts = progressCalls("PUT");
    expect(puts).toHaveLength(1);
    expect(puts[0].body).toMatchObject({ baseRevision: 0, snapshot: { sim: { buckets: [{ name: BUCKET }] } } });
  });

  it("shows the conflict banner and keeps this version over the other one", async () => {
    putReplies = [
      { status: 409, body: { snapshot: snapshot({ updatedAt: 20, revision: 7 }), revision: 7 } },
      { status: 200, body: { revision: 8 } },
    ];
    const user = userEvent.setup();
    renderConsole(lab);
    await screen.findByRole("heading", { level: 1, name: /Console Home/ });
    await createBucketInConsole(user);
    expect(
      await guide().findByText("This lab was changed in another tab or device.", {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    await user.click(guide().getByRole("button", { name: "Keep this version" }));
    expect(await guide().findByText("Saved to your account")).toBeInTheDocument();
    const puts = progressCalls("PUT");
    expect(puts).toHaveLength(2);
    expect(puts[1].body).toMatchObject({ baseRevision: 7 });
  });

  it("asks the learner to sign in again when the session has ended", async () => {
    getReply = { status: 401, body: { error: "Unauthorized" } };
    renderConsole(lab);
    await screen.findByRole("complementary", { name: "Lab guide" });
    expect(
      await guide().findByText(/You're signed out\. Sign in to save this lab to your account\./),
    ).toBeInTheDocument();
    expect(guide().getByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });

  it("deletes the account's copy when the lab is finished", async () => {
    const sim = finishedSim();
    const answers = Object.fromEntries(
      labTasks(sim).map((task, index) => [task.id, `Answer ${index + 1}: what I learned in this step.`]),
    );
    getReply = { status: 200, body: { snapshot: snapshot({ sim, answers, updatedAt: 5, revision: 2 }), revision: 2 } };
    const user = userEvent.setup();
    renderConsole(lab);
    await screen.findByRole("complementary", { name: "Lab guide" });
    expect(guide().getByText("6 of 6 tasks complete")).toBeInTheDocument();
    await fillReflection(user);
    await user.click(guide().getByRole("button", { name: "Finish lab and create project" }));
    await screen.findByRole("heading", { name: "Your project page is ready." });
    await vi.waitFor(() => expect(progressCalls("DELETE")).toHaveLength(1));
    expect(readLocalSnapshot("static-website", "aws")).toBeNull();
  });
});
