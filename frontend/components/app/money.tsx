"use client";

// Formatted currency amount with tabular digits for column alignment.

import { useFormat } from "@/hooks/use-format";
import { cn } from "@/lib/utils";

export function Money({
  value,
  currency = "EUR",
  className,
}: {
  value: string | number;
  currency?: string;
  className?: string;
}) {
  const format = useFormat();
  const amount = Number(value);
  return (
    <span className={cn("tabular-nums", amount < 0 && "text-red-600", className)}>
      {format.money(value, currency)}
    </span>
  );
}
