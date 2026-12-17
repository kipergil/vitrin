import { slugify, uniqueSlug } from '../../shared/logic';
import type { CategoryInput, LinkInput, ProfileUpdate, ProjectCreate, ProjectUpdate } from '../../shared/schemas';
import type { Category, Profile, Project, ProjectDetail, Screenshot, SocialLink } from '../../shared/types';
import { toRowPatch } from '../lib/payload';
import { sniffImage } from '../lib/security';
import { isUniqueViolation, type ProjectRow, type Storage, type UserRow } from '../storage';
import { badRequest, conflict, notFound } from './errors';
import { toCategory, toLink, toProfile, toProject, toScreenshot } from './mappers';
import * as quota from './quota';

/**
 * Permission resolution: a record another member owns is reported as "not
 * found", never "forbidden", so ids cannot be probed for existence.
 */
export async function loadOwnedProject(storage: Storage, user: UserRow, id: string): Promise<ProjectRow> {
  const row = await storage.getProject(id);
  if (!row || row.owner !== user.id) throw notFound('Project not found');
  return row;
}

async function assertOwnsFile(storage: Storage, user: UserRow, fileId: string | null | undefined): Promise<void> {
  if (fileId && !(await storage.ownsFile(user.id, fileId))) throw badRequest('That image is not one of your uploads.');
}

async function assertOwnsCategories(storage: Storage, user: UserRow, ids: string[] | undefined): Promise<void> {
  if (!ids?.length) return;
  const mine = new Set((await storage.listCategories(user.id)).map((c) => c.id));
  if (ids.some((id) => !mine.has(id))) throw badRequest('One of those categories is not yours.');
}

async function categoryMap(storage: Storage, projectIds: string[]): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  for (const row of await storage.listProjectCategories(projectIds)) {
    map.set(row.project, [...(map.get(row.project) ?? []), row.category]);
  }
  return map;
}

async function syncCategories(storage: Storage, projectId: string, wanted: string[]): Promise<void> {
  const current = await storage.listProjectCategories([projectId]);
  const want = new Set(wanted);
  await storage.removeProjectCategories(current.filter((r) => !want.has(r.category)).map((r) => r.id));
  const have = new Set(current.map((r) => r.category));
  for (const id of want) if (!have.has(id)) await storage.addProjectCategory(projectId, id);
}

const PROJECT_COLUMNS = {
  title: 'title',
  summary: 'summary',
  description: 'description',
  kind: 'kind',
  status: 'status',
  projectUrl: 'project_url',
  repoUrl: 'repo_url',
  embedUrl: 'embed_url',
  embedEnabled: 'embed_enabled',
  embedHeight: 'embed_height',
  coverImage: 'cover_image',
  featured: 'featured',
  listed: 'listed',
  feedbackEnabled: 'feedback_enabled',
  sortOrder: 'sort_order',
} as const;

export async function listProjects(storage: Storage, user: UserRow): Promise<Project[]> {
  const rows = await storage.listProjects(user.id);
  const cats = await categoryMap(storage, rows.map((r) => r.id));
  return rows.map((r) => toProject(r, cats.get(r.id) ?? []));
}

export async function projectDetail(storage: Storage, row: ProjectRow): Promise<ProjectDetail> {
  const [cats, shots, links] = await Promise.all([
    categoryMap(storage, [row.id]),
    storage.listScreenshots(row.id),
    storage.listLinks(row.owner, row.id),
  ]);
  return {
    ...toProject(row, cats.get(row.id) ?? []),
    screenshots: shots.map(toScreenshot).filter((s): s is Screenshot => s !== null),
    links: links.map(toLink),
  };
}

export async function createProject(storage: Storage, user: UserRow, input: ProjectCreate): Promise<ProjectDetail> {
  await quota.assertCanCreateProject(storage, user);
  const embedEnabled = Boolean(input.embedEnabled && input.embedUrl);
  if (embedEnabled) await quota.assertCanEnableEmbed(storage, user);
  await assertOwnsFile(storage, user, input.coverImage);
  await assertOwnsCategories(storage, user, input.categoryIds);

  const taken = (await storage.listProjects(user.id)).map((p) => p.slug);
  const slug = uniqueSlug(slugify(input.title), taken);
  const row = await storage.createProject({
    ...toRowPatch(input, PROJECT_COLUMNS),
    owner: user.id,
    slug,
    embed_enabled: embedEnabled,
    // A link means the screenshot job has something to capture.
    ...(input.projectUrl ? { screenshot_status: 'pending' } : {}),
  });
  if (input.categoryIds?.length) await syncCategories(storage, row.id, input.categoryIds);
  return projectDetail(storage, row);
}

export async function updateProject(storage: Storage, user: UserRow, id: string, input: ProjectUpdate): Promise<ProjectDetail> {
  const existing = await loadOwnedProject(storage, user, id);
  const patch = toRowPatch(input, PROJECT_COLUMNS);

  // The embed gate looks at the state the record will be in, not just the keys sent.
  const nextUrl = 'embed_url' in patch ? (patch.embed_url as string | null) : existing.embed_url;
  const nextEnabled = ('embed_enabled' in patch ? Boolean(patch.embed_enabled) : Boolean(existing.embed_enabled)) && Boolean(nextUrl);
  if (nextEnabled && !existing.embed_enabled) await quota.assertCanEnableEmbed(storage, user, id);
  if ('embed_enabled' in patch || 'embed_url' in patch) patch.embed_enabled = nextEnabled;
  // A new link makes the old screenshot stale: queue a fresh one (the old image stays until it lands).
  if ('project_url' in patch && (patch.project_url ?? null) !== (existing.project_url ?? null)) {
    patch.screenshot_status = patch.project_url ? 'pending' : 'skipped';
  }

  if (input.coverImage && input.coverImage !== existing.cover_image) await assertOwnsFile(storage, user, input.coverImage);
  await assertOwnsCategories(storage, user, input.categoryIds);

  const row = Object.keys(patch).length ? await storage.updateProject(id, patch) : existing;
  if (input.categoryIds) await syncCategories(storage, id, input.categoryIds);
  if ('cover_image' in patch && existing.cover_image && existing.cover_image !== patch.cover_image) {
    await storage.deleteFileQuietly(existing.cover_image);
  }
  return projectDetail(storage, row);
}

/**
 * Sets the member's own project order. The list must name every one of their
 * projects exactly once: a partial or foreign list is refused, so a stale tab
 * cannot silently drop a project out of the order. Only rows whose position
 * changed are written.
 */
export async function reorderProjects(storage: Storage, user: UserRow, ids: string[]): Promise<Project[]> {
  const rows = await storage.listProjects(user.id);
  const mine = new Set(rows.map((r) => r.id));
  if (new Set(ids).size !== ids.length || ids.length !== rows.length || ids.some((id) => !mine.has(id))) {
    throw conflict('Your project list has changed. Reload and try again.');
  }
  const byId = new Map(rows.map((r) => [r.id, r]));
  const changed = ids.map((id, index) => ({ id, index })).filter(({ id, index }) => byId.get(id)!.sort_order !== index);
  for (const { id, index } of changed) await storage.updateProject(id, { sort_order: index });
  return listProjects(storage, user);
}

export async function deleteProject(storage: Storage, user: UserRow, id: string): Promise<void> {
  const existing = await loadOwnedProject(storage, user, id);
  const shots = await storage.listScreenshots(id);
  await storage.deleteProject(id); // children cascade in the database
  await Promise.all(
    [existing.cover_image, existing.auto_screenshot, ...shots.map((s) => s.file)].map((f) => storage.deleteFileQuietly(f)),
  );
}

// ---- uploads and screenshots ---------------------------------------------------------

export interface IncomingFile {
  buffer: Uint8Array;
  size: number;
}

/** Type is decided from the bytes; the filename and the browser's claimed type are ignored. */
export async function uploadImage(storage: Storage, user: UserRow, file: IncomingFile | undefined): Promise<string> {
  if (!file) throw badRequest('Attach an image.');
  const kind = sniffImage(file.buffer);
  if (!kind) throw badRequest('Upload a PNG, JPEG, WebP or GIF image. SVG is not accepted.');
  await quota.assertCanUpload(storage, user, file.size);
  return storage.uploadImage(user.id, file.buffer, `vitrin-${Date.now()}.${kind.extension}`, kind.mime);
}

export async function addScreenshot(storage: Storage, user: UserRow, projectId: string, file: IncomingFile | undefined): Promise<Screenshot> {
  await loadOwnedProject(storage, user, projectId);
  await quota.assertCanAddScreenshot(storage, user, projectId);
  const fileId = await uploadImage(storage, user, file);
  const count = await storage.countScreenshots(projectId);
  const row = await storage.createScreenshot({ owner: user.id, project: projectId, file: fileId, sort_order: count });
  return toScreenshot(row)!;
}

export async function updateScreenshot(storage: Storage, user: UserRow, id: string, input: { caption: string | null }): Promise<Screenshot> {
  const row = await storage.getScreenshot(id);
  if (!row || row.owner !== user.id) throw notFound('Screenshot not found');
  return toScreenshot(await storage.updateScreenshot(id, toRowPatch(input, { caption: 'caption' })))!;
}

export async function deleteScreenshot(storage: Storage, user: UserRow, id: string): Promise<void> {
  const row = await storage.getScreenshot(id);
  if (!row || row.owner !== user.id) throw notFound('Screenshot not found');
  await storage.deleteScreenshot(id);
  await storage.deleteFileQuietly(row.file);
}

// ---- categories ----------------------------------------------------------------------

export async function listCategories(storage: Storage, user: UserRow): Promise<Category[]> {
  return (await storage.listCategories(user.id)).map(toCategory);
}

export async function createCategory(storage: Storage, user: UserRow, input: CategoryInput): Promise<Category> {
  await quota.assertCanCreateCategory(storage, user);
  const existing = await storage.listCategories(user.id);
  if (existing.some((c) => c.name.toLocaleLowerCase() === input.name.toLocaleLowerCase())) {
    throw conflict('You already have a category with that name.');
  }
  const slug = uniqueSlug(slugify(input.name) || 'category', existing.map((c) => c.slug));
  return toCategory(await storage.createCategory({ owner: user.id, name: input.name, slug, sort_order: existing.length }));
}

export async function renameCategory(storage: Storage, user: UserRow, id: string, input: CategoryInput): Promise<Category> {
  const row = await storage.getCategory(id);
  if (!row || row.owner !== user.id) throw notFound('Category not found');
  return toCategory(await storage.updateCategory(id, { name: input.name }));
}

export async function deleteCategory(storage: Storage, user: UserRow, id: string): Promise<void> {
  const row = await storage.getCategory(id);
  if (!row || row.owner !== user.id) throw notFound('Category not found');
  await storage.deleteCategory(id);
}

// ---- links ---------------------------------------------------------------------------

export async function listProfileLinks(storage: Storage, user: UserRow): Promise<SocialLink[]> {
  return (await storage.listLinks(user.id, null)).map(toLink);
}

export async function createLink(storage: Storage, user: UserRow, input: LinkInput): Promise<SocialLink> {
  const projectId = input.projectId ?? null;
  if (projectId) await loadOwnedProject(storage, user, projectId);
  await quota.assertCanAddLink(storage, user, projectId);
  const count = await storage.countLinks(user.id, projectId);
  return toLink(
    await storage.createLink({
      owner: user.id,
      project: projectId,
      platform: input.platform,
      url: input.url,
      label: input.label ?? null,
      sort_order: count,
    }),
  );
}

export async function deleteLink(storage: Storage, user: UserRow, id: string): Promise<void> {
  const row = await storage.getLink(id);
  if (!row || row.owner !== user.id) throw notFound('Link not found');
  await storage.deleteLink(id);
}

// ---- profile -------------------------------------------------------------------------

const PROFILE_COLUMNS = {
  username: 'username',
  displayName: 'display_name',
  headline: 'headline',
  bio: 'bio',
  avatar: 'avatar',
  accent: 'accent',
  layout: 'layout',
  isPublic: 'is_public',
  listed: 'listed',
} as const;

export async function updateProfile(storage: Storage, user: UserRow, input: ProfileUpdate): Promise<Profile> {
  const existing = await storage.getProfileByOwner(user.id);
  if (!existing) throw notFound('Profile not found');
  quota.assertCanUseAccent(user, input.accent);
  if (input.avatar && input.avatar !== existing.avatar) await assertOwnsFile(storage, user, input.avatar);
  if (input.username && input.username !== existing.username) {
    if (await storage.getProfileByUsername(input.username)) throw conflict('That username is taken.');
  }
  const patch = toRowPatch(input, PROFILE_COLUMNS);
  if (!Object.keys(patch).length) return toProfile(existing);
  try {
    const row = await storage.updateProfile(existing.id, patch);
    if ('avatar' in patch && existing.avatar && existing.avatar !== patch.avatar) await storage.deleteFileQuietly(existing.avatar);
    return toProfile(row);
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict('That username is taken.');
    throw error;
  }
}
