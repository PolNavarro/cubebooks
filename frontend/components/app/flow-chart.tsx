"use client";

// In/out over the spending report's filtered period, as lines.
// Sibling of CashflowChart — same validated palette and axis conventions — but
// this series carries no running balance, and its buckets are days, weeks or
// months depending on how long the filtered period is, so labels arrive
// pre-formatted from the page.

import { useTranslations } from "next-intl";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useFormat } from "@/hooks/use-format";

// Same trio as CashflowChart: green in, red out (CVD-separated on light surface).
const COLOR_INFLOW = "#0ca30c";
const COLOR_OUTFLOW = "#d03b3b";
const COLOR_GRID = "#e7e5e4";
const COLOR_TICK = "#78716c";

export type FlowPoint = { label: string; Entradas: number; Salidas: number };

export function FlowChart({ points }: { points: FlowPoint[] }) {
  const t = useTranslations("shared.charts");
  const format = useFormat();
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 16, right: 8, bottom: 0, left: 8 }}>
          <CartesianGrid stroke={COLOR_GRID} strokeWidth={1} vertical={false} />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={{ stroke: COLOR_GRID }}
            tick={{ fill: COLOR_TICK, fontSize: 12 }}
            // Daily buckets over a long month would collide; let recharts thin them.
            interval="preserveStartEnd"
            minTickGap={16}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={56}
            tick={{ fill: COLOR_TICK, fontSize: 12 }}
            // Without the currency symbol: recharts wraps a tick at the space
            // before "€" on narrow screens. The tooltip keeps it.
            tickFormatter={(v: number) =>
              format.number(v, { notation: "compact", maximumFractionDigits: 1 })
            }
          />
          <Tooltip
            formatter={(value) => format.money(Number(value))}
            cursor={{ stroke: COLOR_GRID, strokeWidth: 1 }}
            contentStyle={{ fontSize: 12, borderRadius: 8 }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} iconSize={10} />
          <Line
            type="monotone"
            dataKey="Entradas"
            name={t("inflow")}
            stroke={COLOR_INFLOW}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
          />
          <Line
            type="monotone"
            dataKey="Salidas"
            name={t("outflow")}
            stroke={COLOR_OUTFLOW}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
