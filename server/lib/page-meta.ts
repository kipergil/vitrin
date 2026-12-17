import type { UrlPreview } from '../../shared/types';
import { fetchPublic, type PublicFetchDeps } from './fetch-public';
import { UnsafeUrlError } from './security';

const MAX_BYTES = 512 * 1024; // the <head> is near the top; never buffer a whole large page

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

/** Decodes the HTML entities that turn up in titles and meta tags. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (whole, code: string) => {
    const lower = code.toLowerCase();
    if (lower.startsWith('#x')) return safeCodePoint(parseInt(lower.slice(2), 16)) ?? whole;
    if (lower.startsWith('#')) return safeCodePoint(parseInt(lower.slice(1), 10)) ?? whole;
    return NAMED[lower] ?? whole;
  });
}
function safeCodePoint(n: number): string | null {
  return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : null;
}

const clean = (value: string | undefined | null, max: number): string | null => {
  if (!value) return null;
  const text = decodeEntities(value).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
};

/** Attributes of one tag, keys lower-cased. Handles both quote styles and bare values. */
function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  }
  return out;
}

/**
 * Pulls a title and description out of an HTML document: Open Graph first,
 * then Twitter cards, then <title> and <meta name="description">. Pure: no
 * I/O, never executes anything from the page.
 */
export function parsePageMeta(html: string): { title: string | null; description: string | null } {
  const head = html.slice(0, MAX_BYTES);
  const metas = new Map<string, string>();
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attributes(m[0]);
    const key = (a.property ?? a.name ?? '').toLowerCase();
    if (key && a.content !== undefined && !metas.has(key)) metas.set(key, a.content);
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1];
  return {
    title: clean(metas.get('og:title') ?? metas.get('twitter:title') ?? titleTag, 120),
    description: clean(metas.get('og:description') ?? metas.get('twitter:description') ?? metas.get('description'), 1000),
  };
}

async function readCapped(response: Response): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  await reader.cancel().catch(() => undefined);
  const bytes = new Uint8Array(Math.min(size, MAX_BYTES));
  let offset = 0;
  for (const c of chunks) {
    const part = c.subarray(0, Math.min(c.byteLength, bytes.byteLength - offset));
    bytes.set(part, offset);
    offset += part.byteLength;
    if (offset >= bytes.byteLength) break;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

/**
 * One plain GET of a member's project URL to suggest a title and description.
 * Behind the SSRF guard; reads at most 512 KB; only HTML is parsed.
 */
export async function fetchPageMeta(input: string, deps: PublicFetchDeps = {}): Promise<UrlPreview> {
  let url: string;
  try {
    url = new URL(input.trim()).toString();
  } catch {
    return { url: input, title: null, description: null, error: 'Paste a full https:// address.' };
  }
  try {
    const result = await fetchPublic(url, deps);
    if ('tooManyRedirects' in result) return { url, title: null, description: null, error: 'That address redirects too many times.' };
    const { response } = result;
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return { url, title: null, description: null, error: `The site answered ${response.status}.` };
    }
    const type = response.headers.get('content-type') ?? '';
    if (type && !/html|xml/i.test(type)) {
      await response.body?.cancel().catch(() => undefined);
      return { url, title: null, description: null, error: 'That address is not a web page.' };
    }
    const meta = parsePageMeta(await readCapped(response));
    return { url, ...meta, error: meta.title || meta.description ? null : 'The page has no title or description to use.' };
  } catch (error) {
    if (error instanceof UnsafeUrlError) return { url, title: null, description: null, error: error.message };
    return { url, title: null, description: null, error: 'Could not reach the site.' };
  }
}
