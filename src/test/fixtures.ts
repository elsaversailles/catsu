import type { CompletedProject, LabId, Provider } from "@/lib/labs/types";
import type { LabSnapshot } from "@/lib/progress/lab-snapshot";

export const ORIGIN = "http://localhost:3000";

export function makeSnapshot(labId: LabId = "static-website", provider: Provider = "aws", overrides: Partial<LabSnapshot> = {}): LabSnapshot {
  return {
    format: 1,
    labId,
    provider,
    stateVersion: 1,
    sim: { step: 1 },
    answers: { "task-1": "an answer" },
    reflection: { intro: "", hardest: "", rewarding: "" },
    startedAt: 1_000,
    captured: [],
    place: "home",
    recent: [],
    updatedAt: 2_000,
    revision: 0,
    dirty: true,
    ...overrides,
  };
}

export function makeProject(
  labId: LabId = "static-website",
  provider: Provider = "aws",
  overrides: Partial<CompletedProject> = {},
): CompletedProject {
  return {
    id: `${labId}-${provider}`,
    labId,
    labNumber: 1,
    labTitle: "Static website",
    provider,
    providerName: provider === "aws" ? "AWS" : "Azure",
    serviceName: "S3",
    projectTitle: "My site",
    completedAt: "2026-01-01T00:00:00.000Z",
    rationale: "because",
    resources: [{ label: "Bucket", value: "my-bucket" }],
    examTopics: ["S3"],
    ...overrides,
  };
}

export function apiRequest(
  method: string,
  path: string,
  body?: unknown,
  options: { origin?: string | null; headers?: Record<string, string> } = {},
): Request {
  const headers: Record<string, string> = { ...options.headers };
  if (method !== "GET" && options.origin !== null) {
    headers.origin = options.origin ?? ORIGIN;
  }
  let payload: BodyInit | undefined;
  if (body instanceof Uint8Array) {
    payload = body as BodyInit;
  } else if (body !== undefined) {
    headers["content-type"] ??= "application/json";
    payload = JSON.stringify(body);
  }
  return new Request(`${ORIGIN}${path}`, { method, headers, body: payload });
}