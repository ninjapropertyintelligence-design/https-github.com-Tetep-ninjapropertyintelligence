import { NextResponse } from "next/server";
import { withApiHandler } from "@/lib/api-utils";
import { readOverlayContent, readPlanSheetDisplay } from "@/lib/overlay-service";

type RouteParams = { params: Promise<{ id: string }> };

/**
 * Serves an overlay's file from this origin. Mapbox loads image sources into
 * WebGL, which refuses cross-origin images without CORS headers — the same
 * reason evidence has its own content route. Overlays are capped well under
 * the size where proxying through the function would hurt.
 *
 * `?size=display` serves a plan sheet's resized copy, which always fits in a
 * function response; the original drawing may not.
 */
export const GET = withApiHandler<NextResponse, RouteParams>(async (ctx, req, { params }) => {
  const { id } = await params;
  const display = new URL(req.url).searchParams.get("size") === "display";
  const { bytes, mimeType } = display ? await readPlanSheetDisplay(ctx, id) : await readOverlayContent(ctx, id);
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": mimeType,
      "Content-Length": String(bytes.byteLength),
      // An overlay's file never changes — a new sheet is a new overlay.
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
