import { useRenderMatchedLogo } from '../lib/useRenderMatchedLogo';

interface BrandingOverlayProps {
  enabled: boolean;
  photoUrl?: string | null;
  initial: string;
  /** AI Avatar replaces the static profile photo in the same top-left slot. */
  isAvatar?: boolean;
  avatarPhotoUrl?: string | null;
  logoUrl?: string | null;
  contactLine?: string;
}

/**
 * Old-studio branding layer: agent profile / AI avatar top-left, agency logo
 * top-right and the contact bar along the bottom. Sizes and placement come
 * from the --qs-brand-* custom properties set by brandingCssVars().
 */
export default function BrandingOverlay({
  enabled,
  photoUrl,
  initial,
  isAvatar = false,
  avatarPhotoUrl,
  logoUrl,
  contactLine,
}: BrandingOverlayProps) {
  const showProfile = isAvatar || enabled;
  const profileSrc = isAvatar ? (avatarPhotoUrl || photoUrl || null) : (photoUrl || null);
  const logoSrc = useRenderMatchedLogo(enabled ? logoUrl : null);
  return (
    <div className="qs-brand-layer" aria-hidden="true">
      {showProfile && (
        <div className={`qs-brand-profile${isAvatar ? ' is-avatar' : ''}`}>
          {profileSrc ? <img src={profileSrc} alt="" /> : <span>{initial}</span>}
        </div>
      )}
      {enabled && logoSrc && <img className="qs-brand-logo" src={logoSrc} alt="" />}
      {enabled && contactLine && <div className="qs-brand-contact">{contactLine}</div>}
    </div>
  );
}
