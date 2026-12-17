import { Link } from 'react-router-dom';
import { Building2 } from 'lucide-react';

/**
 * Shown when a signed-in user opens an Agency route without an Agency or
 * Brokerage bundle. Gives a clear next step instead of a silent redirect.
 */
export default function AgencyBundleRequired({ standalone = false }: { standalone?: boolean }) {
  const card = (
    <div className="card-dark p-8 max-w-md w-full text-center">
      <div className="w-14 h-14 rounded-full bg-purple-500/20 flex items-center justify-center mx-auto mb-4">
        <Building2 className="w-7 h-7 text-purple-400" />
      </div>
      <h1 className="text-2xl font-bold text-white mb-2">Agency bundle required</h1>
      <p className="text-ink-400 text-sm mb-6">
        You need the Agency or Brokerage bundle to set up and manage an agency.
      </p>
      <Link to="/pricing" className="btn btn-primary w-full">Buy the Agency or Brokerage bundle</Link>
      <Link to="/dashboard" className="btn btn-secondary w-full mt-3">Back to Dashboard</Link>
    </div>
  );

  if (standalone) {
    return (
      <div className="min-h-screen bg-ink-950 flex items-center justify-center p-4">
        {card}
      </div>
    );
  }

  return <div className="flex justify-center py-8">{card}</div>;
}
