/**
 * Directus fails a read WHOLESALE when one requested field is unknown to the
 * schema, so a field name shipped ahead of its migration would take down every
 * read and write of that collection. Every Directus call goes through this
 * guard, which knows which fields are recent enough to be missing.
 *
 * Rules it implements:
 *  - read/update: optimistic. On failure, probe the optional fields, drop the
 *    missing ones and retry ONCE.
 *  - create: NEVER retried (Directus may insert the row and only then reject
 *    the response projection). The schema question is settled before sending.
 *  - the probe result is cached, and expires, so a long-lived process notices
 *    the migration landing without probing on every request.
 */

/** Fields added since the last migration known to be applied everywhere. Empty this list once it has landed. */
export const OPTIONAL_FIELDS: Record<string, string[]> = {
  vitrin_projects: ['embed_height', 'auto_screenshot', 'screenshot_status', 'screenshot_at', 'listed'],
  vitrin_profiles: ['layout', 'listed'],
};

export const PROBE_TTL_MS = 5 * 60 * 1000;

export type FieldProbe = (collection: string, field: string) => Promise<boolean>;

interface Known {
  missing: Set<string>;
  at: number;
}

export class SchemaGuard {
  private known = new Map<string, Known>();

  constructor(
    private probe: FieldProbe,
    private optional: Record<string, string[]> = OPTIONAL_FIELDS,
    private now: () => number = Date.now,
    private ttlMs: number = PROBE_TTL_MS,
  ) {}

  private fresh(collection: string): Known | undefined {
    const k = this.known.get(collection);
    if (k && this.now() - k.at < this.ttlMs) return k;
    this.known.delete(collection);
    return undefined;
  }

  private async runProbe(collection: string): Promise<Set<string>> {
    const missing = new Set<string>();
    for (const field of this.optional[collection] ?? []) {
      if (!(await this.probe(collection, field))) missing.add(field);
    }
    this.known.set(collection, { missing, at: this.now() });
    return missing;
  }

  /** Probes unless a fresh answer is cached. */
  private async settle(collection: string): Promise<Set<string>> {
    if (!this.optional[collection]?.length) return new Set();
    return this.fresh(collection)?.missing ?? this.runProbe(collection);
  }

  private prune<P extends Record<string, unknown>>(payload: P, missing: Set<string>): P {
    if (!missing.size) return payload;
    return Object.fromEntries(Object.entries(payload).filter(([k]) => !missing.has(k))) as P;
  }

  private async optimistic<T>(collection: string, run: (missing: Set<string>) => Promise<T>): Promise<T> {
    const before = this.fresh(collection)?.missing ?? new Set<string>();
    try {
      return await run(before);
    } catch (error) {
      if (!this.optional[collection]?.length) throw error;
      let after: Set<string>;
      try {
        after = await this.runProbe(collection);
      } catch {
        throw error; // could not even probe: the original failure is the story
      }
      const learned = [...after].some((f) => !before.has(f));
      if (!learned) throw error;
      return run(after); // once
    }
  }

  read<T>(collection: string, fields: readonly string[], run: (fields: string[]) => Promise<T>): Promise<T> {
    return this.optimistic(collection, (missing) => run(fields.filter((f) => !missing.has(f))));
  }

  update<T, P extends Record<string, unknown>>(
    collection: string,
    fields: readonly string[],
    payload: P,
    run: (payload: P, fields: string[]) => Promise<T>,
  ): Promise<T> {
    return this.optimistic(collection, (missing) =>
      run(this.prune(payload, missing), fields.filter((f) => !missing.has(f))),
    );
  }

  async create<T, P extends Record<string, unknown>>(
    collection: string,
    fields: readonly string[],
    payload: P,
    run: (payload: P, fields: string[]) => Promise<T>,
  ): Promise<T> {
    const missing = await this.settle(collection);
    return run(this.prune(payload, missing), fields.filter((f) => !missing.has(f)));
  }

  /** "collection.field" for every optional field the schema does not have yet. */
  async pending(): Promise<string[]> {
    const out: string[] = [];
    for (const collection of Object.keys(this.optional)) {
      for (const field of await this.settle(collection)) out.push(`${collection}.${field}`);
    }
    return out.sort();
  }
}
