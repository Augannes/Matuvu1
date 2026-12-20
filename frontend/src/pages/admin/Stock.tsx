/** Shop: products & stock, point-of-sale, reservations. */
import { useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Boxes, FileDown, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { api, generateAndOpen } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { dateTime, money } from "@/lib/format";
import {
  Button, Checkbox, ConfirmButton, DataTable, DemoBadge, Field, Input, Modal, MoneyInput, Select,
  StatusBadge, Textarea, useLoad,
} from "@/components/ui";
import { ClientPicker, ListPage } from "./common";
import { FileField, PAY_METHODS } from "./forms";

const CATEGORIES = ["women", "men", "children", "accessories", "other"];

/* ------------------------------------------------------------------ products */
function Products() {
  const { t } = useTranslation();
  const { can } = useSession();
  const [edit, setEdit] = useState<any>(null);
  const [adjust, setAdjust] = useState<any>(null);
  const [history, setHistory] = useState<any>(null);
  const [reload, setReload] = useState(0);
  const [category, setCategory] = useState("");
  const writable = can("stock.write");
  return (
    <>
      <ListPage title={t("admin.nav.stock")} subtitle={t("admin.stock.subtitle")} endpoint="/api/admin/products" exportEntity="products" reloadKey={reload}
        filters={{ category: category || undefined }}
        toolbar={<Select className="w-auto" value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t("fields.category")}>
          <option value="">{t("common.all")}</option>{CATEGORIES.map((c) => <option key={c} value={c}>{t(`product_category.${c}`)}</option>)}
        </Select>}
        onRowClick={writable ? (r: any) => setEdit(r) : undefined}
        actions={writable && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ category: "women", price_cents: 0, cost_cents: 0, low_stock_threshold: 2, is_published: true, is_active: true })}>{t("admin.stock.new_product")}</Button>}
        columns={[
          { key: "image", header: "", render: (r: any) => r.image_id ? <img src={`/api/files/${r.image_id}`} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <div className="h-10 w-10 rounded-lg bg-stone-100 dark:bg-stone-800" /> },
          { key: "sku", header: "SKU" },
          { key: "name", header: t("fields.name"), render: (r: any) => <span className="font-semibold">{r.name}<DemoBadge show={r.is_demo} /></span> },
          { key: "category", header: t("fields.category"), render: (r: any) => t(`product_category.${r.category}`) },
          { key: "price_cents", header: t("fields.price"), align: "right", render: (r: any) => money(r.price_cents) },
          { key: "quantity", header: t("fields.quantity"), align: "right" },
          { key: "reserved_qty", header: t("fields.reserved"), align: "right" },
          { key: "available", header: t("fields.available"), align: "right", render: (r: any) => <span className={r.available <= r.low_stock_threshold ? "font-bold text-amber-700" : "font-semibold"}>{r.available}</span> },
          { key: "is_published", header: t("fields.is_published"), render: (r: any) => (r.is_published && r.is_active ? "✓" : "—") },
          { key: "actions", header: "", align: "right", render: (r: any) => (
            <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
              {writable && <Button size="sm" variant="outline" icon={<Boxes className="h-4 w-4" />} onClick={() => setAdjust(r)}>{t("admin.stock.adjust")}</Button>}
              <Button size="sm" variant="ghost" onClick={() => setHistory(r)}>{t("admin.stock.history")}</Button>
            </div>
          ) },
        ]} />
      <ProductModal product={edit} onClose={() => setEdit(null)} onDone={() => setReload((x) => x + 1)} />
      <AdjustModal product={adjust} onClose={() => setAdjust(null)} onDone={() => setReload((x) => x + 1)} />
      <HistoryModal product={history} onClose={() => setHistory(null)} />
    </>
  );
}

function ProductModal({ product, onClose, onDone }: { product: any; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [v, setV] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const cur = v && product && v.__src === product ? v : product ? { ...product, __src: product } : null;
  const set = (patch: Record<string, unknown>) => setV({ ...cur, ...patch });
  if (!cur) return null;
  return (
    <Modal open={!!product} onClose={() => { setV(null); onClose(); }} title={cur.id ? cur.name : t("admin.stock.new_product")} size="lg"
      footer={<><Button variant="ghost" onClick={() => { setV(null); onClose(); }}>{t("common.cancel")}</Button><Button type="submit" form="product-form" loading={busy}>{t("common.save")}</Button></>}>
      <form id="product-form" className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const body = {
          sku: (cur.sku ?? "").trim(), name: (cur.name ?? "").trim(), description: cur.description?.trim() || null, category: cur.category,
          size: cur.size?.trim() || null, color: cur.color?.trim() || null, price_cents: cur.price_cents ?? 0, cost_cents: cur.cost_cents ?? 0,
          low_stock_threshold: Number(cur.low_stock_threshold ?? 0), image_id: cur.image_id ?? null, is_published: !!cur.is_published, is_active: !!cur.is_active,
        };
        try {
          if (cur.id) await api.put(`/api/admin/products/${cur.id}`, body); else await api.post("/api/admin/products", body);
          toast.success(t("common.saved")); setV(null); onDone(); onClose();
        } catch (err) { toast.error(err); } finally { setBusy(false); }
      }}>
        <Field label="SKU" required><Input required value={cur.sku ?? ""} onChange={(e) => set({ sku: e.target.value })} /></Field>
        <Field label={t("fields.name")} required><Input required minLength={2} value={cur.name ?? ""} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label={t("fields.category")}>
          <Select value={cur.category} onChange={(e) => set({ category: e.target.value })}>{CATEGORIES.map((c) => <option key={c} value={c}>{t(`product_category.${c}`)}</option>)}</Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("fields.size")}><Input value={cur.size ?? ""} onChange={(e) => set({ size: e.target.value })} /></Field>
          <Field label={t("fields.color")}><Input value={cur.color ?? ""} onChange={(e) => set({ color: e.target.value })} /></Field>
        </div>
        <Field label={t("fields.price")} required><MoneyInput value={cur.price_cents} onChange={(c) => set({ price_cents: c ?? 0 })} /></Field>
        <Field label={t("fields.cost")}><MoneyInput value={cur.cost_cents} onChange={(c) => set({ cost_cents: c ?? 0 })} /></Field>
        <Field label={t("fields.low_stock_threshold")}><Input type="number" min={0} value={cur.low_stock_threshold ?? 0} onChange={(e) => set({ low_stock_threshold: Number(e.target.value) })} /></Field>
        <FileField label={t("fields.image")} purpose="product" value={cur.image_id ?? null} onChange={(id) => set({ image_id: id })} accept="image/png,image/jpeg,image/webp" />
        <Field label={t("fields.description")} className="sm:col-span-2"><Textarea rows={3} value={cur.description ?? ""} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Checkbox label={t("fields.is_published")} checked={!!cur.is_published} onChange={(c) => set({ is_published: c })} />
        <Checkbox label={t("fields.is_active")} checked={!!cur.is_active} onChange={(c) => set({ is_active: c })} />
        {!cur.id && <p className="text-xs text-stone-500 sm:col-span-2">{t("admin.stock.initial_hint")}</p>}
      </form>
    </Modal>
  );
}

function AdjustModal({ product, onClose, onDone }: { product: any; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [kind, setKind] = useState("in");
  const [qty, setQty] = useState(1);
  const [reason, setReason] = useState("");
  return (
    <Modal open={!!product} onClose={onClose} title={product ? `${t("admin.stock.adjust")} — ${product.name}` : ""}
      footer={<><Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button><Button onClick={async () => {
        try { await api.post(`/api/admin/products/${product.id}/stock`, { kind, quantity: qty, reason: reason.trim() || null }); toast.success(t("common.saved")); setReason(""); onDone(); onClose(); } catch (e) { toast.error(e); }
      }}>{t("common.save")}</Button></>}>
      {product && (
        <div className="space-y-3">
          <p className="text-sm text-stone-600 dark:text-stone-300">{t("admin.stock.current", { qty: product.quantity, reserved: product.reserved_qty })}</p>
          <Field label={t("fields.kind")}>
            <Select value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="in">{t("stock_kind.in")}</option><option value="out">{t("stock_kind.out")}</option><option value="adjust">{t("stock_kind.adjust")}</option>
            </Select>
          </Field>
          <Field label={kind === "adjust" ? t("admin.stock.new_quantity") : t("fields.quantity")}><Input type="number" min={0} value={qty} onChange={(e) => setQty(Math.max(0, Number(e.target.value) || 0))} /></Field>
          <Field label={t("fields.reason")}><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </div>
      )}
    </Modal>
  );
}

function HistoryModal({ product, onClose }: { product: any; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const load = useLoad(() => (product ? api.get(`/api/admin/stock-movements?product_id=${product.id}&page_size=100`) : Promise.resolve({ items: [] })), [product?.id]);
  return (
    <Modal open={!!product} onClose={onClose} title={product ? `${t("admin.stock.history")} — ${product.name}` : ""} size="lg">
      <DataTable rows={load.data?.items ?? []} loading={load.loading} columns={[
        { key: "created_at", header: t("fields.date"), render: (r: any) => dateTime(r.created_at, i18n.language) },
        { key: "kind", header: t("fields.kind"), render: (r: any) => t(`stock_kind.${r.kind}`, { defaultValue: r.kind }) },
        { key: "quantity", header: t("fields.quantity"), align: "right", render: (r: any) => <span className={r.quantity < 0 ? "text-red-700" : "text-emerald-700"}>{r.quantity > 0 ? `+${r.quantity}` : r.quantity}</span> },
        { key: "balance_after", header: t("admin.stock.balance"), align: "right" },
        { key: "reason", header: t("fields.reason"), render: (r: any) => r.reason ?? r.reference ?? "—" },
      ]} />
    </Modal>
  );
}

/* ------------------------------------------------------------------ point of sale */
function Sales() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { can } = useSession();
  const [pos, setPos] = useState(false);
  const [reload, setReload] = useState(0);
  return (
    <>
      <ListPage title={t("admin.nav.sales")} subtitle={t("admin.sales.subtitle")} endpoint="/api/admin/sales" exportEntity="sales" reloadKey={reload}
        actions={can("sales.write") && <Button icon={<ShoppingBag className="h-4 w-4" />} onClick={() => setPos(true)}>{t("admin.sales.new")}</Button>}
        columns={[
          { key: "number", header: t("fields.number"), render: (r: any) => <span className="font-semibold">{r.number}<DemoBadge show={r.is_demo} /></span> },
          { key: "created_at", header: t("fields.date"), render: (r: any) => dateTime(r.created_at, i18n.language) },
          { key: "customer", header: t("fields.client"), render: (r: any) => r.client_name ?? r.customer_name ?? "—" },
          { key: "lines", header: t("admin.sales.items"), render: (r: any) => r.lines.map((l: any) => `${l.quantity}× ${l.description}`).join(", ") },
          { key: "payment_method", header: t("fields.method"), render: (r: any) => t(`payment_method.${r.payment_method}`) },
          { key: "total_cents", header: t("fields.total"), align: "right", render: (r: any) => <span className="tabular-nums font-semibold">{money(r.total_cents)}</span> },
          { key: "actions", header: "", align: "right", render: (r: any) => <Button size="sm" variant="ghost" icon={<FileDown className="h-4 w-4" />} onClick={(e) => { e.stopPropagation(); generateAndOpen(`/api/admin/sales/${r.id}/receipt`, "/api/admin/documents").catch(toast.error); }}>{t("documents.kind_receipt")}</Button> },
        ]} />
      <PosModal open={pos} onClose={() => setPos(false)} onDone={() => setReload((x) => x + 1)} />
    </>
  );
}

function PosModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const products = useLoad(() => (open ? api.get("/api/admin/products?page_size=500") : Promise.resolve({ items: [] })), [open]);
  const [cart, setCart] = useState<{ product: any; quantity: number }[]>([]);
  const [q, setQ] = useState("");
  const [clientId, setClientId] = useState<number | null>(null);
  const [customer, setCustomer] = useState("");
  const [method, setMethod] = useState("cash");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useMemo(() => (products.data?.items ?? []).filter((p: any) => p.is_active && p.available > 0 && (`${p.sku} ${p.name}`.toLowerCase().includes(q.toLowerCase()))), [products.data, q]);
  const total = cart.reduce((s, l) => s + l.product.price_cents * l.quantity, 0);
  const add = (p: any) => setCart((c) => {
    const ex = c.find((l) => l.product.id === p.id);
    if (ex) return c.map((l) => (l.product.id === p.id ? { ...l, quantity: Math.min(p.available, l.quantity + 1) } : l));
    return [...c, { product: p, quantity: 1 }];
  });
  const reset = () => { setCart([]); setClientId(null); setCustomer(""); setRef(""); setMethod("cash"); };
  return (
    <Modal open={open} onClose={onClose} title={t("admin.sales.new")} size="xl"
      footer={<>
        <span className="mr-auto self-center font-display text-xl font-extrabold text-deep dark:text-stone-50">{t("fields.total")}: {money(total)}</span>
        <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
        <Button loading={busy} disabled={!cart.length} onClick={async () => {
          setBusy(true);
          try {
            const s = await api.post("/api/admin/sales", { items: cart.map((l) => ({ product_id: l.product.id, quantity: l.quantity })), client_id: clientId, customer_name: customer.trim() || null, payment_method: method, payment_reference: ref.trim() || null });
            toast.success(t("admin.sales.done", { number: s.number }));
            reset(); onDone(); onClose();
            generateAndOpen(`/api/admin/sales/${s.id}/receipt`, "/api/admin/documents").catch(toast.error);
          } catch (e) { toast.error(e); } finally { setBusy(false); }
        }}>{t("admin.sales.validate")}</Button>
      </>}>
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("common.search")} />
          <ul className="mt-3 max-h-96 divide-y divide-stone-100 overflow-y-auto rounded-xl border border-stone-200 dark:divide-stone-800 dark:border-stone-700">
            {list.map((p: any) => (
              <li key={p.id}>
                <button type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-brand-50 dark:hover:bg-stone-800" onClick={() => add(p)}>
                  <span><span className="font-semibold">{p.name}</span> <span className="text-xs text-stone-500">{p.sku} · {t("fields.available")}: {p.available}</span></span>
                  <span className="tabular-nums">{money(p.price_cents)}</span>
                </button>
              </li>
            ))}
            {!list.length && <li className="p-3 text-sm text-stone-500">{t("common.empty")}</li>}
          </ul>
        </div>
        <div className="space-y-4">
          <div className="space-y-2">
            {cart.map((l) => (
              <div key={l.product.id} className="flex items-center gap-2 rounded-xl bg-stone-50 p-2 text-sm dark:bg-stone-800">
                <span className="flex-1 font-semibold">{l.product.name}</span>
                <Button size="sm" variant="ghost" aria-label="-" icon={<Minus className="h-3.5 w-3.5" />} onClick={() => setCart((c) => c.map((x) => (x.product.id === l.product.id ? { ...x, quantity: Math.max(1, x.quantity - 1) } : x)))} />
                <span className="w-6 text-center tabular-nums">{l.quantity}</span>
                <Button size="sm" variant="ghost" aria-label="+" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => add(l.product)} />
                <span className="w-28 text-right tabular-nums">{money(l.product.price_cents * l.quantity)}</span>
                <Button size="sm" variant="ghost" aria-label={t("common.delete")} icon={<Trash2 className="h-3.5 w-3.5 text-red-600" />} onClick={() => setCart((c) => c.filter((x) => x.product.id !== l.product.id))} />
              </div>
            ))}
            {!cart.length && <p className="text-sm text-stone-500">{t("admin.sales.empty_cart")}</p>}
          </div>
          <Field label={t("fields.client")} hint={t("admin.sales.client_hint")}><ClientPicker value={clientId} onChange={(id) => setClientId(id)} /></Field>
          {!clientId && <Field label={t("fields.customer_name")}><Input value={customer} onChange={(e) => setCustomer(e.target.value)} /></Field>}
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("fields.method")}><Select value={method} onChange={(e) => setMethod(e.target.value)}>{PAY_METHODS.map((m) => <option key={m} value={m}>{t(`payment_method.${m}`)}</option>)}</Select></Field>
            <Field label={t("fields.reference")}><Input value={ref} onChange={(e) => setRef(e.target.value)} /></Field>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ reservations */
function Reservations() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { can } = useSession();
  const [reload, setReload] = useState(0);
  const [collect, setCollect] = useState<any>(null);
  const [method, setMethod] = useState("cash");
  const act = async (id: number, status: string, payment_method?: string) => {
    try { await api.post(`/api/admin/reservations/${id}/status`, { status, payment_method: payment_method ?? "cash" }); toast.success(t("common.saved")); setReload((x) => x + 1); } catch (e) { toast.error(e); }
  };
  const writable = can("reservations.write");
  return (
    <>
      <ListPage title={t("admin.nav.reservations")} subtitle={t("admin.reservations.subtitle")} endpoint="/api/admin/reservations" exportEntity="reservations" reloadKey={reload}
        statuses={["pending", "confirmed", "collected", "cancelled", "expired"]}
        columns={[
          { key: "number", header: t("fields.number"), render: (r: any) => <span className="font-semibold">{r.number}<DemoBadge show={r.is_demo} /></span> },
          { key: "created_at", header: t("fields.date"), render: (r: any) => dateTime(r.created_at, i18n.language) },
          { key: "product_name", header: t("fields.product"), render: (r: any) => `${r.quantity}× ${r.product_name}` },
          { key: "contact_name", header: t("fields.contact"), render: (r: any) => <span>{r.contact_name}<br /><a className="text-xs text-brand" href={`tel:${r.contact_phone}`}>{r.contact_phone}</a></span> },
          { key: "expires_at", header: t("fields.expires_at"), render: (r: any) => dateTime(r.expires_at, i18n.language) },
          { key: "amount", header: t("fields.total"), align: "right", render: (r: any) => money(r.price_cents * r.quantity) },
          { key: "status", header: t("fields.status"), render: (r: any) => <StatusBadge status={r.status} /> },
          { key: "actions", header: "", align: "right", render: (r: any) => writable && ["pending", "confirmed"].includes(r.status) ? (
            <div className="flex justify-end gap-1">
              {r.status === "pending" && <Button size="sm" variant="outline" onClick={() => act(r.id, "confirmed")}>{t("common.confirm")}</Button>}
              {can("sales.write") && <Button size="sm" onClick={() => setCollect(r)}>{t("admin.reservations.collect")}</Button>}
              <ConfirmButton size="sm" variant="ghost" message={t("admin.reservations.cancel_confirm")} onConfirm={() => act(r.id, "cancelled")}>{t("common.cancel")}</ConfirmButton>
            </div>
          ) : null },
        ]} />
      <Modal open={!!collect} onClose={() => setCollect(null)} title={t("admin.reservations.collect")}
        footer={<><Button variant="ghost" onClick={() => setCollect(null)}>{t("common.cancel")}</Button><Button onClick={async () => { await act(collect.id, "collected", method); setCollect(null); }}>{t("common.confirm")}</Button></>}>
        {collect && (
          <div className="space-y-3">
            <p className="text-sm">{t("admin.reservations.collect_hint", { amount: money(collect.price_cents * collect.quantity) })}</p>
            <Field label={t("fields.method")}><Select value={method} onChange={(e) => setMethod(e.target.value)}>{PAY_METHODS.map((m) => <option key={m} value={m}>{t(`payment_method.${m}`)}</option>)}</Select></Field>
          </div>
        )}
      </Modal>
    </>
  );
}

export default function Stock() {
  const { pathname } = useLocation();
  if (pathname.startsWith("/admin/ventes")) return <Sales />;
  if (pathname.startsWith("/admin/reservations")) return <Reservations />;
  return <Products />;
}
