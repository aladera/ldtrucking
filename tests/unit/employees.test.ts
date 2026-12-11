import { describe, it, expect } from "vitest";
import { daysUntil, expiryState, employeeExpiries, expiryAlerts, yearsBetween, serviceLength, missingGovIds } from "@/lib/employees";
import { employeeProfileSchema, payRatesSchema } from "@/lib/validation";
import { can } from "@/lib/permissions";

describe("document expiry", () => {
  const today = "2026-12-11";
  it("counts days across months and years", () => {
    expect(daysUntil("2026-12-11", today)).toBe(0);
    expect(daysUntil("2027-01-10", today)).toBe(30);
    expect(daysUntil("2026-12-01", today)).toBe(-10);
  });
  it("classifies expired, expiring within 30 days, and valid", () => {
    expect(expiryState(null, today)).toBeNull();
    expect(expiryState("2026-12-10", today)).toBe("expired");
    expect(expiryState("2026-12-11", today)).toBe("soon"); // expires today = still valid today, but needs action
    expect(expiryState("2027-01-10", today)).toBe("soon");
    expect(expiryState("2027-01-11", today)).toBe("ok");
  });
  it("lists documents most urgent first and alerts only for active employees", () => {
    const e = { id: "a", name: "Juan", active: true, licenseExpiry: "2027-06-01", nbiExpiry: "2026-12-01", drugTestExpiry: "2026-12-20", medicalExpiry: null };
    expect(employeeExpiries(e, today).map((x) => x.key)).toEqual(["nbiExpiry", "drugTestExpiry", "licenseExpiry"]);
    const alerts = expiryAlerts([e, { ...e, id: "b", name: "Former", active: false }], today);
    expect(alerts.map((a) => `${a.name}:${a.state}`)).toEqual(["Juan:expired", "Juan:soon"]);
  });
});

describe("age and service", () => {
  it("counts completed years", () => {
    expect(yearsBetween("1990-12-12", "2026-12-11")).toBe(35);
    expect(yearsBetween("1990-12-11", "2026-12-11")).toBe(36);
  });
  it("formats length of service", () => {
    expect(serviceLength("2024-09-15", "2026-12-11")).toBe("2 yrs 2 mos");
    expect(serviceLength("2026-12-01", "2026-12-11")).toBe("< 1 mo");
    expect(serviceLength(null, "2026-12-11")).toBeNull();
    expect(serviceLength("2027-01-01", "2026-12-11")).toBeNull();
  });
  it("reports missing government numbers", () => {
    expect(missingGovIds({ sssNo: "34-1", philhealthNo: null, pagibigNo: "", tin: "1" })).toEqual(["PhilHealth", "Pag-IBIG"]);
  });
});

describe("employee validation", () => {
  it("accepts a minimal record and blanks optional fields", () => {
    const v = employeeProfileSchema.parse({ name: "Juan Dela Cruz", position: "Driver", vehicle: "NFS", active: "on", mobile: "", email: "" });
    expect(v).toMatchObject({ name: "Juan Dela Cruz", active: true, mobile: null, email: null, licenseExpiry: null });
  });
  it("rejects a separation date before hiring, a future birth date and a bad email", () => {
    const r = employeeProfileSchema.safeParse({ name: "X", position: "Driver", vehicle: "NFS", hireDate: "2026-05-01", dateSeparated: "2026-04-01", birthDate: "2099-01-01" });
    expect(r.success ? [] : r.error.issues.map((i) => i.path[0])).toEqual(expect.arrayContaining(["dateSeparated", "birthDate"]));
    const m = employeeProfileSchema.safeParse({ name: "X", position: "Driver", vehicle: "NFS", email: "nope" });
    expect(m.success ? [] : m.error.issues.map((i) => i.path[0])).toEqual(["email"]);
  });
  it("needs a daily or trip rate for payroll", () => {
    expect(payRatesSchema.safeParse({ dailyRate: "", tripRate: "" }).success).toBe(false);
    expect(payRatesSchema.parse({ dailyRate: "", tripRate: "500" })).toMatchObject({ dailyRate: null, tripRate: 50000 });
  });
  it("keeps employee records away from viewers", () => {
    expect(can("ADMIN", "employees")).toBe(true);
    expect(can("FINANCE", "employees")).toBe(true);
    expect(can("VIEWER", "employees")).toBe(false);
  });
});
