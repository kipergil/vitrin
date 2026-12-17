import type { LinkPlatform } from './enums';

/**
 * Turns what a member types into a social-link field — a full URL, a bare
 * domain, or just a handle — into the address to link to.
 *
 *   github    "@ada", "ada", "github.com/ada"          → https://github.com/ada
 *   x         "@ada"                                   → https://x.com/ada
 *   mastodon  "@ada@hachyderm.io"                      → https://hachyderm.io/@ada
 *   bluesky   "ada" / "ada.bsky.social"                → https://bsky.app/profile/ada.bsky.social
 *   email     "ada@example.com"                        → mailto:ada@example.com
 *
 * Returns null when the text is neither a usable link nor a valid handle for
 * that platform. Only https:, http: and mailto: ever come out, so a
 * javascript: or data: URL can never reach an href.
 */
export function resolveSocialLink(platform: LinkPlatform, raw: string): string | null {
  const value = raw.trim();
  if (!value || value.length > 2000 || /\s/.test(value)) return null;

  if (platform === 'email') {
    const address = value.replace(/^mailto:/i, '');
    return EMAIL.test(address) ? `mailto:${address}` : null;
  }

  // A full URL: kept as it is, if its scheme is a safe one.
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    try {
      const url = new URL(value);
      if (url.protocol === 'mailto:') return EMAIL.test(url.pathname) ? value : null;
      return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname.includes('.') ? url.toString() : null;
    } catch {
      return null;
    }
  }

  // "github.com/ada", "bsky.app/profile/ada": a host and a path, typed without https://.
  const host = value.split('/')[0];
  if (value.includes('/') && host.includes('.') && BARE_URL.test(value)) return withHttps(value);

  const handle = HANDLES[platform];
  if (handle) {
    const resolved = handle(value);
    if (resolved) return resolved;
  }

  // "example.com": a bare domain.
  return BARE_URL.test(value) ? withHttps(value) : null;
}

function withHttps(value: string): string | null {
  try {
    return new URL(`https://${value}`).toString();
  } catch {
    return null;
  }
}

/** What to put in the field's placeholder, so members know a handle is enough. */
export const SOCIAL_PLACEHOLDER: Record<LinkPlatform, string> = {
  website: 'https://example.com',
  github: '@username or URL',
  gitlab: '@username or URL',
  x: '@handle or URL',
  linkedin: 'profile name or URL',
  youtube: '@channel or URL',
  instagram: '@handle or URL',
  mastodon: '@you@instance.social',
  bluesky: 'you.bsky.social',
  discord: 'invite code or URL',
  email: 'you@example.com',
  other: 'https://',
};

/** The message shown when resolveSocialLink returns null. */
export function socialLinkError(platform: LinkPlatform): string {
  switch (platform) {
    case 'email':
      return 'Enter an email address';
    case 'website':
    case 'other':
      return 'Enter a web address, like example.com';
    case 'mastodon':
      return 'Enter your full handle, like @you@instance.social, or a URL';
    default:
      return 'Enter a handle, like @yourname, or a full URL';
  }
}

const EMAIL = /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/;
const BARE_URL = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i;

const strip = (v: string) => v.replace(/^@/, '');
const simple =
  (pattern: RegExp, toUrl: (h: string) => string) =>
  (v: string): string | null => {
    const h = strip(v);
    return pattern.test(h) ? toUrl(h) : null;
  };

const HANDLES: Partial<Record<LinkPlatform, (value: string) => string | null>> = {
  github: simple(/^[a-z0-9](?:[a-z0-9-]{0,38})(?:\/[\w.-]+)?$/i, (h) => `https://github.com/${h}`),
  gitlab: simple(/^[\w][\w.-]{0,254}(?:\/[\w.-]+)*$/i, (h) => `https://gitlab.com/${h}`),
  x: simple(/^\w{1,15}$/, (h) => `https://x.com/${h}`),
  instagram: simple(/^[\w.]{1,30}$/, (h) => `https://www.instagram.com/${h}`),
  youtube: simple(/^[\w.-]{3,30}$/, (h) => `https://www.youtube.com/@${h}`),
  linkedin: (v) => {
    const h = strip(v);
    if (/^(in|company|school)\/[\w%-]{2,100}\/?$/i.test(h)) return `https://www.linkedin.com/${h.replace(/\/$/, '')}`;
    return /^[\w%-]{3,100}$/.test(h) ? `https://www.linkedin.com/in/${h}` : null;
  },
  mastodon: (v) => {
    const m = /^@?([\w.]{1,30})@((?:[a-z0-9-]+\.)+[a-z]{2,})$/i.exec(v);
    return m ? `https://${m[2].toLowerCase()}/@${m[1]}` : null;
  },
  bluesky: (v) => {
    const h = strip(v).toLowerCase();
    if (/^[a-z0-9-]{1,63}$/.test(h)) return `https://bsky.app/profile/${h}.bsky.social`;
    return /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(h) ? `https://bsky.app/profile/${h}` : null;
  },
  discord: (v) => {
    const h = strip(v);
    return /^[\w-]{2,32}$/.test(h) ? `https://discord.gg/${h}` : null;
  },
};
