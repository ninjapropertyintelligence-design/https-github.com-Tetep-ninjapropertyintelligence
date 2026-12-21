import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import { writeAuditLog } from "@/lib/audit";
import { emitEvent, EVENT_TYPES } from "@/lib/events";
import { resolvePropertyCoordinates } from "@/lib/geocoding-service";
import { createPropertySchema } from "@/lib/validation";
import type { z } from "zod";
import type { SessionContext } from "@/lib/tenant-scope";

export type CreatePropertyInput = z.infer<typeof createPropertySchema>;

/**
 * Adds a location to the caller's organization.
 *
 * Shared by the API route and by the platform admin adding a customer's
 * location while operating inside that customer. The caller's permission is
 * checked by the route; the portfolio and region are re-checked here against
 * the caller's organization, because ids from a client are never trusted.
 */
export async function createProperty(ctx: SessionContext, input: CreatePropertyInput) {
  const portfolio = await prisma.portfolio.findFirst({
    where: { id: input.portfolioId, organizationId: ctx.organizationId },
  });
  if (!portfolio) throw new ApiError(400, "Invalid portfolioId for this organization");

  if (input.regionId) {
    const region = await prisma.region.findFirst({
      where: { id: input.regionId, portfolioId: input.portfolioId },
    });
    if (!region) throw new ApiError(400, "Invalid regionId for this portfolio");
  }

  // Geocode the address when the caller didn't supply coordinates, so the
  // property shows up on the Portfolio Map (spec §11). Never fatal.
  const coordinates = await resolvePropertyCoordinates({
    explicitLatitude: input.latitude,
    explicitLongitude: input.longitude,
    address: {
      addressLine1: input.addressLine1,
      city: input.city,
      state: input.state,
      postalCode: input.postalCode,
      country: input.country,
    },
    organizationId: ctx.organizationId,
  });

  const property = await prisma.property.create({
    data: {
      organizationId: ctx.organizationId,
      portfolioId: input.portfolioId,
      regionId: input.regionId ?? null,
      name: input.name,
      customerPropertyId: input.customerPropertyId ?? null,
      addressLine1: input.addressLine1,
      addressLine2: input.addressLine2 ?? null,
      city: input.city,
      state: input.state,
      postalCode: input.postalCode,
      country: input.country,
      latitude: coordinates.latitude,
      longitude: coordinates.longitude,
      propertyType: input.propertyType,
      squareFootage: input.squareFootage ?? null,
      yearBuilt: input.yearBuilt ?? null,
      heading: input.heading ?? null,
      updatedBy: ctx.userId,
    },
  });

  await Promise.all([
    emitEvent({
      organizationId: ctx.organizationId,
      propertyId: property.id,
      type: EVENT_TYPES.PROPERTY_CREATED,
      actorUserId: ctx.userId,
      payload: { name: property.name },
    }),
    writeAuditLog({
      organizationId: ctx.organizationId,
      actorUserId: ctx.userId,
      action: "property.created",
      entityType: "Property",
      entityId: property.id,
      // How the coordinates were obtained, so a geocoder's low-confidence
      // guess is never mistaken for a surveyed position.
      metadata: {
        coordinateSource: coordinates.geocodeConfidence
          ? "geocoded"
          : coordinates.latitude !== null
            ? "explicit"
            : "none",
        geocodeConfidence: coordinates.geocodeConfidence,
      },
    }),
  ]);

  return property;
}
