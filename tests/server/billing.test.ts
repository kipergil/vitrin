import request from 'supertest';
import Stripe from 'stripe';
import { fakeStripe } from './fake-stripe';
import { createHarness, seedMember } from './harness';

const SECRET = 'whsec_billing_test_secret';
const PRICE = 'price_pro_test';
const stripeForWebhooks = new Stripe('sk_test_not_a_real_key');

type Harness = ReturnType<typeof createHarness>;

/** A harness whose Stripe client signs for real and answers subscription lookups from `h.stripe`. */
function webhookHarness() {
  const stripe = fakeStripe();
  return Object.assign(createHarness({ stripe: stripe.stripe, config: { stripeWebhookSecret: SECRET, stripePricePro: PRICE } }), { stripe });
}

/** Posts a correctly signed Stripe event to the webhook endpoint. */
function send(h: Harness, type: string, object: Record<string, unknown>) {
  const payload = JSON.stringify({ id: 'evt_' + Math.random().toString(36).slice(2), object: 'event', type, data: { object } });
  const header = stripeForWebhooks.webhooks.generateTestHeaderString({ payload, secret: SECRET });
  return request(h.app).post('/api/webhooks/stripe').set('stripe-signature', header).set('content-type', 'application/json').send(payload);
}

const checkout = (over: Record<string, unknown>) => ({ object: 'checkout.session', mode: 'subscription', payment_status: 'paid', ...over });
const subscription = (customer: string, status: string) => ({ object: 'subscription', customer, status });

function linkCustomer(h: Harness, id: string, customer: string) {
  h.fake.table('vitrin_users').find((u) => u.id === id)!.stripe_customer_id = customer;
}
const userRow = (h: Harness, id: string) => h.fake.table('vitrin_users').find((u) => u.id === id)!;

describe('checkout.session.completed', () => {
  it.each(['paid', 'no_payment_required'])('upgrades to pro when payment_status is %s', async (payment_status) => {
    const h = webhookHarness();
    h.stripe.setSubscriptions('cus_1', 'active');
    const user = seedMember(h.fake, 'user_a');
    const res = await send(h, 'checkout.session.completed', checkout({ client_reference_id: user.id, customer: 'cus_1', payment_status }));
    expect(res.status).toBe(200);
    expect(userRow(h, user.id)).toMatchObject({ tier: 'pro', stripe_customer_id: 'cus_1' });
  });

  it('an unpaid checkout links the customer but leaves the member on free', async () => {
    const h = webhookHarness();
    h.stripe.setSubscriptions('cus_1', 'incomplete');
    const user = seedMember(h.fake, 'user_a');
    const res = await send(h, 'checkout.session.completed', checkout({ client_reference_id: user.id, customer: 'cus_1', payment_status: 'unpaid' }));
    expect(res.status).toBe(200);
    expect(userRow(h, user.id)).toMatchObject({ tier: 'free', stripe_customer_id: 'cus_1' });
  });

  it.each([
    ['a non-subscription (payment mode) checkout', { mode: 'payment', client_reference_id: 'USER', customer: 'cus_1' }],
    ['a checkout without client_reference_id', { customer: 'cus_1', client_reference_id: null }],
    ['a checkout without a customer', { client_reference_id: 'USER', customer: null }],
  ])('ignores %s: acknowledged, nothing written', async (_name, over) => {
    const h = webhookHarness();
    const user = seedMember(h.fake, 'user_a');
    const body = JSON.parse(JSON.stringify(over).replace('USER', user.id));
    const res = await send(h, 'checkout.session.completed', checkout(body));
    expect(res.status).toBe(200);
    expect(userRow(h, user.id)).toMatchObject({ tier: 'free', stripe_customer_id: null });
    expect(h.fake.callsTo('vitrin_users', 'PATCH')).toHaveLength(0);
  });

  it('a late retry of a paid checkout, after the subscription was cancelled, links the customer but does not grant pro', async () => {
    const h = webhookHarness();
    h.stripe.setSubscriptions('cus_1', 'canceled');
    const user = seedMember(h.fake, 'user_a');
    const res = await send(h, 'checkout.session.completed', checkout({ client_reference_id: user.id, customer: 'cus_1' }));
    expect(res.status).toBe(200);
    expect(userRow(h, user.id)).toMatchObject({ tier: 'free', stripe_customer_id: 'cus_1' });
  });

  it('a checkout for an unknown member is acknowledged (2xx, so Stripe does not retry) and changes nothing', async () => {
    const h = webhookHarness();
    const user = seedMember(h.fake, 'user_a');
    const res = await send(h, 'checkout.session.completed', checkout({ client_reference_id: crypto.randomUUID(), customer: 'cus_ghost' }));
    expect(res.status).toBe(200);
    expect(userRow(h, user.id)).toMatchObject({ tier: 'free', stripe_customer_id: null });
    expect(h.fake.callsTo('vitrin_users', 'PATCH')).toHaveLength(0);
  });
});

describe('customer.subscription.* events', () => {
  it('an event for an unknown customer is acknowledged (2xx) and changes nothing', async () => {
    const h = webhookHarness();
    const user = seedMember(h.fake, 'user_a', 'pro');
    linkCustomer(h, user.id, 'cus_1');
    const res = await send(h, 'customer.subscription.deleted', subscription('cus_stranger', 'canceled'));
    expect(res.status).toBe(200);
    expect(userRow(h, user.id).tier).toBe('pro');
    expect(h.fake.callsTo('vitrin_users', 'PATCH')).toHaveLength(0);
  });

  it('the tier follows Stripe\'s current state, not the status in the payload', async () => {
    const h = webhookHarness();
    const user = seedMember(h.fake, 'user_a', 'pro');
    linkCustomer(h, user.id, 'cus_1');
    h.stripe.setSubscriptions('cus_1', 'canceled');
    const res = await send(h, 'customer.subscription.deleted', subscription('cus_1', 'active'));
    expect(res.status).toBe(200);
    expect(userRow(h, user.id).tier).toBe('free');
    expect(h.stripe.listCalls).toEqual([{ customer: 'cus_1', status: 'all', limit: 20 }]);
  });

  it('a stale subscription.updated(active) arriving after subscription.deleted does not re-grant pro', async () => {
    const h = webhookHarness();
    const user = seedMember(h.fake, 'user_a', 'pro');
    linkCustomer(h, user.id, 'cus_1');
    h.stripe.setSubscriptions('cus_1', 'canceled');
    await send(h, 'customer.subscription.deleted', subscription('cus_1', 'canceled'));
    expect(userRow(h, user.id).tier).toBe('free');
    // Stripe retries an earlier "updated" event that had failed the first time.
    const res = await send(h, 'customer.subscription.updated', subscription('cus_1', 'active'));
    expect(res.status).toBe(200);
    expect(userRow(h, user.id).tier).toBe('free');
  });

  it('cancelling an old subscription keeps pro while a newer one is active', async () => {
    const h = webhookHarness();
    const user = seedMember(h.fake, 'user_a', 'pro');
    linkCustomer(h, user.id, 'cus_1');
    h.stripe.setSubscriptions('cus_1', 'canceled', 'active');
    await send(h, 'customer.subscription.deleted', subscription('cus_1', 'canceled'));
    expect(userRow(h, user.id).tier).toBe('pro');
  });

  it('writes nothing when the tier is already what the event implies', async () => {
    const h = webhookHarness();
    const pro = seedMember(h.fake, 'user_pro', 'pro');
    const free = seedMember(h.fake, 'user_free', 'free');
    linkCustomer(h, pro.id, 'cus_pro');
    linkCustomer(h, free.id, 'cus_free');
    h.stripe.setSubscriptions('cus_pro', 'active');
    h.stripe.setSubscriptions('cus_free', 'canceled');
    await send(h, 'customer.subscription.updated', subscription('cus_pro', 'active'));
    await send(h, 'customer.subscription.deleted', subscription('cus_free', 'canceled'));
    expect(h.fake.callsTo('vitrin_users', 'PATCH')).toHaveLength(0);
    expect(userRow(h, pro.id).tier).toBe('pro');
    expect(userRow(h, free.id).tier).toBe('free');
  });

  it('does write when the tier actually changes', async () => {
    const h = webhookHarness();
    const user = seedMember(h.fake, 'user_a');
    linkCustomer(h, user.id, 'cus_1');
    h.stripe.setSubscriptions('cus_1', 'trialing');
    await send(h, 'customer.subscription.created', subscription('cus_1', 'trialing'));
    expect(userRow(h, user.id).tier).toBe('pro');
    expect(h.fake.callsTo('vitrin_users', 'PATCH')).toHaveLength(1);
  });
});

describe('webhook failure handling', () => {
  it('answers 500 when the handler fails, so Stripe retries', async () => {
    const h = webhookHarness();
    const user = seedMember(h.fake, 'user_a');
    h.fake.offline = true; // signature still verifies; the storage lookup then throws
    const res = await send(h, 'checkout.session.completed', checkout({ client_reference_id: user.id, customer: 'cus_1' }));
    expect(res.status).toBe(500);
    h.fake.offline = false;
    expect(userRow(h, user.id).tier).toBe('free');
  });

  it('answers 500 and writes nothing when Stripe cannot be asked, so the event is retried', async () => {
    const h = webhookHarness();
    const user = seedMember(h.fake, 'user_a', 'pro');
    linkCustomer(h, user.id, 'cus_1');
    h.stripe.failLookups(true);
    const res = await send(h, 'customer.subscription.deleted', subscription('cus_1', 'canceled'));
    expect(res.status).toBe(500);
    expect(userRow(h, user.id).tier).toBe('pro');
    expect(h.fake.callsTo('vitrin_users', 'PATCH')).toHaveLength(0);
  });
});

describe('checkout and portal routes', () => {
  function stripeFake() {
    const checkoutCalls: any[] = [];
    const portalCalls: any[] = [];
    const stripe = {
      checkout: { sessions: { create: async (p: any) => (checkoutCalls.push(p), { url: 'https://checkout.stripe.test/s_1' }) } },
      billingPortal: { sessions: { create: async (p: any) => (portalCalls.push(p), { url: 'https://portal.stripe.test/p_1' }) } },
    } as unknown as Stripe;
    return { stripe, checkoutCalls, portalCalls };
  }
  const setup = () => {
    const s = stripeFake();
    const h = createHarness({ stripe: s.stripe, config: { stripePricePro: PRICE } });
    return { ...s, h };
  };

  it('checkout asks Stripe for a subscription on the configured price, tagged with the member id', async () => {
    const { h, checkoutCalls } = setup();
    const user = seedMember(h.fake, 'user_a');
    const res = await request(h.app).post('/api/billing/checkout').set('x-test-user', 'user_a');
    expect(res.status).toBe(200);
    expect(res.body.url).toBe('https://checkout.stripe.test/s_1');
    expect(checkoutCalls).toHaveLength(1);
    expect(checkoutCalls[0]).toMatchObject({
      mode: 'subscription',
      client_reference_id: user.id,
      line_items: [{ price: PRICE, quantity: 1 }],
    });
  });

  it('checkout is refused for a member already on pro, and Stripe is not asked', async () => {
    const { h, checkoutCalls } = setup();
    seedMember(h.fake, 'user_a', 'pro');
    const res = await request(h.app).post('/api/billing/checkout').set('x-test-user', 'user_a');
    expect(res.status).toBe(400);
    expect(checkoutCalls).toHaveLength(0);
  });

  it('the portal is refused when the member has no Stripe customer yet', async () => {
    const { h, portalCalls } = setup();
    seedMember(h.fake, 'user_a');
    const res = await request(h.app).post('/api/billing/portal').set('x-test-user', 'user_a');
    expect(res.status).toBe(400);
    expect(portalCalls).toHaveLength(0);
  });

  it('the portal opens for the member\'s own Stripe customer', async () => {
    const { h, portalCalls } = setup();
    const user = seedMember(h.fake, 'user_a', 'pro');
    linkCustomer(h, user.id, 'cus_1');
    const res = await request(h.app).post('/api/billing/portal').set('x-test-user', 'user_a');
    expect(res.status).toBe(200);
    expect(res.body.url).toBe('https://portal.stripe.test/p_1');
    expect(portalCalls[0]).toMatchObject({ customer: 'cus_1' });
  });
});
