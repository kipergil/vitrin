import { displayImage } from '../../shared/logic';
import { DIRECTORY_PAGE_SIZE, type DirectoryQuery } from '../../shared/schemas';
import type { DirectoryMaker, DirectoryPage, DirectoryProject } from '../../shared/types';
import type { ProfileRow, ProjectRow, Storage } from '../storage';

/**
 * The public directory (home page). Only members who opted in are in it:
 * their profile is public AND listed. Of theirs, only published projects
 * they have not switched off appear.
 *
 * Projects point at members, not at profiles, so a project search first takes
 * the listed members, then their projects. That set is capped: past this many
 * listed members the owner filter should move to a column on the project.
 */
export const MAX_LISTED_MAKERS = 500;

const EMPTY = { items: [], hasMore: false };

const imageOf = (r: ProjectRow) => displayImage({ coverImage: r.cover_image, autoScreenshot: r.auto_screenshot ?? null });

function toDirectoryProject(r: ProjectRow, maker: ProfileRow): DirectoryProject {
  return {
    id: r.id,
    title: r.title,
    slug: r.slug,
    summary: r.summary ?? null,
    kind: r.kind ?? 'other',
    image: imageOf(r),
    dateCreated: r.date_created ?? null,
    maker: { username: maker.username, displayName: maker.display_name, avatar: maker.avatar ?? null },
  };
}

const PROJECT_SORT: Record<DirectoryQuery['sort'], string[]> = {
  newest: ['-date_created'],
  updated: ['-date_updated', '-date_created'],
  name: ['title'],
};

/**
 * Before the `listed` columns exist, every directory filter names an unknown
 * field and Directus refuses it. The directory is then empty, and the health
 * route reports the fields as pending, rather than the home page failing.
 */
async function orEmptyBeforeMigration<T>(storage: Storage, run: () => Promise<DirectoryPage<T>>): Promise<DirectoryPage<T>> {
  try {
    return await run();
  } catch (error) {
    const pending = await storage.pendingFields().catch(() => []);
    if (pending.some((f) => f.endsWith('.listed'))) return EMPTY;
    throw error;
  }
}

export function directoryProjects(storage: Storage, query: DirectoryQuery): Promise<DirectoryPage<DirectoryProject>> {
  return orEmptyBeforeMigration(storage, async () => {
    const makers = await storage.listListedProfiles({ limit: MAX_LISTED_MAKERS });
    const byOwner = new Map(makers.map((p) => [p.owner, p]));
    const rows = await storage.listDirectoryProjects({
      owners: [...byOwner.keys()],
      q: query.q,
      kind: query.kind,
      sort: PROJECT_SORT[query.sort],
      limit: DIRECTORY_PAGE_SIZE + 1,
      offset: (query.page - 1) * DIRECTORY_PAGE_SIZE,
    });
    return {
      items: rows.slice(0, DIRECTORY_PAGE_SIZE).map((r) => toDirectoryProject(r, byOwner.get(r.owner)!)),
      hasMore: rows.length > DIRECTORY_PAGE_SIZE,
    };
  });
}

export function directoryMakers(storage: Storage, query: DirectoryQuery): Promise<DirectoryPage<DirectoryMaker>> {
  return orEmptyBeforeMigration(storage, async () => {
    const rows = await storage.listListedProfiles({
      q: query.q,
      sort: query.sort === 'name' ? ['display_name'] : ['-date_created'],
      limit: DIRECTORY_PAGE_SIZE + 1,
      offset: (query.page - 1) * DIRECTORY_PAGE_SIZE,
    });
    const page = rows.slice(0, DIRECTORY_PAGE_SIZE);
    const projects = await storage.listDirectoryProjects({ owners: page.map((p) => p.owner), sort: ['sort_order', '-date_created'], limit: -1 });
    return {
      items: page.map((p) => {
        const theirs = projects.filter((r) => r.owner === p.owner);
        return {
          username: p.username,
          displayName: p.display_name,
          headline: p.headline ?? null,
          avatar: p.avatar ?? null,
          projectCount: theirs.length,
          previews: theirs.map(imageOf).filter((id): id is string => Boolean(id)).slice(0, 3),
        };
      }),
      hasMore: rows.length > DIRECTORY_PAGE_SIZE,
    };
  });
}
