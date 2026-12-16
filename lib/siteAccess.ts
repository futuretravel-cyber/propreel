/**
 * South African site access gate.
 *
 * The SA and international sites share one users table. New accounts carry
 * signupSite: 'ZA' or 'INTL'. International accounts must never open a session
 * on the SA site. Legacy rows without a marker are allowed only when their
 * phone is a valid SA number (or they have no phone on file yet), while known
 * platform admins keep access.
 */
import { isValidSaPhone } from './phone';

const SA_ADMIN_EMAILS = ['futuretravel@gmail.com', 'ulric@propreel.co.za'];

export function isSaAccountAllowed(user: any): boolean {
  if (!user) return false;
  const email = String(user.email || '').toLowerCase();
  if (user.role === 'ADMIN' || SA_ADMIN_EMAILS.includes(email)) return true;
  if (user.signupSite === 'INTL') return false;
  if (user.phone && !isValidSaPhone(user.phone)) return false;
  return true;
}

export const SA_ACCOUNT_DENIED_MESSAGE =
  'This account is registered on the international site. Sign in at propreel.net.';
