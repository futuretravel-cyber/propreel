import { VercelRequest, VercelResponse } from '@vercel/node';
import {
  getUser,
  cancelSubscription as cancelDbSubscription,
  hasActiveSubscription,
  getPlans,
  updateUser,
  recordTransaction,
  creditTtlIso,
  type Subscription,
  type User,
} from '../lib/userService';
import { cancelSubscription as cancelPaystackSub } from '../lib/paystack';
import { requireOwner, requireAdminSession } from '../lib/auth';

/**
 * Unified subscriptions endpoint (Hobby plan has a 12-function limit).
 * Routes on ?action= : cancel | admin_set_subscription
 * (GET ?action=pricing stays public and read-only).
 * Old-plan checkout, create and upgrade answer 410 PLANS_RETIRED.
 *
 * Response shapes are identical to the former /api/subscriptions/create
 * and /api/subscriptions/cancel endpoints.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  const action = (req.query.action as string) || '';

  // GET ?action=pricing — public, read-only pricing source of truth.
  // Serves the DynamoDB `settings/pricing_config` row (plans + render tiers)
  // so the site's displayed pricing comes from the database, not constants.
  if (req.method === 'GET' && action === 'pricing') {
    try {
      const { getItem, TABLES } = await import('../lib/db');
      const row = await getItem<any>(TABLES.SETTINGS, { id: 'pricing_config' });
      if (!row) return res.status(200).json({ success: true, pricing: null });
      return res.status(200).json({
        success: true,
        pricing: { plans: row.plans || null, tiers: row.tiers || null, updatedAt: row.updatedAt || null },
      });
    } catch (e) {
      console.error('pricing read failed:', e);
      return res.status(200).json({ success: true, pricing: null });
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    // ── PLANS ARE CLOSED (2026-12-14) ──────────────────────────────────
    // New plan sales stopped: both sites now sell 12-month credit bundles
    // (lib/bundles.ts). Existing subscribers keep renewing and can cancel;
    // plan upgrades between closed plans are retired too. Legacy upgrade
    // payments still in flight are applied by verify/webhook as before.
    if (action === 'checkout' || action === 'create' || action === 'upgrade') {
      return res.status(410).json({
        ok: false,
        code: 'PLANS_RETIRED',
        error: 'Plans are no longer for sale. Buy a 12-month credit bundle instead.',
      });
    }

    if (action === 'cancel') {
      const { user_id, immediate } = req.body;
      const isImmediate = immediate === true;

      if (!user_id) {
        return res.status(400).json({ error: 'user_id is required' });
      }
      const gate = await requireOwner(req, user_id);
      if (!gate.ok) return res.status(gate.status).json({ ok: false, error: gate.error, code: gate.code });

      const hasActive = await hasActiveSubscription(user_id);
      if (!hasActive) {
        return res.status(400).json({ error: 'No active subscription found' });
      }

      const user = await getUser(user_id);

      if (user?.subscription?.paystackSubscriptionCode) {
        try {
          await cancelPaystackSub(user.subscription.paystackSubscriptionCode);
        } catch (paystackError) {
          console.error('Paystack cancel error:', paystackError);
          // Continue with local cancellation
        }
      }

      await cancelDbSubscription(user_id, isImmediate);

      return res.status(200).json({
        success: true,
        message: isImmediate
          ? 'Subscription cancelled immediately'
          : 'Subscription will be cancelled at end of billing period',
      });
    }

    // ── POST ?action=admin_set_subscription — platform-admin override ─────
    // The write half of the admin panel's subscription editor (the read
    // half is list_users in api/users.ts, which returns every row's
    // subscription). Lets an admin change ANY account's subscription as
    // they see fit — grant a comp plan with no payment, switch
    // plan/cycle/status/period, allocate the allowance, or strip the
    // subscription outright. Each change is written to the credit ledger
    // with the acting admin's email (kind ADMIN_SUBSCRIPTION_CHANGE) so the
    // audit-log view shows who did what.
    if (action === 'admin_set_subscription') {
      const gate = await requireAdminSession(req);
      if (!gate.ok) return res.status(gate.status).json({ ok: false, error: gate.error, code: gate.code });

      const body = req.body || {};
      const userId: string = body.user_id;
      const reason = typeof body.reason === 'string' ? body.reason.slice(0, 200) : '';
      if (!userId) return res.status(400).json({ error: 'user_id is required' });
      // plan_id must be sent explicitly: null/'' means "remove it", an
      // omitted key is a typo and never silently deletes a subscription.
      if (body.plan_id === undefined) {
        return res.status(400).json({ error: 'plan_id is required (send null to remove the subscription)' });
      }
      if (body.plan_id !== null && body.plan_id !== '' && typeof body.plan_id !== 'string') {
        return res.status(400).json({ error: 'plan_id must be a plan id or null' });
      }

      const cycle: 'MONTHLY' | 'ANNUAL' = body.cycle === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY';
      const status = String(body.status || 'ACTIVE').toUpperCase();
      if (!['ACTIVE', 'PAST_DUE', 'CANCELLED', 'DOWNGRADE_PENDING'].includes(status)) {
        return res.status(400).json({ error: 'Invalid status' });
      }

      const user = await getUser(userId);
      if (!user) return res.status(404).json({ error: 'User not found' });

      const existing = user.subscription || null;
      const removing = body.plan_id === null || body.plan_id === '';
      if (removing && !existing) {
        return res.status(400).json({ error: 'This user has no subscription to remove' });
      }

      // Paystack teardown is explicit (the UI pre-ticks it for
      // CANCELLED/removal): cancelling locally while recurrence keeps
      // running would bill the customer for a plan the panel says is gone.
      let paystack: 'none' | 'cancelled' | 'failed' = 'none';
      let paystackError: string | null = null;
      const subCode = existing?.paystackSubscriptionCode;
      if (body.cancel_paystack === true && subCode) {
        try {
          await cancelPaystackSub(subCode);
          paystack = 'cancelled';
        } catch (err: any) {
          paystack = 'failed';
          paystackError = err?.message || 'Paystack cancellation failed';
          console.error('Admin: Paystack cancel failed:', err);
        }
      }

      let creditsAllocated = 0;
      let periodDays: number | null = null;
      let appliedPlan: string | null = null;

      if (removing) {
        await updateUser(userId, {
          subscription: undefined,
          pendingPlanUpgrade: undefined,
        });
      } else {
        const planId: string = body.plan_id;
        const plan = (await getPlans())[planId];
        if (!plan) return res.status(400).json({ error: 'Invalid plan' });

        const rawDays = body.period_days;
        const days = rawDays === undefined || rawDays === null || rawDays === ''
          ? (cycle === 'ANNUAL' ? 365 : 30)
          : Math.round(Number(rawDays));
        if (!Number.isFinite(days) || days < 1 || days > 730) {
          return res.status(400).json({ error: 'period_days must be between 1 and 730' });
        }

        const now = new Date();
        const periodEnd = new Date(now);
        periodEnd.setDate(periodEnd.getDate() + days);

        const subscription: Subscription = {
          planId,
          cycle,
          status: status as Subscription['status'],
          currentPeriodStart: now.toISOString(),
          currentPeriodEnd: periodEnd.toISOString(),
          nextChargeAmount: cycle === 'MONTHLY' ? plan.monthlyZar : plan.annualZar,
          // Keep the Paystack recurrence unless the admin cancels it.
          ...(subCode && body.cancel_paystack !== true
            ? { paystackSubscriptionCode: subCode, paystackCustomerCode: existing?.paystackCustomerCode }
            : {}),
          ...(status === 'DOWNGRADE_PENDING' && existing?.pendingDowngrade
            ? { pendingDowngrade: existing.pendingDowngrade }
            : {}),
        };

        const patch: Partial<User> = {
          subscription,
          // An admin edit supersedes any upgrade queued behind a payment.
          pendingPlanUpgrade: undefined,
        };
        if (status === 'ACTIVE') {
          // Reactivating clears the dunning state its retries hang off …
          patch.paymentFailure = undefined;
          // … and a real subscription converts a temporary trial account
          // (same wipe createSubscription does) so the trial sweep,
          // reminders and day-7 lock can never touch a paying account.
          patch.trialExpiresAt = undefined;
          patch.trialEndedAt = undefined;
          patch.trialReactivatedAt = undefined;
          patch.trialLastReminderDate = undefined;
        }
        if (body.allocate_credits === true) {
          creditsAllocated = plan.monthlyCredits;
          patch.credits = (user.credits ?? 0) + creditsAllocated;
          patch.creditExpiries = [
            ...(user.creditExpiries || []),
            { amount: creditsAllocated, expiresAt: creditTtlIso(), source: 'subscription' },
          ];
        }
        await updateUser(userId, patch);

        periodDays = days;
        appliedPlan = planId;
      }

      await recordTransaction({
        userId,
        amount: creditsAllocated,
        type: 'subscription',
        description: removing
          ? `Support removed the subscription${reason ? ` — ${reason}` : ''}`
          : `Support set ${appliedPlan} (${cycle}) ${status}${creditsAllocated ? ` +${creditsAllocated} credits` : ''}${reason ? ` — ${reason}` : ''}`,
        metadata: {
          kind: 'ADMIN_SUBSCRIPTION_CHANGE',
          by: gate.user.email,
          planId: removing ? null : appliedPlan,
          cycle,
          status: removing ? 'REMOVED' : status,
          periodDays,
          allocated: creditsAllocated,
          paystack,
          reason,
        },
      });

      // Admin audit trail (audit §11) — server-derived actor, best-effort.
      const { recordAdminAction } = await import('../lib/adminAudit');
      await recordAdminAction({
        by: gate.user.email,
        action: 'SUBSCRIPTION_CHANGE',
        target: userId,
        detail: removing
          ? `Removed subscription${reason ? ` — ${reason}` : ''}`
          : `Set ${appliedPlan} (${cycle}) ${status}${creditsAllocated ? ` +${creditsAllocated} credits` : ''}${reason ? ` — ${reason}` : ''}`,
      });

      const fresh = await getUser(userId);
      return res.status(200).json({
        success: true,
        subscription: fresh?.subscription || null,
        credits_allocated: creditsAllocated,
        paystack: paystack === 'failed'
          ? { cancelled: false, error: paystackError }
          : { cancelled: paystack === 'cancelled' },
        // Same safe shape list_users returns, so the panel can merge it.
        user: {
          id: userId,
          subscription: fresh?.subscription || null,
          credits: fresh?.credits ?? 0,
          planId: fresh?.planId || null,
          trialExpiresAt: fresh?.trialExpiresAt || null,
          trialEndedAt: fresh?.trialEndedAt || null,
          paymentFailure: fresh?.paymentFailure || null,
          pendingPlanUpgrade: fresh?.pendingPlanUpgrade || null,
          updatedAt: fresh?.updatedAt || null,
        },
        message: removing
          ? 'Subscription removed'
          : `${appliedPlan} set to ${status} for ${periodDays} day${periodDays === 1 ? '' : 's'}${creditsAllocated ? ` (+${creditsAllocated} credits)` : ''}`,
      });
    }

    return res.status(404).json({ error: `Unknown action: ${action}` });
  } catch (error) {
    console.error('Subscriptions endpoint error:', error);
    return res.status(500).json({ error: 'Failed to process subscription request' });
  }
}
