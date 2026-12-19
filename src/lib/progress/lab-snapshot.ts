import type { LabId, Provider } from "@/lib/labs/types";

/** The unit of saved lab progress: one per lab and provider. */
export interface LabSnapshot {
  /** Shape of this envelope. */
  format: 1;
  labId: LabId;
  provider: Provider;
  /** `LAB_STATE_VERSION[labId][provider]` when saved. */
  stateVersion: number;
  /** The console's sim state, as JSON. */
  sim: unknown;
  answers: Record<string, string>;
  reflection: { intro: string; hardest: string; rewarding: string };
  startedAt: number;
  captured: string[];
  place: "home" | "service";
  recent: string[];
  /** Client clock, ms. Used to pick the newer copy. */
  updatedAt: number;
  /** Server revision this copy is based on (0 = never synced). */
  revision: number;
  /** Local only: has changes the server has not confirmed. */
  dirty: boolean;
}

export const SNAPSHOT_MAX_BYTES = 256 * 1024;

export const UPDATED_NOTICE = "This lab was updated since your last visit, so it starts from the beginning.";

const v = (): Record<Provider, number> => ({ aws: 1, azure: 1 });

/**
 * Bump a number when you change that lab's sim state shape, its task ids, or
 * its question ids. Snapshots saved with an older number are discarded and
 * the lab starts from the beginning.
 */
export const LAB_STATE_VERSION: Record<LabId, Record<Provider, number>> = {
  "static-website": v(),
  "secure-account": v(),
  "budget-alerts": v(),
  "nosql-database": v(),
  "virtual-server": v(),
  "high-availability": v(),
  "serverless-api": v(),
  "file-pipeline": v(),
  "three-tier-app": v(),
  "container-cicd": v(),
  "incident-response": v(),
  "multi-region-app": v(),
  "streaming-analytics": v(),
  "kubernetes-microservices": v(),
  "landing-zone": v(),
  "saga-orchestration": v(),
};

export const snapshotKey = (labId: LabId, provider: Provider) => `portfolio-labs:lab:${labId}:${provider}:v1`;

type Kind = "array" | "object" | "string" | "number" | "boolean" | "null" | "other";

function kindOf(value: unknown): Kind {
  if (value === null) {
    return "null";
  }
  if (Array.isArray(value)) {
    return "array";
  }
  if (typeof value === "object") {
    return "object";
  }
  if (typeof value === "string") {
    return "string";
  }
  if (typeof value === "number") {
    return "number";
  }
  if (typeof value === "boolean") {
    return "boolean";
  }
  return "other";
}

/** Same top-level keys as the fresh state, and the same JSON kind under each key. */
export function matchesShape(saved: unknown, fresh: unknown): boolean {
  if (kindOf(saved) !== "object" || kindOf(fresh) !== "object") {
    return false;
  }
  const a = saved as Record<string, unknown>;
  const b = fresh as Record<string, unknown>;
  const keysA = Object.keys(a).sort();
  const keysB = Object.keys(b).sort();
  if (keysA.length !== keysB.length || keysA.some((key, index) => key !== keysB[index])) {
    return false;
  }
  return keysB.every((key) => kindOf(a[key]) === kindOf(b[key]));
}

/** The saved copy was made for another version of this lab. */
export function isStale(snapshot: LabSnapshot, labId: LabId, provider: Provider): boolean {
  return (
    snapshot.labId !== labId || snapshot.provider !== provider || snapshot.stateVersion !== LAB_STATE_VERSION[labId]?.[provider]
  );
}

export function isRestorable(snapshot: LabSnapshot, labId: LabId, provider: Provider, freshSim: unknown): boolean {
  return (
    !isStale(snapshot, labId, provider) &&
    matchesShape(snapshot.sim, freshSim)
  );
}

export function pickNewer(local: LabSnapshot | null, remote: LabSnapshot | null): LabSnapshot | null {
  if (!local || !remote) {
    return local ?? remote;
  }
  return remote.updatedAt > local.updatedAt ? remote : local;
}

const isRecord = (value: unknown): value is Record<string, unknown> => kindOf(value) === "object";
const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

function parseSnapshot(raw: string): LabSnapshot | null {
  const data: unknown = JSON.parse(raw);
  if (!isRecord(data) || data.format !== 1) {
    return null;
  }
  const { reflection, answers } = data;
  if (
    typeof data.labId !== "string" ||
    (data.provider !== "aws" && data.provider !== "azure") ||
    typeof data.stateVersion !== "number" ||
    !("sim" in data) ||
    !isRecord(answers) ||
    !Object.values(answers).every((item) => typeof item === "string") ||
    !isRecord(reflection) ||
    typeof reflection.intro !== "string" ||
    typeof reflection.hardest !== "string" ||
    typeof reflection.rewarding !== "string" ||
    typeof data.startedAt !== "number" ||
    !isStringList(data.captured) ||
    (data.place !== "home" && data.place !== "service") ||
    !isStringList(data.recent) ||
    typeof data.updatedAt !== "number" ||
    typeof data.revision !== "number" ||
    typeof data.dirty !== "boolean"
  ) {
    return null;
  }
  return data as unknown as LabSnapshot;
}

/** Storage can be blocked or hold bad data, so every failure reads as "nothing saved". */
export function readLocalSnapshot(labId: LabId, provider: Provider): LabSnapshot | null {
  try {
    const raw = window.localStorage.getItem(snapshotKey(labId, provider));
    return raw ? parseSnapshot(raw) : null;
  } catch {
    return null;
  }
}

/** Returns false when nothing was written (too large, or storage blocked). */
export function writeLocalSnapshot(snapshot: LabSnapshot): boolean {
  try {
    const raw = JSON.stringify(snapshot);
    if (raw.length > SNAPSHOT_MAX_BYTES) {
      return false;
    }
    window.localStorage.setItem(snapshotKey(snapshot.labId, snapshot.provider), raw);
    return true;
  } catch {
    return false;
  }
}

export function removeLocalSnapshot(labId: LabId, provider: Provider): void {
  try {
    window.localStorage.removeItem(snapshotKey(labId, provider));
  } catch {
    // Storage is blocked; there is nothing to remove.
  }
}
