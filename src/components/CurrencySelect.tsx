import { Check, ChevronDown, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CURRENCIES, normalizeCurrency, currencyName } from '../../lib/currencies';

/**
 * Searchable currency picker. Pass `only` to lock a single currency on the
 * South African site (for example ZAR on video, description and social forms).
 */
export default function CurrencySelect({
  value,
  onChange,
  light = false,
  id,
  className = '',
  ariaLabel = 'Currency',
  only,
}: {
  value: string;
  onChange: (code: string) => void;
  light?: boolean;
  id?: string;
  className?: string;
  ariaLabel?: string;
  only?: string;
}) {
  const current = only ? normalizeCurrency(only) : normalizeCurrency(value);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!q) return CURRENCIES;
    return CURRENCIES.filter(c =>
      c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)
    );
  }, [q]);

  // Reset the query and highlight the current currency each time it opens.
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(Math.max(0, CURRENCIES.findIndex(c => c.code === current)));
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

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const choose = (code: string) => {
    onChange(code);
    close();
  };

  const fieldClass = light ? 'input-light' : 'input';
  if (only) {
    const fixed = normalizeCurrency(only);
    return (
      <div ref={rootRef} className={`relative ${className}`}>
        <div
          id={id}
          role="textbox"
          aria-readonly="true"
          aria-label={ariaLabel}
          className={`${fieldClass} flex w-full items-center justify-between gap-2 text-left`}
        >
          <span className="truncate">{fixed} — {currencyName(fixed)}</span>
        </div>
      </div>
    );
  }
  const menuClass = light
    ? 'absolute right-0 z-50 mt-2 w-[min(19rem,calc(100vw-2rem))] rounded-xl border border-ink-200 bg-white p-2 text-ink-900 shadow-2xl'
    : 'absolute right-0 z-50 mt-2 w-[min(19rem,calc(100vw-2rem))] rounded-xl border border-white/10 bg-[#151527] p-2 text-ink-100 shadow-2xl';
  const searchClass = light ? 'input-light w-full pl-9' : 'input w-full pl-9';

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        id={id}
        className={`${fieldClass} flex w-full items-center justify-between gap-2 text-left`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen(o => !o)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className="truncate">
          {current} — {currencyName(current)}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-ink-400 transition-transform ${open ? 'rotate-180' : ''}`} />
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
              aria-label="Search currencies"
              className={searchClass}
              placeholder={`Search ${CURRENCIES.length} currencies…`}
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
                  if (hit) choose(hit.code);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  close();
                }
              }}
            />
          </div>

          <p className="px-2 pb-1 pt-2 text-[11px] text-ink-500">
            {filtered.length} {filtered.length === 1 ? 'currency' : 'currencies'}
            {q ? ` for “${query.trim()}”` : ''}
          </p>

          <div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label="Currencies"
            className="max-h-64 overflow-y-auto"
          >
            {filtered.map((c, idx) => {
              const isSelected = c.code === current;
              const isActive = idx === active;
              return (
                <button
                  key={c.code}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-idx={idx}
                  onMouseEnter={() => setActive(idx)}
                  onClick={() => choose(c.code)}
                  className={[
                    'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition',
                    isActive ? (light ? 'bg-purple-50' : 'bg-white/10') : (light ? 'hover:bg-ink-50' : 'hover:bg-white/5'),
                    isSelected ? (light ? 'text-ink-900 font-semibold' : 'text-white') : (light ? 'text-ink-700' : 'text-ink-200'),
                  ].join(' ')}
                >
                  <span className="min-w-0 flex-1 truncate text-sm">
                    <span className="font-semibold">{c.code}</span>
                    <span className={light ? 'text-ink-500' : 'text-ink-400'}> — {c.name}</span>
                  </span>
                  {isSelected && <Check className="h-4 w-4 shrink-0 text-emerald-500" />}
                </button>
              );
            })}
            {filtered.length === 0 && (
              <p className={`px-3 py-6 text-center text-sm ${light ? 'text-ink-500' : 'text-ink-400'}`}>
                No currency matches “{query.trim()}”.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
