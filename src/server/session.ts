import "server-only";
import { headers } from "next/headers";
import { getAuth } from "@/server/auth";
import { HttpError } from "@/server/http";

/** Verifies the session cookie close to the data. Throws a 401 `HttpError` when there is none. */
export async function requireUser(): Promise<{ id: string }> {
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session?.user) {
    throw new HttpError(401, "Not signed in");
  }
  return { id: session.user.id };
}