/**
 * End-to-end smoke test against a REAL Directus (not part of `npm run ci`).
 *   DIRECTUS_URL=… DIRECTUS_SERVICE_TOKEN=… npx tsx scripts/smoke.ts
 * Creates one throwaway member and cleans up its projects. Point it at a
 * local or staging instance, not production.
 */
import assert from 'node:assert/strict';
import request from 'supertest';
import { buildApp } from '../server/app';
import { createDirectusClient } from '../server/lib/directus';
import { Storage } from '../server/storage';
import { headerAuth } from '../tests/server/harness';

const storage = new Storage(createDirectusClient({ url: process.env.DIRECTUS_URL!, token: process.env.DIRECTUS_SERVICE_TOKEN! }));
const app = buildApp({ storage, auth: headerAuth(), stripe: null, config: { appUrl: 'http://localhost', isDev: false, rateLimits: false } });
const who = `smoke_${Date.now()}`;
const me = (r: request.Test) => r.set('x-test-user', who);
// 2x2 PNG
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');

const status = await request(app).get('/api/app-status');
assert.equal(status.body.status, 'healthy', JSON.stringify(status.body));

const profile = await me(request(app).get('/api/me'));
assert.equal(profile.status, 200, JSON.stringify(profile.body));
const username = profile.body.profile.username;

const cat = await me(request(app).post('/api/categories')).send({ name: 'Dashboards' });
assert.equal(cat.status, 201, JSON.stringify(cat.body));

const up = await me(request(app).post('/api/uploads')).attach('file', png, 'cover.png');
assert.equal(up.status, 201, JSON.stringify(up.body));

const created = await me(request(app).post('/api/projects')).send({
  title: 'Smoke project', status: 'published', kind: 'dashboard', coverImage: up.body.fileId, categoryIds: [cat.body.id],
  embedUrl: '<iframe src="https://app.powerbi.com/view?r=abc"></iframe>', embedEnabled: true, embedHeight: 700,
});
assert.equal(created.status, 201, JSON.stringify(created.body));
const id = created.body.id;
assert.deepEqual(created.body.categoryIds, [cat.body.id]);
assert.equal(created.body.embedHeight, 700);

const shot = await me(request(app).post(`/api/projects/${id}/screenshots`)).attach('file', png, 'shot.png');
assert.equal(shot.status, 201, JSON.stringify(shot.body));

const link = await me(request(app).post('/api/links')).send({ platform: 'github', url: 'https://github.com/example' });
assert.equal(link.status, 201, JSON.stringify(link.body));

const patched = await me(request(app).patch(`/api/projects/${id}`)).send({ title: 'Smoke project renamed' });
assert.equal(patched.body.status, 'published');
assert.equal(patched.body.embedUrl, 'https://app.powerbi.com/view?r=abc');

const image = await request(app).get(`/api/files/${up.body.fileId}?v=thumb`);
assert.equal(image.status, 200);
assert.equal(image.headers['content-type'], 'image/webp');

const page = await request(app).get(`/api/public/u/${username}`);
assert.equal(page.body.projects.length, 1, JSON.stringify(page.body));
assert.equal(page.body.links.length, 1);
const detail = await request(app).get(`/api/public/u/${username}/smoke-project`);
assert.equal(detail.body.project.screenshots.length, 1, JSON.stringify(detail.body));
assert.equal(detail.body.project.embedUrl, 'https://app.powerbi.com/view?r=abc');

const fb = await request(app).post(`/api/public/projects/${id}/feedback`).send({ message: 'Looks great', rating: 5 });
assert.equal(fb.status, 201, JSON.stringify(fb.body));
const inbox = await me(request(app).get('/api/feedback'));
assert.equal(inbox.body.length, 1);
const usage = await me(request(app).get('/api/me'));
assert.deepEqual(usage.body.usage, { projects: 1, categories: 1, embeds: 1, feedbackThisMonth: 1 });

assert.equal((await me(request(app).delete(`/api/projects/${id}`))).status, 204);
assert.equal((await me(request(app).delete(`/api/categories/${cat.body.id}`))).status, 204);
assert.equal((await me(request(app).delete(`/api/links/${link.body.id}`))).status, 204);
assert.equal((await me(request(app).get('/api/feedback'))).body.length, 0, 'feedback cascades with its project');
assert.equal((await request(app).get(`/api/files/${up.body.fileId}`)).status, 404, 'cover file removed with its project');
console.log('smoke: all good');
process.exit(0);
