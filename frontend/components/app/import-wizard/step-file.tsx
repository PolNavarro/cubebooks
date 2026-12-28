"use client";

// Wizard step 1: pick the file, the destination account and (optionally) a
// saved import profile that skips the mapping step entirely.

import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { FileUp, Plus } from "lucide-react";
import { post, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { Spinner } from "@/components/ui/spinner";
import { STATEMENT_ACCEPT, STATEMENT_EXTENSIONS } from "@/lib/statement-files";
import { cn } from "@/lib/utils";
import { NONE, type Account, type ImportProfile } from "./types";

type StepFileProps = {
  accounts: Account[];
  profiles: ImportProfile[];
  accountId: string;
  onAccountChange: (id: string) => void;
  onAccountCreated: (account: Account) => void;
  profileId: string; // NONE = manual mapping
  onProfileChange: (id: string) => void;
  fileName: string | null;
  busy: boolean;
  onFile: (file: File) => void;
};

export function StepFile({
  accounts,
  profiles,
  accountId,
  onAccountChange,
  onAccountCreated,
  profileId,
  onProfileChange,
  fileName,
  busy,
  onFile,
}: StepFileProps) {
  const t = useTranslations("importWizard.file");
  const ready = Boolean(accountId) && !busy;

  function pick(file: File | undefined) {
    if (!file) return;
    if (!STATEMENT_EXTENSIONS.test(file.name)) {
      toast.error(t("unsupported"));
      return;
    }
    onFile(file);
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label>{t("account")}</Label>
          <div className="flex gap-2">
            <Select value={accountId} onValueChange={onAccountChange}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder={t("accountPlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                {accounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name} ({account.currency})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <NewAccountDialog onCreated={onAccountCreated} />
          </div>
        </div>
        <div className="space-y-1">
          <Label>{t("useProfile")}</Label>
          <Select value={profileId} onValueChange={onProfileChange}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t("noProfile")}</SelectItem>
              {profiles.map((profile) => (
                <SelectItem key={profile.id} value={profile.id}>
                  {profile.name}
                  {profile.bank_label ? ` (${profile.bank_label})` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {t("profileHint")}
          </p>
        </div>
      </div>

      {/* label htmlFor opens the picker natively — same pattern as the scanner
          page, so it works even if hydration breaks. Drag & drop is a bonus. */}
      <input
        id="import-wizard-file"
        type="file"
        accept={STATEMENT_ACCEPT}
        className="sr-only"
        disabled={!ready}
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <label
        htmlFor="import-wizard-file"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (ready) pick(e.dataTransfer.files?.[0]);
        }}
        className={cn(
          "flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-10 text-center transition-colors",
          ready
            ? "cursor-pointer hover:border-primary/50 hover:bg-muted/50"
            : "pointer-events-none opacity-60",
        )}
      >
        {busy ? <Spinner className="size-6" /> : <FileUp className="size-6 text-muted-foreground" />}
        <div className="text-sm font-medium">
          {busy
            ? t("analyzing")
            : fileName ?? (
                <>
                  <span className="md:hidden">{t("tap")}</span>
                  <span className="max-md:hidden">
                    {t("drop")}
                  </span>
                </>
              )}
        </div>
        <div className="text-xs text-muted-foreground">
          {accountId
            ? t("formats")
            : t("selectAccountFirst")}
        </div>
      </label>
    </div>
  );
}

function NewAccountDialog({ onCreated }: { onCreated: (account: Account) => void }) {
  const t = useTranslations("importWizard.account");
  const tc = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", currency: "EUR", iban: "" });
  const [saving, setSaving] = useState(false);

  async function create() {
    setSaving(true);
    try {
      const account = await post<Account>("/banking/accounts", {
        name: form.name,
        currency: form.currency,
        iban: form.iban || null,
      });
      toast.success(t("created"));
      setOpen(false);
      setForm({ name: "", currency: "EUR", iban: "" });
      onCreated(account);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="icon" aria-label={t("create")}>
          <Plus className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>{t("name")}</Label>
            <Input
              // i18n-ignore: example value, not copy
              placeholder="Wise EUR / MoraBanc…"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>{t("currency")}</Label>
              <Input
                value={form.currency}
                maxLength={3}
                onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
              />
            </div>
            <div className="space-y-1">
              <Label>IBAN</Label>
              <Input
                value={form.iban}
                onChange={(e) => setForm({ ...form, iban: e.target.value })}
              />
            </div>
          </div>
          <Button className="w-full" onClick={create} disabled={!form.name || saving}>
            {tc("actions.create")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
