import type { FieldSpec } from "@/components/SimpleForm";
export const budgetFields: FieldSpec[] = [
  { name: "date", label: "Date", type: "date", required: true },
  { name: "type", label: "Entry type", type: "select", required: true, options: [
    { value: "ALLOCATION", label: "Budget allocation (money added)" },
    { value: "WEEKLY_EXPENSE", label: "Weekly expense amount (money spent)" },
    { value: "ADJUSTMENT", label: "Adjustment (+/−)" },
  ] },
  { name: "amount", label: "Amount", type: "money", required: true, hint: "Adjustments may be negative" },
  { name: "dateCoverage", label: "Date coverage", placeholder: "e.g. Feb 15 - 21", max: 120 },
  { name: "statedBalance", label: "Remaining balance per source (optional)", type: "money", hint: "From an independent ledger — the variance is shown automatically" },
  { name: "remarks", label: "Remarks", max: 2000 },
];
