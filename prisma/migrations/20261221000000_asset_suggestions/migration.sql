-- CreateTable
CREATE TABLE "AssetSuggestion" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "evidenceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "assetType" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "location" TEXT,
    "notes" TEXT,
    "confidence" DOUBLE PRECISION NOT NULL,
    "status" "AIFindingStatus" NOT NULL DEFAULT 'SUGGESTED',
    "provider" TEXT,
    "requestedById" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAssetId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssetSuggestion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AssetSuggestion_createdAssetId_key" ON "AssetSuggestion"("createdAssetId");

-- CreateIndex
CREATE INDEX "AssetSuggestion_propertyId_status_idx" ON "AssetSuggestion"("propertyId", "status");

-- CreateIndex
CREATE INDEX "AssetSuggestion_evidenceId_idx" ON "AssetSuggestion"("evidenceId");

-- AddForeignKey
ALTER TABLE "AssetSuggestion" ADD CONSTRAINT "AssetSuggestion_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetSuggestion" ADD CONSTRAINT "AssetSuggestion_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetSuggestion" ADD CONSTRAINT "AssetSuggestion_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetSuggestion" ADD CONSTRAINT "AssetSuggestion_createdAssetId_fkey" FOREIGN KEY ("createdAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

