/**
 * One-shot hand-off into the Studio Video Generator.
 * A listing card, a project card or the Property Description tab queues its
 * photos + voiceover script here, then navigates to /studio?tab=video — the
 * Studio consumes it once on mount.
 */
export interface VideoPrefill {
  images?: string[];
  script?: string;
  title?: string;
  /** Listing details (including the chosen area unit) carried into the wizard. */
  listingFields?: Record<string, string>;
}

const KEY = 'propreel_video_prefill';

export function queueVideoRender(prefill: VideoPrefill): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(prefill));
  } catch {
    // sessionStorage unavailable (private mode quota) — render just starts empty
  }
}

import { normalizeAreaUnit } from '../../lib/areaUnits';
import { normalizeCurrency } from '../../lib/currencies';

/** Map a saved listing/project into the wizard's Step-1 listing fields. */
export function listingFieldsFromProject(p: any): Record<string, string> {
  return {
    address: p?.address || '',
    suburb: p?.suburb || '',
    city: p?.city || '',
    province: p?.province || '',
    price: p?.price != null && p.price !== 0 ? String(p.price) : '',
    currency: normalizeCurrency(p?.currency),
    propertyType: p?.propertyType || 'House',
    bedrooms: p?.bedrooms != null ? String(p.bedrooms) : '',
    bathrooms: p?.bathrooms != null ? String(p.bathrooms) : '',
    garages: p?.garages != null ? String(p.garages) : '',
    erf: p?.erfSize ? String(p.erfSize) : '',
    floor: p?.floorSize ? String(p.floorSize) : '',
    areaUnit: normalizeAreaUnit(p?.areaUnit),
  };
}

export function takeVideoRender(): VideoPrefill | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    sessionStorage.removeItem(KEY);
    return JSON.parse(raw) as VideoPrefill;
  } catch {
    return null;
  }
}
