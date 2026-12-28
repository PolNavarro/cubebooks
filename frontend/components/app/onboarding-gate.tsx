"use client";

// Full-screen onboarding for org-less accounts: while the user belongs to no
// organization, the app shell is replaced by a "create your first
// organization" card. The kind cards mirror the org-switcher create dialog.

import { useState, type ReactNode } from "react";
import { Building2, User } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { post, ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { OrgKind } from "@/components/app/org-switcher";
import type { SidebarUser } from "@/components/app/sidebar";

/** Options for the organization-kind cards (mirrors the org-switcher dialog);
 *  the texts are shell.organizations.{value} and {value}Description. */
const KIND_OPTIONS: { value: OrgKind; icon: typeof Building2 }[] = [
  { value: "business", icon: Building2 },
  { value: "personal", icon: User },
];

/** Two selectable organization-kind cards, styled like the org-switcher
 *  create dialog. Shared with the admin panel's create-organization dialog. */
export function OrgKindCards({
  value,
  onChange,
}: {
  value: OrgKind;
  onChange: (kind: OrgKind) => void;
}) {
  const t = useTranslations("shell.organizations");
  return (
    <div className="grid grid-cols-2 gap-2">
      {KIND_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "rounded-md border p-3 text-left transition-colors",
            value === option.value ? "border-primary bg-primary/5" : "hover:bg-muted/50",
          )}
        >
          <div className="flex items-center gap-1.5 text-sm font-medium">
            <option.icon className="size-4" />
            {t(option.value)}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{t(`${option.value}Description`)}</p>
        </button>
      ))}
    </div>
  );
}

export function OnboardingGate({
  me,
  children,
}: {
  me: SidebarUser;
  children: ReactNode;
}) {
  const t = useTranslations("shared.onboarding");
  const to = useTranslations("shell.organizations");
  const tc = useTranslations("common");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<OrgKind>("business");
  const [busy, setBusy] = useState(false);

  if (me.organizations.length > 0) return <>{children}</>;

  async function createOrg() {
    setBusy(true);
    try {
      // The backend makes the new organization the active one; a full reload
      // refetches /auth/me and drops the user into the regular app shell.
      await post("/orgs", { name: name.trim(), kind });
      window.location.reload();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : to("createError"));
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-muted/30 p-6">
      <div className="w-full max-w-md rounded-lg border bg-card p-6 shadow-sm">
        <h1 className="text-xl font-bold tracking-tight">{t("title")}</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {t("subtitle")}
        </p>
        <div className="mt-6 space-y-4">
          <div className="space-y-1">
            <Label>{tc("fields.type")}</Label>
            <OrgKindCards value={kind} onChange={setKind} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="onboarding-org-name">{tc("fields.name")}</Label>
            <Input
              id="onboarding-org-name"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && name.trim() && !busy) createOrg();
              }}
            />
          </div>
          <Button className="w-full" disabled={busy || !name.trim()} onClick={createOrg}>
            {busy ? tc("states.creating") : to("create")}
          </Button>
        </div>
      </div>
    </div>
  );
}
