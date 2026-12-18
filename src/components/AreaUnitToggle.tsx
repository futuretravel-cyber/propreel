import { AREA_UNITS, type AreaUnit } from '../../lib/areaUnits';

export default function AreaUnitToggle({
  value,
  onChange,
  light = false,
  className = '',
}: {
  value: AreaUnit;
  onChange: (unit: AreaUnit) => void;
  light?: boolean;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-2 ${className}`} role="group" aria-label="Area unit">
      <span className={light ? 'text-xs text-ink-600' : 'text-xs text-ink-400'}>Area unit</span>
      <div className={`inline-flex rounded-lg p-0.5 ${light ? 'bg-ink-100' : 'bg-white/5'}`}>
        {AREA_UNITS.map((u) => {
          const active = value === u;
          return (
            <button
              key={u}
              type="button"
              aria-pressed={active}
              aria-label={u === 'm²' ? 'Use square metres (m²)' : 'Use square feet (sq ft)'}
              onClick={() => onChange(u)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition ${
                active
                  ? light
                    ? 'bg-purple-600 text-white shadow-sm'
                    : 'bg-purple-700 text-white'
                  : light
                    ? 'text-ink-600 hover:text-ink-900'
                    : 'text-ink-300 hover:text-white'
              }`}
            >
              {u}
            </button>
          );
        })}
      </div>
    </div>
  );
}
