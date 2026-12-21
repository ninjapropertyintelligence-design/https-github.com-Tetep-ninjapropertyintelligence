import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { Role } from "@/generated/prisma/client";
import { seedReferenceData } from "../../prisma/seed-reference";
import {
  assignVendorToCustomer,
  createOrganization,
  createVendorCompany,
  getCustomer,
  inviteVendorUser,
  listPendingApprovals,
  listVendorCompanies,
} from "@/lib/platform-admin-service";
import { createProperty } from "@/lib/property-service";
import { buildOperatingContext } from "@/lib/operate-mode";
import { createCaptureJob, issueCaptureJob, reviewCaptureSite } from "@/lib/capture-job-service";
import type { SessionContext } from "@/lib/tenant-scope";

/**
 * The platform admin's powers, and the walls around them: only a platform
 * admin can sign up customers, register vendors, give access or approve
 * vendor work; one vendor company serves many customers without either
 * seeing the other; a customer's own Owner cannot do any of it.
 */

const suffix = `pa${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
let platformUser: { id: string; name: string; email: string; mfaEnabledAt: Date | null };

const platformCtx = (): SessionContext => ({
  userId: platformUser.id,
  userName: platformUser.name,
  userEmail: platformUser.email,
  isPlatformAdmin: true,
  organizationId: "",
  organizationName: "",
  membershipId: "",
  role: Role.PLATFORM_ADMIN,
  vendorId: null,
  grants: [],
  permissions: [],
  mfaRequired: false,
  mfaEnrolled: false,
  impersonation: null,
});
const customerOwnerCtx = (organizationId: string): SessionContext => ({
  ...platformCtx(),
  isPlatformAdmin: false,
  organizationId,
  role: Role.OWNER,
});
const operating = (org: { id: string; name: string }) => buildOperatingContext(platformUser, org);

const createdOrgIds: string[] = [];
const createdCompanyIds: string[] = [];

beforeAll(async () => {
  await seedReferenceData();
  platformUser = await prisma.user.create({
    data: { email: `plat-${suffix}@example.com`, passwordHash: "x", name: "Platform", isPlatformAdmin: true },
    select: { id: true, name: true, email: true, mfaEnabledAt: true },
  });
});

afterAll(async () => {
  await prisma.vendor.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
  await prisma.vendorCompany.deleteMany({ where: { id: { in: createdCompanyIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: createdOrgIds } } });
  await prisma.user.deleteMany({ where: { email: { contains: suffix } } });
});

async function newCustomer(label: string, extra: Record<string, unknown> = {}) {
  const { organization, invitation } = await createOrganization(platformCtx(), {
    name: `${label} ${suffix}`,
    slug: `${label.toLowerCase()}-${suffix}`,
    ...extra,
  });
  createdOrgIds.push(organization.id);
  return { organization, invitation };
}

const address = { addressLine1: "1 Main St", city: "Wichita", state: "KS", postalCode: "67202", country: "US", propertyType: "Restaurant" };

describe("creating customers", () => {
  it("creates the organization with a portfolio, plan and onboarding checklist", async () => {
    const { organization } = await newCustomer("Alpha");
    const full = await getCustomer(platformCtx(), organization.id);
    expect(full.portfolios).toHaveLength(1);
    expect(full.subscription?.status).toBe("active");
    expect(await prisma.onboardingProgress.findUnique({ where: { organizationId: organization.id } })).not.toBeNull();
  });

  it("refuses a duplicate web address", async () => {
    await newCustomer("Dupe");
    await expect(
      createOrganization(platformCtx(), { name: "Other", slug: `dupe-${suffix}` }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("invites the first admin when one is named", async () => {
    const email = `boss-${suffix}@example.com`;
    const { organization, invitation } = await newCustomer("Boss", { firstAdmin: { email, role: "PORTFOLIO_ADMIN" } });
    expect(invitation).not.toBeNull();
    const pending = await getCustomer(platformCtx(), organization.id);
    expect(pending.invitations.map((i) => i.email)).toEqual([email]);
    expect(pending.invitations[0].role).toBe(Role.PORTFOLIO_ADMIN);
  });

  it("is reserved for platform admins, including a customer's own Owner", async () => {
    const { organization } = await newCustomer("Walled");
    await expect(createOrganization(customerOwnerCtx(organization.id), { name: "Sneaky Co" })).rejects.toMatchObject({ status: 403 });
    await expect(createVendorCompany(customerOwnerCtx(organization.id), { name: "Sneaky Vendor" })).rejects.toMatchObject({ status: 403 });
    await expect(listPendingApprovals(customerOwnerCtx(organization.id))).rejects.toMatchObject({ status: 403 });
    await expect(
      assignVendorToCustomer({ ...platformCtx(), isPlatformAdmin: false }, "x", organization.id),
    ).rejects.toMatchObject({ status: 403 });
  });
});

describe("shared vendors", () => {
  it("assigns one vendor company to two customers, each with its own copy", async () => {
    const a = (await newCustomer("VenA")).organization;
    const b = (await newCustomer("VenB")).organization;
    const company = await createVendorCompany(platformCtx(), { name: `Scan Co ${suffix}`, trade: "360" });
    createdCompanyIds.push(company.id);

    const first = await assignVendorToCustomer(platformCtx(), company.id, a.id);
    const again = await assignVendorToCustomer(platformCtx(), company.id, a.id);
    const second = await assignVendorToCustomer(platformCtx(), company.id, b.id);

    expect(first.created).toBe(true);
    expect(again.created).toBe(false);
    expect(again.vendor.id).toBe(first.vendor.id);
    expect(second.vendor.id).not.toBe(first.vendor.id);
    expect(second.vendor.organizationId).toBe(b.id);

    const listed = (await listVendorCompanies(platformCtx())).find((c) => c.id === company.id)!;
    expect(listed.customers.map((c) => c.id).sort()).toEqual([a.id, b.id].sort());
  });

  it("refuses a vendor with the same name twice", async () => {
    const c = await createVendorCompany(platformCtx(), { name: `Unique Co ${suffix}` });
    createdCompanyIds.push(c.id);
    await expect(createVendorCompany(platformCtx(), { name: `UNIQUE CO ${suffix}` })).rejects.toMatchObject({ status: 409 });
  });

  it("invites a vendor's person with a vendor login tied to that customer's copy", async () => {
    const org = (await newCustomer("VenInv")).organization;
    const company = await createVendorCompany(platformCtx(), { name: `Inv Co ${suffix}` });
    createdCompanyIds.push(company.id);
    const { invitation } = await inviteVendorUser(platformCtx(), {
      companyId: company.id,
      organizationId: org.id,
      email: `field-${suffix}@example.com`,
    });
    const copy = await prisma.vendor.findFirstOrThrow({ where: { organizationId: org.id, companyId: company.id } });
    expect(invitation.role).toBe(Role.VENDOR);
    expect(invitation.vendorId).toBe(copy.id);
  });
});

describe("working inside a customer", () => {
  it("adds a location, sends a vendor, and only the platform admin can approve", async () => {
    const org = (await newCustomer("Flow")).organization;
    const company = await createVendorCompany(platformCtx(), { name: `Flow Co ${suffix}` });
    createdCompanyIds.push(company.id);
    const { vendor } = await assignVendorToCustomer(platformCtx(), company.id, org.id);

    const ctx = operating(org);
    const portfolio = await prisma.portfolio.findFirstOrThrow({ where: { organizationId: org.id } });
    const property = await createProperty(ctx, { name: `Downtown ${suffix}`, portfolioId: portfolio.id, latitude: 37.69, longitude: -97.33, ...address });
    expect(property.organizationId).toBe(org.id);

    const job = await createCaptureJob(ctx, {
      title: "Scan",
      vendorId: vendor.id,
      propertyIds: [property.id],
      deliverables: ["PHOTOS"],
    });
    await issueCaptureJob(ctx, job.id);

    // Simulate the vendor submitting.
    const site = job.sites[0];
    await prisma.captureJobSite.update({ where: { id: site.id }, data: { status: "SUBMITTED", submittedAt: new Date() } });

    const queue = await listPendingApprovals(platformCtx());
    expect(queue.some((s) => s.id === site.id)).toBe(true);

    // The customer's own Owner cannot approve it...
    await expect(reviewCaptureSite(customerOwnerCtx(org.id), job.id, site.id, { accept: true })).rejects.toMatchObject({ status: 403 });
    // ...the platform admin can.
    await reviewCaptureSite(ctx, job.id, site.id, { accept: true });
    expect((await prisma.captureJobSite.findUniqueOrThrow({ where: { id: site.id } })).status).toBe("ACCEPTED");
    expect((await listPendingApprovals(platformCtx())).some((s) => s.id === site.id)).toBe(false);
  });

  it("cannot reach another customer's locations through the operating context", async () => {
    const a = (await newCustomer("IsoA")).organization;
    const b = (await newCustomer("IsoB")).organization;
    const pfB = await prisma.portfolio.findFirstOrThrow({ where: { organizationId: b.id } });
    // Operating inside A, a portfolio id from B is not accepted.
    await expect(createProperty(operating(a), { name: "X", portfolioId: pfB.id, ...address })).rejects.toMatchObject({ status: 400 });
  });
});
