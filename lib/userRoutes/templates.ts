/**
 * /api/users — Text Overlay & Templates, user fonts and Brand Kit.
 *
 * Nested under the existing api/users function (the repo sits on Vercel
 * Hobby's 12-function cap, so no new top-level API routes).
 *
 * Every route identifies the caller ONLY from the session cookie and keys all
 * DynamoDB rows with that userId — users can only see their own templates,
 * fonts and brand kit. Built-in presets are returned read-only from
 * PRESET_TEMPLATES and duplicated into the caller's own rows.
 */
import { VercelRequest, VercelResponse } from '@vercel/node';
import { S3Client, PutObjectCommand, HeadObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { getTokenFromRequest, getSessionUser } from '../../lib/auth';
import { TABLES, getItem, putItem, updateItem, queryItems } from '../../lib/db';
import { deleteItem } from '../../lib/db-helpers';
import { rawS3Url, signS3Url, toEdgeUrl, parseObjectUrl } from '../../lib/s3Urls';
import { consumeRateLimit } from '../../lib/rateLimit';
import {
  PRESET_TEMPLATES,
  FREE_TEMPLATE_LIMIT,
  MAX_FONT_BYTES,
  sanitizeLayers,
  sanitizeTemplateName,
  sanitizeCategory,
  sanitizeAspect,
  sanitizeBrandKit,
  type BrandKit,
} from '../textTemplates';

const S3_BUCKET = process.env.AWS_S3_RAW_BUCKET || 'propreel-raw-assets';
const S3_REGION = process.env.AWS_REGION || 'af-south-1';

let s3client: S3Client | null = null;
function s3(): S3Client {
  if (!s3client) {
    s3client = new S3Client({
      region: S3_REGION,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
      },
    });
  }
  return s3client;
}

function rawPublicUrl(key: string): string {
  return `https://${S3_BUCKET}.s3.${S3_REGION}.amazonaws.com/${key}`;
}

function isPaidPlan(user: any): boolean {
  return !!(
    user?.subscription?.status === 'ACTIVE' ||
    user?.role === 'ADMIN' ||
    user?.agencyId
  );
}

async function signedFont(row: any) {
  const signed = (await signS3Url(row.fileUrl, 3600)) || row.fileUrl;
  return { ...row, fileUrl: toEdgeUrl(signed) };
}

async function signedBrandKit(kit: BrandKit) {
  const logo = kit.logoUrl ? toEdgeUrl((await signS3Url(kit.logoUrl, 3600)) || kit.logoUrl) : '';
  return { ...kit, logoUrl: logo || '' };
}

function randomId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

async function listTemplates(req: VercelRequest, res: VercelResponse) {
  const user = await getSessionUser(getTokenFromRequest(req));
  if (!user) return res.status(401).json({ error: 'Sign in to load your templates' });
  const rows = await queryItems<any>(TABLES.TEMPLATES, {
    expression: 'userId = :u',
    values: { ':u': user.id },
  });
  const templates = rows
    .filter(r => r && r.id && r.userId === user.id && r.kind !== 'preset')
    .map(r => ({
      id: r.id,
      name: r.name,
      category: r.category || 'Custom',
      aspectRatio: sanitizeAspect(r.aspectRatio, '9:16'),
      layers: sanitizeLayers(r.layers),
      isDefault: !!r.isDefault,
      isPreset: false,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }))
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  const paid = isPaidPlan(user);
  return res.status(200).json({
    templates,
    presets: PRESET_TEMPLATES,
    isPaid: paid,
    limit: paid ? null : FREE_TEMPLATE_LIMIT,
    used: templates.length,
  });
}

async function saveTemplate(req: VercelRequest, res: VercelResponse) {
  const user = await getSessionUser(getTokenFromRequest(req));
  if (!user) return res.status(401).json({ error: 'Sign in to save templates' });
  const body = req.body || {};
  const name = sanitizeTemplateName(body.name);
  if (!name) return res.status(400).json({ error: 'Enter a template name' });
  const layers = sanitizeLayers(body.layers);
  if (layers.length === 0) return res.status(400).json({ error: 'Add at least one text layer before saving' });
  const category = sanitizeCategory(body.category);
  const aspectRatio = sanitizeAspect(body.aspectRatio, '9:16');
  const now = new Date().toISOString();
  const existingId = typeof body.id === 'string' && body.id ? body.id : '';
  const paid = isPaidPlan(user);

  let existing: any = null;
  if (existingId) {
    existing = await getItem<any>(TABLES.TEMPLATES, { userId: user.id, id: existingId });
    if (!existing) return res.status(404).json({ error: 'Template not found' });
  }
  const own = await queryItems<any>(TABLES.TEMPLATES, {
    expression: 'userId = :u',
    values: { ':u': user.id },
  });
  if (!existing && !paid && own.length >= FREE_TEMPLATE_LIMIT) {
    return res.status(402).json({
      error: `The Free plan saves up to ${FREE_TEMPLATE_LIMIT} templates. Delete one or upgrade to save more.`,
      code: 'TEMPLATE_LIMIT',
      limit: FREE_TEMPLATE_LIMIT,
    });
  }

  const id = existing ? existing.id : randomId('tpl');
  const makeDefault = !!(!!body.isDefault || (!existing && own.length === 0) || (existing?.isDefault && body.isDefault !== false));
  if (makeDefault) {
    for (const row of own) {
      if (row.id !== id && row.isDefault) {
        await updateItem(TABLES.TEMPLATES, { userId: user.id, id: row.id }, { isDefault: false });
      }
    }
  }
  const item = {
    PK: `USER#${user.id}`,
    SK: `TEMPLATE#${id}`,
    userId: user.id,
    id,
    name,
    category,
    aspectRatio,
    layers,
    isDefault: makeDefault,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
  await putItem(TABLES.TEMPLATES, item);
  return res.status(200).json({
    success: true,
    template: { ...item, PK: undefined, SK: undefined },
  });
}

async function duplicateTemplate(req: VercelRequest, res: VercelResponse) {
  const user = await getSessionUser(getTokenFromRequest(req));
  if (!user) return res.status(401).json({ error: 'Sign in to duplicate templates' });
  const body = req.body || {};
  let source: any = null;
  if (body.presetId) {
    const p = PRESET_TEMPLATES.find(x => x.id === body.presetId);
    if (!p) return res.status(404).json({ error: 'Preset not found' });
    source = { ...p, id: undefined, name: p.name, layers: p.layers, userId: user.id, createdAt: undefined, updatedAt: undefined };
  } else if (body.id) {
    const row = await getItem<any>(TABLES.TEMPLATES, { userId: user.id, id: String(body.id) });
    if (!row) return res.status(404).json({ error: 'Template not found' });
    source = row;
  } else {
    return res.status(400).json({ error: 'Provide a template id or presetId' });
  }
  const paid = isPaidPlan(user);
  const own = await queryItems<any>(TABLES.TEMPLATES, {
    expression: 'userId = :u',
    values: { ':u': user.id },
  });
  if (!paid && own.length >= FREE_TEMPLATE_LIMIT) {
    return res.status(402).json({
      error: `The Free plan saves up to ${FREE_TEMPLATE_LIMIT} templates. Delete one or upgrade to save more.`,
      code: 'TEMPLATE_LIMIT',
      limit: FREE_TEMPLATE_LIMIT,
    });
  }
  const name = sanitizeTemplateName(body.name || `Copy of ${source.name}`) || 'New template';
  const id = randomId('tpl');
  const now = new Date().toISOString();
  const item = {
    PK: `USER#${user.id}`,
    SK: `TEMPLATE#${id}`,
    userId: user.id,
    id,
    name,
    category: sanitizeCategory(source.category),
    aspectRatio: sanitizeAspect(source.aspectRatio, '9:16'),
    layers: sanitizeLayers(source.layers),
    isDefault: own.length === 0,
    createdAt: now,
    updatedAt: now,
  };
  await putItem(TABLES.TEMPLATES, item);
  return res.status(200).json({ success: true, template: { ...item, PK: undefined, SK: undefined } });
}

async function renameTemplate(req: VercelRequest, res: VercelResponse) {
  const user = await getSessionUser(getTokenFromRequest(req));
  if (!user) return res.status(401).json({ error: 'Sign in to rename templates' });
  const id = String(req.body?.id || '');
  const name = sanitizeTemplateName(req.body?.name);
  if (!id) return res.status(400).json({ error: 'Missing template id' });
  if (!name) return res.status(400).json({ error: 'Enter a template name' });
  const existing = await getItem<any>(TABLES.TEMPLATES, { userId: user.id, id });
  if (!existing) return res.status(404).json({ error: 'Template not found' });
  await updateItem(TABLES.TEMPLATES, { userId: user.id, id }, { name, updatedAt: new Date().toISOString() });
  return res.status(200).json({ success: true, id, name });
}

async function setDefaultTemplate(req: VercelRequest, res: VercelResponse) {
  const user = await getSessionUser(getTokenFromRequest(req));
  if (!user) return res.status(401).json({ error: 'Sign in to update templates' });
  const id = String(req.body?.id || '');
  if (!id) return res.status(400).json({ error: 'Missing template id' });
  const existing = await getItem<any>(TABLES.TEMPLATES, { userId: user.id, id });
  if (!existing) return res.status(404).json({ error: 'Template not found' });
  const own = await queryItems<any>(TABLES.TEMPLATES, {
    expression: 'userId = :u',
    values: { ':u': user.id },
  });
  const now = new Date().toISOString();
  for (const row of own) {
    if (row.id === id) await updateItem(TABLES.TEMPLATES, { userId: user.id, id }, { isDefault: true, updatedAt: now });
    else if (row.isDefault) await updateItem(TABLES.TEMPLATES, { userId: user.id, id: row.id }, { isDefault: false });
  }
  return res.status(200).json({ success: true, id });
}

async function deleteTemplate(req: VercelRequest, res: VercelResponse) {
  const user = await getSessionUser(getTokenFromRequest(req));
  if (!user) return res.status(401).json({ error: 'Sign in to delete templates' });
  const id = String(req.body?.id || '');
  if (!id) return res.status(400).json({ error: 'Missing template id' });
  const existing = await getItem<any>(TABLES.TEMPLATES, { userId: user.id, id });
  if (!existing) return res.status(404).json({ error: 'Template not found' });
  await deleteItem(TABLES.TEMPLATES, { userId: user.id, id });
  if (existing.isDefault) {
    const remaining = (await queryItems<any>(TABLES.TEMPLATES, {
      expression: 'userId = :u',
      values: { ':u': user.id },
    })).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    if (remaining[0]) {
      await updateItem(TABLES.TEMPLATES, { userId: user.id, id: remaining[0].id }, { isDefault: true });
    }
  }
  return res.status(200).json({ success: true, id });
}

async function listFonts(req: VercelRequest, res: VercelResponse) {
  const user = await getSessionUser(getTokenFromRequest(req));
  if (!user) return res.status(401).json({ error: 'Sign in to load your fonts' });
  const rows = await queryItems<any>(TABLES.USER_FONTS, {
    expression: 'userId = :u',
    values: { ':u': user.id },
  });
  const fonts = await Promise.all(
    rows.filter(r => r && r.userId === user.id && r.id).map(r => signedFont({
      id: r.id,
      familyName: r.familyName,
      fileName: r.fileName,
      fileUrl: r.fileUrl,
      createdAt: r.createdAt,
    }))
  );
  return res.status(200).json({ fonts });
}

const FONT_EXT_TYPE: Record<string, string> = {
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff2: 'font/woff2',
};
const ALLOWED_FONT_TYPES = new Set([
  'font/ttf', 'font/otf', 'font/woff2',
  'application/octet-stream', 'application/x-font-ttf', 'application/x-font-otf',
  'application/font-sfnt', 'application/x-font-opentype', 'application/x-font-woff2',
  'application/x-woff2',
]);

function fontExt(fileName: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(String(fileName || ''));
  return m ? m[1].toLowerCase() : '';
}

function sniffFont(data: Buffer): 'ttf' | 'otf' | 'woff2' | null {
  if (data.length < 4) return null;
  const sig = data.subarray(0, 4);
  if (sig[0] === 0x00 && sig[1] === 0x01 && sig[2] === 0x00 && sig[3] === 0x00) return 'ttf';
  if (sig.toString('ascii') === 'true') return 'ttf';
  if (sig.toString('ascii') === 'OTTO') return 'otf';
  if (sig.toString('ascii') === 'wOF2') return 'woff2';
  if (sig.toString('ascii') === 'ttcf') return 'ttf';
  return null;
}

async function presignFont(req: VercelRequest, res: VercelResponse) {
  const user = await getSessionUser(getTokenFromRequest(req));
  if (!user) return res.status(401).json({ error: 'Sign in to upload fonts' });
  const rl = await consumeRateLimit('font_presign', user.id, 30, 300);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(Math.max(1, rl.retryAfterSec)));
    return res.status(429).json({ error: `Upload limit reached — try again in ${Math.max(1, rl.retryAfterSec)}s`, code: 'RATE_LIMITED', retryAfterSec: rl.retryAfterSec });
  }
  const body = req.body || {};
  const fileName = String(body.fileName || '').slice(0, 160);
  const ext = fontExt(fileName);
  if (!FONT_EXT_TYPE[ext]) return res.status(400).json({ error: 'Font must be a .ttf, .otf or .woff2 file' });
  const contentType = String(body.contentType || FONT_EXT_TYPE[ext]).toLowerCase();
  if (!ALLOWED_FONT_TYPES.has(contentType)) {
    return res.status(400).json({ error: 'Unsupported font content type' });
  }
  const bytes = Number(body.size);
  if (!Number.isFinite(bytes) || bytes <= 0) return res.status(400).json({ error: 'Font file size is required' });
  if (bytes > MAX_FONT_BYTES) return res.status(413).json({ error: 'Font files must be 5MB or smaller' });
  const key = `fonts/${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const put = new PutObjectCommand({
    Bucket: S3_BUCKET,
    Key: key,
    ContentType: FONT_EXT_TYPE[ext],
    ContentLength: bytes,
  });
  const uploadUrl = await getSignedUrl(s3() as any, put, { expiresIn: 300 });
  return res.status(200).json({
    success: true,
    uploadUrl: toEdgeUrl(uploadUrl),
    key,
    expiresIn: 300,
    maxBytes: MAX_FONT_BYTES,
  });
}

async function registerFont(req: VercelRequest, res: VercelResponse) {
  const user = await getSessionUser(getTokenFromRequest(req));
  if (!user) return res.status(401).json({ error: 'Sign in to save fonts' });
  const rl = await consumeRateLimit('font_verify', user.id, 30, 300);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(Math.max(1, rl.retryAfterSec)));
    return res.status(429).json({ error: `Upload limit reached — try again in ${Math.max(1, rl.retryAfterSec)}s`, code: 'RATE_LIMITED', retryAfterSec: rl.retryAfterSec });
  }
  const body = req.body || {};
  const key = String(body.key || '');
  const familyName = String(body.familyName || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const fileName = String(body.fileName || '').slice(0, 160);
  if (!familyName) return res.status(400).json({ error: 'Enter a font family name' });
  if (!key.startsWith(`fonts/${user.id}/`) || key.includes('..') || key.includes('\\')) {
    return res.status(400).json({ error: 'Invalid font upload key' });
  }
  const expectedExt = fontExt(fileName) || fontExt(key);
  if (!FONT_EXT_TYPE[expectedExt]) {
    await s3().send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: key })).catch(() => {});
    return res.status(400).json({ error: 'Font must be a .ttf, .otf or .woff2 file' });
  }
  try {
    const head = await s3().send(new HeadObjectCommand({ Bucket: S3_BUCKET, Key: key }));
    const len = Number(head.ContentLength || 0);
    if (len <= 0 || len > MAX_FONT_BYTES) {
      await s3().send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: key })).catch(() => {});
      return res.status(len > MAX_FONT_BYTES ? 413 : 400).json({ error: 'Font files must be 5MB or smaller' });
    }
    const part = await s3().send(new GetObjectCommand({ Bucket: S3_BUCKET, Key: key, Range: 'bytes=0-15' }));
    const headBytes = Buffer.from(await (part.Body as any).transformToByteArray());
    const sniffed = sniffFont(headBytes);
    const expected = expectedExt === 'ttf' ? 'ttf' : expectedExt;
    if (!sniffed || sniffed !== expected) {
      await s3().send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: key })).catch(() => {});
      return res.status(415).json({ error: 'That file is not a valid TTF, OTF or WOFF2 font — the upload was discarded' });
    }
    const existing = await queryItems<any>(TABLES.USER_FONTS, {
      expression: 'userId = :u',
      values: { ':u': user.id },
    });
    if (existing.length >= 20) {
      await s3().send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: key })).catch(() => {});
      return res.status(400).json({ error: 'You can upload up to 20 custom fonts' });
    }
    const id = randomId('fnt');
    const now = new Date().toISOString();
    const rawUrl = rawPublicUrl(key);
    const item = {
      userId: user.id,
      id,
      familyName,
      fileName,
      fileUrl: rawUrl,
      format: sniffed,
      size: len,
      createdAt: now,
    };
    await putItem(TABLES.USER_FONTS, item);
    return res.status(200).json({
      success: true,
      font: await signedFont({ id, familyName, fileName, fileUrl: rawUrl, createdAt: now }),
    });
  } catch (err: any) {
    if (err?.name === 'NoSuchKey' || err?.name === 'NotFound' || err?.$metadata?.httpStatusCode === 404) {
      return res.status(404).json({ error: 'Uploaded font not found — try the upload again' });
    }
    console.error('font_register failed:', err);
    return res.status(500).json({ error: 'Could not verify the font — try again' });
  }
}

async function deleteFont(req: VercelRequest, res: VercelResponse) {
  const user = await getSessionUser(getTokenFromRequest(req));
  if (!user) return res.status(401).json({ error: 'Sign in to manage fonts' });
  const id = String(req.body?.id || '');
  if (!id) return res.status(400).json({ error: 'Missing font id' });
  const row = await getItem<any>(TABLES.USER_FONTS, { userId: user.id, id });
  if (!row) return res.status(404).json({ error: 'Font not found' });
  await deleteItem(TABLES.USER_FONTS, { userId: user.id, id });
  try {
    const obj = parseObjectUrl(String(row.fileUrl || ''));
    if (obj && obj.key.startsWith(`fonts/${user.id}/`)) {
      await s3().send(new DeleteObjectCommand({ Bucket: obj.bucket, Key: obj.key }));
    }
  } catch { /* best-effort cleanup */ }
  return res.status(200).json({ success: true, id });
}

async function getBrandKit(req: VercelRequest, res: VercelResponse) {
  const user = await getSessionUser(getTokenFromRequest(req));
  if (!user) return res.status(401).json({ error: 'Sign in to load your brand kit' });
  const row = await getItem<any>(TABLES.BRAND_KITS, { userId: user.id });
  const kit: BrandKit = sanitizeBrandKit(row || {});
  return res.status(200).json({ brandKit: await signedBrandKit(kit) });
}

async function saveBrandKit(req: VercelRequest, res: VercelResponse) {
  const user = await getSessionUser(getTokenFromRequest(req));
  if (!user) return res.status(401).json({ error: 'Sign in to save your brand kit' });
  const body = req.body || {};
  const kit = sanitizeBrandKit(body);
  if (kit.logoUrl) kit.logoUrl = String(rawS3Url(kit.logoUrl) || kit.logoUrl);
  const item = {
    userId: user.id,
    logoUrl: kit.logoUrl || '',
    colours: kit.colours,
    headingFont: kit.headingFont,
    bodyFont: kit.bodyFont,
    updatedAt: new Date().toISOString(),
  };
  await putItem(TABLES.BRAND_KITS, item);
  return res.status(200).json({ success: true, brandKit: await signedBrandKit(item) });
}

export async function templateRoutes(req: VercelRequest, res: VercelResponse, action: string) {
  try {
    if (action === 'templates') {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
      return listTemplates(req, res);
    }
    if (action === 'template_save') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      return saveTemplate(req, res);
    }
    if (action === 'template_duplicate') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      return duplicateTemplate(req, res);
    }
    if (action === 'template_rename') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      return renameTemplate(req, res);
    }
    if (action === 'template_default') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      return setDefaultTemplate(req, res);
    }
    if (action === 'template_delete') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      return deleteTemplate(req, res);
    }
    if (action === 'fonts') {
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
      return listFonts(req, res);
    }
    if (action === 'font_presign') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      return presignFont(req, res);
    }
    if (action === 'font_register') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      return registerFont(req, res);
    }
    if (action === 'font_delete') {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
      return deleteFont(req, res);
    }
    if (action === 'brand_kit') {
      if (req.method === 'GET') return getBrandKit(req, res);
      if (req.method === 'POST') return saveBrandKit(req, res);
      return res.status(405).json({ error: 'Method not allowed' });
    }
    return res.status(404).json({ error: 'Unknown template action' });
  } catch (e: any) {
    console.error(`Template route ${action} failed:`, e);
    return res.status(500).json({ error: e?.message || 'Template request failed' });
  }
}
