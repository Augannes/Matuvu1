/** Finance: payments, client funds (segregated), revenues, expenses and financial reports. */
import { useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FileDown, FileSpreadsheet, FileText, Plus } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, apiHref, download, generateAndOpen, qs } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { date, dateTime, money, today } from "@/lib/format";
import {
  Button, Card, ConfirmButton, DataTable, DemoBadge, ErrorBox, Field, Input, Loading, Modal, MoneyInput, Notice, PageHeader,
  Select, Stat, StatusBadge, Tabs, Textarea, useLoad,
} from "@/components/ui";
import { ClientPicker, CrudPage, ListPage, useOptions, type FieldSpec } from "./common";
import { PAY_METHODS, PaymentModal } from "./forms";

const EXPENSE_CATEGORIES = ["rent", "salaries", "utilities", "transport", "advertising", "purchases", "stock", "equipment", "fees", "loan", "other"];
const REVENUE_CATEGORIES = ["commission", "transport", "handling", "delivery", "direct_sale", "storage", "other"];
const CHART_COLORS = ["#793B4C", "#C8A57A", "#592735", "#A86B7C", "#8C7A5B", "#D9C3A3", "#3F3F3F"];

function Payments() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const { can } = useSession();
  const [open, setOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const act = async (id: number, action: "confirm" | "reject") => {
    try { await api.post(`/api/admin/payments/${id}/${action}`, action === "reject" ? { reason: null } : undefined); toast.success(t("common.saved")); setReload((x) => x + 1); } catch (e) { toast.error(e); }
  };
  return (
    <>
      <ListPage title={t("admin.nav.payments")} subtitle={t("admin.payments.subtitle")} endpoint="/api/admin/payments" exportEntity="payments" reloadKey={reload}
        statuses={["pending", "confirmed", "rejected"]}
        actions={can("payments.write") && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>{t("admin.payments.record")}</Button>}
        columns={[
          { key: "number", header: t("fields.number"), render: (p: any) => <span className="font-semibold">{p.number}<DemoBadge show={p.is_demo} />{p.is_simulated && <span className="ml-2 rounded bg-amber-100 px-1.5 text-[10px] font-bold text-amber-800">{t("admin.payments.simulated_badge")}</span>}</span> },
          { key: "created_at", header: t("fields.date"), render: (p: any) => dateTime(p.created_at, i18n.language) },
          { key: "client_name", header: t("fields.client") },
          { key: "method", header: t("fields.method"), render: (p: any) => t(`payment_method.${p.method}`) },
          { key: "reference", header: t("fields.reference") },
          { key: "amount_cents", header: t("fields.amount"), align: "right", render: (p: any) => <span className="tabular-nums font-semibold">{money(p.amount_cents)}</span> },
          { key: "split", header: t("admin.payments.split"), render: (p: any) => p.status === "confirmed" ? <span className="text-xs text-stone-500">{t("admin.payments.split_value", { funds: money(p.fund_part_cents), revenue: money(p.revenue_part_cents) })}</span> : "—" },
          { key: "status", header: t("fields.status"), render: (p: any) => <StatusBadge status={p.status} /> },
          { key: "actions", header: "", align: "right", render: (p: any) => (
            <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
              {p.proof_id && <a href={apiHref(`/api/admin/files/${p.proof_id}`)} target="_blank" rel="noreferrer"><Button size="sm" variant="ghost">{t("fields.proof")}</Button></a>}
              {p.status === "pending" && can("payments.write") && <>
                <ConfirmButton size="sm" variant="primary" message={t("admin.payments.confirm_msg", { amount: money(p.amount_cents) })} onConfirm={() => act(p.id, "confirm")}>{t("common.confirm")}</ConfirmButton>
                <ConfirmButton size="sm" message={t("admin.payments.reject_msg")} onConfirm={() => act(p.id, "reject")}>{t("common.reject")}</ConfirmButton>
              </>}
              {p.status === "confirmed" && <Button size="sm" variant="ghost" icon={<FileDown className="h-4 w-4" />} onClick={() => generateAndOpen(`/api/admin/payments/${p.id}/receipt`, "/api/admin/documents").catch(toast.error)}>{t("documents.kind_receipt")}</Button>}
            </div>
          ) },
        ]} />
      <PaymentModal open={open} onClose={() => setOpen(false)} onDone={() => setReload((x) => x + 1)} />
    </>
  );
}

function Funds() {
  const { t, i18n } = useTranslation();
  const { can } = useSession();
  const [tab, setTab] = useState("balances");
  const [open, setOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const balances = useLoad(() => api.get("/api/admin/funds/balances"), [reload]);
  return (
    <>
      <PageHeader title={t("admin.nav.funds")} subtitle={t("admin.funds.subtitle")}
        actions={can("funds.write") && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>{t("admin.funds.movement")}</Button>} />
      <Notice>{t("admin.funds.rule")}</Notice>
      <div className="my-5 grid gap-4 sm:grid-cols-3">
        <Stat label={t("admin.funds.total")} value={balances.data ? money(balances.data.total_cents) : "…"} tone="champagne" />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ key: "balances", label: t("admin.funds.balances") }, { key: "entries", label: t("admin.funds.entries") }]} />
      <div className="mt-4">
        {tab === "balances" ? (
          <Card padded={false}>
            {balances.error ? <div className="p-4"><ErrorBox message={t("errors.load")} onRetry={balances.reload} /></div> : (
              <DataTable rows={(balances.data?.clients ?? []).map((c: any) => ({ ...c, id: c.client_id }))} loading={balances.loading} columns={[
                { key: "code", header: t("fields.code") },
                { key: "name", header: t("fields.client") },
                { key: "balance_cents", header: t("admin.funds.balance"), align: "right", render: (r: any) => <span className="tabular-nums font-semibold">{money(r.balance_cents)}</span> },
              ]} />
            )}
          </Card>
        ) : (
          <ListPage title="" endpoint="/api/admin/funds" exportEntity="funds" reloadKey={reload} columns={[
            { key: "number", header: t("fields.number"), render: (r: any) => <span className="font-semibold">{r.number}<DemoBadge show={r.is_demo} /></span> },
            { key: "date", header: t("fields.date"), render: (r: any) => date(r.date, i18n.language) },
            { key: "client_name", header: t("fields.client") },
            { key: "kind", header: t("fields.kind"), render: (r: any) => t(`fund_kind.${r.kind}`) },
            { key: "description", header: t("fields.description") },
            { key: "amount_cents", header: t("fields.amount"), align: "right", render: (r: any) => <span className={`tabular-nums font-semibold ${r.amount_cents < 0 ? "text-red-700" : "text-emerald-700"}`}>{money(r.amount_cents)}</span> },
          ]} />
        )}
      </div>
      <FundMovementModal open={open} onClose={() => setOpen(false)} onDone={() => setReload((x) => x + 1)} />
    </>
  );
}

function FundMovementModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [v, setV] = useState<any>({ client_id: null, order_id: null, kind: "refund", amount_cents: 0, reference: "", description: "" });
  const [busy, setBusy] = useState(false);
  const orders = useLoad(() => (v.client_id ? api.get(`/api/admin/orders?client_id=${v.client_id}&page_size=100`) : Promise.resolve({ items: [] })), [v.client_id]);
  return (
    <Modal open={open} onClose={onClose} title={t("admin.funds.movement")} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button><Button type="submit" form="fund-form" loading={busy}>{t("common.save")}</Button></>}>
      <form id="fund-form" className="grid gap-4 sm:grid-cols-2" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await api.post("/api/admin/funds", { ...v, reference: v.reference.trim() || null });
          toast.success(t("common.saved"));
          onDone();
          onClose();
        } catch (err) { toast.error(err); } finally { setBusy(false); }
      }}>
        <Notice tone="warn">{t("admin.funds.movement_hint")}</Notice>
        <Field label={t("fields.client")} required className="sm:col-span-2"><ClientPicker value={v.client_id} required onChange={(id) => setV({ ...v, client_id: id, order_id: null })} /></Field>
        <Field label={t("fields.order")}>
          <Select value={v.order_id ?? ""} onChange={(e) => setV({ ...v, order_id: e.target.value ? Number(e.target.value) : null })}>
            <option value="">—</option>
            {(orders.data?.items ?? []).map((o: any) => <option key={o.id} value={o.id}>{o.number} — {o.title}</option>)}
          </Select>
        </Field>
        <Field label={t("fields.kind")} required>
          <Select value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value })}>
            {["refund", "disbursement", "deposit", "adjustment"].map((k) => <option key={k} value={k}>{t(`fund_kind.${k}`)}</option>)}
          </Select>
        </Field>
        <Field label={t("fields.amount")} required hint={v.kind === "adjustment" ? t("admin.funds.adjust_hint") : undefined}>
          {v.kind === "adjustment"
            ? <Input inputMode="decimal" defaultValue="" onChange={(e) => { const n = Number(e.target.value.replace(/\s/g, "").replace(",", ".")); setV({ ...v, amount_cents: Number.isFinite(n) ? Math.round(n * 100) : 0 }); }} placeholder="-100,00" />
            : <MoneyInput value={v.amount_cents} onChange={(c) => setV({ ...v, amount_cents: c ?? 0 })} />}
        </Field>
        <Field label={t("fields.reference")}><Input value={v.reference} onChange={(e) => setV({ ...v, reference: e.target.value })} /></Field>
        <Field label={t("fields.description")} required className="sm:col-span-2"><Textarea required minLength={2} rows={2} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></Field>
      </form>
    </Modal>
  );
}

function Revenues() {
  const { t, i18n } = useTranslation();
  const cats = REVENUE_CATEGORIES.map((c) => ({ value: c, label: t(`revenue_category.${c}`) }));
  const specs: FieldSpec[] = [
    { name: "date", type: "date", required: true }, { name: "category", type: "select", options: cats, required: true },
    { name: "amount_cents", type: "money", required: true }, { name: "client_id", type: "client" },
    { name: "description", required: true, span: 2 },
  ];
  return (
    <>
      <CrudPage title={t("admin.nav.revenues")} subtitle={t("admin.revenues.subtitle")} endpoint="/api/admin/revenues" perm="revenues" exportEntity="revenues"
        specs={specs} defaults={{ date: today(), category: "other", amount_cents: 0 }}
        columns={[
          { key: "number", header: t("fields.number"), render: (r) => <span className="font-semibold">{r.number}<DemoBadge show={r.is_demo} /></span> },
          { key: "date", header: t("fields.date"), render: (r) => date(r.date, i18n.language) },
          { key: "category", header: t("fields.category"), render: (r) => t(`revenue_category.${r.category}`) },
          { key: "description", header: t("fields.description") },
          { key: "client_name", header: t("fields.client"), render: (r) => r.client_name ?? "—" },
          { key: "amount_cents", header: t("fields.amount"), align: "right", render: (r) => <span className="tabular-nums font-semibold">{money(r.amount_cents)}</span> },
        ]} />
      <p className="mt-3 text-xs text-stone-500">{t("admin.revenues.auto_hint")}</p>
    </>
  );
}

function Expenses() {
  const { t, i18n } = useTranslation();
  const suppliers = useOptions("/api/admin/suppliers");
  const specs: FieldSpec[] = [
    { name: "date", type: "date", required: true },
    { name: "category", type: "select", required: true, options: EXPENSE_CATEGORIES.map((c) => ({ value: c, label: t(`expense_category.${c}`) })) },
    { name: "amount_cents", type: "money", required: true },
    { name: "method", type: "select", required: true, options: PAY_METHODS.map((m) => ({ value: m, label: t(`payment_method.${m}`) })) },
    { name: "supplier_id", type: "select", options: suppliers.map((s) => ({ value: s.value, label: s.label })) },
    { name: "payee" }, { name: "reference" }, { name: "description", required: true, span: 2 },
  ];
  return (
    <CrudPage title={t("admin.nav.expenses")} subtitle={t("admin.expenses.subtitle")} endpoint="/api/admin/expenses" perm="expenses" exportEntity="expenses" deletable
      specs={specs} defaults={{ date: today(), category: "other", amount_cents: 0, method: "cash" }}
      columns={[
        { key: "number", header: t("fields.number"), render: (r) => <span className="font-semibold">{r.number}<DemoBadge show={r.is_demo} /></span> },
        { key: "date", header: t("fields.date"), render: (r) => date(r.date, i18n.language) },
        { key: "category", header: t("fields.category"), render: (r) => t(`expense_category.${r.category}`) },
        { key: "description", header: t("fields.description") },
        { key: "payee", header: t("fields.payee") },
        { key: "amount_cents", header: t("fields.amount"), align: "right", render: (r) => <span className="tabular-nums font-semibold">{money(r.amount_cents)}</span> },
      ]} />
  );
}

function Reports() {
  const { t } = useTranslation();
  const toast = useToast();
  const { can } = useSession();
  const first = today().slice(0, 8) + "01";
  const [start, setStart] = useState(first);
  const [end, setEnd] = useState(today());
  const [range, setRange] = useState({ start: first, end: today() });
  const load = useLoad(() => api.get(`/api/admin/reports/financial${qs(range)}`), [range.start, range.end]);
  const r: any = load.data;
  const exp = (fmt: string) => download(`/api/admin/reports/financial/export${qs({ fmt, ...range })}`, `rapport.${fmt}`).catch(toast.error);
  const revData = r ? Object.entries(r.revenue_by_category).map(([k, v]) => ({ name: t(`revenue_category.${k}`), value: (v as number) / 100 })) : [];
  const expData = r ? Object.entries(r.expense_by_category).map(([k, v]) => ({ name: t(`expense_category.${k}`), value: (v as number) / 100 })) : [];
  return (
    <>
      <PageHeader title={t("admin.nav.reports")} subtitle={t("admin.reports.subtitle")}
        actions={can("reports.export") && <>
          <Button variant="outline" icon={<FileText className="h-4 w-4" />} onClick={() => exp("pdf")}>PDF</Button>
          <Button variant="outline" icon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => exp("xlsx")}>Excel</Button>
          <Button variant="outline" onClick={() => exp("csv")}>CSV</Button>
        </>} />
      <Card className="mb-5">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); setRange({ start, end }); }}>
          <Field label={t("fields.start")}><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} required /></Field>
          <Field label={t("fields.end")}><Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} required /></Field>
          <Button type="submit">{t("admin.reports.apply")}</Button>
        </form>
      </Card>
      {load.error ? <ErrorBox message={t("errors.load")} onRetry={load.reload} /> : !r ? <Loading /> : (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <Stat label={t("admin.reports.revenue")} value={money(r.summary.revenue_cents)} />
            <Stat label={t("admin.reports.expense")} value={money(r.summary.expense_cents)} tone="amber" />
            <Stat label={t("admin.reports.result")} value={money(r.summary.result_cents)} tone={r.summary.result_cents >= 0 ? "green" : "red"} />
            <Stat label={t("admin.reports.funds_in")} value={money(r.summary.funds_in_cents)} tone="champagne" />
            <Stat label={t("admin.reports.funds_out")} value={money(r.summary.funds_out_cents)} tone="champagne" />
            <Stat label={t("admin.reports.funds_balance")} value={money(r.summary.funds_balance_cents)} tone="champagne" hint={t("admin.reports.funds_hint")} />
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card title={t("admin.reports.revenue_by_category")}>
              {revData.length ? (
                <div className="h-64"><ResponsiveContainer><PieChart><Pie data={revData} dataKey="value" nameKey="name" innerRadius={50} outerRadius={90} paddingAngle={2}>
                  {revData.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                </Pie><Tooltip formatter={(v) => money(Math.round(Number(v) * 100))} /></PieChart></ResponsiveContainer></div>
              ) : <p className="text-sm text-stone-500">{t("common.empty")}</p>}
              <ul className="mt-2 space-y-1 text-sm">{revData.map((d, i) => <li key={d.name} className="flex justify-between"><span><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />{d.name}</span><span className="tabular-nums">{money(Math.round(d.value * 100))}</span></li>)}</ul>
            </Card>
            <Card title={t("admin.reports.expense_by_category")}>
              {expData.length ? (
                <div className="h-64"><ResponsiveContainer><BarChart data={expData} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e7e5e4" />
                  <XAxis type="number" tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`} fontSize={11} />
                  <YAxis type="category" dataKey="name" width={110} fontSize={11} />
                  <Tooltip formatter={(v) => money(Math.round(Number(v) * 100))} />
                  <Bar dataKey="value" fill="#592735" radius={[0, 4, 4, 0]} />
                </BarChart></ResponsiveContainer></div>
              ) : <p className="text-sm text-stone-500">{t("common.empty")}</p>}
            </Card>
          </div>
          <Card title={t("admin.reports.activity")}>
            <div className="grid gap-3 sm:grid-cols-4">
              {Object.entries(r.activity).map(([k, v]) => (
                <div key={k} className="rounded-xl bg-stone-50 p-3 dark:bg-stone-800">
                  <p className="text-xs text-stone-500">{t(`admin.reports.act_${k}`)}</p>
                  <p className="font-display text-2xl font-extrabold text-deep dark:text-stone-50">{String(v)}</p>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </>
  );
}

export default function Finance() {
  const { pathname } = useLocation();
  if (pathname.startsWith("/admin/fonds-clients")) return <Funds />;
  if (pathname.startsWith("/admin/recettes")) return <Revenues />;
  if (pathname.startsWith("/admin/depenses")) return <Expenses />;
  if (pathname.startsWith("/admin/rapports")) return <Reports />;
  return <Payments />;
}
