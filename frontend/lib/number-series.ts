export const SERIES_TYPES = ["invoice", "credit_note", "quote", "purchase"] as const;

export type SeriesInput = {
  doc_type: (typeof SERIES_TYPES)[number];
  prefix: string;
  format: string;
  year_reset: boolean;
  is_default: boolean;
};

export type NumberSeries = SeriesInput & {
  id: string;
  next_number: number;
  current_year: number | null;
  in_use: boolean;
};

export function seriesPattern(series: Pick<SeriesInput, "prefix" | "format">): string {
  return series.prefix + series.format;
}

export function defaultSeries(rows: NumberSeries[], type: SeriesInput["doc_type"]) {
  return rows.find((s) => s.doc_type === type && s.is_default) ?? rows.find((s) => s.doc_type === type);
}

/** Illustrates the counter without reserving a number. The issue date determines the actual year. */
export function seriesPreview(series: SeriesInput, current?: NumberSeries): string {
  const year = Math.max(new Date().getFullYear(), current?.current_year ?? 0);
  const reset = series.year_reset && current?.current_year != null && current.current_year < year;
  const number = reset ? 1 : (current?.next_number ?? 1);
  return series.prefix + series.format
    .replaceAll("%YYYY%", String(year))
    .replaceAll("%YY%", String(year).slice(-2))
    .replace(/%(N+)%/, (_, digits: string) => String(number).padStart(digits.length, "0"));
}
