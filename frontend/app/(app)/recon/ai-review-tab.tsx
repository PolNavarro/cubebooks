"use client";

// AI review queue: groups the movements carrying an AI suggestion by kind and
// lets the accountant bulk-accept every write-off of one kind above a chosen
// confidence threshold. Advisory suggestions are listed read-only (they need a
// per-movement decision in the Conciliar tab).

import { useCallback, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useFormat } from "@/hooks/use-format";
import { useLoad } from "@/hooks/use-load";
import { api, post, ApiError, type Paged } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/app/empty-state";
import type { Suggestion, Tx } from "./types";

// Kinds with a label of their own; any other one shows as it comes.
const WRITEOFF_KINDS = ["bank_fee", "fx_difference", "discount", "rounding"];

const ADVISORY_KINDS = [
  "advisory.transfer",
  "advisory.tax_or_public_body",
  "advisory.shareholder_draw",
  "advisory.expense",
];

const THRESHOLDS = [70, 80, 85, 90, 95];

function aiSuggestion(tx: Tx): Suggestion | undefined {
  return (tx.suggestions ?? []).find((s) => s.source === "ai" && !s.skip);
}

function absAmount(tx: Tx): number {
  return Math.abs(Number(tx.amount));
}

export function AiReviewTab({
  accountId,
  onChanged,
}: {
  accountId: string;
  onChanged: () => void;
}) {
  const t = useTranslations("recon");
  const tc = useTranslations("common");
  const format = useFormat();
  // Suggestions belong to the account filter they were fetched for; null (the
  // skeleton) while the ones for the current filter are on their way.
  const [loaded, setLoaded] = useState<{ accountId: string; items: Tx[] } | null>(null);
  const txs = loaded?.accountId === accountId ? loaded.items : null;
  const [minConf, setMinConf] = useState(85);
  const [busy, setBusy] = useState<string | null>(null);

  const fetchTxs = useCallback(
    (isCurrent: () => boolean) => {
      const account = accountId !== "all" ? `&account_id=${accountId}` : "";
      const done = (items: Tx[]) => {
        if (isCurrent()) setLoaded({ accountId, items });
      };
      return api<Paged<Tx>>(`/banking/transactions?status=suggested&limit=500${account}`)
        .then((page) => done(page.items.filter((tx) => aiSuggestion(tx))))
        .catch(() => done([]));
    },
    [accountId],
  );
  const { reload } = useLoad(fetchTxs);
  // Reloading after an action shows the skeleton again, like the first load.
  const load = useCallback(() => {
    setLoaded(null);
    return reload();
  }, [reload]);

  // Write-off suggestions grouped by kind (bulk-acceptable).
  const writeoffs = useMemo(() => {
    const groups: Record<string, Tx[]> = {};
    for (const tx of txs ?? []) {
      const s = aiSuggestion(tx);
      if (s?.target_type === "writeoff" && s.writeoff_kind) {
        (groups[s.writeoff_kind] ??= []).push(tx);
      }
    }
    return groups;
  }, [txs]);

  // Advisory suggestions grouped by kind (read-only).
  const advisory = useMemo(() => {
    const groups: Record<string, number> = {};
    for (const tx of txs ?? []) {
      const s = aiSuggestion(tx);
      if (s?.target_type === "advisory" && s.kind) {
        groups[s.kind] = (groups[s.kind] ?? 0) + 1;
      }
    }
    return groups;
  }, [txs]);

  async function acceptKind(kind: string) {
    setBusy(kind);
    try {
      const body: Record<string, unknown> = { writeoff_kind: kind, min_confidence: minConf };
      if (accountId !== "all") body.account_id = accountId;
      const r = await post<{ accepted: number; total: string }>(
        "/recon/ai/accept-writeoffs",
        body,
      );
      toast.success(
        t("review.accepted", { count: r.accepted, amount: format.money(r.total, "EUR") }),
      );
      load();
      onChanged();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    } finally {
      setBusy(null);
    }
  }

  if (txs === null) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-20 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  const writeoffKinds = Object.keys(writeoffs);
  const advisoryKinds = Object.keys(advisory);

  if (writeoffKinds.length === 0 && advisoryKinds.length === 0) {
    return (
      <EmptyState
        title={t("review.emptyTitle")}
        description={t("review.emptyDescription")}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Confidence filter */}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{t("review.minConfidence")}</span>
        <Select value={String(minConf)} onValueChange={(v) => setMinConf(Number(v))}>
          <SelectTrigger className="h-8 w-24 bg-card">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {THRESHOLDS.map((value) => (
              <SelectItem key={value} value={String(value)}>
                {t("review.threshold", { value: String(value) })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="text-muted-foreground">
          {t("review.thresholdHint")}
        </span>
      </div>

      {/* Bulk-acceptable write-off groups */}
      {writeoffKinds.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
            {t("review.bulk")}
          </div>
          {writeoffKinds.map((kind) => {
            const eligible = writeoffs[kind].filter(
              (tx) => Number(aiSuggestion(tx)?.score ?? 0) >= minConf,
            );
            const total = eligible.reduce((sum, tx) => sum + absAmount(tx), 0);
            return (
              <Card key={kind}>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary">{t("ai")}</Badge>
                      <span className="font-medium">
                        {WRITEOFF_KINDS.includes(kind) ? t(`writeoff.${kind}`) : kind}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {t("review.eligible", {
                        eligible: eligible.length,
                        count: writeoffs[kind].length,
                        amount: format.money(total, "EUR"),
                      })}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    disabled={busy !== null || eligible.length === 0}
                    onClick={() => acceptKind(kind)}
                  >
                    {busy === kind
                      ? t("review.accepting")
                      : t("review.accept", { count: eligible.length })}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Advisory (read-only) */}
      {advisoryKinds.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
            {t("review.advisoryHeading")}
          </div>
          <Card>
            <CardContent className="space-y-1 px-4 py-3 text-sm">
              {advisoryKinds.map((kind) => (
                <div key={kind} className="flex items-center justify-between">
                  <span>{ADVISORY_KINDS.includes(kind) ? t(kind) : kind}</span>
                  <Badge variant="outline" className="text-muted-foreground">
                    {advisory[kind]}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
