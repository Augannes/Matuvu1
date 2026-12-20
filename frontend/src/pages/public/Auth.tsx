import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { LogIn, UserPlus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { Button, Card, Field, Input, Notice, Select } from "@/components/ui";
import { Logo } from "@/components/brand";

function AuthFrame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="container-page flex justify-center py-14">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center"><Logo /></div>
        <Card>
          <h1 className="mb-5 text-center text-2xl font-extrabold text-deep">{title}</h1>
          {children}
        </Card>
      </div>
    </div>
  );
}

export function Login() {
  const { t, i18n } = useTranslation();
  const { me, setMe, meta } = useSession();
  const toast = useToast();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ email: "", password: "" });
  const [busy, setBusy] = useState(false);
  if (me?.authenticated) return <Navigate to={me.is_staff ? "/admin" : "/espace-client"} replace />;
  return (
    <AuthFrame title={t("auth.login_title")}>
      {meta?.demo_runtime && <div className="mb-4"><Notice tone="demo">{t("auth.demo_hint")}</Notice></div>}
      <form className="grid gap-4" onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          const res = await api.post("/api/auth/login", form);
          setMe(res);
          if (res.language && res.language !== i18n.language) i18n.changeLanguage(res.language);
          const next = params.get("next");
          nav(next && next.startsWith("/") ? next : res.is_staff ? "/admin" : "/espace-client", { replace: true });
        } catch (err) { toast.error(err); } finally { setBusy(false); }
      }}>
        <Field label={t("fields.email")} required><Input type="email" autoComplete="username" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label={t("fields.password")} required><Input type="password" autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        <Button type="submit" loading={busy} icon={<LogIn className="h-4 w-4" />}>{t("auth.login")}</Button>
      </form>
      <p className="mt-5 text-center text-sm text-stone-600">
        {t("auth.no_account")} <Link to="/inscription" className="font-semibold text-brand hover:underline">{t("auth.create_account")}</Link>
      </p>
      <p className="mt-2 text-center text-xs text-stone-500">{t("auth.forgot")}</p>
    </AuthFrame>
  );
}

export function Register() {
  const { t, i18n } = useTranslation();
  const { me, setMe } = useSession();
  const toast = useToast();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ full_name: "", email: "", phone: "", whatsapp: "", password: "", confirm: "", client_type: "individual", company_name: "", address: "", city: "" });
  if (me?.authenticated) return <Navigate to={me.is_staff ? "/admin" : "/espace-client"} replace />;
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const mismatch = form.confirm !== "" && form.confirm !== form.password;
  return (
    <AuthFrame title={t("auth.register_title")}>
      <form className="grid gap-4" onSubmit={async (e) => {
        e.preventDefault();
        if (mismatch) return;
        setBusy(true);
        try {
          const { confirm: _c, ...body } = form;
          void _c;
          const res = await api.post("/api/auth/register", {
            ...body, whatsapp: body.whatsapp || null, company_name: body.company_name || null, address: body.address || null, city: body.city || null,
            language: i18n.language,
          });
          setMe(res);
          toast.success(t("auth.account_created"));
          nav("/espace-client", { replace: true });
        } catch (err) { toast.error(err); } finally { setBusy(false); }
      }}>
        <Field label={t("fields.full_name")} required><Input required minLength={2} value={form.full_name} onChange={(e) => set("full_name", e.target.value)} /></Field>
        <Field label={t("fields.client_type")}>
          <Select value={form.client_type} onChange={(e) => set("client_type", e.target.value)}>
            {["individual", "entrepreneur", "institution"].map((k) => <option key={k} value={k}>{t(`client_type.${k}`)}</option>)}
          </Select>
        </Field>
        {form.client_type !== "individual" && <Field label={t("fields.company_name")}><Input value={form.company_name} onChange={(e) => set("company_name", e.target.value)} /></Field>}
        <Field label={t("fields.email")} required><Input type="email" required autoComplete="email" value={form.email} onChange={(e) => set("email", e.target.value)} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("fields.phone")} required><Input type="tel" required minLength={6} value={form.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
          <Field label={t("fields.whatsapp")}><Input type="tel" value={form.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("fields.address")}><Input value={form.address} onChange={(e) => set("address", e.target.value)} /></Field>
          <Field label={t("fields.city")}><Input value={form.city} onChange={(e) => set("city", e.target.value)} /></Field>
        </div>
        <Field label={t("fields.password")} hint={t("auth.password_rules")} required><Input type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={(e) => set("password", e.target.value)} /></Field>
        <Field label={t("fields.password_confirm")} error={mismatch ? t("auth.password_mismatch") : undefined} required>
          <Input type="password" autoComplete="new-password" required value={form.confirm} onChange={(e) => set("confirm", e.target.value)} />
        </Field>
        <Button type="submit" loading={busy} icon={<UserPlus className="h-4 w-4" />}>{t("auth.create_account")}</Button>
      </form>
      <p className="mt-5 text-center text-sm text-stone-600">
        {t("auth.have_account")} <Link to="/connexion" className="font-semibold text-brand hover:underline">{t("auth.login")}</Link>
      </p>
    </AuthFrame>
  );
}
