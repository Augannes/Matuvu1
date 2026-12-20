import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "./api";

export interface Me {
  authenticated: boolean;
  id?: number;
  email?: string;
  full_name?: string;
  phone?: string;
  language?: string;
  role?: { id: number; code: string; name: string };
  is_staff?: boolean;
  permissions?: string[];
  must_change_password?: boolean;
  client?: { id: number; code: string; client_type: string } | null;
}

export interface Meta {
  version: string;
  setup_complete: boolean;
  demo_runtime: boolean;
  integrations: { mode: "local" | "demo" | "connected"; [k: string]: any };
  company: Record<string, any> & { name: string; has_logo: boolean };
  pricing: Record<string, any>;
  rate_x10000: number;
}

interface Ctx {
  me: Me | null;
  meta: Meta | null;
  loading: boolean;
  refresh: () => Promise<void>;
  refreshMeta: () => Promise<void>;
  setMe: (m: Me) => void;
  logout: () => Promise<void>;
  can: (perm: string) => boolean;
}

const SessionContext = createContext<Ctx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMeState] = useState<Me | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshMeta = useCallback(async () => {
    setMeta(await api.get<Meta>("/api/meta"));
  }, []);

  const refresh = useCallback(async () => {
    try {
      setMeState(await api.get<Me>("/api/auth/me"));
    } catch {
      setMeState({ authenticated: false });
    }
  }, []);

  useEffect(() => {
    Promise.all([refresh(), refreshMeta().catch(() => undefined)]).finally(() => setLoading(false));
  }, [refresh, refreshMeta]);

  const setMe = (m: Me) => setMeState({ ...m, authenticated: true });

  const logout = async () => {
    try {
      await api.post("/api/auth/logout");
    } finally {
      setMeState({ authenticated: false });
    }
  };

  const can = (perm: string) => !!me?.permissions?.includes(perm);

  return (
    <SessionContext.Provider value={{ me, meta, loading, refresh, refreshMeta, setMe, logout, can }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): Ctx {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("SessionProvider missing");
  return ctx;
}
