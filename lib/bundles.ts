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
 * Rand ladder (client-approved 2026-12-14, repriced same day): R90 / R269 /
 * R799 / R1 699 / R3 999 for 100 / 300 / 900 / 2 000 / 5 000 credits —
 * R0.90 down to R0.80 per credit, 10%–20% under the R1.00 top-up rate.
 *
 * Every rung must be strictly cheaper per credit than the rung below it, or
 * the bigger bundle looks like worse value. Professional was R270 / 300 =
 * R0.90, a tie with Starter, so it moved R1 down to R269 (R0.8967).
 * scripts/pricing_paths_e2e.ts fails the run if a rung stops falling.
 *
 * Wording (client-approved 2026-12-15): each card says "R90 for R100 of
 * credits — save R10 (100 credits)" and one line that says who it is for.
 * The value line and the shared header already cover "you get more credits
 * than you pay for" and "top up and roll over", so `features` holds only the
 * line that is unique to the bundle. No percentages appear on the page.
 *
 * This table is the single source for the price, the credit count and the
 * Paystack charge. Never re-derive a bundle price anywhere else.
 */
export const BUNDLE_MONTHS = 12;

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
    id: 'BUNDLE_100',
    name: 'Starter',
    credits: 100,
    zar: 90,
    tagline: 'Ideal for testing PropReel or marketing 1–2 listings a month.',
    features: ['Enough credits for a complete listing makeover each month'],
  },
  {
    id: 'BUNDLE_300',
    name: 'Professional',
    credits: 300,
    zar: 269,
    popular: true,
    tagline: 'Built for active agents running 3–5 mandates every month.',
    features: ['Market multiple properties with video reels, staging, and copy'],
  },
  {
    id: 'BUNDLE_900',
    name: 'Premium',
    credits: 900,
    zar: 799,
    tagline: 'Made for top producers launching new listings every week.',
    features: ['Full-suite marketing for weekly mandates and show days'],
  },
  {
    id: 'BUNDLE_2000',
    name: 'Agency',
    credits: 2000,
    zar: 1699,
    tagline: 'High-capacity output for busy solo agents or partner teams.',
    features: ['High-volume video renders, virtual staging, and listing copy'],
  },
  {
    id: 'BUNDLE_5000',
    name: 'Brokerage',
    credits: 5000,
    zar: 3999,
    tagline: 'Maximum volume for an entire office all year.',
    features: ["Power your whole office's listings for a full year"],
  },
];

export function getBundle(id: string | null | undefined): CreditBundle | undefined {
  if (!id) return undefined;
  return BUNDLES.find((b) => b.id === id);
}

/** True for the Agency and Brokerage bundles — buyers can set up an agency. */
export function bundleUnlocksAgency(id: string | null | undefined): boolean {
  const b = getBundle(id);
  return b?.name === 'Agency' || b?.name === 'Brokerage';
}

/** True when a user has paid for the Agency or Brokerage bundle. */
export function userHasAgencyBundle(user: { purchasedBundles?: string[] | null } | null | undefined): boolean {
  const ids = user?.purchasedBundles;
  return Array.isArray(ids) ? ids.some((id) => bundleUnlocksAgency(id)) : false;
}

/** Existing agency members keep access; new agency setup needs an Agency/Brokerage bundle. */
export function canAccessAgency(
  user: { agencyId?: string | null; purchasedBundles?: string[] | null } | null | undefined
): boolean {
  return !!user && (!!user.agencyId || userHasAgencyBundle(user));
}

/** Rand per credit for one bundle, e.g. R90 / 100 = 0.900. */
export function bundleZarPerCredit(b: CreditBundle): number {
  return b.zar / b.credits;
}
