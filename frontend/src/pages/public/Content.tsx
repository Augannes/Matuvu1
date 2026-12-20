import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight, BadgeCheck, Calculator, ClipboardCheck, CreditCard, Globe2, HandHeart, Laptop, MapPin, Package,
  PackageSearch, Plane, Search, ShieldCheck, Shirt, ShoppingBag, Store, Truck, Users, Wrench, ChevronDown, Building,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSession } from "@/lib/session";
import { money, percentFromBp } from "@/lib/format";
import { Button, Input, cx } from "@/components/ui";

function Section({ children, className, tone }: { children: React.ReactNode; className?: string; tone?: "white" | "ivory" }) {
  return (
    <section className={cx(tone === "white" ? "bg-white" : "", "py-16 sm:py-20", className)}>
      <div className="container-page">{children}</div>
    </section>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-champagne">{children}</p>;
}

export function PageHero({ title, subtitle, eyebrow }: { title: string; subtitle?: string; eyebrow?: string }) {
  return (
    <div className="relative overflow-hidden bg-gradient-to-br from-deep via-brand to-brand-700 text-ivory">
      <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-champagne/20 blur-3xl" />
      <div className="container-page relative py-14 sm:py-16">
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        <h1 className="max-w-3xl text-3xl font-extrabold sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-3 max-w-2xl text-ivory/80">{subtitle}</p>}
      </div>
    </div>
  );
}

function TrackBox() {
  const { t } = useTranslation();
  const [code, setCode] = useState("");
  const nav = useNavigate();
  return (
    <form
      className="flex w-full max-w-md gap-2 rounded-2xl bg-white/10 p-2 ring-1 ring-white/20 backdrop-blur"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim()) nav(`/suivi/${encodeURIComponent(code.trim())}`);
      }}
    >
      <label className="sr-only" htmlFor="track-home">{t("tracking.code")}</label>
      <Input id="track-home" value={code} onChange={(e) => setCode(e.target.value)} placeholder={t("tracking.placeholder")} className="border-0 bg-white/95" />
      <Button type="submit" variant="champagne" icon={<Search className="h-4 w-4" />}>
        {t("tracking.track")}
      </Button>
    </form>
  );
}

export function Home() {
  const { t } = useTranslation();
  const { meta } = useSession();
  const p = meta?.pricing;
  const steps = [
    { icon: PackageSearch, k: "1" },
    { icon: ClipboardCheck, k: "2" },
    { icon: CreditCard, k: "3" },
    { icon: Plane, k: "4" },
    { icon: Package, k: "5" },
    { icon: Truck, k: "6" },
  ];
  const reasons = [
    { icon: CreditCard, k: "gourdes" },
    { icon: Calculator, k: "transparent" },
    { icon: HandHeart, k: "support" },
    { icon: MapPin, k: "local" },
  ];
  return (
    <>
      <div className="relative overflow-hidden bg-gradient-to-br from-deep via-brand to-brand-700 text-ivory">
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-champagne/25 blur-3xl" />
        <div className="absolute -bottom-40 -left-20 h-96 w-96 rounded-full bg-black/20 blur-3xl" />
        <div className="container-page relative grid items-center gap-12 py-16 sm:py-24 lg:grid-cols-2">
          <div>
            <Eyebrow>{t("home.eyebrow")}</Eyebrow>
            <h1 className="text-4xl font-extrabold leading-tight sm:text-5xl">{t("home.title")}</h1>
            <p className="mt-5 max-w-xl text-lg text-ivory/85">{t("home.subtitle")}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/devis">
                <Button size="lg" variant="champagne" icon={<ArrowRight className="h-5 w-5" />}>
                  {t("home.cta_quote")}
                </Button>
              </Link>
              <Link to="/boutique">
                <Button size="lg" variant="outline" className="border-white/40! bg-transparent! text-ivory! hover:bg-white/10!">
                  {t("home.cta_shop")}
                </Button>
              </Link>
            </div>
            <div className="mt-8">
              <TrackBox />
            </div>
          </div>
          <div className="hidden lg:block">
            <div className="relative mx-auto max-w-md rounded-3xl bg-ivory p-6 text-anthracite shadow-2xl">
              <div className="flex items-center justify-between">
                <p className="font-display text-sm font-bold text-brand">{t("home.card_title")}</p>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">{t("status.ready")}</span>
              </div>
              <div className="mt-4 space-y-2 text-sm">
                {[
                  [t("quote.merchandise"), "13 050,00 HTG"],
                  [t("quote.commission") + " (10 %)", "1 305,00 HTG"],
                  [t("quote.transport") + " (3 lb)", "1 950,00 HTG"],
                  [t("quote.customs"), "1 000,00 HTG"],
                ].map(([a, b]) => (
                  <div key={a} className="flex justify-between border-b border-stone-100 pb-2">
                    <span className="text-stone-500">{a}</span>
                    <span className="font-semibold tabular-nums">{b}</span>
                  </div>
                ))}
                <div className="flex justify-between pt-1 font-display text-lg font-extrabold text-deep">
                  <span>{t("quote.total")}</span>
                  <span>17 305,00 HTG</span>
                </div>
              </div>
              <p className="mt-4 rounded-xl bg-champagne-50 p-3 text-xs text-[#6b5130]">{t("home.card_note")}</p>
            </div>
          </div>
        </div>
      </div>

      <Section>
        <div className="mx-auto max-w-2xl text-center">
          <Eyebrow>{t("home.how_eyebrow")}</Eyebrow>
          <h2 className="text-3xl font-extrabold text-deep">{t("home.how_title")}</h2>
        </div>
        <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {steps.map(({ icon: Icon, k }) => (
            <li key={k} className="card relative p-6">
              <span className="absolute right-5 top-4 font-display text-4xl font-extrabold text-brand-100">{k}</span>
              <div className="mb-4 inline-flex rounded-xl bg-brand-50 p-3 text-brand">
                <Icon className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-bold text-deep">{t(`home.step${k}_title`)}</h3>
              <p className="mt-2 text-sm text-stone-600">{t(`home.step${k}_text`)}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section tone="white">
        <div className="grid items-start gap-12 lg:grid-cols-2">
          <div>
            <Eyebrow>{t("home.why_eyebrow")}</Eyebrow>
            <h2 className="text-3xl font-extrabold text-deep">{t("home.why_title")}</h2>
            <p className="mt-4 text-stone-600">{t("home.why_text")}</p>
            <Link to="/services" className="mt-6 inline-flex items-center gap-2 font-semibold text-brand hover:underline">
              {t("home.see_services")} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {reasons.map(({ icon: Icon, k }) => (
              <div key={k} className="rounded-2xl border border-stone-200 p-5">
                <Icon className="h-6 w-6 text-champagne" />
                <h3 className="mt-3 font-bold text-deep">{t(`home.reason_${k}_title`)}</h3>
                <p className="mt-1 text-sm text-stone-600">{t(`home.reason_${k}_text`)}</p>
              </div>
            ))}
          </div>
        </div>
      </Section>

      {p && (
        <Section>
          <div className="grid gap-6 md:grid-cols-3">
            {(["individual", "entrepreneur", "institution"] as const).map((k) => (
              <div key={k} className={cx("card p-6", k === "entrepreneur" && "ring-2 ring-champagne")}>
                <p className="text-sm font-semibold uppercase tracking-wide text-stone-500">{t(`client_type.${k}`)}</p>
                <p className="mt-3 font-display text-3xl font-extrabold text-brand">
                  {percentFromBp(p[k].bp)}
                  {p[k].fixed_cents > 0 && <span className="text-lg text-deep"> + {money(p[k].fixed_cents)}</span>}
                </p>
                <p className="mt-2 text-sm text-stone-600">{t(`pricing.tier_${k}`)}</p>
              </div>
            ))}
          </div>
          <div className="mt-6 text-center">
            <Link to="/tarifs" className="inline-flex items-center gap-2 font-semibold text-brand hover:underline">
              {t("home.see_pricing")} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </Section>
      )}

      <Section className="pt-0">
        <div className="relative overflow-hidden rounded-3xl bg-anthracite p-8 text-ivory sm:p-12">
          <div className="absolute -right-10 -top-10 h-56 w-56 rounded-full bg-brand/40 blur-2xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-6">
            <div className="max-w-xl">
              <h2 className="text-2xl font-extrabold sm:text-3xl">{t("home.final_title")}</h2>
              <p className="mt-2 text-ivory/75">{t("home.final_text")}</p>
            </div>
            <Link to="/devis">
              <Button size="lg" variant="champagne">{t("home.cta_quote")}</Button>
            </Link>
          </div>
        </div>
      </Section>
    </>
  );
}

export function About() {
  const { t } = useTranslation();
  return (
    <>
      <PageHero eyebrow={t("nav.about")} title={t("about.title")} subtitle={t("about.subtitle")} />
      <Section>
        <div className="grid gap-12 lg:grid-cols-3">
          <div className="space-y-4 text-stone-700 lg:col-span-2">
            <p>{t("about.p1")}</p>
            <p>{t("about.p2")}</p>
            <p>{t("about.p3")}</p>
            <h2 className="pt-4 text-2xl font-extrabold text-deep">{t("about.mission_title")}</h2>
            <p>{t("about.mission")}</p>
          </div>
          <aside className="card h-fit space-y-4 p-6">
            {[ShieldCheck, BadgeCheck, Users].map((Icon, i) => (
              <div key={i} className="flex gap-3">
                <Icon className="h-5 w-5 shrink-0 text-brand" />
                <div>
                  <p className="font-semibold text-deep">{t(`about.value${i + 1}_title`)}</p>
                  <p className="text-sm text-stone-600">{t(`about.value${i + 1}_text`)}</p>
                </div>
              </div>
            ))}
          </aside>
        </div>
      </Section>
    </>
  );
}

export function Services() {
  const { t } = useTranslation();
  const items = [
    { icon: ShoppingBag, k: "purchase" },
    { icon: Building, k: "sourcing" },
    { icon: Plane, k: "transport" },
    { icon: Truck, k: "delivery" },
    { icon: Store, k: "shop" },
    { icon: Wrench, k: "aftersales" },
  ];
  return (
    <>
      <PageHero eyebrow={t("nav.services")} title={t("services.title")} subtitle={t("services.subtitle")} />
      <Section>
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {items.map(({ icon: Icon, k }) => (
            <article key={k} className="card flex flex-col p-6">
              <div className="mb-4 inline-flex w-fit rounded-xl bg-brand-50 p-3 text-brand">
                <Icon className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-bold text-deep">{t(`services.${k}_title`)}</h2>
              <p className="mt-2 flex-1 text-sm text-stone-600">{t(`services.${k}_text`)}</p>
              <p className="mt-4 text-sm font-semibold text-champagne">{t(`services.${k}_price`)}</p>
            </article>
          ))}
        </div>
        <div className="mt-10 text-center">
          <Link to="/devis">
            <Button size="lg">{t("home.cta_quote")}</Button>
          </Link>
        </div>
      </Section>
    </>
  );
}

export function Catalog() {
  const { t } = useTranslation();
  const categories = [
    { icon: Shirt, k: "fashion" },
    { icon: Laptop, k: "electronics" },
    { icon: Wrench, k: "parts" },
    { icon: Store, k: "stock" },
    { icon: Building, k: "institution" },
    { icon: Globe2, k: "other" },
  ];
  const platforms = ["Amazon", "Walmart", "eBay", "Shein", "Temu", "AliExpress"];
  return (
    <>
      <PageHero eyebrow={t("nav.catalog")} title={t("catalog.title")} subtitle={t("catalog.subtitle")} />
      <Section>
        <h2 className="text-2xl font-extrabold text-deep">{t("catalog.categories")}</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map(({ icon: Icon, k }) => (
            <div key={k} className="card flex gap-4 p-5">
              <Icon className="h-6 w-6 shrink-0 text-brand" />
              <div>
                <h3 className="font-bold text-deep">{t(`catalog.cat_${k}`)}</h3>
                <p className="text-sm text-stone-600">{t(`catalog.cat_${k}_text`)}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-12 grid gap-8 lg:grid-cols-2">
          <div className="card p-6">
            <h2 className="text-xl font-extrabold text-deep">{t("catalog.platforms_title")}</h2>
            <p className="mt-2 text-sm text-stone-600">{t("catalog.platforms_text")}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {platforms.map((p) => (
                <span key={p} className="rounded-full border border-stone-200 bg-ivory px-3 py-1 text-sm font-semibold text-stone-700">{p}</span>
              ))}
            </div>
            <p className="mt-4 text-xs text-stone-500">{t("catalog.platforms_note")}</p>
          </div>
          <div className="card p-6">
            <h2 className="text-xl font-extrabold text-deep">{t("catalog.restricted_title")}</h2>
            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-stone-600">
              {[1, 2, 3, 4].map((i) => <li key={i}>{t(`catalog.restricted_${i}`)}</li>)}
            </ul>
          </div>
        </div>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <Link to="/devis"><Button size="lg">{t("catalog.cta")}</Button></Link>
          <Link to="/tarifs"><Button size="lg" variant="outline">{t("pricing.simulator")}</Button></Link>
        </div>
      </Section>
    </>
  );
}

export function Faq() {
  const { t } = useTranslation();
  const [open, setOpen] = useState<number | null>(0);
  const items = Array.from({ length: 10 }, (_, i) => i + 1);
  return (
    <>
      <PageHero eyebrow="FAQ" title={t("faq.title")} subtitle={t("faq.subtitle")} />
      <Section>
        <div className="mx-auto max-w-3xl divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-white">
          {items.map((i) => (
            <div key={i}>
              <button className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-semibold text-deep" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
                {t(`faq.q${i}`)}
                <ChevronDown className={cx("h-5 w-5 shrink-0 transition", open === i && "rotate-180")} />
              </button>
              {open === i && <p className="px-5 pb-5 text-sm leading-relaxed text-stone-600">{t(`faq.a${i}`)}</p>}
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}

export function Legal() {
  const { page } = useParams();
  const { t } = useTranslation();
  const { meta } = useSession();
  const key = page === "confidentialite" ? "privacy" : page === "mentions" ? "notice" : "cgv";
  const c: Record<string, any> = meta?.company ?? {};
  const sections = t(`legal.${key}_sections`, { returnObjects: true, company: c.name || "MATUVU" }) as unknown as { h: string; p: string }[];
  return (
    <>
      <PageHero title={t(`legal.${key}_title`)} subtitle={t("legal.updated")} />
      <Section>
        <article className="prose-legal mx-auto max-w-3xl">
          {key === "notice" && (
            <div className="card mb-6 p-5 text-sm">
              <p><strong>{c.legal_name || c.name}</strong></p>
              <p>{[c.address, c.city].filter(Boolean).join(", ")}</p>
              {c.phone && <p>{t("fields.phone")} : {c.phone}</p>}
              {c.email && <p>{t("fields.email")} : {c.email}</p>}
              {c.nif && <p>NIF : {c.nif}</p>}
            </div>
          )}
          {Array.isArray(sections) && sections.map((s, i) => (
            <section key={i}>
              <h2>{s.h}</h2>
              <p>{s.p}</p>
            </section>
          ))}
          {c.legal_notes && <p className="mt-6 whitespace-pre-line text-sm text-stone-600">{c.legal_notes}</p>}
        </article>
      </Section>
    </>
  );
}
