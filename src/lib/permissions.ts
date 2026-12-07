// Role-based access control. One table, used by both the UI (to hide buttons)
// and the server (to reject the action) — the server check is the real gate.
export type Role = "ADMIN" | "FINANCE" | "VIEWER";
export type Permission =
  | "view"            // dashboards, summaries, reports
  | "finance:write"   // create / edit / delete expenses, collections, bank, budget, VAT, fees, odometer
  | "import"          // Excel import
  | "payroll"         // employees, pay runs, payslips, contributions (salary data is confidential)
  | "admin";          // users, categories, settings, demo data, audit log

const MATRIX: Record<Role, Permission[]> = {
  ADMIN: ["view", "finance:write", "import", "admin", "payroll"],
  FINANCE: ["view", "finance:write", "payroll"],
  VIEWER: ["view"],
};

export const can = (role: Role | undefined | null, p: Permission) => !!role && MATRIX[role].includes(p);
export const ROLE_LABELS: Record<Role, string> = { ADMIN: "Administrator", FINANCE: "Finance / Accounting", VIEWER: "Management / Viewer" };
