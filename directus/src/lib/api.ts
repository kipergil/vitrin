import { createDirectus, rest, staticToken } from '@directus/sdk';

/** The four verbs the appliers need. Everything goes through @directus/sdk. */
export interface DirectusApi {
  get<T = any>(path: string, params?: Record<string, unknown>): Promise<T>;
  post<T = any>(path: string, body: unknown): Promise<T>;
  patch<T = any>(path: string, body: unknown): Promise<T>;
}

export function createApi(url: string, token: string): DirectusApi {
  const client = createDirectus(url).with(staticToken(token)).with(rest());
  const send = <T>(method: 'GET' | 'POST' | 'PATCH', path: string, params?: Record<string, unknown>, body?: unknown) =>
    client.request<T>(() => ({
      path,
      method,
      params,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    }));
  return {
    get: (path, params) => send('GET', path, params),
    post: (path, body) => send('POST', path, undefined, body),
    patch: (path, body) => send('PATCH', path, undefined, body),
  };
}

/** Wraps an api so writes are logged and skipped. Reads still hit the instance. */
export function dryRun(api: DirectusApi): DirectusApi {
  return {
    get: api.get,
    post: async (path) => ({ id: `dry-run:${path}` }) as any,
    patch: async () => ({}) as any,
  };
}

export function describeError(error: unknown): string {
  const e = error as { errors?: { message?: string }[]; message?: string };
  return e?.errors?.map((x) => x.message).join('; ') || e?.message || String(error);
}
