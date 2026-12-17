/**
 * THE ONLY module that calls Directus. Typed per collection, snake_case rows
 * in and out; nothing above this layer knows Directus exists.
 */
import {
  aggregate,
  createItem,
  deleteFile,
  deleteItem,
  deleteItems,
  readAssetRaw,
  readItems,
  updateItem,
  uploadFiles,
} from '@directus/sdk';
import type { FeedbackStatus, ImageVariant, LinkPlatform, PageAccent, PageLayout, ProjectKind, ProjectStatus, ScreenshotStatus, Tier } from '../shared/enums';
import { directusErrorCode, directusStatus, type DirectusClient } from './lib/directus';
import { SchemaGuard } from './lib/schema-guard';

export interface UserRow {
  id: string;
  external_user_id: string;
  email: string | null;
  name: string | null;
  tier: Tier | null;
  is_admin: boolean | null;
  stripe_customer_id: string | null;
}
export interface ProfileRow {
  id: string;
  owner: string;
  username: string;
  display_name: string;
  headline: string | null;
  bio: string | null;
  avatar: string | null;
  accent: PageAccent | null;
  layout?: PageLayout | null;
  is_public: boolean;
  /** Opt-in to the directory and search engines. Absent until the migration lands. */
  listed?: boolean | null;
  date_created?: string | null;
}
export interface ProjectRow {
  id: string;
  owner: string;
  title: string;
  slug: string;
  summary: string | null;
  description: string | null;
  kind: ProjectKind | null;
  status: ProjectStatus;
  project_url: string | null;
  repo_url: string | null;
  embed_url: string | null;
  embed_enabled: boolean;
  embed_height?: number | null;
  cover_image: string | null;
  auto_screenshot?: string | null;
  screenshot_status?: ScreenshotStatus | null;
  screenshot_at?: string | null;
  featured: boolean;
  /** Per-project directory switch; null/absent means listed. */
  listed?: boolean | null;
  feedback_enabled: boolean;
  sort_order: number | null;
  date_created: string | null;
  date_updated: string | null;
}
export interface CategoryRow {
  id: string;
  owner: string;
  name: string;
  slug: string;
  sort_order: number | null;
}
export interface ProjectCategoryRow {
  id: string;
  project: string;
  category: string;
}
export interface ScreenshotRow {
  id: string;
  owner: string;
  project: string;
  file: string | null;
  caption: string | null;
  sort_order: number | null;
}
export interface LinkRow {
  id: string;
  owner: string;
  project: string | null;
  platform: LinkPlatform;
  url: string;
  label: string | null;
  sort_order: number | null;
}
export interface FeedbackRow {
  id: string;
  owner: string;
  project: string;
  author_name: string | null;
  author_email: string | null;
  rating: number | null;
  message: string;
  status: FeedbackStatus;
  date_created: string | null;
}

const C = {
  users: 'vitrin_users',
  profiles: 'vitrin_profiles',
  projects: 'vitrin_projects',
  categories: 'vitrin_categories',
  projectCategories: 'vitrin_project_categories',
  screenshots: 'vitrin_screenshots',
  links: 'vitrin_links',
  feedback: 'vitrin_feedback',
  uploads: 'vitrin_uploads',
} as const;

const F = {
  users: ['id', 'external_user_id', 'email', 'name', 'tier', 'is_admin', 'stripe_customer_id'],
  profiles: ['id', 'owner', 'username', 'display_name', 'headline', 'bio', 'avatar', 'accent', 'layout', 'is_public', 'listed', 'date_created'],
  projects: [
    'id', 'owner', 'title', 'slug', 'summary', 'description', 'kind', 'status', 'project_url', 'repo_url',
    'embed_url', 'embed_enabled', 'embed_height', 'cover_image', 'auto_screenshot', 'screenshot_status', 'screenshot_at',
    'featured', 'listed', 'feedback_enabled', 'sort_order', 'date_created', 'date_updated',
  ],
  categories: ['id', 'owner', 'name', 'slug', 'sort_order'],
  projectCategories: ['id', 'project', 'category'],
  screenshots: ['id', 'owner', 'project', 'file', 'caption', 'sort_order'],
  links: ['id', 'owner', 'project', 'platform', 'url', 'label', 'sort_order'],
  feedback: ['id', 'owner', 'project', 'author_name', 'author_email', 'rating', 'message', 'status', 'date_created'],
  uploads: ['id', 'owner', 'file', 'date_created'],
} as const;

const VARIANTS: Record<ImageVariant, { width: number; quality: number }> = {
  thumb: { width: 640, quality: 78 },
  cover: { width: 1400, quality: 82 },
  full: { width: 2400, quality: 88 },
};

type Filter = Record<string, unknown>;
type Insert<T> = Partial<Omit<T, 'id'>>;

export function isUniqueViolation(error: unknown): boolean {
  return directusErrorCode(error) === 'RECORD_NOT_UNIQUE';
}

export class Storage {
  readonly guard: SchemaGuard;

  constructor(private client: DirectusClient, guard?: SchemaGuard) {
    this.guard = guard ?? new SchemaGuard((collection, field) => this.fieldExists(collection, field));
  }

  /** One cheap read naming a single field: Directus answers 400/403 when it does not exist. */
  private async fieldExists(collection: string, field: string): Promise<boolean> {
    try {
      await this.client.request(readItems(collection, { fields: [field], limit: 1 }));
      return true;
    } catch (error) {
      const status = directusStatus(error);
      const code = directusErrorCode(error);
      if (status === 400 || status === 403 || code === 'FORBIDDEN' || code === 'INVALID_QUERY') return false;
      throw error;
    }
  }

  // ---- generic, guarded primitives -------------------------------------------------

  private list<T>(collection: string, fields: readonly string[], query: { filter?: Filter; sort?: string[]; limit?: number; offset?: number } = {}): Promise<T[]> {
    // The SDK sends an undefined option as the text "undefined", which Directus rejects: leave unset options out.
    const set = Object.fromEntries(Object.entries(query).filter(([, v]) => v !== undefined));
    return this.guard.read(collection, fields, (f) =>
      this.client.request(readItems(collection, { limit: -1, ...set, fields: f })) as Promise<T[]>,
    );
  }

  private async one<T>(collection: string, fields: readonly string[], filter: Filter): Promise<T | null> {
    return (await this.list<T>(collection, fields, { filter, limit: 1 }))[0] ?? null;
  }

  private insert<T>(collection: string, fields: readonly string[], payload: Record<string, unknown>): Promise<T> {
    return this.guard.create(collection, fields, payload, (p, f) =>
      this.client.request(createItem(collection, p, { fields: f })) as Promise<T>,
    );
  }

  private patch<T>(collection: string, fields: readonly string[], id: string, payload: Record<string, unknown>): Promise<T> {
    return this.guard.update(collection, fields, payload, (p, f) =>
      this.client.request(updateItem(collection, id, p, { fields: f })) as Promise<T>,
    );
  }

  private remove(collection: string, id: string): Promise<void> {
    return this.guard.read(collection, [], () => this.client.request(deleteItem(collection, id)) as Promise<void>);
  }

  private count(collection: string, filter: Filter): Promise<number> {
    return this.guard.read(collection, [], async () => {
      const rows = (await this.client.request(aggregate(collection, { aggregate: { count: '*' }, query: { filter } }))) as any[];
      const value = rows[0]?.count;
      return Number(typeof value === 'object' && value !== null ? Object.values(value)[0] : value) || 0;
    });
  }

  // ---- users -----------------------------------------------------------------------

  getUserByExternalId(externalId: string) {
    return this.one<UserRow>(C.users, F.users, { external_user_id: { _eq: externalId } });
  }
  getUserById(id: string) {
    return this.one<UserRow>(C.users, F.users, { id: { _eq: id } });
  }
  getUserByStripeCustomer(customerId: string) {
    return this.one<UserRow>(C.users, F.users, { stripe_customer_id: { _eq: customerId } });
  }
  createUser(data: Insert<UserRow>) {
    return this.insert<UserRow>(C.users, F.users, data);
  }
  updateUser(id: string, data: Partial<Pick<UserRow, 'email' | 'name'>>) {
    return this.patch<UserRow>(C.users, F.users, id, data);
  }
  /** Tier and Stripe linkage. Called by the Stripe webhook service and nothing else. */
  updateUserBilling(id: string, data: Partial<Pick<UserRow, 'tier' | 'stripe_customer_id'>>) {
    return this.patch<UserRow>(C.users, F.users, id, data);
  }

  // ---- profiles --------------------------------------------------------------------

  getProfileByOwner(owner: string) {
    return this.one<ProfileRow>(C.profiles, F.profiles, { owner: { _eq: owner } });
  }
  getProfileByUsername(username: string) {
    return this.one<ProfileRow>(C.profiles, F.profiles, { username: { _eq: username } });
  }
  createProfile(data: Insert<ProfileRow>) {
    return this.insert<ProfileRow>(C.profiles, F.profiles, data);
  }
  updateProfile(id: string, data: Record<string, unknown>) {
    return this.patch<ProfileRow>(C.profiles, F.profiles, id, data);
  }

  // ---- directory -------------------------------------------------------------------

  /** Public, opted-in profiles; `q` matches username, name or headline. */
  listListedProfiles(opts: { q?: string; sort?: string[]; limit: number; offset?: number }) {
    const clauses: Filter[] = [{ is_public: { _eq: true } }, { listed: { _eq: true } }];
    if (opts.q) clauses.push({ _or: ['username', 'display_name', 'headline'].map((f) => ({ [f]: { _icontains: opts.q } })) });
    return this.list<ProfileRow>(C.profiles, F.profiles, { filter: { _and: clauses }, sort: opts.sort ?? ['-date_created'], limit: opts.limit, offset: opts.offset });
  }
  /**
   * Published projects of the given members that are not switched off for the
   * directory (null counts as listed). `q` matches title or summary.
   */
  listDirectoryProjects(opts: { owners: string[]; q?: string; kind?: string; sort: string[]; limit: number; offset?: number }) {
    if (!opts.owners.length) return Promise.resolve([] as ProjectRow[]);
    const clauses: Filter[] = [
      { owner: { _in: opts.owners } },
      { status: { _eq: 'published' } },
      { _or: [{ listed: { _eq: true } }, { listed: { _null: true } }] },
    ];
    if (opts.kind) clauses.push({ kind: { _eq: opts.kind } });
    if (opts.q) clauses.push({ _or: [{ title: { _icontains: opts.q } }, { summary: { _icontains: opts.q } }] });
    return this.list<ProjectRow>(C.projects, F.projects, { filter: { _and: clauses }, sort: opts.sort, limit: opts.limit, offset: opts.offset });
  }

  // ---- projects --------------------------------------------------------------------

  listProjects(owner: string, opts: { publishedOnly?: boolean } = {}) {
    const filter: Filter = opts.publishedOnly
      ? { _and: [{ owner: { _eq: owner } }, { status: { _eq: 'published' } }] }
      : { owner: { _eq: owner } };
    return this.list<ProjectRow>(C.projects, F.projects, { filter, sort: ['sort_order', '-date_created'] });
  }
  getProject(id: string) {
    return this.one<ProjectRow>(C.projects, F.projects, { id: { _eq: id } });
  }
  getProjectBySlug(owner: string, slug: string) {
    return this.one<ProjectRow>(C.projects, F.projects, { _and: [{ owner: { _eq: owner } }, { slug: { _eq: slug } }] });
  }
  /**
   * Projects the screenshot job should look at: a link, and either never tried,
   * queued, or failed before `retryFailedBefore`. Oldest first. Optionally one member's.
   */
  listProjectsNeedingScreenshot(opts: { owner?: string; retryFailedBefore: string; limit: number }) {
    const due: Filter = {
      _or: [
        { screenshot_status: { _null: true } },
        { screenshot_status: { _eq: 'pending' } },
        { _and: [{ screenshot_status: { _eq: 'failed' } }, { screenshot_at: { _lt: opts.retryFailedBefore } }] },
      ],
    };
    // Directus refuses `_neq: ''`; `_nempty` is its "not null and not empty".
    const clauses: Filter[] = [{ project_url: { _nempty: true } }, due];
    if (opts.owner) clauses.push({ owner: { _eq: opts.owner } });
    return this.list<ProjectRow>(C.projects, F.projects, { filter: { _and: clauses }, sort: ['date_created'], limit: opts.limit });
  }
  countProjects(owner: string) {
    return this.count(C.projects, { owner: { _eq: owner } });
  }
  countEmbeds(owner: string, exceptProjectId?: string) {
    const clauses: Filter[] = [{ owner: { _eq: owner } }, { embed_enabled: { _eq: true } }];
    if (exceptProjectId) clauses.push({ id: { _neq: exceptProjectId } });
    return this.count(C.projects, { _and: clauses });
  }
  createProject(data: Record<string, unknown>) {
    return this.insert<ProjectRow>(C.projects, F.projects, data);
  }
  updateProject(id: string, data: Record<string, unknown>) {
    return this.patch<ProjectRow>(C.projects, F.projects, id, data);
  }
  deleteProject(id: string) {
    return this.remove(C.projects, id);
  }

  // ---- categories ------------------------------------------------------------------

  listCategories(owner: string) {
    return this.list<CategoryRow>(C.categories, F.categories, { filter: { owner: { _eq: owner } }, sort: ['sort_order', 'name'] });
  }
  getCategory(id: string) {
    return this.one<CategoryRow>(C.categories, F.categories, { id: { _eq: id } });
  }
  countCategories(owner: string) {
    return this.count(C.categories, { owner: { _eq: owner } });
  }
  createCategory(data: Insert<CategoryRow>) {
    return this.insert<CategoryRow>(C.categories, F.categories, data);
  }
  updateCategory(id: string, data: Record<string, unknown>) {
    return this.patch<CategoryRow>(C.categories, F.categories, id, data);
  }
  deleteCategory(id: string) {
    return this.remove(C.categories, id);
  }

  listProjectCategories(projectIds: string[]) {
    if (!projectIds.length) return Promise.resolve([] as ProjectCategoryRow[]);
    return this.list<ProjectCategoryRow>(C.projectCategories, F.projectCategories, { filter: { project: { _in: projectIds } } });
  }
  addProjectCategory(project: string, category: string) {
    return this.insert<ProjectCategoryRow>(C.projectCategories, F.projectCategories, { project, category });
  }
  removeProjectCategories(ids: string[]) {
    if (!ids.length) return Promise.resolve();
    return this.guard.read(C.projectCategories, [], () => this.client.request(deleteItems(C.projectCategories, ids)) as Promise<void>);
  }

  // ---- screenshots -----------------------------------------------------------------

  listScreenshots(projectId: string) {
    return this.list<ScreenshotRow>(C.screenshots, F.screenshots, { filter: { project: { _eq: projectId } }, sort: ['sort_order'] });
  }
  getScreenshot(id: string) {
    return this.one<ScreenshotRow>(C.screenshots, F.screenshots, { id: { _eq: id } });
  }
  countScreenshots(projectId: string) {
    return this.count(C.screenshots, { project: { _eq: projectId } });
  }
  createScreenshot(data: Insert<ScreenshotRow>) {
    return this.insert<ScreenshotRow>(C.screenshots, F.screenshots, data);
  }
  updateScreenshot(id: string, data: Record<string, unknown>) {
    return this.patch<ScreenshotRow>(C.screenshots, F.screenshots, id, data);
  }
  deleteScreenshot(id: string) {
    return this.remove(C.screenshots, id);
  }

  // ---- links -----------------------------------------------------------------------

  /** projectId null → profile-level links; a string → that project's links. */
  listLinks(owner: string, projectId: string | null) {
    const scope: Filter = projectId === null ? { project: { _null: true } } : { project: { _eq: projectId } };
    return this.list<LinkRow>(C.links, F.links, { filter: { _and: [{ owner: { _eq: owner } }, scope] }, sort: ['sort_order'] });
  }
  getLink(id: string) {
    return this.one<LinkRow>(C.links, F.links, { id: { _eq: id } });
  }
  countLinks(owner: string, projectId: string | null) {
    const scope: Filter = projectId === null ? { project: { _null: true } } : { project: { _eq: projectId } };
    return this.count(C.links, { _and: [{ owner: { _eq: owner } }, scope] });
  }
  createLink(data: Insert<LinkRow>) {
    return this.insert<LinkRow>(C.links, F.links, data);
  }
  deleteLink(id: string) {
    return this.remove(C.links, id);
  }

  // ---- feedback --------------------------------------------------------------------

  listFeedback(owner: string) {
    return this.list<FeedbackRow>(C.feedback, F.feedback, { filter: { owner: { _eq: owner } }, sort: ['-date_created'], limit: 500 });
  }
  getFeedback(id: string) {
    return this.one<FeedbackRow>(C.feedback, F.feedback, { id: { _eq: id } });
  }
  countFeedbackSince(owner: string, sinceIso: string) {
    return this.count(C.feedback, { _and: [{ owner: { _eq: owner } }, { date_created: { _gte: sinceIso } }] });
  }
  createFeedback(data: Insert<FeedbackRow>) {
    return this.insert<FeedbackRow>(C.feedback, F.feedback, data);
  }
  updateFeedback(id: string, data: Record<string, unknown>) {
    return this.patch<FeedbackRow>(C.feedback, F.feedback, id, data);
  }
  deleteFeedback(id: string) {
    return this.remove(C.feedback, id);
  }

  // ---- files and the upload ledger -------------------------------------------------

  async uploadImage(owner: string, bytes: Uint8Array, filename: string, mime: string): Promise<string> {
    const form = new FormData();
    form.append('title', filename);
    form.append('file', new Blob([bytes as BlobPart], { type: mime }), filename);
    const file = (await this.client.request(uploadFiles(form, { fields: ['id'] }))) as { id: string };
    await this.insert(C.uploads, F.uploads, { owner, file: file.id });
    return file.id;
  }
  /**
   * An image the app made itself (the screenshot job). No ledger row: it is not a
   * member's upload, does not count against their quota, and cannot be picked as a cover.
   */
  async uploadSystemImage(bytes: Uint8Array, filename: string, mime: string): Promise<string> {
    const form = new FormData();
    form.append('title', filename);
    form.append('file', new Blob([bytes as BlobPart], { type: mime }), filename);
    const file = (await this.client.request(uploadFiles(form, { fields: ['id'] }))) as { id: string };
    return file.id;
  }
  countUploadsSince(owner: string, sinceIso: string) {
    return this.count(C.uploads, { _and: [{ owner: { _eq: owner } }, { date_created: { _gte: sinceIso } }] });
  }
  async ownsFile(owner: string, fileId: string): Promise<boolean> {
    return (await this.count(C.uploads, { _and: [{ owner: { _eq: owner } }, { file: { _eq: fileId } }] })) > 0;
  }
  readImage(fileId: string, variant: ImageVariant): Promise<ReadableStream<Uint8Array>> {
    const v = VARIANTS[variant];
    return this.client.request(
      readAssetRaw(fileId, { width: v.width, quality: v.quality, format: 'webp', withoutEnlargement: true } as any),
    ) as Promise<ReadableStream<Uint8Array>>;
  }
  async deleteFileQuietly(fileId: string | null | undefined): Promise<void> {
    if (!fileId) return;
    await this.client.request(deleteFile(fileId)).catch(() => undefined);
  }

  // ---- health ----------------------------------------------------------------------

  /** Throws when Directus is unreachable; otherwise the optional fields still awaiting a migration. */
  async pendingFields(): Promise<string[]> {
    await this.client.request(readItems(C.users, { fields: ['id'], limit: 1 }));
    return this.guard.pending();
  }
}
