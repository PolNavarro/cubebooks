"use client";

// Escáner: review queue for uploaded/emailed supplier documents. AI extracts
// the data; a human reviews and approves (creating the expense) or rejects.

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { ClipboardCheck, FileText, Loader2, Trash2, Upload, XIcon } from "lucide-react";
import { useFormat } from "@/hooks/use-format";
import { api, post, ApiError } from "@/lib/api";
import { parseAmount } from "@/lib/amount";
import { cn } from "@/lib/utils";
import { useUrlFilters } from "@/lib/use-url-filters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DataTable, type Column } from "@/components/app/data-table";
import { FilterBar, SelectFilter } from "@/components/app/filter-bar";
import { LongText } from "@/components/app/long-text";
import { PageHeader } from "@/components/app/page-header";
import { PdfDialog, type PdfTarget } from "@/components/app/pdf-dialog";
import { PdfViewer } from "@/components/app/pdf-viewer";
import { StatusBadge } from "@/components/app/status-badge";
import { TagsInput } from "@/components/app/tags-input";
import {
  PAYMENT_METHODS,
  categoryLabel,
  type Category,
  type Contact,
  type ExpenseDoc,
} from "../shared";

// Sentinel values for Radix selects.
const NEW_SUPPLIER = "__new__";
const NONE = "__none__";
// The review queue is the default view of the list; the value doubles as the
// `status` URL parameter, so it is a plain word and not a `__x__` sentinel.
const QUEUE = "queue";

const QUEUE_STATUSES = ["pending_review", "received", "extracting"];

const STATUS_FILTER_OPTIONS = [
  { value: QUEUE, labelKey: "scanner.filter.queue" },
  { value: "pending_review", labelKey: "scanner.filter.pending_review" },
  { value: "received", labelKey: "scanner.filter.received" },
  { value: "extracting", labelKey: "scanner.filter.extracting" },
  { value: "approved", labelKey: "scanner.filter.approved" },
  { value: "rejected", labelKey: "scanner.filter.rejected" },
] as const;

// Validation of what arrives in the query string; an unknown status falls back
// to the review queue. "" is the selector's "all" entry: it differs from the
// default, so it has to be listed to survive in the URL (?status=).
const FILTER_RULES = { status: ["", ...STATUS_FILTER_OPTIONS.map((option) => option.value)] };

// Map document statuses onto existing StatusBadge styles with custom labels.
const DOC_STATUS: Record<string, { status: string; labelKey: string }> = {
  received: { status: "draft", labelKey: "scanner.docStatus.received" },
  extracting: { status: "sent", labelKey: "scanner.docStatus.extracting" },
  pending_review: { status: "pending", labelKey: "scanner.docStatus.pending_review" },
  approved: { status: "paid", labelKey: "scanner.docStatus.approved" },
  rejected: { status: "voided", labelKey: "scanner.docStatus.rejected" },
  failed: { status: "overdue", labelKey: "scanner.docStatus.failed" },
};

// Action buttons collapse to icons on the narrow desktop table (md to 2xl):
// the caption stays for screen readers and the icon only shows there, so
// phones and wide screens keep the plain text buttons.
const ACTION_LABEL = "md:max-2xl:sr-only";
const ACTION_ICON = "hidden md:max-2xl:block";

/** Where the document came from, with the sender address for emails. */
function sourceLabel(doc: ExpenseDoc): string {
  return doc.source === "email" && doc.from_addr ? `email · ${doc.from_addr}` : doc.source;
}

export default function ScannerPage() {
  const t = useTranslations("purchases");
  const tc = useTranslations("common");
  const format = useFormat();
  const [docs, setDocs] = useState<ExpenseDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  // The status filter lives in the URL. It defaults to the review queue, so
  // "all" is written as an explicit `?status=` and survives a reload.
  const [{ status: statusFilter }, setFilters] = useUrlFilters(
    { status: QUEUE },
    { allowed: FILTER_RULES },
  );
  const [reviewing, setReviewing] = useState<ExpenseDoc | null>(null);
  const [pdf, setPdf] = useState<PdfTarget>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // Upload progress: null when idle, otherwise which file of how many.
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);

  const refresh = useCallback(() => {
    api<ExpenseDoc[]>("/expenses/documents")
      .then(setDocs)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    refresh();
    api<Contact[]>("/contacts?kind=supplier").then(setContacts).catch(console.error);
    api<Category[]>("/catalog/categories?kind=expense").then(setCategories).catch(console.error);
  }, [refresh]);

  // While any document is still extracting, refresh the queue periodically.
  useEffect(() => {
    const active = docs.some((d) => d.status === "received" || d.status === "extracting");
    if (!active) return;
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [docs, refresh]);

  async function upload(fileList: FileList | null) {
    // Copy first: the input is cleared right after this call, and that empties
    // the live FileList.
    const files = Array.from(fileList ?? []);
    if (!files.length || uploading) return;
    // One request per file: a batch of phone photos stays far from any body
    // size limit on the way, the counter can advance, and one unreadable file
    // does not throw away the rest.
    let sent = 0;
    setUploading({ done: 0, total: files.length });
    for (const [index, file] of files.entries()) {
      setUploading({ done: index, total: files.length });
      const form = new FormData();
      form.append("files", file);
      try {
        await api("/expenses/documents/upload", { method: "POST", body: form });
        sent += 1;
      } catch (err) {
        const reason =
          err instanceof ApiError
            ? err.status === 415
              ? t("scanner.onlyFormats")
              : err.status === 413
                ? t("scanner.tooLarge")
                : err.message
            : t("scanner.uploadError");
        toast.error(t("scanner.fileError", { file: file.name, reason }));
      }
    }
    setUploading(null);
    if (sent > 0) {
      toast.success(t("scanner.uploadedQueued", { count: sent }));
      refresh();
    }
  }

  async function remove(doc: ExpenseDoc) {
    if (!window.confirm(t("scanner.confirmDelete"))) {
      return;
    }
    try {
      await api(`/expenses/documents/${doc.id}`, { method: "DELETE" });
      toast.success(t("scanner.deleted"));
      refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("scanner.deleteError"));
    }
  }

  const visible = docs.filter((doc) => {
    if (statusFilter === QUEUE) return QUEUE_STATUSES.includes(doc.status);
    if (statusFilter === "") return true;
    return doc.status === statusFilter;
  });

  // Narrow desktops keep the supplier, the total, the status and the actions;
  // the rest steps aside via `showFrom` into the info tooltip next to the
  // supplier, and the action buttons shrink to icons until 2xl.
  const columns: Column<ExpenseDoc>[] = [
    {
      key: "received_at",
      label: t("scanner.columns.received"),
      showFrom: "xl",
      render: (d) => d.received_at.slice(0, 10),
    },
    {
      key: "source",
      label: t("scanner.columns.source"),
      showFrom: "xl",
      render: (d) => (
        <Badge variant="outline">
          <span className="max-w-48 truncate md:max-w-28 2xl:max-w-40" title={sourceLabel(d)}>
            {sourceLabel(d)}
          </span>
        </Badge>
      ),
      tooltip: sourceLabel,
    },
    {
      key: "supplier",
      label: t("scanner.columns.supplier"),
      render: (d) =>
        d.ai_extraction?.supplier_name ? (
          <LongText
            text={d.ai_extraction.supplier_name}
            className="max-w-24 lg:max-w-40 2xl:max-w-48"
          />
        ) : (
          <span className="text-muted-foreground">
            {d.status === "extracting" ? t("scanner.extractingCell") : "—"}
          </span>
        ),
    },
    {
      key: "total",
      label: t("scanner.columns.total"),
      className: "text-right",
      render: (d) =>
        d.ai_extraction?.total != null
          ? format.money(d.ai_extraction.total, d.ai_extraction.currency ?? "EUR")
          : "—",
    },
    {
      key: "confidence",
      label: t("scanner.columns.confidence"),
      showFrom: "xl",
      render: (d) =>
        d.ai_confidence != null ? `${Math.round(d.ai_confidence * 100)}%` : "—",
    },
    {
      key: "flags",
      label: t("scanner.columns.flags"),
      showFrom: "lg",
      render: (d) =>
        d.review_flags && d.review_flags.length > 0 ? (
          <span className="flex max-w-56 flex-wrap gap-1">
            {d.review_flags.map((flag) => (
              <Badge key={flag} variant="destructive" className="text-[10px]">
                {/* Failure flags carry the exception text: keep the chip short. */}
                <span className="max-w-48 truncate md:max-w-24" title={flag}>
                  {flag}
                </span>
              </Badge>
            ))}
          </span>
        ) : (
          "—"
        ),
      // Full flag text: the chips are clipped and hard to read on the tooltip.
      tooltip: (d) =>
        d.review_flags && d.review_flags.length > 0 ? d.review_flags.join(", ") : "—",
    },
    {
      key: "status",
      label: tc("fields.status"),
      render: (d) => {
        const mapped = DOC_STATUS[d.status];
        return (
          <StatusBadge
            status={mapped?.status ?? d.status}
            label={mapped ? t(mapped.labelKey) : undefined}
          />
        );
      },
    },
    {
      key: "actions",
      label: tc("fields.actions"),
      className: "text-right",
      render: (d) => (
        <span className="space-x-1 whitespace-nowrap">
          <Button
            size="sm"
            variant="outline"
            title={t("scanner.viewPdf")}
            onClick={() =>
              setPdf({
                url: `/api/expenses/documents/${d.id}/file`,
                title: d.ai_extraction?.supplier_name ?? t("document"),
              })
            }
          >
            <FileText className={ACTION_ICON} />
            <span className={ACTION_LABEL}>{t("scanner.viewPdf")}</span>
          </Button>
          {QUEUE_STATUSES.includes(d.status) && (
            <Button
              size="sm"
              title={t("scanner.review")}
              onClick={() => setReviewing(d)}
              disabled={d.status !== "pending_review"}
            >
              <ClipboardCheck className={ACTION_ICON} />
              <span className={ACTION_LABEL}>{t("scanner.review")}</span>
            </Button>
          )}
          {d.status !== "approved" && (
            <Button size="sm" variant="destructive" title={tc("actions.delete")} onClick={() => remove(d)}>
              <Trash2 className={ACTION_ICON} />
              <span className={ACTION_LABEL}>{tc("actions.delete")}</span>
            </Button>
          )}
        </span>
      ),
    },
  ];

  const pendingCount = docs.filter((d) => QUEUE_STATUSES.includes(d.status)).length;

  return (
    <div>
      <PageHeader
        title={t("scanner.title")}
        description={
          pendingCount > 0
            ? t("scanner.pendingCount", { count: pendingCount })
            : t("scanner.description")
        }
        actions={
          <>
            {/* label htmlFor opens the picker natively — no JS required, so it
                keeps working even if hydration is broken by a stale bundle */}
            <input
              id="scanner-upload"
              ref={fileInput}
              type="file"
              // No `capture`: iOS then offers Take Photo, Photo Library and
              // Files; with it the camera would be the only choice.
              accept="application/pdf,image/*"
              multiple
              disabled={uploading !== null}
              className="sr-only"
              onChange={(e) => {
                upload(e.target.files);
                e.target.value = "";
              }}
            />
            <Button asChild>
              <label
                htmlFor="scanner-upload"
                aria-disabled={uploading !== null}
                aria-live="polite"
                className={cn(
                  "cursor-pointer",
                  uploading && "pointer-events-none cursor-progress opacity-50",
                )}
              >
                {uploading ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    {uploading.total > 1
                      ? t("scanner.uploadingProgress", {
                          current: uploading.done + 1,
                          total: uploading.total,
                        })
                      : tc("states.uploading")}
                  </>
                ) : (
                  <>
                    <Upload className="size-4" />
                    <span className="md:hidden">{t("scanner.photoOrUpload")}</span>
                    <span className="max-md:hidden">{t("scanner.uploadInvoices")}</span>
                  </>
                )}
              </label>
            </Button>
          </>
        }
      />

      <FilterBar>
        <SelectFilter
          value={statusFilter}
          onChange={(status) => setFilters({ status })}
          options={STATUS_FILTER_OPTIONS.map(({ value, labelKey }) => ({
            value,
            label: t(labelKey),
          }))}
          placeholder={tc("fields.status")}
          allLabel={tc("words.all")}
          className="w-44"
        />
      </FilterBar>

      <DataTable
        columns={columns}
        rows={visible}
        loading={loading}
        emptyText={t("scanner.empty")}
      />

      {reviewing && (
        <ReviewDialog
          doc={reviewing}
          contacts={contacts}
          categories={categories}
          onClose={(changed) => {
            setReviewing(null);
            if (changed) refresh();
          }}
        />
      )}
      <PdfDialog target={pdf} onClose={() => setPdf(null)} />
    </div>
  );
}

function ReviewDialog({
  doc,
  contacts,
  categories,
  onClose,
}: {
  doc: ExpenseDoc;
  contacts: Contact[];
  categories: Category[];
  onClose: (changed: boolean) => void;
}) {
  const t = useTranslations("purchases");
  const tc = useTranslations("common");
  const extraction = doc.ai_extraction;
  const suggestedCategory = categories.find((c) => c.name === extraction?.suggested_category);
  const matchedContact = contacts.find(
    (c) => c.legal_name.toLowerCase() === (extraction?.supplier_name ?? "").toLowerCase(),
  );
  const [form, setForm] = useState({
    contact_id: matchedContact?.id ?? NEW_SUPPLIER,
    new_supplier_name: extraction?.supplier_name ?? "",
    supplier_invoice_number: extraction?.invoice_number ?? "",
    issue_date: extraction?.issue_date ?? "",
    currency: extraction?.currency ?? "EUR",
    subtotal: String(extraction?.subtotal ?? "0"),
    tax_total: String(extraction?.tax_amount ?? "0"),
    total: String(extraction?.total ?? "0"),
    category_id: suggestedCategory?.id ?? NONE,
    payment_method: NONE,
    notes: extraction?.human_summary ?? "",
  });
  const [tags, setTags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  // Canonical "12.50" strings, or null where the field does not parse: the API
  // rejects "12,50" with a 422, and a comma is all the Spanish keypad offers.
  const amounts = {
    subtotal: parseAmount(form.subtotal),
    tax_total: parseAmount(form.tax_total),
    total: parseAmount(form.total),
  };

  async function approve() {
    if (amounts.subtotal === null || amounts.tax_total === null || amounts.total === null) {
      toast.error(t("scanner.invalidAmounts"));
      return;
    }
    if (
      Number(amounts.total) === 0 &&
      !window.confirm(t("scanner.confirmZero"))
    ) {
      return;
    }
    setBusy(true);
    try {
      await post(`/expenses/documents/${doc.id}/approve`, {
        contact_id: form.contact_id === NEW_SUPPLIER ? null : form.contact_id,
        new_supplier_name: form.contact_id === NEW_SUPPLIER ? form.new_supplier_name : null,
        new_supplier_tax_id: form.contact_id === NEW_SUPPLIER ? extraction?.supplier_tax_id : null,
        new_supplier_iban: form.contact_id === NEW_SUPPLIER ? extraction?.supplier_iban : null,
        new_supplier_email: form.contact_id === NEW_SUPPLIER ? extraction?.supplier_email : null,
        supplier_invoice_number: form.supplier_invoice_number || null,
        issue_date: form.issue_date || null,
        currency: form.currency,
        subtotal: amounts.subtotal,
        tax_total: amounts.tax_total,
        total: amounts.total,
        category_id: form.category_id === NONE ? null : form.category_id,
        tags,
        payment_method: form.payment_method === NONE ? null : form.payment_method,
        notes: form.notes || null,
      });
      toast.success(t("scanner.approved"));
      onClose(true);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
      setBusy(false);
    }
  }

  async function reject() {
    setBusy(true);
    try {
      await post(`/expenses/documents/${doc.id}/reject`);
      toast.info(t("scanner.rejected"));
      onClose(true);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(t("scanner.confirmDelete"))) {
      return;
    }
    setBusy(true);
    try {
      await api(`/expenses/documents/${doc.id}`, { method: "DELETE" });
      toast.success(t("scanner.deleted"));
      onClose(true);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={() => onClose(false)}>
      {/* Near full-screen: the PDF needs real estate to be readable. Below md
          it is the whole screen with one scroll (this element), the header
          pinned on top and the actions pinned at the bottom; the important
          flags hold that geometry against the base dialog's own positioning. */}
      <DialogContent
        showCloseButton={false}
        className="flex h-[92vh] flex-col sm:max-w-[min(1500px,95vw)] max-md:top-0! max-md:h-dvh max-md:max-h-none! max-md:max-w-none! max-md:translate-y-0! max-md:overflow-y-auto max-md:overscroll-contain max-md:rounded-none max-md:py-0"
      >
        <DialogHeader className="max-md:sticky max-md:top-0 max-md:z-10 max-md:-mx-4 max-md:flex-row max-md:items-center max-md:border-b max-md:bg-popover max-md:px-4 max-md:pt-[max(0.5rem,env(safe-area-inset-top))] max-md:pb-2">
          <DialogTitle className="max-md:flex-1">
            {t("scanner.reviewTitle")}
            {extraction?.human_summary && (
              // Repeated in the internal note below, so the phone header skips it.
              <span className="ml-2 text-sm font-normal text-muted-foreground max-md:hidden">
                {extraction.human_summary}
              </span>
            )}
          </DialogTitle>
          <DialogClose asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className="absolute top-2 right-2 max-md:static max-md:-mr-2 max-md:size-11"
            >
              <XIcon className="max-md:size-5" />
              <span className="sr-only">{tc("actions.close")}</span>
            </Button>
          </DialogClose>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-5 max-md:flex-none md:min-h-0 md:flex-1 md:grid-cols-[1.4fr_1fr]">
          <PdfViewer
            url={`/api/expenses/documents/${doc.id}/file`}
            title={t("document")}
            className="h-[40dvh] flex-none md:h-full md:min-h-0"
          />
          <div className="space-y-3 md:min-h-0 md:overflow-y-auto md:pr-1">
            <div className="space-y-1">
              <Label>{tc("fields.supplier")}</Label>
              <Select
                value={form.contact_id}
                onValueChange={(v) => setForm({ ...form, contact_id: v })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NEW_SUPPLIER}>{t("scanner.createSupplier")}</SelectItem>
                  {contacts.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.legal_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {form.contact_id === NEW_SUPPLIER && (
                <Input
                  placeholder={t("fields.supplierName")}
                  value={form.new_supplier_name}
                  onChange={(e) => setForm({ ...form, new_supplier_name: e.target.value })}
                />
              )}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>{t("fields.invoiceNo")}</Label>
                <Input
                  value={form.supplier_invoice_number}
                  onChange={(e) =>
                    setForm({ ...form, supplier_invoice_number: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label>{tc("fields.date")}</Label>
                <Input
                  type="date"
                  value={form.issue_date}
                  onChange={(e) => setForm({ ...form, issue_date: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>{t("fields.base")}</Label>
                <Input
                  inputMode="decimal"
                  aria-invalid={amounts.subtotal === null || undefined}
                  value={form.subtotal}
                  onChange={(e) => setForm({ ...form, subtotal: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>{t("fields.tax")}</Label>
                <Input
                  inputMode="decimal"
                  aria-invalid={amounts.tax_total === null || undefined}
                  value={form.tax_total}
                  onChange={(e) => setForm({ ...form, tax_total: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>{tc("fields.total")}</Label>
                <Input
                  inputMode="decimal"
                  aria-invalid={amounts.total === null || undefined}
                  value={form.total}
                  onChange={(e) => setForm({ ...form, total: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>{t("fields.ledgerAccount")}</Label>
                <Select
                  value={form.category_id}
                  onValueChange={(v) => setForm({ ...form, category_id: v })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>{t("noCategory")}</SelectItem>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {categoryLabel(c)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>{t("fields.paymentMethod")}</Label>
                <Select
                  value={form.payment_method}
                  onValueChange={(v) => setForm({ ...form, payment_method: v })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>{t("scanner.unspecified")}</SelectItem>
                    {PAYMENT_METHODS.map((m) => (
                      <SelectItem key={m.value} value={m.value}>
                        {t(m.labelKey)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>{t("fields.labels")}</Label>
              <TagsInput value={tags} onChange={setTags} />
            </div>
            <div className="space-y-1">
              <Label>{t("fields.internalNote")}</Label>
              <Textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
            {/* Pinned to the bottom of the phone screen, clear of the home
                indicator; on desktop it stays the last row of the form. */}
            <div className="flex gap-2 pt-2 max-md:sticky max-md:bottom-0 max-md:-mx-4 max-md:border-t max-md:bg-popover max-md:px-4 max-md:pt-3 max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <Button className="flex-1" onClick={approve} disabled={busy}>
                {t("scanner.approve")}
              </Button>
              <Button variant="destructive" onClick={reject} disabled={busy}>
                {t("scanner.reject")}
              </Button>
              <Button variant="ghost" onClick={remove} disabled={busy}>
                {tc("actions.delete")}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
