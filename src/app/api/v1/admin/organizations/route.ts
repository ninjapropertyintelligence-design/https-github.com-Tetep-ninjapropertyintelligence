import { NextResponse } from "next/server";
import { withApiHandler } from "@/lib/api-utils";
import { createOrganization, listCustomers } from "@/lib/platform-admin-service";

// GET /api/v1/admin/organizations — every customer. Platform admins only.
export const GET = withApiHandler(async (ctx) => {
  return NextResponse.json({ items: await listCustomers(ctx) });
});

// POST /api/v1/admin/organizations — sign up a new customer.
export const POST = withApiHandler(async (ctx, req) => {
  const { organization, invitation } = await createOrganization(ctx, await req.json());
  return NextResponse.json(
    { organization, invitationEmailSent: invitation?.emailSent ?? null },
    { status: 201 },
  );
});
