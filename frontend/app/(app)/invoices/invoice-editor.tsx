"use client";

// Full-page invoice editor (Holded-style), shared by /invoices/new and
// /invoices/[id]. Drafts are fully editable; issued documents render a
// read-only detail with PDF / send / credit-note actions.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useFormat } from "@/hooks/use-format";
import { useLoad } from "@/hooks/use-load";
import type { Format } from "@/lib/format";
import { api, post, put, patch, ApiError } from "@/lib/api";
import { defaultSeries, seriesPattern, type NumberSeries } from "@/lib/number-series";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AmountInput } from "@/components/ui/amount-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Money } from "@/components/app/money";
import { DraftNotice } from "@/components/app/draft-notice";
import { IssueConfirmDialog } from "@/components/app/issue-confirm-dialog";
import { PageHeader } from "@/components/app/page-header";
import { PaymentMethodSelect } from "@/components/app/payment-method-select";
import { PdfDialog, type PdfTarget } from "@/components/app/pdf-dialog";
import { ServicePicker, type Service } from "@/components/app/service-picker";
import { ShareDialog, type ShareTarget } from "@/components/app/share-dialog";
import { StatusBadge } from "@/components/app/status-badge";
import { TagsInput } from "@/components/app/tags-input";
import { useFormDraft } from "@/hooks/use-form-draft";

// ---- API shapes --------------------------------------------------------------

type Contact = {
  id: string;
  legal_name: string;
  email: string | null;
  default_tax_id: string | null;
  invoice_series_id: string | null;
  payment_method: string | null;
};
type Tax = { id: string; name: string; rate: string; is_default: boolean };

type InvoiceLine = {
  id: string;
  position: number;
  service_id: string | null;
  description: string;
  qty: string;
  unit_price: string;
  discount_pct: string;
  tax_id: string | null;
  tax_rate_snapshot: string;
  line_subtotal: string;
  line_tax: string;
  line_total: string;
};

type Invoice = {
  id: string;
  kind: "invoice" | "credit_note";
  contact_id: string;
  series_id: string | null;
  project_id: string | null;
  rectifies_invoice_id: string | null;
  full_number: string | null;
  issue_date: string | null;
  due_date: string | null;
  currency: string;
  subtotal: string;
  tax_total: string;
  total: string;
  status: string;
  tags: string[] | null;
  payment_method: string | null;
  notes: string | null;
  lines: InvoiceLine[];
};

type InvoiceEmail = {
  id: string;
  to_addr: string;
  cc_addr: string | null;
  subject: string;
  status: "queued" | "sent" | "failed";
  sent_at: string | null;
  error: string | null;
  open_count: number;
  opened_at: string | null;
  last_opened_at: string | null;
};

/** Localized date-time, or an em dash when absent. */
function fmtDateTime(format: Format, iso: string | null): string {
  return iso ? format.dateTime(iso) : "—";
}

type EditorLine = {
  // Catalog service backing the line; edits keep the link, the badge's X drops it.
  service_id: string | null;
  description: string;
  qty: string;
  unit_price: string;
  discount_pct: string;
  tax_id: string | null;
};

const NO_TAX = "__none__";

// ---- Client-side mirror of the backend money rounding -------------------------

/** Round to 2 decimals, half-up away from zero (Decimal ROUND_HALF_UP). */
function round2(value: number): number {
  const sign = value < 0 ? -1 : 1;
  // The epsilon nudge compensates binary float artifacts (1.005 * 100 = 100.4999…).
  return (sign * Math.round((Math.abs(value) + Number.EPSILON) * 100)) / 100;
}

/** line_subtotal / line_tax / line_total exactly as the backend computes them. */
function computeLine(line: EditorLine, taxes: Tax[]) {
  const qty = Number(line.qty) || 0;
  const price = Number(line.unit_price) || 0;
  const discount = Number(line.discount_pct) || 0;
  const rate = line.tax_id ? Number(taxes.find((t) => t.id === line.tax_id)?.rate ?? 0) : 0;
  const subtotal = round2(qty * price * (1 - discount / 100));
  const tax = round2((subtotal * rate) / 100);
  return { subtotal, tax, total: round2(subtotal + tax) };
}

function emptyLine(taxId: string | null): EditorLine {
  return {
    service_id: null,
    description: "",
    qty: "1",
    unit_price: "0",
    discount_pct: "0",
    tax_id: taxId,
  };
}

// ---- Editor ------------------------------------------------------------------

export function InvoiceEditor({ invoiceId }: { invoiceId?: string }) {
  const router = useRouter();
  const t = useTranslations("invoices");
  const tc = useTranslations("common");
  const format = useFormat();

  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [pdf, setPdf] = useState<PdfTarget>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [taxes, setTaxes] = useState<Tax[]>([]);
  const [series, setSeries] = useState<NumberSeries[] | null>(null);
  const [emails, setEmails] = useState<InvoiceEmail[]>([]);

  // Form state (draft mode)
  const [contactId, setContactId] = useState("");
  const [seriesId, setSeriesId] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [savingPaymentMethod, setSavingPaymentMethod] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<EditorLine[]>([]);

  // New document only: the first line has been seeded from the tax catalog,
  // so the form shows its real starting point (see useFormDraft below).
  const [seeded, setSeeded] = useState(false);
  const [issueConfirmOpen, setIssueConfirmOpen] = useState(false);

  const [contactDialogOpen, setContactDialogOpen] = useState(false);
  const [sendDialogOpen, setSendDialogOpen] = useState(false);
  const [share, setShare] = useState<ShareTarget>(null);

  // Catalogs; the default tax also seeds the first line on a fresh document.
  useEffect(() => {
    api<Contact[]>("/contacts?kind=customer").then(setContacts).catch(console.error);
    api<Tax[]>("/catalog/taxes")
      .then((rows) => {
        setTaxes(rows);
        if (!invoiceId) {
          // Only while still empty: this effect can run twice (StrictMode) and
          // the late answer must not wipe a draft restored after the first.
          setLines((prev) =>
            prev.length === 0 ? [emptyLine(rows.find((t) => t.is_default)?.id ?? null)] : prev,
          );
          setSeeded(true);
        }
      })
      .catch(console.error);
  }, [invoiceId]);

  const { loading: loadingSeries, reload: reloadSeries } = useLoad(useCallback(async (isCurrent) => {
    try {
      const result = await api<NumberSeries[]>("/catalog/series");
      if (isCurrent()) setSeries(result);
    } catch {
      if (isCurrent()) setSeries(null);
    }
  }, []));

  // Read through a ref: a language switch must not refetch and reseed the form.
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const fetchInvoice = useCallback(async (isCurrent: () => boolean) => {
    if (!invoiceId) return;
    try {
      const data = await api<Invoice>(`/invoices/${invoiceId}`);
      // Answer of a load that a newer one superseded (the effect runs twice in
      // StrictMode): applying it late would wipe a draft restored in between.
      if (!isCurrent()) return;
      setInvoice(data);
      // Drafts have no send history; only fetch it once the document is issued.
      if (data.status !== "draft") {
        api<InvoiceEmail[]>(`/invoices/${invoiceId}/emails`)
          .then(setEmails)
          .catch(() => setEmails([]));
      }
      setContactId(data.contact_id);
      setSeriesId(data.series_id);
      setDueDate(data.due_date ?? "");
      setPaymentMethod(data.payment_method ?? "");
      setTags(data.tags ?? []);
      setNotes(data.notes ?? "");
      setLines(
        data.lines.map((line) => ({
          service_id: line.service_id,
          description: line.description,
          qty: String(line.qty),
          unit_price: String(line.unit_price),
          discount_pct: String(line.discount_pct),
          tax_id: line.tax_id,
        })),
      );
    } catch (err) {
      if (isCurrent()) {
        toast.error(err instanceof ApiError ? err.message : tRef.current("editor.loadError"));
      }
    }
  }, [invoiceId]);

  const { loading: fetching, reload: loadInvoice } = useLoad(fetchInvoice);
  // Nothing is fetched while creating a new document.
  const loading = fetching && Boolean(invoiceId);

  const readOnly = invoice !== null && invoice.status !== "draft";
  const isCreditNote = invoice?.kind === "credit_note";

  const totals = useMemo(() => {
    const perLine = lines.map((line) => computeLine(line, taxes));
    const subtotal = round2(perLine.reduce((acc, l) => acc + l.subtotal, 0));
    const tax = round2(perLine.reduce((acc, l) => acc + l.tax, 0));
    return { perLine, subtotal, tax, total: round2(subtotal + tax) };
  }, [lines, taxes]);

  const contact = contacts.find((c) => c.id === contactId);
  const kind = invoice?.kind ?? "invoice";
  const availableSeries = (series ?? []).filter((row) => row.doc_type === kind);
  // Only new invoices follow the customer. An explicit selection or a saved
  // draft keeps its series, even if the customer or their preference changes.
  const suggestedId = !invoiceId && !seriesId ? contact?.invoice_series_id : null;
  const chosenId = seriesId ?? suggestedId;
  const selectedSeries = chosenId
    ? availableSeries.find((row) => row.id === chosenId)
    : defaultSeries(availableSeries, kind);
  const waitingForCustomer = !invoiceId && Boolean(contactId) && !contact && !seriesId;
  // New lines default to the contact's preferred tax, falling back to the
  // catalog default (Configuración → Impuestos / contact Preferencias tab).
  const defaultTaxId =
    contact?.default_tax_id ?? taxes.find((t) => t.is_default)?.id ?? null;

  // Local draft: what is typed survives a tab tap, the back gesture or iOS
  // dropping the app in the background. Only draft documents are editable.
  const draft = useFormDraft({
    type: "invoice",
    id: invoiceId,
    state: { contactId, seriesId, dueDate, paymentMethod, tags, notes, lines },
    ready: invoiceId ? !loading && invoice?.status === "draft" : seeded,
    restore: (saved) => {
      setContactId(saved.contactId);
      setSeriesId(saved.seriesId ?? invoice?.series_id ?? null);
      setDueDate(saved.dueDate);
      setPaymentMethod(saved.paymentMethod);
      setTags(saved.tags);
      setNotes(saved.notes);
      setLines(saved.lines);
    },
  });

  // ---- Actions ----

  function buildPayload() {
    if (!contactId) {
      toast.error(t("editor.selectCustomerError"));
      return null;
    }
    if (!selectedSeries || waitingForCustomer) {
      toast.error(t("editor.seriesMissing"));
      return null;
    }
    return {
      kind,
      contact_id: contactId,
      series_id: selectedSeries.id,
      project_id: invoice?.project_id ?? null,
      due_date: dueDate || null,
      currency: invoice?.currency ?? "EUR",
      tags: tags.length > 0 ? tags : null,
      payment_method: paymentMethod || null,
      notes: notes.trim() || null,
      lines: lines
        // Service-backed lines survive with an empty text: the backend fills
        // the description (and price/tax) from the catalog entry.
        .filter((line) => line.description.trim() || line.service_id)
        .map((line) => ({
          service_id: line.service_id,
          description: line.description.trim(),
          qty: line.qty || "0",
          unit_price: line.unit_price || "0",
          discount_pct: line.discount_pct || "0",
          tax_id: line.tax_id,
        })),
    };
  }

  async function saveDraft(): Promise<Invoice | null> {
    const payload = buildPayload();
    if (!payload) return null;
    setSaving(true);
    try {
      const saved = invoiceId
        ? await put<Invoice>(`/invoices/${invoiceId}`, payload)
        : await post<Invoice>("/invoices", payload);
      // The server has it now: the local copy is no longer needed.
      draft.clear();
      return saved;
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("editor.saveDraftError"));
      return null;
    } finally {
      setSaving(false);
    }
  }

  // Payment method stays editable after issue (it's not part of the document's
  // legal content), via a dedicated endpoint that bypasses the immutability guard.
  async function savePaymentMethod() {
    if (!invoiceId) return;
    setSavingPaymentMethod(true);
    try {
      const saved = await patch<Invoice>(`/invoices/${invoiceId}/payment-method`, {
        payment_method: paymentMethod || null,
      });
      setInvoice(saved);
      toast.success(t("editor.paymentMethodUpdated"));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    } finally {
      setSavingPaymentMethod(false);
    }
  }

  async function handleSave() {
    const saved = await saveDraft();
    if (!saved) return;
    toast.success(t("editor.draftSaved"));
    if (invoiceId) setInvoice(saved);
    else router.replace(`/invoices/${saved.id}`);
  }

  // Emitir asks first: issuing numbers the document and locks it.
  function requestIssue() {
    if (!contactId) {
      toast.error(t("editor.selectCustomerError"));
      return;
    }
    if (!selectedSeries || waitingForCustomer) {
      toast.error(t("editor.seriesMissing"));
      return;
    }
    if (!lines.some((line) => line.description.trim() || line.service_id)) {
      toast.error(t("editor.lineRequired"));
      return;
    }
    setIssueConfirmOpen(true);
  }

  async function handleIssue() {
    setIssueConfirmOpen(false);
    const saved = await saveDraft();
    if (!saved) return;
    if (saved.lines.length === 0) {
      toast.error(t("editor.lineRequired"));
      return;
    }
    setSaving(true);
    try {
      const issued = await post<Invoice>(`/invoices/${saved.id}/issue`);
      toast.success(t("editor.issued", { number: issued.full_number ?? "" }));
      router.push("/invoices");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("editor.issueError"));
      // The draft exists now: land on its page so edits are not lost.
      if (!invoiceId) router.replace(`/invoices/${saved.id}`);
    } finally {
      setSaving(false);
    }
  }

  async function createCreditNote() {
    if (!invoice) return;
    const creditSeries = defaultSeries(series ?? [], "credit_note");
    if (!creditSeries) {
      toast.error(series ? t("editor.noSeries") : tc("errors.load"));
      return;
    }
    try {
      const created = await post<Invoice>("/invoices", {
        kind: "credit_note",
        contact_id: invoice.contact_id,
        series_id: creditSeries.id,
        rectifies_invoice_id: invoice.id,
        due_date: null,
        currency: invoice.currency,
        tags: invoice.tags,
        payment_method: invoice.payment_method,
        notes: invoice.notes,
        lines: invoice.lines.map((line) => ({
          service_id: line.service_id,
          description: line.description,
          qty: String(line.qty),
          unit_price: String(line.unit_price),
          discount_pct: String(line.discount_pct),
          tax_id: line.tax_id,
        })),
      });
      toast.success(t("editor.creditNoteCreated"));
      router.push(`/invoices/${created.id}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("editor.creditNoteError"));
    }
  }

  async function handleDelete() {
    // Only saved drafts are deletable; issued documents are corrected with a
    // void or a credit note (the backend rejects a delete on anything else).
    if (!invoiceId) return;
    if (!window.confirm(t("editor.deleteConfirm"))) {
      return;
    }
    try {
      await api(`/invoices/${invoiceId}`, { method: "DELETE" });
      draft.clear();
      toast.success(t("editor.draftDeleted"));
      router.push("/invoices");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("editor.deleteError"));
    }
  }

  function patchLine(index: number, patch: Partial<EditorLine>) {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  // Shared by the desktop table and the mobile card layout: picking a catalog
  // service seeds description/price/tax while keeping the service link.
  function pickService(index: number, service: Service) {
    patchLine(index, {
      service_id: service.id,
      description: service.name,
      unit_price: String(service.unit_price),
      tax_id: service.tax_id,
    });
  }

  function removeLine(index: number) {
    setLines((prev) => prev.filter((_, idx) => idx !== index));
  }

  // Picking a contact seeds the payment method from their preference
  // (contact Preferencias tab) when the document has none yet.
  function handleContactChange(id: string) {
    setContactId(id);
    if (!paymentMethod) {
      const preferred = contacts.find((c) => c.id === id)?.payment_method;
      if (preferred) setPaymentMethod(preferred);
    }
  }

  // ---- Render ----

  if (invoiceId && loading && invoice === null) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (invoiceId && !loading && invoice === null) {
    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader backHref="/invoices" title={t("editor.notFound")} />
      </div>
    );
  }

  const title = !invoiceId
    ? t("editor.newTitle")
    : invoice?.full_number ??
      (isCreditNote ? t("editor.creditNoteDraftTitle") : t("editor.draftTitle"));

  const pdfUrl = invoiceId ? `/api/invoices/${invoiceId}/pdf` : null;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        backHref="/invoices"
        title={title}
        description={
          invoice?.issue_date ? t("editor.issuedOn", { date: invoice.issue_date }) : undefined
        }
        actions={
          readOnly && invoice ? (
            <>
              <Button
                variant="outline"
                onClick={() => setPdf({ url: pdfUrl!, title: title })}
              >
                PDF
              </Button>
              <Button
                variant="outline"
                onClick={() => setShare({ id: invoice.id, title })}
              >
                {tc("actions.share")}
              </Button>
              {invoice.status !== "voided" && (
                <Button variant="outline" onClick={() => setSendDialogOpen(true)}>
                  {tc("actions.send")}
                </Button>
              )}
              {!isCreditNote && invoice.status !== "voided" && (
                <Button onClick={createCreditNote} disabled={loadingSeries}>
                  {t("editor.createCreditNote")}
                </Button>
              )}
            </>
          ) : (
            <>
              {invoiceId && (
                <Button
                  variant="ghost"
                  className="text-destructive hover:text-destructive"
                  onClick={handleDelete}
                  disabled={saving}
                >
                  <Trash2 />
                  {tc("actions.delete")}
                </Button>
              )}
              {invoiceId && (
                <Button
                  variant="outline"
                  onClick={() => setPdf({ url: pdfUrl!, title: title })}
                >
                  {t("editor.preview")}
                </Button>
              )}
              <Button variant="outline" onClick={handleSave} disabled={saving}>
                {t("editor.saveDraft")}
              </Button>
              <Button onClick={requestIssue} disabled={saving}>
                {t("editor.issue")}
              </Button>
            </>
          )
        }
      />

      <DraftNotice draft={draft} />

      {/* grid-cols-1 base: without it the implicit mobile track is `auto`,
          which sizes to the widest child's max-content (the email-history
          table), blowing the whole column past the viewport. minmax(0,1fr)
          keeps the track from growing beyond its container. */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* Left column: document data + lines */}
        <div className="min-w-0 space-y-4">
          <div className="rounded-lg border bg-card p-4">
            {readOnly && invoice ? (
              <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                <div>
                  <div className="text-xs text-muted-foreground">{tc("fields.customer")}</div>
                  <div className="mt-0.5 font-medium">{contact?.legal_name ?? "—"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">{tc("fields.date")}</div>
                  <div className="mt-0.5">{invoice.issue_date ?? "—"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">{tc("fields.dueDate")}</div>
                  <div className="mt-0.5">{invoice.due_date ?? "—"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">{tc("fields.status")}</div>
                  <div className="mt-0.5">
                    <StatusBadge status={invoice.status} />
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="invoice-contact">{t("editor.contact")}</Label>
                    <button
                      type="button"
                      className="text-xs font-medium text-primary hover:underline"
                      onClick={() => setContactDialogOpen(true)}
                    >
                      {t("editor.addContact")}
                    </button>
                  </div>
                  <Select value={contactId} onValueChange={handleContactChange}>
                    <SelectTrigger id="invoice-contact" className="w-full">
                      <SelectValue placeholder={t("editor.customerPlaceholder")} />
                    </SelectTrigger>
                    <SelectContent>
                      {contacts.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.legal_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="invoice-issue-date">{tc("fields.date")}</Label>
                  <Input id="invoice-issue-date" type="date" value={invoice?.issue_date ?? ""} disabled />
                  <p className="text-xs text-muted-foreground">{t("editor.assignedOnIssue")}</p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="invoice-due-date">{tc("fields.dueDate")}</Label>
                  <Input
                    id="invoice-due-date"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>
                <div className="min-w-0 space-y-1 sm:col-span-2">
                  <Label htmlFor="invoice-series">{t("editor.series")}</Label>
                  {loadingSeries ? (
                    <Skeleton className="h-8 w-full" />
                  ) : !series ? (
                    <div className="flex items-center justify-between gap-2 text-sm" role="alert">
                      {tc("errors.load")}
                      <Button size="sm" variant="outline" onClick={reloadSeries}>
                        {tc("actions.retry")}
                      </Button>
                    </div>
                  ) : availableSeries.length === 0 ? (
                    <p className="text-sm text-destructive">{t("editor.noSeries")}</p>
                  ) : (
                    <Select
                      value={selectedSeries?.id ?? ""}
                      onValueChange={(id) => { if (id) setSeriesId(id); }}
                      disabled={saving}
                    >
                      <SelectTrigger id="invoice-series" className="w-full" aria-invalid={!selectedSeries}>
                        <SelectValue placeholder={t("editor.seriesPlaceholder")} />
                      </SelectTrigger>
                      <SelectContent>
                        {availableSeries.map((row) => (
                          <SelectItem key={row.id} value={row.id}>
                            {row.is_default
                              ? t("editor.seriesDefault", { series: seriesPattern(row) })
                              : seriesPattern(row)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
                {selectedSeries && (
                  <p className="self-center text-xs text-muted-foreground sm:col-span-2" aria-live="polite">
                    {suggestedId && <span className="block">{t("editor.suggestedSeries")}</span>}
                    {t("editor.seriesHint")}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Lines */}
          <div className="overflow-hidden rounded-lg border bg-card">
            {/* Desktop: fixed-width editable/read-only table */}
            <div className="hidden md:block">
            <Table className="text-sm">
              <TableHeader>
                <TableRow className="bg-muted/50 hover:bg-muted/50">
                  <TableHead className="h-9 text-xs font-medium text-muted-foreground">
                    {tc("fields.concept")}
                  </TableHead>
                  <TableHead className="h-9 w-20 text-right text-xs font-medium text-muted-foreground">
                    {t("lines.quantity")}
                  </TableHead>
                  <TableHead className="h-9 w-24 text-right text-xs font-medium text-muted-foreground">
                    {t("lines.price")}
                  </TableHead>
                  <TableHead className="h-9 w-20 text-right text-xs font-medium text-muted-foreground">
                    {t("lines.discountShort")}
                  </TableHead>
                  <TableHead className="h-9 w-36 text-xs font-medium text-muted-foreground">
                    {t("lines.tax")}
                  </TableHead>
                  <TableHead className="h-9 w-28 text-right text-xs font-medium text-muted-foreground">
                    {tc("fields.total")}
                  </TableHead>
                  {!readOnly && <TableHead className="h-9 w-10" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {readOnly && invoice
                  ? invoice.lines.map((line) => (
                      <TableRow key={line.id}>
                        <TableCell className="py-2">
                          <span className="flex items-center gap-1.5">
                            <span>{line.description}</span>
                            {line.service_id && (
                              <Badge variant="outline" className="shrink-0">
                                {t("lines.service")}
                              </Badge>
                            )}
                          </span>
                        </TableCell>
                        <TableCell className="py-2 text-right tabular-nums">
                          {Number(line.qty)}
                        </TableCell>
                        <TableCell className="py-2 text-right tabular-nums">
                          {format.money(line.unit_price, invoice.currency)}
                        </TableCell>
                        <TableCell className="py-2 text-right tabular-nums">
                          {Number(line.discount_pct)}%
                        </TableCell>
                        <TableCell className="py-2">
                          {Number(line.tax_rate_snapshot)}%
                        </TableCell>
                        <TableCell className="py-2 text-right">
                          <Money value={line.line_total} currency={invoice.currency} />
                        </TableCell>
                      </TableRow>
                    ))
                  : lines.map((line, i) => (
                      <TableRow key={i} className="hover:bg-transparent">
                        <TableCell className="py-1.5">
                          <div className="flex items-center gap-1.5">
                            <ServicePicker
                              ariaLabel={tc("fields.concept")}
                              placeholder={t("lines.conceptPlaceholder")}
                              value={line.description}
                              className="h-8 flex-1"
                              // Plain typing: free-text line; further edits on a
                              // service-backed line keep the service link.
                              onFreeText={(text) => patchLine(i, { description: text })}
                              onPick={(service) => pickService(i, service)}
                            />
                            {line.service_id && (
                              <Badge
                                variant="outline"
                                className="shrink-0 gap-1 border-blue-200 bg-blue-100 text-blue-700"
                              >
                                {t("lines.service")}
                                <button
                                  type="button"
                                  aria-label={t("lines.removeService")}
                                  className="hover:text-blue-900"
                                  onClick={() => patchLine(i, { service_id: null })}
                                >
                                  <X className="size-3" />
                                </button>
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="py-1.5">
                          <AmountInput
                            aria-label={t("lines.quantity")}
                            allowNegative
                            value={line.qty}
                            onValueChange={(v) => patchLine(i, { qty: v })}
                            className="h-8 text-right"
                          />
                        </TableCell>
                        <TableCell className="py-1.5">
                          <AmountInput
                            aria-label={t("lines.price")}
                            allowNegative
                            value={line.unit_price}
                            onValueChange={(v) => patchLine(i, { unit_price: v })}
                            className="h-8 text-right"
                          />
                        </TableCell>
                        <TableCell className="py-1.5">
                          <AmountInput
                            aria-label={t("lines.discount")}
                            value={line.discount_pct}
                            onValueChange={(v) => patchLine(i, { discount_pct: v })}
                            className="h-8 text-right"
                          />
                        </TableCell>
                        <TableCell className="py-1.5">
                          <Select
                            value={line.tax_id ?? NO_TAX}
                            onValueChange={(v) => patchLine(i, { tax_id: v === NO_TAX ? null : v })}
                          >
                            <SelectTrigger aria-label={t("lines.tax")} className="h-8 w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NO_TAX}>{t("lines.noTax")}</SelectItem>
                              {taxes.map((tax) => (
                                <SelectItem key={tax.id} value={tax.id}>
                                  {tax.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="py-1.5 text-right">
                          <Money value={totals.perLine[i]?.total ?? 0} />
                        </TableCell>
                        <TableCell className="py-1.5">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={t("lines.removeLine")}
                            className="text-muted-foreground hover:text-destructive"
                            onClick={() => removeLine(i)}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
              </TableBody>
            </Table>
            </div>

            {/* Mobile: stacked cards (same state/handlers, no fixed columns) */}
            <div className="space-y-3 p-3 md:hidden">
              {readOnly && invoice
                ? invoice.lines.map((line) => (
                    <div key={line.id} className="space-y-2 rounded-lg border p-3 text-sm">
                      <div className="flex items-center gap-1.5">
                        <span className="min-w-0 font-medium break-words">{line.description}</span>
                        {line.service_id && (
                          <Badge variant="outline" className="shrink-0">
                            {t("lines.service")}
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="shrink-0 text-xs text-muted-foreground">{t("lines.quantity")}</span>
                        <span className="tabular-nums">{Number(line.qty)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="shrink-0 text-xs text-muted-foreground">{t("lines.price")}</span>
                        <span className="tabular-nums">
                          {format.money(line.unit_price, invoice.currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="shrink-0 text-xs text-muted-foreground">{t("lines.discountShort")}</span>
                        <span className="tabular-nums">{Number(line.discount_pct)}%</span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="shrink-0 text-xs text-muted-foreground">{t("lines.tax")}</span>
                        <span>{Number(line.tax_rate_snapshot)}%</span>
                      </div>
                      <div className="flex items-center justify-between gap-3 border-t pt-2 font-medium">
                        <span>{tc("fields.total")}</span>
                        <Money value={line.line_total} currency={invoice.currency} />
                      </div>
                    </div>
                  ))
                : lines.map((line, i) => (
                    <div key={i} className="space-y-3 rounded-lg border p-3">
                      <div className="flex items-start gap-2">
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                          <ServicePicker
                            ariaLabel={tc("fields.concept")}
                            placeholder={t("lines.conceptPlaceholder")}
                            value={line.description}
                            className="h-8 w-full min-w-0"
                            onFreeText={(text) => patchLine(i, { description: text })}
                            onPick={(service) => pickService(i, service)}
                          />
                          {line.service_id && (
                            <Badge
                              variant="outline"
                              className="shrink-0 gap-1 border-blue-200 bg-blue-100 text-blue-700"
                            >
                              {t("lines.service")}
                              <button
                                type="button"
                                aria-label={t("lines.removeService")}
                                className="hover:text-blue-900"
                                onClick={() => patchLine(i, { service_id: null })}
                              >
                                <X className="size-3" />
                              </button>
                            </Badge>
                          )}
                        </div>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t("lines.removeLine")}
                          className="shrink-0 text-muted-foreground hover:text-destructive"
                          onClick={() => removeLine(i)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="shrink-0 text-xs text-muted-foreground">{t("lines.quantity")}</span>
                        <AmountInput
                          aria-label={t("lines.quantity")}
                          allowNegative
                          value={line.qty}
                          onValueChange={(v) => patchLine(i, { qty: v })}
                          className="h-8 w-full min-w-0 flex-1 text-right"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="shrink-0 text-xs text-muted-foreground">{t("lines.price")}</span>
                        <AmountInput
                          aria-label={t("lines.price")}
                          allowNegative
                          value={line.unit_price}
                          onValueChange={(v) => patchLine(i, { unit_price: v })}
                          className="h-8 w-full min-w-0 flex-1 text-right"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="shrink-0 text-xs text-muted-foreground">{t("lines.discountShort")}</span>
                        <AmountInput
                          aria-label={t("lines.discount")}
                          value={line.discount_pct}
                          onValueChange={(v) => patchLine(i, { discount_pct: v })}
                          className="h-8 w-full min-w-0 flex-1 text-right"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="shrink-0 text-xs text-muted-foreground">{t("lines.tax")}</span>
                        <div className="min-w-0 flex-1">
                          <Select
                            value={line.tax_id ?? NO_TAX}
                            onValueChange={(v) => patchLine(i, { tax_id: v === NO_TAX ? null : v })}
                          >
                            <SelectTrigger aria-label={t("lines.tax")} className="h-8 w-full min-w-0">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={NO_TAX}>{t("lines.noTax")}</SelectItem>
                              {taxes.map((tax) => (
                                <SelectItem key={tax.id} value={tax.id}>
                                  {tax.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-3 border-t pt-2 text-sm font-medium">
                        <span>{tc("fields.total")}</span>
                        <Money value={totals.perLine[i]?.total ?? 0} />
                      </div>
                    </div>
                  ))}
            </div>

            {!readOnly && (
              <div className="border-t px-3 py-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      emptyLine(defaultTaxId),
                    ])
                  }
                >
                  <Plus className="size-4" />
                  {t("lines.addLine")}
                </Button>
              </div>
            )}
          </div>

          {/* Email send history (issued documents only) */}
          {readOnly && emails.length > 0 && (
            <div className="overflow-hidden rounded-lg border bg-card">
              <div className="border-b bg-muted/50 px-4 py-2 text-sm font-medium">
                {t("emails.title")}
              </div>
              <Table className="text-sm">
                <TableHeader>
                  <TableRow className="bg-muted/50 hover:bg-muted/50">
                    <TableHead className="h-9 text-xs font-medium text-muted-foreground">{t("emails.recipient")}</TableHead>
                    <TableHead className="h-9 text-xs font-medium text-muted-foreground">{t("emails.sentAt")}</TableHead>
                    <TableHead className="h-9 text-xs font-medium text-muted-foreground">{tc("fields.status")}</TableHead>
                    <TableHead className="h-9 text-xs font-medium text-muted-foreground">{t("emails.opens")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {emails.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell className="py-2">
                        {e.to_addr}
                        {e.cc_addr && (
                          <span className="text-muted-foreground">
                            {" "}
                            {t("emails.cc", { address: e.cc_addr })}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="py-2 whitespace-nowrap">{fmtDateTime(format, e.sent_at)}</TableCell>
                      <TableCell className="py-2">
                        {e.status === "sent" && <StatusBadge status="sent" label={t("emails.statusSent")} />}
                        {e.status === "failed" && <StatusBadge status="overdue" label={t("emails.statusFailed")} />}
                        {e.status === "queued" && <StatusBadge status="draft" label={t("emails.statusQueued")} />}
                        {e.error && (
                          <div className="mt-0.5 text-xs text-muted-foreground">{e.error}</div>
                        )}
                      </TableCell>
                      <TableCell className="py-2">
                        {e.open_count > 0 ? (
                          <span className="text-emerald-700">
                            {t.rich("emails.opened", {
                              count: e.open_count,
                              date: fmtDateTime(format, e.last_opened_at),
                              muted: (chunks) => (
                                <span className="text-muted-foreground">{chunks}</span>
                              ),
                            })}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">{t("emails.noOpens")}</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>

        {/* Right column: totals + payment + categorization */}
        <div className="min-w-0 space-y-4">
          <div className="rounded-lg border bg-card p-4">
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>{tc("fields.subtotal")}</span>
                <Money
                  value={readOnly && invoice ? invoice.subtotal : totals.subtotal}
                  currency={invoice?.currency ?? "EUR"}
                  className="text-foreground"
                />
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>{tc("fields.igi")}</span>
                <Money
                  value={readOnly && invoice ? invoice.tax_total : totals.tax}
                  currency={invoice?.currency ?? "EUR"}
                  className="text-foreground"
                />
              </div>
              <Separator />
              <div className="flex justify-between text-base font-semibold">
                <span>{tc("fields.total")}</span>
                <Money
                  value={readOnly && invoice ? invoice.total : totals.total}
                  currency={invoice?.currency ?? "EUR"}
                />
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-lg border bg-card p-4">
            <div className="space-y-1">
              <Label htmlFor="invoice-payment-method">{t("editor.paymentMethod")}</Label>
              <PaymentMethodSelect
                id="invoice-payment-method"
                value={paymentMethod}
                onChange={setPaymentMethod}
                placeholder={t("editor.paymentMethodPlaceholder")}
              />
              {/* Even on issued invoices the payment method can be corrected;
                  the rest of the document stays locked. */}
              {readOnly && (paymentMethod || "") !== (invoice?.payment_method ?? "") && (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2"
                  disabled={savingPaymentMethod}
                  onClick={savePaymentMethod}
                >
                  {savingPaymentMethod ? tc("states.saving") : t("editor.savePaymentMethod")}
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-3 rounded-lg border bg-card p-4">
            <div className="text-sm font-medium">{t("editor.categorization")}</div>
            <div className="space-y-1">
              <Label>{t("editor.tags")}</Label>
              {readOnly ? (
                <div className="flex flex-wrap gap-1">
                  {(invoice?.tags ?? []).length > 0 ? (
                    (invoice?.tags ?? []).map((tag) => (
                      <span key={tag} className="rounded-md bg-muted px-2 py-0.5 text-xs">
                        {tag}
                      </span>
                    ))
                  ) : (
                    <span className="text-sm text-muted-foreground">—</span>
                  )}
                </div>
              ) : (
                <TagsInput value={tags} onChange={setTags} />
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="invoice-notes">{t("editor.internalNote")}</Label>
              {readOnly ? (
                <div className="text-sm whitespace-pre-wrap">{invoice?.notes ?? "—"}</div>
              ) : (
                <Textarea
                  id="invoice-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t("editor.internalNotePlaceholder")}
                  rows={3}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Phones: the header actions are a long scroll away once the lines are
          filled in, so they are repeated under the form. */}
      {!readOnly && (
        <div className="mt-4 flex gap-2 md:hidden">
          <Button variant="outline" className="h-11 flex-1" onClick={handleSave} disabled={saving}>
            {t("editor.saveDraft")}
          </Button>
          <Button className="h-11 flex-1" onClick={requestIssue} disabled={saving}>
            {t("editor.issue")}
          </Button>
        </div>
      )}

      <IssueConfirmDialog
        open={issueConfirmOpen}
        title={isCreditNote ? t("editor.issueCreditNoteTitle") : t("editor.issueTitle")}
        contactName={contact?.legal_name ?? "—"}
        series={selectedSeries ? seriesPattern(selectedSeries) : undefined}
        total={totals.total}
        currency={invoice?.currency ?? "EUR"}
        onConfirm={handleIssue}
        onClose={() => setIssueConfirmOpen(false)}
      />

      {contactDialogOpen && (
        <NewContactDialog
          onClose={(created) => {
            setContactDialogOpen(false);
            if (created) {
              setContacts((prev) =>
                [...prev, created].sort((a, b) => a.legal_name.localeCompare(b.legal_name, format.tag)),
              );
              setContactId(created.id);
            }
          }}
        />
      )}

      {sendDialogOpen && invoice && (
        <SendDialog
          invoiceId={invoice.id}
          defaultTo={contact?.email ?? ""}
          onClose={(sent) => {
            setSendDialogOpen(false);
            if (sent) loadInvoice();
          }}
        />
      )}
      <PdfDialog target={pdf} onClose={() => setPdf(null)} />
      <ShareDialog target={share} onClose={() => setShare(null)} />
    </div>
  );
}

// ---- Minimal customer creation dialog -----------------------------------------

function NewContactDialog({ onClose }: { onClose: (created?: Contact) => void }) {
  const t = useTranslations("invoices");
  const tc = useTranslations("common");
  const [legalName, setLegalName] = useState("");
  const [taxId, setTaxId] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    try {
      const created = await post<Contact>("/contacts", {
        kind: "customer",
        legal_name: legalName.trim(),
        tax_id: taxId.trim() || null,
        email: email.trim() || null,
      });
      toast.success(t("newContact.created"));
      onClose(created);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("newContact.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={() => onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("newContact.title")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="new-contact-name">{t("newContact.legalName")}</Label>
            <Input
              id="new-contact-name"
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              placeholder={t("newContact.legalNamePlaceholder")}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="new-contact-tax-id">{t("newContact.taxId")}</Label>
            <Input id="new-contact-tax-id" value={taxId} onChange={(e) => setTaxId(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="new-contact-email">{tc("fields.email")}</Label>
            <Input
              id="new-contact-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onClose()}>
            {tc("actions.cancel")}
          </Button>
          <Button onClick={create} disabled={busy || !legalName.trim()}>
            {t("newContact.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---- Send-by-email dialog ------------------------------------------------------

function SendDialog({
  invoiceId,
  defaultTo,
  onClose,
}: {
  invoiceId: string;
  defaultTo: string;
  onClose: (sent: boolean) => void;
}) {
  const t = useTranslations("invoices");
  const tc = useTranslations("common");
  const [to, setTo] = useState(defaultTo);
  const [cc, setCc] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    try {
      await post(`/invoices/${invoiceId}/send`, {
        to_addr: to.trim() || null,
        cc_addr: cc.trim() || null,
      });
      toast.success(t("send.success"));
      onClose(true);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("send.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={() => onClose(false)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("send.title")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="send-to">{t("send.to")}</Label>
            <Input
              id="send-to"
              type="email"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder={t("send.toPlaceholder")}
            />
            <p className="text-xs text-muted-foreground">
              {t("send.toHint")}
            </p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="send-cc">{t("send.cc")}</Label>
            <Input id="send-cc" type="email" value={cc} onChange={(e) => setCc(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onClose(false)}>
            {tc("actions.cancel")}
          </Button>
          <Button onClick={send} disabled={busy}>
            {tc("actions.send")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
