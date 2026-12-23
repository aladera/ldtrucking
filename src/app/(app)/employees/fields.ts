import type { FieldSpec } from "@/components/SimpleForm";
import { POSITIONS, EMPLOYMENT_TYPES, CIVIL_STATUSES, LICENSE_TYPES } from "@/lib/employees";

const opts = (xs: string[]) => xs.map((v) => ({ value: v, label: v }));

export const profileFields: FieldSpec[] = [
  { name: "_h1", label: "Employment", type: "heading" },
  { name: "name", label: "Full name", required: true, max: 160, placeholder: "Last name, First name M.I." },
  { name: "nickname", label: "Nickname / known as", max: 60 },
  { name: "employeeNo", label: "Employee no.", max: 30 },
  { name: "position", label: "Position", type: "select", required: true, options: opts(POSITIONS) },
  { name: "employmentType", label: "Employment status", type: "select", options: opts(EMPLOYMENT_TYPES) },
  { name: "vehicle", label: "Assigned vehicle", type: "select", required: true, options: [["NFS", "NFS"], ["NEP", "NEP"], ["NIG", "NIG"], ["SHARED", "Shared / company-wide"]].map(([value, label]) => ({ value, label })), hint: "Payroll cost is posted to this vehicle" },
  { name: "hireDate", label: "Date hired", type: "date" },
  { name: "dateSeparated", label: "Date separated", type: "date", hint: "Resigned / end of contract — marks the employee inactive" },
  { name: "separationReason", label: "Reason for separation", max: 200 },
  { name: "active", label: "Active employee (included in new pay runs)", type: "checkbox", span: 3 },

  { name: "_h2", label: "Personal & contact", type: "heading" },
  { name: "birthDate", label: "Date of birth", type: "date" },
  { name: "sex", label: "Sex", type: "select", options: opts(["Male", "Female"]) },
  { name: "civilStatus", label: "Civil status", type: "select", options: opts(CIVIL_STATUSES) },
  { name: "mobile", label: "Mobile no.", max: 30, placeholder: "09xx xxx xxxx" },
  { name: "email", label: "Email", type: "email", max: 160 },
  { name: "address", label: "Home address", type: "textarea", max: 500, span: 3 },

  { name: "_h3", label: "Emergency contact", type: "heading" },
  { name: "emergencyName", label: "Contact person", max: 160 },
  { name: "emergencyRelationship", label: "Relationship", max: 60, placeholder: "e.g. Spouse" },
  { name: "emergencyPhone", label: "Contact no.", max: 30 },

  { name: "_h4", label: "Government numbers", type: "heading", hint: "Needed for SSS, PhilHealth, Pag-IBIG and BIR remittances" },
  { name: "sssNo", label: "SSS no.", max: 20 },
  { name: "philhealthNo", label: "PhilHealth no.", max: 20 },
  { name: "pagibigNo", label: "Pag-IBIG MID no.", max: 20 },
  { name: "tin", label: "TIN", max: 20 },

  { name: "_h5", label: "Driver's license & clearances", type: "heading", hint: "Expiry dates show on the Dashboard 30 days before they lapse" },
  { name: "licenseNo", label: "License no.", max: 30 },
  { name: "licenseType", label: "License type", type: "select", options: opts(LICENSE_TYPES) },
  { name: "licenseRestrictions", label: "Restriction codes / DL codes", max: 60, placeholder: "e.g. A, B, C, CE" },
  { name: "licenseExpiry", label: "License expiry", type: "date" },
  { name: "nbiExpiry", label: "NBI clearance valid until", type: "date" },
  { name: "drugTestExpiry", label: "Drug test valid until", type: "date" },
  { name: "medicalExpiry", label: "Medical certificate valid until", type: "date" },

  { name: "_h6", label: "Notes", type: "heading" },
  { name: "remarks", label: "Remarks", type: "textarea", max: 1000, span: 3 },
];

/** Pay settings — shown only to users who may see payroll (Admin, Finance). */
export const payFields: FieldSpec[] = [
  { name: "_hpay", label: "Pay", type: "heading", hint: "Visible to Admin and Finance only. Leave blank if not yet on payroll. New rates apply to pay runs created from now on." },
  { name: "dailyRate", label: "Daily rate", type: "money", hint: "Basic pay per day worked" },
  { name: "tripRate", label: "Rate per trip / double trip", type: "money", hint: "Leave blank if not paid per trip" },
  { name: "otHourlyRate", label: "Fixed OT rate per hour (optional)", type: "money", hint: "Blank = daily rate ÷ 8 × 125%" },
  { name: "isMinimumWageEarner", label: "Minimum wage earner (exempt from withholding tax)", type: "checkbox", span: 3 },
];

/** The employee form, with the Pay section right after Employment when the user may see pay. */
export function employeeFields(withPay: boolean): FieldSpec[] {
  if (!withPay) return profileFields;
  const i = profileFields.findIndex((f) => f.name === "_h2");
  return [...profileFields.slice(0, i), ...payFields, ...profileFields.slice(i)];
}
