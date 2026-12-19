import "server-only";
import type { z } from "zod";
import { getEnv } from "@/server/env";

/** Thrown by route code; `handle` turns it into a JSON response. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body?: unknown,
  ) {
    super(message);
  }
}

export function json(body: unknown, status = 200, headers?: HeadersInit): Response {
  return Response.json(body, { status, headers });
}

export function noContent(): Response {
  return new Response(null, { status: 204 });
}

/** Runs a route body and maps `HttpError` to JSON; anything else becomes a plain 500. */
export async function handle(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof HttpError) {
      return json(error.body ?? { error: error.message }, error.status);
    }
    console.error("Unhandled API error", error);
    return json({ error: "Internal error" }, 500);
  }
}

/** Route Handlers get no automatic CSRF check, so non-GET requests must come from our own origin. */
export function assertSameOrigin(request: Request): void {
  if (request.method === "GET" || request.method === "HEAD") {
    return;
  }
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(getEnv().BETTER_AUTH_URL).origin) {
    throw new HttpError(403, "Bad origin");
  }
}

/** Reads at most `maxBytes` of body, or throws 413. */
export async function readBytes(request: Request, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new HttpError(413, "Request too large");
  }
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > maxBytes) {
    throw new HttpError(413, "Request too large");
  }
  return bytes;
}

export async function readJson<S extends z.ZodType>(
  request: Request,
  schema: S,
  maxBytes: number,
): Promise<z.infer<S>> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new HttpError(415, "Expected application/json");
  }
  const bytes = await readBytes(request, maxBytes);
  let data: unknown;
  try {
    data = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new HttpError(400, "Invalid body");
  }
  return result.data;
}

export function parseParam<S extends z.ZodType>(schema: S, value: string): z.infer<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new HttpError(400, "Invalid parameter");
  }
  return result.data;
}