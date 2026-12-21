import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { hasPermission } from "@/lib/permissions";
import { propertyScopeWhere, type SessionContext } from "@/lib/tenant-scope";
import { notifyInsuranceManagers } from "@/lib/notifications";
import { addDays, auditDueDate, daysBetween, startOfUtcDay, REMINDER_DAYS_BEFORE_RENEWAL } from "@/lib/insurance-dates";
import type { InsurancePolicyType } from "@/generated/prisma/client";

/**
 * Insurance details, stage 1: who insures a property, through which broker,
 * what kind of policy, and when it renews.
 *
 * Every function here is gated on `canManageInsurance` — viewing included. A
 * property you can see is not a policy you can see: insurance is
 * owner-level information, so it is checked on top of property scope, never
 * instead of it.
 */

export interface InsurancePolicyInput {
  policyType: InsurancePolicyType;
  providerName: string;
  brokerName?: string | null;
  brokerEmail?: string | null;
  brokerPhone?: string | null;
  contactName?: string | null;
  /** A calendar date. Only its UTC day is kept. */
  renewalDate: Date;
}

function requireInsurance(ctx: SessionContext) {
  if (!hasPermission(ctx.role, "canManageInsurance")) {
    throw new ApiError(403, "Missing permission: canManageInsurance");
  }
}

async function assertPropertyInScope(ctx: SessionContext, propertyId: string) {
  const property = await prisma.property.findFirst({
    where: { AND: [{ id: propertyId }, propertyScopeWhere(ctx)] },
    select: { id: true },
  });
  if (!property) throw new ApiError(404, "Property not found");
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Trims; an empty string means "not given", stored as null. */
function clean(value: string | null | undefined, max: number, label: string): string | null {
  const v = value?.trim();
  if (!v) return null;
  if (v.length > max) throw new ApiError(400, `${label} is too long (at most ${max} characters)`);
  return v;
}

function validate(input: InsurancePolicyInput) {
  const providerName = clean(input.providerName, 200, "Provider");
  if (!providerName) throw new ApiError(400, "An insurance record needs a provider");
  const brokerEmail = clean(input.brokerEmail, 200, "Broker email");
  if (brokerEmail && !EMAIL.test(brokerEmail)) throw new ApiError(400, "Broker email is not a valid email address");
  if (Number.isNaN(input.renewalDate.getTime())) throw new ApiError(400, "Renewal date is not a valid date");
  return {
    policyType: input.policyType,
    providerName,
    brokerName: clean(input.brokerName, 200, "Broker name"),
    brokerEmail,
    brokerPhone: clean(input.brokerPhone, 50, "Broker phone"),
    contactName: clean(input.contactName, 200, "Contact"),
    renewalDate: startOfUtcDay(input.renewalDate),
  };
}

export async function listPolicies(ctx: SessionContext, propertyId: string) {
  requireInsurance(ctx);
  await assertPropertyInScope(ctx, propertyId);
  return prisma.insurancePolicy.findMany({
    where: { propertyId, organizationId: ctx.organizationId },
    orderBy: [{ renewalDate: "asc" }, { providerName: "asc" }],
  });
}

export async function createPolicy(ctx: SessionContext, propertyId: string, input: InsurancePolicyInput) {
  requireInsurance(ctx);
  await assertPropertyInScope(ctx, propertyId);
  const data = validate(input);
  const policy = await prisma.insurancePolicy.create({
    data: { ...data, organizationId: ctx.organizationId, propertyId, createdById: ctx.userId },
  });
  // Ids only: the audit trail records that insurance changed and who changed
  // it, not the commercial detail itself.
  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorUserId: ctx.userId,
    action: "insurance.created",
    entityType: "InsurancePolicy",
    entityId: policy.id,
    metadata: { propertyId },
  });
  return policy;
}

async function loadPolicy(ctx: SessionContext, policyId: string) {
  const policy = await prisma.insurancePolicy.findFirst({
    where: { id: policyId, organizationId: ctx.organizationId, property: propertyScopeWhere(ctx) },
  });
  if (!policy) throw new ApiError(404, "Insurance record not found");
  return policy;
}

export async function updatePolicy(ctx: SessionContext, policyId: string, input: Partial<InsurancePolicyInput>) {
  requireInsurance(ctx);
  const existing = await loadPolicy(ctx, policyId);
  // Validated as the whole record it will become, so a partial edit cannot
  // leave behind something a create would have refused.
  const merged = validate({
    policyType: input.policyType ?? existing.policyType,
    providerName: input.providerName ?? existing.providerName,
    brokerName: input.brokerName === undefined ? existing.brokerName : input.brokerName,
    brokerEmail: input.brokerEmail === undefined ? existing.brokerEmail : input.brokerEmail,
    brokerPhone: input.brokerPhone === undefined ? existing.brokerPhone : input.brokerPhone,
    contactName: input.contactName === undefined ? existing.contactName : input.contactName,
    renewalDate: input.renewalDate ?? existing.renewalDate,
  });
  const policy = await prisma.insurancePolicy.update({ where: { id: existing.id }, data: merged });
  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorUserId: ctx.userId,
    action: "insurance.updated",
    entityType: "InsurancePolicy",
    entityId: policy.id,
    metadata: { propertyId: policy.propertyId },
  });
  return policy;
}

export async function deletePolicy(ctx: SessionContext, policyId: string) {
  requireInsurance(ctx);
  const existing = await loadPolicy(ctx, policyId);
  await prisma.insurancePolicy.delete({ where: { id: existing.id } });
  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorUserId: ctx.userId,
    action: "insurance.deleted",
    entityType: "InsurancePolicy",
    entityId: existing.id,
    metadata: { propertyId: existing.propertyId },
  });
}

/**
 * The daily sweep behind the renewal reminder.
 *
 * Reminds once per renewal cycle: a policy is reminded when its renewal is
 * within the next 90 days and it has not already been reminded for that exact
 * date. Updating the date after the policy renews is what re-arms it for the
 * next year. A policy whose date has already passed is not reminded — there is
 * nothing left to prepare for, and the page shows it as lapsed instead.
 *
 * One policy's failure (a mail outage, a deleted property) does not stop the
 * rest; it is counted and left for tomorrow's sweep, because the reminder is
 * only marked sent after it was delivered.
 */
export async function sendRenewalReminders(now: Date = new Date()) {
  const today = startOfUtcDay(now);
  const horizon = addDays(today, REMINDER_DAYS_BEFORE_RENEWAL);
  const due = await prisma.insurancePolicy.findMany({
    where: { renewalDate: { gte: today, lte: horizon } },
    include: { property: { select: { id: true, name: true } } },
  });

  let sent = 0;
  let failed = 0;
  for (const policy of due) {
    // "Already reminded for this renewal date" compares a column with another
    // column, which is clearer here than in the query (and the window is small).
    if (policy.reminderSentForRenewal && policy.reminderSentForRenewal.getTime() === policy.renewalDate.getTime()) continue;
    try {
      const days = daysBetween(today, policy.renewalDate);
      const renews = policy.renewalDate.toISOString().slice(0, 10);
      const due60 = auditDueDate(policy.renewalDate).toISOString().slice(0, 10);
      await notifyInsuranceManagers({
        organizationId: policy.organizationId,
        type: "INSURANCE_RENEWAL_DUE",
        title: `Insurance renews in ${days} day${days === 1 ? "" : "s"}: ${policy.property.name}`,
        body: `${policy.providerName} (${renews}). Have the audit report ready for the underwriter by ${due60}.`,
        link: `/properties/${policy.property.id}?tab=insurance`,
      });
      await prisma.insurancePolicy.update({
        where: { id: policy.id },
        data: { reminderSentForRenewal: policy.renewalDate },
      });
      sent += 1;
    } catch (err) {
      failed += 1;
      console.error("Failed to send an insurance renewal reminder", policy.id, err);
    }
  }
  return { checked: due.length, sent, failed, skipped: due.length - sent - failed };
}
