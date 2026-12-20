import { useState } from "react";
import { Link, Route, Routes } from "react-router-dom";
import { Download, FileText, Inbox, MessageSquareWarning, Package, Plus, ShoppingCart, Wallet } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api, apiHref, generateAndOpen } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { date, dateTime, money, weight } from "@/lib/format";
import {
  Button, Card, ConfirmButton, DataTable, DefinitionList, Empty, ErrorBox, Field, Input, Loading, Modal, MoneyInput,
  Notice, PageHeader, Select, Stat, StatusBadge, Textarea, useLoad,
} from "@/components/ui";

function Wrap<T>({ load, children }: { load: { data: T | null; loading: boolean; error: unknown; reload: () => void }; children: (d: T) => React.ReactNode }) {
  const { t } = useTranslation();
  if (load.error) return <ErrorBox message={t("errors.load")} onRetry={load.reload} />;
  if (load.loading && !load.data) return <Loading />;
  return <>{load.data && children(load.data)}</>;
}

/* ------------------------------------------------------------------ dashboard */
function Dashboard() {
  const { t, i18n } = useTranslation();
  const { me } = useSession();
  const load = useLoad(() => api.get("/api/client/dashboard"));
  return (
    <>
      <PageHeader title={t("client.welcome", { name: me?.full_name })} subtitle={t("client.welcome_sub")}
        actions={<Link to="/espace-client/demandes"><Button icon={<Plus className="h-4 w-4" />}>{t("client.new_request")}</Button></Link>} />
      <Wrap load={load}>
        {(d: any) => (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Stat label={t("client.stat_quotes")} value={d.counts.quotes_to_review} icon={<FileText className="h-5 w-5" />} tone="champagne" />
              <Stat label={t("client.stat_orders")} value={d.counts.orders_open} icon={<ShoppingCart className="h-5 w-5" />} />
              <Stat label={t("client.stat_parcels")} value={d.counts.parcels_ready} icon={<Package className="h-5 w-5" />} tone="green" />
              <Stat label={t("client.stat_due")} value={money(d.balance_due_cents)} icon={<Wallet className="h-5 w-5" />} tone={d.balance_due_cents > 0 ? "amber" : "green"} />
            </div>
            <Card className="mt-6" title={t("client.recent_orders")} padded={false}>
              <DataTable rows={d.recent_orders} columns={[
                { key: "number", header: t("fields.number") },
                { key: "title", header: t("fields.title") },
                { key: "status", header: t("fields.status"), render: (r: any) => <StatusBadge status={r.status} /> },
                { key: "total_cents", header: t("fields.total"), align: "right", render: (r: any) => money(r.total_cents) },
                { key: "created_at", header: t("fields.date"), render: (r: any) => date(r.created_at, i18n.language) },
              ]} />
            </Card>
          </>
        )}
      </Wrap>
    </>
  );
}

/* ------------------------------------------------------------------ requests */
function Requests() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const load = useLoad(() => api.get<any[]>("/api/client/requests"));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ title: "", product_url: "", description: "", quantity: 1, estimated_price_cents: null as number | null, delivery_mode: "pickup" });
  return (
    <>
      <PageHeader title={t("client.nav.requests")} subtitle={t("client.requests_sub")} actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>{t("client.new_request")}</Button>} />
      <Card padded={false}>
        <Wrap load={load}>
          {(rows) => <DataTable rows={rows} empty={<Empty icon={<Inbox className="h-6 w-6" />} title={t("client.no_requests")} />} columns={[
            { key: "number", header: t("fields.number") },
            { key: "title", header: t("fields.product_title") },
            { key: "quantity", header: t("fields.quantity"), align: "right" },
            { key: "status", header: t("fields.status"), render: (r: any) => <StatusBadge status={r.status} /> },
            { key: "created_at", header: t("fields.date"), render: (r: any) => date(r.created_at, i18n.language) },
          ]} />}
        </Wrap>
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title={t("client.new_request")} footer={<Button form="req" type="submit" loading={busy}>{t("request.submit")}</Button>}>
        <form id="req" className="grid gap-4" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api.post("/api/client/requests", { ...form, product_url: form.product_url || null, description: form.description || null, quantity: Number(form.quantity) });
            toast.success(t("client.request_sent"));
            setOpen(false);
            setForm({ ...form, title: "", product_url: "", description: "" });
            load.reload();
          } catch (err) { toast.error(err); } finally { setBusy(false); }
        }}>
          <Field label={t("fields.product_title")} required><Input required minLength={2} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <Field label={t("fields.product_url")}><Input type="url" value={form.product_url} onChange={(e) => setForm({ ...form, product_url: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label={t("fields.quantity")}><Input type="number" min={1} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })} /></Field>
            <Field label={t("fields.estimated_price_usd")}><MoneyInput currency="USD" allowEmpty value={form.estimated_price_cents} onChange={(v) => setForm({ ...form, estimated_price_cents: v })} /></Field>
          </div>
          <Field label={t("fields.description")}><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <Field label={t("fields.delivery_mode")}>
            <Select value={form.delivery_mode} onChange={(e) => setForm({ ...form, delivery_mode: e.target.value })}>
              <option value="pickup">{t("delivery_mode.pickup")}</option><option value="home">{t("delivery_mode.home")}</option>
            </Select>
          </Field>
        </form>
      </Modal>
    </>
  );
}

/* ------------------------------------------------------------------ quotes */
export function QuoteBreakdown({ q }: { q: any }) {
  const { t } = useTranslation();
  const rows: [string, number][] = [
    [t("quote.merchandise"), q.merchandise_cents],
    ...(q.foreign_shipping_cents ? [[t("quote.foreign_shipping"), q.foreign_shipping_cents] as [string, number]] : []),
    ...(q.foreign_tax_cents ? [[t("quote.foreign_tax"), q.foreign_tax_cents] as [string, number]] : []),
    [t("quote.customs"), q.customs_cents],
    [`${t("quote.commission")} (${(q.commission_bp / 100).toString().replace(".", ",")} %${q.commission_fixed_cents ? ` + ${money(q.commission_fixed_cents)}` : ""})`, q.commission_cents],
    [`${t("quote.transport")} (${q.billed_weight_lb} lb × ${money(q.transport_rate_cents)})`, q.transport_cents],
    ...(q.handling_cents ? [[t("quote.handling"), q.handling_cents] as [string, number]] : []),
    [q.delivery_mode === "home" ? t("delivery_mode.home") : t("delivery_mode.pickup"), q.delivery_cents],
    ...(q.discount_cents ? [[t("quote.discount"), -q.discount_cents] as [string, number]] : []),
  ];
  return (
    <div className="space-y-1.5 text-sm">
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4"><span className="text-stone-500">{k}</span><span className="tabular-nums">{money(v)}</span></div>
      ))}
      <div className="flex justify-between border-t border-stone-200 pt-2 font-display text-lg font-extrabold text-deep dark:border-stone-700 dark:text-stone-50">
        <span>{t("quote.total")}</span><span className="tabular-nums">{money(q.total_cents)}</span>
      </div>
      <p className="text-xs text-stone-500">{t("quote.split", { funds: money(q.client_funds_cents), service: money(q.service_cents) })}</p>
    </div>
  );
}

function Quotes() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const load = useLoad(() => api.get<any[]>("/api/client/quotes"));
  const [sel, setSel] = useState<any>(null);
  const act = async (url: string, msg: string, body?: unknown) => {
    try { await api.post(url, body); toast.success(msg); setSel(null); load.reload(); } catch (e) { toast.error(e); }
  };
  return (
    <>
      <PageHeader title={t("client.nav.quotes")} subtitle={t("client.quotes_sub")} />
      <Card padded={false}>
        <Wrap load={load}>
          {(rows) => <DataTable rows={rows} onRowClick={setSel} empty={<Empty title={t("client.no_quotes")} />} columns={[
            { key: "number", header: t("fields.number") },
            { key: "status", header: t("fields.status"), render: (r: any) => <StatusBadge status={r.status} /> },
            { key: "total_cents", header: t("fields.total"), align: "right", render: (r: any) => money(r.total_cents) },
            { key: "valid_until", header: t("fields.valid_until"), render: (r: any) => dateTime(r.valid_until, i18n.language) },
          ]} />}
        </Wrap>
      </Card>
      <Modal open={!!sel} onClose={() => setSel(null)} title={`${t("quote.quote")} ${sel?.number ?? ""}`} size="lg"
        footer={sel && (
          <>
            <Button variant="outline" icon={<Download className="h-4 w-4" />} onClick={() => generateAndOpen(`/api/client/quotes/${sel.id}/pdf`, "/api/client/documents").catch(toast.error)}>PDF</Button>
            {sel.status === "sent" && (
              <>
                <ConfirmButton variant="danger" size="md" message={t("client.reject_confirm")} onConfirm={() => act(`/api/client/quotes/${sel.id}/reject`, t("client.quote_rejected"), { reason: null })}>{t("common.reject")}</ConfirmButton>
                <ConfirmButton variant="primary" size="md" message={t("client.accept_confirm", { total: money(sel.total_cents) })} onConfirm={() => act(`/api/client/quotes/${sel.id}/accept`, t("client.quote_accepted"))}>{t("common.accept")}</ConfirmButton>
              </>
            )}
          </>
        )}>
        {sel && (
          <div className="space-y-4">
            <DataTable rows={sel.lines} columns={[
              { key: "description", header: t("fields.article") },
              { key: "quantity", header: t("fields.quantity"), align: "right" },
              { key: "unit_price_cents", header: t("fields.unit_price"), align: "right", render: (l: any) => money(l.unit_price_cents, l.currency) },
              { key: "unit_weight_lb_x100", header: t("fields.weight"), align: "right", render: (l: any) => weight(l.unit_weight_lb_x100) },
              { key: "line_total_htg_cents", header: t("fields.total"), align: "right", render: (l: any) => money(l.line_total_htg_cents) },
            ]} />
            <QuoteBreakdown q={sel} />
            {sel.status === "sent" && <Notice tone="warn">{t("client.quote_valid_until", { date: dateTime(sel.valid_until, i18n.language) })}</Notice>}
          </div>
        )}
      </Modal>
    </>
  );
}

/* ------------------------------------------------------------------ orders & payments */
function Orders() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const load = useLoad(() => api.get<any[]>("/api/client/orders"));
  const [pay, setPay] = useState<any>(null);
  const [form, setForm] = useState({ amount_cents: 0 as number | null, method: "moncash", reference: "" });
  const [busy, setBusy] = useState(false);
  const { meta } = useSession();
  return (
    <>
      <PageHeader title={t("client.nav.orders")} subtitle={t("client.orders_sub")} />
      <Card padded={false}>
        <Wrap load={load}>
          {(rows) => <DataTable rows={rows} empty={<Empty title={t("client.no_orders")} />} columns={[
            { key: "number", header: t("fields.number") },
            { key: "title", header: t("fields.title") },
            { key: "status", header: t("fields.status"), render: (r: any) => <StatusBadge status={r.status} /> },
            { key: "total_cents", header: t("fields.total"), align: "right", render: (r: any) => money(r.total_cents) },
            { key: "paid_cents", header: t("fields.paid"), align: "right", render: (r: any) => money(r.paid_cents) },
            { key: "created_at", header: t("fields.date"), render: (r: any) => date(r.created_at, i18n.language) },
            { key: "actions", header: "", render: (r: any) => (
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="outline" onClick={() => generateAndOpen(`/api/client/orders/${r.id}/invoice`, "/api/client/documents").catch(toast.error)}>{t("documents.invoice")}</Button>
                {r.status !== "cancelled" && r.paid_cents < r.total_cents && (
                  <Button size="sm" onClick={() => { setPay(r); setForm({ amount_cents: r.total_cents - r.paid_cents, method: "moncash", reference: "" }); }}>{t("client.declare_payment")}</Button>
                )}
              </div>
            ) },
          ]} />}
        </Wrap>
      </Card>
      <Modal open={!!pay} onClose={() => setPay(null)} title={t("client.declare_payment")} footer={<Button form="pay" type="submit" loading={busy}>{t("common.send")}</Button>}>
        <form id="pay" className="grid gap-4" onSubmit={async (e) => {
          e.preventDefault();
          if (!form.amount_cents) return;
          setBusy(true);
          try {
            await api.post("/api/client/payments", { order_id: pay.id, ...form });
            toast.success(t("client.payment_declared"));
            setPay(null);
            load.reload();
          } catch (err) { toast.error(err); } finally { setBusy(false); }
        }}>
          <Notice>{t("client.payment_notice", { company: meta?.company?.name })}</Notice>
          <Field label={t("fields.amount")} required><MoneyInput value={form.amount_cents} onChange={(v) => setForm({ ...form, amount_cents: v })} /></Field>
          <Field label={t("fields.method")}>
            <Select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
              {["moncash", "natcash", "transfer", "cheque", "card"].map((m) => <option key={m} value={m}>{t(`payment_method.${m}`)}</option>)}
            </Select>
          </Field>
          <Field label={t("fields.transaction_reference")} required><Input required minLength={3} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} /></Field>
        </form>
      </Modal>
    </>
  );
}

function Payments() {
  const { t, i18n } = useTranslation();
  const load = useLoad(() => api.get<any[]>("/api/client/payments"));
  const funds = useLoad(() => api.get<any>("/api/client/funds"));
  return (
    <>
      <PageHeader title={t("client.nav.payments")} subtitle={t("client.payments_sub")} />
      <Card padded={false}>
        <Wrap load={load}>
          {(rows) => <DataTable rows={rows} empty={<Empty title={t("client.no_payments")} />} columns={[
            { key: "number", header: t("fields.number") },
            { key: "amount_cents", header: t("fields.amount"), align: "right", render: (r: any) => money(r.amount_cents) },
            { key: "method", header: t("fields.method"), render: (r: any) => t(`payment_method.${r.method}`) },
            { key: "reference", header: t("fields.reference") },
            { key: "status", header: t("fields.status"), render: (r: any) => <StatusBadge status={r.status} /> },
            { key: "received_at", header: t("fields.date"), render: (r: any) => date(r.received_at, i18n.language) },
          ]} />}
        </Wrap>
      </Card>
      <Card className="mt-6" title={t("client.funds_title")} actions={funds.data && <span className="font-display font-bold text-brand">{money(funds.data.balance_cents)}</span>}>
        <p className="text-sm text-stone-600">{t("client.funds_text")}</p>
      </Card>
    </>
  );
}

/* ------------------------------------------------------------------ parcels */
function Parcels() {
  const { t, i18n } = useTranslation();
  const load = useLoad(() => api.get<any[]>("/api/client/parcels"));
  return (
    <>
      <PageHeader title={t("client.nav.parcels")} subtitle={t("client.parcels_sub")} />
      <Wrap load={load}>
        {(rows) => !rows.length ? <Card><Empty icon={<Package className="h-6 w-6" />} title={t("client.no_parcels")} /></Card> : (
          <div className="grid gap-4 lg:grid-cols-2">
            {rows.map((p: any) => (
              <Card key={p.id} title={<span className="flex items-center gap-2">{p.code} <StatusBadge status={p.status} /></span>}>
                <p className="text-sm text-stone-600">{p.description}</p>
                {p.status === "ready" && p.storage_free_until && <Notice>{t("tracking.ready_until", { date: date(p.storage_free_until, i18n.language) })}</Notice>}
                <ol className="mt-3 space-y-2 border-l-2 border-brand-100 pl-4 text-sm">
                  {[...p.events].reverse().map((e: any) => (
                    <li key={e.id}><span className="font-semibold text-deep">{t(`status.${e.status}`)}</span> <span className="text-xs text-stone-500">— {dateTime(e.created_at, i18n.language)}{e.location ? ` · ${e.location}` : ""}</span></li>
                  ))}
                </ol>
              </Card>
            ))}
          </div>
        )}
      </Wrap>
    </>
  );
}

/* ------------------------------------------------------------------ reservations */
function Reservations() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const load = useLoad(() => api.get<any[]>("/api/client/reservations"));
  return (
    <>
      <PageHeader title={t("client.nav.reservations")} subtitle={t("client.reservations_sub")} actions={<Link to="/boutique"><Button variant="outline">{t("nav.shop")}</Button></Link>} />
      <Card padded={false}>
        <Wrap load={load}>
          {(rows) => <DataTable rows={rows} empty={<Empty title={t("client.no_reservations")} />} columns={[
            { key: "number", header: t("fields.number") },
            { key: "product_name", header: t("fields.product") },
            { key: "quantity", header: t("fields.quantity"), align: "right" },
            { key: "price_cents", header: t("fields.price"), align: "right", render: (r: any) => money(r.price_cents * r.quantity) },
            { key: "status", header: t("fields.status"), render: (r: any) => <StatusBadge status={r.status} /> },
            { key: "expires_at", header: t("fields.expires_at"), render: (r: any) => dateTime(r.expires_at, i18n.language) },
            { key: "a", header: "", render: (r: any) => ["pending", "confirmed"].includes(r.status) && (
              <ConfirmButton message={t("client.cancel_reservation_confirm")} onConfirm={async () => {
                try { await api.post(`/api/client/reservations/${r.id}/cancel`); toast.success(t("common.saved")); load.reload(); } catch (e) { toast.error(e); }
              }}>{t("common.cancel")}</ConfirmButton>
            ) },
          ]} />}
        </Wrap>
      </Card>
    </>
  );
}

/* ------------------------------------------------------------------ documents */
function Documents() {
  const { t, i18n } = useTranslation();
  const load = useLoad(() => api.get<any[]>("/api/client/documents"));
  return (
    <>
      <PageHeader title={t("client.nav.documents")} subtitle={t("client.documents_sub")} />
      <Card padded={false}>
        <Wrap load={load}>
          {(rows) => <DataTable rows={rows} empty={<Empty title={t("client.no_documents")} />} columns={[
            { key: "title", header: t("fields.title") },
            { key: "kind", header: t("fields.type"), render: (r: any) => t(`documents.kind_${r.kind}`, { defaultValue: r.kind }) },
            { key: "created_at", header: t("fields.date"), render: (r: any) => dateTime(r.created_at, i18n.language) },
            { key: "d", header: "", render: (r: any) => <a href={apiHref(`/api/client/documents/${r.id}/download`)} target="_blank" rel="noopener"><Button size="sm" variant="outline" icon={<Download className="h-4 w-4" />}>PDF</Button></a> },
          ]} />}
        </Wrap>
      </Card>
    </>
  );
}

/* ------------------------------------------------------------------ claims */
function Claims() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const load = useLoad(() => api.get<any[]>("/api/client/claims"));
  const orders = useLoad(() => api.get<any[]>("/api/client/orders"));
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<any>(null);
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({ subject: "", description: "", category: "other", order_id: "" });
  const [busy, setBusy] = useState(false);
  return (
    <>
      <PageHeader title={t("client.nav.claims")} subtitle={t("client.claims_sub")} actions={<Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>{t("client.new_claim")}</Button>} />
      <Card padded={false}>
        <Wrap load={load}>
          {(rows) => <DataTable rows={rows} onRowClick={setSel} empty={<Empty icon={<MessageSquareWarning className="h-6 w-6" />} title={t("client.no_claims")} />} columns={[
            { key: "number", header: t("fields.number") },
            { key: "subject", header: t("fields.subject") },
            { key: "category", header: t("fields.category"), render: (r: any) => t(`claim_category.${r.category}`) },
            { key: "status", header: t("fields.status"), render: (r: any) => <StatusBadge status={r.status} /> },
            { key: "created_at", header: t("fields.date"), render: (r: any) => date(r.created_at, i18n.language) },
          ]} />}
        </Wrap>
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title={t("client.new_claim")} footer={<Button form="claim" type="submit" loading={busy}>{t("common.send")}</Button>}>
        <form id="claim" className="grid gap-4" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await api.post("/api/client/claims", { ...form, order_id: form.order_id ? Number(form.order_id) : null });
            toast.success(t("client.claim_sent"));
            setOpen(false);
            setForm({ subject: "", description: "", category: "other", order_id: "" });
            load.reload();
          } catch (err) { toast.error(err); } finally { setBusy(false); }
        }}>
          <Field label={t("fields.category")}>
            <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {["damaged", "missing", "delay", "billing", "service", "other"].map((c) => <option key={c} value={c}>{t(`claim_category.${c}`)}</option>)}
            </Select>
          </Field>
          <Field label={t("fields.order")}>
            <Select value={form.order_id} onChange={(e) => setForm({ ...form, order_id: e.target.value })}>
              <option value="">—</option>
              {(orders.data ?? []).map((o: any) => <option key={o.id} value={o.id}>{o.number} — {o.title}</option>)}
            </Select>
          </Field>
          <Field label={t("fields.subject")} required><Input required minLength={3} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></Field>
          <Field label={t("fields.description")} required><Textarea required minLength={3} rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        </form>
      </Modal>
      <Modal open={!!sel} onClose={() => setSel(null)} title={`${sel?.number ?? ""} — ${sel?.subject ?? ""}`} size="lg">
        {sel && (
          <div className="space-y-4">
            <div className="flex items-center gap-2"><StatusBadge status={sel.status} /><span className="text-xs text-stone-500">{t("claims.due", { date: dateTime(sel.due_response_at, i18n.language) })}</span></div>
            {sel.resolution && <Notice>{sel.resolution}</Notice>}
            <div className="space-y-3">
              {sel.messages.map((m: any) => (
                <div key={m.id} className={m.is_staff ? "mr-8 rounded-xl bg-brand-50 p-3" : "ml-8 rounded-xl bg-stone-100 p-3"}>
                  <p className="text-xs font-semibold text-stone-500">{m.author_name} · {dateTime(m.created_at, i18n.language)}</p>
                  <p className="mt-1 whitespace-pre-line text-sm">{m.body}</p>
                </div>
              ))}
            </div>
            {!["resolved", "rejected"].includes(sel.status) && (
              <form className="flex gap-2" onSubmit={async (e) => {
                e.preventDefault();
                if (!msg.trim()) return;
                try { setSel(await api.post(`/api/client/claims/${sel.id}/messages`, { body: msg })); setMsg(""); load.reload(); } catch (err) { toast.error(err); }
              }}>
                <Input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={t("claims.reply_placeholder")} />
                <Button type="submit">{t("common.send")}</Button>
              </form>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}

/* ------------------------------------------------------------------ profile */
function Profile() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { refresh } = useSession();
  const load = useLoad(() => api.get<any>("/api/client/profile"));
  const [pwd, setPwd] = useState({ current_password: "", new_password: "" });
  return (
    <>
      <PageHeader title={t("client.nav.profile")} />
      <Wrap load={load}>
        {(p: any) => (
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title={t("client.profile_info")}>
              <form className="grid gap-4" onSubmit={async (e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                const body = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v) || null]));
                try {
                  await api.put("/api/client/profile", body);
                  if (body.language) i18n.changeLanguage(String(body.language));
                  toast.success(t("common.saved"));
                  refresh();
                  load.reload();
                } catch (err) { toast.error(err); }
              }}>
                <DefinitionList items={[[t("fields.code"), p.code], [t("fields.client_type"), t(`client_type.${p.client_type}`)], [t("fields.email"), p.email]]} />
                <Field label={t("fields.full_name")}><Input name="full_name" defaultValue={p.full_name} required minLength={2} /></Field>
                {p.client_type !== "individual" && <Field label={t("fields.company_name")}><Input name="company_name" defaultValue={p.company_name ?? ""} /></Field>}
                <div className="grid grid-cols-2 gap-4">
                  <Field label={t("fields.phone")}><Input name="phone" defaultValue={p.phone ?? ""} /></Field>
                  <Field label={t("fields.whatsapp")}><Input name="whatsapp" defaultValue={p.whatsapp ?? ""} /></Field>
                </div>
                <Field label={t("fields.address")}><Input name="address" defaultValue={p.address ?? ""} /></Field>
                <Field label={t("fields.city")}><Input name="city" defaultValue={p.city ?? ""} /></Field>
                <Field label={t("common.language")}>
                  <Select name="language" defaultValue={p.preferred_language}>
                    <option value="fr">Français</option><option value="ht">Kreyòl ayisyen</option><option value="en">English</option>
                  </Select>
                </Field>
                <Button type="submit">{t("common.save")}</Button>
              </form>
            </Card>
            <Card title={t("auth.change_password")}>
              <form className="grid gap-4" onSubmit={async (e) => {
                e.preventDefault();
                try { await api.post("/api/auth/password", pwd); toast.success(t("auth.password_changed")); setPwd({ current_password: "", new_password: "" }); } catch (err) { toast.error(err); }
              }}>
                <Field label={t("auth.current_password")}><Input type="password" autoComplete="current-password" required value={pwd.current_password} onChange={(e) => setPwd({ ...pwd, current_password: e.target.value })} /></Field>
                <Field label={t("auth.new_password")} hint={t("auth.password_rules")}><Input type="password" autoComplete="new-password" required minLength={8} value={pwd.new_password} onChange={(e) => setPwd({ ...pwd, new_password: e.target.value })} /></Field>
                <Button type="submit">{t("common.save")}</Button>
              </form>
            </Card>
          </div>
        )}
      </Wrap>
    </>
  );
}

export default function ClientPages() {
  return (
    <Routes>
      <Route index element={<Dashboard />} />
      <Route path="demandes" element={<Requests />} />
      <Route path="devis" element={<Quotes />} />
      <Route path="commandes" element={<Orders />} />
      <Route path="paiements" element={<Payments />} />
      <Route path="colis" element={<Parcels />} />
      <Route path="reservations" element={<Reservations />} />
      <Route path="documents" element={<Documents />} />
      <Route path="reclamations" element={<Claims />} />
      <Route path="profil" element={<Profile />} />
    </Routes>
  );
}
