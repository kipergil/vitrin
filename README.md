# Vitrin

A portfolio management app: every member gets a public page at `/u/<username>` to show the apps, scripts, widgets and dashboards they have built — with links, repos, cover images, screenshots, their own categories, live iframe embeds (Power BI and friends), social links, and a feedback inbox. Visitors can search, filter and sort.

**Stack:** Directus 11 (data + admin UI) · Clerk (accounts) · Stripe Checkout/Portal (Pro plan) · Vite + React 18 + TypeScript · wouter · TanStack Query · shadcn/ui on Tailwind · Express (ESM) · Vitest · Vercel.

## The one rule

The browser never talks to Directus. Every read and write goes
`browser → Express route → service → storage.ts → Directus (service token)`.
Authorization is decided in Express. The service token is server-only; `npm run check:bundle` greps the built client for it.

```
shared/      enums, Zod schemas, tier limits, pricing copy, pure logic (imported by server AND client)
server/
  app.ts     builds the Express app (helmet/CSP, webhooks before JSON parser, share routes)
  routes.ts  HTTP only: auth → validate → service → status code
  storage.ts THE ONLY module that calls Directus
  services/  quotas, ownership, public visibility, identity upsert, billing
  lib/       directus client, schema guard, security (SSRF, image sniffing), embed check, auth, html
  webhooks/  clerk.ts, stripe.ts (signature-verified)
client/src/  pages/, components/ (components/ui is shadcn), lib/
directus/    separate npm package: CLI that applies schema, permissions and flows
api/index.ts serverless entrypoint (imports the bundled server)
```

## Environment variables

| Name | Where | What |
| --- | --- | --- |
| `APP_URL` | server | Public origin, e.g. `https://vitrin.example`. Used in Stripe return URLs and Open Graph tags. |
| `PORT` | local dev | Dev server port (default 5000). |
| `DIRECTUS_URL` | server, CLI | Base URL of the Directus instance. |
| `DIRECTUS_SERVICE_TOKEN` | server, CLI | Static token of the narrow **Vitrin Service** account. You invent it (long random string); `permissions:apply` creates the account with it. |
| `DIRECTUS_ADMIN_TOKEN` | CLI only | Admin token used by `directus:*:apply`. **Never set it on Vercel.** |
| `VITE_CLERK_PUBLISHABLE_KEY` | browser + server | Clerk publishable key. The only browser-visible variable; the server also derives the CSP host from it. |
| `CLERK_SECRET_KEY` | server | Clerk secret key. |
| `CLERK_WEBHOOK_SIGNING_SECRET` | server | Signing secret of the Clerk webhook endpoint. |
| `STRIPE_SECRET_KEY` | server | Optional. Without it the app runs with the Free plan only. |
| `STRIPE_WEBHOOK_SECRET` | server | Signing secret of the Stripe webhook endpoint. |
| `STRIPE_PRICE_PRO` | server | Price id of the monthly Pro subscription. |

`.env.example` lists every name. Google sign-in needs no variable here: enable the Google connection in the Clerk dashboard.

## First run

```bash
npm install
cp .env.example .env            # fill in the values
npm run directus:schema:apply   # 1. collections and fields   (add `-- --dry-run` to preview)
npm run directus:permissions:apply  # 2. "Vitrin Service" policy, role and service account
npm run directus:flows:apply    # 3. (no flows are defined yet — a no-op)
npm run dev                     # 4. http://localhost:5000
```

Backfills are separate, explicitly run and idempotent — never part of apply:

```bash
npm run directus:backfill:default-categories   # gives the starter categories to members who have none
```

Then, once per environment:

- **Clerk** → Webhooks → add `https://<APP_URL>/api/webhooks/clerk`, events `user.created`, `user.updated`, `user.deleted`. Enable Google under SSO connections.
- **Stripe** → create a recurring Price for Pro (`STRIPE_PRICE_PRO`), enable the Billing Portal, add a webhook to `https://<APP_URL>/api/webhooks/stripe` with `checkout.session.completed` and `customer.subscription.created/updated/deleted`.

## Deploy (Vercel)

`vercel.json` builds the SPA to `dist/public` (served from the CDN) and rewrites only `/api/*` and the share routes `/u/*` into the serverless function. Everything else falls through to `index.html`.

**Order — a deploy can outrun its migration, so do them in this order:**

1. Merge.
2. Deploy.
3. Apply the schema: GitHub → Actions → **Apply Directus schema** → Run workflow (uses the repository secrets `DIRECTUS_URL`, `DIRECTUS_ADMIN_TOKEN`, `DIRECTUS_SERVICE_TOKEN`).
4. Open `/api/app-status` and confirm `"status": "healthy"`.

Between 2 and 4 the app keeps serving: `/api/app-status` reports `degraded` and lists the fields still waiting for the migration. After a migration has landed everywhere, empty `OPTIONAL_FIELDS` in `server/lib/schema-guard.ts`.

When you add a field: add it to `directus/src/schema/definitions.ts`, to the field list in `server/storage.ts`, **and** to `OPTIONAL_FIELDS`.

## Scripts

| | |
| --- | --- |
| `npm run dev` | API + SPA (Vite middleware) on one port |
| `npm run ci` | typecheck → all tests → build → bundle secret check |
| `npm run smoke` | end-to-end run against a real Directus (use a local/staging instance) |
| `npm run directus:schema:apply` | idempotent; never drops a column or deletes data |
| `npm run directus:permissions:apply` | idempotent; touches only objects named "Vitrin Service" |
| `npm run check:bundle` | fails if a server secret or a Directus reference is in `dist/public` |

## Data model

All collections are prefixed `vitrin_` — the Directus instance is shared with other projects.

| Collection | Fields |
| --- | --- |
| `vitrin_users` | external_user_id (unique, Clerk id), email, name, tier, is_admin, stripe_customer_id |
| `vitrin_profiles` | owner (unique), username (unique), display_name, headline, bio, avatar, accent, layout, is_public, listed (opt-in to the directory; default false) |
| `vitrin_projects` | owner, title, slug, summary, description, kind, status, project_url, repo_url, embed_url, embed_enabled, embed_height, cover_image, auto_screenshot, screenshot_status, screenshot_at, featured, listed (default true), feedback_enabled, sort_order |
| `vitrin_categories` | owner, name, slug, sort_order — a new member is seeded once with the defaults in `shared/defaults.ts` |
| `vitrin_project_categories` | project, category |
| `vitrin_screenshots` | owner, project, file, caption, sort_order |
| `vitrin_links` | owner, project (null = profile link), platform, url, label, sort_order |
| `vitrin_feedback` | owner, project, author_name, author_email, rating, message, status |
| `vitrin_uploads` | owner, file — ownership ledger and per-day upload quota |

### The directory (home page)

`/` is a public directory of makers and projects (`GET /api/directory/projects`, `GET /api/directory/makers`).
A member is in it only when their profile is public **and** `listed`; of their projects, only published ones
whose own `listed` is not false. The same switch drives search engines: an unlisted page is served with
`<meta name="robots" content="noindex">`. Directory responses are cached at the CDN for 30 seconds.

## Plans

| | Free | Pro ($6/mo) |
| --- | --- | --- |
| Projects | 6 | 100 |
| Categories (7 seeded for every new member) | 10 | 30 |
| Screenshots per project | 3 | 12 |
| Live embeds | 1 | every project |
| Feedback per month | 50 | 2,000 |
| Links per profile / project | 5 | 12 |
| Uploads per day | 20 | 200 |
| Accent themes, no Vitrin badge | – | ✓ |

Numbers live in `shared/limits.ts`, copy in `shared/pricing.ts`; a test cross-checks them. Enforcement is in `server/services/quota.ts`. Only the Stripe webhook writes a member's tier.

## Security notes

- helmet with an explicit CSP (`server/app.ts`). `frame-src https:` exists because members embed their own sites; every embed is rendered in a sandboxed iframe without top-navigation rights. Verify the header on a route that goes through the server (`curl -I <APP_URL>/api/app-status`) — CDN-served static HTML carries no CSP.
- The embed checker fetches a user-supplied URL through an SSRF guard (https only, host resolved first, private/loopback/link-local refused, every redirect hop re-checked).
- Uploads are identified by content; SVG is rejected. Images are served through `/api/files/:id`, never from Directus directly.
- Rate limits are in-memory per function instance — a first line of defence, not a global quota. Put Vercel Firewall or a shared store in front if abuse becomes real.
