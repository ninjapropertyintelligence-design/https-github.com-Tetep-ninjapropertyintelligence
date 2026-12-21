import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiHandler } from "@/lib/api-utils";
import { assignVendorToCustomer } from "@/lib/platform-admin-service";

type RouteParams = { params: Promise<{ id: string }> };

// POST /api/v1/admin/vendor-companies/:id/assign — make a vendor available to a customer.
export const POST = withApiHandler<NextResponse, RouteParams>(async (ctx, req, { params }) => {
  const { id } = await params;
  const { organizationId } = z.object({ organizationId: z.string().min(1) }).parse(await req.json());
  const { vendor, created } = await assignVendorToCustomer(ctx, id, organizationId);
  return NextResponse.json({ vendor, created }, { status: created ? 201 : 200 });
});
