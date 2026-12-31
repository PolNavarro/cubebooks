"use client";

// Last-resort boundary: replaces the root layout when the layout itself (or
// something no other boundary caught) throws. It must bring its own <html>
// and <body>, and it cannot count on the stylesheet or on any component of
// the app, hence the inline styles. The translation provider is gone too, so
// the messages are read directly.

import { useEffect, useSyncExternalStore } from "react";
import { DEFAULT_LOCALE, type Locale } from "@/i18n/config";
import { clientLocale, commonT } from "@/lib/client-i18n";

const noSubscription = () => () => {};

export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
}) {
  const locale = useSyncExternalStore<Locale>(noSubscription, clientLocale, () => DEFAULT_LOCALE);
  const t = commonT(locale);

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang={locale}>
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          padding: 24,
          boxSizing: "border-box",
          textAlign: "center",
          fontFamily: "system-ui, -apple-system, sans-serif",
          background: "#ffffff",
          color: "#0a0a0a",
        }}
      >
        <title>CubeBooks</title>
        <h1 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{t("globalError.title")}</h1>
        <p style={{ margin: 0, fontSize: 14, color: "#737373" }}>
          {t("globalError.description")}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            minHeight: 44,
            padding: "0 24px",
            border: 0,
            borderRadius: 10,
            background: "#171717",
            color: "#fafafa",
            fontSize: 14,
            fontWeight: 500,
            cursor: "pointer",
          }}
        >
          {t("actions.reload")}
        </button>
      </body>
    </html>
  );
}
