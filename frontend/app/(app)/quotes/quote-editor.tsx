"use client";

// Full-page quote editor (Holded-style), shared by /quotes/new and
// /quotes/[id]. Drafts are fully editable; issued quotes render a read-only
// detail with PDF / send / accept / reject / convert-to-invoice actions.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useFormat } from "@/hooks/use-format";
import { useLoad } from "@/hooks/use-load";
import { api, post, put, ApiError } from "@/lib/api";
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
import { ServicePicker } from "@/components/app/service-picker";
import { ShareDialog, type ShareTarget } from "@/components/app/share-dialog";
import { TagsInput } from "@/components/app/tags-input";
import { useFormDraft } from "@/hooks/use-form-draft";
import { canConvert, canDecide, canSend, QuoteStatusBadge } from "./shared";

// ---- API shapes --------------------------------------------------------------

type Contact = {
  id: string;
  legal_name: string;
  email: string | null;
  payment_method: string | null;
};
type Tax = { id: string; name: string; rate: string; is_default: boolean };
type Series = { id: string; doc_type: string; is_default: boolean; format: string };

type QuoteLine = {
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

type Quote = {
  id: string;
  contact_id: string;
  series_id: string | null;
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
  lines: QuoteLine[];
};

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

export function QuoteEditor({ quoteId }: { quoteId?: string }) {
  const router = useRouter();
  const t = useTranslations("quotes");
  const tc = useTranslations("common");
  const format = useFormat();

  const [quote, setQuote] = useState<Quote | null>(null);
  const [saving, setSaving] = useState(false);
  const [pdf, setPdf] = useState<PdfTarget>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [taxes, setTaxes] = useState<Tax[]>([]);
  const [series, setSeries] = useState<Series[]>([]);

  // Form state (draft mode)
  const [contactId, setContactId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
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
    api<Series[]>("/catalog/series").then(setSeries).catch(console.error);
    api<Tax[]>("/catalog/taxes")
      .then((rows) => {
        setTaxes(rows);
        if (!quoteId) {
          // Only while still empty: this effect can run twice (StrictMode) and
          // the late answer must not wipe a draft restored after the first.
          setLines((prev) =>
            prev.length === 0 ? [emptyLine(rows.find((t) => t.is_default)?.id ?? null)] : prev,
          );
          setSeeded(true);
        }
      })
      .catch(console.error);
  }, [quoteId]);

  // Read through a ref: a language switch must not refetch and reseed the form.
  const tRef = useRef(t);
  useEffect(() => {
    tRef.current = t;
  }, [t]);

  const fetchQuote = useCallback(async (isCurrent: () => boolean) => {
    if (!quoteId) return;
    try {
      const data = await api<Quote>(`/quotes/${quoteId}`);
      // Answer of a load that a newer one superseded (the effect runs twice in
      // StrictMode): applying it late would wipe a draft restored in between.
      if (!isCurrent()) return;
      setQuote(data);
      setContactId(data.contact_id);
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
  }, [quoteId]);

  const { loading: fetching, reload: loadQuote } = useLoad(fetchQuote);
  // Nothing is fetched while creating a new document.
  const loading = fetching && Boolean(quoteId);

  const readOnly = quote !== null && quote.status !== "draft";

  const totals = useMemo(() => {
    const perLine = lines.map((line) => computeLine(line, taxes));
    const subtotal = round2(perLine.reduce((acc, l) => acc + l.subtotal, 0));
    const tax = round2(perLine.reduce((acc, l) => acc + l.tax, 0));
    return { perLine, subtotal, tax, total: round2(subtotal + tax) };
  }, [lines, taxes]);

  const contact = contacts.find((c) => c.id === (quote?.contact_id ?? contactId));

  // Local draft: what is typed survives a tab tap, the back gesture or iOS
  // dropping the app in the background. Only draft documents are editable.
  const draft = useFormDraft({
    type: "quote",
    id: quoteId,
    state: { contactId, dueDate, paymentMethod, tags, notes, lines },
    ready: quoteId ? !loading && quote?.status === "draft" : seeded,
    restore: (saved) => {
      setContactId(saved.contactId);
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
    const defaultSeries =
      series.find((s) => s.doc_type === "quote" && s.is_default) ??
      series.find((s) => s.doc_type === "quote");
    return {
      contact_id: contactId,
      series_id: quote?.series_id ?? defaultSeries?.id ?? null,
      due_date: dueDate || null,
      currency: quote?.currency ?? "EUR",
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

  async function saveDraft(): Promise<Quote | null> {
    const payload = buildPayload();
    if (!payload) return null;
    setSaving(true);
    try {
      const saved = quoteId
        ? await put<Quote>(`/quotes/${quoteId}`, payload)
        : await post<Quote>("/quotes", payload);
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

  async function handleSave() {
    const saved = await saveDraft();
    if (!saved) return;
    toast.success(t("editor.draftSaved"));
    if (quoteId) setQuote(saved);
    else router.replace(`/quotes/${saved.id}`);
  }

  // Emitir asks first: issuing numbers the document and locks it.
  function requestIssue() {
    if (!contactId) {
      toast.error(t("editor.selectCustomerError"));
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
      const issued = await post<Quote>(`/quotes/${saved.id}/issue`);
      toast.success(t("editor.issued", { number: issued.full_number ?? "" }));
      router.push("/quotes");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("editor.issueError"));
      // The draft exists now: land on its page so edits are not lost.
      if (!quoteId) router.replace(`/quotes/${saved.id}`);
    } finally {
      setSaving(false);
    }
  }

  async function decide(verb: "accept" | "reject") {
    if (!quote) return;
    try {
      const updated = await post<Quote>(`/quotes/${quote.id}/${verb}`);
      setQuote(updated);
      toast.success(verb === "accept" ? t("actions.accepted") : t("actions.rejected"));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    }
  }

  async function convertToInvoice() {
    if (!quote) return;
    setSaving(true);
    try {
      const invoice = await post<{ id: string }>(`/quotes/${quote.id}/convert`);
      toast.success(t("editor.converted"));
      router.push(`/invoices/${invoice.id}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("actions.convertError"));
      setSaving(false);
    }
  }

  function patchLine(index: number, patch: Partial<EditorLine>) {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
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

  if (quoteId && loading && quote === null) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (quoteId && !loading && quote === null) {
    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader backHref="/quotes" title={t("editor.notFound")} />
      </div>
    );
  }

  const title = !quoteId
    ? t("editor.newTitle")
    : quote?.full_number ?? t("editor.draftTitle");

  const pdfUrl = quoteId ? `/api/quotes/${quoteId}/pdf` : null;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        backHref="/quotes"
        title={title}
        description={quote?.issue_date ? t("editor.issuedOn", { date: quote.issue_date }) : undefined}
        actions={
          readOnly && quote ? (
            <>
              <Button
                variant="outline"
                onClick={() => setPdf({ url: pdfUrl!, title: title })}
              >
                PDF
              </Button>
              <Button
                variant="outline"
                onClick={() => setShare({ id: quote.id, title })}
              >
                {tc("actions.share")}
              </Button>
              {canSend(quote.status) && (
                <Button variant="outline" onClick={() => setSendDialogOpen(true)}>
                  {tc("actions.send")}
                </Button>
              )}
              {canDecide(quote.status) && (
                <>
                  <Button variant="outline" onClick={() => decide("accept")}>
                    {tc("actions.accept")}
                  </Button>
                  <Button variant="outline" onClick={() => decide("reject")}>
                    {t("actions.reject")}
                  </Button>
                </>
              )}
              {canConvert(quote.status) && (
                <Button onClick={convertToInvoice} disabled={saving}>
                  {t("actions.convert")}
                </Button>
              )}
            </>
          ) : (
            <>
              {quoteId && (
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

      {/* grid-cols-1 base keeps the implicit mobile track from sizing to the
          widest child's max-content and overflowing the viewport. */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* Left column: document data + lines */}
        <div className="min-w-0 space-y-4">
          <div className="rounded-lg border bg-card p-4">
            {readOnly && quote ? (
              <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                <div>
                  <div className="text-xs text-muted-foreground">{tc("fields.customer")}</div>
                  <div className="mt-0.5 font-medium">{contact?.legal_name ?? "—"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">{tc("fields.date")}</div>
                  <div className="mt-0.5">{quote.issue_date ?? "—"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">{t("editor.validUntil")}</div>
                  <div className="mt-0.5">{quote.due_date ?? "—"}</div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">{tc("fields.status")}</div>
                  <div className="mt-0.5">
                    <QuoteStatusBadge status={quote.status} />
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="quote-contact">{t("editor.contact")}</Label>
                    <button
                      type="button"
                      className="text-xs font-medium text-primary hover:underline"
                      onClick={() => setContactDialogOpen(true)}
                    >
                      {t("editor.addContact")}
                    </button>
                  </div>
                  <Select value={contactId} onValueChange={handleContactChange}>
                    <SelectTrigger id="quote-contact" className="w-full">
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
                  <Label htmlFor="quote-issue-date">{tc("fields.date")}</Label>
                  <Input id="quote-issue-date" type="date" value={quote?.issue_date ?? ""} disabled />
                  <p className="text-xs text-muted-foreground">{t("editor.assignedOnIssue")}</p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="quote-due-date">{t("editor.validUntil")}</Label>
                  <Input
                    id="quote-due-date"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Lines */}
          <div className="overflow-hidden rounded-lg border bg-card">
            {/* Desktop: fixed-width column table (unchanged). Hidden below md. */}
            <Table className="hidden text-sm md:table">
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
                {readOnly && quote
                  ? quote.lines.map((line) => (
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
                          {format.money(line.unit_price, quote.currency)}
                        </TableCell>
                        <TableCell className="py-2 text-right tabular-nums">
                          {Number(line.discount_pct)}%
                        </TableCell>
                        <TableCell className="py-2">
                          {Number(line.tax_rate_snapshot)}%
                        </TableCell>
                        <TableCell className="py-2 text-right">
                          <Money value={line.line_total} currency={quote.currency} />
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
                              onPick={(service) =>
                                patchLine(i, {
                                  service_id: service.id,
                                  description: service.name,
                                  unit_price: String(service.unit_price),
                                  tax_id: service.tax_id,
                                })
                              }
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
                            onClick={() =>
                              setLines((prev) => prev.filter((_, idx) => idx !== i))
                            }
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
              </TableBody>
            </Table>

            {/* Mobile: one stacked card per line (label left / control right).
                Drives the exact same state/handlers as the table above. */}
            <div className="space-y-3 p-3 md:hidden">
              {readOnly && quote
                ? quote.lines.map((line) => (
                    <div key={line.id} className="space-y-2 rounded-lg border p-3">
                      <div className="flex items-start gap-1.5 text-sm">
                        <span className="min-w-0 flex-1 break-words font-medium">
                          {line.description}
                        </span>
                        {line.service_id && (
                          <Badge variant="outline" className="shrink-0">
                            {t("lines.service")}
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-xs text-muted-foreground">{t("lines.quantity")}</span>
                        <span className="tabular-nums">{Number(line.qty)}</span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-xs text-muted-foreground">{t("lines.price")}</span>
                        <span className="tabular-nums">
                          {format.money(line.unit_price, quote.currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-xs text-muted-foreground">{t("lines.discountShort")}</span>
                        <span className="tabular-nums">{Number(line.discount_pct)}%</span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-xs text-muted-foreground">{t("lines.tax")}</span>
                        <span className="tabular-nums">{Number(line.tax_rate_snapshot)}%</span>
                      </div>
                      <div className="flex items-center justify-between border-t pt-2 text-sm font-medium">
                        <span>{tc("fields.total")}</span>
                        <Money value={line.line_total} currency={quote.currency} />
                      </div>
                    </div>
                  ))
                : lines.map((line, i) => (
                    <div key={i} className="space-y-2 rounded-lg border p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-muted-foreground">
                          {t("editor.lineNumber", { number: i + 1 })}
                        </span>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t("lines.removeLine")}
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() =>
                            setLines((prev) => prev.filter((_, idx) => idx !== i))
                          }
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <ServicePicker
                          ariaLabel={tc("fields.concept")}
                          placeholder={t("lines.conceptPlaceholder")}
                          value={line.description}
                          className="h-8 w-full min-w-0 flex-1"
                          onFreeText={(text) => patchLine(i, { description: text })}
                          onPick={(service) =>
                            patchLine(i, {
                              service_id: service.id,
                              description: service.name,
                              unit_price: String(service.unit_price),
                              tax_id: service.tax_id,
                            })
                          }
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
                      <div className="flex items-center gap-2">
                        <span className="w-24 shrink-0 text-xs text-muted-foreground">
                          {t("lines.quantity")}
                        </span>
                        <AmountInput
                          aria-label={t("lines.quantity")}
                          allowNegative
                          value={line.qty}
                          onValueChange={(v) => patchLine(i, { qty: v })}
                          className="h-8 w-full min-w-0 flex-1 text-right"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-24 shrink-0 text-xs text-muted-foreground">
                          {t("lines.price")}
                        </span>
                        <AmountInput
                          aria-label={t("lines.price")}
                          allowNegative
                          value={line.unit_price}
                          onValueChange={(v) => patchLine(i, { unit_price: v })}
                          className="h-8 w-full min-w-0 flex-1 text-right"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-24 shrink-0 text-xs text-muted-foreground">
                          {t("lines.discountShort")}
                        </span>
                        <AmountInput
                          aria-label={t("lines.discount")}
                          value={line.discount_pct}
                          onValueChange={(v) => patchLine(i, { discount_pct: v })}
                          className="h-8 w-full min-w-0 flex-1 text-right"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-24 shrink-0 text-xs text-muted-foreground">
                          {t("lines.tax")}
                        </span>
                        <Select
                          value={line.tax_id ?? NO_TAX}
                          onValueChange={(v) => patchLine(i, { tax_id: v === NO_TAX ? null : v })}
                        >
                          <SelectTrigger
                            aria-label={t("lines.tax")}
                            className="h-8 w-full min-w-0 flex-1"
                          >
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
                      <div className="flex items-center justify-between border-t pt-2 text-sm font-medium">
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
                      emptyLine(taxes.find((t) => t.is_default)?.id ?? null),
                    ])
                  }
                >
                  <Plus className="size-4" />
                  {t("lines.addLine")}
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Right column: totals + payment + categorization */}
        <div className="min-w-0 space-y-4">
          <div className="rounded-lg border bg-card p-4">
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>{tc("fields.subtotal")}</span>
                <Money
                  value={readOnly && quote ? quote.subtotal : totals.subtotal}
                  currency={quote?.currency ?? "EUR"}
                  className="text-foreground"
                />
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>{tc("fields.igi")}</span>
                <Money
                  value={readOnly && quote ? quote.tax_total : totals.tax}
                  currency={quote?.currency ?? "EUR"}
                  className="text-foreground"
                />
              </div>
              <Separator />
              <div className="flex justify-between text-base font-semibold">
                <span>{tc("fields.total")}</span>
                <Money
                  value={readOnly && quote ? quote.total : totals.total}
                  currency={quote?.currency ?? "EUR"}
                />
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-lg border bg-card p-4">
            <div className="space-y-1">
              <Label htmlFor="quote-payment-method">{t("editor.paymentMethod")}</Label>
              {readOnly ? (
                <div className="text-sm">{quote?.payment_method ?? "—"}</div>
              ) : (
                <PaymentMethodSelect
                  id="quote-payment-method"
                  value={paymentMethod}
                  onChange={setPaymentMethod}
                  placeholder={t("editor.paymentMethodPlaceholder")}
                />
              )}
            </div>
          </div>

          <div className="space-y-3 rounded-lg border bg-card p-4">
            <div className="text-sm font-medium">{t("editor.categorization")}</div>
            <div className="space-y-1">
              <Label>{t("editor.tags")}</Label>
              {readOnly ? (
                <div className="flex flex-wrap gap-1">
                  {(quote?.tags ?? []).length > 0 ? (
                    (quote?.tags ?? []).map((tag) => (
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
              <Label htmlFor="quote-notes">{t("editor.internalNote")}</Label>
              {readOnly ? (
                <div className="text-sm whitespace-pre-wrap">{quote?.notes ?? "—"}</div>
              ) : (
                <Textarea
                  id="quote-notes"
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
        title={t("editor.issueTitle")}
        contactName={contact?.legal_name ?? "—"}
        total={totals.total}
        currency={quote?.currency ?? "EUR"}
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

      {sendDialogOpen && quote && (
        <SendDialog
          quoteId={quote.id}
          defaultTo={contact?.email ?? ""}
          onClose={(sent) => {
            setSendDialogOpen(false);
            if (sent) loadQuote();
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
  const t = useTranslations("quotes");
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
  quoteId,
  defaultTo,
  onClose,
}: {
  quoteId: string;
  defaultTo: string;
  onClose: (sent: boolean) => void;
}) {
  const t = useTranslations("quotes");
  const tc = useTranslations("common");
  const [to, setTo] = useState(defaultTo);
  const [cc, setCc] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    try {
      await post(`/quotes/${quoteId}/send`, {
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
