import request from 'supertest';
import { DIRECTORY_PAGE_SIZE } from '../../shared/schemas';
import { vitrinSchema } from './fake-directus';
import { createHarness, seedMember, type Harness } from './harness';

let clock = 0;
function project(h: Harness, owner: string, over: Record<string, unknown> = {}) {
  const row = {
    id: crypto.randomUUID(), owner, title: 'Untitled', slug: `p-${++clock}`, summary: null, description: null, kind: 'app', status: 'published',
    project_url: null, repo_url: null, embed_url: null, embed_enabled: false, cover_image: null, auto_screenshot: null, featured: false,
    listed: true, feedback_enabled: true, sort_order: clock, date_created: `2026-01-01T00:00:${String(clock).padStart(2, '0')}Z`, date_updated: null,
    ...over,
  };
  h.fake.table('vitrin_projects').push(row);
  return row;
}
const profileOf = (h: Harness, owner: string) => h.fake.table('vitrin_profiles').find((p) => p.owner === owner)!;
function maker(h: Harness, id: string, over: Record<string, unknown> = {}) {
  const user = seedMember(h.fake, id);
  Object.assign(profileOf(h, user.id), { listed: true, date_created: `2026-01-0${++clock % 9 + 1}T00:00:00Z`, ...over });
  return user;
}
const titles = (res: request.Response) => res.body.items.map((i: { title: string }) => i.title);

describe('who is in the directory', () => {
  it('only public profiles that opted in; projects only when published and not switched off', async () => {
    const h = createHarness();
    const ada = maker(h, 'user_ada', { display_name: 'Ada' });
    const quiet = seedMember(h.fake, 'user_quiet'); // never opted in
    const hidden = maker(h, 'user_hidden', { is_public: false }); // listed, but the page is private
    project(h, ada.id, { title: 'Shown' });
    project(h, ada.id, { title: 'Draft', status: 'draft' });
    project(h, ada.id, { title: 'Switched off', listed: false });
    project(h, ada.id, { title: 'Older row', listed: null }); // before the column had a value: listed
    project(h, quiet.id, { title: 'Not opted in' });
    project(h, hidden.id, { title: 'Private page' });

    const projects = await request(h.app).get('/api/directory/projects?sort=name');
    expect(projects.status).toBe(200);
    expect(titles(projects)).toEqual(['Older row', 'Shown']);
    expect(projects.body.items[0].maker).toEqual({ username: 'user-ada', displayName: 'Ada', avatar: null });

    const makers = await request(h.app).get('/api/directory/makers');
    expect(makers.body.items.map((m: { username: string }) => m.username)).toEqual(['user-ada']);
    expect(makers.body.items[0]).toMatchObject({ projectCount: 2 });
  });

  it('a member switches in and out through their own settings', async () => {
    const h = createHarness();
    const user = seedMember(h.fake, 'user_ada');
    const p = project(h, user.id, { title: 'Board' });
    expect((await request(h.app).get('/api/directory/projects')).body.items).toHaveLength(0);

    expect((await request(h.app).patch('/api/me/profile').set('x-test-user', 'user_ada').send({ listed: true })).status).toBe(200);
    expect(titles(await request(h.app).get('/api/directory/projects'))).toEqual(['Board']);

    expect((await request(h.app).patch(`/api/projects/${p.id}`).set('x-test-user', 'user_ada').send({ listed: false })).status).toBe(200);
    expect((await request(h.app).get('/api/directory/projects')).body.items).toHaveLength(0);
    expect((await request(h.app).get('/api/directory/makers')).body.items[0]).toMatchObject({ username: 'user-ada', projectCount: 0 });
  });

  it('nobody can switch someone else\'s project', async () => {
    const h = createHarness();
    const owner = maker(h, 'user_owner');
    seedMember(h.fake, 'user_other');
    const p = project(h, owner.id, { title: 'Mine' });
    const res = await request(h.app).patch(`/api/projects/${p.id}`).set('x-test-user', 'user_other').send({ listed: false });
    expect(res.status).toBe(404);
    expect(titles(await request(h.app).get('/api/directory/projects'))).toEqual(['Mine']);
  });
});

describe('searching and browsing', () => {
  it('search is case-insensitive over title and summary; kind narrows it', async () => {
    const h = createHarness();
    const ada = maker(h, 'user_ada');
    project(h, ada.id, { title: 'Sales Board', kind: 'dashboard' });
    project(h, ada.id, { title: 'Mailer', summary: 'Sends the weekly SALES digest', kind: 'script' });
    project(h, ada.id, { title: 'Zebra', kind: 'app' });
    expect(titles(await request(h.app).get('/api/directory/projects?q=sales&sort=name'))).toEqual(['Mailer', 'Sales Board']);
    expect(titles(await request(h.app).get('/api/directory/projects?q=sales&kind=dashboard'))).toEqual(['Sales Board']);
  });

  it('makers are found by name, username or headline', async () => {
    const h = createHarness();
    maker(h, 'user_ada', { display_name: 'Ada Lovelace', headline: 'Engines' });
    maker(h, 'user_bob', { display_name: 'Bob', headline: 'Power BI dashboards' });
    const names = async (q: string) => (await request(h.app).get(`/api/directory/makers?q=${q}`)).body.items.map((m: { displayName: string }) => m.displayName);
    expect(await names('lovelace')).toEqual(['Ada Lovelace']);
    expect(await names('power%20bi')).toEqual(['Bob']);
    expect(await names('user-bob')).toEqual(['Bob']);
  });

  it('pages through results and says when there are more', async () => {
    const h = createHarness();
    const ada = maker(h, 'user_ada');
    for (let i = 0; i < DIRECTORY_PAGE_SIZE + 2; i++) project(h, ada.id, { title: `P${String(i).padStart(2, '0')}` });
    const first = await request(h.app).get('/api/directory/projects?sort=name');
    const second = await request(h.app).get('/api/directory/projects?sort=name&page=2');
    expect(first.body).toMatchObject({ hasMore: true });
    expect(first.body.items).toHaveLength(DIRECTORY_PAGE_SIZE);
    expect(second.body).toMatchObject({ hasMore: false });
    expect(titles(second)).toEqual([`P${DIRECTORY_PAGE_SIZE}`, `P${DIRECTORY_PAGE_SIZE + 1}`]);
  });

  it('a nonsense kind, sort or page falls back instead of failing', async () => {
    const h = createHarness();
    const ada = maker(h, 'user_ada');
    project(h, ada.id, { title: 'Only' });
    const res = await request(h.app).get('/api/directory/projects?kind=spaceship&sort=random&page=-4');
    expect(res.status).toBe(200);
    expect(titles(res)).toEqual(['Only']);
  });
});

describe('before the migration that adds `listed`', () => {
  it('the directory is empty rather than broken, and health names the pending fields', async () => {
    const h = createHarness({ fake: vitrinSchema({ without: { vitrin_profiles: ['listed'], vitrin_projects: ['listed'] } }) });
    const user = seedMember(h.fake, 'user_ada');
    project(h, user.id);
    delete h.fake.table('vitrin_projects')[0].listed;
    expect((await request(h.app).get('/api/directory/projects')).body).toEqual({ items: [], hasMore: false });
    expect((await request(h.app).get('/api/directory/makers')).body).toEqual({ items: [], hasMore: false });
    const status = await request(h.app).get('/api/app-status');
    expect(status.body).toMatchObject({ status: 'degraded' });
    expect(status.body.pendingFields).toEqual(expect.arrayContaining(['vitrin_profiles.listed', 'vitrin_projects.listed']));
    // The member's own page still serves.
    expect((await request(h.app).get('/api/public/u/user-ada')).status).toBe(200);
  });
});

describe('search engines follow the same switch', () => {
  it('an unlisted page asks not to be indexed; a listed one does not', async () => {
    const h = createHarness();
    const user = seedMember(h.fake, 'user_ada');
    const p = project(h, user.id, { slug: 'board' });
    expect((await request(h.app).get('/u/user-ada')).text).toContain('<meta name="robots" content="noindex" />');
    profileOf(h, user.id).listed = true;
    expect((await request(h.app).get('/u/user-ada')).text).not.toContain('noindex');
    expect((await request(h.app).get('/u/user-ada/board')).text).not.toContain('noindex');
    p.listed = false;
    expect((await request(h.app).get('/u/user-ada/board')).text).toContain('noindex');
  });
});
