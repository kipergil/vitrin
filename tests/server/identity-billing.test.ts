import request from 'supertest';
import Stripe from 'stripe';
import { Webhook } from 'svix';
import { applyStripeEvent, tierForSubscriptionStatus } from '../../server/services/billing';
import { DEFAULT_CATEGORY_NAMES } from '../../shared/defaults';
import { LIMITS } from '../../shared/limits';
import { fakeStripe } from './fake-stripe';
import { createHarness, seedMember } from './harness';

const CLERK_SECRET = 'whsec_' + Buffer.from('vitrin-test-signing-secret-0001').toString('base64');
const STRIPE_SECRET = 'whsec_stripe_test_secret';

function clerkEvent(type: string, data: object) {
  const payload = JSON.stringify({ type, data });
  const id = 'msg_' + Math.random().toString(36).slice(2);
  const timestamp = new Date();
  const signature = new Webhook(CLERK_SECRET).sign(id, timestamp, payload);
  return { payload, headers: { 'svix-id': id, 'svix-timestamp': String(Math.floor(timestamp.getTime() / 1000)), 'svix-signature': signature, 'content-type': 'application/json' } };
}

const clerkUser = { id: 'user_new', first_name: 'Ada', last_name: 'Lovelace', primary_email_address_id: 'e1', email_addresses: [{ id: 'e1', email_address: 'ada@example.com' }] };

describe('identity sync', () => {
  it('the Clerk webhook creates the member and their page', async () => {
    const h = createHarness({ config: { clerkWebhookSecret: CLERK_SECRET } });
    const e = clerkEvent('user.created', clerkUser);
    const res = await request(h.app).post('/api/webhooks/clerk').set(e.headers).send(e.payload);
    expect(res.status).toBe(200);
    expect(h.fake.table('vitrin_users')).toMatchObject([{ external_user_id: 'user_new', email: 'ada@example.com', name: 'Ada Lovelace', tier: 'free' }]);
    expect(h.fake.table('vitrin_profiles')).toMatchObject([{ username: 'ada-lovelace', display_name: 'Ada Lovelace' }]);
  });

  it('a new member starts with the default categories, once, whichever sync path runs', async () => {
    const h = createHarness({ config: { clerkWebhookSecret: CLERK_SECRET } });
    const e = clerkEvent('user.created', clerkUser);
    await request(h.app).post('/api/webhooks/clerk').set(e.headers).send(e.payload);
    const first = await request(h.app).get('/api/categories').set('x-test-user', 'user_new');
    expect(first.body.map((c: { name: string }) => c.name)).toEqual([...DEFAULT_CATEGORY_NAMES]);
    expect(first.body.map((c: { slug: string }) => c.slug)).toEqual(['web-app', 'mobile-app', 'api', 'dashboard', 'ui-ux', 'ai-agent', 'ai-skill']);

    // A deleted default stays deleted: later sign-ins and webhook updates do not reseed.
    await request(h.app).delete(`/api/categories/${first.body[0].id}`).set('x-test-user', 'user_new');
    const again = clerkEvent('user.updated', clerkUser);
    await request(h.app).post('/api/webhooks/clerk').set(again.headers).send(again.payload);
    const after = await request(h.app).get('/api/categories').set('x-test-user', 'user_new');
    expect(after.body).toHaveLength(DEFAULT_CATEGORY_NAMES.length - 1);
  });

  it('the free plan leaves room for own categories beside the defaults', () => {
    expect(LIMITS.free.maxCategories).toBeGreaterThan(DEFAULT_CATEGORY_NAMES.length);
  });

  it('rejects a forged or tampered webhook and writes nothing', async () => {
    const h = createHarness({ config: { clerkWebhookSecret: CLERK_SECRET } });
    const e = clerkEvent('user.created', clerkUser);
    const tampered = await request(h.app).post('/api/webhooks/clerk').set(e.headers).send(e.payload.replace('user_new', 'user_evil'));
    expect(tampered.status).toBe(400);
    const unsigned = await request(h.app).post('/api/webhooks/clerk').set('content-type', 'application/json').send(e.payload);
    expect(unsigned.status).toBe(400);
    expect(h.fake.table('vitrin_users')).toHaveLength(0);
  });

  it('the just-in-time fallback writes the same rows the webhook would, and both together make one member', async () => {
    const h = createHarness({ config: { clerkWebhookSecret: CLERK_SECRET } });
    const me = await request(h.app).get('/api/me').set('x-test-user', 'user_new');
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ tier: 'free', profile: { username: 'user-new' } });
    const e = clerkEvent('user.updated', clerkUser);
    await request(h.app).post('/api/webhooks/clerk').set(e.headers).send(e.payload);
    await request(h.app).get('/api/me').set('x-test-user', 'user_new');
    expect(h.fake.table('vitrin_users')).toHaveLength(1);
    expect(h.fake.table('vitrin_profiles')).toHaveLength(1);
    expect(h.fake.table('vitrin_users')[0]).toMatchObject({ email: 'ada@example.com', name: 'Ada Lovelace' });
    expect(h.fake.callsTo('vitrin_users', 'POST')).toHaveLength(1);
  });

  it('two members with the same name get different usernames', async () => {
    const h = createHarness({ config: { clerkWebhookSecret: CLERK_SECRET } });
    for (const id of ['user_1', 'user_2']) {
      const e = clerkEvent('user.created', { ...clerkUser, id });
      await request(h.app).post('/api/webhooks/clerk').set(e.headers).send(e.payload);
    }
    const names = h.fake.table('vitrin_profiles').map((p) => p.username);
    expect(new Set(names).size).toBe(2);
    expect(names[0]).toBe('ada-lovelace');
  });
});

describe('tier is written only by the Stripe webhook', () => {
  const stripe = new Stripe('sk_test_not_a_real_key');
  const send = (h: ReturnType<typeof createHarness>, event: object) => {
    const payload = JSON.stringify(event);
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret: STRIPE_SECRET });
    return request(h.app).post('/api/webhooks/stripe').set('stripe-signature', header).set('content-type', 'application/json').send(payload);
  };

  it('checkout → pro, cancellation → free', async () => {
    const fake = fakeStripe();
    fake.setSubscriptions('cus_1', 'active');
    const h = createHarness({ stripe: fake.stripe, config: { stripeWebhookSecret: STRIPE_SECRET, stripePricePro: 'price_pro' } });
    const user = seedMember(h.fake, 'user_payer');
    const up = await send(h, { id: 'evt_1', type: 'checkout.session.completed', data: { object: { mode: 'subscription', client_reference_id: user.id, customer: 'cus_1', payment_status: 'paid' } } });
    expect(up.status).toBe(200);
    expect(h.fake.table('vitrin_users')[0]).toMatchObject({ tier: 'pro', stripe_customer_id: 'cus_1' });
    expect((await request(h.app).get('/api/me').set('x-test-user', 'user_payer')).body.limits.maxProjects).toBe(100);

    fake.setSubscriptions('cus_1', 'canceled');
    await send(h, { id: 'evt_2', type: 'customer.subscription.deleted', data: { object: { customer: 'cus_1', status: 'canceled' } } });
    expect(h.fake.table('vitrin_users')[0].tier).toBe('free');
  });

  it('an unsigned event changes nothing', async () => {
    const h = createHarness({ stripe, config: { stripeWebhookSecret: STRIPE_SECRET } });
    const user = seedMember(h.fake, 'user_payer');
    const res = await request(h.app)
      .post('/api/webhooks/stripe')
      .set('stripe-signature', 't=1,v1=deadbeef')
      .set('content-type', 'application/json')
      .send(JSON.stringify({ type: 'checkout.session.completed', data: { object: { mode: 'subscription', client_reference_id: user.id, customer: 'cus_x', payment_status: 'paid' } } }));
    expect(res.status).toBe(400);
    expect(h.fake.table('vitrin_users')[0].tier).toBe('free');
  });

  it('no member-facing route can set a tier', async () => {
    const h = createHarness();
    seedMember(h.fake, 'user_a');
    const res = await request(h.app).patch('/api/me/profile').set('x-test-user', 'user_a').send({ tier: 'pro' });
    expect(res.status).toBe(400);
    expect(h.fake.table('vitrin_users')[0].tier).toBe('free');
  });

  it('maps subscription states: unpaid and canceled lose pro, past_due keeps it during retries', async () => {
    expect(['active', 'trialing', 'past_due', 'unpaid', 'canceled', 'incomplete'].map(tierForSubscriptionStatus)).toEqual(['pro', 'pro', 'pro', 'free', 'free', 'free']);
    const h = createHarness();
    const user = seedMember(h.fake, 'user_payer', 'pro');
    h.fake.table('vitrin_users')[0].stripe_customer_id = 'cus_9';
    const fake = fakeStripe();
    fake.setSubscriptions('cus_9', 'unpaid');
    await applyStripeEvent(h.storage, { type: 'customer.subscription.updated', data: { object: { customer: 'cus_9', status: 'unpaid' } } } as any, fake.stripe);
    expect(h.fake.table('vitrin_users').find((u) => u.id === user.id)!.tier).toBe('free');
  });

  it('billing routes answer 503 when Stripe is not configured', async () => {
    const h = createHarness();
    seedMember(h.fake, 'user_a');
    const res = await request(h.app).post('/api/billing/checkout').set('x-test-user', 'user_a');
    expect(res.status).toBe(503);
  });
});
