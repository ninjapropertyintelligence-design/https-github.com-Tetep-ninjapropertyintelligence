import { cookies } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError, requirePermission, withApiHandler } from "@/lib/api-utils";
import { writeAuditLog } from "@/lib/audit";
import { OPERATE_COOKIE, OPERATE_MAX_AGE_SECONDS } from "@/lib/operate-mode";

const schema = z.object({ organizationId: z.string().min(1) });

// POST /api/v1/admin/operate/start — step into a customer to do its set-up
// work. Platform admins only; `can` is false for an impersonating support
// session, so that read-only mode cannot be used to escalate into this one.
export const POST = withApiHandler(async (ctx, req) => {
  requirePermission(ctx, "canAccessPlatformAdmin");
  const { organizationId } = schema.parse(await req.json());
  const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true } });
  if (!org) throw new ApiError(404, "Organization not found");

  (await cookies()).set(OPERATE_COOKIE, org.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: OPERATE_MAX_AGE_SECONDS,
  });
  await writeAuditLog({
    organizationId: org.id,
    actorUserId: ctx.userId,
    action: "platform.operate_started",
    entityType: "Organization",
    entityId: org.id,
  });
  return { organizationId: org.id, organizationName: org.name };
});
