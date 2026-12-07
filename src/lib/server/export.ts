// Excel and PDF rendering of a ReportResult.
import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import { autoTable } from "jspdf-autotable";
import { formatCell, type ReportResult } from "./reports";

const stamp = () => new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" }).format(new Date());

export async function toExcel(r: ReportResult, company: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = company; wb.created = new Date();
  const ws = wb.addWorksheet(r.title.slice(0, 31).replace(/[\\/?*[\]:]/g, " "), { views: [{ state: "frozen", ySplit: 4 }] });
  ws.addRow([company]).font = { bold: true, size: 12 };
  ws.addRow([r.title]).font = { bold: true, size: 14 };
  ws.addRow([`${r.subtitle} · Generated ${stamp()}`]).font = { italic: true, color: { argb: "FF64748B" } };
  const header = ws.addRow(r.columns.map((c) => (c.type === "money" ? `${c.label} (PHP)` : c.label)));
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1D477C" } };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  const cellValue = (v: unknown, type?: string) => {
    if (v === null || v === undefined || v === "") return null;
    if (type === "money") return Number(v) / 100;
    if (type === "int" || type === "pct") return Number(v);
    if (type === "date") { const d = new Date(String(v) + "T00:00:00Z"); return isNaN(d.getTime()) ? String(v) : d; }
    return String(v);
  };
  for (const row of r.rows) ws.addRow(r.columns.map((c) => cellValue(row[c.key], c.type)));
  if (r.totals) {
    const t = ws.addRow(r.columns.map((c) => cellValue(r.totals![c.key], c.type)));
    t.font = { bold: true };
    t.eachCell((cell) => { cell.border = { top: { style: "thin" }, bottom: { style: "double" } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } }; });
  }
  r.columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    if (c.type === "money") col.numFmt = '#,##0.00;[Red]-#,##0.00';
    if (c.type === "date") col.numFmt = "mmm d, yyyy";
    if (c.type === "pct") col.numFmt = "0.0%";
    if (c.type === "int") col.numFmt = "#,##0";
    const longest = Math.max(c.label.length + 6, ...r.rows.slice(0, 500).map((row) => formatCell(row[c.key], c.type).length));
    col.width = Math.min(48, Math.max(10, longest + 2));
  });
  if (r.notes?.length) { ws.addRow([]); for (const n of r.notes) ws.addRow([n]).font = { italic: true, color: { argb: "FF64748B" } }; }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function toPdf(r: ReportResult, company: string): Buffer {
  const wide = r.columns.length > 7;
  const doc = new jsPDF({ orientation: wide ? "landscape" : "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(100);
  doc.text(company, 14, 14);
  doc.setFontSize(15); doc.setTextColor(20); doc.text(r.title, 14, 22);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(100);
  // Helvetica has no peso glyph: amounts are shown as plain numbers with "(PHP)" in the header
  doc.text(`${r.subtitle.replace(/₱/g, "PHP ").replace(/[“”]/g, '"')}  ·  Generated ${stamp()}`, 14, 28);
  const right = new Set(r.columns.map((c, i) => (c.type && c.type !== "text" && c.type !== "date" ? i : -1)).filter((i) => i >= 0));
  const clean = (s: string) => s.replace(/₱/g, "PHP ").replace(/[–—]/g, "-").replace(/[“”]/g, '"').replace(/·/g, "-").replace(/−/g, "-");
  autoTable(doc, {
    startY: 33,
    head: [r.columns.map((c) => (c.type === "money" ? `${c.label} (PHP)` : c.label))],
    body: r.rows.map((row) => r.columns.map((c) => clean(formatCell(row[c.key], c.type)))),
    foot: r.totals ? [r.columns.map((c) => clean(formatCell(r.totals![c.key], c.type)))] : undefined,
    styles: { fontSize: wide ? 7 : 8, cellPadding: 1.6, overflow: "linebreak" },
    headStyles: { fillColor: [29, 71, 124], textColor: 255, fontStyle: "bold" },
    footStyles: { fillColor: [241, 245, 249], textColor: 20, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: Object.fromEntries([...right].map((i) => [i, { halign: "right" as const }])),
    didDrawPage: () => {
      const n = doc.getNumberOfPages();
      doc.setFontSize(8); doc.setTextColor(140);
      doc.text(`Page ${n}`, pageW - 14, doc.internal.pageSize.getHeight() - 8, { align: "right" });
    },
    showFoot: "lastPage",
  });
  if (r.notes?.length) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let y = ((doc as any).lastAutoTable?.finalY ?? 40) + 6;
    doc.setFontSize(8); doc.setTextColor(100);
    for (const n of r.notes) { const lines = doc.splitTextToSize(clean(n), pageW - 28); if (y > doc.internal.pageSize.getHeight() - 15) { doc.addPage(); y = 15; } doc.text(lines, 14, y); y += lines.length * 4; }
  }
  return Buffer.from(doc.output("arraybuffer"));
}
