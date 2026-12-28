"use client";

// Does this project pay for itself? Invoiced revenue against the cost of the
// hours put into it plus the purchases charged to it. Every figure comes from
// the server, including the percentages.

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useFormat } from "@/hooks/use-format";
import { useLoad } from "@/hooks/use-load";
import { api, ApiError } from "@/lib/api";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/app/stat-card";
import { formatHours, formatPct, type ProjectTabProps } from "./shared";

export type Profitability = {
  currency: string;
  revenue: { invoiced: string; draft_pending: string };
  costs: { labour: string; expenses: string; total: string };
  margin: string;
  margin_pct: string | null;
  hours: {
    logged: string;
    billable: string;
    approved: string;
    invoiced: string;
    budget: string | null;
    without_cost: string;
  };
  budget: {
    amount: string | null;
    consumed_pct: string | null;
    hours_consumed_pct: string | null;
  };
};

export function ProfitabilityTab({ project }: ProjectTabProps) {
  const t = useTranslations("projects");
  const format = useFormat();
  const [data, setData] = useState<Profitability | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setData(await api<Profitability>(`/projects/${project.id}/profitability`));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("profitability.loadError"));
    }
  }, [project.id, t]);
  useLoad(fetchData);

  if (!data) return <Skeleton className="h-64 w-full" />;

  const money = (value: string) => format.money(value, data.currency);
  const hoursLabel = (value: string) => formatHours(value, format);
  const pct = (value: string) => formatPct(value, format);
  const negative = Number(data.margin) < 0;
  const uncosted = Number(data.hours.without_cost) > 0;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          title={t("profitability.invoiced")}
          value={money(data.revenue.invoiced)}
          hint={
            Number(data.revenue.draft_pending) > 0
              ? t("profitability.inDraft", { amount: money(data.revenue.draft_pending) })
              : t("profitability.exclIgi")
          }
        />
        <StatCard
          title={t("profitability.costs")}
          value={money(data.costs.total)}
          hint={t("profitability.costsHint", {
            labour: money(data.costs.labour),
            expenses: money(data.costs.expenses),
          })}
        />
        <StatCard
          title={t("profitability.margin")}
          value={<span className={negative ? "text-destructive" : ""}>{money(data.margin)}</span>}
          hint={data.margin_pct === null ? t("profitability.noRevenue") : pct(data.margin_pct)}
        />
        <StatCard
          title={t("profitability.hoursSpent")}
          value={hoursLabel(data.hours.logged)}
          hint={
            data.hours.budget
              ? t("profitability.ofPlanned", { hours: hoursLabel(data.hours.budget) })
              : t("profitability.billableHours", { hours: hoursLabel(data.hours.billable) })
          }
        />
      </div>

      {uncosted && (
        <Alert>
          <AlertDescription>
            {t("profitability.uncosted", { hours: hoursLabel(data.hours.without_cost) })}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <Card>
          <CardContent className="px-4 py-4">
            <h2 className="mb-2 text-sm font-semibold">{t("profitability.statement")}</h2>
            <dl className="space-y-1.5 text-sm">
              <Row label={t("profitability.invoicedBase")} value={money(data.revenue.invoiced)} />
              <Row label={t("profitability.toIssue")} value={money(data.revenue.draft_pending)} muted />
              <Row label={t("profitability.labourCost")} value={`− ${money(data.costs.labour)}`} />
              <Row label={t("profitability.expenses")} value={`− ${money(data.costs.expenses)}`} />
              <div className="border-t pt-1.5">
                <Row
                  label={t("profitability.margin")}
                  value={money(data.margin)}
                  strong
                  negative={negative}
                />
              </div>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="px-4 py-4">
            <h2 className="mb-2 text-sm font-semibold">{t("fields.hours")}</h2>
            <dl className="space-y-1.5 text-sm">
              <Row label={t("profitability.spent")} value={hoursLabel(data.hours.logged)} />
              <Row label={t("profitability.billable")} value={hoursLabel(data.hours.billable)} />
              <Row
                label={t("profitability.approvedUninvoiced")}
                value={hoursLabel(data.hours.approved)}
              />
              <Row
                label={t("profitability.alreadyInvoiced")}
                value={hoursLabel(data.hours.invoiced)}
              />
              {data.hours.budget && (
                <Row
                  label={t("profitability.budgeted")}
                  value={
                    data.budget.hours_consumed_pct
                      ? t("profitability.hoursConsumed", {
                          hours: hoursLabel(data.hours.budget),
                          pct: pct(data.budget.hours_consumed_pct),
                        })
                      : hoursLabel(data.hours.budget)
                  }
                />
              )}
              {data.budget.amount && (
                <Row
                  label={t("fields.budget")}
                  value={
                    data.budget.consumed_pct
                      ? t("profitability.amountInvoiced", {
                          amount: money(data.budget.amount),
                          pct: pct(data.budget.consumed_pct),
                        })
                      : money(data.budget.amount)
                  }
                />
              )}
            </dl>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  muted,
  strong,
  negative,
}: {
  label: string;
  value: string;
  muted?: boolean;
  strong?: boolean;
  negative?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={muted ? "text-muted-foreground" : ""}>{label}</dt>
      <dd
        className={[
          "tabular-nums",
          strong ? "font-bold" : "",
          negative ? "text-destructive" : "",
          muted ? "text-muted-foreground" : "",
        ].join(" ")}
      >
        {value}
      </dd>
    </div>
  );
}
