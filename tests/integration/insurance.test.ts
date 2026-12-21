import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { Role } from "@/generated/prisma/client";
import { createPolicy, deletePolicy, listPolicies, sendRenewalReminders, updatePolicy } from "@/lib/insurance-service";
import { addDays, startOfUtcDay } from "@/lib/insurance-dates";
import type { SessionContext } from "@/lib/tenant-scope";

/**
 * Insurance details, stage 1. What goes wrong without these rules: the broker
 * and provider of a building showing up for the facilities team or a vendor;
 * one organization seeing another's policies; a renewal reminder going to the
 * wrong people, to nobody, or to the same people every morning.
 */

const suffix = `ins${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
let org: { id: string };
let otherOrg: { id: string };
let east: { id: string; name: string };
let west: { id: string };
let otherOrgProperty: { id: string };
let owner: { id: string };
let admin: { id: string };
let facilities: { id: string };

function ctx(userId: string, role: Role, extra: Partial<SessionContext> = {}): SessionContext {
  return {
    userId,
    userName: "Someone",
    userEmail: "x@example.com",
    isPlatformAdmin: false,
    organizationId: org.id,
    organizationName: "Insurance Org",
    membershipId: "irrelevant",
    role,
    vendorId: null,
    grants: [],
    permissions: [],
    mfaRequired: false,
    mfaEnrolled: false,
    impersonation: null,
    ...extra,
  };
}
const asOwner = () => ctx(owner.id, Role.OWNER);
const asAdmin = () => ctx(admin.id, Role.PORTFOLIO_ADMIN);
const asFacilities = () =>
  ctx(facilities.id, Role.FACILITIES_MANAGER, {
    grants: [{ scopeType: "PROPERTY", propertyId: east.id, portfolioId: null, regionId: null }],
  });

const input = (renewalDate: Date, extra: Record<string, unknown> = {}) => ({
  policyType: "PROPERTY" as const,
  providerName: "Acme Mutual",
  renewalDate,
  ...extra,
});

beforeAll(async () => {
  org = await prisma.organization.create({ data: { name: `INS ${suffix}`, slug: `ins-${suffix}` } });
  otherOrg = await prisma.organization.create({ data: { name: `INS2 ${suffix}`, slug: `ins2-${suffix}` } });
  const pf = await prisma.portfolio.create({ data: { organizationId: org.id, name: "PF" } });
  const otherPf = await prisma.portfolio.create({ data: { organizationId: otherOrg.id, name: "PF2" } });
  const mk = (organizationId: string, portfolioId: string, name: string) =>
    prisma.property.create({
      data: { organizationId, portfolioId, name: `${name}-${suffix}`, addressLine1: "1", city: "X", state: "KS", postalCode: "1" },
    });
  east = await mk(org.id, pf.id, "east");
  west = await mk(org.id, pf.id, "west");
  otherOrgProperty = await mk(otherOrg.id, otherPf.id, "other");
  const user = async (label: string, role: Role, organizationId: string) => {
    const u = await prisma.user.create({ data: { email: `${label}-${suffix}@example.com`, name: label, passwordHash: "x" } });
    await prisma.membership.create({ data: { userId: u.id, organizationId, role } });
    return u;
  };
  owner = await user("owner", Role.OWNER, org.id);
  admin = await user("admin", Role.PORTFOLIO_ADMIN, org.id);
  facilities = await user("facilities", Role.FACILITIES_MANAGER, org.id);
});

beforeEach(async () => {
  await prisma.insurancePolicy.deleteMany({ where: { organizationId: { in: [org.id, otherOrg.id] } } });
  await prisma.notification.deleteMany({ where: { organizationId: org.id } });
});

afterAll(async () => {
  await prisma.organization.deleteMany({ where: { id: { in: [org.id, otherOrg.id] } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: `${suffix}@example.com` } } });
});

describe("who can see and change it", () => {
  it("is closed to everyone but Owners and Portfolio Admins, even on a property they can open", async () => {
    await createPolicy(asOwner(), east.id, input(new Date("2027-06-01")));
    await expect(listPolicies(asFacilities(), east.id)).rejects.toThrow(/canManageInsurance/);
    await expect(createPolicy(asFacilities(), east.id, input(new Date("2027-06-01")))).rejects.toThrow(/canManageInsurance/);
    expect(await listPolicies(asAdmin(), east.id)).toHaveLength(1);
  });

  it("keeps one organization's policies from another", async () => {
    await expect(createPolicy(asOwner(), otherOrgProperty.id, input(new Date("2027-06-01")))).rejects.toThrow(/not found/);
    const mine = await createPolicy(asOwner(), east.id, input(new Date("2027-06-01")));
    const stranger = ctx(owner.id, Role.OWNER, { organizationId: otherOrg.id });
    await expect(updatePolicy(stranger, mine.id, { providerName: "Hijack" })).rejects.toThrow(/not found/);
    await expect(deletePolicy(stranger, mine.id)).rejects.toThrow(/not found/);
  });
});

describe("recording a policy", () => {
  it("keeps the calendar date exactly as given, trims text and treats blanks as not given", async () => {
    const p = await createPolicy(
      asOwner(),
      east.id,
      input(new Date("2027-03-01T23:30:00-08:00"), { providerName: "  Acme Mutual  ", brokerName: "  ", brokerEmail: " b@example.com " }),
    );
    expect(p.providerName).toBe("Acme Mutual");
    expect(p.brokerName).toBeNull();
    expect(p.brokerEmail).toBe("b@example.com");
    expect(p.renewalDate.toISOString()).toBe("2027-03-02T00:00:00.000Z");
  });

  it("refuses a missing provider, a bad email or an invalid date", async () => {
    await expect(createPolicy(asOwner(), east.id, input(new Date("2027-06-01"), { providerName: "  " }))).rejects.toThrow(/needs a provider/);
    await expect(createPolicy(asOwner(), east.id, input(new Date("2027-06-01"), { brokerEmail: "nope" }))).rejects.toThrow(/valid email/);
    await expect(createPolicy(asOwner(), east.id, input(new Date("garbage")))).rejects.toThrow(/valid date/);
  });

  it("lets an edit clear a field and re-validates the whole record", async () => {
    const p = await createPolicy(asOwner(), east.id, input(new Date("2027-06-01"), { brokerName: "Sam" }));
    const cleared = await updatePolicy(asOwner(), p.id, { brokerName: null });
    expect(cleared.brokerName).toBeNull();
    await expect(updatePolicy(asOwner(), p.id, { brokerEmail: "bad" })).rejects.toThrow(/valid email/);
  });

  it("records who changed it, without the details", async () => {
    const p = await createPolicy(asOwner(), east.id, input(new Date("2027-06-01"), { brokerName: "Sam Secret" }));
    const log = await prisma.auditLog.findFirst({ where: { entityId: p.id, action: "insurance.created" } });
    expect(log?.actorUserId).toBe(owner.id);
    expect(JSON.stringify(log?.metadata)).not.toContain("Sam Secret");
  });
});

describe("renewal reminders", () => {
  const now = new Date("2027-01-10T08:00:00Z");
  const today = startOfUtcDay(now);

  it("tells Owners and Portfolio Admins once, and nobody else", async () => {
    await createPolicy(asOwner(), east.id, input(addDays(today, 45)));
    expect(await sendRenewalReminders(now)).toMatchObject({ sent: 1, failed: 0 });

    const rows = await prisma.notification.findMany({ where: { organizationId: org.id, type: "INSURANCE_RENEWAL_DUE" } });
    expect(rows.map((r) => r.userId).sort()).toEqual([owner.id, admin.id].sort());
    expect(rows[0].title).toContain("45 days");
    expect(rows[0].title).toContain(east.name);
    expect(rows[0].link).toBe(`/properties/${east.id}?tab=insurance`);
  });

  it("does not repeat the next morning, but reminds again after the date is updated", async () => {
    const p = await createPolicy(asOwner(), east.id, input(addDays(today, 45)));
    await sendRenewalReminders(now);
    expect(await sendRenewalReminders(addDays(now, 1))).toMatchObject({ sent: 0, skipped: 1 });
    expect(await prisma.notification.count({ where: { organizationId: org.id, type: "INSURANCE_RENEWAL_DUE" } })).toBe(2);

    // The policy renewed: the next year's date is far off, so nothing yet...
    await updatePolicy(asOwner(), p.id, { renewalDate: addDays(today, 45 + 365) });
    expect(await sendRenewalReminders(now)).toMatchObject({ checked: 0, sent: 0 });
    // ...and once that new date is inside the window, it reminds again.
    expect(await sendRenewalReminders(addDays(now, 365))).toMatchObject({ sent: 1 });
  });

  it("leaves out policies more than 90 days away and ones whose date has passed", async () => {
    await createPolicy(asOwner(), east.id, input(addDays(today, 91)));
    await createPolicy(asOwner(), west.id, input(addDays(today, -1)));
    expect(await sendRenewalReminders(now)).toMatchObject({ checked: 0, sent: 0 });
    expect(await prisma.notification.count({ where: { organizationId: org.id } })).toBe(0);
  });

  it("includes the 90-day boundary and today itself", async () => {
    await createPolicy(asOwner(), east.id, input(addDays(today, 90)));
    await createPolicy(asOwner(), west.id, input(today));
    expect(await sendRenewalReminders(now)).toMatchObject({ sent: 2 });
  });
});
