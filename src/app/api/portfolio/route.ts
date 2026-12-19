import { getDb } from "@/server/db/client";
import { clearPortfolio, getPortfolio } from "@/server/dal/portfolio";
import { assertSameOrigin, handle, json, noContent } from "@/server/http";
import { requireUser } from "@/server/session";

export function GET(request: Request) {
  return handle(async () => {
    assertSameOrigin(request);
    const user = await requireUser();
    return json(await getPortfolio(getDb(), user.id));
  });
}

export function DELETE(request: Request) {
  return handle(async () => {
    assertSameOrigin(request);
    const user = await requireUser();
    await clearPortfolio(getDb(), user.id);
    return noContent();
  });
}