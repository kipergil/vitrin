import { createDirectus, rest, staticToken } from '@directus/sdk';

export interface DirectusConfig {
  url: string;
  token: string;
  /** Tests pass a fake here; production uses the global fetch. */
  fetch?: typeof fetch;
}

/** The server's only Directus client. The token is the narrow "Vitrin Service" one. */
export function createDirectusClient(config: DirectusConfig) {
  return createDirectus<any>(config.url, config.fetch ? { globals: { fetch: config.fetch } } : undefined)
    .with(staticToken(config.token))
    .with(rest());
}

export type DirectusClient = ReturnType<typeof createDirectusClient>;

export function directusErrorCode(error: unknown): string | null {
  const e = error as { errors?: { extensions?: { code?: string } }[] };
  return e?.errors?.[0]?.extensions?.code ?? null;
}

export function directusStatus(error: unknown): number | null {
  const e = error as { response?: { status?: number } };
  return e?.response?.status ?? null;
}
