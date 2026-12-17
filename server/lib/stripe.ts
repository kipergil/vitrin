import Stripe from 'stripe';

export function createStripe(secretKey: string | undefined): Stripe | null {
  return secretKey ? new Stripe(secretKey) : null;
}
