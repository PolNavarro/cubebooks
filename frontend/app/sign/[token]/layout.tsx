import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

// A signing link is a capability handed to one counterparty. It must never end
// up in a search index.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("publicPages.sign");
  return { robots: { index: false, follow: false }, title: t("signDocument") };
}

export default function SignLayout({ children }: { children: React.ReactNode }) {
  return children;
}
