/**
 * Creates (or promotes) the first REAL platform administrator.
 *
 * The seed's demo logins share a public password, so a real deployment needs
 * its own operator account before the demo data is removed. The password is
 * read from the environment, never from an argument, so it does not land in
 * shell history or a process list.
 *
 *   PLATFORM_ADMIN_EMAIL=you@example.com \
 *   PLATFORM_ADMIN_NAME="Your Name" \
 *   PLATFORM_ADMIN_PASSWORD='a long passphrase' \
 *   npm run admin:create
 *
 * Re-running for an existing account makes it a platform admin but leaves its
 * password alone, unless PLATFORM_ADMIN_RESET_PASSWORD=1.
 */
import bcrypt from "bcryptjs";
import { prisma } from "../src/lib/prisma";
import { passwordProblem } from "../src/lib/password-reset-service";

async function main() {
  const email = process.env.PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.PLATFORM_ADMIN_NAME?.trim();
  const password = process.env.PLATFORM_ADMIN_PASSWORD;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Set PLATFORM_ADMIN_EMAIL to a valid email address.");
  if (!name) throw new Error("Set PLATFORM_ADMIN_NAME.");
  if (/@demo\.com$/i.test(email)) throw new Error("Use a real address: @demo.com accounts are removed with the demo data.");

  const existing = await prisma.user.findUnique({ where: { email } });
  const reset = process.env.PLATFORM_ADMIN_RESET_PASSWORD === "1";
  if (!existing || reset) {
    if (!password) throw new Error("Set PLATFORM_ADMIN_PASSWORD.");
    const problem = passwordProblem(password);
    if (problem) throw new Error(`PLATFORM_ADMIN_PASSWORD: ${problem}`);
  }

  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: {
        isPlatformAdmin: true,
        isActive: true,
        ...(reset && password ? { passwordHash: await bcrypt.hash(password, 10), passwordChangedAt: new Date() } : {}),
      },
    });
    console.log(`${email} is now a platform admin${reset ? " (password reset)" : ""}.`);
  } else {
    await prisma.user.create({
      data: { email, name, passwordHash: await bcrypt.hash(password!, 10), isPlatformAdmin: true },
    });
    console.log(`Created platform admin ${email}.`);
  }
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
