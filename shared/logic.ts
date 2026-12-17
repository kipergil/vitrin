import type { ProjectSort } from './enums';

/** Pure helpers shared by server and client. No I/O. */

const RESERVED_USERNAMES = new Set([
  'admin', 'api', 'app', 'dashboard', 'u', 'sign-in', 'sign-up', 'pricing', 'settings', 'help', 'about',
  'vitrin', 'support', 'static', 'assets', 'new', 'edit', 'me', 'null', 'undefined',
]);

export function isReservedUsername(username: string): boolean {
  return RESERVED_USERNAMES.has(username.toLowerCase());
}

const TR_MAP: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', İ: 'i' };

export function slugify(input: string, maxLength = 60): string {
  const slug = input
    .replace(/[çğıöşüİ]/g, (c) => TR_MAP[c] ?? c)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
  return slug;
}

/** Appends -2, -3… until `taken` no longer contains the slug. */
export function uniqueSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const root = base || 'project';
  if (!used.has(root)) return root;
  for (let i = 2; ; i++) {
    const candidate = `${root}-${i}`;
    if (!used.has(candidate)) return candidate;
  }
}

/**
 * Accepts what a member pastes into the embed field — a bare URL or a whole
 * <iframe> snippet (Power BI's "Embed" dialog hands out the latter) — and
 * returns the https URL to frame, or null when there is none.
 */
export function parseEmbedInput(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  let candidate = text;
  if (/<iframe[\s>]/i.test(text)) {
    const match = text.match(/<iframe\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (!match) return null;
    candidate = (match[1] ?? match[2] ?? match[3] ?? '').replace(/&amp;/g, '&').trim();
  }
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  return url.toString();
}

export interface SortableProject {
  title: string;
  summary?: string | null;
  kind?: string | null;
  featured?: boolean | null;
  sortOrder?: number | null;
  dateCreated?: string | null;
  categoryIds?: string[];
}

export function filterProjects<T extends SortableProject>(
  projects: T[],
  opts: { query?: string; categoryId?: string | null; kind?: string | null },
): T[] {
  const q = (opts.query ?? '').trim().toLocaleLowerCase();
  return projects.filter((p) => {
    if (opts.categoryId && !(p.categoryIds ?? []).includes(opts.categoryId)) return false;
    if (opts.kind && p.kind !== opts.kind) return false;
    if (!q) return true;
    return `${p.title} ${p.summary ?? ''} ${p.kind ?? ''}`.toLocaleLowerCase().includes(q);
  });
}

export function sortProjects<T extends SortableProject>(projects: T[], sort: ProjectSort): T[] {
  const byDate = (a: T, b: T) => (a.dateCreated ?? '').localeCompare(b.dateCreated ?? '');
  const copy = [...projects];
  switch (sort) {
    case 'newest':
      return copy.sort((a, b) => byDate(b, a));
    case 'oldest':
      return copy.sort(byDate);
    case 'title':
      return copy.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
    case 'custom':
      // The member's order; projects never placed (equal sort_order) newest first, as on the dashboard.
      return copy.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || byDate(b, a));
    case 'featured':
    default:
      return copy.sort(
        (a, b) =>
          Number(Boolean(b.featured)) - Number(Boolean(a.featured)) ||
          (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
          byDate(b, a),
      );
  }
}

/** First day of the current UTC month / day, as ISO strings, for quota windows. */
export function startOfUtcMonth(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}
export function startOfUtcDay(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

// ---- images ------------------------------------------------------------------------

/** The image to show for a project: the member's cover, else the automatic screenshot. */
export function displayImage(p: { coverImage: string | null; autoScreenshot?: string | null }): string | null {
  return p.coverImage ?? p.autoScreenshot ?? null;
}

// ---- bulk import -------------------------------------------------------------------

export const IMPORT_MAX_LINKS = 25;

export interface ParsedLinks {
  /** Unique http(s) URLs, in the order pasted, at most IMPORT_MAX_LINKS. */
  urls: string[];
  /** Tokens that looked like they were meant to be links but are not usable. */
  invalid: string[];
  /** Unique links beyond the limit, not included in urls. */
  overflow: number;
}

/** Comparison key: scheme-less, lower-case host, no "www.", no trailing slash, no fragment. */
export function linkKey(raw: string): string {
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const path = u.pathname.replace(/\/+$/, '');
    return `${host}${u.port ? `:${u.port}` : ''}${path}${u.search}`;
  } catch {
    return raw.trim().toLowerCase();
  }
}

const TRIM_START = /^[<("'\[`]+/;
const TRIM_END = /[>)"'\]`.,;:!?]+$/;
/** A bare domain such as "example.com/app": letters, a dot, a 2+ letter TLD. */
const BARE_DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d+)?(?:[/?#].*)?$/i;

/**
 * Pulls links out of pasted text: one per line, or several separated by spaces
 * or commas, Markdown "[name](url)" included. "example.com" becomes https.
 * Anything else that is not a link — bullets, numbers, prose — is ignored;
 * only tokens that look like a mangled link are reported as invalid.
 */
export function parseImportLinks(text: string): ParsedLinks {
  const urls: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  let overflow = 0;
  // "[label](url)" → " url ": the label is prose, the URL is what we want.
  const flat = text.replace(/\[[^\]]*\]\(([^)\s]+)\)/g, ' $1 ');
  for (const rawToken of flat.split(/[\s,]+/)) {
    const token = rawToken.replace(TRIM_START, '').replace(TRIM_END, '');
    if (!token) continue;
    const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(token);
    let candidate: string | null = null;
    if (/^https?:\/\//i.test(token)) candidate = token;
    else if (!hasScheme && BARE_DOMAIN.test(token)) candidate = `https://${token}`;
    else {
      if (hasScheme || token.includes('://')) invalid.push(token.slice(0, 200));
      continue;
    }
    let url: URL;
    try {
      url = new URL(candidate);
    } catch {
      invalid.push(token.slice(0, 200));
      continue;
    }
    if (!url.hostname.includes('.') || url.username || url.password) {
      invalid.push(token.slice(0, 200));
      continue;
    }
    url.hash = '';
    const href = url.toString();
    const key = linkKey(href);
    if (seen.has(key)) continue;
    seen.add(key);
    if (urls.length >= IMPORT_MAX_LINKS) overflow += 1;
    else urls.push(href);
  }
  return { urls, invalid, overflow };
}

/** Shortens text to max characters, ending in an ellipsis when cut. */
export function clipText(text: string, max: number): string {
  const t = text.trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** Moves the item at `from` to `to`, returning a new array. Out-of-range moves return a copy unchanged. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const copy = [...items];
  if (from < 0 || from >= copy.length || to < 0 || to >= copy.length || from === to) return copy;
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}
