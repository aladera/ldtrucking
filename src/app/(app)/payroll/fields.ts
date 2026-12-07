import type { FieldSpec } from "@/components/SimpleForm";
import { LOAN_LABELS } from "@/lib/server/payroll";

export const employeeFields: FieldSpec[] = [
  { name: "name", label: "Full name", required: true, max: 160 },
  { name: "employeeNo", label: "Employee no.", max: 30 },
  { name: "position", label: "Position", type: "select", required: true, options: ["Driver", "Helper", "Mechanic", "Dispatcher", "Office staff", "Other"].map((v) => ({ value: v, label: v })) },
  { name: "vehicle", label: "Assigned vehicle", type: "select", required: true, options: [["NFS", "NFS"], ["NEP", "NEP"], ["NIG", "NIG"], ["SHARED", "Shared / company-wide"]].map(([value, label]) => ({ value, label })), hint: "Payroll cost is posted to this vehicle" },
  { name: "dailyRate", label: "Daily rate", type: "money", required: true },
  { name: "tripRate", label: "Rate per trip / double trip", type: "money" },
  { name: "otHourlyRate", label: "Fixed OT rate per hour (optional)", type: "money", hint: "Blank = daily rate ÷ 8 × 125%" },
  { name: "hireDate", label: "Date hired", type: "date" },
  { name: "isMinimumWageEarner", label: "Minimum wage earner (exempt from withholding tax)", type: "checkbox" },
  { name: "sssNo", label: "SSS no.", max: 20 },
  { name: "philhealthNo", label: "PhilHealth no.", max: 20 },
  { name: "pagibigNo", label: "Pag-IBIG MID no.", max: 20 },
  { name: "tin", label: "TIN", max: 20 },
  { name: "active", label: "Active (included in new pay runs)", type: "checkbox" },
  { name: "remarks", label: "Remarks", type: "textarea", span: 3 },
];

export const loanFields: FieldSpec[] = [
  { name: "type", label: "Type", type: "select", required: true, options: Object.entries(LOAN_LABELS).map(([value, label]) => ({ value, label })) },
  { name: "description", label: "Description", max: 200, placeholder: "e.g. Cash advance – Dec 5" },
  { name: "principal", label: "Amount", type: "money", required: true },
  { name: "deductionPerRun", label: "Deduct per pay run", type: "money", required: true },
  { name: "startDate", label: "Start deducting from (pay date)", type: "date", required: true },
  { name: "active", label: "Active", type: "checkbox" },
];
