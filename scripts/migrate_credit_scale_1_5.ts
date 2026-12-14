/**
 * One-off: scale every stored credit balance 1.5x for the 2026-12-14 reprice.
 *
 * Why: 1 credit went from R1.50 to R1.00, and every action's credit count moved
 * 1.5x (lib/renderPricing.ts, lib/videoTiers.ts), so the Rand price per action
 * is unchanged. Without this script a wallet holding 500 credits keeps 500
 * credits — worth R500 of work instead of the R750 it was worth yesterday.
 *
 * What it does:
 *   - users:  credits          -> ceil(credits * 1.5)
 *   - users:  agencyPoolCredits -> ceil(agencyPoolCredits * 1.5)
 *   - agencies: poolCredits     -> ceil(poolCredits * 1.5)
 *   - writes a settings marker `credit_scale_1_5_applied` so a second run
 *     refuses to double-scale
 *
 * Ledger rows are history and are NEVER rewritten — their credit counts stay
 * as they were spent. Run this once, at the same time the new prices deploy.
 *
 * Dry-run by default.
 *   npx tsx --env-file=.env.local scripts/migrate_credit_scale_1_5.ts
 *   npx tsx --env-file=.env.local scripts/migrate_credit_scale_1_5.ts --apply
 */
import { scanAll, getItem, putItem, updateItem, TABLES } from '../lib/db';

const APPLY = process.argv.includes('--apply');
const MARKER = 'credit_scale_1_5_applied';
const SCALE = 1.5;

interface UserRow {
  id: string;
  email?: string;
  credits?: number;
  agencyPoolCredits?: number;
}
interface AgencyRow {
  id: string;
  poolCredits?: number;
}

const scaled = (n: number) => Math.ceil(n * SCALE);

async function main() {
  const done = await getItem<{ id: string; appliedAt?: string }>(TABLES.SETTINGS, { id: MARKER });
  if (done) {
    console.log(`Already applied at ${done.appliedAt ?? 'unknown'} — nothing to do.`);
    return;
  }

  let users = 0, userCredits = 0, pools = 0, agencies = 0;

  const rows = await scanAll<UserRow>(TABLES.USERS);
  for (const u of rows) {
    if (!u?.id) continue;
    const credits = Number(u.credits ?? 0);
    const pool = Number(u.agencyPoolCredits ?? 0);
    if (!(credits > 0) && !(pool > 0)) continue;
    const updates: Record<string, number> = {};
    if (credits > 0) {
      updates.credits = scaled(credits);
      userCredits += credits;
      users += 1;
    }
    if (pool > 0) {
      updates.agencyPoolCredits = scaled(pool);
      pools += 1;
    }
    if (APPLY) await updateItem(TABLES.USERS, { id: u.id }, updates);
    if (credits > 0) {
      console.log(`${APPLY ? 'scaled' : 'would scale'} ${u.email ?? u.id}: ${credits} → ${scaled(credits)}` +
        (pool > 0 ? `, pool ${pool} → ${scaled(pool)}` : ''));
    }
  }

  const agencyRows = await scanAll<AgencyRow>(TABLES.AGENCIES);
  for (const a of agencyRows) {
    if (!a?.id) continue;
    const pool = Number(a.poolCredits ?? 0);
    if (!(pool > 0)) continue;
    agencies += 1;
    if (APPLY) await updateItem(TABLES.AGENCIES, { id: a.id }, { poolCredits: scaled(pool) });
    console.log(`${APPLY ? 'scaled' : 'would scale'} agency ${a.id} pool: ${pool} → ${scaled(pool)}`);
  }

  console.log(
    `\n${APPLY ? 'Applied' : 'Dry run'}: ${users} users (${userCredits} credits), ` +
    `${pools} user pools, ${agencies} agencies.`
  );
  if (APPLY) {
    await putItem(TABLES.SETTINGS, {
      id: MARKER,
      appliedAt: new Date().toISOString(),
      scale: SCALE,
      users,
      agencies,
    });
    console.log('Marker written.');
  } else {
    console.log('Nothing written. Re-run with --apply to scale the balances.');
  }
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
