import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { formatZar } from '../lib/utils';
import { CREDIT_PACK_RAND } from '../lib/constants';
import { AI_DISCLAIMER_TEXT } from '../lib/aiDisclaimer';
import { startTopupCheckout } from '../lib/topupCheckout';

// Fixed top-up packs (1 ⚡ = R1,00; checkout via Paystack hosted page). Shared
// by the Billing → Top-ups tab and the Credits tab (just before Custom top-up).
const TOPUP_PACKS = [
  { credits: 50 },
  { credits: 100, popular: true },
  { credits: 200 },
  { credits: 250 },
  { credits: 500 },
];

export default function TopupCredits({ showDisclaimer = false }: { showDisclaimer?: boolean }) {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [purchasing, setPurchasing] = useState(false);

  const buyCredits = async (credits: number) => {
    if (!user) { toast.error('Please sign in first'); return; }
    setPurchasing(true);
    try {
      const url = await startTopupCheckout(user, credits, confirm);
      if (url) window.location.href = url;
      else setPurchasing(false);
    } catch (e: any) {
      toast.error(e.message || 'Payment failed');
      setPurchasing(false);
    }
  };

  return (
    <div className="card-dark p-6">
      <h3 className="font-semibold text-white mb-2">Top-up credits</h3>
      <p className="text-ink-400 text-sm mb-4">
        Top-ups cost {formatZar(CREDIT_PACK_RAND)} per credit.
        Checkout is secured by Paystack and credits land the moment payment clears.
      </p>
      {showDisclaimer && (
        <div className="mb-6 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3" role="note">
          <p className="text-xs font-semibold text-amber-300 mb-1">AI-generated content notice</p>
          <p className="text-xs text-ink-400 leading-relaxed">{AI_DISCLAIMER_TEXT}</p>
        </div>
      )}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {TOPUP_PACKS.map(b => (
          <div key={b.credits} className={`relative rounded-xl p-6 text-center transition ${b.popular ? 'bg-gradient-to-b from-purple-950/80 to-ink-900 border-2 border-purple-500/50' : 'bg-ink-800/50 border border-white/5'}`}>
            {b.popular && <div className="absolute -top-3 left-1/2 -translate-x-1/2 badge badge-brand">Most popular</div>}
            <p className="text-3xl font-black text-white">{b.credits}</p>
            <p className="text-sm text-ink-400">credits</p>
            <div className="my-4">
              <p className="text-2xl font-bold text-purple-400">{formatZar(b.credits * CREDIT_PACK_RAND)}</p>
            </div>
            <button onClick={() => buyCredits(b.credits)} disabled={purchasing} className={`btn w-full ${b.popular ? 'btn-primary' : 'btn-secondary'}`}>
              {purchasing ? 'Redirecting…' : 'Buy Now'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
