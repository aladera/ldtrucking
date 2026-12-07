import type { FieldSpec } from "@/components/SimpleForm";
import { CASH_IN_CATEGORY_LABELS } from "@/lib/server/queries/common";

export function cashInFields(accounts: { id: string; name: string }[], paymentMethods: string[]): FieldSpec[] {
  return [
    { name: "category", label: "Cash-in category", type: "select", required: true, options: Object.entries(CASH_IN_CATEGORY_LABELS).map(([value, label]) => ({ value, label })) },
    { name: "client", label: "Client / source of income", required: true, max: 160 },
    { name: "billingPeriod", label: "Billing period", placeholder: "e.g. Jul 1 - 15", max: 80 },
    { name: "periodStart", label: "Period start", type: "date" },
    { name: "periodEnd", label: "Period end", type: "date", hint: "Used to work out when the collection is due" },
    { name: "billedAmount", label: "Billed / expected amount", type: "money", hint: "Leave blank if not yet known" },
    { name: "date", label: "Transaction (collection) date", type: "date", hint: "Date the check/payment was received" },
    { name: "referenceNo", label: "Check / reference number", max: 80 },
    { name: "paymentMethod", label: "Payment method", type: "select", options: paymentMethods.map((p) => ({ value: p, label: p })) },
    { name: "grossAmount", label: "Gross amount", type: "money" },
    { name: "taxAmount", label: "Tax amount (withheld)", type: "money" },
    { name: "netAmount", label: "Net amount received", type: "money", hint: "Fill gross & tax, or net — the other is calculated" },
    { name: "expectedCollectionDate", label: "Expected collection date", type: "date", hint: "Blank = period end + payment term" },
    { name: "depositDate", label: "Deposit date", type: "date", hint: "Recording a deposit (below) fills this in" },
    { name: "bankAccountId", label: "Bank account", type: "select", options: accounts.map((a) => ({ value: a.id, label: a.name })) },
    { name: "description", label: "Description", span: 2, max: 300 },
    { name: "remarks", label: "Remarks", type: "textarea", span: 3 },
    { name: "excluded", label: "Exclude from totals (e.g. suspected duplicate under review)", type: "checkbox", span: 2 },
    { name: "excludedReason", label: "Reason for excluding", max: 500 },
  ];
}
