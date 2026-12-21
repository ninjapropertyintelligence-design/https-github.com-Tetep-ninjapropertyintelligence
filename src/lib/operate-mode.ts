import { Role } from "@/generated/prisma/client";
import { permissionsForRole } from "@/lib/permissions";
import type { SessionContext } from "@/lib/tenant-scope";

/**
 * OPERATE MODE — a platform admin working inside a customer's organization.
 *
 * The platform operator onboards customers: creates their organization, adds
 * their locations, sends their vendors to those locations, and approves what
 * the vendors deliver. All of that is ordinary organization work, done by
 * screens and services that expect to run as a member of one organization.
 * So rather than rebuild each of them for a user with no organization, the
 * platform admin steps INTO a customer, and every existing screen works.
 *
 * What it is not: impersonation. Impersonation is support looking at what a
 * customer sees, read-only, with the customer's consent flag and a time limit.
 * This is the operator doing the work, with full Owner rights in that one
 * organization, still a platform admin, and still audited: entering and
 * leaving are logged, and every change made inside is logged against the
 * platform admin's own user id.
 */

export const OPERATE_COOKIE = "platformOperateOrgId";

/** Long enough for a working day, short enough that a forgotten tab does not stay inside a customer for a week. */
export const OPERATE_MAX_AGE_SECONDS = 8 * 60 * 60;

/**
 * The session context for a platform admin operating inside `org`.
 *
 * Owner-level in that organization — the full set of customer permissions,
 * and none of the platform-only ones, which the user already holds through
 * `isPlatformAdmin`. `isPlatformAdmin` stays true: it is what lets this
 * context approve vendor work, which no customer role can.
 */
export function buildOperatingContext(
  user: { id: string; name: string; email: string; mfaEnabledAt: Date | null },
  org: { id: string; name: string },
): SessionContext {
  return {
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    isPlatformAdmin: true,
    organizationId: org.id,
    organizationName: org.name,
    membershipId: "",
    role: Role.OWNER,
    vendorId: null,
    grants: [],
    permissions: permissionsForRole(Role.OWNER),
    // The customer's MFA policy is about its own members; the operator's own
    // sign-in is what protects this mode.
    mfaRequired: false,
    mfaEnrolled: user.mfaEnabledAt !== null,
    impersonation: null,
    operatingAsAdmin: true,
  };
}
