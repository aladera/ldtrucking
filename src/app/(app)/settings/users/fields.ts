import type { FieldSpec } from "@/components/SimpleForm";
import { ROLE_LABELS } from "@/lib/permissions";
export const userFields = (isNew: boolean): FieldSpec[] => [
  { name: "name", label: "Full name", required: true, max: 120 },
  { name: "email", label: "Email (sign-in)", type: "email", required: true },
  { name: "role", label: "Role", type: "select", required: true, options: Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label })) },
  { name: "password", label: isNew ? "Initial password" : "New password (leave blank to keep)", type: "password", required: isNew, hint: "At least 10 characters" },
  { name: "active", label: "Active (can sign in)", type: "checkbox" },
];
