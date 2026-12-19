import { getDb } from "@/server/db/client";
import { saveProfile } from "@/server/dal/portfolio";
import { assertSameOrigin, handle, json, readJson } from "@/server/http";
import { requireUser } from "@/server/session";
import { PROFILE_MAX_BYTES, profileSchema } from "@/server/validation";

export function PUT(request: Request) {
  return handle(async () => {
    assertSameOrigin(request);
    const user = await requireUser();
    const profile = await readJson(request, profileSchema, PROFILE_MAX_BYTES);
    await saveProfile(getDb(), user.id, profile);
    return json({ profile });
  });
}