"use client";

// Preview approved hours as invoice lines, then hand off to the existing
// invoice editor with the resulting draft. The preview is recomputed by the
// server on every change, and the server recomputes it again when invoicing —
// the numbers on screen are never the ones that get billed.

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useFormat } from "@/hooks/use-format";
import { useLoad } from "@/hooks/use-load";
import { useSeedOnOpen } from "@/hooks/use-seed-on-open";
import { post, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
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
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import {
  GROUP_BY_VALUES,
  formatDate,
  type BillingGroupBy,
  type BillingPreview,
  type ProjectDetail,
} from "./shared";

export function InvoiceHoursDialog({
  open,
  onOpenChange,
  project,
  onInvoiced,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project: ProjectDetail;
  onInvoiced: () => void;
}) {
  const router = useRouter();
  const t = useTranslations("projects");
  const tc = useTranslations("common");
  const format = useFormat();
  const [groupBy, setGroupBy] = useState<BillingGroupBy>("task");
  const [dateTo, setDateTo] = useState("");
  // The preview belongs to the options it was computed for; once they change
  // (or the dialog reopens) it no longer counts, so there is no stale flash.
  const previewKey = `${project.id}|${groupBy}|${dateTo}`;
  const [loaded, setLoaded] = useState<{ key: string; data: BillingPreview } | null>(null);
  const preview = loaded?.key === previewKey ? loaded.data : null;
  useSeedOnOpen(open, [], () => setLoaded(null));
  const [invoicing, setInvoicing] = useState(false);

  const fetchPreview = useCallback(
    (isCurrent: () => boolean) => {
      if (!open) return;
      return post<BillingPreview>(`/projects/${project.id}/billing/preview`, {
        group_by: groupBy,
        date_to: dateTo || null,
      })
        .then((data) => {
          if (isCurrent()) setLoaded({ key: previewKey, data });
        })
        .catch((err) => {
          if (!isCurrent()) return;
          toast.error(err instanceof ApiError ? err.message : t("invoiceHours.previewError"));
          onOpenChange(false);
        });
    },
    [open, project.id, groupBy, dateTo, previewKey, onOpenChange, t],
  );
  useLoad(fetchPreview);

  async function invoice() {
    setInvoicing(true);
    try {
      const created = await post<{ id: string }>(`/projects/${project.id}/billing/invoice`, {
        group_by: groupBy,
        date_to: dateTo || null,
      });
      toast.success(t("invoiceHours.draftCreated"));
      onOpenChange(false);
      onInvoiced();
      router.push(`/invoices/${created.id}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("invoiceHours.createError"));
    } finally {
      setInvoicing(false);
    }
  }

  const blocked = (preview?.unbillable.length ?? 0) > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("invoiceHours.title")}</DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="group-by">{t("invoiceHours.groupLines")}</Label>
            <Select value={groupBy} onValueChange={(v) => setGroupBy(v as BillingGroupBy)}>
              <SelectTrigger id="group-by" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {GROUP_BY_VALUES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(`groupBy.${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="date-to">{t("invoiceHours.upTo")}</Label>
            <Input
              id="date-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />
          </div>
        </div>

        {preview === null ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <div className="space-y-3">
            {blocked && (
              <Alert>
                <AlertDescription>
                  {t("invoiceHours.unbillable", { count: preview.unbillable.length })}
                  <ul className="mt-1 list-inside list-disc text-xs">
                    {preview.unbillable.slice(0, 5).map((row) => (
                      <li key={row.entry_id}>
                        {/* i18n-ignore: unit */}
                        {formatDate(row.entry_date)} — {Math.round(row.minutes)} min
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40">
                    <th className="px-3 py-2 text-left font-medium">{tc("fields.concept")}</th>
                    <th className="w-20 px-3 py-2 text-right font-medium">{t("fields.hours")}</th>
                    <th className="w-24 px-3 py-2 text-right font-medium">{t("fields.price")}</th>
                    <th className="w-28 px-3 py-2 text-right font-medium">{tc("fields.amount")}</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.lines.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">
                        {t("invoiceHours.nothing")}
                      </td>
                    </tr>
                  )}
                  {preview.lines.map((line, index) => (
                    <tr key={`${line.description}-${index}`} className="border-b last:border-0">
                      <td className="px-3 py-1.5">{line.description}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {format.number(line.qty, { maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {format.money(line.unit_price, project.currency)}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {format.money(line.amount, project.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t bg-muted/40">
                    <td className="px-3 py-2 font-medium" colSpan={3}>
                      {tc("fields.taxableBase")}
                    </td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">
                      {format.money(preview.subtotal, project.currency)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <p className="text-xs text-muted-foreground">
              {t("invoiceHours.summary", { count: preview.entry_count })}
            </p>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {tc("actions.cancel")}
          </Button>
          <Button
            onClick={invoice}
            disabled={invoicing || blocked || (preview?.lines.length ?? 0) === 0}
          >
            {invoicing ? tc("states.creating") : t("invoiceHours.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
