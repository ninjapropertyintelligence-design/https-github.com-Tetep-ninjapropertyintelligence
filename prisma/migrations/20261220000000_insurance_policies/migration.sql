-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'INSURANCE_RENEWAL_DUE';

-- CreateEnum
CREATE TYPE "InsurancePolicyType" AS ENUM ('PROPERTY', 'GENERAL_LIABILITY', 'BUSINESS_INTERRUPTION', 'WORKERS_COMPENSATION', 'EQUIPMENT_BREAKDOWN', 'OTHER');

-- CreateTable
CREATE TABLE "InsurancePolicy" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "policyType" "InsurancePolicyType" NOT NULL,
    "providerName" TEXT NOT NULL,
    "brokerName" TEXT,
    "brokerEmail" TEXT,
    "brokerPhone" TEXT,
    "contactName" TEXT,
    "renewalDate" DATE NOT NULL,
    "reminderSentForRenewal" DATE,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InsurancePolicy_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InsurancePolicy_propertyId_idx" ON "InsurancePolicy"("propertyId");

-- CreateIndex
CREATE INDEX "InsurancePolicy_organizationId_renewalDate_idx" ON "InsurancePolicy"("organizationId", "renewalDate");

-- AddForeignKey
ALTER TABLE "InsurancePolicy" ADD CONSTRAINT "InsurancePolicy_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InsurancePolicy" ADD CONSTRAINT "InsurancePolicy_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InsurancePolicy" ADD CONSTRAINT "InsurancePolicy_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
