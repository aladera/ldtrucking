import { NextResponse, type NextRequest } from "next/server";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { getCurrentUser } from "@/lib/server/auth";
import { can } from "@/lib/permissions";
import { getRun } from "@/lib/server/payroll";
import { getSettings } from "@/lib/server/settings";
import { audit } from "@/lib/server/audit";
import { db } from "@/db";
import { formatDate } from "@/lib/dates";
import { toCents } from "@/lib/money";

const R = (content: string) => ({ content, styles: { halign: "right" as const } });
const n = (s: string | number) => (typeof s === "number" ? s : toCents(s) / 100).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Payslips for a pay run (all employees, one page each) or one employee (?employee=<id>).
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (!can(user.role, "payroll")) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  const { id } = await params;
  const data = await getRun(id);
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const only = req.nextUrl.searchParams.get("employee");
  const items = data.items.filter((i) => !only || i.employeeId === only).filter((i) => toCents(i.gross) > 0 || only);
  const s = await getSettings();
  const doc = new jsPDF({ unit: "mm", format: "a5" });
  const W = doc.internal.pageSize.getWidth();
  const { run } = data;

  items.forEach((i, idx) => {
    if (idx > 0) doc.addPage();
    doc.setFont("helvetica", "bold"); doc.setFontSize(12); doc.text(s.companyName, 10, 12);
    doc.setFontSize(10); doc.text(run.status === "DRAFT" ? "PAYSLIP (DRAFT - NOT FINAL)" : "PAYSLIP", W - 10, 12, { align: "right" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5); doc.setTextColor(80);
    doc.text(`Pay period: ${formatDate(run.periodStart)} - ${formatDate(run.periodEnd)}    Pay date: ${formatDate(run.payDate)}`, 10, 18);
    doc.setTextColor(20); doc.setFont("helvetica", "bold"); doc.setFontSize(10.5);
    doc.text(i.name, 10, 25);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
    doc.text(`${i.position}${i.employeeNo ? `  |  No. ${i.employeeNo}` : ""}  |  ${i.vehicle === "SHARED" ? "Company-wide" : i.vehicle}`, 10, 30);

    const days = Number(i.daysWorked), ot = Number(i.otHours);
    const earnings: [string, string][] = [
      [`Basic pay (${days} day(s) x ${n(i.dailyRate)})`, n(i.basicPay)],
      ...(i.trips ? [[`Trip pay (${i.trips} x ${n(i.tripRate)})`, n(i.tripPay)] as [string, string]] : []),
      ...(ot ? [[`Overtime (${ot} hr(s) x ${n(i.otRate)})`, n(i.otPay)] as [string, string]] : []),
      ...(toCents(i.otherTaxable) ? [["Other pay", n(i.otherTaxable)] as [string, string]] : []),
      ...(toCents(i.otherNonTaxable) ? [["Non-taxable pay", n(i.otherNonTaxable)] as [string, string]] : []),
      ...(toCents(i.thirteenthMonth) ? [["13th month pay", n(i.thirteenthMonth)] as [string, string]] : []),
    ];
    const deductions: [string, string][] = [
      ["SSS", n(i.sssEe)], ["PhilHealth", n(i.phicEe)], ["Pag-IBIG", n(i.hdmfEe)], ["Withholding tax", n(i.withholdingTax)],
      ...i.loans.map((l) => [l.description ?? l.type.replace("_", " ").toLowerCase(), n(l.amount)] as [string, string]),
      ...(toCents(i.otherDeductions) ? [["Other deductions", n(i.otherDeductions)] as [string, string]] : []),
    ];
    const totalDed = toCents(i.sssEe) + toCents(i.phicEe) + toCents(i.hdmfEe) + toCents(i.withholdingTax) + toCents(i.loanDeductions) + toCents(i.otherDeductions);
    const common = { theme: "plain" as const, styles: { fontSize: 8, cellPadding: 1.2 }, headStyles: { fillColor: [29, 71, 124] as [number, number, number], textColor: 255 }, footStyles: { fontStyle: "bold" as const, fillColor: [241, 245, 249] as [number, number, number] }, columnStyles: { 1: { halign: "right" as const } } };
    autoTable(doc, { ...common, startY: 35, margin: { left: 10, right: 10 }, head: [["EARNINGS", R("PHP")]], body: earnings, foot: [["Gross pay", R(n(i.gross))]] });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const y1 = (doc as any).lastAutoTable.finalY + 3;
    autoTable(doc, { ...common, startY: y1, margin: { left: 10, right: 10 }, head: [["DEDUCTIONS", R("PHP")]], body: deductions, foot: [["Total deductions", R(n(totalDed / 100))]] });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const y2 = (doc as any).lastAutoTable.finalY + 7;
    doc.setFillColor(236, 253, 243); doc.rect(10, y2 - 5, W - 20, 10, "F");
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.text("NET PAY", 13, y2 + 1.5); doc.text(`PHP ${n(i.netPay)}`, W - 13, y2 + 1.5, { align: "right" });
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(100);
    doc.text(`Employer share (not deducted from pay): SSS ${n(i.sssEr)} + EC ${n(i.ec)}, PhilHealth ${n(i.phicEr)}, Pag-IBIG ${n(i.hdmfEr)}`, 10, y2 + 10);
    doc.setTextColor(20); doc.setFontSize(8.5);
    doc.line(10, y2 + 27, 70, y2 + 27); doc.text("Received by (signature over printed name)", 10, y2 + 31);
    doc.line(W - 60, y2 + 27, W - 10, y2 + 27); doc.text("Date received", W - 60, y2 + 31);
  });
  if (!items.length) { doc.text("No employees with pay in this run.", 10, 15); }
  await audit(db, user, "EXPORT", "payroll_run", id, `Downloaded payslips (${items.length})`);
  return new NextResponse(new Uint8Array(doc.output("arraybuffer")), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="payslips_${run.periodStart}_to_${run.periodEnd}.pdf"`, "Cache-Control": "no-store" },
  });
}
