/** Logistics: parcels (tracking flow, reception, labels), deliveries and claims. */
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, CheckCircle2, FileDown, PackageOpen, Plus, Send, Tag, Truck } from "lucide-react";
import { api, apiHref, generateAndOpen } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { dateTime, money, weight } from "@/lib/format";
import {
  Button, Card, Checkbox, DefinitionList, DemoBadge, ErrorBox, Field, Input, Loading, Modal, Notice, PageHeader, Select,
  StatusBadge, Textarea, cx, useLoad,
} from "@/components/ui";
import { ClientPicker, ListPage } from "./common";
import { DeliveryModal, FileField, ParcelModal, parseLbInput } from "./forms";

const PARCEL_FLOW = ["expected", "at_forwarder", "in_transit", "customs", "arrived", "ready", "delivered"];
const PARCEL_NEXT: Record<string, string[]> = {
  expected: ["at_forwarder", "in_transit"], at_forwarder: ["in_transit"], in_transit: ["customs", "arrived"], customs: ["arrived"],
  arrived: ["ready"], ready: ["delivered"],
};

/* ------------------------------------------------------------------ parcels */
function ParcelList() {
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const { can } = useSession();
  const [open, setOpen] = useState(false);
  return (
    <>
      <ListPage title={t("admin.nav.parcels")} subtitle={t("admin.parcels.subtitle")} endpoint="/api/admin/parcels" exportEntity="parcels" statuses={PARCEL_FLOW}
        onRowClick={(r: any) => nav(`/admin/colis/${r.id}`)}
        actions={can("parcels.write") && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>{t("admin.parcels.new")}</Button>}
        columns={[
          { key: "code", header: t("fields.code"), render: (r: any) => <span className="font-semibold">{r.code}<DemoBadge show={r.is_demo} /></span> },
          { key: "client_name", header: t("fields.client") },
          { key: "description", header: t("fields.description"), className: "max-w-xs truncate" },
          { key: "carrier_tracking", header: t("fields.carrier_tracking") },
          { key: "shelf", header: t("fields.shelf") },
          { key: "updated_at", header: t("fields.updated_at"), render: (r: any) => dateTime(r.updated_at, i18n.language) },
          { key: "status", header: t("fields.status"), render: (r: any) => <StatusBadge status={r.status} /> },
        ]} />
      <ParcelModal open={open} onClose={() => setOpen(false)} onDone={(p) => nav(`/admin/colis/${p.id}`)} />
    </>
  );
}

function ParcelDetail({ id }: { id: number }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { can } = useSession();
  const load = useLoad(() => api.get(`/api/admin/parcels/${id}`), [id]);
  const [statusTarget, setStatusTarget] = useState<string | null>(null);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [deliveryOpen, setDeliveryOpen] = useState(false);
  const p: any = load.data;
  if (load.error) return <ErrorBox message={t("errors.load")} onRetry={load.reload} />;
  if (!p) return <Loading />;
  const writable = can("parcels.write");
  const step = PARCEL_FLOW.indexOf(p.status);
  return (
    <>
      <PageHeader title={<span className="flex flex-wrap items-center gap-3">{p.code} <StatusBadge status={p.status} /><DemoBadge show={p.is_demo} /></span>}
        subtitle={`${p.client_code} — ${p.client_name} · ${p.description}`}
        actions={<>
          <Link to="/admin/colis"><Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />}>{t("common.back")}</Button></Link>
          <Button variant="outline" icon={<Tag className="h-4 w-4" />} onClick={() => generateAndOpen(`/api/admin/parcels/${id}/label`, "/api/admin/documents").catch(toast.error)}>{t("admin.parcels.label")}</Button>
          {p.order_id && <Link to={`/admin/commandes/${p.order_id}`}><Button variant="secondary">{t("admin.parcels.see_order")}</Button></Link>}
        </>} />

      <Card className="mb-5">
        <ol className="flex flex-wrap gap-2 text-xs">
          {PARCEL_FLOW.map((s, i) => (
            <li key={s} className={cx("rounded-full px-3 py-1 font-semibold", i <= step ? "bg-brand text-white" : "bg-stone-100 text-stone-500 dark:bg-stone-800 dark:text-stone-400")}>{i + 1}. {t(`status.${s}`)}</li>
          ))}
        </ol>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          {writable && (
            <Card title={t("admin.orders.actions")}>
              <div className="flex flex-wrap gap-2">
                {(PARCEL_NEXT[p.status] ?? []).map((s) => s === "arrived"
                  ? <Button key={s} icon={<PackageOpen className="h-4 w-4" />} onClick={() => setReceiveOpen(true)}>{t("admin.parcels.receive")}</Button>
                  : <Button key={s} variant={s === "delivered" ? "outline" : "primary"} onClick={() => setStatusTarget(s)}>{t("admin.orders.move_to", { status: t(`status.${s}`) })}</Button>)}
                {can("deliveries.write") && ["arrived", "ready"].includes(p.status) && <Button variant="secondary" icon={<Truck className="h-4 w-4" />} onClick={() => setDeliveryOpen(true)}>{t("admin.deliveries.new")}</Button>}
              </div>
              {p.status === "ready" && p.storage_free_until && (
                <p className="mt-3 text-sm text-stone-600 dark:text-stone-300">
                  {t("admin.parcels.free_until", { date: dateTime(p.storage_free_until, i18n.language) })}
                  {p.storage.overdue_days > 0 && <strong className="ml-2 text-amber-700">{t("admin.parcels.overdue", { days: p.storage.overdue_days, fee: money(p.storage.fee_cents) })}</strong>}
                </p>
              )}
            </Card>
          )}
          <Card title={t("admin.parcels.history")}>
            <ol className="relative space-y-4 border-l-2 border-brand-100 pl-5 dark:border-stone-700">
              {[...p.events].reverse().map((e: any) => (
                <li key={e.id} className="relative">
                  <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-white bg-brand dark:border-stone-900" />
                  <div className="flex flex-wrap items-center gap-2"><StatusBadge status={e.status} /><span className="text-xs text-stone-500">{dateTime(e.created_at, i18n.language)}</span>{!e.is_public && <span className="text-[10px] font-bold uppercase text-stone-400">{t("admin.parcels.internal")}</span>}</div>
                  {(e.location || e.note) && <p className="mt-1 text-sm">{[e.location, e.note].filter(Boolean).join(" — ")}</p>}
                </li>
              ))}
            </ol>
          </Card>
        </div>
        <div className="space-y-5">
          <Card title={t("admin.parcels.details")}>
            <DefinitionList items={[
              [t("fields.carrier_tracking"), p.carrier_tracking ?? "—"],
              [t("fields.declared_weight_lb"), p.declared_weight_lb_x100 != null ? weight(p.declared_weight_lb_x100) : "—"],
              [t("fields.received_weight_lb"), p.received_weight_lb_x100 != null ? weight(p.received_weight_lb_x100) : "—"],
              [t("fields.condition"), p.condition ? t(`condition.${p.condition}`) : "—"],
              [t("fields.shelf"), p.shelf ?? "—"],
              [t("fields.arrived_at"), p.arrived_at ? dateTime(p.arrived_at, i18n.language) : "—"],
              [t("fields.delivered_at"), p.delivered_at ? dateTime(p.delivered_at, i18n.language) : "—"],
              [t("fields.photo"), p.photo_id ? <a className="text-brand underline" href={apiHref(`/api/admin/files/${p.photo_id}`)} target="_blank" rel="noreferrer">{t("common.open")}</a> : "—"],
            ]} />
            <p className="mt-4 text-xs text-stone-500">{t("admin.parcels.public_tracking")}: <a className="text-brand underline" href={`/suivi/${p.code}`} target="_blank" rel="noreferrer">/suivi/{p.code}</a></p>
          </Card>
          {writable && <ParcelEdit p={p} onSaved={load.reload} />}
        </div>
      </div>

      <StatusModal target={statusTarget} onClose={() => setStatusTarget(null)} onDone={load.reload} parcelId={id} />
      <ReceiveModal open={receiveOpen} onClose={() => setReceiveOpen(false)} parcel={p} onDone={load.reload} />
      <DeliveryModal open={deliveryOpen} onClose={() => setDeliveryOpen(false)} parcel={p} onDone={load.reload} />
    </>
  );
}

function ParcelEdit({ p, onSaved }: { p: any; onSaved: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [v, setV] = useState({ carrier_tracking: p.carrier_tracking ?? "", shelf: p.shelf ?? "", notes: p.notes ?? "" });
  return (
    <Card title={t("common.edit")}>
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        try { await api.put(`/api/admin/parcels/${p.id}`, { carrier_tracking: v.carrier_tracking.trim() || null, shelf: v.shelf.trim() || null, notes: v.notes.trim() || null }); toast.success(t("common.saved")); onSaved(); } catch (err) { toast.error(err); }
      }}>
        <Field label={t("fields.carrier_tracking")}><Input value={v.carrier_tracking} onChange={(e) => setV({ ...v, carrier_tracking: e.target.value })} /></Field>
        <Field label={t("fields.shelf")}><Input value={v.shelf} onChange={(e) => setV({ ...v, shelf: e.target.value })} /></Field>
        <Field label={t("fields.notes")}><Textarea rows={2} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
        <div className="flex justify-end"><Button type="submit" size="sm">{t("common.save")}</Button></div>
      </form>
    </Card>
  );
}

function StatusModal({ target, onClose, onDone, parcelId }: { target: string | null; onClose: () => void; onDone: () => void; parcelId: number }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [location, setLocation] = useState("");
  const [note, setNote] = useState("");
  const [isPublic, setPublic] = useState(true);
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={!!target} onClose={onClose} title={target ? t("admin.orders.move_to", { status: t(`status.${target}`) }) : ""}
      footer={<><Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button><Button loading={busy} onClick={async () => {
        setBusy(true);
        try {
          await api.post(`/api/admin/parcels/${parcelId}/status`, { status: target, location: location.trim() || null, note: note.trim() || null, is_public: isPublic });
          toast.success(t("common.saved")); setLocation(""); setNote(""); onDone(); onClose();
        } catch (e) { toast.error(e); } finally { setBusy(false); }
      }}>{t("common.confirm")}</Button></>}>
      <div className="space-y-3">
        {target === "ready" && <Notice>{t("admin.parcels.ready_hint")}</Notice>}
        <Field label={t("fields.location")}><Input value={location} onChange={(e) => setLocation(e.target.value)} /></Field>
        <Field label={t("fields.note")}><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <Checkbox label={t("admin.parcels.visible_client")} checked={isPublic} onChange={setPublic} />
      </div>
    </Modal>
  );
}

function ReceiveModal({ open, onClose, parcel, onDone }: { open: boolean; onClose: () => void; parcel: any; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [w, setW] = useState("");
  const [condition, setCondition] = useState("ok");
  const [shelf, setShelf] = useState(parcel.shelf ?? "");
  const [photo, setPhoto] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title={t("admin.parcels.receive")}
      footer={<><Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" form="receive-form" loading={busy}>{t("common.save")}</Button></>}>
      <form id="receive-form" className="space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await api.post(`/api/admin/parcels/${parcel.id}/receive`, { received_weight_lb_x100: parseLbInput(w), condition, shelf: shelf.trim() || null, photo_id: photo, note: note.trim() || null });
          toast.success(t("common.saved")); onDone(); onClose();
        } catch (err) { toast.error(err); } finally { setBusy(false); }
      }}>
        <Field label={t("fields.received_weight_lb")}><Input inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} placeholder="0,0" /></Field>
        <Field label={t("fields.condition")} required>
          <Select value={condition} onChange={(e) => setCondition(e.target.value)}>
            {["ok", "damaged", "incomplete"].map((c) => <option key={c} value={c}>{t(`condition.${c}`)}</option>)}
          </Select>
        </Field>
        {condition !== "ok" && <Notice tone="warn">{t("admin.parcels.damaged_hint")}</Notice>}
        <Field label={t("fields.shelf")}><Input value={shelf} onChange={(e) => setShelf(e.target.value)} /></Field>
        <FileField label={t("fields.photo")} purpose="parcel_photo" value={photo} onChange={setPhoto} accept="image/png,image/jpeg,image/webp" />
        <Field label={t("fields.note")}><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ deliveries */
function Deliveries() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { can } = useSession();
  const [open, setOpen] = useState(false);
  const [complete, setComplete] = useState<any>(null);
  const [reload, setReload] = useState(0);
  const update = async (id: number, status: string) => {
    try { await api.put(`/api/admin/deliveries/${id}`, { status }); toast.success(t("common.saved")); setReload((x) => x + 1); } catch (e) { toast.error(e); }
  };
  const writable = can("deliveries.write");
  return (
    <>
      <ListPage title={t("admin.nav.deliveries")} subtitle={t("admin.deliveries.subtitle")} endpoint="/api/admin/deliveries" exportEntity="deliveries" reloadKey={reload}
        statuses={["planned", "out", "delivered", "failed", "cancelled"]}
        actions={writable && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>{t("admin.deliveries.new")}</Button>}
        columns={[
          { key: "number", header: t("fields.number"), render: (r: any) => <span className="font-semibold">{r.number}<DemoBadge show={r.is_demo} /></span> },
          { key: "client_name", header: t("fields.client") },
          { key: "mode", header: t("fields.delivery_mode"), render: (r: any) => t(`delivery_mode.${r.mode}`) },
          { key: "address", header: t("fields.address"), className: "max-w-xs truncate" },
          { key: "scheduled_at", header: t("fields.scheduled_at"), render: (r: any) => (r.scheduled_at ? dateTime(r.scheduled_at, i18n.language) : "—") },
          { key: "fee_cents", header: t("fields.fee"), align: "right", render: (r: any) => money(r.fee_cents) },
          { key: "status", header: t("fields.status"), render: (r: any) => <StatusBadge status={r.status} /> },
          { key: "actions", header: "", align: "right", render: (r: any) => (
            <div className="flex justify-end gap-1">
              {writable && r.status === "planned" && <Button size="sm" variant="outline" onClick={() => update(r.id, "out")}>{t("admin.deliveries.out")}</Button>}
              {writable && ["planned", "out", "failed"].includes(r.status) && <Button size="sm" icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => setComplete(r)}>{t("admin.deliveries.complete")}</Button>}
              {writable && r.status === "out" && <Button size="sm" variant="ghost" onClick={() => update(r.id, "failed")}>{t("status.failed")}</Button>}
              {r.status === "delivered" && <Button size="sm" variant="ghost" icon={<FileDown className="h-4 w-4" />} onClick={() => generateAndOpen(`/api/admin/deliveries/${r.id}/note`, "/api/admin/documents").catch(toast.error)}>{t("documents.kind_delivery_note")}</Button>}
            </div>
          ) },
        ]} />
      <DeliveryModal open={open} onClose={() => setOpen(false)} onDone={() => setReload((x) => x + 1)} />
      <CompleteModal delivery={complete} onClose={() => setComplete(null)} onDone={() => setReload((x) => x + 1)} />
    </>
  );
}

function CompleteModal({ delivery, onClose, onDone }: { delivery: any; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [name, setName] = useState("");
  const [doc, setDoc] = useState("");
  const [collect, setCollect] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={!!delivery} onClose={onClose} title={t("admin.deliveries.complete")}
      footer={<><Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" form="complete-form" loading={busy}>{t("common.confirm")}</Button></>}>
      <form id="complete-form" className="space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await api.post(`/api/admin/deliveries/${delivery.id}/complete`, { recipient_name: name.trim(), recipient_id_doc: doc.trim() || null, collect_fee: collect });
          toast.success(t("common.saved")); setName(""); setDoc(""); setCollect(false); onDone(); onClose();
        } catch (err) { toast.error(err); } finally { setBusy(false); }
      }}>
        <Field label={t("fields.recipient_name")} required><Input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t("fields.recipient_id_doc")}><Input value={doc} onChange={(e) => setDoc(e.target.value)} /></Field>
        {delivery?.fee_cents > 0 && <Checkbox label={t("admin.deliveries.collect_fee", { fee: money(delivery.fee_cents) })} checked={collect} onChange={setCollect} />}
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ claims */
function ClaimList() {
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const { can } = useSession();
  const [open, setOpen] = useState(false);
  return (
    <>
      <ListPage title={t("admin.nav.claims")} subtitle={t("admin.claims.subtitle")} endpoint="/api/admin/claims" exportEntity="claims"
        statuses={["open", "in_progress", "resolved", "rejected"]} onRowClick={(r: any) => nav(`/admin/reclamations/${r.id}`)}
        actions={can("claims.write") && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>{t("admin.claims.new")}</Button>}
        columns={[
          { key: "number", header: t("fields.number"), render: (r: any) => <span className="font-semibold">{r.number}<DemoBadge show={r.is_demo} /></span> },
          { key: "created_at", header: t("fields.date"), render: (r: any) => dateTime(r.created_at, i18n.language) },
          { key: "client_name", header: t("fields.client") },
          { key: "subject", header: t("fields.subject") },
          { key: "category", header: t("fields.category"), render: (r: any) => t(`claim_category.${r.category}`) },
          { key: "priority", header: t("fields.priority"), render: (r: any) => <span className={r.priority === "high" ? "font-semibold text-red-700" : ""}>{t(`priority.${r.priority}`)}</span> },
          { key: "due_response_at", header: t("claims.due"), render: (r: any) => {
            const late = r.due_response_at && !r.first_response_at && new Date(r.due_response_at) < new Date() && ["open", "in_progress"].includes(r.status);
            return <span className={late ? "font-semibold text-red-700" : ""}>{r.due_response_at ? dateTime(r.due_response_at, i18n.language) : "—"}</span>;
          } },
          { key: "status", header: t("fields.status"), render: (r: any) => <StatusBadge status={r.status} /> },
        ]} />
      <NewClaimModal open={open} onClose={() => setOpen(false)} onDone={(c) => nav(`/admin/reclamations/${c.id}`)} />
    </>
  );
}

function NewClaimModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (c: any) => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [v, setV] = useState<any>({ client_id: null, category: "other", subject: "", description: "" });
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title={t("admin.claims.new")} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" form="claim-form" loading={busy}>{t("common.save")}</Button></>}>
      <form id="claim-form" className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try { const c = await api.post("/api/admin/claims", v); toast.success(t("common.saved")); onDone(c); onClose(); } catch (err) { toast.error(err); } finally { setBusy(false); }
      }}>
        <Field label={t("fields.client")} required className="sm:col-span-2"><ClientPicker value={v.client_id} required onChange={(id) => setV({ ...v, client_id: id })} /></Field>
        <Field label={t("fields.category")}>
          <Select value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })}>
            {["damaged", "missing", "delay", "billing", "service", "other"].map((c) => <option key={c} value={c}>{t(`claim_category.${c}`)}</option>)}
          </Select>
        </Field>
        <Field label={t("fields.subject")} required><Input required minLength={3} value={v.subject} onChange={(e) => setV({ ...v, subject: e.target.value })} /></Field>
        <Field label={t("fields.description")} required className="sm:col-span-2"><Textarea required minLength={3} rows={4} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></Field>
      </form>
    </Modal>
  );
}

function ClaimDetail({ id }: { id: number }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { can } = useSession();
  const load = useLoad(() => api.get(`/api/admin/claims/${id}`), [id]);
  const [msg, setMsg] = useState("");
  const [status, setStatus] = useState("");
  const [resolution, setResolution] = useState("");
  const c: any = load.data;
  if (load.error) return <ErrorBox message={t("errors.load")} onRetry={load.reload} />;
  if (!c) return <Loading />;
  const writable = can("claims.write");
  const closed = ["resolved", "rejected"].includes(c.status);
  return (
    <>
      <PageHeader title={<span className="flex flex-wrap items-center gap-3">{c.number} <StatusBadge status={c.status} /><DemoBadge show={c.is_demo} /></span>}
        subtitle={`${c.client_code} — ${c.client_name} · ${c.subject}`}
        actions={<Link to="/admin/reclamations"><Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />}>{t("common.back")}</Button></Link>} />
      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <Card title={t("admin.claims.conversation")}>
          <div className="space-y-3">
            <div className="rounded-xl bg-stone-50 p-3 text-sm dark:bg-stone-800"><p className="whitespace-pre-line">{c.description}</p></div>
            {c.messages.map((m: any) => (
              <div key={m.id} className={cx("max-w-[85%] rounded-xl p-3 text-sm", m.is_staff ? "ml-auto bg-brand-50 dark:bg-brand/20" : "bg-stone-100 dark:bg-stone-800")}>
                <p className="mb-1 text-xs font-semibold text-stone-500">{m.author_name} · {dateTime(m.created_at, i18n.language)}</p>
                <p className="whitespace-pre-line">{m.body}</p>
              </div>
            ))}
          </div>
          {writable && !closed && (
            <form className="mt-4 flex gap-2" onSubmit={async (e) => {
              e.preventDefault();
              if (!msg.trim()) return;
              try { await api.post(`/api/admin/claims/${id}/messages`, { body: msg.trim() }); setMsg(""); load.reload(); } catch (err) { toast.error(err); }
            }}>
              <Textarea rows={2} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={t("claims.reply_placeholder")} />
              <Button type="submit" icon={<Send className="h-4 w-4" />} aria-label={t("common.send")} />
            </form>
          )}
        </Card>
        <div className="space-y-5">
          <Card title={t("admin.parcels.details")}>
            <DefinitionList items={[
              [t("fields.category"), t(`claim_category.${c.category}`)],
              [t("fields.priority"), t(`priority.${c.priority}`)],
              [t("claims.due"), c.due_response_at ? dateTime(c.due_response_at, i18n.language) : "—"],
              [t("fields.first_response_at"), c.first_response_at ? dateTime(c.first_response_at, i18n.language) : "—"],
              [t("fields.resolved_at"), c.resolved_at ? dateTime(c.resolved_at, i18n.language) : "—"],
              [t("fields.resolution"), c.resolution ?? "—"],
            ]} />
          </Card>
          {writable && (
            <Card title={t("admin.claims.change_status")}>
              <form className="space-y-3" onSubmit={async (e) => {
                e.preventDefault();
                try { await api.post(`/api/admin/claims/${id}/status`, { status: status || c.status, resolution: resolution.trim() || null }); toast.success(t("common.saved")); setResolution(""); load.reload(); } catch (err) { toast.error(err); }
              }}>
                <Select value={status || c.status} onChange={(e) => setStatus(e.target.value)}>
                  {["open", "in_progress", "resolved", "rejected"].map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
                </Select>
                {["resolved", "rejected"].includes(status) && <Field label={t("fields.resolution")} required><Textarea required rows={3} value={resolution} onChange={(e) => setResolution(e.target.value)} /></Field>}
                <div className="flex justify-end"><Button type="submit" size="sm">{t("common.save")}</Button></div>
              </form>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

export default function Logistics() {
  const { pathname } = useLocation();
  let m = pathname.match(/^\/admin\/colis\/(\d+)/);
  if (m) return <ParcelDetail id={Number(m[1])} />;
  if (pathname.startsWith("/admin/colis")) return <ParcelList />;
  if (pathname.startsWith("/admin/livraisons")) return <Deliveries />;
  m = pathname.match(/^\/admin\/reclamations\/(\d+)/);
  if (m) return <ClaimDetail id={Number(m[1])} />;
  return <ClaimList />;
}
