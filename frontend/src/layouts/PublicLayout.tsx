import { useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { Menu, X, UserRound, LayoutDashboard, Phone, Mail, MapPin, MessageCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSession } from "@/lib/session";
import { Logo, LanguageSwitcher } from "@/components/brand";
import { Button, cx } from "@/components/ui";

const NAV = [
  ["/services", "nav.services"],
  ["/catalogue", "nav.catalog"],
  ["/boutique", "nav.shop"],
  ["/tarifs", "nav.pricing"],
  ["/suivi", "nav.tracking"],
  ["/a-propos", "nav.about"],
  ["/contact", "nav.contact"],
] as const;

export default function PublicLayout() {
  const { t } = useTranslation();
  const { me, meta } = useSession();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const c: Record<string, any> = meta?.company ?? {};
  const account = me?.authenticated ? (me.is_staff ? "/admin" : "/espace-client") : "/connexion";

  return (
    <div className="flex min-h-screen flex-col">
      {meta?.integrations?.mode === "demo" && (
        <div className="bg-champagne px-4 py-1 text-center text-xs font-semibold text-deep">{t("common.demo_banner")}</div>
      )}
      <header className="sticky top-0 z-40 border-b border-stone-200/70 bg-ivory/90 backdrop-blur">
        <div className="container-page flex h-16 items-center justify-between gap-4">
          <Link to="/" className="min-w-0 shrink" aria-label="MATUVU">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-1 lg:flex" aria-label={t("nav.main")}>
            {NAV.map(([to, key]) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  cx("rounded-lg px-3 py-2 text-sm font-medium transition", isActive ? "text-brand" : "text-stone-700 hover:text-brand")
                }
              >
                {t(key)}
              </NavLink>
            ))}
          </nav>
          <div className="flex shrink-0 items-center gap-2">
            <LanguageSwitcher compact />
            <Link to="/devis" className="hidden sm:block">
              <Button size="sm">{t("nav.quote")}</Button>
            </Link>
            <Link to={account} aria-label={t("nav.account")}>
              <Button size="sm" variant="outline" icon={me?.is_staff ? <LayoutDashboard className="h-4 w-4" /> : <UserRound className="h-4 w-4" />}>
                <span className="hidden md:inline">{me?.authenticated ? (me.is_staff ? t("nav.backoffice") : t("nav.my_space")) : t("nav.login")}</span>
              </Button>
            </Link>
            <button className="rounded-lg p-2 lg:hidden" onClick={() => setOpen(!open)} aria-label={t("nav.menu")} aria-expanded={open}>
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
        {open && (
          <nav className="border-t border-stone-200 bg-ivory lg:hidden" onClick={() => setOpen(false)}>
            <div className="container-page grid gap-1 py-3">
              {NAV.map(([to, key]) => (
                <NavLink key={to} to={to} className={({ isActive }) => cx("rounded-lg px-3 py-2 text-sm font-medium", isActive ? "bg-brand-50 text-brand" : "text-stone-700")}>
                  {t(key)}
                </NavLink>
              ))}
              <NavLink to="/devis" className="rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white">
                {t("nav.quote")}
              </NavLink>
            </div>
          </nav>
        )}
      </header>

      <main className="flex-1" key={loc.pathname}>
        <Outlet />
      </main>

      <footer className="mt-16 bg-deep text-ivory">
        <div className="container-page grid gap-10 py-12 md:grid-cols-4">
          <div className="md:col-span-2">
            <Logo light />
            <p className="mt-4 max-w-sm text-sm text-ivory/75">{t("footer.pitch")}</p>
            <div className="mt-4 h-1 w-16 rounded-full bg-champagne" />
          </div>
          <div>
            <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-champagne">{t("footer.contact")}</h3>
            <ul className="space-y-2 text-sm text-ivory/80">
              {(c.address || c.city) && (
                <li className="flex gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0" /> {[c.address, c.city].filter(Boolean).join(", ")}
                </li>
              )}
              {c.phone && (
                <li className="flex gap-2">
                  <Phone className="mt-0.5 h-4 w-4 shrink-0" /> {c.phone}
                </li>
              )}
              {c.whatsapp && (
                <li className="flex gap-2">
                  <MessageCircle className="mt-0.5 h-4 w-4 shrink-0" /> WhatsApp {c.whatsapp}
                </li>
              )}
              {c.email && (
                <li className="flex gap-2">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0" /> {c.email}
                </li>
              )}
              {c.opening_hours && <li className="text-ivory/60">{c.opening_hours}</li>}
            </ul>
          </div>
          <div>
            <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-champagne">{t("footer.info")}</h3>
            <ul className="space-y-2 text-sm text-ivory/80">
              <li><Link className="hover:text-champagne" to="/faq">{t("nav.faq")}</Link></li>
              <li><Link className="hover:text-champagne" to="/legal/cgv">{t("legal.cgv_title")}</Link></li>
              <li><Link className="hover:text-champagne" to="/legal/confidentialite">{t("legal.privacy_title")}</Link></li>
              <li><Link className="hover:text-champagne" to="/legal/mentions">{t("legal.notice_title")}</Link></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="container-page flex flex-wrap items-center justify-between gap-2 py-4 text-xs text-ivory/60">
            <span>© {new Date().getFullYear()} {c.name || "MATUVU"} — {t("footer.rights")}</span>
            <span>v{meta?.version}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
