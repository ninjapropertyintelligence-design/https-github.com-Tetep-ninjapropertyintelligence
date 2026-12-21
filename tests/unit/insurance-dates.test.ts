import { describe, expect, it } from "vitest";
import { Role } from "@/generated/prisma/client";
import { hasPermission } from "@/lib/permissions";
import {
  addDays,
  auditDueDate,
  auditWindowOpens,
  daysBetween,
  reminderIsDue,
  renewalStatus,
} from "@/lib/insurance-dates";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe("renewal arithmetic", () => {
  it("counts whole calendar days, whatever the time of day", () => {
    expect(daysBetween(new Date("2027-01-01T23:59:00Z"), day("2027-01-02"))).toBe(1);
    expect(daysBetween(new Date("2027-01-01T00:00:01Z"), day("2027-01-01"))).toBe(0);
    expect(daysBetween(day("2027-01-05"), day("2027-01-01"))).toBe(-4);
  });

  it("puts the audit report 60 days before renewal and opens the window at 90", () => {
    expect(auditDueDate(day("2027-03-01")).toISOString().slice(0, 10)).toBe("2026-12-31");
    expect(auditWindowOpens(day("2027-03-31")).toISOString().slice(0, 10)).toBe("2026-12-31");
    expect(addDays(day("2027-02-28"), 1).toISOString().slice(0, 10)).toBe("2027-03-01");
  });
});

describe("renewal status", () => {
  const renewal = day("2027-06-01");
  const at = (offsetDays: number) => addDays(renewal, -offsetDays);

  it("moves through the stages as renewal approaches", () => {
    expect(renewalStatus(renewal, at(91))).toBe("upcoming");
    expect(renewalStatus(renewal, at(90))).toBe("audit_window");
    expect(renewalStatus(renewal, at(60))).toBe("audit_window");
    expect(renewalStatus(renewal, at(59))).toBe("audit_due");
    expect(renewalStatus(renewal, at(0))).toBe("audit_due");
    expect(renewalStatus(renewal, at(-1))).toBe("lapsed");
  });

  it("reminds from 90 days out until the date passes, and never after", () => {
    expect(reminderIsDue(renewal, at(91))).toBe(false);
    expect(reminderIsDue(renewal, at(90))).toBe(true);
    expect(reminderIsDue(renewal, at(0))).toBe(true);
    expect(reminderIsDue(renewal, at(-1))).toBe(false);
  });
});

describe("who may see insurance", () => {
  it("is limited to Owners and Portfolio Admins", () => {
    const holders = Object.values(Role).filter((r) => hasPermission(r, "canManageInsurance"));
    expect(holders.sort()).toEqual([Role.OWNER, Role.PORTFOLIO_ADMIN].sort());
  });
});
