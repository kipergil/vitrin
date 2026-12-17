/**
 * Bulk import: a pasted list of links becomes draft projects, each titled and
 * described from its page's metadata. Screenshots follow in the background.
 *
 * Rules:
 * - every project is created as a DRAFT; nothing is published by an import
 * - a link already used by one of the member's projects is skipped
 * - the plan's project limit is checked once, up front, and links beyond it are
 *   skipped with a reason rather than failing the whole import
 * - a page that cannot be read still becomes a draft, titled after its address
 */
import { limitsFor } from '../../shared/limits';
import { clipText, linkKey, parseImportLinks, slugify, uniqueSlug } from '../../shared/logic';
import type { ImportResult, ImportSkip, UrlPreview } from '../../shared/types';
import type { Storage, UserRow } from '../storage';
import { badRequest } from './errors';
import { toProject } from './mappers';

export type MetaFetcher = (url: string) => Promise<UrlPreview>;

const META_CONCURRENCY = 5;
const DASHBOARD_HOSTS = ['app.powerbi.com', 'lookerstudio.google.com', 'datastudio.google.com', 'public.tableau.com'];

/** "my-app.vercel.app/tools" → "my-app.vercel.app/tools": the address, readable. */
export function titleFromUrl(raw: string): string {
  const u = new URL(raw);
  const path = u.pathname.replace(/\/+$/, '');
  return clipText(`${u.hostname.replace(/^www\./, '')}${path}`, 120);
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export async function importLinks(storage: Storage, user: UserRow, text: string, fetchMeta: MetaFetcher): Promise<ImportResult> {
  const parsed = parseImportLinks(text);
  if (!parsed.urls.length) throw badRequest('No links found. Paste one https:// address per line.');

  const existing = await storage.listProjects(user.id);
  const used = new Set(existing.filter((p) => p.project_url).map((p) => linkKey(p.project_url!)));
  const skipped: ImportSkip[] = [];
  const fresh = parsed.urls.filter((url) => {
    if (!used.has(linkKey(url))) return true;
    skipped.push({ url, reason: 'Already in your projects' });
    return false;
  });

  const max = limitsFor(user.tier).maxProjects;
  const room = Math.max(0, max - existing.length);
  for (const url of fresh.slice(room)) {
    skipped.push({ url, reason: `Your plan includes ${max} projects${user.tier === 'pro' ? '' : ' — upgrade to Pro for more'}` });
  }
  const toCreate = fresh.slice(0, room);

  const metas = await mapLimit(toCreate, META_CONCURRENCY, (url) =>
    fetchMeta(url).catch((): UrlPreview => ({ url, title: null, description: null, error: 'Could not be read' })),
  );

  const taken = existing.map((p) => p.slug);
  const created: ImportResult['created'] = [];
  for (const [i, url] of toCreate.entries()) {
    const meta = metas[i];
    const title = clipText(meta.title || titleFromUrl(url), 120);
    const description = meta.description?.trim() || null;
    const slug = uniqueSlug(slugify(title) || 'project', taken);
    try {
      const row = await storage.createProject({
        owner: user.id,
        title,
        slug,
        summary: description ? clipText(description, 240) : null,
        // The full text only when the summary had to be cut.
        ...(description && description.length > 240 ? { description: clipText(description, 10000) } : {}),
        kind: DASHBOARD_HOSTS.includes(new URL(url).hostname) ? 'dashboard' : 'app',
        status: 'draft',
        project_url: url,
        screenshot_status: 'pending',
        sort_order: existing.length + i,
      });
      taken.push(row.slug);
      created.push(toProject(row));
    } catch (error) {
      console.error('[import] create failed', url, error);
      skipped.push({ url, reason: 'Could not be saved; try adding it by hand' });
    }
  }
  return { created, skipped, invalid: parsed.invalid, overflow: parsed.overflow };
}
