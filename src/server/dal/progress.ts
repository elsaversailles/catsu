import "server-only";
import { and, eq } from "drizzle-orm";
import type { LabId, Provider } from "@/lib/labs/types";
import type { LabSnapshot } from "@/lib/progress/lab-snapshot";
import type { Db } from "@/server/db/client";
import { labProgress } from "@/server/db/schema";

export type StoredSnapshot = Omit<LabSnapshot, "dirty">;
export interface ProgressRecord {
  snapshot: StoredSnapshot;
  revision: number;
}

const where = (userId: string, labId: LabId, provider: Provider) =>
  and(eq(labProgress.userId, userId), eq(labProgress.labId, labId), eq(labProgress.provider, provider));

function toRecord(row: { snapshot: StoredSnapshot; revision: number }): ProgressRecord {
  return { snapshot: { ...row.snapshot, revision: row.revision }, revision: row.revision };
}

function toStored(snapshot: LabSnapshot, revision: number): StoredSnapshot {
  const { dirty: _dirty, ...rest } = snapshot;
  void _dirty;
  return { ...rest, revision };
}

export async function getProgress(
  db: Db,
  userId: string,
  labId: LabId,
  provider: Provider,
): Promise<ProgressRecord | null> {
  const [row] = await db.select().from(labProgress).where(where(userId, labId, provider));
  return row ? toRecord(row) : null;
}

export type SaveResult = { ok: true; revision: number } | { ok: false; current: ProgressRecord | null };

/**
 * Optimistic concurrency: the write succeeds only when `baseRevision` is the stored revision.
 * A missing row accepts any base (the lab was finished or cleared elsewhere).
 */
export async function saveProgress(
  db: Db,
  userId: string,
  labId: LabId,
  provider: Provider,
  baseRevision: number,
  snapshot: LabSnapshot,
): Promise<SaveResult> {
  const values = {
    stateVersion: snapshot.stateVersion,
    startedAt: new Date(snapshot.startedAt),
    updatedAt: new Date(),
  };
  const updated = await db
    .update(labProgress)
    .set({ ...values, snapshot: toStored(snapshot, baseRevision + 1), revision: baseRevision + 1 })
    .where(and(where(userId, labId, provider), eq(labProgress.revision, baseRevision)))
    .returning({ revision: labProgress.revision });
  if (updated[0]) {
    return { ok: true, revision: updated[0].revision };
  }
  const inserted = await db
    .insert(labProgress)
    .values({ ...values, userId, labId, provider, snapshot: toStored(snapshot, 1), revision: 1 })
    .onConflictDoNothing()
    .returning({ revision: labProgress.revision });
  if (inserted[0]) {
    return { ok: true, revision: inserted[0].revision };
  }
  return { ok: false, current: await getProgress(db, userId, labId, provider) };
}

export async function deleteProgress(db: Db, userId: string, labId: LabId, provider: Provider): Promise<void> {
  await db.delete(labProgress).where(where(userId, labId, provider));
}