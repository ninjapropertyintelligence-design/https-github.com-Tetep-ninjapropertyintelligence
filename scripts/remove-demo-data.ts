/**
 * Removes the demo organization and the demo logins the seed created.
 *
 * The seed's logins (owner@demo.com, platformadmin@demo.com, ...) share a
 * password that is written in the README, so on a real deployment they are an
 * open door. Removing them is a one-way operation, so this script:
 *
 *   - does nothing but REPORT unless run with --confirm;
 *   - refuses to confirm unless a real (non-demo) platform admin exists, so
 *     removing the demo accounts cannot lock everyone out. Create one first
 *     with `npm run admin:create`;
 *   - also deletes the demo photos, documents and drone files from object
 *     storage, not only the database rows that point at them.
 *
 *   npm run demo:remove               # report only
 *   npm run demo:remove -- --confirm  # do it
 *
 * What counts as demo data: the organization with slug "demo-retail-group",
 * and every user whose email ends in @demo.com.
 */
import { prisma } from "../src/lib/prisma";
import { collectStorageKeys, deleteFromObjectStorage } from "../src/lib/retention";

const DEMO_ORG_SLUG = "demo-retail-group";
const DEMO_EMAIL_SUFFIX = "@demo.com";

async function main() {
  const confirm = process.argv.includes("--confirm");

  const orgs = await prisma.organization.findMany({ where: { slug: DEMO_ORG_SLUG }, select: { id: true, name: true } });
  const users = await prisma.user.findMany({
    where: { email: { endsWith: DEMO_EMAIL_SUFFIX, mode: "insensitive" } },
    select: { id: true, email: true },
  });
  const properties = await prisma.property.findMany({ where: { organizationId: { in: orgs.map((o) => o.id) } }, select: { id: true } });
  const keys = await collectStorageKeys(properties.map((p) => p.id));

  // Real accounts that would be affected: someone with a demo login who also
  // belongs to a customer organization must not be deleted by accident.
  const sharedUsers = await prisma.user.findMany({
    where: { id: { in: users.map((u) => u.id) }, memberships: { some: { organization: { slug: { not: DEMO_ORG_SLUG } } } } },
    select: { email: true },
  });
  const removableUsers = users.filter((u) => !sharedUsers.some((s) => s.email === u.email));

  const realAdmins = await prisma.user.count({
    where: { isPlatformAdmin: true, isActive: true, NOT: { email: { endsWith: DEMO_EMAIL_SUFFIX, mode: "insensitive" } } },
  });

  console.log("Demo data found:");
  console.log(`  organizations:        ${orgs.length}${orgs.length ? ` (${orgs.map((o) => o.name).join(", ")})` : ""}`);
  console.log(`  properties:           ${properties.length}`);
  console.log(`  stored files:         ${keys.all.length}`);
  console.log(`  @demo.com logins:     ${users.length} (${removableUsers.length} removable)`);
  if (sharedUsers.length) console.log(`  KEPT, also in a real organization: ${sharedUsers.map((u) => u.email).join(", ")}`);
  console.log(`  real platform admins: ${realAdmins}`);

  if (orgs.length === 0 && removableUsers.length === 0) {
    console.log("\nNothing to remove.");
    return;
  }
  if (!confirm) {
    console.log("\nReport only. Nothing was changed. Run again with --confirm to remove it.");
    return;
  }
  if (realAdmins === 0) {
    throw new Error("Refusing to remove demo accounts: there is no real platform admin yet. Run `npm run admin:create` first, or no one could log in to administer the platform.");
  }

  // Files first. A storage key can only be found while its row still exists.
  const outcome = await deleteFromObjectStorage(keys.all);
  console.log(`\nStored files: ${outcome.status} (${outcome.itemCount})${outcome.detail ? ` — ${outcome.detail}` : ""}`);
  if (outcome.status === "FAILED") throw new Error("Could not delete the stored files, so nothing else was removed. Fix storage access and run again.");

  for (const org of orgs) {
    await prisma.organization.delete({ where: { id: org.id } });
    console.log(`Removed organization ${org.name}.`);
  }
  const removed = await prisma.user.deleteMany({ where: { id: { in: removableUsers.map((u) => u.id) } } });
  console.log(`Removed ${removed.count} demo logins.`);
  console.log("\nDone. Backups taken before now still contain this data until they expire.");
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
