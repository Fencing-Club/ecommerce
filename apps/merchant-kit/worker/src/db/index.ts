// The Worker's D1 database through Drizzle. See docs/database.md.
import { drizzle } from "drizzle-orm/d1"
import type { Env } from "../shopify"
import * as schema from "./schema"

export const database = (env: Pick<Env, "DATA">) => drizzle(env.DATA, { schema })

/** D1 binds at most 100 values to one query, so long lists go in parts of this size. */
export const chunks = <Item>(items: readonly Item[], size: number) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size))
