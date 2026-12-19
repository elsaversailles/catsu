import { customType, index, integer, jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import type { CompletedProject, Provider } from "@/lib/labs/types";
import type { LabSnapshot } from "@/lib/progress/lab-snapshot";
import { user } from "./auth-schema";

export * from "./auth-schema";

/** postgres.js returns Buffer and PGlite returns Uint8Array; the app sees Uint8Array. */
const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
  dataType: () => "bytea",
  toDriver: (value) => Buffer.from(value),
  fromDriver: (value) => new Uint8Array(value),
});

const userId = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

/** One row per user, lab and provider. The resume point. */
export const labProgress = pgTable(
  "lab_progress",
  {
    userId: userId(),
    labId: text("lab_id").notNull(),
    provider: text("provider").$type<Provider>().notNull(),
    stateVersion: integer("state_version").notNull(),
    snapshot: jsonb("snapshot").$type<Omit<LabSnapshot, "dirty">>().notNull(),
    revision: integer("revision").notNull().default(1),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.labId, table.provider] })],
);

export const portfolioProfile = pgTable("portfolio_profile", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  displayName: text("display_name").notNull(),
  headline: text("headline").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const completedProject = pgTable(
  "completed_project",
  {
    userId: userId(),
    projectId: text("project_id").notNull(),
    labId: text("lab_id").notNull(),
    provider: text("provider").$type<Provider>().notNull(),
    data: jsonb("data").$type<CompletedProject>().notNull(),
    completedAt: timestamp("completed_at", { withTimezone: true }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.projectId] }),
    index("completed_project_user_completed_idx").on(table.userId, table.completedAt.desc()),
  ],
);

export const projectImage = pgTable(
  "project_image",
  {
    userId: userId(),
    imageKey: text("image_key").notNull(),
    contentType: text("content_type").notNull(),
    bytes: bytea("bytes").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.imageKey] })],
);