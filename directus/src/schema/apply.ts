import type { DirectusApi } from '../lib/api';
import type { CollectionDef, FieldDef, FolderDef } from './presets';

export interface ApplyReport {
  changes: string[];
  warnings: string[];
}

const PRIMARY_KEY = {
  field: 'id',
  type: 'uuid',
  meta: { hidden: true, readonly: true, interface: 'input', special: ['uuid'] },
  schema: { is_primary_key: true, length: 36, has_auto_increment: false },
};

/** Loose equality that survives the round trip through different databases. */
function same(existing: unknown, desired: unknown): boolean {
  if (existing === desired) return true;
  const empty = (v: unknown) => v === null || v === undefined;
  if (empty(existing) && empty(desired)) return true;
  if (typeof desired === 'boolean') {
    return existing === desired || existing === (desired ? 1 : 0) || existing === String(desired) || existing === (desired ? '1' : '0');
  }
  if (typeof desired === 'number') return Number(existing) === desired;
  if (typeof desired === 'object' && desired !== null) {
    if (typeof existing !== 'object' || existing === null) return false;
    if (Array.isArray(desired)) {
      return Array.isArray(existing) && existing.length === desired.length && desired.every((d, i) => same(existing[i], d));
    }
    return Object.entries(desired).every(([k, v]) => same((existing as Record<string, unknown>)[k], v));
  }
  return false;
}

/** SQLite has no native uuid or timestamp, so Directus reports the nearest type it stored. */
const TYPE_ALIASES: Record<string, string> = { uuid: 'string', dateTime: 'timestamp' };
const sameType = (a: string, b: string) => (TYPE_ALIASES[a] ?? a) === (TYPE_ALIASES[b] ?? b);

function drift(existing: any, desired: FieldDef): { meta: Record<string, unknown>; schema: Record<string, unknown> } {
  const meta: Record<string, unknown> = {};
  const schema: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(desired.meta)) {
    // Directus appends its own casts to `special` (cast-timestamp…): ours only need to be present.
    if (k === 'special' && Array.isArray(v) && Array.isArray(existing.meta?.special)) {
      if (v.every((s) => existing.meta.special.includes(s))) continue;
    }
    if (!same(existing.meta?.[k], v)) meta[k] = v;
  }
  for (const k of ['is_nullable', 'is_unique', 'default_value'] as const) {
    if (k in desired.schema && !same(existing.schema?.[k], desired.schema[k])) schema[k] = desired.schema[k];
  }
  return { meta, schema };
}

/**
 * Idempotent: creates what is missing, updates what drifted, and has no code
 * path that drops a column, a collection or a row. Unknown fields already on
 * the instance are left alone. A type change is reported, never applied.
 */
export async function applySchema(api: DirectusApi, collections: CollectionDef[], folder?: FolderDef): Promise<ApplyReport> {
  const report: ApplyReport = { changes: [], warnings: [] };
  const current = new Map<string, any>((await api.get<any[]>('/collections')).map((c) => [c.collection, c]));
  const existingCollections = new Set(current.keys());

  // The panel folder comes first so new collections can be created inside it.
  if (folder) {
    const existing = current.get(folder.collection);
    if (existing?.schema) throw new Error(`${folder.collection} is a real collection, not a folder — refusing to group under it`);
    if (!existing) {
      await api.post('/collections', { collection: folder.collection, meta: folder.meta, schema: null });
      report.changes.push(`create folder ${folder.collection}`);
    }
  }

  // Pass 1: collections and columns. Pass 2: relations, once every target exists.
  for (const def of collections) {
    let isNew = false;
    if (!existingCollections.has(def.collection)) {
      if (!def.managed) throw new Error(`Collection ${def.collection} is expected to exist already`);
      const meta = folder && def.managed ? { ...def.meta, group: folder.collection, sort: collections.indexOf(def) + 1 } : def.meta;
      await api.post('/collections', { collection: def.collection, meta, schema: {}, fields: [PRIMARY_KEY] });
      report.changes.push(`create collection ${def.collection}`);
      isNew = true;
    } else if (folder && def.managed) {
      // Moving a collection between folders is panel metadata only: no table is touched.
      const meta = current.get(def.collection)?.meta ?? {};
      const sort = collections.indexOf(def) + 1;
      if (meta.group !== folder.collection || meta.sort !== sort) {
        await api.patch(`/collections/${def.collection}`, { meta: { group: folder.collection, sort } });
        report.changes.push(`move collection ${def.collection} into folder ${folder.collection}`);
      }
    }
    const existingFields = new Map<string, any>(
      isNew ? [] : (await api.get<any[]>(`/fields/${def.collection}`)).map((f) => [f.field, f]),
    );
    for (const field of def.fields) {
      const current = existingFields.get(field.field);
      if (!current) {
        await api.post(`/fields/${def.collection}`, { field: field.field, type: field.type, meta: field.meta, schema: field.schema });
        report.changes.push(`create field ${def.collection}.${field.field}`);
        continue;
      }
      if (!sameType(current.type, field.type)) {
        report.warnings.push(`${def.collection}.${field.field} is ${current.type}, definition says ${field.type} — left untouched`);
        continue;
      }
      const d = drift(current, field);
      const keys = [...Object.keys(d.meta).map((k) => `meta.${k}`), ...Object.keys(d.schema).map((k) => `schema.${k}`)];
      if (keys.length) {
        await api.patch(`/fields/${def.collection}/${field.field}`, {
          ...(Object.keys(d.meta).length ? { meta: d.meta } : {}),
          ...(Object.keys(d.schema).length ? { schema: d.schema } : {}),
        });
        report.changes.push(`update field ${def.collection}.${field.field} (${keys.join(', ')})`);
      }
    }
  }

  for (const def of collections) {
    const wanted = def.fields.filter((f) => f.relation);
    if (!wanted.length) continue;
    let existing: any[] = [];
    try {
      existing = await api.get<any[]>(`/relations/${def.collection}`);
    } catch {
      existing = []; // collection created by a dry run does not exist yet
    }
    const have = new Set(existing.map((r) => r.field));
    for (const field of wanted) {
      if (have.has(field.field)) continue;
      await api.post('/relations', {
        collection: def.collection,
        field: field.field,
        related_collection: field.relation!.related_collection,
        schema: { on_delete: field.relation!.on_delete },
      });
      report.changes.push(`create relation ${def.collection}.${field.field} -> ${field.relation!.related_collection}`);
    }
  }
  return report;
}
