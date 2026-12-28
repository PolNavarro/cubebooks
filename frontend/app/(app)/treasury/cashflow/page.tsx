"use client";

// Cashflow detail: full-width chart with the same period selector as the
// dashboard (last 12 months or a specific year) plus the month-by-month
// breakdown table.

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { api } from "@/lib/api";
import { useFormat } from "@/hooks/use-format";
import type { Format } from "@/lib/format";
import { useUrlFilters } from "@/lib/use-url-filters";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { CashflowChart, type CashflowMonth } from "@/components/app/cashflow-chart";
import { DataTable, type Column } from "@/components/app/data-table";
import { cashflowRange, rollingPeriod, useRollingPeriods } from "@/components/app/filter-bar";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";

// "2026-07" -> "jul 2026" (capitalized).
function formatMonth(format: Format, ym: string): string {
  const [year, month] = ym.split("-").map(Number);
  if (!year || !month) return ym;
  const label = format.date(new Date(year, month - 1, 1), { month: "short", year: "numeric" });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

// Years offered by the period selector: the current one and the three before.
function periodYears(): string[] {
  const current = new Date().getFullYear();
  return Array.from({ length: 4 }, (_, i) => String(current - i));
}

// What the URL may carry as period: a rolling window or one of the offered
// years; anything else falls back to the last 12 months.
const FILTER_RULES = {
  period: (value: string) => rollingPeriod(value) !== null || periodYears().includes(value),
};

export default function CashflowPage() {
  const tt = useTranslations("treasury");
  const t = useTranslations("treasury.cashflow");
  const format = useFormat();
  const rollingPeriods = useRollingPeriods();
  const columns = useMemo<Column<CashflowMonth>[]>(
    () => [
      { key: "month", label: t("month"), render: (row) => formatMonth(format, row.month) },
      {
        key: "inflow",
        label: tt("inflow"),
        className: "text-right",
        render: (row) => <Money value={row.inflow} className="text-emerald-700" />,
      },
      {
        key: "outflow",
        label: tt("outflow"),
        className: "text-right",
        render: (row) => <Money value={row.outflow} className="text-red-700" />,
      },
      {
        key: "net",
        label: t("net"),
        className: "text-right",
        render: (row) => <Money value={row.net} />,
      },
      {
        key: "balance_end",
        label: t("closingBalance"),
        className: "text-right",
        render: (row) => <Money value={row.balance_end} />,
      },
    ],
    [t, tt, format],
  );
  // Same period model as the dashboard: a rolling period or a specific year.
  // It lives in the URL (?period=24m, ?period=2025); the default is left out.
  const [{ period }, setFilters] = useUrlFilters({ period: "12m" }, { allowed: FILTER_RULES });
  // The months belong to the period they were fetched for; null (the skeleton)
  // while the ones for the selected period are on their way.
  const [loaded, setLoaded] = useState<{ period: string; months: CashflowMonth[] } | null>(null);
  const months = loaded?.period === period ? loaded.months : null;

  useEffect(() => {
    let cancelled = false;
    api<{ months: CashflowMonth[] }>(`/treasury/cashflow?${cashflowRange(period)}`)
      .then((r) => {
        if (!cancelled) setLoaded({ period, months: r.months });
      })
      .catch(console.error);
    return () => {
      cancelled = true;
    };
  }, [period]);

  const rows = months ?? [];
  const totalIn = rows.reduce((acc, m) => acc + Number(m.inflow), 0);
  const totalOut = rows.reduce((acc, m) => acc + Number(m.outflow), 0);

  return (
    <div>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Select value={period} onValueChange={(value) => setFilters({ period: value })}>
            <SelectTrigger className="h-9 w-40 bg-card" aria-label={t("period")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {rollingPeriods.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
              {periodYears().map((year) => (
                <SelectItem key={year} value={year}>
                  {year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <Card className="mb-4">
        <CardContent className="pt-4">
          {months === null ? (
            <Skeleton className="h-72 w-full" />
          ) : (
            <CashflowChart months={months} />
          )}
        </CardContent>
      </Card>

      <DataTable
        columns={columns}
        rows={rows}
        loading={months === null}
        emptyText={t("empty")}
        footer={
          months !== null && (
            <div className="flex flex-wrap justify-end gap-x-6 gap-y-1">
              <span>
                {t.rich("totalIn", {
                  amount: () => <Money value={totalIn} className="text-emerald-700" />,
                })}
              </span>
              <span>
                {t.rich("totalOut", {
                  amount: () => <Money value={totalOut} className="text-red-700" />,
                })}
              </span>
              <span>
                {t.rich("totalNet", { amount: () => <Money value={totalIn - totalOut} /> })}
              </span>
            </div>
          )
        }
      />
    </div>
  );
}
