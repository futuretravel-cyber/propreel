import { Mic, Music2 } from 'lucide-react';

/**
 * Narrator mode — two choice tiles ("AI narrator" / "Music only") instead of
 * a pill switch. Showing both options makes the no-voiceover path discoverable
 * without reading a toggle label.
 */
export default function NarratorModeToggle({
  on,
  onChange,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div role="group" aria-label="Narrator mode" className="grid grid-cols-2 gap-2.5 mb-3">
      <button
        type="button"
        aria-pressed={on}
        onClick={() => onChange(true)}
        className={`flex items-center gap-2.5 sm:gap-3 rounded-2xl border p-2.5 sm:p-3 text-left transition ${
          on
            ? 'border-purple-400/50 bg-purple-500/[0.12] ring-1 ring-purple-400/40'
            : 'border-white/[0.06] bg-white/[0.025] hover:bg-white/[0.05]'
        }`}
      >
        <span
          className={`shrink-0 grid place-items-center w-9 h-9 rounded-full ${
            on ? 'bg-purple-400 text-purple-950' : 'bg-white/10 text-white'
          }`}
        >
          <Mic className="w-4 h-4" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-white">AI narrator</span>
          <span className="block text-[11px] text-ink-400">Spoken voiceover</span>
        </span>
      </button>

      <button
        type="button"
        aria-pressed={!on}
        onClick={() => onChange(false)}
        className={`flex items-center gap-2.5 sm:gap-3 rounded-2xl border p-2.5 sm:p-3 text-left transition ${
          !on
            ? 'border-amber-400/50 bg-amber-500/[0.10] ring-1 ring-amber-400/40'
            : 'border-white/[0.06] bg-white/[0.025] hover:bg-white/[0.05]'
        }`}
      >
        <span
          className={`shrink-0 grid place-items-center w-9 h-9 rounded-full ${
            !on ? 'bg-amber-300 text-amber-950' : 'bg-white/10 text-white'
          }`}
        >
          <Music2 className="w-4 h-4" />
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-white">Music only</span>
          <span className="block text-[11px] text-ink-400">No voiceover</span>
        </span>
      </button>
    </div>
  );
}
