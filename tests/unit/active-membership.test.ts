import { describe, expect, it } from "vitest";
import { chooseActiveMembership } from "@/lib/active-membership";

const m = (organizationId: string, day: number) => ({ organizationId, createdAt: new Date(2026, 0, day) });

describe("chooseActiveMembership", () => {
  const list = [m("late", 20), m("early", 2), m("mid", 10)];

  it("uses the organization the person chose", () => {
    expect(chooseActiveMembership(list, "mid")?.organizationId).toBe("mid");
  });

  it("falls back to the earliest membership with no choice, whatever order they arrive in", () => {
    expect(chooseActiveMembership(list, undefined)?.organizationId).toBe("early");
    expect(chooseActiveMembership([...list].reverse(), undefined)?.organizationId).toBe("early");
  });

  it("ignores a choice that is not one of their memberships", () => {
    expect(chooseActiveMembership(list, "someone-elses")?.organizationId).toBe("early");
  });

  it("returns nothing when there are no memberships", () => {
    expect(chooseActiveMembership([], "x")).toBeUndefined();
  });
});
