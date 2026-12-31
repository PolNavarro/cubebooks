"use client";

// Platform administration (superadmin only): cross-organization management of
// users and organizations on top of /api/admin/*. Non-superadmins get an
// empty state — the backend rejects them with 403 anyway.

import { useCallback, useEffect, useState } from "react";
import { Copy, MoreHorizontal, Plus, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useFormat } from "@/hooks/use-format";
import type { Format } from "@/lib/format";
import { api, patch, post, ApiError } from "@/lib/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, type Column } from "@/components/app/data-table";
import { EmptyState } from "@/components/app/empty-state";
import { LongText } from "@/components/app/long-text";
import { OrgKindCards } from "@/components/app/onboarding-gate";
import type { OrgKind } from "@/components/app/org-switcher";
import { PageHeader } from "@/components/app/page-header";

// --- Types (mirror backend/app/modules/admin/router.py schemas) ----------------

type AdminUserOrg = { id: string; name: string; role: string };

type AdminUser = {
  id: string;
  email: string;
  name: string;
  is_active: boolean;
  is_superadmin: boolean;
  email_verified: boolean;
  created_at: string;
  organizations: AdminUserOrg[];
};

// POST /admin/users only: generated_password is set when the password was
// generated server-side and is shown exactly once.
type AdminUserCreated = AdminUser & { generated_password: string | null };

type AdminOrg = {
  id: string;
  name: string;
  kind: OrgKind;
  created_at: string;
  members: number;
};

// --- Helpers -------------------------------------------------------------------

const ACTIVE_BADGE = "border-emerald-200 bg-emerald-100 text-emerald-700";
const INACTIVE_BADGE = "border-zinc-300 bg-zinc-200 text-zinc-600";

/** Render an ISO datetime as DD/MM/YYYY (date part only). */
function formatDate(format: Format, iso: string): string {
  return format.date(iso.slice(0, 10), { day: "2-digit", month: "2-digit", year: "numeric" });
}

// --- Page ----------------------------------------------------------------------

export default function AdminPage() {
  const t = useTranslations("admin");
  const tc = useTranslations("common");
  const format = useFormat();
  // null = /auth/me still loading; false = not a superadmin.
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [tab, setTab] = useState("users");
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [orgs, setOrgs] = useState<AdminOrg[] | null>(null);

  // Create-user dialog.
  const [userDialogOpen, setUserDialogOpen] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [userName, setUserName] = useState("");
  const [userPassword, setUserPassword] = useState("");
  const [userBusy, setUserBusy] = useState(false);
  // When set, the dialog switches to the show-once generated-password view.
  const [generatedPassword, setGeneratedPassword] = useState<string | null>(null);

  // Reset-password dialog (open while a user is selected).
  const [resetUser, setResetUser] = useState<AdminUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetBusy, setResetBusy] = useState(false);

  // Create-organization dialog.
  const [orgDialogOpen, setOrgDialogOpen] = useState(false);
  const [orgName, setOrgName] = useState("");
  const [orgKind, setOrgKind] = useState<OrgKind>("business");
  const [orgOwnerId, setOrgOwnerId] = useState("");
  const [orgBusy, setOrgBusy] = useState(false);

  useEffect(() => {
    api<{ is_superadmin: boolean }>("/auth/me")
      .then((me) => setAllowed(me.is_superadmin))
      .catch(() => setAllowed(false));
  }, []);

  const refreshUsers = useCallback(() => {
    api<AdminUser[]>("/admin/users").then(setUsers).catch(console.error);
  }, []);

  const refreshOrgs = useCallback(() => {
    api<AdminOrg[]>("/admin/organizations").then(setOrgs).catch(console.error);
  }, []);

  useEffect(() => {
    if (allowed) {
      refreshUsers();
      refreshOrgs();
    }
  }, [allowed, refreshUsers, refreshOrgs]);

  // --- Users actions ---

  function openUserDialog() {
    setUserEmail("");
    setUserName("");
    setUserPassword("");
    setGeneratedPassword(null);
    setUserDialogOpen(true);
  }

  function closeUserDialog() {
    // After showing a generated password the list is stale (new row missing).
    if (generatedPassword) refreshUsers();
    setUserDialogOpen(false);
    setGeneratedPassword(null);
  }

  async function createUser() {
    setUserBusy(true);
    try {
      const created = await post<AdminUserCreated>("/admin/users", {
        email: userEmail.trim(),
        name: userName.trim(),
        ...(userPassword ? { password: userPassword } : {}),
      });
      if (created.generated_password) {
        // Keep the dialog open: the password is shown exactly once.
        setGeneratedPassword(created.generated_password);
      } else {
        toast.success(t("userCreated"));
        setUserDialogOpen(false);
        refreshUsers();
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("createUserFailed"));
    } finally {
      setUserBusy(false);
    }
  }

  async function copyGeneratedPassword() {
    if (!generatedPassword) return;
    try {
      await navigator.clipboard.writeText(generatedPassword);
      toast.success(t("passwordCopied"));
    } catch {
      toast.error(t("passwordCopyFailed"));
    }
  }

  async function toggleActive(user: AdminUser) {
    try {
      await patch(`/admin/users/${user.id}`, { is_active: !user.is_active });
      toast.success(user.is_active ? t("userDeactivated") : t("userActivated"));
      refreshUsers();
    } catch (err) {
      // Surfaces the backend detail, e.g. self-deactivation (422).
      toast.error(err instanceof ApiError ? err.message : t("updateUserFailed"));
    }
  }

  async function toggleSuperadmin(user: AdminUser) {
    try {
      await patch(`/admin/users/${user.id}`, { is_superadmin: !user.is_superadmin });
      toast.success(
        user.is_superadmin
          ? t("superadminRemoved")
          : t("superadminGranted", { email: user.email }),
      );
      refreshUsers();
    } catch (err) {
      // Surfaces the backend detail, e.g. self-demotion (422).
      toast.error(err instanceof ApiError ? err.message : t("updateUserFailed"));
    }
  }

  function openResetDialog(user: AdminUser) {
    setNewPassword("");
    setResetUser(user);
  }

  async function resetPassword() {
    if (!resetUser) return;
    setResetBusy(true);
    try {
      await patch(`/admin/users/${resetUser.id}`, { password: newPassword });
      toast.success(t("passwordUpdated"));
      setResetUser(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("passwordFailed"));
    } finally {
      setResetBusy(false);
    }
  }

  // --- Organizations actions ---

  function openOrgDialog() {
    setOrgName("");
    setOrgKind("business");
    setOrgOwnerId("");
    setOrgDialogOpen(true);
  }

  async function createOrg() {
    setOrgBusy(true);
    try {
      await post("/admin/organizations", {
        name: orgName.trim(),
        kind: orgKind,
        owner_user_id: orgOwnerId,
      });
      toast.success(t("orgCreated"));
      setOrgDialogOpen(false);
      refreshOrgs();
      // The owner gained a membership, so the users list changed too.
      refreshUsers();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : t("createOrgFailed"));
    } finally {
      setOrgBusy(false);
    }
  }

  // --- Columns ---

  // Narrow screens keep email, status, role and actions; the rest steps aside into
  // the row's info tooltip (showFrom) until there is room for it.
  const userColumns: Column<AdminUser>[] = [
    {
      key: "email",
      label: tc("fields.email"),
      render: (user) => (
        <span className="font-medium">
          <LongText text={user.email} className="max-w-52 lg:max-w-56 2xl:max-w-72" />
        </span>
      ),
    },
    {
      key: "name",
      label: tc("fields.name"),
      showFrom: "lg",
      render: (user) => <LongText text={user.name} className="max-w-40 2xl:max-w-56" />,
    },
    {
      key: "organizations",
      label: t("organizations"),
      showFrom: "xl",
      render: (user) =>
        user.organizations.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {user.organizations.map((org) => (
              // Long names are clipped; the role always stays readable.
              <Badge
                key={org.id}
                variant="secondary"
                className="max-w-40 2xl:max-w-64"
                title={`${org.name} · ${org.role}`}
              >
                <span className="truncate">{org.name}</span>
                <span className="shrink-0">· {org.role}</span>
              </Badge>
            ))}
          </div>
        ) : (
          "—"
        ),
      tooltip: (user) =>
        user.organizations.length > 0 ? (
          <ul>
            {user.organizations.map((org) => (
              <li key={org.id}>
                {org.name} · {org.role}
              </li>
            ))}
          </ul>
        ) : (
          "—"
        ),
    },
    {
      key: "is_active",
      label: tc("fields.status"),
      className: "w-24",
      render: (user) => (
        <Badge variant="outline" className={user.is_active ? ACTIVE_BADGE : INACTIVE_BADGE}>
          {user.is_active ? t("active") : t("inactive")}
        </Badge>
      ),
    },
    {
      key: "email_verified",
      label: t("verified"),
      className: "w-24",
      showFrom: "2xl",
      render: (user) => (
        <Badge variant={user.email_verified ? "secondary" : "outline"}>
          {user.email_verified ? tc("words.yes") : tc("words.no")}
        </Badge>
      ),
      tooltip: (user) => (user.email_verified ? tc("words.yes") : tc("words.no")),
    },
    {
      key: "is_superadmin",
      label: t("superadmin"),
      className: "w-28",
      render: (user) => (user.is_superadmin ? <Badge>{t("superadmin")}</Badge> : null),
    },
    {
      key: "created_at",
      label: t("createdUser"),
      className: "w-28",
      showFrom: "xl",
      render: (user) => <span className="tabular-nums">{formatDate(format, user.created_at)}</span>,
    },
    {
      key: "actions",
      label: "",
      className: "w-10 text-right",
      render: (user) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={tc("fields.actions")}>
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => openResetDialog(user)}>
              {t("resetPassword")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => toggleSuperadmin(user)}>
              {user.is_superadmin ? t("removeSuperadmin") : t("makeSuperadmin")}
            </DropdownMenuItem>
            {user.is_active ? (
              <DropdownMenuItem variant="destructive" onSelect={() => toggleActive(user)}>
                {t("deactivate")}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onSelect={() => toggleActive(user)}>{t("activate")}</DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  const orgColumns: Column<AdminOrg>[] = [
    {
      key: "name",
      label: tc("fields.name"),
      render: (org) => (
        <span className="font-medium">
          <LongText text={org.name} className="max-w-48 lg:max-w-80 xl:max-w-lg" />
        </span>
      ),
    },
    {
      key: "kind",
      label: tc("fields.type"),
      className: "w-28",
      render: (org) => (
        <Badge variant={org.kind === "personal" ? "secondary" : "outline"}>
          {org.kind === "personal" ? t("personal") : t("business")}
        </Badge>
      ),
    },
    { key: "members", label: t("members"), className: "w-24" },
    {
      key: "created_at",
      label: t("createdOrg"),
      className: "w-28",
      render: (org) => <span className="tabular-nums">{formatDate(format, org.created_at)}</span>,
    },
  ];

  // --- Render ---

  if (allowed === null) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        {tc("states.loadingEllipsis")}
      </div>
    );
  }

  if (!allowed) {
    return (
      <EmptyState
        title={t("forbiddenTitle")}
        description={t("forbiddenDescription")}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          tab === "users" ? (
            <Button onClick={openUserDialog}>
              <Plus className="size-4" />
              {t("createUser")}
            </Button>
          ) : (
            <Button onClick={openOrgDialog}>
              <Plus className="size-4" />
              {t("createOrg")}
            </Button>
          )
        }
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="users">{t("users")}</TabsTrigger>
          <TabsTrigger value="orgs">{t("organizations")}</TabsTrigger>
        </TabsList>

        <TabsContent value="users">
          <DataTable
            columns={userColumns}
            rows={users ?? []}
            loading={users === null}
            emptyText={t("noUsers")}
          />
        </TabsContent>

        <TabsContent value="orgs">
          <DataTable
            columns={orgColumns}
            rows={orgs ?? []}
            loading={orgs === null}
            emptyText={t("noOrganizations")}
          />
        </TabsContent>
      </Tabs>

      {/* Create user: form view, then the show-once generated password view. */}
      <Dialog
        open={userDialogOpen}
        onOpenChange={(open) => {
          if (!open) closeUserDialog();
        }}
      >
        <DialogContent className="sm:max-w-sm">
          {generatedPassword ? (
            <>
              <DialogHeader>
                <DialogTitle>{t("userCreated")}</DialogTitle>
                <DialogDescription>{userEmail.trim()}</DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <Alert variant="destructive">
                  <TriangleAlert />
                  <AlertTitle>{t("saveNow")}</AlertTitle>
                  <AlertDescription>
                    {t("shareSecurely")}
                  </AlertDescription>
                </Alert>
                <div className="space-y-1">
                  <Label htmlFor="admin-generated-password">{t("generatedPassword")}</Label>
                  <div className="flex gap-2">
                    <Input
                      id="admin-generated-password"
                      readOnly
                      value={generatedPassword}
                      className="font-mono"
                      onFocus={(e) => e.currentTarget.select()}
                    />
                    <Button variant="outline" onClick={copyGeneratedPassword}>
                      <Copy className="size-4" />
                      {tc("actions.copy")}
                    </Button>
                  </div>
                </div>
              </div>
              <DialogFooter>
                <Button onClick={closeUserDialog}>{tc("actions.close")}</Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>{t("createUser")}</DialogTitle>
                <DialogDescription>
                  {t("createUserHelp")}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-1">
                  <Label htmlFor="admin-user-email">{tc("fields.email")}</Label>
                  <Input
                    id="admin-user-email"
                    type="email"
                    autoFocus
                    value={userEmail}
                    onChange={(e) => setUserEmail(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="admin-user-name">{tc("fields.name")}</Label>
                  <Input
                    id="admin-user-name"
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="admin-user-password">{tc("fields.password")}</Label>
                  <Input
                    id="admin-user-password"
                    type="text"
                    value={userPassword}
                    onChange={(e) => setUserPassword(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    {t("passwordHint")}
                  </p>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={closeUserDialog}>
                  {tc("actions.cancel")}
                </Button>
                <Button
                  disabled={
                    userBusy ||
                    !userEmail.trim() ||
                    !userName.trim() ||
                    (userPassword.length > 0 && userPassword.length < 8)
                  }
                  onClick={createUser}
                >
                  {userBusy ? tc("states.creating") : tc("actions.create")}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Reset password: the backend PATCH requires a typed password (min 8),
          it never generates one — only POST /admin/users does. */}
      <Dialog
        open={resetUser !== null}
        onOpenChange={(open) => {
          if (!open) setResetUser(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("resetPassword")}</DialogTitle>
            <DialogDescription>{resetUser?.email}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <Label htmlFor="admin-new-password">{t("newPassword")}</Label>
            <Input
              id="admin-new-password"
              type="text"
              autoFocus
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newPassword.length >= 8 && !resetBusy) resetPassword();
              }}
            />
            <p className="text-xs text-muted-foreground">{t("minLength")}</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetUser(null)}>
              {tc("actions.cancel")}
            </Button>
            <Button disabled={resetBusy || newPassword.length < 8} onClick={resetPassword}>
              {resetBusy ? tc("states.saving") : tc("actions.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create organization for an existing user (owner gets admin role). */}
      <Dialog open={orgDialogOpen} onOpenChange={setOrgDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("createOrg")}</DialogTitle>
            <DialogDescription>
              {t("ownerHelp")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1">
              <Label>{tc("fields.type")}</Label>
              <OrgKindCards value={orgKind} onChange={setOrgKind} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="admin-org-name">{tc("fields.name")}</Label>
              <Input
                id="admin-org-name"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="admin-org-owner">{t("owner")}</Label>
              <Select value={orgOwnerId} onValueChange={setOrgOwnerId}>
                <SelectTrigger id="admin-org-owner" className="w-full">
                  <SelectValue placeholder={t("selectUser")} />
                </SelectTrigger>
                <SelectContent>
                  {(users ?? []).map((user) => (
                    <SelectItem key={user.id} value={user.id}>
                      {user.email} — {user.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOrgDialogOpen(false)}>
              {tc("actions.cancel")}
            </Button>
            <Button disabled={orgBusy || !orgName.trim() || !orgOwnerId} onClick={createOrg}>
              {orgBusy ? tc("states.creating") : tc("actions.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
