"use client";

// Global log of sent invoice emails: filter bar (recipient/number, date range,
// delivery status), dense table with status chips and open counts, pagination.

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useFormat } from "@/hooks/use-format";
import type { Format } from "@/lib/format";
import { useLoad } from "@/hooks/use-load";
import { api, qs, ApiError, type Paged } from "@/lib/api";
import { isIsoDate, useFiltersChanged, useUrlFilters } from "@/lib/use-url-filters";
import { DataTable, type Column } from "@/components/app/data-table";
import { LongText } from "@/components/app/long-text";
import {
  DateRangeFilter,
  FilterBar,
  SearchInput,
  SelectFilter,
  type Filters,
} from "@/components/app/filter-bar";
import { PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { StatusBadge } from "@/components/app/status-badge";

type EmailRow = {
  id: string;
  sent_at: string | null;
  invoice_id: string;
  full_number: string | null;
  to_addr: string;
  subject: string;
  status: "queued" | "sent" | "failed";
  open_count: number;
  opened_at: string | null;
  last_opened_at: string | null;
};

const PAGE_SIZE = 25;

const STATUS_OPTIONS = [
  { value: "sent", labelKey: "status.sent" },
  { value: "failed", labelKey: "status.failed" },
  { value: "queued", labelKey: "status.queued" },
];

// What the URL may carry for each filter; anything else falls back to the default.
const FILTER_RULES = {
  date_from: isIsoDate,
  date_to: isIsoDate,
  status: STATUS_OPTIONS.map((option) => option.value),
};

/** Localized date-time, or an em dash when absent. */
function fmtDateTime(format: Format, iso: string | null): string {
  return iso ? format.dateTime(iso) : "—";
}

/** Default filter period: the current year. */
function currentYearRange(): [string, string] {
  const year = new Date().getFullYear();
  return [`${year}-01-01`, `${year}-12-31`];
}

function EmailStatusBadge({ status }: { status: EmailRow["status"] }) {
  const t = useTranslations("communications.status");
  if (status === "sent") return <StatusBadge status="sent" label={t("sent")} />;
  if (status === "failed") return <StatusBadge status="overdue" label={t("failed")} />;
  return <StatusBadge status="draft" label={t("queued")} />;
}

export default function CommunicationsPage() {
  const t = useTranslations("communications");
  const tc = useTranslations("common");
  const format = useFormat();
  const [data, setData] = useState<Paged<EmailRow> | null>(null);
  const [offset, setOffset] = useState(0);
  // Filters live in the URL. The period defaults to the current year; picking
  // "Todo" leaves `?date_from=&date_to=` so that choice survives a reload.
  const [yearFrom, yearTo] = currentYearRange();
  const [filters, setFilters] = useUrlFilters<Filters>(
    { q: "", date_from: yearFrom, date_to: yearTo, status: "" },
    { allowed: FILTER_RULES },
  );
  // Any filter change, also from outside (back/forward, a link to this same
  // page), returns to the first page.
  useFiltersChanged(filters, () => setOffset(0));

  const fetchData = useCallback(async () => {
    try {
      const query = qs({
        q: filters.q,
        status: filters.status,
        date_from: filters.date_from,
        date_to: filters.date_to,
        limit: PAGE_SIZE,
        offset,
      });
      setData(await api<Paged<EmailRow>>(`/communications${query}`));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("loadFailed"));
    }
  }, [filters, offset, t]);
  const { loading } = useLoad(fetchData);

  function patchFilters(patch: Partial<Filters>) {
    setFilters(patch);
    setOffset(0);
  }

  // Invoice, recipient and status always show; send time and opens move into
  // the row's info tooltip on narrow screens (showFrom).
  const columns: Column<EmailRow>[] = [
    {
      key: "sent_at",
      label: t("columns.sentAt"),
      className: "w-44 whitespace-nowrap",
      showFrom: "lg",
      render: (row) => fmtDateTime(format, row.sent_at),
    },
    {
      key: "full_number",
      label: t("columns.invoice"),
      className: "w-32 font-medium",
      // The whole row already links to the invoice (rowHref), so render the
      // number as plain text — a nested <Link> would be invalid DOM on mobile.
      render: (row) =>
        row.full_number ? (
          <span className="hover:underline">{row.full_number}</span>
        ) : (
          <span className="font-normal text-muted-foreground">{tc("status.draft")}</span>
        ),
    },
    {
      key: "to_addr",
      label: t("columns.recipient"),
      render: (row) => (
        <LongText text={row.to_addr} className="max-w-60 lg:max-w-72 xl:max-w-80 2xl:max-w-96" />
      ),
    },
    {
      key: "status",
      label: tc("fields.status"),
      className: "w-28",
      render: (row) => <EmailStatusBadge status={row.status} />,
    },
    {
      key: "open_count",
      label: t("columns.opens"),
      className: "w-52",
      showFrom: "xl",
      // Plain text: the coloured counter is unreadable on the dark tooltip.
      tooltip: (row) =>
        row.open_count > 0
          ? t("opens", { count: row.open_count, date: fmtDateTime(format, row.last_opened_at) })
          : "—",
      render: (row) =>
        row.open_count > 0 ? (
          <span className="text-emerald-700">
            {t.rich("opensDetail", {
              count: row.open_count,
              date: fmtDateTime(format, row.last_opened_at),
              muted: (chunks) => <span className="text-muted-foreground">{chunks}</span>,
            })}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
  ];

  return (
    <div>
      <PageHeader title={t("title")} />

      <FilterBar>
        <SearchInput
          value={filters.q}
          onChange={(q) => patchFilters({ q })}
          placeholder={t("searchPlaceholder")}
        />
        <DateRangeFilter
          from={filters.date_from}
          to={filters.date_to}
          onChange={(date_from, date_to) => patchFilters({ date_from, date_to })}
        />
        <SelectFilter
          value={filters.status}
          onChange={(status) => patchFilters({ status })}
          options={STATUS_OPTIONS.map(({ value, labelKey }) => ({ value, label: t(labelKey) }))}
          placeholder={tc("fields.status")}
          allLabel={t("allStatuses")}
          className="w-44"
        />
      </FilterBar>

      <DataTable
        columns={columns}
        rows={data?.items ?? []}
        loading={loading}
        rowHref={(row) => `/invoices/${row.invoice_id}`}
        emptyText={t("empty")}
      />

      <Pagination
        total={data?.total ?? 0}
        limit={PAGE_SIZE}
        offset={offset}
        onChange={setOffset}
      />
    </div>
  );
}
