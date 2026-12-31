"use client";

// Colored status chip mapping backend status codes to translated labels.

import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const GRAY = "border-zinc-200 bg-zinc-100 text-zinc-700";
const ZINC = "border-zinc-300 bg-zinc-200 text-zinc-600";
const BLUE = "border-blue-200 bg-blue-100 text-blue-700";
const AMBER = "border-amber-200 bg-amber-100 text-amber-800";
const GREEN = "border-emerald-200 bg-emerald-100 text-emerald-700";
const RED = "border-red-200 bg-red-100 text-red-700";

const STATUS_MAP: Record<string, string> = {
  draft: GRAY,
  issued: BLUE,
  sent: BLUE,
  partially_paid: AMBER,
  paid: GREEN,
  overdue: RED,
  voided: ZINC,
  uncollectible: ZINC,
  pending: AMBER,
  matched_auto: GREEN,
  matched_manual: GREEN,
  suggested: BLUE,
  unmatched: GRAY,
  excluded: ZINC,
};

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: string;
  /** Override the default label for this status. */
  label?: string;
  className?: string;
}) {
  const t = useTranslations("common.status");
  const known = STATUS_MAP[status];
  return (
    <Badge variant="outline" className={cn(known ?? GRAY, className)}>
      {label ?? (known ? t(status) : status)}
    </Badge>
  );
}
