import { useEffect, useState, type ComponentType } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { LogOut, Menu, Moon, Sun, X, ExternalLink } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSession } from "@/lib/session";
import { Logo, LanguageSwitcher } from "@/components/brand";
import { Loading, cx } from "@/components/ui";

export interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  perm?: string;
  end?: boolean;
}
export interface NavGroup {
  title?: string;
  items: NavItem[];
}

/** Sidebar application shell. `admin` enables the dark mode (reserved to the back-office). */
export default function AppShell({ groups, admin }: { groups: NavGroup[]; admin?: boolean }) {
  const { t } = useTranslation();
  const { me, meta, loading, logout, can } = useSession();
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(() => admin && localStorage.getItem("matuvu.admin.dark") === "1");
  const loc = useLocation();
  const nav = useNavigate();

  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    if (admin) localStorage.setItem("matuvu.admin.dark", dark ? "1" : "0");
  }, [dark, admin]);

  if (loading) return <Loading />;
  if (!me?.authenticated) return <Navigate to={`/connexion?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (admin && !me.is_staff) return <Navigate to="/espace-client" replace />;
  if (!admin && me.is_staff) return <Navigate to="/admin" replace />;

  const visible = groups
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || can(i.perm)) }))
    .filter((g) => g.items.length);

  const sidebar = (
    <aside className="flex h-full w-64 flex-col border-r border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-950">
      <div className="flex h-16 items-center justify-between px-4">
        <Link to="/">
          <Logo />
        </Link>
        <button className="rounded-lg p-1 lg:hidden" onClick={() => setOpen(false)} aria-label={t("common.close")}>
          <X className="h-5 w-5" />
        </button>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pb-6" aria-label={t("nav.main")}>
        {visible.map((g, gi) => (
          <div key={gi} className="mt-4">
            {g.title && <p className="mb-1 px-3 text-[11px] font-bold uppercase tracking-wider text-stone-400">{t(g.title)}</p>}
            {g.items.map((i) => (
              <NavLink
                key={i.to}
                to={i.to}
                end={i.end}
                className={({ isActive }) =>
                  cx(
                    "mb-0.5 flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
                    isActive
                      ? "bg-brand text-white shadow-sm dark:bg-brand"
                      : "text-stone-600 hover:bg-brand-50 hover:text-brand dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-white",
                  )
                }
              >
                <i.icon className="h-4 w-4 shrink-0" />
                {t(i.label)}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="border-t border-stone-200 p-3 text-xs text-stone-500 dark:border-stone-800">
        <p className="truncate font-semibold text-stone-700 dark:text-stone-200">{me.full_name}</p>
        <p className="truncate">{me.role?.name}</p>
      </div>
    </aside>
  );

  return (
    <div className={cx(admin && dark && "dark")}>
      <div className="flex min-h-screen bg-ivory text-anthracite dark:bg-stone-900 dark:text-stone-100">
        <div className="no-print sticky top-0 hidden h-screen lg:block">{sidebar}</div>
        {open && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div className="h-full">{sidebar}</div>
            <div className="flex-1 bg-black/40" onClick={() => setOpen(false)} />
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          {meta?.integrations?.mode === "demo" && (
            <div className="bg-champagne px-4 py-1 text-center text-xs font-semibold text-deep">{t("common.demo_banner")}</div>
          )}
          <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-stone-200 bg-white/90 px-4 backdrop-blur dark:border-stone-800 dark:bg-stone-950/90 sm:px-6">
            <button className="rounded-lg p-2 lg:hidden" onClick={() => setOpen(true)} aria-label={t("nav.menu")}>
              <Menu className="h-5 w-5" />
            </button>
            <p className="hidden text-sm font-semibold text-stone-500 sm:block">{admin ? t("nav.backoffice") : t("nav.my_space")}</p>
            <div className="flex items-center gap-2">
              <Link to="/" className="hidden items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-stone-500 hover:text-brand sm:inline-flex">
                <ExternalLink className="h-3.5 w-3.5" /> {t("nav.website")}
              </Link>
              <LanguageSwitcher compact />
              {admin && (
                <button
                  onClick={() => setDark(!dark)}
                  className="rounded-lg border border-stone-200 p-1.5 text-stone-600 hover:border-brand dark:border-stone-700 dark:text-stone-300"
                  aria-label={t("nav.dark_mode")}
                  title={t("nav.dark_mode")}
                >
                  {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                </button>
              )}
              <button
                onClick={async () => {
                  await logout();
                  nav("/");
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-stone-600 hover:bg-red-50 hover:text-red-700 dark:text-stone-300"
              >
                <LogOut className="h-4 w-4" /> <span className="hidden sm:inline">{t("nav.logout")}</span>
              </button>
            </div>
          </header>
          <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
            <Outlet />
          </main>
        </div>
      </div>
    </div>
  );
}
