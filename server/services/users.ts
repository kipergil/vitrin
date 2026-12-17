import { isReservedUsername, slugify } from '../../shared/logic';
import { isUniqueViolation, type ProfileRow, type Storage, type UserRow } from '../storage';

export interface Identity {
  externalId: string;
  email: string | null;
  name: string | null;
}

/**
 * THE upsert. The Clerk webhook (primary path) and the just-in-time fallback
 * on a member's first authenticated request both call this and nothing else,
 * so the two sync paths cannot drift.
 *
 * It never writes `tier`: a new row takes the database default ("free") and
 * only the Stripe webhook changes it afterwards.
 */
export async function upsertUserFromIdentity(storage: Storage, identity: Identity): Promise<UserRow> {
  let user = await storage.getUserByExternalId(identity.externalId);
  if (!user) {
    try {
      user = await storage.createUser({ external_user_id: identity.externalId, email: identity.email, name: identity.name });
    } catch (error) {
      // The other sync path won the race. Not a retry of the create: read what it wrote.
      if (!isUniqueViolation(error)) throw error;
      user = await storage.getUserByExternalId(identity.externalId);
      if (!user) throw error;
    }
  } else {
    const patch: Partial<Pick<UserRow, 'email' | 'name'>> = {};
    if (identity.email && identity.email !== user.email) patch.email = identity.email;
    if (identity.name && identity.name !== user.name) patch.name = identity.name;
    if (Object.keys(patch).length) user = await storage.updateUser(user.id, patch);
  }
  await ensureProfile(storage, user);
  return user;
}

function usernameSeed(user: UserRow): string {
  const fromName = slugify(user.name ?? '', 24);
  const fromEmail = slugify((user.email ?? '').split('@')[0] ?? '', 24);
  const seed = fromName.length >= 3 ? fromName : fromEmail.length >= 3 ? fromEmail : 'member';
  return isReservedUsername(seed) ? `${seed}-1` : seed;
}

export async function ensureProfile(storage: Storage, user: UserRow): Promise<ProfileRow> {
  const existing = await storage.getProfileByOwner(user.id);
  if (existing) return existing;
  const seed = usernameSeed(user);
  for (let attempt = 0; attempt < 8; attempt++) {
    const username = attempt === 0 ? seed : `${seed}-${Math.random().toString(36).slice(2, 6)}`;
    if (await storage.getProfileByUsername(username)) continue;
    try {
      return await storage.createProfile({
        owner: user.id,
        username,
        display_name: user.name?.trim() || username,
        is_public: true,
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const raced = await storage.getProfileByOwner(user.id);
      if (raced) return raced; // the other sync path created it
      // otherwise the username was taken in between: next candidate
    }
  }
  throw new Error('Could not allocate a username');
}
