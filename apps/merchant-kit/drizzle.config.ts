// Generates the Worker's D1 migrations from worker/src/db/schema.ts: `pnpm exec drizzle-kit generate`. See
// docs/database.md.
import { defineConfig } from "drizzle-kit"

export default defineConfig({
  dialect: "sqlite",
  schema: "./worker/src/db/schema.ts",
  out: "./worker/migrations"
})
