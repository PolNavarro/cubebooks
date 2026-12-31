"use client";

// Public invitation acceptance page (outside the (app) group, no auth guard).
// Existing users accept with one click; new users register name + password.

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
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

type InvitationInfo = {
  organization_name: string;
  email: string;
  needs_registration: boolean;
  status: string;
  expired: boolean;
};

export default function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const router = useRouter();
  const t = useTranslations("auth.invite");
  const tc = useTranslations("common");

  const [info, setInfo] = useState<InvitationInfo | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [registered, setRegistered] = useState(false);

  useEffect(() => {
    api<InvitationInfo>(`/orgs/invitations/${token}`)
      .then(setInfo)
      .catch(() => setNotFound(true));
  }, [token]);

  // A non-pending or expired invitation cannot be accepted anymore.
  const invalidMessage = !info
    ? null
    : info.expired
      ? t("expired")
      : info.status === "revoked"
        ? t("revoked")
        : info.status === "accepted"
          ? t("used")
          : info.status !== "pending"
            ? t("invalid")
            : null;

  async function acceptExisting() {
    setError(null);
    setBusy(true);
    try {
      await post(`/orgs/invitations/${token}/accept`, {});
      toast.success(t("accepted"));
      router.push("/login");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("acceptFailed"));
      setBusy(false);
    }
  }

  async function acceptWithRegistration(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== password2) {
      setError(t("mismatch"));
      return;
    }
    setBusy(true);
    try {
      await post(`/orgs/invitations/${token}/accept`, { name: name.trim(), password });
      setRegistered(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("createFailed"));
      setBusy(false);
    }
  }

  let content: React.ReactNode;
  if (notFound) {
    content = (
      <p className="text-sm text-destructive">
        {t("notFound")}
      </p>
    );
  } else if (!info) {
    content = <p className="text-sm text-muted-foreground">{tc("states.loadingEllipsis")}</p>;
  } else if (invalidMessage) {
    content = (
      <div className="space-y-4">
        <p className="text-sm text-destructive">{invalidMessage}</p>
        <Button asChild variant="outline" className="w-full">
          <Link href="/login">{t("goToLogin")}</Link>
        </Button>
      </div>
    );
  } else if (registered) {
    content = (
      <div className="space-y-4">
        <p className="text-sm">
          {t.rich("registered", {
            organization: info.organization_name,
            org: (chunks) => <span className="font-medium">{chunks}</span>,
          })}
        </p>
        <Button asChild className="w-full">
          <Link href="/login">{t("goToLogin")}</Link>
        </Button>
      </div>
    );
  } else if (info.needs_registration) {
    content = (
      <form onSubmit={acceptWithRegistration} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="invite-email">{tc("fields.email")}</Label>
          <Input id="invite-email" type="email" value={info.email} autoComplete="username" disabled />
        </div>
        <div className="space-y-2">
          <Label htmlFor="invite-name">{tc("fields.name")}</Label>
          <Input id="invite-name" value={name} required autoFocus autoComplete="name"
            onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="invite-password">{tc("fields.password")}</Label>
          <Input id="invite-password" type="password" value={password} required
            autoComplete="new-password"
            onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="invite-password2">{t("repeatPassword")}</Label>
          <Input id="invite-password2" type="password" value={password2} required
            autoComplete="new-password"
            onChange={(e) => setPassword2(e.target.value)} />
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? t("creating") : t("createAndJoin")}
        </Button>
      </form>
    );
  } else {
    content = (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          {t.rich("acceptAs", {
            email: info.email,
            account: (chunks) => <span className="font-medium text-foreground">{chunks}</span>,
          })}
        </p>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button className="w-full" disabled={busy} onClick={acceptExisting}>
          {busy ? t("accepting") : t("accept")}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-muted/40">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-2xl">CubeBooks</CardTitle>
          {info && !invalidMessage && (
            <CardDescription>
              {t.rich("invitedTo", {
                organization: info.organization_name,
                org: (chunks) => <span className="font-medium text-foreground">{chunks}</span>,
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
