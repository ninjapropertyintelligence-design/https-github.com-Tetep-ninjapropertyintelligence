import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import { getMatterportProvider } from "@/lib/integrations/matterport-provider";
import { getStorageProvider, newObjectKey } from "@/lib/storage";
import { runAssetSuggestion } from "@/lib/ai/asset-suggestions";
import { AIProviderNotConfiguredError } from "@/lib/ai/provider";
import { SUPPORTED_MEDIA_TYPES } from "@/lib/ai/photo-analysis";
import { requireFeature, FEATURE_FLAGS } from "@/lib/feature-flags";
import { writeAuditLog } from "@/lib/audit";
import { propertyScopeWhere, type SessionContext } from "@/lib/tenant-scope";
import { EvidenceType, IssueSource } from "@/generated/prisma/client";

/**
 * MATTERPORT → PHOTOS → SUGGESTED ASSETS.
 *
 * Matterport knows the tour and its photos, not what equipment is in the
 * building. So the link is: pull the space's photos, keep them as the
 * property's own evidence, and let the AI propose equipment from each for a
 * person to confirm (the same suggest-then-confirm rule as every other photo).
 * Photos already imported are skipped, so running it again only adds new ones.
 */

/** Photos taken per run. Each one is a paid AI call, so a big tour is done in batches. */
export const MAX_IMPORT_PER_RUN = 12;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

export interface ImportResult {
  found: number;
  imported: number;
  alreadyImported: number;
  suggestionsCreated: number;
  skipped: Array<{ imageId: string; reason: string }>;
  aiConfigured: boolean;
}

export async function importMatterportPhotos(
  ctx: SessionContext,
  propertyId: string,
): Promise<ImportResult> {
  await requireFeature(ctx, FEATURE_FLAGS.MATTERPORT);
  const property = await prisma.property.findFirst({
    where: { AND: [{ id: propertyId }, propertyScopeWhere(ctx)] },
    select: { id: true },
  });
  if (!property) throw new ApiError(404, "Property not found");

  const link = await prisma.matterportPropertyLink.findFirst({
    where: { propertyId },
    orderBy: { linkedAt: "desc" },
    include: { space: true },
  });
  if (!link)
    throw new ApiError(404, "Link a Matterport space to this property first");

  const provider = getMatterportProvider();
  if (!provider.isConfigured()) {
    throw new ApiError(
      400,
      "Matterport API access is not configured on this server (token and secret)",
    );
  }

  const spaceId = link.space.externalSpaceId;
  let images;
  try {
    images = await provider.listSpaceImages(spaceId);
  } catch (err) {
    throw new ApiError(
      502,
      err instanceof Error ? err.message : "Matterport photo list failed",
    );
  }

  const known = await prisma.evidence.findMany({
    where: {
      organizationId: ctx.organizationId,
      propertyId,
      source: IssueSource.MATTERPORT,
    },
    select: { metadata: true },
  });
  const have = new Set(
    known
      .map(
        (e) =>
          (e.metadata as { matterportImageId?: string } | null)
            ?.matterportImageId,
      )
      .filter(Boolean) as string[],
  );

  const fresh = images.filter((i) => !have.has(i.id));
  const batch = fresh.slice(0, MAX_IMPORT_PER_RUN);
  const result: ImportResult = {
    found: images.length,
    imported: 0,
    alreadyImported: images.length - fresh.length,
    suggestionsCreated: 0,
    skipped: [],
    aiConfigured: true,
  };

  const storage = getStorageProvider();
  for (const image of batch) {
    try {
      const res = await fetch(image.url);
      if (!res.ok) throw new Error(`download returned ${res.status}`);
      const mime = (res.headers.get("content-type") ?? "")
        .split(";")[0]
        .trim()
        .toLowerCase();
      if (!SUPPORTED_MEDIA_TYPES.includes(mime))
        throw new Error(`unsupported type ${mime || "unknown"}`);
      const bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.length > MAX_IMAGE_BYTES) throw new Error("image too large");

      const ext =
        mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
      const key = newObjectKey(
        ctx.organizationId,
        `matterport-${spaceId}-${image.id}.${ext}`,
      );
      await storage.writeBytes(key, bytes);

      const evidence = await prisma.evidence.create({
        data: {
          organizationId: ctx.organizationId,
          propertyId,
          type: EvidenceType.PHOTO,
          source: IssueSource.MATTERPORT,
          storageKey: key,
          mimeType: mime,
          sizeBytes: bytes.length,
          captureDate: new Date(),
          uploadedById: ctx.userId,
          metadata: { matterportSpaceId: spaceId, matterportImageId: image.id },
        },
      });
      result.imported += 1;

      if (result.aiConfigured) {
        try {
          const out = await runAssetSuggestion({
            organizationId: ctx.organizationId,
            evidenceId: evidence.id,
            requestedById: ctx.userId,
          });
          result.suggestionsCreated += out.created;
        } catch (err) {
          if (
            err instanceof AIProviderNotConfiguredError ||
            (err instanceof ApiError && err.status === 503)
          ) {
            result.aiConfigured = false;
          } else
            result.skipped.push({
              imageId: image.id,
              reason: `AI: ${err instanceof Error ? err.message : "failed"}`,
            });
        }
      }
    } catch (err) {
      result.skipped.push({
        imageId: image.id,
        reason: err instanceof Error ? err.message : "failed",
      });
    }
  }

  await writeAuditLog({
    organizationId: ctx.organizationId,
    actorUserId: ctx.userId,
    action: "matterport.photos_imported",
    entityType: "Property",
    entityId: propertyId,
    metadata: {
      spaceId,
      found: result.found,
      imported: result.imported,
      suggestions: result.suggestionsCreated,
    },
  });
  return result;
}
