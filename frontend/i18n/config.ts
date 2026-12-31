// Languages of the panel. The choice lives in a cookie, never in the URL.

export const LOCALES = ["en", "es", "fr"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "NEXT_LOCALE";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Each language under its own name, as shown in the selector. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  es: "Español", // i18n-ignore
  fr: "Français",
};

/** One file per namespace under messages/<locale>/. */
export const NAMESPACES = [
  "common",
  "shell",
  "shared",
  "importWizard",
  "auth",
  "publicPages",
  "settings",
  "admin",
  "audit",
  "communications",
  "invoices",
  "quotes",
  "services",
  "projects",
  "contracts",
  "contacts",
  "banking",
  "recon",
  "treasury",
  "accounting",
  "purchases",
  "analytics",
  "reports",
  "payroll",
  "taxes",
  "dashboard",
] as const;

export function isLocale(value: unknown): value is Locale {
  return (LOCALES as readonly unknown[]).includes(value);
}

export function resolveLocale(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}
