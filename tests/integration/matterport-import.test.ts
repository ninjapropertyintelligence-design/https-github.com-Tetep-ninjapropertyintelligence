import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { Role } from "@/generated/prisma/client";
import { importMatterportPhotos } from "@/lib/matterport-import-service";
import { __setMatterportProviderForTest, type MatterportProvider } from "@/lib/integrations/matterport-provider";
import { __setAIProviderForTest } from "@/lib/ai/provider-factory";
import { NullProvider } from "@/lib/ai/providers/null-provider";
import type { AIProvider } from "@/lib/ai/provider";
import type { SessionContext } from "@/lib/tenant-scope";

/**
 * Matterport photos in, suggested assets out. What goes wrong without these
 * rules: the same photo imported on every click (and paid for by the AI every
 * time), a space linked to another customer's property being read, or the AI
 * creating assets by itself.
 */

const suffix = `mpi${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
let org: { id: string };
let property: { id: string };
let otherProperty: { id: string };
let owner: { id: string };

const ctx = (): SessionContext => ({
  userId: owner.id,
  userName: "Owner",
  userEmail: `o-${suffix}@example.com`,
  isPlatformAdmin: false,
  organizationId: org.id,
  organizationName: "MPI",
  membershipId: "m",
  role: Role.OWNER,
  vendorId: null,
  grants: [],
  permissions: [],
  mfaRequired: false,
  mfaEnrolled: false,
  impersonation: null,
});

const PHOTOS = [
  { id: "p1", url: "https://cdn.example.test/p1.jpg" },
  { id: "p2", url: "https://cdn.example.test/p2.jpg" },
];
function fakeMatterport(images = PHOTOS) {
  return { isConfigured: () => true, listSpaceImages: async () => images } as unknown as MatterportProvider;
}
function fakeAI(): AIProvider {
  return {
    name: "fake",
    supportsVision: () => true,
    supportsStructuredOutput: () => true,
    generateResponse: async () => "",
    runToolLoop: async () => ({ answer: "", toolCalls: [] }),
    analyzeImage: async () => ({
      output: {
        imageUsable: true,
        summary: "kitchen",
        assets: [{ name: "Fryer", assetType: "Commercial fryer", category: "Other", location: "left", confidence: 0.9, notes: "" }],
      },
      usage: { inputTokens: 10, outputTokens: 10 },
    }),
  };
}

beforeAll(async () => {
  org = await prisma.organization.create({ data: { name: `MPI ${suffix}`, slug: `mpi-${suffix}` } });
  owner = await prisma.user.create({ data: { email: `o-${suffix}@example.com`, passwordHash: "x", name: "Owner" } });
  const pf = await prisma.portfolio.create({ data: { organizationId: org.id, name: "PF" } });
  const mk = (n: string) =>
    prisma.property.create({
      data: { organizationId: org.id, portfolioId: pf.id, name: `${n}-${suffix}`, addressLine1: "1", city: "X", state: "KS", postalCode: "1" },
    });
  property = await mk("linked");
  otherProperty = await mk("unlinked");
  const conn = await prisma.matterportConnection.create({ data: { organizationId: org.id, status: "CONNECTED" } });
  const space = await prisma.matterportSpace.create({ data: { connectionId: conn.id, externalSpaceId: "SPACE1" } });
  await prisma.matterportPropertyLink.create({ data: { propertyId: property.id, spaceId: space.id } });
  await prisma.featureFlag.upsert({ where: { key: "matterport" }, create: { key: "matterport", description: "m", defaultEnabled: true }, update: {} });
});

afterEach(() => {
  __setMatterportProviderForTest(null);
  __setAIProviderForTest(null);
  vi.unstubAllGlobals();
});

afterAll(async () => {
  await prisma.organization.deleteMany({ where: { id: org.id } });
  await prisma.user.deleteMany({ where: { id: owner.id } });
});

function stubDownloads() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(Buffer.from("jpeg-bytes"), { status: 200, headers: { "content-type": "image/jpeg" } })),
  );
}

describe("importing a linked space", () => {
  it("keeps the photos and suggests assets once, creating none", async () => {
    __setMatterportProviderForTest(fakeMatterport());
    __setAIProviderForTest(fakeAI());
    stubDownloads();

    const result = await importMatterportPhotos(ctx(), property.id);

    expect(result).toMatchObject({ found: 2, imported: 2, alreadyImported: 0, suggestionsCreated: 1, aiConfigured: true });
    expect(await prisma.evidence.count({ where: { propertyId: property.id, source: "MATTERPORT" } })).toBe(2);
    expect(await prisma.assetSuggestion.count({ where: { organizationId: org.id, status: "SUGGESTED" } })).toBe(1);
    expect(await prisma.asset.count({ where: { organizationId: org.id } })).toBe(0);
  });

  it("does not import the same photo twice", async () => {
    __setMatterportProviderForTest(fakeMatterport());
    __setAIProviderForTest(fakeAI());
    stubDownloads();
    const again = await importMatterportPhotos(ctx(), property.id);
    expect(again).toMatchObject({ found: 2, imported: 0, alreadyImported: 2 });
  });

  it("still keeps the photos when the AI is not configured", async () => {
    __setMatterportProviderForTest(fakeMatterport([{ id: "p9", url: "https://cdn.example.test/p9.jpg" }]));
    __setAIProviderForTest(new NullProvider("none"));
    stubDownloads();
    const result = await importMatterportPhotos(ctx(), property.id);
    expect(result).toMatchObject({ imported: 1, suggestionsCreated: 0, aiConfigured: false });
  });

  it("skips a photo that will not download rather than failing the run", async () => {
    __setMatterportProviderForTest(fakeMatterport([{ id: "bad", url: "https://cdn.example.test/bad.jpg" }]));
    __setAIProviderForTest(fakeAI());
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 404 })));
    const result = await importMatterportPhotos(ctx(), property.id);
    expect(result.imported).toBe(0);
    expect(result.skipped[0].reason).toMatch(/404/);
  });

  it("needs a space linked to this property", async () => {
    __setMatterportProviderForTest(fakeMatterport());
    await expect(importMatterportPhotos(ctx(), otherProperty.id)).rejects.toMatchObject({ status: 404 });
  });

  it("refuses when the Matterport API is not configured", async () => {
    __setMatterportProviderForTest({ isConfigured: () => false } as unknown as MatterportProvider);
    await expect(importMatterportPhotos(ctx(), property.id)).rejects.toMatchObject({ status: 400 });
  });
});
