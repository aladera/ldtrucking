import type { FieldSpec } from "@/components/SimpleForm";
import { MONTH_NAMES } from "@/lib/dates";
export const vatFields: FieldSpec[] = [
  { name: "year", label: "Year", type: "number", required: true },
  { name: "quarter", label: "Quarter", type: "select", required: true, options: [1, 2, 3, 4].map((q) => ({ value: String(q), label: `Q${q}` })) },
  { name: "dueDate", label: "Due date", type: "date", required: true, hint: "BIR 2550Q: 25 days after quarter end" },
  { name: "payable", label: "Actual VAT payable", type: "money", hint: "Blank until the 2550Q figure is confirmed" },
  { name: "remitted", label: "Amount remitted", type: "money" },
  { name: "paymentDate", label: "Payment date", type: "date" },
  { name: "notes", label: "Notes / anomalies", type: "textarea", span: 3 },
];
export const feeFields: FieldSpec[] = [
  { name: "year", label: "Year", type: "number", required: true },
  { name: "month", label: "Month", type: "select", required: true, options: MONTH_NAMES.map((m, i) => ({ value: String(i + 1), label: m })) },
  { name: "feeAmount", label: "Fee amount", type: "money", hint: "Blank if not yet confirmed" },
  { name: "paid", label: "Paid", type: "checkbox" },
  { name: "paymentDate", label: "Payment date", type: "date" },
  { name: "notes", label: "Notes", max: 1000, span: 2 },
];
export const odometerFields: FieldSpec[] = [
  { name: "vehicle", label: "Vehicle", type: "select", required: true, options: ["NFS", "NEP", "NIG"].map((v) => ({ value: v, label: v })) },
  { name: "date", label: "Reading date", type: "date", required: true },
  { name: "reading", label: "Odometer reading (km)", type: "number", hint: "Leave blank to log a fuel-up with no reading (shows as missing)" },
  { name: "notes", label: "Notes", max: 500, span: 3 },
];
