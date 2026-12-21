import { NextResponse } from "next/server";
import { withApiHandler } from "@/lib/api-utils";
import { listAssetSuggestions } from "@/lib/ai/asset-suggestions";

type RouteParams = { params: Promise<{ id: string }> };

// GET /api/v1/properties/:id/asset-suggestions — what the AI suggested and no one has reviewed yet.
export const GET = withApiHandler<NextResponse, RouteParams>(async (ctx, _req, { params }) => {
  const { id } = await params;
  return NextResponse.json({ items: await listAssetSuggestions(ctx, id) });
});
