import { defineConfig } from "drizzle-kit";

// Migrations are plain SQL applied by `cf d1 migrations apply` (`pnpm db:migrate`, see apps/api/package.json),
// so drizzle-kit is only used to generate them from schema.ts.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/schema.ts",
  out: "./migrations",
});
