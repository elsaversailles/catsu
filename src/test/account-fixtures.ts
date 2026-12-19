import { vi } from "vitest";
import type { AccountValue } from "@/lib/account/account-provider";
import type { CompletedProject } from "@/lib/labs/types";

export const USER_ID = "user-1";

export function signedInAccount(): AccountValue {
  return {
    status: "signed-in",
    user: { id: USER_ID, name: "Ana", email: "ana@example.com", image: null },
    signIn: vi.fn(async () => {}),
    signOut: vi.fn(async () => true),
  };
}

export function project(overrides: Partial<CompletedProject> = {}): CompletedProject {
  return {
    id: "static-website-aws",
    labId: "static-website",
    labNumber: 1,
    labTitle: "Host a static website",
    provider: "aws",
    providerName: "AWS",
    serviceName: "Amazon S3",
    projectTitle: "Hosting my first website on Amazon S3",
    completedAt: "2026-01-01T00:00:00.000Z",
    rationale: "Because it is cheap.",
    resources: [],
    examTopics: [],
    ...overrides,
  };
}

export interface FetchCall {
  method: string;
  url: string;
  body: unknown;
}

/** Stubs `fetch`. `reply` picks the response; every request is recorded in the returned list. */
export function stubFetch(reply: (call: FetchCall) => { status: number; body?: unknown }) {
  const calls: FetchCall[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const call = {
        method: init?.method ?? "GET",
        url: input,
        body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
      };
      calls.push(call);
      const { status, body } = reply(call);
      return new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status });
    }),
  );
  return calls;
}