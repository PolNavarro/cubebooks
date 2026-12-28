"use client";

// Payments ledger ("Pagos y cobros"): every bank movement, reconciled or not.
// A reconciled movement shows one row per document it settles (with the amount
// applied); a movement without links shows its own amount and bank concept.
// Filterable by date range, direction and reconciliation state.

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { api, qs, type Paged } from "@/lib/api";
import { useFormat } from "@/hooks/use-format";
import type { Format } from "@/lib/format";
import { isIsoDate, useFiltersChanged, useUrlFilters } from "@/lib/use-url-filters";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column } from "@/components/app/data-table";
import { DateRangeFilter, FilterBar, SelectFilter } from "@/components/app/filter-bar";
import { LongText } from "@/components/app/long-text";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { Pagination } from "@/components/app/pagination";

type PaymentStatus = "matched" | "suggested" | "unmatched" | "excluded";

type Payment = {
  id: string;
  transaction_id: string;
  date: string;
  amount: string;
  currency: string;
  direction: "in" | "out";
  status: PaymentStatus;
  // The link fields are null on movements that have no reconciliation link.
  target_type: string | null;
  target_label: string | null;
  counterparty: string | null;
  description: string | null;
  account_name: string | null;
  matched_by: string | null;
  explanation: string | null;
};

const LIMIT = 50;

const DIRECTIONS = ["in", "out"] as const;

const STATUS_CLASS: Record<PaymentStatus, string> = {
  matched: "border-emerald-200 bg-emerald-100 text-emerald-700",
  suggested: "border-amber-200 bg-amber-100 text-amber-700",
  unmatched: "border-zinc-200 bg-zinc-100 text-zinc-700",
  excluded: "border-dashed border-zinc-300 bg-transparent text-muted-foreground",
};

const STATUSES = Object.keys(STATUS_CLASS) as PaymentStatus[];

// What the URL may carry for each filter; anything else falls back to the default.
const FILTER_RULES = {
  date_from: isIsoDate,
  date_to: isIsoDate,
  direction: DIRECTIONS,
  status: STATUSES,
};

// Non-document targets come back as raw tokens (see treasury.resolve_label).
const TARGETS = ["transfer", "writeoff", "bank_fee", "fx_difference", "discount", "rounding"];

const MATCHERS = ["rule", "engine", "ai", "manual", "migration"];

type Translator = ReturnType<typeof useTranslations<"treasury.payments">>;

/** Text of a raw token; a document number passes through unchanged. */
function targetText(t: Translator, label: string): string {
  return TARGETS.includes(label) ? t(`targets.${label}`) : label;
}

function matcherText(t: Translator, matcher: string): string {
  return MATCHERS.includes(matcher) ? t(`matchedBy.${matcher}`) : matcher;
}

/** YYYY-MM-DD as "5 nov" (plus the year when it is not the current one). */
function shortDate(format: Format, iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return format.date(iso, {
    day: "numeric",
    month: "short",
    ...(year === new Date().getFullYear() ? {} : { year: "2-digit" }),
  });
}

const DASH = <span className="text-muted-foreground">—</span>;

// Width budget (the content area is the viewport minus sidebar and padding):
// date, amount, state and document always fit; the rest step in as the screen
// grows and are listed in the row's info tooltip until then. The amount carries
// its sign and colour, so the direction is readable while its column is hidden.
// The phone card drops for good what the amount or the status already say
// (direction, who matched it, why).
function buildColumns(
  t: Translator,
  tc: ReturnType<typeof useTranslations<"common">>,
): Column<Payment>[] {
  return [
    { key: "date", label: tc("fields.date"), className: "whitespace-nowrap" },
    {
      key: "direction",
      label: t("direction"),
      showFrom: "xl",
      mobile: "hide",
      render: (row) =>
        row.direction === "in" ? (
          <Badge variant="outline" className="border-emerald-200 bg-emerald-100 text-emerald-700">
            {t("receipt")}
          </Badge>
        ) : (
          <Badge variant="outline" className="border-red-200 bg-red-100 text-red-700">
            {t("payment")}
          </Badge>
        ),
      // Plain text: the badges are styled for a light background.
      tooltip: (row) => (row.direction === "in" ? t("receipt") : t("payment")),
    },
    {
      key: "amount",
      label: tc("fields.amount"),
      className: "text-right",
      render: (row) =>
        row.direction === "in" ? (
          <Money value={row.amount} currency={row.currency} className="text-emerald-700" />
        ) : (
          // The API reports the amount unsigned; Money paints negatives red.
          // A zero movement stays 0: -0 would print as "-0,00 €".
          <Money value={-Number(row.amount) || 0} currency={row.currency} />
        ),
    },
    {
      key: "status",
      label: t("status"),
      render: (row) => (
        <Badge variant="outline" className={STATUS_CLASS[row.status]}>
          {STATUSES.includes(row.status) ? t(`statuses.${row.status}`) : row.status}
        </Badge>
      ),
    },
    {
      // The document when the movement is reconciled against one; otherwise the
      // bank concept, which is what identifies a movement nobody has matched yet.
      key: "target_label",
      label: t("columns.documentOrConcept"),
      mobile: "title",
      // The one elastic column: it takes whatever width the others leave, so a
      // long concept is only clipped when the screen really has no room for it.
      // (w-full claims the slack; max-w-0 keeps the text from widening the table;
      // truncate is for the header, which is wider than the column at 768 px.)
      className: "w-full max-w-0 truncate",
      render: (row) => {
        if (row.target_label) {
          return (
            <span className="font-medium">
              <LongText
                text={targetText(t, row.target_label)}
                className="max-w-none"
              />
            </span>
          );
        }
        if (row.description) {
          return (
            <span className="text-muted-foreground">
              <LongText text={row.description} className="max-w-none" />
            </span>
          );
        }
        return DASH;
      },
    },
    {
      key: "counterparty",
      label: t("columns.counterparty"),
      showFrom: "lg",
      render: (row) =>
        row.counterparty ? (
          <LongText text={row.counterparty} className="max-w-36 xl:max-w-40" />
        ) : (
          DASH
        ),
    },
    {
      key: "account_name",
      label: tc("fields.account"),
      showFrom: "xl",
      render: (row) =>
        row.account_name ? <LongText text={row.account_name} className="max-w-28" /> : DASH,
    },
    {
      key: "matched_by",
      label: t("columns.origin"),
      showFrom: "2xl",
      mobile: "hide",
      render: (row) =>
        row.matched_by ? (
          <Badge variant="outline" className="border-zinc-200 bg-zinc-100 text-zinc-700">
            {matcherText(t, row.matched_by)}
          </Badge>
        ) : (
          DASH
        ),
      tooltip: (row) =>
        row.matched_by ? matcherText(t, row.matched_by) : "—",
    },
    {
      // Why the link exists; for a reconciled row the bank concept goes here too,
      // since its main cell is taken by the document.
      key: "explanation",
      label: t("columns.detail"),
      showFrom: "2xl",
      mobile: "hide",
      render: (row) => {
        const detail = [row.explanation, row.target_label ? row.description : null]
          .filter(Boolean)
          .join(" · ");
        return detail ? (
          <span className="text-muted-foreground">
            <LongText text={detail} className="max-w-40" />
          </span>
        ) : (
          DASH
        );
      },
    },
  ];
}

export default function PaymentsPage() {
  const t = useTranslations("treasury.payments");
  const tc = useTranslations("common");
  const format = useFormat();
  const columns = useMemo(() => buildColumns(t, tc), [t, tc]);
  const [items, setItems] = useState<Payment[]>([]);
  const [total, setTotal] = useState(0);
  // Filters live in the URL; the page offset does not.
  const [filters, setFilters] = useUrlFilters(
    { date_from: "", date_to: "", direction: "", status: "" },
    { allowed: FILTER_RULES },
  );
  const [offset, setOffset] = useState(0);
  // Any filter change, also from outside (back/forward, a link to this same
  // page), returns to the first page.
  useFiltersChanged(filters, () => setOffset(0));

  // Every filter change goes back to the first page.
  function patchFilters(patch: Partial<typeof filters>) {
    setFilters(patch);
    setOffset(0);
  }

  // With a single bank account the "Cuenta" line of the phone card repeats the
  // same name on every movement: it only shows when there are several.
  const [accountCount, setAccountCount] = useState<number | null>(null);
  useEffect(() => {
    api<unknown[]>("/banking/accounts")
      .then((accounts) => setAccountCount(accounts.length))
      .catch(console.error);
  }, []);
  const showAccount = accountCount !== null && accountCount > 1;

  // Phone card: two tight lines (three for a reconciled movement) instead of
  // one "label / value" pair per column, which took a quarter of the screen.
  const paymentCard = (row: Payment) => {
    const document = row.target_label ? targetText(t, row.target_label) : null;
    const heading = row.counterparty || row.description || document || t("noConcept");
    // The concept goes on the second line only when the first one is the counterparty.
    const concept = row.counterparty ? row.description : null;
    return (
      <div className="space-y-1">
        <div className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate font-medium">{heading}</span>
          <span className="shrink-0 font-semibold">
            {row.direction === "in" ? (
              <Money value={row.amount} currency={row.currency} className="text-emerald-700" />
            ) : (
              <Money value={-Number(row.amount) || 0} currency={row.currency} />
            )}
          </span>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="shrink-0">{shortDate(format, row.date)}</span>
          {concept && <span className="line-clamp-1 min-w-0 break-all">{concept}</span>}
          {showAccount && row.account_name && (
            <span className="ml-auto max-w-[30%] shrink-0 truncate">{row.account_name}</span>
          )}
        </div>
        {/* "Sin conciliar" is the normal state of a pending movement: only the
            others earn a line, with the document they were matched to. */}
        {row.status !== "unmatched" && (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="min-w-0 truncate">{document ?? ""}</span>
            <Badge variant="outline" className={cn("shrink-0", STATUS_CLASS[row.status])}>
              {STATUSES.includes(row.status) ? t(`statuses.${row.status}`) : row.status}
            </Badge>
          </div>
        )}
      </div>
    );
  };

  // The query that has finished loading; anything else on screen is stale.
  const [settled, setSettled] = useState<string | null>(null);

  const query = qs({
    ...filters,
    limit: LIMIT,
    offset,
  });
  const loading = settled !== query;

  useEffect(() => {
    let cancelled = false;
    api<Paged<Payment>>(`/treasury/payments${query}`)
      .then((r) => {
        if (cancelled) return;
        setItems(r.items);
        setTotal(r.total);
      })
      .catch(console.error)
      .finally(() => {
        if (!cancelled) setSettled(query);
      });
    return () => {
      cancelled = true;
    };
  }, [query]);

  return (
    <div>
      <PageHeader
        title={t("title")}
        description={t("description")}
      />

      <FilterBar>
        <DateRangeFilter
          from={filters.date_from}
          to={filters.date_to}
          onChange={(from, to) => patchFilters({ date_from: from, date_to: to })}
        />
        <SelectFilter
          value={filters.direction}
          onChange={(v) => patchFilters({ direction: v })}
          options={DIRECTIONS.map((value) => ({
            value,
            label: value === "in" ? t("receipts") : t("payments"),
          }))}
          allLabel={t("allDirections")}
          placeholder={t("direction")}
        />
        <SelectFilter
          value={filters.status}
          onChange={(v) => patchFilters({ status: v })}
          options={STATUSES.map((value) => ({ value, label: t(`statuses.${value}`) }))}
          allLabel={t("allStatuses")}
          placeholder={t("status")}
          className="w-44"
        />
      </FilterBar>

      <DataTable
        columns={columns}
        rows={items}
        mobileCard={paymentCard}
        loading={loading}
        emptyText={t("empty")}
      />
      <Pagination total={total} limit={LIMIT} offset={offset} onChange={setOffset} />
    </div>
  );
}
