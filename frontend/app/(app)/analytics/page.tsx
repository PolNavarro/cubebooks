// Analytics landing ("Informes"): a card per available report, Holded-style.
// Static grid of links, so this stays a server component.

import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  Landmark,
  ListOrdered,
  PieChart,
  Receipt,
  Scale,
  ShoppingCart,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/app/page-header";

type Report = {
  href: string;
  /** Entry of `index.cards` in the analytics messages. */
  key: string;
  icon: LucideIcon;
};

const REPORTS: Report[] = [
  {
    href: "/analytics/pnl",
    key: "pnl",
    icon: TrendingUp,
  },
  {
    href: "/analytics/balance",
    key: "balance",
    icon: Scale,
  },
  {
    href: "/analytics/trial-balance",
    key: "trialBalance",
    icon: ListOrdered,
  },
  {
    href: "/analytics/sales",
    key: "sales",
    icon: Receipt,
  },
  {
    href: "/analytics/purchases",
    key: "purchases",
    icon: ShoppingCart,
  },
  {
    href: "/analytics/bank-flows",
    key: "bank",
    icon: Landmark,
  },
  {
    href: "/reports/spending",
    key: "spending",
    icon: PieChart,
  },
];

export default function AnalyticsIndexPage() {
  const t = useTranslations("analytics.index");
  return (
    <div>
      <PageHeader
        title={t("title")}
        description={t("description")}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {REPORTS.map((report) => (
          <Link key={report.href} href={report.href}>
            <Card className="h-full transition-colors hover:border-ring/50">
              <CardContent className="flex items-start gap-3 px-4 py-4">
                <div className="rounded-md bg-muted p-2 text-muted-foreground">
                  <report.icon className="size-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold">{t(`cards.${report.key}.title`)}</div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{t(`cards.${report.key}.description`)}</p>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
