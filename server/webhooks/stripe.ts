import express, { type Router } from 'express';
import type Stripe from 'stripe';
import { applyStripeEvent } from '../services/billing';
import type { Storage } from '../storage';

/** The only path that changes a member's tier. Signature-verified against the raw body. */
export function stripeWebhook(storage: Storage, stripe: Stripe | null, signingSecret: string | undefined): Router {
  const router = express.Router();
  router.post('/', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
    if (!stripe || !signingSecret) {
      res.status(503).json({ error: 'Stripe webhook is not configured' });
      return;
    }
    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(req.body, String(req.headers['stripe-signature'] ?? ''), signingSecret);
    } catch {
      res.status(400).json({ error: 'Invalid signature' });
      return;
    }
    try {
      const outcome = await applyStripeEvent(storage, event, stripe);
      res.json({ received: true, outcome });
    } catch (error) {
      console.error('[stripe webhook]', error);
      res.status(500).json({ error: 'Webhook handling failed' }); // Stripe retries
    }
  });
  return router;
}
