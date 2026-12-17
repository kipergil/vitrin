import express, { type Router } from 'express';
import { Webhook } from 'svix';
import { identityFromClerkUser } from '../lib/auth';
import { upsertUserFromIdentity } from '../services/users';
import type { Storage } from '../storage';

/**
 * PRIMARY identity sync. Signature-verified against the raw body, so it is
 * mounted before the JSON parser.
 */
export function clerkWebhook(storage: Storage, signingSecret: string | undefined): Router {
  const router = express.Router();
  router.post('/', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
    if (!signingSecret) {
      res.status(503).json({ error: 'Clerk webhook is not configured' });
      return;
    }
    let event: { type: string; data: any };
    try {
      event = new Webhook(signingSecret).verify(req.body, {
        'svix-id': String(req.headers['svix-id'] ?? ''),
        'svix-timestamp': String(req.headers['svix-timestamp'] ?? ''),
        'svix-signature': String(req.headers['svix-signature'] ?? ''),
      }) as { type: string; data: any };
    } catch {
      res.status(400).json({ error: 'Invalid signature' });
      return;
    }
    try {
      if (event.type === 'user.created' || event.type === 'user.updated') {
        const d = event.data;
        await upsertUserFromIdentity(
          storage,
          identityFromClerkUser({
            id: d.id,
            firstName: d.first_name,
            lastName: d.last_name,
            username: d.username,
            primaryEmailAddressId: d.primary_email_address_id,
            emailAddresses: (d.email_addresses ?? []).map((e: any) => ({ id: e.id, emailAddress: e.email_address })),
          }),
        );
      } else if (event.type === 'user.deleted' && event.data?.id) {
        // Members are never deleted through the API; their page is taken offline instead.
        const user = await storage.getUserByExternalId(event.data.id);
        const profile = user ? await storage.getProfileByOwner(user.id) : null;
        if (profile) await storage.updateProfile(profile.id, { is_public: false });
      }
      res.json({ received: true });
    } catch (error) {
      console.error('[clerk webhook]', error);
      res.status(500).json({ error: 'Webhook handling failed' }); // Clerk retries
    }
  });
  return router;
}
