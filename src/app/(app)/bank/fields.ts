import type { FieldSpec } from "@/components/SimpleForm";
export function bankTxFields(accounts: { id: string; name: string }[], collections: { id: string; label: string }[]): FieldSpec[] {
  return [
    { name: "bankAccountId", label: "Bank account", type: "select", required: true, options: accounts.map((a) => ({ value: a.id, label: a.name })) },
    { name: "date", label: "Transaction date", type: "date", required: true },
    { name: "affectsBalance", label: "Affects running balance?", type: "select", required: true, options: [{ value: "yes", label: "Yes" }, { value: "no", label: "No — already netted from a deposit" }],
      hint: "“No” for an OUT already deducted from a check before it was deposited" },
    { name: "description", label: "Transaction description", required: true, span: 2, max: 300 },
    { name: "referenceNo", label: "Reference number", max: 80 },
    { name: "cashOut", label: "Cash Out (OUT)", type: "money" },
    { name: "cashIn", label: "Cash In (IN)", type: "money" },
    { name: "checkAmount", label: "Check amount", type: "money", hint: "Face value of the check (for reference)" },
    { name: "cashInId", label: "Deposit of collection", type: "select", span: 2, options: collections.map((c) => ({ value: c.id, label: c.label })), hint: "Links the deposit to its collection so it is never counted twice" },
    { name: "cleared", label: "Cleared on bank statement", type: "checkbox" },
    { name: "remarks", label: "Remarks", type: "textarea", span: 3 },
  ];
}
