/**
 * Render pricing — SINGLE SOURCE OF TRUTH for what a job costs.
 *
 * The browser used to decide prices (it called /api/credits?action=deduct
 * with an amount it chose). Job tokens move the charge into the mint
 * (POST /api/users?action=job_token), so the server prices the job itself
 * from this table: a modified client can underpay no more than it can
 * overdraw. src/lib/constants.ts re-exports TIERS, so the UI keeps reading
 * exactly the same numbers the server charges.
 *
 * The tier catalog (durations, image allotments, resolutions, engine, credit
 * prices) lives in lib/videoTiers.ts and is re-exported here, so there is one
 * price table, not two.
 *
 * Keep this module dependency-free (pure data) — it is imported by both the
 * Vite bundle and the Vercel functions.
 */

// The tier catalog (durations, images, resolutions, engine, credits) is the
// shared one in lib/videoTiers.ts — re-exported here so every existing
// `import { TIERS } from './renderPricing'` keeps working and reads the single
// source of truth. lib/videoTiers.ts is also imported directly where callers
// need tier helpers (engineForTier, imagesForDuration).
export { TIERS } from './videoTiers';
export type { Tier, TierConfig, VideoEngine } from './videoTiers';
import { TIERS } from './videoTiers';
// Avatar schema vocabulary (2026-10-27 migration). CANONICAL vocabulary only
// here on purpose: this module is shared with the browser, so the legacy alias
// is normalized at the server API boundary instead (lib/legacySchema.ts →
// normalizeJobScope, used by the job-token mint in lib/userRoutes/credits.ts)
// and never enters the shipped bundle (scripts/check-bundle-stealth.mjs).
import { AVATAR_JOB_SCOPE } from './legacySchema';

/**
 * Cash price in Rands charged per credit for TOP-UP PACKS.
 *
 * 2026-12-14: set to 1.00 (the client's call: "1 credit = R1.00" on the SA
 * site, while the international site charges $0.10). Every action's credit
 * count moved 1.5x at the same time (lib/videoTiers.ts, the edit/avatar/
 * narration/social constants below), so a customer pays the SAME Rand price
 * per action as before — the credit is simply a smaller unit. Every wallet
 * balance must be scaled 1.5x at cutover (scripts/migrate_credit_scale_1_5.ts)
 * or stored credits lose a third of their value.
 *
 * Was 1.50 from 2026-10-21 (packs had charged R1.00/credit since launch while
 * the price list assumed R1.50).
 *
 * Money → credits (server, never the browser): api/paystack/initialize and
 * lib/autoTopup multiply credits by this before charging.
 * Credits → money (grants): verify/webhook/autotopup must credit
 * `metadata.credits` (the count), never the paid Rand amount.
 * Client displays (CreditSystemDashboard, EnhancedBilling, PaymentPage)
 * read the same constant so quotes match the charge.
 */
export const CREDIT_PACK_RAND = 1;

/**
 * Black Friday promotion: 15% bonus credits on an account's first purchase of
 * the R200 pack (200 credits at R1.00/credit), between these UTC instants.
 */
export const BLACK_FRIDAY_PACK_CREDITS = 200;
export const BLACK_FRIDAY_BONUS_RATE = 0.15;
export const BLACK_FRIDAY_START_MS = Date.parse('2026-11-27T00:00:00+02:00');
export const BLACK_FRIDAY_END_MS = Date.parse('2027-01-01T00:00:00+02:00');

/** Bonus credits for a pack purchase at `nowMs`, or 0 when it is not eligible. */
export function blackFridayBonusCredits(
  credits: number,
  opts: { nowMs: number; pool?: string; hasPurchased: boolean },
): number {
  const inWindow = opts.nowMs >= BLACK_FRIDAY_START_MS && opts.nowMs < BLACK_FRIDAY_END_MS;
  const eligible = inWindow && opts.pool !== 'agency' && credits === BLACK_FRIDAY_PACK_CREDITS && !opts.hasPurchased;
  return eligible ? Math.round(credits * BLACK_FRIDAY_BONUS_RATE) : 0;
}

/** AI Avatar (FlashHead lip-sync) is billed per 10 seconds of narration —
 *  cost scales linearly with fal + Narakeet per the audio length, so a flat
 *  price bakes in a loss past ~58s. Restored to 2 credits per 10s on
 *  2026-10-19: the R1.50 reprice briefly took it to 1cr (= R1.50/10s vs the
 *  ~R1.37 unit cost ≈ 9% margin — under the 40% floor); 2cr = R3.00/10s ≈
 *  55% margin, which all client copy already stated.
 *  2026-12-14: 3 credits per 10s at R1.00/credit = R3.00/10s — the same Rand
 *  price and the same ~55% margin as before. */
export const FLASHHEAD_CREDITS_PER_10S = 3;
/** Hard cap: no avatar video may bill past 90 seconds of narration. */
export const FLASHHEAD_MAX_SECONDS = 90;
/** Narakeet default reading pace ≈ 145 wpm ≈ 2.4 words/sec. Estimates only
 *  — the actual narakeet_seconds land in the job status after TTS. */
export const NARRATION_WORDS_PER_SEC = 2.4;

export function narrationWordCount(text: string): number {
  return (text || '').trim().split(/\s+/).filter(Boolean).length;
}

export function narrationSecondsForWords(words: number): number {
  return words / NARRATION_WORDS_PER_SEC;
}

export function narrationSecondsForText(text: string): number {
  return narrationSecondsForWords(narrationWordCount(text));
}

/**
 * Price one FlashHead job from its narration length in words. Returns null
 * when the script exceeds the 90-second cap — callers must answer 400 with a
 * clear "shorten the script" message rather than silently truncating.
 */
export function flashheadCreditsForWords(words: number): number | null {
  const seconds = narrationSecondsForWords(words);
  if (seconds > FLASHHEAD_MAX_SECONDS) return null;
  const blocks = Math.max(1, Math.ceil(seconds / 10)); // ≥1 block, i.e. min 2 credits
  return blocks * FLASHHEAD_CREDITS_PER_10S;
}

export function flashheadCreditsForText(text: string): number | null {
  return flashheadCreditsForWords(narrationWordCount(text));
}

/**
 * @deprecated Legacy flat avatar price. Only the job_token mint still reads
 * it — as a fallback for legacy clients that never send their script text.
 * New clients always send voiceover_text and are priced per 10s narration.
 */
export const FLASHHEAD_CREDITS = 12;
/** AI Writer voiceover script (Grok, vision over the uploaded photos).
 *
 *  Cost is driven by the photo count the call attaches (~2k input tokens per
 *  image on fal's OpenRouter Grok route, $2/M in / $6/M out — verified Nov
 *  2026 against a billed 12-image call), so the price scales with the
 *  selected duration: the script rides the tier configs' image allotment.
 *  At R1/credit the flat legacy 1⚡ was breakeven at 60s and a LOSS at 90s
 *  (15 images ⇒ ~R1.08 provider cost). `ceil(duration/30)` restores ≥56%
 *  margin on every length the catalog sells: 30s→1, 50s→2, 60s→2, 90s→3.
 */
export const SCRIPT_CREDITS_PER_30S = 1;
/** @deprecated Legacy flat script price — job_token's fallback when a mint
 *  arrives with no duration at all (stale clients). New clients always send
 *  duration and are priced by scriptCreditsForDuration. */
export const SCRIPT_CREDITS = 1;
/** Number of vision images a tier attaches per duration, by catalog rule of
 *  thumb — used only for legacy mints that carry no duration. */
export function scriptCreditsForDuration(duration: number | null | undefined): number {
  const s = Number(duration);
  if (!Number.isFinite(s) || s <= 0) return SCRIPT_CREDITS; // legacy: flat 1
  // 1 ⚡ per 30 seconds (rounded up), capped at 6⚡ so no script can approach
  // the cost of an Essential 30s render without a deliberate pricing bump.
  return Math.min(6, Math.ceil(s / 30) * SCRIPT_CREDITS_PER_30S);
}
/** Preset image edit (gpt-image-2.5 flare whole-image pass) — fixed price.
 *  Cut from 2 to 1 credit on 2026-12-13, together with the pinned 1920x1080
 *  output size in `_gpt_flare_edit` (modal/app_propreel_minimax.py): the pin
 *  holds the fal cost at the 1920x1080 row (~R0.66) instead of letting a 4K
 *  upload reach ~R1.66, so 1 credit (R1.50) still keeps a wide margin while
 *  an agent pays half as much for a 20-photo listing.
 *  2026-12-14: 2 credits at R1.00/credit = R2.00 per edit — the R1.00 unit
 *  makes a single-credit edit a 21% margin, so the count doubles instead and
 *  the Rand price per edit stays in line. */
export const IMAGE_EDIT_CREDITS = 2;
/** Staging presets price at the same base rate as every other edit since
 *  2026-10-16: all categories run the same whole-image gpt-image-2.5/flare
 *  call, so the old 4-credit Fill-Pro-era premium no longer applies. The
 *  separate constant stays so a future cost-based re-split only edits here
 *  (the mint still decides by presetId via isStagingPreset).
 *  Priced at the same 2 credits as every other edit since 2026-12-14. */
export const STAGING_EDIT_CREDITS = 2;
/** Preset ids priced at the staging rate. Only the staging presets belong
 *  here — they run the gpt-image-2.5 whole-image path (kept in sync with
 *  modal/image_prompts.py categories). Removal presets run the same engine at
 *  the base edit rate, so they are NOT listed; every other preset still
 *  prices at the base edit too. */
export const STAGING_PRESET_IDS = [
  'luxury_modern', 'scandinavian_minimal', 'contemporary_dark', 'coastal_relaxed',
  'family_comfortable', 'luxury_bedroom', 'home_office', 'industrial_loft',
];

export function isStagingPreset(presetId: string | undefined | null): boolean {
  return !!presetId && STAGING_PRESET_IDS.includes(presetId);
}

/** Job scopes the worker accepts a paid single-use token for. Script
 *  (AI Writer voiceover) and now ALSO the text tools (description /
 *  social_post) tokens are charged by job_token but never verify a worker
 *  job — those text generations call the same worker's /generate_text with
 *  the paid token in X-PropReel-Token: the CHARGE is the enforcement point,
 *  priced server-side below, so a modified client cannot choose what it
 *  pays (the old client-sent ?action=deduct amount is gone).
 */
export type JobScope = 'render' | 'avatar' | 'edit' | 'script' | 'description' | 'social_post' | 'social_pack' | 'rerender';
/** AI text tools — fixed prices, previously client constants sent as the
 *  deduct amount; now dollar-priced here so server and UI share one source. */
export const DESCRIPTION_CREDITS = 1;
export const SOCIAL_POST_CREDITS = 3;
/** Full social pack — captions for ALL 7 platforms in one generation
 *  (audit §9). Bundled below 7×SOCIAL_POST_CREDITS because agents market a
 *  listing across every channel, not one platform at a time. */
export const SOCIAL_PACK_CREDITS = 8;

/** Voiceover Translate — the mismatch banner's one-click script rewrite.
 *  Small by design (the LLM call costs a fraction of a cent): 1 credit, the
 *  same as a description. Trial accounts get the first TRIAL_FREE_TRANSLATES
 *  of these FREE (lib/trial.ts) — api/credits.ts checks that allowance at the
 *  deduct, so this price is only ever charged after it runs out. Personal
 *  balance only; never the agency pool. */
export const TRANSLATE_CREDITS = 1;

/** Flat surcharge on an AI render that carries a voiceover (narration on). */
export const NARRATION_CREDITS = 2;

/**
 * Price of re-rolling ONE clip of a review-paused render (Option 2 — the
 * per-clip review step after generation, before assembly).
 *
 * Rule: the clip's own share of the tier price, rounded UP — ceil(credits /
 * images). The tier price already carries assembly/narration/music margin on
 * top of generation, so a generation-only re-roll at the clip's share always
 * clears the 40% floor (Social 30s: ceil(34/6)=6⚡ = R9 vs ~R1.70 COGS;
 * Cinematic 768p: ceil(47/6)=8⚡ vs ~R4.50; Budget 768p: ceil(34/5)=7⚡).
 * ESSENTIAL never pauses for review (local FFmpeg render), so its price is
 * unreachable in practice.
 */
export function rerenderClipCredits(tierId?: string, configIndex?: number): number | null {
  const tier = TIERS.find(t => t.id === String(tierId || '').toUpperCase());
  if (!tier) return null;
  const config = tier.configurations[Number(configIndex)];
  if (typeof config?.credits !== 'number' || typeof config?.images !== 'number' || config.images < 1) return null;
  return Math.max(1, Math.ceil(config.credits / config.images));
}

/**
 * Price one job server-side. Returns null for an unknown tier/config —
 * callers answer 400 rather than guessing (or, worse, charging 0).
 */
export function jobCredits(
  scope: string,
  args: { tier?: string; configIndex?: number; presetId?: string; voiceoverText?: string; voiceover_text?: string; wordCount?: number; duration?: number } = {}
): number | null {
  // `scope` arrives canonical: the job-token mint normalizes the legacy alias
  // server-side before pricing (lib/userRoutes/credits.ts), keeping the alias
  // out of this browser-shared module.
  if (scope === AVATAR_JOB_SCOPE) {
    // Preferred: price from the narration script the client already has.
    // Only when NO script travels with the mint at all (a legacy client) do
    // we fall back to the deprecated flat rate — that fallback delivers no
    // less billing than the pre-change behavior.
    const text = args.voiceoverText ?? args.voiceover_text;
    if (text != null && text.trim()) return flashheadCreditsForText(text);
    if (typeof args.wordCount === 'number') return flashheadCreditsForWords(args.wordCount);
    return FLASHHEAD_CREDITS;
  }
  if (scope === 'script') return scriptCreditsForDuration(args.duration);
  if (scope === 'description') return DESCRIPTION_CREDITS;
  if (scope === 'translate') return TRANSLATE_CREDITS;
  if (scope === 'social_post') return SOCIAL_POST_CREDITS;
  if (scope === 'social_pack') return SOCIAL_PACK_CREDITS;
  if (scope === 'edit') {
    // Every edit category (staging, removal, twilight, photo editor) runs
    // the same whole-image flare pass and prices at the base rate. The
    // presetId split is kept so a future cost-based re-split only edits
    // STAGING_EDIT_CREDITS above.
    return isStagingPreset(args.presetId) ? STAGING_EDIT_CREDITS : IMAGE_EDIT_CREDITS;
  }
  if (scope === 'rerender') return rerenderClipCredits(args.tier, args.configIndex);
  if (scope === 'render') {
    const tier = TIERS.find(t => t.id === String(args.tier || '').toUpperCase());
    if (!tier) return null;
    const config = tier.configurations[Number(args.configIndex)];
    if (typeof config?.credits !== 'number') return null;
    const narrated = !!(args.voiceoverText ?? args.voiceover_text ?? '').trim();
    return config.credits + (narrated ? NARRATION_CREDITS : 0);
  }
  return null;
}
