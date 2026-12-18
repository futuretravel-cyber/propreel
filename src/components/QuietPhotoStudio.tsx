import { useSearchParams } from 'react-router-dom';
import { QuietDock, QuietRail } from './QuietChrome';
import { PhotoEditorTab, StagingTab, RemovalTab, TwilightTab } from './PhotoEditorTabs';
import { useAuth } from '../context/AuthContext';
import { useStudioDraft, studioDraftKey } from '../lib/studioDrafts';
import { IMAGE_EDIT_CREDITS, STAGING_EDIT_CREDITS } from '../../lib/renderPricing';
import { RETENTION_DAYS } from '../lib/constants';

const STEPS = [
  {
    id: 'photo',
    label: 'Enhance',
    h1: 'Make every listing photo stronger.',
    lede: 'Pick an enhancement preset, upload one photo or a whole batch, and let AI polish light, colour and detail.',
    cost: IMAGE_EDIT_CREDITS,
  },
  {
    id: 'staging',
    label: 'Stage',
    h1: 'Stage an empty room in seconds.',
    lede: 'Choose the room and the furniture style. Upload an empty room photo and AI fills it with a finished look.',
    cost: STAGING_EDIT_CREDITS,
  },
  {
    id: 'removal',
    label: 'Clear out',
    h1: 'Clear the clutter from the frame.',
    lede: 'Remove furniture, bins or stray objects so the buyer sees the space, not the mess.',
    cost: IMAGE_EDIT_CREDITS,
  },
  {
    id: 'twilight',
    label: 'Twilight',
    h1: 'Turn a daytime shot into twilight.',
    lede: 'Upload a clear daytime exterior and pick a dusk style for a warm, inviting evening photo.',
    cost: IMAGE_EDIT_CREDITS,
  },
];

const NEXT_LABEL = ['Continue to staging', 'Continue to removal', 'Continue to twilight'];

/** Reads the draft saved by ImageWorkbench for the active tool, so the side
 *  panel shows the uploaded photo or the latest AI result. */
function EditPreview({ slot, label }: { slot: string; label: string }) {
  const { user } = useAuth();
  const [preview] = useStudioDraft<string | null>(studioDraftKey(user?.id, `workbench:${slot}:preview`), null);
  const [result] = useStudioDraft<string | null>(studioDraftKey(user?.id, `workbench:${slot}:result`), null);
  const src = result || preview;
  if (!src) {
    return <span className="qs-edit-empty">Your photo appears here after upload</span>;
  }
  return (
    <img
      src={src}
      alt={result ? `${label} result preview` : 'Your uploaded photo'}
      className="qs-edit-img"
    />
  );
}

/** AI Editor studio: one full page with the Quiet Studio rail, stage and dock.
 *  All four tools stay mounted (inactive panes hidden) so uploads, drafts and
 *  in-flight renders survive step switches. */
export default function QuietPhotoStudio() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab');
  const found = STEPS.findIndex(s => s.id === tab);
  const current = found >= 0 ? found : 0;
  const step = STEPS[current];

  const go = (index: number) => {
    const next = new URLSearchParams(params);
    if (index === 0) next.delete('tab');
    else next.set('tab', STEPS[index].id);
    setParams(next, { replace: true });
  };

  return (
    <div className="quiet-studio">
      <div className="qs-layout">
        <QuietRail title="Edit your photos" steps={STEPS} current={current} onSelect={go} />

        <main className="qs-stage">
          {STEPS.map((s, i) => (
            <section
              key={s.id}
              className={`qs-pane${i === current ? '' : ' hidden'}`}
              aria-hidden={i !== current}
            >
              <div className="qs-eyebrow">
                <span className="qs-dot" /> Step {String(i + 1).padStart(2, '0')} of {STEPS.length} · {s.label}
              </div>
              <h1 className="qs-h1">{s.h1}</h1>
              <p className="qs-lede">{s.lede}</p>
              <div className="qs-callout">
                <b>{s.cost} ⚡ per render.</b> Charged when the render starts and refunded automatically if it fails.
              </div>
              {i === 0 && <PhotoEditorTab />}
              {i === 1 && <StagingTab />}
              {i === 2 && <RemovalTab />}
              {i === 3 && <TwilightTab />}
            </section>
          ))}
        </main>

        <aside className="qs-side" aria-label="Live photo preview">
          <div className="qs-side-card">
            <h3>Live preview</h3>
            <p className="qs-side-sub">Your uploaded photo and the latest AI result show here.</p>
            <div className="qs-reel-frame">
              <EditPreview slot={step.id} label={step.label} />
            </div>
            <div className="qs-summary">
              <div className="qs-summary-row"><span>Tool</span><b>{step.label}</b></div>
              <div className="qs-summary-row"><span>Cost per render</span><b>{step.cost} ⚡</b></div>
              <div className="qs-summary-row total"><span>Credits</span><b>{step.cost} ⚡</b></div>
            </div>
            <div className="qs-side-note">Your uploads and results are saved to your drafts. Edited images are kept for {RETENTION_DAYS} days — download the ones you want to keep.</div>
          </div>
        </aside>
      </div>

      <QuietDock
        meta={<>You are on <b>{step.label}</b> · Step {current + 1} of {STEPS.length} · Draft saved</>}
      >
        <button
          type="button"
          className="qs-btn-ghost"
          onClick={() => go(current - 1)}
          disabled={current === 0}
        >
          ← Back
        </button>
        {current < STEPS.length - 1 && (
          <button type="button" className="qs-btn-dark" onClick={() => go(current + 1)}>
            <span className="spark">✦</span> {NEXT_LABEL[current]}
          </button>
        )}
      </QuietDock>
    </div>
  );
}
