/**
 * Writes the platform configuration the app needs (feature flags, default
 * scoring weights, subscription plans) and nothing else — no demo
 * organization, no demo users. Idempotent; the deploy build runs it after
 * migrating.
 *
 * Run: npm run db:seed-reference
 */
import { prisma } from "../src/lib/prisma";
import { seedReferenceData } from "../prisma/seed-reference";

seedReferenceData()
  .then(() => console.log("Reference data is in place."))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
