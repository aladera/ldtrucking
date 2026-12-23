import Link from "next/link";
import type { LogRow } from "@/lib/vehicles";

export const fmtKm = (n: number) => `${Math.round(n).toLocaleString()} km`;
export const fmtL = (n: number) => `${n.toLocaleString(undefined, { maximumFractionDigits: 1 })} L`;
export const fmtKml = (n: number | null) => (n === null ? "—" : `${n.toFixed(2)} km/L`);
export const fmtPesoKm = (n: number) => `₱${n.toFixed(2)}`;

/** Where a reading came from: the Fuel expense it was entered with, or a manual entry. */
export function SourceLink({ r }: { r: Pick<LogRow, "expense" | "source" | "id"> }) {
  if (r.expense) return <Link href={`/expenses/${r.expense.id}`} className="text-xs text-brand-700 hover:underline">Fuel expense · {r.expense.description}</Link>;
  return <span className="text-xs text-slate-500">{r.source === "IMPORT" ? "Imported from workbook" : "Manual entry"}</span>;
}
