import type { LabId, Provider } from "@/lib/labs/types";
import type { LabSnapshot } from "@/lib/progress/lab-snapshot";

export const LOAD_TIMEOUT_MS = 5000;

const url = (labId: LabId, provider: Provider) => `/api/progress/${labId}/${provider}`;

export type LoadResult =
  | { status: "found"; snapshot: LabSnapshot; revision: number }
  | { status: "none" }
  | { status: "unauthorized" }
  | { status: "error" };

export type SaveResult =
  | { status: "ok"; revision: number }
  | { status: "conflict"; snapshot: LabSnapshot | null; revision: number }
  | { status: "unauthorized" }
  | { status: "error" };

/** The saved copy for this lab, or why there isn't one. Gives up after `timeoutMs`. */
export async function loadRemote(
  labId: LabId,
  provider: Provider,
  timeoutMs = LOAD_TIMEOUT_MS,
): Promise<LoadResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url(labId, provider), { signal: controller.signal });
    if (response.status === 404) {
      return { status: "none" };
    }
    if (response.status === 401) {
      return { status: "unauthorized" };
    }
    if (!response.ok) {
      return { status: "error" };
    }
    const body = (await response.json()) as { snapshot: LabSnapshot; revision: number };
    return { status: "found", snapshot: body.snapshot, revision: body.revision };
  } catch {
    return { status: "error" };
  } finally {
    clearTimeout(timer);
  }
}

/** `keepalive` lets the request finish after the tab closes (browsers cap its body at 64 KB). */
export async function saveRemote(
  snapshot: LabSnapshot,
  baseRevision: number,
  keepalive = false,
): Promise<SaveResult> {
  try {
    const response = await fetch(url(snapshot.labId, snapshot.provider), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseRevision, snapshot }),
      keepalive,
    });
    if (response.status === 401) {
      return { status: "unauthorized" };
    }
    if (response.status === 409) {
      const body = (await response.json()) as { snapshot: LabSnapshot | null; revision: number };
      return { status: "conflict", snapshot: body.snapshot, revision: body.revision };
    }
    if (!response.ok) {
      return { status: "error" };
    }
    const body = (await response.json()) as { revision: number };
    return { status: "ok", revision: body.revision };
  } catch {
    return { status: "error" };
  }
}

export async function deleteRemote(labId: LabId, provider: Provider): Promise<boolean> {
  try {
    const response = await fetch(url(labId, provider), { method: "DELETE" });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Sends every unsynced lab snapshot saved in this browser. Used before sign-out.
 * Resolves false when something didn't arrive in time.
 */
export async function pushDirtySnapshots(snapshots: LabSnapshot[], timeoutMs: number): Promise<boolean> {
  const dirty = snapshots.filter((snapshot) => snapshot.dirty);
  if (dirty.length === 0) {
    return true;
  }
  const sends = Promise.all(dirty.map((snapshot) => saveRemote(snapshot, snapshot.revision))).then((results) =>
    results.every((result) => result.status === "ok"),
  );
  const timeout = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), timeoutMs));
  return Promise.race([sends, timeout]);
}