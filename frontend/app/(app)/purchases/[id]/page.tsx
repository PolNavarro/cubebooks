"use client";

// Purchase detail: full expense info on its own URL, with the imported
// supplier document (PDF/image) embedded when the purchase came from a
// scanned/emailed/uploaded file.

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { useLoad } from "@/hooks/use-load";
import { api, patch, ApiError } from "@/lib/api";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { PdfViewer } from "@/components/app/pdf-viewer";
import { StatusBadge } from "@/components/app/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PAYMENT_METHODS, todayIso } from "../shared";

type Purchase = {
  id: string;
  expense_document_id: string | null;
  internal_number: string | null;
  contact_id: string | null;
  contact_name: string | null;
  merchant: string | null;
  supplier_invoice_number: string | null;
  issue_date: string | null;
  due_date: string | null;
  currency: string;
  subtotal: string;
  tax_total: string;
  total: string;
  category_name: string | null;
  project_id: string | null;
  status: string;
  tags: string[] | null;
  payment_method: string | null;
  notes: string | null;
};

const STATUS_LABEL_KEYS: Record<string, string> = {
  pending: "status.pending",
  paid: "status.paid",
  overdue: "status.overdue",
};

/** Pending purchases past their due date render as Vencido, like the list. */
function effectiveStatus(p: Purchase): string {
  if (p.status === "pending" && p.due_date && p.due_date < todayIso()) {
    return "overdue";
  }
  return p.status;
}

const NO_PROJECT = "__none__";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <span className="shrink-0 text-sm text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right text-sm break-words">{children}</span>
    </div>
  );
}

export default function PurchaseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const t = useTranslations("purchases");
  const tc = useTranslations("common");
  const { id } = use(params);
  const router = useRouter();
  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);

  // Projects are business-only; on a personal organization the request 403s and
  // the row simply stays empty rather than erroring on a purchase page.
  useEffect(() => {
    api<{ id: string; name: string }[]>("/projects")
      .then(setProjects)
      .catch(() => setProjects([]));
  }, []);

  async function assignProject(value: string) {
    const projectId = value === NO_PROJECT ? null : value;
    try {
      await patch(`/expenses/${id}`, { project_id: projectId });
      setPurchase((current) => (current ? { ...current, project_id: projectId } : current));
      toast.success(projectId ? t("detail.assigned") : t("detail.unassigned"));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("detail.assignError"));
    }
  }

  async function remove(current: Purchase) {
    const name = current.supplier_invoice_number || current.internal_number || "";
    if (!window.confirm(t("delete.confirm", { name }))) return;
    try {
      await api(`/expenses/${id}`, { method: "DELETE" });
      toast.success(t("delete.done"));
      router.push("/purchases");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("delete.failed"));
    }
  }

  const fetchPurchase = useCallback(
    (isCurrent: () => boolean) =>
      api<Purchase>(`/expenses/${id}`)
        .then((res) => {
          if (isCurrent()) setPurchase(res);
        })
        .catch((err) => {
          if (isCurrent()) setError(err instanceof ApiError ? err.message : tc("errors.short"));
        }),
    [id, tc],
  );
  const { loading } = useLoad(fetchPurchase);

  const status = purchase ? effectiveStatus(purchase) : null;
  const statusLabelKey = status ? STATUS_LABEL_KEYS[status] : undefined;
  // Stored either as one of the built-in codes or as a catalog method name.
  const paymentMethod = PAYMENT_METHODS.find((m) => m.value === purchase?.payment_method);
  const docUrl = purchase?.expense_document_id
    ? `/api/expenses/documents/${purchase.expense_document_id}/file`
    : null;

  return (
    <div>
      <PageHeader
        title={
          purchase?.supplier_invoice_number ||
          purchase?.internal_number ||
          t("detail.title")
        }
        description={purchase?.contact_name ?? undefined}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/purchases">
                <ArrowLeft className="size-4" />
                {tc("actions.back")}
              </Link>
            </Button>
            {purchase && (
              <Button variant="destructive" onClick={() => remove(purchase)}>
                <Trash2 className="size-4" />
                {tc("actions.delete")}
              </Button>
            )}
          </>
        }
      />

      {error && (
        <div className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
          {error}
        </div>
      )}

      {loading && (
        <div className="space-y-2">
          <Skeleton className="h-40 w-full" />
        </div>
      )}

      {purchase && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          {/* Details */}
          <div className="min-w-0 space-y-5">
            <div className="rounded-lg border bg-card p-4">
              <div className="divide-y">
                <Row label={tc("fields.supplier")}>
                  {purchase.contact_id && purchase.contact_name ? (
                    <Link
                      href={`/contacts/${purchase.contact_id}`}
                      className="hover:underline"
                    >
                      {purchase.contact_name}
                    </Link>
                  ) : (
                    purchase.contact_name ?? "—"
                  )}
                </Row>
                <Row label={t("fields.invoiceNo")}>
                  {purchase.supplier_invoice_number ?? "—"}
                </Row>
                <Row label={t("fields.internalNo")}>{purchase.internal_number ?? "—"}</Row>
                <Row label={t("fields.issueDate")}>{purchase.issue_date ?? "—"}</Row>
                <Row label={tc("fields.dueDate")}>{purchase.due_date ?? "—"}</Row>
                <Row label={tc("fields.account")}>{purchase.category_name ?? "—"}</Row>
                {projects.length > 0 && (
                  <Row label={t("fields.project")}>
                    <Select
                      value={purchase.project_id ?? NO_PROJECT}
                      onValueChange={assignProject}
                    >
                      <SelectTrigger className="h-8 w-52" aria-label={t("fields.project")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_PROJECT}>{t("detail.noProject")}</SelectItem>
                        {projects.map((project) => (
                          <SelectItem key={project.id} value={project.id}>
                            {project.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Row>
                )}
                <Row label={t("fields.paymentMethod")}>
                  {paymentMethod
                    ? t(paymentMethod.labelKey)
                    : purchase.payment_method || "—"}
                </Row>
                <Row label={tc("fields.status")}>
                  {status && (
                    <StatusBadge
                      status={status}
                      label={statusLabelKey ? t(statusLabelKey) : undefined}
                    />
                  )}
                </Row>
                {purchase.tags && purchase.tags.length > 0 && (
                  <Row label={t("fields.tags")}>
                    <span className="flex flex-wrap justify-end gap-1">
                      {purchase.tags.map((tag) => (
                        <Badge key={tag} variant="secondary" className="text-[10px]">
                          {tag}
                        </Badge>
                      ))}
                    </span>
                  </Row>
                )}
                {purchase.notes && <Row label={tc("fields.description")}>{purchase.notes}</Row>}
              </div>
            </div>

            {/* Totals */}
            <div className="rounded-lg border bg-card p-4">
              <div className="divide-y">
                <Row label={tc("fields.subtotal")}>
                  <Money value={purchase.subtotal} currency={purchase.currency} />
                </Row>
                <Row label={t("fields.taxes")}>
                  <Money value={purchase.tax_total} currency={purchase.currency} />
                </Row>
                <div className="flex items-center justify-between gap-4 py-2 font-medium">
                  <span className="text-sm">{tc("fields.total")}</span>
                  <Money value={purchase.total} currency={purchase.currency} />
                </div>
              </div>
            </div>
          </div>

          {/* Imported document */}
          <div className="rounded-lg border bg-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-medium">{t("detail.importedDocument")}</span>
              {docUrl && (
                <Button asChild variant="outline" size="sm">
                  <a href={docUrl} target="_blank" rel="noreferrer">
                    <ExternalLink className="size-4" />
                    {t("detail.openInTab")}
                  </a>
                </Button>
              )}
            </div>
            {docUrl ? (
              // Iframe on desktop; on touch screens it paints every page as
              // an image, since iOS shows only the first page of a framed PDF.
              <PdfViewer
                url={docUrl}
                title={t("document")}
                className="h-[75vh] flex-none bg-white max-md:h-[70dvh]"
              />
            ) : (
              <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">
                {t("detail.noDocument")}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
