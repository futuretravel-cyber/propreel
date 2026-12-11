import { Check, Play, RefreshCw } from 'lucide-react';
import type { StudioVoice } from '../lib/constants';

/**
 * Narrator picker — replaces the plain <select> with visible voice cards so
 * every sample can be played straight from the list, then picked to narrate.
 *
 * The parent owns the selected id and the preview hook (it caches one URL per
 * language+voice), so this component only renders and reports clicks.
 */

export interface VoicePreviewControls {
  play: (voice: string, language: string) => void;
  stop: () => void;
  loading: boolean;
  isCurrent: (voice: string, language: string) => boolean;
}

interface VoicePickerProps {
  voices: StudioVoice[];
  value: string;
  onChange: (id: string) => void;
  language: string;
  preview: VoicePreviewControls;
  /** e.g. "1 credit" — shown once under the grid, not on every card. */
  costLabel?: string;
  className?: string;
}

const TONES: Record<string, { ring: string; orb: string; chip: string; glow: string }> = {
  SA: {
    ring: 'ring-emerald-400/60',
    orb: 'from-emerald-400/90 to-teal-600',
    chip: 'bg-emerald-400/10 text-emerald-300 border-emerald-400/25',
    glow: 'shadow-[0_0_36px_-10px_rgba(52,211,153,0.65)]',
  },
  UK: {
    ring: 'ring-sky-400/60',
    orb: 'from-sky-400/90 to-indigo-600',
    chip: 'bg-sky-400/10 text-sky-300 border-sky-400/25',
    glow: 'shadow-[0_0_36px_-10px_rgba(56,189,248,0.65)]',
  },
  USA: {
    ring: 'ring-fuchsia-400/60',
    orb: 'from-fuchsia-400/90 to-purple-700',
    chip: 'bg-fuchsia-400/10 text-fuchsia-300 border-fuchsia-400/25',
    glow: 'shadow-[0_0_36px_-10px_rgba(232,121,249,0.65)]',
  },
};

const DEFAULT_TONE = {
  ring: 'ring-purple-400/60',
  orb: 'from-purple-400/90 to-indigo-700',
  chip: 'bg-purple-400/10 text-purple-300 border-purple-400/25',
  glow: 'shadow-[0_0_36px_-10px_rgba(168,85,247,0.65)]',
};

function splitLabel(label: string): { name: string; accent: string } {
  const [name, accent] = label.split('—').map(s => s.trim());
  return { name: name || label, accent: accent || '' };
}

function toneFor(accent: string) {
  return TONES[accent.toUpperCase()] ?? DEFAULT_TONE;
}

function Equalizer() {
  return (
    <span className="inline-flex items-end gap-[3px] h-4" aria-hidden="true">
      {[0, 1, 2, 3].map(i => (
        <span
          key={i}
          className="eq-bar w-[3px] rounded-full bg-current"
          style={{ animationDelay: `${i * 0.12}s`, height: '100%' }}
        />
      ))}
    </span>
  );
}

export default function VoicePicker({
  voices,
  value,
  onChange,
  language,
  preview,
  costLabel,
  className = '',
}: VoicePickerProps) {
  if (voices.length === 0) return null;

  return (
    <div className={className}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label="Narrator voice">
        {voices.map(v => {
          const { name, accent } = splitLabel(v.label);
          const tone = toneFor(accent);
          const selected = value === v.id;
          const playing = preview.isCurrent(v.id, language);
          const busy = preview.loading && !playing;

          return (
            <div
              key={v.id}
              role="radio"
              aria-checked={selected}
              tabIndex={0}
              onClick={() => onChange(v.id)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onChange(v.id);
                }
              }}
              className={[
                'group relative cursor-pointer rounded-2xl border p-3 pr-2.5',
                'flex items-center gap-3 overflow-hidden transition-all duration-200',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70',
                selected
                  ? `border-white/15 bg-white/[0.07] ring-1 ${tone.ring} ${tone.glow}`
                  : 'border-white/[0.06] bg-white/[0.025] hover:bg-white/[0.06] hover:border-white/15 hover:-translate-y-0.5',
              ].join(' ')}
            >
              {selected && (
                <span className="pointer-events-none absolute inset-0 bg-gradient-to-br from-purple-500/10 via-transparent to-fuchsia-500/10" />
              )}

              <span
                className={`relative grid place-items-center w-11 h-11 rounded-full bg-gradient-to-br ${tone.orb} text-sm font-extrabold text-white shadow-lg`}
              >
                {name.charAt(0)}
                {playing && (
                  <span className="absolute -inset-1 rounded-full border border-white/20 animate-ping" />
                )}
              </span>

              <span className="relative min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="text-sm font-semibold text-white truncate">{name}</span>
                  {selected && <Check className="w-3.5 h-3.5 text-emerald-300" />}
                </span>
                {accent && (
                  <span className={`mt-1 inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${tone.chip}`}>
                    {accent}
                  </span>
                )}
              </span>

              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  preview.play(v.id, language);
                }}
                disabled={preview.loading}
                aria-label={playing ? `Stop preview of ${v.label}` : `Preview ${v.label}`}
                title={playing ? 'Stop' : 'Play sample'}
                className={[
                  'relative shrink-0 grid place-items-center w-11 h-11 rounded-full border transition',
                  playing
                    ? 'border-purple-400/60 bg-purple-500/20 text-purple-200'
                    : 'border-white/10 bg-white/[0.04] text-ink-200 hover:bg-white/10 hover:text-white hover:border-white/25',
                  'disabled:opacity-60',
                ].join(' ')}
              >
                {busy ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : playing ? (
                  <Equalizer />
                ) : (
                  <Play className="w-4 h-4 ml-0.5" />
                )}
              </button>
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between mt-2">
        <p className="text-[11px] text-ink-500">Tap play to hear a sample, then pick the voice that narrates.</p>
        {costLabel && <span className="text-[11px] text-ink-400">{costLabel}</span>}
      </div>
    </div>
  );
}
