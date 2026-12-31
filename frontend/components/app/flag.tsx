// Emoji flag for an ISO-3166 alpha-2 country code, labelled with the country
// name for screen readers. Renders nothing for unknown codes.

import { useLocale } from "next-intl";
import { countryName, findByCode, flagEmoji } from "@/lib/countries";

export function Flag({ code, className }: { code: string; className?: string }) {
  const locale = useLocale();
  const emoji = flagEmoji(code);
  const country = findByCode(code);
  if (!emoji || !country) return null;
  return (
    <span role="img" aria-label={countryName(country, locale)} className={className}>
      {emoji}
    </span>
  );
}
