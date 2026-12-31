"use client";

// Projects list: search, status filter and the per-project counters that tell
// you at a glance where the work sits. Creating opens a dialog and lands on the
// new project's sheet; everything else is edited there.

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { MoreHorizontal, Plus } from "lucide-react";
import { toast } from "sonner";
import { useFormat } from "@/hooks/use-format";
import { useLoad } from "@/hooks/use-load";
import { api, post, qs, ApiError } from "@/lib/api";
import { useUrlFilters } from "@/lib/use-url-filters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DataTable, type Column } from "@/components/app/data-table";
import { FilterBar, SearchInput, SelectFilter } from "@/components/app/filter-bar";
import { LongText } from "@/components/app/long-text";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { NewProjectDialog } from "./new-project-dialog";
import {
  PROJECT_STATUSES,
  STATUS_BADGE,
  formatDate,
  formatHours,
  type ProjectRow,
} from "./shared";

// Validation of what arrives in the query string; an unknown status falls back
// to "all" instead of reaching the backend.
const FILTER_RULES = {
  status: PROJECT_STATUSES as string[],
};

export default function ProjectsPage() {
  const router = useRouter();
  const t = useTranslations("projects");
  const tc = useTranslations("common");
  const format = useFormat();
  const [rows, setRows] = useState<ProjectRow[] | null>(null);
  // Filters live in the URL (q, status), so a reload or a shared link restores
  // the same list.
  const [filters, setFilters] = useUrlFilters<{ q: string; status: string }>(
    { q: "", status: "" },
    { allowed: FILTER_RULES },
  );
  const [creating, setCreating] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      setRows(await api<ProjectRow[]>(`/projects${qs(filters)}`));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("list.loadError"));
    }
  }, [filters, t]);
  const { reload: load } = useLoad(fetchData);

  async function archive(project: ProjectRow) {
    try {
      await post(`/projects/${project.id}/archive`);
      toast.success(t("list.archived"));
      load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("list.archiveError"));
    }
  }

  async function reactivate(project: ProjectRow) {
    try {
      await post(`/projects/${project.id}/reactivate`);
      toast.success(t("list.reactivated"));
      load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("list.reactivateError"));
    }
  }

  // Narrow desktops keep the project, its budget, status and actions; the
  // rest steps into the row's info tooltip until there is room for it.
  const columns: Column<ProjectRow>[] = [
    {
      key: "code",
      label: t("fields.code"),
      className: "w-24",
      showFrom: "xl",
      render: (project) =>
        project.code ? <span className="font-mono text-xs">{project.code}</span> : "—",
    },
    {
      key: "name",
      label: t("fields.project"),
      mobile: "title",
      render: (project) => (
        <span className="font-medium">
          <LongText text={project.name} className="max-w-40 2xl:max-w-56" />
        </span>
      ),
    },
    {
      key: "contact_name",
      label: tc("fields.customer"),
      showFrom: "lg",
      render: (project) => (
        <LongText
          text={project.contact_name ?? t("list.internal")}
          className="max-w-36 2xl:max-w-48"
        />
      ),
    },
    {
      key: "billing_mode",
      label: t("fields.billing"),
      className: "w-32",
      showFrom: "2xl",
      render: (project) => t(`billing.${project.billing_mode}`),
    },
    {
      key: "hours_logged",
      label: t("fields.hours"),
      className: "w-24 text-right",
      showFrom: "lg",
      render: (project) => (
        <span className="tabular-nums">{formatHours(project.hours_logged, format)}</span>
      ),
    },
    {
      key: "open_tasks",
      label: t("fields.tasks"),
      className: "w-24 text-right",
      showFrom: "xl",
      render: (project) => <span className="tabular-nums">{project.open_tasks}</span>,
    },
    {
      key: "budget_amount",
      label: t("fields.budget"),
      className: "w-32 text-right",
      render: (project) =>
        project.budget_amount ? (
          <Money value={project.budget_amount} currency={project.currency} />
        ) : (
          "—"
        ),
    },
    {
      key: "due_date",
      label: t("fields.delivery"),
      className: "w-28",
      showFrom: "xl",
      render: (project) => formatDate(project.due_date),
    },
    {
      key: "status",
      label: tc("fields.status"),
      className: "w-28",
      render: (project) => (
        <Badge variant="outline" className={STATUS_BADGE[project.status]}>
          {t(`status.${project.status}`)}
        </Badge>
      ),
    },
    {
      key: "actions",
      label: "",
      className: "w-10 text-right",
      render: (project) => (
        // Radix portals bubble to the row's onClick; stop it here.
        <span onClick={(e) => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={tc("fields.actions")}>
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => router.push(`/projects/${project.id}`)}>
                {tc("actions.open")}
              </DropdownMenuItem>
              {project.status === "archived" ? (
                <DropdownMenuItem onSelect={() => reactivate(project)}>
                  {t("list.reactivate")}
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem variant="destructive" onSelect={() => archive(project)}>
                  {t("list.archive")}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={t("list.title")}
        description={t("list.description")}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" />
            {t("list.new")}
          </Button>
        }
      />

      <FilterBar>
        <SelectFilter
          value={filters.status}
          onChange={(status) => setFilters({ status })}
          options={PROJECT_STATUSES.map((value) => ({ value, label: t(`status.${value}`) }))}
          placeholder={tc("fields.status")}
          allLabel={t("list.allStatuses")}
        />
        <SearchInput
          value={filters.q}
          onChange={(q) => setFilters({ q })}
          placeholder={t("list.search")}
          className="ml-auto"
        />
      </FilterBar>

      <DataTable
        columns={columns}
        rows={rows ?? []}
        loading={rows === null}
        rowHref={(project) => `/projects/${project.id}`}
        emptyText={t("list.empty")}
        footer={
          rows && rows.length > 0 ? (
            <span className="text-muted-foreground">
              {t("list.count", { count: rows.length })}
            </span>
          ) : undefined
        }
      />

      <NewProjectDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}
