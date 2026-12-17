import type { Tier } from './enums';

/** Enforcement numbers. The marketing copy lives in pricing.ts; a test cross-checks the two. */
export interface TierLimits {
  maxProjects: number;
  maxCategories: number;
  maxScreenshotsPerProject: number;
  /** Projects that may have a live iframe embed switched on. */
  maxEmbeds: number;
  /** Social links per profile and per project. */
  maxLinksPerOwner: number;
  /** Feedback messages a member's projects may receive per calendar month. */
  feedbackPerMonth: number;
  uploadsPerDay: number;
  customAccent: boolean;
  hideBranding: boolean;
}

export const LIMITS: Record<Tier, TierLimits> = {
  free: {
    maxProjects: 6,
    maxCategories: 10,
    maxScreenshotsPerProject: 3,
    maxEmbeds: 1,
    maxLinksPerOwner: 5,
    feedbackPerMonth: 50,
    uploadsPerDay: 20,
    customAccent: false,
    hideBranding: false,
  },
  pro: {
    maxProjects: 100,
    maxCategories: 30,
    maxScreenshotsPerProject: 12,
    maxEmbeds: 100,
    maxLinksPerOwner: 12,
    feedbackPerMonth: 2000,
    uploadsPerDay: 200,
    customAccent: true,
    hideBranding: true,
  },
};

export function limitsFor(tier: Tier | null | undefined): TierLimits {
  return LIMITS[tier ?? 'free'] ?? LIMITS.free;
}

/** Upload ceiling, below Vercel's 4.5 MB function body limit. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
