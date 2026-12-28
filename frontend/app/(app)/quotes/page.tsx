"use client";

// Quotes list (Holded-style): filter bar, dense table with status chips and a
// row menu covering the full quote lifecycle, totals footer, pagination.

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoreHorizontal, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useLoad } from "@/hooks/use-load";
import { api, post, qs, ApiError, type Paged } from "@/lib/api";
import { isIsoDate, useFiltersChanged, useUrlFilters } from "@/lib/use-url-filters";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DataTable, type Column } from "@/components/app/data-table";
import {
  DateRangeFilter,
  FilterBar,
  SearchInput,
  SelectFilter,
  type Filters,
} from "@/components/app/filter-bar";
import { PdfDialog, type PdfTarget } from "@/components/app/pdf-dialog";
import { LongText } from "@/components/app/long-text";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { canConvert, canDecide, canSend, QUOTE_STATUS, QuoteStatusBadge } from "./shared";

type QuoteRow = {
  id: string;
  contact_id: string;
  full_number: string | null;
  issue_date: string | null;
  due_date: string | null;
  currency: string;
  subtotal: string;
  tax_total: string;
  total: string;
  status: string;
  contact_name: string | null;
};

type RowVerb = "send" | "accept" | "reject";

const PAGE_SIZE = 25;

const VERB_TOAST: Record<RowVerb, string> = {
  send: "actions.sent",
  accept: "actions.accepted",
  reject: "actions.rejected",
};

// What the URL may carry for each filter; anything else falls back to the default.
const FILTER_RULES = {
  date_from: isIsoDate,
  date_to: isIsoDate,
  status: Object.keys(QUOTE_STATUS),
};

/** Default filter period: the current year. */
function currentYearRange(): [string, string] {
  const year = new Date().getFullYear();
  return [`${year}-01-01`, `${year}-12-31`];
}

export default function QuotesPage() {
  const router = useRouter();
  const t = useTranslations("quotes");
  const tc = useTranslations("common");
  const [data, setData] = useState<Paged<QuoteRow> | null>(null);
  const [offset, setOffset] = useState(0);
  const [pdf, setPdf] = useState<PdfTarget>(null);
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
      setData(await api<Paged<QuoteRow>>(`/quotes${query}`));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("list.loadError"));
    }
  }, [filters, offset, t]);
  const { loading, reload: load } = useLoad(fetchData);

  function patchFilters(patch: Partial<Filters>) {
    setFilters(patch);
    setOffset(0);
  }

  async function rowAction(row: QuoteRow, verb: RowVerb) {
    try {
      // Empty send body = backend falls back to the contact's email.
      await post(`/quotes/${row.id}/${verb}`, verb === "send" ? {} : undefined);
      toast.success(t(VERB_TOAST[verb]));
      load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    }
  }

  async function convert(row: QuoteRow) {
    try {
      const invoice = await post<{ id: string }>(`/quotes/${row.id}/convert`);
      toast.success(t("list.invoiceCreated"));
      router.push(`/invoices/${invoice.id}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("actions.convertError"));
    }
  }

  // Narrow desktops keep number, client, total, status and menu; the date
  // steps into the number's info tooltip until there is room.
  const columns: Column<QuoteRow>[] = [
    {
      key: "issue_date",
      label: tc("fields.date"),
      className: "w-30 whitespace-nowrap",
      showFrom: "lg",
      render: (row) => row.issue_date ?? "—",
    },
    {
      key: "full_number",
      label: tc("fields.number"),
      className: "font-medium",
      mobile: "title",
      render: (row) =>
        row.full_number ?? <span className="font-normal text-muted-foreground">{tc("status.draft")}</span>,
    },
    {
      key: "contact_name",
      label: tc("fields.customer"),
      render: (row, { mobile }) =>
        !row.contact_name ? (
          "—"
        ) : mobile ? (
          // The card is already a link to the document: no link inside a link.
          row.contact_name
        ) : (
          <Link
            href={`/contacts/${row.contact_id}`}
            className="hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            <LongText text={row.contact_name} className="max-w-18 lg:max-w-48 xl:max-w-96" />
          </Link>
        ),
    },
    {
      key: "total",
      label: tc("fields.total"),
      className: "w-28 text-right",
      render: (row) => <Money value={row.total} currency={row.currency} />,
    },
    {
      key: "status",
      label: tc("fields.status"),
      className: "w-28",
      render: (row) => <QuoteStatusBadge status={row.status} />,
    },
    {
      key: "menu",
      label: "",
      className: "w-10 text-right",
      render: (row) => (
        <RowMenu
          row={row}
          onAction={rowAction}
          onConvert={convert}
          onPdf={(r) =>
            setPdf({
              url: `/api/quotes/${r.id}/pdf`,
              title: r.full_number ?? t("list.documentTitle"),
            })
          }
        />
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={t("list.title")}
        actions={
          <Button asChild>
            <Link href="/quotes/new">
              <Plus className="size-4" />
              {t("list.new")}
            </Link>
          </Button>
        }
      />

      <FilterBar>
        <SearchInput
          value={filters.q}
          onChange={(q) => patchFilters({ q })}
          placeholder={t("list.searchPlaceholder")}
        />
        <DateRangeFilter
          from={filters.date_from}
          to={filters.date_to}
          onChange={(date_from, date_to) => patchFilters({ date_from, date_to })}
        />
        <SelectFilter
          value={filters.status}
          onChange={(status) => patchFilters({ status })}
          options={Object.keys(QUOTE_STATUS).map((value) => ({
            value,
            label: t(`status.${value}`),
          }))}
          placeholder={tc("fields.status")}
          allLabel={t("list.allStatuses")}
          className="w-44"
        />
      </FilterBar>

      <DataTable
        columns={columns}
        rows={data?.items ?? []}
        loading={loading}
        rowHref={(row) => `/quotes/${row.id}`}
        emptyText={t("list.empty")}
        footer={
          <div className="flex items-center justify-end gap-6">
            <span className="text-muted-foreground">
              {t("list.subtotalLabel")}{" "}
              <Money value={data?.sum_subtotal ?? 0} className="text-foreground" />
            </span>
            <span className="text-muted-foreground">
              {t("list.totalLabel")} <Money value={data?.sum_total ?? 0} className="text-foreground" />
            </span>
          </div>
        }
      />

      <Pagination total={data?.total ?? 0} limit={PAGE_SIZE} offset={offset} onChange={setOffset} />
      <PdfDialog target={pdf} onClose={() => setPdf(null)} />
    </div>
  );
}

function RowMenu({
  row,
  onAction,
  onConvert,
  onPdf,
}: {
  row: QuoteRow;
  onAction: (row: QuoteRow, verb: RowVerb) => void;
  onConvert: (row: QuoteRow) => void;
  onPdf: (row: QuoteRow) => void;
}) {
  const router = useRouter();
  const t = useTranslations("quotes");
  const tc = useTranslations("common");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={tc("fields.actions")}
          onClick={(e) => e.stopPropagation()}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      {/* Radix portals still bubble React events to the row's onClick (which
          navigates), so stop them here or every menu action also opens the row. */}
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem onSelect={() => router.push(`/quotes/${row.id}`)}>{tc("actions.view")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onPdf(row)}>
          PDF
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!canSend(row.status)} onSelect={() => onAction(row, "send")}>
          {tc("actions.send")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!canDecide(row.status)} onSelect={() => onAction(row, "accept")}>
          {tc("actions.accept")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!canDecide(row.status)} onSelect={() => onAction(row, "reject")}>
          {t("actions.reject")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!canConvert(row.status)} onSelect={() => onConvert(row)}>
          {t("actions.convert")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
