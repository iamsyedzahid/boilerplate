// Creates (or repairs) the first admin so a fresh install can reach /admin.
// Safe to re-run: every write is an upsert keyed on the email address.
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";

const env = z
  .object({
    SEED_ADMIN_EMAIL: z.email().transform((email) => email.toLowerCase()),
    SEED_ADMIN_PASSWORD: z.string().min(12, "SEED_ADMIN_PASSWORD must be at least 12 characters"),
  })
  .parse(process.env);

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

async function main() {
  const user = await db.user.upsert({
    where: { email: env.SEED_ADMIN_EMAIL },
    update: { role: "admin", suspended: false, emailVerified: true },
    create: { email: env.SEED_ADMIN_EMAIL, name: "Admin", role: "admin", emailVerified: true },
  });
  // better-auth stores email/password credentials as provider "credential" keyed by user id.
  const password = await hashPassword(env.SEED_ADMIN_PASSWORD);
  await db.account.upsert({
    where: { providerId_accountId: { providerId: "credential", accountId: user.id } },
    update: { password },
    create: { providerId: "credential", accountId: user.id, userId: user.id, password },
  });
  console.info(`Admin ready: ${user.email}`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
