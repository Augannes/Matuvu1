import { Link } from "react-router-dom";
import { AlertTriangle, Banknote, Boxes, FileText, Inbox, Landmark, MessageSquareWarning, Package, ShoppingCart, Wallet } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { money } from "@/lib/format";
import { Card, DataTable, ErrorBox, Loading, PageHeader, Stat, StatusBadge, useLoad } from "@/components/ui";

const PALETTE = ["#793B4C", "#C8A57A", "#592735", "#B8798A", "#8A6A3F", "#D9C3A5", "#3F3F46"];

export default function Dashboard() {
  const { t } = useTranslation();
  const { me } = useSession();
  const { data, error, loading, reload } = useLoad(() => api.get<any>("/api/admin/dashboard"));
  if (error) return <ErrorBox message={t("errors.load")} onRetry={reload} />;
  if (loading || !data) return <Loading />;
  const k = data.kpis;
  const months = data.months.map((m: any) => ({ month: m.month.slice(5) + "/" + m.month.slice(2, 4), revenue: m.revenue_cents / 100, expense: m.expense_cents / 100 }));
  const cats = Object.entries(data.revenue_by_category).map(([name, v]) => ({ name: t(`revenue_category.${name}`, { defaultValue: name }), value: (v as number) / 100 }));
  const fmt = (v: number) => money(Math.round(v * 100));
  return (
    <>
      <PageHeader title={t("admin.dashboard.title", { name: me?.full_name?.split(" ")[0] })} subtitle={t("admin.dashboard.subtitle")} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label={t("admin.dashboard.revenue_month")} value={money(k.revenue_month_cents)} icon={<Banknote className="h-5 w-5" />} />
        <Stat label={t("admin.dashboard.expense_month")} value={money(k.expense_month_cents)} icon={<Wallet className="h-5 w-5" />} tone="amber" />
        <Stat label={t("admin.dashboard.funds_balance")} value={money(k.funds_balance_cents)} icon={<Landmark className="h-5 w-5" />} tone="champagne" hint={t("admin.dashboard.funds_hint")} />
        <Stat label={t("admin.dashboard.orders_open")} value={k.orders_open} icon={<ShoppingCart className="h-5 w-5" />} tone="green" hint={t("admin.dashboard.awaiting_payment", { count: k.orders_awaiting_payment })} />
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        {[
          ["/admin/demandes", Inbox, "new_requests", k.new_requests],
          ["/admin/devis", FileText, "quotes_pending", k.quotes_pending],
          ["/admin/paiements", Wallet, "payments_pending", k.payments_pending],
          ["/admin/colis", Package, "parcels_ready", k.parcels_ready],
          ["/admin/reclamations", MessageSquareWarning, "claims_open", k.claims_open],
          ["/admin/stock", Boxes, "low_stock", k.low_stock],
        ].map(([to, Icon, key, v]: any) => (
          <Link key={key} to={to} className="card flex items-center gap-3 p-3 transition hover:ring-2 hover:ring-brand/30">
            <Icon className="h-5 w-5 text-brand dark:text-champagne" />
            <div>
              <p className="text-xs text-stone-500">{t(`admin.dashboard.${key}`)}</p>
              <p className="font-display text-lg font-bold">{v}</p>
            </div>
          </Link>
        ))}
      </div>
      {k.claims_overdue > 0 && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <AlertTriangle className="h-4 w-4" /> {t("admin.dashboard.claims_overdue", { count: k.claims_overdue })}
        </div>
      )}
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" title={t("admin.dashboard.chart_title")}>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={months} margin={{ left: 8, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : v)} />
                <Tooltip formatter={(v) => fmt(Number(v))} />
                <Legend />
                <Bar dataKey="revenue" name={t("admin.dashboard.revenue")} fill="#793B4C" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expense" name={t("admin.dashboard.expenses")} fill="#C8A57A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title={t("admin.dashboard.revenue_mix")}>
          {cats.length ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={cats} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>
                    {cats.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => fmt(Number(v))} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="py-16 text-center text-sm text-stone-500">{t("common.empty")}</p>}
        </Card>
      </div>
      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" title={t("admin.dashboard.recent_orders")} padded={false}>
          <DataTable rows={data.recent_orders} columns={[
            { key: "number", header: t("fields.number"), render: (r: any) => <Link className="font-semibold text-brand dark:text-champagne" to={`/admin/commandes/${r.id}`}>{r.number}</Link> },
            { key: "client", header: t("fields.client") },
            { key: "status", header: t("fields.status"), render: (r: any) => <StatusBadge status={r.status} /> },
            { key: "total_cents", header: t("fields.total"), align: "right", render: (r: any) => money(r.total_cents) },
          ]} />
        </Card>
        <Card title={t("admin.dashboard.low_stock_title")} padded={false}>
          <DataTable rows={data.low_stock} columns={[
            { key: "sku", header: "SKU" },
            { key: "name", header: t("fields.name") },
            { key: "available", header: t("fields.available"), align: "right" },
          ]} />
        </Card>
      </div>
    </>
  );
}
