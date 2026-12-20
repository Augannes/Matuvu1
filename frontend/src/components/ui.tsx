/** MATUVU UI kit (Tailwind, shadcn/ui-style primitives without external runtime dependency). */
import {
  cloneElement,
  forwardRef,
  isValidElement,
  useId,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { ChevronLeft, ChevronRight, Inbox, Loader2, Search, X, AlertCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { centsToInput, parseMoney } from "@/lib/format";

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

/* ------------------------------------------------------------------ buttons */
type Variant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "champagne";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-brand text-white hover:bg-deep shadow-sm",
  secondary: "bg-brand-50 text-brand hover:bg-brand-100 dark:bg-stone-800 dark:text-stone-100 dark:hover:bg-stone-700",
  outline: "border border-stone-300 bg-white text-anthracite hover:bg-stone-50 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 dark:hover:bg-stone-800",
  ghost: "text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800",
  danger: "bg-red-600 text-white hover:bg-red-700",
  champagne: "bg-champagne text-deep hover:brightness-95 shadow-sm",
};

interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button(
  { variant = "primary", size = "md", loading, icon, className, children, disabled, type = "button", ...rest },
  ref,
) {
  const sizes = { sm: "px-2.5 py-1.5 text-xs gap-1.5", md: "px-4 py-2 text-sm gap-2", lg: "px-6 py-3 text-base gap-2" };
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cx(
        "inline-flex items-center justify-center rounded-lg font-semibold transition disabled:cursor-not-allowed disabled:opacity-60",
        sizes[size],
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </button>
  );
});

/* ------------------------------------------------------------------ form fields */
export function Field({ label, hint, error, children, className, required }: {
  label?: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode; className?: string; required?: boolean;
}) {
  const autoId = useId();
  // Link the label to the control: reuse the child's id or give it one.
  let id: string | undefined;
  let control = children;
  if (isValidElement(children)) {
    const el = children as ReactElement<{ id?: string; "aria-describedby"?: string }>;
    id = el.props.id ?? `f${autoId.replace(/:/g, "")}`;
    control = cloneElement(el, { id, ...(hint || error ? { "aria-describedby": `${id}-help` } : {}) });
  }
  return (
    <div className={className}>
      {label && (
        <label className="label" htmlFor={id}>
          {label}
          {required && <span className="text-brand"> *</span>}
        </label>
      )}
      {control}
      {hint && !error && <p id={id ? `${id}-help` : undefined} className="mt-1 text-xs text-stone-500 dark:text-stone-400">{hint}</p>}
      {error && <p id={id ? `${id}-help` : undefined} className="mt-1 text-xs text-red-600" role="alert">{error}</p>}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx("input", className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, rows = 3, ...rest },
  ref,
) {
  return <textarea ref={ref} rows={rows} className={cx("input", className)} {...rest} />;
});

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cx("input pr-8", className)} {...rest}>
      {children}
    </select>
  );
}

/** Amount field: keeps the typed text, reports integer cents (null when invalid/empty). */
export function MoneyInput({ value, onChange, currency = "HTG", allowEmpty, ...rest }: {
  value: number | null | undefined; onChange: (cents: number | null) => void; currency?: string; allowEmpty?: boolean;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const { t } = useTranslation();
  const [text, setText] = useState(centsToInput(value));
  const last = useRef(value);
  const el = useRef<HTMLInputElement>(null);
  const invalid = text.trim() !== "" && parseMoney(text) === null;
  useEffect(() => {
    // External change (form reset, prefill): show it, unless it is the value we just emitted.
    if (value !== last.current) {
      setText(centsToInput(value));
      last.current = value;
    }
  }, [value]);
  useEffect(() => {
    // Invalid text is kept on screen and blocks the form's native submission instead of silently becoming 0.
    el.current?.setCustomValidity(invalid ? t("errors.payment.invalid_amount") : "");
  }, [invalid, t]);
  return (
    <div className="relative">
      <Input
        ref={el}
        inputMode="decimal"
        value={text}
        aria-invalid={invalid}
        className={cx("pr-14 text-right tabular-nums", invalid && "border-red-400")}
        onChange={(e) => {
          setText(e.target.value);
          const empty = e.target.value.trim() === "";
          const c = empty ? (allowEmpty ? null : 0) : parseMoney(e.target.value);
          if (!empty && c === null) return; // invalid: keep the last valid value upstream
          last.current = c;
          onChange(c);
        }}
        {...rest}
      />
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-semibold text-stone-400">{currency}</span>
    </div>
  );
}

export function Checkbox({ label, checked, onChange, disabled }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" className="h-4 w-4 rounded border-stone-300 accent-brand" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/* ------------------------------------------------------------------ layout bits */
export function Card({ children, className, title, actions, padded = true }: {
  children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode; padded?: boolean;
}) {
  return (
    <section className={cx("card", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-5 py-3.5 dark:border-stone-800">
          <h3 className="text-base font-bold text-deep dark:text-stone-100">{title}</h3>
          <div className="flex flex-wrap gap-2">{actions}</div>
        </header>
      )}
      <div className={padded ? "p-5" : ""}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-extrabold text-deep sm:text-3xl dark:text-stone-50">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, icon, tone = "brand", hint }: {
  label: ReactNode; value: ReactNode; icon?: ReactNode; tone?: "brand" | "champagne" | "green" | "amber" | "red"; hint?: ReactNode;
}) {
  const tones = {
    brand: "bg-brand-50 text-brand dark:bg-brand/20 dark:text-brand-200",
    champagne: "bg-champagne-50 text-[#8a6a3f] dark:bg-champagne/20 dark:text-champagne",
    green: "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300",
    amber: "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
    red: "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300",
  };
  return (
    <div className="card flex items-start gap-4 p-4">
      {icon && <div className={cx("rounded-xl p-2.5", tones[tone])}>{icon}</div>}
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-stone-500 dark:text-stone-400">{label}</p>
        <p className="mt-1 truncate font-display text-xl font-bold text-anthracite tabular-nums dark:text-stone-50">{value}</p>
        {hint && <p className="mt-0.5 text-xs text-stone-500">{hint}</p>}
      </div>
    </div>
  );
}

const STATUS_TONES: Record<string, string> = {
  new: "bg-sky-50 text-sky-700 ring-sky-200",
  in_review: "bg-sky-50 text-sky-700 ring-sky-200",
  draft: "bg-stone-100 text-stone-700 ring-stone-200",
  sent: "bg-amber-50 text-amber-800 ring-amber-200",
  pending: "bg-amber-50 text-amber-800 ring-amber-200",
  pending_payment: "bg-amber-50 text-amber-800 ring-amber-200",
  planned: "bg-amber-50 text-amber-800 ring-amber-200",
  open: "bg-amber-50 text-amber-800 ring-amber-200",
  quoted: "bg-violet-50 text-violet-700 ring-violet-200",
  accepted: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  confirmed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  paid: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  resolved: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  ready: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  delivered: "bg-brand-50 text-brand ring-brand-200",
  collected: "bg-brand-50 text-brand ring-brand-200",
  closed: "bg-stone-100 text-stone-600 ring-stone-200",
  purchased: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  shipped: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  at_forwarder: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  in_transit: "bg-blue-50 text-blue-700 ring-blue-200",
  customs: "bg-blue-50 text-blue-700 ring-blue-200",
  out: "bg-blue-50 text-blue-700 ring-blue-200",
  in_progress: "bg-blue-50 text-blue-700 ring-blue-200",
  arrived: "bg-teal-50 text-teal-700 ring-teal-200",
  expected: "bg-stone-100 text-stone-700 ring-stone-200",
  rejected: "bg-red-50 text-red-700 ring-red-200",
  cancelled: "bg-red-50 text-red-700 ring-red-200",
  expired: "bg-stone-100 text-stone-500 ring-stone-200",
  failed: "bg-red-50 text-red-700 ring-red-200",
};

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset", className)}>{children}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  return <Badge className={STATUS_TONES[status] ?? "bg-stone-100 text-stone-700 ring-stone-200"}>{t(`status.${status}`, { defaultValue: status })}</Badge>;
}

export function DemoBadge({ show }: { show?: boolean }) {
  const { t } = useTranslation();
  if (!show) return null;
  return <Badge className="ml-1 bg-champagne-50 text-[#8a6a3f] ring-champagne/40">{t("common.demo")}</Badge>;
}

/* ------------------------------------------------------------------ feedback */
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx("h-5 w-5 animate-spin text-brand", className)} aria-hidden />;
}

export function Loading({ label }: { label?: string }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-sm text-stone-500" role="status">
      <Spinner />
      {label ?? t("common.loading")}
    </div>
  );
}

export function Empty({ title, children, icon }: { title?: ReactNode; children?: ReactNode; icon?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <div className="rounded-full bg-brand-50 p-3 text-brand dark:bg-stone-800">{icon ?? <Inbox className="h-6 w-6" />}</div>
      <p className="font-semibold text-stone-700 dark:text-stone-200">{title ?? t("common.empty")}</p>
      {children && <div className="max-w-md text-sm text-stone-500">{children}</div>}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: ReactNode; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800" role="alert">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="flex-1">{message}</div>
      {onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          {t("common.retry")}
        </Button>
      )}
    </div>
  );
}

export function Notice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" | "demo" }) {
  const tones = {
    info: "border-sky-200 bg-sky-50 text-sky-900",
    warn: "border-amber-200 bg-amber-50 text-amber-900",
    demo: "border-champagne/50 bg-champagne-50 text-[#6b5130]",
  };
  return <div className={cx("rounded-xl border p-3 text-sm", tones[tone])}>{children}</div>;
}

/* ------------------------------------------------------------------ modal */
export function Modal({ open, onClose, title, children, footer, size = "md" }: {
  open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; size?: "sm" | "md" | "lg" | "xl";
}) {
  const { t } = useTranslation();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  const widths = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl", xl: "max-w-5xl" };
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className={cx("card flex max-h-[92vh] w-full flex-col rounded-b-none sm:rounded-2xl", widths[size])}>
        <div className="flex items-center justify-between border-b border-stone-100 px-5 py-4 dark:border-stone-800">
          <h2 className="text-lg font-bold text-deep dark:text-stone-50">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800" aria-label={t("common.close")}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-stone-100 px-5 py-3 dark:border-stone-800">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmButton({ children, message, onConfirm, variant = "outline", size = "sm", icon, confirmLabel, disabled }: {
  children: ReactNode; message: ReactNode; onConfirm: () => Promise<unknown> | void; variant?: Variant; size?: "sm" | "md"; icon?: ReactNode; confirmLabel?: string; disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button variant={variant} size={size} icon={icon} onClick={() => setOpen(true)} disabled={disabled}>
        {children}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={t("common.confirm_title")}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant={variant === "danger" ? "danger" : "primary"}
              loading={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onConfirm();
                  setOpen(false);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {confirmLabel ?? t("common.confirm")}
            </Button>
          </>
        }
      >
        <p className="text-sm text-stone-700 dark:text-stone-200">{message}</p>
      </Modal>
    </>
  );
}

/* ------------------------------------------------------------------ table */
export interface Column<T> {
  key: string;
  header: ReactNode;
  render?: (row: T) => ReactNode;
  className?: string;
  align?: "right" | "left" | "center";
}

export function DataTable<T extends { id?: number | string }>({ columns, rows, loading, onRowClick, empty }: {
  columns: Column<T>[]; rows: T[]; loading?: boolean; onRowClick?: (row: T) => void; empty?: ReactNode;
}) {
  if (loading && !rows.length) return <Loading />;
  if (!rows.length) return <>{empty ?? <Empty />}</>;
  return (
    <div className="overflow-x-auto">
      <table className="table-base min-w-full divide-y divide-stone-100 dark:divide-stone-800">
        <thead className="bg-stone-50/70 dark:bg-stone-800/40">
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={cx(c.align === "right" && "text-right", c.className)}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={cx("divide-y divide-stone-100 dark:divide-stone-800", loading && "opacity-60")}>
          {rows.map((r, i) => (
            <tr
              key={r.id ?? i}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={cx(onRowClick && "cursor-pointer hover:bg-brand-50/40 dark:hover:bg-stone-800/60")}
            >
              {columns.map((c) => (
                <td key={c.key} className={cx(c.align === "right" && "text-right tabular-nums", c.className)}>
                  {c.render ? c.render(r) : String((r as any)[c.key] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const { t } = useTranslation();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return <p className="px-4 py-3 text-xs text-stone-500">{t("common.results", { count: total })}</p>;
  return (
    <div className="flex items-center justify-between gap-2 border-t border-stone-100 px-4 py-3 text-xs text-stone-500 dark:border-stone-800">
      <span>{t("common.results", { count: total })}</span>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={t("common.previous")} icon={<ChevronLeft className="h-4 w-4" />} />
        <span>
          {page} / {pages}
        </span>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={t("common.next")} icon={<ChevronRight className="h-4 w-4" />} />
      </div>
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const { t } = useTranslation();
  return (
    <div className="relative w-full sm:w-72">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder ?? t("common.search")} className="pl-9" type="search" />
    </div>
  );
}

export function Tabs({ tabs, value, onChange }: { tabs: { key: string; label: ReactNode }[]; value: string; onChange: (k: string) => void }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto border-b border-stone-200 dark:border-stone-800" role="tablist">
      {tabs.map((tb) => (
        <button
          key={tb.key}
          role="tab"
          aria-selected={value === tb.key}
          onClick={() => onChange(tb.key)}
          className={cx(
            "whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold transition",
            value === tb.key ? "border-brand text-brand dark:border-champagne dark:text-champagne" : "border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200",
          )}
        >
          {tb.label}
        </button>
      ))}
    </div>
  );
}

export function DefinitionList({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {items.map(([k, v], i) => (
        <div key={i} className="min-w-0">
          <dt className="text-xs font-semibold uppercase tracking-wide text-stone-500">{k}</dt>
          <dd className="mt-0.5 break-words text-anthracite dark:text-stone-100">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ------------------------------------------------------------------ data hook */
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(loader, deps);
  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await run());
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [run]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, error, loading, reload, setData };
}
