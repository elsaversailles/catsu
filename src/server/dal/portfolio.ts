import "server-only";
import { and, desc, eq } from "drizzle-orm";
import type { CompletedProject, PortfolioProfile } from "@/lib/labs/types";
import type { LabSnapshot } from "@/lib/progress/lab-snapshot";
import type { Db } from "@/server/db/client";
import { completedProject, labProgress, portfolioProfile, projectImage } from "@/server/db/schema";

export interface PortfolioRecord {
  profile: PortfolioProfile | null;
  projects: CompletedProject[];
}

export async function getPortfolio(db: Db, userId: string): Promise<PortfolioRecord> {
  const [profileRow] = await db.select().from(portfolioProfile).where(eq(portfolioProfile.userId, userId));
  const projectRows = await db
    .select({ data: completedProject.data })
    .from(completedProject)
    .where(eq(completedProject.userId, userId))
    .orderBy(desc(completedProject.completedAt));
  return {
    profile: profileRow ? { displayName: profileRow.displayName, headline: profileRow.headline } : null,
    projects: projectRows.map((row) => row.data),
  };
}

export async function saveProfile(db: Db, userId: string, profile: PortfolioProfile): Promise<void> {
  await db
    .insert(portfolioProfile)
    .values({ userId, ...profile })
    .onConflictDoUpdate({
      target: portfolioProfile.userId,
      set: { ...profile, updatedAt: new Date() },
    });
}

export async function saveProject(db: Db, userId: string, project: CompletedProject): Promise<void> {
  const values = {
    labId: project.labId,
    provider: project.provider,
    data: project,
    completedAt: new Date(project.completedAt),
    updatedAt: new Date(),
  };
  await db
    .insert(completedProject)
    .values({ userId, projectId: project.id, ...values })
    .onConflictDoUpdate({ target: [completedProject.userId, completedProject.projectId], set: values });
}

export async function clearPortfolio(db: Db, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(portfolioProfile).where(eq(portfolioProfile.userId, userId));
    await tx.delete(completedProject).where(eq(completedProject.userId, userId));
    await tx.delete(projectImage).where(eq(projectImage.userId, userId));
  });
}

export interface ImportInput {
  profile?: PortfolioProfile;
  projects: CompletedProject[];
  labs: LabSnapshot[];
}

/**
 * Idempotent merge of browser data. A project replaces the stored one only if its
 * `completedAt` is newer; the profile is used only when the account has none; a lab
 * snapshot replaces the stored one only if its `updatedAt` is newer.
 */
export async function importLocalData(
  db: Db,
  userId: string,
  input: ImportInput,
): Promise<{ projects: number; labs: number }> {
  return db.transaction(async (tx) => {
    if (input.profile) {
      await tx
        .insert(portfolioProfile)
        .values({ userId, ...input.profile })
        .onConflictDoNothing();
    }

    let projects = 0;
    for (const project of input.projects) {
      const [existing] = await tx
        .select({ completedAt: completedProject.completedAt })
        .from(completedProject)
        .where(and(eq(completedProject.userId, userId), eq(completedProject.projectId, project.id)));
      if (existing && existing.completedAt.getTime() >= new Date(project.completedAt).getTime()) {
        continue;
      }
      const values = {
        labId: project.labId,
        provider: project.provider,
        data: project,
        completedAt: new Date(project.completedAt),
        updatedAt: new Date(),
      };
      await tx
        .insert(completedProject)
        .values({ userId, projectId: project.id, ...values })
        .onConflictDoUpdate({ target: [completedProject.userId, completedProject.projectId], set: values });
      projects += 1;
    }

    let labs = 0;
    for (const lab of input.labs) {
      const [existing] = await tx
        .select({ snapshot: labProgress.snapshot, revision: labProgress.revision })
        .from(labProgress)
        .where(
          and(
            eq(labProgress.userId, userId),
            eq(labProgress.labId, lab.labId),
            eq(labProgress.provider, lab.provider),
          ),
        );
      if (existing && existing.snapshot.updatedAt >= lab.updatedAt) {
        continue;
      }
      const revision = (existing?.revision ?? 0) + 1;
      const { dirty: _dirty, ...rest } = lab;
      void _dirty;
      const values = {
        stateVersion: lab.stateVersion,
        snapshot: { ...rest, revision },
        revision,
        startedAt: new Date(lab.startedAt),
        updatedAt: new Date(),
      };
      await tx
        .insert(labProgress)
        .values({ userId, labId: lab.labId, provider: lab.provider, ...values })
        .onConflictDoUpdate({
          target: [labProgress.userId, labProgress.labId, labProgress.provider],
          set: values,
        });
      labs += 1;
    }
    return { projects, labs };
  });
}