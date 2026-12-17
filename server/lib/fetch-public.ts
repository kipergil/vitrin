import { assertPublicUrl, type Resolver } from './security';

export interface PublicFetchDeps {
  fetch?: typeof fetch;
  resolve?: Resolver;
}

/**
 * GET a user-supplied URL through the SSRF guard. Redirects are followed by
 * hand so every hop is re-checked against the guard; the caller gets the final
 * response and the URL it came from.
 */
export async function fetchPublic(
  input: string,
  deps: PublicFetchDeps = {},
  opts: { accept?: string; userAgent?: string; timeoutMs?: number; maxHops?: number } = {},
): Promise<{ response: Response; url: string } | { tooManyRedirects: true }> {
  const doFetch = deps.fetch ?? fetch;
  let current = input;
  for (let hop = 0; hop < (opts.maxHops ?? 4); hop++) {
    const url = await assertPublicUrl(current, deps.resolve);
    const response = await doFetch(url, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(opts.timeoutMs ?? 6000),
      headers: { 'user-agent': opts.userAgent ?? 'Vitrin/1.0 (+link preview)', accept: opts.accept ?? 'text/html,*/*' },
    });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel().catch(() => undefined);
      current = new URL(location, url).toString();
      continue;
    }
    return { response, url: url.toString() };
  }
  return { tooManyRedirects: true };
}
