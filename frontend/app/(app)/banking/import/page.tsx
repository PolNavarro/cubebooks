// Bank statement import wizard: upload a CSV/Excel export, map its columns
// (or reuse a saved profile) and commit the transactions.

import { useTranslations } from "next-intl";

import { PageHeader } from "@/components/app/page-header";
import { ImportWizard } from "@/components/app/import-wizard/import-wizard";

export default function BankingImportPage() {
  const t = useTranslations("banking");
  return (
    <div>
      <PageHeader
        title={t("importStatement")}
        description={t("importPage.description")}
        backHref="/banking"
      />
      <ImportWizard />
    </div>
  );
}
