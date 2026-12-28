"use client";

// Cross-project profitability: which work is paying for itself. Mirrors the
// other /analytics reports — server-computed figures, totals row at the bottom.

import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { useFormat } from "@/hooks/use-format";
import { useLoad } from "@/hooks/use-load";
import { api, qs, ApiError } from "@/lib/api";
import { useUrlFilters } from "@/lib/use-url-filters";
import { DataTable, type Column } from "@/components/app/data-table";
import { FilterBar, SelectFilter } from "@/components/app/filter-bar";
import { LongText } from "@/components/app/long-text";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import type { ProjectStatus } from "../../projects/shared";

type Row = {
  project_id: string;
  name: string;
  code: string | null;
  contact_name: string | null;
  currency: string;
  status: string;
  revenue: { invoiced: string; draft_pending: string };
  costs: { labour: string; expenses: string; total: string };
  margin: string;
  margin_pct: string | null;
  hours: { logged: string };
};

type Overview = {
  items: Row[];
  totals: {
    invoiced: string;
    labour: string;
    expenses: string;
    cost: string;
    margin: string;
    margin_pct: string | null;
    hours: string;
  };
};

// What the URL may carry for each filter; anything else falls back to the default.
const STATUSES: ProjectStatus[] = ["active", "on_hold", "completed", "archived"];
const FILTER_RULES = { status: STATUSES };

export default function ProjectsAnalyticsPage() {
  const t = useTranslations("analytics.projects");
  const tc = useTranslations("common");
  const format = useFormat();
  const [data, setData] = useState<Overview | null>(null);
  // The status filter lives in the URL ("" = every project that is not archived).
  const [filters, setFilters] = useUrlFilters({ status: "" }, { allowed: FILTER_RULES });
  const status = filters.status;

  const fetchOverview = useCallback(
    () =>
      api<Overview>(`/projects/reports/overview${qs({ status })}`)
        .then(setData)
        .catch((err) =>
          toast.error(err instanceof ApiError ? err.message : t("loadError")),
        ),
    [status, t],
  );
  useLoad(fetchOverview);

  const formatHours = (value: string) => `${format.number(value, { maximumFractionDigits: 2 })} h`;
  // A null percentage means undefined (nothing invoiced), not zero.
  const formatPct = (value: string | null) =>
    value === null
      ? "—"
      : format.number(Number(value) / 100, {
          style: "percent",
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });

  // Narrow desktops keep the project and its margin; hours, invoiced and cost
  // join from lg and the client from xl. Until then they sit in the tooltip.
  const columns: Column<Row>[] = [
    {
      key: "name",
      label: t("project"),
      mobile: "title",
      render: (row) => (
        <span className="flex flex-wrap items-baseline gap-x-1 font-medium md:flex-nowrap">
          <LongText text={row.name} className="max-w-40 xl:max-w-56" />
          {row.code ? <span className="shrink-0 font-mono text-xs">({row.code})</span> : null}
        </span>
      ),
    },
    {
      key: "contact_name",
      label: tc("fields.customer"),
      showFrom: "xl",
      render: (row) => (
        <LongText text={row.contact_name ?? t("internal")} className="max-w-36 2xl:max-w-56" />
      ),
    },
    {
      key: "hours",
      label: t("hours"),
      className: "w-24 text-right",
      showFrom: "lg",
      render: (row) => <span className="tabular-nums">{formatHours(row.hours.logged)}</span>,
    },
    {
      key: "invoiced",
      label: t("invoiced"),
      className: "w-32 text-right",
      showFrom: "lg",
      render: (row) => (
        <span className="tabular-nums">{format.money(row.revenue.invoiced, row.currency)}</span>
      ),
    },
    {
      key: "cost",
      label: t("cost"),
      className: "w-32 text-right",
      showFrom: "lg",
      render: (row) => (
        <span className="tabular-nums">{format.money(row.costs.total, row.currency)}</span>
      ),
    },
    {
      key: "margin",
      label: t("margin"),
      className: "w-32 text-right",
      render: (row) => (
        <span
          className={`tabular-nums ${Number(row.margin) < 0 ? "text-destructive" : ""}`}
        >
          {format.money(row.margin, row.currency)}
        </span>
      ),
    },
    {
      key: "margin_pct",
      label: "%",
      className: "w-20 text-right",
      render: (row) => (
        <span className="tabular-nums text-muted-foreground">
          {formatPct(row.margin_pct)}
        </span>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={t("title")}
        description={t("description")}
        backHref="/analytics"
      />

      {data && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard title={t("invoiced")} value={format.money(data.totals.invoiced)} />
          <StatCard
            title={t("cost")}
            value={format.money(data.totals.cost)}
            hint={t("costHint", {
              labour: format.money(data.totals.labour),
              expenses: format.money(data.totals.expenses),
            })}
          />
          <StatCard
            title={t("margin")}
            value={format.money(data.totals.margin)}
            hint={formatPct(data.totals.margin_pct)}
          />
          <StatCard title={t("hours")} value={formatHours(data.totals.hours)} />
        </div>
      )}

      <FilterBar>
        <SelectFilter
          value={status}
          onChange={(next) => setFilters({ status: next })}
          options={STATUSES.map((value) => ({ value, label: t(`status.${value}`) }))}
          placeholder={tc("fields.status")}
          allLabel={t("activeFilter")}
        />
      </FilterBar>

      <DataTable
        columns={columns}
        rows={data?.items ?? []}
        loading={data === null}
        rowHref={(row) => `/projects/${row.project_id}/rentabilidad`}
        emptyText={t("empty")}
        footer={
          data && data.items.length > 0 ? (
            <span className="text-muted-foreground">
              {t.rich("footer", {
                count: data.items.length,
                margin: format.money(data.totals.margin),
                b: (chunks) => <strong className="tabular-nums">{chunks}</strong>,
              })}
            </span>
          ) : undefined
        }
      />
    </div>
  );
}
