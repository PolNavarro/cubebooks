"use client";

// Contact detail: full-page replacement for the old list drawer. Left column
// shows every stored contact field; the main area shows the billing summary
// (GET /contacts/{id}/summary) as stat cards plus the latest invoices and
// purchases for the contact.

import { use, useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useFormat } from "@/hooks/use-format";
import { ArrowLeft, ArrowRight, FilePlus, Pencil } from "lucide-react";
import { api, qs, type Paged } from "@/lib/api";
import type { Format } from "@/lib/format";
import { countryName, findByCode, findByDial } from "@/lib/countries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable, type Column } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { Flag } from "@/components/app/flag";
import { LongText } from "@/components/app/long-text";
import { Money } from "@/components/app/money";
import { StatCard } from "@/components/app/stat-card";
import { StatusBadge } from "@/components/app/status-badge";
import { ContactDialog, categoryLabel, type Contact } from "../contact-dialog";

// --- Types -------------------------------------------------------------------

type SummaryBlock = {
  total: string | number;
  count: number;
  average: string | number;
  pending: string | number;
};

type ContactSummary = {
  sales: SummaryBlock;
  purchases: SummaryBlock;
};

type InvoiceRow = {
  id: string;
  full_number: string | null;
  issue_date: string | null;
  currency: string;
  total: string;
  status: string;
  effective_status: string;
};

type ExpenseRow = {
  id: string;
  internal_number: string | null;
  supplier_invoice_number: string | null;
  issue_date: string | null;
  due_date: string | null;
  currency: string;
  total: string;
  status: string;
};

type Category = { id: string; name: string; account_code?: string | null };

const LIST_LIMIT = 10;

/** Width cap of a document number in the lists: tightest at lg, beside the contact card. */
const NUMBER_WIDTH = "max-w-56 lg:max-w-36 xl:max-w-72";

/** Expense statuses worded differently from the invoice ones in common.status. */
const EXPENSE_STATUSES = new Set(["pending", "paid", "overdue"]);

// --- Helpers -------------------------------------------------------------------

/** Render ISO date (YYYY-MM-DD) as DD/MM/YYYY without timezone surprises. */
function formatDate(format: Format, iso: string | null): string {
  if (!iso) return "—";
  return format.date(iso, { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** Format a date as YYYY-MM-DD in local time. */
function todayIso(): string {
  const d = new Date();
  const month = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}

/** Derive the display status: pending past its due date renders as overdue. */
function expenseStatus(row: ExpenseRow): string {
  if (row.status === "pending" && row.due_date && row.due_date < todayIso()) {
    return "overdue";
  }
  return row.status;
}

/** Up to two uppercase initials for the header avatar. */
function initials(name: string): string {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join("");
  return letters || "?";
}

// --- Small presentational pieces -------------------------------------------------

/** Label/value line inside the contact data card. */
function InfoRow({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <div className="flex gap-3 text-sm">
      <dt className="w-28 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1 break-words">
        {children ?? <span className="text-muted-foreground/60">—</span>}
      </dd>
    </div>
  );
}

/** Phone value with the flag of the country detected from its dial prefix. */
function PhoneLine({ phone }: { phone: string }) {
  const country = findByDial(phone);
  return (
    <span className="flex items-center gap-1.5">
      {country && <Flag code={country.code} />}
      {phone}
    </span>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
      {children}
    </h2>
  );
}

/** Section header row: title on the left, "View all" link on the right. */
function ListHeader({ title, href }: { title: string; href: string }) {
  const t = useTranslations("contacts.detail");
  return (
    <div className="mb-2 flex items-center justify-between">
      <SectionTitle>{title}</SectionTitle>
      <Button asChild variant="ghost" size="sm" className="text-muted-foreground">
        <Link href={href}>
          {t("viewAll")}
          <ArrowRight className="size-4" />
        </Link>
      </Button>
    </div>
  );
}

function StatsRow({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 xl:grid-cols-4 [&>*]:min-w-0">{children}</div>;
}

function StatsSkeleton() {
  return (
    <StatsRow>
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} className="h-[86px] rounded-xl" />
      ))}
    </StatsRow>
  );
}

// --- Page ----------------------------------------------------------------------

export default function ContactDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const t = useTranslations("contacts");
  const tc = useTranslations("common");
  const format = useFormat();
  const { id } = use(params);
  const [contact, setContact] = useState<Contact | null>(null);
  const [missing, setMissing] = useState(false);
  const [summary, setSummary] = useState<ContactSummary | null>(null);
  const [invoices, setInvoices] = useState<Paged<InvoiceRow> | null>(null);
  const [expenses, setExpenses] = useState<Paged<ExpenseRow> | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [editOpen, setEditOpen] = useState(false);

  const loadContact = useCallback(() => {
    api<Contact>(`/contacts/${id}`)
      .then(setContact)
      .catch(() => setMissing(true));
  }, [id]);

  useEffect(loadContact, [loadContact]);

  useEffect(() => {
    api<ContactSummary>(`/contacts/${id}/summary`).then(setSummary).catch(console.error);
    api<Paged<InvoiceRow>>(`/invoices${qs({ contact_id: id, limit: LIST_LIMIT })}`)
      .then(setInvoices)
      .catch(console.error);
    api<Paged<ExpenseRow>>(`/expenses${qs({ contact_id: id, limit: LIST_LIMIT })}`)
      .then(setExpenses)
      .catch(console.error);
  }, [id]);

  // Resolve the default accounting account name (shown as the ledger account).
  useEffect(() => {
    if (!contact?.default_category_id) return;
    api<Category[]>("/catalog/categories").then(setCategories).catch(console.error);
  }, [contact?.default_category_id]);

  if (missing) {
    return (
      <EmptyState
        title={t("detail.notFound")}
        description={t("detail.notFoundBody")}
        action={
          <Button asChild variant="outline">
            <Link href="/contacts">{t("detail.backToList")}</Link>
          </Button>
        }
      />
    );
  }

  if (!contact) {
    return (
      <div>
        <div className="mb-4 flex items-center gap-3">
          <Skeleton className="size-10 rounded-full" />
          <Skeleton className="h-6 w-56" />
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <Skeleton className="h-96 rounded-xl" />
          <StatsSkeleton />
        </div>
      </div>
    );
  }

  const isCustomer = contact.kind === "customer" || contact.kind === "both";
  const isSupplier = contact.kind === "supplier" || contact.kind === "both";

  const category =
    categories.find((c) => c.id === contact.default_category_id) ?? null;

  // Address as stacked lines: street / postal code + city / province, country.
  // The country line shows the localized name (fallback: the stored code) with
  // its flag prepended.
  const addressLines = [
    contact.address,
    [contact.postal_code, contact.city].filter(Boolean).join(" "),
  ].filter(Boolean) as string[];
  const country = contact.country ? findByCode(contact.country) : undefined;
  const countryLabel = country ? countryName(country, format.locale) : (contact.country ?? "");
  const countryLine = [contact.province, countryLabel].filter(Boolean).join(", ");

  const websiteHref = contact.website
    ? /^https?:\/\//.test(contact.website)
      ? contact.website
      : `https://${contact.website}`
    : null;

  // Sections are shown by contact kind, but never hidden when there is real
  // activity (e.g. a customer with recorded purchases).
  const showSales = isCustomer || (summary !== null && summary.sales.count > 0);
  const showPurchases = isSupplier || (summary !== null && summary.purchases.count > 0);

  const paid = (block: SummaryBlock) => Number(block.total) - Number(block.pending);

  // Both lists share the main column with the contact card from lg, which
  // leaves them narrower at lg than at md: the date waits for xl (it shows in
  // the number's info tooltip until then) and long document numbers, such as
  // Stripe invoice IDs, are clipped to one line.
  const invoiceColumns: Column<InvoiceRow>[] = [
    {
      key: "issue_date",
      label: tc("fields.date"),
      className: "w-28 whitespace-nowrap",
      showFrom: "xl",
      render: (row) => formatDate(format, row.issue_date),
    },
    {
      key: "full_number",
      label: tc("fields.number"),
      className: "font-medium",
      render: (row) =>
        row.full_number ? (
          <LongText text={row.full_number} className={NUMBER_WIDTH} />
        ) : (
          <span className="font-normal text-muted-foreground">{t("detail.draft")}</span>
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
      render: (row) => <StatusBadge status={row.effective_status} />,
    },
  ];

  const expenseColumns: Column<ExpenseRow>[] = [
    {
      key: "issue_date",
      label: tc("fields.date"),
      className: "w-28 whitespace-nowrap",
      showFrom: "xl",
      render: (row) => formatDate(format, row.issue_date),
    },
    {
      key: "number",
      label: tc("fields.number"),
      className: "font-medium",
      render: (row) => {
        const number = row.supplier_invoice_number ?? row.internal_number;
        return number ? <LongText text={number} className={NUMBER_WIDTH} /> : "—";
      },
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
      render: (row) => {
        const status = expenseStatus(row);
        const label = EXPENSE_STATUSES.has(status)
          ? t(`detail.expenseStatus.${status}`)
          : undefined;
        return <StatusBadge status={status} label={label} />;
      },
    },
  ];

  return (
    <div>
      {/* Header: back link + avatar + name + kind badge + actions */}
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-2">
          <Link
            href="/contacts"
            aria-label={tc("actions.back")}
            className="mt-2 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
            {initials(contact.legal_name)}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight">{contact.legal_name}</h1>
              <Badge variant="outline">{t(`kind.${contact.kind}`)}</Badge>
              {contact.archived_at && <Badge variant="secondary">{t("detail.archived")}</Badge>}
            </div>
            {contact.trade_name && (
              <p className="mt-0.5 text-sm text-muted-foreground">{contact.trade_name}</p>
            )}
          </div>
        </div>
        <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto">
          <Button variant="outline" onClick={() => setEditOpen(true)}>
            <Pencil className="size-4" />
            {tc("actions.edit")}
          </Button>
          {isCustomer && (
            <Button asChild>
              <Link href={`/invoices/new?contact=${contact.id}`}>
                <FilePlus className="size-4" />
                {t("detail.newInvoice")}
              </Link>
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
        {/* Left column: every stored contact field */}
        <Card>
          <CardHeader>
            <CardTitle>{t("detail.data")}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="space-y-2.5">
              {/* i18n-ignore */}
              <InfoRow label="NRT / NIF">{contact.tax_id ?? undefined}</InfoRow>
              {contact.vat_number && (
                <InfoRow label={t("detail.vat")}>{contact.vat_number}</InfoRow>
              )}
              <InfoRow label={tc("fields.email")}>
                {contact.email ? (
                  <a href={`mailto:${contact.email}`} className="hover:underline">
                    {contact.email}
                  </a>
                ) : undefined}
              </InfoRow>
              <InfoRow label={tc("fields.phone")}>
                {contact.phone ? <PhoneLine phone={contact.phone} /> : undefined}
              </InfoRow>
              <InfoRow label={t("form.mobile")}>
                {contact.mobile ? <PhoneLine phone={contact.mobile} /> : undefined}
              </InfoRow>
              <InfoRow label={tc("fields.address")}>
                {addressLines.length > 0 || countryLine ? (
                  <span className="block">
                    {addressLines.map((line) => (
                      <span key={line} className="block">
                        {line}
                      </span>
                    ))}
                    {countryLine && (
                      <span className="flex items-center gap-1.5">
                        <Flag code={contact.country} />
                        {countryLine}
                      </span>
                    )}
                  </span>
                ) : undefined}
              </InfoRow>
              <InfoRow label={t("detail.web")}>
                {websiteHref ? (
                  <a
                    href={websiteHref}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary hover:underline"
                  >
                    {contact.website}
                  </a>
                ) : undefined}
              </InfoRow>
              <InfoRow label="IBAN">
                {contact.iban ? (
                  <span className="tabular-nums">{contact.iban}</span>
                ) : undefined}
              </InfoRow>
              <InfoRow label={t("form.paymentMethod")}>{contact.payment_method ?? undefined}</InfoRow>
              <InfoRow label={t("paymentTerms")}>
                {t("terms", { days: contact.payment_terms_days })}
              </InfoRow>
              <InfoRow label={t("form.tags")}>
                {contact.tags && contact.tags.length > 0 ? (
                  <span className="flex flex-wrap gap-1">
                    {contact.tags.map((tag) => (
                      <Badge key={tag} variant="secondary" className="text-[10px]">
                        {tag}
                      </Badge>
                    ))}
                  </span>
                ) : undefined}
              </InfoRow>
              {category && (
                <InfoRow label={t("detail.ledgerAccount")}>{categoryLabel(category)}</InfoRow>
              )}
            </dl>
          </CardContent>
        </Card>

        {/* Main area: billing summary + latest documents */}
        <div className="space-y-6">
          {showSales && (
            <section className="space-y-2">
              <SectionTitle>{t("detail.sales")}</SectionTitle>
              {summary ? (
                <StatsRow>
                  <StatCard
                    title={t("detail.totalInvoiced")}
                    value={<Money value={summary.sales.total} currency={contact.currency} />}
                    hint={t("detail.average", {
                      amount: format.money(summary.sales.average, contact.currency),
                    })}
                  />
                  <StatCard
                    title={t("detail.collected")}
                    value={<Money value={paid(summary.sales)} currency={contact.currency} />}
                  />
                  <StatCard
                    title={t("detail.receivable")}
                    value={<Money value={summary.sales.pending} currency={contact.currency} />}
                  />
                  <StatCard title={t("detail.invoices")} value={summary.sales.count} />
                </StatsRow>
              ) : (
                <StatsSkeleton />
              )}
            </section>
          )}

          {showPurchases && (
            <section className="space-y-2">
              <SectionTitle>{t("detail.purchases")}</SectionTitle>
              {summary ? (
                <StatsRow>
                  <StatCard
                    title={t("detail.totalPurchased")}
                    value={<Money value={summary.purchases.total} currency={contact.currency} />}
                    hint={t("detail.average", {
                      amount: format.money(summary.purchases.average, contact.currency),
                    })}
                  />
                  <StatCard
                    title={t("detail.paid")}
                    value={<Money value={paid(summary.purchases)} currency={contact.currency} />}
                  />
                  <StatCard
                    title={t("detail.payable")}
                    value={<Money value={summary.purchases.pending} currency={contact.currency} />}
                  />
                  <StatCard title={t("detail.purchases")} value={summary.purchases.count} />
                </StatsRow>
              ) : (
                <StatsSkeleton />
              )}
            </section>
          )}

          {showSales && (
            <section>
              <ListHeader title={t("detail.invoices")} href="/invoices" />
              <DataTable
                columns={invoiceColumns}
                rows={invoices?.items ?? []}
                loading={invoices === null}
                rowHref={(row) => `/invoices/${row.id}`}
                emptyText={t("detail.noInvoices")}
              />
            </section>
          )}

          {showPurchases && (
            <section>
              <ListHeader title={t("detail.purchases")} href="/purchases" />
              <DataTable
                columns={expenseColumns}
                rows={expenses?.items ?? []}
                loading={expenses === null}
                emptyText={t("detail.noPurchases")}
              />
            </section>
          )}
        </div>
      </div>

      {editOpen && (
        <ContactDialog
          contact={contact}
          onClose={(saved) => {
            setEditOpen(false);
            if (saved) loadContact();
          }}
        />
      )}
    </div>
  );
}
