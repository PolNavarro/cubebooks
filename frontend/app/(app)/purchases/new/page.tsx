"use client";

// Full-page purchase editor (Holded-style): document panel with drag & drop
// and AI extraction on the left, expense form on the right.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { ExternalLink, FileUp, Loader2, Plus, Trash2 } from "lucide-react";
import { api, post, ApiError } from "@/lib/api";
import { parseAmount } from "@/lib/amount";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Textarea } from "@/components/ui/textarea";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { PdfViewer } from "@/components/app/pdf-viewer";
import { PaymentMethodSelect } from "@/components/app/payment-method-select";
import { TagsInput } from "@/components/app/tags-input";
import {
  categoryLabel,
  extractDocId,
  matchTaxByAmounts,
  type Category,
  type Contact,
  type ExpenseDoc,
  type Tax,
} from "../shared";

// Sentinel values for Radix selects (they reject empty-string items).
const NEW_SUPPLIER = "__new__";
const NONE = "__none__";

type LineDraft = {
  concept: string;
  description: string;
  qty: string;
  unit_price: string;
  tax_id: string; // tax id or NONE sentinel
};

const EMPTY_LINE: LineDraft = {
  concept: "",
  description: "",
  qty: "1",
  unit_price: "0",
  tax_id: NONE,
};

type NewSupplier = { name: string; tax_id: string; iban: string; email: string };

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * A typed quantity or price as a number, or null when it is not one. Goes
 * through parseAmount so "12,50" (the only decimal the Spanish iPhone keypad
 * can type) is 12.5 instead of the NaN that used to become a 0,00 purchase.
 */
function toNumber(text: string): number | null {
  const canonical = parseAmount(text, 6);
  return canonical === null ? null : Number(canonical);
}

/**
 * On a touch screen, focusing an amount selects it, so the first key replaces
 * the placeholder "0" instead of producing "012,50". Mouse users keep the
 * caret where they clicked.
 */
function selectOnTouch(event: React.FocusEvent<HTMLInputElement>) {
  if (!window.matchMedia("(pointer: coarse)").matches) return;
  const input = event.currentTarget;
  // Deferred: the tap that gives focus places the caret right after the focus
  // event, which would undo a selection made here.
  window.setTimeout(() => {
    if (document.activeElement === input) input.select();
  }, 0);
}

/** What the server answers when a file is neither a PDF nor a photo, or too big. */
function uploadErrorMessage(t: (key: string) => string, err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 415) return t("upload.unsupported");
    if (err.status === 413) return t("upload.tooLarge");
    return err.message;
  }
  return t("upload.failed");
}

export default function NewPurchasePage() {
  const t = useTranslations("purchases");
  const tc = useTranslations("common");
  const router = useRouter();

  // Catalogs
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [taxes, setTaxes] = useState<Tax[]>([]);

  // Document panel state
  const [docId, setDocId] = useState<string | null>(null);
  const [docStatus, setDocStatus] = useState<string>("idle");
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const prefilledRef = useRef(false);

  // Form state
  const [contactId, setContactId] = useState("");
  const [merchant, setMerchant] = useState("");
  const [newSupplier, setNewSupplier] = useState<NewSupplier>({
    name: "",
    tax_id: "",
    iban: "",
    email: "",
  });
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [issueDate, setIssueDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([{ ...EMPTY_LINE }]);
  const [paymentMethod, setPaymentMethod] = useState(NONE);
  const [categoryId, setCategoryId] = useState(NONE);
  const [tags, setTags] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<Contact[]>("/contacts?kind=supplier").then(setContacts).catch(console.error);
    api<Category[]>("/catalog/categories?kind=expense").then(setCategories).catch(console.error);
    api<Tax[]>("/catalog/taxes")
      .then((rows) => {
        setTaxes(rows);
        const def = rows.find((t) => t.is_default);
        if (def) {
          setLines((prev) =>
            prev.map((line) => (line.tax_id === NONE ? { ...line, tax_id: def.id } : line)),
          );
        }
      })
      .catch(console.error);
  }, []);

  // Per line: which of its two numeric fields does not parse. Those lines
  // count as 0 in the totals below and block saving until they are fixed.
  const lineErrors = useMemo(
    () =>
      lines.map((line) => ({
        qty: toNumber(line.qty) === null,
        unit_price: toNumber(line.unit_price) === null,
      })),
    [lines],
  );
  const hasInvalidLine = lineErrors.some((e) => e.qty || e.unit_price);

  // Line totals computed from qty × price and the selected tax rate.
  const totals = useMemo(() => {
    let subtotal = 0;
    let tax = 0;
    for (const line of lines) {
      const base = (toNumber(line.qty) ?? 0) * (toNumber(line.unit_price) ?? 0);
      const rate = Number(taxes.find((t) => t.id === line.tax_id)?.rate ?? 0);
      subtotal += base;
      tax += (base * rate) / 100;
    }
    subtotal = round2(subtotal);
    tax = round2(tax);
    return { subtotal, tax, total: round2(subtotal + tax) };
  }, [lines, taxes]);

  const handleFiles = useCallback(async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("files", file);
      const res = await api<unknown>("/expenses/documents/upload", {
        method: "POST",
        body: form,
      });
      const id = extractDocId(res);
      if (!id) {
        toast.error(t("editor.uploadUnknown"));
        return;
      }
      prefilledRef.current = false;
      setDocId(id);
      setDocStatus("received");
      toast.success(t("editor.uploaded"));
    } catch (err) {
      toast.error(uploadErrorMessage(t, err));
    } finally {
      setUploading(false);
    }
  }, [t]);

  // Prefill the form from the AI extraction once the document is reviewed.
  const prefill = useCallback(
    (doc: ExpenseDoc) => {
      const x = doc.ai_extraction;
      if (!x) return;

      const matched = contacts.find(
        (c) => c.legal_name.toLowerCase() === (x.supplier_name ?? "").toLowerCase(),
      );
      if (matched) {
        setContactId(matched.id);
      } else if (x.supplier_name) {
        setContactId(NEW_SUPPLIER);
        setNewSupplier({
          name: x.supplier_name ?? "",
          tax_id: x.supplier_tax_id ?? "",
          iban: x.supplier_iban ?? "",
          email: x.supplier_email ?? "",
        });
      }

      if (x.invoice_number) setInvoiceNumber(x.invoice_number);
      if (x.issue_date) setIssueDate(x.issue_date);
      if (x.due_date) setDueDate(x.due_date);

      // Single prefilled line: base amount plus the tax that explains the extracted amounts.
      const taxId = matchTaxByAmounts(taxes, x.subtotal, x.tax_amount);
      const reference = x.invoice_number ?? x.supplier_name;
      setLines([
        {
          concept: reference
            ? t("editor.lineConcept", { reference })
            : t("editor.lineConceptPlain"),
          description: "",
          qty: "1",
          unit_price: String(x.subtotal ?? x.total ?? 0),
          tax_id: taxId ?? NONE,
        },
      ]);

      const category = categories.find(
        (c) => c.name.toLowerCase() === (x.suggested_category ?? "").toLowerCase(),
      );
      if (category) setCategoryId(category.id);
      if (x.human_summary) setNotes(x.human_summary);
      toast.success(t("editor.prefilled"));
    },
    [contacts, categories, taxes, t],
  );

  // Poll the document every 3s until extraction finishes.
  useEffect(() => {
    if (!docId) return;
    if (docStatus !== "received" && docStatus !== "extracting") return;
    const timer = setInterval(async () => {
      try {
        const doc = await api<ExpenseDoc>(`/expenses/documents/${docId}`);
        if (doc.status === "pending_review" && !prefilledRef.current) {
          prefilledRef.current = true;
          prefill(doc);
        }
        setDocStatus(doc.status);
      } catch (err) {
        console.error(err);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [docId, docStatus, prefill]);

  const isNewSupplier = contactId === NEW_SUPPLIER;
  // A supplier contact or a plain merchant name — at least one is required.
  const hasSupplier = isNewSupplier
    ? newSupplier.name.trim().length > 0
    : contactId !== "" || merchant.trim().length > 0;
  // Amounts cannot be edited once the purchase exists, so a line that does not
  // parse or a purchase adding up to nothing never leaves this form.
  const amountProblem = hasInvalidLine
    ? t("editor.invalidAmounts")
    : totals.total === 0
      ? t("editor.zeroTotal")
      : null;
  const canSave = !saving && hasSupplier && amountProblem === null;

  async function save() {
    if (!canSave) return;
    setSaving(true);
    try {
      const firstTax = lines.find((l) => l.tax_id !== NONE)?.tax_id ?? null;
      const created = await post<{ internal_number?: string | null }>("/expenses", {
        contact_id: isNewSupplier || !contactId ? null : contactId,
        merchant: merchant.trim() || null,
        new_supplier_name: isNewSupplier ? newSupplier.name.trim() : null,
        new_supplier_tax_id: isNewSupplier ? newSupplier.tax_id || null : null,
        new_supplier_iban: isNewSupplier ? newSupplier.iban || null : null,
        new_supplier_email: isNewSupplier ? newSupplier.email || null : null,
        supplier_invoice_number: invoiceNumber || null,
        issue_date: issueDate || null,
        due_date: dueDate || null,
        subtotal: totals.subtotal.toFixed(2),
        tax_total: totals.tax.toFixed(2),
        total: totals.total.toFixed(2),
        category_id: categoryId === NONE ? null : categoryId,
        tax_id: firstTax,
        tags,
        payment_method: paymentMethod === NONE ? null : paymentMethod,
        notes: notes || null,
        expense_document_id: docId,
      });
      toast.success(
        created?.internal_number
          ? t("editor.savedNumber", { number: created.internal_number })
          : t("editor.saved"),
      );
      router.push("/purchases");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("editor.saveError"));
      setSaving(false);
    }
  }

  function updateLine(index: number, patch: Partial<LineDraft>) {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  const defaultTaxId = taxes.find((t) => t.is_default)?.id ?? NONE;
  const extracting = docStatus === "received" || docStatus === "extracting";

  return (
    <div>
      <PageHeader
        title={t("list.new")}
        backHref="/purchases"
        actions={
          <>
            <Button variant="outline" asChild>
              <Link href="/purchases">{tc("actions.cancel")}</Link>
            </Button>
            <Button onClick={save} disabled={!canSave}>
              {saving && <Loader2 className="size-4 animate-spin" />}
              {tc("actions.save")}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[2fr_3fr]">
        {/* Left: document panel */}
        <Card className="self-start">
          <CardHeader>
            <CardTitle className="text-base">{t("editor.file")}</CardTitle>
          </CardHeader>
          <CardContent>
            <input
              ref={fileInput}
              type="file"
              // No `capture`: iOS then offers Take Photo, Photo Library and
              // Files; with it the camera would be the only choice.
              accept="application/pdf,image/*"
              hidden
              onChange={(e) => {
                handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
            {!docId ? (
              <div
                role="button"
                tabIndex={0}
                aria-disabled={uploading}
                aria-busy={uploading}
                onClick={() => !uploading && fileInput.current?.click()}
                onKeyDown={(e) => e.key === "Enter" && !uploading && fileInput.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!uploading) setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  if (!uploading) handleFiles(e.dataTransfer.files);
                }}
                // Tall drop target only where the two columns sit side by side
                // (lg); stacked, it would push the form a whole screen down.
                className={cn(
                  "flex h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-6 text-center transition-colors lg:h-[560px]",
                  dragOver
                    ? "border-primary bg-primary/5"
                    : "border-muted-foreground/25 hover:bg-muted/50",
                  uploading && "cursor-progress opacity-70",
                )}
              >
                {uploading ? (
                  <>
                    <Loader2 className="size-6 animate-spin text-muted-foreground lg:size-8" />
                    <p className="text-sm font-medium">{tc("states.uploading")}</p>
                  </>
                ) : (
                  <>
                    <FileUp className="size-6 text-muted-foreground lg:size-8" />
                    <p className="text-sm font-medium lg:hidden">{t("editor.takePhoto")}</p>
                    <p className="text-sm font-medium max-lg:hidden">
                      {t("editor.dropTitle")}
                    </p>
                    <p className="text-xs text-muted-foreground max-lg:hidden">
                      {t("editor.dropHint")}
                    </p>
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {extracting ? (
                  <div className="flex items-center gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-700">
                    <Loader2 className="size-4 animate-spin" />
                    {t("editor.extracting")}
                  </div>
                ) : docStatus === "pending_review" ? (
                  <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                    {t("editor.extracted")}
                  </div>
                ) : null}
                <PdfViewer
                  url={`/api/expenses/documents/${docId}/file`}
                  title={t("document")}
                  className="h-56 flex-none rounded-md lg:h-[560px]"
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setDocId(null);
                      setDocStatus("idle");
                      prefilledRef.current = false;
                    }}
                  >
                    {t("editor.changeFile")}
                  </Button>
                  {/* The short preview above is a peek; this is the way to read it. */}
                  <Button variant="outline" size="sm" asChild className="lg:hidden">
                    <a
                      href={`/api/expenses/documents/${docId}/file`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <ExternalLink className="size-4" />
                      {t("editor.openDocument")}
                    </a>
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right: expense form */}
        <Card>
          <CardContent className="space-y-5">
            {/* Supplier */}
            <div className="space-y-1.5">
              <Label>{t("editor.supplierContact")}</Label>
              <Select value={contactId} onValueChange={setContactId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={t("editor.selectSupplier")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NEW_SUPPLIER}>{t("editor.newSupplier")}</SelectItem>
                  {contacts.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.legal_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {isNewSupplier && (
                <div className="grid grid-cols-1 gap-2 rounded-md border bg-muted/30 p-3 sm:grid-cols-2">
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-xs">{t("editor.nameRequired")}</Label>
                    <Input
                      placeholder={t("fields.supplierName")}
                      value={newSupplier.name}
                      onChange={(e) => setNewSupplier({ ...newSupplier, name: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{t("editor.taxId")}</Label>
                    <Input
                      value={newSupplier.tax_id}
                      onChange={(e) =>
                        setNewSupplier({ ...newSupplier, tax_id: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{tc("fields.email")}</Label>
                    <Input
                      type="email"
                      value={newSupplier.email}
                      onChange={(e) => setNewSupplier({ ...newSupplier, email: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-xs">{t("editor.iban")}</Label>
                    <Input
                      value={newSupplier.iban}
                      onChange={(e) => setNewSupplier({ ...newSupplier, iban: e.target.value })}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Merchant: free-text alternative to a supplier contact */}
            <div className="space-y-1.5">
              <Label>{t("fields.merchant")}</Label>
              <Input
                placeholder={t("editor.merchantPlaceholder")}
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {t("editor.merchantHint")}
              </p>
            </div>

            {/* Numbers and dates */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{t("editor.documentNumber")}</Label>
                <Input
                  placeholder={t("editor.supplierNumberPlaceholder")}
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{t("fields.internalNumber")}</Label>
                <Input placeholder={t("editor.purAuto")} disabled />
              </div>
              <div className="space-y-1.5">
                <Label>{t("fields.issueDate")}</Label>
                <Input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{tc("fields.dueDate")}</Label>
                <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </div>
            </div>

            <Separator />

            {/* Lines */}
            <div className="space-y-2">
              <Label>{t("editor.lines")}</Label>
              <div className="hidden grid-cols-12 gap-2 text-xs text-muted-foreground md:grid">
                <span className="col-span-3">{tc("fields.concept")}</span>
                <span className="col-span-3">{tc("fields.description")}</span>
                <span className="col-span-1">{t("editor.quantity")}</span>
                <span className="col-span-2">{t("editor.price")}</span>
                <span className="col-span-2">{t("fields.taxes")}</span>
                <span className="col-span-1" />
              </div>
              {lines.map((line, i) => (
                <div
                  key={i}
                  className="grid grid-cols-1 gap-2 rounded-md border p-3 md:grid-cols-12 md:items-center md:rounded-none md:border-0 md:p-0"
                >
                  <div className="space-y-1 md:col-span-3 md:space-y-0">
                    <Label className="text-xs text-muted-foreground md:hidden">{tc("fields.concept")}</Label>
                    <Input
                      className="w-full min-w-0"
                      placeholder={tc("fields.concept")}
                      value={line.concept}
                      onChange={(e) => updateLine(i, { concept: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1 md:col-span-3 md:space-y-0">
                    <Label className="text-xs text-muted-foreground md:hidden">{tc("fields.description")}</Label>
                    <Input
                      className="w-full min-w-0"
                      placeholder={tc("fields.description")}
                      value={line.description}
                      onChange={(e) => updateLine(i, { description: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1 md:col-span-1 md:space-y-0">
                    <Label className="text-xs text-muted-foreground md:hidden">{t("editor.quantity")}</Label>
                    <Input
                      className="w-full min-w-0"
                      inputMode="decimal"
                      aria-invalid={lineErrors[i]?.qty || undefined}
                      value={line.qty}
                      onFocus={selectOnTouch}
                      onChange={(e) => updateLine(i, { qty: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1 md:col-span-2 md:space-y-0">
                    <Label className="text-xs text-muted-foreground md:hidden">{t("editor.price")}</Label>
                    <Input
                      className="w-full min-w-0"
                      inputMode="decimal"
                      aria-invalid={lineErrors[i]?.unit_price || undefined}
                      value={line.unit_price}
                      onFocus={selectOnTouch}
                      onChange={(e) => updateLine(i, { unit_price: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1 md:col-span-2 md:space-y-0">
                    <Label className="text-xs text-muted-foreground md:hidden">{t("fields.taxes")}</Label>
                    <Select
                      value={line.tax_id}
                      onValueChange={(v) => updateLine(i, { tax_id: v })}
                    >
                      <SelectTrigger className="w-full min-w-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>{t("editor.noTax")}</SelectItem>
                        {taxes.map((tax) => (
                          <SelectItem key={tax.id} value={tax.id}>
                            {tax.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="w-full text-muted-foreground md:col-span-1 md:w-auto"
                    aria-label={t("editor.removeLine")}
                    disabled={lines.length === 1}
                    onClick={() => setLines((prev) => prev.filter((_, idx) => idx !== i))}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setLines((prev) => [...prev, { ...EMPTY_LINE, tax_id: defaultTaxId }])}
              >
                <Plus className="size-4" />
                {t("editor.addLine")}
              </Button>

              {/* Computed totals */}
              <div className="ml-auto w-56 space-y-1 pt-2 text-sm">
                <div className="flex justify-between text-muted-foreground">
                  <span>{tc("fields.subtotal")}</span>
                  <Money value={totals.subtotal} className="text-foreground" />
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>{t("fields.taxes")}</span>
                  <Money value={totals.tax} className="text-foreground" />
                </div>
                <div className="flex justify-between font-semibold">
                  <span>{tc("fields.total")}</span>
                  <Money value={totals.total} />
                </div>
              </div>
              {/* Says why Guardar is disabled; silent until something was typed. */}
              {amountProblem && (hasInvalidLine || hasSupplier) && (
                <p role="alert" className="text-right text-sm text-destructive">
                  {amountProblem}
                </p>
              )}
            </div>

            <Separator />

            {/* Payment and categorization */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{t("fields.paymentMethod")}</Label>
                {/* Form state keeps the NONE sentinel; the picker speaks "" for empty. */}
                <PaymentMethodSelect
                  value={paymentMethod === NONE ? "" : paymentMethod}
                  onChange={(v) => setPaymentMethod(v || NONE)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{t("fields.ledgerAccount")}</Label>
                <Select value={categoryId} onValueChange={setCategoryId}>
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
            </div>
            <div className="space-y-1.5">
              <Label>{t("fields.labels")}</Label>
              <TagsInput value={tags} onChange={setTags} />
            </div>
            <div className="space-y-1.5">
              <Label>{t("fields.internalNote")}</Label>
              <Textarea
                rows={3}
                placeholder={t("editor.notesPlaceholder")}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" asChild>
                <Link href="/purchases">{tc("actions.cancel")}</Link>
              </Button>
              <Button onClick={save} disabled={!canSave}>
                {saving && <Loader2 className="size-4 animate-spin" />}
                {tc("actions.save")}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
