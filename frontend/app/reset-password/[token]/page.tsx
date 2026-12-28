"use client";

// Public password-reset page (outside the (app) group, no auth guard).
// Mirrors the /invite/[token] flow: check the token first so we can render a
// helpful invalid/expired state, then show the new-password form.

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { api, post, ApiError } from "@/lib/api";
import { LanguageSelector } from "@/components/app/language-selector";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type ResetInfo = {
  valid: boolean;
  expired: boolean;
  email: string | null; // masked, e.g. m***@empresa.com
};

export default function ResetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const t = useTranslations("auth.reset");
  const tc = useTranslations("common");

  const [info, setInfo] = useState<ResetInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    api<ResetInfo>(`/auth/password-reset/${token}`)
      .then(setInfo)
      .catch(() => setFailed(true));
  }, [token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError(t("tooShort"));
      return;
    }
    if (password !== password2) {
      setError(t("mismatch"));
      return;
    }
    setBusy(true);
    try {
      await post(`/auth/password-reset/${token}`, { password });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("failed"));
      setBusy(false);
    }
  }

  let content: React.ReactNode;
  if (failed) {
    content = (
      <p className="text-sm text-destructive">
        {t("checkFailed")}
      </p>
    );
  } else if (!info) {
    content = <p className="text-sm text-muted-foreground">{tc("states.loadingEllipsis")}</p>;
  } else if (!info.valid) {
    content = (
      <div className="space-y-4">
        <p className="text-sm text-destructive">
          {info.expired ? t("expired") : t("invalid")}
        </p>
        <Button asChild className="w-full">
          <Link href="/forgot-password">{t("requestNew")}</Link>
        </Button>
        <Button asChild variant="outline" className="w-full">
          <Link href="/login">{t("goToLogin")}</Link>
        </Button>
      </div>
    );
  } else if (done) {
    content = (
      <div className="space-y-4">
        <p className="text-sm">
          {t("done")}
        </p>
        <Button asChild className="w-full">
          <Link href="/login">{t("goToLogin")}</Link>
        </Button>
      </div>
    );
  } else {
    content = (
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="reset-password">{t("newPassword")}</Label>
          <Input
            id="reset-password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={password}
            required
            autoFocus
            onChange={(e) => setPassword(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">{t("minLength")}</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="reset-password2">{t("repeatPassword")}</Label>
          <Input
            id="reset-password2"
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={password2}
            required
            onChange={(e) => setPassword2(e.target.value)}
          />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? tc("states.saving") : t("submit")}
        </Button>
      </form>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-muted/40">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-2xl">CubeBooks</CardTitle>
          {info?.valid && !done && (
            <CardDescription>
              {t.rich("chooseFor", {
                email: info.email ?? "",
                account: (chunks) => <span className="font-medium text-foreground">{chunks}</span>,
              })}
            </CardDescription>
          )}
        </CardHeader>
        <CardContent>{content}</CardContent>
      </Card>
      <LanguageSelector />
    </div>
  );
}
