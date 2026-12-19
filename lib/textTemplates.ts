/**
 * Text Overlay & Templates — shared model, fonts, presets and pure helpers.
 *
 * Imported by both the browser and the serverless API (and copied to the
 * International site), so it must stay free of DOM/Node-only imports.
 * Positions are percentages of the canvas; font sizes are pixels relative to
 * a 1080px-wide canvas so a template keeps its proportions across ratios.
 */

import { normalizeAreaUnit, type AreaUnit } from './areaUnits';
import { normalizeCurrency, formatMoney } from './currencies';

export type AspectRatio = '9:16' | '1:1' | '4:5' | '16:9';
export type LayerAlignment = 'left' | 'center' | 'right';
export type LayerAnimation = 'none' | 'fade' | 'slide_up' | 'slide_left' | 'typewriter' | 'zoom';
export type LayerTimingMode = 'entire' | 'clip' | 'custom';
export type TemplateCategory = 'Just Listed' | 'Open House' | 'Sold' | 'Rental' | 'Luxury' | 'Custom';
export type CurrencyCode = string;

export const ASPECT_RATIOS: Record<AspectRatio, { width: number; height: number; label: string }> = {
  '9:16': { width: 1080, height: 1920, label: '9:16 · Reels / TikTok / Status' },
  '1:1': { width: 1080, height: 1080, label: '1:1 · Square' },
  '4:5': { width: 1080, height: 1350, label: '4:5 · Instagram / Facebook' },
  '16:9': { width: 1920, height: 1080, label: '16:9 · Landscape' },
};
export const ASPECT_RATIO_IDS: AspectRatio[] = ['9:16', '1:1', '4:5', '16:9'];
export const TEMPLATE_CATEGORIES: TemplateCategory[] = ['Just Listed', 'Open House', 'Sold', 'Rental', 'Luxury', 'Custom'];
export const ANIMATIONS: Array<{ id: LayerAnimation; label: string }> = [
  { id: 'none', label: 'None' },
  { id: 'fade', label: 'Fade' },
  { id: 'slide_up', label: 'Slide up' },
  { id: 'slide_left', label: 'Slide left' },
  { id: 'typewriter', label: 'Typewriter' },
  { id: 'zoom', label: 'Zoom' },
];
export const FREE_TEMPLATE_LIMIT = 3;
export const MAX_TEMPLATE_LAYERS = 20;
export const MAX_FONT_BYTES = 5 * 1024 * 1024;

export interface TextLayerTiming {
  mode: LayerTimingMode;
  clipIndex?: number;
  clipCount?: number;
  startTime?: number;
  endTime?: number;
}
export interface TextLayerBackgroundGradient {
  enabled: boolean;
  from: string;
  to: string;
  /** CSS-style angle: 90 = left-to-right, 180 = top-to-bottom. */
  angle: number;
}
export interface TextLayerBackground {
  enabled: boolean;
  color: string;
  opacity: number;
  paddingX: number;
  paddingY: number;
  radius: number;
  borderColor: string;
  borderWidth: number;
  gradient: TextLayerBackgroundGradient;
}
export interface TextLayerGroupBox {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface TextLayerShadow {
  enabled: boolean;
  color: string;
  opacity: number;
  blur: number;
  offsetX: number;
  offsetY: number;
}
export interface TextLayerOutline {
  enabled: boolean;
  color: string;
  width: number;
}
export interface TextLayer {
  id: string;
  text: string;
  fontId: string;
  fontFamily: string;
  fontWeight: 400 | 700;
  italic: boolean;
  fontSize: number;
  color: string;
  background: TextLayerBackground;
  /** Layers sharing this id render one shared background box instead of per-layer boxes. */
  backgroundGroup?: string;
  /** Canvas-percentage rectangle for the shared box (top-left origin). */
  groupBox?: TextLayerGroupBox;
  shadow: TextLayerShadow;
  outline: TextLayerOutline;
  align: LayerAlignment;
  letterSpacing: number;
  lineHeight: number;
  uppercase: boolean;
  x: number;
  y: number;
  animationIn: LayerAnimation;
  animationOut: LayerAnimation;
  animationDuration: number;
  timing: TextLayerTiming;
  /** Inline values for missing/custom variables, e.g. { custom_1: 'Sunday 14:00' }. */
  variableValues: Record<string, string>;
  /** Runtime-only font URL for export preview/worker. Never persisted in templates. */
  fontUrl?: string;
}

export interface TextTemplate {
  id: string;
  userId?: string;
  name: string;
  category: TemplateCategory;
  aspectRatio: AspectRatio;
  layers: TextLayer[];
  isDefault: boolean;
  isPreset?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface UserFont {
  id: string;
  userId?: string;
  familyName: string;
  fileUrl: string;
  fileName?: string;
  createdAt?: string;
}

export interface BrandKit {
  userId?: string;
  logoUrl?: string;
  colours: string[];
  headingFont: string;
  bodyFont: string;
  updatedAt?: string;
}

export const DEFAULT_BRAND_KIT: BrandKit = {
  colours: ['#800080', '#FFFFFF', '#0A0D18'],
  headingFont: 'montserrat',
  bodyFont: 'poppins',
  logoUrl: '',
};

export interface FontFileSet {
  regular: string;
  bold?: string;
  italic?: string;
  boldItalic?: string;
}
export interface FontOption {
  id: string;
  family: string;
  cssName: string;
  cssFamily: string;
  category: 'Sans' | 'Serif' | 'Display' | 'Script' | 'Handwritten';
  variable?: boolean;
  files: FontFileSet;
}

/** 19 curated Google Fonts, self-hosted under /public/fonts (CSP font-src 'self'). */
export const FONT_OPTIONS: FontOption[] = [
  { id: 'poppins', family: 'Poppins', cssName: 'PR Poppins', cssFamily: "'PR Poppins', sans-serif", category: 'Sans', files: { regular: '/fonts/Poppins-Regular.ttf', bold: '/fonts/Poppins-Bold.ttf', italic: '/fonts/Poppins-Italic.ttf', boldItalic: '/fonts/Poppins-BoldItalic.ttf' } },
  { id: 'montserrat', family: 'Montserrat', cssName: 'PR Montserrat', cssFamily: "'PR Montserrat', sans-serif", category: 'Sans', variable: true, files: { regular: '/fonts/Montserrat-Variable.ttf', italic: '/fonts/Montserrat-Italic-Variable.ttf' } },
  { id: 'playfair', family: 'Playfair Display', cssName: 'PR Playfair', cssFamily: "'PR Playfair', serif", category: 'Serif', variable: true, files: { regular: '/fonts/PlayfairDisplay-Variable.ttf', italic: '/fonts/PlayfairDisplay-Italic-Variable.ttf' } },
  { id: 'oswald', family: 'Oswald', cssName: 'PR Oswald', cssFamily: "'PR Oswald', sans-serif", category: 'Display', variable: true, files: { regular: '/fonts/Oswald-Variable.ttf' } },
  { id: 'raleway', family: 'Raleway', cssName: 'PR Raleway', cssFamily: "'PR Raleway', sans-serif", category: 'Sans', variable: true, files: { regular: '/fonts/Raleway-Variable.ttf', italic: '/fonts/Raleway-Italic-Variable.ttf' } },
  { id: 'lora', family: 'Lora', cssName: 'PR Lora', cssFamily: "'PR Lora', serif", category: 'Serif', variable: true, files: { regular: '/fonts/Lora-Variable.ttf', italic: '/fonts/Lora-Italic-Variable.ttf' } },
  { id: 'roboto', family: 'Roboto', cssName: 'PR Roboto', cssFamily: "'PR Roboto', sans-serif", category: 'Sans', variable: true, files: { regular: '/fonts/Roboto-Variable.ttf', italic: '/fonts/Roboto-Italic-Variable.ttf' } },
  { id: 'opensans', family: 'Open Sans', cssName: 'PR Open Sans', cssFamily: "'PR Open Sans', sans-serif", category: 'Sans', variable: true, files: { regular: '/fonts/OpenSans-Variable.ttf', italic: '/fonts/OpenSans-Italic-Variable.ttf' } },
  { id: 'bebasneue', family: 'Bebas Neue', cssName: 'PR Bebas Neue', cssFamily: "'PR Bebas Neue', sans-serif", category: 'Display', files: { regular: '/fonts/BebasNeue-Regular.ttf' } },
  { id: 'cormorant', family: 'Cormorant Garamond', cssName: 'PR Cormorant', cssFamily: "'PR Cormorant', serif", category: 'Serif', variable: true, files: { regular: '/fonts/CormorantGaramond-Variable.ttf', italic: '/fonts/CormorantGaramond-Italic-Variable.ttf' } },
  { id: 'dmsans', family: 'DM Sans', cssName: 'PR DM Sans', cssFamily: "'PR DM Sans', sans-serif", category: 'Sans', variable: true, files: { regular: '/fonts/DMSans-Variable.ttf', italic: '/fonts/DMSans-Italic-Variable.ttf' } },
  { id: 'josefin', family: 'Josefin Sans', cssName: 'PR Josefin Sans', cssFamily: "'PR Josefin Sans', sans-serif", category: 'Sans', variable: true, files: { regular: '/fonts/JosefinSans-Variable.ttf', italic: '/fonts/JosefinSans-Italic-Variable.ttf' } },
  { id: 'greatvibes', family: 'Great Vibes', cssName: 'PR Great Vibes', cssFamily: "'PR Great Vibes', cursive", category: 'Script', files: { regular: '/fonts/GreatVibes-Regular.ttf' } },
  { id: 'anton', family: 'Anton', cssName: 'PR Anton', cssFamily: "'PR Anton', sans-serif", category: 'Display', files: { regular: '/fonts/Anton-Regular.ttf' } },
  { id: 'nunito', family: 'Nunito', cssName: 'PR Nunito', cssFamily: "'PR Nunito', sans-serif", category: 'Sans', variable: true, files: { regular: '/fonts/Nunito-Variable.ttf', italic: '/fonts/Nunito-Italic-Variable.ttf' } },
  { id: 'caveat', family: 'Caveat', cssName: 'PR Caveat', cssFamily: "'PR Caveat', cursive", category: 'Handwritten', variable: true, files: { regular: '/fonts/Caveat-Variable.ttf' } },
  { id: 'barlowcondensed', family: 'Barlow Condensed', cssName: 'PR Barlow Condensed', cssFamily: "'PR Barlow Condensed', sans-serif", category: 'Sans', files: { regular: '/fonts/BarlowCondensed-Regular.ttf', bold: '/fonts/BarlowCondensed-Bold.ttf', italic: '/fonts/BarlowCondensed-Italic.ttf' } },
  { id: 'spacegrotesk', family: 'Space Grotesk', cssName: 'PR Space Grotesk', cssFamily: "'PR Space Grotesk', sans-serif", category: 'Sans', variable: true, files: { regular: '/fonts/SpaceGrotesk-Variable.ttf' } },
  { id: 'archivoblack', family: 'Archivo Black', cssName: 'PR Archivo Black', cssFamily: "'PR Archivo Black', sans-serif", category: 'Display', files: { regular: '/fonts/ArchivoBlack-Regular.ttf' } },
];

export function getFontOption(fontId: string): FontOption | undefined {
  return FONT_OPTIONS.find(f => f.id === fontId);
}

export function fontCssFamily(fontId: string, uploadedFamily?: string): string {
  const builtin = getFontOption(fontId);
  if (builtin) return builtin.cssFamily;
  const safe = String(uploadedFamily || 'Uploaded Font').replace(/['"\\]/g, '').trim() || 'Uploaded Font';
  return `'${safe}', sans-serif`;
}

const curatedFontsRequested = new Set<string>();
/** Load curated font files on demand (pass the font ids currently in use). */
export function loadCuratedFontFaces(fontIds?: string[]): void {
  if (typeof document === 'undefined' || (document as any).fonts == null) return;
  const wanted = fontIds === undefined
    ? FONT_OPTIONS
    : FONT_OPTIONS.filter(f => fontIds.includes(f.id));
  for (const f of wanted) {
    if (curatedFontsRequested.has(`family:${f.id}`)) continue;
    curatedFontsRequested.add(`family:${f.id}`);
    const add = (url: string, weight: string, style: string) => {
      const key = `${url}|${weight}|${style}`;
      if (curatedFontsRequested.has(key)) return;
      curatedFontsRequested.add(key);
      const face = new FontFace(f.cssName, `url(${url})`, { weight, style });
      face.load().then(loaded => (document as any).fonts.add(loaded)).catch(() => {});
    };
    add(f.files.regular, f.variable ? '100 900' : '400', 'normal');
    if (f.files.italic) add(f.files.italic, f.variable ? '100 900' : '400', 'italic');
    if (f.files.bold) add(f.files.bold, '700', 'normal');
    if (f.files.boldItalic) add(f.files.boldItalic, '700', 'italic');
  }
}

export function loadUploadedFontFace(familyName: string, fileUrl: string): void {
  if (typeof document === 'undefined' || (document as any).fonts == null || !fileUrl) return;
  const safe = String(familyName || 'Uploaded Font').replace(/['"\\]/g, '').trim() || 'Uploaded Font';
  try {
    const face = new FontFace(safe, `url(${fileUrl})`);
    face.load().then(loaded => (document as any).fonts.add(loaded)).catch(() => {});
  } catch { /* ignore */ }
}

// ── Variables ────────────────────────────────────────────────────────────────

export interface VariableDef {
  key: string;
  label: string;
  example: string;
}
export const VARIABLES: VariableDef[] = [
  { key: 'price', label: 'Price', example: 'R 2 450 000' },
  { key: 'address', label: 'Address', example: '12 Oak Street' },
  { key: 'suburb', label: 'Suburb', example: 'Sandton' },
  { key: 'city', label: 'City', example: 'Johannesburg' },
  { key: 'beds', label: 'Bedrooms', example: '4' },
  { key: 'baths', label: 'Bathrooms', example: '3' },
  { key: 'garages', label: 'Garages', example: '2' },
  { key: 'floor_size', label: 'Floor size', example: '280 m²' },
  { key: 'erf_size', label: 'Erf size', example: '600 m²' },
  { key: 'property_type', label: 'Property type', example: 'House' },
  { key: 'listing_status', label: 'Listing status', example: 'Just Listed' },
  { key: 'agent_name', label: 'Agent name', example: 'Thandi Nkosi' },
  { key: 'agent_phone', label: 'Agent phone', example: '082 123 4567' },
  { key: 'agent_email', label: 'Agent email', example: 'thandi@agency.co.za' },
  { key: 'agency_name', label: 'Agency name', example: 'Smit Properties' },
  { key: 'website', label: 'Website', example: 'propreel.co.za' },
  { key: 'custom_1', label: 'Custom 1', example: 'Open house Sunday' },
  { key: 'custom_2', label: 'Custom 2', example: 'View by appointment' },
];
export const VARIABLE_KEYS = VARIABLES.map(v => v.key);
export type VariableValues = Record<string, string>;

export function extractVariables(text: string): string[] {
  const out: string[] = [];
  const re = /\{\{\s*([a-z0-9_]+)\s*\}\}/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(text || '')))) {
    const k = m[1].toLowerCase();
    if (VARIABLE_KEYS.includes(k) && !out.includes(k)) out.push(k);
  }
  return out;
}

/** Format a price in the selected world currency (defaults to ZAR). */
export function formatPrice(value: unknown, currency: CurrencyCode = 'ZAR'): string {
  return formatMoney(value, normalizeCurrency(currency));
}

export interface ListingFields {
  address?: string; suburb?: string; city?: string; province?: string; price?: string | number;
  bedrooms?: string | number; bathrooms?: string | number; garages?: string | number;
  floor?: string | number; erf?: string | number; areaUnit?: string; currency?: string; propertyType?: string; marketStatus?: string;
  listingStatus?: string; beds?: string | number; baths?: string | number;
  floorSize?: string | number; erfSize?: string | number; custom_1?: string; custom_2?: string;
  description?: string; features?: string[] | string;
}

export interface VariableContext {
  user?: { fullName?: string | null; phone?: string | null; email?: string | null; agencyName?: string | null } | null;
  agentProfile?: { fullName?: string | null; phone?: string | null; email?: string | null } | null;
  agencyName?: string;
  website?: string;
  customValues?: Record<string, string>;
  currency?: CurrencyCode;
}

function sizeValue(v: unknown, unit: AreaUnit): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (/m²|sqm|sq\s?m|sq\.?\s?ft|sqft|ft²/i.test(s)) return s;
  const n = Number(s.replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? `${n} ${unit}` : s;
}

export function listingFieldsToVariables(fields: ListingFields | null | undefined, ctx: VariableContext = {}): VariableValues {
  const f = fields || {};
  const currency = normalizeCurrency(f.currency || ctx.currency || 'ZAR');
  const addr = String(f.address || '').trim();
  const parts = addr.split(',').map(p => p.trim()).filter(Boolean);
  // An address may be a full "Street, Suburb, City". Keep the street-only part
  // for {{address}} when the later parts match explicit suburb/city.
  const explicitSuburb = String(f.suburb || '').trim();
  const explicitCity = String(f.city || '').trim();
  const streetOnly = parts.length > 1 ? parts[0] : addr;
  const derivedSuburb = explicitSuburb || (parts.length > 1 ? parts[1] : '');
  const derivedCity = explicitCity || (parts.length > 2 ? parts[parts.length - 1] : '');
  const addressValue = parts.length > 1 ? streetOnly : addr;
  const website = ctx.website || '';
  const v: VariableValues = {
    price: formatPrice(f.price, currency),
    address: addressValue,
    suburb: derivedSuburb,
    city: derivedCity,
    beds: String(f.beds ?? f.bedrooms ?? '').trim(),
    baths: String(f.baths ?? f.bathrooms ?? '').trim(),
    garages: String(f.garages ?? '').trim(),
    floor_size: sizeValue(f.floorSize ?? f.floor, normalizeAreaUnit(f.areaUnit)),
    erf_size: sizeValue(f.erfSize ?? f.erf, normalizeAreaUnit(f.areaUnit)),
    property_type: String(f.propertyType || '').trim(),
    listing_status: String(f.listingStatus ?? f.marketStatus ?? '').trim(),
    agent_name: String(ctx.agentProfile?.fullName || ctx.user?.fullName || '').trim(),
    agent_phone: String(ctx.agentProfile?.phone || ctx.user?.phone || '').trim(),
    agent_email: String(ctx.agentProfile?.email || ctx.user?.email || '').trim(),
    agency_name: String(ctx.agencyName || ctx.user?.agencyName || '').trim(),
    website,
    custom_1: String(f.custom_1 ?? ctx.customValues?.custom_1 ?? '').trim(),
    custom_2: String(f.custom_2 ?? ctx.customValues?.custom_2 ?? '').trim(),
  };
  return v;
}

export function resolveVariables(
  text: string,
  values: VariableValues,
  opts: { currency?: CurrencyCode; keepMissing?: boolean } = {}
): { text: string; missing: string[] } {
  const missing: string[] = [];
  const keepMissing = opts.keepMissing !== false;
  const out = String(text || '').replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (match, rawKey) => {
    const key = String(rawKey).toLowerCase();
    if (!VARIABLE_KEYS.includes(key)) return match;
    const val = String(values[key] ?? '').trim();
    if (!val) {
      if (!missing.includes(key)) missing.push(key);
      return keepMissing ? match : '';
    }
    if (key === 'price' && !/^\s*[R$]/.test(val) && /^[0-9][0-9\s,.]*$/.test(val)) {
      return formatPrice(val, opts.currency || 'ZAR');
    }
    return val;
  });
  return { text: out, missing };
}

export function resolveLayerText(layer: TextLayer, values: VariableValues, opts: { keepMissing?: boolean; currency?: CurrencyCode } = {}) {
  const merged: VariableValues = { ...values };
  for (const [k, v] of Object.entries(layer.variableValues || {})) {
    if (String(v ?? '').trim()) merged[k] = String(v).trim();
  }
  return resolveVariables(layer.text, merged, opts);
}

export function missingVariablesForLayers(layers: TextLayer[], values: VariableValues): Array<{ layerId: string; key: string; label: string }> {
  const out: Array<{ layerId: string; key: string; label: string }> = [];
  for (const layer of layers) {
    const { missing } = resolveLayerText(layer, values, { keepMissing: true });
    for (const key of missing) {
      out.push({ layerId: layer.id, key, label: VARIABLES.find(v => v.key === key)?.label || key });
    }
  }
  return out;
}

// ── Layer defaults, validation, geometry & contrast ─────────────────────────

export function newLayerId(): string {
  const rnd = typeof crypto !== 'undefined' && (crypto as any).randomUUID
    ? (crypto as any).randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);
  return `layer_${Date.now()}_${rnd}`;
}

export function hexColor(v: unknown, fallback = '#FFFFFF'): string {
  const s = String(v ?? '').trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(s)) return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toUpperCase();
  return fallback;
}

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  const x = Number(n);
  if (!Number.isFinite(x)) return fallback;
  return Math.min(max, Math.max(min, x));
}

export function createDefaultLayer(partial: Partial<TextLayer> = {}): TextLayer {
  const base: TextLayer = {
    id: newLayerId(),
    text: '{{price}}',
    fontId: 'montserrat',
    fontFamily: 'Montserrat',
    fontWeight: 700,
    italic: false,
    fontSize: 72,
    color: '#FFFFFF',
    background: { enabled: false, color: '#000000', opacity: 0.65, paddingX: 28, paddingY: 14, radius: 18, borderColor: '#000000', borderWidth: 0, gradient: { enabled: false, from: '#F5DE9B', to: '#B68A3F', angle: 90 } },
    shadow: { enabled: true, color: '#000000', opacity: 0.65, blur: 12, offsetX: 0, offsetY: 4 },
    outline: { enabled: false, color: '#000000', width: 3 },
    align: 'center',
    letterSpacing: 0,
    lineHeight: 1.15,
    uppercase: false,
    x: 50,
    y: 50,
    animationIn: 'fade',
    animationOut: 'none',
    animationDuration: 0.5,
    timing: { mode: 'entire' },
    variableValues: {},
  };
  return { ...base, ...partial, id: partial.id || base.id };
}

export function sanitizeLayer(raw: any, index = 0): TextLayer {
  const src = raw && typeof raw === 'object' ? raw : {};
  const fontId = String(src.fontId || 'montserrat').slice(0, 80);
  const builtin = getFontOption(fontId);
  const bg = src.background && typeof src.background === 'object' ? src.background : {};
  const grad = bg.gradient && typeof bg.gradient === 'object' ? bg.gradient : {};
  const groupBoxSrc = src.groupBox && typeof src.groupBox === 'object' ? src.groupBox : null;
  const groupBox = groupBoxSrc ? {
    x: clamp(groupBoxSrc.x, 0, 100, 0),
    y: clamp(groupBoxSrc.y, 0, 100, 0),
    width: clamp(groupBoxSrc.width, 1, 100, 100),
    height: clamp(groupBoxSrc.height, 1, 100, 100),
  } : undefined;
  const sh = src.shadow && typeof src.shadow === 'object' ? src.shadow : {};
  const ol = src.outline && typeof src.outline === 'object' ? src.outline : {};
  const tm = src.timing && typeof src.timing === 'object' ? src.timing : {};
  const timingMode: LayerTimingMode = ['entire', 'clip', 'custom'].includes(tm.mode) ? tm.mode : 'entire';
  const timing: TextLayerTiming = { mode: timingMode };
  if (timingMode === 'clip') {
    timing.clipIndex = Math.round(clamp(tm.clipIndex, 1, 100, 1));
    timing.clipCount = Math.round(clamp(tm.clipCount, 1, 100, 1));
  }
  if (timingMode === 'custom') {
    timing.startTime = clamp(tm.startTime, 0, 3600, 0);
    timing.endTime = clamp(tm.endTime, 0, 3600, 5);
    if (timing.endTime <= timing.startTime) timing.endTime = timing.startTime + 1;
  }
  const anims = ANIMATIONS.map(a => a.id);
  const animIn = anims.includes(src.animationIn) ? src.animationIn : 'fade';
  const animOut = anims.includes(src.animationOut) ? src.animationOut : 'none';
  const variableValues: Record<string, string> = {};
  if (src.variableValues && typeof src.variableValues === 'object') {
    for (const [k, v] of Object.entries(src.variableValues)) {
      if (VARIABLE_KEYS.includes(k) && String(v ?? '').trim()) variableValues[k] = String(v).slice(0, 120);
    }
  }
  const fallbackId = `layer_${index + 1}`;
  return {
    id: String(src.id || fallbackId).slice(0, 80),
    text: String(src.text ?? '{{price}}').slice(0, 300),
    fontId,
    fontFamily: builtin ? builtin.family : String(src.fontFamily || 'Uploaded Font').slice(0, 80),
    fontWeight: Number(src.fontWeight) === 400 ? 400 : 700,
    italic: !!src.italic,
    fontSize: clamp(src.fontSize, 12, 200, 72),
    color: hexColor(src.color, '#FFFFFF'),
    background: {
      enabled: !!bg.enabled,
      color: hexColor(bg.color, '#000000'),
      opacity: clamp(bg.opacity, 0, 1, 0.65),
      paddingX: clamp(bg.paddingX, 0, 120, 28),
      paddingY: clamp(bg.paddingY, 0, 80, 14),
      radius: clamp(bg.radius, 0, 999, 18),
      borderColor: hexColor(bg.borderColor, '#000000'),
      borderWidth: clamp(bg.borderWidth, 0, 20, 0),
      gradient: {
        enabled: !!grad.enabled,
        from: hexColor(grad.from, '#F5DE9B'),
        to: hexColor(grad.to, '#B68A3F'),
        angle: clamp(grad.angle, 0, 360, 90),
      },
    },
    ...(typeof src.backgroundGroup === 'string' && src.backgroundGroup.trim()
      ? { backgroundGroup: src.backgroundGroup.trim().slice(0, 80) }
      : {}),
    ...(groupBox ? { groupBox } : {}),
    shadow: {
      enabled: !!sh.enabled,
      color: hexColor(sh.color, '#000000'),
      opacity: clamp(sh.opacity, 0, 1, 0.65),
      blur: clamp(sh.blur, 0, 60, 12),
      offsetX: clamp(sh.offsetX, -30, 30, 0),
      offsetY: clamp(sh.offsetY, -30, 30, 4),
    },
    outline: {
      enabled: !!ol.enabled,
      color: hexColor(ol.color, '#000000'),
      width: clamp(ol.width, 0, 20, 3),
    },
    align: ['left', 'center', 'right'].includes(src.align) ? src.align : 'center',
    letterSpacing: clamp(src.letterSpacing, -5, 30, 0),
    lineHeight: clamp(src.lineHeight, 0.8, 2.5, 1.15),
    uppercase: !!src.uppercase,
    x: clamp(src.x, 0, 100, 50),
    y: clamp(src.y, 0, 100, 50),
    animationIn: animIn,
    animationOut: animOut,
    animationDuration: clamp(src.animationDuration, 0.1, 3, 0.5),
    timing,
    variableValues,
  };
}

/**
 * Sanitize a template's layers. Unknown fields (including any photos/images)
 * are stripped — a template stores styling only, never listing media/URLs.
 */
export function sanitizeLayers(input: unknown): TextLayer[] {
  const arr = Array.isArray(input) ? input.slice(0, MAX_TEMPLATE_LAYERS) : [];
  return arr.map((l, i) => sanitizeLayer(l, i));
}

export function sanitizeTemplateName(name: unknown): string {
  return String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
}

export function sanitizeCategory(cat: unknown): TemplateCategory {
  return TEMPLATE_CATEGORIES.includes(cat as TemplateCategory) ? (cat as TemplateCategory) : 'Custom';
}

export function sanitizeAspect(v: unknown, fallback: AspectRatio = '9:16'): AspectRatio {
  return ASPECT_RATIO_IDS.includes(v as AspectRatio) ? (v as AspectRatio) : fallback;
}

export function sanitizeBrandKit(raw: any): BrandKit {
  const src = raw && typeof raw === 'object' ? raw : {};
  const colours = (Array.isArray(src.colours) ? src.colours : [])
    .map((c: unknown) => hexColor(c, ''))
    .filter((c: string) => /^#[0-9A-F]{6}$/.test(c))
    .slice(0, 4);
  return {
    logoUrl: typeof src.logoUrl === 'string' ? src.logoUrl.slice(0, 1000) : '',
    colours: colours.length >= 2 ? colours : DEFAULT_BRAND_KIT.colours,
    headingFont: String(src.headingFont || DEFAULT_BRAND_KIT.headingFont).slice(0, 80),
    bodyFont: String(src.bodyFont || DEFAULT_BRAND_KIT.bodyFont).slice(0, 80),
  };
}

/**
 * Old-studio agent branding geometry, scaled from the same 1080p reference
 * the render worker uses: agent photo top-left (Ø150 landscape / Ø250
 * portrait with a 5px white ring), AI avatar in the same corner (even-rounded
 * 246px headshot + ring = 256px outer), agency logo top-right (230px high,
 * max 340px wide, 16px inset), and a 96px contact bar at the bottom. All cqw
 * values are relative to the canvas width so previews keep the exact
 * dimensions and placement of the burned-in render.
 */
export interface BrandingLayout {
  width: number;
  height: number;
  scale: number;
  margin: number;
  photoDiameter: number;
  photoRing: number;
  avatarSide: number;
  avatarRing: number;
  avatarOuter: number;
  logoHeight: number;
  logoMaxWidth: number;
  logoInset: number;
  contactBarHeight: number;
  contactFont: number;
  staticTopReservePct: number;
  avatarTopReservePct: number;
  contactBarReservePct: number;
  cornerInsetCqw: number;
  photoOuterCqw: number;
  photoDiameterCqw: number;
  avatarSideCqw: number;
  avatarOuterCqw: number;
  ringCqw: number;
  marginCqw: number;
  logoHeightCqw: number;
  logoMaxWidthCqw: number;
  logoInsetCqw: number;
  contactBarCqw: number;
  contactFontCqw: number;
  photoFontCqw: number;
  avatarFontCqw: number;
}

export function brandingLayoutFor(aspect: AspectRatio): BrandingLayout {
  const dims = ASPECT_RATIOS[aspect] || ASPECT_RATIOS['9:16'];
  const { width, height } = dims;
  const scale = Math.min(width, height) / 1080;
  const portrait = height > width;
  const photoDiameter = Math.floor((portrait ? 250 : 150) * scale);
  const photoRing = Math.max(3, Math.floor(5 * scale));
  const margin = Math.floor(36 * scale);
  const avatarRing = Math.max(3, Math.floor(5 * scale));
  const avatarSide = Math.max(64, Math.floor(190 * scale * 1.3) & ~1);
  const avatarOuter = avatarSide + 2 * avatarRing;
  const logoHeight = Math.floor(230 * scale);
  const logoInset = Math.max(2, Math.floor(16 * scale));
  const logoGap = Math.floor(24 * scale);
  const cornerOccupantR = margin + Math.max(photoDiameter + photoRing, avatarOuter);
  const rowRoomW = Math.max(1, width - margin - cornerOccupantR - logoGap);
  const logoMaxWidth = Math.max(1, Math.min(rowRoomW, Math.floor(340 * scale)));
  const contactBarHeight = Math.floor(96 * scale);
  const contactFont = Math.floor(40 * scale);
  const staticTopPx = Math.max(margin + photoDiameter + photoRing, logoInset + logoHeight);
  const avatarTopPx = Math.max(margin + avatarSide + avatarRing, logoInset + logoHeight);
  const toCqw = (px: number) => Math.round(((px / width) * 100) * 100) / 100;
  const pct = (px: number, total: number) => Math.round(((px / total) * 100) * 100) / 100;
  return {
    width,
    height,
    scale,
    margin,
    photoDiameter,
    photoRing,
    avatarSide,
    avatarRing,
    avatarOuter,
    logoHeight,
    logoMaxWidth,
    logoInset,
    contactBarHeight,
    contactFont,
    staticTopReservePct: pct(staticTopPx, height),
    avatarTopReservePct: pct(avatarTopPx, height),
    contactBarReservePct: pct(contactBarHeight, height),
    cornerInsetCqw: toCqw(margin - photoRing),
    photoOuterCqw: toCqw(photoDiameter + 2 * photoRing),
    photoDiameterCqw: toCqw(photoDiameter),
    avatarSideCqw: toCqw(avatarSide),
    avatarOuterCqw: toCqw(avatarOuter),
    ringCqw: toCqw(photoRing),
    marginCqw: toCqw(margin),
    logoHeightCqw: toCqw(logoHeight),
    logoMaxWidthCqw: toCqw(logoMaxWidth),
    logoInsetCqw: toCqw(logoInset),
    contactBarCqw: toCqw(contactBarHeight),
    contactFontCqw: toCqw(contactFont),
    photoFontCqw: toCqw(photoDiameter * 0.42),
    avatarFontCqw: toCqw(avatarSide * 0.42),
  };
}

/** Safe zones as percentages of the canvas: clear of agent branding and platform UI. */
export function safeZoneFor(aspect: AspectRatio): { top: number; bottom: number; left: number; right: number; label: string } {
  const platform = (() => {
    switch (aspect) {
      case '9:16': return { top: 10, bottom: 20, left: 6, right: 12, label: 'Safe zone · Reels/TikTok/Status' };
      case '4:5': return { top: 8, bottom: 14, left: 6, right: 6, label: 'Safe zone · Instagram/Facebook' };
      default: return { top: 6, bottom: 6, left: 6, right: 6, label: 'Safe zone' };
    }
  })();
  const brand = brandingLayoutFor(aspect);
  return {
    ...platform,
    top: Math.max(platform.top, Math.round((brand.avatarTopReservePct + 1.5) * 10) / 10),
    bottom: Math.max(platform.bottom, Math.round((brand.contactBarReservePct + 1.5) * 10) / 10),
  };
}

/** CSS custom properties shared by both live studio previews. */
export function brandingCssVars(aspect: AspectRatio): Record<string, string> {
  const layout = brandingLayoutFor(aspect);
  const zone = safeZoneFor(aspect);
  return {
    '--qs-safe-top': `${zone.top}%`,
    '--qs-safe-bottom': `${zone.bottom}%`,
    '--qs-safe-left': `${zone.left}%`,
    '--qs-safe-right': `${zone.right}%`,
    '--qs-brand-corner': `${layout.cornerInsetCqw}cqw`,
    '--qs-brand-ring': `${layout.ringCqw}cqw`,
    '--qs-brand-photo': `${layout.photoOuterCqw}cqw`,
    '--qs-brand-avatar': `${layout.avatarOuterCqw}cqw`,
    '--qs-brand-photo-font': `${layout.photoFontCqw}cqw`,
    '--qs-brand-avatar-font': `${layout.avatarFontCqw}cqw`,
    '--qs-brand-logo-h': `${layout.logoHeightCqw}cqw`,
    '--qs-brand-logo-max-w': `${layout.logoMaxWidthCqw}cqw`,
    '--qs-brand-logo-inset': `${layout.logoInsetCqw}cqw`,
    '--qs-brand-bar-h': `${layout.contactBarCqw}cqw`,
    '--qs-brand-contact-font': `${layout.contactFontCqw}cqw`,
    '--qs-brand-margin': `${layout.marginCqw}cqw`,
  };
}

export const POSITION_PRESETS: Array<{ id: string; label: string; x: number; y: number }> = [
  { id: 'tl', label: 'Top left', x: 16, y: 14 },
  { id: 'tc', label: 'Top centre', x: 50, y: 14 },
  { id: 'tr', label: 'Top right', x: 84, y: 14 },
  { id: 'ml', label: 'Middle left', x: 16, y: 50 },
  { id: 'mc', label: 'Centre', x: 50, y: 50 },
  { id: 'mr', label: 'Middle right', x: 84, y: 50 },
  { id: 'bl', label: 'Bottom left', x: 16, y: 78 },
  { id: 'bc', label: 'Bottom centre', x: 50, y: 78 },
  { id: 'br', label: 'Bottom right', x: 84, y: 78 },
];

/**
 * Reposition layers proportionally when a template is applied to a different
 * aspect ratio. Positions are canvas percentages, so they already scale;
 * clamp them into the target ratio's visible area so nothing lands off-frame.
 */
export function repositionLayersForAspect(layers: TextLayer[], from?: AspectRatio, to?: AspectRatio): TextLayer[] {
  const target = to || '9:16';
  const zone = safeZoneFor(target);
  const src = ASPECT_RATIOS[from || '9:16'] || ASPECT_RATIOS['9:16'];
  const dst = ASPECT_RATIOS[target] || ASPECT_RATIOS['9:16'];
  // Moving to a wider/shorter canvas (e.g. 9:16 → 16:9) shrinks the height
  // faster than the width. Both preview and renderer size fonts against a
  // 1080px-wide reference, so to keep the same vertical rhythm we must scale
  // by the canvas height/width shape ratio (newShape / oldShape), not its
  // square root — the square root still lets stacked portrait layers overlap
  // on landscape. Never upscale.
  const srcShape = src.height / src.width;
  const dstShape = dst.height / dst.width;
  const ratio = dstShape < srcShape ? clamp(dstShape / srcShape, 0.25, 1, 1) : 1;
  const scaled = (v: number, lo: number, hi: number) => clamp(v * ratio, lo, hi, v);
  return layers.map(l => ({
    ...l,
    x: clamp(l.x, Math.max(2, zone.left * 0.6), Math.min(98, 100 - zone.right * 0.6), 50),
    y: clamp(l.y, Math.max(2, zone.top * 0.6), Math.min(98, 100 - zone.bottom * 0.6), 50),
    fontSize: Math.round(scaled(l.fontSize, 12, 200)),
    letterSpacing: scaled(l.letterSpacing, -5, 30),
    background: {
      ...l.background,
      paddingX: scaled(l.background.paddingX, 0, 120),
      paddingY: scaled(l.background.paddingY, 0, 80),
      radius: scaled(l.background.radius, 0, 999),
      borderWidth: scaled(l.background.borderWidth, 0, 20),
    },
    shadow: {
      ...l.shadow,
      blur: scaled(l.shadow.blur, 0, 60),
      offsetX: scaled(l.shadow.offsetX, -30, 30),
      offsetY: scaled(l.shadow.offsetY, -30, 30),
    },
    outline: { ...l.outline, width: scaled(l.outline.width, 0, 20) },
  }));
}

export function resolveTiming(timing: TextLayerTiming, duration: number, clipCount: number): { start: number; end: number } {
  const dur = Math.max(0.1, Number(duration) || 1);
  const clips = Math.max(1, Math.round(Number(clipCount) || 1));
  if (timing?.mode === 'clip') {
    const idx = Math.min(clips, Math.max(1, Math.round(Number(timing.clipIndex) || 1)));
    const per = dur / clips;
    return { start: Math.max(0, (idx - 1) * per), end: Math.min(dur, idx * per) };
  }
  if (timing?.mode === 'custom') {
    const start = clamp(timing.startTime, 0, dur, 0);
    const end = clamp(timing.endTime, start + 0.1, dur, Math.min(dur, start + 5));
    return { start, end: Math.max(start + 0.1, end) };
  }
  return { start: 0, end: dur };
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hexColor(hex, '#000000').slice(1);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
export function rgbToHex(rgb: [number, number, number]): string {
  return '#' + rgb.map(v => Math.min(255, Math.max(0, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}
export function blendHex(fg: string, bg: string, alpha: number): string {
  const a = Math.min(1, Math.max(0, alpha));
  const f = hexToRgb(fg), b = hexToRgb(bg);
  return rgbToHex([f[0] * a + b[0] * (1 - a), f[1] * a + b[1] * (1 - a), f[2] * a + b[2] * (1 - a)]);
}
function luminanceOf(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrastRatio(a: string, b: string): number {
  const la = luminanceOf(a), lb = luminanceOf(b);
  const hi = Math.max(la, lb), lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/** Warn when text is hard to read against its background box (or the photo backdrop). */
export function layerContrastWarning(layer: TextLayer, photoBackdropHex = '#3A3A3A'): string | null {
  if (layer.background?.enabled) {
    const bg = blendHex(layer.background.color, photoBackdropHex, layer.background.opacity);
    const ratio = contrastRatio(layer.color, bg);
    if (ratio < 3) return `Low contrast (${ratio.toFixed(1)}:1) against the text box. Use a darker/lighter box or text colour.`;
    return null;
  }
  const ratio = contrastRatio(layer.color, photoBackdropHex);
  const hasHelp = layer.shadow?.enabled || layer.outline?.enabled;
  if (ratio < (hasHelp ? 1.8 : 3)) {
    return `Low contrast (${ratio.toFixed(1)}:1) against the background. Add a background box, shadow or outline.`;
  }
  return null;
}

/** Build the wire payload for the render worker: resolved text + timing + font URLs. */
export interface RenderTextLayer extends TextLayer {
  resolvedText: string;
  startTime: number;
  endTime: number;
  fontUrl?: string;
}
export function buildRenderTextLayers(
  layers: TextLayer[],
  values: VariableValues,
  opts: { duration: number; clipCount: number; currency?: CurrencyCode; resolveFontUrl?: (layer: TextLayer) => string | undefined }
): RenderTextLayer[] {
  return sanitizeLayers(layers)
    .filter(l => l.text.trim().length > 0)
    .map(l => {
      const resolved = resolveLayerText(l, values, { keepMissing: false, currency: opts.currency });
      const timing = resolveTiming(l.timing, opts.duration, opts.clipCount);
      const fontUrl = opts.resolveFontUrl ? opts.resolveFontUrl(l) : l.fontUrl;
      return {
        ...l,
        text: l.text,
        resolvedText: resolved.text,
        startTime: timing.start,
        endTime: timing.end,
        ...(fontUrl ? { fontUrl } : {}),
      };
    });
}

// ── Built-in PropReel Presets (seed reads these too) ────────────────────────

type PresetLayerSeed = Partial<Omit<TextLayer, 'background' | 'shadow' | 'outline'>> & {
  text: string;
  background?: Partial<TextLayerBackground>;
  shadow?: Partial<TextLayerShadow>;
  outline?: Partial<TextLayerOutline>;
};
type PresetSeed = { id: string; name: string; category: TemplateCategory; aspectRatio: AspectRatio; layers: PresetLayerSeed[] };

const preset = (s: PresetSeed): TextTemplate => ({
  id: s.id,
  userId: '__preset__',
  name: s.name,
  category: s.category,
  aspectRatio: s.aspectRatio,
  isDefault: false,
  isPreset: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  layers: s.layers.map((l, i) => sanitizeLayer({ ...l, id: `${s.id}_l${i + 1}` }, i)),
});

export const PRESET_TEMPLATES: TextTemplate[] = [
  preset({
    id: 'preset_just_listed_price_hero', name: 'Just Listed — Price Hero', category: 'Just Listed', aspectRatio: '9:16',
    layers: [
      { text: 'JUST LISTED', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 700, fontSize: 30, letterSpacing: 6, x: 50, y: 12, color: '#FFFFFF', background: { enabled: true, color: '#800080', opacity: 1, paddingX: 26, paddingY: 10, radius: 999 }, animationIn: 'slide_up' },
      { text: '{{price}}', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 700, fontSize: 96, x: 50, y: 68, color: '#FFFFFF', outline: { enabled: true, color: '#0A0D18', width: 4 }, animationIn: 'zoom' },
      { text: '{{address}}\n{{suburb}}, {{city}}', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 400, fontSize: 34, lineHeight: 1.25, x: 50, y: 78, color: '#FFFFFF', shadow: { enabled: true, color: '#000000', opacity: 0.8, blur: 14, offsetX: 0, offsetY: 4 }, animationIn: 'fade', animationOut: 'fade' },
      { text: '{{beds}} Bed · {{baths}} Bath · {{garages}} Garage', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 400, fontSize: 26, x: 50, y: 86, color: '#F3E8FF', background: { enabled: true, color: '#0A0D18', opacity: 0.72, paddingX: 22, paddingY: 8, radius: 12 }, animationIn: 'slide_up' },
    ],
  }),
  preset({
    id: 'preset_open_house_bold', name: 'Open House — Bold Banner', category: 'Open House', aspectRatio: '9:16',
    layers: [
      { text: 'OPEN HOUSE', fontId: 'anton', fontFamily: 'Anton', fontWeight: 400, fontSize: 110, x: 50, y: 20, color: '#FFFFFF', background: { enabled: true, color: '#0A0D18', opacity: 0.85, paddingX: 32, paddingY: 14, radius: 8 }, animationIn: 'zoom' },
      { text: '{{custom_1}}', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 700, fontSize: 38, x: 50, y: 28, color: '#FDE68A', animationIn: 'slide_up' },
      { text: '{{address}}', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 700, fontSize: 44, x: 50, y: 80, color: '#FFFFFF', shadow: { enabled: true, color: '#000000', opacity: 0.8, blur: 16, offsetX: 0, offsetY: 4 }, animationIn: 'slide_up' },
      { text: '{{agent_name}} · {{agent_phone}}', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 400, fontSize: 26, x: 50, y: 86, color: '#FFFFFF', background: { enabled: true, color: '#800080', opacity: 0.95, paddingX: 22, paddingY: 10, radius: 999 }, animationIn: 'fade' },
    ],
  }),
  preset({
    id: 'preset_sold_ribbon', name: 'Sold — Ribbon', category: 'Sold', aspectRatio: '9:16',
    layers: [
      { text: 'SOLD', fontId: 'bebasneue', fontFamily: 'Bebas Neue', fontWeight: 700, fontSize: 130, x: 50, y: 42, color: '#FFFFFF', background: { enabled: true, color: '#DC2626', opacity: 0.95, paddingX: 42, paddingY: 6, radius: 6 }, animationIn: 'zoom' },
      { text: '{{address}}', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 700, fontSize: 36, x: 50, y: 53, color: '#FFFFFF', shadow: { enabled: true, color: '#000000', opacity: 0.8, blur: 12, offsetX: 0, offsetY: 4 }, animationIn: 'fade' },
      { text: 'Another happy client · {{agency_name}}', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 400, fontSize: 24, x: 50, y: 86, color: '#FFFFFF', background: { enabled: true, color: '#0A0D18', opacity: 0.72, paddingX: 18, paddingY: 8, radius: 999 }, animationIn: 'fade' },
    ],
  }),
  preset({
    id: 'preset_rental_monthly', name: 'Rental — Monthly Price', category: 'Rental', aspectRatio: '4:5',
    layers: [
      { text: 'TO LET', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 700, fontSize: 32, letterSpacing: 5, x: 50, y: 12, color: '#0A0D18', background: { enabled: true, color: '#FFFFFF', opacity: 0.95, paddingX: 24, paddingY: 10, radius: 999 }, animationIn: 'slide_up' },
      { text: '{{price}}', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 700, fontSize: 82, x: 50, y: 70, color: '#FFFFFF', outline: { enabled: true, color: '#0A0D18', width: 4 }, animationIn: 'zoom' },
      { text: '{{beds}} Bed · {{baths}} Bath · {{garages}} Garage', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 400, fontSize: 28, x: 50, y: 80, color: '#FFFFFF', background: { enabled: true, color: '#0A0D18', opacity: 0.72, paddingX: 20, paddingY: 8, radius: 12 }, animationIn: 'slide_up' },
      { text: '{{address}}', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 400, fontSize: 24, x: 50, y: 86, color: '#F3E8FF', animationIn: 'fade' },
    ],
  }),
  preset({
    id: 'preset_luxury_serif', name: 'Luxury — Serif Statement', category: 'Luxury', aspectRatio: '9:16',
    layers: [
      { text: 'Exclusive Living', fontId: 'playfair', fontFamily: 'Playfair Display', fontWeight: 400, italic: true, fontSize: 78, x: 50, y: 72, color: '#F5E6C8', shadow: { enabled: true, color: '#000000', opacity: 0.75, blur: 14, offsetX: 0, offsetY: 4 }, animationIn: 'fade' },
      { text: '{{price}}', fontId: 'cormorant', fontFamily: 'Cormorant Garamond', fontWeight: 700, fontSize: 92, x: 50, y: 82, color: '#FFFFFF', animationIn: 'slide_up' },
      { text: '{{suburb}} · {{city}}', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 400, fontSize: 24, letterSpacing: 3, uppercase: true, x: 50, y: 88, color: '#F5E6C8', animationIn: 'fade' },
    ],
  }),
  preset({
    id: 'preset_luxury_cinematic', name: 'Luxury — Cinematic Title', category: 'Luxury', aspectRatio: '16:9',
    layers: [
      { text: '{{suburb}}', fontId: 'cormorant', fontFamily: 'Cormorant Garamond', fontWeight: 400, italic: true, fontSize: 110, x: 28, y: 68, color: '#F5E6C8', shadow: { enabled: true, color: '#000000', opacity: 0.8, blur: 18, offsetX: 0, offsetY: 4 }, animationIn: 'slide_up' },
      { text: '{{address}}', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 400, fontSize: 32, letterSpacing: 3, uppercase: true, x: 28, y: 80, color: '#FFFFFF', animationIn: 'fade' },
      { text: '{{price}}', fontId: 'playfair', fontFamily: 'Playfair Display', fontWeight: 700, fontSize: 56, align: 'right', x: 80, y: 82, color: '#FFFFFF', animationIn: 'fade' },
    ],
  }),
  preset({
    id: 'preset_modern_minimal', name: 'Modern Minimal — Bottom Bar', category: 'Just Listed', aspectRatio: '9:16',
    layers: [
      { text: '{{price}}', fontId: 'dmsans', fontFamily: 'DM Sans', fontWeight: 700, fontSize: 74, x: 50, y: 74, color: '#FFFFFF', background: { enabled: true, color: '#111827', opacity: 0.82, paddingX: 34, paddingY: 20, radius: 22 }, animationIn: 'slide_up' },
      { text: '{{address}} · {{suburb}}', fontId: 'dmsans', fontFamily: 'DM Sans', fontWeight: 400, fontSize: 28, x: 50, y: 82, color: '#E5E7EB', animationIn: 'fade' },
      { text: '{{beds}}  ·  {{baths}}  ·  {{garages}}', fontId: 'dmsans', fontFamily: 'DM Sans', fontWeight: 400, fontSize: 26, x: 50, y: 88, color: '#A7F3D0', animationIn: 'fade' },
    ],
  }),
  preset({
    id: 'preset_square_feature_stack', name: 'Square Social — Feature Stack', category: 'Just Listed', aspectRatio: '1:1',
    layers: [
      { text: '{{price}}', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 700, fontSize: 84, x: 50, y: 16, color: '#FFFFFF', background: { enabled: true, color: '#800080', opacity: 0.95, paddingX: 28, paddingY: 12, radius: 16 }, animationIn: 'zoom' },
      { text: '{{address}}', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 700, fontSize: 36, x: 50, y: 72, color: '#FFFFFF', shadow: { enabled: true, color: '#000000', opacity: 0.8, blur: 12, offsetX: 0, offsetY: 3 }, animationIn: 'slide_up' },
      { text: '{{beds}} Bed · {{baths}} Bath · {{floor_size}}', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 400, fontSize: 26, x: 50, y: 81, color: '#FFFFFF', background: { enabled: true, color: '#0A0D18', opacity: 0.7, paddingX: 18, paddingY: 8, radius: 10 }, animationIn: 'fade' },
    ],
  }),
  preset({
    id: 'preset_agent_contact_card', name: 'Agent Contact Card', category: 'Custom', aspectRatio: '4:5',
    layers: [
      { text: '{{agent_name}}', fontId: 'playfair', fontFamily: 'Playfair Display', fontWeight: 700, fontSize: 66, x: 50, y: 70, color: '#FFFFFF', animationIn: 'slide_up' },
      { text: '{{agency_name}}', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 400, fontSize: 26, letterSpacing: 2, uppercase: true, x: 50, y: 77, color: '#E9D5FF', animationIn: 'fade' },
      { text: '{{agent_phone}} · {{agent_email}}', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 400, fontSize: 24, x: 50, y: 85, color: '#FFFFFF', background: { enabled: true, color: '#800080', opacity: 0.9, paddingX: 22, paddingY: 10, radius: 999 }, animationIn: 'fade' },
    ],
  }),
  preset({
    id: 'preset_landscape_open_home', name: 'Landscape — Listing Lower Third', category: 'Just Listed', aspectRatio: '16:9',
    layers: [
      { text: '{{price}}', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 700, fontSize: 76, align: 'left', x: 28, y: 80, color: '#FFFFFF', animationIn: 'slide_up' },
      { text: '{{address}}, {{suburb}} · {{beds}} Bed · {{baths}} Bath', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 400, fontSize: 28, align: 'left', x: 28, y: 88, color: '#E9D5FF', animationIn: 'fade' },
      { text: '{{agency_name}}', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 400, fontSize: 24, align: 'right', x: 80, y: 86, color: '#FFFFFF', animationIn: 'fade' },
    ],
  }),
  preset({
    id: 'preset_editorial_serif_villa', name: 'Editorial Serif & Geometric Sans', category: 'Luxury', aspectRatio: '4:5',
    layers: [
      { text: 'FOR SALE', fontId: 'playfair', fontFamily: 'Playfair Display', fontWeight: 700, fontSize: 124, letterSpacing: 1, x: 50, y: 11, color: '#FFFFFF', shadow: { enabled: true, color: '#000000', opacity: 0.35, blur: 10, offsetX: 0, offsetY: 4 }, animationIn: 'fade' },
      { text: '{{price}}', fontId: 'playfair', fontFamily: 'Playfair Display', fontWeight: 700, fontSize: 96, x: 50, y: 22, color: '#FFFFFF', shadow: { enabled: true, color: '#000000', opacity: 0.35, blur: 10, offsetX: 0, offsetY: 4 }, animationIn: 'fade' },
      { text: '{{suburb}}, {{city}}', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 700, fontSize: 44, letterSpacing: 2, uppercase: true, x: 50, y: 82, color: '#FFFFFF', shadow: { enabled: true, color: '#000000', opacity: 0.35, blur: 10, offsetX: 0, offsetY: 4 }, animationIn: 'fade' },
      { text: '{{beds}} BEDROOMS • {{baths}} BATHROOMS', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 700, fontSize: 32, letterSpacing: 2, uppercase: true, x: 50, y: 88, color: '#FFFFFF', shadow: { enabled: true, color: '#000000', opacity: 0.35, blur: 10, offsetX: 0, offsetY: 4 }, animationIn: 'fade' },
      { text: '{{agent_name}} • {{agency_name}}', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 700, fontSize: 30, letterSpacing: 2, uppercase: true, x: 50, y: 93.5, color: '#FFFFFF', shadow: { enabled: true, color: '#000000', opacity: 0.35, blur: 10, offsetX: 0, offsetY: 4 }, animationIn: 'fade' },
    ],
  }),
  preset({
    id: 'preset_modern_sans_gold_banner', name: 'Sleek Modern Sans & Gold Banner', category: 'Luxury', aspectRatio: '4:5',
    layers: [
      { text: 'FOR SALE', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 700, fontSize: 112, letterSpacing: 1, uppercase: true, x: 50, y: 11, color: '#FFFFFF', shadow: { enabled: true, color: '#000000', opacity: 0.4, blur: 12, offsetX: 0, offsetY: 4 }, animationIn: 'fade' },
      { text: '{{price}}', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 700, fontSize: 108, x: 50, y: 22, color: '#FFFFFF', background: { enabled: true, color: '#C6A664', opacity: 0.78, paddingX: 80, paddingY: 14, radius: 2, borderColor: '#000000', borderWidth: 0, gradient: { enabled: true, from: '#F5DE9B', to: '#B68A3F', angle: 90 } }, shadow: { enabled: true, color: '#000000', opacity: 0.4, blur: 12, offsetX: 0, offsetY: 4 }, animationIn: 'fade' },
      { text: '{{suburb}}, {{city}}', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 700, fontSize: 44, letterSpacing: 1, uppercase: true, x: 50, y: 32, color: '#FFFFFF', shadow: { enabled: true, color: '#000000', opacity: 0.4, blur: 12, offsetX: 0, offsetY: 4 }, animationIn: 'fade' },
      { text: '{{beds}} BEDS • {{baths}} BATHS', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 700, fontSize: 36, letterSpacing: 1, uppercase: true, x: 50, y: 38, color: '#FFFFFF', shadow: { enabled: true, color: '#000000', opacity: 0.4, blur: 12, offsetX: 0, offsetY: 4 }, animationIn: 'fade' },
      { text: '{{agent_name}} • {{agent_phone}}', fontId: 'poppins', fontFamily: 'Poppins', fontWeight: 700, fontSize: 34, letterSpacing: 1, uppercase: true, x: 50, y: 93, color: '#FFFFFF', shadow: { enabled: true, color: '#000000', opacity: 0.4, blur: 12, offsetX: 0, offsetY: 4 }, animationIn: 'fade' },
    ],
  }),
  preset({
    id: 'preset_neon_glow_penthouse', name: 'High-Contrast Futuristic Neon Glow', category: 'Luxury', aspectRatio: '4:5',
    layers: [
      { text: 'FOR SALE', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 700, fontSize: 108, letterSpacing: 2, uppercase: true, x: 50, y: 11, color: '#FFFFFF', shadow: { enabled: true, color: '#4DF2FF', opacity: 0.9, blur: 16, offsetX: 0, offsetY: 0 }, animationIn: 'fade' },
      { text: '{{price}}', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 700, fontSize: 102, x: 50, y: 68, color: '#FFFFFF', background: { enabled: true, color: '#181E26', opacity: 0.72, paddingX: 60, paddingY: 14, radius: 24, borderColor: '#000000', borderWidth: 0 }, backgroundGroup: 'neon_lower_scrim', groupBox: { x: 11.4, y: 63.2, width: 77, height: 25 }, shadow: { enabled: true, color: '#4DF2FF', opacity: 0.9, blur: 16, offsetX: 0, offsetY: 0 }, animationIn: 'fade' },
      { text: '{{suburb}}, {{city}}', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 700, fontSize: 44, letterSpacing: 1.5, uppercase: true, x: 50, y: 79, color: '#FFFFFF', backgroundGroup: 'neon_lower_scrim', shadow: { enabled: true, color: '#4DF2FF', opacity: 0.85, blur: 12, offsetX: 0, offsetY: 0 }, animationIn: 'fade' },
      { text: '{{beds}} BEDS • {{baths}} BATHS', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 700, fontSize: 36, letterSpacing: 1.5, uppercase: true, x: 50, y: 85, color: '#FFFFFF', backgroundGroup: 'neon_lower_scrim', shadow: { enabled: true, color: '#4DF2FF', opacity: 0.85, blur: 12, offsetX: 0, offsetY: 0 }, animationIn: 'fade' },
      { text: '{{agent_name}} • {{agency_name}}', fontId: 'montserrat', fontFamily: 'Montserrat', fontWeight: 700, fontSize: 30, letterSpacing: 1.5, uppercase: true, x: 50, y: 93, color: '#FFFFFF', background: { enabled: true, color: '#181E26', opacity: 0.95, paddingX: 32, paddingY: 10, radius: 999, borderColor: '#29E3FF', borderWidth: 2 }, shadow: { enabled: true, color: '#4DF2FF', opacity: 0.8, blur: 10, offsetX: 0, offsetY: 0 }, animationIn: 'fade' },
    ],
  }),
  preset({
    id: 'preset_sculptural_pill_badge', name: 'Sculptural Pill-Badge Overlay', category: 'Luxury', aspectRatio: '4:5',
    layers: [
      { text: 'FOR SALE', fontId: 'dmsans', fontFamily: 'DM Sans', fontWeight: 700, fontSize: 28, letterSpacing: 1.5, uppercase: true, align: 'left', x: 21.2, y: 10.75, color: '#F8FAFC', background: { enabled: true, color: '#1E2D3D', opacity: 0.95, paddingX: 28, paddingY: 6, radius: 999, borderColor: '#9C7A54', borderWidth: 6 }, backgroundGroup: 'sculptural_pill', groupBox: { x: 5.8, y: 6.4, width: 51.1, height: 21.9 }, shadow: { enabled: false, color: '#000000', opacity: 0.35, blur: 8, offsetX: 0, offsetY: 3 }, animationIn: 'fade' },
      { text: '{{price}}', fontId: 'dmsans', fontFamily: 'DM Sans', fontWeight: 700, fontSize: 70, align: 'left', x: 31.2, y: 14.75, color: '#F8FAFC', backgroundGroup: 'sculptural_pill', shadow: { enabled: false, color: '#000000', opacity: 0.35, blur: 8, offsetX: 0, offsetY: 3 }, animationIn: 'fade' },
      { text: '{{suburb}}, {{city}}', fontId: 'dmsans', fontFamily: 'DM Sans', fontWeight: 700, fontSize: 32, letterSpacing: 1.5, uppercase: true, align: 'left', x: 27.9, y: 19.5, color: '#F8FAFC', backgroundGroup: 'sculptural_pill', shadow: { enabled: false, color: '#000000', opacity: 0.35, blur: 8, offsetX: 0, offsetY: 3 }, animationIn: 'fade' },
      { text: '{{beds}} BEDS • {{baths}} BATHS', fontId: 'dmsans', fontFamily: 'DM Sans', fontWeight: 700, fontSize: 28, letterSpacing: 1.5, uppercase: true, align: 'left', x: 24.4, y: 21.95, color: '#F8FAFC', backgroundGroup: 'sculptural_pill', shadow: { enabled: false, color: '#000000', opacity: 0.35, blur: 8, offsetX: 0, offsetY: 3 }, animationIn: 'fade' },
      { text: '{{agent_name}} • {{agency_name}}', fontId: 'dmsans', fontFamily: 'DM Sans', fontWeight: 700, fontSize: 24, letterSpacing: 1.5, uppercase: true, align: 'left', x: 30.8, y: 24.25, color: '#F8FAFC', backgroundGroup: 'sculptural_pill', shadow: { enabled: false, color: '#000000', opacity: 0.35, blur: 8, offsetX: 0, offsetY: 3 }, animationIn: 'fade' },
    ],
  }),
];

// ── Color palettes for the Text Overlay editor ───────────────────────────────

export interface OverlayPaletteColour {
  hex: string;
  label: string;
}
export interface OverlayPalette {
  id: string;
  name: string;
  colours: OverlayPaletteColour[];
}

export const TEXT_OVERLAY_COLOR_PALETTES: OverlayPalette[] = [
  {
    id: 'editorial_serif_villa',
    name: 'Editorial Serif & Geometric Sans',
    colours: [
      { hex: '#FFFFFF', label: 'Primary text' },
      { hex: '#C8C0B4', label: 'Warm raw concrete' },
      { hex: '#232526', label: 'Dark bronze charcoal' },
      { hex: '#A67B5B', label: 'Natural wood soffit' },
      { hex: '#4A5D3F', label: 'Olive forest green' },
    ],
  },
  {
    id: 'modern_sans_gold_banner',
    name: 'Sleek Modern Sans & Gold Banner',
    colours: [
      { hex: '#FFFFFF', label: 'Primary text' },
      { hex: '#C6A664', label: 'Warm metallic gold' },
      { hex: '#1D3554', label: 'Deep twilight navy' },
      { hex: '#F5C27B', label: 'Warm tungsten glow' },
      { hex: '#8C583A', label: 'Teak wood cladding' },
      { hex: '#8D9194', label: 'Cool concrete' },
    ],
  },
  {
    id: 'neon_glow_penthouse',
    name: 'High-Contrast Futuristic Neon Glow',
    colours: [
      { hex: '#FFFFFF', label: 'Primary text' },
      { hex: '#4DF2FF', label: 'Electric cyan glow' },
      { hex: '#181E26', label: 'Frosted slate scrim' },
      { hex: '#29E3FF', label: 'Cyan trim' },
      { hex: '#A855F7', label: 'Violet wall light' },
      { hex: '#E6E9EC', label: 'Off-white wall' },
      { hex: '#E8E2D8', label: 'Cream bouclé seating' },
    ],
  },
  {
    id: 'sculptural_pill_badge',
    name: 'Sculptural Pill-Badge Overlay',
    colours: [
      { hex: '#F8FAFC', label: 'Off-white text' },
      { hex: '#1E2D3D', label: 'Deep slate navy pill' },
      { hex: '#9C7A54', label: 'Brushed bronze border' },
      { hex: '#E8C6B0', label: 'Soft peach sky' },
      { hex: '#F4DFC8', label: 'Blush sunset sky' },
      { hex: '#8A5A3C', label: 'Warm cedar siding' },
      { hex: '#D8C3A5', label: 'Travertine stone' },
      { hex: '#2C5364', label: 'Infinity pool water' },
    ],
  },
];

// ── Template palette for thumbnail cards ────────────────────────────────────

export const TEMPLATE_CATEGORY_COLOUR: Record<string, string> = {
  'Just Listed': '#800080',
  'Open House': '#B45309',
  'Sold': '#B91C1C',
  'Rental': '#0369A1',
  'Luxury': '#4C1D95',
  'Custom': '#374151',
};
