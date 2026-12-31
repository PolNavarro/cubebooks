"use client";

import { useEffect, useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { seriesPattern, type NumberSeries } from "@/lib/number-series";

const INHERIT = "__inherit__";

export function InvoiceSeriesPreference({
  value,
  onChange,
  project = false,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  project?: boolean;
}) {
  const t = useTranslations("common");
  const id = useId();
  const [rows, setRows] = useState<NumberSeries[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    api<NumberSeries[]>("/catalog/series")
      .then((items) => {
        if (active) setRows(items.filter((item) => item.doc_type === "invoice"));
      })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id}>{t("invoiceSeries.label")}</Label>
      <Select
        value={value || INHERIT}
        onValueChange={(v) => onChange(v === INHERIT ? null : v)}
        disabled={!rows}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder={failed ? t("errors.load") : t("states.loading")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={INHERIT}>
            {project ? t("invoiceSeries.inheritCustomer") : t("invoiceSeries.inheritOrg")}
          </SelectItem>
          {rows?.map((row) => (
            <SelectItem key={row.id} value={row.id}>{seriesPattern(row)}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {failed && <p role="alert" className="text-sm text-destructive">{t("errors.load")}</p>}
    </div>
  );
}
