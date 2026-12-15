// Guards: every server action checks permissions; the role matrix is what the spec requires.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { can } from "@/lib/permissions";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => { const p = path.join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
}

describe("role-based access", () => {
  it("matches the role matrix", () => {
    expect(can("ADMIN", "admin")).toBe(true);
    expect(can("ADMIN", "import")).toBe(true);
    expect(can("FINANCE", "finance:write")).toBe(true);
    expect(can("FINANCE", "admin")).toBe(false);
    expect(can("FINANCE", "import")).toBe(false);
    expect(can("VIEWER", "view")).toBe(true);
    expect(can("VIEWER", "finance:write")).toBe(false);
    expect(can("VIEWER", "expenses:add")).toBe(false);
    // Expense Encoder: may add expenses and view everything financial, nothing more
    expect(can("ENCODER", "view")).toBe(true);
    expect(can("ENCODER", "expenses:add")).toBe(true);
    for (const p of ["finance:write", "payroll", "employees", "import", "admin"] as const) expect(can("ENCODER", p)).toBe(false);
    expect(can(null, "view")).toBe(false);
  });

  it("every exported server action calls requirePermission before doing anything", () => {
    const files = walk("src/app").filter((f) => f.endsWith("actions.ts") && readFileSync(f, "utf8").startsWith('"use server"'));
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      if (f.includes(path.join("login", "actions.ts"))) continue;
      const src = readFileSync(f, "utf8");
      const fns = [...src.matchAll(/export async function (\w+)\([^)]*\)[^{]*\{([\s\S]*?)\n\}/g)];
      expect(fns.length, f).toBeGreaterThan(0);
      for (const [, name, body] of fns) expect(body, `${f} → ${name}`).toMatch(/requirePermission\([^)]*"(finance:write|expenses:add|admin|import|payroll|employees)"\)/);
    }
  });

  it("API routes check the session", () => {
    for (const f of walk("src/app/api").filter((x) => x.endsWith("route.ts"))) {
      expect(readFileSync(f, "utf8"), f).toMatch(/getCurrentUser\(\)/);
    }
  });
});
