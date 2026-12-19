import { useState } from 'react';
import { ROOM_TYPES } from '../lib/constants';
import { IMAGE_EDIT_CREDITS, STAGING_EDIT_CREDITS } from '../../lib/renderPricing';
import { IMAGE_PRESETS } from '../lib/imagePrompts';
import { ImageWorkbench } from './ui';

/** Preset picker used by the light studio panes. */
function PresetGrid({
  label,
  presets,
  selected,
  onPick,
}: {
  label: string;
  presets: { id: string; label: string; emoji: string }[];
  selected: string | null;
  onPick: (id: string) => void;
}) {
  return (
    <div>
      <div className="qs-section-head"><span className="h">{label}</span></div>
      <div className="qs-preset-grid" role="group" aria-label={label}>
        {presets.map(p => (
          <button
            key={p.id}
            type="button"
            aria-pressed={selected === p.id}
            onClick={() => onPick(p.id)}
            className={`qs-preset-card${selected === p.id ? ' on' : ''}`}
          >
            <span className="emoji" aria-hidden="true">{p.emoji}</span>
            <b>{p.label}</b>
          </button>
        ))}
      </div>
    </div>
  );
}

export function PhotoEditorTab() {
  const photoPresets = IMAGE_PRESETS.filter(p => p.category === 'photo_editor');
  // Pre-select the first preset so the upload zone is visible immediately.
  const [selectedPreset, setSelectedPreset] = useState<string | null>(photoPresets[0]?.id ?? null);
  const [strength, setStrength] = useState(photoPresets[0]?.strength.default ?? 0.3);
  const [guidance, setGuidance] = useState(photoPresets[0]?.guidanceScale.default ?? 4.5);
  const [customPrompt, setCustomPrompt] = useState('');

  const pickPreset = (id: string) => {
    const preset = photoPresets.find(p => p.id === id);
    setSelectedPreset(id);
    if (preset) {
      setStrength(preset.strength.default);
      setGuidance(preset.guidanceScale.default);
    }
  };

  return (
    <div className="space-y-5">
      <ImageWorkbench
        presetId={selectedPreset || photoPresets[0]?.id || ''}
        draftSlot="photo"
        strength={strength}
        guidanceScale={guidance}
        customPrompt={customPrompt.trim() ? customPrompt : undefined}
        ctaLabel={`Enhance (${IMAGE_EDIT_CREDITS} ⚡)`}
        emptyHint="JPEG, PNG, WEBP up to 25MB"
        presetsSlot={<PresetGrid label="Enhancement preset" presets={photoPresets} selected={selectedPreset} onPick={pickPreset} />}
        promptSlot={(
          <div className="qs-field">
            <label className="qs-label" htmlFor="photo-custom-prompt">Custom prompt (optional — overrides the preset)</label>
            <textarea
              id="photo-custom-prompt"
              className="textarea"
              value={customPrompt}
              onChange={e => setCustomPrompt(e.target.value)}
              placeholder="Describe a custom enhancement…"
            />
          </div>
        )}
      />
    </div>
  );
}

export function StagingTab() {
  const [room, setRoom] = useState('living_room');
  const [style, setStyle] = useState('luxury_modern');
  const stagingPresets = IMAGE_PRESETS.filter(p => p.category === 'staging');
  const selectedPreset = stagingPresets.find(p => p.id === style);

  return (
    <div className="space-y-5">
      <ImageWorkbench
        presetId={style}
        draftSlot="staging"
        strength={selectedPreset?.strength.default}
        guidanceScale={selectedPreset?.guidanceScale.default}
        ctaLabel={`Stage Room (${STAGING_EDIT_CREDITS} ⚡)`}
        emptyHint="Upload an empty room photo — JPEG/PNG/WEBP up to 25MB"
        presetsSlot={(
          <>
            <div>
              <div className="qs-section-head"><span className="h">Room type</span></div>
              <div className="qs-pill-group" role="group" aria-label="Room type">
                {ROOM_TYPES.map(r => (
                  <button
                    key={r.id}
                    type="button"
                    aria-pressed={room === r.id}
                    onClick={() => setRoom(r.id)}
                    className={`qs-pill${room === r.id ? ' on' : ''}`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
            <PresetGrid label="Furniture style" presets={stagingPresets} selected={style} onPick={setStyle} />
          </>
        )}
      />
    </div>
  );
}

export function RemovalTab() {
  const [mode, setMode] = useState('remove_all_furniture');
  const removalPresets = IMAGE_PRESETS.filter(p => p.category === 'removal');
  const selectedPreset = removalPresets.find(p => p.id === mode);

  return (
    <div className="space-y-5">
      <ImageWorkbench
        presetId={mode}
        draftSlot="removal"
        strength={selectedPreset?.strength.default}
        guidanceScale={selectedPreset?.guidanceScale.default}
        ctaLabel={`Remove (${IMAGE_EDIT_CREDITS} ⚡)`}
        emptyHint="Upload a photo with furniture or clutter to remove"
        presetsSlot={<PresetGrid label="Removal mode" presets={removalPresets} selected={mode} onPick={setMode} />}
      />
    </div>
  );
}

export function TwilightTab() {
  const [style, setStyle] = useState('blue_hour');
  const twilightPresets = IMAGE_PRESETS.filter(p => p.category === 'twilight');
  const selectedPreset = twilightPresets.find(p => p.id === style);

  return (
    <div className="space-y-5">
      <ImageWorkbench
        presetId={style}
        draftSlot="twilight"
        strength={selectedPreset?.strength.default}
        guidanceScale={selectedPreset?.guidanceScale.default}
        ctaLabel={`Convert to Twilight (${IMAGE_EDIT_CREDITS} ⚡)`}
        emptyHint="Upload a daytime exterior photo — best results on clear shots of the full property"
        presetsSlot={<PresetGrid label="Twilight style" presets={twilightPresets} selected={style} onPick={setStyle} />}
      />
    </div>
  );
}
