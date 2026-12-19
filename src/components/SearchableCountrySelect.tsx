import { Check, ChevronDown, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { COUNTRIES } from '../lib/countries';

interface SearchableCountrySelectProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  buttonClassName?: string;
  light?: boolean;
  id?: string;
  ariaLabel?: string;
}

/**
 * Searchable country picker. On the SA site the list contains only South Africa.
 */
export default function SearchableCountrySelect({
  value,
  onChange,
  placeholder = 'Select country…',
  className = '',
  buttonClassName,
  light = false,
  id,
  ariaLabel = 'Country',
}: SearchableCountrySelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(c =>
      c.name.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q) ||
      (c.aliases || []).some(a => a.toLowerCase().includes(q))
    );
  }, [q]);

  const canClear = COUNTRIES.length > 1;
  const choices = useMemo(() => {
    // Let users clear an optional country from the list (or with Backspace).
    if (!q && value && canClear) return [{ code: '', name: '— Clear selection —' }, ...filtered];
    return filtered;
  }, [filtered, q, value, canClear]);

  // Reset the query and focus the search box each time the picker opens.
  useEffect(() => {
    if (!open) return;
    setQuery('');
    const idx = COUNTRIES.findIndex(c => c.name === value);
    setActive(value ? idx + (canClear ? 1 : 0) : Math.max(0, idx));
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

  const choose = (name: string) => {
    onChange(name);
    setOpen(false);
  };

  const fieldClass = buttonClassName || (light ? 'input-light' : 'input');
  const menuClass = light
    ? 'absolute left-0 right-0 z-50 mt-2 rounded-xl border border-ink-200 bg-white p-2 text-ink-900 shadow-2xl'
    : 'absolute left-0 right-0 z-50 mt-2 rounded-xl border border-white/10 bg-[#151527] p-2 text-ink-100 shadow-2xl';
  const searchClass = light ? 'input-light w-full pl-9' : 'input w-full pl-9';

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        id={id}
        className={`${fieldClass} flex w-full items-center justify-between gap-2 text-left`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen(o => !o)}
      >
        <span className={`truncate ${value ? '' : light ? 'text-ink-400' : 'text-ink-500'}`}>{value || placeholder}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''} text-ink-400`} />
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
              aria-controls={listId}
              aria-autocomplete="list"
              aria-label="Search countries"
              className={searchClass}
              placeholder={COUNTRIES.length === 1 ? 'Search country…' : `Search ${COUNTRIES.length} countries…`}
              value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActive(i => Math.min(choices.length - 1, i + 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActive(i => Math.max(0, i - 1));
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  const hit = choices[active];
                  if (hit) choose(hit.name === '— Clear selection —' ? '' : hit.name);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setOpen(false);
                } else if (e.key === 'Backspace' && !query && value && canClear) {
                  e.preventDefault();
                  choose('');
                }
              }}
            />
          </div>

          <p className="px-2 pb-1 pt-2 text-[11px] text-ink-500">
            {filtered.length} {filtered.length === 1 ? 'country' : 'countries'}
            {q ? ` for “${query.trim()}”` : ''}
          </p>

          <div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label="Countries"
            className="max-h-64 overflow-y-auto"
          >
            {choices.map((c, idx) => {
              const isClear = c.name === '— Clear selection —';
              const isSelected = c.name === value;
              const isActive = idx === active;
              return (
                <button
                  key={c.code || 'clear'}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-idx={idx}
                  onMouseEnter={() => setActive(idx)}
                  onClick={() => choose(isClear ? '' : c.name)}
                  className={[
                    'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition',
                    isActive ? (light ? 'bg-purple-50' : 'bg-white/10') : (light ? 'hover:bg-ink-50' : 'hover:bg-white/5'),
                    isSelected ? (light ? 'text-ink-900 font-semibold' : 'text-white') : (light ? 'text-ink-700' : 'text-ink-200'),
                    isClear ? 'italic text-ink-500' : '',
                  ].join(' ')}
                >
                  <span className="min-w-0 flex-1 truncate text-sm">{isClear ? c.name : c.name}</span>
                  {!isClear && <span className={`shrink-0 text-[11px] text-ink-500`}>{c.code}</span>}
                  {isSelected && <Check className="h-4 w-4 shrink-0 text-emerald-500" />}
                </button>
              );
            })}
            {choices.length === 0 && (
              <p className={`px-3 py-6 text-center text-sm ${light ? 'text-ink-500' : 'text-ink-400'}`}>
                No country matches “{query.trim()}”.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
