/** Orders: list and detail (payments, purchase, status flow, parcels, invoice). */
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, FileDown, PackagePlus, ShoppingCart, Wallet } from "lucide-react";
import { api, generateAndOpen } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { date, dateTime, money } from "@/lib/format";
import {
  Button, Card, ConfirmButton, DataTable, DefinitionList, DemoBadge, ErrorBox, Field, Input, Loading, Modal, MoneyInput,
  Notice, PageHeader, Select, StatusBadge, Textarea, useLoad,
} from "@/components/ui";
import { QuoteBreakdown } from "../client/ClientPages";
import { ListPage, useOptions } from "./common";
import { ParcelModal, PaymentModal } from "./forms";

export const ORDER_FLOW = ["pending_payment", "paid", "purchased", "shipped", "in_transit", "arrived", "ready", "delivered", "closed"];
const NEXT: Record<string, string[]> = {
  purchased: ["shipped"], shipped: ["in_transit"], in_transit: ["arrived"], arrived: ["ready"], ready: ["delivered"], delivered: ["closed"],
};

function OrderList() {
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  return (
    <ListPage title={t("admin.nav.orders")} subtitle={t("admin.orders.subtitle")} endpoint="/api/admin/orders" exportEntity="orders"
      statuses={[...ORDER_FLOW, "cancelled"]} onRowClick={(r: any) => nav(`/admin/commandes/${r.id}`)}
      columns={[
        { key: "number", header: t("fields.number"), render: (r: any) => <span className="font-semibold">{r.number}<DemoBadge show={r.is_demo} /></span> },
        { key: "created_at", header: t("fields.date"), render: (r: any) => date(r.created_at, i18n.language) },
        { key: "client_name", header: t("fields.client") },
        { key: "title", header: t("fields.title"), className: "max-w-xs truncate" },
        { key: "total_cents", header: t("fields.total"), align: "right", render: (r: any) => <span className="tabular-nums">{money(r.total_cents)}</span> },
        { key: "paid_cents", header: t("fields.paid"), align: "right", render: (r: any) => <span className={r.paid_cents >= r.total_cents ? "tabular-nums text-emerald-700" : "tabular-nums text-amber-700"}>{money(r.paid_cents)}</span> },
        { key: "status", header: t("fields.status"), render: (r: any) => <StatusBadge status={r.status} /> },
      ]} />
  );
}

function OrderDetail({ id }: { id: number }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { can } = useSession();
  const nav = useNavigate();
  const load = useLoad(() => api.get(`/api/admin/orders/${id}`), [id]);
  const [payOpen, setPayOpen] = useState(false);
  const [parcelOpen, setParcelOpen] = useState(false);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const suppliers = useOptions("/api/admin/suppliers");
  const forwarders = useOptions("/api/admin/forwarders");
  const o: any = load.data;
  if (load.error) return <ErrorBox message={t("errors.load")} onRetry={load.reload} />;
  if (!o) return <Loading />;
  const writable = can("orders.write");
  const due = o.total_cents - o.paid_cents;
  const setStatus = async (status: string) => {
    try { await api.post(`/api/admin/orders/${id}/status`, { status }); toast.success(t("common.saved")); load.reload(); } catch (e) { toast.error(e); }
  };
  const update = async (patch: Record<string, unknown>) => {
    try { await api.put(`/api/admin/orders/${id}`, patch); toast.success(t("common.saved")); load.reload(); } catch (e) { toast.error(e); }
  };
  const payAct = async (pid: number, action: "confirm" | "reject") => {
    try { await api.post(`/api/admin/payments/${pid}/${action}`, action === "reject" ? { reason: null } : undefined); toast.success(t("common.saved")); load.reload(); } catch (e) { toast.error(e); }
  };
  const stepIndex = ORDER_FLOW.indexOf(o.status);

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">{o.number} <StatusBadge status={o.status} /><DemoBadge show={o.is_demo} /></span>}
        subtitle={`${o.client_code} — ${o.client_name} · ${o.title}`}
        actions={<>
          <Link to="/admin/commandes"><Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />}>{t("common.back")}</Button></Link>
          <Button variant="outline" icon={<FileDown className="h-4 w-4" />} onClick={() => generateAndOpen(`/api/admin/orders/${id}/invoice`, "/api/admin/documents").catch(toast.error)}>{t("documents.invoice")}</Button>
          {can("payments.write") && due > 0 && o.status !== "cancelled" && <Button icon={<Wallet className="h-4 w-4" />} onClick={() => setPayOpen(true)}>{t("admin.payments.record")}</Button>}
        </>} />

      {/* progress */}
      <Card className="mb-5">
        <ol className="flex flex-wrap gap-2 text-xs">
          {ORDER_FLOW.map((s, i) => (
            <li key={s} className={`rounded-full px-3 py-1 font-semibold ${o.status === "cancelled" ? "bg-stone-100 text-stone-400 dark:bg-stone-800" : i <= stepIndex ? "bg-brand text-white" : "bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400"}`}>
              {i + 1}. {t(`status.${s}`)}
            </li>
          ))}
        </ol>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          {o.status === "pending_payment" && <Notice tone="warn">{t("admin.orders.payment_rule")}</Notice>}

          <Card title={t("admin.orders.actions")}>
            <div className="flex flex-wrap gap-2">
              {writable && o.status === "paid" && <Button icon={<ShoppingCart className="h-4 w-4" />} onClick={() => setPurchaseOpen(true)}>{t("admin.orders.mark_purchased")}</Button>}
              {writable && (NEXT[o.status] ?? []).map((s) => (
                <ConfirmButton key={s} variant="primary" size="md" message={t("admin.orders.status_confirm", { status: t(`status.${s}`) })} onConfirm={() => setStatus(s)}>
                  {t("admin.orders.move_to", { status: t(`status.${s}`) })}
                </ConfirmButton>
              ))}
              {can("parcels.write") && !["pending_payment", "paid", "cancelled", "closed"].includes(o.status) && (
                <Button variant="secondary" icon={<PackagePlus className="h-4 w-4" />} onClick={() => setParcelOpen(true)}>{t("admin.parcels.new")}</Button>
              )}
              {writable && !["delivered", "closed", "cancelled"].includes(o.status) && (
                <ConfirmButton variant="danger" size="md" message={t("admin.orders.cancel_confirm")} onConfirm={() => setStatus("cancelled")}>{t("admin.orders.cancel")}</ConfirmButton>
              )}
              {!writable && <p className="text-sm text-stone-500">{t("admin.orders.read_only")}</p>}
            </div>
            {o.status === "cancelled" && o.fund_balance_cents > 0 && <div className="mt-3"><Notice tone="warn">{t("admin.orders.refund_needed", { amount: money(o.fund_balance_cents) })}</Notice></div>}
          </Card>

          <Card title={t("admin.orders.payments")} padded={false}>
            <DataTable rows={o.payments} empty={<p className="p-4 text-sm text-stone-500">{t("admin.orders.no_payments")}</p>} columns={[
              { key: "number", header: t("fields.number"), render: (p: any) => <span className="font-semibold">{p.number}{p.is_simulated && <span className="ml-2 rounded bg-amber-100 px-1.5 text-[10px] font-bold text-amber-800">{t("admin.payments.simulated_badge")}</span>}</span> },
              { key: "created_at", header: t("fields.date"), render: (p: any) => dateTime(p.created_at, i18n.language) },
              { key: "method", header: t("fields.method"), render: (p: any) => t(`payment_method.${p.method}`) },
              { key: "amount_cents", header: t("fields.amount"), align: "right", render: (p: any) => money(p.amount_cents) },
              { key: "status", header: t("fields.status"), render: (p: any) => <StatusBadge status={p.status} /> },
              { key: "actions", header: "", align: "right", render: (p: any) => (
                <div className="flex justify-end gap-1">
                  {p.status === "pending" && can("payments.write") && <>
                    <ConfirmButton size="sm" variant="primary" message={t("admin.payments.confirm_msg", { amount: money(p.amount_cents) })} onConfirm={() => payAct(p.id, "confirm")}>{t("common.confirm")}</ConfirmButton>
                    <ConfirmButton size="sm" variant="outline" message={t("admin.payments.reject_msg")} onConfirm={() => payAct(p.id, "reject")}>{t("common.reject")}</ConfirmButton>
                  </>}
                  {p.status === "confirmed" && <Button size="sm" variant="ghost" icon={<FileDown className="h-4 w-4" />} onClick={() => generateAndOpen(`/api/admin/payments/${p.id}/receipt`, "/api/admin/documents").catch(toast.error)}>{t("documents.kind_receipt")}</Button>}
                </div>
              ) },
            ]} />
          </Card>

          <Card title={t("admin.nav.parcels")} padded={false}>
            <DataTable rows={o.parcels} onRowClick={(p: any) => nav(`/admin/colis/${p.id}`)} empty={<p className="p-4 text-sm text-stone-500">{t("admin.orders.no_parcels")}</p>} columns={[
              { key: "code", header: t("fields.code"), render: (p: any) => <span className="font-semibold">{p.code}</span> },
              { key: "description", header: t("fields.description") },
              { key: "carrier_tracking", header: t("fields.carrier_tracking") },
              { key: "status", header: t("fields.status"), render: (p: any) => <StatusBadge status={p.status} /> },
            ]} />
          </Card>

          <Card title={t("admin.orders.logistics")}>
            <fieldset disabled={!writable} className="grid gap-4 sm:grid-cols-2">
              <Field label={t("fields.supplier")}>
                <Select value={o.supplier_id ?? ""} onChange={(e) => update({ supplier_id: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">—</option>{suppliers.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </Select>
              </Field>
              <Field label={t("fields.forwarder")}>
                <Select value={o.forwarder_id ?? ""} onChange={(e) => update({ forwarder_id: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">—</option>{forwarders.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </Select>
              </Field>
              <Field label={t("fields.delivery_mode")}>
                <Select value={o.delivery_mode} onChange={(e) => update({ delivery_mode: e.target.value })}>
                  <option value="pickup">{t("delivery_mode.pickup")}</option><option value="home">{t("delivery_mode.home")}</option>
                </Select>
              </Field>
              <BlurField label={t("fields.delivery_address")} value={o.delivery_address} onSave={(v) => update({ delivery_address: v })} />
              <BlurField label={t("fields.notes")} value={o.notes} multiline onSave={(v) => update({ notes: v })} />
            </fieldset>
          </Card>
        </div>

        <div className="space-y-5">
          <Card title={t("admin.orders.amounts")}>
            <DefinitionList items={[
              [t("fields.total"), <strong className="tabular-nums">{money(o.total_cents)}</strong>],
              [t("fields.paid"), <span className="tabular-nums text-emerald-700">{money(o.paid_cents)}</span>],
              [t("admin.orders.balance_due"), <span className={`tabular-nums font-semibold ${due > 0 ? "text-amber-700" : "text-emerald-700"}`}>{money(due)}</span>],
              [t("admin.orders.client_funds"), money(o.client_funds_cents)],
              [t("admin.orders.service"), money(o.service_cents)],
              [t("admin.orders.fund_balance"), <span className="tabular-nums">{money(o.fund_balance_cents)}</span>],
              [t("fields.supplier_order_ref"), o.supplier_order_ref ?? "—"],
              [t("fields.purchase_amount"), o.purchase_amount_cents != null ? money(o.purchase_amount_cents) : "—"],
              [t("fields.purchased_at"), o.purchased_at ? dateTime(o.purchased_at, i18n.language) : "—"],
            ]} />
          </Card>
          {o.quote && (
            <Card title={<Link className="hover:underline" to={`/admin/devis/${o.quote.id}`}>{t("admin.orders.quote", { number: o.quote.number })}</Link>}>
              <QuoteBreakdown q={o.quote} />
            </Card>
          )}
        </div>
      </div>

      <PaymentModal open={payOpen} onClose={() => setPayOpen(false)} order={o} onDone={load.reload} />
      <ParcelModal open={parcelOpen} onClose={() => setParcelOpen(false)} order={o} onDone={load.reload} />
      <PurchaseModal open={purchaseOpen} onClose={() => setPurchaseOpen(false)} order={o} suppliers={suppliers} onDone={load.reload} />
    </>
  );
}

function BlurField({ label, value, onSave, multiline }: { label: string; value: string | null; onSave: (v: string | null) => void; multiline?: boolean }) {
  const [v, setV] = useState(value ?? "");
  const commit = () => { if (v !== (value ?? "")) onSave(v.trim() || null); };
  return (
    <Field label={label} className={multiline ? "sm:col-span-2" : undefined}>
      {multiline ? <Textarea rows={2} value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} /> : <Input value={v} onChange={(e) => setV(e.target.value)} onBlur={commit} />}
    </Field>
  );
}

function PurchaseModal({ open, onClose, order, suppliers, onDone }: { open: boolean; onClose: () => void; order: any; suppliers: { value: number; label: string }[]; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [ref, setRef] = useState("");
  const [amount, setAmount] = useState<number | null>(order.client_funds_cents);
  const [supplier, setSupplier] = useState<number | null>(order.supplier_id);
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title={t("admin.orders.mark_purchased")}
      footer={<><Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" form="purchase-form" loading={busy}>{t("common.save")}</Button></>}>
      <form id="purchase-form" className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await api.post(`/api/admin/orders/${order.id}/purchase`, { supplier_order_ref: ref.trim(), purchase_amount_cents: amount ?? 0, supplier_id: supplier });
          toast.success(t("common.saved"));
          onDone();
          onClose();
        } catch (err) { toast.error(err); } finally { setBusy(false); }
      }}>
        <Notice>{t("admin.orders.purchase_hint", { funds: money(order.fund_balance_cents) })}</Notice>
        <Field label={t("fields.supplier")}>
          <Select value={supplier ?? ""} onChange={(e) => setSupplier(e.target.value ? Number(e.target.value) : null)}>
            <option value="">—</option>{suppliers.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
        </Field>
        <Field label={t("fields.supplier_order_ref")} required><Input required minLength={2} value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
        <Field label={t("fields.purchase_amount")} required hint={t("admin.orders.purchase_amount_hint")}><MoneyInput value={amount} onChange={setAmount} /></Field>
      </form>
    </Modal>
  );
}

export default function Orders() {
  const { pathname } = useLocation();
  const m = pathname.match(/^\/admin\/commandes\/(\d+)/);
  return m ? <OrderDetail id={Number(m[1])} /> : <OrderList />;
}
