import { prisma } from "../src/lib/prisma";
import { DEFAULT_CATEGORY_WEIGHTS } from "../src/lib/scoring-categories";

/**
 * Platform configuration the app cannot run without: feature flags, default
 * scoring weights and subscription plans. REAL data, not demo data.
 *
 * Kept apart from `seed.ts` (which writes a demo organization with logins
 * whose password is public) so a real deployment can have the first without
 * the second. Idempotent: safe to run on every deploy.
 */
export async function seedReferenceData(): Promise<void> {
  console.log("Seeding feature flags...");
  const flags: Array<{ key: string; description: string; defaultEnabled: boolean }> = [
    { key: "matterport", description: "Matterport interior capture integration", defaultEnabled: true },
    { key: "drone_processing", description: "Drone/photogrammetry capture + processing", defaultEnabled: true },
    { key: "image_360", description: "360° panorama capture (handheld/tripod 360 cameras)", defaultEnabled: true },
    { key: "point_cloud", description: "Point cloud / mesh 3D viewer", defaultEnabled: true },
    { key: "offline_mobile", description: "Offline-capable field app", defaultEnabled: false },
    { key: "owner_ai", description: "Executive/Owner AI ('Ask My Portfolio')", defaultEnabled: true },
    { key: "portfolio_ai", description: "Portfolio-wide AI across dashboards", defaultEnabled: true },
    { key: "computer_vision", description: "Automated AI defect detection (suggested-only)", defaultEnabled: false },
    { key: "enterprise_sso", description: "SSO for Enterprise plan orgs", defaultEnabled: false },
  ];
  for (const flag of flags) {
    await prisma.featureFlag.upsert({ where: { key: flag.key }, create: flag, update: { description: flag.description } });
  }

  console.log("Seeding scoring category weight defaults...");
  for (const [category, weightPercent] of Object.entries(DEFAULT_CATEGORY_WEIGHTS)) {
    // organizationId is nullable (null = platform default), so this uses
    // find-then-write rather than upsert against the compound unique key.
    const existing = await prisma.scoringCategoryWeight.findFirst({ where: { organizationId: null, category } });
    if (existing) {
      await prisma.scoringCategoryWeight.update({ where: { id: existing.id }, data: { weightPercent } });
    } else {
      await prisma.scoringCategoryWeight.create({ data: { organizationId: null, category, weightPercent } });
    }
  }

  console.log("Seeding subscription plans...");
  const plans: Array<{
    key: string;
    name: string;
    priceMonthlyCents: number | null;
    includedProperties: number;
    includedUsers: number;
    includedStorageGB: number;
    includedAIUsage: number;
    hasSSO: boolean;
    hasAPI: boolean;
    hasAdvancedReports: boolean;
    hasAdvancedAI: boolean;
  }> = [
    {
      key: "founding_partner",
      name: "Founding Partner",
      priceMonthlyCents: 200_000, // $2,000/mo — mid-point of the $1,500-$2,500 target band
      includedProperties: 25,
      includedUsers: 15,
      includedStorageGB: 500,
      includedAIUsage: 1000,
      hasSSO: false,
      hasAPI: true,
      hasAdvancedReports: true,
      hasAdvancedAI: true,
    },
    {
      key: "portfolio",
      name: "Portfolio",
      priceMonthlyCents: 250_000, // $2,500/mo
      includedProperties: 25,
      includedUsers: 10,
      includedStorageGB: 250,
      includedAIUsage: 500,
      hasSSO: false,
      hasAPI: false,
      hasAdvancedReports: true,
      hasAdvancedAI: true,
    },
    {
      key: "enterprise",
      name: "Enterprise",
      priceMonthlyCents: null, // custom annual contract
      includedProperties: 100,
      includedUsers: 100,
      includedStorageGB: 2000,
      includedAIUsage: 5000,
      hasSSO: true,
      hasAPI: true,
      hasAdvancedReports: true,
      hasAdvancedAI: true,
    },
  ];
  for (const plan of plans) {
    await prisma.subscriptionPlan.upsert({ where: { key: plan.key }, create: plan, update: plan });
  }
}
