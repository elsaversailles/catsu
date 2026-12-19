import { getDb } from "@/server/db/client";
import { getImage, putImage } from "@/server/dal/images";
import { assertSameOrigin, handle, HttpError, noContent, parseParam, readBytes } from "@/server/http";
import { requireUser } from "@/server/session";
import { IMAGE_MAX_BYTES, imageKeySchema } from "@/server/validation";

type Ctx = RouteContext<"/api/images/[key]">;

/** Keys contain ":" which clients may send percent-encoded. */
async function keyOf(ctx: Ctx) {
  const raw = (await ctx.params).key;
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    // Leave it as is; the schema rejects it.
  }
  return parseParam(imageKeySchema, decoded);
}

const isJpeg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

export function GET(request: Request, ctx: Ctx) {
  return handle(async () => {
    assertSameOrigin(request);
    const user = await requireUser();
    const key = await keyOf(ctx);
    const image = await getImage(getDb(), user.id, key);
    if (!image) {
      throw new HttpError(404, "No such image");
    }
    return new Response(image.bytes as BodyInit, {
      headers: {
        "Content-Type": image.contentType,
        "Cache-Control": "private, max-age=31536000, immutable",
        ETag: `"${image.updatedAt.getTime()}"`,
      },
    });
  });
}

export function PUT(request: Request, ctx: Ctx) {
  return handle(async () => {
    assertSameOrigin(request);
    const user = await requireUser();
    const key = await keyOf(ctx);
    if (request.headers.get("content-type")?.toLowerCase() !== "image/jpeg") {
      throw new HttpError(415, "Expected image/jpeg");
    }
    const bytes = await readBytes(request, IMAGE_MAX_BYTES);
    if (!isJpeg(bytes)) {
      throw new HttpError(400, "Not a JPEG");
    }
    await putImage(getDb(), user.id, key, bytes);
    return noContent();
  });
}