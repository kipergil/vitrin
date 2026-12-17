import { requiredFields } from '../schema/definitions';

/**
 * Named after the app, never plain "Service": the instance is shared and a
 * generic name would overwrite another project's policy.
 */
export const SERVICE_NAME = 'Vitrin Service';
export const SERVICE_USER_EMAIL = 'vitrin-service@example.com';

export const SERVICE_POLICY = {
  name: SERVICE_NAME,
  icon: 'storefront',
  description: 'Narrow CRUD for the Vitrin API server. No admin, no panel, no schema access.',
  admin_access: false,
  app_access: false,
  enforce_tfa: false,
  ip_access: null,
};

type Action = 'create' | 'read' | 'update' | 'delete';

export interface PermissionDef {
  collection: string;
  action: Action;
  fields: string[];
  permissions: Record<string, unknown> | null;
  validation: Record<string, unknown> | null;
}

/**
 * A Directus filter PASSES when the field it names is absent from the payload.
 * So a validation is only declared through this helper, which adds an explicit
 * presence check for every field it names and refuses, at definition time, to
 * validate a field the schema does not mark required.
 */
function presentAnd(collection: string, rules: Record<string, Record<string, unknown>>): Record<string, unknown> {
  const required = requiredFields(collection);
  const clauses: Record<string, unknown>[] = [];
  for (const [field, rule] of Object.entries(rules)) {
    if (!required.has(field)) {
      throw new Error(`${collection}.${field} is validated but not required: an omitted value would pass the filter`);
    }
    clauses.push({ [field]: { _nnull: true } }, { [field]: rule });
  }
  return { _and: clauses };
}

function crud(
  collection: string,
  actions: Action[],
  createValidation: Record<string, unknown> | null = null,
): PermissionDef[] {
  return actions.map((action) => ({
    collection,
    action,
    fields: ['*'],
    permissions: null,
    validation: action === 'create' ? createValidation : null,
  }));
}

const OWN_FILES = { uploaded_by: { _eq: '$CURRENT_USER' } };

export const SERVICE_PERMISSIONS: PermissionDef[] = [
  // Members are never deleted through the API.
  ...crud('vitrin_users', ['create', 'read', 'update'], presentAnd('vitrin_users', { external_user_id: { _nempty: true } })),
  ...crud('vitrin_profiles', ['create', 'read', 'update'], presentAnd('vitrin_profiles', { username: { _nempty: true } })),
  ...crud(
    'vitrin_projects',
    ['create', 'read', 'update', 'delete'],
    presentAnd('vitrin_projects', { title: { _nempty: true }, slug: { _nempty: true } }),
  ),
  ...crud('vitrin_categories', ['create', 'read', 'update', 'delete']),
  ...crud('vitrin_project_categories', ['create', 'read', 'delete']),
  ...crud('vitrin_screenshots', ['create', 'read', 'update', 'delete']),
  ...crud('vitrin_links', ['create', 'read', 'update', 'delete']),
  ...crud('vitrin_feedback', ['create', 'read', 'update', 'delete'], presentAnd('vitrin_feedback', { message: { _nempty: true } })),
  ...crud('vitrin_uploads', ['create', 'read']),
  // Files: only the ones this service account uploaded. Other projects' files stay invisible.
  { collection: 'directus_files', action: 'create', fields: ['*'], permissions: null, validation: null },
  { collection: 'directus_files', action: 'read', fields: ['*'], permissions: OWN_FILES, validation: null },
  { collection: 'directus_files', action: 'delete', fields: ['*'], permissions: OWN_FILES, validation: null },
];
