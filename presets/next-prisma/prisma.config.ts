// Prisma 7 no longer reads .env itself; dotenv keeps `pnpm db:migrate` and `pnpm db:seed` working from a local .env.
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  // process.env rather than env(): `prisma generate` runs on install, where no database URL is set.
  datasource: { url: process.env.DATABASE_URL },
});
