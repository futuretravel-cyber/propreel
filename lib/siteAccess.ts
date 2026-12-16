/**
 * South African site access gate.
 *
 * The SA and international sites share one users table. New accounts carry
 * signupSite: 'ZA' or 'INTL'. International accounts must never open a session
 * on the SA site. Known platform admins always keep access.
 *
 * Legacy rows created before signupSite existed are allowed on SA only with
 * positive evidence that they belong to the SA site. A South African phone is
 * not enough: old international accounts could carry one. Rows with no site
 * marker after the international launch are blocked until the backfill script
 * (scripts/backfill-signup-site.ts) stamps them.
 */
import { isValidSaPhone } from './phone';

export const SA_ADMIN_EMAILS = ['futuretravel@gmail.com', 'ulric@propreel.co.za'];

/** First commit of the international site (2026-12-11 22:38:08 +0200). */
export const INTL_SITE_LAUNCH_MS = Date.parse('2026-12-11T20:38:08.000Z');

export function isSaAdmin(user: any): boolean {
  if (!user) return false;
  const email = String(user.email || '').toLowerCase();
  return user.role === 'ADMIN' || SA_ADMIN_EMAILS.includes(email);
}

/** Positive SA payment evidence used by both the gate and the backfill. */
export function hasZarInvoice(user: any): boolean {
  return Array.isArray(user?.invoices) && user.invoices.some(
    (inv: any) => typeof inv?.amountZar === 'number' && Number.isFinite(inv.amountZar)
  );
}

/** Positive SA age evidence used by both the gate and the backfill. */
export function createdBeforeIntlLaunch(user: any): boolean {
  const created = Date.parse(String(user?.createdAt || ''));
  return Number.isFinite(created) && created < INTL_SITE_LAUNCH_MS;
}

export function isSaAccountAllowed(user: any): boolean {
  if (!user) return false;
  if (isSaAdmin(user)) return true;
  if (user.signupSite === 'INTL') return false;
  if (user.phone && !isValidSaPhone(user.phone)) return false;
  if (user.signupSite === 'ZA') return true;

  // Legacy row without a marker: allow only clear SA evidence.
  return hasZarInvoice(user) || createdBeforeIntlLaunch(user);
}

export const SA_ACCOUNT_DENIED_MESSAGE =
  'This account is registered on the international site. Sign in at propreel.net.';
