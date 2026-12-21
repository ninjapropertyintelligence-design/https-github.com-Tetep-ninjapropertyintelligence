import { NextResponse } from "next/server";
import { enforceRateLimit, requirePermission, withApiHandler } from "@/lib/api-utils";
import { PHOTO_ANALYSIS_RULE } from "@/lib/rate-limit";
import { suggestAssetsFromEvidence } from "@/lib/ai/asset-suggestions";

type RouteParams = { params: Promise<{ id: string }> };

// POST /api/v1/evidence/:id/suggest-assets — the AI lists the equipment it can
// see in this photo. Suggestions only: no asset exists, and nothing about the
// property changes, until someone confirms one at
// /api/v1/asset-suggestions/:id/review.
export const POST = withApiHandler<NextResponse, RouteParams>(async (ctx, req, { params }) => {
  requirePermission(ctx, "canManageAssets");
  enforceRateLimit(ctx, req, PHOTO_ANALYSIS_RULE, "ai.asset_suggestions");
  const { id } = await params;
  return NextResponse.json(await suggestAssetsFromEvidence(ctx, id), { status: 201 });
});
