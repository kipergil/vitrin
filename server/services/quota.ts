import { limitsFor, MAX_UPLOAD_BYTES } from '../../shared/limits';
import { startOfUtcDay, startOfUtcMonth } from '../../shared/logic';
import type { Usage } from '../../shared/types';
import type { Storage, UserRow } from '../storage';
import { badRequest, quotaExceeded } from './errors';

/** Tier enforcement. Lives here, in a service — never in a component. */

const upgradeHint = (user: UserRow) => (user.tier === 'pro' ? '' : ' Upgrade to Pro for more.');

export async function assertCanCreateProject(storage: Storage, user: UserRow): Promise<void> {
  const max = limitsFor(user.tier).maxProjects;
  if ((await storage.countProjects(user.id)) >= max) {
    throw quotaExceeded(`Your plan includes ${max} projects.${upgradeHint(user)}`);
  }
}

export async function assertCanCreateCategory(storage: Storage, user: UserRow): Promise<void> {
  const max = limitsFor(user.tier).maxCategories;
  if ((await storage.countCategories(user.id)) >= max) {
    throw quotaExceeded(`Your plan includes ${max} categories.${upgradeHint(user)}`);
  }
}

export async function assertCanAddScreenshot(storage: Storage, user: UserRow, projectId: string): Promise<void> {
  const max = limitsFor(user.tier).maxScreenshotsPerProject;
  if ((await storage.countScreenshots(projectId)) >= max) {
    throw quotaExceeded(`Your plan includes ${max} screenshots per project.${upgradeHint(user)}`);
  }
}

/** `projectId` is excluded from the count so re-saving an already-embedded project is not blocked. */
export async function assertCanEnableEmbed(storage: Storage, user: UserRow, projectId?: string): Promise<void> {
  const max = limitsFor(user.tier).maxEmbeds;
  if ((await storage.countEmbeds(user.id, projectId)) >= max) {
    throw quotaExceeded(`Your plan includes ${max} live embed${max === 1 ? '' : 's'}.${upgradeHint(user)}`);
  }
}

export async function assertCanAddLink(storage: Storage, user: UserRow, projectId: string | null): Promise<void> {
  const max = limitsFor(user.tier).maxLinksPerOwner;
  if ((await storage.countLinks(user.id, projectId)) >= max) {
    throw quotaExceeded(`Your plan includes ${max} links here.${upgradeHint(user)}`);
  }
}

export async function assertCanUpload(storage: Storage, user: UserRow, sizeBytes: number, now = new Date()): Promise<void> {
  if (sizeBytes > MAX_UPLOAD_BYTES) throw badRequest('Images can be up to 4 MB.');
  const max = limitsFor(user.tier).uploadsPerDay;
  if ((await storage.countUploadsSince(user.id, startOfUtcDay(now))) >= max) {
    throw quotaExceeded(`You have reached today's limit of ${max} uploads.${upgradeHint(user)}`);
  }
}

export async function canReceiveFeedback(storage: Storage, owner: UserRow, now = new Date()): Promise<boolean> {
  return (await storage.countFeedbackSince(owner.id, startOfUtcMonth(now))) < limitsFor(owner.tier).feedbackPerMonth;
}

export function assertCanUseAccent(user: UserRow, accent: string | undefined): void {
  if (accent !== undefined && accent !== 'ink' && !limitsFor(user.tier).customAccent) {
    throw quotaExceeded('Accent themes are part of Pro.');
  }
}

export async function usageFor(storage: Storage, user: UserRow, now = new Date()): Promise<Usage> {
  const [projects, categories, embeds, feedbackThisMonth] = await Promise.all([
    storage.countProjects(user.id),
    storage.countCategories(user.id),
    storage.countEmbeds(user.id),
    storage.countFeedbackSince(user.id, startOfUtcMonth(now)),
  ]);
  return { projects, categories, embeds, feedbackThisMonth };
}
