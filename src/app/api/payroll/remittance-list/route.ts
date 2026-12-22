import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { remittances } from "@/lib/server/payroll";
import { agencyLines } from "@/lib/server/remittance";
import { getSettings } from "@/lib/server/settings";
import { toExcel } from "@/lib/server/export";
import { agencyDef, isAgency } from "@/lib/remittance";
import { formatMonth } from "@/lib/dates";

// Per-employee list for one agency and month (Excel), to copy into the agency's portal.
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!can(user.role, "payroll")) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const agency = req.nextUrl.searchParams.get("agency") ?? "";
  const month = req.nextUrl.searchParams.get("month") ?? "";
  if (!isAgency(agency) || !/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const a = agencyDef(agency);
  const s = await getSettings();
  const lines = agencyLines(agency, (await remittances(month)).rows);
  const sssCols = agency === "SSS";
  const book = await toExcel({
    title: `${a.label} contributions — ${formatMonth(month)}`,
    subtitle: `${a.employerNoLabel}: ${s.remittanceSetup[agency].employerNo || "(set it under Remittance setup)"} · ${lines.length} employee(s)`,
    columns: [
      { key: "name", label: "Employee" }, { key: "number", label: `${a.label} no.` },
      { key: "ee", label: "Employee share", type: "money" }, { key: "er", label: "Employer share", type: "money" },
      ...(sssCols ? [{ key: "ec", label: "EC", type: "money" as const }] : []),
      { key: "total", label: "Total", type: "money" },
    ],
    rows: lines.map((l) => ({ ...l, number: l.number ?? "MISSING" })),
    totals: { name: "Total", ee: lines.reduce((t, l) => t + l.ee, 0), er: lines.reduce((t, l) => t + l.er, 0), ec: lines.reduce((t, l) => t + l.ec, 0), total: lines.reduce((t, l) => t + l.total, 0) },
    notes: ["From finalized pay runs whose pay date falls in this month."],
  }, s.companyName);
  return new NextResponse(new Uint8Array(book), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${a.label}-contributions-${month}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
