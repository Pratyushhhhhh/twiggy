import { SCHEMA } from "./schema";
import restaurants from "@/data/restaurants.json";
import dishes from "@/data/dishes.json";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Query = <T = any>(sql: string, params?: unknown[]) => Promise<T[]>;
export type Tx = { query: Query };
type Db = Tx & { tx: <T>(fn: (tx: Tx) => Promise<T>) => Promise<T> };

/** Creates tables and loads the dataset. Safe to run again: rows are upserted by id. */
export async function setup(db: Tx, runScript: (sql: string) => Promise<unknown>) {
  await runScript(SCHEMA);
  await db.query(
    `INSERT INTO restaurants
     SELECT * FROM jsonb_to_recordset($1::jsonb) AS r(id text, name text, city text, cuisine text, description text,
       lat double precision, lng double precision, rating double precision, open_hours text, is_open boolean, price_band integer)
     ON CONFLICT (id) DO UPDATE SET is_open = EXCLUDED.is_open`,
    [JSON.stringify(restaurants)],
  );
  await db.query(
    `INSERT INTO dishes
     SELECT id, restaurant_id, name, veg_type, jain_friendly, spice_level,
            ARRAY(SELECT jsonb_array_elements_text(allergens)), price, prep_minutes, rating
     FROM jsonb_to_recordset($1::jsonb) AS d(id text, restaurant_id text, name text, veg_type text, jain_friendly boolean,
       spice_level integer, allergens jsonb, price integer, prep_minutes integer, rating double precision)
     ON CONFLICT (id) DO UPDATE SET allergens = EXCLUDED.allergens, price = EXCLUDED.price`,
    [JSON.stringify(dishes)],
  );
}

/** Production: a real Postgres (Neon). */
async function openPostgres(url: string): Promise<Db> {
  const { Pool } = await import("pg");
  const { attachDatabasePool } = await import("@vercel/functions");
  const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 5000, connectionTimeoutMillis: 10_000, query_timeout: 15_000 });
  // Vercel pauses idle instances. This closes idle connections first, so none is found dead after a pause.
  attachDatabasePool(pool);
  pool.on("error", (e) => console.error("Idle database connection failed:", e.message));
  return {
    query: async (sql, params) => (await pool.query(sql, params)).rows,
    tx: async (fn) => {
      const client = await pool.connect();
      let broken = false;
      try {
        await client.query("BEGIN");
        const result = await fn({ query: async (sql, params) => (await client.query(sql, params)).rows });
        await client.query("COMMIT");
        return result;
      } catch (e) {
        broken = await client.query("ROLLBACK").then(() => false, () => true);
        throw e;
      } finally {
        client.release(broken); // a connection that cannot roll back is thrown away
      }
    },
  };
}

/** Local development and tests: the same SQL on an embedded Postgres, so no install is needed. */
async function openEmbedded(): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR ?? ".data/pglite";
  if (!dir.startsWith("memory://")) (await import("node:fs")).mkdirSync(dir, { recursive: true });
  const lite = await PGlite.create(dir);
  const db: Db = {
    query: async (sql, params) => (await lite.query(sql, params as any[])).rows as any[],
    tx: (fn) => lite.transaction((t) => fn({ query: async (sql, params) => (await t.query(sql, params as any[])).rows as any[] })) as any,
  };
  await setup(db, (sql) => lite.exec(sql));
  return db;
}

// Kept on globalThis so hot reload does not open the database twice.
const store = globalThis as unknown as { twiggyDb?: Promise<Db> };

export function db(): Promise<Db> {
  if (!store.twiggyDb) {
    // `next dev` never touches the deployed database, even when .env.local holds its address.
    const url = process.env.NODE_ENV === "development" ? process.env.DEV_DATABASE_URL : process.env.DATABASE_URL;
    if (!url && process.env.VERCEL) throw new Error("DATABASE_URL is not set");
    store.twiggyDb = url ? openPostgres(url) : openEmbedded();
    store.twiggyDb.catch(() => (store.twiggyDb = undefined));
  }
  return store.twiggyDb;
}

export const query: Query = async (sql, params) => (await db()).query(sql, params);
export const tx = async <T>(fn: (tx: Tx) => Promise<T>) => (await db()).tx(fn);
