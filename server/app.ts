/** Builds the Express app. No listen() here — server/index.ts and api/index.ts own that. */
import express, { type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import type Stripe from 'stripe';
import { clerkAuth, createAuthHelpers, type AuthProvider } from './lib/auth';
import { createDirectusClient } from './lib/directus';
import { displayImage } from '../shared/logic';
import { injectMeta, type PageMeta } from './lib/html';
import { fetchPageMeta } from './lib/page-meta';
import { microlinkProvider, type ScreenshotProvider } from './lib/screenshot';
import { createStripe } from './lib/stripe';
import type { MetaFetcher } from './services/import';
import { apiRouter } from './routes';
import { getPublicPortfolio, getPublicProject } from './services/portfolio';
import { Storage } from './storage';
import { clerkWebhook } from './webhooks/clerk';
import { stripeWebhook } from './webhooks/stripe';

export interface AppConfig {
  appUrl: string;
  isDev: boolean;
  clerkPublishableKey?: string;
  clerkWebhookSecret?: string;
  stripeWebhookSecret?: string;
  stripePricePro?: string;
  /** Vercel Cron sends it as a bearer token; without it the job route answers 503. */
  cronSecret?: string;
  rateLimits: boolean;
}

export interface AppDeps {
  storage: Storage;
  auth: AuthProvider;
  stripe: Stripe | null;
  config: AppConfig;
  /** Returns the SPA shell for share routes. Absent → share routes fall through. */
  indexHtml?: (url: string) => Promise<string>;
  /** Renders a page to an image. Null → no automatic screenshots. */
  screenshots?: ScreenshotProvider | null;
  /** Reads a page's title and description. Defaults to the SSRF-guarded fetcher. */
  fetchMeta?: MetaFetcher;
  /**
   * Keeps work going after the response is sent. On Vercel this is waitUntil (the
   * function stays alive until the promise settles, up to maxDuration); elsewhere
   * the promise simply runs on. Failures are logged, never thrown.
   */
  background?: (task: Promise<unknown>) => void;
}

const fireAndForget = (task: Promise<unknown>) => {
  task.catch((error) => console.error('[background]', error));
};

/** pk_test_<base64("host$")> → host. Clerk's scripts and API are served from it. */
export function clerkFrontendHost(publishableKey: string | undefined): string | null {
  const encoded = publishableKey?.split('_')[2];
  if (!encoded) return null;
  try {
    const host = Buffer.from(encoded, 'base64').toString('utf8').replace(/\$$/, '');
    return /^[a-z0-9.-]+$/i.test(host) ? host : null;
  } catch {
    return null;
  }
}

export function contentSecurityPolicy(config: Pick<AppConfig, 'clerkPublishableKey' | 'isDev'>) {
  const clerk = clerkFrontendHost(config.clerkPublishableKey);
  const clerkOrigin = clerk ? [`https://${clerk}`] : [];
  return {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      objectSrc: ["'none'"],
      formAction: ["'self'"],
      frameAncestors: ["'self'"],
      // Clerk loads its bundle from the instance's frontend host and uses Turnstile for bot checks.
      scriptSrc: ["'self'", ...clerkOrigin, 'https://challenges.cloudflare.com', ...(config.isDev ? ["'unsafe-inline'", "'unsafe-eval'"] : [])],
      connectSrc: ["'self'", ...clerkOrigin, 'https://clerk-telemetry.com', ...(config.isDev ? ['ws:', 'wss:'] : [])],
      imgSrc: ["'self'", 'data:', 'blob:', 'https://img.clerk.com'],
      styleSrc: ["'self'", "'unsafe-inline'"],
      fontSrc: ["'self'", 'data:'],
      workerSrc: ["'self'", 'blob:'],
      // Members embed their own sites and dashboards (Power BI, …): any https origin, always sandboxed by the client.
      // 'self' is the dashboard's Preview tab framing the member's own public page.
      frameSrc: ["'self'", 'https:'],
    },
  };
}

export function buildApp(deps: AppDeps): Express {
  const { storage, config } = deps;
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: contentSecurityPolicy(config),
      crossOriginEmbedderPolicy: false, // third-party iframes would be blocked
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    }),
  );

  // Webhooks verify signatures over the raw body: mounted BEFORE the JSON parser.
  app.use('/api/webhooks/clerk', clerkWebhook(storage, config.clerkWebhookSecret));
  app.use('/api/webhooks/stripe', stripeWebhook(storage, deps.stripe, config.stripeWebhookSecret));

  app.use(express.json({ limit: '200kb' }));
  app.use(deps.auth.middleware);

  const auth = createAuthHelpers(storage, deps.auth);
  app.use(
    '/api',
    apiRouter({
      storage,
      auth,
      billing: { stripe: deps.stripe, pricePro: config.stripePricePro ?? null, appUrl: config.appUrl },
      rateLimits: config.rateLimits,
      screenshots: deps.screenshots ?? null,
      fetchMeta: deps.fetchMeta ?? ((url) => fetchPageMeta(url)),
      background: (task) => (deps.background ?? fireAndForget)(task.catch((error) => console.error('[background]', error))),
      cronSecret: config.cronSecret,
    }),
  );

  // Share/SEO routes: same SPA, real meta tags. Any failure falls through to the plain shell.
  if (deps.indexHtml) {
    const shell = deps.indexHtml;
    const share =
      (load: (params: Record<string, string>) => Promise<PageMeta>): RequestHandler =>
      async (req, res, next) => {
        try {
          const html = await shell(req.originalUrl);
          let meta: PageMeta | null = null;
          try {
            meta = await load(req.params);
          } catch {
            res.status(404);
          }
          res.type('html').send(meta ? injectMeta(html, meta) : html);
        } catch (error) {
          next(error);
        }
      };
    const image = (fileId: string | null) => (fileId ? `${config.appUrl}/api/files/${fileId}?v=cover` : null);

    app.get(
      '/u/:username',
      share(async ({ username }) => {
        const page = await getPublicPortfolio(storage, username, null);
        const listed = (await storage.getProfileByUsername(page.profile.username))?.listed === true;
        return {
          noindex: !listed,
          title: `${page.profile.displayName} — Vitrin`,
          description: page.profile.headline ?? page.profile.bio?.slice(0, 180) ?? `Projects by ${page.profile.displayName}`,
          url: `${config.appUrl}/u/${page.profile.username}`,
          image: image(page.profile.avatar),
        };
      }),
    );
    app.get(
      '/u/:username/:slug',
      share(async ({ username, slug }) => {
        const page = await getPublicProject(storage, username, slug, null);
        const listed = (await storage.getProfileByUsername(page.profile.username))?.listed === true;
        return {
          noindex: !listed || !page.project.listed,
          title: `${page.project.title} — ${page.profile.displayName}`,
          description: page.project.summary ?? `A project by ${page.profile.displayName}`,
          url: `${config.appUrl}/u/${page.profile.username}/${page.project.slug}`,
          image: image(displayImage(page.project)),
        };
      }),
    );
  }

  return app;
}

/** Real dependencies, from environment variables. */
export function buildAppFromEnv(overrides: Partial<Pick<AppDeps, 'indexHtml' | 'background'>> = {}): Express {
  const env = process.env;
  const required = (name: string): string => {
    const value = env[name];
    if (!value) throw new Error(`Missing environment variable ${name}`);
    return value;
  };
  const client = createDirectusClient({ url: required('DIRECTUS_URL'), token: required('DIRECTUS_SERVICE_TOKEN') });
  const isDev = env.NODE_ENV !== 'production';
  return buildApp({
    storage: new Storage(client),
    auth: clerkAuth(),
    stripe: createStripe(env.STRIPE_SECRET_KEY),
    screenshots: env.SCREENSHOTS_DISABLED === 'true' ? null : microlinkProvider({ apiKey: env.MICROLINK_API_KEY || undefined }),
    config: {
      appUrl: (env.APP_URL ?? 'http://localhost:5000').replace(/\/$/, ''),
      isDev,
      clerkPublishableKey: env.VITE_CLERK_PUBLISHABLE_KEY ?? env.CLERK_PUBLISHABLE_KEY,
      clerkWebhookSecret: env.CLERK_WEBHOOK_SIGNING_SECRET,
      stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET,
      stripePricePro: env.STRIPE_PRICE_PRO,
      cronSecret: env.CRON_SECRET || undefined,
      rateLimits: true,
    },
    ...overrides,
  });
}
