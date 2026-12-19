import type { CompletedProject } from "@/lib/labs/types";
import { getDb } from "@/server/db/client";
import { saveProject } from "@/server/dal/portfolio";
import { assertSameOrigin, handle, HttpError, json, parseParam, readJson } from "@/server/http";
import { requireUser } from "@/server/session";
import { completedProjectSchema, PROJECT_MAX_BYTES, projectIdSchema } from "@/server/validation";

export function PUT(request: Request, ctx: RouteContext<"/api/portfolio/projects/[projectId]">) {
  return handle(async () => {
    assertSameOrigin(request);
    const user = await requireUser();
    const projectId = parseParam(projectIdSchema, (await ctx.params).projectId);
    const project = await readJson(request, completedProjectSchema, PROJECT_MAX_BYTES);
    if (project.id !== projectId) {
      throw new HttpError(400, "Project id does not match the path");
    }
    await saveProject(getDb(), user.id, project as CompletedProject);
    return json({ ok: true });
  });
}