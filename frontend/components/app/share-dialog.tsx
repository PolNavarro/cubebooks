"use client";

// Public share-link dialog shared by the invoice/quote editors and the
// invoices list row menu. Opening it mints (or returns) the document's public
// link via POST /invoices/{id}/share — the endpoint covers invoices, credit
// notes and quotes alike — and offers copy + revoke. Revoking kills the link
// for everyone; a later share mints a fresh token. Where the browser has a
// system share sheet (phones above all) "Share" hands the link straight to
// Mail, Messages or WhatsApp instead of going through the clipboard.

import { useEffect, useState } from "react";
import { Copy, Share } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { api, post, ApiError } from "@/lib/api";
import { canShareLinks, shareLink } from "@/lib/download";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export type ShareTarget = { id: string; title: string } | null;

type ShareOut = { token: string; url: string };

export function ShareDialog({
  target,
  onClose,
}: {
  target: ShareTarget;
  onClose: () => void;
}) {
  if (!target) return null;
  // Keyed by document id so the inner state starts fresh for every document.
  return <ShareDialogContent key={target.id} target={target} onClose={onClose} />;
}

function ShareDialogContent({
  target,
  onClose,
}: {
  target: NonNullable<ShareTarget>;
  onClose: () => void;
}) {
  const t = useTranslations("shared.share");
  const tc = useTranslations("common.actions");
  const [url, setUrl] = useState<string | null>(null);
  // true stands for a failure without a message from the server.
  const [error, setError] = useState<string | true | null>(null);
  const [busy, setBusy] = useState(false);

  // Mint (or re-fetch, tokens are stable) the link when the dialog opens.
  useEffect(() => {
    post<ShareOut>(`/invoices/${target.id}/share`)
      .then((res) => setUrl(res.url))
      .catch((err) =>
        setError(err instanceof ApiError ? err.message : true),
      );
  }, [target.id]);

  async function copyUrl() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("copied"));
    } catch {
      toast.error(t("copyError"));
    }
  }

  // Synchronous up to navigator.share(): the link is already in state, so
  // the call still belongs to the tap.
  async function share() {
    if (!url) return;
    if ((await shareLink({ title: target.title, url })) === "failed") await copyUrl();
  }

  async function revoke() {
    setBusy(true);
    try {
      await api(`/invoices/${target.id}/share`, { method: "DELETE" });
      toast.success(t("revoked"));
      onClose();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("revokeError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={() => onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title", { title: target.title })}</DialogTitle>
          <DialogDescription>
            {t("description")}
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <p className="text-sm text-destructive">
            {error === true ? t("createError") : error}
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Input
              readOnly
              aria-label={t("linkLabel")}
              value={url ?? ""}
              placeholder={t("generating")}
              className="min-w-0 flex-1 basis-full sm:basis-0"
              onFocus={(e) => e.currentTarget.select()}
            />
            {canShareLinks() && (
              <Button onClick={share} disabled={!url} className="max-sm:h-11 max-sm:flex-1">
                <Share className="size-4" />
                {tc("share")}
              </Button>
            )}
            <Button
              variant="outline"
              onClick={copyUrl}
              disabled={!url}
              className="max-sm:h-11 max-sm:flex-1"
            >
              <Copy className="size-4" />
              {tc("copy")}
            </Button>
          </div>
        )}
        <DialogFooter className="sm:justify-between">
          <Button variant="destructive" onClick={revoke} disabled={busy || !url}>
            {t("revoke")}
          </Button>
          <Button variant="outline" onClick={() => onClose()}>
            {tc("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
