// A D1 database in memory for tests: Node's own SQLite behind the part of D1's API that Drizzle calls, with the schema
// built from src/db/schema.ts. Tests never run the migrations; see docs/database.md.
import { DatabaseSync, type SQLInputValue } from "node:sqlite"
import { generateSQLiteDrizzleJson, generateSQLiteMigration } from "drizzle-kit/api"
import * as schema from "../src/db/schema"
import type { Database, DatabaseStatement } from "../src/shopify"

const isSqlValue = (value: unknown): value is SQLInputValue =>
  value === null ||
  typeof value === "number" ||
  typeof value === "bigint" ||
  typeof value === "string" ||
  value instanceof Uint8Array

/** D1 binds at most this many values to one query. */
const maxBound = 100

function sqlValues(values: readonly unknown[]) {
  if (values.length > maxBound) {
    throw new RangeError(`D1 binds at most ${maxBound} values to a query, not ${values.length}`)
  }
  return values.map((value) => {
    if (!isSqlValue(value)) {
      throw new TypeError(`D1 can't bind ${typeof value}`)
    }
    return value
  })
}

let schemaSql: Promise<string> | undefined

/** The schema's SQL, built once per test file. */
const currentSchema = () =>
  (schemaSql ??= (async () =>
    (await generateSQLiteMigration(await generateSQLiteDrizzleJson({}), await generateSQLiteDrizzleJson(schema))).join(
      ";\n"
    ))())

export async function testDatabase() {
  const sqlite = new DatabaseSync(":memory:")
  // D1 enforces foreign keys, so deleting a row deletes the rows that belong to it.
  sqlite.exec("PRAGMA foreign_keys = ON")
  sqlite.exec(await currentSchema())

  const statement = (sql: string, values: unknown[] = []): DatabaseStatement & { rows(): unknown[] } => ({
    bind: (...bound) => statement(sql, bound),
    rows: () => sqlite.prepare(sql).all(...sqlValues(values)),
    all: async () => ({ results: sqlite.prepare(sql).all(...sqlValues(values)) }),
    raw: async () =>
      sqlite
        .prepare(sql)
        .all(...sqlValues(values))
        .map((row) => Object.values(row)),
    run: async () => sqlite.prepare(sql).run(...sqlValues(values))
  })

  const database: Database & { sqlite: DatabaseSync } = {
    sqlite,
    prepare: (sql) => statement(sql),
    // D1 runs a batch as one transaction.
    batch: async (statements) => {
      sqlite.exec("BEGIN")
      try {
        const results = statements.map((each) => ({
          results: "rows" in each && typeof each.rows === "function" ? each.rows() : []
        }))
        sqlite.exec("COMMIT")
        return results
      } catch (error) {
        sqlite.exec("ROLLBACK")
        throw error
      }
    }
  }
  return database
}
