import type { FieldSpec } from "@/components/SimpleForm";
import { LOAN_LABELS } from "@/lib/server/payroll";

export const loanFields: FieldSpec[] = [
  { name: "type", label: "Type", type: "select", required: true, options: Object.entries(LOAN_LABELS).map(([value, label]) => ({ value, label })) },
  { name: "description", label: "Description", max: 200, placeholder: "e.g. Cash advance – Dec 5" },
  { name: "principal", label: "Amount", type: "money", required: true },
  { name: "deductionPerRun", label: "Deduct per pay run", type: "money", required: true },
  { name: "startDate", label: "Start deducting from (pay date)", type: "date", required: true },
  { name: "active", label: "Active", type: "checkbox" },
];
