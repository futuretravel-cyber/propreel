import { Check, ChevronDown, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { VoiceLanguage } from '../lib/constants';

interface SearchableLanguageSelectProps {
  languages: VoiceLanguage[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
  disabled?: boolean;
  light?: boolean;
}

/**
 * Searchable language picker for the narrator bar. The full Narakeet catalogue
 * has 105 languages, so a plain <select> means scrolling through a long list.
 * Typing filters by language name, language code, or narrator name.
 */
export default function SearchableLanguageSelect({
  languages,
  value,
  onChange,
  className = '',
  disabled = false,
  light = false,
}: SearchableLanguageSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selected = languages.find(l => l.id === value) ?? languages[0];
  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!q) return languages;
    return languages.filter(l =>
      l.label.toLowerCase().includes(q) ||
      l.id.toLowerCase().includes(q) ||
      l.voices.some(v => v.label.toLowerCase().includes(q))
    );
  }, [languages, q]);

  // Reset the query and focus the search box each time the picker opens.
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(Math.max(0, languages.findIndex(l => l.id === value)));
    const t = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Close when clicking outside the picker.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Keep the active option in view while moving with the arrow keys.
  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  useEffect(() => {
    setActive(0);
  }, [q]);

  const choose = (id: string) => {
    onChange(id);
    setOpen(false);
  };

  const fieldClass = light ? 'input-light' : 'input';
  const menuClass = light
    ? 'absolute left-0 right-0 z-50 mt-2 rounded-xl border border-ink-200 bg-white p-2 text-ink-900 shadow-2xl'
    : 'absolute left-0 right-0 z-50 mt-2 rounded-xl border border-white/10 bg-[#151527] p-2 shadow-2xl';
  const searchClass = light ? 'input-light w-full pl-9' : 'input w-full pl-9';

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        className={`${fieldClass} flex w-full items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-50`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => { if (!disabled) setOpen(o => !o); }}
      >
        <span className="truncate">{selected?.label ?? 'Choose language'}</span>
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-ink-400">
          {selected?.voices.length ?? 0} voices
          <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>

      {open && (
        <div className={menuClass}>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls="narrator-language-list"
              aria-autocomplete="list"
              aria-label="Search languages or narrator names"
              className={searchClass}
              placeholder={`Search ${languages.length} languages or narrator names…`}
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActive(i => Math.min(filtered.length - 1, i + 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActive(i => Math.max(0, i - 1));
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  const hit = filtered[active];
                  if (hit) choose(hit.id);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setOpen(false);
                }
              }}
            />
          </div>

          <p className="px-2 pb-1 pt-2 text-[11px] text-ink-500">
            {filtered.length} {filtered.length === 1 ? 'language' : 'languages'}
            {q ? ` for “${query.trim()}”` : ''}
          </p>

          <div
            ref={listRef}
            id="narrator-language-list"
            role="listbox"
            aria-label="Voiceover languages"
            className="max-h-64 overflow-y-auto"
          >
            {filtered.map((l, idx) => {
              const isSelected = l.id === value;
              const isActive = idx === active;
              const matchedVoices = q
                ? l.voices.filter(v => v.label.toLowerCase().includes(q)).map(v => v.label.split('—')[0].trim())
                : [];
              const detail = matchedVoices.length
                ? matchedVoices.slice(0, 4).join(', ') + (matchedVoices.length > 4 ? '…' : '')
                : `${l.voices.length} ${l.voices.length === 1 ? 'voice' : 'voices'}`;
              return (
                <button
                  key={l.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-idx={idx}
                  onMouseEnter={() => setActive(idx)}
                  onClick={() => choose(l.id)}
                  className={[
                    'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition',
                    isActive ? (light ? 'bg-purple-50' : 'bg-white/10') : (light ? 'hover:bg-ink-50' : 'hover:bg-white/5'),
                    isSelected ? (light ? 'text-ink-900 font-semibold' : 'text-white') : (light ? 'text-ink-700' : 'text-ink-200'),
                  ].join(' ')}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{l.label}</span>
                    <span className="block truncate text-[11px] text-ink-500">{detail}</span>
                  </span>
                  {isSelected && <Check className={`h-4 w-4 shrink-0 ${light ? 'text-emerald-500' : 'text-emerald-300'}`} />}
                </button>
              );
            })}
            {filtered.length === 0 && (
              <p className={`px-3 py-6 text-center text-sm ${light ? 'text-ink-500' : 'text-ink-400'}`}>
                No language matches “{query.trim()}”.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
