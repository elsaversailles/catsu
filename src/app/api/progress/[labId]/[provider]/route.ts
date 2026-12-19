import { getDb } from "@/server/db/client";
import { deleteProgress, getProgress, saveProgress } from "@/server/dal/progress";
import { assertSameOrigin, handle, HttpError, json, noContent, parseParam, readJson } from "@/server/http";
import { requireUser } from "@/server/session";
import {
  asLabSnapshot,
  labIdSchema,
  PROGRESS_BODY_MAX_BYTES,
  progressPutSchema,
  providerSchema,
  SNAPSHOT_MAX,
} from "@/server/validation";

type Ctx = RouteContext<"/api/progress/[labId]/[provider]">;

async function params(ctx: Ctx) {
  const raw = await ctx.params;
  return { labId: parseParam(labIdSchema, raw.labId), provider: parseParam(providerSchema, raw.provider) };
}

export function GET(request: Request, ctx: Ctx) {
  return handle(async () => {
    assertSameOrigin(request);
    const user = await requireUser();
    const { labId, provider } = await params(ctx);
    const record = await getProgress(getDb(), user.id, labId, provider);
    if (!record) {
      throw new HttpError(404, "No saved progress");
    }
    return json(record);
  });
}

export function PUT(request: Request, ctx: Ctx) {
  return handle(async () => {
    assertSameOrigin(request);
    const user = await requireUser();
    const { labId, provider } = await params(ctx);
    const body = await readJson(request, progressPutSchema, PROGRESS_BODY_MAX_BYTES);
    if (JSON.stringify(body.snapshot).length > SNAPSHOT_MAX) {
      throw new HttpError(413, "Snapshot too large");
    }
    if (body.snapshot.labId !== labId || body.snapshot.provider !== provider) {
      throw new HttpError(400, "Snapshot does not match the path");
    }
    const result = await saveProgress(
      getDb(),
      user.id,
      labId,
      provider,
      body.baseRevision,
      asLabSnapshot(body.snapshot),
    );
    if (!result.ok) {
      return json({ snapshot: result.current?.snapshot ?? null, revision: result.current?.revision ?? 0 }, 409);
    }
    return json({ revision: result.revision });
  });
}

export function DELETE(request: Request, ctx: Ctx) {
  return handle(async () => {
    assertSameOrigin(request);
    const user = await requireUser();
    const { labId, provider } = await params(ctx);
    await deleteProgress(getDb(), user.id, labId, provider);
    return noContent();
  });
}