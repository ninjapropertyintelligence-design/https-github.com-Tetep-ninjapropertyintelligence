import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiHandler } from "@/lib/api-utils";
import { inviteVendorUser } from "@/lib/platform-admin-service";

type RouteParams = { params: Promise<{ id: string }> };

const schema = z.object({
  organizationId: z.string().min(1),
  email: z.string().trim().email().max(200),
  name: z.string().trim().max(120).nullish(),
});

// POST /api/v1/admin/vendor-companies/:id/invite — give a vendor's person a login for one customer.
export const POST = withApiHandler<NextResponse, RouteParams>(async (ctx, req, { params }) => {
  const { id } = await params;
  const input = schema.parse(await req.json());
  const { emailSent } = await inviteVendorUser(ctx, { companyId: id, ...input });
  return NextResponse.json({ emailSent }, { status: 201 });
});
