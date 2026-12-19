import type { CompletedProject } from "@/lib/labs/types";
import { getDb } from "@/server/db/client";
import { importLocalData } from "@/server/dal/portfolio";
import { assertSameOrigin, handle, HttpError, json, readJson } from "@/server/http";
import { requireUser } from "@/server/session";
import { asLabSnapshot, IMPORT_MAX_BYTES, importSchema, SNAPSHOT_MAX } from "@/server/validation";

export function POST(request: Request) {
  return handle(async () => {
    assertSameOrigin(request);
    const user = await requireUser();
    const body = await readJson(request, importSchema, IMPORT_MAX_BYTES);
    if (body.labs.some((lab) => JSON.stringify(lab).length > SNAPSHOT_MAX)) {
      throw new HttpError(413, "Snapshot too large");
    }
    const imported = await importLocalData(getDb(), user.id, {
      profile: body.profile,
      projects: body.projects as CompletedProject[],
      labs: body.labs.map(asLabSnapshot),
    });
    return json({ imported });
  });
}