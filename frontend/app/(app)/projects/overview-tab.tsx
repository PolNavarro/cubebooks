"use client";

// Project overview: the numbers you want before opening anything else, plus the
// plain data of the sheet. Hours and profitability land here in later phases.

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { api } from "@/lib/api";
import { useFormat } from "@/hooks/use-format";
import { Card, CardContent } from "@/components/ui/card";
import { StatCard } from "@/components/app/stat-card";
import {
  formatDate,
  formatHours,
  type ProjectTabProps,
  type Task,
} from "./shared";

export function OverviewTab({ project }: ProjectTabProps) {
  const t = useTranslations("projects");
  const tc = useTranslations("common");
  const format = useFormat();
  const [tasks, setTasks] = useState<Task[]>([]);

  useEffect(() => {
    api<Task[]>(`/projects/${project.id}/tasks`)
      .then(setTasks)
      .catch(() => setTasks([]));
  }, [project.id]);

  const open = tasks.filter((task) => task.completed_at === null).length;
  const estimated = tasks.reduce((total, task) => total + Number(task.estimate_hours ?? 0), 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          title={t("fields.budget")}
          value={
            project.budget_amount
              ? format.money(project.budget_amount, project.currency)
              : "—"
          }
          hint={
            project.budget_hours
              ? t("overview.budgetHours", { hours: formatHours(project.budget_hours, format) })
              : undefined
          }
        />
        <StatCard
          title={t("overview.estimatedHours")}
          value={formatHours(estimated, format)}
          hint={t("overview.taskSum")}
        />
        <StatCard
          title={t("overview.openTasks")}
          value={open}
          hint={t("overview.tasksTotal", { count: tasks.length })}
        />
        <StatCard
          title={t("fields.rate")}
          value={project.hourly_rate ? format.money(project.hourly_rate, project.currency) : "—"}
          hint={t("overview.defaultRate")}
        />
      </div>

      <Card>
        <CardContent className="grid gap-x-8 gap-y-3 px-4 py-4 sm:grid-cols-2">
          <InfoRow
            label={tc("fields.customer")}
            value={project.contact_name ?? t("internalProject")}
          />
          <InfoRow label={tc("fields.status")} value={t(`status.${project.status}`)} />
          <InfoRow label={t("fields.billing")} value={t(`billing.${project.billing_mode}`)} />
          <InfoRow label={t("fields.code")} value={project.code ?? "—"} />
          <InfoRow label={t("fields.start")} value={formatDate(project.start_date)} />
          <InfoRow label={t("fields.delivery")} value={formatDate(project.due_date)} />
          <InfoRow
            label={t("fields.team")}
            value={
              project.members.length
                ? project.members.map((member) => member.employee_name ?? "—").join(", ")
                : t("unassigned")
            }
          />
          <InfoRow label={t("overview.columns")} value={project.stages.map((s) => s.name).join(" → ")} />
        </CardContent>
      </Card>

      {project.description && (
        <Card>
          <CardContent className="px-4 py-4">
            <div className="text-xs font-medium text-muted-foreground">{tc("fields.description")}</div>
            <p className="mt-1 whitespace-pre-wrap text-sm">{project.description}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-dashed pb-2 last:border-0">
      <dt className="shrink-0 text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="truncate text-right text-sm">{value}</dd>
    </div>
  );
}
