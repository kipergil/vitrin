import type { Tier } from './enums';

/** Marketing copy only. Numbers quoted here are cross-checked against limits.ts by a test. */
export interface PricingFeature {
  text: string;
  /** When set, the test asserts this number equals LIMITS[tier][limit]. */
  limit?: keyof import('./limits').TierLimits;
  value?: number | boolean;
}

export interface PricingPlan {
  tier: Tier;
  name: string;
  price: string;
  cadence: string;
  tagline: string;
  features: PricingFeature[];
}

export const PRICING: PricingPlan[] = [
  {
    tier: 'free',
    name: 'Free',
    price: '$0',
    cadence: 'forever',
    tagline: 'A public page for the handful of things you are proudest of.',
    features: [
      { text: '6 projects', limit: 'maxProjects', value: 6 },
      { text: '10 categories, 7 ready-made', limit: 'maxCategories', value: 10 },
      { text: '3 screenshots per project', limit: 'maxScreenshotsPerProject', value: 3 },
      { text: '1 live embed', limit: 'maxEmbeds', value: 1 },
      { text: '50 feedback messages a month', limit: 'feedbackPerMonth', value: 50 },
      { text: 'Public page at /u/you with search and sorting' },
    ],
  },
  {
    tier: 'pro',
    name: 'Pro',
    price: '$6',
    cadence: 'per month',
    tagline: 'Everything you build, embedded live, under your own colours.',
    features: [
      { text: '100 projects', limit: 'maxProjects', value: 100 },
      { text: '30 categories', limit: 'maxCategories', value: 30 },
      { text: '12 screenshots per project', limit: 'maxScreenshotsPerProject', value: 12 },
      { text: 'Live embeds on every project', limit: 'maxEmbeds', value: 100 },
      { text: '2,000 feedback messages a month', limit: 'feedbackPerMonth', value: 2000 },
      { text: 'Accent themes for your page', limit: 'customAccent', value: true },
      { text: 'No Vitrin badge on your page', limit: 'hideBranding', value: true },
    ],
  },
];
