"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { useFormat } from "@/hooks/use-format";
import { api, patch, post, put, ApiError } from "@/lib/api";
import { fullNavigate } from "@/lib/navigate";
import { DataTable, type Column } from "@/components/app/data-table";
import { LongText } from "@/components/app/long-text";
import { McpSettings } from "@/components/app/mcp-settings";
import { PdfDialog, type PdfTarget } from "@/components/app/pdf-dialog";
import { useTouchViewer } from "@/components/app/pdf-viewer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

type Company = {
  legal_name: string; tax_id: string; address: string; country: string;
  email: string; phone: string; bank_details: string;
  base_currency: string; invoice_footer: string; pdf_accent_color: string;
};
type AISettings = {
  model: string; monthly_budget_eur: number;
  confidence_review_threshold: number; extra_instructions: string;
  auto_approve_enabled: boolean; auto_approve_min_confidence: number;
};
type ReconSettings = {
  date_window_days: number; amount_tolerance_abs: number; amount_tolerance_pct: number;
  fuzzy_auto_threshold: number; fuzzy_margin: number; suggest_threshold: number;
  detect_transfers: boolean; group_matching: boolean; match_settled: boolean;
};
type ReconToggleKey = "detect_transfers" | "group_matching" | "match_settled";
type AccountantExport = {
  enabled: boolean; day_of_month: number; send_hour: number;
  recipients: string[]; include_sales: boolean; include_purchases: boolean;
  period: string; file_format: string;
};
type SmtpAccount = {
  id: string; name: string; host: string; port: number; use_tls: boolean;
  username: string; from_addr: string; reply_to: string | null;
  is_default: boolean; active: boolean;
};
type ImapAccount = {
  id: string; name: string; host: string; port: number; auth_kind: string;
  username: string; folder_inbox: string;
  poll_seconds: number; active: boolean; invoice_aliases: string[];
};
type Flag = { key: string; enabled: boolean };
type PdfTemplate = {
  id: string; name: string; html: string; css: string;
  version: number; is_default: boolean; active: boolean;
};
/** Editor working copy: id === null means "create new template". */
type TemplateDraft = {
  id: string | null; name: string; html: string; css: string;
  is_default: boolean; active: boolean;
};

function useSetting<T>(key: string): [T | null, (v: T) => void, () => Promise<void>] {
  const [value, setValue] = useState<T | null>(null);
  const tc = useTranslations("common");
  useEffect(() => {
    api<{ value: T }>(`/settings/values/${key}`).then((r) => setValue(r.value)).catch(console.error);
  }, [key]);
  const save = async () => {
    if (value == null) return;
    try {
      await put(`/settings/values/${key}`, value);
      toast.success(tc("states.saved"));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    }
  };
  return [value, setValue, save];
}

const subscribeNever = () => () => {};

/** True on touch devices that expose the native share sheet (iPhone, iPad,
 * Android). Desktop browsers keep the copy/download flows untouched. */
function useTouchShare(): boolean {
  return useSyncExternalStore(
    subscribeNever,
    () =>
      typeof navigator.share === "function" &&
      window.matchMedia("(pointer: coarse)").matches,
    () => false,
  );
}

/** Open the native share sheet. Returns false when it could not be shown, so
 * the caller can fall back; a sheet the user dismissed counts as handled. */
async function shareNative(data: ShareData): Promise<boolean> {
  try {
    await navigator.share(data);
    return true;
  } catch (err) {
    return err instanceof DOMException && err.name === "AbortError";
  }
}

// Native <select>: 16px text below md, otherwise iOS zooms the page on focus.
const NATIVE_SELECT_CLASS =
  "h-9 w-full rounded-md border bg-transparent px-3 text-base md:text-sm";

// Each tab is addressable at /settings/<slug>; the order here is the tab order.
// The first entry is the default rendered at the bare /settings URL.
const SETTINGS_TABS = [
  { slug: "empresa", labelKey: "company", Content: CompanyTab },
  { slug: "facturas", labelKey: "invoices", Content: InvoicesTab },
  { slug: "impuestos", labelKey: "catalog", Content: CatalogTab },
  { slug: "usuarios", labelKey: "users", Content: UsersTab },
  { slug: "mi-cuenta", labelKey: "account", Content: AccountTab },
  { slug: "email", labelKey: "email", Content: EmailTab },
  { slug: "ia", labelKey: "ai", Content: AITab },
  { slug: "conciliacion", labelKey: "recon", Content: ReconTab },
  { slug: "gestoria", labelKey: "accountant", Content: AccountantExportTab },
  { slug: "asistentes", labelKey: "assistants", Content: McpSettings },
  { slug: "modulos", labelKey: "modules", Content: FlagsTab },
] as const;

const DEFAULT_TAB = SETTINGS_TABS[0].slug;

export default function SettingsPage() {
  const t = useTranslations("settings.page");
  const pathname = usePathname();
  const router = useRouter();
  // The active tab is the last path segment; a bare /settings (or an unknown
  // slug) falls back to the first tab.
  const segment = pathname.replace(/^\/settings\/?/, "");
  const active = SETTINGS_TABS.some((item) => item.slug === segment) ? segment : DEFAULT_TAB;

  // The strip overflows on a phone: keep the active tab centred and fade the
  // right edge while there is more to scroll to.
  const stripRef = useRef<HTMLDivElement>(null);
  const [moreTabs, setMoreTabs] = useState(false);
  const updateMoreTabs = useCallback(() => {
    const strip = stripRef.current;
    if (!strip) return;
    setMoreTabs(strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 4);
  }, []);
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    // Scroll the strip itself instead of scrollIntoView(), which could also
    // move the page. A no-op when every tab fits (desktop).
    const tab = strip.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
    if (tab) {
      const stripBox = strip.getBoundingClientRect();
      const tabBox = tab.getBoundingClientRect();
      strip.scrollLeft += tabBox.left - stripBox.left - (stripBox.width - tabBox.width) / 2;
    }
    const observer = new ResizeObserver(updateMoreTabs);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [active, updateMoreTabs]);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <Tabs
        value={active}
        onValueChange={(slug) =>
          router.push(slug === DEFAULT_TAB ? "/settings" : `/settings/${slug}`)
        }
      >
        <div className="relative -mx-1">
          <div ref={stripRef} onScroll={updateMoreTabs} className="overflow-x-auto px-1">
            <TabsList className="w-max">
              {SETTINGS_TABS.map((item) => (
                <TabsTrigger key={item.slug} value={item.slug} className="max-md:px-3">
                  {t(`tabs.${item.labelKey}`)}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {moreTabs && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-linear-to-l from-background to-transparent md:hidden"
            />
          )}
        </div>
        {SETTINGS_TABS.map(({ slug, Content }) => (
          <TabsContent key={slug} value={slug}><Content /></TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

function Field({
  label, value, onChange, type = "text", inputMode, autoCapitalize, autoCorrect,
}: {
  label: string; value: string | number; onChange: (v: string) => void; type?: string;
  // On-screen keyboard hints; they change nothing with a hardware keyboard.
  inputMode?: React.ComponentProps<"input">["inputMode"];
  autoCapitalize?: React.ComponentProps<"input">["autoCapitalize"];
  autoCorrect?: "on" | "off";
}) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Input
        type={type}
        inputMode={inputMode}
        autoCapitalize={autoCapitalize}
        autoCorrect={autoCorrect}
        // Identifiers and hosts must not be spell-checked or "fixed" either.
        spellCheck={autoCorrect === "off" ? false : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function CompanyTab() {
  const [company, setCompany, save] = useSetting<Company>("company");
  const t = useTranslations("settings.company");
  const tc = useTranslations("common");
  if (!company) return null;
  return (
    <div className="max-w-2xl space-y-4">
    <Card>
      <CardHeader><CardTitle>{t("title")}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <Field label={t("legalName")} value={company.legal_name}
          onChange={(v) => setCompany({ ...company, legal_name: v })} />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="NRT" value={company.tax_id}
            autoCapitalize="characters" autoCorrect="off"
            onChange={(v) => setCompany({ ...company, tax_id: v })} />
          <Field label={tc("fields.country")} value={company.country}
            autoCapitalize="characters" autoCorrect="off"
            onChange={(v) => setCompany({ ...company, country: v.toUpperCase() })} />
          <Field label={t("baseCurrency")} value={company.base_currency}
            autoCapitalize="characters" autoCorrect="off"
            onChange={(v) => setCompany({ ...company, base_currency: v.toUpperCase() })} />
        </div>
        <Field label={tc("fields.address")} value={company.address}
          onChange={(v) => setCompany({ ...company, address: v })} />
        <div className="grid grid-cols-2 gap-3">
          <Field label={tc("fields.email")} type="email" value={company.email ?? ""}
            autoCapitalize="none" autoCorrect="off"
            onChange={(v) => setCompany({ ...company, email: v })} />
          <Field label={tc("fields.phone")} type="tel" value={company.phone ?? ""}
            onChange={(v) => setCompany({ ...company, phone: v })} />
        </div>
        <div className="space-y-1">
          <Label>{t("bankDetails")}</Label>
          <Textarea value={company.bank_details ?? ""}
            placeholder={t("bankDetailsPlaceholder")}
            onChange={(e) => setCompany({ ...company, bank_details: e.target.value })} />
        </div>
        <div className="space-y-1">
          <Label>{t("invoiceFooter")}</Label>
          <Textarea value={company.invoice_footer}
            onChange={(e) => setCompany({ ...company, invoice_footer: e.target.value })} />
        </div>
        <div className="space-y-1">
          <Label>{t("accentColor")}</Label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={company.pdf_accent_color || "#1a3a6b"}
              onChange={(e) => setCompany({ ...company, pdf_accent_color: e.target.value })}
              className="h-9 w-14 cursor-pointer rounded border"
            />
            <Input className="w-32" value={company.pdf_accent_color || ""}
              onChange={(e) => setCompany({ ...company, pdf_accent_color: e.target.value })} />
          </div>
        </div>
        <Button onClick={save}>{tc("actions.save")}</Button>
      </CardContent>
    </Card>
    <DangerZoneCard />
    </div>
  );
}

/** Delete the active organization: admin-only, type-the-name confirmation. */
function DangerZoneCard() {
  const [me, setMe] = useState<{
    role: string;
    active_organization_id: string | null;
    organizations: { id: string; name: string }[];
  } | null>(null);
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [deleting, setDeleting] = useState(false);
  const t = useTranslations("settings.danger");
  const tc = useTranslations("common");

  useEffect(() => {
    api<typeof me>("/auth/me").then(setMe).catch(console.error);
  }, []);

  if (!me || me.role !== "admin") return null;
  const active = me.organizations.find((o) => o.id === me.active_organization_id);
  if (!active) return null;
  const onlyOrg = me.organizations.length <= 1;

  async function destroy() {
    setDeleting(true);
    try {
      await api(`/orgs/${active!.id}`, { method: "DELETE" });
      toast.success(t("deleted", { name: active!.name }));
      fullNavigate("/");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
      setDeleting(false);
    }
  }

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="text-destructive">{t("title")}</CardTitle>
      </CardHeader>
      <CardContent className="flex items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">
          {t.rich("description", { name: active.name, b: (chunks) => <strong>{chunks}</strong> })}
        </p>
        <Button
          variant="destructive"
          disabled={onlyOrg}
          title={onlyOrg ? t("onlyOrganization") : undefined}
          onClick={() => {
            setConfirmation("");
            setOpen(true);
          }}
        >
          {t("delete")}
        </Button>
      </CardContent>

      {open && (
        <Dialog open onOpenChange={setOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{t("dialogTitle", { name: active.name })}</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                {t.rich("confirm", { name: active.name, b: (chunks) => <strong>{chunks}</strong> })}
              </p>
              <Input
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                placeholder={active.name}
              />
              <Button
                variant="destructive"
                className="w-full"
                disabled={confirmation !== active.name || deleting}
                onClick={destroy}
              >
                {deleting ? tc("states.deleting") : t("deleteForever")}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </Card>
  );
}

function InvoicesTab() {
  return (
    <div className="max-w-4xl space-y-4">
      <LogoCard />
      <PdfTemplatesCard />
    </div>
  );
}

function LogoCard() {
  // Bump the version to cache-bust the <img> after each upload.
  const [logoVersion, setLogoVersion] = useState(0);
  const [logoMissing, setLogoMissing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const t = useTranslations("settings.logo");
  const tc = useTranslations("common");

  async function upload(file: File) {
    const form = new FormData();
    form.append("file", file);
    setUploading(true);
    try {
      await api<{ ok: boolean; document_id: string }>("/settings/company/logo", {
        method: "POST",
        body: form,
      });
      toast.success(t("updated"));
      setLogoMissing(false);
      setLogoVersion((v) => v + 1);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    } finally {
      setUploading(false);
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle>{t("title")}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {logoMissing ? (
          <p className="text-sm text-muted-foreground">
            {t("empty")}
          </p>
        ) : (
          // Dynamic same-origin backend asset; next/image adds nothing here.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={logoVersion}
            src={`/api/settings/company/logo?v=${logoVersion}`}
            alt={t("alt")}
            className="max-h-24 rounded-lg border bg-white p-2"
            onError={() => setLogoMissing(true)}
          />
        )}
        <div className="max-w-sm space-y-1">
          {/* label htmlFor opens the native picker with zero JS dependencies */}
          <input
            id="company-logo-file"
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={uploading}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload(file);
              e.target.value = ""; // allow re-selecting the same file
            }}
          />
          <Button asChild variant="outline" disabled={uploading}>
            <label htmlFor="company-logo-file" className="cursor-pointer">
              {uploading ? tc("states.uploading") : t("upload")}
            </label>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function PdfTemplatesCard() {
  const [templates, setTemplates] = useState<PdfTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<TemplateDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  // The rendered preview, kept as a blob URL for the in-app viewer. A new tab
  // is not an option: window.open() after an await is blocked by Safari and
  // does nothing in an installed (standalone) app.
  const [preview, setPreview] = useState<PdfTarget>(null);
  const touch = useTouchViewer();
  const previewUrl = preview?.url;
  const t = useTranslations("settings.templates");
  const tc = useTranslations("common");
  // Release the blob when the preview is replaced, closed, or on unmount.
  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const refresh = useCallback(() => {
    api<PdfTemplate[]>("/settings/pdf-templates")
      .then(setTemplates)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);
  useEffect(refresh, [refresh]);

  async function openPreview(html: string, css: string, title: string) {
    setPreviewing(true);
    try {
      // Non-JSON responses come back as the raw Response object.
      const res = await post<Response>("/settings/pdf-templates/preview", { html, css });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (!touch) {
        // Desktop: the browser's own viewer in a new tab, as always.
        window.open(url, "_blank");
        // Release the blob once the new tab has had time to load it.
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        return;
      }
      // A phone cannot open a tab after an await: show it in the viewer.
      setPreview({ url, title });
    } catch (err) {
      // Local dev without WeasyPrint system libs returns 422 — surface it as a toast.
      toast.error(err instanceof ApiError ? err.message : t("previewFailed"));
    } finally {
      setPreviewing(false);
    }
  }

  async function previewActive() {
    // Prefer the default active template; fall back to any active one.
    const active =
      templates.find((tpl) => tpl.active && tpl.is_default) ?? templates.find((tpl) => tpl.active);
    if (active) {
      await openPreview(active.html, active.css, t("previewNamed", { name: active.name }));
      return;
    }
    // No usable template yet: preview the built-in defaults instead.
    try {
      const defaults = await api<{ html: string; css: string }>("/settings/pdf-templates/defaults");
      await openPreview(defaults.html, defaults.css, t("previewBuiltIn"));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    }
  }

  async function newTemplate() {
    try {
      const defaults = await api<{ html: string; css: string }>("/settings/pdf-templates/defaults");
      setDraft({
        id: null,
        name: "",
        html: defaults.html,
        css: defaults.css,
        is_default: templates.length === 0,
        active: true,
      });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    }
  }

  async function saveDraft() {
    if (!draft) return;
    const body = {
      name: draft.name,
      html: draft.html,
      css: draft.css,
      is_default: draft.is_default,
      active: draft.active,
    };
    setSaving(true);
    try {
      if (draft.id) await put(`/settings/pdf-templates/${draft.id}`, body);
      else await post("/settings/pdf-templates", body);
      toast.success(t("saved"));
      setDraft(null);
      refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    } finally {
      setSaving(false);
    }
  }

  const columns: Column<PdfTemplate>[] = [
    {
      key: "name",
      label: tc("fields.name"),
      render: (tpl) => (
        <span className="font-medium">
          <LongText text={tpl.name} className="max-w-44 lg:max-w-96" />
        </span>
      ),
    },
    { key: "version", label: t("version"), className: "w-24", render: (tpl) => `v${tpl.version}` },
    {
      key: "state",
      label: tc("fields.status"),
      className: "w-40",
      render: (tpl) => (
        <div className="flex gap-1">
          {tpl.is_default && <Badge variant="secondary">{t("badgeDefault")}</Badge>}
          {tpl.active ? <Badge>{t("badgeActive")}</Badge> : <Badge variant="outline">{t("badgeInactive")}</Badge>}
        </div>
      ),
    },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardAction className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={previewing || loading} onClick={previewActive}>
            {t("previewActive")}
          </Button>
          <Button size="sm" onClick={newTemplate}>{t("new")}</Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <DataTable
          columns={columns}
          rows={templates}
          loading={loading}
          emptyText={t("empty")}
          onRowClick={(tpl) =>
            setDraft({
              id: tpl.id, name: tpl.name, html: tpl.html, css: tpl.css,
              is_default: tpl.is_default, active: tpl.active,
            })
          }
        />
      </CardContent>

      <Dialog open={draft !== null} onOpenChange={(open) => { if (!open) setDraft(null); }}>
        <DialogContent className="sm:max-w-6xl">
          <DialogHeader>
            <DialogTitle>{draft?.id ? t("edit") : t("new")}</DialogTitle>
          </DialogHeader>
          {draft && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-end gap-4">
                <div className="flex-1 space-y-1">
                  <Label htmlFor="tpl-name">{tc("fields.name")}</Label>
                  <Input
                    id="tpl-name"
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </div>
                <div className="flex items-center gap-2 pb-2">
                  <Switch
                    id="tpl-default"
                    checked={draft.is_default}
                    onCheckedChange={(checked) => setDraft({ ...draft, is_default: checked })}
                  />
                  <Label htmlFor="tpl-default">{t("isDefault")}</Label>
                </div>
                <div className="flex items-center gap-2 pb-2">
                  <Switch
                    id="tpl-active"
                    checked={draft.active}
                    onCheckedChange={(checked) => setDraft({ ...draft, active: checked })}
                  />
                  <Label htmlFor="tpl-active">{t("isActive")}</Label>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="space-y-1">
                  {/* i18n-ignore */}
                  <Label htmlFor="tpl-html">HTML</Label>
                  <Textarea
                    id="tpl-html"
                    className="h-[30dvh] field-sizing-fixed resize-none font-mono md:h-[55vh]"
                    spellCheck={false}
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={draft.html}
                    onChange={(e) => setDraft({ ...draft, html: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  {/* i18n-ignore */}
                  <Label htmlFor="tpl-css">CSS</Label>
                  <Textarea
                    id="tpl-css"
                    className="h-[30dvh] field-sizing-fixed resize-none font-mono md:h-[55vh]"
                    spellCheck={false}
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={draft.css}
                    onChange={(e) => setDraft({ ...draft, css: e.target.value })}
                  />
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={previewing || !draft}
              onClick={() =>
                draft &&
                openPreview(
                  draft.html,
                  draft.css,
                  draft.name.trim() ? t("previewNamed", { name: draft.name.trim() }) : t("preview"),
                )}
            >
              {t("preview")}
            </Button>
            <Button disabled={saving || !draft?.name.trim()} onClick={saveDraft}>
              {tc("actions.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* After the editor dialog so it stacks on top when opened from it. */}
      <PdfDialog
        target={preview}
        onClose={() => {
          if (preview) URL.revokeObjectURL(preview.url);
          setPreview(null);
        }}
      />
    </Card>
  );
}

function EmailTab() {
  // Single account each: the [0] row (if any) is edited in place. Empty string
  // in the password/secret field means "keep the stored secret" on save.
  const [smtp, setSmtp] = useState<SmtpAccount | null>(null);
  const [imap, setImap] = useState<ImapAccount | null>(null);
  const [smtpForm, setSmtpForm] = useState({
    name: "", host: "", port: "587", username: "", password: "", from_addr: "",
  });
  const [imapForm, setImapForm] = useState({
    name: "", host: "", username: "", secret: "", aliases: "",
  });
  const [smtpBusy, setSmtpBusy] = useState(false);
  const [imapBusy, setImapBusy] = useState(false);
  const t = useTranslations("settings.email");
  const tc = useTranslations("common");

  const refresh = useCallback(() => {
    api<SmtpAccount[]>("/settings/smtp").then((rows) => {
      const row = rows[0] ?? null;
      setSmtp(row);
      // Prepopulate from the stored row; leave the password blank so a save
      // without retyping it preserves the encrypted secret on the backend.
      if (row) {
        setSmtpForm({
          name: row.name, host: row.host, port: String(row.port),
          username: row.username, password: "", from_addr: row.from_addr,
        });
      }
    }).catch(console.error);
    api<ImapAccount[]>("/settings/imap").then((rows) => {
      const row = rows[0] ?? null;
      setImap(row);
      if (row) {
        setImapForm({
          name: row.name, host: row.host, username: row.username, secret: "",
          // Prepopulate so editing doesn't silently wipe the configured aliases.
          aliases: (row.invoice_aliases ?? []).join("\n"),
        });
      }
    }).catch(console.error);
  }, []);
  useEffect(refresh, [refresh]);

  async function testConnection(kind: "smtp" | "imap", id: string) {
    const result = await post<{ ok: boolean; error?: string }>(`/settings/${kind}/${id}/test`);
    if (result.ok) toast.success(t("connectionOk"));
    else toast.error(t("connectionFailed", { error: result.error ?? "" }));
  }

  async function saveSmtp() {
    setSmtpBusy(true);
    try {
      const payload = {
        ...smtpForm, port: Number(smtpForm.port),
        is_default: true, active: true,
        // Omit the password when blank so the backend keeps the stored secret.
        password: smtpForm.password || undefined,
      };
      if (smtp) await put(`/settings/smtp/${smtp.id}`, payload);
      else await post("/settings/smtp", payload);
      toast.success(smtp ? t("smtpSaved") : t("smtpCreated"));
      refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    } finally {
      setSmtpBusy(false);
    }
  }

  async function saveImap() {
    setImapBusy(true);
    try {
      const { aliases, ...rest } = imapForm;
      const payload = {
        ...rest,
        secret: imapForm.secret || undefined,
        // Split on newlines/commas; trim and drop empties (backend re-normalizes).
        invoice_aliases: aliases.split(/[\n,]/).map((s) => s.trim()).filter(Boolean),
      };
      if (imap) await put(`/settings/imap/${imap.id}`, payload);
      else await post("/settings/imap", payload);
      toast.success(imap ? t("imapSaved") : t("imapAdded"));
      refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    } finally {
      setImapBusy(false);
    }
  }

  return (
    <div className="grid max-w-5xl grid-cols-1 gap-4 md:grid-cols-2">
      <Card>
        <CardHeader><CardTitle>{t("smtpTitle")}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2">
            <Field label={tc("fields.name")} value={smtpForm.name}
              onChange={(v) => setSmtpForm({ ...smtpForm, name: v })} />
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <Field label={t("host")} value={smtpForm.host}
                  inputMode="url" autoCapitalize="none" autoCorrect="off"
                  onChange={(v) => setSmtpForm({ ...smtpForm, host: v })} />
              </div>
              <Field label={t("port")} value={smtpForm.port} inputMode="numeric"
                onChange={(v) => setSmtpForm({ ...smtpForm, port: v })} />
            </div>
            <Field label={t("username")} value={smtpForm.username}
              inputMode="email" autoCapitalize="none" autoCorrect="off"
              onChange={(v) => setSmtpForm({ ...smtpForm, username: v })} />
            <Field
              label={smtp ? t("passwordKeep") : tc("fields.password")}
              type="password" value={smtpForm.password}
              onChange={(v) => setSmtpForm({ ...smtpForm, password: v })} />
            <Field label={t("from")} value={smtpForm.from_addr}
              inputMode="email" autoCapitalize="none" autoCorrect="off"
              onChange={(v) => setSmtpForm({ ...smtpForm, from_addr: v })} />
            <div className="flex gap-2">
              {/* On edit only the host is required; a blank password preserves the secret. */}
              <Button size="sm" disabled={smtpBusy || !smtpForm.host || (!smtp && !smtpForm.password)}
                onClick={saveSmtp}>
                {smtp ? tc("actions.save") : t("addSmtp")}
              </Button>
              {smtp && (
                <Button size="sm" variant="outline" onClick={() => testConnection("smtp", smtp.id)}>
                  {t("test")}
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t("imapTitle")}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2">
            <Field label={tc("fields.name")} value={imapForm.name}
              onChange={(v) => setImapForm({ ...imapForm, name: v })} />
            <Field label={t("host")} value={imapForm.host}
              inputMode="url" autoCapitalize="none" autoCorrect="off"
              onChange={(v) => setImapForm({ ...imapForm, host: v })} />
            <Field label={t("username")} value={imapForm.username}
              inputMode="email" autoCapitalize="none" autoCorrect="off"
              onChange={(v) => setImapForm({ ...imapForm, username: v })} />
            <Field
              label={imap ? t("appPasswordKeep") : t("appPassword")}
              type="password" value={imapForm.secret}
              onChange={(v) => setImapForm({ ...imapForm, secret: v })} />
            <div className="space-y-1">
              <Label>{t("aliases")}</Label>
              <Textarea rows={3} value={imapForm.aliases}
                inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                placeholder={t("aliasesPlaceholder")}
                onChange={(e) => setImapForm({ ...imapForm, aliases: e.target.value })} />
            </div>
            <div className="flex gap-2">
              <Button size="sm" disabled={imapBusy || !imapForm.host || (!imap && !imapForm.secret)}
                onClick={saveImap}>
                {imap ? tc("actions.save") : t("addMailbox")}
              </Button>
              {imap && (
                <Button size="sm" variant="outline" onClick={() => testConnection("imap", imap.id)}>
                  {t("test")}
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function AITab() {
  const [ai, setAI, save] = useSetting<AISettings>("ai");
  const [spend, setSpend] = useState<{ month_spent_eur: number; monthly_budget_eur: number } | null>(null);
  const [models, setModels] = useState<{ id: string; display_name: string }[]>([]);
  const t = useTranslations("settings.ai");
  const tc = useTranslations("common");
  const format = useFormat();
  useEffect(() => {
    api<{ month_spent_eur: number; monthly_budget_eur: number }>("/ai/spend")
      .then(setSpend).catch(console.error);
    api<{ id: string; display_name: string }[]>("/ai/models")
      .then(setModels).catch(console.error);
  }, []);
  if (!ai) return null;
  // Keep the currently-saved model selectable even if it's not in the fetched list.
  const modelInList = models.some((m) => m.id === ai.model);
  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>
          {t("title")}
          {spend && (
            <span className="ml-3 text-sm font-normal text-muted-foreground">
              {t("spend", {
                spent: format.money(spend.month_spent_eur),
                budget: format.number(spend.monthly_budget_eur, {
                  style: "currency", currency: "EUR",
                  minimumFractionDigits: 0, maximumFractionDigits: 0,
                }),
              })}
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1">
          <Label>{t("model")}</Label>
          <select
            className={NATIVE_SELECT_CLASS}
            value={ai.model}
            onChange={(e) => setAI({ ...ai, model: e.target.value })}
          >
            {ai.model && !modelInList && <option value={ai.model}>{ai.model}</option>}
            {models.map((m) => (
              <option key={m.id} value={m.id}>{m.display_name}</option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("monthlyBudget")} type="number" value={ai.monthly_budget_eur}
            onChange={(v) => setAI({ ...ai, monthly_budget_eur: Number(v) })} />
          <Field label={t("confidenceThreshold")} type="number" value={ai.confidence_review_threshold}
            onChange={(v) => setAI({ ...ai, confidence_review_threshold: Number(v) })} />
        </div>
        <div className="space-y-1">
          <Label>{t("extraInstructions")}</Label>
          <Textarea placeholder={t("extraInstructionsPlaceholder")}
            value={ai.extra_instructions}
            onChange={(e) => setAI({ ...ai, extra_instructions: e.target.value })} />
        </div>
        <div className="space-y-3 border-t pt-3">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label>{t("autoApprove")}</Label>
              <p className="text-xs text-muted-foreground">
                {t("autoApproveHelp")}
              </p>
            </div>
            <Switch
              checked={ai.auto_approve_enabled}
              onCheckedChange={(checked) => setAI({ ...ai, auto_approve_enabled: checked })}
              aria-label={t("autoApprove")}
            />
          </div>
          <Field label={t("autoApproveMin")} type="number"
            value={ai.auto_approve_min_confidence}
            onChange={(v) => setAI({ ...ai, auto_approve_min_confidence: Number(v) })} />
        </div>
        <Button onClick={save}>{tc("actions.save")}</Button>
      </CardContent>
    </Card>
  );
}

function ReconTab() {
  const [cfg, setCfg, save] = useSetting<ReconSettings>("reconciliation");
  const t = useTranslations("settings.recon");
  const tc = useTranslations("common");
  if (!cfg) return null;
  const fields: [Exclude<keyof ReconSettings, ReconToggleKey>, string][] = [
    ["date_window_days", t("dateWindow")],
    ["amount_tolerance_abs", t("toleranceAbs")],
    ["amount_tolerance_pct", t("tolerancePct")],
    ["fuzzy_auto_threshold", t("autoThreshold")],
    ["fuzzy_margin", t("margin")],
    ["suggest_threshold", t("suggestThreshold")],
  ];
  const toggles: [ReconToggleKey, string, string][] = [
    ["detect_transfers", t("detectTransfers"), t("detectTransfersHelp")],
    ["group_matching", t("groupMatching"), t("groupMatchingHelp")],
    ["match_settled", t("matchSettled"), t("matchSettledHelp")],
  ];
  return (
    <Card className="max-w-2xl">
      <CardHeader><CardTitle>{t("title")}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          {fields.map(([key, label]) => (
            <Field key={key} label={label} type="number" value={cfg[key]}
              onChange={(v) => setCfg({ ...cfg, [key]: Number(v) })} />
          ))}
        </div>
        <div className="space-y-3 border-t pt-3">
          {toggles.map(([key, label, description]) => (
            <div key={key} className="flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <Label>{label}</Label>
                <p className="text-xs text-muted-foreground">{description}</p>
              </div>
              <Switch
                checked={cfg[key]}
                onCheckedChange={(checked) => setCfg({ ...cfg, [key]: checked })}
                aria-label={label}
              />
            </div>
          ))}
        </div>
        <Button onClick={save}>{tc("actions.save")}</Button>
      </CardContent>
    </Card>
  );
}

function AccountantExportTab() {
  const [cfg, setCfg, save] = useSetting<AccountantExport>("accountant_export");
  const t = useTranslations("settings.accountant");
  const tc = useTranslations("common");
  if (!cfg) return null;
  const toggles: [Extract<keyof AccountantExport, "include_sales" | "include_purchases">, string, string][] = [
    ["include_sales", t("includeSales"), t("includeSalesHelp")],
    ["include_purchases", t("includePurchases"), t("includePurchasesHelp")],
  ];
  return (
    <Card className="max-w-2xl">
      <CardHeader><CardTitle>{t("title")}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <Label>{t("enable")}</Label>
            <p className="text-xs text-muted-foreground">
              {t("enableHelp")}
            </p>
          </div>
          <Switch
            checked={cfg.enabled}
            onCheckedChange={(checked) => setCfg({ ...cfg, enabled: checked })}
            aria-label={t("enable")}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("dayOfMonth")} type="number" inputMode="numeric"
            value={cfg.day_of_month}
            onChange={(v) => setCfg({ ...cfg, day_of_month: Number(v) })} />
          <Field label={t("sendHour")} type="number" inputMode="numeric"
            value={cfg.send_hour}
            onChange={(v) => setCfg({ ...cfg, send_hour: Number(v) })} />
        </div>
        <div className="space-y-1">
          <Label>{t("recipients")}</Label>
          <Textarea
            rows={3}
            inputMode="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={cfg.recipients.join("\n")}
            placeholder={t("recipientsPlaceholder")}
            onChange={(e) =>
              setCfg({
                ...cfg,
                recipients: e.target.value
                  .split("\n")
                  .map((s) => s.trim())
                  .filter(Boolean),
              })}
          />
        </div>
        <div className="space-y-3 border-t pt-3">
          {toggles.map(([key, label, description]) => (
            <div key={key} className="flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <Label>{label}</Label>
                <p className="text-xs text-muted-foreground">{description}</p>
              </div>
              <Switch
                checked={cfg[key]}
                onCheckedChange={(checked) => setCfg({ ...cfg, [key]: checked })}
                aria-label={label}
              />
            </div>
          ))}
          <div className="space-y-1">
            <Label>{t("fileFormat")}</Label>
            <select
              className={NATIVE_SELECT_CLASS}
              value={cfg.file_format}
              onChange={(e) => setCfg({ ...cfg, file_format: e.target.value })}
            >
              <option value="csv">CSV</option>
              {/* i18n-ignore */}
              <option value="xlsx">Excel (XLSX)</option>
            </select>
          </div>
        </div>
        <Button onClick={save}>{tc("actions.save")}</Button>
      </CardContent>
    </Card>
  );
}

function FlagsTab() {
  const [flags, setFlags] = useState<Flag[]>([]);
  const t = useTranslations("settings.modules");
  const refresh = useCallback(() => {
    api<Flag[]>("/settings/flags").then(setFlags).catch(console.error);
  }, []);
  useEffect(refresh, [refresh]);

  return (
    <Card className="max-w-xl">
      <CardHeader><CardTitle>{t("title")}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {flags.map((flag) => (
          <div key={flag.key} className="flex items-center justify-between">
            <Label>{t.has(`flags.${flag.key}`) ? t(`flags.${flag.key}`) : flag.key}</Label>
            <Switch checked={flag.enabled}
              onCheckedChange={async (checked) => {
                await put(`/settings/flags/${flag.key}?enabled=${checked}`, {});
                refresh();
              }} />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

// ---- Catalog: taxes, payment methods, number series, categories ----------------

type Tax = {
  id: string; name: string; rate: string; kind: string; is_default: boolean;
};
type PaymentMethod = {
  id: string; name: string; kind: string; instructions: string | null;
  is_default: boolean; active: boolean;
};
type Series = {
  id: string; doc_type: string; prefix: string; format: string;
  next_number: number; year_reset: boolean; is_default: boolean;
};
type Category = {
  id: string; name: string; kind: "income" | "expense"; account_code: string | null;
};

const PAYMENT_METHOD_KINDS = ["transfer", "card", "direct_debit", "paypal", "cash", "other"];

function CatalogTab() {
  const [taxes, setTaxes] = useState<Tax[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [series, setSeries] = useState<Series[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [editingTax, setEditingTax] = useState<Partial<Tax> | null>(null);
  const [editingMethod, setEditingMethod] = useState<Partial<PaymentMethod> | null>(null);
  const [editingCategory, setEditingCategory] = useState<Partial<Category> | null>(null);
  const t = useTranslations("settings.catalog");
  const tc = useTranslations("common");
  const kindLabel = (kind: string) =>
    PAYMENT_METHOD_KINDS.includes(kind) ? t(`paymentKinds.${kind}`) : kind;

  const refresh = useCallback(() => {
    api<Tax[]>("/catalog/taxes").then(setTaxes).catch(console.error);
    api<PaymentMethod[]>("/catalog/payment-methods").then(setPaymentMethods).catch(console.error);
    api<Series[]>("/catalog/series").then(setSeries).catch(console.error);
    api<Category[]>("/catalog/categories").then(setCategories).catch(console.error);
  }, []);
  useEffect(refresh, [refresh]);

  async function saveTax() {
    if (!editingTax?.name) return;
    const body = {
      name: editingTax.name, rate: editingTax.rate ?? "0",
      kind: editingTax.kind ?? "igi", is_default: editingTax.is_default ?? false,
    };
    try {
      if (editingTax.id) await put(`/catalog/taxes/${editingTax.id}`, body);
      else await post("/catalog/taxes", body);
      toast.success(t("taxSaved"));
      setEditingTax(null);
      refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    }
  }

  async function savePaymentMethod() {
    if (!editingMethod?.name) return;
    const body = {
      name: editingMethod.name,
      kind: editingMethod.kind ?? "transfer",
      instructions: editingMethod.instructions || null,
      is_default: editingMethod.is_default ?? false,
    };
    try {
      if (editingMethod.id) await put(`/catalog/payment-methods/${editingMethod.id}`, body);
      else await post("/catalog/payment-methods", body);
      toast.success(t("methodSaved"));
      setEditingMethod(null);
      refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    }
  }

  async function archivePaymentMethod() {
    if (!editingMethod?.id) return;
    try {
      await post(`/catalog/payment-methods/${editingMethod.id}/archive`);
      toast.success(t("methodArchived"));
      setEditingMethod(null);
      refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    }
  }

  async function saveCategory() {
    if (!editingCategory?.name) return;
    const body = {
      name: editingCategory.name, kind: editingCategory.kind ?? "expense",
      account_code: editingCategory.account_code || null,
    };
    try {
      if (editingCategory.id) await put(`/catalog/categories/${editingCategory.id}`, body);
      else await post("/catalog/categories", body);
      toast.success(t("categorySaved"));
      setEditingCategory(null);
      refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    }
  }

  return (
    <div className="max-w-4xl space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("taxes")}</CardTitle>
          <CardAction>
            <Button size="sm" onClick={() => setEditingTax({})}>{t("newTax")}</Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          <DataTable<Tax>
            columns={[
              {
                key: "name", label: tc("fields.name"),
                render: (tax) => <LongText text={tax.name} className="max-w-40 lg:max-w-96" />,
              },
              { key: "rate", label: t("rate"), render: (tax) => `${Number(tax.rate)}%` },
              { key: "kind", label: t("taxClass") },
              {
                key: "is_default", label: t("isDefault"),
                render: (tax) => (tax.is_default ? <Badge>{tc("words.yes")}</Badge> : null),
              },
            ]}
            rows={taxes}
            onRowClick={(tax) => setEditingTax(tax)}
            emptyText={t("noTaxes")}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("methods")}</CardTitle>
          <CardAction>
            <Button size="sm" onClick={() => setEditingMethod({})}>{t("newMethodShort")}</Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          <DataTable<PaymentMethod>
            columns={[
              {
                key: "name", label: tc("fields.name"),
                render: (m) => <LongText text={m.name} className="max-w-52 lg:max-w-96" />,
              },
              {
                key: "kind", label: tc("fields.type"),
                render: (m) => kindLabel(m.kind),
              },
              {
                key: "is_default", label: t("isDefault"), showFrom: "lg",
                render: (m) => (m.is_default ? <Badge>{tc("words.yes")}</Badge> : null),
                // The cell is empty for non-default methods; spell it out.
                tooltip: (m) => (m.is_default ? tc("words.yes") : tc("words.no")),
              },
              {
                key: "active", label: tc("fields.status"),
                render: (m) =>
                  m.active
                    ? <Badge>{t("active")}</Badge>
                    : <Badge variant="outline">{t("archived")}</Badge>,
              },
            ]}
            rows={paymentMethods}
            onRowClick={(m) => setEditingMethod(m)}
            emptyText={t("noMethods")}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t("series")}</CardTitle></CardHeader>
        <CardContent>
          <DataTable<Series>
            columns={[
              {
                key: "doc_type", label: t("document"),
                render: (row) =>
                  t.has(`docTypes.${row.doc_type}`) ? t(`docTypes.${row.doc_type}`) : row.doc_type,
              },
              { key: "prefix", label: t("prefix") },
              { key: "format", label: t("format") },
              { key: "next_number", label: t("nextNumber") },
              {
                key: "year_reset", label: t("yearReset"), showFrom: "lg",
                render: (row) => (row.year_reset ? tc("words.yes") : tc("words.no")),
              },
            ]}
            rows={series}
            emptyText={t("noSeries")}
          />
          <p className="mt-2 text-xs text-muted-foreground">
            {t("seriesHelp")}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("categories")}</CardTitle>
          <CardAction>
            <Button size="sm" onClick={() => setEditingCategory({})}>{t("newCategory")}</Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          <DataTable<Category>
            columns={[
              {
                key: "name", label: tc("fields.name"),
                render: (c) => <LongText text={c.name} className="max-w-56 lg:max-w-96" />,
              },
              {
                key: "kind", label: tc("fields.type"),
                render: (c) => (c.kind === "income" ? t("income") : t("expense")),
              },
              { key: "account_code", label: t("ledgerAccount") },
            ]}
            rows={categories}
            onRowClick={(c) => setEditingCategory(c)}
            emptyText={t("noCategories")}
          />
        </CardContent>
      </Card>

      {editingTax && (
        <Dialog open onOpenChange={() => setEditingTax(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{editingTax.id ? t("editTax") : t("newTax")}</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <Field label={tc("fields.name")} value={editingTax.name ?? ""}
                onChange={(v) => setEditingTax({ ...editingTax, name: v })} />
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("rate")} type="number" value={editingTax.rate ?? "0"}
                  onChange={(v) => setEditingTax({ ...editingTax, rate: v })} />
                <div className="space-y-1">
                  <Label>{t("taxClass")}</Label>
                  <select
                    className={NATIVE_SELECT_CLASS}
                    value={editingTax.kind ?? "igi"}
                    onChange={(e) => setEditingTax({ ...editingTax, kind: e.target.value })}
                  >
                    <option value="igi">IGI</option>
                    <option value="vat">{t("vat")}</option>
                    <option value="withholding">{t("withholding")}</option>
                    <option value="other">{t("other")}</option>
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <Label>{t("defaultTax")}</Label>
                <Switch checked={editingTax.is_default ?? false}
                  onCheckedChange={(v) => setEditingTax({ ...editingTax, is_default: v })} />
              </div>
              <Button className="w-full" onClick={saveTax}>{tc("actions.save")}</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {editingMethod && (
        <Dialog open onOpenChange={() => setEditingMethod(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>
                {editingMethod.id ? t("editMethod") : t("newMethod")}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <Field label={tc("fields.name")} value={editingMethod.name ?? ""}
                onChange={(v) => setEditingMethod({ ...editingMethod, name: v })} />
              <div className="space-y-1">
                <Label>{tc("fields.type")}</Label>
                <select
                  className={NATIVE_SELECT_CLASS}
                  value={editingMethod.kind ?? "transfer"}
                  onChange={(e) => setEditingMethod({ ...editingMethod, kind: e.target.value })}
                >
                  {PAYMENT_METHOD_KINDS.map((value) => (
                    <option key={value} value={value}>{kindLabel(value)}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>{t("instructions")}</Label>
                <Textarea
                  placeholder={t("instructionsPlaceholder")}
                  value={editingMethod.instructions ?? ""}
                  onChange={(e) =>
                    setEditingMethod({ ...editingMethod, instructions: e.target.value })}
                />
              </div>
              <div className="flex items-center justify-between">
                <Label>{t("defaultMethod")}</Label>
                <Switch checked={editingMethod.is_default ?? false}
                  onCheckedChange={(v) => setEditingMethod({ ...editingMethod, is_default: v })} />
              </div>
              <Button className="w-full" onClick={savePaymentMethod}>{tc("actions.save")}</Button>
              {editingMethod.id && editingMethod.active && (
                <Button variant="outline" className="w-full" onClick={archivePaymentMethod}>
                  {t("archive")}
                </Button>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}

      {editingCategory && (
        <Dialog open onOpenChange={() => setEditingCategory(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>
                {editingCategory.id ? t("editCategory") : t("newCategory")}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <Field label={tc("fields.name")} value={editingCategory.name ?? ""}
                onChange={(v) => setEditingCategory({ ...editingCategory, name: v })} />
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>{tc("fields.type")}</Label>
                  <select
                    className={NATIVE_SELECT_CLASS}
                    value={editingCategory.kind ?? "expense"}
                    onChange={(e) =>
                      setEditingCategory({
                        ...editingCategory,
                        kind: e.target.value as Category["kind"],
                      })}
                  >
                    <option value="expense">{t("expense")}</option>
                    <option value="income">{t("income")}</option>
                  </select>
                </div>
                <Field label={t("ledgerAccount")} inputMode="numeric"
                  value={editingCategory.account_code ?? ""}
                  onChange={(v) => setEditingCategory({ ...editingCategory, account_code: v })} />
              </div>
              <Button className="w-full" onClick={saveCategory}>{tc("actions.save")}</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

// ---- Users: organization members and invitations -------------------------------

type Member = { id: string; user_id: string; name: string; email: string; role: string };
type Invitation = { id: string; email: string; role: string };
type InviteResult = {
  id: string; email: string; role: string; token: string;
  invite_url: string; email_sent: boolean;
};

const ROLES = ["admin", "accountant", "readonly"];

function RoleSelect({
  value, onChange, disabled, id,
}: {
  value: string; onChange: (role: string) => void; disabled?: boolean; id?: string;
}) {
  const t = useTranslations("settings.users");
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} size="sm" className="w-40">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {ROLES.map((role) => (
          <SelectItem key={role} value={role}>{t(`roles.${role}`)}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function UsersTab() {
  const [me, setMe] = useState<{ role: string } | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [resettingTotp, setResettingTotp] = useState<Member | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("accountant");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteResult, setInviteResult] = useState<InviteResult | null>(null);
  const touchShare = useTouchShare();
  const t = useTranslations("settings.users");
  const tc = useTranslations("common");

  const isAdmin = me?.role === "admin";

  const refresh = useCallback(() => {
    api<Member[]>("/orgs/current/members")
      .then(setMembers)
      .catch(console.error)
      .finally(() => setLoading(false));
    api<Invitation[]>("/orgs/current/invitations").then(setInvitations).catch(console.error);
  }, []);
  useEffect(() => {
    api<{ role: string }>("/auth/me").then(setMe).catch(console.error);
    refresh();
  }, [refresh]);

  async function changeRole(member: Member, role: string) {
    try {
      await patch(`/orgs/current/members/${member.id}`, { role });
      toast.success(t("roleUpdated"));
      refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("roleFailed"));
    }
  }

  async function removeMember() {
    if (!removing) return;
    setRemoveBusy(true);
    try {
      await api(`/orgs/current/members/${removing.id}`, { method: "DELETE" });
      toast.success(t("memberRemoved"));
      setRemoving(null);
      refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("removeFailed"));
    } finally {
      setRemoveBusy(false);
    }
  }

  async function resetTotp() {
    if (!resettingTotp) return;
    setResetBusy(true);
    try {
      await post(`/users/${resettingTotp.user_id}/reset-totp`);
      toast.success(t("totpReset"));
      setResettingTotp(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("totpResetFailed"));
    } finally {
      setResetBusy(false);
    }
  }

  async function revokeInvitation(id: string) {
    try {
      await api(`/orgs/current/invitations/${id}`, { method: "DELETE" });
      toast.success(t("revoked"));
      refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("revokeFailed"));
    }
  }

  async function sendInvite() {
    setInviteBusy(true);
    try {
      const result = await post<InviteResult>("/orgs/current/invitations", {
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      setInviteResult(result);
      refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("inviteFailed"));
    } finally {
      setInviteBusy(false);
    }
  }

  async function copyInviteUrl() {
    if (!inviteResult) return;
    try {
      await navigator.clipboard.writeText(inviteResult.invite_url);
      toast.success(t("linkCopied"));
    } catch {
      toast.error(t("linkCopyFailed"));
    }
  }

  async function shareInviteUrl() {
    if (!inviteResult) return;
    const shared = await shareNative({
      title: t("shareTitle"),
      url: inviteResult.invite_url,
    });
    if (!shared) await copyInviteUrl();
  }

  const memberColumns: Column<Member>[] = [
    {
      key: "name",
      label: tc("fields.name"),
      render: (m) => (
        <span className="font-medium">
          <LongText text={m.name} className="max-w-40 xl:max-w-56" />
        </span>
      ),
    },
    {
      key: "email",
      label: tc("fields.email"),
      showFrom: "lg",
      render: (m) => <LongText text={m.email} className="max-w-60 xl:max-w-80" />,
    },
    {
      key: "role",
      label: t("role"),
      className: "w-48",
      render: (m) => (
        <RoleSelect value={m.role} disabled={!isAdmin} onChange={(role) => changeRole(m, role)} />
      ),
    },
    {
      key: "actions",
      label: "",
      className: "w-12 text-right",
      render: (m) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" disabled={!isAdmin}>
              <MoreHorizontal />
              <span className="sr-only">{tc("fields.actions")}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setResettingTotp(m)}>
              {t("resetTotp")}
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(m)}>
              {t("removeFromOrg")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  const invitationColumns: Column<Invitation>[] = [
    {
      key: "email",
      label: tc("fields.email"),
      render: (i) => <LongText text={i.email} className="max-w-44 lg:max-w-96" />,
    },
    {
      key: "role",
      label: t("role"),
      className: "w-40",
      render: (i) => (ROLES.includes(i.role) ? t(`roles.${i.role}`) : i.role),
    },
    {
      key: "actions",
      label: "",
      className: "w-24 text-right",
      render: (i) => (
        <Button size="sm" variant="outline" disabled={!isAdmin}
          onClick={() => revokeInvitation(i.id)}>
          {t("revoke")}
        </Button>
      ),
    },
  ];

  return (
    <div className="max-w-4xl space-y-4">
      <Card>
        <CardHeader><CardTitle>{t("members")}</CardTitle></CardHeader>
        <CardContent>
          <DataTable columns={memberColumns} rows={members} loading={loading}
            emptyText={t("noMembers")} />
          {!isAdmin && (
            <p className="mt-2 text-xs text-muted-foreground">
              {t("adminsOnly")}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("pendingInvitations")}</CardTitle>
          <CardAction>
            <Button size="sm" disabled={!isAdmin}
              onClick={() => {
                setInviteEmail("");
                setInviteRole("accountant");
                setInviteResult(null);
                setInviteOpen(true);
              }}>
              {t("invite")}
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          <DataTable columns={invitationColumns} rows={invitations}
            emptyText={t("noInvitations")} />
        </CardContent>
      </Card>

      {/* Remove-member confirmation */}
      <Dialog open={removing !== null} onOpenChange={(open) => { if (!open) setRemoving(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("removeTitle")}</DialogTitle>
            <DialogDescription>
              {t("removeConfirm", { name: removing?.name ?? "", email: removing?.email ?? "" })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(null)}>{tc("actions.cancel")}</Button>
            <Button variant="destructive" disabled={removeBusy} onClick={removeMember}>
              {tc("actions.remove")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Last resort for a member locked out of their own account: they lost
          both the authenticator and every recovery code. */}
      <Dialog open={resettingTotp !== null}
        onOpenChange={(open) => { if (!open) setResettingTotp(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("resetTotp")}</DialogTitle>
            <DialogDescription>
              {t("resetTotpConfirm", {
                name: resettingTotp?.name ?? "", email: resettingTotp?.email ?? "",
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResettingTotp(null)}>{tc("actions.cancel")}</Button>
            <Button variant="destructive" disabled={resetBusy} onClick={resetTotp}>
              {tc("actions.reset")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Invite dialog: form first, then the created invitation inline */}
      <Dialog open={inviteOpen}
        onOpenChange={(open) => { setInviteOpen(open); if (!open) setInviteResult(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("invite")}</DialogTitle>
            <DialogDescription>
              {t("inviteHelp")}
            </DialogDescription>
          </DialogHeader>
          {inviteResult ? (
            <div className="space-y-3">
              <p className="text-sm">
                {inviteResult.email_sent
                  ? t("emailSent", { email: inviteResult.email })
                  : t("emailNotSent")}
              </p>
              <div className="space-y-1">
                <Label htmlFor="invite-url">{t("inviteLink")}</Label>
                <div className="flex gap-2">
                  <Input id="invite-url" readOnly value={inviteResult.invite_url}
                    onFocus={(e) => e.target.select()} />
                  <Button variant="outline" onClick={copyInviteUrl}>{tc("actions.copy")}</Button>
                </div>
                {touchShare && (
                  <Button className="h-11 w-full" onClick={shareInviteUrl}>
                    {t("shareLink")}
                  </Button>
                )}
              </div>
              <DialogFooter>
                <Button onClick={() => setInviteOpen(false)}>{tc("actions.close")}</Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="invite-email">{tc("fields.email")}</Label>
                <Input id="invite-email" type="email" autoComplete="off"
                  autoCapitalize="none" autoCorrect="off" value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="invite-role">{t("role")}</Label>
                <RoleSelect id="invite-role" value={inviteRole} onChange={setInviteRole} />
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setInviteOpen(false)}>{tc("actions.cancel")}</Button>
                <Button disabled={inviteBusy || !inviteEmail.trim()} onClick={sendInvite}>
                  {inviteBusy ? tc("states.sending") : t("sendInvite")}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---- My account: own password and email verification ---------------------------

function AccountTab() {
  return (
    <div className="max-w-2xl space-y-4">
      <ChangePasswordCard />
      <TwoFactorCard />
      <AccountEmailCard />
    </div>
  );
}

function ChangePasswordCard() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const t = useTranslations("settings.password");
  const tc = useTranslations("common");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (next.length < 8) {
      toast.error(t("tooShort"));
      return;
    }
    if (next !== repeat) {
      toast.error(t("mismatch"));
      return;
    }
    setBusy(true);
    try {
      await post("/auth/change-password", {
        current_password: current,
        new_password: next,
      });
      toast.success(t("updated"));
      setCurrent("");
      setNext("");
      setRepeat("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        toast.error(t("wrongCurrent"));
      } else {
        toast.error(err instanceof ApiError ? err.message : t("failed"));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle>{tc("fields.password")}</CardTitle></CardHeader>
      <CardContent>
        <form onSubmit={submit} className="max-w-sm space-y-3">
          <div className="space-y-1">
            <Label htmlFor="account-current-password">{t("current")}</Label>
            <Input
              id="account-current-password"
              type="password"
              autoComplete="current-password"
              value={current}
              required
              onChange={(e) => setCurrent(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="account-new-password">{t("new")}</Label>
            <Input
              id="account-new-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={next}
              required
              onChange={(e) => setNext(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">{t("minLength")}</p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="account-repeat-password">{t("repeat")}</Label>
            <Input
              id="account-repeat-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={repeat}
              required
              onChange={(e) => setRepeat(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={busy || !current || !next || !repeat}>
            {busy ? tc("states.saving") : t("change")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

type TotpStatus = { enabled: boolean; recovery_codes_remaining: number };
type TotpSetup = { secret: string; otpauth_uri: string; qr_svg: string };

/** Two-factor authentication: enrol, disable, and manage recovery codes.
 *
 * Enrolment is a two-step commit — /totp/setup only parks a candidate secret
 * server-side, and nothing changes about the account until a live code
 * confirms it, so abandoning this screen halfway is always safe.
 */
function TwoFactorCard() {
  const [status, setStatus] = useState<TotpStatus | null>(null);
  const [setup, setSetup] = useState<TotpSetup | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  // Shown once, right after the backend mints them: they are unrecoverable.
  const [codes, setCodes] = useState<string[] | null>(null);
  const [prompt, setPrompt] = useState<null | "disable" | "regenerate">(null);
  const [password, setPassword] = useState("");
  const t = useTranslations("settings.twoFactor");
  const tc = useTranslations("common");

  const reload = useCallback(() => {
    api<TotpStatus>("/auth/totp/status").then(setStatus).catch(console.error);
  }, []);

  useEffect(reload, [reload]);

  async function startSetup(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      setSetup(await post<TotpSetup>("/auth/totp/setup", { password }));
      setPassword("");
      setCode("");
    } catch (err) {
      toast.error(
        err instanceof ApiError && err.status === 401
          ? t("wrongPassword")
          : err instanceof ApiError
            ? err.message
            : t("setupFailed"),
      );
    } finally {
      setBusy(false);
    }
  }

  function copySecret() {
    if (!setup) return;
    navigator.clipboard
      .writeText(setup.secret)
      .then(() => toast.success(t("secretCopied")))
      .catch(() => toast.error(t("secretCopyFailed")));
  }

  async function confirmSetup(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await post<{ recovery_codes: string[] }>("/auth/totp/enable", { code });
      setSetup(null);
      setCode("");
      setCodes(res.recovery_codes);
      reload();
      toast.success(t("enabledToast"));
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) {
        toast.error(t("wrongCode"));
      } else {
        // Anything else (typically the 422 for an expired enrolment) means the
        // server no longer holds this secret: tear the dead QR down so the user
        // cannot keep retrying against it forever.
        toast.error(err instanceof ApiError ? err.message : t("enableFailed"));
        setSetup(null);
        setCode("");
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (prompt === "disable") {
        await post("/auth/totp/disable", { password });
        toast.success(t("disabledToast"));
      } else {
        const res = await post<{ recovery_codes: string[] }>(
          "/auth/totp/recovery-codes",
          { password },
        );
        setCodes(res.recovery_codes);
        toast.success(t("regenerated"));
      }
      setPrompt(null);
      setPassword("");
      reload();
    } catch (err) {
      toast.error(
        err instanceof ApiError && err.status === 401
          ? t("wrongPassword")
          : err instanceof ApiError
            ? err.message
            : t("actionFailed"),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        {status && (
          <CardAction>
            {status.enabled
              ? <Badge>{t("on")}</Badge>
              : <Badge variant="outline">{t("off")}</Badge>}
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {!status ? (
          <p className="text-sm text-muted-foreground">{tc("states.loadingEllipsis")}</p>
        ) : status.enabled ? (
          <>
            <p className="text-sm text-muted-foreground">
              {t("enabledHelp", { count: status.recovery_codes_remaining })}
            </p>
            {status.recovery_codes_remaining <= 2 && (
              <p className="text-sm text-destructive">
                {t("fewCodes")}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setPrompt("regenerate")}>
                {t("regenerateCodes")}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setPrompt("disable")}>
                {t("disable")}
              </Button>
            </div>
          </>
        ) : !setup ? (
          <form onSubmit={startSetup} className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {t("intro")}
            </p>
            {/* The password is what stops a stolen session from enrolling its
                own authenticator and locking the real owner out. */}
            <div className="max-w-sm space-y-1">
              <Label htmlFor="totp-setup-password">{t("confirmPassword")}</Label>
              <Input
                id="totp-setup-password"
                type="password"
                autoComplete="current-password"
                value={password}
                required
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <Button type="submit" size="sm" disabled={busy || !password}>
              {busy ? t("preparing") : t("enable")}
            </Button>
          </form>
        ) : (
          <form onSubmit={confirmSetup} className="space-y-3">
            {/* Enrolling from the phone itself: the QR cannot be scanned by the
                screen showing it, so offer the otpauth:// link, which iOS hands
                to the authenticator app (Passwords, 1Password, Authy…). */}
            <div className="space-y-2 [@media(pointer:fine)]:hidden">
              <Button asChild className="h-11 w-full sm:w-auto">
                <a href={setup.otpauth_uri}>{t("openApp")}</a>
              </Button>
              <p className="text-sm text-muted-foreground">
                {t("openAppFallback")}
              </p>
            </div>
            <p className="text-sm text-muted-foreground">
              <span className="[@media(pointer:fine)]:hidden">
                {t("scanOther")}
              </span>
              <span className="[@media(pointer:coarse)]:hidden">
                {t("scan")}
              </span>
            </p>
            {/* Rendered as an image rather than inline HTML: the SVG never
                becomes part of the DOM, so it cannot inject markup. */}
            {/* A data: URI generated at runtime; next/image has nothing to optimize. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`data:image/svg+xml;utf8,${encodeURIComponent(setup.qr_svg)}`}
              alt={t("qrAlt")}
              className="size-44 rounded border bg-white p-2"
            />
            <p className="text-sm text-muted-foreground">
              {t("manualKey")}{" "}
              <code className="rounded bg-muted px-1 py-0.5 text-xs break-all">
                {setup.secret}
              </code>
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="[@media(pointer:coarse)]:h-11"
              onClick={copySecret}
            >
              {t("copySecret")}
            </Button>
            <div className="space-y-1">
              <Label htmlFor="totp-confirm">{t("code")}</Label>
              <InputOTP id="totp-confirm" maxLength={6} value={code} onChange={setCode}>
                <InputOTPGroup>
                  {[0, 1, 2, 3, 4, 5].map((slot) => (
                    <InputOTPSlot key={slot} index={slot} className="max-md:size-11 max-md:text-base" />
                  ))}
                </InputOTPGroup>
              </InputOTP>
            </div>
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={busy || code.length < 6}>
                {busy ? t("enabling") : t("confirmEnable")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSetup(null);
                  setCode("");
                }}
              >
                {tc("actions.cancel")}
              </Button>
            </div>
          </form>
        )}
      </CardContent>

      <Dialog
        open={prompt !== null}
        onOpenChange={(open) => {
          if (open) return;
          setPrompt(null);
          setPassword(""); // never leave a password sitting in component state
        }}
      >
        <DialogContent>
          <form onSubmit={submitPassword}>
            <DialogHeader>
              <DialogTitle>
                {prompt === "disable" ? t("disableTitle") : t("regenerateCodes")}
              </DialogTitle>
              <DialogDescription>
                {prompt === "disable" ? t("disableHelp") : t("regenerateHelp")}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1 py-4">
              <Label htmlFor="totp-password">{t("confirmPassword")}</Label>
              <Input
                id="totp-password"
                type="password"
                autoComplete="current-password"
                value={password}
                required
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="submit" disabled={busy || !password}>
                {busy ? tc("states.saving") : prompt === "disable" ? t("disable") : t("regenerate")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <RecoveryCodesDialog codes={codes} onClose={() => setCodes(null)} />
    </Card>
  );
}

/** One-time display of freshly minted recovery codes. */
function RecoveryCodesDialog({
  codes, onClose,
}: {
  codes: string[] | null; onClose: () => void;
}) {
  const touchShare = useTouchShare();
  const t = useTranslations("settings.recoveryCodes");
  const tc = useTranslations("common");

  function copy() {
    navigator.clipboard
      .writeText((codes ?? []).join("\n"))
      .then(() => toast.success(t("copied")))
      .catch(() => toast.error(t("copyFailed")));
  }

  function download() {
    const blob = new Blob([`${(codes ?? []).join("\n")}\n`], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = t("fileName");
    // The anchor must be in the document for the click to count in Firefox,
    // and the URL must outlive the click or the download silently yields
    // nothing — which here would destroy codes the user can never see again.
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  // On a phone an <a download> click may do nothing (standalone app), so the
  // share sheet takes its place: Notes, Files, a password manager, AirDrop…
  async function share() {
    const shared = await shareNative({
      title: t("shareTitle"),
      text: (codes ?? []).join("\n"),
    });
    if (!shared) copy();
  }

  return (
    // Not dismissable by Esc or an outside click: closing this dialog destroys
    // the only copy of the plaintext codes, so it takes a deliberate click.
    <Dialog open={codes !== null}>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>
            {t.rich("description", { b: (chunks) => <strong>{chunks}</strong> })}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2 py-2 font-mono text-sm">
          {(codes ?? []).map((c) => (
            <span key={c} className="rounded bg-muted px-2 py-1 text-center">{c}</span>
          ))}
        </div>
        {touchShare ? (
          // Phone: copying is the action that always works, so it leads; the
          // button that destroys the codes is the quiet one, at the bottom.
          <DialogFooter className="max-sm:flex-col">
            <Button className="max-sm:h-11" onClick={copy}>{tc("actions.copy")}</Button>
            <Button variant="outline" className="max-sm:h-11" onClick={share}>
              {t("shareOrSave")}
            </Button>
            <Button variant="outline" className="max-sm:h-11" onClick={onClose}>
              {t("done")}
            </Button>
          </DialogFooter>
        ) : (
          <DialogFooter>
            <Button variant="outline" onClick={copy}>{tc("actions.copy")}</Button>
            <Button variant="outline" onClick={download}>{tc("actions.download")}</Button>
            <Button onClick={onClose}>{t("done")}</Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

function AccountEmailCard() {
  const [me, setMe] = useState<{ email: string; email_verified: boolean } | null>(null);
  const [sending, setSending] = useState(false);
  const t = useTranslations("settings.accountEmail");
  const tc = useTranslations("common");

  useEffect(() => {
    api<{ email: string; email_verified: boolean }>("/auth/me")
      .then(setMe)
      .catch(console.error);
  }, []);

  async function sendVerification() {
    setSending(true);
    try {
      await post("/auth/send-verification");
      toast.success(t("sent"));
    } catch (err) {
      // Typically the backend's 422 "no SMTP configured" message.
      toast.error(err instanceof ApiError ? err.message : t("failed"));
    } finally {
      setSending(false);
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle>{t("title")}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {!me ? (
          <p className="text-sm text-muted-foreground">{tc("states.loadingEllipsis")}</p>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">{me.email}</span>
              {me.email_verified ? (
                <Badge>{t("verified")}</Badge>
              ) : (
                <Badge variant="outline">{t("unverified")}</Badge>
              )}
            </div>
            {!me.email_verified && (
              <Button variant="outline" size="sm" disabled={sending} onClick={sendVerification}>
                {sending ? tc("states.sending") : t("send")}
              </Button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

