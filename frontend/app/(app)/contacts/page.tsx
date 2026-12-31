"use client";

// Contacts: searchable list with kind tabs (customers/suppliers) and a
// Holded-style tabbed create/edit dialog. Clicking a row navigates to the
// contact's detail page (/contacts/[id]).

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { MoreHorizontal, Plus } from "lucide-react";
import { api, post, qs, ApiError } from "@/lib/api";
import { useUrlFilters } from "@/lib/use-url-filters";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, type Column } from "@/components/app/data-table";
import { FilterBar, SearchInput } from "@/components/app/filter-bar";
import { Flag } from "@/components/app/flag";
import { LongText } from "@/components/app/long-text";
import { PageHeader } from "@/components/app/page-header";
import { ContactDialog, type Contact } from "./contact-dialog";

// What the URL may carry for each filter; anything else falls back to the
// default. The kind tabs are a filter of the list: no parameter means "All".
const FILTER_RULES = { kind: ["customer", "supplier"] };

export default function ContactsPage() {
  const t = useTranslations("contacts");
  const tc = useTranslations("common");
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  // Filters live in the URL so a reload or a shared link restores the view.
  const [filters, setFilters] = useUrlFilters(
    { q: "", kind: "" },
    { allowed: FILTER_RULES },
  );
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Contact | null>(null);

  const refresh = useCallback(() => {
    api<Contact[]>(`/contacts${qs({ q: filters.q, kind: filters.kind })}`)
      .then(setContacts)
      .catch(console.error);
  }, [filters]);

  useEffect(refresh, [refresh]);

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(contact: Contact) {
    setEditing(contact);
    setFormOpen(true);
  }

  async function archive(contact: Contact) {
    try {
      await post(`/contacts/${contact.id}/archive`);
      toast.success(t("list.archived"));
      refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : tc("errors.short"));
    }
  }

  // Narrow desktops drop the secondary columns into the name's info tooltip:
  // tax ID and email from lg, terms and country from xl, IBAN from 2xl.
  const columns: Column<Contact>[] = [
    {
      key: "legal_name",
      label: tc("fields.name"),
      render: (contact) => (
        <div>
          <div className="font-medium">
            <LongText text={contact.legal_name} className="max-w-48 xl:max-w-72" />
          </div>
          {contact.trade_name && (
            <div className="text-xs text-muted-foreground">
              <LongText text={contact.trade_name} className="max-w-48 xl:max-w-72" />
            </div>
          )}
        </div>
      ),
    },
    {
      key: "kind",
      label: tc("fields.type"),
      render: (contact) => <Badge variant="outline">{t(`kind.${contact.kind}`)}</Badge>,
    },
    { key: "tax_id", label: "NRT", showFrom: "lg" },
    {
      key: "email",
      label: tc("fields.email"),
      showFrom: "lg",
      render: (contact) =>
        contact.email ? (
          <LongText text={contact.email} className="max-w-40 xl:max-w-52 2xl:max-w-60" />
        ) : (
          "—"
        ),
    },
    {
      key: "iban",
      label: "IBAN",
      showFrom: "2xl",
      render: (contact) =>
        contact.iban ? <span className="tabular-nums">{contact.iban}</span> : "—",
    },
    {
      key: "payment_terms_days",
      label: t("paymentTerms"),
      showFrom: "xl",
      render: (contact) => t("terms", { days: contact.payment_terms_days }),
    },
    {
      key: "country",
      label: tc("fields.country"),
      showFrom: "xl",
      render: (contact) =>
        contact.country ? (
          <span className="flex items-center gap-1.5">
            <Flag code={contact.country} />
            {contact.country}
          </span>
        ) : (
          "—"
        ),
    },
    {
      key: "actions",
      label: "",
      className: "w-10 text-right",
      render: (contact) => (
        // Stop propagation so the row click (navigation) does not fire from the menu.
        <span onClick={(e) => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={tc("fields.actions")}>
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => openEdit(contact)}>{tc("actions.edit")}</DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={() => archive(contact)}>
                {t("list.archive")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </span>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={t("list.title")}
        description={t("list.description")}
        actions={
          <Button onClick={openCreate}>
            <Plus className="size-4" />
            {t("list.new")}
          </Button>
        }
      />

      <FilterBar>
        <Tabs
          value={filters.kind || "all"}
          onValueChange={(kind) => setFilters({ kind: kind === "all" ? "" : kind })}
        >
          <TabsList>
            <TabsTrigger value="all">{t("list.tabs.all")}</TabsTrigger>
            <TabsTrigger value="customer">{t("list.tabs.customer")}</TabsTrigger>
            <TabsTrigger value="supplier">{t("list.tabs.supplier")}</TabsTrigger>
          </TabsList>
        </Tabs>
        <SearchInput
          value={filters.q}
          onChange={(q) => setFilters({ q })}
          placeholder={t("list.search")}
          className="ml-auto"
        />
      </FilterBar>

      <DataTable
        columns={columns}
        rows={contacts ?? []}
        loading={contacts === null}
        rowHref={(contact) => `/contacts/${contact.id}`}
        emptyText={t("list.empty")}
        footer={
          contacts && contacts.length > 0 ? (
            <span className="text-muted-foreground">
              {t("list.count", { count: contacts.length })}
            </span>
          ) : undefined
        }
      />

      {formOpen && (
        <ContactDialog
          contact={editing}
          onClose={(saved) => {
            setFormOpen(false);
            if (saved) refresh();
          }}
        />
      )}
    </div>
  );
}
