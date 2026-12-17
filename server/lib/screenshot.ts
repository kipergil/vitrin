/**
 * Screenshot provider. The page is rendered by Microlink (a headless-browser
 * API), never by this process: a serverless function has no browser.
 *
 * The member's URL is checked by the SSRF guard first even though Microlink,
 * not we, fetches it — the same rule as every other user-supplied URL. The
 * image is then downloaded only from Microlink's own hosts and typed by its bytes.
 */
import { assertPublicUrl, sniffImage, type Resolver, type SniffedImage } from './security';

export interface CapturedImage {
  bytes: Uint8Array;
  kind: SniffedImage;
}

/** Takes a screenshot of a public https page. Throws with a short, member-safe message. */
export type ScreenshotProvider = (url: string) => Promise<CapturedImage>;

export class ScreenshotError extends Error {
  /** True when the service is rate-limiting us: try again soon, not tomorrow. */
  constructor(message: string, readonly busy = false) {
    super(message);
  }
}

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

const isMicrolinkHost = (host: string) => host === 'microlink.io' || host.endsWith('.microlink.io');

export function microlinkProvider(
  opts: { apiKey?: string; fetch?: typeof fetch; resolve?: Resolver; timeoutMs?: number } = {},
): ScreenshotProvider {
  const doFetch = opts.fetch ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 25_000;
  return async (raw) => {
    try {
      await assertPublicUrl(raw, opts.resolve);
    } catch (error) {
      throw new ScreenshotError(error instanceof Error ? error.message : 'That address cannot be captured');
    }

    const api = new URL(opts.apiKey ? 'https://pro.microlink.io/' : 'https://api.microlink.io/');
    api.searchParams.set('url', raw);
    api.searchParams.set('screenshot', 'true');
    api.searchParams.set('meta', 'false');
    api.searchParams.set('viewport.width', '1280');
    api.searchParams.set('viewport.height', '800');
    api.searchParams.set('viewport.deviceScaleFactor', '1');
    api.searchParams.set('type', 'jpeg');
    const headers: Record<string, string> = { accept: 'application/json' };
    if (opts.apiKey) headers['x-api-key'] = opts.apiKey;

    const res = await doFetch(api, { headers, signal: AbortSignal.timeout(timeoutMs) }).catch(() => {
      throw new ScreenshotError('The screenshot service did not answer');
    });
    const body = (await res.json().catch(() => null)) as { status?: string; message?: string; data?: { screenshot?: { url?: string } } } | null;
    if (res.status === 429) throw new ScreenshotError('The screenshot service is busy; it will be retried', true);
    if (!res.ok || body?.status !== 'success') {
      throw new ScreenshotError(`The page could not be captured${body?.message ? `: ${body.message}` : ''}`.slice(0, 200));
    }

    const imageUrl = body.data?.screenshot?.url;
    let parsed: URL;
    try {
      parsed = new URL(imageUrl ?? '');
    } catch {
      throw new ScreenshotError('The screenshot service returned no image');
    }
    if (parsed.protocol !== 'https:' || !isMicrolinkHost(parsed.hostname)) {
      throw new ScreenshotError('The screenshot service returned an unexpected image address');
    }

    const img = await doFetch(parsed, { signal: AbortSignal.timeout(timeoutMs) }).catch(() => {
      throw new ScreenshotError('The screenshot image could not be downloaded');
    });
    if (!img.ok) throw new ScreenshotError('The screenshot image could not be downloaded');
    const bytes = new Uint8Array(await img.arrayBuffer());
    if (bytes.byteLength > MAX_IMAGE_BYTES) throw new ScreenshotError('The screenshot is too large');
    const kind = sniffImage(bytes);
    if (!kind) throw new ScreenshotError('The screenshot service returned something that is not an image');
    return { bytes, kind };
  };
}
