import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import {
  createInvitation,
  type CreateInvitationInput,
} from "@/lib/invitation-service";
import { buildOperatingContext } from "@/lib/operate-mode";
import { CaptureJobSiteStatus, Role } from "@/generated/prisma/client";
import type { SessionContext } from "@/lib/tenant-scope";

/**
 * What the platform team does that no customer can: sign up customers, register
 * the vendor companies it works with, give people access, and see what is
 * waiting for its approval.
 *
 * Every function starts with `requirePlatformAdmin`. A customer's Owner holds
 * every customer permission and still cannot call any of this, and neither can
 * a support session (read-only impersonation clears `isPlatformAdmin`).
 */

export function requirePlatformAdmin(ctx: SessionContext) {
  if (!ctx.isPlatformAdmin)
    throw new ApiError(403, "Platform administrators only");
}

// ---------------------------------------------------------------------------
// Customers (organizations)
// ---------------------------------------------------------------------------

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(120),
  /** Lower-case letters, digits and dashes. Derived from the name when omitted. */
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9]+(-[a-z0-9]+)*$/,
      "Use lower-case letters, numbers and dashes",
    )
    .max(60)
    .optional(),
  planKey: z.string().max(60).optional(),
  /** Who runs this customer day to day. Invited by email; optional. */
  firstAdmin: z
    .object({
      email: z.string().trim().email().max(200),
      name: z.string().trim().max(120).nullish(),
      role: z.enum(["OWNER", "PORTFOLIO_ADMIN"]).default("PORTFOLIO_ADMIN"),
    })
    .optional(),
});
export type CreateOrganizationInput = z.input<typeof createOrganizationSchema>;

export function slugFromName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** The context for acting inside a customer from a platform-admin request. */
async function actingContext(
  ctx: SessionContext,
  organizationId: string,
): Promise<SessionContext> {
  const [user, org] = await Promise.all([
    prisma.user.findUnique({
      where: { id: ctx.userId },
      select: { id: true, name: true, email: true, mfaEnabledAt: true },
    }),
    prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true },
    }),
  ]);
  if (!user) throw new ApiError(401, "Not authenticated");
  if (!org) throw new ApiError(404, "Customer not found");
  return buildOperatingContext(user, org);
}

/**
 * Creates a customer: the organization, its first portfolio, its plan and an
 * onboarding checklist, and optionally invites the person who will run it.
 * The organization is the tenant boundary, so this is the one place a tenant
 * comes into existence.
 */
export async function createOrganization(
  ctx: SessionContext,
  rawInput: CreateOrganizationInput,
) {
  requirePlatformAdmin(ctx);
  const input = createOrganizationSchema.parse(rawInput);
  const slug = input.slug ?? slugFromName(input.name);
  if (!slug)
    throw new ApiError(
      400,
      "Could not make a web address from that name; enter one",
    );
  if (
    await prisma.organization.findUnique({
      where: { slug },
      select: { id: true },
    })
  ) {
    throw new ApiError(
      409,
      `The address "${slug}" is already taken. Choose another.`,
    );
  }

  const plan = await prisma.subscriptionPlan.findUnique({
    where: { key: input.planKey ?? "founding_partner" },
  });
  if (!plan) {
    throw new ApiError(
      400,
      "Subscription plans have not been set up on this server. Run `npm run db:seed-reference` first.",
    );
  }

  const organization = await prisma.$transaction(async (tx) => {
    const org = await tx.organization.create({
      data: { name: input.name, slug },
    });
    await tx.portfolio.create({
      data: { organizationId: org.id, name: `${org.name} Portfolio` },
    });
    await tx.organizationSubscription.create({
      data: { organizationId: org.id, planId: plan.id, status: "active" },
    });
    await tx.onboardingProgress.create({ data: { organizationId: org.id } });
    return org;
  });

  await writeAuditLog({
    organizationId: organization.id,
    actorUserId: ctx.userId,
    action: "platform.organization_created",
    entityType: "Organization",
    entityId: organization.id,
    metadata: { slug, plan: plan.key },
  });

  let invitation: Awaited<ReturnType<typeof createInvitation>> | null = null;
  if (input.firstAdmin) {
    invitation = await inviteToOrganization(ctx, organization.id, {
      email: input.firstAdmin.email,
      name: input.firstAdmin.name ?? null,
      role:
        input.firstAdmin.role === "OWNER" ? Role.OWNER : Role.PORTFOLIO_ADMIN,
    });
  }
  return { organization, invitation };
}

export async function listCustomers(ctx: SessionContext) {
  requirePlatformAdmin(ctx);
  const [orgs, vendorCounts] = await Promise.all([
    prisma.organization.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        subscription: { include: { plan: { select: { name: true } } } },
        _count: { select: { properties: true, memberships: true } },
      },
    }),
    prisma.vendor.groupBy({ by: ["organizationId"], _count: { _all: true } }),
  ]);
  const vendorsByOrg = new Map(
    vendorCounts.map((v) => [v.organizationId, v._count._all]),
  );
  return orgs.map((o) => ({ ...o, vendorCount: vendorsByOrg.get(o.id) ?? 0 }));
}

/** One customer with its people, vendors and what is waiting on the platform. */
export async function getCustomer(ctx: SessionContext, organizationId: string) {
  requirePlatformAdmin(ctx);
  const [org, vendors] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: organizationId },
      include: {
        subscription: { include: { plan: { select: { name: true } } } },
        portfolios: { select: { id: true, name: true } },
        memberships: {
          include: {
            user: { select: { id: true, name: true, email: true } },
            vendor: { select: { name: true } },
          },
          orderBy: { createdAt: "asc" },
        },
        invitations: {
          where: {
            acceptedAt: null,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            email: true,
            role: true,
            createdAt: true,
            vendor: { select: { name: true } },
          },
        },
        _count: { select: { properties: true } },
      },
    }),
    prisma.vendor.findMany({
      where: { organizationId },
      orderBy: { name: "asc" },
    }),
  ]);
  if (!org) throw new ApiError(404, "Customer not found");
  return { ...org, vendors };
}

/**
 * Sends an invitation into a customer on the platform team's behalf. Goes
 * through the same invitation service as a customer's own admin, acting as an
 * Owner of that customer, so every rule about roles, vendors and grants
 * applies unchanged.
 */
export async function inviteToOrganization(
  ctx: SessionContext,
  organizationId: string,
  input: CreateInvitationInput,
) {
  requirePlatformAdmin(ctx);
  return createInvitation(await actingContext(ctx, organizationId), input);
}

// ---------------------------------------------------------------------------
// Vendor companies (shared across customers)
// ---------------------------------------------------------------------------

export const createVendorCompanySchema = z.object({
  name: z.string().trim().min(2).max(200),
  trade: z.string().trim().max(100).nullish(),
  contactEmail: z.string().trim().email().max(200).nullish(),
  contactPhone: z.string().trim().max(50).nullish(),
  notes: z.string().trim().max(2000).nullish(),
});
export type CreateVendorCompanyInput = z.input<
  typeof createVendorCompanySchema
>;

export async function createVendorCompany(
  ctx: SessionContext,
  rawInput: CreateVendorCompanyInput,
) {
  requirePlatformAdmin(ctx);
  const input = createVendorCompanySchema.parse(rawInput);
  const existing = await prisma.vendorCompany.findFirst({
    where: { name: { equals: input.name, mode: "insensitive" } },
    select: { id: true },
  });
  if (existing)
    throw new ApiError(409, "A vendor with that name already exists");
  const company = await prisma.vendorCompany.create({
    data: {
      name: input.name,
      trade: input.trade || null,
      contactEmail: input.contactEmail || null,
      contactPhone: input.contactPhone || null,
      notes: input.notes || null,
    },
  });
  await writeAuditLog({
    actorUserId: ctx.userId,
    action: "platform.vendor_company_created",
    entityType: "VendorCompany",
    entityId: company.id,
  });
  return company;
}

export async function listVendorCompanies(ctx: SessionContext) {
  requirePlatformAdmin(ctx);
  const [companies, orgs] = await Promise.all([
    prisma.vendorCompany.findMany({
      orderBy: { name: "asc" },
      include: { vendors: { select: { id: true, organizationId: true } } },
    }),
    prisma.organization.findMany({
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  return companies.map((c) => ({
    ...c,
    customers: c.vendors.map((v) => ({
      id: v.organizationId,
      name: orgName.get(v.organizationId) ?? "—",
    })),
  }));
}

/**
 * Makes a vendor company available to a customer. Safe to repeat: the second
 * call returns the customer's existing copy. The copy is what the customer's
 * capture jobs and vendor logins point at.
 */
export async function assignVendorToCustomer(
  ctx: SessionContext,
  companyId: string,
  organizationId: string,
) {
  requirePlatformAdmin(ctx);
  const [company, org] = await Promise.all([
    prisma.vendorCompany.findUnique({ where: { id: companyId } }),
    prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true },
    }),
  ]);
  if (!company) throw new ApiError(404, "Vendor not found");
  if (!org) throw new ApiError(404, "Customer not found");

  const existing = await prisma.vendor.findFirst({
    where: { organizationId, companyId },
  });
  if (existing) return { vendor: existing, created: false };

  const vendor = await prisma.vendor.create({
    data: {
      organizationId,
      companyId,
      name: company.name,
      trade: company.trade,
      contactEmail: company.contactEmail,
      contactPhone: company.contactPhone,
    },
  });
  await writeAuditLog({
    organizationId,
    actorUserId: ctx.userId,
    action: "platform.vendor_assigned",
    entityType: "Vendor",
    entityId: vendor.id,
    metadata: { companyId, company: company.name },
  });
  return { vendor, created: true };
}

/**
 * Invites a person to work for a vendor company inside a customer, assigning
 * the company to the customer first when it is not already.
 */
export async function inviteVendorUser(
  ctx: SessionContext,
  params: {
    companyId: string;
    organizationId: string;
    email: string;
    name?: string | null;
  },
) {
  requirePlatformAdmin(ctx);
  const { vendor } = await assignVendorToCustomer(
    ctx,
    params.companyId,
    params.organizationId,
  );
  return inviteToOrganization(ctx, params.organizationId, {
    email: params.email,
    name: params.name ?? null,
    role: Role.VENDOR,
    vendorId: vendor.id,
  });
}

// ---------------------------------------------------------------------------
// Approvals
// ---------------------------------------------------------------------------

/** Sites a vendor has submitted that are waiting for the platform team, oldest first. */
export async function listPendingApprovals(ctx: SessionContext) {
  requirePlatformAdmin(ctx);
  return prisma.captureJobSite.findMany({
    where: { status: CaptureJobSiteStatus.SUBMITTED },
    orderBy: { submittedAt: "asc" },
    take: 200,
    select: {
      id: true,
      submittedAt: true,
      property: { select: { id: true, name: true, city: true } },
      job: {
        select: {
          id: true,
          title: true,
          organizationId: true,
          organization: { select: { name: true } },
          vendor: { select: { name: true } },
        },
      },
    },
  });
}
