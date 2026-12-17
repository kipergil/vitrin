import { limitsFor, type TierLimits } from '../../shared/limits';
import type { Profile, PublicPortfolio, PublicProject } from '../../shared/types';
import type { ProfileRow, ProjectRow, Storage, UserRow } from '../storage';
import { notFound } from './errors';
import { toCategory, toLink, toProfile, toProject } from './mappers';
import { projectDetail } from './projects';

/**
 * What a visitor may see. A private page and a draft project answer "not
 * found" to everyone but their owner.
 */

function publicProfile(row: ProfileRow, limits: TierLimits): Omit<Profile, 'isPublic' | 'listed'> {
  const { isPublic: _isPublic, listed: _listed, ...profile } = toProfile(row);
  return { ...profile, accent: limits.customAccent ? profile.accent : 'ink' };
}

/**
 * Embeds are re-gated on read, so a downgrade takes effect without touching
 * the member's data: the oldest `maxEmbeds` embedded projects keep their frame.
 */
export function allowedEmbedIds(projects: Pick<ProjectRow, 'id' | 'embed_enabled' | 'embed_url' | 'date_created'>[], limits: TierLimits): Set<string> {
  const embedded = projects
    .filter((p) => p.embed_enabled && p.embed_url)
    .sort((a, b) => (a.date_created ?? '').localeCompare(b.date_created ?? ''));
  return new Set(embedded.slice(0, limits.maxEmbeds).map((p) => p.id));
}

async function loadVisiblePage(storage: Storage, username: string, viewer: UserRow | null) {
  const profile = await storage.getProfileByUsername(username.toLowerCase());
  if (!profile) throw notFound('No such page');
  const isOwner = viewer?.id === profile.owner;
  if (!profile.is_public && !isOwner) throw notFound('No such page');
  const owner = await storage.getUserById(profile.owner);
  const limits = limitsFor(owner?.tier);
  return { profile, isOwner, limits };
}

export async function getPublicPortfolio(storage: Storage, username: string, viewer: UserRow | null): Promise<PublicPortfolio> {
  const { profile, limits } = await loadVisiblePage(storage, username, viewer);
  const [rows, categories, links] = await Promise.all([
    storage.listProjects(profile.owner, { publishedOnly: true }),
    storage.listCategories(profile.owner),
    storage.listLinks(profile.owner, null),
  ]);
  const joins = await storage.listProjectCategories(rows.map((r) => r.id));
  const embeds = allowedEmbedIds(rows, limits);
  const projects = rows.map((r) => {
    const p = toProject(r, joins.filter((j) => j.project === r.id).map((j) => j.category));
    // The list never needs the long text or the frame URL.
    return { ...p, description: null, embedUrl: null, embedEnabled: embeds.has(r.id) };
  });
  const used = new Set(projects.flatMap((p) => p.categoryIds));
  return {
    profile: publicProfile(profile, limits),
    links: links.map(toLink),
    categories: categories.filter((c) => used.has(c.id)).map(toCategory),
    projects,
    showBranding: !limits.hideBranding,
  };
}

export async function getPublicProject(storage: Storage, username: string, slug: string, viewer: UserRow | null): Promise<PublicProject> {
  const { profile, isOwner, limits } = await loadVisiblePage(storage, username, viewer);
  const row = await storage.getProjectBySlug(profile.owner, slug);
  if (!row || (row.status !== 'published' && !isOwner)) throw notFound('No such project');
  const [detail, categories, published] = await Promise.all([
    projectDetail(storage, row),
    storage.listCategories(profile.owner),
    storage.listProjects(profile.owner, { publishedOnly: true }),
  ]);
  const embedOk = allowedEmbedIds(published.some((p) => p.id === row.id) ? published : [...published, row], limits).has(row.id);
  return {
    profile: publicProfile(profile, limits),
    project: { ...detail, embedEnabled: embedOk, embedUrl: embedOk ? detail.embedUrl : null },
    categories: categories.filter((c) => detail.categoryIds.includes(c.id)).map(toCategory),
    showBranding: !limits.hideBranding,
  };
}
