import { Capacitor } from "@capacitor/core";
import { createReadCache } from "./readCache";

const reads = createReadCache();
export type AIQuota = { limit: number; remaining: number };
export function invalidateData() {
  reads.clear();
}

const TOKEN_KEY = "east3_token";
const USER_KEY = "east3_user";
// Browsers use the deployment's /api routes; native builds need a public origin.
const API_ORIGIN = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(t: string | null) {
  if (t !== getToken()) invalidateData();
  if (t) localStorage.setItem(TOKEN_KEY, t);
  else localStorage.removeItem(TOKEN_KEY);
}
export function loadUser(): any {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) ?? "null");
  } catch {
    return null;
  }
}
export function saveUser(u: any) {
  if (u) localStorage.setItem(USER_KEY, JSON.stringify(u));
  else localStorage.removeItem(USER_KEY);
}

async function request(
  path: string,
  options: RequestInit = {},
  readOnly = false,
): Promise<any> {
  const mutation = (options.method ?? "GET") !== "GET" && !readOnly;
  if (mutation) invalidateData();
  try {
    return await sendRequest(path, options);
  } finally {
    // Also invalidate on failure: a write may have reached the server even if its
    // response was lost. Never keep a snapshot fetched while a write was pending.
    if (mutation) invalidateData();
  }
}

function readRequest(path: string, options: RequestInit = {}): Promise<any> {
  const key = JSON.stringify([getToken(), path, options.body ?? null]);
  return reads.read(key, () => request(path, options, true));
}

async function sendRequest(
  path: string,
  options: RequestInit = {},
): Promise<any> {
  if (Capacitor.isNativePlatform() && !API_ORIGIN) {
    throw new Error(
      "VITE_API_URL harus diisi dengan URL Vercel sebelum build Android",
    );
  }
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_ORIGIN}${path}`, { ...options, headers });
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { error: text };
  }

  if (res.status === 401 && !path.includes("/api/auth/")) {
    setToken(null);
    saveUser(null);
    window.location.href = "/login";
    throw new Error("Sesi berakhir. Silakan login kembali.");
  }
  if (!res.ok) throw Object.assign(new Error(body?.error ?? `HTTP ${res.status}`), {status:res.status});
  if (body?.error) throw new Error(body.error);
  return body;
}

async function authenticate(
  path: string,
  data: Record<string, unknown>,
): Promise<any> {
  const result = await request(path, {
    method: "POST",
    body: JSON.stringify(data),
  });
  if (!result?.token || !result?.user) {
    throw new Error("Respons autentikasi dari server tidak valid");
  }
  return result;
}

export const api = {
  personal: (action = "", data?: any) => data === undefined
    ? readRequest(`/api/data/personal${action ? `/${action}` : ""}`)
    : request(`/api/data/personal/${action}`, {method:"POST",body:JSON.stringify(data)}),
  workoutWeek: (date: string) => readRequest(`/api/data/workout_tracker?date=${encodeURIComponent(date)}`),
  workoutSession: (data: any) => request("/api/data/workout_tracker/session", { method: "POST", body: JSON.stringify(data) }),
  workoutCheckin: (date: string, completed: boolean) => request("/api/data/workout_tracker/checkin", { method: "POST", body: JSON.stringify({ date, completed }) }),
  register: (email: string, password: string, display_name?: string) =>
    authenticate("/api/auth/register", { email, password, display_name }),
  login: (email: string, password: string) =>
    authenticate("/api/auth/login", { email, password }),
  me: () => readRequest("/api/auth/me"),
  dashboard: (date: string) =>
    readRequest(`/api/data/dashboard?date=${encodeURIComponent(date)}`),

  list: (table: string, params: Record<string, string> = {}) =>
    readRequest(`/api/data/${table}?${new URLSearchParams(params).toString()}`),
  listAll: async (table: string, params: Record<string, string> = {}) => {
    const data: any[] = [];
    const limit = 500;
    for (let offset = 0; ; offset += limit) {
      const page = await api.list(table, {
        ...params,
        limit: String(limit),
        offset: String(offset),
      });
      data.push(...page.data);
      if (!page.has_more) return { data };
    }
  },
  create: (table: string, data: any) =>
    request(`/api/data/${table}`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  upsert: (table: string, data: any, onConflict: string) =>
    request(`/api/data/${table}/upsert`, {
      method: "POST",
      body: JSON.stringify({ row: data, on_conflict: onConflict }),
    }),
  update: (table: string, id: string, data: any) =>
    request(`/api/data/${table}/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  remove: (table: string, id: string) =>
    request(`/api/data/${table}/${id}`, { method: "DELETE" }),
  incrementHabit: (habit_id: string, date: string, delta: number) =>
    request("/api/data/habit_logs/increment", {
      method: "POST",
      body: JSON.stringify({ habit_id, date, delta }),
    }),

  aiChat: (message: string, conversation_id: string, image?: string) =>
    request("/api/ai-proxy", {
      method: "POST",
      body: JSON.stringify({ message, conversation_id, image }),
    }),
  aiQuota: (signal: AbortSignal): Promise<{ quota: AIQuota | null }> =>
    request("/api/ai-proxy", {
      method: "POST",
      body: JSON.stringify({ action: "quota" }),
      signal,
    }, true),
  morningBrief: (date: string) =>
    request("/api/ai-proxy", {
      method: "POST",
      body: JSON.stringify({ action: "morning_brief", date, refresh:true }),
    }),
  semanticSearch: (query: string) =>
    request("/api/ai-proxy", {
      method: "POST",
      body: JSON.stringify({ action: "search_notes", query }),
    }),
  life: (op: string, params: any = {}) =>
    (["get", "hydration_schedule"].includes(op) ? readRequest : request)(
      "/api/ai-proxy",
      {
        method: "POST",
        body: JSON.stringify({ action: "life", op, params }),
      },
    ),
  shiftPreview: (image: string, agent: string, month: string) =>
    request("/api/ai-proxy", {
      method: "POST",
      body: JSON.stringify({ action: "shift_preview", image, agent, month }),
    }),
};

export function monthRange(month: string) {
  const [year, number] = month.split("-").map(Number);
  const next = todayStr(new Date(year, number, 1));
  return {
    filter_gte_occurred_at: new Date(`${month}-01T00:00:00`).toISOString(),
    filter_lt_occurred_at: new Date(`${next}T00:00:00`).toISOString(),
    order_by: "occurred_at",
    order_dir: "desc",
  };
}

export function localDate(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : todayStr(new Date(value));
}

export function todayStr(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + "T00:00:00");
  d.setDate(d.getDate() + days);
  return todayStr(d);
}

export function rupiah(n: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n);
}

export function timeOf(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}
