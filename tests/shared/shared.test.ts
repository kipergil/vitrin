import { ProjectKind, Tier } from '../../shared/enums';
import { LIMITS } from '../../shared/limits';
import { filterProjects, parseEmbedInput, slugify, sortProjects, uniqueSlug } from '../../shared/logic';
import { PRICING } from '../../shared/pricing';
import { COLLECTIONS } from '../../directus/src/schema/definitions';
import { SERVICE_PERMISSIONS, SERVICE_POLICY } from '../../directus/src/permissions/definitions';
import { OPTIONAL_FIELDS } from '../../server/lib/schema-guard';

describe('pricing page cannot promise what the gate does not allow', () => {
  it('has a plan for every tier', () => {
    expect(PRICING.map((p) => p.tier).sort()).toEqual([...Tier.values].sort());
  });
  it.each(PRICING.flatMap((plan) => plan.features.filter((f) => f.limit).map((f) => [plan.tier, f] as const)))(
    '%s: "%o" matches limits.ts',
    (tier, feature) => {
      expect(LIMITS[tier][feature.limit!]).toBe(feature.value);
      if (typeof feature.value === 'number' && feature.limit !== 'maxEmbeds') {
        expect(feature.text.replace(/,/g, '')).toContain(String(feature.value));
      }
    },
  );
  it('pro is never worse than free', () => {
    for (const key of Object.keys(LIMITS.free) as (keyof typeof LIMITS.free)[]) {
      expect(Number(LIMITS.pro[key])).toBeGreaterThanOrEqual(Number(LIMITS.free[key]));
    }
  });
});

describe('the database and the code agree', () => {
  const field = (collection: string, name: string) => COLLECTIONS.find((c) => c.collection === collection)!.fields.find((f) => f.field === name)!;
  it('select options are generated from the shared enums', () => {
    const choices = (field('vitrin_projects', 'kind').meta.options as any).choices.map((c: any) => c.value);
    expect(choices).toEqual([...ProjectKind.values]);
    expect((field('vitrin_users', 'tier').meta.options as any).choices.map((c: any) => c.value)).toEqual([...Tier.values]);
  });
  it('every optional field is a real field in the definitions', () => {
    for (const [collection, fields] of Object.entries(OPTIONAL_FIELDS)) for (const f of fields) expect(field(collection, f), `${collection}.${f}`).toBeDefined();
  });
  it('every collection name carries the app prefix', () => {
    expect(COLLECTIONS.every((c) => c.collection.startsWith('vitrin_'))).toBe(true);
  });
  it('the service policy is narrow: no admin, no panel, no system collections but its own files, no member deletes', () => {
    expect(SERVICE_POLICY).toMatchObject({ name: 'Vitrin Service', admin_access: false, app_access: false });
    const system = SERVICE_PERMISSIONS.filter((p) => p.collection.startsWith('directus_'));
    expect(new Set(system.map((p) => p.collection))).toEqual(new Set(['directus_files']));
    expect(system.filter((p) => p.action !== 'create').every((p) => p.permissions !== null)).toBe(true);
    expect(SERVICE_PERMISSIONS.some((p) => p.collection === 'vitrin_users' && p.action === 'delete')).toBe(false);
  });
  it('a validation always asserts the field is present (a Directus filter passes on an absent field)', () => {
    for (const p of SERVICE_PERMISSIONS.filter((x) => x.validation)) {
      const clauses = (p.validation as any)._and as Record<string, any>[];
      const validated = new Set(clauses.map((c) => Object.keys(c)[0]));
      for (const f of validated) {
        expect(clauses.some((c) => c[f]?._nnull === true), `${p.collection}.${f}`).toBe(true);
        expect(field(p.collection, f).meta.required, `${p.collection}.${f} required`).toBe(true);
      }
    }
  });
});

describe('embed input', () => {
  it('pulls the src out of an iframe snippet, with either quote style', () => {
    expect(parseEmbedInput(`<iframe width="1" src='https://lookerstudio.google.com/embed/x' ></iframe>`)).toBe('https://lookerstudio.google.com/embed/x');
    expect(parseEmbedInput('  https://example.com/dash  ')).toBe('https://example.com/dash');
  });
  it('returns null for anything that is not a plain https URL', () => {
    for (const bad of ['', 'not a url', 'http://example.com', 'javascript:alert(1)', 'data:text/html,<script>', '<iframe></iframe>', '<iframe src="javascript:alert(1)">', 'https://user:pw@example.com']) {
      expect(parseEmbedInput(bad), bad).toBeNull();
    }
  });
});

describe('slugs, search and sorting', () => {
  it('slugify handles Turkish letters, punctuation and length', () => {
    expect(slugify('Çılgın Şöför & Güneş!')).toBe('cilgin-sofor-gunes');
    expect(slugify('İstanbul')).toBe('istanbul');
    expect(slugify('---')).toBe('');
    expect(slugify('a'.repeat(100)).length).toBe(60);
    expect(uniqueSlug('app', ['app', 'app-2'])).toBe('app-3');
    expect(uniqueSlug('', [])).toBe('project');
  });
  const items = [
    { title: 'Zeta', summary: 'charts', featured: false, sortOrder: 0, dateCreated: '2026-03-01', categoryIds: ['c1'], kind: 'app' },
    { title: 'alpha', summary: 'Power BI dashboard', featured: true, sortOrder: 0, dateCreated: '2026-01-01', categoryIds: ['c2'], kind: 'dashboard' },
    { title: 'Mid', summary: null, featured: false, sortOrder: 0, dateCreated: '2026-02-01', categoryIds: [], kind: 'script' },
  ];
  it('sorts without mutating the input', () => {
    expect(sortProjects(items, 'title').map((p) => p.title)).toEqual(['alpha', 'Mid', 'Zeta']);
    expect(sortProjects(items, 'newest').map((p) => p.title)).toEqual(['Zeta', 'Mid', 'alpha']);
    expect(sortProjects(items, 'oldest').map((p) => p.title)).toEqual(['alpha', 'Mid', 'Zeta']);
    expect(sortProjects(items, 'featured').map((p) => p.title)).toEqual(['alpha', 'Zeta', 'Mid']);
    expect(items[0].title).toBe('Zeta');
  });
  it('filters by text, category and kind together', () => {
    expect(filterProjects(items, { query: 'power bi' }).map((p) => p.title)).toEqual(['alpha']);
    expect(filterProjects(items, { categoryId: 'c1' }).map((p) => p.title)).toEqual(['Zeta']);
    expect(filterProjects(items, { query: 'a', kind: 'script' })).toEqual([]);
    expect(filterProjects(items, {})).toHaveLength(3);
  });
});
