import { cookies } from "next/headers";
import { z } from "zod";
import { ApiError, withApiHandler } from "@/lib/api-utils";
import { ACTIVE_ORG_COOKIE } from "@/lib/session-context";
import { assertMemberOf, listMyOrganizations } from "@/lib/organization-switch";

const schema = z.object({ organizationId: z.string().min(1) });

// GET — the organizations the signed-in user belongs to, and the one active now.
export const GET = withApiHandler(async (ctx) => {
  return { activeOrganizationId: ctx.organizationId || null, organizations: await listMyOrganizations(ctx.userId) };
});

// POST — act under another of the user's organizations from now on.
export const POST = withApiHandler(async (ctx, req) => {
  // A support session is a read-only view of one customer; it has no business
  // moving to another organization.
  if (ctx.impersonation) throw new ApiError(403, "End the support session before switching organizations");
  const { organizationId } = schema.parse(await req.json());
  const organization = await assertMemberOf(ctx.userId, organizationId);

  (await cookies()).set(ACTIVE_ORG_COOKIE, organization.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return { organizationId: organization.id, organizationName: organization.name };
});
