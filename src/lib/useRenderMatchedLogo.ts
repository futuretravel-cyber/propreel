import { useEffect, useState } from 'react';

/**
 * Preview-side mirror of the render worker's logo fit:
 *   _trim_logo_padding() + _fit_logo_tile() in modal/app_propreel_minimax.py
 *
 * The worker trims dead border from the uploaded logo (real transparency when
 * present, otherwise luminance distance from the border/background colour),
 * then adds a symmetric 4% air margin, and only then fits the mark into
 * `card_logo_h` x `card_logo_max_w` (230 x 340 at 1080p). The studio previews
 * used to show the raw file, so a wide logo with a padded plate letterboxed
 * at 340x134 while the render showed the trimmed mark at 340x166.
 *
 * This hook returns a data URL of the trimmed + air-padded logo (capped to
 * 1024 px for preview) so the existing max-height / max-width CSS produces the
 * same on-screen size and aspect ratio as the rendered video. If the image
 * cannot be analysed (CORS, decode error, tiny file, no confident box) it
 * falls back to the original URL.
 */

const ANALYSIS_MAX = 1024;
const OUTPUT_MAX = 1024;

const cache = new Map<string, Promise<string>>();

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('logo load failed'));
    img.src = url;
  });
}

function percentileSorted(sorted: Float32Array, q: number): number {
  const n = sorted.length;
  if (!n) return 0;
  const idx = (n - 1) * q;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function medianSorted(sorted: Float32Array): number {
  const n = sorted.length;
  if (!n) return 0;
  const mid = n >> 1;
  return n % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

type RGB = [number, number, number];

function medianColour(data: Uint8ClampedArray, aw: number, ah: number, x0: number, y0: number, x1: number, y1: number, fallback: RGB): RGB {
  const xs = Math.max(0, Math.min(aw, x0));
  const xe = Math.max(xs, Math.min(aw, x1));
  const ys = Math.max(0, Math.min(ah, y0));
  const ye = Math.max(ys, Math.min(ah, y1));
  const count = (xe - xs) * (ye - ys);
  if (count <= 0) return fallback;
  const r = new Float32Array(count);
  const g = new Float32Array(count);
  const b = new Float32Array(count);
  let i = 0;
  for (let y = ys; y < ye; y++) {
    for (let x = xs; x < xe; x++) {
      const p = (y * aw + x) * 4;
      r[i] = data[p];
      g[i] = data[p + 1];
      b[i] = data[p + 2];
      i++;
    }
  }
  r.sort(); g.sort(); b.sort();
  return [medianSorted(r), medianSorted(g), medianSorted(b)];
}

function opaqueCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d');
  return { canvas, ctx };
}

async function computeTrimmedLogo(url: string): Promise<string> {
  const img = await loadImage(url);
  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  if (!nw || !nh || nw < 40 || nh < 40) return url;

  const s = Math.min(1, ANALYSIS_MAX / Math.max(nw, nh));
  const aw = Math.max(1, Math.round(nw * s));
  const ah = Math.max(1, Math.round(nh * s));
  const analysis = opaqueCanvas(aw, ah);
  if (!analysis.ctx) return url;
  analysis.ctx.drawImage(img, 0, 0, aw, ah);
  const data = analysis.ctx.getImageData(0, 0, aw, ah).data;

  // 1. Real transparency: alpha bounding box (PIL Image.getbbox on the alpha channel).
  let aMinX = aw, aMinY = ah, aMaxX = -1, aMaxY = -1;
  for (let y = 0; y < ah; y++) {
    for (let x = 0; x < aw; x++) {
      if (data[(y * aw + x) * 4 + 3] > 0) {
        if (x < aMinX) aMinX = x;
        if (x > aMaxX) aMaxX = x;
        if (y < aMinY) aMinY = y;
        if (y > aMaxY) aMaxY = y;
      }
    }
  }
  if (aMaxX >= aMinX && aMaxY >= aMinY) {
    const bw = aMaxX - aMinX + 1;
    const bh = aMaxY - aMinY + 1;
    if (bw >= aw * 0.25 && bh >= ah * 0.25 && (bw < aw || bh < ah)) {
      // Alpha artwork: crop to it and centre on a transparent 4% air margin.
      const left = Math.max(0, Math.floor(aMinX / s));
      const top = Math.max(0, Math.floor(aMinY / s));
      const right = Math.min(nw, Math.ceil((aMaxX + 1) / s));
      const bottom = Math.min(nh, Math.ceil((aMaxY + 1) / s));
      const cw = right - left;
      const ch = bottom - top;
      const pad = Math.max(2, Math.round(0.04 * Math.max(cw, ch)));
      const ow = cw + 2 * pad;
      const oh = ch + 2 * pad;
      const k = Math.min(1, OUTPUT_MAX / Math.max(ow, oh));
      const outW = Math.max(1, Math.round(ow * k));
      const outH = Math.max(1, Math.round(oh * k));
      const out = opaqueCanvas(outW, outH);
      if (!out.ctx) return url;
      out.ctx.imageSmoothingQuality = 'high';
      out.ctx.drawImage(img, left, top, cw, ch, pad * k, pad * k, cw * k, ch * k);
      return out.canvas.toDataURL('image/png');
    }
  }

  // 2. Opaque mark: find content by luminance distance from the border colour.
  const lum = new Float32Array(aw * ah);
  for (let i = 0, p = 0; i < lum.length; i++, p += 4) {
    lum[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }
  const ring = Math.max(1, Math.floor(Math.min(aw, ah) / 40));
  const border: number[] = [];
  for (let y = 0; y < ring; y++) for (let x = 0; x < aw; x++) border.push(lum[y * aw + x]);
  for (let y = ah - ring; y < ah; y++) for (let x = 0; x < aw; x++) border.push(lum[y * aw + x]);
  for (let y = 0; y < ah; y++) for (let x = 0; x < ring; x++) border.push(lum[y * aw + x]);
  for (let y = 0; y < ah; y++) for (let x = aw - ring; x < aw; x++) border.push(lum[y * aw + x]);
  const borderSorted = Float32Array.from(border).sort();
  const bg = medianSorted(borderSorted);
  const borderDiffs = new Float32Array(border.length);
  for (let i = 0; i < border.length; i++) borderDiffs[i] = Math.abs(border[i] - bg);
  borderDiffs.sort();
  const bgTexture = percentileSorted(borderDiffs, 0.75) * 2;
  const lumSorted = lum.slice().sort();
  const span = percentileSorted(lumSorted, 0.995) - percentileSorted(lumSorted, 0.005);
  const thr = Math.max(30, span * 0.3, bgTexture);

  let cTop = ah, cBottom = -1, cLeft = aw, cRight = -1;
  for (let y = 0; y < ah; y++) {
    for (let x = 0; x < aw; x++) {
      const i = y * aw + x;
      if (data[i * 4 + 3] >= 128 && Math.abs(lum[i] - bg) >= thr) {
        if (y < cTop) cTop = y;
        if (y > cBottom) cBottom = y;
        if (x < cLeft) cLeft = x;
        if (x > cRight) cRight = x;
      }
    }
  }
  if (cBottom < 0 || cRight < 0) return url;
  const aBottom = cBottom + 1;
  const aRight = cRight + 1;
  if (cTop > ah * 0.45 || ah - aBottom > ah * 0.45) return url;
  if (cLeft > aw * 0.45 || aw - aRight > aw * 0.45) return url;
  if (aBottom - cTop < ah * 0.25 || aRight - cLeft < aw * 0.25) return url;
  if (cTop === 0 && cLeft === 0 && aBottom === ah && aRight === aw) return url;

  const left = Math.max(0, Math.floor(cLeft / s));
  const top = Math.max(0, Math.floor(cTop / s));
  const right = Math.min(nw, Math.ceil(aRight / s));
  const bottom = Math.min(nh, Math.ceil(aBottom / s));
  const cw = right - left;
  const ch = bottom - top;
  const target = Math.max(2, Math.round(0.04 * Math.max(cw, ch)));
  const room = Math.min(left, top, nw - right, nh - bottom);
  const ow = cw + 2 * target;
  const oh = ch + 2 * target;
  const k = Math.min(1, OUTPUT_MAX / Math.max(ow, oh));
  const outW = Math.max(1, Math.round(ow * k));
  const outH = Math.max(1, Math.round(oh * k));
  const out = opaqueCanvas(outW, outH);
  if (!out.ctx) return url;
  out.ctx.imageSmoothingQuality = 'high';
  const rx = outW / ow;
  const ry = outH / oh;

  if (room >= target) {
    // Real pixels already carry enough air: crop the trimmed box with margin.
    out.ctx.drawImage(img, left - target, top - target, ow, oh, 0, 0, outW, outH);
    return out.canvas.toDataURL('image/png');
  }

  // A side is flush to the file edge: extend each side from its own colour.
  const band = Math.max(1, Math.floor(Math.min(aRight - cLeft, aBottom - cTop) / 25));
  const ringFallback: RGB = [0, 0, 0];
  const ringColour = medianColour(data, aw, ah, aw - ring, 0, aw, ah, ringFallback);
  const topC = medianColour(data, aw, ah, cLeft, Math.max(0, cTop - band), aRight, cTop, ringColour);
  const botC = medianColour(data, aw, ah, cLeft, aBottom, aRight, Math.min(ah, aBottom + band), ringColour);
  const leftC = medianColour(data, aw, ah, Math.max(0, cLeft - band), cTop, cLeft, aBottom, ringColour);
  const rightC = medianColour(data, aw, ah, aRight, cTop, Math.min(aw, aRight + band), aBottom, ringColour);
  const css = (c: RGB, k2 = 1) => `rgb(${Math.round(c[0] * k2)}, ${Math.round(c[1] * k2)}, ${Math.round(c[2] * k2)})`;
  const mid = (a: RGB, b: RGB): RGB => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const ctx = out.ctx;
  const padX = target * rx;
  const padY = target * ry;
  const edgeW = outW - padX * 2 - cw * rx;
  const edgeH = outH - padY * 2 - ch * ry;
  ctx.fillStyle = css(topC);
  ctx.fillRect(0, 0, outW, padY);
  ctx.fillStyle = css(botC);
  ctx.fillRect(0, padY + ch * ry, outW, edgeH);
  ctx.fillStyle = css(leftC);
  ctx.fillRect(0, padY, padX, ch * ry);
  ctx.fillStyle = css(rightC);
  ctx.fillRect(padX + cw * rx, padY, edgeW, ch * ry);
  ctx.fillStyle = css(mid(topC, leftC));
  ctx.fillRect(0, 0, padX, padY);
  ctx.fillStyle = css(mid(topC, rightC));
  ctx.fillRect(padX + cw * rx, 0, edgeW, padY);
  ctx.fillStyle = css(mid(botC, leftC));
  ctx.fillRect(0, padY + ch * ry, padX, edgeH);
  ctx.fillStyle = css(mid(botC, rightC));
  ctx.fillRect(padX + cw * rx, padY + ch * ry, edgeW, edgeH);
  ctx.drawImage(img, left, top, cw, ch, padX, padY, cw * rx, ch * ry);
  return out.canvas.toDataURL('image/png');
}

/** Returns a cached promise for the worker-matched (trimmed) preview logo. */
export function renderMatchedLogoUrl(url: string): Promise<string> {
  const hit = cache.get(url);
  if (hit) return hit;
  const pending = computeTrimmedLogo(url).catch(() => url);
  cache.set(url, pending);
  if (cache.size > 40) {
    const first = cache.keys().next().value;
    if (first !== undefined && first !== url) cache.delete(first);
  }
  return pending;
}

/** Logo src for studio previews: the worker-trimmed mark, or the raw file
 *  while preparing / when the browser cannot read the pixels. */
export function useRenderMatchedLogo(url?: string | null): string | null {
  const [src, setSrc] = useState<string | null>(url || null);
  useEffect(() => {
    if (!url) {
      setSrc(null);
      return;
    }
    let cancelled = false;
    setSrc(url);
    renderMatchedLogoUrl(url).then(trimmed => {
      if (!cancelled) setSrc(trimmed);
    });
    return () => { cancelled = true; };
  }, [url]);
  return src;
}
