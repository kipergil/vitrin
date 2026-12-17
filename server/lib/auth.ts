import { clerkClient, clerkMiddleware, getAuth } from '@clerk/express';
import type { Request, RequestHandler } from 'express';
import { upsertUserFromIdentity, type Identity } from '../services/users';
import type { Storage, UserRow } from '../storage';

/** The seam between Express and Clerk. Production uses clerkAuth(); tests supply their own. */
export interface AuthProvider {
  middleware: RequestHandler;
  /** The signed-in Clerk user id, or null. */
  userId(req: Request): string | null;
  /** Looks the member up at Clerk, for the just-in-time fallback. */
  identity(userId: string): Promise<Identity>;
}

export function clerkAuth(): AuthProvider {
  return {
    middleware: clerkMiddleware(),
    userId: (req) => getAuth(req).userId ?? null,
    identity: async (userId) => identityFromClerkUser(await clerkClient.users.getUser(userId)),
  };
}

interface ClerkUserLike {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  username?: string | null;
  primaryEmailAddressId?: string | null;
  emailAddresses?: { id: string; emailAddress: string }[];
}

export function identityFromClerkUser(u: ClerkUserLike): Identity {
  const email = u.emailAddresses?.find((e) => e.id === u.primaryEmailAddressId) ?? u.emailAddresses?.[0];
  const name = [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.username || null;
  return { externalId: u.id, email: email?.emailAddress ?? null, name };
}

const CACHE = Symbol('vitrin.currentUser');

/** The two helpers routes use. Nothing else touches the session. */
export function createAuthHelpers(storage: Storage, provider: AuthProvider) {
  /** Resolves the session to the stored member row, or null when signed out. */
  async function getCurrentUser(req: Request): Promise<UserRow | null> {
    const cache = req as unknown as Record<symbol, Promise<UserRow | null> | undefined>;
    cache[CACHE] ??= (async () => {
      const userId = provider.userId(req);
      if (!userId) return null;
      const existing = await storage.getUserByExternalId(userId);
      if (existing) return existing;
      // Fallback for the gap between sign-up and the webhook landing. Same upsert as the webhook.
      return upsertUserFromIdentity(storage, await provider.identity(userId));
    })();
    return cache[CACHE]!;
  }

  /** 401s anonymous requests. */
  const isAuthenticated: RequestHandler = (req, res, next) => {
    if (!provider.userId(req)) {
      res.status(401).json({ error: 'Sign in to continue', code: 'unauthenticated' });
      return;
    }
    next();
  };

  return { isAuthenticated, getCurrentUser };
}
