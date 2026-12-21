import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiHandler } from "@/lib/api-utils";
import { inviteToOrganization } from "@/lib/platform-admin-service";
import { Role } from "@/generated/prisma/client";

type RouteParams = { params: Promise<{ id: string }> };

const schema = z.object({
  email: z.string().trim().email().max(200),
  name: z.string().trim().max(120).nullish(),
  role: z.enum(Role),
  vendorId: z.string().nullish(),
  grants: z
    .array(z.object({ scopeType: z.enum(["PORTFOLIO", "REGION", "PROPERTY"]), id: z.string().min(1) }))
    .optional(),
});

// POST /api/v1/admin/organizations/:id/invitations — give someone access to a customer.
export const POST = withApiHandler<NextResponse, RouteParams>(async (ctx, req, { params }) => {
  const { id } = await params;
  const input = schema.parse(await req.json());
  const { invitation, emailSent } = await inviteToOrganization(ctx, id, input);
  return NextResponse.json({ invitation, emailSent }, { status: 201 });
});
