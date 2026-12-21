import { NextResponse } from "next/server";
import { enforceRateLimit, requirePermission, withApiHandler } from "@/lib/api-utils";
import { PHOTO_ANALYSIS_RULE } from "@/lib/rate-limit";
import { importMatterportPhotos } from "@/lib/matterport-import-service";

type RouteParams = { params: Promise<{ id: string }> };

// POST /api/v1/properties/:id/matterport-photos — pull the linked Matterport
// space's photos in and ask the AI which equipment is visible. Suggestions
// only; a person confirms each one on the Assets tab.
export const POST = withApiHandler<NextResponse, RouteParams>(async (ctx, req, { params }) => {
  requirePermission(ctx, "canManageAssets");
  enforceRateLimit(ctx, req, PHOTO_ANALYSIS_RULE, "matterport.import");
  const { id } = await params;
  return NextResponse.json(await importMatterportPhotos(ctx, id));
});
