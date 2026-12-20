/** Quote editor: lines + options with live server-side pricing preview, then send / accept / reject / PDF. */
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Check, FileDown, Plus, Send, Trash2, X } from "lucide-react";
import { ApiError, api, generateAndOpen } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { dateTime, rate as fmtRate } from "@/lib/format";
import {
  Button, Card, ConfirmButton, DefinitionList, ErrorBox, Field, Input, Loading, MoneyInput, Notice, PageHeader, Select,
  StatusBadge, Textarea,
} from "@/components/ui";
import { QuoteBreakdown } from "../client/ClientPages";
import { ClientPicker, useOptions } from "./common";

interface Line {
  description: string;
  product_url: string;
  supplier_id: number | null;
  quantity: number;
  currency: "USD" | "HTG";
  unit_price_cents: number;
  weight: string; // lb, user text
}

const emptyLine = (): Line => ({ description: "", product_url: "", supplier_id: null, quantity: 1, currency: "USD", unit_price_cents: 0, weight: "" });

function parseLb(s: string): number {
  const n = Number(s.replace(",", ".").trim() || "0");
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : -1;
}

export default function QuoteEditor() {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const { can } = useSession();
  const isNew = !id;
  const [quote, setQuote] = useState<any>(null);
  const [loadError, setLoadError] = useState(false);
  const [clientId, setClientId] = useState<number | null>(null);
  const [requestId, setRequestId] = useState<number | null>(null);
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [opts, setOpts] = useState({
    foreign_shipping_cents: 0, foreign_tax_cents: 0, customs_cents: 0, handling_cents: null as number | null,
    discount_cents: 0, delivery_mode: "pickup", rate: "", notes: "",
  });
  const [preview, setPreview] = useState<any>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const suppliers = useOptions("/api/admin/suppliers");

  // load existing quote, or prefill from a request
  useEffect(() => {
    if (id) {
      api.get(`/api/admin/quotes/${id}`).then((q) => {
        setQuote(q);
        setClientId(q.client_id);
        setRequestId(q.request_id);
        setLines(q.lines.map((l: any) => ({
          description: l.description, product_url: l.product_url ?? "", supplier_id: l.supplier_id, quantity: l.quantity,
          currency: l.currency, unit_price_cents: l.unit_price_cents, weight: l.unit_weight_lb_x100 ? String(l.unit_weight_lb_x100 / 100).replace(".", ",") : "",
        })));
        setOpts({
          foreign_shipping_cents: q.foreign_shipping_cents, foreign_tax_cents: q.foreign_tax_cents, customs_cents: q.customs_cents,
          handling_cents: q.handling_cents, discount_cents: q.discount_cents, delivery_mode: q.delivery_mode,
          rate: String(q.rate_x10000 / 10000).replace(".", ","), notes: q.notes ?? "",
        });
      }).catch(() => setLoadError(true));
    } else if (params.get("request")) {
      api.get(`/api/admin/requests/${params.get("request")}`).then((r) => {
        setClientId(r.client_id);
        setRequestId(r.id);
        setOpts((o) => ({ ...o, delivery_mode: r.delivery_mode, notes: r.description ?? "" }));
        setLines([{ ...emptyLine(), description: r.title, product_url: r.product_url ?? "", quantity: r.quantity,
          currency: r.currency, unit_price_cents: r.estimated_price_cents ?? 0 }]);
      }).catch(() => toast.fail(t("errors.load")));
    } else if (params.get("client")) {
      setClientId(Number(params.get("client")));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const editable = isNew || quote?.status === "draft";
  const writable = can("quotes.write");

  const body = useMemo(() => {
    const rateNum = opts.rate.trim() ? Number(opts.rate.replace(",", ".")) : null;
    return {
      client_id: clientId,
      request_id: requestId,
      lines: lines.map((l) => ({
        description: l.description.trim() || "—", product_url: l.product_url.trim() || null, supplier_id: l.supplier_id,
        quantity: l.quantity, currency: l.currency, unit_price_cents: l.unit_price_cents, unit_weight_lb_x100: parseLb(l.weight),
      })),
      foreign_shipping_cents: opts.foreign_shipping_cents, foreign_tax_cents: opts.foreign_tax_cents, customs_cents: opts.customs_cents,
      handling_cents: opts.handling_cents, discount_cents: opts.discount_cents, delivery_mode: opts.delivery_mode,
      rate_x10000: rateNum && Number.isFinite(rateNum) ? Math.round(rateNum * 10000) : null,
      notes: opts.notes.trim() || null,
    };
  }, [clientId, requestId, lines, opts]);

  // live preview (debounced, server computes the exact amounts)
  useEffect(() => {
    if (!editable || !clientId) { setPreview(null); return; }
    if (body.lines.some((l) => l.unit_weight_lb_x100 < 0 || !l.quantity || l.quantity < 1)) { setPreviewError(t("admin.quote_editor.invalid_line")); return; }
    const h = setTimeout(() => {
      api.post("/api/admin/quotes/preview", body).then((p) => { setPreview(p); setPreviewError(null); }).catch((e) => {
        setPreview(null);
        setPreviewError(e instanceof ApiError ? t(`errors.${e.detail.split(":")[0]}`, { defaultValue: t("errors.generic") }) : t("errors.generic"));
      });
    }, 350);
    return () => clearTimeout(h);
  }, [body, editable, clientId, t]);

  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const save = async () => {
    if (!clientId) { toast.fail(t("admin.quote_editor.client_required")); return; }
    if (lines.some((l) => !l.description.trim())) { toast.fail(t("admin.quote_editor.description_required")); return; }
    setBusy(true);
    try {
      const q = isNew ? await api.post("/api/admin/quotes", body) : await api.put(`/api/admin/quotes/${id}`, body);
      toast.success(t("common.saved"));
      setQuote(q);
      if (isNew) nav(`/admin/devis/${q.id}`, { replace: true });
    } catch (e) { toast.error(e); } finally { setBusy(false); }
  };
  const act = async (path: string, payload?: unknown) => {
    try {
      const r = await api.post(`/api/admin/quotes/${id}/${path}`, payload);
      if (path === "accept") { toast.success(t("admin.quote_editor.accepted")); nav(`/admin/commandes/${r.id}`); return; }
      setQuote(r);
      toast.success(t("common.saved"));
    } catch (e) { toast.error(e); }
  };

  if (loadError) return <ErrorBox message={t("errors.load")} />;
  if (!isNew && !quote) return <Loading />;
  const shown = editable ? preview : quote;

  return (
    <>
      <PageHeader
        title={isNew ? t("admin.quotes.new") : <span className="flex items-center gap-3">{quote.number} <StatusBadge status={quote.status} /></span>}
        subtitle={!isNew && quote.client_name ? `${quote.client_code} — ${quote.client_name}` : t("admin.quote_editor.subtitle")}
        actions={<>
          <Link to="/admin/devis"><Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />}>{t("common.back")}</Button></Link>
          {!isNew && <Button variant="outline" icon={<FileDown className="h-4 w-4" />} onClick={() => generateAndOpen(`/api/admin/quotes/${id}/pdf`, "/api/admin/documents").catch(toast.error)}>PDF</Button>}
          {writable && !isNew && quote.status === "draft" && (
            <ConfirmButton variant="danger" size="md" icon={<Trash2 className="h-4 w-4" />} message={t("admin.quote_editor.delete_confirm")}
              onConfirm={async () => { try { await api.del(`/api/admin/quotes/${id}`); nav("/admin/devis"); } catch (e) { toast.error(e); } }}>{t("common.delete")}</ConfirmButton>
          )}
          {writable && !isNew && ["draft", "expired"].includes(quote.status) && (
            <ConfirmButton variant="primary" size="md" icon={<Send className="h-4 w-4" />} message={t("admin.quote_editor.send_confirm")} onConfirm={() => act("send")}>{t("admin.quote_editor.send")}</ConfirmButton>
          )}
          {writable && !isNew && quote.status === "sent" && (<>
            <ConfirmButton variant="outline" size="md" icon={<X className="h-4 w-4" />} message={t("admin.quote_editor.reject_confirm")} onConfirm={() => act("reject", { reason: null })}>{t("common.reject")}</ConfirmButton>
            <ConfirmButton variant="primary" size="md" icon={<Check className="h-4 w-4" />} message={t("admin.quote_editor.accept_confirm")} onConfirm={() => act("accept")}>{t("admin.quote_editor.accept")}</ConfirmButton>
          </>)}
          {!isNew && quote.order_id && <Link to={`/admin/commandes/${quote.order_id}`}><Button variant="secondary">{t("admin.quote_editor.see_order")}</Button></Link>}
        </>} />

      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          {!editable && <Notice>{t("admin.quote_editor.locked")}</Notice>}
          <Card title={t("fields.client")}>
            {isNew ? <ClientPicker value={clientId} onChange={(cid) => setClientId(cid)} required /> : (
              <DefinitionList items={[
                [t("fields.client"), `${quote.client_code} — ${quote.client_name}`],
                [t("fields.client_type"), t(`client_type.${quote.client_type}`)],
                [t("fields.sent_at"), quote.sent_at ? dateTime(quote.sent_at, i18n.language) : "—"],
                [t("fields.valid_until"), quote.valid_until ? dateTime(quote.valid_until, i18n.language) : "—"],
              ]} />
            )}
          </Card>

          <Card title={t("admin.quote_editor.lines")} actions={editable && <Button size="sm" variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setLines((l) => [...l, emptyLine()])}>{t("admin.quote_editor.add_line")}</Button>}>
            <div className="space-y-4">
              {lines.map((l, i) => (
                <fieldset key={i} disabled={!editable} className="rounded-xl border border-stone-200 p-3 dark:border-stone-700">
                  <div className="grid gap-3 sm:grid-cols-6">
                    <Field label={t("fields.description")} required className="sm:col-span-4">
                      <Input value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} required />
                    </Field>
                    <Field label={t("fields.supplier")} className="sm:col-span-2">
                      <Select value={l.supplier_id ?? ""} onChange={(e) => setLine(i, { supplier_id: e.target.value ? Number(e.target.value) : null })}>
                        <option value="">—</option>
                        {suppliers.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                      </Select>
                    </Field>
                    <Field label={t("fields.product_url")} className="sm:col-span-6">
                      <Input type="url" value={l.product_url} onChange={(e) => setLine(i, { product_url: e.target.value })} placeholder="https://" />
                    </Field>
                    <Field label={t("fields.quantity")}>
                      <Input type="number" min={1} value={l.quantity} onChange={(e) => setLine(i, { quantity: Math.max(0, Number(e.target.value) || 0) })} />
                    </Field>
                    <Field label={t("fields.currency")}>
                      <Select value={l.currency} onChange={(e) => setLine(i, { currency: e.target.value as Line["currency"] })}>
                        <option value="USD">USD</option><option value="HTG">HTG</option>
                      </Select>
                    </Field>
                    <Field label={t("fields.unit_price")} className="sm:col-span-2">
                      <MoneyInput currency={l.currency} value={l.unit_price_cents} onChange={(c) => setLine(i, { unit_price_cents: c ?? 0 })} />
                    </Field>
                    <Field label={t("fields.unit_weight_lb")}>
                      <Input inputMode="decimal" value={l.weight} onChange={(e) => setLine(i, { weight: e.target.value })} placeholder="0,0" />
                    </Field>
                    <div className="flex items-end justify-end">
                      {editable && lines.length > 1 && (
                        <Button variant="ghost" size="sm" aria-label={t("common.delete")} icon={<Trash2 className="h-4 w-4 text-red-600" />} onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} />
                      )}
                    </div>
                  </div>
                </fieldset>
              ))}
            </div>
          </Card>

          <Card title={t("admin.quote_editor.costs")}>
            <fieldset disabled={!editable} className="grid gap-4 sm:grid-cols-2">
              <Field label={t("quote.foreign_shipping")} hint={t("admin.quote_editor.htg_hint")}><MoneyInput value={opts.foreign_shipping_cents} onChange={(c) => setOpts({ ...opts, foreign_shipping_cents: c ?? 0 })} /></Field>
              <Field label={t("quote.foreign_tax")} hint={t("admin.quote_editor.htg_hint")}><MoneyInput value={opts.foreign_tax_cents} onChange={(c) => setOpts({ ...opts, foreign_tax_cents: c ?? 0 })} /></Field>
              <Field label={t("quote.customs")}><MoneyInput value={opts.customs_cents} onChange={(c) => setOpts({ ...opts, customs_cents: c ?? 0 })} /></Field>
              <Field label={t("quote.handling")} hint={t("admin.quote_editor.handling_hint")}><MoneyInput allowEmpty value={opts.handling_cents} onChange={(c) => setOpts({ ...opts, handling_cents: c })} /></Field>
              <Field label={t("quote.discount")} hint={t("admin.quote_editor.discount_hint")}><MoneyInput value={opts.discount_cents} onChange={(c) => setOpts({ ...opts, discount_cents: c ?? 0 })} /></Field>
              <Field label={t("fields.delivery_mode")}>
                <Select value={opts.delivery_mode} onChange={(e) => setOpts({ ...opts, delivery_mode: e.target.value })}>
                  <option value="pickup">{t("delivery_mode.pickup")}</option><option value="home">{t("delivery_mode.home")}</option>
                </Select>
              </Field>
              <Field label={t("fields.rate")} hint={t("admin.quote_editor.rate_hint")}><Input inputMode="decimal" value={opts.rate} onChange={(e) => setOpts({ ...opts, rate: e.target.value })} placeholder={preview ? fmtRate(preview.rate_x10000) : ""} /></Field>
              <Field label={t("fields.notes")} className="sm:col-span-2"><Textarea value={opts.notes} onChange={(e) => setOpts({ ...opts, notes: e.target.value })} rows={3} /></Field>
            </fieldset>
          </Card>
        </div>

        <div className="space-y-4 xl:sticky xl:top-20 xl:self-start">
          <Card title={t("admin.quote_editor.summary")}>
            {shown ? (
              <>
                <QuoteBreakdown q={shown} />
                <p className="mt-3 text-xs text-stone-500">{t("admin.quote_editor.rate_used", { rate: fmtRate(shown.rate_x10000) })}</p>
              </>
            ) : previewError ? <p className="text-sm text-red-600">{previewError}</p> : (
              <p className="text-sm text-stone-500">{clientId ? t("common.loading") : t("admin.quote_editor.pick_client")}</p>
            )}
          </Card>
          {editable && writable && (
            <Button className="w-full" size="lg" loading={busy} onClick={save} disabled={!clientId}>{isNew ? t("admin.quote_editor.create") : t("common.save")}</Button>
          )}
        </div>
      </div>
    </>
  );
}
