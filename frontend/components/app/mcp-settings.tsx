"use client";

// Settings tab for the MCP server: what it is, how to connect an assistant, and
// the list of applications that already have access — with the button to cut it.
//
// The revoke button is the important half. An authorization granted from a
// consent screen is easy to forget, and "which assistants can read my books"
// should be answerable without opening a database.

import { useCallback, useState, useSyncExternalStore, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, Plug, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { useFormat } from "@/hooks/use-format";
import { useLoad } from "@/hooks/use-load";
import { api, post, ApiError } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

type Connection = {
  id: string;
  client_name: string;
  organization_id: string;
  organization_name: string | null;
  scopes: string[];
  created_at: string;
  last_used_at: string | null;
};

// Keys of shared.mcp.scopes.
const SCOPE_LABELS: Record<string, string> = {
  "documents:read": "documentsRead",
  "documents:write": "documentsWrite",
  "orders:write": "ordersWrite",
  "contacts:read": "contactsRead",
  "contacts:write": "contactsWrite",
  "banking:read": "bankingRead",
  "banking:write": "bankingWrite",
  "accounting:read": "accountingRead",
  "accounting:write": "accountingWrite",
};

const bold = (chunks: ReactNode) => <strong>{chunks}</strong>;

// The origin never changes while the page is open, so there is nothing to subscribe to.
function subscribeNever() {
  return () => {};
}

function mcpUrl() {
  // Same origin as the panel: the API is served under /api by the same proxy.
  if (typeof window === "undefined") return "/api/mcp";
  return `${window.location.origin}/api/mcp`;
}

export function McpSettings() {
  const t = useTranslations("shared.mcp");
  const tc = useTranslations("common");
  const format = useFormat();
  const [connections, setConnections] = useState<Connection[]>([]);
  const [copied, setCopied] = useState(false);
  // The browser's origin: the server render (and hydration) uses the relative
  // path, the client swaps in the full URL right after.
  const url = useSyncExternalStore(subscribeNever, mcpUrl, () => "/api/mcp");

  const fetchConnections = useCallback(
    () =>
      api<Connection[]>("/oauth/connections")
        .then(setConnections)
        .catch(() => setConnections([])),
    [],
  );
  const { loading, reload: load } = useLoad(fetchConnections);

  const command = `claude mcp add --transport http cubebooks ${url}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t("copyError"));
    }
  }

  async function revoke(connection: Connection) {
    try {
      await post(`/oauth/connections/${connection.id}/revoke`, {});
      toast.success(t("disconnected", { name: connection.client_name }));
      load();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("revokeError"));
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Plug className="size-4" aria-hidden />
            {t("title")}
          </CardTitle>
          <CardDescription>
            {t("intro")}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="space-y-2">
            <p className="font-medium">{t("howTitle")}</p>
            <p className="text-muted-foreground">
              {t.rich("howBody", { b: bold })}
            </p>
            <div className="flex items-center gap-2">
              <code className="bg-muted flex-1 overflow-x-auto rounded-md px-3 py-2 font-mono text-xs">
                {command}
              </code>
              <Button variant="outline" size="icon" onClick={copy} aria-label={tc("actions.copy")}>
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              </Button>
            </div>
            <p className="text-muted-foreground text-xs">
              {t("noKey")}
            </p>
          </div>

          <Separator />

          <div className="space-y-2">
            <p className="font-medium">{t("canTitle")}</p>
            <ul className="text-muted-foreground list-disc space-y-1 pl-5">
              <li>{t.rich("canRead", { b: bold })}</li>
              <li>{t.rich("canOneOrg", { b: bold })}</li>
              <li>{t("canConfirm")}</li>
              <li>{t("canNever")}</li>
              <li>
                {t.rich("canAudit", {
                  link: (chunks) => (
                    <a href="/audit" className="underline">
                      {chunks}
                    </a>
                  ),
                })}
              </li>
            </ul>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("appsTitle")}</CardTitle>
          <CardDescription>
            {t("appsDescription")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-muted-foreground text-sm">{tc("states.loadingEllipsis")}</p>
          ) : connections.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              {t("empty")}
            </p>
          ) : (
            <ul className="divide-y">
              {connections.map((connection) => {
                const writes = connection.scopes.some((s) => s.endsWith(":write"));
                return (
                  <li
                    key={connection.id}
                    className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="space-y-1">
                      <p className="flex items-center gap-2 font-medium">
                        {connection.client_name}
                        {writes && (
                          <Badge variant="outline" className="gap-1 text-amber-700">
                            <ShieldAlert className="size-3" aria-hidden />
                            {t("canWrite")}
                          </Badge>
                        )}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {t("lastUsed", {
                          organization: connection.organization_name ?? t("deletedOrg"),
                          date: connection.last_used_at
                            ? format.dateTime(connection.last_used_at, {
                                dateStyle: "medium",
                                timeStyle: "short",
                              })
                            : t("never"),
                        })}
                      </p>
                      <div className="flex flex-wrap gap-1 pt-1">
                        {connection.scopes.map((scope) => (
                          <Badge key={scope} variant="secondary" className="font-normal">
                            {SCOPE_LABELS[scope] ? t(`scopes.${SCOPE_LABELS[scope]}`) : scope}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => revoke(connection)}
                    >
                      {t("revoke")}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
