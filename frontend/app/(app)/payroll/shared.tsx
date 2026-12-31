"use client";

// Shared payroll bits: month names, run types and the status chip.

import { useTranslations } from "next-intl";
import type { Format } from "@/lib/format";
import { StatusBadge } from "@/components/app/status-badge";

/** Month name as written inside a sentence in the current language. */
export function monthName(format: Format, month: number): string {
  return format.date(new Date(2000, month - 1, 1), { month: "long" });
}

/** Month name on its own, capitalised. */
export function monthLabel(format: Format, month: number): string {
  const name = monthName(format, month);
  return name.charAt(0).toLocaleUpperCase(format.tag) + name.slice(1);
}

export type PayrollRunStatus = "draft" | "confirmed" | "paid";

export type PayrollRun = {
  id: string;
  year: number;
  month: number;
  status: PayrollRunStatus;
  employees: number;
  gross_total: string;
  net_total: string;
  cass_total: string;
  irpf_total: string;
  confirmed_at: string | null;
};

// draft/paid reuse the global map (label overridden for paid); confirmed is
// payroll-specific, so both label and color come from here.
export function RunStatusBadge({ status }: { status: PayrollRunStatus }) {
  const t = useTranslations("payroll.runStatus");
  if (status === "confirmed") {
    return (
      <StatusBadge
        status={status}
        label={t("confirmed")}
        className="border-blue-200 bg-blue-100 text-blue-700"
      />
    );
  }
  if (status === "paid") return <StatusBadge status={status} label={t("paid")} />;
  return <StatusBadge status="draft" />;
}

/** Format a date as YYYY-MM-DD in local time. */
export function isoToday(): string {
  const now = new Date();
  const month = `${now.getMonth() + 1}`.padStart(2, "0");
  const day = `${now.getDate()}`.padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}
