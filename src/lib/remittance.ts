// SSS / PhilHealth / Pag-IBIG remittance helpers that need no database.
export const AGENCIES = [
  { key: "SSS", label: "SSS", employerNoLabel: "SSS Employer No.", refLabel: "PRN", portalName: "My.SSS", numberField: "sssNo" },
  { key: "PHILHEALTH", label: "PhilHealth", employerNoLabel: "PhilHealth Employer No. (PEN)", refLabel: "ePAR / SPA no.", portalName: "PhilHealth EPRS", numberField: "philhealthNo" },
  { key: "PAGIBIG", label: "Pag-IBIG", employerNoLabel: "Pag-IBIG Employer ID (ERID)", refLabel: "Transaction ref. (TRN)", portalName: "Pag-IBIG eSRS", numberField: "pagibigNo" },
] as const;
export type AgencyKey = (typeof AGENCIES)[number]["key"];
export const isAgency = (v: string): v is AgencyKey => AGENCIES.some((a) => a.key === v);
export const agencyDef = (k: AgencyKey) => AGENCIES.find((a) => a.key === k)!;

/** Due date = `dueDay` of the month after `month` (YYYY-MM), moved back to that month's last day if needed. */
export function remittanceDueDate(month: string, dueDay: number | null | undefined): string | null {
  if (!dueDay || dueDay < 1) return null;
  let y = +month.slice(0, 4), m = +month.slice(5, 7) + 1;
  if (m > 12) { m = 1; y += 1; }
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${String(m).padStart(2, "0")}-${String(Math.min(dueDay, last)).padStart(2, "0")}`;
}

export type RemitState = "nothing" | "paid" | "overdue" | "due-soon" | "open";
export const DUE_SOON_DAYS = 7;

export function remitState(amountCents: number, paid: boolean, due: string | null, today: string): RemitState {
  if (paid) return "paid";
  if (amountCents <= 0) return "nothing";
  if (!due) return "open";
  if (today > due) return "overdue";
  const days = Math.round((Date.UTC(+due.slice(0, 4), +due.slice(5, 7) - 1, +due.slice(8, 10)) - Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10))) / 86_400_000);
  return days <= DUE_SOON_DAYS ? "due-soon" : "open";
}

/** Only https links are opened from the app (portal URLs are editable in setup). */
export const safePortalUrl = (u: string | null | undefined) => (u && /^https:\/\/[^\s"'<>]+$/i.test(u) ? u : null);
