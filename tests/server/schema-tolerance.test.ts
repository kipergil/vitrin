import request from 'supertest';
import { SchemaGuard } from '../../server/lib/schema-guard';
import { createHarness, seedMember } from './harness';
import { vitrinSchema } from './fake-directus';

const OLD = { without: { vitrin_projects: ['embed_height', 'auto_screenshot', 'screenshot_status', 'screenshot_at'], vitrin_profiles: ['layout'] } };

describe('a deploy that outran its migration (fake Directus holds the OLD schema)', () => {
  it('still serves reads, and reports degraded with the pending fields', async () => {
    const h = createHarness({ fake: vitrinSchema(OLD) });
    const user = seedMember(h.fake, 'user_old');
    h.fake.table('vitrin_projects').push({ id: crypto.randomUUID(), owner: user.id, title: 'Legacy', slug: 'legacy', status: 'published', embed_enabled: false });

    const list = await request(h.app).get('/api/projects').set('x-test-user', 'user_old');
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].embedHeight).toBe(600); // default stands in for the missing column

    const page = await request(h.app).get('/api/public/u/user-old');
    expect(page.status).toBe(200);
    expect(page.body.profile.layout).toBe('grid');

    const status = await request(h.app).get('/api/app-status');
    expect(status.body.status).toBe('degraded');
    expect(status.body.pendingFields).toEqual([
      'vitrin_profiles.layout',
      'vitrin_projects.auto_screenshot',
      'vitrin_projects.embed_height',
      'vitrin_projects.screenshot_at',
      'vitrin_projects.screenshot_status',
    ]);
  });

  it('the first read fails wholesale, is retried exactly once without the missing field', async () => {
    const h = createHarness({ fake: vitrinSchema(OLD) });
    const user = seedMember(h.fake, 'user_old');
    await h.storage.listProjects(user.id);
    const reads = h.fake.callsTo('vitrin_projects', 'GET').filter((c) => c.fields.length > 1);
    expect(reads.map((c) => c.status)).toEqual([403, 200]);
    expect(reads[0].fields).toContain('embed_height');
    expect(reads[1].fields).not.toContain('embed_height');
    // Recorded calls are copies: the first call still shows the field it was sent with.
    expect(reads[0].fields.length).toBe(reads[1].fields.length + 4); // the four project fields the old schema lacks
  });

  it('never retries a create: the schema is settled first and exactly one row is written', async () => {
    const h = createHarness({ fake: vitrinSchema(OLD) });
    seedMember(h.fake, 'user_old');
    const res = await request(h.app)
      .post('/api/projects')
      .set('x-test-user', 'user_old')
      .send({ title: 'New thing', embedHeight: 720 });
    expect(res.status).toBe(201);
    const posts = h.fake.callsTo('vitrin_projects', 'POST');
    expect(posts).toHaveLength(1);
    expect(posts[0].status).toBe(200);
    expect(posts[0].payload).not.toHaveProperty('embed_height');
    expect(h.fake.table('vitrin_projects')).toHaveLength(1);
  });

  it('updates survive too: the missing column is pruned from the payload', async () => {
    const h = createHarness({ fake: vitrinSchema(OLD) });
    const user = seedMember(h.fake, 'user_old');
    const id = crypto.randomUUID();
    h.fake.table('vitrin_projects').push({ id, owner: user.id, title: 'Legacy', slug: 'legacy', status: 'draft', embed_enabled: false });
    const res = await request(h.app).patch(`/api/projects/${id}`).set('x-test-user', 'user_old').send({ title: 'Renamed', embedHeight: 900 });
    expect(res.status).toBe(200);
    expect(h.fake.table('vitrin_projects')[0].title).toBe('Renamed');
  });

  it('reports healthy on the current schema', async () => {
    const h = createHarness();
    const status = await request(h.app).get('/api/app-status');
    expect(status.body).toMatchObject({ status: 'healthy', pendingFields: [] });
  });

  it('reports down (503) when Directus is unreachable', async () => {
    const h = createHarness();
    h.fake.offline = true;
    const status = await request(h.app).get('/api/app-status');
    expect(status.status).toBe(503);
    expect(status.body.status).toBe('down');
  });
});

describe('SchemaGuard probe cache', () => {
  function setup() {
    let now = 0;
    const exists = new Set<string>();
    const probes: string[] = [];
    const guard = new SchemaGuard(
      async (_c, field) => (probes.push(field), exists.has(field)),
      { things: ['fresh'] },
      () => now,
      1000,
    );
    const run = (fields: string[]) => {
      if (fields.includes('fresh') && !exists.has('fresh')) return Promise.reject(new Error('unknown field'));
      return Promise.resolve(fields);
    };
    return { guard, probes, exists, run, tick: (ms: number) => (now += ms) };
  }

  it('does not probe on every request while the answer is fresh', async () => {
    const t = setup();
    await t.guard.read('things', ['id', 'fresh'], t.run);
    await t.guard.read('things', ['id', 'fresh'], t.run);
    await t.guard.read('things', ['id', 'fresh'], t.run);
    expect(t.probes).toHaveLength(1);
  });

  it('expires, so a long-lived process notices the migration landing', async () => {
    const t = setup();
    expect(await t.guard.read('things', ['id', 'fresh'], t.run)).toEqual(['id']);
    t.exists.add('fresh'); // migration applied
    expect(await t.guard.read('things', ['id', 'fresh'], t.run)).toEqual(['id']); // still cached
    t.tick(1001);
    expect(await t.guard.read('things', ['id', 'fresh'], t.run)).toEqual(['id', 'fresh']);
    expect(await t.guard.pending()).toEqual([]);
  });

  it('rethrows the original error when the probe explains nothing', async () => {
    const t = setup();
    t.exists.add('fresh');
    await expect(t.guard.read('things', ['id'], () => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
  });

  it('a create probes before sending and runs the request once even when it fails', async () => {
    const t = setup();
    let sends = 0;
    await expect(
      t.guard.create('things', ['id', 'fresh'], { fresh: 1, name: 'x' }, async (payload) => {
        sends++;
        expect(payload).toEqual({ name: 'x' });
        throw new Error('rejected after insert');
      }),
    ).rejects.toThrow('rejected after insert');
    expect(sends).toBe(1);
    expect(t.probes).toEqual(['fresh']);
  });
});
