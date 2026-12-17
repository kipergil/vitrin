import { QueryClient } from '@tanstack/react-query';
import type { ApiError } from '@shared/types';

/** Every request goes to our own Express API. The browser never talks to Directus. */

export class ApiRequestError extends Error {
  constructor(
    public status: number,
    public code: string | undefined,
    message: string,
  ) {
    super(message);
  }
}

let getToken: (() => Promise<string | null>) | null = null;
export function setTokenSource(source: (() => Promise<string | null>) | null) {
  getToken = source;
}

export async function api<T>(path: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken ? await getToken().catch(() => null) : null;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`/api${path}`, {
    method: init.method ?? 'GET',
    headers,
    credentials: 'same-origin',
    body: init.form ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (data ?? {}) as Partial<ApiError>;
    throw new ApiRequestError(res.status, err.code, err.error ?? 'Something went wrong.');
  }
  return data as T;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (count, error) => !(error instanceof ApiRequestError && error.status < 500) && count < 2,
    },
  },
});

export const isQuotaError = (error: unknown) => error instanceof ApiRequestError && error.code === 'quota_exceeded';
export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');
