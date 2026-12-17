import { z } from 'zod';
import { FeedbackStatus, LinkPlatform, PageAccent, PageLayout, ProjectKind, ProjectStatus } from './enums';
import { isReservedUsername, parseEmbedInput } from './logic';
import { resolveSocialLink, socialLinkError } from './social';

const trimmed = (max: number) => z.string().trim().max(max);

/** http(s) only: a javascript: or data: URL in an href is script execution. */
const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === 'https:' || u.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'Enter a full URL starting with https://');

const nullableUrl = z.union([httpUrl, z.literal('').transform(() => null), z.null()]);

/** Accepts a URL or a pasted <iframe> snippet; outputs the https URL or null. */
const embedInput = z.union([z.string().max(4000), z.null()]).transform((raw, ctx) => {
  if (raw === null || raw.trim() === '') return null;
  const url = parseEmbedInput(raw);
  if (!url) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Paste an https:// URL or an <iframe> embed snippet' });
    return z.NEVER;
  }
  return url;
});

const fileId = z.string().uuid();
const id = z.string().uuid();

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'At least 3 characters')
  .max(30, 'At most 30 characters')
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, 'Lowercase letters, numbers and dashes only')
  .refine((v) => !isReservedUsername(v), 'That name is reserved');

export const profileUpdateSchema = z
  .object({
    username: usernameSchema,
    displayName: trimmed(80).min(1),
    headline: trimmed(140).nullable(),
    bio: trimmed(2000).nullable(),
    avatar: fileId.nullable(),
    accent: z.enum(PageAccent.values),
    layout: z.enum(PageLayout.values),
    isPublic: z.boolean(),
    listed: z.boolean(),
  })
  .partial()
  .strict();
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;

const projectFields = {
  title: trimmed(120).min(1, 'Give the project a title'),
  summary: trimmed(240).nullable(),
  description: trimmed(10000).nullable(),
  kind: z.enum(ProjectKind.values),
  status: z.enum(ProjectStatus.values),
  projectUrl: nullableUrl,
  repoUrl: nullableUrl,
  embedUrl: embedInput,
  embedEnabled: z.boolean(),
  embedHeight: z.number().int().min(200).max(2000),
  coverImage: fileId.nullable(),
  featured: z.boolean(),
  listed: z.boolean(),
  feedbackEnabled: z.boolean(),
  sortOrder: z.number().int().min(0).max(100000),
  categoryIds: z.array(id).max(30),
};

export const projectCreateSchema = z
  .object({
    ...projectFields,
    summary: projectFields.summary.optional(),
    description: projectFields.description.optional(),
    kind: projectFields.kind.default('app'),
    status: projectFields.status.default('draft'),
    projectUrl: projectFields.projectUrl.optional(),
    repoUrl: projectFields.repoUrl.optional(),
    embedUrl: projectFields.embedUrl.optional(),
    embedEnabled: projectFields.embedEnabled.optional(),
    embedHeight: projectFields.embedHeight.optional(),
    coverImage: projectFields.coverImage.optional(),
    featured: projectFields.featured.optional(),
    listed: projectFields.listed.optional(),
    feedbackEnabled: projectFields.feedbackEnabled.optional(),
    sortOrder: projectFields.sortOrder.optional(),
    categoryIds: projectFields.categoryIds.optional(),
  })
  .strict();
export type ProjectCreate = z.infer<typeof projectCreateSchema>;

export const projectUpdateSchema = z.object(projectFields).partial().strict();
export type ProjectUpdate = z.infer<typeof projectUpdateSchema>;

export const categoryInputSchema = z.object({ name: trimmed(40).min(1, 'Name the category') }).strict();
export type CategoryInput = z.infer<typeof categoryInputSchema>;

/**
 * A social link: `url` may be a full URL or just a handle ("@ada"); it leaves
 * the schema as the resolved address (see resolveSocialLink), so storage and
 * every page only ever see a full https: or mailto: link.
 */
export const linkInputSchema = z
  .object({
    platform: z.enum(LinkPlatform.values),
    url: z.string().trim().min(1, 'Enter a link or a handle').max(2000),
    label: trimmed(60).nullable().optional(),
    projectId: id.nullable().optional(),
  })
  .strict()
  .transform((input, ctx) => {
    const url = resolveSocialLink(input.platform, input.url);
    if (!url) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['url'], message: socialLinkError(input.platform) });
      return z.NEVER;
    }
    return { ...input, url };
  });
export type LinkInput = z.infer<typeof linkInputSchema>;

/** The member's projects, every one of them, in the order they should appear. */
export const projectOrderSchema = z.object({ ids: z.array(id).min(1).max(500) }).strict();

export const screenshotUpdateSchema = z.object({ caption: trimmed(140).nullable() }).strict();

export const feedbackCreateSchema = z
  .object({
    authorName: trimmed(80).nullable().optional(),
    authorEmail: z.union([z.string().trim().email().max(200), z.literal('').transform(() => null), z.null()]).optional(),
    rating: z.number().int().min(1).max(5).nullable().optional(),
    message: trimmed(2000).min(3, 'Say a little more'),
    /** Honeypot. Humans never see it; a filled value is silently dropped. */
    website: z.string().max(200).optional(),
  })
  .strict();
export type FeedbackCreate = z.infer<typeof feedbackCreateSchema>;

export const feedbackUpdateSchema = z.object({ status: z.enum(FeedbackStatus.values) }).strict();

export const embedCheckSchema = z.object({ url: z.string().max(4000) }).strict();
export const urlPreviewSchema = z.object({ url: z.string().trim().max(2000) }).strict();
/** Pasted text holding links; the parser (parseImportLinks) decides what counts. */
export const importLinksSchema = z.object({ text: z.string().max(20000) }).strict();

export const DIRECTORY_PAGE_SIZE = 24;
export const DirectorySort = ['newest', 'updated', 'name'] as const;
export type DirectorySort = (typeof DirectorySort)[number];

/** Query string of the public directory. Anything unknown is dropped, not an error. */
export const directoryQuerySchema = z.object({
  q: z.string().trim().max(80).optional().transform((v) => v || undefined),
  kind: z.enum(ProjectKind.values).optional().catch(undefined),
  sort: z.enum(DirectorySort).catch('newest').default('newest'),
  page: z.coerce.number().int().min(1).max(200).catch(1).default(1),
});
export type DirectoryQuery = z.infer<typeof directoryQuerySchema>;
