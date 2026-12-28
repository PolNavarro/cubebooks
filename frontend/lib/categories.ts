// Shared category types and helpers for the pickers and the category manager.

import { api } from "@/lib/api";
import { clientLocale } from "@/lib/client-i18n";

export type CategoryKind = "income" | "expense";

export type CategoryLite = { id: string; name: string; kind: string };

export type CategoryUsage = {
  transactions: number;
  rules: number;
  expenses: number;
  contacts: number;
  services: number;
  recon_rules: number;
  reconciliations: number;
  total: number;
};

export type CategoryRow = {
  id: string;
  parent_id: string | null;
  name: string;
  kind: CategoryKind;
  account_code: string | null;
  // True when the merchant dictionary assigns this category by its name.
  builtin: boolean;
  usage: CategoryUsage;
};

/**
 * Mirror of the backend's duplicate key: NFKD, combining marks stripped,
 * lowercase, whitespace collapsed. Two names with the same key are the same
 * category for the server, whatever their kind.
 */
export function categoryNameKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Expense first, then income; each group by name. */
export function sortCategories<T extends { name: string; kind: string }>(rows: T[]): T[] {
  const rank = (kind: string) => (kind === "expense" ? 0 : 1);
  return [...rows].sort(
    (a, b) => rank(a.kind) - rank(b.kind) || a.name.localeCompare(b.name, clientLocale()),
  );
}

export async function fetchCategories(): Promise<CategoryLite[]> {
  const rows = await api<CategoryLite[]>("/catalog/categories");
  return sortCategories(rows.map(({ id, name, kind }) => ({ id, name, kind })));
}

type UsageTranslator = (key: string, values?: { count: number }) => string;

/**
 * "128 transactions · 2 rules", or "Not in use" when nothing references it.
 * `t` comes from useTranslations("common.usage").
 */
export function usageLabel(usage: CategoryUsage, t: UsageTranslator): string {
  const counts: [key: string, count: number][] = [
    ["transactions", usage.transactions],
    ["rules", usage.rules],
    ["expenses", usage.expenses],
    ["contacts", usage.contacts],
    ["services", usage.services],
    ["reconRules", usage.recon_rules],
    ["reconciliations", usage.reconciliations],
  ];
  const parts = counts.filter(([, count]) => count).map(([key, count]) => t(key, { count }));
  return parts.length ? parts.join(" · ") : t("unused");
}
