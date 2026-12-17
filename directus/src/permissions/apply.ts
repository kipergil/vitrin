import type { DirectusApi } from '../lib/api';
import type { ApplyReport } from '../schema/apply';
import { SERVICE_NAME, SERVICE_PERMISSIONS, SERVICE_POLICY, SERVICE_USER_EMAIL, type PermissionDef } from './definitions';

const json = (v: unknown) => JSON.stringify(v ?? null);
const byName = { filter: { name: { _eq: SERVICE_NAME } }, limit: 1 };

/**
 * Idempotent. Touches only the policy, role and service user named after the
 * app; permissions on the policy that are not in the definitions are reported
 * as warnings and left in place (nothing is deleted).
 */
export async function applyPermissions(
  api: DirectusApi,
  opts: { serviceToken?: string } = {},
): Promise<ApplyReport> {
  const report: ApplyReport = { changes: [], warnings: [] };

  let fresh = false; // a policy or role created in this run has no access rows or permissions to look up
  let policy = (await api.get<any[]>('/policies', { ...byName, fields: ['*'] }))[0];
  if (!policy) {
    fresh = true;
    policy = await api.post('/policies', SERVICE_POLICY);
    report.changes.push(`create policy "${SERVICE_NAME}"`);
  } else {
    const patch: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(SERVICE_POLICY)) if (json(policy[k]) !== json(v)) patch[k] = v;
    if (Object.keys(patch).length) {
      await api.patch(`/policies/${policy.id}`, patch);
      report.changes.push(`update policy "${SERVICE_NAME}" (${Object.keys(patch).join(', ')})`);
    }
  }

  let role = (await api.get<any[]>('/roles', { ...byName, fields: ['id', 'name'] }))[0];
  if (!role) {
    fresh = true;
    role = await api.post('/roles', { name: SERVICE_NAME, icon: 'storefront', description: 'Vitrin API server' });
    report.changes.push(`create role "${SERVICE_NAME}"`);
  }

  const access = fresh
    ? []
    : await api.get<any[]>('/access', {
        filter: { role: { _eq: role.id }, policy: { _eq: policy.id } },
        limit: 1,
        fields: ['id'],
      });
  if (!access.length) {
    await api.post('/access', { role: role.id, policy: policy.id });
    report.changes.push('attach policy to role');
  }

  const existing = fresh
    ? []
    : await api.get<any[]>('/permissions', {
        filter: { policy: { _eq: policy.id } },
        limit: -1,
        fields: ['id', 'collection', 'action', 'fields', 'permissions', 'validation'],
      });
  const key = (p: { collection: string; action: string }) => `${p.collection}:${p.action}`;
  const have = new Map(existing.map((p) => [key(p), p]));
  for (const def of SERVICE_PERMISSIONS) {
    const current = have.get(key(def));
    have.delete(key(def));
    const body = { fields: def.fields, permissions: def.permissions, validation: def.validation };
    if (!current) {
      await api.post('/permissions', { policy: policy.id, collection: def.collection, action: def.action, ...body });
      report.changes.push(`grant ${key(def)}`);
    } else if (differs(current, def)) {
      await api.patch(`/permissions/${current.id}`, body);
      report.changes.push(`update ${key(def)}`);
    }
  }
  for (const stray of have.keys()) report.warnings.push(`permission ${stray} is on the policy but not in definitions — left in place`);

  const users = await api.get<any[]>('/users', {
    filter: { email: { _eq: SERVICE_USER_EMAIL } },
    limit: 1,
    fields: ['id', 'role'],
  });
  if (!users.length) {
    if (!opts.serviceToken) {
      report.warnings.push('service user not created: set DIRECTUS_SERVICE_TOKEN (a long random string) and run again');
    } else {
      await api.post('/users', {
        email: SERVICE_USER_EMAIL,
        first_name: 'Vitrin',
        last_name: 'Service',
        role: role.id,
        token: opts.serviceToken,
        status: 'active',
      });
      report.changes.push('create service user with the token from DIRECTUS_SERVICE_TOKEN');
    }
  } else if (users[0].role !== role.id) {
    report.warnings.push('service user exists but has a different role — fix it in the panel');
  }
  return report;
}

function differs(current: any, def: PermissionDef): boolean {
  return (
    json(current.fields) !== json(def.fields) ||
    json(current.permissions) !== json(def.permissions) ||
    json(current.validation) !== json(def.validation)
  );
}
