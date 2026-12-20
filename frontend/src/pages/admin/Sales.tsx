/** Requests (demandes) and quotes (devis) lists. */
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FilePlus2, Plus } from "lucide-react";
import { api, apiHref } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { date, dateTime, money } from "@/lib/format";
import { Button, DefinitionList, DemoBadge, Modal, Select, StatusBadge, Field, Textarea } from "@/components/ui";
import { FormModal, ListPage, type FieldSpec } from "./common";

const REQUEST_STATUSES = ["new", "in_review", "quoted", "accepted", "rejected", "closed"];
const QUOTE_STATUSES = ["draft", "sent", "accepted", "rejected", "expired"];

function Requests() {
  const { t, i18n } = useTranslation();
  const { can } = useSession();
  const toast = useToast();
  const nav = useNavigate();
  const [sel, setSel] = useState<any>(null);
  const [creating, setCreating] = useState(false);
  const [reload, setReload] = useState(0);
  const writable = can("requests.write");
  const channels = ["store", "whatsapp", "phone", "email", "web"].map((c) => ({ value: c, label: t(`channel.${c}`) }));
  const specs: FieldSpec[] = [
    { name: "client_id", type: "client", required: true, span: 2 },
    { name: "title", required: true, span: 2 },
    { name: "product_url", type: "url", span: 2 },
    { name: "quantity", type: "number", required: true },
    { name: "channel", type: "select", options: channels, required: true },
    { name: "estimated_price_cents", type: "money", nullable: true, label: t("fields.estimated_price_usd") },
    { name: "currency", type: "select", required: true, options: [{ value: "USD", label: "USD" }, { value: "HTG", label: "HTG" }] },
    { name: "delivery_mode", type: "select", required: true, options: ["pickup", "home"].map((m) => ({ value: m, label: t(`delivery_mode.${m}`) })) },
    { name: "description", type: "textarea", span: 2 },
  ];

  const open = async (r: any) => {
    try { setSel(await api.get(`/api/admin/requests/${r.id}`)); } catch (e) { toast.error(e); }
  };
  const update = async (body: Record<string, unknown>) => {
    try {
      const r = await api.put(`/api/admin/requests/${sel.id}`, body);
      setSel({ ...sel, ...r });
      toast.success(t("common.saved"));
      setReload((x) => x + 1);
    } catch (e) { toast.error(e); }
  };

  return (
    <>
      <ListPage title={t("admin.nav.requests")} subtitle={t("admin.requests.subtitle")} endpoint="/api/admin/requests" statuses={REQUEST_STATUSES}
        exportEntity="requests" reloadKey={reload} onRowClick={open}
        actions={writable && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>{t("admin.requests.new")}</Button>}
        columns={[
          { key: "number", header: t("fields.number"), render: (r: any) => <span className="font-semibold">{r.number}<DemoBadge show={r.is_demo} /></span> },
          { key: "created_at", header: t("fields.date"), render: (r: any) => date(r.created_at, i18n.language) },
          { key: "client_name", header: t("fields.client") },
          { key: "title", header: t("fields.title") },
          { key: "channel", header: t("fields.channel"), render: (r: any) => t(`channel.${r.channel}`) },
          { key: "status", header: t("fields.status"), render: (r: any) => <StatusBadge status={r.status} /> },
        ]} />

      <FormModal open={creating} onClose={() => setCreating(false)} title={t("admin.requests.new")} specs={specs}
        initial={{ quantity: 1, channel: "store", currency: "USD", delivery_mode: "pickup" }}
        onSubmit={async (v) => { await api.post("/api/admin/requests", v); setReload((x) => x + 1); }} />

      <Modal open={!!sel} onClose={() => setSel(null)} title={sel ? `${sel.number} — ${sel.title}` : ""} size="lg"
        footer={sel && can("quotes.write") && (
          <Button icon={<FilePlus2 className="h-4 w-4" />} onClick={() => nav(`/admin/devis/nouveau?request=${sel.id}`)}>{t("admin.requests.make_quote")}</Button>
        )}>
        {sel && (
          <div className="space-y-5">
            <DefinitionList items={[
              [t("fields.client"), `${sel.client_code} — ${sel.client_name}`],
              [t("fields.date"), dateTime(sel.created_at, i18n.language)],
              [t("fields.channel"), t(`channel.${sel.channel}`)],
              [t("fields.quantity"), sel.quantity],
              [t("fields.estimated_price"), sel.estimated_price_cents != null ? money(sel.estimated_price_cents, sel.currency) : "—"],
              [t("fields.delivery_mode"), t(`delivery_mode.${sel.delivery_mode}`)],
              [t("fields.product_url"), sel.product_url ? <a className="break-all text-brand underline" href={sel.product_url} target="_blank" rel="noreferrer noopener">{sel.product_url}</a> : "—"],
              [t("fields.attachment"), sel.attachment_id ? <a className="text-brand underline" href={apiHref(`/api/admin/files/${sel.attachment_id}`)} target="_blank" rel="noreferrer">{t("common.open")}</a> : "—"],
            ]} />
            {sel.description && <p className="whitespace-pre-line rounded-xl bg-stone-50 p-3 text-sm dark:bg-stone-800">{sel.description}</p>}
            {writable && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("fields.status")}>
                  <Select value={sel.status} onChange={(e) => update({ status: e.target.value })}>
                    {REQUEST_STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
                  </Select>
                </Field>
                <NotesEditor value={sel.notes} onSave={(notes) => update({ notes })} />
              </div>
            )}
            {sel.quotes?.length > 0 && (
              <div>
                <h3 className="mb-2 text-sm font-bold">{t("admin.nav.quotes")}</h3>
                <ul className="divide-y divide-stone-100 text-sm dark:divide-stone-800">
                  {sel.quotes.map((q: any) => (
                    <li key={q.id} className="flex items-center justify-between py-2">
                      <button className="font-semibold text-brand hover:underline" onClick={() => nav(`/admin/devis/${q.id}`)}>{q.number}</button>
                      <span className="tabular-nums">{money(q.total_cents)}</span>
                      <StatusBadge status={q.status} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}

function NotesEditor({ value, onSave }: { value: string | null; onSave: (v: string | null) => void }) {
  const { t } = useTranslation();
  const [v, setV] = useState(value ?? "");
  return (
    <Field label={t("fields.notes")} className="sm:col-span-2">
      <Textarea value={v} onChange={(e) => setV(e.target.value)} rows={2} />
      <div className="mt-2 flex justify-end">
        <Button size="sm" variant="outline" disabled={v === (value ?? "")} onClick={() => onSave(v.trim() || null)}>{t("common.save")}</Button>
      </div>
    </Field>
  );
}

function Quotes() {
  const { t, i18n } = useTranslation();
  const { can } = useSession();
  const nav = useNavigate();
  return (
    <ListPage title={t("admin.nav.quotes")} subtitle={t("admin.quotes.subtitle")} endpoint="/api/admin/quotes" statuses={QUOTE_STATUSES}
      exportEntity="quotes" onRowClick={(r: any) => nav(`/admin/devis/${r.id}`)}
      actions={can("quotes.write") && <Button icon={<Plus className="h-4 w-4" />} onClick={() => nav("/admin/devis/nouveau")}>{t("admin.quotes.new")}</Button>}
      columns={[
        { key: "number", header: t("fields.number"), render: (r: any) => <span className="font-semibold">{r.number}<DemoBadge show={r.is_demo} /></span> },
        { key: "created_at", header: t("fields.date"), render: (r: any) => date(r.created_at, i18n.language) },
        { key: "client_name", header: t("fields.client") },
        { key: "total_cents", header: t("fields.total"), align: "right", render: (r: any) => <span className="tabular-nums font-semibold">{money(r.total_cents)}</span> },
        { key: "valid_until", header: t("fields.valid_until"), render: (r: any) => (r.valid_until ? dateTime(r.valid_until, i18n.language) : "—") },
        { key: "status", header: t("fields.status"), render: (r: any) => <StatusBadge status={r.status} /> },
      ]} />
  );
}

export default function Sales() {
  const { pathname } = useLocation();
  return pathname.startsWith("/admin/devis") ? <Quotes /> : <Requests />;
}
