import "server-only";
import { and, eq } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { projectImage } from "@/server/db/schema";

export async function putImage(db: Db, userId: string, imageKey: string, bytes: Uint8Array): Promise<void> {
  const values = { contentType: "image/jpeg", bytes, updatedAt: new Date() };
  await db
    .insert(projectImage)
    .values({ userId, imageKey, ...values })
    .onConflictDoUpdate({ target: [projectImage.userId, projectImage.imageKey], set: values });
}

export async function getImage(
  db: Db,
  userId: string,
  imageKey: string,
): Promise<{ bytes: Uint8Array; contentType: string; updatedAt: Date } | null> {
  const [row] = await db
    .select({ bytes: projectImage.bytes, contentType: projectImage.contentType, updatedAt: projectImage.updatedAt })
    .from(projectImage)
    .where(and(eq(projectImage.userId, userId), eq(projectImage.imageKey, imageKey)));
  return row ?? null;
}