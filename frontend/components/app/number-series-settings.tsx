"use client";

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { useLoad } from "@/hooks/use-load";
import { api, ApiError, post, put } from "@/lib/api";
import {
  SERIES_TYPES, seriesPattern, seriesPreview, type NumberSeries, type SeriesInput,
} from "@/lib/number-series";
import { DataTable, type Column } from "@/components/app/data-table";
import { LongText } from "@/components/app/long-text";
import { useSession } from "@/components/app/session-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

const BASE = "/catalog/series";
const PRESETS = ["IT-", "NWN-", "SMP-", "HST-"];
const INITIAL: SeriesInput = {
  doc_type: "invoice", prefix: "", format: "%YYYY%-%NNNN%", year_reset: true, is_default: false,
};

export function NumberSeriesSettings() {
  const t = useTranslations("settings.catalog");
  const tc = useTranslations("common");
  const admin = useSession()?.role === "admin";
  const [rows, setRows] = useState<NumberSeries[] | null>(null);
  const [editing, setEditing] = useState<NumberSeries | "new" | "presets" | null>(null);
  const [saving, setSaving] = useState(false);
  const { loading, reload } = useLoad(useCallback(async (isCurrent) => {
    try {
      const result = await api<NumberSeries[]>(BASE);
      if (isCurrent()) setRows(result);
    } catch {
      if (isCurrent()) setRows(null);
    }
  }, []));

  // During a rolling upgrade the old API would overwrite omitted counters
  // with 1 on PUT. Keep the table read-only until it reports usage flags.
  const canManage = admin && rows?.every((row) => typeof row.in_use === "boolean");
  const missing = PRESETS.filter((prefix) =>
    !rows?.some((s) => s.doc_type === "invoice" && s.prefix === prefix &&
      s.format === INITIAL.format && s.year_reset),
  );

  async function save(values?: SeriesInput) {
    if (!canManage || !editing || saving) return;
    setSaving(true);
    try {
      if (editing === "presets") {
        await post(`${BASE}/invoice-presets`);
        toast.success(t("presetsSaved"));
      } else {
        if (editing === "new") await post(BASE, values);
        else await put(`${BASE}/${editing.id}`, values);
        toast.success(t("seriesSaved"));
      }
      setEditing(null);
      await reload();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : tc("errors.save"));
    } finally {
      setSaving(false);
    }
  }

  const columns: Column<NumberSeries>[] = [
    {
      key: "doc_type", label: t("document"),
      render: (row) => t(`docTypes.${row.doc_type}`),
    },
    {
      key: "format", label: t("format"), showFrom: "lg",
      render: (row) => <LongText text={seriesPattern(row)} className="max-w-40 font-mono text-xs" />,
    },
    {
      key: "next_number", label: t("nextNumber"), mobile: "title",
      render: (row) => (
        <LongText text={seriesPreview(row, row)} className="max-w-40 font-mono text-xs font-medium" />
      ),
    },
    {
      key: "year_reset", label: t("yearReset"), showFrom: "lg",
      render: (row) => row.year_reset ? tc("words.yes") : tc("words.no"),
    },
    {
      key: "is_default", label: t("isDefault"),
      render: (row) => row.is_default ? <Badge variant="secondary">{tc("words.yes")}</Badge> : null,
    },
  ];
  if (canManage) {
    columns.push({
      key: "edit", label: "", className: "w-10 text-right",
      render: (row) => (
        <Button
          variant="ghost" size="icon-sm"
          aria-label={t("editSeriesLabel", { series: seriesPattern(row) })}
          onClick={() => setEditing(row)}
        >
          <Pencil />
        </Button>
      ),
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("series")}</CardTitle>
        {canManage && (
          <CardAction>
            <Button size="sm" onClick={() => setEditing("new")} disabled={loading || saving}>
              <Plus />{t("newSeries")}
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {!rows && !loading ? (
          <div className="flex items-center justify-between gap-2">
            {tc("errors.load")}
            <Button size="sm" variant="outline" onClick={reload}>{tc("actions.retry")}</Button>
          </div>
        ) : (
          <DataTable columns={columns} rows={rows ?? []} loading={loading} emptyText={t("noSeries")} />
        )}
        <p className="text-xs text-muted-foreground">{t("seriesHelp")}</p>
        {canManage && missing.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
            <div className="min-w-0">
              <p className="font-medium">{t("invoicePresets")}</p>
              <p className="text-xs text-muted-foreground">{t("presetList", { prefixes: missing.join(", ") })}</p>
            </div>
            <Button size="sm" variant="outline" disabled={saving || loading} onClick={() => setEditing("presets")}>
              {t("setupPresets")}
            </Button>
          </div>
        )}
      </CardContent>
      {canManage && editing && (
        <Dialog open onOpenChange={(open) => { if (!open && !saving) setEditing(null); }}>
          {editing === "presets" ? (
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t("setupPresets")}</DialogTitle>
                <DialogDescription>{t("presetsHelp")}</DialogDescription>
              </DialogHeader>
              <ul className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-3 font-mono text-xs">
                {missing.map((prefix) => <li key={prefix}>{seriesPreview({ ...INITIAL, prefix })}</li>)}
              </ul>
              <DialogFooter>
                <Button variant="outline" disabled={saving} onClick={() => setEditing(null)}>
                  {tc("actions.cancel")}
                </Button>
                <Button disabled={saving} onClick={() => save()}>
                  {saving ? tc("states.creating") : tc("actions.create")}
                </Button>
              </DialogFooter>
            </DialogContent>
          ) : (
            <SeriesDialog
              rows={rows ?? []} current={editing === "new" ? undefined : editing}
              saving={saving} onSave={save} onCancel={() => setEditing(null)}
            />
          )}
        </Dialog>
      )}
    </Card>
  );
}

function SeriesDialog({
  rows, current, saving, onSave, onCancel,
}: {
  rows: NumberSeries[];
  current?: NumberSeries;
  saving: boolean;
  onSave: (values: SeriesInput) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("settings.catalog");
  const tc = useTranslations("common");
  const [draft, setDraft] = useState<SeriesInput>(current ?? INITIAL);
  // Only submit editable fields. In particular, never send a counter from a stale GET.
  const data: SeriesInput = {
    doc_type: draft.doc_type, prefix: draft.prefix.trim(), format: draft.format.trim(),
    year_reset: draft.year_reset, is_default: draft.is_default,
  };
  const existingDefault = rows.find((s) => s.doc_type === data.doc_type && s.is_default);
  const locked = Boolean(current?.in_use);
  const preview = seriesPreview(data, current);
  const validPattern = data.format.match(/%N+%/g)?.length === 1 &&
    !data.format.replace(/%(?:YYYY|YY|N+)%/g, "").includes("%") &&
    (!data.year_reset || /%(?:YYYY|YY)%/.test(data.format)) && !data.prefix.includes("%");
  const invalid = !locked && (!validPattern || preview.length > 40);

  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{current ? t("editSeries") : t("newSeries")}</DialogTitle>
        <DialogDescription>{locked ? t("seriesLocked") : t("seriesFormatHint")}</DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        if (!invalid) onSave(data);
      }}>
        <div className="space-y-1">
          <Label htmlFor="series-type">{t("document")}</Label>
          <Select
            value={draft.doc_type} disabled={Boolean(current) || saving}
            onValueChange={(doc_type: SeriesInput["doc_type"]) => setDraft({ ...draft, doc_type })}
          >
            <SelectTrigger id="series-type" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {SERIES_TYPES.map((type) => (
                <SelectItem key={type} value={type}>{t(`docTypes.${type}`)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-[1fr_2fr] gap-3">
          <div className="min-w-0 space-y-1">
            <Label htmlFor="series-prefix">{t("prefix")}</Label>
            <Input id="series-prefix" value={draft.prefix} maxLength={20} disabled={locked || saving}
              onChange={(e) => setDraft({ ...draft, prefix: e.target.value })} />
          </div>
          <div className="min-w-0 space-y-1">
            <Label htmlFor="series-format">{t("format")}</Label>
            <Input id="series-format" value={draft.format} maxLength={50} required disabled={locked || saving}
              onChange={(e) => setDraft({ ...draft, format: e.target.value })} />
          </div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="series-reset">{t("yearReset")}</Label>
          <Switch id="series-reset" checked={draft.year_reset} disabled={locked || saving}
            onCheckedChange={(year_reset) => setDraft({ ...draft, year_reset })} />
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="series-default">{t("defaultSeries")}</Label>
            <Switch id="series-default" checked={draft.is_default} disabled={saving || current?.is_default}
              onCheckedChange={(is_default) => setDraft({ ...draft, is_default })} />
          </div>
          {current?.is_default ? (
            <p className="text-xs text-muted-foreground">{t("changeDefault")}</p>
          ) : data.is_default && existingDefault ? (
            <p className="text-xs break-words text-muted-foreground">
              {t("replaceDefault", { series: seriesPattern(existingDefault) })}
            </p>
          ) : null}
        </div>
        <div className="rounded-lg bg-muted p-3" aria-live="polite">
          {invalid ? (
            <p className="text-sm text-destructive">{t("seriesFormatError")}</p>
          ) : (
            <>
              <div className="text-xs text-muted-foreground">{t("nextNumber")}</div>
              <div className="font-mono font-medium break-all">{preview}</div>
            </>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
            {tc("actions.cancel")}
          </Button>
          <Button type="submit" disabled={saving || invalid}>
            {saving ? tc("states.saving") : tc("actions.save")}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
