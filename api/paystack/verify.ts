import { VercelRequest, VercelResponse } from '@vercel/node';
import { verifyPayment } from '../../lib/paystack';
import { getUser, updateUser, creditTtlIso, recordPurchasedBundle } from '../../lib/userService';
import { sessionUser, requireOwner } from '../../lib/auth';
import { consumeRateLimit } from '../../lib/rateLimit';
import { tooMany } from '../../lib/userRoutes/shared';
import { clearDunningAndNotify } from '../../lib/dunning';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    // ── Session gate (security audit 2026-10-25, H-1) ───────────────────
    // This route used to be fully unauthenticated: anyone holding (or
    // guessing) a Paystack reference could read the payer's credit balance
    // and subscription and trigger state changes on their account. Identity
    // now comes from the session cookie — the same rule as
    // /api/paystack/initialize. The signature-authed webhook path is
    // unaffected, so a buyer who never returns from hosted checkout is still
    // credited there.
    const actor = await sessionUser(req);
    if (!actor) {
      return res.status(401).json({
        success: false,
        error: 'Sign in to confirm this payment. If you have already paid, your credits are applied automatically.',
        code: 'SIGN_IN_REQUIRED',
      });
    }

    const { reference } = req.body;

    if (!reference) {
      return res.status(400).json({ error: 'Reference is required' });
    }

    // Per-IP throttle BEFORE the Paystack lookup, so even a signed-in
    // attacker cannot use this route as an unbounded reference oracle (or
    // burn our Paystack API quota). The checkout callback makes one call.
    const ip = String((req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'unknown');
    const ipRl = await consumeRateLimit('paystack_verify_ip', ip, 30, 600);
    if (!ipRl.allowed) return tooMany(res, ipRl);

    // Verify with Paystack
    const result = await verifyPayment(reference);

    if (!result.data || result.data.status !== 'success') {
      return res.status(400).json({
        success: false,
        error: 'Payment not verified',
      });
    }

    // Extract credit amount from metadata
    const amount = Math.round((result.data.amount || 0) / 100); // Convert from kobo

    // Resolve the payer exactly like the charge.success webhook does: OUR
    // stamped metadata.user_id FIRST (Paystack echoes custom metadata
    // verbatim, so it survives any provider field-shape change), then the
    // customer email as fallback for references minted without it.
    //
    // 2026-10-23 live fix: the verify RESPONSE carries no top-level
    // `customer_email` (only webhook payloads do), so the old email-first
    // lookup ran getUserByEmail(undefined) → `email.toLowerCase()` TypeError
    // → 500 on every poll: the charge was captured at Paystack but the UI
    // could never confirm it. metadata.user_id exists on every reference
    // initialize has minted since the ZAR pack change.
    let userId: string | undefined =
      typeof result.data.metadata?.user_id === 'string' ? result.data.metadata.user_id : undefined;
    const email = result.data.customer?.email || result.data.customer_email;
    if (!userId && email) {
      const { getUserByEmail } = await import('../../lib/userService');
      const user = await getUserByEmail(email);
      userId = user?.id;
    }

    if (!userId) {
      return res.status(200).json({
        success: false,
        error: 'User not found',
        reference,
      });
    }

    // ── Ownership gate (H-1): only the payer — or a platform admin — may
    // confirm this reference. Everyone else gets 403 with NO billing state
    // in the body (the responses below carry new_balance/subscription).
    const gate = await requireOwner(req, userId);
    if (!gate.ok) {
      return res.status(gate.status).json({ success: false, error: gate.error, code: gate.code });
    }

    // Per-account throttle for the (authenticated, owned) confirm path.
    const userRl = await consumeRateLimit('paystack_verify_user', userId, 60, 600);
    if (!userRl.allowed) return tooMany(res, userRl);

    // ── Prorated plan upgrade (hosted-checkout branch) ────────────────
    // The plan switch is gated by an `upg_<reference>` marker in settings:
    // present → the webhook already applied it; absent → webhook was lost,
    // so this verify call consumes the marker and applies the upgrade.
    if (result.data.metadata?.type === 'plan_upgrade_checkout') {
      const { markUpgradePaid, applyPendingUpgrade } = await import('../../lib/userService');
      const consumed = await markUpgradePaid(reference, userId);
      if (!consumed) {
        const user = await getUser(userId);
        return res.status(200).json({
          success: true,
          already_processed: true,
          plan_upgrade: true,
          amount_zar: amount,
          reference,
          subscription: user?.subscription,
          new_balance: user?.credits,
        });
      }
      const payer = await getUser(userId);
      if (payer?.subscription) {
        const targetPlan = result.data.metadata.to_plan as string;
        const targetCycle = (result.data.metadata.cycle === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY') as 'MONTHLY' | 'ANNUAL';
        try {
          const up = await applyPendingUpgrade(payer, targetPlan, targetCycle);
          console.log(`Verify: plan upgrade applied for ${payer.email} → ${targetPlan} (R${up.chargedZar} prorated, +${up.creditsAllocated} credits)`);
        } catch (upErr) {
          console.error('Verify: upgrade application failed (payment captured):', upErr);
        }
      }
      // Capture the card (dunning close is handled below)
      const authCode = result.data.authorization?.authorization_code;
      if (authCode) {
        try {
          const { updateUser } = await import('../../lib/userService');
          await updateUser(userId, {
            paystackAuthorizationCode: authCode,
            pendingPlanUpgrade: undefined,
          } as any);
        } catch (authErr) {
          console.error('Auth code capture failed (non-fatal):', authErr);
        }
      }
      // A captured payment IS dunning recovery: close the episode and send
      // the "plan is active again" email (exactly-once per episode).
      await clearDunningAndNotify(userId).catch(e => console.error('Dunning close failed (non-fatal):', e));
      const user = await getUser(userId);
      return res.status(200).json({
        success: true,
        plan_upgrade: true,
        amount_zar: amount,
        reference,
        subscription: user?.subscription,
        new_balance: user?.credits,
      });
    }

    // ── Plan activation from hosted checkout (subscription_start) ───────
    // Pay-before-activate: the first plan payment goes through Paystack
    // hosted checkout; activation is gated on this verified reference and
    // shared with the webhook + reference-gated action=create via the
    // pay_<reference> marker inside the helper.
    if (result.data.metadata?.type === 'subscription_start') {
      const meta = result.data.metadata;
      const { activateSubscriptionFromPayment } = await import('../../lib/planActivation');
      const outcome = await activateSubscriptionFromPayment({
        userId,
        reference,
        planId: String(meta.plan_id || ''),
        cycle: (meta.cycle === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY') as 'MONTHLY' | 'ANNUAL',
        paidZar: amount,
      });
      if (outcome.status === 'invalid_plan') {
        return res.status(400).json({ success: false, error: 'Unknown plan on this payment', reference });
      }
      if (outcome.status === 'amount_mismatch') {
        console.error(`Verify: subscription_start ${reference} underpaid (R${outcome.paidZar} < R${outcome.expectedZar}) — manual review`);
        return res.status(400).json({ success: false, error: 'Payment amount does not match this plan', reference });
      }
      // This payment saved the card authorization that funds recurrence.
      const authCode = result.data.authorization?.authorization_code;
      if (authCode) {
        try {
          const { updateUser } = await import('../../lib/userService');
          await updateUser(userId, {
            paystackAuthorizationCode: authCode,
          } as any);
        } catch (authErr) {
          console.error('Auth code capture failed (non-fatal):', authErr);
        }
      }
      // Payment captured = dunning recovery: close the episode and send the
      // "active again" email (exactly-once per episode).
      await clearDunningAndNotify(userId).catch(e => console.error('Dunning close failed (non-fatal):', e));
      const activatedUser = await getUser(userId);
      return res.status(200).json({
        success: true,
        reference,
        plan_activated: outcome.status === 'activated',
        already_processed: outcome.status === 'already',
        credits_added: outcome.status === 'activated' ? outcome.credits : 0,
        new_balance: activatedUser?.credits || 0,
      });
    }

    // Recurring subscription invoice verified directly: never credit it as
    // cash — allocateMonthlyCredits' period claim grants the plan allowance
    // exactly once per month across cron + renewal webhook + this path.
    if (result.data.plan && !result.data.metadata?.type) {
      const { allocateMonthlyCredits } = await import('../../lib/userService');
      const alloc = await allocateMonthlyCredits(userId, result.data.subscription?.next_payment_date).catch(() => null);
      // A verified renewal charge = recovery when the user was in dunning:
      // close the episode and send the "active again" email (exactly-once).
      await clearDunningAndNotify(userId).catch(e => console.error('Dunning close failed (non-fatal):', e));
      const holder = await getUser(userId);
      return res.status(200).json({
        success: true,
        reference,
        recurring_invoice: true,
        credits_added: alloc?.allocated || 0,
        new_balance: holder?.credits || 0,
      });
    }

    // Add credits — eventId (Paystack's unique data.id) makes the ledger row
    // idempotent, mirroring the webhook path.
    //
    // GRANT THE CREDIT COUNT, not the paid Rands: initialize stamps
    // metadata.credits for every bundle and top-up (top-ups charge R1/credit).
    // The `amount` fallback keeps pre-ratelimit references exact.
    const creditsGranted =
      (Number(result.data.metadata?.credits) || amount);
    const eventId = result.data.id != null ? `ps_${result.data.id}` : undefined;
    // 12-month bundle (lib/bundles.ts): the same grant path, but the ledger and
    // the invoice name the bundle so Billing, the invoice and the P&L can tell
    // a bundle sale from a plain top-up.
    const bundleId = String(result.data.metadata?.bundle_id || '');
    const bundleName = String(result.data.metadata?.bundle_name || '');
    // Remember Agency/Brokerage bundle purchases so the dashboard shows the
    // Agency menu for setting up an agency after checkout is approved.
    await recordPurchasedBundle(userId, bundleId);
    const metaType = String(result.data.metadata?.type || '');
    // Purchase details for the callback success screen, so it does not need
    // topup/bundle query params (Paystack returns to the dashboard callback
    // URL without them). This branch only credits purchases (top-ups, auto
    // top-ups and bundles); plan payments return above. A purchase with no
    // metadata type is an older top-up reference, so treat it as a top-up.
    const isCreditPurchase =
      !!bundleId || !metaType || metaType === 'credit_purchase' || metaType === 'agency_pool_purchase' || metaType === 'auto_topup';
    const purchaseFields = isCreditPurchase
      ? {
          purchase_type: bundleId ? 'bundle' : 'topup',
          credits_granted: creditsGranted,
          amount_zar: amount,
          ...(bundleId ? { bundle_id: bundleId } : {}),
        }
      : {};

    // Idempotency: the charge.success webhook also credits this reference —
    // credit exactly once per Paystack reference.
    const { getItem, putItem, TABLES } = await import('../../lib/db');
    const markerId = `pay_${reference}`;
    const already = await getItem<{ id: string; userId: string }>(TABLES.SETTINGS, { id: markerId });
    if (already) {
      const user = await getUser(userId);
      return res.status(200).json({
        success: true,
        already_processed: true,
        reference,
        credits_added: 0,
        new_balance: user?.credits || 0,
        ...purchaseFields,
      });
    }
    const creditsExpireAt = creditTtlIso();
    const grantLabel = bundleName
      ? `12-month ${bundleName} bundle: R${amount} (${creditsGranted} credits)`
      : `Credit purchase: R${amount} (${creditsGranted} credits)`;
    const { addCredits } = await import('../../lib/userService');
    const addResult = await addCredits(
      userId,
      creditsGranted,
      'purchase',
      grantLabel,
      {
        paystackReference: reference,
        paystackTransactionCode: result.data.transaction_code,
        via: 'verify',
        ...(bundleId ? { bundle_id: bundleId, bundle_name: bundleName } : {}),
      },
      creditsExpireAt,
      eventId
    );
    // Mark the reference only AFTER the credit has been written, so a failed
    // addCredits leaves no marker and a retry (verify or webhook) can still grant it.
    await putItem(TABLES.SETTINGS, { id: markerId, userId, type: 'payment_processed', createdAt: new Date().toISOString() });
    if (addResult.duplicated) {
      const user = await getUser(userId);
      return res.status(200).json({
        success: true,
        already_processed: true,
        reference,
        credits_added: 0,
        new_balance: user?.credits || 0,
        ...purchaseFields,
      });
    }


    // Give 5, get 5: first purchase by a referred user pays their referrer +5.
    const { grantReferralPayout } = await import('../../lib/referral');
    await grantReferralPayout(userId, amount);

    // Capture the card authorization for auto-topup / dunning retries
    // (dunning close is handled below).
    const authCode = result.data.authorization?.authorization_code;
    if (authCode) {
      try {
        const { updateUser } = await import('../../lib/userService');
        await updateUser(userId, {
          paystackAuthorizationCode: authCode,
        } as any);
      } catch (authErr) {
        console.error('Auth code capture failed (non-fatal):', authErr);
      }
    }

    // Payment recovered via hosted checkout: close any active dunning episode
    // and send the "plan is active again" email (exactly-once per episode).
    await clearDunningAndNotify(userId).catch(e => console.error('Dunning close failed (non-fatal):', e));

    // SA tax invoice PDF → S3 (never blocks the response)
    try {
      const { generateInvoicePdf } = await import('../../lib/invoice');
      const payer = await getUser(userId!);
      await generateInvoicePdf({
        reference,
        userName: payer?.fullName || '',
        userEmail: payer?.email || email || '',
        amountZar: amount,
        credits: creditsGranted,
        description: bundleName
          ? `PropReel 12-month ${bundleName} bundle (${creditsGranted} credits)`
          : `PropReel credit top-up (${creditsGranted} credits)`,
        paidAt: new Date().toISOString(),
        expiresAt: creditsExpireAt,
        userId,
      });
    } catch (invErr) {
      console.error('Invoice generation failed (non-fatal):', invErr);
    }

    const user = await getUser(userId!);

    return res.status(200).json({
      success: true,
      reference,
      credits_added: creditsGranted,
      new_balance: user?.credits || 0,
      ...purchaseFields,
    });
  } catch (error) {
    console.error('Payment verification error:', error);
    return res.status(500).json({ error: 'Verification failed' });
  }
}
