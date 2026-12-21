import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission, withApiHandler } from "@/lib/api-utils";
import { reviewAssetSuggestion } from "@/lib/ai/asset-suggestions";

type RouteParams = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  decision: z.enum(["confirm", "reject"]),
  // The reviewer's own name and type, when they disagree with the AI's.
  name: z.string().max(200).nullish(),
  assetType: z.string().max(100).nullish(),
  note: z.string().max(1000).nullish(),
});

// POST /api/v1/asset-suggestions/:id/review — a person confirms or rejects an
// AI-suggested asset. Confirming is what creates the asset.
export const POST = withApiHandler<NextResponse, RouteParams>(async (ctx, req, { params }) => {
  requirePermission(ctx, "canManageAssets");
  const { id } = await params;
  return NextResponse.json(await reviewAssetSuggestion(ctx, id, bodySchema.parse(await req.json())));
});
