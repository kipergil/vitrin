import type { Express } from 'express';
import type Stripe from 'stripe';
import { buildApp, type AppConfig } from '../../server/app';
import type { AuthProvider } from '../../server/lib/auth';
import { createDirectusClient } from '../../server/lib/directus';
import { Storage, type UserRow } from '../../server/storage';
import type { Tier } from '../../shared/enums';
import { vitrinSchema, type FakeDirectus } from './fake-directus';

/** Stands in for Clerk: the session is whatever the x-test-user header says. */
export function headerAuth(): AuthProvider {
  return {
    middleware: (_req, _res, next) => next(),
    userId: (req) => (req.headers['x-test-user'] as string | undefined) ?? null,
    identity: async (userId) => ({ externalId: userId, email: `${userId}@example.com`, name: userId.replace(/_/g, ' ') }),
  };
}

export interface Harness {
  fake: FakeDirectus;
  storage: Storage;
  app: Express;
}

export function createHarness(opts: { fake?: FakeDirectus; stripe?: Stripe; config?: Partial<AppConfig> } = {}): Harness {
  const fake = opts.fake ?? vitrinSchema();
  const storage = new Storage(createDirectusClient({ url: 'http://directus.test', token: 'service-token', fetch: fake.fetch }));
  const app = buildApp({
    storage,
    auth: headerAuth(),
    stripe: opts.stripe ?? null,
    config: { appUrl: 'https://vitrin.test', isDev: false, rateLimits: false, ...opts.config },
    indexHtml: async () => '<!doctype html><html><head><title>Vitrin</title></head><body><div id="root"></div></body></html>',
  });
  return { fake, storage, app };
}

/** Puts a member (and their page) straight into the fake, at a given tier. */
export function seedMember(fake: FakeDirectus, externalId: string, tier: Tier = 'free', username = externalId.replace(/_/g, '-')): UserRow {
  const user = { id: crypto.randomUUID(), external_user_id: externalId, email: `${externalId}@example.com`, name: externalId, tier, is_admin: false, stripe_customer_id: null };
  fake.table('vitrin_users').push(user);
  fake.table('vitrin_profiles').push({
    id: crypto.randomUUID(), owner: user.id, username, display_name: externalId, headline: null, bio: null, avatar: null,
    accent: 'ink', layout: 'grid', is_public: true,
  });
  return user as UserRow;
}
