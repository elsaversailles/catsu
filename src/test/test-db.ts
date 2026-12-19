import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { fileURLToPath } from "node:url";
import type { Db } from "@/server/db/client";
import * as schema from "@/server/db/schema";

/** Fresh in-memory Postgres with every migration applied. Use from `// @vitest-environment node` tests. */
export async function createTestDb() {
  const client = new PGlite();
  const orm = drizzle(client, { schema });
  await migrate(orm, { migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)) });
  return { db: orm as unknown as Db, close: () => client.close() };
}

export async function insertUser(db: Db, id: string) {
  await db.insert(schema.user).values({ id, name: id, email: `${id}@example.com` });
}