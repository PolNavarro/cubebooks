// Language for browser code that runs outside React (the API client, plain
// helpers). Components use useTranslations and useFormat instead. The cookie
// is read on every call, so nothing is cached between requests on the server,
// where this always answers English.

import { createTranslator } from "next-intl";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  resolveLocale,
  type Locale,
} from "@/i18n/config";
import en from "@/messages/en/common.json";
import es from "@/messages/es/common.json";
import fr from "@/messages/fr/common.json";

const COMMON = { en, es, fr };

export function clientLocale(): Locale {
  if (typeof document === "undefined") return DEFAULT_LOCALE;
  const cookie = new RegExp(`(?:^|;\\s*)${LOCALE_COOKIE}=([^;]*)`).exec(document.cookie);
  return resolveLocale(cookie?.[1]);
}

export function setLocaleCookie(locale: Locale): void {
  document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE}; SameSite=Lax`;
}

/** Translator for the "common" namespace. */
export function commonT(locale: Locale = clientLocale()) {
  return createTranslator({ locale, messages: COMMON[locale] });
}
