import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import postgres from "postgres";
import { getEnv } from "@/server/env";
import * as schema from "./schema";

/** Any Drizzle Postgres database over this schema (postgres.js in production, PGlite in tests). */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

let cached: Db | undefined;

/** Connects on first use so importing this module (e.g. during `next build`) needs no env. */
export function getDb(): Db {
  if (!cached) {
    // prepare: false is required for Neon's pooled (pgbouncer) connection URL.
    cached = drizzle(postgres(getEnv().DATABASE_URL, { prepare: false }), { schema });
  }
  return cached;
}