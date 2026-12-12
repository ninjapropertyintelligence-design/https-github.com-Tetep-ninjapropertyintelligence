import { NextResponse } from "next/server";
import { withApiHandler } from "@/lib/api-utils";
import { setPlanPin } from "@/lib/plan-pin-service";
import { planPinInputSchema } from "@/lib/plan-pins";
import { z } from "zod";

type RouteParams = { params: Promise<{ id: string }> };

const schema = z.object({ pin: planPinInputSchema });

// PUT — pin a photo on a plan sheet ({sheetId, x, y} as fractions 0-1),
// mark it not on any plan ({notOnPlan: true}), or clear the pin (null).
export const PUT = withApiHandler<NextResponse, RouteParams>(async (ctx, req, { params }) => {
  const { id } = await params;
  return NextResponse.json(await setPlanPin(ctx, id, schema.parse(await req.json()).pin));
});
