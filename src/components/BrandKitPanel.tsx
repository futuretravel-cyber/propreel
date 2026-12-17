import { useEffect, useState } from 'react';
import { AlertTriangle, Image as ImageIcon, Loader2, Palette, RefreshCw, Save, Trash2, Upload } from 'lucide-react';
import { useCredit } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { uploadImagesForAI } from '../lib/propertyListing';
import { TemplatesAPI } from '../lib/templatesApi';
import {
  DEFAULT_BRAND_KIT, FONT_OPTIONS, hexColor,
  type BrandKit, type UserFont,
} from '../../lib/textTemplates';

function ColorRow({ value, onChange, onRemove, canRemove }: {
  value: string;
  onChange: (v: string) => void;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const [text, setText] = useState(value);
  useEffect(() => { setText(value); }, [value]);
  return (
    <div className="flex items-center gap-1.5">
      <input type="color" aria-label="Brand colour" value={hexColor(value, '#000000')}
        onChange={e => onChange(e.target.value.toUpperCase())}
        className="h-9 w-10 rounded-lg border border-ink-200 bg-white p-0.5 cursor-pointer shrink-0" />
      <input aria-label="Brand colour hex" className="input-light !py-1.5 !px-2 text-xs font-mono uppercase" value={text} maxLength={7}
        onChange={e => {
          const raw = e.target.value.toUpperCase();
          setText(raw);
          if (/^#[0-9A-F]{6}$/.test(raw)) onChange(raw);
        }}
        onBlur={() => setText(hexColor(value, '#000000'))} />
      <button type="button" onClick={onRemove} disabled={!canRemove} aria-label="Remove brand colour"
        className="p-2 rounded-lg border border-ink-200 text-ink-500 hover:text-red-600 hover:border-red-300 disabled:opacity-30">
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

export default function BrandKitPanel() {
  const { user } = useCredit();
  const toast = useToast();
  const [kit, setKit] = useState<BrandKit>(DEFAULT_BRAND_KIT);
  const [fonts, setFonts] = useState<UserFont[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const load = async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      const [kitRes, fontRes] = await Promise.all([
        TemplatesAPI.getBrandKit(),
        TemplatesAPI.listFonts().catch(() => ({ fonts: [] as UserFont[] })),
      ]);
      setKit(kitRes.brandKit);
      setFonts(fontRes.fonts || []);
    } catch (e: any) {
      setError(e?.message || 'Could not load your Brand Kit');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(false); }, []);

  const uploadLogo = async (file: File | undefined) => {
    if (!file || !user) return;
    setUploading(true);
    try {
      const [url] = await uploadImagesForAI([file] as unknown as FileList, user.id, 1, { purpose: 'branding' });
      setKit(k => ({ ...k, logoUrl: url }));
      toast.success('Brand logo uploaded');
    } catch (e: any) {
      toast.error(e?.message || 'Could not upload the logo', 'Logo upload failed');
    } finally {
      setUploading(false);
    }
  };

  const setColour = (idx: number, value: string) => {
    setKit(k => ({ ...k, colours: k.colours.map((c, i) => (i === idx ? value : c)) }));
  };
  const addColour = () => {
    setKit(k => (k.colours.length >= 4 ? k : { ...k, colours: [...k.colours, '#FFFFFF'] }));
  };
  const removeColour = (idx: number) => {
    setKit(k => (k.colours.length <= 2 ? k : { ...k, colours: k.colours.filter((_, i) => i !== idx) }));
  };

  const save = async () => {
    const colours = kit.colours.map(c => hexColor(c, '')).filter(c => /^#[0-9A-F]{6}$/.test(c));
    if (colours.length < 2) {
      toast.error('Add at least 2 valid brand colours', 'Brand Kit');
      return;
    }
    setSaving(true);
    try {
      const res = await TemplatesAPI.saveBrandKit({ ...kit, colours: colours.slice(0, 4) });
      setKit(res.brandKit);
      toast.success('Brand Kit saved', 'Colours and fonts are available in the text editor');
      try { window.dispatchEvent(new CustomEvent('propreel:brand-kit-updated')); } catch { /* ignore */ }
    } catch (e: any) {
      toast.error(e?.message || 'Could not save your Brand Kit', 'Brand Kit');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card-light p-4 sm:p-5 space-y-4" id="brand-kit">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold text-ink-900">
            <Palette className="w-4 h-4 text-purple-500" /> Brand Kit
          </p>
          <p className="text-xs text-ink-600 mt-1">Quick-select colours and fonts in the text editor, and defaults for new templates.</p>
        </div>
        {loading && <Loader2 className="w-4 h-4 animate-spin text-purple-500" />}
      </div>

      {loading ? (
        <div className="space-y-2 animate-pulse">
          <div className="h-16 bg-ink-100 rounded-xl" />
          <div className="h-9 bg-ink-100 rounded-xl" />
        </div>
      ) : error ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700" role="alert">
          <span className="flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 shrink-0" /> {error}</span>
          <button type="button" onClick={() => { void load(true); }} className="btn btn-quiet text-xs min-h-[34px]">
            <RefreshCw className="w-3.5 h-3.5" /> Try again
          </button>
        </div>
      ) : (
        <>
          <div className="grid sm:grid-cols-[auto_1fr] gap-3 items-start">
            <div>
              <p className="label-light">Logo</p>
              <div className="w-28 h-20 rounded-xl bg-ink-100 border border-ink-200 flex items-center justify-center p-2 overflow-hidden">
                {kit.logoUrl ? (
                  <img src={kit.logoUrl} alt="Brand logo" className="max-w-full max-h-full object-contain" />
                ) : (
                  <ImageIcon className="w-7 h-7 text-ink-300" />
                )}
              </div>
              <div className="flex items-center gap-2 mt-2">
                <label className={`btn btn-quiet text-xs cursor-pointer min-h-[34px] ${uploading ? 'opacity-60' : ''}`}>
                  {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />} Upload
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={uploading}
                    onChange={e => { void uploadLogo(e.target.files?.[0]); e.currentTarget.value = ''; }} />
                </label>
                {kit.logoUrl && (
                  <button type="button" onClick={() => setKit(k => ({ ...k, logoUrl: '' }))} aria-label="Remove logo"
                    className="p-2 rounded-lg border border-ink-200 text-ink-500 hover:text-red-600">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <p className="label-light mb-0">Brand colours ({kit.colours.length}/4)</p>
                  <button type="button" onClick={addColour} disabled={kit.colours.length >= 4}
                    className="text-xs font-semibold text-purple-700 hover:text-purple-900 disabled:opacity-40">+ Add colour</button>
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  {kit.colours.map((c, i) => (
                    <ColorRow key={i} value={c} onChange={v => setColour(i, v)} onRemove={() => removeColour(i)} canRemove={kit.colours.length > 2} />
                  ))}
                </div>
                <p className="text-[11px] text-ink-500 mt-1">Use 2 to 4 colours. They appear as swatches in the text colour picker.</p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="label-light" htmlFor="brand-heading-font">Heading font</label>
                  <select id="brand-heading-font" className="input-light" value={kit.headingFont}
                    onChange={e => setKit(k => ({ ...k, headingFont: e.target.value }))}>
                    <optgroup label="Curated fonts">
                      {FONT_OPTIONS.map(f => <option key={f.id} value={f.id}>{f.family}</option>)}
                    </optgroup>
                    {fonts.length > 0 && (
                      <optgroup label="Your fonts">
                        {fonts.map(f => <option key={f.id} value={`uploaded:${f.id}`}>{f.familyName}</option>)}
                      </optgroup>
                    )}
                  </select>
                </div>
                <div>
                  <label className="label-light" htmlFor="brand-body-font">Body font</label>
                  <select id="brand-body-font" className="input-light" value={kit.bodyFont}
                    onChange={e => setKit(k => ({ ...k, bodyFont: e.target.value }))}>
                    <optgroup label="Curated fonts">
                      {FONT_OPTIONS.map(f => <option key={f.id} value={f.id}>{f.family}</option>)}
                    </optgroup>
                    {fonts.length > 0 && (
                      <optgroup label="Your fonts">
                        {fonts.map(f => <option key={f.id} value={`uploaded:${f.id}`}>{f.familyName}</option>)}
                      </optgroup>
                    )}
                  </select>
                </div>
              </div>
            </div>
          </div>

          <button type="button" onClick={() => void save()} disabled={saving || uploading}
            className="btn btn-primary min-h-[42px] text-sm">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Brand Kit
          </button>
        </>
      )}
    </div>
  );
}
