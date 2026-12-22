import { describe, it, expect } from "vitest";
import { remittanceDueDate, remitState, safePortalUrl, isAgency } from "@/lib/remittance";
import { remittancePaymentSchema, remittanceSetupSchema } from "@/lib/validation";

describe("remittance due dates and status", () => {
  it("puts the due date in the following month and clamps to month end", () => {
    expect(remittanceDueDate("2026-11", 15)).toBe("2026-12-15");
    expect(remittanceDueDate("2026-12", 10)).toBe("2027-01-10");
    expect(remittanceDueDate("2027-01", 31)).toBe("2027-02-28");
    expect(remittanceDueDate("2026-11", null)).toBeNull();
  });
  it("classifies paid, nothing due, overdue, due soon and open", () => {
    expect(remitState(1000, true, "2026-12-10", "2026-12-22")).toBe("paid");
    expect(remitState(0, false, "2026-12-10", "2026-12-22")).toBe("nothing");
    expect(remitState(1000, false, "2026-12-10", "2026-12-22")).toBe("overdue");
    expect(remitState(1000, false, "2026-12-29", "2026-12-22")).toBe("due-soon");
    expect(remitState(1000, false, "2027-01-10", "2026-12-22")).toBe("open");
    expect(remitState(1000, false, null, "2026-12-22")).toBe("open");
  });
  it("only opens https links", () => {
    expect(safePortalUrl("https://eprs01.philhealth.gov.ph/")).toBe("https://eprs01.philhealth.gov.ph/");
    expect(safePortalUrl("javascript:alert(1)")).toBeNull();
    expect(safePortalUrl("http://example.com")).toBeNull();
  });
  it("validates payments and setup", () => {
    expect(isAgency("SSS") && !isAgency("BIR")).toBe(true);
    expect(remittancePaymentSchema.safeParse({ agency: "BIR", month: "2026-11", amount: "100", paidOn: "2026-12-05" }).success).toBe(false);
    expect(remittancePaymentSchema.parse({ agency: "SSS", month: "2026-11", amount: "12,450.00", paidOn: "2026-12-05", referenceNo: "" })).toMatchObject({ amount: 1245000, referenceNo: null });
    const r = remittanceSetupSchema.safeParse({ sssDueDay: "32", sssPortalUrl: "www.sss.gov.ph" });
    expect(r.success ? [] : r.error.issues.map((i) => i.path[0])).toEqual(expect.arrayContaining(["sssDueDay", "sssPortalUrl"]));
    expect(remittanceSetupSchema.parse({ philhealthDueDay: "15" })).toMatchObject({ philhealthDueDay: 15, sssDueDay: null, sssPortalUrl: "" });
  });
});
