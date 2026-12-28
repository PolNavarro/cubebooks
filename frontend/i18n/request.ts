import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { LOCALE_COOKIE, NAMESPACES, resolveLocale } from "./config";

export default getRequestConfig(async () => {
  // The browser's language is ignored on purpose: no cookie means English.
  const locale = resolveLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const messages = await Promise.all(
    NAMESPACES.map(async (namespace) => [
      namespace,
      (await import(`../messages/${locale}/${namespace}.json`)).default,
    ]),
  );
  return { locale, messages: Object.fromEntries(messages), timeZone: "Europe/Andorra" };
});
