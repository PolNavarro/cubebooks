"use client";

// Last check before issuing an invoice or a quote: issuing assigns the number
// and locks the document, so the customer and the total are shown first.

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Money } from "@/components/app/money";

type IssueConfirmDialogProps = {
  open: boolean;
  /** "Issue this invoice?" and the like, already translated. */
  title: string;
  contactName: string;
  series?: string;
  total: number | string;
  currency: string;
  onConfirm: () => void;
  onClose: () => void;
};

export function IssueConfirmDialog({
  open,
  title,
  contactName,
  series,
  total,
  currency,
  onConfirm,
  onClose,
}: IssueConfirmDialogProps) {
  const t = useTranslations("shared.issue");
  const tc = useTranslations("common");
  const ti = useTranslations("invoices.editor");
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {t("description")}
          </DialogDescription>
        </DialogHeader>
        <dl className="space-y-2 rounded-lg border bg-muted/30 p-3 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="shrink-0 text-muted-foreground">{tc("fields.customer")}</dt>
            <dd className="min-w-0 text-right font-medium break-words">{contactName}</dd>
          </div>
          {series && (
            <div className="flex justify-between gap-3">
              <dt className="shrink-0 text-muted-foreground">{ti("series")}</dt>
              <dd className="min-w-0 text-right font-mono break-all">{series}</dd>
            </div>
          )}
          <div className="flex justify-between gap-3">
            <dt className="shrink-0 text-muted-foreground">{tc("fields.total")}</dt>
            <dd className="font-semibold">
              <Money value={total} currency={currency} />
            </dd>
          </div>
        </dl>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {tc("actions.cancel")}
          </Button>
          <Button onClick={onConfirm}>{t("confirm")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
