import { useEffect, useRef, useState } from 'react';
import { useSearchParams, useLocation, Link, useNavigate } from 'react-router-dom';
import { useCredit } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatZar } from '../lib/utils';
import { PLANS, CREDIT_PACK_RAND } from '../lib/constants';
import { getBundle, BUNDLE_MONTHS, bundleUnlocksAgency } from '../../lib/bundles';
import { CREDIT_EXPIRY_RULE, CREDIT_SPEND_RULE } from '../../lib/creditPolicy';
import { BackendAPI } from '../lib/backendAPI';
import { CreditCard, Check, Shield, Lock, Loader2, LogIn } from 'lucide-react';

export default function PaymentPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const { user, loading, refresh } = useCredit();
  const [processing, setProcessing] = useState(false);
  const [success, setSuccess] = useState(false);

  const planId = searchParams.get('plan') || 'PROFESSIONAL';
  const isTopup = searchParams.get('topup') === 'true';
  const topupAmount = Number(searchParams.get('amount')) || 0;
  // 12-month bundle (lib/bundles.ts): the server owns the price and the credit
  // count, so this page only names the bundle in the URL.
  const bundle = getBundle(searchParams.get('bundle'));
  const isBundle = !!bundle;

  // Paystack hosted-checkout redirect lands here as
  // /payment/callback?trxref=<ref>&reference=<ref>. Verify server-side so the
  // balance (and invoice/plan state) is applied even if the webhook is slow,
  // and so the page shows the right confirmation instead of a fresh checkout.
  const callbackRef = searchParams.get('trxref') || searchParams.get('reference');
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [creditsAdded, setCreditsAdded] = useState<number | null>(null);
  const [newBalance, setNewBalance] = useState<number | null>(null);
  // Server-confirmed charge from the verify response (used for the old-plan
  // upgrade return link, which carries no price in the URL).
  const [amountPaidZar, setAmountPaidZar] = useState<number | null>(null);
  // Purchase details returned by /api/paystack/verify, because Paystack's
  // callback lands on /payment/callback without the original topup/bundle query.
  const [verifiedPurchase, setVerifiedPurchase] = useState<{
    type: 'topup' | 'bundle';
    credits: number;
    bundleId: string | null;
  } | null>(null);
  const verifiedRef = useRef(false);

  const plan = PLANS.find(p => p.id === planId);
  const planName = plan?.name ?? 'PropReel';
  // Everything money-shaped on this page uses chargeZar: top-ups are priced
  // in CREDITS (?amount=) and converted at the same rate the server charges.
  // Plan pages are retired, so the URL never sets a price — an upgrade's
  // success screen uses the charge returned by the server instead.
  const chargeZar = bundle
    ? bundle.zar
    : isTopup
      ? Math.round(topupAmount * CREDIT_PACK_RAND)
      : 0;
  const loginPath = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;

  const runVerify = async (reference: string) => {
    setVerifying(true);
    setVerifyError(null);
    try {
      const res = await fetch('/api/paystack/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Payment not verified');
      setCreditsAdded(typeof data.credits_added === 'number' ? data.credits_added : 0);
      if (typeof data.new_balance === 'number') setNewBalance(data.new_balance);
      if (typeof data.amount_zar === 'number') setAmountPaidZar(data.amount_zar);
      if (data.purchase_type === 'topup' || data.purchase_type === 'bundle') {
        setVerifiedPurchase({
          type: data.purchase_type,
          credits: typeof data.credits_granted === 'number' ? data.credits_granted : 0,
          bundleId: data.bundle_id ? String(data.bundle_id) : null,
        });
      }
      await refresh();
      const purchasedBundleId = data.bundle_id ? String(data.bundle_id) : (bundle?.id ?? null);
      if (bundleUnlocksAgency(purchasedBundleId)) {
        navigate('/dashboard?agency_setup=1', { replace: true });
        return;
      }
      setSuccess(true);
    } catch (err: any) {
      setVerifyError(err.message || 'Could not verify this payment yet');
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    if (!callbackRef || verifiedRef.current) return;
    verifiedRef.current = true;
    runVerify(callbackRef);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callbackRef]);

  // Real payment flow:
  //  - Bundles and credit top-ups → Paystack hosted checkout (initialize →
  //    redirect). Credits are credited server-side by /api/paystack/verify
  //    + webhook after the customer pays.
  const handlePaystack = async () => {
    setProcessing(true);
    try {
      if (!user) {
        // Never strand the visitor on an error toast — send them to sign in
        // and back to this exact payment page afterwards.
        navigate(loginPath);
        return;
      }

      if (bundle) {
        const response = await BackendAPI.initializeBundlePayment(user.id, bundle.id, user.email);
        window.location.href = response.authorization_url;
        return; // page navigates away
      }

      if (isTopup) {
        const response = await BackendAPI.initializePayment(user.id, topupAmount, user.email);
        // Redirect to Paystack's hosted checkout page (real payment)
        window.location.href = response.authorization_url;
        return; // page navigates away
      }

      // The checkout form only renders for a bundle or a top-up.
      return;
    } catch (err: any) {
      toast.error(err.message || 'Payment failed');
      setProcessing(false);
    }
  };

  if (success) {
    const balance = newBalance ?? user?.credits ?? 0;
    const shownBundle = bundle || (verifiedPurchase?.bundleId ? getBundle(verifiedPurchase.bundleId) : undefined);
    const shownIsBundle = !!shownBundle || verifiedPurchase?.type === 'bundle';
    const shownIsTopup = !shownIsBundle && (isTopup || verifiedPurchase?.type === 'topup');
    const shownCreditsAdded = verifiedPurchase?.credits || creditsAdded || 0;
    const paidZar = shownIsBundle || shownIsTopup
      ? (amountPaidZar ?? (shownBundle?.zar ?? chargeZar))
      : amountPaidZar;
    return (
      <div className="min-h-screen bg-ink-950 flex items-center justify-center p-4">
        <div className="card-dark p-8 max-w-md text-center animate-scale-in">
          <div className="w-16 h-16 rounded-full bg-green-500/20 flex items-center justify-center mx-auto mb-4">
            <Check className="w-8 h-8 text-green-400" />
          </div>
          <h1 className="text-2xl font-bold text-white mb-2">Payment successful</h1>
          <p className="text-ink-400 mb-4">
            {shownIsBundle
              ? shownCreditsAdded
                ? `${shownCreditsAdded} credits added — valid for ${BUNDLE_MONTHS} months. Your balance is now ${balance}.`
                : `Your payment went through. Your credits are in your account, valid for ${BUNDLE_MONTHS} months.`
              : shownIsTopup
                ? shownCreditsAdded
                  ? `${shownCreditsAdded} credits added — your balance is now ${balance}.`
                  : 'Your payment went through. Your credits are in your account.'
                : `Your ${planName} plan is now active with ${balance} ⚡ available.`
            }
          </p>
          <div className="bg-ink-800/50 rounded-xl p-4 mb-6">
            <p className="text-sm text-ink-400">Amount paid</p>
            <p className="text-2xl font-bold text-white">{paidZar != null ? formatZar(paidZar) : '—'}</p>
            {shownIsBundle && shownBundle && (
              <p className="text-xs text-ink-500 mt-1">{shownBundle.credits.toLocaleString('en-ZA')} credits · valid for {BUNDLE_MONTHS} months</p>
            )}
          </div>
          <Link to="/dashboard?welcome=1" className="btn btn-primary mt-4 w-full">Go to Dashboard</Link>
          <p className="text-xs text-ink-500 mt-3">A receipt has been emailed to you.</p>
        </div>
      </div>
    );
  }

  // Callback URL while the verify call is still running
  if (callbackRef && verifying) {
    return (
      <div className="min-h-screen bg-ink-950 flex items-center justify-center p-4">
        <div className="card-dark p-8 max-w-md text-center">
          <Loader2 className="w-10 h-10 text-purple-400 animate-spin mx-auto mb-4" />
          <h1 className="text-xl font-bold text-white mb-2">Confirming your payment…</h1>
          <p className="text-ink-400 text-sm">Reference {callbackRef} — this only takes a moment.</p>
        </div>
      </div>
    );
  }

  // Callback URL that could not be verified yet — honest state, not a fresh
  // checkout form for an amount we don't know.
  if (callbackRef && verifyError) {
    return (
      <div className="min-h-screen bg-ink-950 flex items-center justify-center p-4">
        <div className="card-dark p-8 max-w-md text-center">
          <h1 className="text-xl font-bold text-white mb-2">Payment received — confirming…</h1>
          <p className="text-ink-400 text-sm mb-6">{verifyError}. Your payment is safe; we just couldn't confirm it yet.</p>
          <button onClick={() => runVerify(callbackRef)} className="btn btn-primary w-full">
            Check again
          </button>
          <Link to="/dashboard" className="btn w-full mt-3">Back to Dashboard</Link>
        </div>
      </div>
    );
  }

  // Old plan links are retired: plans are closed (2026-12-14). Only 12-month
  // bundles and credit top-ups can be bought now.
  if (!isBundle && !isTopup) {
    return (
      <div className="min-h-screen bg-ink-950 flex items-center justify-center p-4">
        <div className="card-dark p-8 max-w-md text-center">
          <h1 className="text-2xl font-bold text-white mb-2">Plans are closed</h1>
          <p className="text-ink-400 text-sm mb-6">
            We now sell 12-month credit bundles. Buy a bundle to get credits — one payment covers 12 months.
          </p>
          <Link to="/pricing" className="btn btn-primary w-full">View credit bundles</Link>
        </div>
      </div>
    );
  }

  // Signed-out visitor on the payment page (e.g. the confirmation-email link
  // after clearing cookies, or a shared bundle/top-up link) → sign in and come back.
  if (!loading && !user && !callbackRef) {
    const nextParam = searchParams.get('next');
    const backTo = nextParam || (location.pathname + location.search);
    return (
      <div className="min-h-screen bg-ink-950 flex items-center justify-center p-4">
        <div className="card-dark p-8 max-w-md text-center">
          <div className="w-14 h-14 rounded-full bg-purple-500/20 flex items-center justify-center mx-auto mb-4">
            <LogIn className="w-7 h-7 text-purple-400" />
          </div>
          <h1 className="text-2xl font-bold text-white mb-2">Sign in to continue</h1>
          <p className="text-ink-400 text-sm mb-6">
            {bundle
              ? `Sign in (or create an account) to buy the ${bundle.name} bundle — you'll come straight back to this page.`
              : 'Sign in (or create an account) to top up credits — you’ll come straight back to this page.'}
          </p>
          <Link
            to={`/login?next=${encodeURIComponent(backTo)}`}
            className="btn btn-primary w-full text-lg py-3"
          >
            Sign In
          </Link>
          <Link
            to={bundle ? `/register?bundle=${bundle.id}` : '/register'}
            className="btn w-full mt-3"
          >
            Create an account
          </Link>
          {isTopup && (
            <p className="text-xs text-ink-500 mt-2">
              Create your account first, then buy credits from Credits → Top up.
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ink-950 flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        <div className="text-center mb-6">
          <Link to="/" className="inline-flex items-center gap-2">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-700 to-purple-500 flex items-center justify-center">
              <img src="/images/logo-icon.png" alt="" className="w-full h-full object-cover" />
            </div>
            <span className="font-bold text-2xl text-white">PropReel</span>
          </Link>
        </div>

        <div className="card-dark p-8">
          <h1 className="text-2xl font-bold text-white text-center mb-2">
            {bundle ? 'Buy your 12-month bundle' : 'Top Up Credits'}
          </h1>
          <p className="text-ink-400 text-center mb-6">
            {bundle ? `${bundle.credits.toLocaleString('en-ZA')} credits, valid for ${BUNDLE_MONTHS} months` : `Add ${topupAmount} ⚡ to your account`}
          </p>

          {/* Order Summary */}
          <div className="bg-ink-800/50 rounded-xl p-4 mb-6">
            <div className="flex items-center justify-between py-2 border-b border-white/5">
              <span className="text-ink-400 text-sm">{bundle ? `${bundle.name} bundle` : 'Credit top-up'}</span>
              <span className="text-white font-medium">
                {bundle
                  ? `${bundle.credits.toLocaleString('en-ZA')} credits`
                  : `${topupAmount} ⚡ × R${CREDIT_PACK_RAND.toFixed(2)}`}
              </span>
            </div>
            {bundle && (
              <div className="flex items-center justify-between py-2 border-b border-white/5">
                <span className="text-ink-400 text-sm">Valid for</span>
                <span className="text-white font-medium">{BUNDLE_MONTHS} months, once off</span>
              </div>
            )}
            <div className="flex items-center justify-between py-2">
              <span className="text-white font-semibold">Total</span>
              <span className="text-2xl font-bold text-purple-400">{formatZar(chargeZar)}</span>
            </div>
            <p className="text-xs text-ink-500 mt-2">
              All prices include VAT{bundle ? ' · billed once for 12 months' : ''}
            </p>
          </div>

          {/* Payment Button */}
          <button
            onClick={handlePaystack}
            disabled={processing || loading}
            className="btn btn-primary w-full text-lg py-4 mb-4"
          >
            {processing ? (
              <><div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" /> Processing...</>
            ) : (
              <><CreditCard className="w-5 h-5" /> Continue to secure checkout</>
            )}
          </button>

          {/* Security Badges */}
          <div className="flex items-center justify-center gap-4 text-xs text-ink-500">
            <span className="flex items-center gap-1"><Lock className="w-3 h-3" /> Secure Payment</span>
            <span className="flex items-center gap-1"><Shield className="w-3 h-3" /> PCI Compliant</span>
          </div>

          {/* Refund Policy */}
          <div className="mt-6 p-3 bg-ink-800/30 rounded-lg">
            <p className="text-xs text-ink-400 text-center">
              <strong className="text-ink-300">Credit policy:</strong> {CREDIT_EXPIRY_RULE}{' '}
              {CREDIT_SPEND_RULE}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
