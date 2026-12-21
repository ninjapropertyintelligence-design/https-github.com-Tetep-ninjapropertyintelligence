import { afterAll, beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { prisma } from "@/lib/prisma";
import { Role } from "@/generated/prisma/client";
import { getStorageProvider } from "@/lib/storage";
import { createOverlay, listPlanSheets, readPlanSheetDisplay } from "@/lib/overlay-service";
import { setPlanPin } from "@/lib/plan-pin-service";
import { planPinOf } from "@/lib/plan-pins";
import type { SessionContext } from "@/lib/tenant-scope";

/**
 * Plan sheets and photo pins. What goes wrong without these rules: a drawing
 * without map edges refused, so a kitchen plan can never be added; a pin
 * pointing at another property's sheet, or at an aerial; a pin overwriting
 * the camera's own metadata; and a locked report's photos moving after it
 * was issued.
 */

const suffix = `pp${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
let org: { id: string };
let property: { id: string };
let otherProperty: { id: string };
let owner: { id: string };

function ctx(role: Role): SessionContext {
  return {
    userId: owner.id,
    userName: "Someone",
    userEmail: "x@example.com",
    isPlatformAdmin: false,
    organizationId: org.id,
    organizationName: "Pin Org",
    membershipId: "irrelevant",
    role,
    vendorId: null,
    grants: [],
    permissions: [],
    mfaRequired: false,
    mfaEnrolled: false,
    impersonation: null,
  };
}
const asOwner = () => ctx(Role.OWNER);

async function stored(name: string, bytes: Buffer) {
  const key = `${org.id}/${crypto.randomUUID()}-${name}`;
  await getStorageProvider().writeBytes(key, bytes);
  return key;
}

const png = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 255, g: 255, b: 255 } } }).png().toBuffer();

async function sheet(propertyId: string, name = "Kitchen equipment plan") {
  return createOverlay(asOwner(), {
    propertyId,
    kind: "RASTER",
    category: "FFE_PLAN",
    name,
    storageKey: await stored("plan.png", await png(64, 48)),
    mimeType: "image/png",
  });
}

async function photo(propertyId: string, extra: { assessmentId?: string; metadata?: object } = {}) {
  return prisma.evidence.create({
    data: {
      organizationId: org.id,
      propertyId,
      type: "PHOTO",
      uploadedById: owner.id,
      storageKey: `${org.id}/${crypto.randomUUID()}-p.jpg`,
      assessmentId: extra.assessmentId,
      metadata: extra.metadata ?? {},
    },
  });
}

beforeAll(async () => {
  org = await prisma.organization.create({ data: { name: `PP ${suffix}`, slug: `pp-${suffix}` } });
  const pf = await prisma.portfolio.create({ data: { organizationId: org.id, name: "PF" } });
  const mk = (name: string) =>
    prisma.property.create({
      data: { organizationId: org.id, portfolioId: pf.id, name: `${name}-${suffix}`, addressLine1: "1", city: "X", state: "KS", postalCode: "1" },
    });
  property = await mk("site");
  otherProperty = await mk("other");
  owner = await prisma.user.create({ data: { email: `owner-${suffix}@example.com`, name: "owner", passwordHash: "x" } });
});

afterAll(async () => {
  await prisma.evidence.deleteMany({ where: { organizationId: org.id } });
  await prisma.organization.delete({ where: { id: org.id } });
  await prisma.user.deleteMany({ where: { email: { endsWith: `${suffix}@example.com` } } });
});

describe("plan sheets", () => {
  it("adds a drawing with no map edges as a sheet, but still demands edges for an aerial", async () => {
    const s = await sheet(property.id);
    expect(s.north).toBeNull();
    const listed = await listPlanSheets(asOwner(), property.id);
    expect(listed.map((x) => x.id)).toContain(s.id);

    await expect(
      createOverlay(asOwner(), {
        propertyId: property.id,
        kind: "RASTER",
        category: "AERIAL",
        name: "Aerial",
        storageKey: await stored("a.png", await png(8, 8)),
        mimeType: "image/png",
      }),
    ).rejects.toThrow(/north, south, east and west/);
  });

  it("serves a sheet as a JPEG display copy, made once and kept", async () => {
    const s = await sheet(property.id, "Display");
    const first = await readPlanSheetDisplay(asOwner(), s.id);
    expect(first.mimeType).toBe("image/jpeg");
    const meta = await sharp(first.bytes).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.width).toBe(64);
    const kept = await getStorageProvider().readBytes(`${s.storageKey}.sheet.jpg`);
    expect(kept?.byteLength).toBe(first.bytes.byteLength);
  });
});

describe("photo pins", () => {
  it("pins a photo, keeps the rest of its metadata, and can mark or clear it", async () => {
    const s = await sheet(property.id);
    const p = await photo(property.id, { metadata: { heading: 90 } });

    await setPlanPin(asOwner(), p.id, { sheetId: s.id, x: 0.25, y: 0.75 });
    let row = await prisma.evidence.findUniqueOrThrow({ where: { id: p.id } });
    expect(planPinOf(row.metadata)).toEqual({ sheetId: s.id, x: 0.25, y: 0.75 });
    expect((row.metadata as Record<string, unknown>).heading).toBe(90);

    await setPlanPin(asOwner(), p.id, { notOnPlan: true });
    row = await prisma.evidence.findUniqueOrThrow({ where: { id: p.id } });
    expect(planPinOf(row.metadata)).toEqual({ notOnPlan: true });

    await setPlanPin(asOwner(), p.id, null);
    row = await prisma.evidence.findUniqueOrThrow({ where: { id: p.id } });
    expect(planPinOf(row.metadata)).toBeNull();
  });

  it("refuses a sheet from another property, a map layer, and anyone who cannot upload", async () => {
    const elsewhere = await sheet(otherProperty.id);
    const p = await photo(property.id);
    await expect(setPlanPin(asOwner(), p.id, { sheetId: elsewhere.id, x: 0.5, y: 0.5 })).rejects.toThrow(/different property/);

    const aerial = await createOverlay(asOwner(), {
      propertyId: property.id,
      kind: "RASTER",
      category: "AERIAL",
      name: "Aerial",
      storageKey: await stored("a.png", await png(8, 8)),
      mimeType: "image/png",
      north: 39.101,
      south: 39.099,
      east: -94.577,
      west: -94.58,
    });
    await expect(setPlanPin(asOwner(), p.id, { sheetId: aerial.id, x: 0.5, y: 0.5 })).rejects.toThrow(/not found/);

    const s = await sheet(property.id);
    await expect(setPlanPin(ctx(Role.VIEWER), p.id, { sheetId: s.id, x: 0.5, y: 0.5 })).rejects.toThrow(/canUploadEvidence/);
  });

  it("will not move a pin on a completed assessment's photo", async () => {
    const template = await prisma.assessmentTemplate.create({ data: { organizationId: org.id, name: "T" } });
    const assessment = await prisma.assessment.create({
      data: { organizationId: org.id, templateId: template.id, propertyId: property.id, inspectorId: owner.id, status: "COMPLETED" },
    });
    const s = await sheet(property.id);
    const p = await photo(property.id, { assessmentId: assessment.id });
    await expect(setPlanPin(asOwner(), p.id, { sheetId: s.id, x: 0.5, y: 0.5 })).rejects.toThrow(/locked/);
  });
});
