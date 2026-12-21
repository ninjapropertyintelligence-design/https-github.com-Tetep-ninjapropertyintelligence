import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import { evidenceScopeWhere, propertyScopeWhere, type SessionContext } from "@/lib/tenant-scope";
import { hasPermission } from "@/lib/permissions";
import { getAIProvider } from "@/lib/ai/provider-factory";
import { AIProviderNotConfiguredError, type JSONSchemaObject } from "@/lib/ai/provider";
import { MAX_ANALYZE_BYTES, SUPPORTED_MEDIA_TYPES } from "@/lib/ai/photo-analysis";
import { getOrMakeRendition } from "@/lib/media-renditions";
import { getStorageProvider } from "@/lib/storage";
import { recordUsage } from "@/lib/cost-metering";
import { writeAuditLog } from "@/lib/audit";
import { emitEvent, EVENT_TYPES } from "@/lib/events";
import { recalculatePropertyHealth } from "@/lib/scoring";
import { logEvent } from "@/lib/observability";
import { SCORING_CATEGORIES } from "@/lib/scoring-categories";
import { AIFindingStatus, EvidenceType, UsageMetricType } from "@/generated/prisma/client";

/**
 * AI ASSET SUGGESTIONS — the AI proposes an inventory, a person confirms it.
 *
 *   1. `suggestAssetsFromEvidence`: the model looks at ONE photo (or a 360°
 *      view, or a screenshot from a 3D tour) and lists the building equipment
 *      it can see. Each item is stored as an AssetSuggestion in SUGGESTED.
 *      No Asset exists, no score moves, the property's health is untouched.
 *   2. `reviewAssetSuggestion`: a person confirms (optionally correcting the
 *      name and type), which creates the Asset marked AI_HUMAN_VERIFIED and
 *      remembers the photo it came from, or rejects.
 *
 * Why suggest-only: a vision model misses things behind equipment and above
 * ceilings, cannot read a serial number or an install year off a wall, and is
 * sometimes confidently wrong. An inventory an insurer relies on has to be
 * one a person stood behind.
 */

/** The categories a suggestion can be filed under: the scoring ones, minus the derived "Issues", plus "Other". */
export const SUGGESTION_CATEGORIES = [...SCORING_CATEGORIES.filter((c) => c !== "Issues"), "Other"] as const;
export type SuggestionCategory = (typeof SUGGESTION_CATEGORIES)[number];

/** The most items one photo can yield. A photo claiming more than this is guessing. */
export const MAX_SUGGESTIONS_PER_PHOTO = 40;

/** Photos of these kinds can be searched for equipment. */
const SUGGESTABLE_TYPES: EvidenceType[] = [EvidenceType.PHOTO, EvidenceType.IMAGE_360, EvidenceType.DRONE_IMAGE];

/** How many already-recorded names are shown to the model, so it does not list them again. */
const KNOWN_NAMES_SHOWN = 100;

function suggestionSchema(): JSONSchemaObject {
  return {
    type: "object",
    additionalProperties: false,
    required: ["imageUsable", "summary", "assets"],
    properties: {
      imageUsable: {
        type: "boolean",
        description: "False when the image is too dark, blurred or obstructed to identify any equipment.",
      },
      summary: { type: "string", description: "One or two sentences on what the image shows and how much of it you could read." },
      assets: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "assetType", "category", "location", "confidence", "notes"],
          properties: {
            name: { type: "string", description: "Short plain name, e.g. 'Walk-in refrigerator' or 'Rooftop HVAC unit 1'." },
            assetType: { type: "string", description: "The kind of equipment, e.g. 'Commercial fryer', 'Fire extinguisher'." },
            category: {
              type: "string",
              enum: [...SUGGESTION_CATEGORIES],
              description: 'The building system it belongs to, or "Other" if none fits (most kitchen equipment is "Other").',
            },
            location: { type: "string", description: "Where in the image, e.g. 'left of the cooking line'." },
            confidence: { type: "number", description: "Your confidence that this is what you say it is, from 0 to 1." },
            notes: { type: "string", description: "Anything visible that helps a person find or check it. Empty if nothing." },
          },
        },
      },
    },
  };
}

const suggestionOutput = z.object({
  imageUsable: z.boolean(),
  summary: z.string().max(2000),
  assets: z
    .array(
      z.object({
        name: z.string().min(1).max(200),
        assetType: z.string().min(1).max(100),
        category: z.string().max(40),
        location: z.string().max(200),
        confidence: z.number().min(0).max(1),
        notes: z.string().max(1000),
      }),
    )
    .max(MAX_SUGGESTIONS_PER_PHOTO),
});

const SYSTEM_PROMPT = `You are a commercial building surveyor listing the equipment visible in one image of a business premises: a photo, a 360° view, or a screenshot from a 3D tour.

Rules:
- List only building equipment and safety equipment you can actually see: HVAC and rooftop units, electrical panels, water heaters, fire extinguishers, sprinklers, alarms, exit signs, kitchen hoods and fire-suppression systems, fryers, ovens, ranges, refrigeration, ice machines, generators, pumps, roofing, signage and similar. Do not list furniture, decor, tableware, food or people.
- Do not guess what you cannot see. Equipment hidden behind other things, above a ceiling or inside a cabinet is not listed.
- List each distinct unit separately, and number repeats ("Rooftop HVAC unit 1", "Rooftop HVAC unit 2").
- Do not state a brand, model, serial number or age unless it is legible in the image. Never invent one.
- A 360° view is a distorted wide image: be more cautious, and lower your confidence for anything small or at the edges.
- Set confidence honestly. A person will check every item before it is used, so a low-confidence item is better than a missing one, but never pad the list.
- If the image is too dark, blurred or obstructed, set imageUsable to false and return no assets.`;

function buildPrompt(known: string[], mediaKind: "photo" | "panorama"): string {
  const lines = [
    mediaKind === "panorama"
      ? "This is a 360° equirectangular view of one space. List the building equipment visible in it."
      : "List the building equipment visible in this image.",
  ];
  if (known.length > 0) {
    lines.push("", "These are already recorded for this property, so do not list them again:", ...known.map((n) => `- ${n}`));
  }
  return lines.join("\n");
}

/** Lower-cased and de-spaced, so "Walk-in  Refrigerator" and "walk-in refrigerator" are the same name. */
export function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Keeps the first of any items the model repeated, and drops ones already recorded. */
export function dropKnown<T extends { name: string }>(items: T[], knownNames: Iterable<string>): T[] {
  const seen = new Set([...knownNames].map(normalizeName));
  const kept: T[] = [];
  for (const item of items) {
    const key = normalizeName(item.name);
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(item);
  }
  return kept;
}

function requireAssetManager(ctx: SessionContext): void {
  // Creating assets is canManageAssets, and so is proposing them: the
  // permission that decides what the inventory contains. A paid vision call is
  // not something every uploader should be able to trigger.
  if (!hasPermission(ctx.role, "canManageAssets")) {
    throw new ApiError(403, "Missing permission: canManageAssets");
  }
}

/** Asks the AI what is in one photo. Checks who is asking, then runs it. */
export async function suggestAssetsFromEvidence(ctx: SessionContext, evidenceId: string) {
  requireAssetManager(ctx);
  const visible = await prisma.evidence.findFirst({
    where: { id: evidenceId, ...evidenceScopeWhere(ctx) },
    select: { id: true },
  });
  if (!visible) throw new ApiError(404, "Evidence not found");
  return runAssetSuggestion({ organizationId: ctx.organizationId, evidenceId: visible.id, requestedById: ctx.userId });
}

/**
 * The suggestion itself, with no session. Who may ask is decided BEFORE this
 * is called; this re-checks only what must hold whoever asked.
 *
 * Errors are ApiErrors whose status says whether trying again could help:
 * 502 (the provider failed or answered badly) may succeed next time; 4xx and
 * 503 (not configured) will not.
 */
export async function runAssetSuggestion(params: { organizationId: string; evidenceId: string; requestedById: string }) {
  const { organizationId } = params;
  const evidence = await prisma.evidence.findFirst({
    where: { id: params.evidenceId, organizationId },
    select: { id: true, propertyId: true, type: true, mimeType: true, sizeBytes: true, storageKey: true, thumbnailKey: true, previewKey: true },
  });
  if (!evidence) throw new ApiError(404, "Evidence not found");
  if (!evidence.propertyId) throw new ApiError(400, "This photo is not attached to a property");
  if (!SUGGESTABLE_TYPES.includes(evidence.type)) {
    throw new ApiError(400, "Only photos, 360° views and drone images can be searched for assets");
  }
  const propertyId = evidence.propertyId;

  // Suggestions still waiting for review are returned as they are rather than
  // paid for twice by a double click.
  const open = await prisma.assetSuggestion.findMany({
    where: { evidenceId: evidence.id, status: AIFindingStatus.SUGGESTED },
    orderBy: { createdAt: "asc" },
  });
  if (open.length > 0) return { suggestions: open, created: 0, summary: null as string | null, imageUsable: true, reused: true };

  const mimeType = (evidence.mimeType ?? "").toLowerCase();
  if (!SUPPORTED_MEDIA_TYPES.includes(mimeType)) {
    throw new ApiError(400, "Only JPEG, PNG, GIF or WebP images can be searched for assets");
  }

  // The image the model sees. The original when it is small enough; otherwise
  // the 1600px rendition, which keeps a large photo or panorama within the
  // vendors' limit instead of refusing it. A 360° view is almost always large.
  let bytes: Buffer | null = null;
  let sentMime = mimeType;
  const tooBig = evidence.sizeBytes !== null && Number(evidence.sizeBytes) > MAX_ANALYZE_BYTES;
  if (!tooBig) {
    bytes = await getStorageProvider().readBytes(evidence.storageKey);
    if (bytes && bytes.byteLength > MAX_ANALYZE_BYTES) bytes = null;
  }
  if (!bytes) {
    bytes = await getOrMakeRendition(evidence, "medium");
    sentMime = "image/jpeg";
  }
  if (!bytes || bytes.byteLength > MAX_ANALYZE_BYTES) {
    throw new ApiError(400, "This image could not be prepared for analysis; upload a smaller copy");
  }

  const [existingAssets, openElsewhere] = await Promise.all([
    prisma.asset.findMany({ where: { propertyId, organizationId, status: "ACTIVE" }, select: { name: true } }),
    prisma.assetSuggestion.findMany({ where: { propertyId, organizationId, status: AIFindingStatus.SUGGESTED }, select: { name: true } }),
  ]);
  const knownNames = [...existingAssets, ...openElsewhere].map((a) => a.name);

  const provider = getAIProvider();
  const startedAt = Date.now();
  let result;
  try {
    result = await provider.analyzeImage({
      system: SYSTEM_PROMPT,
      prompt: buildPrompt(knownNames.slice(0, KNOWN_NAMES_SHOWN), evidence.type === EvidenceType.IMAGE_360 ? "panorama" : "photo"),
      image: { mediaType: sentMime, base64: bytes.toString("base64") },
      schema: suggestionSchema(),
    });
  } catch (err) {
    if (err instanceof AIProviderNotConfiguredError) {
      throw new ApiError(503, "AI asset suggestions are not configured in this environment (no AI provider key is set)");
    }
    logEvent("ai.provider_call", {
      ok: false,
      organizationId,
      provider: provider.name,
      durationMs: Date.now() - startedAt,
      errorMessage: err instanceof Error ? err.message : "unknown",
    });
    throw new ApiError(502, "The AI provider could not analyse this image. Try again, or add the assets by hand.");
  }

  // Metered before validation: the call was made and billed whatever it returned.
  const meter = (metricType: UsageMetricType, quantity: number) =>
    recordUsage({
      organizationId,
      propertyId,
      metricType,
      quantity,
      source: "asset-suggestions",
      metadata: { provider: provider.name, evidenceId: evidence.id },
    });
  await meter(UsageMetricType.AI_REQUEST, 1);
  if (result.usage) {
    await meter(UsageMetricType.AI_INPUT_TOKENS, result.usage.inputTokens);
    await meter(UsageMetricType.AI_OUTPUT_TOKENS, result.usage.outputTokens);
  }
  logEvent("ai.provider_call", { ok: true, organizationId, provider: provider.name, durationMs: Date.now() - startedAt });

  const parsed = suggestionOutput.safeParse(result.output);
  if (!parsed.success) {
    throw new ApiError(502, "The AI provider returned an answer in the wrong shape. Try again, or add the assets by hand.");
  }
  const out = parsed.data;
  if (!out.imageUsable) {
    return { suggestions: [], created: 0, summary: out.summary, imageUsable: false, reused: false };
  }

  const fresh = dropKnown(out.assets, knownNames);
  const created = await prisma.$transaction(
    fresh.map((a) =>
      prisma.assetSuggestion.create({
        data: {
          organizationId,
          propertyId,
          evidenceId: evidence.id,
          name: a.name.trim(),
          assetType: a.assetType.trim(),
          // The enum in the schema should already hold. Checked anyway: an
          // unknown category must not become a building system that scoring
          // has never heard of.
          category: (SUGGESTION_CATEGORIES as readonly string[]).includes(a.category) ? a.category : "Other",
          location: a.location.trim() || null,
          notes: a.notes.trim() || null,
          confidence: a.confidence,
          provider: provider.name,
          requestedById: params.requestedById,
        },
      }),
    ),
  );

  await writeAuditLog({
    organizationId,
    actorUserId: params.requestedById,
    action: "asset_suggestions.requested",
    entityType: "Evidence",
    entityId: evidence.id,
    metadata: { propertyId, suggested: created.length, droppedAsKnown: out.assets.length - fresh.length },
  });

  return { suggestions: created, created: created.length, summary: out.summary, imageUsable: true, reused: false };
}

/** The suggestions waiting for review on one property, with the photo each came from. */
export async function listAssetSuggestions(ctx: SessionContext, propertyId: string) {
  requireAssetManager(ctx);
  const property = await prisma.property.findFirst({
    where: { AND: [{ id: propertyId }, propertyScopeWhere(ctx)] },
    select: { id: true },
  });
  if (!property) throw new ApiError(404, "Property not found");
  return prisma.assetSuggestion.findMany({
    where: { propertyId: property.id, organizationId: ctx.organizationId, status: AIFindingStatus.SUGGESTED, evidence: evidenceScopeWhere(ctx) },
    orderBy: [{ createdAt: "desc" }, { name: "asc" }],
  });
}

/** The building system an asset of this category is filed under, made the first time it is needed. */
async function systemForCategory(category: string): Promise<string | null> {
  if (category === "Other") return null;
  const existing = await prisma.buildingSystem.findFirst({ where: { name: category, category } });
  if (existing) return existing.id;
  return (await prisma.buildingSystem.create({ data: { name: category, category } })).id;
}

export async function reviewAssetSuggestion(
  ctx: SessionContext,
  suggestionId: string,
  input: {
    decision: "confirm" | "reject";
    /** What the reviewer calls it, when they disagree with the AI. */
    name?: string | null;
    assetType?: string | null;
    note?: string | null;
  },
) {
  requireAssetManager(ctx);
  const suggestion = await prisma.assetSuggestion.findFirst({
    where: {
      id: suggestionId,
      organizationId: ctx.organizationId,
      property: propertyScopeWhere(ctx),
      evidence: evidenceScopeWhere(ctx),
    },
  });
  if (!suggestion) throw new ApiError(404, "Suggestion not found");
  if (suggestion.status !== AIFindingStatus.SUGGESTED) throw new ApiError(409, "This suggestion has already been reviewed");
  const note = input.note?.trim() || null;

  if (input.decision === "reject") {
    const claimed = await prisma.assetSuggestion.updateMany({
      where: { id: suggestion.id, status: AIFindingStatus.SUGGESTED },
      data: { status: AIFindingStatus.REJECTED, reviewedById: ctx.userId, reviewedAt: new Date(), reviewNote: note },
    });
    if (claimed.count === 0) throw new ApiError(409, "This suggestion has already been reviewed");
    await writeAuditLog({
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      action: "asset_suggestion.rejected",
      entityType: "AssetSuggestion",
      entityId: suggestion.id,
    });
    return { suggestion: await prisma.assetSuggestion.findUniqueOrThrow({ where: { id: suggestion.id } }), asset: null };
  }

  const name = (input.name ?? suggestion.name).trim();
  const assetType = (input.assetType ?? suggestion.assetType).trim();
  if (!name) throw new ApiError(400, "An asset needs a name");
  if (!assetType) throw new ApiError(400, "An asset needs a type");
  if (name.length > 200 || assetType.length > 100) throw new ApiError(400, "That name or type is too long");
  const systemId = await systemForCategory(suggestion.category);
  const edited = name !== suggestion.name || assetType !== suggestion.assetType;

  // One transaction: the claim and the asset stand or fall together, so a
  // double click can never leave two assets for one suggestion, nor a
  // confirmed suggestion with no asset behind it.
  const asset = await prisma.$transaction(async (tx) => {
    const claimed = await tx.assetSuggestion.updateMany({
      where: { id: suggestion.id, status: AIFindingStatus.SUGGESTED },
      data: { status: AIFindingStatus.HUMAN_VERIFIED, reviewedById: ctx.userId, reviewedAt: new Date(), reviewNote: note },
    });
    if (claimed.count === 0) throw new ApiError(409, "This suggestion has already been reviewed");
    const created = await tx.asset.create({
      data: {
        organizationId: ctx.organizationId,
        propertyId: suggestion.propertyId,
        systemId,
        name,
        assetType,
        // Left unscored: the AI named it, nobody has rated its condition yet.
        // A condition comes from an inspection or a confirmed photo finding.
        validationStatus: "AI_HUMAN_VERIFIED",
        updatedBy: ctx.userId,
      },
    });
    await tx.assetSuggestion.update({ where: { id: suggestion.id }, data: { createdAssetId: created.id } });
    return created;
  });

  await Promise.all([
    recalculatePropertyHealth(suggestion.propertyId),
    emitEvent({
      organizationId: ctx.organizationId,
      propertyId: suggestion.propertyId,
      type: EVENT_TYPES.ASSET_CREATED,
      actorUserId: ctx.userId,
      payload: { assetId: asset.id, name: asset.name, source: "ai_suggestion" },
    }),
    writeAuditLog({
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      action: "asset_suggestion.confirmed",
      entityType: "AssetSuggestion",
      entityId: suggestion.id,
      metadata: { assetId: asset.id, evidenceId: suggestion.evidenceId, edited },
    }),
  ]);

  return { suggestion: await prisma.assetSuggestion.findUniqueOrThrow({ where: { id: suggestion.id } }), asset };
}
