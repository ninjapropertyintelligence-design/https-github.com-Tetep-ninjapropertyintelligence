import { cookies } from "next/headers";
import { requirePermission, withApiHandler } from "@/lib/api-utils";
import { writeAuditLog } from "@/lib/audit";
import { OPERATE_COOKIE } from "@/lib/operate-mode";

// POST /api/v1/admin/operate/end — step back out to the platform console.
export const POST = withApiHandler(async (ctx) => {
  requirePermission(ctx, "canAccessPlatformAdmin");
  const store = await cookies();
  const orgId = ctx.operatingAsAdmin ? ctx.organizationId : store.get(OPERATE_COOKIE)?.value;
  store.delete(OPERATE_COOKIE);
  if (orgId) {
    await writeAuditLog({
      organizationId: orgId,
      actorUserId: ctx.userId,
      action: "platform.operate_ended",
      entityType: "Organization",
      entityId: orgId,
    });
  }
  return { ended: true };
});
