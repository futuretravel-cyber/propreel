/**
 * 12-month credit bundles — what we sell instead of plans (2026-12-14).
 *
 * Why: a monthly plan sold credits at R1.10–R1.17 while a top-up costs
 * R1.00, so the plans were the worst value on the page. The client closed
 * new plan sales and moved both sites onto one-off 12-month bundles.
 *
 * Rules that go with these numbers:
 *   - One payment buys the whole credit count. Nothing renews.
 *   - Every credit lives 365 days from the day it is added (lib/creditPolicy).
 *   - Credits are a balance, not a monthly reset: buy again before the year
 *     ends and the new credits are ADDED to what is left, so the balance
 *     carries over.
 *
 * Rand ladder (client-approved): R99 / R299 / R749 / R1 649 / R3 699 for
 * 110 / 350 / 900 / 2 100 / 5 000 credits — R0.90 down to R0.74 per credit,
 * which is 10%–26% under the R1.00 top-up rate.
 *
 * This table is the single source for the price, the credit count and the
 * Paystack charge. Never re-derive a bundle price anywhere else.
 */
export const BUNDLE_MONTHS = 12;
export const BUNDLE_EXPIRY_DAYS = 365;
export const BUNDLE_EXPIRY_ISO = () =>
  new Date(Date.now() + BUNDLE_EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString();

export interface CreditBundle {
  id: string;
  name: string;
  credits: number;
  zar: number;
  tagline: string;
  features: string[];
  popular?: boolean;
}

export const BUNDLES: CreditBundle[] = [
  {
    id: 'BUNDLE_110',
    name: 'Starter',
    credits: 110,
    zar: 99,
    tagline: 'One listing a month for a year.',
    features: ['110 credits, valid 12 months', 'Every Studio tool', 'Buy again any time — your balance carries over'],
  },
  {
    id: 'BUNDLE_350',
    name: 'Professional',
    credits: 350,
    zar: 299,
    popular: true,
    tagline: 'A full pipeline, a few listings a month.',
    features: ['350 credits, valid 12 months', 'Every Studio tool', 'Buy again any time — your balance carries over'],
  },
  {
    id: 'BUNDLE_900',
    name: 'Premium',
    credits: 900,
    zar: 749,
    tagline: 'Weekly listings all year.',
    features: ['900 credits, valid 12 months', 'Every Studio tool', 'Buy again any time — your balance carries over'],
  },
  {
    id: 'BUNDLE_2100',
    name: 'Agency',
    credits: 2100,
    zar: 1649,
    tagline: 'Daily listings, one agent.',
    features: ['2 100 credits, valid 12 months', 'Every Studio tool', 'Buy again any time — your balance carries over'],
  },
  {
    id: 'BUNDLE_5000',
    name: 'Brokerage',
    credits: 5000,
    zar: 3699,
    tagline: 'A whole team, all year.',
    features: ['5 000 credits, valid 12 months', 'Every Studio tool', 'Buy again any time — your balance carries over'],
  },
];

export function getBundle(id: string | null | undefined): CreditBundle | undefined {
  if (!id) return undefined;
  return BUNDLES.find((b) => b.id === id);
}

/** Rand per credit for one bundle, e.g. R99 / 110 = 0.900. */
export function bundleZarPerCredit(b: CreditBundle): number {
  return b.zar / b.credits;
}

/** Cheapest and dearest Rand-per-credit across the ladder. */
export const BUNDLE_RATE = (() => {
  const rates = BUNDLES.map(bundleZarPerCredit);
  return { lo: Math.min(...rates), hi: Math.max(...rates) };
})();
