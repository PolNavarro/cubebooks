import { useMemo } from "react";
import { useLocale } from "next-intl";
import { resolveLocale } from "@/i18n/config";
import { createFormat, type Format } from "@/lib/format";

/** Formatters for the current language; re-renders when it changes. */
export function useFormat(): Format {
  const locale = resolveLocale(useLocale());
  return useMemo(() => createFormat(locale), [locale]);
}
