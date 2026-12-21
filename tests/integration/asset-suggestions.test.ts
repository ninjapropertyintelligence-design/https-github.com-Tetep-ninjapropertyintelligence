import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { Role } from "@/generated/prisma/client";
import { getStorageProvider } from "@/lib/storage";
import { __setAIProviderForTest } from "@/lib/ai/provider-factory";
import type { AIProvider } from "@/lib/ai/provider";
import { NullProvider } from "@/lib/ai/providers/null-provider";
import { dropKnown, listAssetSuggestions, normalizeName, reviewAssetSuggestion, suggestAssetsFromEvidence } from "@/lib/ai/asset-suggestions";
import type { SessionContext } from "@/lib/tenant-scope";

/**
 * AI asset suggestions: the AI proposes an inventory, a person confirms it.
 * What goes wrong without these rules: an AI guess becoming a real asset with
 * nobody looking; one photo billed twice; the same unit listed over and over;
 * the wrong people spending money on vision calls; one organization reviewing
 * another's suggestions.
 */

const suffix = `as${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
let org: { id: string };
let otherOrg: { id: string };
let east: { id: string };
let west: { id: string };
let owner: { id: string };

function ctx(role: Role, extra: Partial<SessionContext> = {}): SessionContext {
  return {
    userId: owner.id,
    userName: "Someone",
    userEmail: `owner-${suffix}@example.com`,
    isPlatformAdmin: false,
    organizationId: org.id,
    organizationName: "Suggestion Org",
    membershipId: "irrelevant",
    role,
    vendorId: null,
    grants: [],
    permissions: [],
    mfaRequired: false,
    mfaEnrolled: false,
    impersonation: null,
    ...extra,
  };
}
const asOwner = () => ctx(Role.OWNER);
const asEastFacilities = () =>
  ctx(Role.FACILITIES_MANAGER, { grants: [{ scopeType: "PROPERTY", propertyId: east.id, portfolioId: null, regionId: null }] });

const KITCHEN = {
  imageUsable: true,
  summary: "A commercial kitchen: cooking line with hood, a walk-in cooler door at the back.",
  assets: [
    { name: "Kitchen exhaust hood", assetType: "Exhaust hood", category: "FireLifeSafety", location: "above the cooking line", confidence: 0.92, notes: "" },
    { name: "Commercial fryer 1", assetType: "Commercial fryer", category: "Other", location: "left of the line", confidence: 0.85, notes: "Two baskets" },
    { name: "Walk-in refrigerator", assetType: "Walk-in refrigerator", category: "Other", location: "back wall", confidence: 0.6, notes: "" },
  ],
};

function fakeProvider(output: unknown): AIProvider & { calls: number } {
  const p = {
    name: "fake",
    calls: 0,
    supportsVision: () => true,
    supportsStructuredOutput: () => true,
    generateResponse: async () => "",
    runToolLoop: async () => ({ answer: "", toolCalls: [] }),
    analyzeImage: async () => {
      p.calls += 1;
      return { output, usage: { inputTokens: 1500, outputTokens: 200 } };
    },
  };
  return p;
}

async function photo(propertyId: string, opts: { type?: "PHOTO" | "IMAGE_360" | "DOCUMENT"; organizationId?: string } = {}) {
  const key = `test/${suffix}/${Math.random().toString(36).slice(2)}.jpg`;
  await getStorageProvider().writeBytes(key, Buffer.from("fake-jpeg-bytes"));
  return prisma.evidence.create({
    data: {
      organizationId: opts.organizationId ?? org.id,
      propertyId,
      type: opts.type ?? "PHOTO",
      storageKey: key,
      mimeType: "image/jpeg",
      sizeBytes: 15,
      uploadedById: owner.id,
    },
  });
}

beforeAll(async () => {
  org = await prisma.organization.create({ data: { name: `AS ${suffix}`, slug: `as-${suffix}` } });
  otherOrg = await prisma.organization.create({ data: { name: `AS2 ${suffix}`, slug: `as2-${suffix}` } });
  owner = await prisma.user.create({ data: { email: `owner-${suffix}@example.com`, passwordHash: "x", name: "Owner" } });
  const pf = await prisma.portfolio.create({ data: { organizationId: org.id, name: "PF" } });
  const mk = (name: string) =>
    prisma.property.create({
      data: { organizationId: org.id, portfolioId: pf.id, name: `${name}-${suffix}`, addressLine1: "1", city: "X", state: "KS", postalCode: "1" },
    });
  east = await mk("east");
  west = await mk("west");
});

beforeEach(async () => {
  await prisma.assetSuggestion.deleteMany({ where: { organizationId: org.id } });
  await prisma.asset.deleteMany({ where: { organizationId: org.id } });
  await prisma.usageRecord.deleteMany({ where: { organizationId: org.id } });
});

afterEach(() => __setAIProviderForTest(null));

afterAll(async () => {
  await prisma.organization.deleteMany({ where: { id: { in: [org.id, otherOrg.id] } } });
  await prisma.user.deleteMany({ where: { id: owner.id } });
});

describe("the AI suggests", () => {
  it("records suggestions and creates no asset", async () => {
    __setAIProviderForTest(fakeProvider(KITCHEN));
    const result = await suggestAssetsFromEvidence(asOwner(), (await photo(east.id)).id);

    expect(result.created).toBe(3);
    expect(result.suggestions.every((s) => s.status === "SUGGESTED")).toBe(true);
    // The point of the feature: a guess is not a record.
    expect(await prisma.asset.count({ where: { organizationId: org.id } })).toBe(0);
    expect((await listAssetSuggestions(asOwner(), east.id)).map((s) => s.name).sort()).toEqual(
      ["Commercial fryer 1", "Kitchen exhaust hood", "Walk-in refrigerator"].sort(),
    );
  });

  it("meters the call", async () => {
    __setAIProviderForTest(fakeProvider(KITCHEN));
    await suggestAssetsFromEvidence(asOwner(), (await photo(east.id)).id);
    const rows = await prisma.usageRecord.findMany({ where: { organizationId: org.id, source: "asset-suggestions" } });
    const byType = Object.fromEntries(rows.map((r) => [r.metricType, Number(r.quantity)]));
    expect(byType.AI_REQUEST).toBe(1);
    expect(byType.AI_INPUT_TOKENS).toBe(1500);
  });

  it("does not pay twice for a photo whose suggestions are still waiting", async () => {
    const provider = fakeProvider(KITCHEN);
    __setAIProviderForTest(provider);
    const p = await photo(east.id);
    await suggestAssetsFromEvidence(asOwner(), p.id);
    const again = await suggestAssetsFromEvidence(asOwner(), p.id);
    expect(provider.calls).toBe(1);
    expect(again.reused).toBe(true);
    expect(again.suggestions).toHaveLength(3);
  });

  it("leaves out what is already recorded, and repeats within one answer", async () => {
    await prisma.asset.create({ data: { organizationId: org.id, propertyId: east.id, name: "  kitchen EXHAUST hood ", assetType: "Hood" } });
    __setAIProviderForTest(
      fakeProvider({ ...KITCHEN, assets: [...KITCHEN.assets, { ...KITCHEN.assets[1], name: "Commercial  Fryer 1" }] }),
    );
    const result = await suggestAssetsFromEvidence(asOwner(), (await photo(east.id)).id);
    expect(result.suggestions.map((s) => s.name).sort()).toEqual(["Commercial fryer 1", "Walk-in refrigerator"]);
  });

  it("keeps another property's assets from hiding a suggestion", async () => {
    await prisma.asset.create({ data: { organizationId: org.id, propertyId: west.id, name: "Kitchen exhaust hood", assetType: "Hood" } });
    __setAIProviderForTest(fakeProvider(KITCHEN));
    expect((await suggestAssetsFromEvidence(asOwner(), (await photo(east.id)).id)).created).toBe(3);
  });

  it("files an unknown category under Other rather than inventing a building system", async () => {
    __setAIProviderForTest(fakeProvider({ ...KITCHEN, assets: [{ ...KITCHEN.assets[0], category: "Spaceships" }] }));
    const [s] = (await suggestAssetsFromEvidence(asOwner(), (await photo(east.id)).id)).suggestions;
    expect(s.category).toBe("Other");
  });

  it("returns nothing for an image it cannot read, and refuses what is not an image", async () => {
    __setAIProviderForTest(fakeProvider({ imageUsable: false, summary: "Too dark to see anything.", assets: [] }));
    const dark = await suggestAssetsFromEvidence(asOwner(), (await photo(east.id)).id);
    expect(dark).toMatchObject({ imageUsable: false, created: 0 });
    await expect(suggestAssetsFromEvidence(asOwner(), (await photo(east.id, { type: "DOCUMENT" })).id)).rejects.toThrow(/Only photos/);
  });

  it("rejects an answer in the wrong shape and says so plainly when no AI is configured", async () => {
    __setAIProviderForTest(fakeProvider({ nonsense: true }));
    await expect(suggestAssetsFromEvidence(asOwner(), (await photo(east.id)).id)).rejects.toThrow(/wrong shape/);
    __setAIProviderForTest(new NullProvider("none"));
    await expect(suggestAssetsFromEvidence(asOwner(), (await photo(east.id)).id)).rejects.toThrow(/not configured/);
    expect(await prisma.assetSuggestion.count({ where: { organizationId: org.id } })).toBe(0);
  });
});

describe("who may ask and who may see", () => {
  it("is for the people who may add assets, on properties they can open", async () => {
    __setAIProviderForTest(fakeProvider(KITCHEN));
    const eastPhoto = await photo(east.id);
    const westPhoto = await photo(west.id);
    await expect(suggestAssetsFromEvidence(ctx(Role.INSPECTOR), eastPhoto.id)).rejects.toThrow(/canManageAssets/);
    await expect(suggestAssetsFromEvidence(ctx(Role.VIEWER), eastPhoto.id)).rejects.toThrow(/canManageAssets/);
    await expect(suggestAssetsFromEvidence(asEastFacilities(), westPhoto.id)).rejects.toThrow(/not found/);
    expect((await suggestAssetsFromEvidence(asEastFacilities(), eastPhoto.id)).created).toBe(3);
    await expect(listAssetSuggestions(asEastFacilities(), west.id)).rejects.toThrow(/not found/);
  });

  it("keeps one organization from reviewing another's suggestions", async () => {
    __setAIProviderForTest(fakeProvider(KITCHEN));
    const [s] = (await suggestAssetsFromEvidence(asOwner(), (await photo(east.id)).id)).suggestions;
    await expect(reviewAssetSuggestion({ ...asOwner(), organizationId: otherOrg.id }, s.id, { decision: "confirm" })).rejects.toThrow(/not found/);
  });
});

describe("a person decides", () => {
  async function one() {
    __setAIProviderForTest(fakeProvider(KITCHEN));
    const result = await suggestAssetsFromEvidence(asOwner(), (await photo(east.id)).id);
    return result.suggestions.find((s) => s.name === "Kitchen exhaust hood")!;
  }

  it("creates an unscored, human-verified asset on confirmation, filed under its category", async () => {
    const s = await one();
    const { asset } = await reviewAssetSuggestion(asOwner(), s.id, { decision: "confirm" });
    expect(asset).toMatchObject({ name: "Kitchen exhaust hood", propertyId: east.id, validationStatus: "AI_HUMAN_VERIFIED", conditionScore: null });
    const system = await prisma.buildingSystem.findUniqueOrThrow({ where: { id: asset!.systemId! } });
    expect(system.category).toBe("FireLifeSafety");
    const after = await prisma.assetSuggestion.findUniqueOrThrow({ where: { id: s.id } });
    expect(after).toMatchObject({ status: "HUMAN_VERIFIED", createdAssetId: asset!.id, reviewedById: owner.id });
  });

  it("uses the reviewer's name and type when they correct the AI", async () => {
    const s = await one();
    const { asset } = await reviewAssetSuggestion(asOwner(), s.id, { decision: "confirm", name: "Type I hood", assetType: "Grease hood" });
    expect(asset).toMatchObject({ name: "Type I hood", assetType: "Grease hood" });
  });

  it("files equipment no scoring category covers without a building system", async () => {
    __setAIProviderForTest(fakeProvider(KITCHEN));
    const fryer = (await suggestAssetsFromEvidence(asOwner(), (await photo(east.id)).id)).suggestions.find((x) => x.name.startsWith("Commercial fryer"))!;
    expect((await reviewAssetSuggestion(asOwner(), fryer.id, { decision: "confirm" })).asset!.systemId).toBeNull();
  });

  it("creates nothing on rejection, and only one asset however many times it is confirmed", async () => {
    const s = await one();
    await reviewAssetSuggestion(asOwner(), s.id, { decision: "confirm" });
    await expect(reviewAssetSuggestion(asOwner(), s.id, { decision: "confirm" })).rejects.toThrow(/already been reviewed/);
    expect(await prisma.asset.count({ where: { organizationId: org.id } })).toBe(1);

    const other = (await prisma.assetSuggestion.findMany({ where: { organizationId: org.id, status: "SUGGESTED" } }))[0];
    await reviewAssetSuggestion(asOwner(), other.id, { decision: "reject", note: "That is a prep table" });
    expect(await prisma.asset.count({ where: { organizationId: org.id } })).toBe(1);
    expect((await prisma.assetSuggestion.findUniqueOrThrow({ where: { id: other.id } })).status).toBe("REJECTED");
  });

  it("stops listing a suggestion once it has been reviewed", async () => {
    const s = await one();
    await reviewAssetSuggestion(asOwner(), s.id, { decision: "reject" });
    expect((await listAssetSuggestions(asOwner(), east.id)).map((x) => x.id)).not.toContain(s.id);
  });

  it("records who confirmed it, without the details", async () => {
    const s = await one();
    await reviewAssetSuggestion(asOwner(), s.id, { decision: "confirm" });
    const log = await prisma.auditLog.findFirst({ where: { entityId: s.id, action: "asset_suggestion.confirmed" } });
    expect(log?.actorUserId).toBe(owner.id);
  });
});

describe("name matching", () => {
  it("ignores case and spacing", () => {
    expect(normalizeName("  Walk-in   Refrigerator ")).toBe("walk-in refrigerator");
    expect(dropKnown([{ name: "A  b" }, { name: "a b" }, { name: "C" }], ["c"])).toEqual([{ name: "A  b" }]);
  });
});
