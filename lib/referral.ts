/**
 * Give 5, get 5 referral program.
 *
 * - Attributed server-side during auth_register (?ref= → referralCode):
 *   the FRIEND gets +5 credits the moment the account is created.
 * - The REFFERER gets +5 credits once, when that friend makes their FIRST
  * purchase of at least REFERRAL_MIN_PURCHASE_ZAR (a bundle or a top-up) — see grantReferralPayout(),
 *   called from the Paystack verify/webhook/subscription paths.
 *
 * Both grants are exactly-once: addCredits() takes an eventId whose
 * conditional settings lock (evt_<id>) makes concurrent replays no-ops, and
 * the user-row flags (referralRedeemed / referralPaid) short-circuit later
 * attempts without a write.
 */
import { getUser, getUserByEmail, updateUser, addCredits, creditTtlIso } from './userService';
import { BUNDLES } from './bundles';

export const REFERRAL_FRIEND_CREDITS = 5;
export const REFERRAL_PAYOUT_CREDITS = 5;
/** The referrer is paid only once the friend's purchase reaches the cheapest
 *  12-month bundle (Starter, R90). Read from lib/bundles so it never drifts. */
export const REFERRAL_MIN_PURCHASE_ZAR = Math.min(...BUNDLES.map(b => b.zar));

/**
 * Attribute a new account to the referrer in ?ref= and grant the friend's
 * +5 signup boost. Non-fatal: never throws — a referral hiccup must not fail
 * registration. Idempotent via referralRedeemed + the addCredits event lock.
 */
export async function attributeReferral(
  newUserId: string,
  newUserEmail: string,
  referralCode: string | null | undefined
): Promise<void> {
  try {
    const code = String(referralCode || '').trim();
    if (!code) return;

    // Accept either the referrer's user id or their email.
    let referrer = await getUser(code);
    if (!referrer && code.includes('@')) referrer = await getUserByEmail(code.toLowerCase());
    if (!referrer || referrer.id === newUserId) return;

    const newUser = await getUser(newUserId);
    if (!newUser || newUser.referralRedeemed) return;

    await updateUser(newUserId, {
      referredBy: referrer.id,
      referralRedeemed: true,
    } as any);

    await addCredits(
      newUserId,
      REFERRAL_FRIEND_CREDITS,
      'bonus',
      `Referral bonus — you signed up via ${referrer.email}'s invite`,
      { kind: 'referral_friend', referrerId: referrer.id },
      creditTtlIso(), // 365 days, same rule as every other credit grant
      `ref_f_${newUserId}` // exactly-once even under concurrent double-registration
    );
  } catch (err) {
    console.error('Referral attribution failed (non-fatal):', err);
  }
}

/**
 * Pay the referrer +5 for their referred friend's FIRST qualifying purchase
 * (paidZar >= REFERRAL_MIN_PURCHASE_ZAR). Smaller payments are ignored, so a
 * later qualifying purchase can still pay out. Safe to call from every payment
 * path — referralPaid + the event lock guarantee a single payout per referred
 * user. Non-fatal: never throws.
 */
export async function grantReferralPayout(userId: string, paidZar: number): Promise<void> {
  try {
    if (!(paidZar >= REFERRAL_MIN_PURCHASE_ZAR)) return;
    const user = await getUser(userId);
    if (!user?.referredBy || user.referralPaid) return;

    const referrer = await getUser(user.referredBy);
    if (!referrer) return;

    const result = await addCredits(
      referrer.id,
      REFERRAL_PAYOUT_CREDITS,
      'bonus',
      `Referral payout — ${user.email} made their first purchase`,
      { kind: 'referral_payout', referredUserId: userId },
      creditTtlIso(), // 365 days, same rule as every other credit grant
      `ref_p_${userId}` // one payout per referred user, race-proof
    );

    if (!result.duplicated) {
      await updateUser(userId, { referralPaid: true } as any);
      console.log(`Referral: paid ${REFERRAL_PAYOUT_CREDITS} credits to ${referrer.email} (first purchase by ${user.email})`);
    }
  } catch (err) {
    console.error('Referral payout failed (non-fatal):', err);
  }
}
