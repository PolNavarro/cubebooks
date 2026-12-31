// Numbers, money and dates in the chosen language. Components get these from
// useFormat() (hooks/use-format) or getFormat() (i18n/server); helpers outside
// React take the returned object as an argument.

import type { Locale } from "@/i18n/config";

/** Regional format behind each language: day-month order everywhere. */
export const FORMAT_LOCALES: Record<Locale, string> = {
  en: "en-GB",
  es: "es-AD",
  fr: "fr-FR",
};

type DateInput = Date | string | number;

// A bare "YYYY-MM-DD" is a calendar day, not midnight UTC.
function toDate(value: DateInput): Date {
  if (typeof value === "string") {
    const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (day) return new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]));
  }
  return new Date(value);
}

export function createFormat(locale: Locale) {
  const tag = FORMAT_LOCALES[locale];
  return {
    /** UI language: "en", "es" or "fr". */
    locale,
    /** BCP 47 tag to pass to Intl APIs not covered here. */
    tag,
    money(value: string | number, currency = "EUR"): string {
      return new Intl.NumberFormat(tag, { style: "currency", currency }).format(Number(value));
    },
    number(value: string | number, options?: Intl.NumberFormatOptions): string {
      return new Intl.NumberFormat(tag, options).format(Number(value));
    },
    date(value: DateInput, options?: Intl.DateTimeFormatOptions): string {
      return toDate(value).toLocaleDateString(tag, options);
    },
    dateTime(value: DateInput, options?: Intl.DateTimeFormatOptions): string {
      return toDate(value).toLocaleString(tag, options);
    },
  };
}

export type Format = ReturnType<typeof createFormat>;
