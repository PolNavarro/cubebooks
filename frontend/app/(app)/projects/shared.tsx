// Types and small helpers shared by the projects list and the project sheet.

import type { Format } from "@/lib/format";

export type ProjectStatus = "active" | "on_hold" | "completed" | "archived";
export type BillingMode = "hourly" | "fixed_price" | "non_billable";

export type Stage = {
  id: string;
  name: string;
  position: number;
  is_done: boolean;
};

export type Member = {
  id: string;
  employee_id: string;
  employee_name: string | null;
  role: string | null;
  hourly_rate: string | null;
  hourly_cost: string | null;
};

export type Task = {
  id: string;
  name: string;
  description: string | null;
  stage_id: string | null;
  assignee_employee_id: string | null;
  estimate_hours: string | null;
  due_date: string | null;
  billable: boolean;
  hourly_rate: string | null;
  position: number;
  completed_at: string | null;
};

export type Project = {
  id: string;
  code: string | null;
  name: string;
  description: string | null;
  contact_id: string | null;
  invoice_series_id: string | null;
  status: ProjectStatus;
  billing_mode: BillingMode;
  currency: string;
  hourly_rate: string | null;
  budget_amount: string | null;
  budget_hours: string | null;
  start_date: string | null;
  due_date: string | null;
  completed_at: string | null;
  notes: string | null;
};

export type ProjectDetail = Project & {
  contact_name: string | null;
  stages: Stage[];
  members: Member[];
};

export type ProjectRow = Project & {
  contact_name: string | null;
  hours_logged: string;
  open_tasks: number;
};

export type Employee = { id: string; name: string; user_id: string | null };

export type Milestone = {
  id: string;
  name: string;
  description: string | null;
  amount: string;
  due_date: string | null;
  position: number;
  status: "pending" | "invoiced";
  invoice_id: string | null;
  service_id: string | null;
  tax_id: string | null;
};

export type BillingGroupBy = "task" | "employee" | "single";

// The labels of these values are under `groupBy` in the projects messages.
export const GROUP_BY_VALUES: BillingGroupBy[] = ["task", "employee", "single"];

export type PreviewLine = {
  description: string;
  qty: string;
  unit_price: string;
  amount: string;
  rate_source: string;
  entry_ids: string[];
};

export type BillingPreview = {
  lines: PreviewLine[];
  subtotal: string;
  entry_count: number;
  unbillable: { entry_id: string; entry_date: string; minutes: number; reason: string }[];
};

export type TimeEntryStatus = "running" | "draft" | "approved" | "invoiced";

export type TimeEntry = {
  id: string;
  project_id: string;
  project_name: string | null;
  task_id: string | null;
  task_name: string | null;
  employee_id: string;
  employee_name: string | null;
  entry_date: string;
  minutes: number;
  hours: string;
  description: string | null;
  billable: boolean;
  status: TimeEntryStatus;
  started_at: string | null;
  hourly_rate: string | null;
  /** Price typed on this entry; null means it follows the hierarchy. */
  manual_hourly_rate: string | null;
  rate_source: "manual" | "inherited";
  hourly_cost: string | null;
  invoice_id: string | null;
};

export const TIME_STATUS_BADGE: Record<TimeEntryStatus, string> = {
  running: "border-violet-200 bg-violet-100 text-violet-700",
  draft: "border-zinc-300 bg-zinc-200 text-zinc-600",
  approved: "border-emerald-200 bg-emerald-100 text-emerald-700",
  invoiced: "border-sky-200 bg-sky-100 text-sky-700",
};

/** Every tab of the project sheet gets the loaded project plus a way to reload
 *  it after a mutation. Declared here so the tabs never import the page. */
export type ProjectTabProps = {
  project: ProjectDetail;
  refresh: () => void;
};

export const STATUS_BADGE: Record<ProjectStatus, string> = {
  active: "border-emerald-200 bg-emerald-100 text-emerald-700",
  on_hold: "border-amber-200 bg-amber-100 text-amber-700",
  completed: "border-sky-200 bg-sky-100 text-sky-700",
  archived: "border-zinc-300 bg-zinc-200 text-zinc-600",
};

export const PROJECT_STATUSES: ProjectStatus[] = ["active", "on_hold", "completed", "archived"];

export const BILLING_MODES: BillingMode[] = ["hourly", "fixed_price", "non_billable"];

/** "2026-08-04" -> "04/08/2026". Split instead of Date parsing: a date-only
 *  string parsed as UTC shifts a day backwards in negative-offset zones. */
export function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const [year, month, day] = iso.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

/** Decimal string from the API into a number input value. The backend keeps
 *  rates at four decimals, so "75.0000" would otherwise show up in the field. */
export function toInputNumber(value: string | null): string {
  if (value === null || value === "") return "";
  const parsed = Number(value);
  return Number.isFinite(parsed) ? String(parsed) : value;
}

/** Hours as a compact "12,5 h" label. */
export function formatHours(value: string | number | null, format: Format): string {
  if (value === null) return "—";
  const hours = Number(value);
  if (!Number.isFinite(hours)) return "—";
  return `${format.number(hours, { maximumFractionDigits: 2 })} h`;
}

/** Backend percentages arrive as plain strings ("43.19"); render them in the
 *  same locale as the money next to them. Null means undefined, not 0. */
export function formatPct(value: string | null, format: Format): string {
  if (value === null) return "—";
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return "—";
  return format.number(parsed / 100, {
    style: "percent",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Minutes as "1:30", the shape people type back into the timesheet. */
export function formatDuration(minutes: number): string {
  if (!minutes) return "";
  const sign = minutes < 0 ? "-" : "";
  const total = Math.abs(Math.round(minutes));
  return `${sign}${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * Parse what somebody types into a timesheet cell: "1:30", "1,5", "1.5", "90m",
 * "2h", "1h30". Returns minutes, or null when it makes no sense — the caller
 * decides whether that means "leave it alone" or "show an error".
 */
export function parseDuration(input: string): number | null {
  const text = input.trim().toLowerCase().replace(",", ".");
  if (text === "") return 0;

  const colon = text.match(/^(\d+):([0-5]?\d)$/);
  if (colon) return Number(colon[1]) * 60 + Number(colon[2]);

  const hoursAndMinutes = text.match(/^(\d+)\s*h\s*(\d+)\s*(?:m|min)?$/);
  if (hoursAndMinutes) return Number(hoursAndMinutes[1]) * 60 + Number(hoursAndMinutes[2]);

  const minutesOnly = text.match(/^(\d+(?:\.\d+)?)\s*(?:m|min)$/);
  if (minutesOnly) return Math.round(Number(minutesOnly[1]));

  const decimalHours = text.match(/^(\d+(?:\.\d+)?)\s*h?$/);
  if (decimalHours) return Math.round(Number(decimalHours[1]) * 60);

  return null;
}

/** Local YYYY-MM-DD. Never toISOString(): that shifts a day in western zones. */
export function isoDate(value: Date): string {
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${value.getFullYear()}-${month}-${day}`;
}

export function todayIso(): string {
  return isoDate(new Date());
}

/** Parse a YYYY-MM-DD as a *local* date, so no timezone maths can move it. */
export function parseIsoDate(iso: string): Date {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(iso: string, days: number): string {
  const date = parseIsoDate(iso);
  date.setDate(date.getDate() + days);
  return isoDate(date);
}

/** Monday of the week containing `iso`. Spanish weeks start on Monday. */
export function startOfWeek(iso: string): string {
  const date = parseIsoDate(iso);
  const weekday = (date.getDay() + 6) % 7; // 0 = Monday
  date.setDate(date.getDate() - weekday);
  return isoDate(date);
}

// Monday first; the labels are under `weekdays` in the projects messages.
export const WEEKDAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
