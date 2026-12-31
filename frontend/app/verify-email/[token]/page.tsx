"use client";

// Public email-verification page (outside the (app) group, no auth guard).
// Fires the verification POST on mount and renders the outcome.

import { use, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";
import { post, ApiError } from "@/lib/api";
import { LanguageSelector } from "@/components/app/language-selector";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function VerifyEmailPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const t = useTranslations("auth.verify");

  const [status, setStatus] = useState<"pending" | "ok" | "error">("pending");
  const [message, setMessage] = useState<string | null>(null);
  // The token is single-use: guard against the StrictMode double effect so
  // the second POST does not turn a successful verification into an error.
  const fired = useRef(false);

  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    post(`/auth/verify-email/${token}`)
      .then(() => setStatus("ok"))
      .catch((err) => {
        setMessage(err instanceof ApiError ? err.message : null);
        setStatus("error");
      });
  }, [token]);

  let content: React.ReactNode;
  if (status === "pending") {
    content = <p className="text-sm text-muted-foreground">{t("pending")}</p>;
  } else if (status === "ok") {
    content = (
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-sm">
          <CheckCircle2 className="size-5 text-green-600" />
          <span className="font-medium">{t("verified")}</span>
        </div>
        <p className="text-sm text-muted-foreground">
          {t("confirmed")}
        </p>
        <Button asChild className="w-full">
          <Link href="/">{t("goToApp")}</Link>
        </Button>
      </div>
    );
  } else {
    content = (
      <div className="space-y-4">
        <p className="text-sm text-destructive">
          {message ?? t("failed")}
        </p>
        <p className="text-sm text-muted-foreground">
          {t("requestNew")}
        </p>
        <Button asChild variant="outline" className="w-full">
          <Link href="/">{t("backToApp")}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-muted/40">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-2xl">CubeBooks</CardTitle>
        </CardHeader>
        <CardContent>{content}</CardContent>
      </Card>
      <LanguageSelector />
    </div>
  );
}
