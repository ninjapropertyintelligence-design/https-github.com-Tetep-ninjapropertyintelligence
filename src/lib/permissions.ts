import { Role } from "@/generated/prisma/client";

/**
 * ONE PERMISSION ENGINE.
 *
 * Roles never get checked directly by feature code — every authorization
 * decision in the app (API routes, server components, UI affordances) goes
 * through `hasPermission()` / `can()` from this file. If a new capability is
 * needed, add a Permission below and map it to roles here, in one place.
 */
export const PERMISSIONS = [
  "canViewPortfolio",
  "canManageProperties",
  "canManageAssets",
  "canCreateIssues",
  "canResolveIssues",
  "canPerformAssessments",
  "canManageAssessmentTemplates",
  "canViewFinancialExposure",
  "canViewAI",
  "canManageTeam",
  "canManageIntegrations",
  "canManageBilling",
  "canExportData",
  "canUploadEvidence",
  "canPerformCapture",
  "canManageDroneJobs",
  "canManageVendors",
  // Ordering capture work from a subcontractor: creating a capture job,
  // placing its route, and issuing it to the vendor. The platform operator
  // runs the vendor network, so this is never a customer's to hold.
  "canManageCaptureJobs",
  // Accepting or sending back a subcontractor's capture. Acceptance is what
  // publishes vendor work to everyone on the property, so it is the platform
  // operator's quality gate, not something a customer role does.
  "canReviewCaptures",
  // Checking a finished repair's proof and accepting it, or sending it back.
  // Wider than capture review on purpose: the managers who look after a
  // building are the ones who know whether the leak is actually fixed.
  "canVerifyRepairs",
  // Who insures a property and when it renews. Narrow on purpose: policy and
  // broker details are commercially sensitive, so they stay with the
  // organization's Owner and Portfolio Admins and are never shown to the
  // regional, facilities, inspection or vendor teams.
  "canManageInsurance",
  "canViewAuditLogs",
  // Who is on the team and what they have been doing: last sign-in, last
  // activity, and the per-person activity log. Narrower than canViewAuditLogs,
  // which also opens retention, storage and deletion settings.
  "canViewTeamActivity",
  "canManageFeatureFlags",
  "canAccessPlatformAdmin",
  // Spec §45 "Require authorized support role": impersonating a customer is
  // its own capability, not something every platform admin action implies.
  "canImpersonate",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ALL: Permission[] = [...PERMISSIONS];

/**
 * Capabilities that belong to the platform operator, never to a customer —
 * no org role may hold one, however senior.
 */
export const PLATFORM_ONLY_PERMISSIONS: Permission[] = [
  "canAccessPlatformAdmin",
  "canImpersonate",
  "canManageCaptureJobs",
  "canReviewCaptures",
];

// Roles that are implicitly organization-wide: every property in the org is
// in scope without needing explicit AccessGrant rows.
export const ORG_WIDE_ROLES: Role[] = [Role.OWNER, Role.PORTFOLIO_ADMIN, Role.VIEWER];

// Roles that require explicit AccessGrant rows (portfolio/region/property).
// No grants => zero property access. This is the enforcement point behind
// "a Midwest Regional Manager cannot access Texas properties."
export const SCOPED_ROLES: Role[] = [
  Role.REGIONAL_MANAGER,
  Role.FACILITIES_MANAGER,
  Role.INSPECTOR,
  Role.TECHNICIAN,
  Role.VENDOR,
];

const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  [Role.PLATFORM_ADMIN]: [
    "canAccessPlatformAdmin",
    "canViewAuditLogs",
    "canManageFeatureFlags",
    "canImpersonate",
    "canManageCaptureJobs",
    "canReviewCaptures",
  ],

  // Everything except the platform-side capabilities. Spelled out as a
  // list rather than "ALL minus one" so adding a platform permission to
  // PERMISSIONS can never silently grant it to every customer's Owner —
  // which is exactly what adding `canImpersonate` did on the first pass.
  [Role.OWNER]: ALL.filter((p) => !PLATFORM_ONLY_PERMISSIONS.includes(p)),

  [Role.PORTFOLIO_ADMIN]: [
    "canViewPortfolio",
    "canUploadEvidence",
    "canManageProperties",
    "canManageAssets",
    "canCreateIssues",
    "canResolveIssues",
    "canPerformAssessments",
    "canManageAssessmentTemplates",
    "canViewFinancialExposure",
    "canViewAI",
    "canManageTeam",
    "canManageIntegrations",
    "canExportData",
    "canPerformCapture",
    "canManageDroneJobs",
    "canManageVendors",
    "canVerifyRepairs",
    "canManageInsurance",
    "canViewTeamActivity",
  ],

  [Role.REGIONAL_MANAGER]: [
    "canViewPortfolio",
    "canUploadEvidence",
    "canManageAssets",
    "canCreateIssues",
    "canResolveIssues",
    "canPerformAssessments",
    "canViewFinancialExposure",
    "canViewAI",
    "canExportData",
    "canManageVendors",
    "canVerifyRepairs",
  ],

  [Role.FACILITIES_MANAGER]: [
    "canViewPortfolio",
    "canUploadEvidence",
    "canManageAssets",
    "canCreateIssues",
    "canResolveIssues",
    "canPerformAssessments",
    "canViewFinancialExposure",
    "canViewAI",
    "canManageVendors",
    "canVerifyRepairs",
  ],

  [Role.INSPECTOR]: [
    "canViewPortfolio",
    "canUploadEvidence",
    "canCreateIssues",
    "canPerformAssessments",
    "canPerformCapture",
  ],

  [Role.TECHNICIAN]: [
    "canViewPortfolio",
    "canUploadEvidence",
    "canManageAssets",
    "canCreateIssues",
    "canPerformAssessments",
    "canPerformCapture",
  ],

  // A capture subcontractor. The permission alone grants nothing: a vendor has
  // no property access unless a capture job is open on that site (see
  // `propertyScopeWhere`), so this composes to "may capture, on the sites they
  // were sent to, while the job is open".
  [Role.VENDOR]: ["canCreateIssues", "canUploadEvidence", "canPerformCapture"],

  [Role.VIEWER]: ["canViewPortfolio", "canViewFinancialExposure"],
};

export function permissionsForRole(role: Role): Permission[] {
  return ROLE_PERMISSIONS[role] ?? [];
}

export function hasPermission(role: Role, permission: Permission): boolean {
  return permissionsForRole(role).includes(permission);
}

export function isOrgWideRole(role: Role): boolean {
  return ORG_WIDE_ROLES.includes(role);
}

export function isScopedRole(role: Role): boolean {
  return SCOPED_ROLES.includes(role);
}
