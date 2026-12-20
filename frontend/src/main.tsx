import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import {
  BarChart3, Boxes, Building2, FileText, FolderArchive, Gauge, HandCoins, History, Inbox, KeyRound,
  LayoutDashboard, MessageSquareWarning, Package, Receipt, ScrollText, Send, Settings, ShieldCheck,
  ShoppingBag, ShoppingCart, Truck, UserRound, Users, Wallet, CalendarClock, Bell, Landmark, Ship,
} from "lucide-react";
import "./index.css";
import "./lib/i18n";
import { SessionProvider, useSession } from "./lib/session";
import { ToastProvider } from "./lib/toast";
import { Loading } from "./components/ui";
import PublicLayout from "./layouts/PublicLayout";
import AppShell, { type NavGroup } from "./layouts/AppShell";
import { Home, About, Services, Catalog, Faq, Legal } from "./pages/public/Content";
import { Contact, QuoteRequest, Tracking, Pricing } from "./pages/public/Forms";
import Shop from "./pages/public/Shop";
import { Login, Register } from "./pages/public/Auth";
import Setup from "./pages/public/Setup";

const Client = lazy(() => import("./pages/client/ClientPages"));
const AdminDashboard = lazy(() => import("./pages/admin/Dashboard"));
const AdminSales = lazy(() => import("./pages/admin/Sales"));
const AdminQuoteEditor = lazy(() => import("./pages/admin/QuoteEditor"));
const AdminOrders = lazy(() => import("./pages/admin/Orders"));
const AdminFinance = lazy(() => import("./pages/admin/Finance"));
const AdminLogistics = lazy(() => import("./pages/admin/Logistics"));
const AdminStock = lazy(() => import("./pages/admin/Stock"));
const AdminMaster = lazy(() => import("./pages/admin/MasterData"));
const AdminSystem = lazy(() => import("./pages/admin/System"));

const CLIENT_NAV: NavGroup[] = [
  {
    items: [
      { to: "/espace-client", label: "client.nav.dashboard", icon: LayoutDashboard, end: true },
      { to: "/espace-client/demandes", label: "client.nav.requests", icon: Inbox },
      { to: "/espace-client/devis", label: "client.nav.quotes", icon: FileText },
      { to: "/espace-client/commandes", label: "client.nav.orders", icon: ShoppingCart },
      { to: "/espace-client/paiements", label: "client.nav.payments", icon: Wallet },
      { to: "/espace-client/colis", label: "client.nav.parcels", icon: Package },
      { to: "/espace-client/reservations", label: "client.nav.reservations", icon: CalendarClock },
      { to: "/espace-client/documents", label: "client.nav.documents", icon: FolderArchive },
      { to: "/espace-client/reclamations", label: "client.nav.claims", icon: MessageSquareWarning },
      { to: "/espace-client/profil", label: "client.nav.profile", icon: UserRound },
    ],
  },
];

const ADMIN_NAV: NavGroup[] = [
  { items: [{ to: "/admin", label: "admin.nav.dashboard", icon: Gauge, perm: "dashboard.read", end: true }] },
  {
    title: "admin.nav.group_sales",
    items: [
      { to: "/admin/clients", label: "admin.nav.clients", icon: Users, perm: "clients.read" },
      { to: "/admin/demandes", label: "admin.nav.requests", icon: Inbox, perm: "requests.read" },
      { to: "/admin/devis", label: "admin.nav.quotes", icon: FileText, perm: "quotes.read" },
      { to: "/admin/commandes", label: "admin.nav.orders", icon: ShoppingCart, perm: "orders.read" },
      { to: "/admin/messages", label: "admin.nav.messages", icon: Send, perm: "messages.read" },
    ],
  },
  {
    title: "admin.nav.group_finance",
    items: [
      { to: "/admin/paiements", label: "admin.nav.payments", icon: Wallet, perm: "payments.read" },
      { to: "/admin/fonds-clients", label: "admin.nav.funds", icon: Landmark, perm: "funds.read" },
      { to: "/admin/recettes", label: "admin.nav.revenues", icon: HandCoins, perm: "revenues.read" },
      { to: "/admin/depenses", label: "admin.nav.expenses", icon: Receipt, perm: "expenses.read" },
      { to: "/admin/rapports", label: "admin.nav.reports", icon: BarChart3, perm: "reports.read" },
    ],
  },
  {
    title: "admin.nav.group_logistics",
    items: [
      { to: "/admin/colis", label: "admin.nav.parcels", icon: Package, perm: "parcels.read" },
      { to: "/admin/livraisons", label: "admin.nav.deliveries", icon: Truck, perm: "deliveries.read" },
      { to: "/admin/reclamations", label: "admin.nav.claims", icon: MessageSquareWarning, perm: "claims.read" },
      { to: "/admin/fournisseurs", label: "admin.nav.suppliers", icon: Building2, perm: "suppliers.read" },
      { to: "/admin/transitaires", label: "admin.nav.forwarders", icon: Ship, perm: "forwarders.read" },
    ],
  },
  {
    title: "admin.nav.group_shop",
    items: [
      { to: "/admin/stock", label: "admin.nav.stock", icon: Boxes, perm: "stock.read" },
      { to: "/admin/ventes", label: "admin.nav.sales", icon: ShoppingBag, perm: "sales.read" },
      { to: "/admin/reservations", label: "admin.nav.reservations", icon: CalendarClock, perm: "reservations.read" },
    ],
  },
  {
    title: "admin.nav.group_system",
    items: [
      { to: "/admin/documents", label: "admin.nav.documents", icon: FolderArchive },
      { to: "/admin/notifications", label: "admin.nav.notifications", icon: Bell },
      { to: "/admin/utilisateurs", label: "admin.nav.users", icon: KeyRound, perm: "users.read" },
      { to: "/admin/permissions", label: "admin.nav.roles", icon: ShieldCheck, perm: "users.read" },
      { to: "/admin/parametres", label: "admin.nav.settings", icon: Settings, perm: "settings.read" },
      { to: "/admin/sauvegardes", label: "admin.nav.backups", icon: History, perm: "backups.read" },
      { to: "/admin/journal", label: "admin.nav.audit", icon: ScrollText, perm: "audit.read" },
    ],
  },
];
// keep icons referenced for tree-shaking clarity

function SetupGuard({ children }: { children: React.ReactNode }) {
  const { meta, loading } = useSession();
  const loc = useLocation();
  if (loading) return <Loading />;
  if (meta && !meta.setup_complete && loc.pathname !== "/configuration") return <Navigate to="/configuration" replace />;
  return <>{children}</>;
}

function App() {
  return (
    <SetupGuard>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/configuration" element={<Setup />} />
          <Route element={<PublicLayout />}>
            <Route index element={<Home />} />
            <Route path="a-propos" element={<About />} />
            <Route path="services" element={<Services />} />
            <Route path="catalogue" element={<Catalog />} />
            <Route path="boutique" element={<Shop />} />
            <Route path="devis" element={<QuoteRequest />} />
            <Route path="suivi" element={<Tracking />} />
            <Route path="suivi/:code" element={<Tracking />} />
            <Route path="tarifs" element={<Pricing />} />
            <Route path="faq" element={<Faq />} />
            <Route path="contact" element={<Contact />} />
            <Route path="legal/:page" element={<Legal />} />
            <Route path="connexion" element={<Login />} />
            <Route path="inscription" element={<Register />} />
          </Route>
          <Route path="/espace-client" element={<AppShell groups={CLIENT_NAV} />}>
            <Route path="*" element={<Client />} />
            <Route index element={<Client />} />
          </Route>
          <Route path="/admin" element={<AppShell groups={ADMIN_NAV} admin />}>
            <Route index element={<AdminDashboard />} />
            <Route path="clients/*" element={<AdminMaster />} />
            <Route path="fournisseurs/*" element={<AdminMaster />} />
            <Route path="transitaires/*" element={<AdminMaster />} />
            <Route path="messages" element={<AdminMaster />} />
            <Route path="demandes/*" element={<AdminSales />} />
            <Route path="devis" element={<AdminSales />} />
            <Route path="devis/nouveau" element={<AdminQuoteEditor />} />
            <Route path="devis/:id" element={<AdminQuoteEditor />} />
            <Route path="commandes/*" element={<AdminOrders />} />
            <Route path="paiements" element={<AdminFinance />} />
            <Route path="fonds-clients" element={<AdminFinance />} />
            <Route path="recettes" element={<AdminFinance />} />
            <Route path="depenses" element={<AdminFinance />} />
            <Route path="rapports" element={<AdminFinance />} />
            <Route path="colis/*" element={<AdminLogistics />} />
            <Route path="livraisons" element={<AdminLogistics />} />
            <Route path="reclamations/*" element={<AdminLogistics />} />
            <Route path="stock" element={<AdminStock />} />
            <Route path="ventes" element={<AdminStock />} />
            <Route path="reservations" element={<AdminStock />} />
            <Route path="documents" element={<AdminSystem />} />
            <Route path="notifications" element={<AdminSystem />} />
            <Route path="utilisateurs" element={<AdminSystem />} />
            <Route path="permissions" element={<AdminSystem />} />
            <Route path="parametres" element={<AdminSystem />} />
            <Route path="sauvegardes" element={<AdminSystem />} />
            <Route path="journal" element={<AdminSystem />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </SetupGuard>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "") || "/"}>
      <SessionProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
);
