import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CheckCircle2, ImagePlus, MapPin, Package, Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api, ApiError } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { dateTime, money, parseWeight, percentFromBp, rate } from "@/lib/format";
import { Button, Card, ErrorBox, Field, Input, MoneyInput, Select, StatusBadge, Textarea, cx } from "@/components/ui";
import { PageHero } from "./Content";

/* ------------------------------------------------------------------ contact */
export function Contact() {
  const { t } = useTranslation();
  const { meta } = useSession();
  const toast = useToast();
  const [form, setForm] = useState({ name: "", email: "", phone: "", subject: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const c: Record<string, any> = meta?.company ?? {};
  const wa = (c.whatsapp || "").replace(/\D/g, "");
  return (
    <>
      <PageHero eyebrow={t("nav.contact")} title={t("contact.title")} subtitle={t("contact.subtitle")} />
      <div className="container-page grid gap-8 py-12 lg:grid-cols-3">
        <Card className="lg:col-span-2" title={t("contact.form_title")}>
          {done ? (
            <div className="flex items-center gap-3 text-emerald-700">
              <CheckCircle2 className="h-6 w-6" /> {t("contact.sent")}
            </div>
          ) : (
            <form
              className="grid gap-4 sm:grid-cols-2"
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  await api.post("/api/contact", { ...form, email: form.email || null, phone: form.phone || null });
                  setDone(true);
                } catch (err) {
                  toast.error(err);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Field label={t("fields.full_name")} required>
                <Input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </Field>
              <Field label={t("fields.phone")}>
                <Input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </Field>
              <Field label={t("fields.email")} className="sm:col-span-2">
                <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </Field>
              <Field label={t("fields.subject")} required className="sm:col-span-2">
                <Input required minLength={2} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
              </Field>
              <Field label={t("fields.message")} required className="sm:col-span-2">
                <Textarea required minLength={5} rows={5} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
              </Field>
              <div className="sm:col-span-2">
                <Button type="submit" loading={busy}>{t("common.send")}</Button>
              </div>
            </form>
          )}
        </Card>
        <Card title={t("contact.info_title")}>
          <ul className="space-y-3 text-sm">
            <li className="flex gap-2"><MapPin className="h-4 w-4 text-brand" /> {[c.address, c.city].filter(Boolean).join(", ")}</li>
            {c.phone && <li>{t("fields.phone")} : <a className="font-semibold text-brand" href={`tel:${c.phone}`}>{c.phone}</a></li>}
            {c.email && <li>{t("fields.email")} : <a className="font-semibold text-brand" href={`mailto:${c.email}`}>{c.email}</a></li>}
            {c.opening_hours && <li className="text-stone-500">{c.opening_hours}</li>}
          </ul>
          {wa && (
            <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" className="mt-4 block">
              <Button variant="champagne" className="w-full">{t("contact.whatsapp")}</Button>
            </a>
          )}
          {wa && <p className="mt-2 text-xs text-stone-500">{t("common.internet_required")}</p>}
        </Card>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ quote request */
export function QuoteRequest() {
  const { t, i18n } = useTranslation();
  const { me } = useSession();
  const toast = useToast();
  const [form, setForm] = useState({
    full_name: me?.full_name ?? "", email: me?.email ?? "", phone: me?.phone ?? "", client_type: me?.client?.client_type ?? "individual",
    title: "", description: "", product_url: "", quantity: 1, estimated_price_cents: null as number | null, delivery_mode: "pickup",
  });
  const [photo, setPhoto] = useState<{ id: number; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ number: string; response_hours: number } | null>(null);
  const set = (k: string, v: unknown) => setForm((f) => ({ ...f, [k]: v }));

  if (result) {
    return (
      <>
        <PageHero title={t("request.thanks_title")} />
        <div className="container-page py-12">
          <Card>
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <CheckCircle2 className="h-12 w-12 text-emerald-600" />
              <p className="text-lg font-bold text-deep">{t("request.thanks", { number: result.number })}</p>
              <p className="max-w-lg text-sm text-stone-600">{t("request.thanks_text", { hours: result.response_hours })}</p>
              <div className="mt-2 flex gap-2">
                <Link to={me?.authenticated && !me.is_staff ? "/espace-client/demandes" : "/inscription"}>
                  <Button variant="outline">{me?.authenticated ? t("client.nav.requests") : t("auth.create_account")}</Button>
                </Link>
                <Button onClick={() => { setResult(null); set("title", ""); set("description", ""); set("product_url", ""); setPhoto(null); }}>
                  {t("request.another")}
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHero eyebrow={t("nav.quote")} title={t("request.title")} subtitle={t("request.subtitle")} />
      <div className="container-page grid gap-8 py-12 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                const res = await api.post("/api/requests", {
                  ...form, email: form.email || null, product_url: form.product_url || null, description: form.description || null,
                  quantity: Number(form.quantity) || 1, language: i18n.language, attachment_id: photo?.id ?? null,
                });
                setResult(res);
              } catch (err) {
                toast.error(err);
              } finally {
                setBusy(false);
              }
            }}
          >
            <h2 className="text-lg font-bold text-deep sm:col-span-2">{t("request.you")}</h2>
            <Field label={t("fields.full_name")} required>
              <Input required minLength={2} value={form.full_name} onChange={(e) => set("full_name", e.target.value)} />
            </Field>
            <Field label={t("fields.client_type")}>
              <Select value={form.client_type} onChange={(e) => set("client_type", e.target.value)}>
                {["individual", "entrepreneur", "institution"].map((k) => <option key={k} value={k}>{t(`client_type.${k}`)}</option>)}
              </Select>
            </Field>
            <Field label={t("fields.phone")} hint={t("request.phone_hint")} required>
              <Input type="tel" required minLength={6} value={form.phone} onChange={(e) => set("phone", e.target.value)} />
            </Field>
            <Field label={t("fields.email")}>
              <Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
            </Field>
            <h2 className="mt-2 text-lg font-bold text-deep sm:col-span-2">{t("request.product")}</h2>
            <Field label={t("fields.product_title")} required className="sm:col-span-2">
              <Input required minLength={2} value={form.title} placeholder={t("request.title_placeholder")} onChange={(e) => set("title", e.target.value)} />
            </Field>
            <Field label={t("fields.product_url")} className="sm:col-span-2">
              <Input type="url" value={form.product_url} placeholder="https://" onChange={(e) => set("product_url", e.target.value)} />
            </Field>
            <Field label={t("fields.quantity")}>
              <Input type="number" min={1} value={form.quantity} onChange={(e) => set("quantity", e.target.value)} />
            </Field>
            <Field label={t("fields.estimated_price_usd")}>
              <MoneyInput currency="USD" allowEmpty value={form.estimated_price_cents} onChange={(v) => set("estimated_price_cents", v)} />
            </Field>
            <Field label={t("fields.description")} hint={t("request.description_hint")} className="sm:col-span-2">
              <Textarea rows={4} value={form.description} onChange={(e) => set("description", e.target.value)} />
            </Field>
            <Field label={t("fields.photo")} className="sm:col-span-2">
              <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-stone-300 bg-white px-4 py-3 text-sm text-stone-600 hover:border-brand">
                <ImagePlus className="h-5 w-5 text-brand" />
                {photo ? photo.name : t("request.photo_hint")}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try { setPhoto(await api.upload("/api/uploads", f)); } catch (err) { toast.error(err); }
                }} />
              </label>
            </Field>
            <Field label={t("fields.delivery_mode")} className="sm:col-span-2">
              <div className="flex flex-wrap gap-3">
                {["pickup", "home"].map((m) => (
                  <label key={m} className={cx("flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm", form.delivery_mode === m ? "border-brand bg-brand-50 text-brand" : "border-stone-300 bg-white")}>
                    <input type="radio" name="dm" className="accent-brand" checked={form.delivery_mode === m} onChange={() => set("delivery_mode", m)} />
                    {t(`delivery_mode.${m}`)}
                  </label>
                ))}
              </div>
            </Field>
            <div className="sm:col-span-2">
              <Button type="submit" size="lg" loading={busy}>{t("request.submit")}</Button>
              <p className="mt-2 text-xs text-stone-500">{t("request.privacy")}</p>
            </div>
          </form>
        </Card>
        <div className="space-y-4">
          <Card title={t("request.next_title")}>
            <ol className="list-decimal space-y-2 pl-5 text-sm text-stone-600">
              {[1, 2, 3, 4].map((i) => <li key={i}>{t(`request.next_${i}`)}</li>)}
            </ol>
          </Card>
          <Simulator compact />
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ tracking */
export function Tracking() {
  const { t, i18n } = useTranslation();
  const { code: param } = useParams();
  const nav = useNavigate();
  const [code, setCode] = useState(param ?? "");
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!param) return;
    setBusy(true);
    setError(null);
    api.get(`/api/tracking/${encodeURIComponent(param)}`)
      .then(setData)
      .catch((e) => { setData(null); setError(e instanceof ApiError && e.status === 404 ? t("tracking.not_found") : t("errors.network.unreachable")); })
      .finally(() => setBusy(false));
  }, [param, t]);

  const flow = ["expected", "at_forwarder", "in_transit", "customs", "arrived", "ready", "delivered"];
  const idx = data ? flow.indexOf(data.status) : -1;

  return (
    <>
      <PageHero eyebrow={t("nav.tracking")} title={t("tracking.title")} subtitle={t("tracking.subtitle")} />
      <div className="container-page max-w-3xl py-12">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) nav(`/suivi/${encodeURIComponent(code.trim())}`); }}>
          <label htmlFor="trk" className="sr-only">{t("tracking.code")}</label>
          <Input id="trk" value={code} onChange={(e) => setCode(e.target.value)} placeholder={t("tracking.placeholder")} />
          <Button type="submit" loading={busy} icon={<Search className="h-4 w-4" />}>{t("tracking.track")}</Button>
        </form>
        <div className="mt-8">
          {error && <ErrorBox message={error} />}
          {data && (
            <Card>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Package className="h-8 w-8 text-brand" />
                  <div>
                    <p className="font-display text-xl font-extrabold text-deep">{data.code}</p>
                    <p className="text-sm text-stone-500">{data.description}</p>
                  </div>
                </div>
                <StatusBadge status={data.status} />
              </div>
              <div className="mt-6 flex gap-1" aria-hidden>
                {flow.map((s, i) => <div key={s} className={cx("h-2 flex-1 rounded-full", i <= idx ? "bg-brand" : "bg-stone-200")} />)}
              </div>
              {data.status === "ready" && data.storage_free_until && (
                <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{t("tracking.ready_until", { date: dateTime(data.storage_free_until, i18n.language) })}</p>
              )}
              <ol className="mt-6 space-y-4 border-l-2 border-brand-100 pl-5">
                {[...data.events].reverse().map((e: any, i: number) => (
                  <li key={i} className="relative">
                    <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-white bg-brand" />
                    <p className="font-semibold text-deep">{t(`status.${e.status}`)}</p>
                    <p className="text-xs text-stone-500">{dateTime(e.at, i18n.language)}{e.location ? ` — ${e.location}` : ""}</p>
                    {e.note && <p className="text-sm text-stone-600">{e.note}</p>}
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ pricing */
export function Simulator({ compact }: { compact?: boolean }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [form, setForm] = useState({ client_type: "individual", price: 10000 as number | null, quantity: 1, weight: "1", delivery_mode: "pickup" });
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    const w = parseWeight(form.weight);
    if (form.price === null || w === null) return;
    setBusy(true);
    try {
      setRes(await api.post("/api/estimate", { client_type: form.client_type, price_usd_cents: form.price, quantity: Number(form.quantity) || 1, weight_lb_x100: w, delivery_mode: form.delivery_mode }));
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={t("pricing.simulator")}>
      <div className={cx("grid gap-3", !compact && "sm:grid-cols-2")}>
        <Field label={t("fields.client_type")}>
          <Select value={form.client_type} onChange={(e) => setForm({ ...form, client_type: e.target.value })}>
            {["individual", "entrepreneur", "institution"].map((k) => <option key={k} value={k}>{t(`client_type.${k}`)}</option>)}
          </Select>
        </Field>
        <Field label={t("fields.unit_price_usd")}>
          <MoneyInput currency="USD" value={form.price} onChange={(v) => setForm({ ...form, price: v })} />
        </Field>
        <Field label={t("fields.quantity")}>
          <Input type="number" min={1} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })} />
        </Field>
        <Field label={t("fields.total_weight_lb")}>
          <Input inputMode="decimal" value={form.weight} onChange={(e) => setForm({ ...form, weight: e.target.value })} />
        </Field>
        <Field label={t("fields.delivery_mode")} className={cx(!compact && "sm:col-span-2")}>
          <Select value={form.delivery_mode} onChange={(e) => setForm({ ...form, delivery_mode: e.target.value })}>
            <option value="pickup">{t("delivery_mode.pickup")}</option>
            <option value="home">{t("delivery_mode.home")}</option>
          </Select>
        </Field>
      </div>
      <Button className="mt-4 w-full" onClick={run} loading={busy}>{t("pricing.calculate")}</Button>
      {res && (
        <div className="mt-4 space-y-1.5 rounded-xl bg-ivory p-4 text-sm">
          {[
            ["quote.merchandise", res.merchandise_cents],
            ["quote.commission", res.commission_cents],
            ["quote.transport", res.transport_cents, ` (${res.billed_weight_lb} lb)`],
            ["quote.delivery", res.delivery_cents],
          ].map(([k, v, extra]) => (
            <div key={k as string} className="flex justify-between">
              <span className="text-stone-500">{t(k as string)}{extra as string}</span>
              <span className="tabular-nums">{money(v as number)}</span>
            </div>
          ))}
          <div className="flex justify-between border-t border-stone-200 pt-2 font-display text-base font-extrabold text-deep">
            <span>{t("quote.estimated_total")}</span>
            <span className="tabular-nums">{money(res.total_cents)}</span>
          </div>
          <p className="pt-1 text-xs text-stone-500">{t("pricing.simulator_note", { rate: rate(res.rate_x10000) })}</p>
        </div>
      )}
    </Card>
  );
}

export function Pricing() {
  const { t } = useTranslation();
  const { meta } = useSession();
  const p = meta?.pricing;
  return (
    <>
      <PageHero eyebrow={t("nav.pricing")} title={t("pricing.title")} subtitle={t("pricing.subtitle")} />
      <div className="container-page grid gap-8 py-12 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          {p && (
            <Card title={t("pricing.service_fees")} padded={false}>
              <table className="table-base min-w-full divide-y divide-stone-100">
                <tbody className="divide-y divide-stone-100">
                  {(["individual", "entrepreneur", "institution"] as const).map((k) => (
                    <tr key={k}>
                      <td className="font-semibold">{t(`client_type.${k}`)}</td>
                      <td className="text-right font-display font-bold text-brand">
                        {percentFromBp(p[k].bp)}{p[k].fixed_cents > 0 && ` + ${money(p[k].fixed_cents)}`}
                      </td>
                    </tr>
                  ))}
                  <tr><td className="font-semibold">{t("pricing.transport")}</td><td className="text-right font-bold text-brand">{money(p.transport_per_lb_cents)} / lb</td></tr>
                  <tr><td className="font-semibold">{t("pricing.pickup")}</td><td className="text-right font-bold text-brand">{t("pricing.free_days", { days: p.free_storage_days })}</td></tr>
                  <tr><td className="font-semibold">{t("pricing.home_delivery")}</td><td className="text-right font-bold text-brand">{money(p.home_delivery_cents)}</td></tr>
                  {p.handling_cents > 0 && <tr><td className="font-semibold">{t("quote.handling")}</td><td className="text-right font-bold text-brand">{money(p.handling_cents)}</td></tr>}
                </tbody>
              </table>
            </Card>
          )}
          <Card title={t("pricing.how_title")}>
            <ul className="list-disc space-y-2 pl-5 text-sm text-stone-600">
              {[1, 2, 3, 4, 5].map((i) => <li key={i}>{t(`pricing.how_${i}`, { hours: p?.quote_validity_hours ?? 48 })}</li>)}
            </ul>
            {meta && <p className="mt-4 text-xs text-stone-500">{t("pricing.current_rate", { rate: rate(meta.rate_x10000) })}</p>}
          </Card>
          <Card title={t("pricing.payment_methods")}>
            <div className="flex flex-wrap gap-2">
              {["cash", "moncash", "natcash", "card", "transfer"].map((m) => (
                <span key={m} className="rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand">{t(`payment_method.${m}`)}</span>
              ))}
            </div>
          </Card>
        </div>
        <div className="lg:col-span-2">
          <Simulator compact />
        </div>
      </div>
    </>
  );
}
