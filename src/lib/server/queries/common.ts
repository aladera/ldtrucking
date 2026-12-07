import { eq, ne, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { getSettings } from "../settings";

/** Restrict a table to the active data view: real company records, or demo records only. */
export async function viewFilter(sourceCol: PgColumn): Promise<SQL> {
  const s = await getSettings();
  return s.dataView === "demo" ? eq(sourceCol, "DEMO") : ne(sourceCol, "DEMO");
}

export const VEHICLES = ["NFS", "NEP", "NIG"] as const;
export const VEHICLE_ASSIGNMENTS = ["NFS", "NEP", "NIG", "SHARED"] as const;
export const VEHICLE_LABELS: Record<string, string> = { NFS: "NFS", NEP: "NEP", NIG: "NIG", SHARED: "Shared/Company-wide" };

export const CASH_IN_CATEGORY_LABELS: Record<string, string> = {
  CUSTOMER_BILLING: "Customer Billing Collections",
  CHECK_DEPOSIT: "Check Deposits",
  CASH_DEPOSIT: "Cash Deposits",
  BANK_TRANSFER: "Bank Transfers",
  OTHER_INCOME: "Other Income",
  CAPITAL_ALLOCATION: "Capital / Budget Allocation",
  REFUND: "Refunds",
};

export interface Paged<T> { rows: T[]; total: number; page: number; pageSize: number; pages: number }

export function pageParams(page?: string | number, pageSize = 25) {
  const p = Math.max(1, Number(page) || 1);
  return { page: p, pageSize, offset: (p - 1) * pageSize };
}

export type SearchParams = Record<string, string | string[] | undefined>;
export const sp = (params: SearchParams, k: string): string | undefined => {
  const v = params[k];
  return Array.isArray(v) ? v[0] : v || undefined;
};
