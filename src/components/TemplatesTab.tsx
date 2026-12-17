import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, Check, Copy, LayoutGrid, Loader2, Pencil, Plus, RefreshCw, Save,
  Star, Trash2,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import TextCanvasPreview from './TextCanvasPreview';
import { SaveTemplateModal } from './TextOverlayEditor';
import { TemplatesAPI, TemplateApiError, type TemplateListResponse } from '../lib/templatesApi';
import {
  ASPECT_RATIOS, DEFAULT_BRAND_KIT, TEMPLATE_CATEGORY_COLOUR,
  type AspectRatio, type BrandKit, type CurrencyCode, type TemplateCategory,
  type TextLayer, type TextTemplate, type UserFont, type VariableValues,
} from '../../lib/textTemplates';

interface TemplatesTabProps {
  layers: TextLayer[];
  aspectRatio: AspectRatio;
  values: VariableValues;
  photoUrl?: string;
  fonts?: UserFont[];
  brandKit?: BrandKit;
  currency?: CurrencyCode;
  refreshSignal?: number;
  onApplyTemplate: (template: TextTemplate) => void;
  onEditTemplate: (template: TextTemplate) => void;
  onOpenVideo: () => void;
}

function formatEdited(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });
}

function thumbWidth(aspect: AspectRatio): number {
  switch (aspect) {
    case '9:16': return 104;
    case '4:5': return 150;
    case '1:1': return 176;
    default: return 300;
  }
}

function StatusPill({ category }: { category: string }) {
  const colour = TEMPLATE_CATEGORY_COLOUR[category] || '#374151';
  return (
    <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
      style={{ backgroundColor: colour }}>
      {category}
    </span>
  );
}

function TemplateCard({
  template,
  own,
  photoUrl,
  values,
  fonts,
  busy,
  onApply,
  onEdit,
  onRename,
  onDuplicate,
  onDelete,
  onSetDefault,
}: {
  template: TextTemplate;
  own: boolean;
  photoUrl?: string;
  values: VariableValues;
  fonts: UserFont[];
  busy: boolean;
  onApply: () => void;
  onEdit?: () => void;
  onRename?: () => void;
  onDuplicate: () => void;
  onDelete?: () => void;
  onSetDefault?: () => void;
}) {
  const w = thumbWidth(template.aspectRatio);
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden flex flex-col">
      <div className="relative bg-black/50 flex items-center justify-center p-3 min-h-[148px]">
        <div className="rounded-lg overflow-hidden border border-white/10 shadow-lg" style={{ width: w, maxWidth: '100%' }}>
          <TextCanvasPreview
            layers={template.layers}
            aspectRatio={template.aspectRatio}
            photoUrl={photoUrl}
            values={values}
            fonts={fonts}
            compact
          />
        </div>
        {template.isDefault && (
          <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-purple-600 text-white text-[10px] font-bold px-2 py-0.5">
            <Star className="w-3 h-3 fill-current" /> Default
          </span>
        )}
      </div>
      <div className="p-3 flex-1 flex flex-col gap-2">
        <div>
          <p className="text-sm font-bold text-white truncate" title={template.name}>{template.name}</p>
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            <StatusPill category={template.category} />
            <span className="text-[11px] text-ink-400">{template.aspectRatio} · {ASPECT_RATIOS[template.aspectRatio]?.width}×{ASPECT_RATIOS[template.aspectRatio]?.height}</span>
          </div>
          <p className="text-[11px] text-ink-500 mt-1">{template.layers.length} text layer{template.layers.length === 1 ? '' : 's'} · Edited {formatEdited(template.updatedAt)}</p>
        </div>
        <div className="mt-auto space-y-1.5">
          <button type="button" onClick={onApply} disabled={busy}
            className="btn btn-primary w-full min-h-[38px] text-xs">
            Apply to current video
          </button>
          <div className="flex flex-wrap gap-1.5">
            {own && onEdit && (
              <button type="button" onClick={onEdit} disabled={busy} className="btn btn-secondary flex-1 min-h-[34px] !py-1.5 !px-2 text-[11px]">
                <Pencil className="w-3 h-3" /> Edit
              </button>
            )}
            {own && onRename && (
              <button type="button" onClick={onRename} disabled={busy} className="btn btn-secondary flex-1 min-h-[34px] !py-1.5 !px-2 text-[11px]">
                Rename
              </button>
            )}
            <button type="button" onClick={onDuplicate} disabled={busy} className="btn btn-secondary flex-1 min-h-[34px] !py-1.5 !px-2 text-[11px]">
              <Copy className="w-3 h-3" /> Duplicate
            </button>
          </div>
          {own && (
            <div className="flex gap-1.5">
              {onSetDefault && !template.isDefault && (
                <button type="button" onClick={onSetDefault} disabled={busy} className="btn btn-secondary flex-1 min-h-[34px] !py-1.5 !px-2 text-[11px]">
                  <Star className="w-3 h-3" /> Set as default
                </button>
              )}
              {onDelete && (
                <button type="button" onClick={onDelete} disabled={busy} aria-label={`Delete ${template.name}`}
                  className="px-2.5 rounded-xl border border-red-500/30 text-red-300 hover:bg-red-950/40 min-h-[34px] disabled:opacity-40">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function TemplatesTab({
  layers,
  aspectRatio,
  values,
  photoUrl,
  fonts = [],
  brandKit = DEFAULT_BRAND_KIT,
  currency = 'ZAR',
  refreshSignal = 0,
  onApplyTemplate,
  onEditTemplate,
  onOpenVideo,
}: TemplatesTabProps) {
  const toast = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState<TemplateListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<TextTemplate | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);

  const load = async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      const res = await TemplatesAPI.listTemplates();
      setData(res);
    } catch (e: any) {
      setError(e?.message || 'Could not load your templates');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(false); }, [refreshSignal]);

  const ownTemplates = data?.templates || [];
  const presets = data?.presets || [];
  const hasText = useMemo(() => layers.some(l => l.text.trim().length > 0), [layers]);

  const handleApiError = (e: any, fallback: string) => {
    if (e instanceof TemplateApiError && e.code === 'TEMPLATE_LIMIT') {
      toast.error(e.message, 'Template limit reached');
    } else {
      toast.error(e?.message || fallback);
    }
  };

  const duplicate = async (payload: { id?: string; presetId?: string; name?: string }) => {
    const key = payload.presetId || payload.id || 'dup';
    setBusyId(key);
    try {
      await TemplatesAPI.duplicateTemplate(payload);
      await load(false);
      toast.success('Template duplicated', 'Saved to My Templates');
    } catch (e: any) {
      handleApiError(e, 'Could not duplicate the template');
    } finally {
      setBusyId(null);
    }
  };

  const setDefault = async (t: TextTemplate) => {
    setBusyId(t.id);
    try {
      await TemplatesAPI.setDefaultTemplate(t.id);
      await load(false);
      toast.success('Default template updated', t.name);
    } catch (e: any) {
      handleApiError(e, 'Could not set the default template');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (t: TextTemplate) => {
    const ok = await confirm(`Delete "${t.name}"? This cannot be undone.`, {
      title: 'Delete template?', confirmLabel: 'Delete', destructive: true,
    });
    if (!ok) return;
    setBusyId(t.id);
    try {
      await TemplatesAPI.deleteTemplate(t.id);
      await load(false);
      toast.success('Template deleted', t.name);
    } catch (e: any) {
      handleApiError(e, 'Could not delete the template');
    } finally {
      setBusyId(null);
    }
  };

  const openRename = (t: TextTemplate) => {
    setRenameTarget(t);
    setRenameValue(t.name);
    setRenameError(null);
  };

  const submitRename = async () => {
    if (!renameTarget) return;
    if (!renameValue.trim()) { setRenameError('Enter a template name'); return; }
    setRenaming(true);
    setRenameError(null);
    try {
      await TemplatesAPI.renameTemplate(renameTarget.id, renameValue.trim());
      setRenameTarget(null);
      await load(false);
      toast.success('Template renamed');
    } catch (e: any) {
      setRenameError(e?.message || 'Could not rename the template');
    } finally {
      setRenaming(false);
    }
  };

  const saveCurrent = async ({ name, category, isDefault }: { name: string; category: TemplateCategory; isDefault: boolean }) => {
    if (!hasText) throw new Error('Add text to the video first — there is no text styling to save yet');
    setSaveError(null);
    try {
      await TemplatesAPI.saveTemplate({ name, category, aspectRatio, layers, isDefault });
      toast.success('Template saved', name);
      setSaveOpen(false);
      await load(false);
    } catch (e: any) {
      setSaveError(e?.message || 'Could not save the template');
      throw e;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-white flex items-center gap-2"><LayoutGrid className="w-5 h-5 text-purple-400" /> Text Templates</h3>
          <p className="text-xs text-ink-400 mt-1">Reusable text layouts. Apply one to any listing — variables fill in automatically.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => { setSaveError(null); setSaveOpen(true); }} disabled={!hasText}
            title={hasText ? undefined : 'Add text in the video generator first'}
            className="btn btn-primary min-h-[40px] px-3 text-xs disabled:opacity-40">
            <Save className="w-4 h-4" /> Save current styling as new template
          </button>
          <button type="button" onClick={onOpenVideo} className="btn btn-secondary min-h-[40px] px-3 text-xs">
            Back to video
          </button>
        </div>
      </div>

      {data && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-ink-300">
          <span>
            {data.isPaid
              ? 'Unlimited templates on your current plan'
              : `Free plan: ${ownTemplates.length} of ${data.limit ?? 3} saved templates used`}
          </span>
          <span className="text-ink-500">Active plans and agencies are unlimited. Free accounts save up to 3 templates.</span>
        </div>
      )}

      {loading && !data && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {[0, 1, 2].map(i => (
            <div key={i} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 animate-pulse">
              <div className="h-40 rounded-xl bg-white/5" />
              <div className="h-4 bg-white/10 rounded mt-3 w-2/3" />
              <div className="h-3 bg-white/5 rounded mt-2 w-1/2" />
              <div className="h-9 bg-white/10 rounded mt-3" />
            </div>
          ))}
        </div>
      )}

      {loading && data && (
        <p className="text-xs text-ink-400 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Refreshing templates…</p>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-950/30 p-4 flex flex-wrap items-center justify-between gap-3" role="alert">
          <p className="text-sm text-red-200 flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" /> {error}</p>
          <button type="button" onClick={() => { void load(true); }} className="btn btn-secondary text-xs min-h-[36px]">
            <RefreshCw className="w-3.5 h-3.5" /> Try again
          </button>
        </div>
      )}

      {!loading && !error && data && (
        <>
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-white">My Templates</h4>
              <span className="text-xs text-ink-500">{ownTemplates.length} saved</span>
            </div>
            {ownTemplates.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center">
                <LayoutGrid className="w-8 h-8 text-ink-500 mx-auto mb-2" />
                <p className="text-white font-medium">You haven't saved any templates yet</p>
                <p className="text-xs text-ink-400 mt-1">Style text in the video generator, then press Save as Template. Your saved templates appear here.</p>
                <button type="button" onClick={onOpenVideo} className="btn btn-secondary mt-4 min-h-[40px] text-xs">
                  Open video generator
                </button>
                {!hasText && (
                  <p className="text-[11px] text-amber-300/90 mt-3 max-w-md mx-auto">
                    Tip: add a text overlay on the Text Overlay step, then come back here to save it as a template.
                  </p>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {ownTemplates.map(t => (
                  <TemplateCard
                    key={t.id}
                    template={t}
                    own
                    photoUrl={photoUrl}
                    values={values}
                    fonts={fonts}
                    busy={busyId === t.id}
                    onApply={() => onApplyTemplate(t)}
                    onEdit={() => onEditTemplate(t)}
                    onRename={() => openRename(t)}
                    onDuplicate={() => duplicate({ id: t.id })}
                    onDelete={() => remove(t)}
                    onSetDefault={() => setDefault(t)}
                  />
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-white">PropReel Presets</h4>
                <p className="text-xs text-ink-400">Professional built-in templates — read-only, duplicate to make them yours.</p>
              </div>
              <span className="text-xs text-ink-500">{presets.length} presets</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {presets.map(t => (
                <TemplateCard
                  key={t.id}
                  template={t}
                  own={false}
                  photoUrl={photoUrl}
                  values={values}
                  fonts={fonts}
                  busy={busyId === t.id}
                  onApply={() => onApplyTemplate(t)}
                  onDuplicate={() => duplicate({ presetId: t.id, name: `Copy of ${t.name}` })}
                />
              ))}
            </div>
          </section>
        </>
      )}

      {saveOpen && (
        <SaveTemplateModal
          aspectRatio={aspectRatio}
          categoryDefault="Just Listed"
          error={saveError}
          onClose={() => { setSaveOpen(false); setSaveError(null); }}
          onSave={saveCurrent}
        />
      )}

      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70" onClick={() => setRenameTarget(null)}>
          <div className="bg-white text-ink-900 rounded-2xl shadow-2xl w-full max-w-sm p-5" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold">Rename template</h3>
            <label className="label-light mt-3" htmlFor="rename-input">Template name</label>
            <input id="rename-input" autoFocus className="input-light" value={renameValue} maxLength={80}
              onChange={e => setRenameValue(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') void submitRename(); }} />
            {renameError && <p className="text-xs text-red-600 mt-2">{renameError}</p>}
            <div className="mt-4 flex gap-2">
              <button type="button" className="btn btn-quiet flex-1" onClick={() => setRenameTarget(null)} disabled={renaming}>Cancel</button>
              <button type="button" className="btn btn-primary flex-1" onClick={() => void submitRename()} disabled={renaming}>
                {renaming ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} Save name
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
