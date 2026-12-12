// The Worker's D1 database through Drizzle. See docs/database.md.
import { drizzle } from "drizzle-orm/d1"
import type { Env } from "../shopify"
import * as schema from "./schema"

export const database = (env: Pick<Env, "DATA">) => drizzle(env.DATA, { schema })

export type AppDatabase = ReturnType<typeof database>
