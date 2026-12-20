/** Shared back-office building blocks: paginated lists, spec-driven forms, pickers, exports. */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { FileSpreadsheet, FileText, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api, download, qs, type Page } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import {
  Button, Card, Checkbox, DataTable, ErrorBox, Field, Input, Modal, MoneyInput, PageHeader, Pagination, SearchInput,
  Select, Textarea, cx, useLoad, type Column,
} from "@/components/ui";

/* ------------------------------------------------------------------ paged list */
export function usePaged<T = any>(endpoint: string, extra: Record<string, string | number | undefined> = {}) {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const h = setTimeout(() => setDebounced(q), 300);
    return () => clearTimeout(h);
  }, [q]);
  const key = JSON.stringify(extra);
  useEffect(() => setPage(1), [debounced, key]);
  const load = useLoad(() => api.get<Page<T>>(`${endpoint}${qs({ q: debounced, page, page_size: 25, ...extra })}`), [endpoint, debounced, page, key]);
  return { ...load, page, setPage, q, setQ };
}

export function ExportButtons({ entity }: { entity: string }) {
  const { can } = useSession();
  const toast = useToast();
  if (!can("reports.export")) return null;
  const run = (fmt: string) => download(`/api/admin/exports/${entity}?fmt=${fmt}`, `${entity}.${fmt}`).catch(toast.error);
  return (
    <>
      <Button variant="outline" size="sm" icon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => run("xlsx")}>Excel</Button>
      <Button variant="outline" size="sm" icon={<FileText className="h-4 w-4" />} onClick={() => run("csv")}>CSV</Button>
    </>
  );
}

export function ListPage<T extends { id: number }>({
  title, subtitle, endpoint, columns, statuses, onRowClick, actions, exportEntity, filters, toolbar, reloadKey,
}: {
  title: ReactNode; subtitle?: ReactNode; endpoint: string; columns: Column<T>[]; statuses?: string[]; onRowClick?: (r: T) => void;
  actions?: ReactNode; exportEntity?: string; filters?: Record<string, string | number | undefined>; toolbar?: ReactNode; reloadKey?: number;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState("");
  const list = usePaged<T>(endpoint, { status: status || undefined, ...(filters ?? {}) });
  useEffect(() => {
    if (reloadKey) list.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} actions={<>{exportEntity && <ExportButtons entity={exportEntity} />}{actions}</>} />
      <Card padded={false}>
        <div className="flex flex-wrap items-center gap-3 border-b border-stone-100 p-3 dark:border-stone-800">
          <SearchInput value={list.q} onChange={list.setQ} />
          {statuses && (
            <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto" aria-label={t("fields.status")}>
              <option value="">{t("common.all_statuses")}</option>
              {statuses.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
            </Select>
          )}
          {toolbar}
        </div>
        {list.error ? <div className="p-4"><ErrorBox message={t("errors.load")} onRetry={list.reload} /></div> : (
          <>
            <DataTable rows={list.data?.items ?? []} loading={list.loading} columns={columns} onRowClick={onRowClick} />
            {list.data && <Pagination page={list.page} pageSize={25} total={list.data.total} onPage={list.setPage} />}
          </>
        )}
      </Card>
    </>
  );
}

/* ------------------------------------------------------------------ pickers */
export function ClientPicker({ value, onChange, required }: { value: number | null; onChange: (id: number | null, c?: any) => void; required?: boolean }) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState<any[]>([]);
  useEffect(() => {
    const h = setTimeout(() => api.get<any[]>(`/api/admin/lookup/clients${qs({ q })}`).then(setOpts).catch(() => setOpts([])), 250);
    return () => clearTimeout(h);
  }, [q]);
  const [selected, setSelected] = useState<any>(null);
  useEffect(() => {
    if (value && !selected) api.get(`/api/admin/clients/${value}`).then(setSelected).catch(() => undefined);
  }, [value, selected]);
  return (
    <div className="space-y-2">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("common.search_client")} />
      <Select required={required} value={value ?? ""} onChange={(e) => {
        const id = e.target.value ? Number(e.target.value) : null;
        const c = opts.find((o) => o.id === id);
        setSelected(c ?? null);
        onChange(id, c);
      }}>
        <option value="">—</option>
        {selected && !opts.some((o) => o.id === selected.id) && <option value={selected.id}>{selected.code} — {selected.full_name}</option>}
        {opts.map((o) => <option key={o.id} value={o.id}>{o.code} — {o.full_name}{o.phone ? ` (${o.phone})` : ""}</option>)}
      </Select>
    </div>
  );
}

export function useOptions(endpoint: string, label: (r: any) => string = (r) => r.name) {
  const { data } = useLoad(() => api.get<Page<any>>(`${endpoint}?page_size=500`), [endpoint]);
  return useMemo(() => (data?.items ?? []).map((r) => ({ value: r.id, label: label(r) })), [data, label]);
}

/* ------------------------------------------------------------------ spec-driven forms */
export interface FieldSpec {
  name: string;
  label?: string;
  type?: "text" | "email" | "tel" | "number" | "money" | "select" | "textarea" | "checkbox" | "date" | "url" | "client";
  options?: { value: string | number; label: string }[];
  required?: boolean;
  span?: 2;
  hint?: string;
  nullable?: boolean;
}

export function SpecFields({ specs, values, onChange }: { specs: FieldSpec[]; values: Record<string, any>; onChange: (name: string, v: any) => void }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {specs.map((f) => {
        const label = f.label ?? t(`fields.${f.name}`);
        const v = values[f.name];
        const common = { id: `f-${f.name}`, required: f.required };
        let input: ReactNode;
        switch (f.type) {
          case "money":
            input = <MoneyInput value={v} allowEmpty={f.nullable} onChange={(c) => onChange(f.name, c)} />;
            break;
          case "select":
            input = (
              <Select {...common} value={v ?? ""} onChange={(e) => {
                const raw = e.target.value;
                const opt = f.options?.find((o) => String(o.value) === raw);
                onChange(f.name, raw === "" ? null : opt ? opt.value : raw);
              }}>
                {!f.required && <option value="">—</option>}
                {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            );
            break;
          case "textarea":
            input = <Textarea {...common} value={v ?? ""} onChange={(e) => onChange(f.name, e.target.value)} />;
            break;
          case "checkbox":
            input = <Checkbox label={label} checked={!!v} onChange={(c) => onChange(f.name, c)} />;
            break;
          case "client":
            input = <ClientPicker value={v ?? null} required={f.required} onChange={(id) => onChange(f.name, id)} />;
            break;
          case "number":
            input = <Input {...common} type="number" value={v ?? ""} onChange={(e) => onChange(f.name, e.target.value === "" ? null : Number(e.target.value))} />;
            break;
          default:
            input = <Input {...common} type={f.type ?? "text"} value={v ?? ""} onChange={(e) => onChange(f.name, e.target.value)} />;
        }
        return (
          <Field key={f.name} label={f.type === "checkbox" ? undefined : label} required={f.required} hint={f.hint} className={cx(f.span === 2 && "sm:col-span-2")}>
            {input}
          </Field>
        );
      })}
    </div>
  );
}

/** Convert empty strings to null so optional server fields validate. */
export function clean(values: Record<string, any>, specs: FieldSpec[]): Record<string, any> {
  const out: Record<string, any> = {};
  for (const f of specs) {
    let v = values[f.name];
    if (typeof v === "string") v = v.trim();
    if (v === "" || v === undefined) v = f.type === "checkbox" ? false : null;
    out[f.name] = v;
  }
  return out;
}

export function FormModal({ open, onClose, title, specs, initial, onSubmit, size, onDelete }: {
  open: boolean; onClose: () => void; title: ReactNode; specs: FieldSpec[]; initial: Record<string, any>;
  onSubmit: (values: Record<string, any>) => Promise<unknown>; size?: "md" | "lg"; onDelete?: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setValues(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return (
    <Modal open={open} onClose={onClose} title={title} size={size ?? "lg"}
      footer={<>
        {onDelete && (
          <Button variant="danger" className="mr-auto" onClick={async () => {
            if (!window.confirm(t("common.delete_confirm"))) return;
            try { await onDelete(); toast.success(t("common.deleted")); onClose(); } catch (err) { toast.error(err); }
          }}>{t("common.delete")}</Button>
        )}
        <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
        <Button type="submit" form="spec-form" loading={busy}>{t("common.save")}</Button>
      </>}>
      <form id="spec-form" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await onSubmit(clean(values, specs));
          toast.success(t("common.saved"));
          onClose();
        } catch (err) {
          toast.error(err);
        } finally {
          setBusy(false);
        }
      }}>
        <SpecFields specs={specs} values={values} onChange={(n, v) => setValues((s) => ({ ...s, [n]: v }))} />
      </form>
    </Modal>
  );
}

/** Generic CRUD page for simple entities (clients, suppliers, forwarders, revenues, expenses…). */
export function CrudPage({ title, subtitle, endpoint, columns, specs, defaults, perm, exportEntity, filters, toolbar, deletable }: {
  title: string; subtitle?: string; endpoint: string; columns: Column<any>[]; specs: FieldSpec[]; defaults: Record<string, any>;
  perm: string; exportEntity?: string; filters?: Record<string, string | number | undefined>; toolbar?: ReactNode; deletable?: boolean;
}) {
  const { t } = useTranslation();
  const { can } = useSession();
  const [edit, setEdit] = useState<any | null>(null);
  const [reload, setReload] = useState(0);
  const writable = can(`${perm}.write`);
  return (
    <>
      <ListPage title={title} subtitle={subtitle} endpoint={endpoint} exportEntity={exportEntity} filters={filters} toolbar={toolbar} reloadKey={reload}
        columns={columns} onRowClick={writable ? (r) => setEdit(r) : undefined}
        actions={writable && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit({ ...defaults })}>{t("common.add")}</Button>} />
      <FormModal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? t("common.edit") : t("common.add")} specs={specs}
        initial={edit ?? defaults}
        onDelete={deletable && edit?.id ? async () => { await api.del(`${endpoint}/${edit.id}`); setReload((x) => x + 1); } : undefined}
        onSubmit={async (values) => {
          if (edit?.id) await api.put(`${endpoint}/${edit.id}`, values);
          else await api.post(endpoint, values);
          setReload((x) => x + 1);
        }} />
    </>
  );
}
