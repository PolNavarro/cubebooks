"use client";

// Hours logged on this project: review, approve in bulk, edit or delete.
// Only approved hours can be billed, so this tab is the gate before invoicing.

import { useCallback, useMemo, useState } from "react";
import { Check, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useFormat } from "@/hooks/use-format";
import { useLoad } from "@/hooks/use-load";
import { api, post, ApiError } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DataTable, type Column } from "@/components/app/data-table";
import { StatCard } from "@/components/app/stat-card";
import { LongText } from "@/components/app/long-text";
import { TimeEntryDialog } from "./time-entry-dialog";
import {
  TIME_STATUS_BADGE,
  formatDate,
  formatDuration,
  formatHours,
  type ProjectTabProps,
  type TimeEntry,
} from "./shared";

export function HoursTab({ project }: ProjectTabProps) {
  const t = useTranslations("projects");
  const tc = useTranslations("common");
  const format = useFormat();
  const [entries, setEntries] = useState<TimeEntry[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<TimeEntry | null>(null);
  const [creating, setCreating] = useState(false);
  const [approving, setApproving] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      setEntries(await api<TimeEntry[]>(`/projects/${project.id}/time-entries`));
      setSelected(new Set());
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("hours.loadError"));
    }
  }, [project.id, t]);
  const { reload: load } = useLoad(fetchData);

  const totals = useMemo(() => {
    const rows = entries ?? [];
    const sum = (filter: (entry: TimeEntry) => boolean) =>
      rows.filter(filter).reduce((total, entry) => total + entry.minutes, 0) / 60;
    return {
      all: sum(() => true),
      draft: sum((entry) => entry.status === "draft"),
      approved: sum((entry) => entry.status === "approved"),
      invoiced: sum((entry) => entry.status === "invoiced"),
    };
  }, [entries]);

  const approvable = (entries ?? []).filter((entry) => entry.status === "draft");

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function approveSelected() {
    if (selected.size === 0) return;
    setApproving(true);
    try {
      await post("/projects/time/entries/approve", { entry_ids: [...selected] });
      toast.success(t("hours.approved"));
      load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("hours.approveError"));
    } finally {
      setApproving(false);
    }
  }

  async function remove(entry: TimeEntry) {
    if (!window.confirm(t("hours.deleteConfirm"))) return;
    try {
      await api(`/projects/time/entries/${entry.id}`, { method: "DELETE" });
      load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("hours.deleteError"));
    }
  }

  const columns: Column<TimeEntry>[] = [
    {
      key: "select",
      label: "",
      className: "w-8",
      render: (entry) =>
        entry.status === "draft" ? (
          <span onClick={(e) => e.stopPropagation()}>
            <Checkbox
              checked={selected.has(entry.id)}
              onCheckedChange={() => toggle(entry.id)}
              aria-label={t("hours.selectEntry")}
            />
          </span>
        ) : null,
    },
    {
      key: "entry_date",
      label: tc("fields.date"),
      className: "w-28",
      render: (entry) => formatDate(entry.entry_date),
    },
    {
      key: "employee_name",
      label: t("fields.person"),
      mobile: "title",
      showFrom: "xl",
      render: (entry) => entry.employee_name ?? "—",
    },
    {
      key: "task_name",
      label: t("fields.task"),
      render: (entry) =>
        entry.task_name ? (
          <LongText text={entry.task_name} className="max-w-32 2xl:max-w-56" />
        ) : (
          "—"
        ),
    },
    {
      key: "description",
      label: tc("fields.description"),
      showFrom: "lg",
      render: (entry) =>
        entry.description ? (
          <span className="text-muted-foreground">
            <LongText text={entry.description} className="max-w-36 2xl:max-w-72" />
          </span>
        ) : (
          "—"
        ),
    },
    {
      key: "minutes",
      label: t("hours.time"),
      className: "w-24 text-right",
      render: (entry) => (
        <span className="tabular-nums">{formatDuration(entry.minutes) || "0:00"}</span>
      ),
    },
    {
      key: "hourly_rate",
      label: t("fields.rate"),
      className: "w-24 text-right",
      showFrom: "xl",
      render: (entry) =>
        entry.billable ? (
          <span className="tabular-nums">
            {entry.hourly_rate
              ? `${format.number(entry.hourly_rate, { maximumFractionDigits: 4, useGrouping: false })} €/h`
              : t("hours.noRate")}
          </span>
        ) : (
          <span className="text-muted-foreground">{t("hours.notBillable")}</span>
        ),
    },
    {
      key: "status",
      label: tc("fields.status"),
      className: "w-28",
      render: (entry) => (
        <Badge variant="outline" className={TIME_STATUS_BADGE[entry.status]}>
          {t(`timeStatus.${entry.status}`)}
        </Badge>
      ),
    },
    {
      key: "actions",
      label: "",
      className: "w-20 text-right",
      render: (entry) => (
        <span className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="ghost"
            size="icon-sm"
            className="max-md:hidden"
            aria-label={tc("actions.edit")}
            disabled={entry.status === "invoiced"}
            onClick={() => setEditing(entry)}
          >
            <Pencil className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            className="max-md:hidden"
            aria-label={tc("actions.delete")}
            disabled={entry.status === "invoiced"}
            onClick={() => remove(entry)}
          >
            <Trash2 className="size-4" />
          </Button>
          {/* Below md the two 28px icons sit too close for a finger: one
              44px trigger opens a menu with full-width rows instead. */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className="size-11 md:hidden"
                aria-label={tc("fields.actions")}
                disabled={entry.status === "invoiced"}
              >
                <MoreHorizontal className="size-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem className="min-h-11" onSelect={() => setEditing(entry)}>
                <Pencil className="size-4" />
                {tc("actions.edit")}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="min-h-11"
                variant="destructive"
                onSelect={() => remove(entry)}
              >
                <Trash2 className="size-4" />
                {tc("actions.delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard title={t("hours.total")} value={formatHours(totals.all, format)} />
        <StatCard title={t("hours.unapproved")} value={formatHours(totals.draft, format)} />
        <StatCard
          title={t("hours.approvedStat")}
          value={formatHours(totals.approved, format)}
          hint={t("hours.readyToInvoice")}
        />
        <StatCard title={t("hours.invoicedStat")} value={formatHours(totals.invoiced, format)} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setCreating(true)}>
          <Plus className="size-4" />
          {t("hours.log")}
        </Button>
        <Button
          variant="outline"
          disabled={selected.size === 0 || approving}
          onClick={approveSelected}
        >
          <Check className="size-4" />
          {selected.size > 0
            ? t("hours.approveCount", { count: selected.size })
            : t("hours.approve")}
        </Button>
        {approvable.length > 0 && (
          <Button
            variant="ghost"
            onClick={() => setSelected(new Set(approvable.map((entry) => entry.id)))}
          >
            {t("hours.selectUnapproved", { count: approvable.length })}
          </Button>
        )}
      </div>

      <DataTable
        columns={columns}
        rows={entries ?? []}
        loading={entries === null}
        emptyText={t("hours.empty")}
      />

      <TimeEntryDialog
        open={creating}
        onOpenChange={setCreating}
        draft={{ project_id: project.id }}
        onSaved={load}
      />
      <TimeEntryDialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        entry={editing}
        onSaved={load}
      />
    </div>
  );
}
