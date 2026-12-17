/**
 * An in-memory Directus that speaks just enough REST for the real
 * @directus/sdk client. It mirrors the behaviours that bite:
 *  - a request naming a field the schema does not have is rejected WHOLESALE (403);
 *  - a create inserts the row first and only then validates the response
 *    projection — so a rejected create has still written;
 *  - every recorded call holds COPIES of its field list and payload, so code
 *    that mutates an array in place cannot rewrite history.
 */
import { randomUUID } from 'node:crypto';

type Row = Record<string, any>;

export interface RecordedCall {
  method: string;
  collection: string;
  fields: string[];
  payload: Row | null;
  status: number;
}

const forbidden = (what: string) =>
  json(403, { errors: [{ message: `You don't have permission to access ${what} or it does not exist.`, extensions: { code: 'FORBIDDEN' } }] });

function json(status: number, body: unknown): Response {
  // Like Directus: a 204 carries no body and no content type.
  if (status === 204) return new Response(null, { status });
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** Every field a filter names, so the fake can reject unknown ones the way Directus does. */
function filterFields(filter: any): string[] {
  if (!filter || typeof filter !== 'object') return [];
  return Object.entries(filter).flatMap(([key, rule]: [string, any]) =>
    key === '_and' || key === '_or' ? rule.flatMap(filterFields) : [key],
  );
}

class InvalidQuery extends Error {}

function matches(row: Row, filter: any): boolean {
  if (!filter || typeof filter !== 'object') return true;
  return Object.entries(filter).every(([key, rule]: [string, any]) => {
    if (key === '_and') return rule.every((f: any) => matches(row, f));
    if (key === '_or') return rule.some((f: any) => matches(row, f));
    const value = row[key] ?? null;
    return Object.entries(rule).every(([op, arg]: [string, any]) => {
      switch (op) {
        case '_eq': return value === arg || String(value) === String(arg);
        case '_neq':
          // Directus: "You can't filter for an empty string in _neq. Use _empty or _nempty instead."
          if (arg === '') throw new InvalidQuery(`You can't filter for an empty string in "_neq". Use "_empty" or "_nempty" instead.`);
          return value !== arg;
        case '_nempty': return (value !== null && value !== '') === Boolean(arg);
        case '_in': return arg.includes(value);
        // Directus: case-insensitive substring; a null never matches.
        case '_icontains': return typeof value === 'string' && value.toLowerCase().includes(String(arg).toLowerCase());
        case '_null': return (value === null) === Boolean(arg);
        case '_nnull': return (value !== null) === Boolean(arg);
        case '_gte': return value !== null && value >= arg;
        case '_lt': return value !== null && value < arg;
        default: throw new Error(`fake-directus: unsupported operator ${op}`);
      }
    });
  });
}

export class FakeDirectus {
  private schema = new Map<string, Set<string>>();
  private unique = new Map<string, string[]>();
  private defaults = new Map<string, Row>();
  private rows = new Map<string, Row[]>();
  calls: RecordedCall[] = [];
  /** Set to make every request fail like an unreachable server. */
  offline = false;
  private clock = Date.parse('2026-01-01T00:00:00Z');

  define(collection: string, fields: string[], opts: { unique?: string[]; defaults?: Row } = {}): this {
    this.schema.set(collection, new Set(['id', ...fields]));
    this.unique.set(collection, opts.unique ?? []);
    this.defaults.set(collection, opts.defaults ?? {});
    if (!this.rows.has(collection)) this.rows.set(collection, []);
    return this;
  }

  /** A migration landing: the column now exists. */
  addField(collection: string, field: string, defaultValue: unknown = null): void {
    this.schema.get(collection)!.add(field);
    for (const row of this.rows.get(collection)!) row[field] ??= defaultValue;
  }

  /** Files Directus holds: id → size in bytes. */
  storedFiles = new Map<string, number>();

  private async files(method: string, id: string | undefined, init?: RequestInit): Promise<Response> {
    this.calls.push({ method, collection: 'directus_files', fields: [], payload: null, status: 200 });
    if (method === 'POST' && !id) {
      const form = init?.body as FormData;
      const file = form.get('file') as Blob | null;
      if (!file) return json(400, { errors: [{ message: 'No file' }] });
      const fileId = randomUUID();
      this.storedFiles.set(fileId, file.size);
      return json(200, { data: { id: fileId } });
    }
    if (method === 'DELETE' && id) {
      this.storedFiles.delete(id);
      return json(204, null);
    }
    return json(405, { errors: [{ message: 'Method not allowed' }] });
  }

  table(collection: string): Row[] {
    return this.rows.get(collection)!;
  }

  callsTo(collection: string, method?: string): RecordedCall[] {
    return this.calls.filter((c) => c.collection === collection && (!method || c.method === method));
  }

  fetch: typeof fetch = async (input, init) => {
    if (this.offline) throw new TypeError('fetch failed');
    const url = new URL(typeof input === 'string' || input instanceof URL ? input.toString() : input.url);
    const method = (init?.method ?? 'GET').toUpperCase();
    const [, root, collection, id] = url.pathname.split('/');
    if (root === 'files') return this.files(method, collection, init);
    if (root !== 'items' || !collection) return json(404, { errors: [{ message: 'Route not found', extensions: { code: 'ROUTE_NOT_FOUND' } }] });

    const fields = (url.searchParams.get('fields') ?? '').split(',').filter(Boolean);
    const body = typeof init?.body === 'string' && init.body ? JSON.parse(init.body) : null;
    const call: RecordedCall = { method, collection, fields: [...fields], payload: body && !Array.isArray(body) ? { ...body } : null, status: 0 };
    this.calls.push(call);
    const done = (res: Response) => ((call.status = res.status), res);

    const known = this.schema.get(collection);
    if (!known) return done(forbidden(`collection "${collection}"`));
    const table = this.rows.get(collection)!;
    const unknown = (names: string[]) => names.find((f) => f !== '*' && !known.has(f));
    const project = (row: Row) => (fields.length && !fields.includes('*') ? Object.fromEntries(fields.map((f) => [f, row[f] ?? null])) : { ...row });
    const filter = url.searchParams.get('filter') ? JSON.parse(url.searchParams.get('filter')!) : null;

    const uniqueClash = (candidate: Row, selfId?: string) =>
      this.unique.get(collection)!.find((f) => candidate[f] != null && table.some((r) => r.id !== selfId && r[f] === candidate[f]));
    const notUnique = (field: string) =>
      json(400, { errors: [{ message: `Value for field "${field}" has to be unique.`, extensions: { code: 'RECORD_NOT_UNIQUE', field } }] });

    if (method === 'GET') {
      const bad = unknown([...fields, ...filterFields(filter)]);
      if (bad) return done(forbidden(`field "${bad}" in collection "${collection}"`));
      let found: Row[];
      try {
        found = table.filter((r) => matches(r, filter));
      } catch (error) {
        if (!(error instanceof InvalidQuery)) throw error;
        return done(json(400, { errors: [{ message: `Invalid query. ${error.message}`, extensions: { code: 'INVALID_QUERY' } }] }));
      }
      if (url.searchParams.has('aggregate')) return done(json(200, { data: [{ count: String(found.length) }] }));
      const sort = (url.searchParams.get('sort') ?? '').split(',').filter(Boolean);
      for (const key of [...sort].reverse()) {
        const desc = key.startsWith('-');
        const f = desc ? key.slice(1) : key;
        found = [...found].sort((a, b) => (a[f] < b[f] ? -1 : a[f] > b[f] ? 1 : 0) * (desc ? -1 : 1));
      }
      const offset = Number(url.searchParams.get('offset') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? 100);
      // Directus: 'Invalid query. "offset" must be a number.' (the SDK sends an undefined option as "undefined").
      for (const [name, value] of [['offset', offset], ['limit', limit]] as const) {
        if (Number.isNaN(value)) return done(json(400, { errors: [{ message: `Invalid query. "${name}" must be a number.`, extensions: { code: 'INVALID_QUERY' } }] }));
      }
      found = found.slice(offset);
      if (limit >= 0) found = found.slice(0, limit);
      return done(json(200, { data: found.map(project) }));
    }

    if (method === 'POST') {
      const badPayload = unknown(Object.keys(body ?? {}));
      if (badPayload) return done(forbidden(`field "${badPayload}" in collection "${collection}"`));
      const clash = uniqueClash(body);
      if (clash) return done(notUnique(clash));
      const now = new Date((this.clock += 1000)).toISOString();
      const row: Row = { ...this.defaults.get(collection), ...body, id: randomUUID() };
      if (known.has('date_created')) row.date_created = now;
      table.push(row); // written BEFORE the projection is validated, as Directus does
      const badProjection = unknown(fields);
      if (badProjection) return done(forbidden(`field "${badProjection}" in collection "${collection}"`));
      return done(json(200, { data: project(row) }));
    }

    if (method === 'PATCH' && id) {
      const bad = unknown([...Object.keys(body ?? {}), ...fields]);
      if (bad) return done(forbidden(`field "${bad}" in collection "${collection}"`));
      const row = table.find((r) => r.id === id);
      if (!row) return done(forbidden(`item "${id}"`));
      const clash = uniqueClash({ ...row, ...body }, id);
      if (clash) return done(notUnique(clash));
      Object.assign(row, body); // an explicit null lands as null; an absent key is untouched
      return done(json(200, { data: project(row) }));
    }

    if (method === 'DELETE') {
      const ids: string[] = id ? [id] : Array.isArray(body) ? body : [];
      this.rows.set(collection, table.filter((r) => !ids.includes(r.id)));
      return done(json(204, null));
    }

    return done(json(405, { errors: [{ message: 'Method not allowed' }] }));
  };
}

/** The current Vitrin schema, optionally with some fields held back to play "the migration has not run yet". */
export function vitrinSchema(opts: { without?: Record<string, string[]> } = {}): FakeDirectus {
  const fake = new FakeDirectus();
  const def = (collection: string, fields: string[], extra: { unique?: string[]; defaults?: Row } = {}) =>
    fake.define(collection, fields.filter((f) => !(opts.without?.[collection] ?? []).includes(f)), extra);
  def('vitrin_users', ['external_user_id', 'email', 'name', 'tier', 'is_admin', 'stripe_customer_id', 'date_created'], {
    unique: ['external_user_id'],
    defaults: { tier: 'free', is_admin: false },
  });
  def('vitrin_profiles', ['owner', 'username', 'display_name', 'headline', 'bio', 'avatar', 'accent', 'layout', 'is_public', 'listed', 'date_created'], {
    unique: ['owner', 'username'],
    defaults: { accent: 'ink', is_public: true, listed: false },
  });
  def(
    'vitrin_projects',
    ['owner', 'title', 'slug', 'summary', 'description', 'kind', 'status', 'project_url', 'repo_url', 'embed_url', 'embed_enabled',
      'embed_height', 'cover_image', 'auto_screenshot', 'screenshot_status', 'screenshot_at', 'featured', 'listed', 'feedback_enabled',
      'sort_order', 'date_created', 'date_updated'],
    { defaults: { kind: 'app', status: 'draft', embed_enabled: false, featured: false, listed: true, feedback_enabled: true, sort_order: 0 } },
  );
  def('vitrin_categories', ['owner', 'name', 'slug', 'sort_order', 'date_created']);
  def('vitrin_project_categories', ['project', 'category']);
  def('vitrin_screenshots', ['owner', 'project', 'file', 'caption', 'sort_order', 'date_created']);
  def('vitrin_links', ['owner', 'project', 'platform', 'url', 'label', 'sort_order']);
  def('vitrin_feedback', ['owner', 'project', 'author_name', 'author_email', 'rating', 'message', 'status', 'date_created'], { defaults: { status: 'new' } });
  def('vitrin_uploads', ['owner', 'file', 'date_created']);
  return fake;
}
