import { Mic, Music2 } from 'lucide-react';

/** Narrator on/off: one switch. The icon, name and colour show the state. */
export default function NarratorModeToggle({
  on,
  onChange,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const state = on
    ? { Icon: Mic, name: 'AI narrator', hint: 'Spoken voiceover' }
    : { Icon: Music2, name: 'Music only', hint: 'No voiceover' };
  const { Icon } = state;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Narrator"
      onClick={() => onChange(!on)}
      className={`w-full flex items-center gap-3 rounded-2xl border p-3 text-left transition mb-3 ${
        on
          ? 'border-purple-400/50 bg-purple-500/[0.12] ring-1 ring-purple-400/40'
          : 'border-amber-400/50 bg-amber-500/[0.10] ring-1 ring-amber-400/40'
      }`}
    >
      <span
        className={`shrink-0 grid place-items-center w-9 h-9 rounded-full ${
          on ? 'bg-purple-400 text-purple-950' : 'bg-amber-300 text-amber-950'
        }`}
      >
        <Icon className="w-4 h-4" />
      </span>

      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-white">{state.name}</span>
        <span className="block text-[11px] text-ink-400">{state.hint}</span>
      </span>

      <span
        className={`shrink-0 relative w-11 h-6 rounded-full transition ${on ? 'bg-purple-500' : 'bg-white/15'}`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${
            on ? 'translate-x-5' : ''
          }`}
        />
      </span>
    </button>
  );
}
