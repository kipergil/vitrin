import request from 'supertest';
import { createHarness, seedMember, type Harness } from './harness';

function seedProjects(h: Harness, owner: string, titles: string[]) {
  return titles.map((title, i) => {
    const row = { id: crypto.randomUUID(), owner, title, slug: title.toLowerCase(), status: 'published', sort_order: i, date_created: `2026-01-0${i + 1}T00:00:00Z` };
    h.fake.table('vitrin_projects').push(row);
    return row;
  });
}

describe('project order', () => {
  it("saves the member's order and the dashboard list follows it", async () => {
    const h = createHarness();
    const user = seedMember(h.fake, 'user_a');
    const [a, b, c] = seedProjects(h, user.id, ['A', 'B', 'C']);
    const res = await request(h.app).put('/api/projects/order').set('x-test-user', 'user_a').send({ ids: [c.id, a.id, b.id] });
    expect(res.status).toBe(200);
    expect(res.body.map((p: any) => p.title)).toEqual(['C', 'A', 'B']);
    const list = await request(h.app).get('/api/projects').set('x-test-user', 'user_a');
    expect(list.body.map((p: any) => [p.title, p.sortOrder])).toEqual([['C', 0], ['A', 1], ['B', 2]]);
  });

  it('writes only the rows whose place changed', async () => {
    const h = createHarness();
    const user = seedMember(h.fake, 'user_a');
    const [a, b, c] = seedProjects(h, user.id, ['A', 'B', 'C']);
    h.fake.calls = [];
    await request(h.app).put('/api/projects/order').set('x-test-user', 'user_a').send({ ids: [a.id, c.id, b.id] });
    expect(h.fake.callsTo('vitrin_projects', 'PATCH')).toHaveLength(2);
  });

  it("refuses a list that leaves a project out, repeats one, or names someone else's", async () => {
    const h = createHarness();
    const a = seedMember(h.fake, 'user_a');
    const b = seedMember(h.fake, 'user_b');
    const [x, y] = seedProjects(h, a.id, ['X', 'Y']);
    const [theirs] = seedProjects(h, b.id, ['T']);
    const put = (ids: string[]) => request(h.app).put('/api/projects/order').set('x-test-user', 'user_a').send({ ids });
    expect((await put([x.id])).status).toBe(409);
    expect((await put([x.id, x.id])).status).toBe(409);
    expect((await put([x.id, theirs.id])).status).toBe(409);
    expect((await put([y.id, x.id, theirs.id])).status).toBe(409);
    expect(h.fake.table('vitrin_projects').find((r) => r.id === theirs.id)!.sort_order).toBe(0);
    expect((await request(h.app).put('/api/projects/order').send({ ids: [x.id] })).status).toBe(401);
  });
});

describe('social links', () => {
  it('turns a handle into the full address before storing it', async () => {
    const h = createHarness();
    seedMember(h.fake, 'user_a');
    const res = await request(h.app).post('/api/links').set('x-test-user', 'user_a').send({ platform: 'github', url: '@ada' });
    expect(res.status).toBe(201);
    expect(res.body.url).toBe('https://github.com/ada');
    expect(h.fake.table('vitrin_links')[0].url).toBe('https://github.com/ada');
  });

  it('refuses script URLs and text that is neither a link nor a handle', async () => {
    const h = createHarness();
    seedMember(h.fake, 'user_a');
    for (const [platform, url] of [['github', 'javascript:alert(1)'], ['website', '@ada'], ['x', 'two words']]) {
      const res = await request(h.app).post('/api/links').set('x-test-user', 'user_a').send({ platform, url });
      expect(res.status, `${platform} ${url}`).toBe(400);
    }
    expect(h.fake.table('vitrin_links')).toHaveLength(0);
  });
});
