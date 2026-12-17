import Stripe from 'stripe';

/**
 * A Stripe client for webhook tests: signing and signature checks are the
 * real library, subscriptions.list answers from an in-memory table of
 * customer -> subscription statuses. Like the real API it filters by customer
 * and returns cancelled subscriptions too when status is 'all'.
 */
export function fakeStripe() {
  const real = new Stripe('sk_test_not_a_real_key');
  const subscriptions = new Map<string, string[]>();
  const listCalls: Array<{ customer?: string; status?: string }> = [];
  let failLookups = false;
  const stripe = {
    webhooks: real.webhooks,
    subscriptions: {
      list: async (params: { customer?: string; status?: string }) => {
        listCalls.push({ ...params });
        if (failLookups) throw new Error('Stripe API unavailable');
        const statuses = (subscriptions.get(params.customer ?? '') ?? []).filter((s) => params.status === 'all' || s !== 'canceled');
        return { object: 'list', has_more: false, data: statuses.map((status, i) => ({ id: `sub_${i}`, object: 'subscription', customer: params.customer, status })) };
      },
    },
  } as unknown as Stripe;
  return {
    stripe,
    /** Sets the customer's subscriptions as Stripe currently holds them. */
    setSubscriptions: (customer: string, ...statuses: string[]) => subscriptions.set(customer, statuses),
    listCalls,
    failLookups: (on: boolean) => { failLookups = on; },
  };
}
