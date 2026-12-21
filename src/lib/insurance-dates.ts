/**
 * Renewal-date arithmetic for insurance policies.
 *
 * Pure and dependency-free so the rules can be tested without a database.
 * Everything works in whole UTC calendar days: a renewal date is a calendar
 * date ("1 March"), not an instant, so "how many days until it" must not move
 * with the time of day or the server's timezone.
 */

/** The audit report should be in the underwriter's hands this many days before renewal. */
export const AUDIT_DUE_DAYS_BEFORE_RENEWAL = 60;

/** The audit window opens, and the owner is reminded, this many days before renewal. */
export const REMINDER_DAYS_BEFORE_RENEWAL = 90;

const DAY_MS = 86_400_000;

/** Midnight UTC of the date's calendar day. */
export function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Whole days from `from`'s day to `to`'s day; negative once `to` has passed. */
export function daysBetween(from: Date, to: Date): number {
  return Math.round((startOfUtcDay(to).getTime() - startOfUtcDay(from).getTime()) / DAY_MS);
}

export function addDays(d: Date, days: number): Date {
  return new Date(startOfUtcDay(d).getTime() + days * DAY_MS);
}

/** The day by which the audit should be finished for this renewal. */
export function auditDueDate(renewalDate: Date): Date {
  return addDays(renewalDate, -AUDIT_DUE_DAYS_BEFORE_RENEWAL);
}

/** The first day the audit window is open, and the reminder goes out. */
export function auditWindowOpens(renewalDate: Date): Date {
  return addDays(renewalDate, -REMINDER_DAYS_BEFORE_RENEWAL);
}

export type RenewalStatus =
  /** More than 90 days out: nothing to do yet. */
  | "upcoming"
  /** Inside the 90-day window, audit not yet due. */
  | "audit_window"
  /** Inside the last 60 days: the audit report should be with the underwriter now. */
  | "audit_due"
  /** The renewal date has passed: the date needs updating. */
  | "lapsed";

export function renewalStatus(renewalDate: Date, today: Date = new Date()): RenewalStatus {
  const days = daysBetween(today, renewalDate);
  if (days < 0) return "lapsed";
  if (days < AUDIT_DUE_DAYS_BEFORE_RENEWAL) return "audit_due";
  if (days <= REMINDER_DAYS_BEFORE_RENEWAL) return "audit_window";
  return "upcoming";
}

/** Whether the reminder should go out today for a policy that has not been reminded for this renewal. */
export function reminderIsDue(renewalDate: Date, today: Date = new Date()): boolean {
  const days = daysBetween(today, renewalDate);
  return days >= 0 && days <= REMINDER_DAYS_BEFORE_RENEWAL;
}
