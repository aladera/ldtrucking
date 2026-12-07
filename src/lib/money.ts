// Money helpers. All arithmetic is done in integer centavos to avoid floating-point
// drift (₱0.1 + ₱0.2 must equal ₱0.30 exactly). The database stores NUMERIC(14,2),
// which node-postgres returns as strings — we parse those straight into centavos.

export type Cents = number;

/** Parse a NUMERIC string / number / null into integer centavos. */
export function toCents(v: string | number | null | undefined): Cents {
  if (v === null || v === undefined || v === "") return 0;
  if (typeof v === "number") return Math.round(v * 100);
  const s = v.trim();
  const neg = s.startsWith("-");
  const [whole, frac = ""] = s.replace(/^[-+]/, "").replace(/,/g, "").split(".");
  const cents = Number(whole || "0") * 100 + Number((frac + "00").slice(0, 2)) + (Number((frac + "000")[2]) >= 5 ? 1 : 0);
  return neg ? -cents : cents;
}

/** Nullable variant: keeps "no value" distinct from zero. */
export function toCentsOrNull(v: string | number | null | undefined): Cents | null {
  return v === null || v === undefined || v === "" ? null : toCents(v);
}

/** Centavos → NUMERIC string for the database ("1234.50"). */
export function centsToDb(c: Cents): string {
  const neg = c < 0;
  const a = Math.abs(Math.round(c));
  return `${neg ? "-" : ""}${Math.floor(a / 100)}.${String(a % 100).padStart(2, "0")}`;
}

export const centsToNumber = (c: Cents) => Math.round(c) / 100;

const pesoFmt = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plainFmt = new Intl.NumberFormat("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compactFmt = new Intl.NumberFormat("en-PH", { notation: "compact", maximumFractionDigits: 1 });

/** ₱1,234.50 (negative shown as -₱1,234.50) */
export function peso(c: Cents | null | undefined): string {
  if (c === null || c === undefined) return "—";
  return pesoFmt.format(centsToNumber(c));
}
/** 1,234.50 without the symbol (tables / exports) */
export function amount(c: Cents | null | undefined): string {
  if (c === null || c === undefined) return "";
  return plainFmt.format(centsToNumber(c));
}
/** ₱1.2M — for chart axes */
export function pesoCompact(n: number): string {
  return "₱" + compactFmt.format(n);
}

export const sumCents = (xs: Cents[]) => xs.reduce((a, b) => a + b, 0);

/** Parse user input like "₱12,500.75" or "12500.75" → centavos, or null if invalid. */
export function parseMoneyInput(raw: string | null | undefined): Cents | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).replace(/[₱,\s]/g, "").replace(/^PHP/i, "");
  if (s === "") return null;
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return null;
  return toCents(s);
}

/** Cents → plain editable string for form inputs ("1234.50"). */
export const centsInput = (c: Cents | null | undefined) => (c === null || c === undefined ? "" : (c / 100).toFixed(2));
