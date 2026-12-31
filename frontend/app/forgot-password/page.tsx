"use client";

// Public "forgot password" page, styled like the login form column.
// The backend always answers {ok: true} for unknown emails (no account
// enumeration), so the success copy is deliberately non-committal.

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertCircle, Mail, MailCheck } from "lucide-react";
import { post, ApiError } from "@/lib/api";
import { LanguageSelector } from "@/components/app/language-selector";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";

export default function ForgotPasswordPage() {
  const t = useTranslations("auth.forgot");
  const tc = useTranslations("common");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await post("/auth/forgot-password", { email });
      setSent(true);
    } catch (err) {
      // A 422 here usually means the account exists but no SMTP server is
      // configured — the backend message explains it in Spanish.
      setError(err instanceof ApiError ? err.message : t("failed"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        {sent ? (
          <FieldGroup>
            <div className="space-y-1 text-center">
              <MailCheck className="mx-auto size-8 text-muted-foreground" />
              <h1 className="text-xl font-semibold">{t("sentTitle")}</h1>
              <p className="text-sm text-muted-foreground">
                {t("sentText")}
              </p>
            </div>
            <Button asChild variant="outline" className="w-full">
              <Link href="/login">{t("back")}</Link>
            </Button>
          </FieldGroup>
        ) : (
          <form onSubmit={submit}>
            <FieldGroup>
              <div className="space-y-1 text-center lg:text-left">
                <h1 className="text-2xl font-bold tracking-tight">CubeBooks</h1>
                <h2 className="text-xl font-semibold">{t("title")}</h2>
                <p className="text-sm text-muted-foreground">
                  {t("subtitle")}
                </p>
              </div>

              {error && (
                <Alert variant="destructive">
                  <AlertCircle />
                  <AlertTitle>{t("failed")}</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <Field>
                <FieldLabel htmlFor="email">{tc("fields.email")}</FieldLabel>
                <InputGroup>
                  <InputGroupAddon>
                    <Mail />
                  </InputGroupAddon>
                  <InputGroupInput
                    id="email"
                    type="email"
                    placeholder={t("emailPlaceholder")}
                    autoComplete="email"
                    value={email}
                    required
                    autoFocus
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </InputGroup>
                <FieldDescription>
                  {t("emailHint")}
                </FieldDescription>
              </Field>

              <Button type="submit" className="w-full" disabled={loading}>
                {loading && <Spinner />}
                {loading ? tc("states.sending") : t("submit")}
              </Button>

              <p className="text-center text-sm text-muted-foreground">
                <Link
                  href="/login"
                  className="underline-offset-4 hover:text-foreground hover:underline"
                >
                  {t("back")}
                </Link>
              </p>
            </FieldGroup>
          </form>
        )}
        <div className="mt-4 flex justify-center">
          <LanguageSelector />
        </div>
      </div>
    </div>
  );
}
