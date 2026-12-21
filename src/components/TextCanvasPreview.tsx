import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useRenderMatchedLogo } from '../lib/useRenderMatchedLogo';
import {
  ASPECT_RATIOS,
  FONT_OPTIONS,
  fontCssFamily,
  loadCuratedFontFaces,
  loadUploadedFontFace,
  brandingLayoutFor,
  resolveLayerText,
  safeZoneFor,
  hexToRgb,
  sanitizeLayers,
  type AspectRatio,
  type TextLayer,
  type UserFont,
  type VariableValues,
} from '../../lib/textTemplates';

function rgba(hex: string, alpha: number): string {
  try {
    const [r, g, b] = hexToRgb(hex);
    return `rgba(${r}, ${g}, ${b}, ${Math.min(1, Math.max(0, alpha))})`;
  } catch {
    return hex;
  }
}

function backgroundCss(bg: TextLayer['background']): CSSProperties {
  if (!bg.enabled) return {};
  if (bg.gradient?.enabled) {
    return {
      background: `linear-gradient(${bg.gradient.angle}deg, ${rgba(bg.gradient.from, bg.opacity)} 0%, ${rgba(bg.gradient.to, bg.opacity)} 100%)`,
    };
  }
  return { backgroundColor: rgba(bg.color, bg.opacity) };
}

function animName(a: string): string | null {
  switch (a) {
    case 'fade': return 'pr-fade';
    case 'slide_up': return 'pr-slide-up';
    case 'slide_left': return 'pr-slide-left';
    case 'typewriter': return 'pr-typewriter';
    case 'zoom': return 'pr-zoom';
    default: return null;
  }
}

export interface BrandingOverlayConfig {
  enabled: boolean;
  photoUrl?: string | null;
  logoUrl?: string | null;
  contactLine?: string;
  useAvatar?: boolean;
  avatarPhotoUrl?: string | null;
  initial?: string;
}

export interface TextCanvasPreviewProps {
  layers: TextLayer[];
  aspectRatio: AspectRatio;
  photoUrl?: string;
  values: VariableValues;
  fonts?: UserFont[];
  showSafeZone?: boolean;
  selectedLayerId?: string | null;
  onSelectLayer?: (id: string) => void;
  onMoveLayer?: (id: string, x: number, y: number) => void;
  animateKey?: number;
  compact?: boolean;
  className?: string;
  brandingOverlay?: BrandingOverlayConfig;
}

/**
 * Live text-overlay preview. Sizes are expressed in cqw (container width
 * units), using the same 1080px reference width as the server renderer, so
 * text keeps its relative size in every aspect ratio.
 */
export default function TextCanvasPreview({
  layers,
  aspectRatio,
  photoUrl,
  values,
  fonts = [],
  showSafeZone = false,
  selectedLayerId = null,
  onSelectLayer,
  onMoveLayer,
  animateKey,
  compact = false,
  className = '',
  brandingOverlay,
}: TextCanvasPreviewProps) {
  const dims = ASPECT_RATIOS[aspectRatio] || ASPECT_RATIOS['9:16'];
  const zone = safeZoneFor(aspectRatio);
  const brandLayout = brandingLayoutFor(aspectRatio);
  const logoSrc = useRenderMatchedLogo(brandingOverlay?.enabled ? brandingOverlay.logoUrl : null);
  const showAvatar = !!brandingOverlay?.useAvatar;
  const showProfile = !!brandingOverlay && (brandingOverlay.enabled || showAvatar);
  const profileSrc = showAvatar
    ? (brandingOverlay?.avatarPhotoUrl || brandingOverlay?.photoUrl || null)
    : (brandingOverlay?.photoUrl || null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [guides, setGuides] = useState<{ v: number | null; h: number | null }>({ v: null, h: null });
  const cleanLayers = useMemo(() => sanitizeLayers(layers), [layers]);
  const groupBoxes = useMemo(() => {
    const map = new Map<string, { id: string; box: NonNullable<TextLayer['groupBox']>; bg: TextLayer['background'] }>();
    for (const layer of cleanLayers) {
      const gid = layer.backgroundGroup;
      if (!gid || map.has(gid)) continue;
      const anchor = cleanLayers.find(l => l.backgroundGroup === gid && l.background.enabled && l.groupBox);
      if (!anchor?.groupBox) continue;
      map.set(gid, { id: gid, box: anchor.groupBox, bg: anchor.background });
    }
    return Array.from(map.values());
  }, [cleanLayers]);

  useEffect(() => {
    const ids = Array.from(new Set(cleanLayers.filter(l => !l.fontId.startsWith('uploaded:')).map(l => l.fontId)));
    if (ids.length) loadCuratedFontFaces(ids);
    for (const l of cleanLayers) {
      if (l.fontId.startsWith('uploaded:')) {
        const id = l.fontId.slice('uploaded:'.length);
        const f = fonts.find(x => x.id === id);
        if (f) loadUploadedFontFace(f.familyName, f.fileUrl);
        else if (l.fontUrl) loadUploadedFontFace(l.fontFamily, l.fontUrl);
      }
    }
  }, [cleanLayers, fonts]);

  const cqw = (px: number) => `${(px / 1080) * 100}cqw`;

  const startDrag = (e: React.PointerEvent, layer: TextLayer) => {
    if (!onMoveLayer) return;
    e.stopPropagation();
    e.preventDefault();
    onSelectLayer?.(layer.id);
    const box = boxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    setDragging(true);
    const other = cleanLayers.filter(l => l.id !== layer.id);
    const snapPx = 12;

    const move = (ev: PointerEvent) => {
      let x = ((ev.clientX - rect.left) / rect.width) * 100;
      let y = ((ev.clientY - rect.top) / rect.height) * 100;
      x = Math.max(0, Math.min(100, x));
      y = Math.max(0, Math.min(100, y));
      let gv: number | null = null;
      let gh: number | null = null;
      const xCandidates: Array<{ v: number; guide: number }> = [
        { v: 50, guide: 50 },
        { v: zone.left, guide: zone.left },
        { v: 100 - zone.right, guide: 100 - zone.right },
        ...other.map(l => ({ v: l.x, guide: l.x })),
      ];
      const yCandidates: Array<{ v: number; guide: number }> = [
        { v: 50, guide: 50 },
        { v: zone.top, guide: zone.top },
        { v: 100 - zone.bottom, guide: 100 - zone.bottom },
        ...other.map(l => ({ v: l.y, guide: l.y })),
      ];
      const xThreshold = (snapPx / rect.width) * 100;
      const yThreshold = (snapPx / rect.height) * 100;
      for (const c of xCandidates) {
        if (Math.abs(x - c.v) <= xThreshold) { x = c.v; gv = c.guide; break; }
      }
      for (const c of yCandidates) {
        if (Math.abs(y - c.v) <= yThreshold) { y = c.v; gh = c.guide; break; }
      }
      setGuides({ v: gv, h: gh });
      onMoveLayer(layer.id, Math.round(x * 10) / 10, Math.round(y * 10) / 10);
    };
    const up = () => {
      setDragging(false);
      setGuides({ v: null, h: null });
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  return (
    <div
      ref={boxRef}
      className={`relative w-full overflow-hidden bg-ink-900 select-none ${className}`}
      style={{
        aspectRatio: `${dims.width} / ${dims.height}`,
        containerType: 'inline-size',
        touchAction: onMoveLayer ? 'none' : undefined,
      }}
      onPointerDown={() => { if (!dragging) onSelectLayer?.(''); }}
    >
      {photoUrl ? (
        <img
          src={photoUrl}
          alt=""
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          draggable={false}
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-ink-700 via-ink-800 to-black flex items-center justify-center">
          <span className="text-ink-500 text-xs sm:text-sm">Your photo preview</span>
        </div>
      )}

      {groupBoxes.map(group => (
        <div
          key={`group-${group.id}`}
          aria-hidden="true"
          className="absolute pointer-events-none"
          style={{
            left: `${group.box.x}%`,
            top: `${group.box.y}%`,
            width: `${group.box.width}%`,
            height: `${group.box.height}%`,
            ...backgroundCss(group.bg),
            borderRadius: cqw(group.bg.radius),
            boxShadow: group.bg.borderWidth > 0 ? `inset 0 0 0 ${cqw(group.bg.borderWidth)} ${rgba(group.bg.borderColor, 1)}` : undefined,
          }}
        />
      ))}

      {cleanLayers.map(layer => {
        const resolved = resolveLayerText(layer, values, { keepMissing: true });
        const text = resolved.text;
        const builtin = FONT_OPTIONS.find(f => f.id === layer.fontId);
        const family = builtin
          ? builtin.cssFamily
          : fontCssFamily(layer.fontId, layer.fontFamily);
        const bg = layer.background;
        const bgEnabled = bg.enabled && !(layer.backgroundGroup && groupBoxes.some(g => g.id === layer.backgroundGroup));
        const sh = layer.shadow;
        const ol = layer.outline;
        const selected = selectedLayerId === layer.id;
        const name = animateKey !== undefined ? animName(layer.animationIn) : null;
        const animStyle: CSSProperties = name
          ? { animation: `${name} ${layer.animationDuration || 0.5}s ease-out both` }
          : {};
        if (layer.animationIn === 'slide_left') animStyle.transformOrigin = 'left center';
        const textStyle: CSSProperties = {
          fontFamily: family,
          fontSize: cqw(layer.fontSize),
          fontWeight: layer.fontWeight,
          fontStyle: layer.italic ? 'italic' : 'normal',
          color: layer.color,
          lineHeight: layer.lineHeight,
          letterSpacing: cqw(layer.letterSpacing),
          textTransform: layer.uppercase ? 'uppercase' : 'none',
          textAlign: layer.align,
          display: 'block',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          textShadow: sh.enabled
            ? `${cqw(sh.offsetX)} ${cqw(sh.offsetY)} ${cqw(sh.blur)} ${rgba(sh.color, sh.opacity)}`
            : undefined,
          WebkitTextStrokeWidth: ol.enabled ? cqw(ol.width) : undefined,
          WebkitTextStrokeColor: ol.enabled ? ol.color : undefined,
          ...(compact ? { pointerEvents: 'none' } : {}),
        };
        return (
          <div
            key={`${layer.id}-${animateKey ?? 'static'}`}
            data-layer-id={layer.id}
            onPointerDown={e => startDrag(e, layer)}
            onClick={e => { e.stopPropagation(); onSelectLayer?.(layer.id); }}
            style={{
              position: 'absolute',
              left: `${layer.x}%`,
              top: `${layer.y}%`,
              transform: 'translate(-50%, -50%)',
              width: 'max-content',
              maxWidth: '90%',
              ...(bgEnabled ? backgroundCss(bg) : {}),
              padding: bgEnabled ? `${cqw(bg.paddingY)} ${cqw(bg.paddingX)}` : undefined,
              borderRadius: bgEnabled ? cqw(bg.radius) : undefined,
              boxShadow: bgEnabled && bg.borderWidth > 0 ? `inset 0 0 0 ${cqw(bg.borderWidth)} ${rgba(bg.borderColor, 1)}` : undefined,
              cursor: onMoveLayer && !compact ? (dragging ? 'grabbing' : 'grab') : undefined,
              outline: selected ? '2px dashed rgba(216,180,254,.95)' : undefined,
              outlineOffset: '4px',
              ...animStyle,
            }}
          >
            <span style={textStyle}>{text || ' '}</span>
          </div>
        );
      })}

      {brandingOverlay && (
        <>
          {showProfile && (
            <div
              className="absolute rounded-full flex items-center justify-center font-extrabold text-white pointer-events-none"
              style={{
                top: `${brandLayout.cornerInsetCqw}cqw`,
                left: `${brandLayout.cornerInsetCqw}cqw`,
                width: `${showAvatar ? brandLayout.avatarOuterCqw : brandLayout.photoOuterCqw}cqw`,
                height: `${showAvatar ? brandLayout.avatarOuterCqw : brandLayout.photoOuterCqw}cqw`,
                boxSizing: 'border-box',
                border: `${brandLayout.ringCqw}cqw solid rgba(255, 255, 255, 0.92)`,
                background: 'rgba(21, 21, 19, 0.72)',
                fontSize: `${showAvatar ? brandLayout.avatarFontCqw : brandLayout.photoFontCqw}cqw`,
                lineHeight: 1,
                overflow: 'hidden',
                zIndex: 5,
              }}
            >
              {profileSrc
                ? <img src={profileSrc} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                : <span>{brandingOverlay.initial || 'A'}</span>}
            </div>
          )}
          {brandingOverlay.enabled && brandingOverlay.logoUrl && (
            <img
              src={logoSrc || brandingOverlay.logoUrl}
              alt=""
              className="absolute pointer-events-none"
              style={{
                top: `${brandLayout.logoInsetCqw}cqw`,
                right: `${brandLayout.logoInsetCqw}cqw`,
                height: 'auto',
                maxHeight: `${brandLayout.logoHeightCqw}cqw`,
                maxWidth: `${brandLayout.logoMaxWidthCqw}cqw`,
                width: 'auto',
                objectFit: 'contain',
                display: 'block',
                zIndex: 5,
              }}
            />
          )}
          {brandingOverlay.enabled && brandingOverlay.contactLine && (
            <div
              className="absolute pointer-events-none flex items-center justify-center font-bold text-white whitespace-nowrap overflow-hidden"
              style={{
                left: 0,
                right: 0,
                bottom: 0,
                height: `${brandLayout.contactBarCqw}cqw`,
                background: 'rgba(8, 6, 18, 0.75)',
                fontSize: `${brandLayout.contactFontCqw}cqw`,
                lineHeight: 1.1,
                padding: `0 ${brandLayout.marginCqw}cqw`,
                textOverflow: 'ellipsis',
                zIndex: 5,
              }}
            >
              {brandingOverlay.contactLine}
            </div>
          )}
        </>
      )}

      {showSafeZone && (
        <div
          className="absolute pointer-events-none z-10 border border-dashed border-white/65 rounded-[2px]"
          style={{ top: `${zone.top}%`, bottom: `${zone.bottom}%`, left: `${zone.left}%`, right: `${zone.right}%` }}
        >
          <span className="absolute left-1 top-1 text-[9px] sm:text-[10px] font-semibold text-white/90 bg-black/55 px-1.5 py-0.5 rounded">
            {zone.label}
          </span>
        </div>
      )}

      {guides.v != null && (
        <div className="absolute top-0 bottom-0 pointer-events-none z-20" style={{ left: `${guides.v}%`, width: 1, background: 'rgba(250,204,21,.95)' }} />
      )}
      {guides.h != null && (
        <div className="absolute left-0 right-0 pointer-events-none z-20" style={{ top: `${guides.h}%`, height: 1, background: 'rgba(250,204,21,.95)' }} />
      )}
    </div>
  );
}
