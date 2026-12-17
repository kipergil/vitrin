import {
  FeedbackStatus,
  LinkPlatform,
  PageAccent,
  PageLayout,
  ProjectKind,
  ProjectStatus,
  ScreenshotStatus,
  Tier,
} from '../../../shared/enums';
import {
  booleanField,
  collection,
  dateCreatedField,
  dateUpdatedField,
  fileField,
  integerField,
  longTextField,
  m2o,
  selectField,
  textField,
  timestampField,
  type CollectionDef,
  type FolderDef,
} from './presets';

/**
 * Every Vitrin collection. All names carry the vitrin_ prefix because the
 * Directus instance is shared with other projects.
 *
 * App users live in vitrin_users, NOT directus_users: on the shared instance
 * directus_users already carries other apps' unique `username` and
 * `clerk_user_id` columns, and Directus panel accounts must stay separate.
 */
/**
 * The folder the collections sit under in the Directus panel. A folder is a
 * collection with no table; it only groups the sidebar.
 */
export const FOLDER: FolderDef = {
  collection: 'vitrin',
  meta: { icon: 'storefront', note: 'Vitrin — portfolio management', collapse: 'open' },
};

export const COLLECTIONS: CollectionDef[] = [
  collection('vitrin_users', { icon: 'person', note: 'Vitrin members, synced from Clerk' }, [
    textField('external_user_id', { required: true, unique: true, note: 'Clerk user id' }),
    textField('email'),
    textField('name'),
    selectField('tier', Tier.options, { default: 'free', note: 'Written only by the Stripe webhook' }),
    booleanField('is_admin', false),
    textField('stripe_customer_id'),
    dateCreatedField(),
    dateUpdatedField(),
  ]),

  collection('vitrin_profiles', { icon: 'badge', note: 'One public page per member' }, [
    m2o('owner', 'vitrin_users', { required: true, unique: true }),
    textField('username', { required: true, unique: true, maxLength: 30 }),
    textField('display_name', { required: true, maxLength: 80 }),
    textField('headline', { maxLength: 140 }),
    longTextField('bio'),
    fileField('avatar'),
    selectField('accent', PageAccent.options, { default: 'ink' }),
    selectField('layout', PageLayout.options, { default: 'grid' }),
    booleanField('is_public', true),
    booleanField('listed', false, { note: 'Opt-in: shown in the Vitrin directory and to search engines' }),
    dateCreatedField(),
    dateUpdatedField(),
  ]),

  collection('vitrin_projects', { icon: 'apps', note: 'Apps, scripts, widgets and dashboards on show' }, [
    m2o('owner', 'vitrin_users', { required: true }),
    textField('title', { required: true, maxLength: 120 }),
    textField('slug', { required: true, maxLength: 80 }),
    textField('summary', { maxLength: 240 }),
    longTextField('description'),
    selectField('kind', ProjectKind.options, { default: 'app' }),
    selectField('status', ProjectStatus.options, { default: 'draft', required: true }),
    textField('project_url', { maxLength: 2000 }),
    textField('repo_url', { maxLength: 2000 }),
    textField('embed_url', { maxLength: 2000, note: 'https URL shown in a sandboxed iframe' }),
    booleanField('embed_enabled', false),
    integerField('embed_height', { default: 600 }),
    fileField('cover_image'),
    fileField('auto_screenshot', { note: 'Taken by the screenshot job; shown when there is no cover image' }),
    selectField('screenshot_status', ScreenshotStatus.options, { note: 'Null until the job first looks at the project' }),
    timestampField('screenshot_at', { note: 'When the screenshot job last tried' }),
    booleanField('featured', false),
    booleanField('listed', true, { note: 'In the directory when the profile is listed; the member can switch one off' }),
    booleanField('feedback_enabled', true),
    integerField('sort_order', { default: 0 }),
    dateCreatedField(),
    dateUpdatedField(),
  ]),

  collection('vitrin_categories', { icon: 'label', note: 'Member-defined categories' }, [
    m2o('owner', 'vitrin_users', { required: true }),
    textField('name', { required: true, maxLength: 40 }),
    textField('slug', { required: true, maxLength: 60 }),
    integerField('sort_order', { default: 0 }),
    dateCreatedField(),
  ]),

  collection('vitrin_project_categories', { icon: 'link', note: 'Project ↔ category junction' }, [
    m2o('project', 'vitrin_projects', { required: true }),
    m2o('category', 'vitrin_categories', { required: true }),
  ]),

  collection('vitrin_screenshots', { icon: 'photo_library', note: 'Project screenshots' }, [
    m2o('owner', 'vitrin_users', { required: true }),
    m2o('project', 'vitrin_projects', { required: true }),
    fileField('file'),
    textField('caption', { maxLength: 140 }),
    integerField('sort_order', { default: 0 }),
    dateCreatedField(),
  ]),

  collection('vitrin_links', { icon: 'share', note: 'Social links; project is null for profile-level links' }, [
    m2o('owner', 'vitrin_users', { required: true }),
    m2o('project', 'vitrin_projects', { onDelete: 'CASCADE' }),
    selectField('platform', LinkPlatform.options, { default: 'website', required: true }),
    textField('url', { required: true, maxLength: 2000 }),
    textField('label', { maxLength: 60 }),
    integerField('sort_order', { default: 0 }),
  ]),

  collection('vitrin_feedback', { icon: 'forum', note: 'Visitor feedback on a project' }, [
    m2o('owner', 'vitrin_users', { required: true }),
    m2o('project', 'vitrin_projects', { required: true }),
    textField('author_name', { maxLength: 80 }),
    textField('author_email', { maxLength: 200 }),
    integerField('rating'),
    longTextField('message', { required: true }),
    selectField('status', FeedbackStatus.options, { default: 'new', required: true }),
    dateCreatedField(),
  ]),

  collection('vitrin_uploads', { icon: 'upload', note: 'Upload ledger: ownership of files and the per-day quota' }, [
    m2o('owner', 'vitrin_users', { required: true }),
    fileField('file'),
    dateCreatedField(),
  ]),
];

export function requiredFields(collectionName: string): Set<string> {
  const def = COLLECTIONS.find((c) => c.collection === collectionName);
  return new Set((def?.fields ?? []).filter((f) => f.meta.required === true).map((f) => f.field));
}
