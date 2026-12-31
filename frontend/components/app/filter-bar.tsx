"use client";

// Composable filter bar: debounced search, date range with quick presets,
// and a generic select filter. All controlled via props.
//
// From md up the controls sit side by side and wrap. Below md there is no room
// for that: the search box takes the full width and the date range and the
// selects move into a bottom sheet behind a "Filters (n)" button, stacked and
// labelled. Anything else a page puts in the bar (tabs, a combobox) stays in a
// strip under the search box.

import {
  Children, createContext, isValidElement, useContext, useEffect, useState,
  type ReactElement, type ReactNode,
} from "react";
import { useTranslations } from "next-intl";
import { CalendarDays, Search, SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger,
} from "@/components/ui/sheet";
import { useFormat } from "@/hooks/use-format";
import { BELOW_MD, NO_HOVER, useMediaQuery } from "@/hooks/use-media-query";
import type { Format } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Common list-page filter state, matching backend query params. */
export type Filters = {
  q: string;
  date_from: string;
  date_to: string;
  status: string;
};

/**
 * Where a control is being rendered: "bar" is the desktop row (and any use
 * outside a FilterBar), "mobile" the phone row next to the "Filters" button,
 * "sheet" the stacked list inside the bottom sheet.
 */
type FilterLayout = "bar" | "mobile" | "sheet";
const FilterLayoutContext = createContext<FilterLayout>("bar");

/** Filters the sheet takes, with how many of them are narrowing the list. */
function sheetFilterCount(child: ReactNode): number | null {
  if (!isValidElement(child)) return null;
  if (child.type === DateRangeFilter) {
    const { from, to } = (child as ReactElement<{ from: string; to: string }>).props;
    return from || to ? 1 : 0;
  }
  if (child.type === SelectFilter) {
    return (child as ReactElement<{ value: string }>).props.value ? 1 : 0;
  }
  return null;
}

export function FilterBar({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const t = useTranslations("shared.filters");
  const mobile = useMediaQuery(BELOW_MD);
  const [open, setOpen] = useState(false);

  if (mobile) {
    const items = Children.toArray(children);
    const searches = items.filter(
      (child) => isValidElement(child) && child.type === SearchInput,
    );
    const sheetItems = items.filter((child) => sheetFilterCount(child) !== null);
    const others = items.filter(
      (child) => !searches.includes(child) && !sheetItems.includes(child),
    );
    const active = sheetItems.reduce<number>(
      (sum, child) => sum + (sheetFilterCount(child) ?? 0),
      0,
    );

    return (
      <div className={cn("mb-3 w-full space-y-2", className)}>
        {(searches.length > 0 || sheetItems.length > 0) && (
          <div className="flex items-center gap-2">
            <FilterLayoutContext.Provider value="mobile">{searches}</FilterLayoutContext.Provider>
            {sheetItems.length > 0 && (
              <Sheet open={open} onOpenChange={setOpen}>
                <SheetTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      "h-11 shrink-0 gap-1.5 bg-card",
                      searches.length === 0 && "flex-1",
                      active > 0 && "border-primary text-primary",
                    )}
                  >
                    <SlidersHorizontal className="size-4" />
                    {t("button", { count: active })}
                  </Button>
                </SheetTrigger>
                <SheetContent
                  side="bottom"
                  className="max-h-[85dvh] gap-0 overflow-y-auto overscroll-contain rounded-t-xl pb-[env(safe-area-inset-bottom)]"
                >
                  <SheetHeader>
                    <SheetTitle>{t("title")}</SheetTitle>
                    <SheetDescription className="sr-only">
                      {t("description")}
                    </SheetDescription>
                  </SheetHeader>
                  <div className="space-y-4 px-4 pb-4">
                    <FilterLayoutContext.Provider value="sheet">
                      {sheetItems}
                    </FilterLayoutContext.Provider>
                    <Button className="h-11 w-full" onClick={() => setOpen(false)}>
                      {t("showResults")}
                    </Button>
                  </div>
                </SheetContent>
              </Sheet>
            )}
          </div>
        )}
        {others.length > 0 && (
          // Controls the sheet does not know keep their natural width in a
          // horizontal strip. The 4px padding (offset by negative margins so
          // layout does not shift) stops the scroll container from clipping
          // focus rings.
          <div className="-m-1 flex snap-x items-center gap-2 overflow-x-auto p-1 *:shrink-0 *:snap-start">
            {others}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={cn("mb-4 flex flex-wrap items-center gap-2", className)}>{children}</div>
  );
}

// --- Search (debounced) -----------------------------------------------------

export function SearchInput({
  value,
  onChange,
  placeholder,
  className,
  delay = 300,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  delay?: number;
}) {
  const t = useTranslations("shared.filters");
  const layout = useContext(FilterLayoutContext);
  const [text, setText] = useState(value);

  // Keep local text in sync when the controlled value changes externally
  // (adjusted while rendering, not in an effect, so no stale frame is painted).
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setText(value);
  }

  // Push local edits up after a quiet period.
  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => onChange(text), delay);
    return () => clearTimeout(timer);
  }, [text, value, delay, onChange]);

  return (
    <div
      className={cn(
        "relative w-56",
        className,
        // Phone row: whatever the "Filters" button leaves.
        layout === "mobile" && "ml-0 w-auto min-w-0 flex-1",
      )}
    >
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        // "search" gives the phone keyboard its Search key; the browser's own
        // clear button is hidden so desktop looks as it did with type="text".
        type="search"
        enterKeyHint="search"
        autoCapitalize="none"
        autoCorrect="off"
        value={text}
        onChange={(e) => setText(e.target.value)}
        // The list already follows the text: on a phone, the keyboard's Search
        // key just puts the keyboard away.
        onKeyDown={(e) => {
          if (e.key === "Enter" && window.matchMedia(NO_HOVER).matches) {
            e.currentTarget.blur();
          }
        }}
        placeholder={placeholder ?? t("search")}
        className="h-9 bg-card pl-8 max-md:h-11 max-md:pr-10 [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
      />
      {text !== "" && (
        <button
          type="button"
          aria-label={t("clearSearch")}
          onClick={() => {
            setText("");
            onChange("");
          }}
          className="absolute top-0 right-0 flex size-11 items-center justify-center text-muted-foreground md:hidden"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

// --- Date range with quick presets ------------------------------------------

/** Format a date as YYYY-MM-DD in local time. */
export function isoDate(d: Date): string {
  const month = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}

/** `key` is under shared.filters; year presets are just the year. */
type Preset = ({ key: string } | { year: string }) & { range: () => [string, string] };

/** Rolling window of whole months ending with the current one. */
function lastMonths(count: number): [string, string] {
  const now = new Date();
  return [
    isoDate(new Date(now.getFullYear(), now.getMonth() - (count - 1), 1)),
    isoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  ];
}

/** Rolling periods of the month-by-month views (dashboard, cashflow), which
 *  take either one of these or a calendar year. */
export const ROLLING_PERIODS = [
  { value: "12m", key: "rolling.m12", months: 12 },
  { value: "24m", key: "rolling.m24", months: 24 },
  { value: "36m", key: "rolling.m36", months: 36 },
];

/** ROLLING_PERIODS with labels in the current language. */
export function useRollingPeriods() {
  const t = useTranslations("shared.filters");
  return ROLLING_PERIODS.map((p) => ({ ...p, label: t(p.key) }));
}

export function rollingPeriod(period: string) {
  return ROLLING_PERIODS.find((p) => p.value === period) ?? null;
}

/** Query string of /treasury/cashflow for a rolling period or a year. */
export function cashflowRange(period: string): string {
  const rolling = rollingPeriod(period);
  return rolling ? `months=${rolling.months}` : `year=${period}`;
}

const PRESETS: Preset[] = [
  {
    key: "presets.thisMonth",
    range: () => {
      const now = new Date();
      return [
        isoDate(new Date(now.getFullYear(), now.getMonth(), 1)),
        isoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
      ];
    },
  },
  {
    key: "presets.lastMonth",
    range: () => {
      const now = new Date();
      return [
        isoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
        isoDate(new Date(now.getFullYear(), now.getMonth(), 0)),
      ];
    },
  },
  {
    key: "presets.thisQuarter",
    range: () => {
      const now = new Date();
      const quarterStart = Math.floor(now.getMonth() / 3) * 3;
      return [
        isoDate(new Date(now.getFullYear(), quarterStart, 1)),
        isoDate(new Date(now.getFullYear(), quarterStart + 3, 0)),
      ];
    },
  },
  // Rolling windows: the current month plus the ones before it.
  ...ROLLING_PERIODS.map((p) => ({ key: p.key, range: () => lastMonths(p.months) })),
  {
    key: "presets.thisYear",
    range: () => {
      const year = new Date().getFullYear();
      return [`${year}-01-01`, `${year}-12-31`];
    },
  },
  // Specific years (current and three back) — historical data spans years
  ...Array.from({ length: 4 }, (_, i) => {
    const year = new Date().getFullYear() - i;
    return {
      year: String(year),
      range: () => [`${year}-01-01`, `${year}-12-31`] as [string, string],
    };
  }),
  { key: "presets.allTime", range: () => ["", ""] },
];

/** Label of the preset that produces exactly this range today, if any. */
function activePreset(from: string, to: string): Preset | null {
  for (const preset of PRESETS) {
    const [presetFrom, presetTo] = preset.range();
    if (presetFrom === from && presetTo === to) return preset;
  }
  return null;
}

/** YYYY-MM-DD as DD/MM/YYYY; an open end of the range reads as "…". */
function shortDate(format: Format, iso: string): string {
  if (!iso) return "…";
  return format.date(iso, { day: "2-digit", month: "2-digit", year: "numeric" });
}

function presetId(preset: Preset): string {
  return "year" in preset ? preset.year : preset.key;
}

export function DateRangeFilter({
  from,
  to,
  onChange,
  className,
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
  className?: string;
}) {
  const layout = useContext(FilterLayoutContext);
  const t = useTranslations("shared.filters");
  const tc = useTranslations("common.fields");
  const format = useFormat();
  const presetLabel = (preset: Preset) => ("year" in preset ? preset.year : t(preset.key));

  if (layout === "sheet") {
    // Stacked for the phone sheet: the button names the active range and the
    // two dates carry a visible label (an empty date input on iOS is a blank box).
    const preset = from || to ? activePreset(from, to) : null;
    return (
      <div className="space-y-2">
        <div className="text-xs font-medium text-muted-foreground">{t("period")}</div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="h-11 w-full justify-start gap-2 bg-card font-normal">
              <CalendarDays className="size-4" />
              <span className="truncate">
                {preset
                  ? presetLabel(preset)
                  : from || to
                    ? `${shortDate(format, from)} – ${shortDate(format, to)}`
                    : t("presets.allTime")}
              </span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            className="max-h-[40dvh] w-(--radix-dropdown-menu-trigger-width) overflow-y-auto"
          >
            {PRESETS.map((item) => (
              <DropdownMenuItem
                key={presetId(item)}
                className="min-h-11"
                onSelect={() => {
                  const [presetFrom, presetTo] = item.range();
                  onChange(presetFrom, presetTo);
                }}
              >
                {presetLabel(item)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="grid grid-cols-2 gap-2">
          <label className="min-w-0 space-y-1">
            <span className="text-xs font-medium text-muted-foreground">{tc("from")}</span>
            <Input
              type="date"
              value={from}
              onChange={(e) => onChange(e.target.value, to)}
              className="h-11 min-w-0 appearance-none bg-card"
            />
          </label>
          <label className="min-w-0 space-y-1">
            <span className="text-xs font-medium text-muted-foreground">{tc("to")}</span>
            <Input
              type="date"
              value={to}
              onChange={(e) => onChange(from, e.target.value)}
              className="h-11 min-w-0 appearance-none bg-card"
            />
          </label>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-9 gap-1.5 bg-card">
            <CalendarDays className="size-4" />
            {t("period")}
          </Button>
        </DropdownMenuTrigger>
        {/* Clamp to the viewport so the preset list fits small screens. */}
        <DropdownMenuContent align="start" className="w-[min(14rem,calc(100vw-2rem))]">
          {PRESETS.map((preset) => (
            <DropdownMenuItem
              key={presetId(preset)}
              onSelect={() => {
                const [presetFrom, presetTo] = preset.range();
                onChange(presetFrom, presetTo);
              }}
            >
              {presetLabel(preset)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Input
        type="date"
        aria-label={tc("from")}
        value={from}
        onChange={(e) => onChange(e.target.value, to)}
        className="h-9 w-36 bg-card"
      />
      <span className="text-sm text-muted-foreground">–</span>
      <Input
        type="date"
        aria-label={tc("to")}
        value={to}
        onChange={(e) => onChange(from, e.target.value)}
        className="h-9 w-36 bg-card"
      />
    </div>
  );
}

// --- Generic select filter ---------------------------------------------------

// Radix Select items cannot have an empty value, so "" (no filter) maps to a sentinel.
const ALL_VALUE = "__all__";

export function SelectFilter({
  value,
  onChange,
  options,
  placeholder,
  allLabel,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  allLabel?: string;
  className?: string;
}) {
  const tc = useTranslations("common");
  const sheet = useContext(FilterLayoutContext) === "sheet";
  const label = placeholder ?? tc("actions.filter");
  const select = (
    <Select
      value={value === "" ? ALL_VALUE : value}
      onValueChange={(v) => onChange(v === ALL_VALUE ? "" : v)}
    >
      <SelectTrigger
        className={cn(
          "h-9 w-40 bg-card",
          className,
          // The kit sets the height through a `data-[size=…]` variant, which
          // outranks a plain h-11; the same variant is needed to reach 44px.
          sheet && "w-full data-[size=default]:h-11",
        )}
      >
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL_VALUE} className={cn(sheet && "min-h-11")}>
          {allLabel ?? tc("words.all")}
        </SelectItem>
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value} className={cn(sheet && "min-h-11")}>
            {opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
  if (!sheet) return select;
  // In the phone sheet the placeholder doubles as the visible label, since the
  // trigger shows the "all" option when nothing is filtered.
  return (
    <div className="space-y-1">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      {select}
    </div>
  );
}
