/**
 * Plan sheets and the pins photos carry on them, kept pure so the rules can
 * be tested without a database.
 *
 * A plan sheet is a property overlay — an image of a drawing, such as a
 * kitchen equipment plan — that is not laid on the site map: it has no map
 * edges. A photo taken on the walk is pinned to where it was taken on one
 * sheet, as fractions of the sheet's width and height, so the pin survives
 * the sheet being shown at any size. The pin lives in the photo's metadata
 * as `planPin`.
 */
import { z } from "zod";

/** Overlay categories that can be a plan sheet: drawings, not aerials. */
export const PLAN_SHEET_CATEGORIES = ["FLOOR_PLAN", "FFE_PLAN", "REFLECTED_CEILING_PLAN", "ROOF_PLAN", "SITE_PLAN", "OTHER"] as const;
export type PlanSheetCategory = (typeof PLAN_SHEET_CATEGORIES)[number];

export function isPlanSheetCategory(category: string): category is PlanSheetCategory {
  return (PLAN_SHEET_CATEGORIES as readonly string[]).includes(category);
}

/** An image overlay with no map edges: shown on its own, never on the map. */
export function isPlanSheet(overlay: { kind: string; north: number | null; south: number | null; east: number | null; west: number | null }) {
  return overlay.kind === "RASTER" && overlay.north === null && overlay.south === null && overlay.east === null && overlay.west === null;
}

/** True when none of the four map edges was given: the overlay is a plan sheet, not a map layer. */
export function hasNoEdges(input: { north?: number | null; south?: number | null; east?: number | null; west?: number | null }) {
  return [input.north, input.south, input.east, input.west].every((v) => v === undefined || v === null);
}

export type PlanPin = { sheetId: string; x: number; y: number } | { notOnPlan: true };

const fraction = z.number().finite().min(0).max(1);

/** What the pin endpoint accepts: a spot on a sheet, "not on plan", or null to clear. */
export const planPinInputSchema = z.union([
  z.object({ sheetId: z.string().min(1).max(100), x: fraction, y: fraction }).strict(),
  z.object({ notOnPlan: z.literal(true) }).strict(),
  z.null(),
]);

/** The pin a photo's metadata holds, or null when it has none or it is malformed. */
export function planPinOf(metadata: unknown): PlanPin | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const parsed = planPinInputSchema.safeParse((metadata as Record<string, unknown>).planPin ?? null);
  return parsed.success ? parsed.data : null;
}

export type RatingTone = "fix" | "watch" | "good" | "na" | "none";

/**
 * The Good / Watch / Fix rating an item was given, as a tone for its pin.
 * Matched by word, so "Fix", "fix" and "Fix now" read the same.
 */
export function ratingTone(selectValues: unknown): RatingTone {
  const value = Array.isArray(selectValues) && typeof selectValues[0] === "string" ? selectValues[0].trim().toLowerCase() : "";
  if (!value) return "none";
  if (value.startsWith("fix")) return "fix";
  if (value.startsWith("watch")) return "watch";
  if (value.startsWith("good")) return "good";
  if (value === "n/a" || value === "na" || value.startsWith("not ")) return "na";
  return "none";
}

/** True for a SELECT question that carries the Good / Watch / Fix scale. */
export function isRatingQuestion(question: { type: string; options: unknown }) {
  if (question.type !== "SELECT" || !Array.isArray(question.options)) return false;
  const opts = (question.options as unknown[]).map((o) => String(o).toLowerCase());
  return opts.some((o) => o.startsWith("fix")) && opts.some((o) => o.startsWith("good"));
}

/** The longest edge of a sheet's display copy: enough to read drawing tags on a phone at zoom. */
export const SHEET_DISPLAY_EDGE = 4000;

/** A display copy past this is made again smaller: function responses stop at 4.5 MB. */
export const SHEET_DISPLAY_MAX_BYTES = 4 * 1024 * 1024;

/** Derived key for a sheet's display copy; dot-separated, as Supabase rejects `~`. */
export function sheetDisplayKey(storageKey: string) {
  return `${storageKey}.sheet.jpg`;
}
