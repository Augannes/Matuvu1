import { Globe } from "lucide-react";
import { useTranslation } from "react-i18next";
import { LANGUAGES } from "@/lib/i18n";
import { useSession } from "@/lib/session";
import { cx } from "./ui";

/** Official logo when uploaded in Settings, otherwise the MATUVU wordmark. */
export function Logo({ className, light }: { className?: string; light?: boolean }) {
  const { meta } = useSession();
  if (meta?.company?.has_logo) {
    return <img src="/api/logo" alt={meta.company.name || "MATUVU"} className={cx("h-10 w-auto object-contain", className)} />;
  }
  return (
    <span className={cx("inline-flex min-w-0 max-w-full items-center gap-2", className)}>
      <svg viewBox="0 0 64 64" className="h-9 w-9 shrink-0" aria-hidden>
        <rect width="64" height="64" rx="14" fill={light ? "#FAF7F2" : "#793B4C"} />
        <path d="M14 46V18h7l11 15 11-15h7v28h-7V30l-11 14-11-14v16z" fill={light ? "#793B4C" : "#FAF7F2"} />
        <rect x="14" y="50" width="36" height="3" rx="1.5" fill="#C8A57A" />
      </svg>
      <span title={meta?.company?.name || "MATUVU"} className={cx("truncate font-display text-xl font-extrabold tracking-tight", light ? "text-ivory" : "text-brand dark:text-ivory")}>
        {(meta?.company?.name || "MATUVU").toUpperCase()}
      </span>
    </span>
  );
}

export function LanguageSwitcher({ compact, className }: { compact?: boolean; className?: string }) {
  const { i18n, t } = useTranslation();
  return (
    <label className={cx("relative inline-flex items-center", className)}>
      <span className="sr-only">{t("common.language")}</span>
      <Globe className="pointer-events-none absolute left-2 h-4 w-4 text-stone-400" />
      <select
        value={i18n.language}
        onChange={(e) => i18n.changeLanguage(e.target.value)}
        className="appearance-none rounded-lg border border-stone-200 bg-white/80 py-1.5 pl-7 pr-2 text-xs font-semibold text-stone-700 hover:border-brand focus:outline-none dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code}>
            {compact ? l.short : l.label}
          </option>
        ))}
      </select>
    </label>
  );
}
