/**
 * Row-normalisation probe for the Phase-3 "frozen presign" fix
 * (docs/uploads-origin-isolation.md §5, lib/s3Urls.ts).
 *
 * Asserts the three properties that were broken for edge-hosted URLs:
 *   1. parseObjectUrl understands the media origin (uploads/cdn hosts);
 *   2. rawS3Url writes the CANONICAL bucket form with the query stripped —
 *      never an edge host, never an expiring signature;
 *   3. signS3Url re-signs such rows on every read (repairing any row that
 *      already holds a frozen edge presign), and toEdgeUrl rehosts it.
 *
 * Usage: set -a; source .env; set +a; npx tsx scripts/_edge_row_probe.ts
 */
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { parseObjectUrl, rawS3Url, signS3Url, toEdgeUrl, signProjectUrls } from '../lib/s3Urls';
import { safeUser } from '../api/users';
import { checkResponseBody, checkProbeProject, rowViolations } from '../lib/mediaAudit';

const REGION = process.env.AWS_REGION || 'af-south-1';
const RAW = process.env.AWS_S3_RAW_BUCKET || 'propreel-raw-assets';
const OUT = process.env.AWS_S3_OUTPUT_BUCKET || 'propreel-video-outputs-sa';
const RAW_EDGE = 'uploads.propreel.co.za';
const OUT_EDGE = 'cdn.propreel.co.za';

process.env.EDGE_RAW_HOST = RAW_EDGE;
process.env.EDGE_CDN_HOST = OUT_EDGE;

const s3 = new S3Client({
  region: REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
  },
});

const results: { name: string; ok: boolean; detail: string }[] = [];
function check(name: string, ok: boolean, detail: string) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  —  ${detail}`);
}

const RAW_KEY = `uploads/_phase3/probe-${Date.now()}.txt`;
const OUT_KEY = `phase3/probe-${Date.now()}.txt`;
const BODY = 'phase3-row-probe';

async function main() {
  await s3.send(new PutObjectCommand({ Bucket: RAW, Key: RAW_KEY, Body: BODY, ContentType: 'text/plain' }));
  await s3.send(new PutObjectCommand({ Bucket: OUT, Key: OUT_KEY, Body: BODY, ContentType: 'text/plain' }));
  const bucketRaw = `https://${RAW}.s3.${REGION}.amazonaws.com/${RAW_KEY}`;
  const bucketOut = `https://${OUT}.s3.${REGION}.amazonaws.com/${OUT_KEY}`;

  try {
    // ── what the API hands the browser today (Phase 2) ────────────────
    const signedForClient = toEdgeUrl((await signS3Url(bucketRaw)) as string);
    check('boundary hands out an edge URL', new URL(signedForClient).hostname === RAW_EDGE, signedForClient.split('?')[0]);
    check('boundary URL carries a presign', /\?X-Amz-/.test(signedForClient), 'query present');

    // ── 1) the media origin parses like the bucket host ───────────────
    const parsedEdge = parseObjectUrl(signedForClient);
    check('parseObjectUrl(edge) → bucket+key', parsedEdge?.bucket === RAW && parsedEdge?.key === RAW_KEY, JSON.stringify(parsedEdge));
    const parsedCdn = parseObjectUrl(`https://${OUT_EDGE}/${OUT_KEY}?X-Amz-Expires=604800`);
    check('parseObjectUrl(cdn) → output bucket', parsedCdn?.bucket === OUT && parsedCdn?.key === OUT_KEY, JSON.stringify(parsedCdn));
    check('foreign host still rejected', parseObjectUrl('https://evil.example.com/x.jpg') === null, 'null');

    // ── 2) what gets PERSISTED is canonical + unsigned ────────────────
    const stored = rawS3Url(signedForClient) as string;
    check('rawS3Url(edge) → bucket host', stored === bucketRaw, stored);
    check('rawS3Url strips the signature', !stored.includes('?'), stored);
    check('rawS3Url(bucket input) unchanged', rawS3Url(`${bucketOut}?X-Amz-Signature=abc`) === bucketOut, rawS3Url(`${bucketOut}?X-Amz-Signature=abc`) as string);
    check('rawS3Url(external URL) untouched', rawS3Url('https://photos.example.co.za/a.jpg?sig=1') === 'https://photos.example.co.za/a.jpg?sig=1', 'passthrough');

    // ── 3) such rows re-sign on read (this is the repair path) ────────
    const resigned = (await signS3Url(stored)) as string;
    check('read: edge/bucket row re-signed for the bucket host', resigned.startsWith(bucketRaw + '?'), resigned.split('?')[0]);
    const rehosted = toEdgeUrl(resigned);
    check('read: rehosted back to the media origin', new URL(rehosted).hostname === RAW_EDGE, rehosted.split('?')[0]);

    // A row that ALREADY holds a frozen edge presign self-heals: whatever
    // signature it stores — even one that has expired or been mangled — the
    // read path mints a new one instead of passing the stored query through.
    const frozenBroken = signedForClient.replace(/X-Amz-Signature=[^&]+/, 'X-Amz-Signature=deadbeef');
    const healed = toEdgeUrl((await signS3Url(frozenBroken)) as string);
    check('frozen row is re-signed, not passed through', /X-Amz-Signature=/.test(healed) && !healed.includes('deadbeef'), healed.includes('deadbeef') ? 'stored query passed through' : 'fresh signature');

    const live = await fetch(healed);
    check('freshly signed edge URL serves 200', live.status === 200, `status ${live.status}`);

    // ── signProjectUrls: a project written from edge inputs comes back edge ──
    const project = await signProjectUrls({
      videoUrl: bucketOut,
      thumbnailUrl: `https://${OUT_EDGE}/${OUT_KEY}?X-Amz-Expires=604800`,
      photos: [signedForClient],
    });
    check('project.videoUrl rehosted', new URL(project.videoUrl as string).hostname === OUT_EDGE, project.videoUrl as string);
    check('project.thumbnailUrl (edge row) re-signed', (project.thumbnailUrl as string).startsWith(`https://${OUT_EDGE}/${OUT_KEY}?`) && /X-Amz-Expires=3600/.test(project.thumbnailUrl as string), (project.thumbnailUrl as string).split('?')[0]);
    check('project.photos (edge row) rehosted', new URL(project.photos![0]).hostname === RAW_EDGE, project.photos![0].split('?')[0]);

    // ── the user read boundary re-signs avatar + branding media ────────
    const asUser = await safeUser({
      id: 'usr_probe',
      email: 'probe@invalid.test',
      passwordHash: 'scrypt$16384$salt$hash',
      emailConfirmToken: 'secret',
      avatarUrl: bucketRaw,
      agentProfiles: [
        { id: 'ap_1', profileName: 'A', photoUrl: signedForClient.replace(/X-Amz-Signature=[^&]+/, 'X-Amz-Signature=deadbeef'), logoUrl: `${bucketOut}?X-Amz-Signature=stale` },
        { id: 'ap_2', profileName: 'B', logoUrl: 'https://example.com/logo.png' },
      ],
      invoices: [
        { invoiceNumber: 'PR-20261216-AL1JI6LH', url: `https://${RAW}.s3.${REGION}.amazonaws.com/invoices/usr_probe/PR-20261216-AL1JI6LH.pdf`, amountZar: 100, paidAt: '2026-12-16', reference: 'ref' },
        { invoiceNumber: 'PR-EXT', url: 'https://example.com/invoice.pdf', amountZar: 100, paidAt: '2026-12-16', reference: 'ref' },
      ],
    });
    check('safeUser strips secrets', asUser.passwordHash === undefined && asUser.emailConfirmToken === undefined, 'passwordHash/emailConfirmToken gone');
    check('safeUser signs avatarUrl', new URL(asUser.avatarUrl).hostname === RAW_EDGE && /X-Amz-/.test(asUser.avatarUrl), asUser.avatarUrl.split('?')[0]);
    check('safeUser re-signs a frozen branding photo', new URL(asUser.agentProfiles[0].photoUrl).hostname === RAW_EDGE && !asUser.agentProfiles[0].photoUrl.includes('deadbeef'), asUser.agentProfiles[0].photoUrl.split('?')[0]);
    check('safeUser signs branding logo + strips stale signature', new URL(asUser.agentProfiles[0].logoUrl).hostname === OUT_EDGE && !/stale/.test(asUser.agentProfiles[0].logoUrl), asUser.agentProfiles[0].logoUrl.split('?')[0]);
    check('safeUser leaves external branding URLs alone', asUser.agentProfiles[1].logoUrl === 'https://example.com/logo.png', asUser.agentProfiles[1].logoUrl);
    check('safeUser signs invoice PDF url', new URL(asUser.invoices[0].url).hostname === RAW_EDGE && /X-Amz-/.test(asUser.invoices[0].url), asUser.invoices[0].url.split('?')[0]);
    check('safeUser leaves external invoice URLs alone', asUser.invoices[1].url === 'https://example.com/invoice.pdf', asUser.invoices[1].url);
    check('safeUser response carries no bucket hostname', checkResponseBody('probe:user', JSON.stringify(asUser)).ok === true, 'no bucket hostname');
    check('safeUser(null) stays null', (await safeUser(null)) === null, 'null');

    // ── env OFF → rollback semantics: edge URLs stop parsing ──────────
    delete process.env.EDGE_RAW_HOST;
    delete process.env.EDGE_CDN_HOST;
    check('env-off: parseObjectUrl(edge) → null', parseObjectUrl(signedForClient) === null, 'null');
    check('env-off: rawS3Url(edge) no-op', rawS3Url(signedForClient) === signedForClient, 'unchanged');
    const offSign = (await signS3Url(bucketRaw)) as string;
    check('env-off: toEdgeUrl still a no-op', toEdgeUrl(offSign) === offSign, 'identical');

    // ── the selftest's media assertions fail when they should ────────
    // Pure checks (lib/mediaAudit) fed poisoned inputs: a bucket hostname
    // in a response body, a row that keeps a signed URL, a probe project
    // that comes back unsigned. A check that can't fail is worthless.
    process.env.EDGE_RAW_HOST = RAW_EDGE;
    process.env.EDGE_CDN_HOST = OUT_EDGE;

    const cleanBody = JSON.stringify({ success: true, videoUrl: signedForClient });
    check('audit: clean body passes', checkResponseBody('t', cleanBody).ok === true, 'no bucket hostname');

    const leakedBody = JSON.stringify({ videoUrl: `${bucketOut}?X-Amz-Signature=abc` });
    const leakCheck = checkResponseBody('t', leakedBody);
    check('audit: bucket hostname in body FAILS', leakCheck.ok === false && /bucket hostname/.test(leakCheck.detail), leakCheck.detail);

    const signedRow = { videoUrl: `${bucketOut}?X-Amz-Signature=abc` };
    const signedViolation = rowViolations('p', signedRow);
    check('audit: row keeping a signed URL FAILS', signedViolation.length === 1 && /keeps a signed URL/.test(signedViolation[0]), signedViolation[0] || 'no violation');

    const edgeRow = { videoUrl: `https://${OUT_EDGE}/${OUT_KEY}` };
    const edgeViolation = rowViolations('p', edgeRow);
    check('audit: row stored on media origin FAILS', edgeViolation.length === 1 && /stored on the media origin/.test(edgeViolation[0]), edgeViolation[0] || 'no violation');

    const externalRow = { photos: ['https://photos.example.co.za/a.jpg'] };
    check('audit: external row URL ignored', rowViolations('p', externalRow).length === 0, 'no violation');

    const probeBody = JSON.stringify({
      projects: [{ id: 'prj_x', photos: [signedForClient], videoUrl: signedForClient, thumbnailUrl: signedForClient }],
    });
    check('audit: probe project signed+edged passes', checkProbeProject('t', probeBody, 'prj_x').ok === true, 'signed on media origin');

    const unsignedProbe = JSON.stringify({
      projects: [{ id: 'prj_x', photos: [bucketRaw], videoUrl: bucketOut, thumbnailUrl: bucketOut }],
    });
    const probeCheck = checkProbeProject('t', unsignedProbe, 'prj_x');
    check('audit: probe project unsigned FAILS', probeCheck.ok === false && /not signed/.test(probeCheck.detail), probeCheck.detail);

    const missingProbe = checkProbeProject('t', JSON.stringify({ projects: [] }), 'prj_x');
    check('audit: probe project missing FAILS', missingProbe.ok === false && /missing/.test(missingProbe.detail), missingProbe.detail);
  } finally {
    await s3.send(new DeleteObjectCommand({ Bucket: RAW, Key: RAW_KEY })).catch(() => {});
    await s3.send(new DeleteObjectCommand({ Bucket: OUT, Key: OUT_KEY })).catch(() => {});
    console.log('cleanup: probe objects deleted');
  }

  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} PASS`);
  if (failed.length) {
    failed.forEach(f => console.log(`  FAILED: ${f.name} — ${f.detail}`));
    process.exit(1);
  }
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
