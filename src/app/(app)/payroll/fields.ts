import type { FieldSpec } from "@/components/SimpleForm";
import { LOAN_LABELS } from "@/lib/server/payroll";

export const payRateFields: FieldSpec[] = [
  { name: "dailyRate", label: "Daily rate", type: "money", hint: "Basic pay per day worked" },
  { name: "tripRate", label: "Rate per trip / double trip", type: "money", hint: "Leave blank if not paid per trip" },
  { name: "otHourlyRate", label: "Fixed OT rate per hour (optional)", type: "money", hint: "Blank = daily rate ÷ 8 × 125%" },
  { name: "isMinimumWageEarner", label: "Minimum wage earner (exempt from withholding tax)", type: "checkbox", span: 3 },
];

export const loanFields: FieldSpec[] = [
  { name: "type", label: "Type", type: "select", required: true, options: Object.entries(LOAN_LABELS).map(([value, label]) => ({ value, label })) },
  { name: "description", label: "Description", max: 200, placeholder: "e.g. Cash advance – Dec 5" },
  { name: "principal", label: "Amount", type: "money", required: true },
  { name: "deductionPerRun", label: "Deduct per pay run", type: "money", required: true },
  { name: "startDate", label: "Start deducting from (pay date)", type: "date", required: true },
  { name: "active", label: "Active", type: "checkbox" },
];
