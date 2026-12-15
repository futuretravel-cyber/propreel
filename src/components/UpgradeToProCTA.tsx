import { Link } from 'react-router-dom';
import { Crown, Sparkles, ArrowRight, Zap, Video, Image } from 'lucide-react';
import { useCredit } from '../context/AuthContext';
import { BUNDLES, type CreditBundle } from '../../lib/bundles';
import { CREDIT_PACK_RAND } from '../lib/constants';

// Plans are closed (2026-12-14): the upsell is the 900-credit 12-month bundle.
const BUNDLE = BUNDLES.find((pl: CreditBundle) => pl.id === 'BUNDLE_900') ?? BUNDLES[0];

export default function UpgradeToProCTA() {
  const { user } = useCredit();
  const listValue = BUNDLE.credits * CREDIT_PACK_RAND;
  const save = listValue - BUNDLE.zar;

  // Don't show if user is already on Premium or Agency plan
  if (user?.subscription?.planId === 'PREMIUM' || user?.subscription?.planId === 'AGENCY') {
    return null;
  }

  return (
    <div className="card-dark p-6 bg-gradient-to-r from-purple-950/50 to-ink-900 border-purple-500/20">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-yellow-400 to-yellow-600 flex items-center justify-center flex-shrink-0">
            <Crown className="w-6 h-6 text-white" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              More credits, all year
              <Sparkles className="w-4 h-4 text-yellow-400" />
            </h3>
            <p className="text-ink-400 text-sm mt-1">
              One payment for 12 months — render every listing without watching the meter.
            </p>
            <div className="flex flex-wrap gap-3 mt-3">
              <div className="flex items-center gap-1 text-xs text-ink-300">
                <Video className="w-3 h-3 text-purple-400" />
                <span>{BUNDLE.credits.toLocaleString('en-ZA')} ⚡ for 12 months</span>
              </div>
              <div className="flex items-center gap-1 text-xs text-ink-300">
                <Image className="w-3 h-3 text-purple-400" />
                <span>Save R{save.toLocaleString('en-ZA')} against top-ups</span>
              </div>
              <div className="flex items-center gap-1 text-xs text-ink-300">
                <Zap className="w-3 h-3 text-purple-400" />
                <span>R{BUNDLE.zar.toLocaleString('en-ZA')} once — no subscription</span>
              </div>
            </div>
          </div>
        </div>
        <Link to="/pricing" className="btn btn-primary whitespace-nowrap">
          View bundles <ArrowRight className="w-4 h-4" />
        </Link>
      </div>
    </div>
  );
}
