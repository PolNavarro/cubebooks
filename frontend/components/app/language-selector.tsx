"use client";

// Language picker. A native select: keyboard, screen readers and the phone's
// own wheel work without anything extra. Switching re-renders the page in
// place, so whatever is on screen (forms included) is kept.

import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Globe } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { LOCALES, LOCALE_NAMES, resolveLocale } from "@/i18n/config";
import { setLocaleCookie } from "@/lib/client-i18n";
import { cn } from "@/lib/utils";

export function LanguageSelector({ className }: { className?: string }) {
  const t = useTranslations("common.language");
  const router = useRouter();
  const locale = resolveLocale(useLocale());
  const [shown, setShown] = useOptimistic(locale);
  const [, startTransition] = useTransition();

  return (
    <label
      className={cn(
        "inline-flex items-center gap-1.5 text-xs text-muted-foreground max-md:min-h-11 max-md:text-base",
        className,
      )}
    >
      <Globe className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="sr-only">{t("label")}</span>
      <select
        value={shown}
        onChange={(event) => {
          const next = resolveLocale(event.target.value);
          setLocaleCookie(next);
          startTransition(() => {
            setShown(next);
            router.refresh();
          });
        }}
        className="cursor-pointer rounded-sm bg-transparent py-0.5 outline-hidden focus-visible:ring-2 focus-visible:ring-ring [&>option]:bg-background [&>option]:text-foreground"
      >
        {LOCALES.map((code) => (
          <option key={code} value={code} lang={code}>
            {LOCALE_NAMES[code]}
          </option>
        ))}
      </select>
    </label>
  );
}
