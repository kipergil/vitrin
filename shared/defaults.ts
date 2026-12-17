import { slugify } from './logic';

/**
 * The categories every new member starts with. They are ordinary categories
 * once created: the member can rename, reorder or delete them, and a deleted
 * one does not come back.
 */
export const DEFAULT_CATEGORY_NAMES = ['Web App', 'Mobile App', 'API', 'Dashboard', 'UI/UX', 'AI Agent', 'AI Skill'] as const;

export const DEFAULT_CATEGORIES = DEFAULT_CATEGORY_NAMES.map((name, index) => ({
  name,
  slug: slugify(name),
  sort_order: index,
}));
