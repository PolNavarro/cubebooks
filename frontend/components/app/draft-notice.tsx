"use client";

// Bar shown at the top of an editor after useFormDraft put a locally stored
// draft back into the form: says so and offers to throw it away. When the
// record changed on the server after the draft was written, it asks instead
// whether to apply the draft's changes on top of the current data.

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { FormDraft } from "@/hooks/use-form-draft";

export function DraftNotice({ draft }: { draft: FormDraft }) {
  const t = useTranslations("shared.draft");
  const tc = useTranslations("common.actions");
  if (!draft.restored && !draft.conflict) return null;
  return (
    <div
      role="status"
      className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 py-1.5 pr-1.5 pl-3 text-sm text-amber-900 max-sm:flex-wrap"
    >
      {draft.conflict ? (
        // The record was edited elsewhere after the draft was written: nothing
        // has been put back, so the whole sentence stays visible on a phone.
        <span className="min-w-0">
          <span className="font-medium">{t("conflictTitle")}</span>{" "}
          {t("conflictBody")}
        </span>
      ) : (
        <span className="min-w-0">
          <span className="font-medium">{t("restoredTitle")}</span>{" "}
          <span className="max-sm:hidden">{t("restoredBody")}</span>
        </span>
      )}
      <span className="flex shrink-0 items-center gap-1">
        {draft.conflict && (
          <Button
            variant="ghost"
            size="sm"
            className="text-amber-900 hover:bg-amber-100 hover:text-amber-950"
            onClick={draft.apply}
          >
            {t("apply")}
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          className="text-amber-900 hover:bg-amber-100 hover:text-amber-950"
          onClick={draft.discard}
        >
          {tc("discard")}
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("dismiss")}
          className="text-amber-900 hover:bg-amber-100 hover:text-amber-950"
          onClick={draft.dismiss}
        >
          <X className="size-4" />
        </Button>
      </span>
    </div>
  );
}
