"use client";

// OAuth consent screen. Outside the (app) group: it has its own chrome, and a
// user who is not logged in must land on /login and come back here.
//
// This page is NOT a security boundary. Every rule it appears to enforce — the
// organization must be one you belong to, scopes may only narrow, the request
// can only be answered once — is enforced again server-side in the decision
// handler. What it owns is making the decision legible: who is asking, what
// they get, and on whose books.

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import { api, post, ApiError } from "@/lib/api";
import { LanguageSelector } from "@/components/app/language-selector";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";

type ScopeInfo = {
  scope: string;
  group: string;
  label: string;
  writes: boolean;
};

type ConsentRequest = {
  scopes_defaulted: boolean;
  client: {
    name: string;
    uri: string | null;
    redirect_host: string;
    verified: boolean;
  };
  resource: string | null;
  scopes: ScopeInfo[];
  organizations: { id: string; name: string; role: string }[];
  active_organization_id: string | null;
};

function ConsentScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const t = useTranslations("auth.consent");
  const tc = useTranslations("common");
  const handle = params.get("request");

  const [info, setInfo] = useState<ConsentRequest | null>(null);
  // Kept as data and worded at render, so it follows a language switch without
  // refetching the request and losing the ticked scopes.
  const [failure, setFailure] = useState<{ step: "load" | "decide"; message: string | null } | null>(
    null,
  );
  const requestError =
    failure && (failure.message ?? (failure.step === "load" ? t("loadFailed") : t("decideFailed")));
  // Without a handle there is nothing to fetch, so the message is derived.
  const error = handle ? requestError : t("missingRequest");
  const [orgId, setOrgId] = useState<string>("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!handle) return;
    api<ConsentRequest>(`/oauth/authorization-request/${handle}`)
      .then((data) => {
        setInfo(data);
        setOrgId(data.active_organization_id ?? data.organizations[0]?.id ?? "");
        // When the client expressed no preference it is offered the whole
        // catalogue, so pre-select only the reads. Granting write access
        // because a generic client asked for everything is not the default.
        setSelected(
          new Set(
            data.scopes
              .filter((s) => (data.scopes_defaulted ? !s.writes : true))
              .map((s) => s.scope),
          ),
        );
      })
      .catch((err) =>
        setFailure({ step: "load", message: err instanceof ApiError ? err.message : null }),
      );
  }, [handle]);

  const groups = useMemo(() => {
    const byGroup = new Map<string, ScopeInfo[]>();
    for (const scope of info?.scopes ?? []) {
      const list = byGroup.get(scope.group) ?? [];
      list.push(scope);
      byGroup.set(scope.group, list);
    }
    return [...byGroup.entries()];
  }, [info]);

  const writesSelected = (info?.scopes ?? []).some(
    (s) => s.writes && selected.has(s.scope),
  );

  // The API names scopes and groups in Spanish; known ones are translated here.
  function scopeText(scope: string, part: "label" | "group", fallback: string) {
    const [area, access] = scope.split(":");
    const key = `scopes.${area}.${part === "group" ? "group" : access}`;
    return t.has(key) ? t(key) : fallback;
  }

  function toggle(scope: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(scope);
      else next.delete(scope);
      return next;
    });
  }

  async function decide(approve: boolean) {
    setBusy(true);
    setFailure(null);
    try {
      const body = approve
        ? { approve: true, organization_id: orgId, scopes: [...selected] }
        : { approve: false };
      const result = await post<{ redirect_to: string }>(
        `/oauth/authorization-request/${handle}/decision`,
        body,
      );
      // A full navigation, not router.push: the target is the client's own
      // callback and is frequently a loopback URL or a private-use scheme
      // (cursor://), neither of which the Next router can handle.
      window.location.href = result.redirect_to;
    } catch (err) {
      setFailure({ step: "decide", message: err instanceof ApiError ? err.message : null });
      setBusy(false);
    }
  }

  if (error && !info) {
    return (
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle>{t("cannotContinue")}</CardTitle>
          <CardDescription>{error}</CardDescription>
        </CardHeader>
        <CardFooter>
          <Button variant="outline" onClick={() => router.push("/")}>
            {t("backToPanel")}
          </Button>
        </CardFooter>
      </Card>
    );
  }

  if (!info) {
    return <Spinner />;
  }

  return (
    <Card className="w-full max-w-lg">
      <CardHeader>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/cubebooks-logo.png?v=2"
          alt="CubeBooks"
          className="mb-3 h-9 w-auto dark:hidden"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/cubebooks-logo-white.png?v=2"
          alt="CubeBooks"
          className="mb-3 hidden h-9 w-auto dark:block"
        />
        <CardTitle>{t("title", { name: info.client.name })}</CardTitle>
        <CardDescription>
          {t("subtitle")}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* The two honest signals about who is asking. The name is free text
            that anyone who registers a client can choose. */}
        <div className="rounded-md border p-3 text-sm">
          <div className="flex items-center gap-2">
            {info.client.verified ? (
              <>
                <ShieldCheck className="size-4 text-emerald-600" aria-hidden />
                <span>{t("verified")}</span>
              </>
            ) : (
              <>
                <AlertTriangle className="size-4 text-amber-600" aria-hidden />
                <span>{t("unverified")}</span>
              </>
            )}
          </div>
          <p className="text-muted-foreground mt-2">
            {t.rich("redirect", {
              host: info.client.redirect_host,
              code: (chunks) => <code className="font-mono">{chunks}</code>,
            })}
          </p>
        </div>

        {info.organizations.length === 0 ? (
          <p className="text-sm text-destructive">
            {t("noOrganization")}
          </p>
        ) : (
          <div className="space-y-2">
            <Label htmlFor="org">{t("organization")}</Label>
            <Select value={orgId} onValueChange={setOrgId}>
              <SelectTrigger id="org">
                <SelectValue placeholder={t("chooseOrganization")} />
              </SelectTrigger>
              <SelectContent>
                {info.organizations.map((org) => (
                  <SelectItem key={org.id} value={org.id}>
                    {org.name} · {org.role}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-muted-foreground text-xs">
              {t("organizationHelp")}
            </p>
          </div>
        )}

        <Separator />

        <div className="space-y-4">
          <Label>{t("permissions")}</Label>
          {groups.map(([group, items]) => (
            <div key={group} className="space-y-2">
              <p className="text-sm font-medium">{scopeText(items[0].scope, "group", group)}</p>
              {items.map((item) => (
                <div key={item.scope} className="flex items-start gap-2">
                  <Checkbox
                    id={item.scope}
                    checked={selected.has(item.scope)}
                    onCheckedChange={(value) => toggle(item.scope, value === true)}
                  />
                  <Label
                    htmlFor={item.scope}
                    className="text-sm font-normal leading-snug"
                  >
                    {scopeText(item.scope, "label", item.label)}
                    {item.writes && (
                      <span className="text-amber-600"> {t("canWrite")}</span>
                    )}
                  </Label>
                </div>
              ))}
            </div>
          ))}
          <p className="text-muted-foreground text-xs">
            {t("scopesHelp")}
          </p>
        </div>

        {writesSelected && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950/30">
            {t.rich("writeWarning", { b: (chunks) => <strong>{chunks}</strong> })}
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>

      <CardFooter className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => decide(false)} disabled={busy}>
          {tc("actions.cancel")}
        </Button>
        <Button
          onClick={() => decide(true)}
          disabled={busy || !orgId || selected.size === 0}
        >
          {t("authorize")}
        </Button>
      </CardFooter>
    </Card>
  );
}

export default function ConsentPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-4">
      {/* useSearchParams needs a Suspense boundary to avoid opting the whole
          route into client-side rendering at build time. */}
      <Suspense fallback={<Spinner />}>
        <ConsentScreen />
      </Suspense>
      <LanguageSelector />
    </main>
  );
}
