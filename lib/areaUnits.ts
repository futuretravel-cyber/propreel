// Area measurement units for the South African site.
// Stored on listings and listing drafts so the selected unit follows the
// property from the form into scripts, descriptions and exports.
export type AreaUnit = 'm²' | 'sq ft';

export const AREA_UNITS: AreaUnit[] = ['m²', 'sq ft'];

const SQFT_PER_SQM = 10.7639104167;

export function normalizeAreaUnit(value: unknown): AreaUnit {
  const s = String(value ?? '').trim().toLowerCase();
  if (s === 'sq ft' || s === 'sqft' || s === 'ft²' || s === 'ft2' || s === 'square feet') return 'sq ft';
  return 'm²';
}

/** Convert a typed area number between units; empty/invalid values stay as typed. */
export function convertArea(value: unknown, from: AreaUnit, to: AreaUnit): string {
  const raw = String(value ?? '').trim();
  if (!raw || from === to) return raw;
  const n = Number(raw.replace(/,/g, ''));
  if (!Number.isFinite(n) || n <= 0) return raw;
  const converted = to === 'sq ft' ? n * SQFT_PER_SQM : n / SQFT_PER_SQM;
  const rounded = Math.round(converted * 10) / 10;
  return String(Number.isInteger(rounded) ? rounded : rounded);
}

/** Format a typed area value with the chosen unit, e.g. "280 sq ft". */
export function formatArea(value: unknown, unit: AreaUnit): string {
  const s = String(value ?? '').trim();
  if (!s) return '';
  if (/m²|sqm|sq\s?m|sq\.?\s?ft|sqft|ft²/i.test(s)) return s;
  return `${s} ${normalizeAreaUnit(unit)}`;
}

/** Short phrase for AI prompts: the unit and its full name. */
export function areaUnitPrompt(unit: AreaUnit): string {
  return unit === 'sq ft'
    ? 'sq ft (square feet) — use this exact unit for all area measurements; never convert to m²'
    : 'm² (square metres) — use this exact unit for all area measurements; never convert to sq ft';
}
