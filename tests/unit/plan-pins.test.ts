import { describe, expect, it } from "vitest";
import { hasNoEdges, isPlanSheet, isPlanSheetCategory, isRatingQuestion, planPinInputSchema, planPinOf, ratingTone } from "@/lib/plan-pins";

describe("plan pins", () => {
  it("reads a pin from photo metadata and ignores anything malformed", () => {
    expect(planPinOf({ planPin: { sheetId: "s1", x: 0.25, y: 0.5 } })).toEqual({ sheetId: "s1", x: 0.25, y: 0.5 });
    expect(planPinOf({ planPin: { notOnPlan: true } })).toEqual({ notOnPlan: true });
    expect(planPinOf({ heading: 90 })).toBeNull();
    expect(planPinOf({ planPin: { sheetId: "s1", x: 1.5, y: 0.5 } })).toBeNull();
    expect(planPinOf({ planPin: "here" })).toBeNull();
    expect(planPinOf(null)).toBeNull();
    expect(planPinOf([])).toBeNull();
  });

  it("accepts only fractions inside the sheet", () => {
    expect(planPinInputSchema.safeParse({ sheetId: "s", x: 0, y: 1 }).success).toBe(true);
    expect(planPinInputSchema.safeParse({ sheetId: "s", x: -0.01, y: 0.5 }).success).toBe(false);
    expect(planPinInputSchema.safeParse({ sheetId: "s", x: 0.5 }).success).toBe(false);
    expect(planPinInputSchema.safeParse({ notOnPlan: false }).success).toBe(false);
    expect(planPinInputSchema.safeParse(null).success).toBe(true);
  });

  it("treats an edge-less drawing as a sheet, never an aerial", () => {
    expect(hasNoEdges({})).toBe(true);
    expect(hasNoEdges({ north: null, south: null })).toBe(true);
    expect(hasNoEdges({ north: 39 })).toBe(false);
    expect(isPlanSheetCategory("FFE_PLAN")).toBe(true);
    expect(isPlanSheetCategory("AERIAL")).toBe(false);
    const none = { north: null, south: null, east: null, west: null };
    expect(isPlanSheet({ kind: "RASTER", ...none })).toBe(true);
    expect(isPlanSheet({ kind: "VECTOR", ...none })).toBe(false);
    expect(isPlanSheet({ kind: "RASTER", ...none, north: 39 })).toBe(false);
  });

  it("colours a pin by its Good / Watch / Fix rating", () => {
    expect(ratingTone(["Fix"])).toBe("fix");
    expect(ratingTone(["watch"])).toBe("watch");
    expect(ratingTone(["Good"])).toBe("good");
    expect(ratingTone(["N/A"])).toBe("na");
    expect(ratingTone([])).toBe("none");
    expect(ratingTone(undefined)).toBe("none");
    expect(isRatingQuestion({ type: "SELECT", options: ["Good", "Watch", "Fix", "N/A"] })).toBe(true);
    expect(isRatingQuestion({ type: "SELECT", options: ["Yes", "No"] })).toBe(false);
    expect(isRatingQuestion({ type: "TEXT", options: ["Good", "Fix"] })).toBe(false);
  });
});
