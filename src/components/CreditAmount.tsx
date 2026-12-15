/**
 * The one place that writes a credit amount as text: "3 ⚡".
 *
 * Why: the number and the ⚡ were typed by hand in dozens of places, and that
 * drifted — "⚡3", "⚡ 3 ⚡", "1 ⚡s", "3 credits". The rule is always the same:
 * the number first, then one space, then the bolt. Change it here and every
 * page follows.
 *
 * Use `creditText()` inside strings (toasts, titles, confirm boxes) and
 * `<CreditAmount />` inside JSX. Do not put a Zap icon next to either one —
 * that shows a second bolt.
 */

/** "3" → "3 ⚡". Thousands are grouped: 5000 → "5 000 ⚡".
 *  A string input is a ready-made range such as "8-15" → "8-15 ⚡". */
export function creditText(credits: number | string | null | undefined): string {
  if (credits == null) return '—';
  if (typeof credits === 'string') return `${credits} ⚡`;
  if (!Number.isFinite(credits)) return '—';
  return `${credits.toLocaleString('en-ZA')} ⚡`;
}

interface CreditAmountProps {
  credits: number | string | null | undefined;
  /** Extra classes for the wrapper span. */
  className?: string;
}

/** Inline credit amount for JSX: <CreditAmount credits={3} /> renders "3 ⚡". */
export default function CreditAmount({ credits, className }: CreditAmountProps) {
  return <span className={className}>{creditText(credits)}</span>;
}
