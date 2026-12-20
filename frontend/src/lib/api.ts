/** Minimal API client: same-origin cookies, CSRF header, JSON and typed errors. */

export class ApiError extends Error {
  status: number;
  detail: string;
  params: Record<string, unknown>;
  fields: { field: string; type: string; msg: string }[];
  constructor(status: number, body: any) {
    super(typeof body?.detail === "string" ? body.detail : `http.${status}`);
    this.status = status;
    this.detail = typeof body?.detail === "string" ? body.detail : `http.${status}`;
    this.params = body?.params ?? {};
    this.fields = Array.isArray(body?.fields) ? body.fields : [];
  }
}

function csrfToken(): string {
  const m = document.cookie.match(/(?:^|;\s*)matuvu_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

type Method = "GET" | "POST" | "PUT" | "DELETE";

async function request<T>(method: Method, url: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  if (method !== "GET") headers["X-CSRF-Token"] = csrfToken();
  let res: Response;
  try {
    res = await fetch(url, { method, headers, body: payload, credentials: "same-origin" });
  } catch {
    throw new ApiError(0, { detail: "network.unreachable" });
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { detail: `http.${res.status}` };
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

export const api = {
  get: <T = any>(url: string) => request<T>("GET", url),
  post: <T = any>(url: string, body?: unknown) => request<T>("POST", url, body ?? {}),
  put: <T = any>(url: string, body?: unknown) => request<T>("PUT", url, body ?? {}),
  del: <T = any>(url: string) => request<T>("DELETE", url),
  upload: <T = any>(url: string, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return request<T>("POST", url, fd);
  },
};

export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  });
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Download a file returned by a GET endpoint (keeps cookies, shows the browser save dialog). */
/** URL of an API resource for a link the browser opens itself (new tab): includes the site's base path. */
export const apiHref = (path: string): string => import.meta.env.BASE_URL.replace(/\/$/, "") + path;

export async function download(url: string, fallbackName = "export"): Promise<void> {
  const res = await fetch(url, { credentials: "same-origin" });
  if (!res.ok) {
    let body: any = null;
    try {
      body = await res.json();
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, body);
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") || "";
  const m = cd.match(/filename="?([^";]+)"?/);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = m ? m[1] : fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Generate a PDF via POST then download it (documents are stored server-side and listed in "Documents"). */
export async function generateAndOpen(postUrl: string, downloadBase: string): Promise<void> {
  const doc = await api.post<{ id: number; number: string }>(postUrl);
  await download(`${downloadBase}/${doc.id}/download`, `${doc.number}.pdf`);
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}
