import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getDb } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import { getEnv } from "@/server/env";

function createAuth() {
  const env = getEnv();
  return betterAuth({
    database: drizzleAdapter(getDb(), { provider: "pg", schema }),
    // Google is the only sign-in method; email and password stay off.
    socialProviders: {
      google: {
        clientId: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        prompt: "select_account",
      },
    },
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
  });
}

let cached: ReturnType<typeof createAuth> | undefined;

/** Created on first request so `next build` does not need env vars. */
export function getAuth() {
  cached ??= createAuth();
  return cached;
}