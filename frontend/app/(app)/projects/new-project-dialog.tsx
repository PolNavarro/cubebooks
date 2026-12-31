"use client";

// Create a project with the few fields that matter up front; everything else
// (team, budget, board) is edited from the project sheet afterwards.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { api, post, ApiError } from "@/lib/api";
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
import { BILLING_MODES, type BillingMode, type ProjectDetail } from "./shared";
import { InvoiceSeriesPreference } from "@/components/app/invoice-series-preference";

type ContactOption = { id: string; legal_name: string };

const NO_CONTACT = "__none__";

export function NewProjectDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const t = useTranslations("projects");
  const tc = useTranslations("common");
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [contactId, setContactId] = useState(NO_CONTACT);
  const [seriesId, setSeriesId] = useState<string | null>(null);
  const [billingMode, setBillingMode] = useState<BillingMode>("hourly");
  const [hourlyRate, setHourlyRate] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    api<ContactOption[]>("/contacts?kind=customer")
      .then(setContacts)
      .catch(() => setContacts([]));
  }, [open]);

  async function submit() {
    if (!name.trim()) {
      toast.error(t("create.nameRequired"));
      return;
    }
    setSaving(true);
    try {
      const created = await post<ProjectDetail>("/projects", {
        name: name.trim(),
        code: code.trim() || null,
        contact_id: contactId === NO_CONTACT ? null : contactId,
        invoice_series_id: seriesId,
        billing_mode: billingMode,
        hourly_rate: hourlyRate === "" ? null : hourlyRate,
      });
      toast.success(t("create.created"));
      onOpenChange(false);
      router.push(`/projects/${created.id}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("create.error"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("list.new")}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="project-name">{tc("fields.name")}</Label>
            <Input
              id="project-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("create.namePlaceholder")}
              autoFocus
            />
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="project-code">{t("fields.code")}</Label>
            <Input
              id="project-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={tc("words.optional")}
            />
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="project-contact">{tc("fields.customer")}</Label>
            <Select value={contactId} onValueChange={setContactId}>
              <SelectTrigger id="project-contact" className="w-full">
                <SelectValue placeholder={t("create.noCustomer")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CONTACT}>{t("noCustomerInternal")}</SelectItem>
                {contacts.map((contact) => (
                  <SelectItem key={contact.id} value={contact.id}>
                    {contact.legal_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <InvoiceSeriesPreference project value={seriesId} onChange={setSeriesId} />
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="project-billing">{t("fields.billing")}</Label>
            <Select
              value={billingMode}
              onValueChange={(value) => setBillingMode(value as BillingMode)}
            >
              <SelectTrigger id="project-billing" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BILLING_MODES.map((mode) => (
                  <SelectItem key={mode} value={mode}>
                    {t(`billing.${mode}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="project-rate">{t("fields.hourlyRate")}</Label>
            <Input
              id="project-rate"
              type="number"
              min="0"
              step="0.01"
              value={hourlyRate}
              onChange={(e) => setHourlyRate(e.target.value)}
              placeholder={t("create.ratePlaceholder")}
              disabled={billingMode === "non_billable"}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {tc("actions.cancel")}
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? tc("states.creating") : t("create.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
