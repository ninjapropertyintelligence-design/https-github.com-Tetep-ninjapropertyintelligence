import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import type { Role } from "@/generated/prisma/client";

export type MyOrganization = { id: string; name: string; role: Role };

/** Every organization the user belongs to, with the role they hold there. */
export async function listMyOrganizations(userId: string): Promise<MyOrganization[]> {
  const rows = await prisma.membership.findMany({
    where: { userId },
    select: { role: true, organization: { select: { id: true, name: true } } },
    orderBy: { organization: { name: "asc" } },
  });
  return rows.map((m) => ({ id: m.organization.id, name: m.organization.name, role: m.role }));
}

/**
 * Confirms the user is a member of the organization before it may become
 * their active one. The cookie is only a preference, but refusing here keeps
 * a forged id from ever being written.
 */
export async function assertMemberOf(userId: string, organizationId: string) {
  const membership = await prisma.membership.findUnique({
    where: { userId_organizationId: { userId, organizationId } },
    select: { organization: { select: { id: true, name: true } } },
  });
  if (!membership) throw new ApiError(403, "You are not a member of that organization");
  return membership.organization;
}
