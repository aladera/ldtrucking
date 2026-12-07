import "./load-env";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "../src/db";

async function main() {
  await migrate(db, { migrationsFolder: "./src/db/migrations" });
  console.log("Database migrated.");
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
