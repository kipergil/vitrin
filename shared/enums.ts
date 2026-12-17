/**
 * Every enum lives here, once. The Directus schema definitions generate their
 * select options from these, the server validates with them and the client
 * renders them — so the database and the UI cannot disagree.
 */
export interface EnumOption<V extends string = string> {
  value: V;
  label: string;
}

function defineEnum<const V extends readonly string[]>(values: V, labels: Record<V[number], string>) {
  const options: EnumOption<V[number]>[] = values.map((value: V[number]) => ({ value, label: labels[value] }));
  return { values, labels, options };
}

export const Tier = defineEnum(['free', 'pro'], { free: 'Free', pro: 'Pro' });
export type Tier = (typeof Tier.values)[number];

export const ProjectKind = defineEnum(['app', 'website', 'dashboard', 'script', 'widget', 'library', 'other'], {
  app: 'App',
  website: 'Website',
  dashboard: 'Dashboard',
  script: 'Script',
  widget: 'Widget',
  library: 'Library',
  other: 'Other',
});
export type ProjectKind = (typeof ProjectKind.values)[number];

export const ProjectStatus = defineEnum(['draft', 'published'], { draft: 'Draft', published: 'Published' });
export type ProjectStatus = (typeof ProjectStatus.values)[number];

/** Where a project's automatic screenshot stands. Null means "never asked". */
export const ScreenshotStatus = defineEnum(['pending', 'ready', 'failed', 'skipped'], {
  pending: 'Queued',
  ready: 'Ready',
  failed: 'Failed',
  skipped: 'No link to capture',
});
export type ScreenshotStatus = (typeof ScreenshotStatus.values)[number];

export const LinkPlatform = defineEnum(
  ['website', 'github', 'gitlab', 'x', 'linkedin', 'youtube', 'instagram', 'mastodon', 'bluesky', 'discord', 'email', 'other'],
  {
    website: 'Website',
    github: 'GitHub',
    gitlab: 'GitLab',
    x: 'X',
    linkedin: 'LinkedIn',
    youtube: 'YouTube',
    instagram: 'Instagram',
    mastodon: 'Mastodon',
    bluesky: 'Bluesky',
    discord: 'Discord',
    email: 'Email',
    other: 'Other',
  },
);
export type LinkPlatform = (typeof LinkPlatform.values)[number];

export const FeedbackStatus = defineEnum(['new', 'read', 'archived'], { new: 'New', read: 'Read', archived: 'Archived' });
export type FeedbackStatus = (typeof FeedbackStatus.values)[number];

export const PageAccent = defineEnum(['ink', 'cobalt', 'forest', 'ember', 'plum'], {
  ink: 'Ink',
  cobalt: 'Cobalt',
  forest: 'Forest',
  ember: 'Ember',
  plum: 'Plum',
});
export type PageAccent = (typeof PageAccent.values)[number];

export const PageLayout = defineEnum(['grid', 'list'], { grid: 'Grid', list: 'List' });
export type PageLayout = (typeof PageLayout.values)[number];

/** 'custom' is the member's own order (sort_order), set by dragging on the dashboard. It is the default. */
export const ProjectSort = defineEnum(['custom', 'featured', 'newest', 'oldest', 'title'], {
  custom: 'Default order',
  featured: 'Featured first',
  newest: 'Newest',
  oldest: 'Oldest',
  title: 'Title A–Z',
});
export type ProjectSort = (typeof ProjectSort.values)[number];

/** Image variants the file proxy will serve. Nothing else is accepted. */
export const ImageVariant = defineEnum(['thumb', 'cover', 'full'], { thumb: 'Thumbnail', cover: 'Cover', full: 'Full' });
export type ImageVariant = (typeof ImageVariant.values)[number];
