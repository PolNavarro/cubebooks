// Server-side counterpart of hooks/use-format.

import { getLocale } from "next-intl/server";
import { createFormat, type Format } from "@/lib/format";
import { resolveLocale } from "./config";

export async function getFormat(): Promise<Format> {
  return createFormat(resolveLocale(await getLocale()));
}
