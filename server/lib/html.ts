/** Share/SEO routes: the SPA shell with real <title> and Open Graph tags injected server-side. */
export interface PageMeta {
  title: string;
  description: string;
  url: string;
  image?: string | null;
  /** Not opted in to the directory: ask search engines to leave the page out. */
  noindex?: boolean;
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function injectMeta(html: string, meta: PageMeta): string {
  const e = escapeHtml;
  const tags = [
    `<title>${e(meta.title)}</title>`,
    `<meta name="description" content="${e(meta.description)}" />`,
    `<link rel="canonical" href="${e(meta.url)}" />`,
    ...(meta.noindex ? ['<meta name="robots" content="noindex" />'] : []),
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${e(meta.title)}" />`,
    `<meta property="og:description" content="${e(meta.description)}" />`,
    `<meta property="og:url" content="${e(meta.url)}" />`,
    ...(meta.image
      ? [`<meta property="og:image" content="${e(meta.image)}" />`, `<meta name="twitter:card" content="summary_large_image" />`]
      : [`<meta name="twitter:card" content="summary" />`]),
  ].join('\n    ');
  // A replacer function, not a string: user text can contain $&, $' or $`,
  // which a replacement string would expand into the matched </head>.
  return html.replace(/<title>[\s\S]*?<\/title>/i, '').replace('</head>', () => `    ${tags}\n  </head>`);
}
