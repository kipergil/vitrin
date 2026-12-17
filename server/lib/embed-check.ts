import type { EmbedCheck } from '../../shared/types';
import { parseEmbedInput } from '../../shared/logic';
import { assertPublicUrl, UnsafeUrlError, type Resolver } from './security';

/** Reads the framing headers a response carries and says whether a third-party page may iframe it. */
export function framingVerdict(headers: Headers): { embeddable: boolean; reason: string | null } {
  const xfo = headers.get('x-frame-options')?.trim().toLowerCase();
  if (xfo && (xfo.startsWith('deny') || xfo.startsWith('sameorigin'))) {
    return { embeddable: false, reason: `The site sends X-Frame-Options: ${xfo.toUpperCase()}, so browsers will refuse to show it inside another page.` };
  }
  const csp = headers.get('content-security-policy')?.toLowerCase() ?? '';
  const ancestors = csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('frame-ancestors'));
  if (ancestors) {
    const sources = ancestors.split(/\s+/).slice(1);
    const open = sources.includes('*') || sources.includes('https:');
    if (!open) return { embeddable: false, reason: 'The site only allows itself or named sites to embed it (CSP frame-ancestors).' };
  }
  return { embeddable: true, reason: null };
}

/**
 * Fetches the embed target's headers so the editor can warn before a member
 * publishes a blank frame. Guarded against SSRF; redirects are followed by
 * hand so every hop is re-checked.
 */
export async function checkEmbeddable(
  input: string,
  deps: { fetch?: typeof fetch; resolve?: Resolver } = {},
): Promise<EmbedCheck> {
  const parsed = parseEmbedInput(input);
  if (!parsed) return { url: input, embeddable: false, reason: 'Paste an https:// URL or an <iframe> embed snippet.' };
  const doFetch = deps.fetch ?? fetch;
  let current = parsed;
  try {
    for (let hop = 0; hop < 4; hop++) {
      const url = await assertPublicUrl(current, deps.resolve);
      const res = await doFetch(url, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(6000),
        headers: { 'user-agent': 'VitrinEmbedCheck/1.0', accept: 'text/html,*/*' },
      });
      await res.body?.cancel().catch(() => undefined);
      const location = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && location) {
        current = new URL(location, url).toString();
        continue;
      }
      return { url: parsed, ...framingVerdict(res.headers) };
    }
    return { url: parsed, embeddable: false, reason: 'Too many redirects.' };
  } catch (error) {
    if (error instanceof UnsafeUrlError) return { url: parsed, embeddable: false, reason: error.message };
    return { url: parsed, embeddable: true, reason: 'Could not reach the site to check — it may still work.' };
  }
}
