import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Building2, Check, Coins, ImagePlus, ShieldCheck, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { Button, Card, Checkbox, Field, Input, MoneyInput, Notice, Select, Textarea, cx } from "@/components/ui";
import { Logo, LanguageSwitcher } from "@/components/brand";

/** First-run wizard: company, pricing, first administrator, optional demo data. */
export default function Setup() {
  const { t, i18n } = useTranslation();
  const { me, meta, setMe, refreshMeta } = useSession();
  const toast = useToast();
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [logo, setLogo] = useState<File | null>(null);
  const [company, setCompany] = useState({
    name: "MATUVU", legal_name: "MATUVU — Entreprise individuelle", address: "Delmas", city: "Delmas, Ouest, Haïti",
    phone: "", whatsapp: "", email: "", website: "", nif: "", patente: "", default_language: i18n.language,
    opening_hours: "Lundi – Samedi, 9 h – 17 h", legal_notes: "",
  });
  const p0 = meta?.pricing ?? {};
  const [pricing, setPricing] = useState({
    individual_bp: p0.individual?.bp ?? 1000, individual_fixed: p0.individual?.fixed_cents ?? 0,
    entrepreneur_bp: p0.entrepreneur?.bp ?? 700, entrepreneur_fixed: p0.entrepreneur?.fixed_cents ?? 100000,
    institution_bp: p0.institution?.bp ?? 600, institution_fixed: p0.institution?.fixed_cents ?? 150000,
    transport: p0.transport_per_lb_cents ?? 65000, delivery: p0.home_delivery_cents ?? 50000, storage_days: p0.free_storage_days ?? 7,
    validity: p0.quote_validity_hours ?? 48, rate: "130,50",
  });
  const [admin, setAdmin] = useState({ full_name: "", email: "", phone: "", password: "", confirm: "" });
  const [demo, setDemo] = useState(false);

  if (meta?.setup_complete) return <Navigate to={me?.authenticated && me.is_staff ? "/admin" : "/"} replace />;

  const steps = [
    { icon: Building2, label: t("setup.step_company") },
    { icon: Coins, label: t("setup.step_pricing") },
    { icon: ShieldCheck, label: t("setup.step_admin") },
    { icon: Sparkles, label: t("setup.step_finish") },
  ];
  const sc = (k: string, v: string) => setCompany((c) => ({ ...c, [k]: v }));
  const rateX = Math.round(parseFloat(pricing.rate.replace(",", ".")) * 10000);
  const adminValid = admin.full_name.length >= 2 && /\S+@\S+/.test(admin.email) && admin.password.length >= 8 && admin.password === admin.confirm;

  const submit = async () => {
    setBusy(true);
    try {
      const res = await api.post("/api/setup", {
        company: Object.fromEntries(Object.entries(company).map(([k, v]) => [k, v === "" ? null : v])),
        pricing: {
          individual: { bp: pricing.individual_bp, fixed_cents: pricing.individual_fixed },
          entrepreneur: { bp: pricing.entrepreneur_bp, fixed_cents: pricing.entrepreneur_fixed },
          institution: { bp: pricing.institution_bp, fixed_cents: pricing.institution_fixed },
          transport_per_lb_cents: pricing.transport, home_delivery_cents: pricing.delivery,
          free_storage_days: Number(pricing.storage_days), quote_validity_hours: Number(pricing.validity),
        },
        admin: { full_name: admin.full_name, email: admin.email, phone: admin.phone || null, password: admin.password },
        rate_x10000: Number.isFinite(rateX) ? rateX : null,
        load_demo: demo,
      });
      setMe(res);
      if (logo) {
        try { await api.upload("/api/admin/settings/logo", logo); } catch (e) { toast.error(e); }
      }
      await refreshMeta();
      toast.success(t("setup.done"));
      nav("/admin", { replace: true });
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  };

  const tier = (k: "individual" | "entrepreneur" | "institution") => (
    <div className="grid grid-cols-2 gap-3 rounded-xl border border-stone-200 p-3">
      <p className="col-span-2 text-sm font-bold text-deep">{t(`client_type.${k}`)}</p>
      <Field label={t("setup.percent")}>
        <Input inputMode="decimal" value={(pricing[`${k}_bp`] / 100).toString().replace(".", ",")}
          onChange={(e) => { const v = Math.round(parseFloat(e.target.value.replace(",", ".")) * 100); if (Number.isFinite(v)) setPricing({ ...pricing, [`${k}_bp`]: v }); }} />
      </Field>
      <Field label={t("setup.fixed_fee")}>
        <MoneyInput value={pricing[`${k}_fixed`]} onChange={(v) => setPricing({ ...pricing, [`${k}_fixed`]: v ?? 0 })} />
      </Field>
    </div>
  );

  return (
    <div className="min-h-screen bg-ivory">
      <header className="border-b border-stone-200 bg-white">
        <div className="container-page flex h-16 items-center justify-between">
          <Logo />
          <LanguageSwitcher />
        </div>
      </header>
      <div className="container-page max-w-4xl py-10">
        <h1 className="text-3xl font-extrabold text-deep">{t("setup.title")}</h1>
        <p className="mt-2 text-stone-600">{t("setup.subtitle")}</p>
        <ol className="mt-8 grid grid-cols-4 gap-2">
          {steps.map((s, i) => (
            <li key={i} className={cx("flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold sm:text-sm", i === step ? "border-brand bg-brand text-white" : i < step ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-stone-200 bg-white text-stone-500")}>
              {i < step ? <Check className="h-4 w-4" /> : <s.icon className="h-4 w-4" />}
              <span className="hidden sm:inline">{s.label}</span>
            </li>
          ))}
        </ol>

        <Card className="mt-6">
          {step === 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Notice>{t("setup.prefilled")}</Notice>
              <div />
              <Field label={t("fields.company_name")} required><Input value={company.name} onChange={(e) => sc("name", e.target.value)} /></Field>
              <Field label={t("fields.legal_name")}><Input value={company.legal_name} onChange={(e) => sc("legal_name", e.target.value)} /></Field>
              <Field label={t("fields.address")}><Input value={company.address} onChange={(e) => sc("address", e.target.value)} /></Field>
              <Field label={t("fields.city")}><Input value={company.city} onChange={(e) => sc("city", e.target.value)} /></Field>
              <Field label={t("fields.phone")}><Input type="tel" value={company.phone} onChange={(e) => sc("phone", e.target.value)} /></Field>
              <Field label={t("fields.whatsapp")}><Input type="tel" value={company.whatsapp} onChange={(e) => sc("whatsapp", e.target.value)} /></Field>
              <Field label={t("fields.email_pro")}><Input type="email" value={company.email} onChange={(e) => sc("email", e.target.value)} /></Field>
              <Field label={t("fields.website")}><Input value={company.website} onChange={(e) => sc("website", e.target.value)} /></Field>
              <Field label="NIF"><Input value={company.nif} onChange={(e) => sc("nif", e.target.value)} /></Field>
              <Field label={t("fields.patente")}><Input value={company.patente} onChange={(e) => sc("patente", e.target.value)} /></Field>
              <Field label={t("fields.currency")}><Select value="HTG" disabled><option>HTG — Gourde haïtienne</option></Select></Field>
              <Field label={t("fields.default_language")}>
                <Select value={company.default_language} onChange={(e) => sc("default_language", e.target.value)}>
                  <option value="fr">Français</option><option value="ht">Kreyòl ayisyen</option><option value="en">English</option>
                </Select>
              </Field>
              <Field label={t("fields.opening_hours")} className="sm:col-span-2"><Input value={company.opening_hours} onChange={(e) => sc("opening_hours", e.target.value)} /></Field>
              <Field label={t("fields.legal_notes")} className="sm:col-span-2"><Textarea value={company.legal_notes} onChange={(e) => sc("legal_notes", e.target.value)} /></Field>
              <Field label={t("fields.logo")} hint={t("setup.logo_hint")} className="sm:col-span-2">
                <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-stone-300 bg-white px-4 py-3 text-sm text-stone-600 hover:border-brand">
                  <ImagePlus className="h-5 w-5 text-brand" /> {logo ? logo.name : t("setup.choose_logo")}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => setLogo(e.target.files?.[0] ?? null)} />
                </label>
              </Field>
            </div>
          )}
          {step === 1 && (
            <div className="grid gap-4">
              <Notice>{t("setup.pricing_note")}</Notice>
              <div className="grid gap-3 md:grid-cols-3">{tier("individual")}{tier("entrepreneur")}{tier("institution")}</div>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label={t("pricing.transport") + " / lb"}><MoneyInput value={pricing.transport} onChange={(v) => setPricing({ ...pricing, transport: v ?? 0 })} /></Field>
                <Field label={t("pricing.home_delivery")}><MoneyInput value={pricing.delivery} onChange={(v) => setPricing({ ...pricing, delivery: v ?? 0 })} /></Field>
                <Field label={t("setup.storage_days")}><Input type="number" min={0} value={pricing.storage_days} onChange={(e) => setPricing({ ...pricing, storage_days: Number(e.target.value) })} /></Field>
                <Field label={t("setup.validity_hours")}><Input type="number" min={1} value={pricing.validity} onChange={(e) => setPricing({ ...pricing, validity: Number(e.target.value) })} /></Field>
                <Field label={t("setup.rate")} hint={t("setup.rate_hint")}><Input inputMode="decimal" value={pricing.rate} onChange={(e) => setPricing({ ...pricing, rate: e.target.value })} /></Field>
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Notice>{t("setup.admin_note")}</Notice>
              <div />
              <Field label={t("fields.full_name")} required><Input value={admin.full_name} onChange={(e) => setAdmin({ ...admin, full_name: e.target.value })} /></Field>
              <Field label={t("fields.phone")}><Input type="tel" value={admin.phone} onChange={(e) => setAdmin({ ...admin, phone: e.target.value })} /></Field>
              <Field label={t("fields.email")} required className="sm:col-span-2"><Input type="email" autoComplete="username" value={admin.email} onChange={(e) => setAdmin({ ...admin, email: e.target.value })} /></Field>
              <Field label={t("fields.password")} hint={t("auth.password_rules")} required><Input type="password" autoComplete="new-password" value={admin.password} onChange={(e) => setAdmin({ ...admin, password: e.target.value })} /></Field>
              <Field label={t("fields.password_confirm")} required error={admin.confirm && admin.confirm !== admin.password ? t("auth.password_mismatch") : undefined}>
                <Input type="password" autoComplete="new-password" value={admin.confirm} onChange={(e) => setAdmin({ ...admin, confirm: e.target.value })} />
              </Field>
            </div>
          )}
          {step === 3 && (
            <div className="space-y-4">
              <p className="text-sm text-stone-700">{t("setup.summary", { company: company.name, email: admin.email })}</p>
              <div className="rounded-xl border border-stone-200 p-4">
                <Checkbox label={t("setup.load_demo")} checked={demo} onChange={setDemo} />
                <p className="mt-1 pl-6 text-xs text-stone-500">{t("setup.load_demo_hint")}</p>
              </div>
            </div>
          )}
          <div className="mt-6 flex justify-between border-t border-stone-100 pt-4">
            <Button variant="ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>{t("common.back")}</Button>
            {step < 3 ? (
              <Button onClick={() => setStep(step + 1)} disabled={(step === 0 && !company.name) || (step === 2 && !adminValid)}>{t("common.next")}</Button>
            ) : (
              <Button onClick={submit} loading={busy} disabled={!adminValid}>{t("setup.finish")}</Button>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
