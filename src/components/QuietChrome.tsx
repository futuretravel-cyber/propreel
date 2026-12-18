import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import CreditAmount from './CreditAmount';

/** Shared light top bar for the standalone Quiet Studio pages
 *  (/quiet-studio, /photo-editor, /budget-video). Same layout as the
 *  prototype: brand, breadcrumb, credits and avatar. */
export function QuietStudioTopBar({
  section,
  leaf,
}: {
  section: string;
  leaf: string;
}) {
  const { user, balance } = useAuth();
  return (
    <header className="qs-topbar">
      <Link to="/dashboard" className="qs-brand" aria-label="Back to dashboard" title="Back to dashboard">
        <span className="qs-brand-mark">◆</span> PropReel <span className="qs-brand-sub">/ Studio</span>
      </Link>
      <div className="qs-crumb">
        <Link to="/dashboard" className="qs-crumb-home" title="Back to dashboard">Workspace</Link><span>›</span><span>{section}</span><span>›</span><b>{leaf}</b>
      </div>
      <div className="qs-top-right">
        <Link to="/dashboard" className="qs-top-pill qs-top-dash" title="Back to dashboard">
          <span aria-hidden="true">←</span> Dashboard
        </Link>
        <Link to="/dashboard/credits" className="qs-balance-pill" title="Your credit balance — click to top up">
          <b><CreditAmount credits={balance.total} /></b> <span className="qs-credits-word">credits</span>
        </Link>
        <span className="qs-avatar" title={user?.fullName || 'Profile'}>
          {(user?.fullName || 'U').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()}
        </span>
      </div>
    </header>
  );
}

/** Left step rail (becomes a horizontal strip under 900px via quiet-studio.css).
 *  Scrolls the active step into view when the strip overflows. */
export function QuietRail({
  title,
  steps,
  current,
  maxVisited,
  onSelect,
}: {
  title: string;
  steps: { id: string; label: string }[];
  current: number;
  maxVisited?: number;
  onSelect: (index: number) => void;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const reached = maxVisited ?? steps.length - 1;

  useEffect(() => {
    const el = ref.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    const active = el.querySelector<HTMLElement>('[aria-current="step"]');
    if (!active) return;
    const r = el.getBoundingClientRect();
    const a = active.getBoundingClientRect();
    const left = el.scrollLeft + (a.left - r.left) - (r.width - a.width) / 2;
    el.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }, [current]);

  return (
    <aside className="qs-rail" aria-label="Studio steps" ref={ref}>
      <Link to="/dashboard" className="qs-rail-home" title="Back to dashboard">
        <span className="qs-rail-home-arrow" aria-hidden="true">←</span>
        <span>Dashboard</span>
      </Link>
      <div className="qs-rail-title">{title}</div>
      <ol className="qs-rail-list">
        {steps.map((s, i) => {
          const active = i === current;
          const done = i < reached && !active;
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onSelect(i)}
                disabled={i > reached}
                aria-current={active ? 'step' : undefined}
                className={`qs-rail-item${active ? ' is-active' : ''}${done ? ' is-done' : ''}`}
              >
                <span className="qs-rail-num">{String(i + 1).padStart(2, '0')}</span>
                <span className="qs-rail-label">{s.label}</span>
                <span className="qs-rail-mark" aria-hidden="true">{active ? '●' : done ? '✓' : ''}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <div className="qs-rail-note">
        <b>Draft saved automatically</b>
        Your work stays here when you leave. Pick up from any step.
      </div>
    </aside>
  );
}

/** Fixed bottom dock with a status line and the step actions. */
export function QuietDock({ meta, children }: { meta: ReactNode; children: ReactNode }) {
  return (
    <div className="qs-dock">
      <div className="qs-dock-inner">
        <div className="qs-dock-meta">{meta}</div>
        <div className="qs-dock-actions">{children}</div>
      </div>
    </div>
  );
}
