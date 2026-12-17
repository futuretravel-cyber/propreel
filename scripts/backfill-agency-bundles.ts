/**
 * Backfill purchasedBundles for users who bought an Agency or Brokerage bundle
 * before recordPurchasedBundle() existed.
 *
 * The SA and International sites share one DynamoDB database, so this one
 * script handles both bundle ladders:
 *   SA:            BUNDLE_2000 (Agency), BUNDLE_5000 (Brokerage)
 *   International: BUNDLE_1250 (Agency), BUNDLE_3200 (Brokerage)
 *
 * Evidence comes from the credit ledger (TABLES.CREDIT_TRANSACTIONS):
 *   - metadata.bundle_id is one of the four Agency/Brokerage ids
 *   - or metadata.bundle_name / description names an Agency or Brokerage bundle
 *
 * Dry-run by default:
 *   npx tsx scripts/backfill-agency-bundles.ts
 * Apply:
 *   npx tsx scripts/backfill-agency-bundles.ts --apply
 */
import { scanAll, updateItem, TABLES } from '../lib/db';

const APPLY = process.argv.includes('--apply');

const AGENCY_BUNDLE_IDS = new Set([
  'BUNDLE_2000', // SA Agency
  'BUNDLE_5000', // SA Brokerage
  'BUNDLE_1250', // International Agency
  'BUNDLE_3200', // International Brokerage
]);

const AGENCY_BUNDLE_NAMES = new Set(['agency', 'brokerage']);

interface BundleEvidence {
  id: string | null;
  name: 'agency' | 'brokerage' | null;
  intlHint: boolean;
  source: string;
}

interface UserRow {
  id: string;
  email?: string;
  signupSite?: 'ZA' | 'INTL';
  purchasedBundles?: string[];
  agencyId?: string | null;
}

function detectAgencyBundle(txn: any): BundleEvidence | null {
  const meta = txn?.metadata || {};
  const rawId = meta.bundle_id == null ? '' : String(meta.bundle_id).trim();
  if (AGENCY_BUNDLE_IDS.has(rawId)) {
    return {
      id: rawId,
      name: null,
      intlHint: rawId === 'BUNDLE_1250' || rawId === 'BUNDLE_3200',
      source: `metadata.bundle_id=${rawId}`,
    };
  }

  const rawName = String(meta.bundle_name || '').trim().toLowerCase();
  const description = String(txn?.description || '');
  const descMatch = description.match(/\b(Agency|Brokerage)\s+bundle\b/i);
  const name = AGENCY_BUNDLE_NAMES.has(rawName)
    ? (rawName as 'agency' | 'brokerage')
    : descMatch
      ? (descMatch[1].toLowerCase() as 'agency' | 'brokerage')
      : null;
  if (!name) return null;

  const provider = String(meta.provider || meta.via || '').toLowerCase();
  const intlHint =
    provider === 'creem' ||
    !!meta.creemCheckoutId ||
    !!meta.creemOrderId ||
    /\$\s*\d/.test(description);

  return {
    id: null,
    name,
    intlHint,
    source: rawName ? `metadata.bundle_name=${meta.bundle_name}` : `description=${description}`,
  };
}

function resolveBundleId(evidence: BundleEvidence, user: UserRow): string | null {
  if (evidence.id) return evidence.id;
  if (!evidence.name) return null;
  const intl = evidence.intlHint || user.signupSite === 'INTL';
  if (evidence.name === 'agency') return intl ? 'BUNDLE_1250' : 'BUNDLE_2000';
  return intl ? 'BUNDLE_3200' : 'BUNDLE_5000';
}

async function main() {
  const [txns, users] = await Promise.all([
    scanAll<any>(TABLES.CREDIT_TRANSACTIONS),
    scanAll<UserRow>(TABLES.USERS),
  ]);

  const usersById = new Map(users.map((u) => [u.id, u]));
  const evidenceByUser = new Map<string, Map<string, BundleEvidence>>();

  for (const txn of txns) {
    if (!txn?.userId) continue;
    if (Number(txn.amount) <= 0) continue; // purchases only, not refunds/deductions
    const evidence = detectAgencyBundle(txn);
    if (!evidence) continue;
    const user = usersById.get(txn.userId);
    if (!user) continue;
    const bundleId = resolveBundleId(evidence, user);
    if (!bundleId) continue;
    const map = evidenceByUser.get(txn.userId) || new Map<string, BundleEvidence>();
    if (!map.has(bundleId)) map.set(bundleId, evidence);
    evidenceByUser.set(txn.userId, map);
  }

  const matched = [...evidenceByUser.entries()]
    .map(([userId, evidenceMap]) => ({ user: usersById.get(userId)!, evidenceMap }))
    .filter((entry) => !!entry.user)
    .sort((a, b) => String(a.user.email || a.user.id).localeCompare(String(b.user.email || b.user.id)));

  console.log(
    `Scanned ${txns.length} credit transactions and ${users.length} users. ` +
    `Found ${matched.length} Agency/Brokerage bundle buyer(s)${APPLY ? ' (APPLY)' : ' (dry run)'}.`
  );

  let alreadyMarked = 0;
  let toUpdate = 0;

  for (const { user, evidenceMap } of matched) {
    const current = Array.isArray(user.purchasedBundles) ? user.purchasedBundles : [];
    const bundleIds = [...evidenceMap.keys()].sort();
    const missing = bundleIds.filter((id) => !current.includes(id));
    const merged = [...current, ...missing];

    if (missing.length === 0) {
      alreadyMarked += 1;
      console.log(`  already marked  ${user.email || user.id} — ${bundleIds.join(', ')}`);
      continue;
    }

    toUpdate += 1;
    const details = bundleIds
      .map((id) => `${id} (${evidenceMap.get(id)?.source || 'ledger'})`)
      .join('; ');
    console.log(
      `  ${APPLY ? 'marking' : 'would mark'}  ${user.email || user.id} — ` +
      `add ${missing.join(', ')}; current [${current.join(', ') || 'none'}]` +
      `${user.agencyId ? '; already in an agency' : ''} — ${details}`
    );

    if (APPLY) {
      await updateItem(TABLES.USERS, { id: user.id }, { purchasedBundles: merged });
    }
  }

  console.log(
    `\n${APPLY ? 'Applied' : 'Dry run'}: ${matched.length} buyer(s), ` +
    `${toUpdate} ${APPLY ? 'updated' : 'to update'}, ${alreadyMarked} already marked.`
  );
  if (!APPLY) {
    console.log('Nothing written. Re-run with --apply to mark these users.');
  }
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
