"use client";

// Recurring invoices list (Holded-style): dense table with schedule info,
// automation chips, inline active/paused switch and a row action menu.

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MoreHorizontal, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useLoad } from "@/hooks/use-load";
import { api, post, qs, ApiError, type Paged } from "@/lib/api";
import { useFiltersChanged, useUrlFilters } from "@/lib/use-url-filters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { DataTable, type Column } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { FilterBar, SearchInput, SelectFilter } from "@/components/app/filter-bar";
import { LongText } from "@/components/app/long-text";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";
import { RunsDialog } from "./runs-dialog";
import { frequencyLabel, todayIso, type RecurringRow } from "./shared";

const PAGE_SIZE = 25;

const ACTIVE_OPTIONS = [
  { value: "true", labelKey: "recurring.activeOption" },
  { value: "false", labelKey: "recurring.pausedOption" },
] as const;

type RecurringFilters = { q: string; active: string };

// What the URL may carry for each filter; anything else falls back to the default.
const FILTER_RULES = {
  active: ACTIVE_OPTIONS.map((option) => option.value),
};

export default function RecurringInvoicesPage() {
  const router = useRouter();
  const t = useTranslations("invoices");
  const tc = useTranslations("common");
  const [data, setData] = useState<Paged<RecurringRow> | null>(null);
  const [offset, setOffset] = useState(0);
  // Filters live in the URL so a reload or a shared link restores the view.
  const [filters, setFilters] = useUrlFilters<RecurringFilters>(
    { q: "", active: "" },
    { allowed: FILTER_RULES },
  );
  // Any filter change, also from outside (back/forward, a link to this same
  // page), returns to the first page.
  useFiltersChanged(filters, () => setOffset(0));

  // Runs dialog mounts fresh per open so its internal state re-initializes
  // from the row passed in. Create/edit live on their own pages.
  const [runsRow, setRunsRow] = useState<RecurringRow | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const query = qs({ q: filters.q, active: filters.active });
      setData(await api<Paged<RecurringRow>>(`/recurring-invoices${query}`));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("recurring.loadError"));
    }
  }, [filters, t]);
  const { loading, reload: load } = useLoad(fetchData);

  function patchFilters(patch: Partial<RecurringFilters>) {
    setFilters(patch);
    setOffset(0);
  }

  // The endpoint returns the full filtered set; paginate client-side.
  const view = useMemo(() => {
    const items = data?.items ?? [];
    return { rows: items.slice(offset, offset + PAGE_SIZE), total: items.length };
  }, [data, offset]);

  async function toggleActive(row: RecurringRow) {
    const verb = row.active ? "pause" : "resume";
    // Optimistic flip so the switch responds instantly; revert on failure.
    const flip = (active: boolean) =>
      setData(
        (prev) =>
          prev && {
            ...prev,
            items: prev.items.map((r) => (r.id === row.id ? { ...r, active } : r)),
          },
      );
    flip(!row.active);
    try {
      await post(`/recurring-invoices/${row.id}/${verb}`);
      toast.success(row.active ? t("recurring.paused") : t("recurring.resumed"));
    } catch (err) {
      flip(row.active);
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    }
  }

  async function runNow(row: RecurringRow) {
    if (!window.confirm(t("recurring.runConfirm", { name: row.name }))) {
      return;
    }
    try {
      const result = await post<{ invoice_full_number?: string | null }>(
        `/recurring-invoices/${row.id}/run-now`,
      );
      toast.success(
        result?.invoice_full_number
          ? t("recurring.generatedNumber", { number: result.invoice_full_number })
          : t("recurring.generated"),
      );
      load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("recurring.runError"));
    }
  }

  const today = todayIso();

  // Narrow desktops keep name, amount, the active switch and the menu; client,
  // next run, frequency and automation step into the name's info tooltip (in
  // that order of importance) until there is room for them.
  const columns: Column<RecurringRow>[] = [
    {
      key: "name",
      label: tc("fields.name"),
      className: "font-medium",
      render: (row) => (
        <LongText text={row.name} className="max-w-44 lg:max-w-36 xl:max-w-48 2xl:max-w-64" />
      ),
    },
    {
      key: "contact_name",
      label: tc("fields.customer"),
      showFrom: "lg",
      render: (row) =>
        row.contact_name ? (
          <LongText text={row.contact_name} className="max-w-28 xl:max-w-32 2xl:max-w-56" />
        ) : (
          "—"
        ),
    },
    {
      key: "frequency",
      label: t("recurring.frequencyColumn"),
      className: "whitespace-nowrap",
      showFrom: "xl",
      render: (row) => frequencyLabel(t, row.frequency, row.interval),
    },
    {
      key: "next_run_date",
      label: t("recurring.nextRun"),
      className: "w-32 whitespace-nowrap",
      showFrom: "lg",
      render: (row) =>
        row.next_run_date <= today ? (
          <Badge variant="outline" className="border-red-200 bg-red-100 text-red-700 tabular-nums">
            {row.next_run_date}
          </Badge>
        ) : (
          <span className="tabular-nums">{row.next_run_date}</span>
        ),
    },
    {
      key: "next_amount",
      label: tc("fields.amount"),
      className: "w-28 text-right",
      render: (row) =>
        row.next_amount != null ? (
          <Money value={row.next_amount} currency={row.currency} />
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: "auto",
      label: t("recurring.autoColumn"),
      className: "w-32",
      showFrom: "2xl",
      render: (row) =>
        row.auto_issue || row.auto_send ? (
          <div className="flex gap-1">
            {row.auto_issue && (
              <Badge variant="outline" className="border-blue-200 bg-blue-100 text-blue-700">
                {t("recurring.issues")}
              </Badge>
            )}
            {row.auto_send && (
              <Badge variant="outline" className="border-violet-200 bg-violet-100 text-violet-700">
                {t("recurring.sends")}
              </Badge>
            )}
          </div>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: "active",
      label: tc("fields.status"),
      className: "w-28",
      render: (row) => (
        // Stop propagation so toggling doesn't open the row editor.
        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          <Switch
            size="sm"
            checked={row.active}
            onCheckedChange={() => toggleActive(row)}
            aria-label={row.active ? t("recurring.pause") : t("recurring.resume")}
          />
          <span className="text-xs text-muted-foreground">
            {row.active ? t("recurring.active") : t("recurring.inactive")}
          </span>
        </div>
      ),
    },
    {
      key: "menu",
      label: "",
      className: "w-10 text-right",
      render: (row) => (
        <RowMenu
          onEdit={() => router.push(`/invoices/recurring/${row.id}`)}
          onRunNow={() => runNow(row)}
          onHistory={() => setRunsRow(row)}
        />
      ),
    },
  ];

  const noFilters = filters.q === "" && filters.active === "";
  const showEmptyState = !loading && view.total === 0 && noFilters;

  return (
    <div>
      <PageHeader
        title={t("recurring.title")}
        actions={
          <Button asChild>
            <Link href="/invoices/recurring/new">
              <Plus className="size-4" />
              {t("recurring.new")}
            </Link>
          </Button>
        }
      />

      <FilterBar>
        <SearchInput
          value={filters.q}
          onChange={(q) => patchFilters({ q })}
          placeholder={t("recurring.searchPlaceholder")}
        />
        <SelectFilter
          value={filters.active}
          onChange={(active) => patchFilters({ active })}
          options={ACTIVE_OPTIONS.map(({ value, labelKey }) => ({ value, label: t(labelKey) }))}
          placeholder={tc("fields.status")}
          allLabel={t("recurring.allOption")}
        />
      </FilterBar>

      {showEmptyState ? (
        <EmptyState
          title={t("recurring.emptyTitle")}
          description={t("recurring.emptyDescription")}
          action={
            <Button asChild>
              <Link href="/invoices/recurring/new">
                <Plus className="size-4" />
                {t("recurring.new")}
              </Link>
            </Button>
          }
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={view.rows}
            loading={loading}
            rowHref={(row) => `/invoices/recurring/${row.id}`}
            emptyText={t("recurring.emptyFiltered")}
          />
          <Pagination total={view.total} limit={PAGE_SIZE} offset={offset} onChange={setOffset} />
        </>
      )}

      {runsRow && <RunsDialog recurring={runsRow} onClose={() => setRunsRow(null)} />}
    </div>
  );
}

function RowMenu({
  onEdit,
  onRunNow,
  onHistory,
}: {
  onEdit: () => void;
  onRunNow: () => void;
  onHistory: () => void;
}) {
  const t = useTranslations("invoices");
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
        <DropdownMenuItem onSelect={onEdit}>{tc("actions.edit")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={onRunNow}>{t("recurring.runNow")}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onHistory}>{t("recurring.viewHistory")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
