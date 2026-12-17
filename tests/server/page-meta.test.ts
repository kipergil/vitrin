import request from 'supertest';
import { decodeEntities, fetchPageMeta, parsePageMeta } from '../../server/lib/page-meta';
import { escapeHtml, injectMeta } from '../../server/lib/html';
import { createHarness, seedMember } from './harness';

const publicDns = async () => [{ address: '93.184.216.34' }];
const html = (body: string, type = 'text/html; charset=utf-8') => new Response(body, { status: 200, headers: { 'content-type': type } });

describe('reading a title and description from a page', () => {
  it('prefers Open Graph, whatever the attribute order or quote style', () => {
    const meta = parsePageMeta(`<html><head><title>Plain title</title>
      <meta content='The OG description' property='og:description'>
      <meta property="og:title" content="OG Title">
      <meta name="description" content="Plain description"></head></html>`);
    expect(meta).toEqual({ title: 'OG Title', description: 'The OG description' });
  });

  it('falls back to Twitter cards, then <title> and meta description', () => {
    expect(parsePageMeta('<meta name="twitter:title" content="Tw"><title>T</title>').title).toBe('Tw');
    expect(parsePageMeta('<TITLE>\n  Sales   dashboard \n</TITLE><META NAME="Description" CONTENT="Numbers">')).toEqual({ title: 'Sales dashboard', description: 'Numbers' });
    expect(parsePageMeta('<p>no head at all</p>')).toEqual({ title: null, description: null });
  });

  it('decodes entities and strips markup, so nothing from the page lands as HTML', () => {
    expect(decodeEntities('Tom &amp; Jerry &#39;s &#x2014; &quot;ok&quot; &bogus;')).toBe('Tom & Jerry \'s — "ok" &bogus;');
    expect(parsePageMeta('<title>A &lt;b&gt;bold&lt;/b&gt; &amp; <i>it</i></title>').title).toBe('A bold & it');
  });

  it('keeps suggestions inside the field limits', () => {
    const meta = parsePageMeta(`<title>${'x'.repeat(300)}</title><meta name="description" content="${'y'.repeat(3000)}">`);
    expect(meta.title!.length).toBeLessThanOrEqual(120);
    expect(meta.description!.length).toBeLessThanOrEqual(1000);
  });
});

describe('fetching a project page', () => {
  it('follows a public redirect and reads the page it lands on', async () => {
    const seen: string[] = [];
    const fetch = (async (url: URL) => {
      seen.push(url.toString());
      return url.hostname === 'short.example'
        ? new Response(null, { status: 301, headers: { location: 'https://real.example/app' } })
        : html('<title>Real app</title>');
    }) as unknown as typeof globalThis.fetch;
    const result = await fetchPageMeta('https://short.example/x', { fetch, resolve: publicDns });
    expect(seen).toEqual(['https://short.example/x', 'https://real.example/app']);
    expect(result).toMatchObject({ title: 'Real app', error: null });
  });

  it('refuses a redirect into a private network, before fetching it', async () => {
    const seen: string[] = [];
    const fetch = (async (url: URL) => {
      seen.push(url.toString());
      return new Response(null, { status: 302, headers: { location: 'https://metadata.internal/latest' } });
    }) as unknown as typeof globalThis.fetch;
    const resolve = async (host: string) => [{ address: host === 'metadata.internal' ? '169.254.169.254' : '93.184.216.34' }];
    const result = await fetchPageMeta('https://public.example/', { fetch, resolve });
    expect(seen).toEqual(['https://public.example/']);
    expect(result).toMatchObject({ title: null, error: expect.stringMatching(/private/) });
  });

  it('does not parse what is not a web page, and says why', async () => {
    const fetch = (async () => html('<title>looks like html</title>', 'application/pdf')) as unknown as typeof globalThis.fetch;
    expect(await fetchPageMeta('https://files.example/a.pdf', { fetch, resolve: publicDns })).toMatchObject({ title: null, error: 'That address is not a web page.' });
    const notFound = (async () => new Response('gone', { status: 404 })) as unknown as typeof globalThis.fetch;
    expect((await fetchPageMeta('https://files.example/', { fetch: notFound, resolve: publicDns })).error).toMatch(/404/);
  });

  it('reads only the start of a huge page', async () => {
    let pulled = 0;
    const chunk = new TextEncoder().encode('<!-- ' + 'z'.repeat(64 * 1024) + ' -->');
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode('<title>Big</title>'));
      },
      pull(c) {
        pulled++;
        if (pulled > 200) c.close();
        else c.enqueue(chunk);
      },
    });
    const fetch = (async () => new Response(body, { headers: { 'content-type': 'text/html' } })) as unknown as typeof globalThis.fetch;
    expect((await fetchPageMeta('https://big.example/', { fetch, resolve: publicDns })).title).toBe('Big');
    expect(pulled).toBeLessThan(20);
  });

  it('is for signed-in members only', async () => {
    const h = createHarness();
    seedMember(h.fake, 'user_a');
    expect((await request(h.app).post('/api/url-preview').send({ url: 'https://example.com' })).status).toBe(401);
  });
});

describe('share-page tags', () => {
  const shell = '<html><head><meta charset="utf-8" /><title>Vitrin</title></head><body><div id="root"></div></body></html>';

  it.each(["Cost $' and $&", 'Before $` after', 'Price $$5 and $1'])('keeps a title containing %s exactly as typed', (title) => {
    const out = injectMeta(shell, { title, description: `About ${title}`, url: 'https://vitrin.test/u/a' });
    const escaped = escapeHtml(title);
    expect(out).toContain(`<title>${escaped}</title>`);
    expect(out).toContain(`<meta property="og:title" content="${escaped}" />`);
    expect(out).toContain(`<meta name="description" content="About ${escaped}" />`);
    expect(out.match(/<\/head>/g)).toHaveLength(1);
    expect(out.match(/<title>/g)).toHaveLength(1);
    expect(out.endsWith('<body><div id="root"></div></body></html>')).toBe(true);
  });
});
