import type Stripe from 'stripe';
import type { Tier } from '../../shared/enums';
import type { Storage, UserRow } from '../storage';
import { AppError, badRequest } from './errors';

export interface BillingConfig {
  stripe: Stripe | null;
  pricePro: string | null;
  appUrl: string;
}

export const billingEnabled = (c: BillingConfig) => Boolean(c.stripe && c.pricePro);

function requireStripe(c: BillingConfig): Stripe {
  if (!c.stripe || !c.pricePro) throw new AppError(503, 'billing_disabled', 'Billing is not configured.');
  return c.stripe;
}

/** Stripe Checkout by redirect. No Stripe.js in the browser. */
export async function createCheckoutUrl(c: BillingConfig, user: UserRow): Promise<string> {
  const stripe = requireStripe(c);
  if (user.tier === 'pro') throw badRequest('You are already on Pro.');
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    line_items: [{ price: c.pricePro!, quantity: 1 }],
    client_reference_id: user.id,
    ...(user.stripe_customer_id ? { customer: user.stripe_customer_id } : user.email ? { customer_email: user.email } : {}),
    allow_promotion_codes: true,
    success_url: `${c.appUrl}/dashboard/billing?checkout=success`,
    cancel_url: `${c.appUrl}/dashboard/billing?checkout=cancelled`,
  });
  if (!session.url) throw new AppError(502, 'stripe_error', 'Stripe did not return a checkout URL.');
  return session.url;
}

export async function createPortalUrl(c: BillingConfig, user: UserRow): Promise<string> {
  const stripe = requireStripe(c);
  if (!user.stripe_customer_id) throw badRequest('There is no subscription to manage yet.');
  const session = await stripe.billingPortal.sessions.create({
    customer: user.stripe_customer_id,
    return_url: `${c.appUrl}/dashboard/billing`,
  });
  return session.url;
}

export function tierForSubscriptionStatus(status: string): Tier {
  // past_due keeps access while Stripe retries the card; everything else is free.
  return status === 'active' || status === 'trialing' || status === 'past_due' ? 'pro' : 'free';
}

const customerId = (c: string | { id: string } | null | undefined) => (typeof c === 'string' ? c : c?.id ?? null);

/**
 * The ONLY writer of a member's tier. Returns a short description of what it
 * did, for the webhook log.
 */
export async function applyStripeEvent(storage: Storage, event: Stripe.Event): Promise<string> {
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object;
      const userId = session.client_reference_id;
      const customer = customerId(session.customer);
      if (session.mode !== 'subscription' || !userId || !customer) return 'ignored: not a subscription checkout';
      const user = await storage.getUserById(userId);
      if (!user) return 'ignored: unknown member';
      const paid = session.payment_status === 'paid' || session.payment_status === 'no_payment_required';
      await storage.updateUserBilling(user.id, { stripe_customer_id: customer, ...(paid ? { tier: 'pro' as const } : {}) });
      return paid ? 'member upgraded to pro' : 'customer linked, awaiting payment';
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const sub = event.data.object;
      const customer = customerId(sub.customer);
      const user = customer ? await storage.getUserByStripeCustomer(customer) : null;
      if (!user) return 'ignored: no member for that customer';
      const tier = event.type === 'customer.subscription.deleted' ? 'free' : tierForSubscriptionStatus(sub.status);
      if (tier !== user.tier) await storage.updateUserBilling(user.id, { tier });
      return `member tier is ${tier}`;
    }
    default:
      return 'ignored';
  }
}
