import type { FeedbackStatus, LinkPlatform, PageAccent, PageLayout, ProjectKind, ProjectStatus, ScreenshotStatus, Tier } from './enums';
import type { TierLimits } from './limits';

/** API shapes (camelCase). Storage rows are snake_case and never leave the server. */

export interface Profile {
  id: string;
  username: string;
  displayName: string;
  headline: string | null;
  bio: string | null;
  avatar: string | null;
  accent: PageAccent;
  layout: PageLayout;
  isPublic: boolean;
  /** Opted in to the directory (home page) and to search engines. */
  listed: boolean;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
}

export interface SocialLink {
  id: string;
  platform: LinkPlatform;
  url: string;
  label: string | null;
  projectId: string | null;
  sortOrder: number;
}

export interface Screenshot {
  id: string;
  file: string;
  caption: string | null;
  sortOrder: number;
}

export interface Project {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  description: string | null;
  kind: ProjectKind;
  status: ProjectStatus;
  projectUrl: string | null;
  repoUrl: string | null;
  embedUrl: string | null;
  embedEnabled: boolean;
  embedHeight: number;
  coverImage: string | null;
  /** Taken by the screenshot job; shown wherever coverImage is null (see displayImage). */
  autoScreenshot: string | null;
  screenshotStatus: ScreenshotStatus | null;
  featured: boolean;
  /** Shown in the directory when the profile is listed. */
  listed: boolean;
  feedbackEnabled: boolean;
  sortOrder: number;
  categoryIds: string[];
  dateCreated: string | null;
  dateUpdated: string | null;
}

export interface ProjectDetail extends Project {
  screenshots: Screenshot[];
  links: SocialLink[];
}

export interface Feedback {
  id: string;
  projectId: string;
  projectTitle: string | null;
  authorName: string | null;
  authorEmail: string | null;
  rating: number | null;
  message: string;
  status: FeedbackStatus;
  dateCreated: string | null;
}

export interface Usage {
  projects: number;
  categories: number;
  embeds: number;
  feedbackThisMonth: number;
}

export interface Me {
  id: string;
  email: string | null;
  tier: Tier;
  isAdmin: boolean;
  limits: TierLimits;
  usage: Usage;
  profile: Profile;
  billingEnabled: boolean;
}

export interface PublicPortfolio {
  profile: Omit<Profile, 'isPublic' | 'listed'>;
  links: SocialLink[];
  categories: Category[];
  projects: Project[];
  showBranding: boolean;
}

export interface PublicProject {
  profile: Omit<Profile, 'isPublic' | 'listed'>;
  project: ProjectDetail;
  categories: Category[];
  showBranding: boolean;
}

/** A maker in the directory, with a glimpse of their work. */
export interface DirectoryMaker {
  username: string;
  displayName: string;
  headline: string | null;
  avatar: string | null;
  projectCount: number;
  /** Up to three image ids (cover, else screenshot) from their listed projects. */
  previews: string[];
}

/** A project in the directory, with who made it. */
export interface DirectoryProject {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  kind: ProjectKind;
  image: string | null;
  dateCreated: string | null;
  maker: { username: string; displayName: string; avatar: string | null };
}

export interface DirectoryPage<T> {
  items: T[];
  hasMore: boolean;
}

export interface AppStatus {
  status: 'healthy' | 'degraded' | 'down';
  pendingFields: string[];
  checkedAt: string;
}

export interface EmbedCheck {
  url: string;
  embeddable: boolean;
  reason: string | null;
}

/** Suggested title and description read from a project's own page. */
export interface UrlPreview {
  url: string;
  title: string | null;
  description: string | null;
  /** Why nothing was found, in words a member can act on. */
  error: string | null;
}

export interface ApiError {
  error: string;
  code?: string;
  issues?: { path: string; message: string }[];
}

export interface ProjectStatusSummary {
  id: string;
  status: ScreenshotStatus;
  error?: string;
}

export interface ImportSkip {
  url: string;
  reason: string;
}

export interface ImportResult {
  created: Project[];
  skipped: ImportSkip[];
  /** Lines or words that held no usable link. */
  invalid: string[];
  /** Links beyond the per-import limit, not looked at. */
  overflow: number;
}
