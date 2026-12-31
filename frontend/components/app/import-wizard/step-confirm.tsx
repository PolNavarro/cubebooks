"use client";

// Wizard step 3: summary + commit, then the result screen with next actions.

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { api } from "@/lib/api";
import { useFormat } from "@/hooks/use-format";
import type { Format } from "@/lib/format";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import type { Account, CommitOut, ValidateOut } from "./types";

type StepConfirmProps = {
  account: Account | undefined;
  file: File;
  /** Name of the saved profile in use, when mapping was skipped. */
  profileName: string | null;
  totalRows: number;
  validation: ValidateOut | null;
  validating: boolean;
  /** Debit/credit configs cannot be saved as a profile (backend restriction). */
  debitCredit: boolean;
  committing: boolean;
  commitError: { conflict: boolean; message: string } | null;
  result: CommitOut | null;
  onCommit: (saveProfileName: string) => void;
  onReset: () => void;
};

function formatSize(
  t: ReturnType<typeof useTranslations<"importWizard.size">>,
  format: Format,
  bytes: number,
): string {
  if (bytes < 1024) return t("bytes", { size: String(bytes) });
  const oneDecimal = { minimumFractionDigits: 1, maximumFractionDigits: 1 };
  if (bytes < 1024 * 1024) {
    return t("kilobytes", { size: format.number(bytes / 1024, oneDecimal) });
  }
  return t("megabytes", { size: format.number(bytes / (1024 * 1024), oneDecimal) });
}

export function StepConfirm({
  account,
  file,
  profileName,
  totalRows,
  validation,
  validating,
  debitCredit,
  committing,
  commitError,
  result,
  onCommit,
  onReset,
}: StepConfirmProps) {
  const t = useTranslations("importWizard.confirm");
  const ts = useTranslations("importWizard.size");
  const tc = useTranslations("common");
  const format = useFormat();
  const [saveName, setSaveName] = useState("");
  // Personal orgs get transfers paired and movements categorized by a worker
  // job right after the commit, so the result screen points at the outcome
  // instead of sending the user off to do it by hand.
  const [isPersonal, setIsPersonal] = useState(false);

  useEffect(() => {
    api<{ active_organization_kind: string | null }>("/auth/me")
      .then((me) => setIsPersonal(me.active_organization_kind === "personal"))
      .catch(() => {});
  }, []);

  if (result) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
          <CircleCheck className="size-12 text-green-600" />
          <div>
            <div className="text-lg font-semibold">{t("done")}</div>
            <p className="mt-1 text-sm text-muted-foreground">
              {t(result.profile_id ? "resultWithProfile" : "result", {
                imported: result.rows_imported,
                duplicated: result.rows_duplicated,
              })}
            </p>
            {isPersonal && (
              <p className="mt-2 text-sm text-muted-foreground">
                {t("personalNote")}
              </p>
            )}
          </div>

          {/* The statement's own running balance is ground truth. Comparing it
              catches an incomplete history or a missing opening balance now,
              instead of weeks later when a total looks wrong. */}
          {result.balance_check && (
            <div
              className={cn(
                "w-full rounded-md border p-3 text-left text-sm",
                result.balance_check.matches
                  ? "border-green-600/30 bg-green-50 dark:bg-green-950/20"
                  : "border-amber-600/40 bg-amber-50 dark:bg-amber-950/20",
              )}
            >
              {result.balance_check.matches ? (
                <p>
                  {t.rich("balanceMatches", {
                    date: result.balance_check.as_of,
                    amount: format.money(result.balance_check.statement_balance),
                    b: (chunks) => <span className="font-medium">{chunks}</span>,
                  })}
                </p>
              ) : (
                <>
                  <p className="font-medium">{t("balanceMismatchTitle")}</p>
                  <p className="mt-1">
                    {t.rich("balanceMismatch", {
                      date: result.balance_check.as_of,
                      statement: format.money(result.balance_check.statement_balance),
                      computed: format.money(result.balance_check.computed_balance),
                      difference: format.money(result.balance_check.difference),
                      b: (chunks) => <span className="font-medium">{chunks}</span>,
                    })}
                  </p>
                  <p className="mt-1 text-muted-foreground">{t("balanceMismatchHint")}</p>
                </>
              )}
            </div>
          )}
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild>
              <Link href="/banking">{t("viewTransactions")}</Link>
            </Button>
            {!isPersonal && (
              <Button asChild variant="outline">
                <Link href="/recon">{t("goToRecon")}</Link>
              </Button>
            )}
            <Button variant="ghost" onClick={onReset}>
              {t("importAnother")}
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const errorCount = validation ? Math.max(totalRows - validation.valid_rows, 0) : 0;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("summary")}</CardTitle>
          <CardDescription>{t("summaryHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{t("account")}</dt>
              <dd className="font-medium">
                {account ? `${account.name} (${account.currency})` : "—"}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{t("file")}</dt>
              <dd className="max-w-64 truncate font-medium" title={file.name}>
                {file.name} · {formatSize(ts, format, file.size)}
              </dd>
            </div>
            {profileName && (
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{t("profile")}</dt>
                <dd className="font-medium">{profileName}</dd>
              </div>
            )}
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{t("validRows")}</dt>
              <dd className="font-medium text-green-700 dark:text-green-400">
                {validating || !validation ? <Spinner className="size-4" /> : validation.valid_rows}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{t("errorRows")}</dt>
              <dd className={errorCount > 0 ? "font-medium text-destructive" : "font-medium"}>
                {validating || !validation ? "…" : errorCount}
              </dd>
            </div>
          </dl>
          {errorCount > 0 && !validating && (
            <p className="mt-3 text-xs text-muted-foreground">
              {t("errorHint")}
            </p>
          )}
        </CardContent>
      </Card>

      {/* Zero data rows is not a mapping problem, so the auto-remap rescue in
          import-wizard.tsx deliberately skips it. Say what happened instead of
          leaving a disabled "Importar 0 movimientos" button with no reason. */}
      {totalRows === 0 && (
        <Alert>
          <TriangleAlert className="size-4" />
          <AlertTitle>{t("emptyTitle")}</AlertTitle>
          <AlertDescription>
            {t("emptyDescription")}
          </AlertDescription>
        </Alert>
      )}

      {commitError && (
        <Alert variant="destructive">
          <TriangleAlert className="size-4" />
          <AlertTitle>
            {commitError.conflict ? t("alreadyImported") : t("importFailed")}
          </AlertTitle>
          <AlertDescription>
            {commitError.conflict ? (
              <>
                <p>
                  {t("duplicateFile")}
                </p>
                <p className="text-xs">{commitError.message}</p>
              </>
            ) : (
              commitError.message
            )}
          </AlertDescription>
        </Alert>
      )}

      {!profileName && (
        <div className="space-y-1">
          <Label htmlFor="save-profile-name">{t("saveProfile")}</Label>
          <Input
            id="save-profile-name"
            placeholder={t("profileNamePlaceholder")}
            className="max-w-sm"
            value={saveName}
            disabled={debitCredit}
            onChange={(e) => setSaveName(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            {debitCredit
              ? t("noProfileDebitCredit")
              : t("profileHint")}
          </p>
        </div>
      )}

      <Button
        onClick={() => onCommit(debitCredit ? "" : saveName)}
        disabled={committing || validating || !validation || validation.valid_rows === 0}
      >
        {committing && <Spinner className="size-4" />}
        {validation
          ? t("importRows", { count: validation.valid_rows })
          : tc("actions.import")}
      </Button>
    </div>
  );
}
