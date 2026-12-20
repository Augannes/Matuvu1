import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "@/lib/api";
import { useToast } from "@/lib/toast";
import { date, dateTime, money } from "@/lib/format";
import { Badge, Button, DemoBadge, StatusBadge } from "@/components/ui";
import { CrudPage, ListPage, type FieldSpec } from "./common";
import { useState } from "react";

function Clients() {
  const { t, i18n } = useTranslation();
  const types = ["individual", "entrepreneur", "institution"].map((k) => ({ value: k, label: t(`client_type.${k}`) }));
  const langs = [{ value: "fr", label: "Français" }, { value: "ht", label: "Kreyòl" }, { value: "en", label: "English" }];
  const specs: FieldSpec[] = [
    { name: "full_name", required: true }, { name: "client_type", type: "select", options: types, required: true },
    { name: "company_name" }, { name: "nif", label: "NIF" }, { name: "phone", type: "tel" }, { name: "whatsapp", type: "tel" },
    { name: "email", type: "email" }, { name: "preferred_language", type: "select", options: langs, required: true },
    { name: "address", span: 2 }, { name: "city" }, { name: "is_active", type: "checkbox" }, { name: "notes", type: "textarea", span: 2 },
  ];
  return (
    <CrudPage title={t("admin.nav.clients")} subtitle={t("admin.clients.subtitle")} endpoint="/api/admin/clients" perm="clients" exportEntity="clients" deletable
      specs={specs} defaults={{ client_type: "individual", preferred_language: "fr", is_active: true }}
      columns={[
        { key: "code", header: t("fields.code") },
        { key: "full_name", header: t("fields.full_name"), render: (r) => <span className="font-semibold">{r.full_name}<DemoBadge show={r.is_demo} /></span> },
        { key: "client_type", header: t("fields.client_type"), render: (r) => t(`client_type.${r.client_type}`) },
        { key: "phone", header: t("fields.phone") },
        { key: "email", header: t("fields.email") },
        { key: "user_id", header: t("fields.account"), render: (r) => (r.user_id ? <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">{t("common.yes")}</Badge> : "—") },
        { key: "created_at", header: t("fields.date"), render: (r) => date(r.created_at, i18n.language) },
      ]} />
  );
}

function Suppliers() {
  const { t } = useTranslation();
  const kinds = ["platform", "wholesaler", "local"].map((k) => ({ value: k, label: t(`supplier_kind.${k}`) }));
  const specs: FieldSpec[] = [
    { name: "name", required: true }, { name: "kind", type: "select", options: kinds, required: true }, { name: "country" },
    { name: "website", type: "url" }, { name: "contact_name" }, { name: "email", type: "email" }, { name: "phone", type: "tel" },
    { name: "reliability", type: "select", required: true, options: [1, 2, 3, 4, 5].map((n) => ({ value: n, label: "★".repeat(n) })) },
    { name: "legal_verified", type: "checkbox" }, { name: "is_active", type: "checkbox" }, { name: "notes", type: "textarea", span: 2 },
  ];
  return (
    <CrudPage title={t("admin.nav.suppliers")} subtitle={t("admin.suppliers.subtitle")} endpoint="/api/admin/suppliers" perm="suppliers" exportEntity="suppliers" deletable
      specs={specs} defaults={{ kind: "platform", reliability: 3, is_active: true, legal_verified: false }}
      columns={[
        { key: "name", header: t("fields.name"), render: (r) => <span className="font-semibold">{r.name}<DemoBadge show={r.is_demo} /></span> },
        { key: "kind", header: t("fields.kind"), render: (r) => t(`supplier_kind.${r.kind}`) },
        { key: "country", header: t("fields.country") },
        { key: "reliability", header: t("fields.reliability"), render: (r) => <span className="text-champagne">{"★".repeat(r.reliability)}</span> },
        { key: "legal_verified", header: t("fields.legal_verified"), render: (r) => (r.legal_verified ? "✓" : "—") },
      ]} />
  );
}

function Forwarders() {
  const { t } = useTranslation();
  const specs: FieldSpec[] = [
    { name: "name", required: true }, { name: "city" }, { name: "country" }, { name: "address" }, { name: "contact_name" },
    { name: "phone", type: "tel" }, { name: "email", type: "email" }, { name: "cost_per_lb_cents", type: "money", hint: t("admin.forwarders.cost_hint") },
    { name: "transit_days", type: "number" }, { name: "insurance", type: "checkbox" }, { name: "is_active", type: "checkbox" },
    { name: "notes", type: "textarea", span: 2 },
  ];
  return (
    <CrudPage title={t("admin.nav.forwarders")} subtitle={t("admin.forwarders.subtitle")} endpoint="/api/admin/forwarders" perm="forwarders" exportEntity="forwarders" deletable
      specs={specs} defaults={{ cost_per_lb_cents: 0, insurance: false, is_active: true }}
      columns={[
        { key: "name", header: t("fields.name"), render: (r) => <span className="font-semibold">{r.name}<DemoBadge show={r.is_demo} /></span> },
        { key: "city", header: t("fields.city") },
        { key: "cost_per_lb_cents", header: t("fields.cost_per_lb_cents"), align: "right", render: (r) => money(r.cost_per_lb_cents) },
        { key: "transit_days", header: t("fields.transit_days"), align: "right" },
        { key: "insurance", header: t("fields.insurance"), render: (r) => (r.insurance ? "✓" : "—") },
      ]} />
  );
}

function Messages() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [sel, setSel] = useState<any>(null);
  const [reload, setReload] = useState(0);
  const setStatus = async (status: string) => {
    try { await api.post(`/api/admin/messages/${sel.id}/status`, { status }); setSel(null); setReload((x) => x + 1); } catch (e) { toast.error(e); }
  };
  return (
    <>
      <ListPage title={t("admin.nav.messages")} subtitle={t("admin.messages.subtitle")} endpoint="/api/admin/messages" reloadKey={reload}
        statuses={["new", "read", "answered", "archived"]} onRowClick={setSel}
        columns={[
          { key: "created_at", header: t("fields.date"), render: (r: any) => dateTime(r.created_at, i18n.language) },
          { key: "name", header: t("fields.full_name") },
          { key: "subject", header: t("fields.subject") },
          { key: "phone", header: t("fields.phone") },
          { key: "status", header: t("fields.status"), render: (r: any) => <StatusBadge status={r.status} /> },
        ]} />
      {sel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setSel(null)}>
          <div className="card w-full max-w-lg p-5" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-lg font-bold text-deep dark:text-stone-50">{sel.subject}</h2>
            <p className="text-xs text-stone-500">{sel.name} · {sel.email} · {sel.phone}</p>
            <p className="mt-4 whitespace-pre-line text-sm">{sel.message}</p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              {sel.email && <a href={`mailto:${sel.email}?subject=${encodeURIComponent("Re: " + sel.subject)}`}><Button variant="outline" size="sm">{t("admin.messages.reply_email")}</Button></a>}
              <Button size="sm" variant="outline" onClick={() => setStatus("read")}>{t("status.read")}</Button>
              <Button size="sm" variant="outline" onClick={() => setStatus("answered")}>{t("status.answered")}</Button>
              <Button size="sm" onClick={() => setStatus("archived")}>{t("status.archived")}</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function MasterData() {
  const { pathname } = useLocation();
  if (pathname.startsWith("/admin/fournisseurs")) return <Suppliers />;
  if (pathname.startsWith("/admin/transitaires")) return <Forwarders />;
  if (pathname.startsWith("/admin/messages")) return <Messages />;
  return <Clients />;
}
