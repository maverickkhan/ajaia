import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import type { NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema";

export type Db = NeonHttpDatabase<typeof schema>;

/**
 * Neon is the deployment target, and its serverless driver speaks HTTP rather
 * than the Postgres wire protocol — which a plain local Postgres does not.
 * Rather than require contributors to have a Neon account to run the project,
 * pick the driver from the connection string: Neon hosts over HTTP, anything
 * else over node-postgres.
 *
 * Both expose the same Drizzle query builder for everything this app does
 * (select / insert / update / delete with a returning clause), so the rest of
 * the codebase is unaware of which one it is talking to.
 */
function create(): Db {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  if (/neon\.(tech|build)/.test(url)) {
    return drizzleNeon({ client: neon(url), schema });
  }

  // Required lazily so the Neon deployment never bundles or loads node-postgres.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pool } = require("pg") as typeof import("pg");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { drizzle: drizzlePg } = require("drizzle-orm/node-postgres") as typeof import("drizzle-orm/node-postgres");
  return drizzlePg({
    client: new Pool({ connectionString: url }),
    schema,
  }) as unknown as Db;
}

let db: Db | null = null;

/**
 * Lazy, because a top-level `neon(process.env.DATABASE_URL!)` crashes
 * `next build` on any machine or deploy where the env var isn't present yet.
 * Do not replace this with a Proxy wrapper.
 *
 * Note the neon-http driver has no interactive transactions — every query is
 * an independent HTTP request. Nothing here needs one: each write in this app
 * is a single statement by design.
 */
export function getDb(): Db {
  return (db ??= create());
}
