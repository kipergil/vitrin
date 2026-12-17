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
