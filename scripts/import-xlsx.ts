// Command-line import (same validation and duplicate checks as the in-app importer).
// Usage: npm run import:xlsx -- path/to/TruckingDashboard.xlsx [--commit] [--admin=email]
import "./load-env";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { eq } from "drizzle-orm";
import { db, pool, schema } from "../src/db";
import { parseWorkbook } from "../src/lib/import/parse";
import { markDuplicates, sheetCounts, commitImport } from "../src/lib/import/commit";
import { getSettings } from "../src/lib/server/settings";

async function main() {
  const file = process.argv.slice(2).find((a) => !a.startsWith("--"));
  if (!file) throw new Error("Usage: npm run import:xlsx -- <file.xlsx> [--commit]");
  const commit = process.argv.includes("--commit");
  const adminEmail = (process.argv.find((a) => a.startsWith("--admin="))?.slice(8) ?? process.env.SEED_ADMIN_EMAIL ?? "").toLowerCase();
  const [admin] = await db.select().from(schema.users).where(eq(schema.users.email, adminEmail));
  if (!admin) throw new Error(`Admin user ${adminEmail} not found — run npm run db:seed first`);
  const cats = (await db.select().from(schema.expenseCategories)).map((c) => c.name);
  const s = await getSettings();
  const parsed = await markDuplicates(await parseWorkbook(readFileSync(file), { categories: cats, defaultClient: s.defaultClient }));
  console.table(sheetCounts(parsed).map(({ label, total, ready, duplicates, errors, warnings }) => ({ sheet: label, total, ready, duplicates, errors, warnings })));
  for (const n of parsed.notes) console.log(`[${n.level}] ${n.text}`);
  if (!commit) { console.log("\nPreview only. Re-run with --commit to import."); return; }
  const [batch] = await db.insert(schema.importBatches).values({ fileName: basename(file), payload: parsed as never, createdById: admin.id }).returning();
  const counts = await commitImport({ id: admin.id, name: admin.name, email: admin.email, role: admin.role }, batch.id, parsed,
    ["expenses", "collections", "bank", "budget", "vat", "fees", "odometer"]);
  console.log("Imported:", counts);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => pool.end());
