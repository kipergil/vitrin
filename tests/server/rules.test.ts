import request from 'supertest';
import { LIMITS } from '../../shared/limits';
import { createHarness, seedMember, type Harness } from './harness';

const as = (h: Harness, user: string) => ({
  get: (url: string) => request(h.app).get(url).set('x-test-user', user),
  post: (url: string, body?: object) => request(h.app).post(url).set('x-test-user', user).send(body),
  patch: (url: string, body: object) => request(h.app).patch(url).set('x-test-user', user).send(body),
  del: (url: string) => request(h.app).delete(url).set('x-test-user', user),
});

function seedProject(h: Harness, owner: string, over: Record<string, unknown> = {}) {
  const row = {
    id: crypto.randomUUID(), owner, title: 'Thing', slug: `thing-${h.fake.table('vitrin_projects').length}`, summary: 'A summary',
    description: null, kind: 'app', status: 'published', project_url: null, repo_url: null, embed_url: null, embed_enabled: false,
    embed_height: 600, cover_image: null, featured: false, feedback_enabled: true, sort_order: 0,
    date_created: new Date(Date.UTC(2026, 0, 1, 0, h.fake.table('vitrin_projects').length)).toISOString(), date_updated: null, ...over,
  };
  h.fake.table('vitrin_projects').push(row);
  return row;
}

describe('signed-out visitors', () => {
  it('get 401 on every member route and can still read public pages', async () => {
    const h = createHarness();
    seedMember(h.fake, 'user_a');
    for (const url of ['/api/me', '/api/projects', '/api/categories', '/api/links', '/api/feedback']) {
      expect((await request(h.app).get(url)).status, url).toBe(401);
    }
    expect((await request(h.app).post('/api/projects').send({ title: 'x' })).status).toBe(401);
    expect((await request(h.app).post('/api/billing/checkout')).status).toBe(401);
    expect((await request(h.app).get('/api/public/u/user-a')).status).toBe(200);
  });
});

describe('tier quotas (enforced in services)', () => {
  it('a free member is stopped at the project limit; a pro member is not', async () => {
    const h = createHarness();
    const free = seedMember(h.fake, 'user_free', 'free');
    const pro = seedMember(h.fake, 'user_pro', 'pro');
    for (let i = 0; i < LIMITS.free.maxProjects; i++) {
      seedProject(h, free.id);
      seedProject(h, pro.id);
    }
    const blocked = await as(h, 'user_free').post('/api/projects', { title: 'One too many' });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('quota_exceeded');
    expect((await as(h, 'user_pro').post('/api/projects', { title: 'Plenty of room' })).status).toBe(201);
  });

  it('category limit', async () => {
    const h = createHarness();
    seedMember(h.fake, 'user_free');
    for (let i = 0; i < LIMITS.free.maxCategories; i++) {
      expect((await as(h, 'user_free').post('/api/categories', { name: `Cat ${i}` })).status).toBe(201);
    }
    expect((await as(h, 'user_free').post('/api/categories', { name: 'Overflow' })).body.code).toBe('quota_exceeded');
  });

  it('embed limit counts other projects, not the one being re-saved', async () => {
    const h = createHarness();
    const free = seedMember(h.fake, 'user_free');
    const first = seedProject(h, free.id);
    const second = seedProject(h, free.id);
    const embed = { embedUrl: 'https://app.powerbi.com/view?r=abc', embedEnabled: true };
    expect((await as(h, 'user_free').patch(`/api/projects/${first.id}`, embed)).status).toBe(200);
    expect((await as(h, 'user_free').patch(`/api/projects/${first.id}`, { ...embed, title: 'Same project again' })).status).toBe(200);
    const blocked = await as(h, 'user_free').patch(`/api/projects/${second.id}`, embed);
    expect(blocked.body.code).toBe('quota_exceeded');
    expect(h.fake.table('vitrin_projects').find((p) => p.id === second.id)!.embed_enabled).toBe(false);
  });

  it('screenshot limit is checked before anything is uploaded', async () => {
    const h = createHarness();
    const free = seedMember(h.fake, 'user_free');
    const project = seedProject(h, free.id);
    for (let i = 0; i < LIMITS.free.maxScreenshotsPerProject; i++) {
      h.fake.table('vitrin_screenshots').push({ id: crypto.randomUUID(), owner: free.id, project: project.id, file: crypto.randomUUID() });
    }
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const res = await request(h.app).post(`/api/projects/${project.id}/screenshots`).set('x-test-user', 'user_free').attach('file', png, 'shot.png');
    expect(res.body.code).toBe('quota_exceeded');
  });

  it('accent themes are pro-only', async () => {
    const h = createHarness();
    seedMember(h.fake, 'user_free', 'free');
    seedMember(h.fake, 'user_pro', 'pro');
    expect((await as(h, 'user_free').patch('/api/me/profile', { accent: 'cobalt' })).body.code).toBe('quota_exceeded');
    expect((await as(h, 'user_pro').patch('/api/me/profile', { accent: 'cobalt' })).body.accent).toBe('cobalt');
  });

  it('a downgraded member keeps only as many live embeds as the free plan allows', async () => {
    const h = createHarness();
    const member = seedMember(h.fake, 'user_was_pro', 'free');
    const older = seedProject(h, member.id, { slug: 'older', embed_url: 'https://a.example/x', embed_enabled: true });
    const newer = seedProject(h, member.id, { slug: 'newer', embed_url: 'https://b.example/y', embed_enabled: true });
    const a = await request(h.app).get(`/api/public/u/user-was-pro/${older.slug}`);
    const b = await request(h.app).get(`/api/public/u/user-was-pro/${newer.slug}`);
    expect(a.body.project.embedUrl).toBe('https://a.example/x');
    expect(b.body.project).toMatchObject({ embedUrl: null, embedEnabled: false });
  });

  it('feedback stops being accepted at the monthly limit', async () => {
    const h = createHarness();
    const free = seedMember(h.fake, 'user_free');
    const project = seedProject(h, free.id);
    const now = new Date().toISOString();
    for (let i = 0; i < LIMITS.free.feedbackPerMonth; i++) {
      h.fake.table('vitrin_feedback').push({ id: crypto.randomUUID(), owner: free.id, project: project.id, message: 'hi', status: 'new', date_created: now });
    }
    const res = await request(h.app).post(`/api/public/projects/${project.id}/feedback`).send({ message: 'One more thought' });
    expect(res.status).toBe(429);
  });
});

describe('permission resolution', () => {
  it("another member's records answer 404 and are left untouched", async () => {
    const h = createHarness();
    const owner = seedMember(h.fake, 'user_owner');
    seedMember(h.fake, 'user_other');
    const project = seedProject(h, owner.id);
    const category = { id: crypto.randomUUID(), owner: owner.id, name: 'Mine', slug: 'mine', sort_order: 0 };
    h.fake.table('vitrin_categories').push(category);
    const fb = { id: crypto.randomUUID(), owner: owner.id, project: project.id, message: 'private note', status: 'new' };
    h.fake.table('vitrin_feedback').push(fb);

    const other = as(h, 'user_other');
    expect((await other.get(`/api/projects/${project.id}`)).status).toBe(404);
    expect((await other.patch(`/api/projects/${project.id}`, { title: 'Hijacked' })).status).toBe(404);
    expect((await other.del(`/api/projects/${project.id}`)).status).toBe(404);
    expect((await other.del(`/api/categories/${category.id}`)).status).toBe(404);
    expect((await other.patch(`/api/feedback/${fb.id}`, { status: 'archived' })).status).toBe(404);
    expect((await other.get('/api/feedback')).body).toEqual([]);
    expect((await other.post('/api/links', { platform: 'github', url: 'https://github.com/x', projectId: project.id })).status).toBe(404);

    expect(h.fake.table('vitrin_projects')[0].title).toBe('Thing');
    expect(h.fake.table('vitrin_categories')).toHaveLength(1);
    expect(h.fake.table('vitrin_feedback')[0].status).toBe('new');
  });

  it("a project cannot be filed under someone else's category or use someone else's upload", async () => {
    const h = createHarness();
    const owner = seedMember(h.fake, 'user_owner');
    seedMember(h.fake, 'user_other');
    const category = { id: crypto.randomUUID(), owner: owner.id, name: 'Mine', slug: 'mine' };
    h.fake.table('vitrin_categories').push(category);
    const file = crypto.randomUUID();
    h.fake.table('vitrin_uploads').push({ id: crypto.randomUUID(), owner: owner.id, file });
    expect((await as(h, 'user_other').post('/api/projects', { title: 'X', categoryIds: [category.id] })).status).toBe(400);
    expect((await as(h, 'user_other').post('/api/projects', { title: 'X', coverImage: file })).status).toBe(400);
    expect((await as(h, 'user_owner').post('/api/projects', { title: 'X', coverImage: file, categoryIds: [category.id] })).status).toBe(201);
  });
});

describe('public visibility', () => {
  it('drafts and private pages are hidden from visitors, visible to their owner', async () => {
    const h = createHarness();
    const owner = seedMember(h.fake, 'user_owner');
    seedProject(h, owner.id, { slug: 'live', title: 'Live' });
    seedProject(h, owner.id, { slug: 'wip', title: 'WIP', status: 'draft' });

    const page = await request(h.app).get('/api/public/u/user-owner');
    expect(page.body.projects.map((p: any) => p.slug)).toEqual(['live']);
    expect((await request(h.app).get('/api/public/u/user-owner/wip')).status).toBe(404);
    expect((await as(h, 'user_owner').get('/api/public/u/user-owner/wip')).status).toBe(200);

    h.fake.table('vitrin_profiles')[0].is_public = false;
    expect((await request(h.app).get('/api/public/u/user-owner')).status).toBe(404);
    expect((await request(h.app).get('/api/public/u/user-owner/live')).status).toBe(404);
    expect((await as(h, 'user_owner').get('/api/public/u/user-owner')).status).toBe(200);
  });

  it('never leaks feedback, emails or the owner id to the public page', async () => {
    const h = createHarness();
    const owner = seedMember(h.fake, 'user_owner');
    const project = seedProject(h, owner.id, { slug: 'live' });
    h.fake.table('vitrin_feedback').push({ id: crypto.randomUUID(), owner: owner.id, project: project.id, message: 'secret-feedback', author_email: 'x@y.z', status: 'new' });
    const text = JSON.stringify([
      (await request(h.app).get('/api/public/u/user-owner')).body,
      (await request(h.app).get('/api/public/u/user-owner/live')).body,
    ]);
    expect(text).not.toContain('secret-feedback');
    expect(text).not.toContain('example.com');
    expect(text).not.toContain(owner.id);
  });

  it('free pages carry the Vitrin badge and the default accent; pro pages do not', async () => {
    const h = createHarness();
    seedMember(h.fake, 'user_free', 'free');
    seedMember(h.fake, 'user_pro', 'pro');
    for (const p of h.fake.table('vitrin_profiles')) p.accent = 'ember';
    const free = (await request(h.app).get('/api/public/u/user-free')).body;
    const pro = (await request(h.app).get('/api/public/u/user-pro')).body;
    expect(free).toMatchObject({ showBranding: true, profile: { accent: 'ink' } });
    expect(pro).toMatchObject({ showBranding: false, profile: { accent: 'ember' } });
  });

  it('share routes return the SPA shell with escaped Open Graph tags and a CSP header', async () => {
    const h = createHarness();
    const owner = seedMember(h.fake, 'user_owner');
    seedProject(h, owner.id, { slug: 'live', title: 'Charts "R" <us>' });
    const res = await request(h.app).get('/u/user-owner/live');
    expect(res.status).toBe(200);
    expect(res.text).toContain('og:title');
    expect(res.text).toContain('Charts &quot;R&quot; &lt;us&gt;');
    expect(res.text).not.toContain('<us>');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['content-security-policy']).toContain("frame-src 'self' https:");
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'self'");
    expect((await request(h.app).get('/u/nobody-here')).status).toBe(404);
  });
});

describe('payload shaping: omitted is not null', () => {
  it('editing one field sends only that field, and leaves the rest alone', async () => {
    const h = createHarness();
    const owner = seedMember(h.fake, 'user_owner');
    const project = seedProject(h, owner.id, { status: 'published', summary: 'Keep me', repo_url: 'https://github.com/a/b' });
    const res = await as(h, 'user_owner').patch(`/api/projects/${project.id}`, { title: 'Renamed' });
    expect(res.status).toBe(200);
    const sent = h.fake.callsTo('vitrin_projects', 'PATCH')[0].payload!;
    expect(sent).toEqual({ title: 'Renamed' });
    expect(h.fake.table('vitrin_projects')[0]).toMatchObject({ status: 'published', summary: 'Keep me', repo_url: 'https://github.com/a/b' });
  });

  it('an explicit null does clear the field', async () => {
    const h = createHarness();
    const owner = seedMember(h.fake, 'user_owner');
    const project = seedProject(h, owner.id, { summary: 'Remove me' });
    await as(h, 'user_owner').patch(`/api/projects/${project.id}`, { summary: null });
    expect(h.fake.callsTo('vitrin_projects', 'PATCH')[0].payload).toEqual({ summary: null });
    expect(h.fake.table('vitrin_projects')[0].summary).toBeNull();
  });

  it('rejects fields the schema does not know instead of passing them through', async () => {
    const h = createHarness();
    const owner = seedMember(h.fake, 'user_owner');
    const project = seedProject(h, owner.id);
    const res = await as(h, 'user_owner').patch(`/api/projects/${project.id}`, { owner: crypto.randomUUID(), tier: 'pro' });
    expect(res.status).toBe(400);
  });
});

describe('input that parses user text', () => {
  it('accepts a pasted Power BI iframe snippet and stores only the https URL', async () => {
    const h = createHarness();
    seedMember(h.fake, 'user_owner');
    const snippet = '<iframe title="Sales" width="600" height="373" src="https://app.powerbi.com/view?r=eyJrIjoi&amp;x=1" frameborder="0" allowFullScreen="true"></iframe>';
    const res = await as(h, 'user_owner').post('/api/projects', { title: 'Sales dashboard', kind: 'dashboard', embedUrl: snippet, embedEnabled: true });
    expect(res.status).toBe(201);
    expect(res.body.embedUrl).toBe('https://app.powerbi.com/view?r=eyJrIjoi&x=1');
  });

  it('refuses javascript: and http: embeds and javascript: links', async () => {
    const h = createHarness();
    seedMember(h.fake, 'user_owner');
    const o = as(h, 'user_owner');
    expect((await o.post('/api/projects', { title: 'x', embedUrl: 'javascript:alert(1)' })).status).toBe(400);
    expect((await o.post('/api/projects', { title: 'x', embedUrl: 'http://insecure.example' })).status).toBe(400);
    expect((await o.post('/api/projects', { title: 'x', projectUrl: 'javascript:alert(1)' })).status).toBe(400);
    expect((await o.post('/api/links', { platform: 'website', url: 'javascript:alert(1)' })).status).toBe(400);
    expect(h.fake.table('vitrin_projects')).toHaveLength(0);
  });

  it('gives two projects with the same title different slugs', async () => {
    const h = createHarness();
    seedMember(h.fake, 'user_owner');
    const a = await as(h, 'user_owner').post('/api/projects', { title: 'Çılgın Şey' });
    const b = await as(h, 'user_owner').post('/api/projects', { title: 'Çılgın Şey' });
    expect([a.body.slug, b.body.slug]).toEqual(['cilgin-sey', 'cilgin-sey-2']);
  });

  it('usernames: reserved and taken names are refused', async () => {
    const h = createHarness();
    seedMember(h.fake, 'user_a');
    seedMember(h.fake, 'user_b');
    expect((await as(h, 'user_a').patch('/api/me/profile', { username: 'admin' })).status).toBe(400);
    expect((await as(h, 'user_a').patch('/api/me/profile', { username: 'user-b' })).status).toBe(409);
    expect((await as(h, 'user_a').patch('/api/me/profile', { username: 'Fresh-Name' })).body.username).toBe('fresh-name');
  });
});

describe('uploads', () => {
  it('rejects SVG and anything that is not an image by content, whatever the filename says', async () => {
    const h = createHarness();
    seedMember(h.fake, 'user_owner');
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const a = await request(h.app).post('/api/uploads').set('x-test-user', 'user_owner').attach('file', svg, { filename: 'logo.png', contentType: 'image/png' });
    expect(a.status).toBe(400);
    const html = Buffer.from('<!doctype html><script>alert(1)</script>');
    const b = await request(h.app).post('/api/uploads').set('x-test-user', 'user_owner').attach('file', html, { filename: 'photo.jpg', contentType: 'image/jpeg' });
    expect(b.status).toBe(400);
    expect(h.fake.table('vitrin_uploads')).toHaveLength(0);
  });
});

describe('feedback', () => {
  it('is stored for the project owner; honeypot submissions are dropped silently', async () => {
    const h = createHarness();
    const owner = seedMember(h.fake, 'user_owner');
    const project = seedProject(h, owner.id);
    const ok = await request(h.app).post(`/api/public/projects/${project.id}/feedback`).send({ message: 'Love the charts', rating: 5 });
    expect(ok.status).toBe(201);
    const bot = await request(h.app).post(`/api/public/projects/${project.id}/feedback`).send({ message: 'Buy pills', website: 'http://spam.example' });
    expect(bot.status).toBe(201);
    expect(h.fake.table('vitrin_feedback')).toHaveLength(1);
    const inbox = await as(h, 'user_owner').get('/api/feedback');
    expect(inbox.body[0]).toMatchObject({ message: 'Love the charts', rating: 5, projectTitle: 'Thing', status: 'new' });
  });

  it('is refused for drafts and for projects with feedback switched off', async () => {
    const h = createHarness();
    const owner = seedMember(h.fake, 'user_owner');
    const draft = seedProject(h, owner.id, { status: 'draft' });
    const closed = seedProject(h, owner.id, { feedback_enabled: false });
    for (const p of [draft, closed]) {
      expect((await request(h.app).post(`/api/public/projects/${p.id}/feedback`).send({ message: 'Hello there' })).status).toBe(404);
    }
    expect((await request(h.app).post(`/api/public/projects/${closed.id}/feedback`).send({ message: 'x', rating: 9 })).status).toBe(400);
  });
});
