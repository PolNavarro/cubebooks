"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronRightIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { api, ApiError, post, put } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  categoryNameKey, sortCategories, usageLabel,
  type CategoryKind, type CategoryRow,
} from "@/lib/categories";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  KindToggle, MOBILE_DIALOG_CLASS, TOUCH_CLASS,
} from "@/components/app/category-dialog";

type DeleteResult = {
  deleted: boolean;
  merged_into: string | null;
  moved: { transactions: number };
};

// One dialog whose content switches between the three steps, so going from
// "edit" to "delete" never has two modals fighting over focus.
type DialogState =
  | { mode: "create" }
  | { mode: "edit"; row: CategoryRow }
  | { mode: "delete"; row: CategoryRow };

const SECTIONS: CategoryKind[] = ["expense", "income"];

/**
 * Self-contained category administration: list with usage, create, rename,
 * change kind, delete and merge. `onChanged` fires after every successful
 * mutation so the host can refresh whatever shows category names.
 */
export function CategoryManager({ onChanged }: { onChanged: () => void }) {
  const t = useTranslations("shared.categories");
  const tc = useTranslations("common.actions");
  const tUsage = useTranslations("common.usage");
  // null = still loading
  const [rows, setRows] = useState<CategoryRow[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [isPersonal, setIsPersonal] = useState(false);
  const [dialog, setDialog] = useState<DialogState | null>(null);

  const reload = useCallback(() => {
    api<CategoryRow[]>("/catalog/categories/usage")
      .then((res) => {
        setRows(sortCategories(res));
        setLoadError(false);
      })
      .catch((err) => {
        console.error(err);
        setLoadError(true);
      });
  }, []);

  useEffect(() => {
    reload();
    api<{ active_organization_kind: string | null }>("/auth/me")
      .then((me) => setIsPersonal(me.active_organization_kind === "personal"))
      .catch(console.error);
  }, [reload]);

  // After a mutation, or when the server says the list was stale (404/409):
  // close, refresh the list and tell the host.
  function mutated() {
    setDialog(null);
    reload();
    onChanged();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {t("help")}
        </p>
        <Button className={TOUCH_CLASS} onClick={() => setDialog({ mode: "create" })}>
          {t("new")}
        </Button>
      </div>

      {rows === null ? (
        loadError ? (
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {t("loadError")}
            <Button variant="outline" className={TOUCH_CLASS} onClick={reload}>
              {tc("retry")}
            </Button>
          </div>
        ) : (
          <div className="space-y-2" aria-busy="true">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        )
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          {SECTIONS.map((section) => {
            const items = rows.filter((row) => row.kind === section);
            return (
              <section key={section} className="space-y-1">
                <h2 className="text-sm font-medium">
                  {t(`group.${section}`)} ({items.length})
                </h2>
                {items.length === 0 ? (
                  <p className="rounded-lg border border-dashed px-3 py-3 text-sm text-muted-foreground">
                    {t(`empty.${section}`)}
                  </p>
                ) : (
                  <ul className="divide-y overflow-hidden rounded-lg border bg-card">
                    {items.map((row) => (
                      <li key={row.id}>
                        <button
                          type="button"
                          onClick={() => setDialog({ mode: "edit", row })}
                          className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 active:bg-muted"
                        >
                          <span className="flex min-w-0 flex-1 flex-col gap-x-3 md:flex-row md:items-center">
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="truncate font-medium">{row.name}</span>
                              {row.builtin && (
                                <Badge
                                  variant="secondary"
                                  title={t("autoTitle")}
                                >
                                  {t("auto")}
                                </Badge>
                              )}
                              {!isPersonal && row.account_code && (
                                <span className="shrink-0 font-mono text-xs text-muted-foreground">
                                  {row.account_code}
                                </span>
                              )}
                            </span>
                            <span className="truncate text-xs text-muted-foreground md:ml-auto md:shrink-0">
                              {usageLabel(row.usage, tUsage)}
                            </span>
                          </span>
                          <ChevronRightIcon
                            className="size-4 shrink-0 text-muted-foreground"
                            aria-hidden
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      <Dialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent showCloseButton={false} className={MOBILE_DIALOG_CLASS}>
          {dialog?.mode === "delete" ? (
            <DeleteStep
              key={`delete-${dialog.row.id}`}
              row={dialog.row}
              rows={rows ?? []}
              isPersonal={isPersonal}
              onCancel={() => setDialog(null)}
              onDone={mutated}
              onStale={mutated}
            />
          ) : dialog ? (
            <EditStep
              key={dialog.mode === "edit" ? `edit-${dialog.row.id}` : "create"}
              row={dialog.mode === "edit" ? dialog.row : null}
              rows={rows ?? []}
              isPersonal={isPersonal}
              onCancel={() => setDialog(null)}
              onDelete={(row) => setDialog({ mode: "delete", row })}
              onDone={mutated}
              onStale={mutated}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function EditStep({
  row, rows, isPersonal, onCancel, onDelete, onDone, onStale,
}: {
  // null = create mode
  row: CategoryRow | null;
  rows: CategoryRow[];
  isPersonal: boolean;
  onCancel: () => void;
  onDelete: (row: CategoryRow) => void;
  onDone: () => void;
  onStale: () => void;
}) {
  const t = useTranslations("shared.categories");
  const tc = useTranslations("common");
  const tUsage = useTranslations("common.usage");
  const [name, setName] = useState(row?.name ?? "");
  const [kind, setKind] = useState<CategoryKind>(row?.kind ?? "expense");
  const [accountCode, setAccountCode] = useState(row?.account_code ?? "");
  const [saving, setSaving] = useState(false);

  const key = categoryNameKey(name);
  // Same rule as the server: only a *changed* key is checked, so a legacy
  // duplicate stays editable and a case/accent variant of itself is allowed.
  const keyChanged = !row || key !== categoryNameKey(row.name);
  const duplicate =
    key && keyChanged
      ? rows.find((other) => other.id !== row?.id && categoryNameKey(other.name) === key)
      : undefined;

  // The server refuses a kind change while documents of the old kind use it.
  const blockedKind: CategoryKind | null = !row
    ? null
    : row.kind === "expense" && row.usage.expenses > 0
      ? "income"
      : row.kind === "income" && row.usage.services > 0
        ? "expense"
        : null;
  const blockers = blockedKind === "income" ? row?.usage.expenses : row?.usage.services;
  const kindHint = blockedKind
    ? t(blockedKind === "income" ? "blockedByExpenses" : "blockedByServices", {
        count: blockers ?? 0,
      })
    : null;

  // Any change beyond case breaks the dictionary match (it is accent-sensitive).
  const dictionaryWarning =
    row?.builtin === true && name.trim().toLowerCase() !== row.name.toLowerCase();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (!key || duplicate || saving) return;
    setSaving(true);
    try {
      if (row) {
        // PUT is a full replace: always send the row's own account code and
        // parent, since personal organizations never see those fields.
        await put(`/catalog/categories/${row.id}`, {
          name: name.trim(),
          kind,
          account_code: isPersonal ? row.account_code : accountCode.trim() || null,
          parent_id: row.parent_id,
        });
        toast.success(t("saved"));
      } else {
        const created = await post<{ name: string }>("/catalog/categories", {
          name: name.trim(),
          kind,
          account_code: isPersonal ? null : accountCode.trim() || null,
        });
        toast.success(t("created", { name: created.name }));
      }
      onDone();
    } catch (err) {
      if (row && err instanceof ApiError && err.status === 404) {
        toast.error(t("gone"));
        onStale();
      } else {
        toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{row ? t("edit") : t("new")}</DialogTitle>
        <DialogDescription className={row ? undefined : "sr-only"}>
          {row ? usageLabel(row.usage, tUsage) : t("newDescription")}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-3">
        <div className="space-y-1">
          <Label htmlFor="category-edit-name">{tc("fields.name")}</Label>
          <Input
            id="category-edit-name"
            // Typing is the point of "new"; on edit, do not pop the phone
            // keyboard over a dialog the user may only want to delete from.
            autoFocus={!row}
            maxLength={100}
            enterKeyHint="done"
            autoComplete="off"
            className={cn("text-base md:text-sm", TOUCH_CLASS)}
            value={name}
            aria-invalid={Boolean(duplicate) || undefined}
            onChange={(e) => setName(e.target.value)}
          />
          {duplicate && (
            <p className="text-sm text-destructive" role="status">
              {t("exists", { name: duplicate.name })}
            </p>
          )}
          {dictionaryWarning && (
            <p
              className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200"
              role="status"
            >
              {t("dictionaryWarning")}
            </p>
          )}
        </div>
        <div className="space-y-1">
          <Label>{tc("fields.type")}</Label>
          <KindToggle value={kind} onChange={setKind} disabledKind={blockedKind} />
          {kindHint && <p className="text-xs text-muted-foreground">{kindHint}</p>}
        </div>
        {!isPersonal && (
          <div className="space-y-1">
            <Label htmlFor="category-edit-account">{t("account")}</Label>
            <Input
              id="category-edit-account"
              inputMode="numeric"
              autoComplete="off"
              maxLength={20}
              className={cn("font-mono text-base md:text-sm", TOUCH_CLASS)}
              value={accountCode}
              onChange={(e) => setAccountCode(e.target.value)}
            />
          </div>
        )}
      </div>
      <DialogFooter>
        {row && (
          <Button
            type="button"
            variant="ghost"
            className={cn("text-destructive hover:text-destructive sm:mr-auto", TOUCH_CLASS)}
            onClick={() => onDelete(row)}
          >
            {t("delete")}
          </Button>
        )}
        <Button type="button" variant="outline" className={TOUCH_CLASS} onClick={onCancel}>
          {tc("actions.cancel")}
        </Button>
        <Button
          type="submit"
          className={TOUCH_CLASS}
          disabled={!key || Boolean(duplicate) || saving}
        >
          {saving ? tc("states.saving") : row ? tc("actions.save") : t("create")}
        </Button>
      </DialogFooter>
    </form>
  );
}

function DeleteStep({
  row, rows, isPersonal, onCancel, onDone, onStale,
}: {
  row: CategoryRow;
  rows: CategoryRow[];
  isPersonal: boolean;
  onCancel: () => void;
  onDone: () => void;
  onStale: () => void;
}) {
  const t = useTranslations("shared.categories");
  const tc = useTranslations("common");
  const tUsage = useTranslations("common.usage");
  const [targetId, setTargetId] = useState("");
  const [busy, setBusy] = useState(false);

  const used = row.usage.total > 0;
  // The server only merges within the same kind.
  const targets = rows.filter((other) => other.kind === row.kind && other.id !== row.id);
  const target = targets.find((other) => other.id === targetId);
  const accountsDiffer =
    !isPersonal && target !== undefined &&
    (target.account_code ?? "") !== (row.account_code ?? "");

  async function remove() {
    if (busy || (used && !target)) return;
    setBusy(true);
    try {
      const query = used && target ? `?merge_into=${target.id}` : "";
      const res = await api<DeleteResult>(`/catalog/categories/${row.id}${query}`, {
        method: "DELETE",
      });
      if (used && target) {
        const moved = res?.moved?.transactions ?? 0;
        const names = { name: row.name, target: target.name };
        toast.success(
          moved > 0 ? t("mergedMoved", { ...names, count: moved }) : t("merged", names),
        );
      } else {
        toast.success(t("deleted", { name: row.name }));
      }
      onDone();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        toast.error(t("gone"));
        onStale();
      } else if (err instanceof ApiError && err.status === 409) {
        // The usage changed underneath: show why and start over from fresh data.
        toast.error(err.message);
        onStale();
      } else {
        toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
      }
    } finally {
      setBusy(false);
    }
  }

  if (!used) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{t("confirmDelete", { name: row.name })}</DialogTitle>
          <DialogDescription>
            {t("unused")}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" className={TOUCH_CLASS} onClick={onCancel}>
            {tc("actions.cancel")}
          </Button>
          <Button variant="destructive" className={TOUCH_CLASS} onClick={remove} disabled={busy}>
            {busy ? tc("states.deleting") : tc("actions.delete")}
          </Button>
        </DialogFooter>
      </>
    );
  }

  if (targets.length === 0) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{t("deleteHeading", { name: row.name })}</DialogTitle>
          <DialogDescription>
            {t("noTarget", { usage: usageLabel(row.usage, tUsage), kind: row.kind })}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" className={TOUCH_CLASS} onClick={onCancel}>
            {tc("actions.close")}
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("deleteHeading", { name: row.name })}</DialogTitle>
        <DialogDescription>
          {t("moveIntro", { usage: usageLabel(row.usage, tUsage) })}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-1">
        <Label>{t("moveTo")}</Label>
        <Select value={targetId} onValueChange={setTargetId}>
          <SelectTrigger className="w-full max-md:data-[size=default]:h-11" aria-label={t("moveTo")}>
            <SelectValue placeholder={t("choose")} />
          </SelectTrigger>
          <SelectContent>
            {targets.map((other) => (
              <SelectItem key={other.id} value={other.id} className="max-md:min-h-11">
                {other.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {accountsDiffer && (
          <p className="text-xs text-muted-foreground">
            {t("postedUnchanged")}
          </p>
        )}
      </div>
      <DialogFooter>
        <Button variant="outline" className={TOUCH_CLASS} onClick={onCancel}>
          {tc("actions.cancel")}
        </Button>
        <Button
          variant="destructive"
          className={TOUCH_CLASS}
          onClick={remove}
          disabled={!target || busy}
        >
          {busy ? t("moving") : t("moveAndDelete")}
        </Button>
      </DialogFooter>
    </>
  );
}
