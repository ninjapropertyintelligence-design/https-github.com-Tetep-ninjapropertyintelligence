import { SessionContext, can } from "@/lib/session-context";
import { NavItem } from "@/lib/nav-shared";

// Re-exported so server callers keep a single import site for the nav model.
export { NAV_SECTIONS, groupNavItems } from "@/lib/nav-shared";
export type { NavItem, NavSection, NavIconKey } from "@/lib/nav-shared";

/**
 * Role-aware navigation (spec §24-27). Built from the permission engine, not
 * a role name switch — a role gets a nav item because it has the underlying
 * permission, matching "roles should map to permissions" (§40). The backend
 * enforces the same permissions on every route regardless of what the nav
 * shows, so hiding a link here is a UX convenience, never the security
 * boundary.
 */
export function getNavItems(ctx: SessionContext): NavItem[] {
  if (ctx.isPlatformAdmin && !ctx.organizationId) {
    return [
      // The platform team runs the vendor network: it orders capture work on
      // customers' sites and approves it before the customer sees it.
      { label: "Capture Jobs", href: "/admin/capture-jobs", section: "Manage", icon: "capture" },
      { label: "Vendors", href: "/admin/vendors", section: "Manage", icon: "vendor" },
      { label: "Platform Administration", href: "/admin", section: "Administration", icon: "platform" },
      { label: "Customers", href: "/admin/customers", section: "Administration", icon: "building" },
      { label: "Vendor Directory", href: "/admin/vendor-directory", section: "Administration", icon: "vendor" },
      { label: "Security", href: "/settings/security", section: "Administration", icon: "shield" },
      { label: "Notifications", href: "/settings/notifications", section: "Administration", icon: "bell" },
    ];
  }

  const items: NavItem[] = [{ label: "Dashboard", href: "/dashboard", section: "Explore", icon: "dashboard" }];

  if (can(ctx, "canViewPortfolio")) {
    items.push({ label: "Map", href: "/map", section: "Explore", icon: "map" });
    items.push({ label: "Properties", href: "/properties", section: "Explore", icon: "building" });
    items.push({ label: "Collections", href: "/collections", section: "Explore", icon: "collection" });
  }
  if (can(ctx, "canManageAssets") || can(ctx, "canViewPortfolio")) {
    items.push({ label: "Assets", href: "/assets", section: "Manage", icon: "asset" });
  }
  if (can(ctx, "canViewPortfolio")) {
    items.push({ label: "Projects", href: "/projects", section: "Manage", icon: "project" });
  }
  items.push({ label: "Issues", href: "/issues", section: "Manage", icon: "issue" });
  if (can(ctx, "canManageAssets") || can(ctx, "canViewPortfolio")) {
    items.push({ label: "Expirations", href: "/expirations", section: "Manage", icon: "expiry" });
  }
  if (can(ctx, "canManageVendors") || can(ctx, "canViewPortfolio")) {
    items.push({ label: "Contractors", href: "/contractors", section: "Manage", icon: "contractor" });
  }
  if (can(ctx, "canPerformAssessments")) {
    items.push({ label: "Assessments", href: "/assessments", section: "Manage", icon: "assessment" });
  }
  if (can(ctx, "canManageProperties")) {
    items.push({ label: "Import", href: "/imports", section: "Manage", icon: "import" });
  }
  // Capture subcontractors reach the product through this one page and
  // nothing else, so it is offered on `canPerformCapture` rather than on a
  // management permission they will never hold.
  if (can(ctx, "canPerformCapture")) {
    items.push({ label: "Capture Jobs", href: "/capture-jobs", section: "Manage", icon: "capture" });
  }
  // A vendor company's own DroneDeploy and Matterport accounts.
  if (ctx.vendorId && can(ctx, "canPerformCapture")) {
    items.push({ label: "Connections", href: "/settings/connections", section: "Manage", icon: "webhook" });
  }
  if (can(ctx, "canViewFinancialExposure")) {
    items.push({ label: "Reports", href: "/reports", section: "Insights", icon: "report" });
    items.push({ label: "Cost to Serve", href: "/reports/cogs", section: "Insights", icon: "cost" });
  }
  if (can(ctx, "canViewAI")) {
    items.push({ label: "AI", href: "/ai", section: "Insights", icon: "ai" });
  }
  if (can(ctx, "canManageTeam") || can(ctx, "canManageBilling")) {
    items.push({ label: "Administration", href: "/settings", section: "Administration", icon: "settings" });
  }
  if (can(ctx, "canManageTeam")) {
    items.push({ label: "Team", href: "/settings/team", section: "Administration", icon: "team" });
  }
  if (can(ctx, "canViewTeamActivity")) {
    items.push({ label: "Activity", href: "/settings/activity", section: "Administration", icon: "activity" });
  }
  // Every role can manage its own second factor, so this is not permission-gated.
  items.push({ label: "Security", href: "/settings/security", section: "Administration", icon: "shield" });
  // Everyone chooses for their own inbox, so this is not permission-gated either.
  items.push({ label: "Notifications", href: "/settings/notifications", section: "Administration", icon: "bell" });
  // The rulebook turns confirmed AI findings into repair costs, so it is
  // shown to whoever may see financial exposure; editing is narrower and
  // enforced by the page and the API.
  if (can(ctx, "canViewFinancialExposure")) {
    items.push({ label: "Defect Rules", href: "/settings/defect-rules", section: "Administration", icon: "rules" });
  }
  if (can(ctx, "canManageProperties")) {
    items.push({ label: "Tags", href: "/settings/tags", section: "Administration", icon: "collection" });
  }
  if (can(ctx, "canManageIntegrations")) {
    items.push({ label: "Webhooks", href: "/settings/webhooks", section: "Administration", icon: "webhook" });
    items.push({ label: "DroneDeploy", href: "/settings/dronedeploy", section: "Administration", icon: "capture" });
  }
  if (can(ctx, "canViewAuditLogs")) {
    items.push({ label: "Retention", href: "/settings/retention", section: "Administration", icon: "retention" });
    items.push({ label: "Storage", href: "/settings/storage", section: "Administration", icon: "storage" });
    items.push({ label: "Product Usage", href: "/settings/usage", section: "Administration", icon: "usage" });
  }
  if (ctx.isPlatformAdmin) {
    items.push({ label: "Platform Admin", href: "/admin", section: "Administration", icon: "platform" });
  }

  return items;
}
