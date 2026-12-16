/** South African phone number helpers (server-side). */

export function normalizeSaPhone(input: unknown): string | null {
  let raw = String(input ?? '').trim();
  if (!raw) return null;
  if (/[^\d\s()+.-]/.test(raw)) return null;
  raw = raw.replace(/[\s().-]/g, '');
  if (raw.startsWith('+')) raw = raw.slice(1);
  else if (raw.startsWith('00')) raw = raw.slice(2);

  if (raw.startsWith('27')) {
    raw = raw.slice(2);
    if (raw.startsWith('0') && raw.length === 10) raw = raw.slice(1);
  } else if (raw.startsWith('0') && raw.length === 10) {
    raw = raw.slice(1);
  }

  // South African national numbers are 9 digits and start 1-8.
  if (!/^[1-8]\d{8}$/.test(raw)) return null;
  return `+27 ${raw}`;
}

export function isValidSaPhone(input: unknown): boolean {
  return normalizeSaPhone(input) !== null;
}
