"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Copy, ExternalLink, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import type { Project } from "@/app/(app)/projects/shared";
import { useFormat } from "@/hooks/use-format";
import { useLoad } from "@/hooks/use-load";
import { api, ApiError, post, put } from "@/lib/api";
import { useSession } from "@/components/app/session-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

const GUIDE = "https://github.com/PolNavarro/cubebooks/blob/sync/upstream-7097d3b/docs/stripe.md";
const CHECKOUT_EVENTS = ["checkout.session.completed", "checkout.session.async_payment_succeeded"];
const OTHER_EVENTS = {
  subscriptions: ["invoice.payment_succeeded"],
  direct: ["payment_intent.succeeded"],
};

type Payment = {
  id: string;
  reference: string;
  payment_link_id: string | null;
  suggested_project_id: string | null;
  suggested_tax_id: string | null;
  suggested_description: string | null;
  amount: string;
  currency: string;
  created_at: string;
  live_mode: boolean;
  reason: string;
};
type StripeStatus = {
  webhook_url: string;
  configured: boolean;
  enabled: boolean;
  live_mode: boolean;
  checkout_only: boolean;
  pending: Payment[];
};
type Customer = { id: string; legal_name: string };
type Tax = { id: string; name: string; kind: string; rate: string };
type Catalog = { projects: Project[]; customers: Customer[]; taxes: Tax[] };
type Review = { payment: Payment; dismiss: boolean };

function PaymentReference({ payment }: { payment: Payment }) {
  const t = useTranslations("settings.stripe");
  return (
    <>
      <p className="font-mono text-xs break-all">{payment.reference}</p>
      {payment.payment_link_id && (
        <p className="text-xs text-muted-foreground">
          {t("paymentLink")} <code className="break-all">{payment.payment_link_id}</code>
        </p>
      )}
    </>
  );
}

export function StripeSettings() {
  const user = useSession();
  return user?.role === "admin" ? <StripePanel key={user.active_organization_id} /> : null;
}

function StripePanel() {
  const t = useTranslations("settings.stripe");
  const tc = useTranslations("common");
  const fmt = useFormat();
  const [status, setStatus] = useState<StripeStatus | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [saving, setSaving] = useState(false);
  const { loading, reload } = useLoad(useCallback(async (isCurrent) => {
    try {
      const result = await api<StripeStatus>("/stripe");
      if (isCurrent()) setStatus(result);
    } catch {
      if (isCurrent()) setStatus(null);
    }
  }, []));
  const busy = loading || saving;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>{t("title")}</CardTitle>
          {status && (
            <Badge variant={status.enabled ? "default" : "secondary"}>
              {!status.configured ? t("unconfigured") : !status.enabled ? t("disabled")
                : status.live_mode ? t("live") : t("test")}
            </Badge>
          )}
          <a href={GUIDE} target="_blank" rel="noopener noreferrer"
            className="ml-auto inline-flex items-center gap-1 text-xs underline underline-offset-4">
            {t("guide")}<ExternalLink className="size-3" />
          </a>
        </div>
        <p className="text-sm text-muted-foreground">{t("help")}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {!status ? loading ? tc("states.loadingEllipsis") : (
          <div className="flex items-center justify-between gap-2">
            {tc("errors.load")}
            <Button size="sm" variant="outline" onClick={reload}>{tc("actions.retry")}</Button>
          </div>
        ) : (
          <>
            <WebhookForm
              key={`${status.configured}-${status.enabled}-${status.live_mode}-${status.checkout_only}`}
              status={status} busy={busy} onSaving={setSaving} onSaved={reload}
            />
            <section className="space-y-2 border-t pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-medium">{t("pending", { count: status.pending.length })}</h3>
                <Button size="sm" variant="outline" disabled={busy} onClick={reload}>
                  <RefreshCw />{tc("actions.refresh")}
                </Button>
              </div>
              {!status.pending.length ? (
                <p className="text-sm text-muted-foreground">{t("empty")}</p>
              ) : (
                <ul className="divide-y">
                  {status.pending.map((payment) => (
                    <li key={payment.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="min-w-0 flex-1 basis-60 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium tabular-nums">{fmt.money(payment.amount, payment.currency)}</span>
                          <Badge variant="outline">{payment.live_mode ? t("live") : t("test")}</Badge>
                          <time className="text-xs text-muted-foreground" dateTime={payment.created_at}>
                            {fmt.dateTime(payment.created_at)}
                          </time>
                        </div>
                        <PaymentReference payment={payment} />
                        <p className="text-xs text-muted-foreground">{payment.reason}</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="ghost" disabled={busy}
                          onClick={() => setReview({ payment, dismiss: true })}>{t("dismiss")}</Button>
                        <Button size="sm" variant="outline" disabled={busy}
                          onClick={() => setReview({ payment, dismiss: false })}>{t("review")}</Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </CardContent>
      {review && <PaymentReview key={review.payment.id} {...review} onClose={() => setReview(null)} onSaved={reload} />}
    </Card>
  );
}

function WebhookForm({ status, busy, onSaving, onSaved }: {
  status: StripeStatus;
  busy: boolean;
  onSaving: (value: boolean) => void;
  onSaved: () => Promise<unknown>;
}) {
  const t = useTranslations("settings.stripe");
  const tc = useTranslations("common");
  const tu = useTranslations("settings.users");
  const secret = useRef<HTMLInputElement>(null);
  const [enabled, setEnabled] = useState(status.enabled);
  const [liveMode, setLiveMode] = useState(status.live_mode);
  const [checkoutOnly, setCheckoutOnly] = useState(status.checkout_only);

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(status.webhook_url);
      toast.success(tu("linkCopied"));
    } catch {
      toast.error(tu("linkCopyFailed"));
    }
  }

  async function save() {
    if (busy || !secret.current) return;
    // Keep the secret out of draft persistence and client state.
    const value = secret.current.value.trim();
    if ((!status.configured || value) && !/^whsec_\S{10,506}$/.test(value)) {
      secret.current.focus();
      toast.error(t("invalidSecret"));
      return;
    }
    onSaving(true);
    try {
      await put("/stripe", {
        enabled, live_mode: liveMode, checkout_only: checkoutOnly, ...(value && { signing_secret: value }),
      });
      if (secret.current) secret.current.value = "";
      toast.success(tc("states.saved"));
      await onSaved();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : tc("errors.save"));
    } finally {
      onSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="stripe-url">{t("url")}</Label>
        <div className="flex min-w-0 gap-2">
          <Input id="stripe-url" className="font-mono text-xs" readOnly value={status.webhook_url}
            onFocus={(event) => event.target.select()} />
          <Button variant="outline" size="icon" aria-label={tc("actions.copy")} onClick={copyUrl}><Copy /></Button>
        </div>
      </div>
      <div className="space-y-2 rounded-lg border p-3">
        <h3 className="text-sm font-medium">{t("checkout")}</h3>
        <p className="text-xs text-muted-foreground">{t("events")}</p>
        <ul className="space-y-1 font-mono text-xs wrap-anywhere">
          {CHECKOUT_EVENTS.map((event) => <li key={event}>{event}</li>)}
        </ul>
        <p className="text-xs text-muted-foreground">{t("sharedLinkHelp")}</p>
        <details open={!status.checkout_only} className="border-t pt-2 text-xs text-muted-foreground">
          <summary className="cursor-pointer">{t("otherEvents")}</summary>
          <Label htmlFor="stripe-other-events" className="mt-3 text-foreground">
            <Switch id="stripe-other-events" checked={!checkoutOnly}
              onCheckedChange={(checked) => setCheckoutOnly(!checked)} disabled={busy} />
            {t("acceptOtherEvents")}
          </Label>
          <dl className="mt-2 grid gap-2 wrap-anywhere">
            {Object.entries(OTHER_EVENTS).map(([group, events]) => (
              <div key={group}>
                <dt className="font-medium text-foreground">
                  {group === "direct" ? t("direct", { marker: "metadata.cubebooks_source=direct" }) : t(group)}
                </dt>
                {events.map((event) => <dd key={event} className="font-mono">{event}</dd>)}
              </div>
            ))}
          </dl>
        </details>
      </div>
      <div className="space-y-2">
        <Label htmlFor="stripe-secret">{t("secret")}</Label>
        <Input ref={secret} id="stripe-secret" type="password" autoComplete="new-password" spellCheck={false}
          disabled={busy} required={!status.configured} aria-describedby="stripe-secret-help" />
        <p id="stripe-secret-help" className="text-xs text-muted-foreground">
          {status.configured ? t("keepSecret") : t("invalidSecret")}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Label htmlFor="stripe-enabled">
          <Switch id="stripe-enabled" checked={enabled} onCheckedChange={setEnabled} disabled={busy} />
          {t("enabled")}
        </Label>
        <Label htmlFor="stripe-live">
          <Switch id="stripe-live" checked={liveMode} onCheckedChange={setLiveMode} disabled={busy} />
          {t("liveMode")}
        </Label>
        <Button size="sm" className="sm:ml-auto" onClick={save} disabled={busy}>{tc("actions.saveChanges")}</Button>
      </div>
      {!liveMode && <p className="text-xs text-muted-foreground">{t("testHelp")}</p>}
      {status.configured && liveMode !== status.live_mode && (
        <p className="text-xs text-muted-foreground">{t("modeHelp")}</p>
      )}
    </div>
  );
}

function PaymentReview({ payment, dismiss, onClose, onSaved }: Review & {
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const t = useTranslations("settings.stripe");
  const tc = useTranslations("common");
  const fmt = useFormat();
  const router = useRouter();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [projectChoice, setProjectChoice] = useState(payment.suggested_project_id ?? "");
  const [customerChoice, setCustomerChoice] = useState("");
  const [taxChoice, setTaxChoice] = useState(payment.suggested_tax_id ?? "");
  const [description, setDescription] = useState(payment.suggested_description ?? "");
  const [saving, setSaving] = useState(false);
  const { loading, reload } = useLoad(useCallback(async (isCurrent) => {
    if (dismiss) return;
    try {
      const [projects, customers, taxes] = await Promise.all([
        api<Project[]>("/projects?status=active"),
        api<Customer[]>("/contacts?kind=customer"),
        api<Tax[]>("/catalog/taxes"),
      ]);
      if (isCurrent()) setCatalog({
        projects: projects.filter((p) => p.status === "active" && p.billing_mode !== "non_billable" &&
          p.invoice_series_id && p.currency === payment.currency),
        customers,
        taxes: taxes.filter((tax) => tax.kind !== "withholding" && Number(tax.rate) >= 0),
      });
    } catch {
      if (isCurrent()) setCatalog(null);
    }
  }, [dismiss, payment.currency]));

  const project = catalog?.projects.find((p) => p.id === projectChoice);
  const projectId = project?.id ?? "";
  const taxId = catalog?.taxes.find((tax) => tax.id === taxChoice)?.id ?? "";
  // A shared payment link may have a different buyer on every checkout.
  const suggestedCustomer = payment.payment_link_id ? null : project?.contact_id;
  const customerId = catalog?.customers.find((c) => c.id === (customerChoice || suggestedCustomer))?.id ?? "";
  const ready = dismiss || Boolean(projectId && customerId && taxId && description.trim());
  async function submit() {
    if (saving || !ready) return;
    setSaving(true);
    const path = `/stripe/payments/${payment.id}`;
    try {
      if (dismiss) {
        await post(`${path}/dismiss`);
        toast.success(t("dismissed"));
      } else {
        const result = await post<{ invoice_id: string; created: boolean }>(`${path}/draft`, {
          project_id: projectId, contact_id: customerId, tax_id: taxId, description: description.trim(),
        });
        toast.success(result.created ? t("created") : t("alreadyLinked"), {
          action: { label: tc("actions.open"), onClick: () => router.push(`/invoices/${result.invoice_id}`) },
        });
      }
      onClose();
      await onSaved();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : tc("errors.save"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{dismiss ? t("confirmDismiss") : t("review")}</DialogTitle>
          <DialogDescription>{dismiss ? t("dismissHelp") : t("reviewHelp")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1 rounded-lg bg-muted p-3">
          <span className="font-semibold">{fmt.money(payment.amount, payment.currency)}</span>
          <Badge className="ml-2" variant="outline">{payment.live_mode ? t("live") : t("test")}</Badge>
          <PaymentReference payment={payment} />
          <p className="text-xs text-muted-foreground">{payment.reason}</p>
        </div>
        {!dismiss && (loading ? tc("states.loadingEllipsis") : !catalog ? (
          <div className="flex items-center justify-between gap-2">
            {tc("errors.load")}
            <Button size="sm" variant="outline" onClick={reload}>{tc("actions.retry")}</Button>
          </div>
        ) : !catalog.projects.length ? (
          <p>{t("noProjects", { currency: payment.currency })}</p>
        ) : !catalog.customers.length || !catalog.taxes.length ? (
          <p>{t("missingCatalog")}</p>
        ) : (
          <>
            <div className="space-y-2">
              <Label htmlFor="stripe-project">{t("project")}</Label>
              <Select value={projectId} onValueChange={setProjectChoice} disabled={saving}>
                <SelectTrigger id="stripe-project" className="w-full"><SelectValue placeholder={tc("actions.select")} /></SelectTrigger>
                <SelectContent>
                  {catalog.projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.code ? `${p.code} · ${p.name}` : p.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="stripe-customer">{tc("fields.customer")}</Label>
              <Select value={customerId} onValueChange={setCustomerChoice} disabled={saving}>
                <SelectTrigger id="stripe-customer" className="w-full"><SelectValue placeholder={tc("actions.select")} /></SelectTrigger>
                <SelectContent>
                  {catalog.customers.map((c) => <SelectItem key={c.id} value={c.id}>{c.legal_name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="stripe-tax">{t("tax")}</Label>
              <Select value={taxId} onValueChange={setTaxChoice} disabled={saving}>
                <SelectTrigger id="stripe-tax" className="w-full"><SelectValue placeholder={tc("actions.select")} /></SelectTrigger>
                <SelectContent>
                  {catalog.taxes.map((tax) => (
                    <SelectItem key={tax.id} value={tax.id}>{tax.name} ({fmt.number(tax.rate)}%)</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="stripe-description">{tc("fields.description")}</Label>
              <Textarea id="stripe-description" maxLength={500} required disabled={saving}
                value={description} onChange={(event) => setDescription(event.target.value)} />
            </div>
          </>
        ))}
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={onClose}>{tc("actions.cancel")}</Button>
          <Button variant={dismiss ? "destructive" : "default"} disabled={saving || !ready} onClick={submit}>
            {saving ? tc("states.processing") : dismiss ? t("dismiss") : t("createDraft")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
