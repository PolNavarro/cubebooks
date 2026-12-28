"use client";

// Employees: list with navigation to the full-page editor and a per-row
// terminate ("dar de baja") action.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { MoreHorizontal, Plus } from "lucide-react";
import { useFormat } from "@/hooks/use-format";
import { api, post, ApiError, type Paged } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DataTable, type Column } from "@/components/app/data-table";
import { LongText } from "@/components/app/long-text";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import type { Format } from "@/lib/format";
import type { Employee } from "./employee-editor";

function formatPct(format: Format, value: string | number): string {
  return format.number(Number(value) / 100, { style: "percent", maximumFractionDigits: 2 });
}

export default function EmployeesPage() {
  const router = useRouter();
  const t = useTranslations("payroll");
  const tc = useTranslations("common");
  const format = useFormat();
  const [employees, setEmployees] = useState<Employee[] | null>(null);

  const refresh = useCallback(() => {
    // include_inactive keeps terminated employees visible ("Baja" badge).
    api<Employee[] | Paged<Employee>>("/payroll/employees?include_inactive=true")
      .then((res) => setEmployees(Array.isArray(res) ? res : res.items))
      .catch(console.error);
  }, []);

  useEffect(refresh, [refresh]);

  function openEdit(employee: Employee) {
    router.push(`/payroll/employees/${employee.id}`);
  }

  async function terminate(employee: Employee) {
    try {
      await post(`/payroll/employees/${employee.id}/deactivate`);
      toast.success(t("employees.terminated"));
      refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    }
  }

  // Narrow desktops keep name, salary, status and actions; position and the
  // withholding rates move into the name's info tooltip until lg/xl.
  const columns: Column<Employee>[] = [
    {
      key: "name",
      label: tc("fields.name"),
      render: (employee) => (
        <div>
          <div className="font-medium">
            <LongText text={employee.name} className="max-w-40 xl:max-w-64 2xl:max-w-80" />
          </div>
          {employee.tax_id && (
            <div className="text-xs text-muted-foreground">{employee.tax_id}</div>
          )}
        </div>
      ),
    },
    {
      key: "position",
      label: t("employees.position"),
      showFrom: "lg",
      render: (employee) =>
        employee.position ? (
          <LongText text={employee.position} className="max-w-40 xl:max-w-64 2xl:max-w-80" />
        ) : (
          "—"
        ),
    },
    {
      key: "gross_monthly",
      label: t("employees.grossMonthly"),
      className: "text-right",
      render: (employee) => <Money value={employee.gross_monthly} />,
    },
    {
      key: "irpf_pct",
      label: t("employees.irpfPct"),
      className: "text-right",
      showFrom: "lg",
      render: (employee) => <span className="tabular-nums">{formatPct(format, employee.irpf_pct)}</span>,
    },
    {
      key: "cass",
      label: t("employees.cassPct"),
      className: "text-right",
      showFrom: "xl",
      render: (employee) => (
        <span className="tabular-nums">
          {formatPct(format, employee.cass_employee_pct)}
          <span className="text-muted-foreground"> + {formatPct(format, employee.cass_employer_pct)}</span>
        </span>
      ),
    },
    {
      key: "active",
      label: tc("fields.status"),
      render: (employee) =>
        employee.active ? (
          <Badge variant="outline" className="border-emerald-200 bg-emerald-100 text-emerald-700">
            {t("employees.active")}
          </Badge>
        ) : (
          <Badge variant="outline" className="border-zinc-300 bg-zinc-200 text-zinc-600">
            {t("employees.inactive")}
          </Badge>
        ),
    },
    {
      key: "actions",
      label: "",
      className: "w-10 text-right",
      render: (employee) => (
        // Stop propagation so the row click (edit) does not fire from the menu.
        <span onClick={(e) => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={tc("fields.actions")}>
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => openEdit(employee)}>{tc("actions.edit")}</DropdownMenuItem>
              {employee.active && (
                <DropdownMenuItem variant="destructive" onSelect={() => terminate(employee)}>
                  {t("employees.terminate")}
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
        title={t("employees.title")}
        description={t("employees.description")}
        actions={
          <Button asChild>
            <Link href="/payroll/employees/new">
              <Plus className="size-4" />
              {t("employees.new")}
            </Link>
          </Button>
        }
      />

      <DataTable
        columns={columns}
        rows={employees ?? []}
        loading={employees === null}
        rowHref={(employee) => `/payroll/employees/${employee.id}`}
        emptyText={t("employees.empty")}
        footer={
          employees && employees.length > 0 ? (
            <span className="text-muted-foreground">
              {t("employees.footer", {
                total: employees.length,
                active: employees.filter((e) => e.active).length,
              })}
            </span>
          ) : undefined
        }
      />
    </div>
  );
}
