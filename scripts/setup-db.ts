/** Creates the schema and seeds the dataset in DATABASE_URL. Runs on every deploy. */
import { db, setup } from "@/lib/db";

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL first (local dev seeds itself and does not need this).");
  const d = await db();
  await setup(d, (sql) => d.query(sql));
  const [c] = await d.query("SELECT (SELECT count(*)::int FROM restaurants) AS restaurants, (SELECT count(*)::int FROM dishes) AS dishes");
  console.log("Database ready:", c);
}
main().then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); });
