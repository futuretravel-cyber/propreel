import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown, ArrowUp, AlignCenter, AlignLeft, AlignRight, AlertTriangle, Bold, Check, Clock,
  Copy, Eye, Italic, Loader2, Palette, Play, Plus, Save, Trash2, Type, Upload,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import TextCanvasPreview from './TextCanvasPreview';
import { TemplatesAPI, TemplateApiError } from '../lib/templatesApi';
import {
  ANIMATIONS, ASPECT_RATIOS, ASPECT_RATIO_IDS, DEFAULT_BRAND_KIT, FONT_OPTIONS,
  MAX_TEMPLATE_LAYERS, POSITION_PRESETS, TEMPLATE_CATEGORIES, TEXT_OVERLAY_COLOR_PALETTES, VARIABLES,
  buildRenderTextLayers, createDefaultLayer, layerContrastWarning,
  missingVariablesForLayers, repositionLayersForAspect, resolveLayerText,
  sanitizeLayers, type AspectRatio, type BrandKit, type CurrencyCode,
  type LayerAlignment, type LayerAnimation, type LayerTimingMode, type TemplateCategory,
  type TextLayer, type TextTemplate, type UserFont, type VariableValues,
  fontCssFamily, hexColor, hexToRgb, rgbToHex,
} from '../../lib/textTemplates';

export interface EditingTemplateRef { id: string; name: string }

const PALETTE_TARGETS = [
  { id: 'text', label: 'Text' },
  { id: 'box', label: 'Box' },
  { id: 'border', label: 'Border' },
  { id: 'shadow', label: 'Shadow' },
  { id: 'outline', label: 'Outline' },
] as const;
type PaletteTarget = typeof PALETTE_TARGETS[number]['id'];

function isLightSwatch(hex: string): boolean {
  const [r, g, b] = hexToRgb(hexColor(hex, '#000000'));
  return (0.299 * r + 0.587 * g + 0.114 * b) > 160;
}

interface TextOverlayEditorProps {
  layers: TextLayer[];
  onChange: (layers: TextLayer[]) => void;
  aspectRatio: AspectRatio;
  onAspectChange: (a: AspectRatio) => void;
  photoUrl?: string;
  values: VariableValues;
  fonts: UserFont[];
  onFontsRefresh?: () => Promise<void> | void;
  brandKit?: BrandKit;
  duration?: number;
  clipCount?: number;
  currency?: CurrencyCode;
  editingTemplate?: EditingTemplateRef | null;
  onEditingTemplateChange?: (t: EditingTemplateRef | null) => void;
  onOpenTemplates?: () => void;
  onTemplateSaved?: (t: TextTemplate) => void;
}

function usePhotoBackdrop(photoUrl?: string): string {
  const [hex, setHex] = useState('#3A3A3A');
  useEffect(() => {
    if (!photoUrl) { setHex('#3A3A3A'); return; }
    let alive = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!alive) return;
      try {
        const c = document.createElement('canvas');
        c.width = 1; c.height = 1;
        const ctx = c.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        setHex(rgbToHex([d[0], d[1], d[2]]));
      } catch { setHex('#3A3A3A'); }
    };
    img.onerror = () => { if (alive) setHex('#3A3A3A'); };
    img.src = photoUrl;
    return () => { alive = false; };
  }, [photoUrl]);
  return hex;
}

function fontName(fontId: string, uploaded: UserFont[], fallback?: string): string {
  const b = FONT_OPTIONS.find(f => f.id === fontId);
  if (b) return b.family;
  if (fontId.startsWith('uploaded:')) {
    const f = uploaded.find(x => x.id === fontId.slice('uploaded:'.length));
    if (f) return f.familyName;
  }
  return fallback || 'Uploaded Font';
}

function hexRgba(hex: string, alpha: number): string {
  const h = hexColor(hex, '#000000').slice(1);
  return `rgba(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)}, ${alpha})`;
}

export function SaveTemplateModal({
  initialName = '',
  aspectRatio,
  editingId,
  categoryDefault = 'Just Listed',
  saving: externalSaving,
  error: externalError,
  onClose,
  onSave,
}: {
  initialName?: string;
  aspectRatio: AspectRatio;
  editingId?: string;
  categoryDefault?: TemplateCategory;
  saving?: boolean;
  error?: string | null;
  onClose: () => void;
  onSave: (payload: { name: string; category: TemplateCategory; isDefault: boolean; saveAsNew: boolean }) => Promise<void> | void;
}) {
  const [name, setName] = useState(initialName);
  const [category, setCategory] = useState<TemplateCategory>(categoryDefault);
  const [isDefault, setIsDefault] = useState(false);
  const [saveAsNew, setSaveAsNew] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = saving || !!externalSaving;
  const shownError = error || externalError;

  const submit = async () => {
    if (!name.trim()) { setError('Enter a template name'); return; }
    setSaving(true);
    setError(null);
    try {
      await onSave({ name: name.trim(), category, isDefault, saveAsNew });
    } catch (e: any) {
      setError(e?.message || 'Could not save the template');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={onClose}>
      <div className="bg-white text-ink-900 rounded-2xl shadow-2xl w-full max-w-md p-5 sm:p-6" onClick={e => e.stopPropagation()}>
        <h3 className="text-lg font-bold">{editingId && !saveAsNew ? 'Update template' : 'Save as template'}</h3>
        <p className="text-sm text-ink-600 mt-1">Saves your text layers, styles, positions, animations and timing. Photos are never saved.</p>
        <div className="mt-4 space-y-3">
          <div>
            <label className="label-light" htmlFor="tpl-name">Template name</label>
            <input id="tpl-name" className="input-light" autoFocus value={name} maxLength={80}
              onChange={e => setName(e.target.value)} placeholder="e.g. Just Listed — Price Hero"
              onKeyDown={e => { if (e.key === 'Enter') void submit(); }} />
          </div>
          <div>
            <label className="label-light" htmlFor="tpl-cat">Category (optional)</label>
            <select id="tpl-cat" className="input-light" value={category} onChange={e => setCategory(e.target.value as TemplateCategory)}>
              {TEMPLATE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="text-xs text-ink-600 bg-ink-50 rounded-lg px-3 py-2">
            Aspect ratio: <strong>{aspectRatio}</strong> ({ASPECT_RATIOS[aspectRatio].width}×{ASPECT_RATIOS[aspectRatio].height})
          </div>
          {!editingId && (
            <label className="flex items-center gap-2 text-sm text-ink-700">
              <input type="checkbox" checked={isDefault} onChange={e => setIsDefault(e.target.checked)} />
              Set as default template
            </label>
          )}
          {editingId && (
            <label className="flex items-center gap-2 text-sm text-ink-700">
              <input type="checkbox" checked={saveAsNew} onChange={e => setSaveAsNew(e.target.checked)} />
              Save as a new template instead of updating this one
            </label>
          )}
          {shownError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-700" role="alert">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> {shownError}
            </div>
          )}
        </div>
        <div className="mt-5 flex gap-2">
          <button type="button" onClick={onClose} className="btn btn-quiet flex-1" disabled={busy}>Cancel</button>
          <button type="button" onClick={() => void submit()} className="btn btn-primary flex-1" disabled={busy}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {editingId && !saveAsNew ? 'Update template' : 'Save template'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children, icon }: { title: string; children: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 sm:p-4 space-y-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-purple-300 flex items-center gap-1.5">{icon}{title}</p>
      {children}
    </div>
  );
}

function MiniToggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" onClick={() => onChange(!on)} aria-pressed={on}
      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition min-h-[34px] ${on ? 'bg-purple-600 border-purple-500 text-white' : 'bg-white/5 border-white/10 text-ink-300 hover:bg-white/10'}`}>
      {label}
    </button>
  );
}

function ColorInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label?: string }) {
  const [text, setText] = useState(value);
  useEffect(() => { setText(value); }, [value]);
  return (
    <div className="flex items-center gap-1.5">
      <input type="color" aria-label={label || 'Colour'} value={hexColor(value, '#FFFFFF')}
        onChange={e => onChange(e.target.value.toUpperCase())}
        className="h-9 w-10 rounded-lg border border-white/15 bg-transparent p-0.5 cursor-pointer shrink-0" />
      <input aria-label={`${label || 'Colour'} hex`} className="input !py-1.5 !px-2 text-xs font-mono uppercase" value={text}
        maxLength={7} onChange={e => {
          const raw = e.target.value.toUpperCase();
          setText(raw);
          if (/^#[0-9A-F]{6}$/.test(raw)) onChange(raw);
        }}
        onBlur={() => setText(hexColor(value, '#FFFFFF'))} />
    </div>
  );
}

export default function TextOverlayEditor({
  layers,
  onChange,
  aspectRatio,
  onAspectChange,
  photoUrl,
  values,
  fonts = [],
  onFontsRefresh,
  brandKit = DEFAULT_BRAND_KIT,
  duration = 30,
  clipCount = 1,
  currency = 'ZAR',
  editingTemplate = null,
  onEditingTemplateChange,
  onOpenTemplates,
  onTemplateSaved,
}: TextOverlayEditorProps) {
  const toast = useToast();
  const [selectedId, setSelectedId] = useState<string>(layers[0]?.id || '');
  const [safeZone, setSafeZone] = useState(true);
  const [paletteTarget, setPaletteTarget] = useState<PaletteTarget>('text');
  const [animKey, setAnimKey] = useState<number | undefined>(undefined);
  const [uploadingFont, setUploadingFont] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [undoStack, setUndoStack] = useState<TextLayer[][]>([]);
  const [redoStack, setRedoStack] = useState<TextLayer[][]>([]);
  const lastOwnJson = useRef<string>('');
  const lastCommit = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const backdrop = usePhotoBackdrop(photoUrl);

  const cleanLayers = useMemo(() => sanitizeLayers(layers), [layers]);
  const selected = cleanLayers.find(l => l.id === selectedId) || cleanLayers[0] || null;
  const totalClips = Math.max(1, Math.round(Number(clipCount) || 1));
  const clipSeconds = Math.max(0.1, (Number(duration) || 1) / totalClips);
  const selectedContrast = selected ? layerContrastWarning(selected, backdrop) : null;
  const missing = useMemo(() => missingVariablesForLayers(cleanLayers, values), [cleanLayers, values]);
  const missingUnique = useMemo(() => {
    const seen = new Set<string>();
    return missing.filter(m => {
      const k = `${m.layerId}:${m.key}`;
      if (seen.has(k)) return false;
      seen.add(k); return true;
    });
  }, [missing]);

  useEffect(() => {
    const json = JSON.stringify(cleanLayers);
    if (json !== lastOwnJson.current) {
      lastOwnJson.current = json;
      setUndoStack([]);
      setRedoStack([]);
    }
    if (selectedId && !cleanLayers.some(l => l.id === selectedId)) setSelectedId(cleanLayers[0]?.id || '');
    if (!selectedId && cleanLayers[0]) setSelectedId(cleanLayers[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanLayers]);

  const commit = (next: TextLayer[], opts: { coalesceKey?: string; skipHistory?: boolean } = {}) => {
    const now = Date.now();
    const coalesce = !!opts.coalesceKey && lastCommit.current.key === opts.coalesceKey && now - lastCommit.current.at < 800;
    if (!opts.skipHistory && !coalesce) {
      setUndoStack(s => [...s.slice(-49), cleanLayers]);
      setRedoStack([]);
    }
    if (opts.coalesceKey) lastCommit.current = { key: opts.coalesceKey, at: now };
    lastOwnJson.current = JSON.stringify(next);
    onChange(next);
  };

  const patchLayer = (id: string, patch: Partial<TextLayer>, coalesceKey?: string) => {
    const next = cleanLayers.map(l => (l.id === id ? { ...l, ...patch } : l));
    commit(next, { coalesceKey: coalesceKey || `${id}:${Object.keys(patch).join(',')}` });
  };

  const undo = () => {
    const prev = undoStack[undoStack.length - 1];
    if (!prev) return;
    setUndoStack(s => s.slice(0, -1));
    setRedoStack(s => [...s, cleanLayers]);
    lastOwnJson.current = JSON.stringify(prev);
    onChange(prev);
  };
  const redo = () => {
    const next = redoStack[redoStack.length - 1];
    if (!next) return;
    setRedoStack(s => s.slice(0, -1));
    setUndoStack(s => [...s, cleanLayers]);
    lastOwnJson.current = JSON.stringify(next);
    onChange(next);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
    if (typing) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
    } else if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
    }
  };

  const addLayer = () => {
    if (cleanLayers.length >= MAX_TEMPLATE_LAYERS) { toast.error(`Maximum ${MAX_TEMPLATE_LAYERS} text layers`); return; }
    const headingId = brandKit.headingFont || 'montserrat';
    const headingUploaded = headingId.startsWith('uploaded:') ? fonts.find(f => f.id === headingId.slice('uploaded:'.length)) : undefined;
    const headingBuiltin = FONT_OPTIONS.find(f => f.id === headingId);
    const newLayer = createDefaultLayer({
      text: cleanLayers.length === 0 ? '{{price}}' : 'Your text',
      fontId: headingId,
      fontFamily: headingBuiltin?.family || headingUploaded?.familyName || 'Montserrat',
      color: brandKit.colours?.[1] || '#FFFFFF',
      fontSize: cleanLayers.length === 0 ? 84 : 44,
      y: cleanLayers.length === 0 ? 70 : 50,
      variableValues: {},
    });
    commit([...cleanLayers, newLayer]);
    setSelectedId(newLayer.id);
  };

  const duplicateLayer = (id: string) => {
    const src = cleanLayers.find(l => l.id === id);
    if (!src) return;
    if (cleanLayers.length >= MAX_TEMPLATE_LAYERS) { toast.error(`Maximum ${MAX_TEMPLATE_LAYERS} text layers`); return; }
    const copy: TextLayer = { ...src, id: createDefaultLayer().id, x: Math.min(95, src.x + 4), y: Math.min(95, src.y + 4) };
    const idx = cleanLayers.findIndex(l => l.id === id);
    const next = [...cleanLayers.slice(0, idx + 1), copy, ...cleanLayers.slice(idx + 1)];
    commit(next);
    setSelectedId(copy.id);
  };

  const removeLayer = (id: string) => {
    const idx = cleanLayers.findIndex(l => l.id === id);
    const next = cleanLayers.filter(l => l.id !== id);
    commit(next);
    if (selectedId === id) setSelectedId(next[Math.min(idx, next.length - 1)]?.id || '');
  };

  const moveLayerOrder = (id: string, dir: -1 | 1) => {
    const idx = cleanLayers.findIndex(l => l.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= cleanLayers.length) return;
    const next = [...cleanLayers];
    [next[idx], next[target]] = [next[target], next[idx]];
    commit(next);
  };

  const changeAspect = (nextAspect: AspectRatio) => {
    if (nextAspect === aspectRatio) return;
    const moved = repositionLayersForAspect(cleanLayers, aspectRatio, nextAspect);
    commit(moved);
    onAspectChange(nextAspect);
  };

  const uploadFont = async (file: File | undefined) => {
    if (!file) return;
    const suggested = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() || 'My Font';
    const family = (window.prompt('Font family name', suggested) || suggested).trim();
    if (!family) return;
    setUploadingFont(true);
    try {
      const font = await TemplatesAPI.uploadFont(file, family);
      await onFontsRefresh?.();
      if (selected) {
        patchLayer(selected.id, { fontId: `uploaded:${font.id}`, fontFamily: font.familyName });
      }
      toast.success('Font uploaded', font.familyName);
    } catch (e: any) {
      toast.error(e?.message || 'Could not upload the font', 'Font upload failed');
    } finally {
      setUploadingFont(false);
    }
  };

  const saveTemplate = async ({ name, category, isDefault, saveAsNew }: { name: string; category: TemplateCategory; isDefault: boolean; saveAsNew: boolean }) => {
    if (cleanLayers.length === 0) throw new Error('Add at least one text layer before saving');
    setSaving(true);
    setSaveError(null);
    try {
      const res = await TemplatesAPI.saveTemplate({
        ...(editingTemplate && !saveAsNew ? { id: editingTemplate.id } : {}),
        name,
        category,
        aspectRatio,
        layers: cleanLayers,
        isDefault,
      });
      toast.success(editingTemplate && !saveAsNew ? 'Template updated' : 'Template saved', name);
      onTemplateSaved?.(res.template);
      if (editingTemplate && !saveAsNew) onEditingTemplateChange?.({ id: res.template.id, name: res.template.name });
      setSaveOpen(false);
    } catch (e: any) {
      const msg = e instanceof TemplateApiError ? e.message : (e?.message || 'Could not save the template');
      setSaveError(msg);
      throw new Error(msg);
    } finally {
      setSaving(false);
    }
  };

  const insertVariable = (key: string) => {
    if (!selected) return;
    const cur = selected.text;
    const sep = cur && !/\s$/.test(cur) ? ' ' : '';
    patchLayer(selected.id, { text: `${cur}${sep}{{${key}}}` });
  };

  const setBg = (patch: Partial<TextLayer['background']>) => {
    if (!selected) return;
    patchLayer(selected.id, { background: { ...selected.background, ...patch } }, `${selected.id}:bg:${Object.keys(patch).join(',')}`);
  };
  const setSh = (patch: Partial<TextLayer['shadow']>) => {
    if (!selected) return;
    patchLayer(selected.id, { shadow: { ...selected.shadow, ...patch } }, `${selected.id}:sh:${Object.keys(patch).join(',')}`);
  };
  const setOl = (patch: Partial<TextLayer['outline']>) => {
    if (!selected) return;
    patchLayer(selected.id, { outline: { ...selected.outline, ...patch } }, `${selected.id}:ol:${Object.keys(patch).join(',')}`);
  };
  const setTiming = (patch: Partial<TextLayer['timing']>) => {
    if (!selected) return;
    patchLayer(selected.id, { timing: { ...selected.timing, ...patch } }, `${selected.id}:timing:${Object.keys(patch).join(',')}`);
  };
  const setVarValue = (layerId: string, key: string, value: string) => {
    const layer = cleanLayers.find(l => l.id === layerId);
    if (!layer) return;
    patchLayer(layerId, { variableValues: { ...(layer.variableValues || {}), [key]: value } }, `${layerId}:var:${key}`);
  };

  const quickFont = (fontId: string) => {
    if (!selected) return;
    const f = fonts.find(x => x.id === fontId.slice('uploaded:'.length));
    const b = FONT_OPTIONS.find(x => x.id === fontId);
    patchLayer(selected.id, { fontId, fontFamily: b?.family || f?.familyName || 'Uploaded Font' });
  };

  const selectVal = (id: string) => {
    if (id.startsWith('uploaded:')) {
      const f = fonts.find(x => x.id === id.slice('uploaded:'.length));
      return { fontId: id, fontFamily: f?.familyName || 'Uploaded Font' };
    }
    const b = FONT_OPTIONS.find(x => x.id === id);
    return { fontId: id, fontFamily: b?.family || 'Montserrat' };
  };

  const paletteTargetColor = selected
    ? paletteTarget === 'text' ? selected.color
      : paletteTarget === 'box' ? selected.background.color
      : paletteTarget === 'border' ? selected.background.borderColor
      : paletteTarget === 'shadow' ? selected.shadow.color
      : selected.outline.color
    : '';
  const paletteTargetLabel = PALETTE_TARGETS.find(t => t.id === paletteTarget)?.label || 'Text';
  const applyPaletteColour = (hex: string) => {
    if (!selected) return;
    if (paletteTarget === 'text') patchLayer(selected.id, { color: hex });
    else if (paletteTarget === 'box') setBg({ color: hex });
    else if (paletteTarget === 'border') setBg({ borderColor: hex });
    else if (paletteTarget === 'shadow') setSh({ color: hex });
    else setOl({ color: hex });
  };

  const brandColours = brandKit.colours?.length ? brandKit.colours : [];
  const brandFontIds = Array.from(new Set([brandKit.headingFont, brandKit.bodyFont].filter(Boolean)));

  return (
    <div className="space-y-4" onKeyDown={onKeyDown}>
      {editingTemplate && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-purple-500/30 bg-purple-950/30 px-3 py-2 text-xs text-purple-200">
          <span>Editing template: <strong>{editingTemplate.name}</strong></span>
          <button type="button" className="underline hover:text-white" onClick={() => onEditingTemplateChange?.(null)}>Stop editing</button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-white font-bold flex items-center gap-2"><Type className="w-4 h-4 text-purple-400" /> Text Overlay</h3>
          <p className="text-xs text-ink-400 mt-0.5">Add styled text to your video. Drag it on the preview to position it.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenTemplates && (
            <button type="button" onClick={onOpenTemplates} className="btn btn-secondary min-h-[38px] px-3 text-xs">Templates</button>
          )}
          <button type="button" onClick={() => setSaveOpen(true)} disabled={cleanLayers.length === 0}
            className="btn btn-primary min-h-[38px] px-3 text-xs">
            <Save className="w-3.5 h-3.5" /> {editingTemplate ? 'Save changes' : 'Save as Template'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Preview */}
        <div className="space-y-3 xl:sticky xl:top-20 xl:self-start">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-ink-400">Preview · {aspectRatio}</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={() => { setAnimKey(undefined); requestAnimationFrame(() => setAnimKey(Date.now())); }}
                className="btn btn-secondary !py-1.5 !px-2.5 text-[11px] min-h-[32px]" title="Replay the selected layer's in-animation">
                <Play className="w-3 h-3" /> Play animation
              </button>
              <button type="button" onClick={() => setSafeZone(v => !v)} aria-pressed={safeZone}
                className={`btn !py-1.5 !px-2.5 text-[11px] min-h-[32px] ${safeZone ? 'bg-purple-600 text-white border border-purple-500' : 'btn-secondary'}`}>
                <Eye className="w-3 h-3" /> Safe zones
              </button>
            </div>
          </div>
          <div className="rounded-2xl overflow-hidden border border-white/10 bg-black mx-auto w-full max-w-[420px] xl:max-w-[400px]">
            <TextCanvasPreview
              layers={cleanLayers}
              aspectRatio={aspectRatio}
              photoUrl={photoUrl}
              values={values}
              fonts={fonts}
              showSafeZone={safeZone}
              selectedLayerId={selected?.id || null}
              onSelectLayer={id => setSelectedId(id || '')}
              onMoveLayer={(id, x, y) => patchLayer(id, { x, y }, `${id}:drag`)}
              animateKey={animKey}
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-ink-500 mr-1">Canvas:</span>
            {ASPECT_RATIO_IDS.map(a => (
              <button key={a} type="button" onClick={() => changeAspect(a)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${aspectRatio === a ? 'bg-purple-600 border-purple-500 text-white' : 'bg-white/5 border-white/10 text-ink-300 hover:bg-white/10'}`}>
                {a}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-ink-500">Yellow guides snap to the centre, safe-zone edges and other layers. Safe-zone guides show where Reels/TikTok/Status and Instagram/Facebook UI may cover text.</p>
        </div>

        {/* Controls */}
        <div className="space-y-3 min-w-0">
          {/* Layers */}
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-purple-300">Text layers ({cleanLayers.length})</p>
              <div className="flex items-center gap-1">
                <button type="button" onClick={undo} disabled={undoStack.length === 0} title="Undo (Ctrl+Z)"
                  className="btn btn-secondary !p-2 min-h-[34px] disabled:opacity-30 text-xs">↶ Undo</button>
                <button type="button" onClick={redo} disabled={redoStack.length === 0} title="Redo (Ctrl+Shift+Z)"
                  className="btn btn-secondary !p-2 min-h-[34px] disabled:opacity-30 text-xs">Redo ↷</button>
              </div>
            </div>
            {cleanLayers.length === 0 && (
              <div className="rounded-lg border border-dashed border-white/10 px-3 py-4 text-center">
                <p className="text-sm text-ink-300">No text layers yet</p>
                <p className="text-xs text-ink-500 mt-1">Add text, or apply a template from the Templates tab.</p>
              </div>
            )}
            <div className="space-y-1.5">
              {cleanLayers.map((l, i) => (
                <div key={l.id} className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 ${selected?.id === l.id ? 'border-purple-500/60 bg-purple-950/30' : 'border-white/10 bg-black/20'}`}>
                  <button type="button" onClick={() => setSelectedId(l.id)} className="flex-1 min-w-0 text-left">
                    <p className="text-sm text-white truncate">{resolveLayerText(l, values, { keepMissing: true }).text || 'Empty layer'}</p>
                    <p className="text-[10px] text-ink-500 truncate">{fontName(l.fontId, fonts, l.fontFamily)} · {l.fontSize}px</p>
                  </button>
                  <button type="button" onClick={() => moveLayerOrder(l.id, -1)} disabled={i === 0} aria-label="Move layer up" className="p-1 text-ink-400 hover:text-white disabled:opacity-25"><ArrowUp className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => moveLayerOrder(l.id, 1)} disabled={i === cleanLayers.length - 1} aria-label="Move layer down" className="p-1 text-ink-400 hover:text-white disabled:opacity-25"><ArrowDown className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => duplicateLayer(l.id)} aria-label="Duplicate layer" className="p-1 text-ink-400 hover:text-white"><Copy className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => removeLayer(l.id)} aria-label="Delete layer" className="p-1 text-red-400 hover:text-red-300"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </div>
            <button type="button" onClick={addLayer} className="btn btn-secondary w-full min-h-[40px] text-xs">
              <Plus className="w-4 h-4" /> Add text layer
            </button>
          </div>

          {missingUnique.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-3 space-y-2">
              <p className="text-xs font-semibold text-amber-300 flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" /> Missing variables — fill them inline</p>
              {missingUnique.map(m => {
                const layer = cleanLayers.find(l => l.id === m.layerId);
                if (!layer) return null;
                return (
                  <div key={`${m.layerId}:${m.key}`} className="flex items-center gap-2">
                    <label className="text-[11px] text-amber-200/90 w-24 shrink-0 truncate" htmlFor={`mv-${m.layerId}-${m.key}`}>{m.label}</label>
                    <input id={`mv-${m.layerId}-${m.key}`} className="input !py-1.5 text-xs" placeholder={`Enter ${m.label}`}
                      value={layer.variableValues?.[m.key] || ''}
                      onChange={e => setVarValue(m.layerId, m.key, e.target.value)} />
                  </div>
                );
              })}
            </div>
          )}

          {selected ? (
            <>
              <Section title="Content & variables">
                <div>
                  <label className="label" htmlFor="layer-text">Text</label>
                  <textarea id="layer-text" className="input min-h-[78px]" value={selected.text} maxLength={300}
                    onChange={e => patchLayer(selected.id, { text: e.target.value }, `${selected.id}:text`)}
                    placeholder="e.g. {{price}} · {{address}}" />
                </div>
                <div>
                  <p className="text-[11px] text-ink-400 mb-1.5">Insert variable</p>
                  <div className="flex flex-wrap gap-1">
                    {VARIABLES.map(v => (
                      <button key={v.key} type="button" onClick={() => insertVariable(v.key)}
                        className="px-2 py-1 rounded-md bg-white/5 hover:bg-purple-600/40 border border-white/10 text-[11px] text-ink-200"
                        title={`${v.label} — e.g. ${v.example}`}>
                        {`{{${v.key}}}`}
                      </button>
                    ))}
                  </div>
                </div>
                {selectedContrast && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-950/40 p-2.5 text-xs text-amber-300" role="alert">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {selectedContrast}
                  </div>
                )}
              </Section>

              <Section title="Font & typography">
                {brandFontIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-ink-400">Brand fonts:</span>
                    {brandFontIds.map(fid => (
                      <button key={fid} type="button" onClick={() => quickFont(fid)}
                        className={`px-2 py-1 rounded-md border text-[11px] ${selected.fontId === fid ? 'bg-purple-600 border-purple-500 text-white' : 'bg-white/5 border-white/10 text-ink-200 hover:bg-white/10'}`}>
                        {fontName(fid, fonts)}
                      </button>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
                  <div>
                    <label className="label" htmlFor="layer-font">Font family</label>
                    <select id="layer-font" className="input" value={selected.fontId}
                      onChange={e => patchLayer(selected.id, selectVal(e.target.value))}>
                      <optgroup label="Curated fonts">
                        {FONT_OPTIONS.map(f => <option key={f.id} value={f.id}>{f.family}</option>)}
                      </optgroup>
                      {fonts.length > 0 && (
                        <optgroup label="Your uploaded fonts">
                          {fonts.map(f => <option key={f.id} value={`uploaded:${f.id}`}>{f.familyName}</option>)}
                        </optgroup>
                      )}
                    </select>
                  </div>
                  <div className="sm:pt-5">
                    <label className={`btn btn-secondary min-h-[40px] text-xs cursor-pointer ${uploadingFont ? 'opacity-60' : ''}`}>
                      {uploadingFont ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                      Upload font
                      <input type="file" accept=".ttf,.otf,.woff2,font/ttf,font/otf,font/woff2" className="hidden"
                        disabled={uploadingFont} onChange={e => { void uploadFont(e.target.files?.[0]); e.currentTarget.value = ''; }} />
                    </label>
                  </div>
                </div>
                <p className="text-[11px] text-ink-500">Upload .ttf, .otf or .woff2 · max 5MB</p>

                <div>
                  <label className="label" htmlFor="layer-size">Font size — {selected.fontSize}px <span className="normal-case text-ink-500">(relative to 1080px width)</span></label>
                  <div className="flex items-center gap-2">
                    <input id="layer-size" type="range" min={12} max={200} value={selected.fontSize}
                      onChange={e => patchLayer(selected.id, { fontSize: Number(e.target.value) }, `${selected.id}:size`)}
                      className="flex-1 accent-purple-500" />
                    <input aria-label="Font size" type="number" min={12} max={200} value={selected.fontSize}
                      onChange={e => patchLayer(selected.id, { fontSize: Math.min(200, Math.max(12, Number(e.target.value) || 12)) }, `${selected.id}:size`)}
                      className="input !w-20 !py-1.5 text-xs" />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex rounded-lg overflow-hidden border border-white/10">
                    <button type="button" onClick={() => patchLayer(selected.id, { fontWeight: 400 })}
                      className={`px-3 py-1.5 text-xs min-h-[34px] ${selected.fontWeight === 400 ? 'bg-purple-600 text-white' : 'bg-white/5 text-ink-300'}`}>Regular</button>
                    <button type="button" onClick={() => patchLayer(selected.id, { fontWeight: 700 })}
                      className={`px-3 py-1.5 text-xs min-h-[34px] flex items-center gap-1 ${selected.fontWeight === 700 ? 'bg-purple-600 text-white' : 'bg-white/5 text-ink-300'}`}><Bold className="w-3 h-3" />Bold</button>
                  </div>
                  <button type="button" onClick={() => patchLayer(selected.id, { italic: !selected.italic })} aria-pressed={selected.italic}
                    className={`px-3 py-1.5 rounded-lg border text-xs min-h-[34px] flex items-center gap-1 ${selected.italic ? 'bg-purple-600 border-purple-500 text-white' : 'bg-white/5 border-white/10 text-ink-300'}`}>
                    <Italic className="w-3 h-3" /> Italic
                  </button>
                  <button type="button" onClick={() => patchLayer(selected.id, { uppercase: !selected.uppercase })} aria-pressed={selected.uppercase}
                    className={`px-3 py-1.5 rounded-lg border text-xs min-h-[34px] ${selected.uppercase ? 'bg-purple-600 border-purple-500 text-white' : 'bg-white/5 border-white/10 text-ink-300'}`}>
                    UPPERCASE
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-ink-400 w-20">Align</span>
                  <div className="flex rounded-lg overflow-hidden border border-white/10">
                    {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as const).map(([a, Icon]) => (
                      <button key={a} type="button" onClick={() => patchLayer(selected.id, { align: a as LayerAlignment })} aria-label={`Align ${a}`}
                        className={`px-3 py-1.5 min-h-[34px] ${selected.align === a ? 'bg-purple-600 text-white' : 'bg-white/5 text-ink-300'}`}>
                        <Icon className="w-4 h-4" />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="label" htmlFor="layer-spacing">Letter spacing — {selected.letterSpacing}px</label>
                    <input id="layer-spacing" type="range" min={-5} max={30} step={1} value={selected.letterSpacing}
                      onChange={e => patchLayer(selected.id, { letterSpacing: Number(e.target.value) }, `${selected.id}:ls`)}
                      className="w-full accent-purple-500" />
                  </div>
                  <div>
                    <label className="label" htmlFor="layer-lineheight">Line height — {selected.lineHeight.toFixed(2)}</label>
                    <input id="layer-lineheight" type="range" min={0.8} max={2.5} step={0.05} value={selected.lineHeight}
                      onChange={e => patchLayer(selected.id, { lineHeight: Number(e.target.value) }, `${selected.id}:lh`)}
                      className="w-full accent-purple-500" />
                  </div>
                </div>
              </Section>

              <Section title="Color Palette" icon={<Palette className="w-3.5 h-3.5" />}>
                <p className="text-[11px] text-ink-500">Choose a colour target, then click a swatch to apply it to the selected layer.</p>
                <div className="flex flex-wrap gap-1" role="group" aria-label="Palette colour target">
                  {PALETTE_TARGETS.map(target => {
                    const off = target.id === 'box' ? !selected.background.enabled
                      : target.id === 'border' ? !selected.background.enabled || selected.background.borderWidth <= 0
                      : target.id === 'shadow' ? !selected.shadow.enabled
                      : target.id === 'outline' ? !selected.outline.enabled
                      : false;
                    const activeTarget = paletteTarget === target.id;
                    return (
                      <button key={target.id} type="button" onClick={() => setPaletteTarget(target.id)}
                        aria-pressed={activeTarget}
                        title={`${target.label} colour${off ? ' (off — enable it below)' : ''}`}
                        aria-label={`${target.label} colour target${off ? ' (off)' : ''}`}
                        className={`px-1.5 py-1 rounded-lg text-[11px] font-semibold border transition min-h-[32px] ${activeTarget ? 'bg-purple-600 border-purple-500 text-white' : 'bg-white/5 border-white/10 text-ink-300 hover:bg-white/10'}`}>
                        {target.label}
                      </button>
                    );
                  })}
                </div>
                {TEXT_OVERLAY_COLOR_PALETTES.map(palette => (
                  <div key={palette.id}>
                    <p className="text-[11px] font-medium text-ink-300 mb-1.5">{palette.name}</p>
                    <div className="flex flex-wrap items-start gap-x-1.5 gap-y-2">
                      {palette.colours.map(colour => {
                        const active = paletteTargetColor === colour.hex;
                        const light = isLightSwatch(colour.hex);
                        return (
                          <div key={`${palette.id}-${colour.hex}-${colour.label}`} className="flex w-12 flex-col items-center gap-1">
                            <button type="button"
                              onClick={() => applyPaletteColour(colour.hex)}
                              title={`${colour.label} — ${colour.hex} (${paletteTargetLabel.toLowerCase()})`}
                              aria-label={`Set ${paletteTargetLabel.toLowerCase()} colour to ${colour.label} ${colour.hex}`}
                              className={`relative w-8 h-8 rounded-full border-2 transition hover:scale-110 ${active ? (light ? 'border-ink-900 ring-2 ring-purple-400' : 'border-white ring-2 ring-purple-400/70') : (light ? 'border-black/25' : 'border-white/30')}`}
                              style={{ backgroundColor: colour.hex }}>
                              {active && <Check className={`w-4 h-4 mx-auto ${light ? 'text-ink-900' : 'text-white drop-shadow'}`} />}
                            </button>
                            <span className="text-[10px] font-mono font-medium text-ink-300 leading-none" title={`${colour.label} — ${colour.hex}`}>{colour.hex}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </Section>

              <Section title="Colour & background">
                {brandColours.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-ink-400">Brand colours:</span>
                    {brandColours.map(c => (
                      <button key={c} type="button" onClick={() => patchLayer(selected.id, { color: c })} title={`Use ${c} for text`}
                        className="w-7 h-7 rounded-full border-2 border-white/30 hover:scale-110 transition" style={{ backgroundColor: c }} aria-label={`Text colour ${c}`} />
                    ))}
                  </div>
                )}
                <div>
                  <label className="label">Text colour</label>
                  <ColorInput value={selected.color} onChange={c => patchLayer(selected.id, { color: c })} label="Text colour" />
                </div>

                <div className="rounded-lg border border-white/10 bg-black/20 p-2.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink-200">Background box / pill</span>
                    <MiniToggle on={selected.background.enabled} onChange={v => setBg({ enabled: v })} label={selected.background.enabled ? 'On' : 'Off'} />
                  </div>
                  {selected.background.enabled && (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <div><label className="label">Box colour</label><ColorInput value={selected.background.color} onChange={c => setBg({ color: c })} label="Box colour" /></div>
                        <div><label className="label" htmlFor="bg-opacity">Opacity — {Math.round(selected.background.opacity * 100)}%</label>
                          <input id="bg-opacity" type="range" min={0} max={1} step={0.05} value={selected.background.opacity}
                            onChange={e => setBg({ opacity: Number(e.target.value) })} className="w-full accent-purple-500" /></div>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div><label className="label" htmlFor="bg-px">Padding X</label><input id="bg-px" type="number" min={0} max={120} className="input !py-1.5 text-xs" value={selected.background.paddingX} onChange={e => setBg({ paddingX: Math.max(0, Math.min(120, Number(e.target.value) || 0)) })} /></div>
                        <div><label className="label" htmlFor="bg-py">Padding Y</label><input id="bg-py" type="number" min={0} max={80} className="input !py-1.5 text-xs" value={selected.background.paddingY} onChange={e => setBg({ paddingY: Math.max(0, Math.min(80, Number(e.target.value) || 0)) })} /></div>
                        <div><label className="label" htmlFor="bg-radius">Radius</label><input id="bg-radius" type="number" min={0} max={999} className="input !py-1.5 text-xs" value={selected.background.radius} onChange={e => setBg({ radius: Math.max(0, Math.min(999, Number(e.target.value) || 0)) })} /></div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div><label className="label">Border colour</label><ColorInput value={selected.background.borderColor} onChange={c => setBg({ borderColor: c })} label="Border colour" /></div>
                        <div><label className="label" htmlFor="bg-border">Border width</label><input id="bg-border" type="number" min={0} max={20} className="input !py-1.5 text-xs" value={selected.background.borderWidth} onChange={e => setBg({ borderWidth: Math.max(0, Math.min(20, Number(e.target.value) || 0)) })} /></div>
                      </div>
                    </>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="rounded-lg border border-white/10 bg-black/20 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink-200">Text shadow</span>
                      <MiniToggle on={selected.shadow.enabled} onChange={v => setSh({ enabled: v })} label={selected.shadow.enabled ? 'On' : 'Off'} />
                    </div>
                    {selected.shadow.enabled && (
                      <div className="space-y-2">
                        <ColorInput value={selected.shadow.color} onChange={c => setSh({ color: c })} label="Shadow colour" />
                        <label className="block text-[11px] text-ink-400" htmlFor="sh-opacity">Opacity — {Math.round(selected.shadow.opacity * 100)}%</label>
                        <input id="sh-opacity" type="range" min={0} max={1} step={0.05} value={selected.shadow.opacity} onChange={e => setSh({ opacity: Number(e.target.value) })} className="w-full accent-purple-500" />
                        <label className="block text-[11px] text-ink-400" htmlFor="sh-blur">Blur — {selected.shadow.blur}px</label>
                        <input id="sh-blur" type="range" min={0} max={60} value={selected.shadow.blur} onChange={e => setSh({ blur: Number(e.target.value) })} className="w-full accent-purple-500" />
                        <div className="grid grid-cols-2 gap-2">
                          <div><label className="label" htmlFor="sh-x">Offset X</label><input id="sh-x" type="number" min={-30} max={30} className="input !py-1.5 text-xs" value={selected.shadow.offsetX} onChange={e => setSh({ offsetX: Number(e.target.value) || 0 })} /></div>
                          <div><label className="label" htmlFor="sh-y">Offset Y</label><input id="sh-y" type="number" min={-30} max={30} className="input !py-1.5 text-xs" value={selected.shadow.offsetY} onChange={e => setSh({ offsetY: Number(e.target.value) || 0 })} /></div>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="rounded-lg border border-white/10 bg-black/20 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink-200">Text outline</span>
                      <MiniToggle on={selected.outline.enabled} onChange={v => setOl({ enabled: v })} label={selected.outline.enabled ? 'On' : 'Off'} />
                    </div>
                    {selected.outline.enabled && (
                      <div className="space-y-2">
                        <ColorInput value={selected.outline.color} onChange={c => setOl({ color: c })} label="Outline colour" />
                        <label className="block text-[11px] text-ink-400" htmlFor="ol-width">Width — {selected.outline.width}px</label>
                        <input id="ol-width" type="range" min={0} max={20} value={selected.outline.width} onChange={e => setOl({ width: Number(e.target.value) })} className="w-full accent-purple-500" />
                      </div>
                    )}
                  </div>
                </div>
              </Section>

              <Section title="Position">
                <div className="grid grid-cols-3 gap-1.5 max-w-[240px]">
                  {POSITION_PRESETS.map(p => (
                    <button key={p.id} type="button" onClick={() => patchLayer(selected.id, { x: p.x, y: p.y })}
                      title={p.label} aria-label={p.label}
                      className={`h-10 rounded-lg border transition text-[10px] font-semibold ${selected.x === p.x && selected.y === p.y ? 'bg-purple-600 border-purple-500 text-white' : 'bg-white/5 border-white/10 text-ink-300 hover:bg-white/10'}`}>
                      {p.label.replace(' centre', ' C').replace('Top', 'T').replace('Middle', 'M').replace('Bottom', 'B').replace(' left', ' L').replace(' right', ' R')}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-ink-500">Position: {selected.x}% across, {selected.y}% down. Drag on the preview for fine placement (snap guides help).</p>
              </Section>

              <Section title="Animation & timing" icon={<Clock className="w-3.5 h-3.5" />}>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="label" htmlFor="anim-in">Animation in</label>
                    <select id="anim-in" className="input" value={selected.animationIn}
                      onChange={e => patchLayer(selected.id, { animationIn: e.target.value as LayerAnimation })}>
                      {ANIMATIONS.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="anim-out">Animation out</label>
                    <select id="anim-out" className="input" value={selected.animationOut}
                      onChange={e => patchLayer(selected.id, { animationOut: e.target.value as LayerAnimation })}>
                      {ANIMATIONS.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="label" htmlFor="anim-dur">Animation duration — {selected.animationDuration.toFixed(1)}s</label>
                  <input id="anim-dur" type="range" min={0.1} max={3} step={0.1} value={selected.animationDuration}
                    onChange={e => patchLayer(selected.id, { animationDuration: Number(e.target.value) }, `${selected.id}:animdur`)}
                    className="w-full accent-purple-500" />
                </div>
                <div>
                  <label className="label" htmlFor="timing-mode">When should this text appear?</label>
                  <select id="timing-mode" className="input" value={selected.timing.mode}
                    onChange={e => {
                      const mode = e.target.value as LayerTimingMode;
                      if (mode === 'clip') setTiming({ mode, clipIndex: Math.min(totalClips, Math.max(1, selected.timing.clipIndex || 1)), clipCount: totalClips });
                      else if (mode === 'custom') setTiming({ mode, startTime: selected.timing.startTime ?? 0, endTime: selected.timing.endTime ?? Math.min(5, Math.max(1, duration)) });
                      else setTiming({ mode });
                    }}>
                    <option value="entire">Whole video (all clips)</option>
                    <option value="clip">Only one photo clip</option>
                    <option value="custom">Custom start and end time</option>
                  </select>
                  <p className="mt-1 text-[11px] text-ink-500">Each photo is one clip. Pick “Only one photo clip” to show this text on one chosen photo only.</p>
                </div>
                {selected.timing.mode === 'clip' && (() => {
                  const clipIdx = Math.min(totalClips, Math.max(1, Math.round(Number(selected.timing.clipIndex) || 1)));
                  const from = (clipIdx - 1) * clipSeconds;
                  const to = Math.min(duration, clipIdx * clipSeconds);
                  return (
                    <div className="space-y-1.5">
                      <div>
                        <label className="label" htmlFor="timing-clip">Which clip (photo)?</label>
                        <select id="timing-clip" className="input" value={clipIdx}
                          onChange={e => setTiming({ clipIndex: Math.max(1, Math.min(totalClips, Number(e.target.value) || 1)), clipCount: totalClips })}>
                          {Array.from({ length: totalClips }, (_, i) => {
                            const idx = i + 1;
                            const start = i * clipSeconds;
                            const end = Math.min(duration, idx * clipSeconds);
                            return (
                              <option key={idx} value={idx}>
                                Clip {idx} — Photo {idx} ({start.toFixed(1)}s–{end.toFixed(1)}s)
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      <p className="text-[11px] text-ink-500">
                        Shows only on clip {clipIdx} (photo {clipIdx}) of {totalClips}: {from.toFixed(1)}s–{to.toFixed(1)}s of {duration}s.
                      </p>
                    </div>
                  );
                })()}
                {selected.timing.mode === 'custom' && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="label" htmlFor="timing-start">Start (s)</label>
                      <input id="timing-start" type="number" min={0} max={duration} step={0.1} className="input"
                        value={selected.timing.startTime ?? 0}
                        onChange={e => setTiming({ startTime: Math.max(0, Math.min(duration, Number(e.target.value) || 0)), endTime: Math.max((Number(e.target.value) || 0) + 0.1, selected.timing.endTime ?? duration) })} />
                    </div>
                    <div>
                      <label className="label" htmlFor="timing-end">End (s)</label>
                      <input id="timing-end" type="number" min={0.1} max={duration} step={0.1} className="input"
                        value={selected.timing.endTime ?? Math.min(5, duration)}
                        onChange={e => setTiming({ endTime: Math.max((selected.timing.startTime ?? 0) + 0.1, Math.min(duration, Number(e.target.value) || 0.1)) })} />
                    </div>
                  </div>
                )}
                <p className="text-[11px] text-ink-500">
                  Video length: {duration}s · {totalClips} clip{totalClips === 1 ? '' : 's'} (one per photo, ≈{clipSeconds.toFixed(1)}s each). Timing and animations are burned in on export.
                </p>
              </Section>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-ink-400">
              Add a text layer to edit its style.
            </div>
          )}
        </div>
      </div>

      {saveOpen && (
        <SaveTemplateModal
          initialName={editingTemplate?.name || ''}
          aspectRatio={aspectRatio}
          editingId={editingTemplate?.id}
          saving={saving}
          error={saveError}
          onClose={() => { setSaveOpen(false); setSaveError(null); }}
          onSave={saveTemplate}
        />
      )}
    </div>
  );
}
