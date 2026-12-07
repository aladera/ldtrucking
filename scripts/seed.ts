// Creates the default expense categories and the first administrator.
// Safe to run more than once.
import "./load-env";
import bcrypt from "bcryptjs";
import { db, pool, schema } from "../src/db";

export const DEFAULT_CATEGORIES = [
  "Fuel", "Base Salary", "Overtime Pay", "Double Trip Pay", "Maintenance & Repairs", "Parking Fee",
  "Monthly Amortization", "Training Fee", "Legal Expenses", "Registration & Compliance", "Others / Miscellaneous",
  "13th Month Pay", "Government Contributions (Employer)",
];

async function main() {
  for (const [i, name] of DEFAULT_CATEGORIES.entries()) {
    await db.insert(schema.expenseCategories).values({ name, sortOrder: (i + 1) * 10 }).onConflictDoNothing();
  }
  const email = (process.env.SEED_ADMIN_EMAIL ?? "").toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "";
  if (!email || password.length < 10) throw new Error("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD (10+ characters) in .env");
  const existing = await db.query.users.findFirst({ where: (u, { eq }) => eq(u.email, email) });
  if (!existing) {
    await db.insert(schema.users).values({ email, name: process.env.SEED_ADMIN_NAME ?? "Administrator", role: "ADMIN", passwordHash: await bcrypt.hash(password, 12) });
    console.log(`Administrator created: ${email}`);
  } else console.log(`Administrator already exists: ${email}`);
  console.log(`Categories ready (${DEFAULT_CATEGORIES.length}).`);
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
