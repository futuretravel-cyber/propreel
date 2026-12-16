/**
 * Backfill signupSite for accounts created before the marker existed.
 *
 * Dry-run by default:
 *   npx tsx scripts/backfill-signup-site.ts
 * Apply the decisions:
 *   npx tsx scripts/backfill-signup-site.ts --apply
 *
 * Evidence used:
 * - Known platform admins -> ZA (never locked out)
 * - Email-confirm redirect host -> propreel.net is INTL; propreel.co.za is ZA
 * - ZAR invoice or "Credit purchase: R..." ledger row -> ZA
 * - USD invoice, Creem ledger row, or "Credit purchase: $..." -> INTL
 * - Payment page visit near signup: SA bundle IDs or ZAR plan prices -> ZA;
 *   international bundle IDs or USD plan prices -> INTL
 * - Created before the international site launch -> ZA
 * - Any other post-launch legacy row with no SA evidence -> INTL
 *   (protects the SA site; review the dry-run list before applying)
 */
import { scanAll, updateItem, TABLES } from '../lib/db';
import { BUNDLES } from '../lib/bundles';
import { INTL_SITE_LAUNCH_MS, isSaAdmin } from '../lib/siteAccess';

const APPLY = process.argv.includes('--apply');

// Root lib/bundles.ts (Rand) vs Propreel International/lib/bundles.ts (USD).
const SA_BUNDLE_IDS = new Set(BUNDLES.map(b => b.id));
const INTL_BUNDLE_IDS = new Set(['BUNDLE_110', 'BUNDLE_290', 'BUNDLE_600', 'BUNDLE_1250', 'BUNDLE_3200']);
const SA_PLAN_PRICES = new Set([129, 589, 1270, 5000]);
const INTL_PLAN_PRICES = new Set([9, 39, 79, 299]);

type Site = 'ZA' | 'INTL';

function siteFromRedirect(redirect: unknown): Site | null {
  if (typeof redirect !== 'string' || !redirect) return null;
  try {
    const host = new URL(redirect).hostname.toLowerCase();
    if (host === 'propreel.net' || host.endsWith('.propreel.net')) return 'INTL';
    if (host === 'propreel.co.za' || host.endsWith('.propreel.co.za')) return 'ZA';
  } catch { /* not a URL */ }
  return null;
}

/** Classify a /payment page path by its bundle id or plan price. */
function siteFromPaymentPath(path: unknown): Site | null {
  if (typeof path !== 'string' || !path.startsWith('/payment')) return null;
  try {
    const url = new URL(path, 'https://placeholder.local');
    if (url.pathname !== '/payment') return null;
    const bundle = url.searchParams.get('bundle');
    if (bundle) {
      if (INTL_BUNDLE_IDS.has(bundle)) return 'INTL';
      if (SA_BUNDLE_IDS.has(bundle)) return 'ZA';
    }
    const price = Number(url.searchParams.get('price'));
    if (url.searchParams.get('plan') && Number.isFinite(price) && price > 0) {
      if (SA_PLAN_PRICES.has(price)) return 'ZA';
      if (INTL_PLAN_PRICES.has(price)) return 'INTL';
    }
  } catch { /* malformed path */ }
  return null;
}

interface Context {
  redirects: Map<string, string[]>;
  txns: Map<string, any[]>;
  visits: Map<string, any[]>;
}

function classify(user: any, ctx: Context): { site: Site; reason: string } {
  if (isSaAdmin(user)) return { site: 'ZA', reason: 'platform admin' };

  const redirects = ctx.redirects.get(user.id) || [];
  for (const r of redirects) {
    const site = siteFromRedirect(r);
    if (site === 'INTL') return { site: 'INTL', reason: 'confirm/redirect to propreel.net' };
    if (site === 'ZA') return { site: 'ZA', reason: 'confirm/redirect to propreel.co.za' };
  }

  const invoices = Array.isArray(user.invoices) ? user.invoices : [];
  if (invoices.some((inv: any) => typeof inv?.amountZar === 'number')) {
    return { site: 'ZA', reason: 'ZAR invoice on file' };
  }
  if (invoices.some((inv: any) => typeof inv?.amountUsd === 'number')) {
    return { site: 'INTL', reason: 'USD invoice on file' };
  }

  const txns = ctx.txns.get(user.id) || [];
  if (txns.some(t =>
    t?.metadata?.provider === 'creem' ||
    t?.metadata?.creemCheckoutId ||
    t?.metadata?.creemOrderId ||
    t?.metadata?.via === 'creem'
  )) {
    return { site: 'INTL', reason: 'Creem payment history' };
  }
  if (txns.some(t => /^Credit purchase: R\d/.test(String(t?.description || '')))) {
    return { site: 'ZA', reason: 'ZAR credit purchase history' };
  }
  if (txns.some(t => /^Credit purchase: \$/.test(String(t?.description || '')))) {
    return { site: 'INTL', reason: 'USD credit purchase history' };
  }

  const visits = (ctx.visits.get(user.id) || [])
    .slice()
    .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  for (const v of visits) {
    const site = siteFromPaymentPath(v?.path);
    if (site === 'INTL') return { site: 'INTL', reason: 'international bundle checkout path' };
    if (site === 'ZA') return { site: 'ZA', reason: 'SA bundle/plan checkout path' };
  }

  const created = Date.parse(String(user.createdAt || ''));
  if (Number.isFinite(created) && created < INTL_SITE_LAUNCH_MS) {
    return { site: 'ZA', reason: 'created before international site launch' };
  }

  return { site: 'INTL', reason: 'post-launch legacy row with no SA evidence' };
}

async function main() {
  const [users, settings, txns, visits] = await Promise.all([
    scanAll<any>(TABLES.USERS, { maxItems: 5000 }),
    scanAll<any>(TABLES.SETTINGS, { maxItems: 20000 }),
    scanAll<any>(TABLES.CREDIT_TRANSACTIONS, { maxItems: 20000 }),
    scanAll<any>(TABLES.SITE_VISITS, { maxItems: 20000 }),
  ]);

  const ctx: Context = { redirects: new Map(), txns: new Map(), visits: new Map() };
  for (const row of settings) {
    if (row?.userId && typeof row.redirect === 'string') {
      ctx.redirects.set(row.userId, [...(ctx.redirects.get(row.userId) || []), row.redirect]);
    }
  }
  for (const row of txns) {
    if (!row?.userId) continue;
    ctx.txns.set(row.userId, [...(ctx.txns.get(row.userId) || []), row]);
  }
  for (const row of visits) {
    if (!row?.userId) continue;
    ctx.visits.set(row.userId, [...(ctx.visits.get(row.userId) || []), row]);
  }

  const pending = users.filter(u => u.signupSite !== 'ZA' && u.signupSite !== 'INTL');
  console.log(`users: ${users.length} total, ${pending.length} without signupSite${APPLY ? ' (APPLY)' : ' (dry run)'}`);

  const planned: Array<{ user: any; site: Site; reason: string }> = [];
  for (const user of pending) {
    const { site, reason } = classify(user, ctx);
    planned.push({ user, site, reason });
    console.log(`  ${site.padEnd(4)} ${user.email} — ${reason}`);
  }

  if (!APPLY) {
    console.log('\nDry run only. Run with --apply to stamp signupSite on these rows.');
    return;
  }
  for (const { user, site } of planned) {
    await updateItem(TABLES.USERS, { id: user.id }, { signupSite: site });
  }
  const za = planned.filter(p => p.site === 'ZA').length;
  const intl = planned.filter(p => p.site === 'INTL').length;
  console.log(`\nApplied: ${za} ZA, ${intl} INTL.`);
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
