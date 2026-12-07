// Database backup with pg_dump (requires the PostgreSQL client tools on the machine).
// Usage: npm run db:backup   → backups/ldtrucking_YYYY-MM-DDTHH-MM.sql.gz
import "./load-env";
import { spawn } from "node:child_process";
import { createWriteStream, mkdirSync } from "node:fs";
import { createGzip } from "node:zlib";

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
mkdirSync("backups", { recursive: true });
const file = `backups/ldtrucking_${new Date().toISOString().slice(0, 16).replace(":", "-")}.sql.gz`;
const dump = spawn("pg_dump", ["--no-owner", "--no-privileges", url], { stdio: ["ignore", "pipe", "inherit"] });
dump.stdout.pipe(createGzip()).pipe(createWriteStream(file));
dump.on("close", (code) => { if (code === 0) console.log(`Backup written to ${file}`); else { console.error(`pg_dump exited with code ${code}`); process.exit(code ?? 1); } });
