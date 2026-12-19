import "server-only";
import { z } from "zod";
import { LABS } from "@/lib/labs/catalog";
import type { LabId } from "@/lib/labs/types";
import type { LabSnapshot } from "@/lib/progress/lab-snapshot";

export const SNAPSHOT_MAX = 256 * 1024;
export const PROJECT_MAX_BYTES = 64 * 1024;
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;
export const IMAGE_MAX_BYTES = 1024 * 1024;
export const PROFILE_MAX_BYTES = 4 * 1024;
/** Room for the `{ baseRevision, snapshot }` envelope around a snapshot. */
export const PROGRESS_BODY_MAX_BYTES = SNAPSHOT_MAX + 4 * 1024;

const labIds = LABS.map((lab) => lab.id) as [LabId, ...LabId[]];

export const labIdSchema = z.enum(labIds);
export const providerSchema = z.enum(["aws", "azure"]);
export const imageKeySchema = z.string().regex(/^project:[a-z0-9-]+-(aws|azure):[a-z0-9-]+$/).max(200);

const text = (max: number) => z.string().max(max);
const ANSWER_MAX = 5_000;

export const labSnapshotSchema = z.object({
  format: z.literal(1),
  labId: labIdSchema,
  provider: providerSchema,
  stateVersion: z.number().int().nonnegative(),
  sim: z.unknown(),
  answers: z.record(text(100), text(ANSWER_MAX)),
  reflection: z.object({ intro: text(ANSWER_MAX), hardest: text(ANSWER_MAX), rewarding: text(ANSWER_MAX) }),
  startedAt: z.number().finite(),
  captured: z.array(text(100)).max(200),
  place: z.enum(["home", "service"]),
  recent: z.array(text(100)).max(50),
  updatedAt: z.number().finite(),
  revision: z.number().int().nonnegative().optional().default(0),
  dirty: z.boolean().optional().default(false),
});

export type ParsedSnapshot = z.infer<typeof labSnapshotSchema>;

/** The snapshot as the client types it (sim is `unknown`; zod marks it optional). */
export const asLabSnapshot = (snapshot: ParsedSnapshot): LabSnapshot => snapshot as LabSnapshot;

export const progressPutSchema = z.object({
  baseRevision: z.number().int().nonnegative(),
  snapshot: labSnapshotSchema,
});

const writeUpSchema = z.object({
  intro: text(ANSWER_MAX),
  hardest: text(ANSWER_MAX),
  rewarding: text(ANSWER_MAX),
  minutes: z.number().finite(),
  services: z.array(text(200)).max(50),
  concepts: z.array(text(200)).max(50),
  sections: z
    .array(
      z.object({
        taskId: text(100),
        heading: text(300),
        question: text(1_000),
        answer: text(ANSWER_MAX),
        imageKey: imageKeySchema.nullable(),
      }),
    )
    .max(50),
});

export const completedProjectSchema = z
  .object({
    id: text(100),
    labId: labIdSchema,
    labNumber: z.number().int(),
    labTitle: text(300),
    provider: providerSchema,
    providerName: text(100),
    serviceName: text(200),
    projectTitle: text(300),
    completedAt: z.iso.datetime({ offset: true }),
    containerName: text(300).optional(),
    siteTitle: text(300).optional(),
    tagline: text(500).optional(),
    siteUrl: text(500).optional(),
    tier: text(100).optional(),
    rationale: text(ANSWER_MAX),
    resources: z.array(z.object({ label: text(300), value: text(1_000) })).max(50),
    examTopics: z.array(text(200)).max(50),
    writeUp: writeUpSchema.optional(),
  })
  .refine((project) => project.id === `${project.labId}-${project.provider}`, { message: "id must be <labId>-<provider>" });

export const profileSchema = z.object({ displayName: text(60), headline: text(100) });

export const importSchema = z.object({
  profile: profileSchema.optional(),
  projects: z.array(completedProjectSchema).max(50),
  labs: z.array(labSnapshotSchema).max(50),
});

export const projectIdSchema = z.string().regex(/^[a-z0-9-]+-(aws|azure)$/).max(100);