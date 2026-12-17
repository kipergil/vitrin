import type { Category, Feedback, Profile, Project, Screenshot, SocialLink } from '../../shared/types';
import type { CategoryRow, FeedbackRow, LinkRow, ProfileRow, ProjectRow, ScreenshotRow } from '../storage';

/** Row → API shape. Defaults cover fields a not-yet-migrated schema did not return. */

export const toProfile = (r: ProfileRow): Profile => ({
  id: r.id,
  username: r.username,
  displayName: r.display_name,
  headline: r.headline ?? null,
  bio: r.bio ?? null,
  avatar: r.avatar ?? null,
  accent: r.accent ?? 'ink',
  layout: r.layout ?? 'grid',
  isPublic: Boolean(r.is_public),
  listed: r.listed === true,
});

export const toProject = (r: ProjectRow, categoryIds: string[] = []): Project => ({
  id: r.id,
  title: r.title,
  slug: r.slug,
  summary: r.summary ?? null,
  description: r.description ?? null,
  kind: r.kind ?? 'other',
  status: r.status,
  projectUrl: r.project_url ?? null,
  repoUrl: r.repo_url ?? null,
  embedUrl: r.embed_url ?? null,
  embedEnabled: Boolean(r.embed_enabled),
  embedHeight: r.embed_height ?? 600,
  coverImage: r.cover_image ?? null,
  autoScreenshot: r.auto_screenshot ?? null,
  screenshotStatus: r.screenshot_status ?? null,
  featured: Boolean(r.featured),
  listed: r.listed !== false,
  feedbackEnabled: Boolean(r.feedback_enabled),
  sortOrder: r.sort_order ?? 0,
  categoryIds,
  dateCreated: r.date_created ?? null,
  dateUpdated: r.date_updated ?? null,
});

export const toCategory = (r: CategoryRow): Category => ({ id: r.id, name: r.name, slug: r.slug, sortOrder: r.sort_order ?? 0 });

export const toScreenshot = (r: ScreenshotRow): Screenshot | null =>
  r.file ? { id: r.id, file: r.file, caption: r.caption ?? null, sortOrder: r.sort_order ?? 0 } : null;

export const toLink = (r: LinkRow): SocialLink => ({
  id: r.id,
  platform: r.platform,
  url: r.url,
  label: r.label ?? null,
  projectId: r.project ?? null,
  sortOrder: r.sort_order ?? 0,
});

export const toFeedback = (r: FeedbackRow, projectTitle: string | null): Feedback => ({
  id: r.id,
  projectId: r.project,
  projectTitle,
  authorName: r.author_name ?? null,
  authorEmail: r.author_email ?? null,
  rating: r.rating ?? null,
  message: r.message,
  status: r.status,
  dateCreated: r.date_created ?? null,
});
