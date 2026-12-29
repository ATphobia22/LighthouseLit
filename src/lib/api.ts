import { supabase } from './supabase';
type ApiOptions = { params?: Record<string, string | number | boolean | null | undefined> };
type ApiResult<T = unknown> = { data: T; status: number };
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const endpoint = supabaseUrl.replace(/\/$/, '') + '/functions/v1/lighthouse-api';
async function request<T>(method: string, path: string, body?: unknown, options?: ApiOptions): Promise<ApiResult<T>> {
  const normalizedPath = path.replace(/^\/api(?=\/)/, '');
  const url = new URL(endpoint + normalizedPath);
  for (const [key, value] of Object.entries(options?.params ?? {})) if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  const { data: { session } } = await supabase.auth.getSession();
  const headers: Record<string, string> = { apikey: publishableKey, accept: 'application/json' };
  if (session?.access_token) headers.Authorization = 'Bearer ' + session.access_token;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(url.toString(), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const payload = await response.json().catch(() => ({})) as T & { error?: string; detail?: string };
  if (!response.ok) throw new Error(payload.error || payload.detail || 'Request failed with HTTP ' + response.status);
  return { data: payload as T, status: response.status };
}
export const api = {
  get<T = unknown>(path: string, options?: ApiOptions): Promise<ApiResult<T>> { return request<T>('GET', path, undefined, options); },
  post<T = unknown>(path: string, body?: unknown): Promise<ApiResult<T>> { return request<T>('POST', path, body); },
  put<T = unknown>(path: string, body?: unknown): Promise<ApiResult<T>> { return request<T>('PUT', path, body); },
  delete<T = unknown>(path: string, options?: ApiOptions): Promise<ApiResult<T>> { return request<T>('DELETE', path, undefined, options); },
};
