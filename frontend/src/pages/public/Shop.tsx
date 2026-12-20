import { useState } from "react";
import { CalendarClock, CheckCircle2, Shirt } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api, qs, type Page } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { dateTime, money } from "@/lib/format";
import { Button, Empty, ErrorBox, Field, Input, Loading, Modal, Pagination, SearchInput, cx, useLoad } from "@/components/ui";
import { PageHero } from "./Content";

interface Product {
  id: number; sku: string; name: string; description: string | null; category: string; size: string | null; color: string | null;
  price_cents: number; available: number; image_id: number | null;
}

const CATS = ["", "women", "men", "children", "accessories", "other"];

export default function Shop() {
  const { t, i18n } = useTranslation();
  const { me } = useSession();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Product | null>(null);
  const [form, setForm] = useState({ contact_name: me?.full_name ?? "", contact_phone: me?.phone ?? "", quantity: 1, notes: "" });
  const [done, setDone] = useState<{ number: string; expires_at: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const { data, loading, error, reload } = useLoad(
    () => api.get<Page<Product>>(`/api/products${qs({ q, category: cat, page, page_size: 12 })}`),
    [q, cat, page],
  );

  return (
    <>
      <PageHero eyebrow={t("nav.shop")} title={t("shop.title")} subtitle={t("shop.subtitle")} />
      <div className="container-page py-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {CATS.map((c) => (
              <button key={c || "all"} onClick={() => { setCat(c); setPage(1); }}
                className={cx("rounded-full px-3 py-1.5 text-sm font-semibold", cat === c ? "bg-brand text-white" : "bg-white text-stone-700 ring-1 ring-stone-200 hover:ring-brand")}>
                {c ? t(`product_category.${c}`) : t("common.all")}
              </button>
            ))}
          </div>
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} />
        </div>
        {error ? <ErrorBox message={t("errors.load")} onRetry={reload} /> : loading && !data ? <Loading /> : !data?.items.length ? (
          <Empty icon={<Shirt className="h-6 w-6" />} title={t("shop.empty")} />
        ) : (
          <>
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {data.items.map((p) => (
                <article key={p.id} className="card flex flex-col overflow-hidden">
                  <div className="flex aspect-[4/5] items-center justify-center bg-gradient-to-br from-brand-50 to-champagne-50">
                    {p.image_id ? <img src={`/api/files/${p.image_id}`} alt={p.name} className="h-full w-full object-cover" loading="lazy" /> : <Shirt className="h-16 w-16 text-brand/40" />}
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-champagne">{t(`product_category.${p.category}`)}</p>
                    <h2 className="mt-1 font-bold text-deep">{p.name}</h2>
                    <p className="text-xs text-stone-500">{[p.size && `${t("fields.size")} ${p.size}`, p.color].filter(Boolean).join(" · ")}</p>
                    {p.description && <p className="mt-2 line-clamp-2 text-sm text-stone-600">{p.description}</p>}
                    <div className="mt-auto flex items-center justify-between pt-4">
                      <span className="font-display text-lg font-extrabold text-brand">{money(p.price_cents)}</span>
                      <span className={cx("text-xs font-semibold", p.available > 0 ? "text-emerald-700" : "text-red-600")}>
                        {p.available > 0 ? t("shop.in_stock", { count: p.available }) : t("shop.out_of_stock")}
                      </span>
                    </div>
                    <Button className="mt-3" variant="secondary" disabled={p.available <= 0} icon={<CalendarClock className="h-4 w-4" />} onClick={() => { setSelected(p); setDone(null); }}>
                      {t("shop.reserve")}
                    </Button>
                  </div>
                </article>
              ))}
            </div>
            <Pagination page={page} pageSize={12} total={data.total} onPage={setPage} />
          </>
        )}
      </div>
      <Modal open={!!selected} onClose={() => setSelected(null)} title={t("shop.reserve_title", { name: selected?.name })}>
        {done ? (
          <div className="flex flex-col items-center gap-2 py-4 text-center">
            <CheckCircle2 className="h-10 w-10 text-emerald-600" />
            <p className="font-bold text-deep">{t("shop.reserved", { number: done.number })}</p>
            <p className="text-sm text-stone-600">{t("shop.reserved_until", { date: dateTime(done.expires_at, i18n.language) })}</p>
          </div>
        ) : (
          <form id="reserve" className="grid gap-4" onSubmit={async (e) => {
            e.preventDefault();
            if (!selected) return;
            setBusy(true);
            try {
              setDone(await api.post("/api/reservations", { product_id: selected.id, ...form, quantity: Number(form.quantity), notes: form.notes || null }));
              reload();
            } catch (err) { toast.error(err); } finally { setBusy(false); }
          }}>
            <p className="text-sm text-stone-600">{t("shop.reserve_text")}</p>
            <Field label={t("fields.full_name")} required><Input required minLength={2} value={form.contact_name} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} /></Field>
            <Field label={t("fields.phone")} required><Input required minLength={6} type="tel" value={form.contact_phone} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} /></Field>
            <Field label={t("fields.quantity")}><Input type="number" min={1} max={selected?.available} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })} /></Field>
            <Field label={t("fields.notes")}><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
            <Button type="submit" loading={busy}>{t("shop.confirm_reservation")}</Button>
          </form>
        )}
      </Modal>
    </>
  );
}
