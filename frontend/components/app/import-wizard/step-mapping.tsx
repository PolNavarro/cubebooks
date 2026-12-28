"use client";

// Wizard step 2: adjust detected structure (encoding / delimiter / header row),
// map CSV columns to transaction fields and watch a live dry-run validation.

import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useFormat } from "@/hooks/use-format";
import type { Format } from "@/lib/format";
import {
  DATE_FORMAT_OPTIONS,
  DECIMAL_OPTIONS,
  DELIMITER_OPTIONS,
  ENCODING_OPTIONS,
  NONE,
  OPTIONAL_FIELDS,
  type PreviewOut,
  type ValidateOut,
  type WizardConfig,
} from "./types";

/** Money formatting throws on invalid ISO codes; CSV currency cells are untrusted. */
function safeMoney(format: Format, amount: string, currency: string | null): string {
  try {
    return format.money(amount, currency ?? "EUR");
  } catch {
    return currency ? `${amount} ${currency}` : amount;
  }
}

type StepMappingProps = {
  preview: PreviewOut;
  config: WizardConfig;
  validating: boolean;
  validation: ValidateOut | null;
  validationError: string | null;
  structureBusy: boolean;
  /** Patch mapping-level fields (mapping, formats, debit/credit switch). */
  onConfigPatch: (patch: Partial<WizardConfig>) => void;
  /** Map one target field to a source column (null clears it). */
  onFieldMap: (field: string, header: string | null) => void;
  /** Structure changes re-run /preview because headers may change. */
  onStructureChange: (patch: { encoding?: string; delimiter?: string; headerRow?: number }) => void;
};

/** Current mapping value for a field, shown as a plain string in the select. */
function mappedHeader(config: WizardConfig, field: string): string {
  const source = config.mapping[field];
  if (typeof source === "string") return source;
  return source?.[0] ?? "";
}

export function StepMapping({
  preview,
  config,
  validating,
  validation,
  validationError,
  structureBusy,
  onConfigPatch,
  onFieldMap,
  onStructureChange,
}: StepMappingProps) {
  const t = useTranslations("importWizard");
  const tc = useTranslations("common");
  const format = useFormat();
  // Unique non-empty headers (duplicates would collide as select values/keys).
  const headerOptions = [...new Set(preview.headers.filter(Boolean))];
  const isExcel = preview.encoding === null && preview.delimiter === null;
  const errorCount = validation
    ? Math.max(preview.total_rows - validation.valid_rows, validation.error_rows.length)
    : 0;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("mapping.structureTitle")}</CardTitle>
          <CardDescription>
            {isExcel
              ? t("mapping.excelHint")
              : t("mapping.detectedHint")}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-end gap-4">
          {!isExcel && (
            <>
              <div className="space-y-1">
                <Label className="text-xs">{t("mapping.encoding")}</Label>
                <Select
                  value={config.encoding ?? ""}
                  onValueChange={(v) => onStructureChange({ encoding: v })}
                  disabled={structureBusy}
                >
                  <SelectTrigger size="sm" className="w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(config.encoding && !ENCODING_OPTIONS.includes(config.encoding)
                      ? [config.encoding, ...ENCODING_OPTIONS]
                      : ENCODING_OPTIONS
                    ).map((enc) => (
                      <SelectItem key={enc} value={enc}>
                        {enc}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{t("mapping.delimiter")}</Label>
                <Select
                  value={config.delimiter ?? ""}
                  onValueChange={(v) => onStructureChange({ delimiter: v })}
                  disabled={structureBusy}
                >
                  <SelectTrigger size="sm" className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DELIMITER_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {t(option.labelKey)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </>
          )}
          <div className="space-y-1">
            <Label className="text-xs">{t("mapping.headerRow")}</Label>
            <Input
              type="number"
              min={0}
              className="h-8 w-24"
              value={config.headerRow}
              disabled={structureBusy}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isInteger(n) && n >= 0) onStructureChange({ headerRow: n });
              }}
            />
          </div>
          {structureBusy && <Spinner className="mb-2 size-4" />}
          <div className="mb-2 text-xs text-muted-foreground">
            {t("mapping.rowsDetected", { count: preview.total_rows })}
          </div>
          {/* When a file yields nothing, "0 filas" alone gives the user nothing
              to act on. Showing what each sheet actually holds tells them at a
              glance whether the export is empty or we read the wrong thing. */}
          {preview.total_rows === 0 && preview.sheets.length > 0 && (
            <div className="mt-3 rounded-md border border-dashed p-3 text-xs">
              <p className="mb-2 font-medium">{t("mapping.excelContent")}</p>
              <ul className="space-y-1 text-muted-foreground">
                {preview.sheets.map((sheet) => (
                  <li key={sheet.name}>
                    {t.rich("mapping.sheet", {
                      name: sheet.name,
                      rows: sheet.rows,
                      columns: sheet.columns,
                      b: (chunks) => <span className="font-medium text-foreground">{chunks}</span>,
                    })}
                    {sheet.first_row.length > 0 && (
                      <span className="block truncate">
                        {t("mapping.firstRow", { values: sheet.first_row.join(" · ") })}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-muted-foreground">
                {t("mapping.sheetsHint")}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("mapping.title")}</CardTitle>
          <CardDescription>
            {t("mapping.description")}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-x-8 gap-y-3 md:grid-cols-2">
            <FieldRow label={t("mapping.date")}>
              <HeaderSelect
                headers={headerOptions}
                value={mappedHeader(config, "booking_date")}
                onChange={(h) => onFieldMap("booking_date", h)}
              />
            </FieldRow>

            {config.debitCredit ? (
              <>
                <FieldRow label={t("mapping.debit")}>
                  <HeaderSelect
                    headers={headerOptions}
                    value={config.debitColumn}
                    onChange={(h) => onConfigPatch({ debitColumn: h ?? "" })}
                  />
                </FieldRow>
                <FieldRow label={t("mapping.credit")}>
                  <HeaderSelect
                    headers={headerOptions}
                    value={config.creditColumn}
                    onChange={(h) => onConfigPatch({ creditColumn: h ?? "" })}
                  />
                </FieldRow>
              </>
            ) : (
              <FieldRow label={t("mapping.amount")}>
                <HeaderSelect
                  headers={headerOptions}
                  value={mappedHeader(config, "amount")}
                  onChange={(h) => onFieldMap("amount", h)}
                />
              </FieldRow>
            )}

            {OPTIONAL_FIELDS.map(({ field, labelKey }) => (
              <FieldRow key={field} label={t(labelKey)}>
                <HeaderSelect
                  headers={headerOptions}
                  value={mappedHeader(config, field)}
                  onChange={(h) => onFieldMap(field, h)}
                />
              </FieldRow>
            ))}
          </div>

          <div className="flex items-center gap-2 border-t pt-3">
            <Switch
              id="debit-credit-switch"
              checked={config.debitCredit}
              onCheckedChange={(checked) => onConfigPatch({ debitCredit: checked })}
            />
            <Label htmlFor="debit-credit-switch" className="text-sm font-normal">
              {t("mapping.debitCreditSwitch")}
            </Label>
          </div>

          <div className="flex flex-wrap gap-4">
            <div className="space-y-1">
              <Label className="text-xs">{t("mapping.dateFormat")}</Label>
              <Select
                value={config.dateFormat}
                onValueChange={(v) => onConfigPatch({ dateFormat: v })}
              >
                <SelectTrigger size="sm" className="w-56">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(DATE_FORMAT_OPTIONS.some((o) => o.value === config.dateFormat)
                    ? DATE_FORMAT_OPTIONS
                    : [{ value: config.dateFormat, labelKey: null }, ...DATE_FORMAT_OPTIONS]
                  ).map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.labelKey ? t(option.labelKey) : option.value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("mapping.decimalSeparator")}</Label>
              <Select
                value={config.decimalSeparator}
                onValueChange={(v) => onConfigPatch({ decimalSeparator: v })}
              >
                <SelectTrigger size="sm" className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DECIMAL_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {t(option.labelKey)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {t("mapping.preview")}
            {validating && <Spinner className="size-4" />}
          </CardTitle>
          <CardDescription>
            {validation ? (
              <span>
                <Badge variant="secondary" className="mr-1 bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300">
                  {t("mapping.valid", { count: validation.valid_rows })}
                </Badge>
                ·
                <Badge
                  variant={errorCount > 0 ? "destructive" : "outline"}
                  className="ml-1"
                >
                  {t("mapping.withError", { count: errorCount })}
                </Badge>
              </span>
            ) : (
              t("mapping.completePrompt")
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {validationError && (
            <Alert variant="destructive" className="mb-3">
              <AlertTitle>{t("mapping.validationFailed")}</AlertTitle>
              <AlertDescription>{validationError}</AlertDescription>
            </Alert>
          )}
          {validation && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tc("fields.date")}</TableHead>
                  <TableHead className="text-right">{tc("fields.amount")}</TableHead>
                  <TableHead>{tc("fields.description")}</TableHead>
                  <TableHead>{t("mapping.counterparty")}</TableHead>
                  <TableHead>{t("mapping.currency")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {validation.sample.map((row, index) => (
                  <TableRow
                    key={`ok-${index}`}
                    className="bg-green-50/60 hover:bg-green-50 dark:bg-green-950/20 dark:hover:bg-green-950/30"
                  >
                    <TableCell>{row.booking_date}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {safeMoney(format, row.amount, row.currency)}
                    </TableCell>
                    <TableCell className="max-w-64 truncate">{row.description ?? "—"}</TableCell>
                    <TableCell className="max-w-48 truncate">
                      {row.counterparty_name ?? "—"}
                    </TableCell>
                    <TableCell>{row.currency ?? "—"}</TableCell>
                  </TableRow>
                ))}
                {validation.error_rows.map((row) => (
                  <TableRow
                    key={`err-${row.row_number}`}
                    className="bg-red-50/60 hover:bg-red-50 dark:bg-red-950/20 dark:hover:bg-red-950/30"
                  >
                    <TableCell className="text-destructive" colSpan={5}>
                      {t("mapping.rowError", { row: String(row.row_number), error: row.error })}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <Label className="shrink-0 text-sm font-normal">{label}</Label>
      {children}
    </div>
  );
}

function HeaderSelect({
  headers,
  value,
  onChange,
}: {
  headers: string[];
  value: string; // "" = unmapped
  onChange: (header: string | null) => void;
}) {
  // A previously mapped header may no longer exist after a structure change;
  // include it so the select still renders its value.
  const options = value && !headers.includes(value) ? [value, ...headers] : headers;
  return (
    <Select
      value={value === "" ? NONE : value}
      onValueChange={(v) => onChange(v === NONE ? null : v)}
    >
      <SelectTrigger size="sm" className="w-52">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>—</SelectItem>
        {options.map((header) => (
          <SelectItem key={header} value={header}>
            {header}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
