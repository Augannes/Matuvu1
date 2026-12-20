/** System: documents, notifications outbox, users, roles, settings, backups and audit log. */
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Archive, CheckCircle2, Download, ExternalLink, RefreshCw, ShieldAlert, Trash2, Upload, UserPlus } from "lucide-react";
import { api, download } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { dateTime, money, rate as fmtRate } from "@/lib/format";
import {
  Badge, Button, Card, Checkbox, ConfirmButton, DataTable, DemoBadge, ErrorBox, Field, Input, Loading, Modal, MoneyInput,
  Notice, PageHeader, Select, StatusBadge, Tabs, Textarea, useLoad,
} from "@/components/ui";
import { ListPage, usePaged } from "./common";

/* ------------------------------------------------------------------ documents */
const DOC_KINDS = ["quote", "invoice", "receipt", "sale_receipt", "delivery_note", "label", "report"];

function Documents() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [kind, setKind] = useState("");
  return (
    <ListPage title={t("admin.nav.documents")} subtitle={t("admin.documents.subtitle")} endpoint="/api/admin/documents" filters={{ kind: kind || undefined }}
      toolbar={<Select className="w-auto" value={kind} onChange={(e) => setKind(e.target.value)} aria-label={t("fields.kind")}>
        <option value="">{t("common.all")}</option>{DOC_KINDS.map((k) => <option key={k} value={k}>{t(`documents.kind_${k}`)}</option>)}
      </Select>}
      onRowClick={(d: any) => download(`/api/admin/documents/${d.id}/download`, d.file_name).catch(toast.error)}
      columns={[
        { key: "number", header: t("fields.number"), render: (d: any) => <span className="font-semibold">{d.number}<DemoBadge show={d.is_demo} /></span> },
        { key: "kind", header: t("fields.kind"), render: (d: any) => t(`documents.kind_${d.kind}`, { defaultValue: d.kind }) },
        { key: "title", header: t("fields.title") },
        { key: "client_name", header: t("fields.client"), render: (d: any) => d.client_name ?? "—" },
        { key: "created_at", header: t("fields.date"), render: (d: any) => dateTime(d.created_at, i18n.language) },
        { key: "dl", header: "", align: "right", render: () => <Download className="ml-auto h-4 w-4 text-stone-400" /> },
      ]} />
  );
}

/* ------------------------------------------------------------------ notifications */
function Notifications() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [status, setStatus] = useState("pending");
  const list = usePaged<any>("/api/admin/notifications", { status: status || undefined });
  const markSent = async (id: number) => {
    try { await api.post(`/api/admin/notifications/${id}/sent`); list.reload(); } catch (e) { toast.error(e); }
  };
  return (
    <>
      <PageHeader title={t("admin.nav.notifications")} subtitle={t("admin.notifications.subtitle")} />
      <Notice>{t("admin.notifications.how")}</Notice>
      <div className="my-4"><Tabs value={status} onChange={setStatus} tabs={[
        { key: "pending", label: t("status.pending") }, { key: "sent_manual", label: t("status.sent_manual") },
        { key: "simulated", label: t("status.simulated") }, { key: "", label: t("common.all") },
      ]} /></div>
      <Card padded={false}>
        {list.error ? <div className="p-4"><ErrorBox message={t("errors.load")} onRetry={list.reload} /></div> : (
          <DataTable rows={list.data?.items ?? []} loading={list.loading} columns={[
            { key: "created_at", header: t("fields.date"), render: (n: any) => dateTime(n.created_at, i18n.language) },
            { key: "channel", header: t("fields.channel"), render: (n: any) => <Badge className="bg-stone-100 text-stone-700 ring-stone-200">{n.channel}</Badge> },
            { key: "subject", header: t("fields.subject"), render: (n: any) => <span><strong>{n.subject}</strong><br /><span className="line-clamp-2 text-xs text-stone-500">{n.body}</span></span> },
            { key: "status", header: t("fields.status"), render: (n: any) => <StatusBadge status={n.status} /> },
            { key: "actions", header: "", align: "right", render: (n: any) => (
              <div className="flex justify-end gap-1">
                {n.link && <a href={n.link} target="_blank" rel="noreferrer noopener"><Button size="sm" variant="outline" icon={<ExternalLink className="h-4 w-4" />}>{n.channel === "whatsapp" ? "WhatsApp" : "E-mail"}</Button></a>}
                {n.status === "pending" && <Button size="sm" icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => markSent(n.id)}>{t("admin.notifications.mark_sent")}</Button>}
              </div>
            ) },
          ]} />
        )}
      </Card>
    </>
  );
}

/* ------------------------------------------------------------------ users */
function Users() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { can, me } = useSession();
  const roles = useLoad(() => api.get("/api/admin/roles"));
  const [reload, setReload] = useState(0);
  const [edit, setEdit] = useState<any>(null);
  const [staffOnly, setStaffOnly] = useState(true);
  const roleOpts = (roles.data?.roles ?? []).filter((r: any) => r.code !== "admin" || me?.role?.code === "admin");
  const writable = can("users.write");
  return (
    <>
      <ListPage title={t("admin.nav.users")} subtitle={t("admin.users.subtitle")} endpoint="/api/admin/users" reloadKey={reload}
        filters={{ staff_only: staffOnly ? "true" : "false" }}
        toolbar={<Checkbox label={t("admin.users.staff_only")} checked={staffOnly} onChange={setStaffOnly} />}
        onRowClick={writable ? (u: any) => setEdit(u) : undefined}
        actions={writable && <Button icon={<UserPlus className="h-4 w-4" />} onClick={() => setEdit({ language: "fr", role_id: roleOpts.find((r: any) => r.code === "agent")?.id })}>{t("admin.users.new")}</Button>}
        columns={[
          { key: "full_name", header: t("fields.full_name"), render: (u: any) => <span className="font-semibold">{u.full_name}<DemoBadge show={u.is_demo} /></span> },
          { key: "email", header: t("fields.email") },
          { key: "role_name", header: t("fields.role") },
          { key: "last_login_at", header: t("fields.last_login_at"), render: (u: any) => (u.last_login_at ? dateTime(u.last_login_at, i18n.language) : "—") },
          { key: "is_active", header: t("fields.status"), render: (u: any) => u.is_active
            ? (u.locked_until && new Date(u.locked_until) > new Date() ? <Badge className="bg-amber-50 text-amber-800 ring-amber-200">{t("admin.users.locked")}</Badge> : <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200">{t("admin.users.active")}</Badge>)
            : <Badge className="bg-stone-100 text-stone-500 ring-stone-200">{t("admin.users.inactive")}</Badge> },
        ]} />
      <UserModal user={edit} roles={roleOpts} onClose={() => setEdit(null)} onDone={() => setReload((x) => x + 1)} toastError={toast.error} />
    </>
  );
}

function UserModal({ user, roles, onClose, onDone, toastError }: { user: any; roles: any[]; onClose: () => void; onDone: () => void; toastError: (e: unknown) => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [v, setV] = useState<any>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (user) setV({ ...user, password: "" }); }, [user]);
  if (!user) return null;
  const isNew = !user.id;
  return (
    <Modal open onClose={onClose} title={isNew ? t("admin.users.new") : user.full_name} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" form="user-form" loading={busy}>{t("common.save")}</Button></>}>
      <form id="user-form" className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          if (isNew) await api.post("/api/admin/users", { email: v.email, full_name: v.full_name, phone: v.phone || null, role_id: Number(v.role_id), password: v.password, language: v.language });
          else await api.put(`/api/admin/users/${user.id}`, { full_name: v.full_name, phone: v.phone || null, role_id: Number(v.role_id), is_active: !!v.is_active, language: v.language, ...(v.password ? { password: v.password } : {}) });
          toast.success(t("common.saved")); onDone(); onClose();
        } catch (err) { toastError(err); } finally { setBusy(false); }
      }}>
        <Field label={t("fields.full_name")} required><Input required minLength={2} value={v.full_name ?? ""} onChange={(e) => setV({ ...v, full_name: e.target.value })} /></Field>
        <Field label={t("fields.email")} required><Input type="email" required disabled={!isNew} value={v.email ?? ""} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
        <Field label={t("fields.phone")}><Input value={v.phone ?? ""} onChange={(e) => setV({ ...v, phone: e.target.value })} /></Field>
        <Field label={t("fields.role")} required>
          <Select required value={v.role_id ?? ""} onChange={(e) => setV({ ...v, role_id: e.target.value })}>
            <option value="">—</option>{roles.map((r: any) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
        </Field>
        <Field label={t("fields.language")}>
          <Select value={v.language ?? "fr"} onChange={(e) => setV({ ...v, language: e.target.value })}>
            <option value="fr">Français</option><option value="ht">Kreyòl</option><option value="en">English</option>
          </Select>
        </Field>
        <Field label={isNew ? t("fields.password") : t("admin.users.reset_password")} required={isNew} hint={t("auth.password_rule")}>
          <Input type="password" autoComplete="new-password" required={isNew} value={v.password ?? ""} onChange={(e) => setV({ ...v, password: e.target.value })} />
        </Field>
        {!isNew && <Checkbox label={t("admin.users.active")} checked={!!v.is_active} onChange={(c) => setV({ ...v, is_active: c })} />}
        <p className="text-xs text-stone-500 sm:col-span-2">{t("admin.users.must_change")}</p>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ roles */
function Roles() {
  const { t } = useTranslation();
  const toast = useToast();
  const { can } = useSession();
  const load = useLoad(() => api.get("/api/admin/roles"));
  const [draft, setDraft] = useState<Record<number, string[]>>({});
  if (load.error) return <ErrorBox message={t("errors.load")} onRetry={load.reload} />;
  if (!load.data) return <Loading />;
  const roles = load.data.roles.filter((r: any) => r.is_staff);
  const perms: string[] = load.data.all_permissions;
  const modules = Array.from(new Set(perms.map((p) => p.split(".")[0])));
  const writable = can("roles.write");
  const current = (r: any) => draft[r.id] ?? r.permissions;
  const toggle = (r: any, p: string) => {
    const cur = current(r);
    setDraft({ ...draft, [r.id]: cur.includes(p) ? cur.filter((x: string) => x !== p) : [...cur, p] });
  };
  return (
    <>
      <PageHeader title={t("admin.nav.roles")} subtitle={t("admin.roles.subtitle")} />
      <Notice>{t("admin.roles.hint")}</Notice>
      <div className="mt-4 overflow-x-auto">
        <table className="table-base min-w-[720px]">
          <thead>
            <tr><th>{t("admin.roles.module")}</th>{roles.map((r: any) => <th key={r.id} className="text-center">{r.name}</th>)}</tr>
          </thead>
          <tbody>
            {modules.map((m) => (
              <tr key={m}>
                <td className="font-semibold">{t(`admin.roles.mod_${m}`, { defaultValue: m })}</td>
                {roles.map((r: any) => {
                  const locked = r.code === "admin" || !writable;
                  const own = perms.filter((p) => p.startsWith(`${m}.`));
                  return (
                    <td key={r.id} className="text-center">
                      <div className="flex flex-wrap justify-center gap-2">
                        {own.map((p) => (
                          <label key={p} className="inline-flex items-center gap-1 text-xs">
                            <input type="checkbox" disabled={locked} checked={r.code === "admin" || current(r).includes(p)} onChange={() => toggle(r, p)} className="accent-[#793B4C]" />
                            {t(`admin.roles.act_${p.split(".")[1]}`, { defaultValue: p.split(".")[1] })}
                          </label>
                        ))}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {writable && Object.keys(draft).length > 0 && (
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDraft({})}>{t("common.cancel")}</Button>
          <Button onClick={async () => {
            try {
              for (const [rid, permissions] of Object.entries(draft)) await api.put(`/api/admin/roles/${rid}`, { permissions });
              toast.success(t("common.saved")); setDraft({}); load.reload();
            } catch (e) { toast.error(e); }
          }}>{t("common.save")}</Button>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ settings */
function Settings() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { can, refreshMeta } = useSession();
  const load = useLoad(() => api.get("/api/admin/settings"));
  const [tab, setTab] = useState("company");
  const [company, setCompany] = useState<any>(null);
  const [pricing, setPricing] = useState<any>(null);
  const [integ, setInteg] = useState<any>(null);
  const [backup, setBackup] = useState<any>(null);
  const [newRate, setNewRate] = useState("");
  const logoRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (load.data) { setCompany(load.data.company); setPricing(load.data.pricing); setInteg(load.data.integrations); setBackup(load.data.backup); }
  }, [load.data]);
  if (load.error) return <ErrorBox message={t("errors.load")} onRetry={load.reload} />;
  if (!load.data || !company || !pricing || !integ || !backup) return <Loading />;
  const writable = can("settings.write");
  const save = async (url: string, body: unknown) => {
    try { await api.put(url, body); toast.success(t("common.saved")); await refreshMeta(); load.reload(); } catch (e) { toast.error(e); }
  };
  const s = load.data;
  const C = (k: string, label?: string, type = "text") => (
    <Field label={label ?? t(`fields.${k}`)}><Input type={type} value={company[k] ?? ""} onChange={(e) => setCompany({ ...company, [k]: e.target.value })} /></Field>
  );
  const tier = (k: "individual" | "entrepreneur" | "institution") => (
    <div className="grid gap-3 rounded-xl border border-stone-200 p-3 sm:grid-cols-3 dark:border-stone-700">
      <p className="font-semibold sm:col-span-3">{t(`client_type.${k}`)}</p>
      <Field label={t("admin.settings.commission_pct")}><Input inputMode="decimal" value={String(pricing[k].bp / 100).replace(".", ",")} onChange={(e) => {
        const n = Number(e.target.value.replace(",", "."));
        if (Number.isFinite(n)) setPricing({ ...pricing, [k]: { ...pricing[k], bp: Math.round(n * 100) } });
      }} /></Field>
      <Field label={t("admin.settings.fixed_fee")} className="sm:col-span-2"><MoneyInput value={pricing[k].fixed_cents} onChange={(c) => setPricing({ ...pricing, [k]: { ...pricing[k], fixed_cents: c ?? 0 } })} /></Field>
    </div>
  );
  const P = (k: string, money_ = true) => (
    <Field label={t(`admin.settings.p_${k}`)}>
      {money_ ? <MoneyInput value={pricing[k]} onChange={(c) => setPricing({ ...pricing, [k]: c ?? 0 })} />
        : <Input type="number" min={1} value={pricing[k]} onChange={(e) => setPricing({ ...pricing, [k]: Number(e.target.value) })} />}
    </Field>
  );
  return (
    <>
      <PageHeader title={t("admin.nav.settings")} subtitle={t("admin.settings.subtitle")} />
      <Tabs value={tab} onChange={setTab} tabs={[
        { key: "company", label: t("admin.settings.company") }, { key: "pricing", label: t("admin.settings.pricing") },
        { key: "rates", label: t("admin.settings.rates") }, { key: "integrations", label: t("admin.settings.integrations") },
        { key: "data", label: t("admin.settings.data") },
      ]} />
      <div className="mt-5">
        {tab === "company" && (
          <Card>
            <fieldset disabled={!writable} className="grid gap-4 sm:grid-cols-2">
              {C("name", t("fields.company_name"))}{C("legal_name")}{C("tagline")}{C("phone", undefined, "tel")}{C("whatsapp", undefined, "tel")}
              {C("email", undefined, "email")}{C("website")}{C("address")}{C("city")}{C("nif", "NIF")}{C("patente", t("fields.patente"))}{C("opening_hours")}
              <Field label={t("fields.default_language")}>
                <Select value={company.default_language ?? "fr"} onChange={(e) => setCompany({ ...company, default_language: e.target.value })}>
                  <option value="fr">Français</option><option value="ht">Kreyòl</option><option value="en">English</option>
                </Select>
              </Field>
              <Field label={t("fields.currency")}><Input value="HTG" disabled /></Field>
              <Field label={t("fields.legal_notes")} className="sm:col-span-2"><Textarea rows={3} value={company.legal_notes ?? ""} onChange={(e) => setCompany({ ...company, legal_notes: e.target.value })} /></Field>
            </fieldset>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4 dark:border-stone-800">
              <div className="flex items-center gap-3">
                {company.logo_upload_id ? <img src={`/api/logo?v=${company.logo_upload_id}`} alt="logo" className="h-12 rounded bg-white p-1" /> : <span className="text-sm text-stone-500">{t("admin.settings.no_logo")}</span>}
                {writable && <>
                  <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    try { await api.upload("/api/admin/settings/logo", f); toast.success(t("common.saved")); await refreshMeta(); load.reload(); } catch (err) { toast.error(err); }
                  }} />
                  <Button variant="outline" size="sm" icon={<Upload className="h-4 w-4" />} onClick={() => logoRef.current?.click()}>{t("admin.settings.upload_logo")}</Button>
                </>}
              </div>
              {writable && <Button onClick={() => {
                const keys = ["name", "legal_name", "tagline", "address", "city", "phone", "whatsapp", "email", "website", "nif", "patente", "default_language", "opening_hours", "legal_notes"];
                save("/api/admin/settings/company", Object.fromEntries(keys.map((k) => [k, typeof company[k] === "string" ? company[k].trim() || (k === "name" ? company[k] : null) : company[k] ?? null])));
              }}>{t("common.save")}</Button>}
            </div>
          </Card>
        )}

        {tab === "pricing" && (
          <Card>
            <Notice tone="warn">{t("admin.settings.pricing_warning")}</Notice>
            <fieldset disabled={!writable} className="mt-4 space-y-4">
              {tier("individual")}{tier("entrepreneur")}{tier("institution")}
              <div className="grid gap-4 sm:grid-cols-2">
                {P("transport_per_lb_cents")}{P("home_delivery_cents")}{P("handling_cents")}{P("storage_fee_per_day_cents")}
                {P("free_storage_days", false)}{P("quote_validity_hours", false)}{P("quote_response_hours", false)}
                {P("claim_registration_hours", false)}{P("claim_response_hours", false)}{P("reservation_hours", false)}
              </div>
            </fieldset>
            {writable && <div className="mt-5 flex justify-end"><Button onClick={() => save("/api/admin/settings/pricing", pricing)}>{t("common.save")}</Button></div>}
          </Card>
        )}

        {tab === "rates" && (
          <div className="grid gap-5 lg:grid-cols-2">
            <Card title={t("admin.settings.current_rate")}>
              <p className="font-display text-3xl font-extrabold text-deep dark:text-stone-50">1 USD = {fmtRate(s.rate_x10000)} HTG</p>
              {writable && (
                <form className="mt-4 flex items-end gap-2" onSubmit={async (e) => {
                  e.preventDefault();
                  const n = Number(newRate.replace(",", "."));
                  if (!Number.isFinite(n) || n <= 0) { toast.fail(t("errors.rate.invalid")); return; }
                  try { await api.post("/api/admin/settings/rates", { rate_x10000: Math.round(n * 10000) }); setNewRate(""); toast.success(t("common.saved")); await refreshMeta(); load.reload(); } catch (err) { toast.error(err); }
                }}>
                  <Field label={t("admin.settings.new_rate")}><Input inputMode="decimal" value={newRate} onChange={(e) => setNewRate(e.target.value)} placeholder="130,50" /></Field>
                  <Button type="submit">{t("common.save")}</Button>
                </form>
              )}
              {writable && (
                <div className="mt-4">
                  <Button variant="outline" size="sm" icon={<RefreshCw className="h-4 w-4" />} disabled={!s.integration_status.exchange_rate.url_configured || integ.mode === "local"} onClick={async () => {
                    try { await api.post("/api/admin/settings/rates/refresh"); toast.success(t("common.saved")); await refreshMeta(); load.reload(); } catch (err) { toast.error(err); }
                  }}>{t("admin.settings.refresh_rate")}</Button>
                  <p className="mt-2 text-xs text-stone-500">{t("admin.settings.refresh_hint")}</p>
                </div>
              )}
            </Card>
            <Card title={t("admin.settings.rate_history")} padded={false}>
              <DataTable rows={s.rates} columns={[
                { key: "created_at", header: t("fields.date"), render: (r: any) => dateTime(r.created_at, i18n.language) },
                { key: "rate_x10000", header: t("fields.rate"), align: "right", render: (r: any) => fmtRate(r.rate_x10000) },
                { key: "source", header: t("fields.source"), render: (r: any) => <span>{r.source}{r.is_simulated && <span className="ml-2 rounded bg-amber-100 px-1.5 text-[10px] font-bold text-amber-800">{t("admin.payments.simulated_badge")}</span>}</span> },
              ]} />
            </Card>
          </div>
        )}

        {tab === "integrations" && (
          <Card>
            <fieldset disabled={!writable} className="space-y-4">
              <Field label={t("admin.settings.mode")}>
                <div className="grid gap-3 sm:grid-cols-3">
                  {(["local", "demo", "connected"] as const).map((m) => (
                    <label key={m} className={`cursor-pointer rounded-xl border p-3 text-sm ${integ.mode === m ? "border-brand bg-brand-50 dark:bg-brand/20" : "border-stone-200 dark:border-stone-700"}`}>
                      <input type="radio" name="mode" className="mr-2 accent-[#793B4C]" checked={integ.mode === m} onChange={() => setInteg({ ...integ, mode: m })} />
                      <strong>{t(`admin.settings.mode_${m}`)}</strong>
                      <p className="mt-1 text-xs text-stone-500">{t(`admin.settings.mode_${m}_desc`)}</p>
                    </label>
                  ))}
                </div>
              </Field>
              <Field label={t("admin.settings.rate_url")} hint={t("admin.settings.rate_url_hint")}><Input type="url" placeholder="https://" value={integ.exchange_rate_url ?? ""} onChange={(e) => setInteg({ ...integ, exchange_rate_url: e.target.value })} /></Field>
              <Field label={t("admin.settings.rate_path")} hint={t("admin.settings.rate_path_hint")}><Input value={integ.exchange_rate_json_path ?? ""} onChange={(e) => setInteg({ ...integ, exchange_rate_json_path: e.target.value })} placeholder="rates.HTG" /></Field>
              <Checkbox label={t("admin.settings.whatsapp_links")} checked={!!integ.whatsapp_enabled} onChange={(c) => setInteg({ ...integ, whatsapp_enabled: c })} />
            </fieldset>
            <div className="mt-5 grid gap-3 text-sm sm:grid-cols-3">
              <div className="rounded-xl bg-stone-50 p-3 dark:bg-stone-800"><p className="font-semibold">{t("admin.settings.st_payments")}</p><p className="text-xs text-stone-500">{t("admin.settings.st_payments_desc")}</p></div>
              <div className="rounded-xl bg-stone-50 p-3 dark:bg-stone-800"><p className="font-semibold">WhatsApp</p><p className="text-xs text-stone-500">{t("admin.settings.st_whatsapp_desc")}</p></div>
              <div className="rounded-xl bg-stone-50 p-3 dark:bg-stone-800"><p className="font-semibold">{t("admin.settings.rates")}</p><p className="text-xs text-stone-500">{s.integration_status.exchange_rate.automatic ? t("admin.settings.st_rate_auto") : t("admin.settings.st_rate_manual")}</p></div>
            </div>
            {writable && <div className="mt-5 flex justify-end"><Button onClick={() => save("/api/admin/settings/integrations", { mode: integ.mode, exchange_rate_url: integ.exchange_rate_url?.trim() || "", exchange_rate_json_path: integ.exchange_rate_json_path?.trim() || "", whatsapp_enabled: !!integ.whatsapp_enabled })}>{t("common.save")}</Button></div>}
          </Card>
        )}

        {tab === "data" && (
          <div className="grid gap-5 lg:grid-cols-2">
            <Card title={t("admin.settings.backup_settings")}>
              <fieldset disabled={!writable} className="space-y-4">
                <Checkbox label={t("admin.settings.auto_backup")} checked={!!backup.auto} onChange={(c) => setBackup({ ...backup, auto: c })} />
                <Field label={t("admin.settings.retention")} hint={t("admin.settings.retention_hint")}><Input type="number" min={1} max={365} value={backup.retention} onChange={(e) => setBackup({ ...backup, retention: Number(e.target.value) })} /></Field>
                {backup.last_auto && <p className="text-xs text-stone-500">{t("admin.settings.last_auto", { date: dateTime(backup.last_auto, i18n.language) })}</p>}
              </fieldset>
              {writable && <div className="mt-4 flex justify-end"><Button onClick={() => save("/api/admin/settings/backup", { auto: !!backup.auto, retention: backup.retention })}>{t("common.save")}</Button></div>}
            </Card>
            <Card title={t("admin.settings.demo_data")}>
              <p className="text-sm text-stone-600 dark:text-stone-300">{t("admin.settings.demo_desc")}</p>
              <p className="mt-2 text-sm font-semibold">{s.has_demo_data ? t("admin.settings.demo_present") : t("admin.settings.demo_absent")}</p>
              {writable && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {!s.has_demo_data && <ConfirmButton variant="primary" size="md" message={t("admin.settings.demo_load_confirm")} onConfirm={async () => { try { await api.post("/api/admin/settings/demo"); toast.success(t("common.saved")); load.reload(); } catch (e) { toast.error(e); } }}>{t("admin.settings.demo_load")}</ConfirmButton>}
                  {s.has_demo_data && <ConfirmButton variant="danger" size="md" icon={<Trash2 className="h-4 w-4" />} message={t("admin.settings.demo_delete_confirm")} onConfirm={async () => { try { const r = await api.del<any>("/api/admin/settings/demo"); toast.success(t("admin.settings.demo_deleted", { count: Object.values(r ?? {}).reduce((a: number, b: any) => a + (Number(b) || 0), 0) })); load.reload(); } catch (e) { toast.error(e); } }}>{t("admin.settings.demo_delete")}</ConfirmButton>}
                </div>
              )}
            </Card>
          </div>
        )}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ backups */
function Backups() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { can } = useSession();
  const load = useLoad(() => api.get<any[]>("/api/admin/backups"));
  const [busy, setBusy] = useState(false);
  const [restore, setRestore] = useState<any>(null);
  const [confirmText, setConfirmText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const size = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);
  return (
    <>
      <PageHeader title={t("admin.nav.backups")} subtitle={t("admin.backups.subtitle")}
        actions={can("backups.write") && <>
          <input ref={fileRef} type="file" accept=".zip,application/zip" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            try { await api.upload("/api/admin/backups/import", f); toast.success(t("admin.backups.imported")); load.reload(); } catch (err) { toast.error(err); }
            e.target.value = "";
          }} />
          <Button variant="outline" icon={<Upload className="h-4 w-4" />} onClick={() => fileRef.current?.click()}>{t("admin.backups.import")}</Button>
          <Button icon={<Archive className="h-4 w-4" />} loading={busy} onClick={async () => {
            setBusy(true);
            try { await api.post("/api/admin/backups"); toast.success(t("admin.backups.created")); load.reload(); } catch (e) { toast.error(e); } finally { setBusy(false); }
          }}>{t("admin.backups.create")}</Button>
        </>} />
      <Notice>{t("admin.backups.hint")}</Notice>
      <Card padded={false} className="mt-4">
        {load.error ? <div className="p-4"><ErrorBox message={t("errors.load")} onRetry={load.reload} /></div> : (
          <DataTable rows={(load.data ?? []).map((b) => ({ ...b, id: b.name }))} loading={load.loading} columns={[
            { key: "name", header: t("fields.name"), render: (b: any) => <span className="font-mono text-xs">{b.name}</span> },
            { key: "created_at", header: t("fields.date"), render: (b: any) => dateTime(b.created_at, i18n.language) },
            { key: "reason", header: t("fields.kind"), render: (b: any) => t(`backup_reason.${b.reason}`, { defaultValue: b.reason }) },
            { key: "size", header: t("fields.size"), align: "right", render: (b: any) => size(b.size) },
            { key: "valid", header: "", render: (b: any) => (b.valid === false ? <Badge className="bg-red-50 text-red-700 ring-red-200">{t("admin.backups.invalid")}</Badge> : null) },
            { key: "actions", header: "", align: "right", render: (b: any) => (
              <div className="flex justify-end gap-1">
                <Button size="sm" variant="ghost" onClick={async () => {
                  try { const r = await api.post(`/api/admin/backups/${encodeURIComponent(b.name)}/verify`); toast.success(t("admin.backups.valid", { files: r.files, rev: r.db_revision })); } catch (e) { toast.error(e); }
                }}>{t("admin.backups.verify")}</Button>
                {can("backups.write") && <Button size="sm" variant="ghost" icon={<Download className="h-4 w-4" />} onClick={() => download(`/api/admin/backups/${encodeURIComponent(b.name)}/download`, b.name).catch(toast.error)}>{t("common.download")}</Button>}
                {can("backups.restore") && <Button size="sm" variant="outline" onClick={() => { setRestore(b); setConfirmText(""); }}>{t("admin.backups.restore")}</Button>}
                {can("backups.restore") && <ConfirmButton size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4 text-red-600" />} message={t("admin.backups.delete_confirm", { name: b.name })} onConfirm={async () => { try { await api.del(`/api/admin/backups/${encodeURIComponent(b.name)}`); load.reload(); } catch (e) { toast.error(e); } }}>{""}</ConfirmButton>}
              </div>
            ) },
          ]} />
        )}
      </Card>
      <Modal open={!!restore} onClose={() => setRestore(null)} title={t("admin.backups.restore")}
        footer={<><Button variant="ghost" onClick={() => setRestore(null)}>{t("common.cancel")}</Button>
          <Button variant="danger" loading={busy} disabled={confirmText.trim().toUpperCase() !== "RESTAURER"} onClick={async () => {
            setBusy(true);
            try {
              const r = await api.post("/api/admin/backups/restore", { name: restore.name, confirmation: confirmText.trim() });
              toast.success(t("admin.backups.restored", { safety: r.safety_backup }));
              setRestore(null);
              setTimeout(() => window.location.assign(`${import.meta.env.BASE_URL}connexion`), 1500);
            } catch (e) { toast.error(e); } finally { setBusy(false); }
          }}>{t("admin.backups.restore")}</Button></>}>
        {restore && (
          <div className="space-y-3">
            <div className="flex gap-3 rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-900/30 dark:text-red-200"><ShieldAlert className="h-5 w-5 shrink-0" /><p>{t("admin.backups.restore_warning", { name: restore.name })}</p></div>
            <Field label={t("admin.backups.type_confirm")}><Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="RESTAURER" autoComplete="off" /></Field>
          </div>
        )}
      </Modal>
    </>
  );
}

/* ------------------------------------------------------------------ audit */
function Audit() {
  const { t, i18n } = useTranslation();
  const [category, setCategory] = useState("");
  const list = usePaged<any>("/api/admin/audit", { category: category || undefined });
  return (
    <>
      <PageHeader title={t("admin.nav.audit")} subtitle={t("admin.audit.subtitle")} />
      <div className="mb-4"><Tabs value={category} onChange={setCategory} tabs={[
        { key: "", label: t("common.all") }, { key: "security", label: t("admin.audit.security") }, { key: "finance", label: t("admin.audit.finance") },
        { key: "data", label: t("admin.audit.data") }, { key: "system", label: t("admin.audit.system") },
      ]} /></div>
      <Card padded={false}>
        {list.error ? <div className="p-4"><ErrorBox message={t("errors.load")} onRetry={list.reload} /></div> : (
          <>
            <DataTable rows={list.data?.items ?? []} loading={list.loading} columns={[
              { key: "created_at", header: t("fields.date"), render: (a: any) => dateTime(a.created_at, i18n.language) },
              { key: "category", header: t("fields.category"), render: (a: any) => t(`admin.audit.${a.category}`, { defaultValue: a.category }) },
              { key: "action", header: t("admin.audit.action"), render: (a: any) => <span className="font-mono text-xs">{a.action}</span> },
              { key: "user_name", header: t("fields.user"), render: (a: any) => a.user_name ?? "—" },
              { key: "entity", header: t("admin.audit.entity"), render: (a: any) => (a.entity ? `${a.entity} #${a.entity_id ?? ""}` : "—") },
              { key: "details", header: t("admin.audit.details"), render: (a: any) => a.details ? <span className="line-clamp-2 max-w-md break-all font-mono text-[11px] text-stone-500">{fmtDetails(a.details)}</span> : "—" },
              { key: "ip", header: "IP", render: (a: any) => a.ip ?? "—" },
            ]} />
            {list.data && <div className="border-t border-stone-100 p-3 text-right text-xs text-stone-500 dark:border-stone-800">
              <Button size="sm" variant="ghost" disabled={list.page <= 1} onClick={() => list.setPage(list.page - 1)}>{t("common.previous")}</Button>
              <span className="mx-2">{list.page} / {Math.max(1, Math.ceil(list.data.total / 25))}</span>
              <Button size="sm" variant="ghost" disabled={list.page * 25 >= list.data.total} onClick={() => list.setPage(list.page + 1)}>{t("common.next")}</Button>
            </div>}
          </>
        )}
      </Card>
    </>
  );
}

function fmtDetails(d: Record<string, unknown>): string {
  return Object.entries(d).map(([k, v]) => `${k}=${typeof v === "number" && k.endsWith("_cents") ? money(v) : typeof v === "object" ? JSON.stringify(v) : String(v)}`).join(" · ");
}

export default function System() {
  const { pathname } = useLocation();
  if (pathname.startsWith("/admin/notifications")) return <Notifications />;
  if (pathname.startsWith("/admin/utilisateurs")) return <Users />;
  if (pathname.startsWith("/admin/permissions")) return <Roles />;
  if (pathname.startsWith("/admin/parametres")) return <Settings />;
  if (pathname.startsWith("/admin/sauvegardes")) return <Backups />;
  if (pathname.startsWith("/admin/journal")) return <Audit />;
  return <Documents />;
}
