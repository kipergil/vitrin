import request from 'supertest';
import { LIMITS } from '../../shared/limits';
import { microlinkProvider, ScreenshotError, type ScreenshotProvider } from '../../server/lib/screenshot';
import { runScreenshotJob } from '../../server/services/screenshots';
import type { MetaFetcher } from '../../server/services/import';
import type { UrlPreview } from '../../shared/types';
import { vitrinSchema } from './fake-directus';
import { createHarness, seedMember, type Harness } from './harness';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);

/** A provider that "renders" any page as a tiny JPEG, and remembers what it was asked for. */
function fakeShots(fail: (url: string) => boolean = () => false) {
  const asked: string[] = [];
  const provider: ScreenshotProvider = async (url) => {
    asked.push(url);
    if (fail(url)) throw new ScreenshotError('The page could not be captured');
    return { bytes: JPEG, kind: { mime: 'image/jpeg', extension: 'jpg' } };
  };
  return { provider, asked };
}

function metaFrom(pages: Record<string, Partial<UrlPreview>>) {
  const asked: string[] = [];
  const fetchMeta: MetaFetcher = async (url) => {
    asked.push(url);
    const page = pages[url];
    return page ? { url, title: null, description: null, error: null, ...page } : { url, title: null, description: null, error: 'Could not be read' };
  };
  return { fetchMeta, asked };
}

const importAs = (h: Harness, user: string, text: string) => request(h.app).post('/api/projects/import').set('x-test-user', user).send({ text });
const projectsOf = (h: Harness, owner: string) => h.fake.table('vitrin_projects').filter((p) => p.owner === owner);

describe('bulk import of pasted links', () => {
  it('creates a draft per link, titled and summarised from the page, and queues its screenshot', async () => {
    const long = 'A long description. '.repeat(20).trim();
    const meta = metaFrom({
      'https://one.example.com/': { title: 'One', description: 'First app' },
      'https://two.example.com/tool': { title: 'Two', description: long },
    });
    const h = createHarness({ fetchMeta: meta.fetchMeta });
    const user = seedMember(h.fake, 'user_a', 'pro');

    const res = await importAs(h, 'user_a', '- https://one.example.com\n2. two.example.com/tool\n');
    expect(res.status).toBe(201);
    expect(res.body.created.map((p: any) => p.title)).toEqual(['One', 'Two']);

    const rows = projectsOf(h, user.id);
    expect(rows.map((r) => r.status)).toEqual(['draft', 'draft']);
    expect(rows.map((r) => r.screenshot_status)).toEqual(['pending', 'pending']);
    expect(rows[0]).toMatchObject({ project_url: 'https://one.example.com/', summary: 'First app' });
    expect(rows[0].description ?? null).toBeNull();
    // A description longer than a summary is kept whole in description and cut in summary.
    expect(rows[1].summary).toHaveLength(240);
    expect(rows[1].summary.endsWith('…')).toBe(true);
    expect(rows[1].description).toBe(long);
  });

  it('titles a page it cannot read after its address', async () => {
    const h = createHarness({ fetchMeta: metaFrom({}).fetchMeta });
    seedMember(h.fake, 'user_a');
    const res = await importAs(h, 'user_a', 'https://www.quiet.example.org/app/');
    expect(res.body.created[0].title).toBe('quiet.example.org/app');
  });

  it("skips links already on the member's projects, however they are written, but not another member's", async () => {
    const meta = metaFrom({});
    const h = createHarness({ fetchMeta: meta.fetchMeta });
    const a = seedMember(h.fake, 'user_a', 'pro');
    const b = seedMember(h.fake, 'user_b', 'pro');
    h.fake.table('vitrin_projects').push(
      { id: crypto.randomUUID(), owner: a.id, title: 'Mine', slug: 'mine', status: 'published', project_url: 'https://mine.example.com/' },
      { id: crypto.randomUUID(), owner: b.id, title: 'Theirs', slug: 'theirs', status: 'published', project_url: 'https://theirs.example.com/' },
    );
    const res = await importAs(h, 'user_a', 'https://www.mine.example.com\nhttps://theirs.example.com');
    expect(res.body.skipped).toEqual([{ url: 'https://www.mine.example.com/', reason: 'Already in your projects' }]);
    expect(res.body.created).toHaveLength(1);
    expect(meta.asked).toEqual(['https://theirs.example.com/']);
  });

  it("stops at the plan's project limit, says why, and does not fetch the links it will not create", async () => {
    const meta = metaFrom({});
    const h = createHarness({ fetchMeta: meta.fetchMeta });
    const user = seedMember(h.fake, 'user_a', 'free');
    const room = 2;
    for (let i = 0; i < LIMITS.free.maxProjects - room; i++) {
      h.fake.table('vitrin_projects').push({ id: crypto.randomUUID(), owner: user.id, title: `P${i}`, slug: `p${i}`, status: 'draft' });
    }
    const links = ['a', 'b', 'c', 'd'].map((x) => `https://${x}.example.com/`);
    const res = await importAs(h, 'user_a', links.join('\n'));
    expect(res.body.created).toHaveLength(room);
    expect(res.body.skipped.map((s: any) => s.url)).toEqual(links.slice(room));
    expect(res.body.skipped[0].reason).toMatch(`${LIMITS.free.maxProjects} projects`);
    expect(projectsOf(h, user.id)).toHaveLength(LIMITS.free.maxProjects);
    expect(meta.asked).toEqual(links.slice(0, room));
  });

  it('refuses text with no links, and signed-out visitors', async () => {
    const h = createHarness();
    seedMember(h.fake, 'user_a');
    expect((await importAs(h, 'user_a', 'nothing to see here')).status).toBe(400);
    expect((await request(h.app).post('/api/projects/import').send({ text: 'https://a.example.com' })).status).toBe(401);
  });

  it('still imports while the screenshot fields are waiting for their migration', async () => {
    const fake = vitrinSchema({ without: { vitrin_projects: ['auto_screenshot', 'screenshot_status', 'screenshot_at'] } });
    const h = createHarness({ fake, fetchMeta: metaFrom({}).fetchMeta, screenshots: fakeShots().provider });
    seedMember(fake, 'user_a');
    const res = await importAs(h, 'user_a', 'https://a.example.com');
    expect(res.status).toBe(201);
    await h.settle();
    // The job notices and stands down instead of failing on every row.
    const job = await runScreenshotJob(h.storage, fakeShots().provider, { limit: 5, budgetMs: 10_000 });
    expect(job).toMatchObject({ ran: false });
  });
});

describe('automatic screenshots', () => {
  it('captures imported projects in the background, into their own field, outside the upload quota', async () => {
    const shots = fakeShots();
    const h = createHarness({ fetchMeta: metaFrom({}).fetchMeta, screenshots: shots.provider });
    const user = seedMember(h.fake, 'user_a', 'pro');
    await importAs(h, 'user_a', 'https://a.example.com\nhttps://b.example.com');
    await h.settle();

    const rows = projectsOf(h, user.id);
    expect(rows.map((r) => r.screenshot_status)).toEqual(['ready', 'ready']);
    for (const r of rows) {
      expect(h.fake.storedFiles.has(r.auto_screenshot)).toBe(true);
      expect(r.cover_image ?? null).toBeNull(); // the member's cover is never touched
    }
    expect(h.fake.table('vitrin_uploads')).toHaveLength(0);
    expect(shots.asked.sort()).toEqual(['https://a.example.com/', 'https://b.example.com/']);
  });

  it('marks a failed capture, leaves it for a day, then tries again', async () => {
    let clock = Date.parse('2026-03-01T00:00:00Z');
    const now = () => clock;
    const shots = fakeShots(() => true);
    const h = createHarness();
    const user = seedMember(h.fake, 'user_a');
    h.fake.table('vitrin_projects').push({ id: 'p1', owner: user.id, title: 'P', slug: 'p', status: 'draft', project_url: 'https://p.example.com/' });

    await runScreenshotJob(h.storage, shots.provider, { limit: 5, budgetMs: 10_000, now });
    expect(h.fake.table('vitrin_projects')[0]).toMatchObject({ screenshot_status: 'failed', screenshot_at: '2026-03-01T00:00:00.000Z' });

    clock += 60 * 60 * 1000;
    await runScreenshotJob(h.storage, shots.provider, { limit: 5, budgetMs: 10_000, now });
    expect(shots.asked).toHaveLength(1);

    clock += 24 * 60 * 60 * 1000;
    await runScreenshotJob(h.storage, shots.provider, { limit: 5, budgetMs: 10_000, now });
    expect(shots.asked).toHaveLength(2);
  });

  it('leaves projects with a screenshot alone, and retakes one when the link changes', async () => {
    const shots = fakeShots();
    const h = createHarness({ screenshots: shots.provider });
    const user = seedMember(h.fake, 'user_a', 'pro');
    const created = await request(h.app).post('/api/projects').set('x-test-user', 'user_a').send({ title: 'App', projectUrl: 'https://old.example.com' });
    await h.settle();
    const first = projectsOf(h, user.id)[0].auto_screenshot;
    expect(first).toBeTruthy();

    await runScreenshotJob(h.storage, shots.provider, { limit: 5, budgetMs: 10_000 });
    await request(h.app).patch(`/api/projects/${created.body.id}`).set('x-test-user', 'user_a').send({ title: 'Renamed' });
    await h.settle();
    expect(shots.asked).toEqual(['https://old.example.com']);

    await request(h.app).patch(`/api/projects/${created.body.id}`).set('x-test-user', 'user_a').send({ projectUrl: 'https://new.example.com' });
    await h.settle();
    const row = projectsOf(h, user.id)[0];
    expect(shots.asked).toEqual(['https://old.example.com', 'https://new.example.com']);
    expect(row.auto_screenshot).not.toBe(first);
    expect(h.fake.storedFiles.has(first)).toBe(false); // the stale image is removed once replaced
  });

  it("lets a member retake their own project's screenshot, and nobody else's", async () => {
    const shots = fakeShots();
    const h = createHarness({ screenshots: shots.provider });
    const a = seedMember(h.fake, 'user_a');
    seedMember(h.fake, 'user_b');
    h.fake.table('vitrin_projects').push(
      { id: crypto.randomUUID(), owner: a.id, title: 'P', slug: 'p', status: 'draft', project_url: 'https://p.example.com/', screenshot_status: 'ready' },
      { id: crypto.randomUUID(), owner: a.id, title: 'Q', slug: 'q', status: 'draft', project_url: null },
    );
    const [p, q] = projectsOf(h, a.id);
    expect((await request(h.app).post(`/api/projects/${p.id}/auto-screenshot`).set('x-test-user', 'user_b')).status).toBe(404);
    expect((await request(h.app).post(`/api/projects/${q.id}/auto-screenshot`).set('x-test-user', 'user_a')).status).toBe(400);
    expect((await request(h.app).post(`/api/projects/${p.id}/auto-screenshot`).set('x-test-user', 'user_a')).status).toBe(202);
    await h.settle();
    expect(shots.asked).toEqual(['https://p.example.com/']);
  });

  it('deletes the automatic screenshot with its project', async () => {
    const h = createHarness({ screenshots: fakeShots().provider });
    const user = seedMember(h.fake, 'user_a');
    const created = await request(h.app).post('/api/projects').set('x-test-user', 'user_a').send({ title: 'App', projectUrl: 'https://a.example.com' });
    await h.settle();
    const file = projectsOf(h, user.id)[0].auto_screenshot;
    expect((await request(h.app).delete(`/api/projects/${created.body.id}`).set('x-test-user', 'user_a')).status).toBe(204);
    expect(h.fake.storedFiles.has(file)).toBe(false);
  });

  it('stands in for a missing cover on the public page and in its share image, but never over a chosen cover', async () => {
    const h = createHarness();
    const user = seedMember(h.fake, 'user_a');
    const auto = crypto.randomUUID();
    const cover = crypto.randomUUID();
    h.fake.table('vitrin_projects').push(
      { id: crypto.randomUUID(), owner: user.id, title: 'Shot', slug: 'shot', status: 'published', cover_image: null, auto_screenshot: auto },
      { id: crypto.randomUUID(), owner: user.id, title: 'Covered', slug: 'covered', status: 'published', cover_image: cover, auto_screenshot: auto },
    );
    const shot = await request(h.app).get('/u/user-a/shot');
    expect(shot.text).toContain(`/api/files/${auto}`);
    const covered = await request(h.app).get('/u/user-a/covered');
    expect(covered.text).toContain(`/api/files/${cover}`);
    expect(covered.text).not.toContain(`/api/files/${auto}`);
  });

  it('keeps a project queued when the service is rate-limiting, and stops asking for this run', async () => {
    const asked: string[] = [];
    const busy: ScreenshotProvider = async (url) => {
      asked.push(url);
      throw new ScreenshotError('busy', true);
    };
    const h = createHarness();
    const user = seedMember(h.fake, 'user_a');
    for (const x of ['a', 'b', 'c']) {
      h.fake.table('vitrin_projects').push({ id: x, owner: user.id, title: x, slug: x, status: 'draft', project_url: `https://${x}.example.com/` });
    }
    const job = await runScreenshotJob(h.storage, busy, { limit: 5, budgetMs: 10_000 });
    expect(asked).toHaveLength(1);
    expect(job.results).toEqual([{ id: 'a', status: 'pending', error: 'busy' }]);
    expect(projectsOf(h, user.id).map((r) => r.screenshot_status ?? null)).toEqual(['pending', null, null]);
  });
});

describe('the scheduled screenshot sweep', () => {
  const secret = 'cron-secret-for-tests';

  it('answers only Vercel Cron, by its bearer secret', async () => {
    const shots = fakeShots();
    const h = createHarness({ screenshots: shots.provider, config: { cronSecret: secret } });
    const user = seedMember(h.fake, 'user_a');
    h.fake.table('vitrin_projects').push({ id: crypto.randomUUID(), owner: user.id, title: 'P', slug: 'p', status: 'draft', project_url: 'https://p.example.com/' });

    expect((await request(h.app).get('/api/jobs/screenshots')).status).toBe(401);
    expect((await request(h.app).get('/api/jobs/screenshots').set('authorization', 'Bearer wrong')).status).toBe(401);
    expect(shots.asked).toHaveLength(0);

    const ok = await request(h.app).get('/api/jobs/screenshots').set('authorization', `Bearer ${secret}`);
    expect(ok.status).toBe(200);
    expect(ok.body.results).toEqual([{ id: expect.any(String), status: 'ready' }]);
  });

  it('is closed when no secret is configured', async () => {
    const h = createHarness({ screenshots: fakeShots().provider });
    expect((await request(h.app).get('/api/jobs/screenshots').set('authorization', 'Bearer ')).status).toBe(503);
  });
});

describe('the Microlink provider', () => {
  const publicDns = async () => [{ address: '93.184.216.34' }];
  const api = (imageUrl: string, image: Uint8Array = JPEG) => {
    const calls: string[] = [];
    const fetchImpl = (async (input: string | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith('https://api.microlink.io/')) {
        return new Response(JSON.stringify({ status: 'success', data: { screenshot: { url: imageUrl } } }), { status: 200 });
      }
      return new Response(image as BodyInit, { status: 200 });
    }) as typeof fetch;
    return { fetchImpl, calls };
  };

  it('downloads the image Microlink rendered and types it by its bytes', async () => {
    const { fetchImpl, calls } = api('https://iad.microlink.io/abc.jpg');
    const shot = await microlinkProvider({ fetch: fetchImpl, resolve: publicDns })('https://app.example.com/');
    expect(shot.kind.mime).toBe('image/jpeg');
    expect(calls[1]).toBe('https://iad.microlink.io/abc.jpg');
  });

  it('will not download an "image" from anywhere but Microlink', async () => {
    const { fetchImpl, calls } = api('https://169.254.169.254/latest/meta-data');
    await expect(microlinkProvider({ fetch: fetchImpl, resolve: publicDns })('https://app.example.com/')).rejects.toThrow(ScreenshotError);
    expect(calls).toHaveLength(1);
  });

  it('refuses a response that is not an image', async () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const { fetchImpl } = api('https://iad.microlink.io/x.svg', svg);
    await expect(microlinkProvider({ fetch: fetchImpl, resolve: publicDns })('https://app.example.com/')).rejects.toThrow(/not an image/);
  });

  it('does not ask for a page on a private address', async () => {
    const { fetchImpl, calls } = api('https://iad.microlink.io/abc.jpg');
    await expect(microlinkProvider({ fetch: fetchImpl, resolve: async () => [{ address: '10.0.0.5' }] })('https://intranet.example.com/')).rejects.toThrow(
      ScreenshotError,
    );
    expect(calls).toHaveLength(0);
  });
});
