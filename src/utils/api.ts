export interface ApiResponse {
  ok: boolean;
  err?: string;
  needsSetup?: boolean;
  status?: number;
  [key: string]: unknown;
}

export async function apiPost<T = Record<string, unknown>>(url: string, body?: unknown): Promise<T & ApiResponse> {
  const res = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  let data: T & ApiResponse;
  try {
    const parsed = (await res.json()) as unknown;
    data = (parsed && typeof parsed === "object" ? parsed : { ok: false, err: "server" }) as T & ApiResponse;
  } catch {
    data = { ok: false, err: "server" } as T & ApiResponse;
  }
  if (!res.ok && data.ok !== false) data.ok = false;
  data.status = res.status;
  return data;
}

export async function apiGet<T = Record<string, unknown>>(url: string): Promise<T & ApiResponse> {
  const res = await fetch(url, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });
  let data: T & ApiResponse;
  try {
    const parsed = (await res.json()) as unknown;
    data = (parsed && typeof parsed === "object" ? parsed : { ok: false, err: "server" }) as T & ApiResponse;
  } catch {
    data = { ok: false, err: "server" } as T & ApiResponse;
  }
  if (!res.ok && data.ok !== false) data.ok = false;
  data.status = res.status;
  return data;
}
