import { contentSecurityPolicy, clerkFrontendHost } from '../../server/app';
import { checkEmbeddable, framingVerdict } from '../../server/lib/embed-check';
import { assertPublicUrl, isPrivateAddress, sniffImage } from '../../server/lib/security';

const resolveTo = (address: string) => async () => [{ address }];

describe('SSRF guard', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.9', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1'])(
    'treats %s as private',
    (ip) => expect(isPrivateAddress(ip)).toBe(true),
  );
  it.each(['8.8.8.8', '93.184.216.34', '2606:4700:4700::1111'])('treats %s as public', (ip) => expect(isPrivateAddress(ip)).toBe(false));

  it('refuses hosts that resolve to private addresses, even when the name looks innocent', async () => {
    await expect(assertPublicUrl('https://metadata.attacker.example/', resolveTo('169.254.169.254'))).rejects.toThrow(/private/);
    await expect(assertPublicUrl('https://localhost/', resolveTo('127.0.0.1'))).rejects.toThrow();
    await expect(assertPublicUrl('https://[::1]/')).rejects.toThrow();
    await expect(assertPublicUrl('https://10.0.0.5/')).rejects.toThrow();
  });
  it('refuses non-https, credentials and odd ports', async () => {
    await expect(assertPublicUrl('http://example.com/', resolveTo('93.184.216.34'))).rejects.toThrow();
    await expect(assertPublicUrl('https://user:pw@example.com/', resolveTo('93.184.216.34'))).rejects.toThrow();
    await expect(assertPublicUrl('https://example.com:8443/', resolveTo('93.184.216.34'))).rejects.toThrow();
  });
  it('allows a public https URL', async () => {
    expect((await assertPublicUrl('https://example.com/a', resolveTo('93.184.216.34'))).hostname).toBe('example.com');
  });

  it('re-checks every redirect hop: a public page redirecting inward is not fetched', async () => {
    const fetched: string[] = [];
    const fakeFetch = (async (url: URL) => {
      fetched.push(url.toString());
      return new Response(null, { status: 302, headers: { location: 'https://internal.example/admin' } });
    }) as unknown as typeof fetch;
    const resolve = async (host: string) => [{ address: host === 'internal.example' ? '10.0.0.7' : '93.184.216.34' }];
    const result = await checkEmbeddable('https://public.example/start', { fetch: fakeFetch, resolve });
    expect(fetched).toEqual(['https://public.example/start']);
    expect(result.embeddable).toBe(false);
  });
});

describe('framing verdict', () => {
  const verdict = (h: Record<string, string>) => framingVerdict(new Headers(h)).embeddable;
  it('reads X-Frame-Options and CSP frame-ancestors', () => {
    expect(verdict({})).toBe(true);
    expect(verdict({ 'x-frame-options': 'DENY' })).toBe(false);
    expect(verdict({ 'x-frame-options': 'SAMEORIGIN' })).toBe(false);
    expect(verdict({ 'content-security-policy': "default-src 'self'; frame-ancestors 'self'" })).toBe(false);
    expect(verdict({ 'content-security-policy': 'frame-ancestors *' })).toBe(true);
  });
});

describe('image sniffing', () => {
  it('recognises real images by their bytes', () => {
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.mime).toBe('image/png');
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))?.mime).toBe('image/jpeg');
    expect(sniffImage(new TextEncoder().encode('GIF89a....'))?.mime).toBe('image/gif');
    expect(sniffImage(new TextEncoder().encode('RIFF1234WEBPVP8 '))?.mime).toBe('image/webp');
  });
  it('rejects SVG, HTML and empty input', () => {
    expect(sniffImage(new TextEncoder().encode('<?xml version="1.0"?><svg></svg>'))).toBeNull();
    expect(sniffImage(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
  });
});

describe('content security policy', () => {
  const pk = 'pk_test_' + Buffer.from('proud-mole-12.clerk.accounts.dev$').toString('base64');
  it('derives the Clerk host from the publishable key and allows it, and nothing inline, in production', () => {
    expect(clerkFrontendHost(pk)).toBe('proud-mole-12.clerk.accounts.dev');
    const csp = contentSecurityPolicy({ clerkPublishableKey: pk, isDev: false }).directives;
    expect(csp.scriptSrc).toContain('https://proud-mole-12.clerk.accounts.dev');
    expect(csp.connectSrc).toContain('https://proud-mole-12.clerk.accounts.dev');
    expect(csp.scriptSrc).not.toContain("'unsafe-inline'");
    expect(csp.objectSrc).toEqual(["'none'"]);
  });
  it('ignores a malformed key rather than emitting a broken source', () => {
    expect(clerkFrontendHost('pk_test_' + Buffer.from('evil.com; script-src *$').toString('base64'))).toBeNull();
  });
});
