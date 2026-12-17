IDEA: Vitrin — a portfolio management app where each member gets one public page (/u/<username>) to show the apps, scripts, widgets and dashboards they have built, embed them live in an iframe (e.g. a Power BI dashboard), organise them with their own categories, and collect feedback from visitors, who can search, filter and sort the page.

Build this as a production web app. The architecture below is settled — do not propose alternatives, do not swap libraries, and do not ask me to confirm any of it. The product is specified below too; ask me only if something in PRODUCT contradicts itself. Decide everything else yourself and tell me the decisions in one short list at the end.

I will supply the secrets as environment variables: DIRECTUS_URL, DIRECTUS_ADMIN_TOKEN (CLI only), DIRECTUS_SERVICE_TOKEN, VITE_CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY, CLERK_WEBHOOK_SIGNING_SECRET, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_PRO. Google sign-in is a Clerk social connection — it needs no code and no key in this repo. The app must build, pass CI and serve its public pages with none of these set; features that need a missing key answer 503 or show "not configured", they do not crash.

=== PRODUCT (settled) ===
- Core record: a PROJECT. Fields: title, slug (generated from the title, unique per owner, stable after creation), summary (≤240), description (plain text, rendered with preserved line breaks — no HTML, no markdown), kind (app | website | dashboard | script | widget | library | other), status (draft | published), project URL, repo URL, embed URL + embed on/off + frame height, cover image, featured flag, feedback on/off, sort order, categories (many), screenshots (many, with caption), social links (many).
- PROFILE (one per member, created automatically on first sync): username (unique, 3–30, lowercase letters/digits/dashes, reserved words refused), display name, headline, bio, avatar, accent theme (ink | cobalt | forest | ember | plum), layout (grid | list), public on/off, social links.
- CATEGORY: member-defined name; assigned to projects; visitors filter by it.
- SOCIAL LINK: platform enum + URL; belongs to the profile or to one project. http(s) and mailto only.
- FEEDBACK: left by anonymous visitors on a published project that accepts it — message (required), optional 1–5 rating, optional name and email. Owner inbox with new / read / archived, delete. Honeypot field; rate-limited.
- EMBED: the member pastes an https URL OR a whole <iframe …> snippet (Power BI's embed dialog gives the latter); store only the extracted https URL. Render it in a sandboxed iframe (allow-scripts allow-same-origin allow-forms allow-popups; never allow-top-navigation), referrerpolicy no-referrer, with an "open in a new tab" link. Offer a "check it can be embedded" button that reads the target's X-Frame-Options / CSP frame-ancestors server-side.
- PUBLIC PAGES: /u/:username (header, social links, search box, category chips, sort: featured | newest | oldest | title) and /u/:username/:slug (title, links, live embed or cover, description, screenshot gallery with lightbox, feedback form). A private page and a draft project answer "not found" to everyone but their owner.
- TIERS:
    Free — 6 projects, 10 categories (every new member is seeded once with 7 defaults: Web App, Mobile App, API, Dashboard, UI/UX, AI Agent, AI Skill — ordinary categories they can rename or delete, never recreated), 3 screenshots per project, 1 live embed, 5 links per profile/project, 50 feedback per month, 20 uploads per day, default accent. Every public page (Free and Pro) ends with a short invitation for visitors to build their own page.
    Pro ($6/month) — 100 projects, 30 categories, 12 screenshots per project, embeds on every project, 12 links, 2,000 feedback per month, 200 uploads per day, accent themes.
  A downgrade deletes nothing: limits that affect what visitors see (embeds, accent) are re-applied on READ.

=== STACK (fixed) ===
- Backend data + admin UI: Directus 11, self-hosted, reached only through @directus/sdk.
- Accounts: Clerk Core 3 (@clerk/express on the server, @clerk/react in the browser). The browser package was RENAMED: @clerk/clerk-react is the old Core 2 name and Clerk refuses sign-ups from it ("This app uses an outdated version of Clerk"). Never write a Clerk version from memory: install with "npm install @clerk/react@latest @clerk/express@latest", confirm with "npm view <pkg> version", and read Clerk's current quickstart before writing the integration.
- Payments: Stripe Checkout + Billing Portal by redirect only. No Stripe.js in the browser.
- App: Vite + React 18 + TypeScript, wouter for routing, TanStack Query for all server state, shadcn/ui on Tailwind 3, lucide-react for icons, self-hosted fonts (no third-party font host in the CSP).
- API: one Express app (ESM) that also serves the SPA in dev.
- Tests: Vitest ≥ 3 with two projects (test.projects) — "server" on node, "client" on jsdom — plus Testing Library and supertest.
- Deploy: Vercel. Static SPA on the CDN; only the routes that need server-rendered HTML or an API go through a serverless Express function.

=== THE ONE RULE THAT SHAPES EVERYTHING ===
The browser never talks to Directus. Not once. Every read and write goes:
  browser -> Express route -> service -> storage layer -> Directus service token.
That includes FILES: images are uploaded to, and served from, Express (/api/files/:id with a fixed set of size variants), never from a Directus asset URL. The Directus service token is server-only and must never appear in client code, a VITE_* variable, or a response body. Authorization is decided in the Express layer, in front of Directus, never by Directus row rules alone.

=== DIRECTORY LAYOUT (fixed) ===
  shared/        types, Zod schemas, enums, pure logic, tier limits. Imported by BOTH server and client. No I/O, no framework imports.
  server/
    app.ts       builds the Express app from injected dependencies (storage, auth provider, stripe, config). No listen().
    index.ts     local dev server
    routes.ts    HTTP layer: auth check, validate with the shared Zod schema, call a service, map errors to status codes. No Directus calls.
    storage.ts   THE ONLY module that calls Directus. Typed per collection.
    services/    business rules that span records (quota checks, permission resolution, public visibility, sync)
    lib/         one file per external concern (directus client, schema guard, stripe, security, link fetching, auth)
    webhooks/    one file per provider, signature-verified, mounted before the JSON body parser
  client/src/
    pages/       one file per route
    components/  app components; components/ui/ is shadcn, left unedited
    lib/         query client, hooks, formatting; ONE module wraps Clerk so pages never import it directly
  directus/      a SEPARATE npm package: a CLI that applies the Directus schema, permissions and flows. Never imported by the server.
  api/index.ts   the serverless entrypoint; builds the app once per cold start
The build bundles the server (esbuild, npm packages external) into one ESM file that api/index.ts imports: a "type": "module" project with extensionless relative imports does not reliably resolve inside a Vercel function otherwise.

=== DIRECTUS AS CODE (non-negotiable) ===
The Directus admin panel is for looking, not for defining. Everything is committed:
- THE INSTANCE IS SHARED WITH MANY OTHER PROJECTS. Therefore: every collection is prefixed "vitrin_"; the appliers create and update only objects they own by name; nothing is ever deleted; and directus_users is NOT touched (it already carries other apps' unique username / clerk id columns).
- directus/src/schema/definitions.ts declares every collection and field through small field presets (textField, selectField, booleanField, m2o, fileField, dateCreatedField...). "schema:apply" is idempotent: it creates what is missing, updates what drifted, and NEVER drops a column or deletes data. A type mismatch is reported, never altered. Drift comparison must survive the database round trip (Directus appends its own casts to `special`; SQLite reports uuid as string and timestamp as dateTime).
- directus/src/permissions/definitions.ts declares the policy and role, both named "Vitrin Service" (never "Service"). Narrow CRUD: no admin access, no panel login, no schema/role/policy/user access, no member deletes; on directus_files only files the service account itself uploaded (uploaded_by = $CURRENT_USER). "permissions:apply" also creates the service account, with the token taken from DIRECTUS_SERVICE_TOKEN.
- directus/src/flows/definitions.ts declares any Directus flows (none are needed if every side effect lives in Express).
- Every applier accepts --dry-run: reads only, prints the plan.
- Backfills are separate, explicitly-run, idempotent scripts — never part of apply.
- Root package.json exposes "directus:schema:apply", "directus:permissions:apply", "directus:flows:apply" that delegate into that package.
- Every enum lives once, in shared/enums.ts, and is imported by the schema definitions, the server and the client. A select field's options are generated from that enum, so the database and the UI cannot disagree.

=== THE DIRECTUS BEHAVIOURS THAT WILL BITE (handle all five) ===
1. A read fails WHOLESALE if any single requested field is unknown to the schema. So: keep an OPTIONAL_FIELDS list of fields added since the last applied migration; route every Directus call through one guard that, on failure, probes which of those fields exist, drops the missing ones and retries once. The service token has no schema access, so the probe is a one-field, limit-1 read per optional field (400/403 = missing).
2. Never retry a CREATE. Directus may insert the row and only then reject the response projection, so a retry can duplicate the record. Settle the schema question BEFORE sending a create, not after it fails.
3. Cache the schema probe, but expire it (about 5 minutes).
4. A Directus filter PASSES when the field it names is absent from the payload. Declare validations only through a helper that adds an explicit not-null clause for every field it names and refuses to validate a field the schema does not mark required.
5. An omitted field and an explicit null are different. Build update payloads so an untouched field is absent, not nulled — on the server (one payload-shaping helper) AND in the client (forms send only the fields that changed).
Expose this in a health route (GET /api/app-status): "healthy", "degraded" with the list of fields pending a migration, or "down" (503) when Directus is unreachable. Write a test that stands up a fake Directus holding the OLD schema and proves the app still serves.

=== IDENTITY (Clerk) ===
- vitrin_users carries: external_user_id (unique, the Clerk id), email, name, tier enum, is_admin boolean, stripe_customer_id. Directus panel accounts stay separate from app users.
- A signature-verified Clerk webhook (svix) is the PRIMARY sync path. A just-in-time upsert on first authenticated request is the FALLBACK. Both call the SAME upsert function, which also creates the member's profile with a unique username. A unique-constraint race between the two paths is resolved by re-reading, not by retrying the create.
- user.deleted takes the page offline; it deletes nothing.
- Two helpers only: isAuthenticated (401s anonymous) and getCurrentUser (resolves the session to the stored row, or null). Routes use nothing else.

=== TIERS ===
- shared/limits.ts holds the enforcement numbers per tier as one typed record.
- shared/pricing.ts holds the marketing copy. Keep the two files separate and write a test that cross-checks them.
- Enforce in a service, never in a component. The UI reads the same limits to decide what to show as locked.
- A Stripe webhook is the only writer of a user's tier. The identity upsert never writes it.
- Stripe delivers events out of order and retries failures for days, so never set the tier from an event's payload. On every subscription or checkout event, list the customer's subscriptions from Stripe and derive the tier from what is current. Test a stale "updated: active" arriving after "deleted".
- When inserting user text with String.replace, pass a replacer function, never a string: `$&`, `$'` and `` $` `` in the text are replacement patterns.

=== SECURITY (apply all) ===
- helmet with an explicit CSP. script-src/connect-src include the Clerk frontend host (derived from the publishable key) and Cloudflare Turnstile; frame-src is "https:" because members embed their own sites. Verify the header on a route that actually goes through the server, because CDN-served static HTML carries no CSP.
- No inline scripts anywhere (theme initialisation runs from the module entry).
- Any server-side fetch of a user-supplied URL goes through an SSRF guard: https only, resolve the host first, refuse private, loopback and link-local addresses, and re-check every redirect hop.
- Every stored URL is validated to http(s) (or mailto for links): a javascript: URL in an href is script execution.
- Reject SVG uploads (stored XSS). Validate every upload's type by content, not by filename. Keep uploads under Vercel's 4.5 MB body limit. Record who uploaded each file and refuse a cover/avatar id the member did not upload.
- A record another member owns answers 404, never 403.
- Rate-limit session resolution, anything that calls a paid API, anything that fetches a URL, uploads, and the public feedback endpoint.
- Secrets live only in environment variables, with a committed .env.example listing every NAME and no values. Browser-safe values are the only ones prefixed VITE_.

=== INTERFACE ===
- Tailwind theme tokens MUST hold bare HSL channels ("221 83% 53%") with the config composing "hsl(var(--primary) / <alpha-value>)". Verify one opacity class (bg-primary/10) appears in the built CSS before trusting it.
- Define every colour on :root, redefine the set under a dark block, and never give a component a literal colour. Member accent themes only re-point --primary/--ring via a data attribute.
- Progressive disclosure: a creation form shows the few fields a first-time user needs; everything else sits in labelled collapsed sections built from ONE shared component.
- Loading states are skeletons shaped like the content that is coming, not centred spinners.
- One named z-index scale in CSS. No z-[9999].
- One easing curve and a minimum ~200ms duration as the base transition, with a prefers-reduced-motion block that disables it.
- Every interactive element has a visible focus ring and a pressed state.
- Use min-h-dvh, never h-screen. Tabular numerals wherever digits line up.
- Do not pass arbitrary bg-[…] position/size classes through tailwind-merge next to a bg colour class: it treats them as colours and drops the real one.

=== TESTS ===
- Test the RULES, not the plumbing: quota enforcement, permission resolution, public visibility, the schema guard, payload shaping, identity sync, the tier writer, anything parsing user text (embed snippets, slugs, usernames), the SSRF guard, upload sniffing.
- Never assert on mock behaviour, and never add a method to production code only so a test can call it. Dependency injection of the auth provider and of fetch is the seam.
- For each rule that carries real risk, delete the rule and confirm a test fails. List the rules you did this for.
- Mirror a real Directus in the fake: implement it as a fetch handler behind the REAL @directus/sdk client; reject unknown fields; insert on create BEFORE validating the projection; copy arrays and payloads it records. Note the SDK sends aggregates as aggregate={"count":"*"}.
- Keep a smoke script (not part of CI) that runs the real API against a real Directus: upload, image variants, counts, cascade deletes.
- "npm run ci" = typecheck, then the full suite, then the build, then the bundle secret check.

=== DEPLOY ===
- vercel.json: build the SPA, serve dist/public statically, and rewrite ONLY /api/* and the share routes /u/* into the function. Everything else falls through to index.html. The function includes dist/public/index.html so share routes can inject <title> and Open Graph tags (HTML-escaped).
- A schema migration is a SEPARATE step from a deploy, which means a deploy can outrun it. Ship the tolerance from the Directus section AND add a manual-dispatch GitHub Action that runs the appliers from repository secrets (with a dry-run input).
- Deploy order, documented in the README: merge, deploy, apply the schema, confirm the health route reads healthy.

=== DEFINITION OF DONE ===
0. On the deployed URL, /sign-up loaded in a real browser shows the Clerk form with no "outdated version" notice, and a sign-up actually completes. The sign-in form rendering is NOT proof: Clerk blocks old SDKs at sign-up only.
1. "npm run ci" passes.
2. "directus:schema:apply" and "directus:permissions:apply" run twice in a row on a FRESH Directus 11 are no-ops the second time. Use a local throwaway instance for this; against the shared instance run --dry-run only and show me the plan before applying.
3. A signed-out visitor, a free account and a paid account each see the right thing on every route.
4. The health route reports healthy.
5. The Directus service token appears nowhere in the built client bundle — grep the build output for its name and its value and say so.
6. The production server bundle starts and answers /api/app-status with the CSP header present.
7. README documents: every environment variable, the first-run order (apply schema, apply permissions, start), and the deploy order.
8. You have looked at every page in a browser, light and dark, desktop and phone width.

Start by writing out the collections and their fields and the tier table. Then build it.
