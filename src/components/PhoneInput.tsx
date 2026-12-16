interface PhoneInputProps {
  national: string;
  onChange: (national: string) => void;
  id?: string;
  placeholder?: string;
  required?: boolean;
  light?: boolean;
}

/** South Africa-only phone field: fixed +27 prefix, national number input. */
export default function PhoneInput({
  national,
  onChange,
  id,
  placeholder = '082 123 4567',
  required = false,
  light = false,
}: PhoneInputProps) {
  const prefixClass = light
    ? 'input-light w-16 shrink-0 text-center'
    : 'input w-16 shrink-0 text-center';
  const inputClass = light ? 'input-light flex-1 min-w-0' : 'input flex-1 min-w-0';

  return (
    <div className="flex gap-2">
      <span className={prefixClass} aria-label="South Africa dialing code">+27</span>
      <input
        id={id}
        className={inputClass}
        value={national}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        inputMode="tel"
        autoComplete="tel-national"
        required={required}
      />
    </div>
  );
}
