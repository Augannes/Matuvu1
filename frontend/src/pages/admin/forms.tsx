/** Business forms shared by several back-office pages (payments, parcels, deliveries). */
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api, apiHref } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { money } from "@/lib/format";
import { Button, Checkbox, Field, Input, Modal, MoneyInput, Notice, Select, Textarea } from "@/components/ui";
import { ClientPicker, useOptions } from "./common";

export const PAY_METHODS = ["cash", "moncash", "natcash", "card", "transfer", "cheque"];

export function parseLbInput(s: string): number | null {
  if (!s.trim()) return null;
  const n = Number(s.replace(",", ".").trim());
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

/** Upload a file through the staff upload endpoint; returns the upload id. */
export function FileField({ label, purpose, value, onChange, accept }: {
  label: string; purpose: string; value: number | null; onChange: (id: number | null) => void; accept?: string;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <Field label={label}>
      <div className="flex items-center gap-3">
        <Input type="file" accept={accept ?? "image/png,image/jpeg,image/webp,application/pdf"} disabled={busy} onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setBusy(true);
          try {
            const r = await api.upload(`/api/admin/uploads?purpose=${purpose}`, f);
            onChange(r.id);
          } catch (err) { toast.error(err); onChange(null); } finally { setBusy(false); }
        }} />
        {value && <a className="shrink-0 text-xs font-semibold text-brand underline" href={apiHref(`/api/admin/files/${value}`)} target="_blank" rel="noreferrer">{t("common.open")}</a>}
      </div>
    </Field>
  );
}

export function PaymentModal({ open, onClose, onDone, clientId, order }: {
  open: boolean; onClose: () => void; onDone: () => void; clientId?: number | null; order?: any;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const { meta } = useSession();
  const demoMode = meta?.integrations?.mode === "demo";
  const [v, setV] = useState<any>({});
  const [busy, setBusy] = useState(false);
  const [orders, setOrders] = useState<any[]>([]);
  useEffect(() => {
    if (open) setV({ client_id: clientId ?? order?.client_id ?? null, order_id: order?.id ?? null, amount_cents: order ? order.total_cents - order.paid_cents : 0, method: "cash", reference: "", notes: "", simulated: false, proof_id: null });
  }, [open, clientId, order]);
  useEffect(() => {
    if (!open || order || !v.client_id) { setOrders([]); return; }
    api.get(`/api/admin/orders?client_id=${v.client_id}&page_size=100`).then((p) => setOrders(p.items.filter((o: any) => o.paid_cents < o.total_cents && o.status !== "cancelled"))).catch(() => setOrders([]));
  }, [open, order, v.client_id]);
  return (
    <Modal open={open} onClose={onClose} title={t("admin.payments.record")} size="lg"
      footer={<>
        <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
        <Button type="submit" form="pay-form" loading={busy}>{t("common.save")}</Button>
      </>}>
      <form id="pay-form" className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await api.post("/api/admin/payments", { ...v, reference: v.reference?.trim() || null, notes: v.notes?.trim() || null });
          toast.success(t("admin.payments.recorded"));
          onDone();
          onClose();
        } catch (err) { toast.error(err); } finally { setBusy(false); }
      }}>
        {!order && (
          <Field label={t("fields.client")} required className="sm:col-span-2">
            <ClientPicker value={v.client_id} required onChange={(id) => setV({ ...v, client_id: id, order_id: null })} />
          </Field>
        )}
        {!order ? (
          <Field label={t("fields.order")} className="sm:col-span-2" hint={t("admin.payments.order_hint")}>
            <Select value={v.order_id ?? ""} onChange={(e) => {
              const o = orders.find((x) => x.id === Number(e.target.value));
              setV({ ...v, order_id: o ? o.id : null, amount_cents: o ? o.total_cents - o.paid_cents : v.amount_cents });
            }}>
              <option value="">—</option>
              {orders.map((o) => <option key={o.id} value={o.id}>{o.number} — {o.title} ({t("admin.orders.balance_due")}: {money(o.total_cents - o.paid_cents)})</option>)}
            </Select>
          </Field>
        ) : (
          <div className="sm:col-span-2"><Notice>{t("admin.payments.for_order", { number: order.number, due: money(order.total_cents - order.paid_cents) })}</Notice></div>
        )}
        <Field label={t("fields.amount")} required><MoneyInput value={v.amount_cents} onChange={(c) => setV({ ...v, amount_cents: c ?? 0 })} /></Field>
        <Field label={t("fields.method")} required>
          <Select value={v.method} onChange={(e) => setV({ ...v, method: e.target.value })}>
            {PAY_METHODS.map((m) => <option key={m} value={m}>{t(`payment_method.${m}`)}</option>)}
          </Select>
        </Field>
        <Field label={t("fields.reference")}><Input value={v.reference ?? ""} onChange={(e) => setV({ ...v, reference: e.target.value })} /></Field>
        <FileField label={t("fields.proof")} purpose="payment_proof" value={v.proof_id} onChange={(id) => setV({ ...v, proof_id: id })} />
        <Field label={t("fields.notes")} className="sm:col-span-2"><Textarea rows={2} value={v.notes ?? ""} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
        {demoMode && (
          <div className="sm:col-span-2">
            <Checkbox label={t("admin.payments.simulated")} checked={!!v.simulated} onChange={(c) => setV({ ...v, simulated: c })} />
          </div>
        )}
        <p className="text-xs text-stone-500 sm:col-span-2">{t("admin.payments.pending_hint")}</p>
      </form>
    </Modal>
  );
}

export function ParcelModal({ open, onClose, onDone, order }: { open: boolean; onClose: () => void; onDone: (p: any) => void; order?: any }) {
  const { t } = useTranslation();
  const toast = useToast();
  const forwarders = useOptions("/api/admin/forwarders");
  const [v, setV] = useState<any>({});
  const [w, setW] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) { setV({ client_id: order?.client_id ?? null, order_id: order?.id ?? null, forwarder_id: order?.forwarder_id ?? null, carrier_tracking: "", description: order?.title ?? "", notes: "" }); setW(""); }
  }, [open, order]);
  return (
    <Modal open={open} onClose={onClose} title={t("admin.parcels.new")} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" form="parcel-form" loading={busy}>{t("common.save")}</Button></>}>
      <form id="parcel-form" className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          const p = await api.post("/api/admin/parcels", { ...v, carrier_tracking: v.carrier_tracking.trim() || null, notes: v.notes.trim() || null, declared_weight_lb_x100: parseLbInput(w) });
          toast.success(t("common.saved"));
          onDone(p);
          onClose();
        } catch (err) { toast.error(err); } finally { setBusy(false); }
      }}>
        {!order && <Field label={t("fields.client")} required className="sm:col-span-2"><ClientPicker value={v.client_id} required onChange={(id) => setV({ ...v, client_id: id })} /></Field>}
        <Field label={t("fields.description")} required className="sm:col-span-2"><Input required value={v.description ?? ""} onChange={(e) => setV({ ...v, description: e.target.value })} /></Field>
        <Field label={t("fields.forwarder")}>
          <Select value={v.forwarder_id ?? ""} onChange={(e) => setV({ ...v, forwarder_id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">—</option>{forwarders.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </Select>
        </Field>
        <Field label={t("fields.carrier_tracking")}><Input value={v.carrier_tracking ?? ""} onChange={(e) => setV({ ...v, carrier_tracking: e.target.value })} /></Field>
        <Field label={t("fields.declared_weight_lb")}><Input inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} placeholder="0,0" /></Field>
        <Field label={t("fields.notes")} className="sm:col-span-2"><Textarea rows={2} value={v.notes ?? ""} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
      </form>
    </Modal>
  );
}

export function DeliveryModal({ open, onClose, onDone, parcel }: { open: boolean; onClose: () => void; onDone: () => void; parcel?: any }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { meta } = useSession();
  const [v, setV] = useState<any>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setV({ client_id: parcel?.client_id ?? null, parcel_id: parcel?.id ?? null, mode: "home", address: "", courier: "", scheduled_at: "", fee_cents: meta?.pricing?.home_delivery_cents ?? 50000, notes: "" });
  }, [open, parcel, meta]);
  return (
    <Modal open={open} onClose={onClose} title={t("admin.deliveries.new")} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" form="delivery-form" loading={busy}>{t("common.save")}</Button></>}>
      <form id="delivery-form" className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await api.post("/api/admin/deliveries", {
            ...v, address: v.address.trim() || null, courier: v.courier.trim() || null, notes: v.notes.trim() || null,
            scheduled_at: v.scheduled_at ? new Date(v.scheduled_at).toISOString() : null, fee_cents: v.mode === "home" ? v.fee_cents : 0,
          });
          toast.success(t("common.saved"));
          onDone();
          onClose();
        } catch (err) { toast.error(err); } finally { setBusy(false); }
      }}>
        {!parcel && <Field label={t("fields.client")} required className="sm:col-span-2"><ClientPicker value={v.client_id} required onChange={(id) => setV({ ...v, client_id: id })} /></Field>}
        <Field label={t("fields.delivery_mode")} required>
          <Select value={v.mode} onChange={(e) => setV({ ...v, mode: e.target.value })}>
            <option value="home">{t("delivery_mode.home")}</option><option value="pickup">{t("delivery_mode.pickup")}</option>
          </Select>
        </Field>
        <Field label={t("fields.scheduled_at")}><Input type="datetime-local" value={v.scheduled_at ?? ""} onChange={(e) => setV({ ...v, scheduled_at: e.target.value })} /></Field>
        {v.mode === "home" && <>
          <Field label={t("fields.address")} className="sm:col-span-2" hint={t("admin.deliveries.address_hint")}><Input value={v.address ?? ""} onChange={(e) => setV({ ...v, address: e.target.value })} /></Field>
          <Field label={t("fields.courier")}><Input value={v.courier ?? ""} onChange={(e) => setV({ ...v, courier: e.target.value })} /></Field>
          <Field label={t("fields.fee")}><MoneyInput value={v.fee_cents} onChange={(c) => setV({ ...v, fee_cents: c ?? 0 })} /></Field>
        </>}
        <Field label={t("fields.notes")} className="sm:col-span-2"><Textarea rows={2} value={v.notes ?? ""} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
      </form>
    </Modal>
  );
}
