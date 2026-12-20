import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { CheckCircle2, AlertTriangle, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ApiError } from "./api";

type Kind = "success" | "error";
interface Toast {
  id: number;
  kind: Kind;
  text: string;
}

const ToastCtx = createContext<{ push: (kind: Kind, text: string) => void } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((kind: Kind, text: string) => {
    const id = Date.now() + Math.random();
    setItems((l) => [...l, { id, kind, text }]);
    setTimeout(() => setItems((l) => l.filter((x) => x.id !== id)), kind === "error" ? 7000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="no-print pointer-events-none fixed inset-x-0 bottom-4 z-[100] flex flex-col items-center gap-2 px-4" aria-live="polite">
        {items.map((t) => (
          <div
            key={t.id}
            role={t.kind === "error" ? "alert" : "status"}
            className={`pointer-events-auto flex max-w-lg items-start gap-3 rounded-xl px-4 py-3 text-sm shadow-lg ring-1 ${
              t.kind === "success" ? "bg-white text-emerald-800 ring-emerald-200" : "bg-white text-red-800 ring-red-200"
            }`}
          >
            {t.kind === "success" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
            <span className="flex-1">{t.text}</span>
            <button className="text-stone-400 hover:text-stone-700" onClick={() => setItems((l) => l.filter((x) => x.id !== t.id))} aria-label="close">
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/** Returns helpers to show success / translated error messages. */
export function useToast() {
  const ctx = useContext(ToastCtx);
  const { t } = useTranslation();
  if (!ctx) throw new Error("ToastProvider missing");
  const errorText = (err: unknown): string => {
    if (err instanceof ApiError) {
      if (err.detail === "validation.error" && err.fields.length) {
        const f = err.fields[0];
        return t("errors.validation_field", { field: t(`fields.${f.field.split(".").pop()}`, { defaultValue: f.field }) });
      }
      const base = err.detail.split(":")[0];
      return t(`errors.${base}`, { defaultValue: t("errors.generic", { code: err.detail }), ...err.params });
    }
    return t("errors.generic", { code: String(err) });
  };
  return {
    success: (text: string) => ctx.push("success", text),
    error: (err: unknown) => ctx.push("error", errorText(err)),
    /** Show an already-translated error message. */
    fail: (text: string) => ctx.push("error", text),
    errorText,
  };
}
