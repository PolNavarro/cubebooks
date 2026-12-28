"use client";

// Full-page employee editor shared by /payroll/employees/new and
// /payroll/employees/[id]. The API has no GET-by-id endpoint, so edit mode
// loads the list (including inactive) and picks the employee out of it.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { api, post, put, ApiError, type Paged } from "@/lib/api";
import { commonT } from "@/lib/client-i18n";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AmountInput } from "@/components/ui/amount-input";
import { parseAmount } from "@/lib/amount";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { DraftNotice } from "@/components/app/draft-notice";
import { PageHeader } from "@/components/app/page-header";
import { useFormDraft } from "@/hooks/use-form-draft";

// Sentinel: Radix Select has no value for "nothing selected".
const NO_USER = "__none__";

type OrgMember = { user_id: string; name: string; email: string };

export type Employee = {
  id: string;
  name: string;
  tax_id: string | null;
  cass_number: string | null;
  email: string | null;
  iban: string | null;
  position: string | null;
  user_id: string | null;
  gross_monthly: string;
  hourly_cost: string | null;
  irpf_pct: string;
  cass_employee_pct: string;
  cass_employer_pct: string;
  active: boolean;
  hired_at: string | null;
  terminated_at: string | null;
  notes: string | null;
};

type FormState = {
  name: string;
  position: string;
  tax_id: string;
  cass_number: string;
  email: string;
  iban: string;
  user_id: string;
  gross_monthly: string;
  hourly_cost: string;
  irpf_pct: string;
  cass_employee_pct: string;
  cass_employer_pct: string;
  hired_at: string;
  terminated_at: string;
  notes: string;
};

function emptyForm(): FormState {
  return {
    name: "",
    position: "",
    tax_id: "",
    cass_number: "",
    email: "",
    iban: "",
    user_id: "",
    gross_monthly: "",
    hourly_cost: "",
    irpf_pct: "",
    // Andorran CASS defaults, mirrored from the backend model.
    cass_employee_pct: "6.5",
    cass_employer_pct: "15.5",
    hired_at: "",
    terminated_at: "",
    notes: "",
  };
}

function formFromEmployee(employee: Employee): FormState {
  return {
    name: employee.name,
    position: employee.position ?? "",
    tax_id: employee.tax_id ?? "",
    cass_number: employee.cass_number ?? "",
    email: employee.email ?? "",
    iban: employee.iban ?? "",
    user_id: employee.user_id ?? "",
    gross_monthly: String(employee.gross_monthly),
    hourly_cost: employee.hourly_cost === null ? "" : String(Number(employee.hourly_cost)),
    irpf_pct: String(employee.irpf_pct),
    cass_employee_pct: String(employee.cass_employee_pct),
    cass_employer_pct: String(employee.cass_employer_pct),
    hired_at: employee.hired_at ?? "",
    terminated_at: employee.terminated_at ?? "",
    notes: employee.notes ?? "",
  };
}

export function EmployeeEditor({ employeeId }: { employeeId?: string }) {
  const isEdit = employeeId !== undefined;
  const router = useRouter();
  const t = useTranslations("payroll");
  const tc = useTranslations("common");
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [loading, setLoading] = useState(isEdit);
  const [notFound, setNotFound] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [members, setMembers] = useState<OrgMember[]>([]);

  useEffect(() => {
    api<OrgMember[]>("/orgs/current/members")
      .then(setMembers)
      .catch(() => setMembers([]));
  }, []);
  const [deactivating, setDeactivating] = useState(false);

  useEffect(() => {
    if (!employeeId) return;
    // The effect runs twice in StrictMode: the answer of the cancelled run
    // must not land late and wipe a draft restored in between.
    let cancelled = false;
    api<Employee[] | Paged<Employee>>("/payroll/employees?include_inactive=true")
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res) ? res : res.items;
        const found = list.find((e) => e.id === employeeId);
        if (!found) {
          setNotFound(true);
          return;
        }
        setEmployee(found);
        setForm(formFromEmployee(found));
      })
      .catch((err) => {
        if (cancelled) return;
        // Not the component translator: a language switch must not reload
        // the employee over what is being typed.
        toast.error(err instanceof ApiError ? err.message : commonT()("errors.short"));
        setNotFound(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [employeeId]);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  // Local draft: what is typed survives a tab tap, the back gesture or iOS
  // dropping the app in the background.
  const draft = useFormDraft({
    type: "employee",
    id: employeeId,
    state: form,
    ready: isEdit ? !loading && employee !== null : true,
    restore: (saved) => setForm((prev) => ({ ...prev, ...saved })),
  });

  async function save() {
    // Money goes through parseAmount: it refuses what Number() would quietly
    // misread, like "2.500" typed for two thousand five hundred (2.5).
    const grossMonthly = parseAmount(form.gross_monthly || "0");
    // The hourly cost is stored with four decimals.
    const hourlyCost = form.hourly_cost === "" ? null : parseAmount(form.hourly_cost, 4);
    if (grossMonthly === null || (form.hourly_cost !== "" && hourlyCost === null)) {
      toast.error(t("editor.amountError"));
      return;
    }
    // `active` is intentionally absent: the API only changes it through the
    // dedicated /deactivate endpoint.
    const payload = {
      name: form.name.trim(),
      tax_id: form.tax_id.trim() || null,
      cass_number: form.cass_number.trim() || null,
      email: form.email.trim() || null,
      iban: form.iban.trim() || null,
      position: form.position.trim() || null,
      user_id: form.user_id || null,
      gross_monthly: Number(grossMonthly),
      hourly_cost: hourlyCost === null ? null : Number(hourlyCost),
      irpf_pct: Number(form.irpf_pct) || 0,
      cass_employee_pct: Number(form.cass_employee_pct) || 0,
      cass_employer_pct: Number(form.cass_employer_pct) || 0,
      hired_at: form.hired_at || null,
      terminated_at: form.terminated_at || null,
      notes: form.notes.trim() || null,
    };
    setSaving(true);
    try {
      if (isEdit) {
        await put(`/payroll/employees/${employeeId}`, payload);
        toast.success(t("editor.updated"));
      } else {
        await post("/payroll/employees", payload);
        toast.success(t("editor.created"));
      }
      draft.clear();
      router.push("/payroll/employees");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
      setSaving(false);
    }
  }

  async function deactivate() {
    setDeactivating(true);
    try {
      // The backend flips `active` and stamps terminated_at when missing.
      await post(`/payroll/employees/${employeeId}/deactivate`);
      toast.success(t("employees.terminated"));
      draft.clear();
      router.push("/payroll/employees");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
      setDeactivating(false);
    }
  }

  if (loading) {
    return (
      <div>
        <PageHeader title={t("editor.employee")} backHref="/payroll/employees" />
        <Card className="max-w-2xl">
          <CardContent className="space-y-3">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-2/3" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (notFound) {
    return (
      <div>
        <PageHeader title={t("editor.employee")} backHref="/payroll/employees" />
        <p className="text-sm text-muted-foreground">{t("editor.notFound")}</p>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={isEdit ? (employee?.name ?? t("editor.employee")) : t("editor.new")}
        description={
          isEdit
            ? employee && !employee.active
              ? t("editor.left")
              : t("editor.edit")
            : t("editor.create")
        }
        backHref="/payroll/employees"
        actions={
          <>
            {isEdit && employee?.active && (
              <Button variant="outline" onClick={deactivate} disabled={deactivating || saving}>
                {deactivating ? t("editor.terminating") : t("employees.terminate")}
              </Button>
            )}
            <Button onClick={save} disabled={!form.name.trim() || saving || deactivating}>
              {saving ? tc("states.saving") : tc("actions.save")}
            </Button>
          </>
        }
      />

      <div className="max-w-2xl">
        <DraftNotice draft={draft} />
      </div>

      <Card className="max-w-2xl">
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-1">
              <Label htmlFor="employee-name">{t("editor.nameRequired")}</Label>
              <Input
                id="employee-name"
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
              />
            </div>
            <div className="min-w-0 space-y-1">
              <Label htmlFor="employee-position">{t("editor.position")}</Label>
              <Input
                id="employee-position"
                value={form.position}
                onChange={(e) => set("position", e.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-1">
              <Label htmlFor="employee-tax-id">{t("editor.taxId")}</Label>
              <Input
                id="employee-tax-id"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                value={form.tax_id}
                onChange={(e) => set("tax_id", e.target.value)}
              />
            </div>
            <div className="min-w-0 space-y-1">
              <Label htmlFor="employee-cass-number">{t("editor.cassNumber")}</Label>
              <Input
                id="employee-cass-number"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                value={form.cass_number}
                onChange={(e) => set("cass_number", e.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-1">
              <Label htmlFor="employee-email">{tc("fields.email")}</Label>
              <Input
                id="employee-email"
                type="email"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
              />
            </div>
            <div className="min-w-0 space-y-1">
              <Label htmlFor="employee-iban">{t("editor.iban")}</Label>
              <Input
                id="employee-iban"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                value={form.iban}
                onChange={(e) => set("iban", e.target.value)}
              />
            </div>
            <div className="min-w-0 space-y-1">
              <Label htmlFor="employee-user">{t("editor.panelUser")}</Label>
              <Select
                value={form.user_id || NO_USER}
                onValueChange={(value) => set("user_id", value === NO_USER ? "" : value)}
              >
                <SelectTrigger id="employee-user" className="w-full">
                  <SelectValue placeholder={t("editor.notLinked")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_USER}>{t("editor.notLinked")}</SelectItem>
                  {members.map((member) => (
                    <SelectItem key={member.user_id} value={member.user_id}>
                      {member.name} ({member.email})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {t("editor.panelUserHelp")}
              </p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-1">
              <Label htmlFor="employee-gross">{t("editor.grossMonthly")}</Label>
              <AmountInput
                id="employee-gross"
                value={form.gross_monthly}
                onValueChange={(v) => set("gross_monthly", v)}
              />
            </div>
            <div className="min-w-0 space-y-1">
              <Label htmlFor="employee-hourly-cost">{t("editor.hourlyCost")}</Label>
              <AmountInput
                id="employee-hourly-cost"
                placeholder={t("editor.hourlyCostPlaceholder")}
                value={form.hourly_cost}
                onValueChange={(v) => set("hourly_cost", v)}
              />
              <p className="text-xs text-muted-foreground">
                {t("editor.hourlyCostHelp")}
              </p>
            </div>
            <div className="min-w-0 space-y-1">
              <Label htmlFor="employee-irpf">{t("editor.irpfPct")}</Label>
              <AmountInput
                id="employee-irpf"
                value={form.irpf_pct}
                onValueChange={(v) => set("irpf_pct", v)}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-1">
              <Label htmlFor="employee-cass-employee">{t("editor.cassEmployeePct")}</Label>
              <AmountInput
                id="employee-cass-employee"
                value={form.cass_employee_pct}
                onValueChange={(v) => set("cass_employee_pct", v)}
              />
            </div>
            <div className="min-w-0 space-y-1">
              <Label htmlFor="employee-cass-employer">{t("editor.cassEmployerPct")}</Label>
              <AmountInput
                id="employee-cass-employer"
                value={form.cass_employer_pct}
                onValueChange={(v) => set("cass_employer_pct", v)}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-1">
              <Label htmlFor="employee-hired-at">{t("editor.hiredAt")}</Label>
              <Input
                id="employee-hired-at"
                type="date"
                value={form.hired_at}
                onChange={(e) => set("hired_at", e.target.value)}
              />
            </div>
            <div className="min-w-0 space-y-1">
              <Label htmlFor="employee-terminated-at">{t("editor.terminatedAt")}</Label>
              <Input
                id="employee-terminated-at"
                type="date"
                value={form.terminated_at}
                onChange={(e) => set("terminated_at", e.target.value)}
              />
            </div>
          </div>
          <div className="min-w-0 space-y-1">
            <Label htmlFor="employee-notes">{tc("fields.notes")}</Label>
            <Textarea
              id="employee-notes"
              rows={3}
              value={form.notes}
              onChange={(e) => set("notes", e.target.value)}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
