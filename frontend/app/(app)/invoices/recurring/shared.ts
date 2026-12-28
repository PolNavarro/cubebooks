// Shared types and helpers for the recurring invoices pages.

export type Frequency = "weekly" | "monthly" | "quarterly" | "yearly";

/** Line stored on the template; numbers may arrive as decimal strings. */
export type TemplateLine = {
  description: string;
  qty: string | number;
  unit_price: string | number;
  discount_pct: string | number;
  tax_id: string | null;
};

export type RecurringRow = {
  id: string;
  name: string;
  contact_id: string;
  contact_name: string | null;
  frequency: Frequency;
  interval: number;
  next_run_date: string;
  end_date: string | null;
  auto_issue: boolean;
  auto_send: boolean;
  currency: string;
  payment_method: string | null;
  tags: string[] | null;
  notes: string | null;
  template_lines: TemplateLine[] | null;
  active: boolean;
  last_run_at: string | null;
  next_amount: string | null;
};

export type RunRow = {
  run_date: string;
  status: string;
  invoice_id: string | null;
  invoice_full_number: string | null;
  amount_total: string | null;
  error: string | null;
};

export const FREQUENCIES: Frequency[] = ["weekly", "monthly", "quarterly", "yearly"];

/** "Monthly", or "Monthly · every 3 months" when the interval is > 1. */
export function frequencyLabel(
  t: (key: string, values?: Record<string, number>) => string,
  frequency: string,
  interval: number,
): string {
  if (!FREQUENCIES.includes(frequency as Frequency)) return frequency;
  return interval > 1
    ? t(`recurring.frequencyEvery.${frequency}`, { count: interval })
    : t(`recurring.frequency.${frequency}`);
}

/** Today as YYYY-MM-DD in local time, comparable to backend date strings. */
export function todayIso(): string {
  const now = new Date();
  const month = `${now.getMonth() + 1}`.padStart(2, "0");
  const day = `${now.getDate()}`.padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}
