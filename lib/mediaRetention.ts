/**
 * 30-day media retention — the backend half of the promise the UI makes
 * (RETENTION_NOTICE in src/lib/constants.ts).
 *
 * Runs nightly from the existing process-expired-credits cron (no new
 * serverless function — Vercel Hobby's 12-function cap). Every user media
 * object older than RETENTION_DAYS is permanently deleted:
 *
 *   propreel-video-outputs-sa  renders/ thumbnails/ edited/ upscaled/
 *                              flashhead/ jobs/*.json  (render job payloads)
 *   propreel-raw-assets        uploads/  (photos uploaded from the browser)
 *
 * Deliberately exempt (NOT user media — financial/operational records):
 *   propreel-raw-assets        music/ (admin music library), pnl/,
 *                              invoices/, reports/ (agency PDFs)
 *   propreel-video-outputs-sa  jobs/health/ (fal.ai probe, overwritten)
 *
 * Also exempt: propreel-raw-assets branding/ — the agency logo and the agent
 * photo/company logo. These are the customer's own brand marks, so they are
 * kept for ever (api/music.ts writes them there via purpose:'branding').
 * A brand image uploaded BEFORE that key space existed still sits in
 * uploads/; it is spared while a user, agency or brand-kit row still points
 * at it (agent profile photo/logo, account avatar, agency logo, brand-kit
 * logo). The nightly purge deleted those in uploads/ until this safeguard
 * shipped on 2026-12-14.
 */
import { scanAll, TABLES } from './db';
import { parseObjectUrl } from './s3Urls';

const OUTPUT_BUCKET = process.env.AWS_S3_OUTPUT_BUCKET || 'propreel-video-outputs-sa';
const RAW_BUCKET = process.env.AWS_S3_RAW_BUCKET || 'propreel-raw-assets';
const REGION = process.env.AWS_REGION || 'af-south-1';

/** Keep media for 30 days — keep in sync with RETENTION_DAYS in the frontend. */
export const RETENTION_DAYS = 30;

export interface PurgeResult {
  scanned: number;
  deleted: number;
  errors: number;
  cutoff: string;
}

/** Shared S3 client for the output/raw buckets (creds from the Vercel env). */
export async function s3() {
  const { S3Client } = await import('@aws-sdk/client-s3');
  return new S3Client({
    region: REGION,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
    },
  });
}

/** Only these key families are purgeable in the raw bucket. */
function rawKeyIsUserMedia(key: string): boolean {
  // branding/ never matches: agency and agent logos are kept for ever.
  return key.startsWith('uploads/');
}

/**
 * Keys a user, agency or brand-kit row still points at for its brand images
 * (agent profile photo/logo, account avatar, agency logo, brand-kit logo).
 * Returns null when the rows cannot be read — the caller then skips the raw
 * purge, because deleting a logo we could not check is worse than one late
 * purge. Exported so operator checks can verify the keep set.
 */
export async function referencedBrandingKeys(): Promise<Set<string> | null> {
  const keys = new Set<string>();
  const add = (url: unknown) => {
    if (typeof url !== 'string' || !url) return;
    const obj = parseObjectUrl(url);
    if (obj && obj.bucket === RAW_BUCKET) keys.add(obj.key);
  };
  try {
    // Read every page: a 1 MB scan page can miss the row that points at an
    // older uploads/ logo, and one missed row means a deleted logo. Any scan
    // error throws into catch and returns null, so the raw purge is skipped
    // (fail closed). New logos live under branding/ and are never candidates.
    const users = await scanAll<any>(TABLES.USERS);
    for (const u of users) {
      add(u?.avatarUrl);
      for (const p of Array.isArray(u?.agentProfiles) ? u.agentProfiles : []) {
        add(p?.photoUrl);
        add(p?.logoUrl);
      }
    }
    const agencies = await scanAll<any>(TABLES.AGENCIES);
    for (const a of agencies) {
      add(a?.branding?.logoUrl);
      add(a?.branding?.reportLogoUrl);
    }
    const brandKits = await scanAll<any>(TABLES.BRAND_KITS);
    for (const k of brandKits) {
      add(k?.logoUrl);
    }
    return keys;
  } catch (e: any) {
    console.warn('[media-retention] could not read branding rows:', e?.message || e);
    return null;
  }
}

/** Never purge these key families in the output bucket. */
function outputKeyIsExempt(key: string): boolean {
  return key.startsWith('jobs/health/');
}

async function purgeBucket(opts: {
  bucket: string;
  include: (key: string) => boolean;
  cutoff: number;
  /** Keys that are still in use — never deleted, whatever their age. */
  skip?: Set<string>;
}): Promise<{ scanned: number; deleted: number; errors: number }> {
  const { ListObjectsV2Command, DeleteObjectsCommand } = await import('@aws-sdk/client-s3');
  const client = await s3();
  let scanned = 0;
  let deleted = 0;
  let errors = 0;
  let token: string | undefined;

  do {
    const page = await client.send(new ListObjectsV2Command({
      Bucket: opts.bucket,
      ContinuationToken: token,
      MaxKeys: 1000,
    }));
    const contents = page.Contents || [];
    token = page.IsTruncated ? page.NextContinuationToken : undefined;

    const doomed = contents.filter(o =>
      o.Key &&
      o.LastModified &&
      o.LastModified.getTime() < opts.cutoff &&
      opts.include(o.Key) &&
      !opts.skip?.has(o.Key)
    );
    scanned += contents.length;

    // DeleteObjects batches up to 1000 keys per call.
    for (let i = 0; i < doomed.length; i += 1000) {
      const batch = doomed.slice(i, i + 1000);
      try {
        const res = await client.send(new DeleteObjectsCommand({
          Bucket: opts.bucket,
          Delete: { Objects: batch.map(o => ({ Key: o.Key! })), Quiet: true },
        }));
        deleted += batch.length - (res.Errors?.length || 0);
        errors += res.Errors?.length || 0;
      } catch (err) {
        console.error(`[media-retention] delete batch failed in ${opts.bucket}:`, err);
        errors += batch.length;
      }
    }
  } while (token);

  return { scanned, deleted, errors };
}

/**
 * Delete every user media object in AWS that is older than RETENTION_DAYS.
 * Called nightly; failures are thrown so the cron can record them (the cron
 * wraps each stage independently, so a purge failure never blocks credit
 * expiry or the render reaper).
 */
export async function purgeExpiredMedia(days = RETENTION_DAYS): Promise<PurgeResult> {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const keep = await referencedBrandingKeys();
  if (keep === null) console.warn('[media-retention] raw-bucket purge skipped: branding rows unreadable');
  const [out, raw] = await Promise.all([
    purgeBucket({ bucket: OUTPUT_BUCKET, include: k => !outputKeyIsExempt(k), cutoff }),
    keep === null
      ? Promise.resolve({ scanned: 0, deleted: 0, errors: 0 })
      : purgeBucket({ bucket: RAW_BUCKET, include: rawKeyIsUserMedia, cutoff, skip: keep }),
  ]);
  return {
    scanned: out.scanned + raw.scanned,
    deleted: out.deleted + raw.deleted,
    errors: out.errors + raw.errors,
    cutoff: new Date(cutoff).toISOString(),
  };
}
