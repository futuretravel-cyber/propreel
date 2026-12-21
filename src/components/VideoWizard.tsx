import { useState, useEffect, useRef } from 'react';
import { useCredit } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { TIERS, SA_LANGUAGES, voicesForLanguage, normalizeLanguageId, resolveNarratorSelection, RETENTION_DAYS, PROPERTY_TYPES, ORIENTATION_PHOTO_TIP } from '../lib/constants';
import { PropReelAPI, useUploadWait } from '../lib/api';
import { drainBacklog, enqueueImagesForAI, uploadStatusText, useUploadQueue } from '../lib/uploadQueue';
import { guardAIRender } from '../lib/aiDisclaimer';
import FeatureChips from './FeatureChips';
import SearchableCountrySelect from './SearchableCountrySelect';
import { DEFAULT_COUNTRY } from '../lib/countries';
import CurrencyInput from './CurrencyInput';
import CurrencySelect from './CurrencySelect';
import { normalizeAreaUnit, convertArea, formatArea, type AreaUnit } from '../../lib/areaUnits';
import { formatMoneyWithCode, currencyPrompt } from '../../lib/currencies';
import { useStudioDraft, studioDraftKey, dataUrlToFile } from '../lib/studioDrafts';
import { useRepairDraftPhotos } from '../lib/repairDraftPhotos';
import { useReorderable } from '../lib/reorder';
import { wordCount, creditListZar } from '../lib/utils';
import { type PhotoMeta, movesForRoomType, CAMERA_MOVE_LABEL, ROOM_TYPE_LABEL } from '../../lib/videoPrompts';
import { buildBudgetCameraPayload } from '../../lib/budgetVideoPrompts';
import { TIERS as VIDEO_TIERS } from '../../lib/videoTiers';
import { playRenderComplete } from '../lib/renderSound';
import { useRenderProgress, typicalVideoSeconds } from '../lib/useRenderProgress';
import { useFlashHead } from '../lib/useFlashHead';
import { flashheadCreditsForText, narrationSecondsForText, FLASHHEAD_MAX_SECONDS, NARRATION_WORDS_PER_SEC, scriptCreditsForDuration, rerenderClipCredits, NARRATION_CREDITS } from '../../lib/renderPricing';
import { pollRenderJob, pollRerender, type RenderClip } from '../lib/renderPoll';
import ClipReviewPanel from './ClipReviewPanel';
import { useVoicePreview } from '../lib/useVoicePreview';
import { repositionQuietLayers } from '../lib/quietStudioLayers';
import SearchableLanguageSelect from './SearchableLanguageSelect';
import { type VoiceoverLanguageCheck } from '../lib/useVoiceoverLanguageCheck';
import LanguageMismatchBanner from './LanguageMismatchBanner';
import RenderProgressBar from './RenderProgressBar';
import { Share2, X } from 'lucide-react';
import { creditText } from './CreditAmount';
import { track } from '../lib/analytics';
import { workerHeaders, jobHeaders } from '../lib/workerAuth';
import { RENDER_ENDPOINT } from '../lib/renderEndpoint';
import { ShareSheet } from './ui';
import { Link } from 'react-router-dom';
import TextOverlayEditor from './TextOverlayEditor';
import BrandingOverlay from './BrandingOverlay';
import type { CSSProperties } from 'react';
import {
  ASPECT_RATIOS, ASPECT_RATIO_IDS, DEFAULT_BRAND_KIT, PRESET_TEMPLATES, brandingCssVars, buildRenderTextLayers,
  getFontOption, listingFieldsToVariables,
  type AspectRatio, type BrandKit, type CurrencyCode, type TextLayer,
  type UserFont,
} from '../../lib/textTemplates';

type Setter<T> = (v: T | ((prev: T) => T)) => void;

// ── Quiet Studio (designs/quiet-studio-flow.html) ──────────────────────────
const QUIET_STEPS = [
  { id: 'details', label: 'Listing details' },
  { id: 'tier', label: 'Tier & length' },
  { id: 'orientation', label: 'Orientation' },
  { id: 'photos', label: 'Photos' },
  { id: 'voiceover', label: 'Voiceover' },
  { id: 'avatar', label: 'AI avatar' },
  { id: 'music', label: 'Music' },
  { id: 'branding', label: 'Branding' },
  { id: 'text', label: 'Text overlay' },
  { id: 'render', label: 'Review & render' },
];
const QUIET_NEXT_LABEL = [
  'Continue to tier', 'Continue to orientation', 'Continue to photos', 'Continue to voiceover',
  'Continue to avatar', 'Continue to music', 'Continue to branding', 'Continue to text overlay',
  'Continue to review',
];
const AVATAR_MAX_BYTES = 25 * 1024 * 1024;
const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

type QuietOverlay = {
  template: 'just' | 'price' | 'open' | 'minimal';
  showPrice: boolean;
  showSpecs: boolean;
  showLocation: boolean;
  showBrand: boolean;
  accent: 'lime' | 'white' | 'warm';
};
const QUIET_OVERLAY_PRESETS: Record<QuietOverlay['template'], { label: string; desc: string; presetId: string }> = {
  just: { label: 'Just listed', desc: 'Kicker, price, specs, location & brand', presetId: 'preset_just_listed_price_hero' },
  price: { label: 'Price + specs', desc: 'Big price with the key facts', presetId: 'preset_square_feature_stack' },
  open: { label: 'Open house', desc: 'Open-house badge and viewing line', presetId: 'preset_open_house_bold' },
  minimal: { label: 'Minimal', desc: 'Price and location only', presetId: 'preset_modern_minimal' },
};
const QUIET_ACCENTS: Record<QuietOverlay['accent'], string> = { lime: '#d6ff4b', white: '#ffffff', warm: '#ffd3b0' };
// 16:9 and 1:1 are shorter than the portrait preset canvases: with the full
// width-relative font sizes the stacked layers need a little more vertical
// room, or the price overlaps the address/specs lines. Keyed by template
// layer index.
const QUIET_OVERLAY_LANDSCAPE_Y: Record<string, Record<number, number>> = {
  preset_just_listed_price_hero: { 0: 33.6, 1: 49, 2: 68.5, 3: 82 },
  preset_square_feature_stack: { 0: 39.5, 1: 67, 2: 79.5 },
  preset_open_house_bold: { 0: 42.5, 1: 61, 2: 72, 3: 84 },
  preset_modern_minimal: { 0: 66, 1: 81, 2: 91 },
};
// 9:16 presets use the live preview's text safe zone (16.5% top, 20% bottom)
// so the live reel preview, full editor and render payload all agree. Keyed
// by template layer index; text keeps clear gaps and stays off the branding.
const QUIET_OVERLAY_PORTRAIT_Y: Record<string, Record<number, number>> = {
  preset_just_listed_price_hero: { 0: 18.4, 1: 68.6, 2: 74.4, 3: 78.4 },
  preset_square_feature_stack: { 0: 20.1, 1: 75.4, 2: 78.4 },
  preset_open_house_bold: { 0: 21, 1: 26.7, 2: 75, 3: 78.3 },
  preset_modern_minimal: { 0: 74, 1: 78.7 },
};
// 4:5 safe zone is 22.8% top / 14% bottom; 1:1 has the same safe-zone band
// as 16:9, so it shares that map. Keyed by template layer index.
const QUIET_OVERLAY_SOCIAL_Y: Record<string, Record<number, number>> = {
  preset_just_listed_price_hero: { 0: 25.5, 1: 68.4, 2: 76.6, 3: 82.2 },
  preset_square_feature_stack: { 0: 29, 1: 79, 2: 83.2 },
  preset_open_house_bold: { 0: 29.5, 1: 38, 2: 75, 3: 81 },
  preset_modern_minimal: { 0: 73, 1: 81 },
};
const QUIET_OVERLAY_Y_BY_ASPECT: Record<AspectRatio, Record<string, Record<number, number>>> = {
  '16:9': QUIET_OVERLAY_LANDSCAPE_Y,
  '9:16': QUIET_OVERLAY_PORTRAIT_Y,
  '4:5': QUIET_OVERLAY_SOCIAL_Y,
  '1:1': QUIET_OVERLAY_LANDSCAPE_Y,
};
function quietTemplateLayers(tpl: (typeof PRESET_TEMPLATES)[number], aspect: AspectRatio): TextLayer[] {
  const ys = QUIET_OVERLAY_Y_BY_ASPECT[aspect][tpl.id];
  return ys ? tpl.layers.map((l, i) => (ys[i] != null ? { ...l, y: ys[i] } : l)) : tpl.layers;
}
const QUIET_ASPECT_COPY: Record<AspectRatio, { title: string; desc: string }> = {
  '9:16': { title: '9:16 · Portrait', desc: 'Reels, TikTok, Stories' },
  '4:5': { title: '4:5 · Social', desc: 'Instagram feed, Facebook' },
  '1:1': { title: '1:1 · Square', desc: 'Grid posts, carousels' },
  '16:9': { title: '16:9 · Landscape', desc: 'YouTube, website, email' },
};

/** Build real burn-in text layers for the Quiet Studio overlay step from a
 *  built-in preset, filtered by the on-screen toggles and tinted by accent. */
function buildQuietOverlayLayers(o: QuietOverlay, aspect: AspectRatio): TextLayer[] {
  const meta = QUIET_OVERLAY_PRESETS[o.template] || QUIET_OVERLAY_PRESETS.just;
  const tpl = PRESET_TEMPLATES.find(t => t.id === meta.presetId);
  if (!tpl) return [];
  const layers = quietTemplateLayers(tpl, aspect).filter(l => {
    const t = l.text;
    if (/\{\{\s*price\s*\}\}/i.test(t)) return o.showPrice;
    if (/\{\{\s*(beds|baths|garages)\s*\}\}/i.test(t)) return o.showSpecs;
    if (/\{\{\s*(address|suburb|city)\s*\}\}/i.test(t)) return o.showLocation;
    if (/\{\{\s*(agent_|agency_)/i.test(t)) return o.showBrand;
    return true;
  }).filter(l => !(o.template === 'minimal' && /\{\{\s*(beds|baths|garages)\s*\}\}/i.test(l.text)));
  const accent = QUIET_ACCENTS[o.accent] || QUIET_ACCENTS.lime;
  return repositionQuietLayers(layers.map(l => {
    const next: TextLayer = { ...l };
    if (/\{\{\s*price\s*\}\}/i.test(l.text)) next.color = accent;
    if (!/\{\{/.test(l.text) && l.background?.enabled) next.background = { ...l.background, color: accent };
    return next;
  }), tpl.aspectRatio, aspect);
}

/** Repair Quick Studio layers saved before the aspect-ratio fix: old drafts
 *  hold the shrunken font/padding values (e.g. 12px/30px on 16:9). Only touch
 *  layers whose ids and sizes still match a preset's old scaled output, so
 *  custom editor changes are kept. */
function repairLegacyQuietOverlaySizes(layers: TextLayer[], aspect: AspectRatio): TextLayer[] | null {
  if (!layers.length) return null;
  const dst = ASPECT_RATIOS[aspect] || ASPECT_RATIOS['9:16'];
  for (const meta of Object.values(QUIET_OVERLAY_PRESETS)) {
    const tpl = PRESET_TEMPLATES.find(t => t.id === meta.presetId);
    if (!tpl) continue;
    const src = ASPECT_RATIOS[tpl.aspectRatio] || ASPECT_RATIOS['9:16'];
    const srcShape = src.height / src.width;
    const dstShape = dst.height / dst.width;
    const ratio = dstShape < srcShape ? Math.max(0.25, Math.min(1, dstShape / srcShape)) : 1;
    if (ratio >= 0.99) continue;
    const fixedLayers = quietTemplateLayers(tpl, aspect);
    if (!layers.every(l => fixedLayers.some(t => t.id === l.id))) continue;
    const looksShrunk = layers.every(l => {
      const t = fixedLayers.find(x => x.id === l.id);
      if (!t) return false;
      const expected = Math.round(Math.max(12, Math.min(200, t.fontSize * ratio)));
      return Math.abs(l.fontSize - expected) <= 1;
    });
    if (!looksShrunk) continue;
    return layers.map(l => {
      const t = fixedLayers.find(x => x.id === l.id)!;
      return {
        ...l,
        x: t.x,
        y: t.y,
        fontSize: t.fontSize,
        letterSpacing: t.letterSpacing,
        background: {
          ...l.background,
          paddingX: t.background.paddingX,
          paddingY: t.background.paddingY,
          radius: t.background.radius,
          borderWidth: t.background.borderWidth,
        },
        shadow: { ...l.shadow, blur: t.shadow.blur, offsetX: t.shadow.offsetX, offsetY: t.shadow.offsetY },
        outline: { ...l.outline, width: t.outline.width },
      };
    });
  }
  return null;
}

interface VideoTabSharedProps {
  fields?: Record<string, string>;
  setFields?: Setter<Record<string, string>>;
  selectedFeatures?: string[];
  setSelectedFeatures?: Setter<string[]>;
  orientation?: string;
  setOrientation?: (v: string) => void;
  aspectRatio?: AspectRatio;
  onAspectChange?: (a: AspectRatio) => void;
  textLayers?: TextLayer[];
  setTextLayers?: Setter<TextLayer[]>;
  fonts?: UserFont[];
  onFontsRefresh?: () => Promise<void> | void;
  brandKit?: BrandKit;
  currency?: CurrencyCode;
}

export function VideoTab({ sharedScript, onScriptChange, langCheck, initialImages = [], profileImage, onProfileImageChange, language, onLanguageChange, noNarration, onNoNarrationChange, fields: fieldsProp, setFields: setFieldsProp, selectedFeatures: selectedFeaturesProp, setSelectedFeatures: setSelectedFeaturesProp, orientation: orientationProp, setOrientation: setOrientationProp, aspectRatio: aspectRatioProp, onAspectChange, textLayers: textLayersProp, setTextLayers: setTextLayersProp, fonts = [], onFontsRefresh, brandKit = DEFAULT_BRAND_KIT, currency = 'ZAR' }: { sharedScript: string; onScriptChange: (s: string) => void; langCheck: VoiceoverLanguageCheck; initialImages?: string[]; profileImage: string | null; onProfileImageChange: (img: string | null) => void; language: string; onLanguageChange: (l: string) => void; noNarration: boolean; onNoNarrationChange: (v: boolean) => void } & VideoTabSharedProps) {
  const { user, refundCredits, refresh } = useCredit();
  const toast = useToast();
  const confirm = useConfirm();
  const uploadWait = useUploadWait();
  const uploadQueue = useUploadQueue('video');
  const [tier, setTier] = useState('SOCIAL');
  // Signup grants 5 ⚡ — exactly one Essential 30s reel. SOCIAL costs 34
  // for the same length, so a new account used to land here on a disabled
  // "Generate Video (34 ⚡)" button. Until the agent picks a tier
  // themselves, start on whatever their balance can actually render.
  const tierTouchedRef = useRef(false);
  useEffect(() => {
    if (!user || tierTouchedRef.current) return;
    const social30 = VIDEO_TIERS.find(t => t.id === 'SOCIAL')?.configurations[0]?.credits ?? 34;
    if ((user.credits ?? 0) < social30) setTier('ESSENTIAL');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.credits]);
  const [configIndex, setConfigIndex] = useState(0);
  const [localOrientation, setLocalOrientation] = useState('LANDSCAPE');
  const orientation = orientationProp ?? localOrientation;
  const setOrientation = setOrientationProp ?? setLocalOrientation;
  const [localAspect, setLocalAspect] = useState<AspectRatio>('16:9');
  const aspectRatio: AspectRatio = aspectRatioProp ?? localAspect;
  const chooseAspect = (a: AspectRatio) => {
    setOrientation(a === '16:9' ? 'LANDSCAPE' : 'PORTRAIT');
    const rebuildDefaults = () => {
      if (a === aspectRatio || !textLayers.length) return false;
      // Untouched Quick Studio default layers pick up the new aspect's safe-zone
      // Y map; edited layers keep the normal resize/reposition behaviour.
      const defaults = buildQuietOverlayLayers(qOverlay, aspectRatio);
      const untouched = defaults.length === textLayers.length &&
        defaults.every((l, i) => JSON.stringify(l) === JSON.stringify(textLayers[i]));
      if (untouched) setTextLayers(buildQuietOverlayLayers(qOverlay, a));
      return untouched;
    };
    if (onAspectChange) {
      onAspectChange(a);
      rebuildDefaults();
      return;
    }
    setLocalAspect(a);
    if (!rebuildDefaults() && textLayers.length) setTextLayers(repositionQuietLayers(textLayers, aspectRatio, a));
  };
  // Narrator voices are grouped per language — keep the pick valid when the
  // language changes, and repair a stale draft's legacy pair (unknown language
  // or an old en-US + South African English voice).
  const activeLanguage = normalizeLanguageId(language);
  const languageVoices = voicesForLanguage(activeLanguage);
  const [voice, setVoice] = useState(() => resolveNarratorSelection(language, 'aletta').voice);
  useEffect(() => {
    const next = resolveNarratorSelection(language, voice);
    if (next.language !== language) onLanguageChange(next.language);
    if (next.voice !== voice) setVoice(next.voice);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language, voice]);
  const changeLanguage = (lang: string) => {
    const nextLang = normalizeLanguageId(lang);
    onLanguageChange(nextLang);
    setVoice(resolveNarratorSelection(nextLang, null).voice);
  };
  // Short sample of the selected narrator voice, spoken in the selected language
  const voicePreview = useVoicePreview(`${activeLanguage}:${voice}`);
  // Agents can keep the script (AI Write + the avatar tab both need it) but
  // render THIS reel silent — the worker skips synthesis entirely when
  // voiceover_text is empty, so no TTS cost and no freeze-extension. The
  // state itself lives in the page (it gates the shared language check —
  // pressing "No narration" cancels an in-flight "Checking the script
  // language…" and re-arms it when narration comes back on), so this
  // forwards the toggle.
  const setNoNarration = onNoNarrationChange;
  // Script lives in page state so the AI Avatar Video step speaks the same text
  const script = sharedScript;
  const setScript = onScriptChange;
  // Structured listing facts (Step 1) — persisted and auto-folded into the
  // AI Write grounding so the voiceover speaks the real price/beds/features
  // without the agent retyping them. (The free-text Property Description
  // slot was removed — the Listing details form IS the description source.)
  const [localFields, setLocalFields] = useStudioDraft<Record<string, string>>(studioDraftKey(user?.id, 'video:listing-details'), {
    address: '', suburb: '', city: '', price: '', currency: 'ZAR', propertyType: 'House', province: DEFAULT_COUNTRY, bedrooms: '', bathrooms: '', garages: '', erf: '', floor: '', areaUnit: 'm²', extraFeatures: '',
  });
  const fields = fieldsProp ?? localFields;
  const setFields = setFieldsProp ?? setLocalFields;
  const setField = (k: string) => (e: any) => setFields(f => ({ ...f, [k]: e.target.value }));
  const areaUnit: AreaUnit = 'm²';
  const listingCurrency = 'ZAR';
  const listingCountry = DEFAULT_COUNTRY;
  // Lock older drafts to ZAR, square metres and South Africa.
  useEffect(() => {
    if (fields.currency === 'ZAR' && fields.province === DEFAULT_COUNTRY && fields.areaUnit === 'm²') return;
    setFields(f => {
      const wasSqFt = normalizeAreaUnit(f.areaUnit) === 'sq ft';
      return {
        ...f,
        currency: 'ZAR',
        province: DEFAULT_COUNTRY,
        areaUnit: 'm²',
        erf: wasSqFt ? convertArea(f.erf, 'sq ft', 'm²') : f.erf,
        floor: wasSqFt ? convertArea(f.floor, 'sq ft', 'm²') : f.floor,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fields.currency, fields.province, fields.areaUnit]);
  const [localSelectedFeatures, setLocalSelectedFeatures] = useStudioDraft<string[]>(studioDraftKey(user?.id, 'video:listing-features'), []);
  const selectedFeatures = selectedFeaturesProp ?? localSelectedFeatures;
  const setSelectedFeatures = setSelectedFeaturesProp ?? setLocalSelectedFeatures;
  const [localTextLayers, setLocalTextLayers] = useStudioDraft<TextLayer[]>(studioDraftKey(user?.id, 'video:text-layers'), []);
  const textLayers = textLayersProp ?? localTextLayers;
  const setTextLayers = setTextLayersProp ?? setLocalTextLayers;
  const toggleFeature = (f: string) =>
    setSelectedFeatures(prev => (prev.includes(f) ? prev.filter(x => x !== f) : [...prev, f]));
  const [branding, setBranding] = useState(true);
  // The default Agent Branding profile drives the initial toggle state
  useEffect(() => {
    const def = user?.agentProfiles?.find(p => p.isDefault);
    if (def && typeof def.includeBranding === 'boolean') setBranding(def.includeBranding);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.agentProfiles]);
  const defaultBrandProfile = user?.agentProfiles?.find(p => p.isDefault) || user?.agentProfiles?.[0];
  // One photo chain for Step 6 preview and the avatar render: local pick,
  // else default agent profile photo, else account avatar.
  const qAvatarPhoto = profileImage || defaultBrandProfile?.photoUrl || user?.avatarUrl || null;
  const textVariables = listingFieldsToVariables(fields, {
    user,
    agentProfile: defaultBrandProfile,
    website: typeof window !== 'undefined' ? window.location.hostname : '',
    currency,
  });
  const [aiTalkingProfile, setAiTalkingProfile] = useState(false);
  // The avatar step renders no video of its own: the clip is produced inside
  // Review & render (Step 10) — FIRST — then burned into the top-left corner
  // by the worker, whose narration also replaces the reel's voiceover.
  const flashHead = useFlashHead();
  // Finished avatar clip for this wizard session. Reused on retry so the
  // 8-credit add-on is charged once, and invalidated the moment any input
  // it was rendered from (script / voice / language / photo) changes.
  const [avatarVideoUrl, setAvatarVideoUrl] = useState<string | null>(null);
  const [renderPhase, setRenderPhase] = useState<'avatar' | 'video'>('video');
  useEffect(() => { setAvatarVideoUrl(null); }, [script, voice, activeLanguage, profileImage]);
  const [selectedMusic, setSelectedMusic] = useState<string | null>(null);
  const [musicTracks, setMusicTracks] = useState<Array<{ id: string; name: string; genre: string; url: string }>>([]);
  const [generating, setGenerating] = useState(false);
  const [generatingScript, setGeneratingScript] = useState(false);
  // AI Write failures used to surface ONLY as a 5-second toast in the
  // corner while the agent watched the button — a missed toast reads as
  // "it spun and nothing happened". This error stays inline under the
  // button (with the real reason) until the next attempt.
  const [scriptError, setScriptError] = useState<string | null>(null);
  const [uploadedImages, setUploadedImages] = useStudioDraft<string[]>(studioDraftKey(user?.id, 'video:images'), []);
  // Reload the Studio after an hour and every draft photo's 1h presign has
  // died — the grid shows a few broken tiles and users read that as "it
  // doesn't upload more than 2 photos". Heal: re-sign dead slots (session-
  // gated, per-user prefix), persist the raw bucket form, render the fresh
  // signature. See lib/repairDraftPhotos.ts.
  const draftKey = studioDraftKey(user?.id, 'video:images');
  // photoMeta is keyed by photo URL, so a healed (re-signed) slot has to
  // carry its tags along — without the remap every photo read as "untagged"
  // after a presign repair even though the user had already tagged it.
  // (setPhotoMeta is declared further down; the callback only runs from an
  // effect after the first render, so the binding is live by then.)
  const videoPhotoRepair = useRepairDraftPhotos(draftKey, uploadedImages, setUploadedImages, (healed) => {
    setPhotoMeta(prev => {
      const next = { ...prev };
      let moved = false;
      for (const [oldUrl, newUrl] of Object.entries(healed)) {
        if (next[oldUrl]) {
          next[newUrl] = next[oldUrl];
          delete next[oldUrl];
          moved = true;
        }
      }
      return moved ? next : prev;
    });
  });
  const userFacingPhoto = (src: string) => videoPhotoRepair.display[src] || src;
  // Step 6 picks are uploaded to S3 immediately, so the draft stores a signed
  // edge URL (not a base64 data URL). Re-sign an expired URL when a saved draft
  // is reopened, the same way the property-photo grid heals its own slots.
  useRepairDraftPhotos(
    studioDraftKey(user?.id, 'studio:profile-image'),
    profileImage && !profileImage.startsWith('data:') ? [profileImage] : [],
    (urls) => onProfileImageChange(urls[0] ?? null)
  );
  const videoOrder = useReorderable(setUploadedImages);
  // Prefilled photos (listing / project / description hand-off). Runs after
  // mount too, because the Studio consumes the queue in its own effect.
  useEffect(() => {
    if (initialImages.length) setUploadedImages(initialImages.slice(0, 12));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialImages]);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [photoDrag, setPhotoDrag] = useState(false);
  const photosInputRef = useRef<HTMLInputElement>(null);
  const [lastRenderUrl, setLastRenderUrl] = useState<string | null>(null);
  const [renderStatus, setRenderStatus] = useState('');
  // Cancel an in-flight render: a ref (not state) so the 5s poll loop sees the
  // flag on its very next tick; the worker aborts at its next checkpoint and
  // the catch path below refunds the credits.
  const cancelRequestedRef = useRef(false);
  const recordIdRef = useRef<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  // Elapsed-vs-typical progress for the reel render (typical scales with clip count)
  const reelProgress = useRenderProgress(typicalVideoSeconds(uploadedImages.length || 1));
  // ── PER-CLIP REVIEW (Option 2, 2026-10-23) ──────────────────────────────
  // Set when generation finishes but assembly has NOT run: the worker parked
  // the job at `clips_ready` with every clip playable. The panel re-rolls bad
  // clips (paid per clip) and only then stitches. `projectId` is captured
  // from generateReel's local — that closure is gone once it returns.
  const [clipReview, setClipReview] = useState<{ recordId: string; clips: RenderClip[]; projectId?: string } | null>(null);
  const [rerollingIndex, setRerollingIndex] = useState<number | null>(null);
  const [assemblingReview, setAssemblingReview] = useState(false);

  // The tier catalog is the shared one (lib/videoTiers) — the same table the
  // server prices renders from, so the UI's credits/images/durations can
  // never drift from the charge. The render body sends the tier id + duration;
  // the worker looks up images/resolution/engine itself.
  const tierConfig = VIDEO_TIERS.find(t => t.id === tier) ?? VIDEO_TIERS[1];
  // Clamp: ESSENTIAL has two lengths, the AI tiers three. Switching from a
  // 90s Social config to Essential used to leave configIndex=2, so
  // selectedConfig was undefined for one render and the whole wizard threw.
  const activeConfigIndex = Math.min(configIndex, tierConfig.configurations.length - 1);
  const selectedConfig = tierConfig.configurations[activeConfigIndex];

  // Calculate target word count based on selected duration
  const calculateTargetWords = (durationSeconds: number) => {
    const wordsPerSecond = 2.4; // Average speaking rate
    return Math.round(durationSeconds * wordsPerSecond);
  };

  const targetWords = calculateTargetWords(selectedConfig.duration);
  // AI Write price for THIS duration — server-priced at the mint by the
  // same call (lib/renderPricing), so the badge can't drift from the charge.
  const scriptPrice = scriptCreditsForDuration(selectedConfig.duration);

  // Narration runs at the same 2.4 words/sec the target uses; when the voiced
  // script outlasts the render, the worker freezes the final frame to fit it.
  // Flag overruns ≥20% of the tier duration before the agent spends credits.
  const estimatedNarrationSec = Math.round(wordCount(script) / 2.4);
  // Live word budget for the input box (same count as the header label).
  const scriptWords = wordCount(script);
  const freezeOverrunSec = estimatedNarrationSec - selectedConfig.duration;
  const narrationTooLong = freezeOverrunSec >= Math.round(selectedConfig.duration * 0.2);

  // AI Write records the duration it was written FOR. Switching configs (30s
  // → 60s …) with a script not written for the new length used to silently
  // render with the WRONG-length narration (frozen tail or a script that
  // stops half way) — the popup asks for an explicit AI Write re-run.
  const scriptWrittenForSec = useRef<number | null>(null);
  const [durationMismatchSeen, setDurationMismatchSeen] = useState(false);
  useEffect(() => {
    if (
      script.trim() &&
      scriptWrittenForSec.current !== null &&
      scriptWrittenForSec.current !== selectedConfig.duration &&
      !durationMismatchSeen
    ) {
      setDurationMismatchSeen(true);
      toast.info(
        `Your script was written for a ${scriptWrittenForSec.current}s video but you selected ${selectedConfig.duration}s. Press AI Write again so the narration fills the new length (or accept the frozen extra seconds), then Generate.`,
        'Duration changed — re-write the script',
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedConfig.duration]);

  // Where the script content should come from: the Listing details below
  // (auto-folded), a description handed over from the Description tab, or —
  // with neither — the uploaded photos via vision. Photos ALWAYS ride along
  // when present: what Grok sees in them refines the narration (finishes,
  // light, garden, views).
  const sharedDescription = sharedScript.trim();
  // Structured Step-1 facts as one compact block. Only non-empty fields are
  // included, so an untouched form adds nothing to the grounding. Price is
  // intentionally excluded — the video wizard no longer collects it.
  const listingSummary = (() => {
    const facts: string[] = [];
    if ((fields.address || '').trim()) facts.push(`Address: ${fields.address.trim()}`);
    if ((fields.suburb || '').trim()) facts.push(`Suburb: ${fields.suburb.trim()}`);
    if ((fields.city || '').trim()) facts.push(`City: ${fields.city.trim()}`);
    if ((fields.price || '').trim()) facts.push(`Price: ${formatMoneyWithCode(fields.price, listingCurrency)}`);
    if ((fields.propertyType || '').trim()) facts.push(`Property type: ${fields.propertyType}`);
    facts.push(`Country: ${listingCountry}`);
    if ((fields.bedrooms || '').trim()) facts.push(`Bedrooms: ${fields.bedrooms}`);
    if ((fields.bathrooms || '').trim()) facts.push(`Bathrooms: ${fields.bathrooms}`);
    if ((fields.garages || '').trim()) facts.push(`Garages: ${fields.garages}`);
    if ((fields.erf || '').trim()) facts.push(`Erf size: ${formatArea(fields.erf, areaUnit)}`);
    if ((fields.floor || '').trim()) facts.push(`Floor size: ${formatArea(fields.floor, areaUnit)}`);
    if (selectedFeatures.length) facts.push(`Key features: ${selectedFeatures.join(', ')}`);
    if ((fields.extraFeatures || '').trim()) facts.push(`Extra features: ${fields.extraFeatures.trim()}`);
    return facts.join(' · ');
  })();
  const hasDescription = !!(sharedDescription || listingSummary);
  const primarySource: 'description' | 'photo_list' = hasDescription ? 'description' : 'photo_list';

  // Photo upload: presigned browser → S3, keeps the public URLs the render
  // worker rotates its A/B/C prompts against (fully server-side).
  // Backlog drain — see DescriptionTab. Photos uploaded while this panel
  // (or the whole route) was unmounted are collected here on return.
  useEffect(() => {
    const urls = drainBacklog('video');
    if (urls.length) setUploadedImages(prev => [...prev, ...urls].slice(0, selectedConfig.images));
  }, [uploadQueue, setUploadedImages, selectedConfig.images]);

  const handlePhotos = (list: FileList | null) => {
    if (!list || !list.length) return;
    const room = selectedConfig.images - uploadedImages.length - uploadQueue.pending;
    if (room <= 0) {
      toast.error(`This configuration takes ${selectedConfig.images} images — remove one first`, 'Photo limit reached');
      return;
    }
    // Type/size validation and the presign → PUT → verify round-trip move
    // into the background queue: a 429 parks the queue instead of this
    // handler, and each photo streams into the grid the moment S3 has it.
    setUploadingPhotos(true);
    enqueueImagesForAI(list, user?.id, room, {
      scope: 'video',
    }).finally(() => {
      setUploadingPhotos(false);
      if (photosInputRef.current) photosInputRef.current.value = '';
    });
  };

  // Reset config index when tier changes
  useEffect(() => {
    setConfigIndex(0);
  }, [tier]);
  /**
   * Background-music URLs are signed S3 links that expire after an hour, and
   * the picker used to read them once when the wizard mounted. In a Studio
   * session left open longer than that, the <audio> preview silently played
   * nothing and the same dead URL went to the renderer. Re-sign on the music
   * step, on player error, and immediately before submitting.
   */
  const signedUrlPath = (u: string): string => {
    try {
      return new URL(u, window.location.origin).pathname;
    } catch {
      return u;
    }
  };


  const loadMusicTracks = async () => {
    try {
      const res = await fetch('/api/music');
      const data = await res.json();
      const tracks: Array<{ id: string; name: string; genre: string; url: string }> = data.tracks || [];
      setMusicTracks(tracks);
      // Point the current selection back at the freshly signed URL for the
      // same track — the path is stable, only the signature changes.
      setSelectedMusic((current) => {
        if (!current) return current;
        const path = signedUrlPath(current);
        const fresh = tracks.find((t) => signedUrlPath(t.url) === path);
        return fresh ? fresh.url : current;
      });
    } catch {
      setMusicTracks([]);
    }
  };

  useEffect(() => {
    void loadMusicTracks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Freshest signature for the selected track, resolved at submit time. */
  const freshMusicUrl = async (): Promise<string | null> => {
    if (!selectedMusic) return null;
    try {
      const res = await fetch('/api/music');
      const data = await res.json();
      const path = signedUrlPath(selectedMusic);
      const match = (data.tracks || []).find((t: any) => signedUrlPath(t.url) === path);
      return match?.url || selectedMusic;
    } catch {
      return selectedMusic;
    }
  };

  // Real AI script generation via fal-ai/any-llm, sized to the selected duration.
  // Source priority: (1) a Property Description the agent already wrote or
  // generated (shared with this tab), (2) Grok VISION over the uploaded
  // photos. The old call sent NEITHER — the script was invented with zero
  // grounding in the listing, so agents retyped it every time.
  //
  // Paid action: AI Writer costs 1 ⚡ (script scope — priced server-side
  // by lib/renderPricing via job_token), confirmed by a popup BEFORE it runs,
  // and auto-refunded when generation fails. The returned script is trimmed
  // to the target word count for the selected duration so the narration can
  // never outlast the video (frozen-tail fix).
  const generateScript = async () => {
    if (!user) { toast.error('Sign in to use AI Write'); return; }
    if ((user.credits ?? 0) < scriptPrice) {
      toast.error(`Not enough credits — AI Write for a ${selectedConfig.duration}s script costs ${creditText(scriptPrice)}. Top up on the Credits page.`, 'Insufficient credits');
      return;
    }
    const descriptionPart = sharedDescription;
    // The structured Step-1 Listing details ride along with whatever
    // description exists (or stand alone as the grounding when only the
    // form is filled — the normal case since the free-text slot is gone).
    const source = [descriptionPart, listingSummary].filter(Boolean).join('\n\n');
    if (primarySource === 'photo_list') {
      toast.info(
        'No listing details yet — the script will be written from your uploaded photos instead.',
        'Writing from photos'
      );
    }
    setGeneratingScript(true);
    setScriptError(null);
    try {
      // The charge: the mint prices the script server-side (1 ⚡),
      // deducts it, and returns a token the worker refuses to generate
      // without — so a modified client can't get free scripts.
      const authHeaders = await jobHeaders('script', {
        metadata: { kind: 'VIDEO_SCRIPT', duration: selectedConfig.duration },
      });
      void refresh(); // the balance display — the charge landed server-side
      const text = await PropReelAPI.generateText('video_script', {
        tier,
        duration_seconds: selectedConfig.duration,
        target_words: targetWords,
        language: activeLanguage,
        language_label: SA_LANGUAGES.find(l => l.id === activeLanguage)?.label ?? 'English',
        currency: currencyPrompt(listingCurrency),
        currency_code: listingCurrency,
        // Grounding: the Property Description (this tab's slot first, then
        // the Description tab's shared copy) when one exists, plus a
        // photos-are-alongside signal; vision images also ride along so the
        // model can see what it is narrating. With NO description at all,
        // the photos are the only source and the model must describe them.
        ...(source
          ? { property_description: source, photos_supplement: uploadedImages.length > 0 }
          : { describe_photos: true }),
      }, uploadedImages, authHeaders);
      // Enforce the target word count for the selected duration — always
      // slightly LESS than the video length is fine, never more. LLMs drift
      // past the requested count (~30s scripts landing at 100+ words made
      // the 30s video run 38s on a frozen last frame).
      // TRIM ON SENTENCE BOUNDARIES: the old mid-word slice cut the last
      // sentence in half ("this is the perfect") — narration then ended
      // mid-thought. Split on terminal punctuation and keep only whole
      // sentences that fit; facts are dropped, never a half-thought.
      const raw = text.replace(/\s+/g, ' ').trim();
      const sentences = raw.match(/[^.!?…]+[.!?…]+["'”’)]*\s*|[^.!?…]+$/g) || [raw];
      let count = 0, keptCount = 0;
      const kept: string[] = [];
      for (const s of sentences) {
        const n = s.trim().split(/\s+/).filter(Boolean).length;
        if (count + n > targetWords && keptCount >= 1) break;
        if (count + n > targetWords) break; // degenerate: first sentence already over
        kept.push(s.trim()); count += n; keptCount++;
      }
      const trimmed = kept.length ? kept.join(' ') : raw;
      setScript(trimmed);
      scriptWrittenForSec.current = selectedConfig.duration; // regenerated for THIS length
      if (count < sentences.filter(s => s.trim()).length) {
        toast.info(`The script ran long — trimmed to complete sentences within the ${targetWords}-word target for a ${selectedConfig.duration}s read.`, 'Script sized to duration');
      }
    } catch (e: any) {
      // A failed generation refunds the script charge (server-verified once).
      await refundCredits('script').catch(() => {});
      const msg = e?.message || `Script generation failed — your ${creditText(scriptPrice)} were refunded`;
      setScriptError(msg);
      toast.error(msg);
    } finally {
      setGeneratingScript(false);
    }
  };

  // Cancel the in-flight render: flag the poll loop to stop, tell the worker
  // to abort the job (it checks before every clip / fal poll), then the catch
  // path in generateReel refunds the credits and fails the project record.
  const cancelRender = async () => {
    if (cancelRequestedRef.current) return;
    cancelRequestedRef.current = true;
    setCancelling(true);
    // Avatar phase: useFlashHead owns that job — cancel there (it posts its
    // own worker cancel and refunds the 8 ⚡).
    if (renderPhase === 'avatar') {
      flashHead.cancel();
      return;
    }
    const id = recordIdRef.current;
    if (!id) return;
    try {
      await fetch(`${RENDER_ENDPOINT}/cancel_render`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await workerHeaders()) },
        body: JSON.stringify({ record_id: id }),
      });
    } catch { /* best-effort — polling stops either way */ }
  };

  const generateReel = async () => {
    setGenerating(true);
    setRenderPhase('video');
    reelProgress.start();
    const recordId = `pr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    recordIdRef.current = recordId;
    cancelRequestedRef.current = false; // the flag belongs to THIS render only
    setCancelling(false);
    // Hoisted out of the try: the catch path fails the project record so the
    // nightly reaper (PROCESSING rows only) can never refund it a second time.
    let projectId: string | null = null;
    let wasCancelled = false;
    // Refund below only if THIS deduction actually landed — the old
    // unconditional refund minted the full tier price for users who simply
    // didn't have enough credits to render.
    let charged = false;

    try {
      // 1) Create the project record first (real data in propreel-projects).
      // Titles feed the Social Pack captions, so never cut mid-word (legacy
      // rows showed "…three-bedroo") — and keep the full script as the
      // project description so captions can quote a complete sentence.
      const scriptClean = script.replace(/\s+/g, ' ').trim();
      const videoTitle = !scriptClean ? 'Property Video'
        : scriptClean.length > 60 ? `${scriptClean.slice(0, 57).replace(/\s+\S*$/, '')}…`
        : scriptClean;
      // projectId is hoisted above the try — the catch path fails the record
      if (user) {
        try {
          const project = await PropReelAPI.createProject({
            userId: user.id,
            title: videoTitle,
            description: scriptClean || undefined,
            status: 'PROCESSING',
            videoTier: tier,
            durationSeconds: selectedConfig.duration,
            jobId: recordId,
            creditsSpent: selectedConfig.credits,
          } as any);
          projectId = project.id;
        } catch { /* non-fatal — render can still proceed */ }
      }

      // 2) AI Avatar add-on (Step 6): render the lip-sync clip FIRST — the
      //    finished clip rides into the video render below, where the worker
      //    burns it into the top-left corner and uses its narration INSTEAD
      //    of the reel's own voiceover. FlashHead mints its own job token
      //    priced per 10s of narration (the render token below still covers
      //    the tier price only), and a clip already rendered this session is
      //    reused, so a retry never pays twice.
      let avatarUrl: string | null = avatarVideoUrl;
      if (aiTalkingProfile && !avatarUrl) {
        // Same pricing the server will apply — computed from THIS script.
        const avatarAddonCredits = flashheadCreditsForText(script);
        if (avatarAddonCredits == null) {
          throw new Error(`The voiceover script is too long for the AI Avatar — narration is capped at ${FLASHHEAD_MAX_SECONDS}s (~${Math.floor(FLASHHEAD_MAX_SECONDS * NARRATION_WORDS_PER_SEC)} words). Shorten it on Step 5, or switch the AI Avatar off on Step 6.`);
        }
        if ((user?.credits ?? 0) < avatarAddonCredits) {
          throw new Error(`Not enough credits — the AI Avatar add-on costs ${creditText(avatarAddonCredits)} for this script (~${Math.round(narrationSecondsForText(script))}s of narration). Top up, or switch the AI Avatar off on Step 6.`);
        }
        setRenderPhase('avatar');
        const avatarOpts: Parameters<typeof flashHead.generate>[0] = {
          voiceoverText: script,
          voice,
          language: activeLanguage,
        };
        // The photo is uploaded when it is picked (and old data-URL drafts are
        // uploaded on Studio mount), so the render only ever passes a hosted
        // URL to useFlashHead. Never decode a base64 data URL here.
        if (qAvatarUploading) {
          throw new Error('Your avatar photo is still uploading — wait a moment and press Generate again');
        }
        if (qAvatarError) {
          throw new Error(`${qAvatarError.message} You can also switch the AI Avatar off on Step 6.`);
        }
        if (qAvatarPhoto?.startsWith('data:')) {
          throw new Error('Your avatar photo is not uploaded yet — wait a moment and press Generate again');
        }
        if (qAvatarPhoto) {
          avatarOpts.imageUrl = qAvatarPhoto;
        } else {
          throw new Error('Choose your avatar picture on Step 6 (or switch the AI Avatar off)');
        }
        const avatarRes = await flashHead.generate(avatarOpts);
        if (!avatarRes) {
          // useFlashHead refunded its actual charge already (or the agent
          // cancelled mid-avatar) — surface the right verdict here.
          if (cancelRequestedRef.current) {
            wasCancelled = true;
            throw new Error('Render cancelled');
          }
          throw new Error('AI Avatar render failed — its credits were refunded. Check the photo on Step 6 and the script on Step 5, then try again.');
        }
        avatarUrl = avatarRes.videoUrl;
        setAvatarVideoUrl(avatarUrl);
      }
      if (cancelRequestedRef.current) {
        wasCancelled = true;
        throw new Error('Render cancelled');
      }
      setRenderPhase('video');

      // 3) Pay for the job at mint time: ?action=job_token charges the credits
      //    server-side at the price in lib/renderPricing and returns a
      //    single-use token the worker will not render without (and will not
      //    accept twice). Same charge, same ledger reasons as the old
      //    client-side deduct — but the browser no longer decides the price
      //    or whether to pay at all. Minted AFTER the avatar step so a slow
      //    avatar render can never outlive the token's acceptance window.
      const usePool = (user?.agencyPoolCredits ?? 0) > 0;
      const jobToken = await jobHeaders('render', {
        tier,
        configIndex,
        voiceoverText: avatarUrl || noNarration ? '' : script,
        metadata: { tier, duration: selectedConfig.duration, recordId },
        pool: usePool ? 'agency' : 'personal',
      });
      charged = true;
      void refresh(); // the balance display — the charge landed server-side

      // Branding + avatar artwork for the worker's burn-in. The DEFAULT
      // profile's photo/logo/contact ride along only when Agent Profile
      // Branding is on; with the AI Avatar add-on on, its finished clip
      // (rendered in step 2 above) rides along as avatar_video_url — the
      // worker composites it top-left and uses its narration INSTEAD of the
      // reel's TTS. The static corner photo is skipped there (the avatar
      // owns that corner); with branding off, only avatar params travel.
      const brandProfile = defaultBrandProfile;
      const contactLine = brandProfile
        ? [brandProfile.fullName, brandProfile.phone, brandProfile.email]
            .filter(Boolean).join(' · ')
        : '';
      const hostedPhoto = brandProfile?.photoUrl && !brandProfile.photoUrl.startsWith('data:') ? brandProfile.photoUrl : undefined;
      const brandingPayload = (branding || aiTalkingProfile) ? {
        ...(branding ? {
          photo_url: hostedPhoto,
          logo_url: brandProfile?.logoUrl || undefined,
          contact_line: contactLine || undefined,
        } : {}),
        use_avatar: !!aiTalkingProfile,
        use_avatar_url: aiTalkingProfile && profileImage && !profileImage.startsWith('data:') ? profileImage : undefined,
        avatar_video_url: avatarUrl || undefined,
      } : undefined;

      // Text overlay layers — variables resolved against the current listing;
      // uploaded fonts carry their signed URL, curated fonts use our self-hosted
      // TTF/OTF so the browser preview and Pillow burn-in use the same file.
      const renderTextLayers = buildRenderTextLayers(textLayers, textVariables, {
        duration: selectedConfig.duration,
        clipCount: uploadedImages.length || selectedConfig.images,
        currency,
        resolveFontUrl: layer => {
          if (layer.fontId.startsWith('uploaded:')) {
            const f = fonts.find(x => x.id === layer.fontId.slice('uploaded:'.length));
            return f?.fileUrl;
          }
          const builtin = getFontOption(layer.fontId);
          if (!builtin) return undefined;
          const files = builtin.files;
          const file = layer.italic && layer.fontWeight === 700
            ? (files.boldItalic || files.italic || files.bold || files.regular)
            : layer.fontWeight === 700
              ? (files.bold || files.regular)
              : layer.italic
                ? (files.italic || files.regular)
                : files.regular;
          return `${window.location.origin}${file}`;
        },
      });

      // 4) Start the async render job
      if (cancelRequestedRef.current) { wasCancelled = true; throw new Error('Render cancelled'); }
      // Bounded: a hung POST (Modal cold container, mobile drop) used to
      // leave the spinner dead-air for the whole 25-minute deadline. 45s is
      // far above the endpoint's real latency (claim + S3 write + spawn).
      const START_TIMEOUT_MS = 45_000;
      let response: Response;
      try {
        response = await fetch(`${RENDER_ENDPOINT}/render_video`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...jobToken },
          body: JSON.stringify({
            record_id: recordId,
            tier,
            config_index: configIndex,
            orientation,
            aspect_ratio: aspectRatio,
            images: uploadedImages,
            // 2026-10-21 ENGINE UNIFICATION: every AI tier renders on
            // MiniMax Hailuo-02 standard with the GENTLE Budget prompts —
            // the client's A/B verdict was that Wan's bold deck warped
            // geometry and invented rooms while the Budget reels came back
            // clean. The same buildBudgetCameraPayload the Budget tab sends
            // rides `image_prompts` (the worker's highest-precedence prompt
            // field), so the text is byte-identical across every tier. The
            // old `photo_meta` cinematic mapping is deliberately not sent.
            image_prompts: buildBudgetCameraPayload(uploadedImages, photoMeta),
            voiceover_text: avatarUrl ? '' : (noNarration ? '' : script),
            voice_id: voice,
            language: activeLanguage,
            include_agent_branding: branding,
            audio: false,
            // PER-CLIP REVIEW (Option 2): AI tiers pause at `clips_ready`
            // before assembly so the agent watches and re-rolls each clip.
            // ESSENTIAL (local FFmpeg) has no clips and ignores the flag.
            review: true,
            music_url: (await freshMusicUrl()) || undefined,
            branding: brandingPayload,
            ...(renderTextLayers.length ? { text_layers: renderTextLayers } : {}),
          }),
          signal: AbortSignal.timeout(START_TIMEOUT_MS),
        });
      } catch (e: any) {
        if (e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
          throw new Error('The render service did not respond while starting — your charge is being refunded; try again in a minute.');
        }
        throw e;
      }

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.detail || 'Failed to start video generation');
      }

      const result = await response.json();
      track('render_started', { tier, orientation });

      // 5) Poll /render_status until terminal (ESSENTIAL renders synchronously
      // and return video_url immediately). The loop itself lives in
      // lib/renderPoll — ONE state machine for every render, both tabs,
      // including the 2026-10-23 review gate (`clips_ready`).
      let finalUrl: string | null = result?.video_url || null;
      let measuredDuration: number | undefined;
      let thumbUrl: string | undefined;
      if (!finalUrl && result?.record_id) {
        const outcome = await pollRenderJob(result.record_id, {
          endpoint: RENDER_ENDPOINT,
          isCancelled: () => cancelRequestedRef.current,
          onStatus: setRenderStatus,
        });
        if (outcome.kind === 'cancelled') { wasCancelled = true; throw new Error('Render cancelled'); }
        if (outcome.kind === 'review') {
          // PER-CLIP REVIEW GATE (Option 2): every clip exists, the reel is
          // NOT assembled. Park the wizard on Step 10 with the review panel —
          // the render charge stands (generation really happened), so return
          // BEFORE the catch path: no refund, no FAILED row.
          setClipReview({ recordId: result.record_id, clips: outcome.clips, projectId: projectId ?? undefined });
          track('render_review_entered', { tier });
          setGenerating(false);
          reelProgress.stop();
          setCancelling(false);
          toast.info('Every clip is ready — watch them below, re-roll any that look wrong, then create the final video.', 'Review your clips');
          return;
        }
        finalUrl = outcome.url;
        measuredDuration = outcome.duration;
        thumbUrl = outcome.thumb;
      }
      if (wasCancelled) throw new Error('Render cancelled');
      if (!finalUrl) {
        // Never report success without a video — refund instead.
        throw new Error('The render did not finish within 25 minutes — your credits were refunded. Please try again from the Studio.');
      }
      setLastRenderUrl(finalUrl);

      // 6) Finalize the project record
      if (user && projectId && finalUrl) {
        PropReelAPI.updateProject(user.id, projectId, {
          status: 'READY',
          videoUrl: finalUrl,
          ...(measuredDuration ? { durationSeconds: measuredDuration } : {}),
          ...(thumbUrl ? { thumbnailUrl: thumbUrl } : {}),
        }).catch(() => {});
      }

      setGenerating(false);
      reelProgress.stop();
      setCancelling(false);
      playRenderComplete();
      toast.success('Video rendered successfully!', 'Render Complete');
    } catch (error: any) {
      console.error('Error generating video:', error);
      // Fail the record FIRST: the nightly reaper only refunds PROCESSING
      // rows, so once this lands the refund below is the only one that runs.
      if (user && projectId) {
        PropReelAPI.updateProject(user.id, projectId, { status: 'FAILED' }).catch(() => {});
      }
      // Refund only what was actually taken — a deduction that failed (not
      // enough credits) must not add credits to the balance. The SERVER
      // prices the reversal from the real ledger row (self-refund guard).
      if (charged) {
        try {
          await refundCredits('render');
        } catch { /* best-effort */ }
      }
      setGenerating(false);
      reelProgress.stop();
      setCancelling(false);
      if (wasCancelled) {
        toast.info('Render cancelled — your credits were refunded.', 'Render Cancelled');
      } else {
        toast.error(error.message || 'Failed to generate video — credits refunded', 'Error');
      }
    }
  };

  // ── PER-CLIP REVIEW actions (Option 2) ────────────────────────────────
  // Re-roll price for THIS tier/config — the clip's share of the tier price
  // (server-priced by lib/renderPricing; the same number the mint charges).
  const rerollCredits = rerenderClipCredits(tier, configIndex);

  /** The reel exists: player, READY project row, fanfare. `pid` is the
   *  project row the review captured — generateReel's local is long gone. */
  const finalizeRender = (o: { url: string; duration?: number; thumb?: string }, pid?: string | null) => {
    setLastRenderUrl(o.url);
    if (user && pid && o.url) {
      PropReelAPI.updateProject(user.id, pid, {
        status: 'READY',
        videoUrl: o.url,
        ...(o.duration ? { durationSeconds: o.duration } : {}),
        ...(o.thumb ? { thumbnailUrl: o.thumb } : {}),
      }).catch(() => {});
    }
    setGenerating(false);
    reelProgress.stop();
    setCancelling(false);
    playRenderComplete();
    toast.success('Video rendered successfully!', 'Render Complete');
  };

  /**
   * One verdict path for "the job left the review without us": finalize on
   * `completed`; on cancel/failure fail the row + refund the render charge
   * (server-idempotent — a deduction is never reversed twice); report
   * 'reviewing' when the job is still parked at `clips_ready` so callers
   * keep the panel open instead of failing a live review.
   */
  const handleReviewEnded = async (
    recordId: string,
    pid?: string | null,
    fallbackMessage?: string
  ): Promise<'completed' | 'cancelled' | 'failed' | 'reviewing'> => {
    const st = await fetch(
      `${RENDER_ENDPOINT}/render_status?record_id=${encodeURIComponent(recordId)}`,
      { headers: await workerHeaders(), signal: AbortSignal.timeout(15_000) }
    ).then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (st?.status === 'clips_ready') return 'reviewing';
    if (st?.status === 'completed' && st.video_url) {
      setClipReview(null);
      finalizeRender({
        url: String(st.video_url),
        duration: st.duration_seconds ? Number(st.duration_seconds) : undefined,
        thumb: st.thumbnail_url ? String(st.thumbnail_url) : undefined,
      }, pid);
      return 'completed';
    }
    setClipReview(null);
    if (user && pid) PropReelAPI.updateProject(user.id, pid, { status: 'FAILED' }).catch(() => {});
    try { await refundCredits('render'); } catch { /* best-effort */ }
    setGenerating(false);
    reelProgress.stop();
    setCancelling(false);
    if (st?.status === 'cancelled') {
      toast.info('Render cancelled — your credits were refunded.', 'Render Cancelled');
      return 'cancelled';
    }
    toast.error(fallbackMessage || 'Failed to generate video — credits refunded', 'Error');
    return 'failed';
  };

  /**
   * Re-roll ONE clip: paid rerender mint → POST /rerender_clip → bounded
   * watch of the job's marker (lib/renderPoll). Every non-success verdict
   * refunds the re-roll charge, and the worker keeps the OLD clip on
   * failure — a failed re-roll can never break the review or cost twice.
   */
  const handleRerender = async (index: number, promptOverride?: string) => {
    if (!clipReview || rerollingIndex !== null || assemblingReview) return;
    const { recordId, clips, projectId: pid } = clipReview;
    const previous = clips[index]?.rerendered_at;
    setRerollingIndex(index);
    let charged = false;
    try {
      const mint = await jobHeaders('rerender', {
        tier,
        configIndex,
        metadata: { recordId, clipIndex: index },
        pool: (user?.agencyPoolCredits ?? 0) > 0 ? 'agency' : 'personal',
      });
      charged = true;
      const res = await fetch(`${RENDER_ENDPOINT}/rerender_clip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...mint },
        body: JSON.stringify({ record_id: recordId, clip_index: index, ...(promptOverride ? { prompt: promptOverride } : {}) }),
        signal: AbortSignal.timeout(45_000),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'The re-roll could not start');
      }
      const verdict = await pollRerender({
        endpoint: RENDER_ENDPOINT,
        recordId,
        clipIndex: index,
        previousRerenderedAt: previous,
      });
      if (verdict.kind === 'done') {
        setClipReview(prev => (prev && prev.recordId === recordId ? { ...prev, clips: verdict.clips } : prev));
        void refresh();
        track('clip_rerolled', { tier, clip_index: index });
        toast.success(`Clip ${index + 1} came back fresh — watch it below, then create the final video when every clip looks right.`, 'Clip re-rolled');
        return;
      }
      const message = verdict.kind === 'error'
        ? verdict.message
        : `The render moved on (${verdict.status}) — the re-roll could not be applied.`;
      if (charged) { try { await refundCredits('rerender'); } catch { /* best-effort */ } }
      const state = await handleReviewEnded(recordId, pid, message);
      if (state === 'reviewing') toast.error(message, 'Re-roll not completed');
    } catch (e: any) {
      if (charged) { try { await refundCredits('rerender'); } catch { /* best-effort */ } }
      const message = e?.message || 'The re-roll could not start';
      const state = await handleReviewEnded(recordId, pid, message);
      if (state === 'reviewing') toast.error(message, 'Re-roll not completed');
    } finally {
      setRerollingIndex(null);
    }
  };

  /**
   * Finish the review: assemble the CURRENT clips (free — the original
   * render charge already paid for this exact reel) and poll to a verdict
   * through the SAME shared loop the first phase used. The existing Cancel
   * button works here too: it flips cancelRequestedRef and the loop returns
   * `cancelled` into the same refund path.
   */
  const assembleReviewedReel = async () => {
    if (!clipReview || assemblingReview || rerollingIndex !== null) return;
    const { recordId, projectId: pid } = clipReview;
    setAssemblingReview(true);
    try {
      const res = await fetch(`${RENDER_ENDPOINT}/assemble_reel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await workerHeaders()) },
        body: JSON.stringify({ record_id: recordId }),
        signal: AbortSignal.timeout(45_000),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || 'Could not start creating the final video');
      }
      track('render_assembled', { tier });
      setClipReview(null);
      setGenerating(true);
      setRenderStatus('processing');
      reelProgress.start();
      const outcome = await pollRenderJob(recordId, {
        endpoint: RENDER_ENDPOINT,
        isCancelled: () => cancelRequestedRef.current,
        onStatus: setRenderStatus,
      });
      if (outcome.kind === 'cancelled') throw new Error('Render cancelled');
      if (outcome.kind === 'review') {
        // Defensive: the resume path passes review=False so assembly can't
        // pause — but never lose a live review if the worker ever says so.
        setClipReview({ recordId, clips: outcome.clips, projectId: pid });
        setGenerating(false);
        reelProgress.stop();
        return;
      }
      finalizeRender(outcome, pid);
    } catch (e: any) {
      const message = e?.message || 'The final video could not be created — credits refunded';
      const state = await handleReviewEnded(recordId, pid, message);
      if (state === 'reviewing') toast.error(message, 'Assembly not started');
    } finally {
      setAssemblingReview(false);
    }
  };

  /** Cancel from the review panel — same contract as cancel during
   *  generation: tell the worker (best-effort), fail the row, refund the
   *  render charge. Re-roll charges stand — those fal calls really ran. */
  const cancelReviewedRender = async () => {
    if (!clipReview) return;
    const { recordId, projectId: pid } = clipReview;
    setCancelling(true);
    try {
      await fetch(`${RENDER_ENDPOINT}/cancel_render`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await workerHeaders()) },
        body: JSON.stringify({ record_id: recordId }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch { /* best-effort — the review can be abandoned either way */ }
    setClipReview(null);
    if (user && pid) PropReelAPI.updateProject(user.id, pid, { status: 'FAILED' }).catch(() => {});
    try { await refundCredits('render'); } catch { /* best-effort */ }
    setGenerating(false);
    reelProgress.stop();
    setCancelling(false);
    toast.info('Render cancelled — your credits were refunded.', 'Render Cancelled');
  };

  // Avatar add-on is priced per 10s of narration from the CURRENT script —
  // null ⇒ over the 90s cap (the Render step blocks until it is shortened).
  const avatarAddonCredits = aiTalkingProfile ? flashheadCreditsForText(script) : null;
  // Narration add-on: +1 only for a voiceover without the avatar (the same rule
  // lib/renderPricing applies server-side at the job_token mint).
  const narrationAddonCredits = !aiTalkingProfile && !noNarration && script.trim() ? NARRATION_CREDITS : 0;
  const totalCredits = selectedConfig.credits + (avatarAddonCredits ?? 0) + narrationAddonCredits;

  // Quiet Studio state — its own 10-step flow (see QUIET_STEPS).
  const [qStep, setQStep] = useState(0);
  const [qMaxVisited, setQMaxVisited] = useState(0);
  const [qAvatarUploading, setQAvatarUploading] = useState(false);
  const [qAvatarError, setQAvatarError] = useState<{ kind: 'photo' | 'upload'; message: string } | null>(null);
  const qAvatarMigrateRef = useRef<string | null>(null);
  const [qPreviewOpen, setQPreviewOpen] = useState(false);
  const [qShowEditor, setQShowEditor] = useState(false);
  const [qOverlay, setQOverlay] = useState<QuietOverlay>({ template: 'just', showPrice: true, showSpecs: true, showLocation: true, showBrand: true, accent: 'lime' });
  const [qMusicPlaying, setQMusicPlaying] = useState<string | null>(null);
  const [qMusicPreviewError, setQMusicPreviewError] = useState<string | null>(null);
  const qMusicAudioRef = useRef<HTMLAudioElement | null>(null);
  const qAvatarInputRef = useRef<HTMLInputElement>(null);
  const qOverlayInitRef = useRef(false);
  const qRailRef = useRef<HTMLElement | null>(null);
  const qLastStepRef = useRef(0);
  const qPrefilledScriptRef = useRef<string | null>(null);
  // Per-photo camera metadata (interior/exterior + camera move) — the render
  // picks the exact per-photo prompt from it, and it gates leaving the Photos
  // step. Kept as {photoUrl: {roomType, move, dayToNight}} so a removed photo's entry is
  // simply ignored (the gate only ever reads entries for current photos).
  const [photoMeta, setPhotoMeta] = useStudioDraft<Record<string, PhotoMeta>>(studioDraftKey(user?.id, 'video:photoMeta'), {});
  const setPhotoMetaFor = (url: string, patch: Partial<PhotoMeta>) =>
    setPhotoMeta(prev => {
      const prior = prev[url];
      // Explicit precedence (patch > existing > default) — an object-spread
      // version of this either tripped TS2783 or let the defaults clobber
      // the existing tags when a button patches only ONE of the fields.
      const roomType = patch.roomType ?? prior?.roomType ?? 'interior';
      const move = patch.move ?? prior?.move ?? 'in';
      // 2026-10-29: day→night drift defaults ON — the deck's historic
      // behaviour — so a draft saved before the toggle renders unchanged.
      const dayToNight = patch.dayToNight ?? prior?.dayToNight ?? true;
      return { ...prev, [url]: { roomType, move, dayToNight } };
    });
  // Photos are the first hard gate — a reel without images can't render.
  // (2026-10-15: Photos moved after Orientation — agents pick the frame
  // FIRST, so the orientation tip shapes how they shoot/upload the set.)  // 2026-10-18: SECOND gate — every uploaded photo must carry BOTH a
  //   room-type (interior/exterior) and a camera move before the agent can
  //   advance. The move list depends on the room type: EXTERIOR unlocks the
  //   extra "Zoom out" move (a pull-back reveal) that INTERIOR does not get,
  //   because retreating out of an interior space exits the room. The render
  //   maps (roomType, move) to one of the eight authoritative camera prompts.
  // Every tier shows the per-photo tags, including ESSENTIAL whose local
  // Ken Burns path ignores the room/move tags.
  // "Next" stays locked while the script-language verdict is in flight —
  // advancing during "Checking the script language…" could push a mismatch
  // straight past the banner and into a paid render. The one-click
  // translation locks it too: the rewrite arrives as one big paste that
  // re-arms the check, so nothing may advance mid-rewrite.
  const langChecking = langCheck.status === 'checking';
  const langTranslating = langCheck.translating;
  const langBusy = langChecking || langTranslating;
  // 2026-10-27: THIRD gate — an unresolved script-vs-language mismatch
  // locks "Next" until the agent picks one of the banner's two options
  // ("Translate to X" / "Keep as is"). Unlike the busy/photo gates the
  // button stays PRESSABLE while this gate is shut (dimmed + aria-disabled),
  // so pressing it can explain the block in a warning dialog instead of
  // silently doing nothing: the narrator reads the script exactly as
  // written, so a mismatched Voiceover Language + Voiceover Script produces
  // mangled narration that destroys the video.
  const langMismatch = langCheck.status === 'mismatch';
  // Quiet Studio — real-data helpers shared by its 10 screens.
  const qVoice = languageVoices.find(v => v.id === voice) || languageVoices[0];
  const qVoiceName = qVoice ? qVoice.label.split('—')[0].trim() : '';
  const qLangLabel = SA_LANGUAGES.find(l => l.id === activeLanguage)?.label ?? activeLanguage;
  const qTrack = musicTracks.find(t => t.url === selectedMusic) || null;
  const qPhotosMissingMeta = uploadedImages.filter(u => { const m = photoMeta[u]; return !m || !m.roomType || !m.move; }).length;
  const qBalance = user?.credits ?? 0;
  const qAfter = qBalance - totalCredits;
  const qPriceText = (fields.price || '').trim()
    ? (textVariables.price || formatMoneyWithCode(fields.price, listingCurrency))
    : 'Price on request';
  const qSpecsText = [
    fields.bedrooms ? `${fields.bedrooms} Bed${Number(fields.bedrooms) === 1 ? '' : 's'}` : '',
    fields.bathrooms ? `${fields.bathrooms} Bath${Number(fields.bathrooms) === 1 ? '' : 's'}` : '',
    fields.garages ? `${fields.garages} Garage${Number(fields.garages) === 1 ? '' : 's'}` : '',
  ].filter(Boolean).join(' · ');
  const qLocationText = [fields.suburb || textVariables.suburb, fields.city || textVariables.city].filter(Boolean).join(', ') || fields.address || 'Prime location';
  const qShortAddress = (fields.address || '').split(',')[0].trim() || 'New property';
  const qBrandAgent = defaultBrandProfile?.fullName || user?.fullName || 'Your name';
  const qBrandAgency = user?.agencyName || defaultBrandProfile?.profileName || '';
  const qBrandContact = [defaultBrandProfile?.phone, defaultBrandProfile?.email].filter(Boolean).join(' · ');
  const qBrandPhoto = defaultBrandProfile?.photoUrl || user?.avatarUrl || null;
  const qBrandLogo = defaultBrandProfile?.logoUrl || null;
  const qBrandContactLine = defaultBrandProfile
    ? [defaultBrandProfile.fullName || user?.fullName, defaultBrandProfile.phone, defaultBrandProfile.email].filter(Boolean).join(' · ')
    : '';
  const qBrandInitial = (qBrandAgent || 'A').charAt(0).toUpperCase();
  const qRatio = aspectRatio === '9:16' ? 9 / 16 : aspectRatio === '4:5' ? 4 / 5 : aspectRatio === '1:1' ? 1 : 16 / 9;
  const qReelStyle = (h: number): CSSProperties => ({
    width: qRatio < 1 ? `${Math.round(h * qRatio)}px` : '100%',
    maxWidth: `${Math.round(h * qRatio)}px`,
    aspectRatio: String(qRatio),
    ...brandingCssVars(aspectRatio),
  });
  const qOverlayKicker = qOverlay.template === 'open' ? 'Open house' : qOverlay.template === 'just' ? 'Just listed' : '';
  const qOverlayLabel = QUIET_OVERLAY_PRESETS[qOverlay.template]?.label || 'Just listed';
  const qExtrasSummary = [aiTalkingProfile ? 'Avatar' : '', selectedMusic ? 'Music' : '', branding ? 'Branded' : ''].filter(Boolean).join(' · ') || 'Clean';

  const goQ = (n: number) => {
    const next = Math.max(0, Math.min(QUIET_STEPS.length - 1, n));
    if (next > qMaxVisited && next > qStep + 1) return;
    setQStep(next);
    setQMaxVisited(m => Math.max(m, next));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const nextQ = () => {
    if (langBusy) return;
    if (qStep === 3) {
      if (uploadedImages.length === 0) { toast.error('Add at least one property photo to continue', 'Photos needed'); return; }
      if (qPhotosMissingMeta > 0) { toast.error(`Tag every photo with a room type and a camera move — ${qPhotosMissingMeta} still untagged`, 'Tag your photos'); return; }
    }
    if (langMismatch) {
      void confirm(
        `Your Voiceover Language (${langCheck.languageLabel}) and your voiceover script (${langCheck.detectedLabel ?? 'another language'}) don\u2019t match, so you can\u2019t move on to the next step yet.\n\n` +
        `The narrator reads the script exactly as written \u2014 there is no auto-translation \u2014 so a mismatched Voiceover Language and Voiceover Script produce a mangled voiceover that will destroy the video.\n\n` +
        `Choose "Translate to ${langCheck.languageLabel}" to rewrite the script, or "Keep as is" to accept the risk.`,
        { title: 'Voiceover Language does not match the script', confirmLabel: `Translate to ${langCheck.languageLabel} (${langCheck.translateCostLabel})`, cancelLabel: 'Keep as is' }
      ).then((choice) => {
        if (choice === true) void langCheck.translate();
        else if (choice === false) langCheck.dismiss();
      });
      return;
    }
    if (qStep >= QUIET_STEPS.length - 1) { requestGenerate(); return; }
    goQ(qStep + 1);
  };
  const requestGenerate = () => {
    if (generating) return;
    if (uploadedImages.length === 0) {
      toast.error('Add at least one property photo before rendering', 'Photos needed');
      return;
    }
    if (qPhotosMissingMeta > 0) {
      toast.error(`Tag every photo with a room type and a camera move — ${qPhotosMissingMeta} still untagged`, 'Tag your photos');
      return;
    }
    const withAvatar = !!(aiTalkingProfile && avatarAddonCredits != null);
    confirm(
      `${tierConfig.label} · ${selectedConfig.duration}s${withAvatar ? ' with AI Avatar' : ''} costs ${creditText(totalCredits)}${withAvatar ? ` (tier ${creditText(selectedConfig.credits)} + avatar ${creditText(avatarAddonCredits)})` : narrationAddonCredits ? ` (tier ${creditText(selectedConfig.credits)} + narration ${creditText(narrationAddonCredits)})` : ''}.\n\nYou have ${creditText(qBalance)}. A failed render is refunded automatically.\n\nGenerate now?`,
      { title: 'Generate video?', confirmLabel: 'Generate' },
    ).then((ok) => {
      if (ok) void guardAIRender(generateReel);
    });
  };
  const applyQuietOverlay = (patch: Partial<QuietOverlay>) => {
    const next = { ...qOverlay, ...patch };
    setQOverlay(next);
    setTextLayers(buildQuietOverlayLayers(next, aspectRatio));
  };
  const stopQuietMusic = () => {
    if (qMusicAudioRef.current) {
      qMusicAudioRef.current.onended = null;
      qMusicAudioRef.current.pause();
      qMusicAudioRef.current = null;
    }
    setQMusicPlaying(null);
  };
  const playQuietSample = (url: string) => {
    if (qMusicPlaying === url) { stopQuietMusic(); return; }
    stopQuietMusic();
    setQMusicPreviewError(null);
    const a = new Audio(url);
    qMusicAudioRef.current = a;
    setQMusicPlaying(url);
    a.onended = () => {
      if (qMusicAudioRef.current === a) { qMusicAudioRef.current = null; setQMusicPlaying(null); }
    };
    a.onerror = () => {
      if (qMusicAudioRef.current === a) { qMusicAudioRef.current = null; setQMusicPlaying(null); }
      setQMusicPreviewError('This track could not be played. Try again in a moment.');
    };
    void a.play().catch(() => {
      if (qMusicAudioRef.current === a) { qMusicAudioRef.current = null; setQMusicPlaying(null); }
      setQMusicPreviewError('Tap play again to hear the sample');
    });
  };
  // Upload the picked avatar straight away so the draft stores a hosted URL
  // and Generate never has to decode a huge base64 data URL in the browser.
  const onQuietAvatarFile = async (file: File | null) => {
    if (!file) return;
    if (!AVATAR_TYPES.includes(file.type)) { toast.error('Use a JPEG, PNG or WebP photo for the avatar'); return; }
    if (file.size > AVATAR_MAX_BYTES) { toast.error('That photo is larger than 25MB — pick a smaller image'); return; }
    if (!user?.id) { toast.error('Sign in to upload an avatar photo'); return; }
    setQAvatarUploading(true);
    try {
      const url = await PropReelAPI.uploadImageFile(user.id, file);
      onProfileImageChange(url);
      setQAvatarError(null);
      toast.success('Avatar photo updated');
    } catch (e: any) {
      toast.error(e?.message || 'Could not upload that photo — try again', 'Avatar photo');
    } finally {
      setQAvatarUploading(false);
    }
  };
  // Old drafts saved the pick as a FileReader data URL. Upload it once on mount
  // (or on retry); on failure keep it in place so Step 6 never silently swaps
  // in the older branding photo.
  const migrateAvatarDataUrl = async (dataUrl: string, userId: string) => {
    setQAvatarUploading(true);
    setQAvatarError(null);
    try {
      const comma = dataUrl.indexOf(',');
      const approxBytes = comma >= 0 ? Math.floor((dataUrl.length - comma - 1) * 3 / 4) : 0;
      let file: File | null = null;
      if (approxBytes <= AVATAR_MAX_BYTES) {
        try { file = dataUrlToFile(dataUrl, 'avatar'); } catch { file = null; }
      }
      if (!file) {
        const message = approxBytes > AVATAR_MAX_BYTES
          ? 'That avatar photo is larger than 25MB. Pick a smaller photo on Step 6. Your branding photo was not used.'
          : 'We could not read the photo you picked before. Pick it again on Step 6. Your branding photo was not used.';
        setQAvatarError({ kind: 'photo', message });
        toast.error(message, 'Avatar photo');
        return;
      }
      try {
        const url = await PropReelAPI.uploadImageFile(userId, file);
        onProfileImageChange(url);
      } catch {
        setQAvatarError({
          kind: 'upload',
          message: 'We could not upload the photo you picked. Check your connection, then press Try upload again.',
        });
        toast.error('Could not upload your saved avatar photo — check your connection and try again', 'Avatar photo');
      }
    } finally {
      setQAvatarUploading(false);
    }
  };
  const retryAvatarUpload = () => {
    if (!profileImage?.startsWith('data:') || !user?.id || qAvatarUploading) return;
    void migrateAvatarDataUrl(profileImage, user.id);
  };
  useEffect(() => {
    if (!profileImage?.startsWith('data:') || !user?.id) return;
    if (qAvatarMigrateRef.current === profileImage) return;
    qAvatarMigrateRef.current = profileImage;
    void migrateAvatarDataUrl(profileImage, user.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileImage, user?.id]);
  // Quiet Studio starts with the "Just listed" overlay applied (matches the
  // live preview). Existing drafts with their own text layers are kept.
  useEffect(() => {
    if (qOverlayInitRef.current) return;
    qOverlayInitRef.current = true;
    if (textLayers.length === 0) {
      const layers = buildQuietOverlayLayers(qOverlay, aspectRatio);
      if (layers.length) setTextLayers(layers);
    } else {
      const repaired = repairLegacyQuietOverlaySizes(textLayers, aspectRatio);
      if (repaired) setTextLayers(repaired);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (qStep === 6) void loadMusicTracks();
    else stopQuietMusic();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qStep]);
  // Listing details → Voiceover Script: arriving at Step 5 pre-fills the
  // script from the Step-1 Listing details, so the agent starts from the real
  // facts (then edits or AI-Writes over it) instead of a blank box. Fires on
  // ARRIVAL only; a cleared box is not resurrected while on the step, and
  // text the agent wrote/AI-Wrote is never overwritten. An untouched prefill
  // refreshes when the agent goes back and changes the listing details.
  useEffect(() => {
    if (qStep === 4 && qLastStepRef.current !== 4 && listingSummary) {
      const untouchedPrefill = qPrefilledScriptRef.current !== null && script === qPrefilledScriptRef.current;
      if (!script.trim() || untouchedPrefill) {
        setScript(listingSummary);
        qPrefilledScriptRef.current = listingSummary;
      }
    }
    qLastStepRef.current = qStep;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qStep]);
  useEffect(() => () => stopQuietMusic(), []);
  // Narrow screens turn the step rail into a horizontal strip — keep the
  // active step in view as the user moves through the studio.
  useEffect(() => {
    const el = qRailRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    const active = el.querySelector<HTMLElement>('[aria-current="step"]');
    if (!active) return;
    const r = el.getBoundingClientRect();
    const a = active.getBoundingClientRect();
    const left = el.scrollLeft + (a.left - r.left) - (r.width - a.width) / 2;
    el.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }, [qStep]);

  const shareSheet = shareOpen && lastRenderUrl ? (
    <ShareSheet
      videoUrl={lastRenderUrl}
      caption={script.slice(0, 120)}
      hashtags={['PropertyForSale', 'SouthAfrica', 'RealEstate']}
      onClose={() => setShareOpen(false)}
    />
  ) : null;

  // Quiet Studio — full-page warm light workspace modelled on
  // designs/quiet-studio-flow.html: own 10-step rail, live preview side panel
  // and a bottom dock. Forward moves go through Next and its gates.
  const qReel = (h: number) => (
      <div className="qs-reel" style={qReelStyle(h)}>
        {uploadedImages[0]
          ? <img src={userFacingPhoto(uploadedImages[0])} alt="" className="qs-reel-art" />
          : <div className="qs-reel-art qs-reel-placeholder" />}
        <div className={`qs-reel-overlay accent-${qOverlay.accent}`}>
          <div className="qs-ov-safe">
            <div className="qs-ov-badges">
              {qOverlayKicker && <span className="qs-ov-kicker">{qOverlayKicker}</span>}
              {selectedMusic && <span className="qs-ov-music" title="Music on">♫</span>}
            </div>
            <div className="qs-ov-copy">
              {qOverlay.showPrice && <div className="qs-ov-price">{qPriceText}</div>}
              {qOverlay.showSpecs && qSpecsText && <div className="qs-ov-specs">{qSpecsText}</div>}
              {qOverlay.showLocation && <div className="qs-ov-location">{qLocationText}</div>}
            </div>
          </div>
        </div>
        <BrandingOverlay
          enabled={branding}
          photoUrl={qBrandPhoto}
          initial={qBrandInitial}
          isAvatar={aiTalkingProfile}
          avatarPhotoUrl={qAvatarPhoto}
          logoUrl={qBrandLogo}
          contactLine={qBrandContactLine}
        />
      </div>
    );

    const qAspectShort = QUIET_ASPECT_COPY[aspectRatio].title.split(' · ')[1];
    const qDescriptor = uploadedImages[0] ? 'your photo' : 'your first photo';

    return (
      <div className="quiet-studio">
        <div className="qs-layout">
          {/* Step rail */}
          <aside className="qs-rail" aria-label="Studio steps" ref={qRailRef}>
            <Link to="/dashboard" className="qs-rail-home" title="Back to dashboard">
              <span className="qs-rail-home-arrow" aria-hidden="true">←</span>
              <span>Dashboard</span>
            </Link>
            <div className="qs-rail-title">Build your reel</div>
            <ol className="qs-rail-list">
              {QUIET_STEPS.map((s, i) => {
                const active = i === qStep;
                const done = i < qMaxVisited && !active;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => goQ(i)}
                      disabled={i > qMaxVisited}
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

          {/* Stage */}
          <main className="qs-stage">
            <section className="qs-pane" key={qStep}>
              <div className="qs-eyebrow">
                <span className="qs-dot" /> Step {String(qStep + 1).padStart(2, '0')} of {QUIET_STEPS.length} · {QUIET_STEPS[qStep].label}
              </div>

              {/* 01 — Listing details */}
              {qStep === 0 && (<>
                <h1 className="qs-h1">Start with the<br />property story.</h1>
                <p className="qs-lede">Give the AI the real facts. These details feed your script, captions, text overlays and final reel — so you only type them once.</p>
                <div className="qs-field-row">
                  <div className="qs-field full">
                    <label className="qs-label" htmlFor="qs-address">Address</label>
                    <input id="qs-address" className="input" value={fields.address} onChange={setField('address')} placeholder="Street, suburb, city" />
                  </div>
                  <div className="qs-field">
                    <label className="qs-label" htmlFor="qs-suburb">Suburb (optional)</label>
                    <input id="qs-suburb" className="input" value={fields.suburb || ''} onChange={setField('suburb')} placeholder="Sandton" />
                  </div>
                  <div className="qs-field">
                    <label className="qs-label" htmlFor="qs-city">City (optional)</label>
                    <input id="qs-city" className="input" value={fields.city || ''} onChange={setField('city')} placeholder="Johannesburg" />
                  </div>
                  <div className="qs-field full">
                    <label className="qs-label" htmlFor="qs-price">Price &amp; currency</label>
                    <div className="qs-price-wrap">
                      <CurrencyInput id="qs-price" className="input" value={fields.price || ''} onChange={v => setFields(f => ({ ...f, price: v }))} placeholder="12,500,000" aria-label="Price" />
                      <CurrencySelect
                        id="qs-currency"
                        light
                        only="ZAR"
                        value={listingCurrency}
                        onChange={() => {}}
                        ariaLabel="Currency"
                      />
                    </div>
                  </div>
                  <div className="qs-field">
                    <label className="qs-label" htmlFor="qs-type">Property type</label>
                    <select id="qs-type" className="select" value={fields.propertyType} onChange={setField('propertyType')}>
                      {PROPERTY_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  <div className="qs-field">
                    <label className="qs-label" htmlFor="qs-country">Country</label>
                    <SearchableCountrySelect
                      id="qs-country"
                      value={listingCountry}
                      onChange={() => {}}
                      placeholder="Select country…"
                      ariaLabel="Country"
                      light
                    />
                  </div>
                </div>
                <div className="qs-field-row three">
                  <div className="qs-field">
                    <label className="qs-label" htmlFor="qs-beds">Bedrooms</label>
                    <input id="qs-beds" className="input" type="number" min="0" value={fields.bedrooms} onChange={setField('bedrooms')} placeholder="5" />
                  </div>
                  <div className="qs-field">
                    <label className="qs-label" htmlFor="qs-baths">Bathrooms</label>
                    <input id="qs-baths" className="input" type="number" min="0" value={fields.bathrooms} onChange={setField('bathrooms')} placeholder="4" />
                  </div>
                  <div className="qs-field">
                    <label className="qs-label" htmlFor="qs-garages">Garages</label>
                    <input id="qs-garages" className="input" type="number" min="0" value={fields.garages} onChange={setField('garages')} placeholder="3" />
                  </div>
                  <div className="qs-size-row">
                    <span className="qs-label" style={{ marginBottom: 0 }}>Area unit: m² (square metres)</span>
                  </div>
                  <div className="qs-field">
                    <label className="qs-label" htmlFor="qs-erf">Erf size ({areaUnit})</label>
                    <input id="qs-erf" className="input" type="number" value={fields.erf} onChange={setField('erf')} placeholder="600" />
                  </div>
                  <div className="qs-field">
                    <label className="qs-label" htmlFor="qs-floor">Floor size ({areaUnit})</label>
                    <input id="qs-floor" className="input" type="number" value={fields.floor} onChange={setField('floor')} placeholder="280" />
                  </div>
                </div>
                <div className="qs-section-head">
                  <span className="h">Key features</span>
                  <span className="muted">
                    {selectedFeatures.length} selected
                    {selectedFeatures.length > 0 && (
                      <> · <button type="button" className="qs-tiny-link" onClick={() => setSelectedFeatures([])}>clear</button></>
                    )}
                  </span>
                </div>
                <FeatureChips selected={selectedFeatures} onToggle={toggleFeature} light />
                <div className="qs-section-head"><span className="h">Extra features</span><span className="muted">Optional</span></div>
                <input className="input" value={fields.extraFeatures} onChange={setField('extraFeatures')} placeholder="Walk-in pantry, skyline views, borehole" aria-label="Extra features" />
                <div className="qs-callout"><b>One set of facts, used everywhere.</b> Your script, captions, overlays and exports all read from these details.</div>
              </>)}

              {/* 02 — Tier & length */}
              {qStep === 1 && (<>
                <h1 className="qs-h1">Pick the finish.<br />We handle the rest.</h1>
                <p className="qs-lede">Choose how the camera moves and how long the reel runs. You can change this until you generate.</p>
                <div className="qs-section-head"><span className="h">Video tier</span><span className="muted">Price shown in credits</span></div>
                <div className="qs-tier-grid">
                  {TIERS.filter(t => t.id !== 'BUDGET').map(t => {
                    const minCredits = Math.min(...t.configurations.map(c => c.credits));
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => { tierTouchedRef.current = true; setTier(t.id); }}
                        className={`qs-tier-card${tier === t.id ? ' on' : ''}`}
                      >
                        {t.id === 'SOCIAL' && <span className="qs-tier-tag">Recommended</span>}
                        <span className="qs-tier-name">{t.label}</span>
                        <span className="qs-tier-desc">{t.description}</span>
                        <span className="qs-tier-meta">{t.resolution} · {t.configurations.length} lengths</span>
                        <span className="qs-tier-credits">from {minCredits} ⚡</span>
                      </button>
                    );
                  })}
                </div>
                <div className="qs-section-head"><span className="h">Length &amp; photo count</span><span className="muted">{tierConfig.label} · choose a length</span></div>
                <div className="qs-config-list">
                  {tierConfig.configurations.map((config, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setConfigIndex(idx)}
                      className={`qs-config-card${activeConfigIndex === idx ? ' on' : ''}`}
                    >
                      <span className="c-title">{config.duration}s Video</span>
                      <span className="c-sub">{config.images} photos</span>
                      <span className="c-cost">{config.credits} ⚡ · ≈ {creditListZar(config.credits)}</span>
                    </button>
                  ))}
                </div>
                <p className="qs-hint" style={{ marginTop: 12 }}>
                  Watching the budget? <Link to="/budget-video" className="qs-tiny-link accent">Budget AI Video</Link> renders a calm 30-second reel from 6 photos — no voiceover, no avatar, fewer credits.
                </p>
                <div className="qs-callout"><b>How it works:</b> each photo becomes a short moving scene. Longer reels use more photos and more credits. Narration and music are included in the Social tier and above.</div>
              </>)}

              {/* 03 — Orientation */}
              {qStep === 2 && (<>
                <h1 className="qs-h1">Frame it for<br />where it will live.</h1>
                <p className="qs-lede">Pick the canvas first. The photo tips and the live preview adapt to your choice.</p>
                <div className="qs-aspect-grid">
                  {ASPECT_RATIO_IDS.map(a => {
                    const d = ASPECT_RATIOS[a];
                    const copy = QUIET_ASPECT_COPY[a];
                    const shape = a === '9:16' ? 's916' : a === '4:5' ? 's45' : a === '1:1' ? 's11' : 's169';
                    return (
                      <button key={a} type="button" onClick={() => chooseAspect(a)} className={`qs-aspect-card${aspectRatio === a ? ' on' : ''}`}>
                        <span className={`qs-aspect-shape ${shape}`} />
                        <span className="a-title">{copy.title}</span>
                        <span className="a-desc">{copy.desc}</span>
                        <span className="a-px">{d.width} × {d.height}</span>
                      </button>
                    );
                  })}
                </div>
                {ORIENTATION_PHOTO_TIP[orientation] && (
                  <div className="qs-callout"><b>Photo tip:</b> {ORIENTATION_PHOTO_TIP[orientation].replace(/^Best photos:\s*/i, '')}</div>
                )}
                <p className="qs-hint" style={{ marginTop: 12 }}>Text layers move proportionally if you change the aspect ratio later.</p>
              </>)}

              {/* 04 — Photos */}
              {qStep === 3 && (<>
                <h1 className="qs-h1">Choose the<br />frames that sell.</h1>
                <p className="qs-lede">Upload the property photos, then tag each one so the AI knows what room it is and how the camera should move.</p>
                <input ref={photosInputRef} type="file" accept="image/*" multiple className="sr-only" onChange={e => handlePhotos(e.target.files)} />
                <div className="qs-section-head">
                  <span className="h">Property photos ({uploadedImages.length} / {selectedConfig.images})</span>
                  <span className="muted">
                    Up to {selectedConfig.images} photos for {selectedConfig.duration}s
                    {uploadedImages.length > 0 && (
                      <> · <button type="button" className="qs-tiny-link" onClick={() => { setUploadedImages([]); setPhotoMeta({}); }}>Clear all</button></>
                    )}
                  </span>
                </div>
                <div className="qs-photo-grid">
                  {uploadedImages.map((src, i) => {
                    const meta = photoMeta[src];
                    return (
                      <div key={src} className={videoOrder.dragClass(i, 'qs-photo-card')} {...videoOrder.dragProps(i)}>
                        <div className="qs-photo-thumb">
                          <img src={userFacingPhoto(src)} alt={`Photo ${i + 1}`} draggable={false} />
                          <span className="qs-photo-num">{i + 1}</span>
                          <button
                            type="button"
                            className="qs-photo-remove"
                            onClick={e => { e.stopPropagation(); setUploadedImages(prev => prev.filter((_, idx) => idx !== i)); }}
                            aria-label={`Remove photo ${i + 1}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="qs-photo-tags">
                          <div>
                            <span className="qs-tag-label">Photo is from a</span>
                            <div className="qs-tag-row">
                              {(['interior', 'exterior'] as const).map(rt => (
                                <button
                                  key={rt}
                                  type="button"
                                  aria-pressed={meta?.roomType === rt}
                                  aria-label={`${ROOM_TYPE_LABEL[rt]} for photo ${i + 1}`}
                                  onClick={e => { e.stopPropagation(); setPhotoMetaFor(src, { roomType: rt, move: 'in' }); }}
                                  className={`qs-tag-btn${meta?.roomType === rt ? ' on' : ''}`}
                                >
                                  {ROOM_TYPE_LABEL[rt]}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div>
                            <span className="qs-tag-label">Camera move</span>
                            <div className="qs-tag-row">
                              {movesForRoomType(meta?.roomType ?? 'interior').map(mv => (
                                <button
                                  key={mv}
                                  type="button"
                                  aria-pressed={meta?.move === mv}
                                  aria-label={`${CAMERA_MOVE_LABEL[mv]} for photo ${i + 1}`}
                                  onClick={e => { e.stopPropagation(); setPhotoMetaFor(src, { move: mv }); }}
                                  className={`qs-tag-btn${meta?.move === mv ? ' on' : ''}`}
                                >
                                  {CAMERA_MOVE_LABEL[mv]}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div>
                            <span className="qs-tag-label">Day to twilight</span>
                            <div className="qs-tag-row">
                              {([
                                { on: true, label: 'Day → Night' },
                                { on: false, label: 'Daylight only' },
                              ] as const).map(opt => {
                                const selected = (meta?.dayToNight ?? true) === opt.on;
                                return (
                                  <button
                                    key={String(opt.on)}
                                    type="button"
                                    aria-pressed={selected}
                                    aria-label={`${opt.label} for photo ${i + 1}`}
                                    onClick={e => { e.stopPropagation(); setPhotoMetaFor(src, { dayToNight: opt.on }); }}
                                    className={`qs-tag-btn${selected ? ' on' : ''}`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {uploadedImages.length < selectedConfig.images && (
                    <button
                      type="button"
                      className={`qs-photo-add${photoDrag ? ' is-over' : ''}`}
                      onClick={() => photosInputRef.current?.click()}
                      onDragOver={e => { e.preventDefault(); e.stopPropagation(); setPhotoDrag(true); }}
                      onDragLeave={() => setPhotoDrag(false)}
                      onDrop={e => { e.preventDefault(); e.stopPropagation(); setPhotoDrag(false); handlePhotos(e.dataTransfer.files); }}
                    >
                      <span className="plus">+</span>
                      <span>{uploadingPhotos || uploadQueue.pending > 0 ? uploadStatusText(uploadQueue, uploadWait) : 'Add photos'}</span>
                      <small>{uploadedImages.length} of {selectedConfig.images} added · JPEG/PNG/WEBP up to 25MB</small>
                    </button>
                  )}
                </div>
                {uploadedImages.length === 0 && (
                  <p className="qs-hint" style={{ marginTop: 12 }}>Drop photos here or click to upload. A reel needs at least one photo to render.</p>
                )}
                <div className="qs-callout">
                  <b>Room and camera tags are required.</b>{' '}
                  They decide the camera prompt for each clip. The number on each photo shows its order.
                  {qPhotosMissingMeta > 0 && <><br /><b>{qPhotosMissingMeta} photo{qPhotosMissingMeta === 1 ? '' : 's'} still untagged.</b></>}
                </div>
              </>)}

              {/* 05 — Voiceover */}
              {qStep === 4 && (<>
                <h1 className="qs-h1">Give it a<br />voice.</h1>
                <p className="qs-lede">Pick the language and narrator. The narrator reads the script exactly as written, so edit it until it sounds right.</p>
                <div className="qs-voice-top">
                  <div className="qs-field">
                    <label className="qs-label">Voiceover language</label>
                    <SearchableLanguageSelect
                      languages={SA_LANGUAGES}
                      value={activeLanguage}
                      onChange={changeLanguage}
                      disabled={noNarration}
                      light
                    />
                    {noNarration && (
                      <p className="qs-hint">Turn the narrator on to change the voiceover language.</p>
                    )}
                  </div>
                  <div className="qs-field">
                    <label className="qs-label">Narrator{!noNarration ? ` · +${NARRATION_CREDITS} ⚡` : ''}</label>
                    <div className="qs-narrator-toggle" role="group" aria-label="Narrator on or off">
                      <button type="button" className={!noNarration ? 'on' : ''} onClick={() => setNoNarration(false)}>Narrator on</button>
                      <button type="button" className={noNarration ? 'on' : ''} onClick={() => { setNoNarration(true); voicePreview.stop(); }}>Music only</button>
                    </div>
                  </div>
                </div>
                <div className="qs-voice-label-row">
                  <label className="qs-label" htmlFor="qs-script">
                    Voiceover script <span className="qs-script-meta">{scriptWords} / {targetWords} words · ~{estimatedNarrationSec}s</span>
                  </label>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    {script && (
                      <button
                        type="button"
                        className="qs-tiny-link"
                        disabled={generatingScript}
                        onClick={() => { setScript(''); scriptWrittenForSec.current = null; if (scriptError) setScriptError(null); toast.info('Voiceover script cleared', 'Voiceover'); }}
                      >
                        Clear
                      </button>
                    )}
                    <button
                      type="button"
                      className="qs-tiny-link accent"
                      disabled={generatingScript}
                      onClick={() => {
                        const price = scriptCreditsForDuration(selectedConfig.duration);
                        confirm(`AI Write for a ${selectedConfig.duration}s script costs ${creditText(price)}.\n\nIt writes the voiceover from your Listing details and uploaded photos, sized to the ${selectedConfig.duration}s duration (${targetWords} words).\n\nGenerate now?`, { title: 'Generate AI script?', confirmLabel: 'Generate' }).then(ok => { if (ok) generateScript(); });
                      }}
                    >
                      {generatingScript ? 'Writing script…' : `✦ AI Write · ${creditText(scriptPrice)}`}
                    </button>
                  </div>
                </div>
                <div className="qs-budget-row">
                  <div className="qs-budget-bar">
                    <div className={`qs-budget-fill${scriptWords > targetWords ? ' over' : ''}`} style={{ width: `${Math.min(100, (scriptWords / Math.max(1, targetWords)) * 100)}%` }} />
                  </div>
                  <span className={`qs-budget-text${scriptWords > targetWords ? ' over' : ''}`}>
                    {scriptWords > targetWords ? `${scriptWords - targetWords} over of ${targetWords}` : `${Math.max(0, targetWords - scriptWords)} left of ${targetWords}`}
                  </span>
                </div>
                <textarea
                  id="qs-script"
                  className="textarea"
                  value={script}
                  onChange={e => { setScript(e.target.value); if (scriptError) setScriptError(null); }}
                  placeholder={`Write your voiceover script or use AI to generate one…\n\nTarget: ${targetWords} words for ${selectedConfig.duration}s video`}
                />
                {generatingScript && (
                  <p className="qs-hint" style={{ marginTop: 8 }}>
                    {uploadedImages.length ? 'Writing from your listing details and photos — this can take up to a minute…' : 'Writing your script — a few seconds…'}
                  </p>
                )}
                {scriptError && <div className="qs-callout warn" role="alert"><b>AI Write failed.</b> {scriptError}</div>}
                {langCheck.status === 'mismatch' ? (
                  <div style={{ marginTop: 12 }}><LanguageMismatchBanner check={langCheck} /></div>
                ) : narrationTooLong && !noNarration ? (
                  <div className="qs-callout warn">
                    Your narration runs ~{estimatedNarrationSec}s but this tier renders {selectedConfig.duration}s. The final frame will hold for about {freezeOverrunSec}s so the voiceover can finish — or trim to about {targetWords} words for a clean ending.
                  </div>
                ) : langCheck.status === 'checking' ? (
                  <p className="qs-hint" style={{ marginTop: 8 }}>Checking the script language…</p>
                ) : null}
                {noNarration ? (
                  <div className="qs-callout"><b>Music only.</b> No voiceover will be recorded. Your script stays saved for captions, text overlays and the AI Avatar.</div>
                ) : (
                  <>
                    <div className="qs-section-head"><span className="h">Choose a narrator</span><span className="muted">Tap play for a sample{voicePreview.loading ? ' · loading…' : ''}</span></div>
                    <div className="qs-voice-list" role="radiogroup" aria-label="Narrator voice">
                      {languageVoices.map(v => {
                        const parts = v.label.split('—').map(s => s.trim());
                        const vName = parts[0] || v.label;
                        const vDesc = parts.slice(1).join(' — ');
                        const selected = voice === v.id;
                        const playing = voicePreview.isCurrent(v.id, activeLanguage);
                        return (
                          <div
                            key={v.id}
                            role="radio"
                            aria-checked={selected}
                            tabIndex={0}
                            className={`qs-voice-card${selected ? ' on' : ''}${playing ? ' playing' : ''}`}
                            onClick={() => setVoice(v.id)}
                            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setVoice(v.id); } }}
                          >
                            <span className="qs-voice-ava">{(vName[0] || 'V').toUpperCase()}</span>
                            <span className="qs-voice-info"><b>{vName}</b><small>{vDesc || 'Narrator'}</small></span>
                            <span className="qs-wave" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /><i /></span>
                            <button type="button" className="qs-voice-sample" onClick={e => { e.stopPropagation(); voicePreview.play(v.id, activeLanguage); }}>
                              {playing ? '■ Stop' : '▶ Sample'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                    {voicePreview.error && <p className="qs-hint" style={{ marginTop: 8, color: '#b91c1c' }}>{voicePreview.error}</p>}
                    <div className="qs-callout"><b>Narrator on.</b> The selected voice reads your script over the reel. Narration adds +{NARRATION_CREDITS} ⚡ to the total on the review step.</div>
                  </>
                )}
              </>)}

              {/* 06 — AI avatar */}
              {qStep === 5 && (<>
                <h1 className="qs-h1">Put a face<br />to the listing.</h1>
                <p className="qs-lede">Add an optional AI Avatar. It renders first, then appears in the top-left corner of your reel and speaks your voiceover script.</p>
                <div className="qs-choice-grid">
                  <button type="button" className={`qs-choice-card${!aiTalkingProfile ? ' on' : ''}`} onClick={() => setAiTalkingProfile(false)}>
                    <span className="qs-choice-icon">◌</span>
                    <span><b>No avatar</b><small>Audio only. Your photos carry the story. No add-on cost.</small></span>
                  </button>
                  <button type="button" className={`qs-choice-card${aiTalkingProfile ? ' on' : ''}`} onClick={() => setAiTalkingProfile(true)}>
                    <span className="qs-choice-icon">◉</span>
                    <span>
                      <b>AI Avatar <span style={{ color: 'var(--qs-accent-600)' }}>{avatarAddonCredits != null ? `+${avatarAddonCredits} ⚡` : 'priced by script length'}</span></b>
                      <small>Use your profile picture as a talking presenter in the top-left corner of the reel.</small>
                    </span>
                  </button>
                </div>
                {aiTalkingProfile && (
                  <div className="qs-choice-visual">
                    <span className="qs-portrait">
                      {qAvatarError?.kind === 'photo'
                        ? '!'
                        : qAvatarPhoto
                          ? <img src={qAvatarPhoto} alt="Avatar" />
                          : (qBrandAgent[0] || 'A').toUpperCase()}
                    </span>
                    <div className="qs-cv-copy">
                      <b>{qBrandAgent} · {profileImage ? 'Your picked photo' : defaultBrandProfile?.photoUrl ? 'Profile photo' : 'Avatar photo'}</b>
                      <small>This photo appears as a small circular presenter. The avatar uses the voiceover from the Voiceover step{noNarration ? ' — switch the narrator on there so it has a voice.' : '.'}</small>
                    </div>
                    <input
                      ref={qAvatarInputRef}
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      disabled={qAvatarUploading}
                      onChange={e => { const f = e.target.files?.[0] || null; if (qAvatarInputRef.current) qAvatarInputRef.current.value = ''; void onQuietAvatarFile(f); }}
                    />
                    <button type="button" className="qs-btn-outline" onClick={() => qAvatarInputRef.current?.click()} disabled={qAvatarUploading}>
                      {qAvatarUploading ? 'Uploading…' : qAvatarError?.kind === 'photo' ? 'Pick the photo again' : 'Change photo'}
                    </button>
                  </div>
                )}
                {aiTalkingProfile && qAvatarError && (
                  <div className="qs-callout warn" role="alert" style={{ marginTop: 12 }}>
                    <b>{qAvatarError.kind === 'upload' ? 'Photo not uploaded.' : 'Photo not usable.'}</b>{' '}
                    {qAvatarError.message}
                    {qAvatarError.kind === 'upload' && profileImage?.startsWith('data:') && (
                      <button type="button" className="qs-btn-outline" style={{ marginLeft: 10 }} onClick={retryAvatarUpload} disabled={qAvatarUploading}>
                        Try upload again
                      </button>
                    )}
                  </div>
                )}
                <p className="qs-hint" style={{ marginTop: 13 }}>
                  {aiTalkingProfile
                    ? `Your script runs about ${estimatedNarrationSec} seconds — a good length for the avatar and the ${selectedConfig.duration}-second reel.`
                    : 'The avatar uses your saved agent profile photo. You can change it at any time before you render.'}
                </p>
                {aiTalkingProfile && avatarAddonCredits == null && (
                  <div className="qs-callout warn"><b>Script too long for the avatar.</b> Narration is capped at {FLASHHEAD_MAX_SECONDS}s (~{Math.floor(FLASHHEAD_MAX_SECONDS * NARRATION_WORDS_PER_SEC)} words). Shorten the script on the Voiceover step, or switch the AI Avatar off.</div>
                )}
                <div className="qs-callout"><b>How the render works:</b> the avatar clip renders first, then the main reel renders with the avatar placed in the top-left corner. If you cancel, the unused credits come back.</div>
              </>)}

              {/* 07 — Music */}
              {qStep === 6 && (<>
                <h1 className="qs-h1">Set the<br />mood.</h1>
                <p className="qs-lede">Choose a soundtrack to sit under the narration. Tap play to hear a sample before you render.</p>
                <div className="qs-section-head"><span className="h">Choose a track</span><span className="muted">Tap play for a sample</span></div>
                <div className="qs-voice-list" role="radiogroup" aria-label="Background music">
                  <div
                    role="radio"
                    aria-checked={!selectedMusic}
                    tabIndex={0}
                    className={`qs-voice-card${!selectedMusic ? ' on' : ''}`}
                    onClick={() => { stopQuietMusic(); setSelectedMusic(null); setQMusicPreviewError(null); }}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); stopQuietMusic(); setSelectedMusic(null); setQMusicPreviewError(null); } }}
                  >
                    <span className="qs-voice-ava">∅</span>
                    <span className="qs-voice-info"><b>No music</b><small>Clean voiceover only</small></span>
                  </div>
                  {musicTracks.map(t => {
                    const selected = selectedMusic === t.url;
                    const playing = qMusicPlaying === t.url;
                    return (
                      <div
                        key={t.id}
                        role="radio"
                        aria-checked={selected}
                        tabIndex={0}
                        className={`qs-voice-card${selected ? ' on' : ''}${playing ? ' playing' : ''}`}
                        onClick={() => { setSelectedMusic(t.url); setQMusicPreviewError(null); }}
                        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedMusic(t.url); setQMusicPreviewError(null); } }}
                      >
                        <span className="qs-voice-ava">{(t.name[0] || 'M').toUpperCase()}</span>
                        <span className="qs-voice-info"><b>{t.name}</b><small>{t.genre}</small></span>
                        <span className="qs-wave" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /><i /></span>
                        <button
                          type="button"
                          className="qs-voice-sample"
                          onClick={e => { e.stopPropagation(); playQuietSample(t.url); }}
                          aria-label={`Preview ${t.name}`}
                        >
                          {playing ? '■ Stop' : '▶ Sample'}
                        </button>
                      </div>
                    );
                  })}
                </div>
                {musicTracks.length === 0 && <p className="qs-hint" style={{ marginTop: 10 }}>No music tracks are available right now.</p>}
                {qMusicPreviewError && <p className="qs-hint" style={{ marginTop: 8, color: '#b91c1c' }}>{qMusicPreviewError}</p>}
                <div className="qs-callout"><b>Music plays under the narration.</b> Choose “No music” for a clean voiceover, or leave it on for warmth.</div>
              </>)}

              {/* 08 — Branding */}
              {qStep === 7 && (<>
                <h1 className="qs-h1">Sign your<br />work.</h1>
                <p className="qs-lede">Add your profile picture, agency logo and contact details to the end of the reel. This uses your saved profile details.</p>
                <div className="qs-choice-grid">
                  <button type="button" className={`qs-choice-card${!branding ? ' on' : ''}`} onClick={() => setBranding(false)}>
                    <span className="qs-choice-icon">○</span>
                    <span><b>Branding off</b><small>Keep the reel clean and unbranded.</small></span>
                  </button>
                  <button type="button" className={`qs-choice-card${branding ? ' on' : ''}`} onClick={() => setBranding(true)}>
                    <span className="qs-choice-icon">✦</span>
                    <span><b>Agent Profile Branding</b><small>Profile picture, agency logo and contact details on the reel.</small></span>
                  </button>
                </div>
                <div style={{ opacity: branding ? 1 : 0.45 }}>
                  <div className="qs-field-row" style={{ marginTop: 18 }}>
                    <div className="qs-field"><label className="qs-label">Agent name</label><input className="input" value={qBrandAgent} readOnly aria-label="Agent name" /></div>
                    <div className="qs-field"><label className="qs-label">Agency</label><input className="input" value={qBrandAgency || '—'} readOnly aria-label="Agency" /></div>
                    <div className="qs-field full"><label className="qs-label">Contact line</label><input className="input" value={qBrandContact || '—'} readOnly aria-label="Contact line" /></div>
                  </div>
                  <p className="qs-hint">These details come from your saved agent profile. <Link to="/dashboard/branding" className="qs-tiny-link accent">Edit agent branding</Link></p>
                </div>
                <div className="qs-brand-preview" style={{ opacity: branding ? 1 : 0.5 }}>
                  <span className="qs-brand-mark-big">{(qBrandAgent || 'A')[0].toUpperCase()}</span>
                  <span className="bp-copy"><b>{qBrandAgent}</b><small>{[qBrandAgency, qBrandContact].filter(Boolean).join(' · ') || 'Agency details'}</small></span>
                  <span className="bp-logo">{branding ? 'Branding on' : 'Branding off'}</span>
                </div>
              </>)}

              {/* 09 — Text overlay */}
              {qStep === 8 && (<>
                <h1 className="qs-h1">Say it<br />on screen.</h1>
                <p className="qs-lede">Pick a layout and choose which details appear over the video. Changes show in the live preview straight away.</p>
                <div className="qs-overlay-layout">
                  <div>
                    <div className="qs-section-head" style={{ marginTop: 0 }}><span className="h">Template</span><span className="muted">Choose one</span></div>
                    <div className="qs-template-grid">
                      {(Object.keys(QUIET_OVERLAY_PRESETS) as QuietOverlay['template'][]).map(id => (
                        <button
                          key={id}
                          type="button"
                          className={`qs-template-card${qOverlay.template === id ? ' on' : ''}`}
                          onClick={() => applyQuietOverlay({ template: id })}
                        >
                          {QUIET_OVERLAY_PRESETS[id].label}<small>{QUIET_OVERLAY_PRESETS[id].desc}</small>
                        </button>
                      ))}
                    </div>
                    <div className="qs-section-head"><span className="h">Show on screen</span><span className="muted">Toggle layers</span></div>
                    <div className="qs-review-card" style={{ padding: '4px 14px' }}>
                      {([
                        ['showPrice', 'Price'],
                        ['showSpecs', 'Beds, baths & garages'],
                        ['showLocation', 'Suburb & city'],
                        ['showBrand', 'Agent footer'],
                      ] as const).map(([key, label]) => {
                        const disabled = key === 'showSpecs' && qOverlay.template === 'minimal';
                        return (
                          <div key={key} className="qs-toggle-row">
                            <span>{label}</span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={qOverlay[key]}
                              aria-label={`Show ${label}`}
                              disabled={disabled}
                              className={`qs-switch${qOverlay[key] && !disabled ? ' on' : ''}`}
                              onClick={() => applyQuietOverlay({ [key]: !qOverlay[key] } as Partial<QuietOverlay>)}
                            />
                          </div>
                        );
                      })}
                    </div>
                    <div className="qs-section-head"><span className="h">Accent colour</span></div>
                    <div className="qs-swatches">
                      {(Object.keys(QUIET_ACCENTS) as QuietOverlay['accent'][]).map(a => (
                        <button
                          key={a}
                          type="button"
                          className={`qs-swatch${qOverlay.accent === a ? ' on' : ''}`}
                          style={{ background: QUIET_ACCENTS[a] }}
                          aria-label={`${a} accent`}
                          aria-pressed={qOverlay.accent === a}
                          onClick={() => applyQuietOverlay({ accent: a })}
                        />
                      ))}
                    </div>
                    <div style={{ marginTop: 16 }}>
                      <button type="button" className="qs-btn-outline" onClick={() => setQShowEditor(v => !v)}>
                        {qShowEditor ? 'Hide full text editor' : 'Open full text editor'}
                      </button>
                    </div>
                  </div>
                  <div>
                    <div className="qs-stage-frame">{qReel(250)}</div>
                    <div className="qs-stage-caption">Live overlay preview · {aspectRatio}</div>
                  </div>
                </div>
                {qShowEditor && (
                  <div style={{ marginTop: 20 }}>
                    <TextOverlayEditor
                      layers={textLayers}
                      onChange={setTextLayers}
                      aspectRatio={aspectRatio}
                      onAspectChange={chooseAspect}
                      photoUrl={uploadedImages[0]}
                      values={textVariables}
                      fonts={fonts}
                      onFontsRefresh={onFontsRefresh}
                      brandKit={brandKit}
                      duration={selectedConfig.duration}
                      clipCount={uploadedImages.length || selectedConfig.images}
                      preserveLayerSizesOnAspectChange
                      brandingOverlay={{
                        enabled: branding,
                        photoUrl: qBrandPhoto,
                        logoUrl: qBrandLogo,
                        contactLine: qBrandContactLine,
                        useAvatar: aiTalkingProfile,
                        avatarPhotoUrl: qAvatarPhoto,
                        initial: qBrandInitial,
                      }}
                    />
                  </div>
                )}
              </>)}

              {/* 10 — Review & render */}
              {qStep === 9 && (<>
                <h1 className="qs-h1">One last look.</h1>
                <p className="qs-lede">Check the details before we render your reel. You can edit any step until you press Generate.</p>
                <div className="qs-review-grid">
                  <div className="qs-review-card">
                    <h3>Property <button type="button" onClick={() => goQ(0)}>Edit listing</button></h3>
                    <div className="qs-review-listing">
                      <div className="qs-review-thumb">
                        {uploadedImages[0] && <img src={userFacingPhoto(uploadedImages[0])} alt="" />}
                      </div>
                      <div>
                        <b>{qShortAddress}</b>
                        <span>{qPriceText} · {fields.bedrooms || 0} bed · {fields.bathrooms || 0} bath · {fields.propertyType || 'House'}</span>
                        <span>{qLocationText}</span>
                      </div>
                    </div>
                  </div>
                  <div className="qs-review-card">
                    <h3>Production</h3>
                    {([
                      ['Tier & length', `${tierConfig.label} · ${selectedConfig.duration}s`, 1],
                      ['Format', `${aspectRatio} ${qAspectShort}`, 2],
                      ['Photos', `${uploadedImages.length} photo${uploadedImages.length === 1 ? '' : 's'} tagged`, 3],
                      ['Voiceover', noNarration ? 'Music only' : `${qVoiceName} · ${qLangLabel}`, 4],
                      ['AI Avatar', aiTalkingProfile ? `On (${avatarAddonCredits != null ? `+${avatarAddonCredits} ⚡` : 'priced by script length'})` : 'Off', 5],
                      ['Music', qTrack ? qTrack.name : 'No music', 6],
                      ['Branding', branding ? `${qBrandAgent} on` : 'Off', 7],
                      ['Text overlay', textLayers.length ? qOverlayLabel : 'Off', 8],
                    ] as Array<[string, string, number]>).map(([k, v, s]) => (
                      <div key={k} className="qs-review-row">
                        <span>{k}</span>
                        <span className="rr-val"><b>{v}</b><button type="button" onClick={() => goQ(s)}>Edit</button></span>
                      </div>
                    ))}
                  </div>
                  <div className="qs-review-card">
                    <h3>Credits</h3>
                    <div className="qs-cost-line"><span>{tierConfig.label} · {selectedConfig.duration}-second reel</span><b>{selectedConfig.credits} ⚡</b></div>
                    <div className="qs-cost-line"><span>AI Avatar add-on</span><b>{aiTalkingProfile && avatarAddonCredits != null ? `+${avatarAddonCredits} ⚡` : '0 ⚡'}</b></div>
                    <div className="qs-cost-line"><span>Narration</span><b>{narrationAddonCredits ? `+${narrationAddonCredits} ⚡` : 'Included'}</b></div>
                    <div className="qs-cost-line"><span>Music &amp; overlays</span><b>Included</b></div>
                    <div className="qs-cost-total"><span>Total</span><span className="ct-credits">{totalCredits} ⚡</span></div>
                    <div className="qs-cost-line" style={{ paddingTop: 10 }}><span>Balance after render</span><b>{Math.max(0, qAfter)} ⚡</b></div>
                    <p className="qs-hint" style={{ marginTop: 6 }}>≈ {creditListZar(totalCredits)}. AI Write is charged separately ({creditText(scriptPrice)}) when you use it. A failed render is refunded automatically.</p>
                  </div>
                </div>
                <div className="qs-review-actions">
                  <span className="qs-hint">
                    {qAfter < 0
                      ? `You need ${Math.abs(qAfter)} more credits for this render. Top up on the Credits page.`
                      : `Credits are only used when the render starts. Cancel before it finishes for a full refund. Your balance after render is ${Math.max(0, qAfter)} ⚡.`}
                  </span>
                  {!generating && !clipReview && (
                    <button type="button" className="qs-btn-dark" onClick={requestGenerate}>
                      <span className="spark">✦</span> Generate video · {totalCredits} ⚡
                    </button>
                  )}
                  {generating && (
                    <button type="button" className="qs-btn-outline" onClick={cancelRender} disabled={cancelling}>
                      {cancelling ? 'Cancelling…' : 'Cancel render'}
                    </button>
                  )}
                </div>
                {generating && (
                  <div style={{ marginTop: 16 }}>
                    <RenderProgressBar
                      progress={reelProgress}
                      stage={renderPhase === 'avatar'
                        ? (flashHead.jobStatus === 'processing' ? 'processing' : 'queued')
                        : (renderStatus === 'processing' ? 'processing' : renderStatus === 'queued' ? 'queued' : '')}
                      label={renderPhase === 'avatar'
                        ? 'Step 1 of 2 — rendering your AI avatar'
                        : aiTalkingProfile
                          ? 'Step 2 of 2 — rendering your video with the avatar'
                          : 'Rendering your video reel'}
                    />
                  </div>
                )}
                {!generating && clipReview && (
                  <div style={{ marginTop: 16 }}>
                    <ClipReviewPanel
                      clips={clipReview.clips}
                      rerenderCredits={rerollCredits}
                      busyIndex={rerollingIndex}
                      assembling={assemblingReview}
                      cancelling={cancelling}
                      onRerender={handleRerender}
                      onAssemble={assembleReviewedReel}
                      onCancel={cancelReviewedRender}
                    />
                  </div>
                )}
                {aiTalkingProfile && !generating && avatarAddonCredits == null && (
                  <div className="qs-callout warn">The voiceover script is over the {FLASHHEAD_MAX_SECONDS}s AI Avatar cap (~{Math.floor(FLASHHEAD_MAX_SECONDS * NARRATION_WORDS_PER_SEC)} words) — shorten it on the Voiceover step or switch the avatar off.</div>
                )}
                {!generating && lastRenderUrl && (
                  <div style={{ marginTop: 18 }}>
                    <div className="qs-review-card" style={{ padding: 0, overflow: 'hidden', background: '#000' }}>
                      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                      <video controls playsInline src={lastRenderUrl} style={{ width: '100%', maxHeight: 420, display: 'block' }} aria-label="Rendered video preview" />
                    </div>
                    <div style={{ display: 'flex', gap: 10, marginTop: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                      <button type="button" className="qs-btn-dark" onClick={() => setShareOpen(true)}><Share2 className="w-4 h-4" /> Share to social media</button>
                      <button type="button" className="qs-btn-outline" onClick={() => { setLastRenderUrl(null); setShareOpen(false); toast.info('Finished video cleared from this page — it stays in Projects', 'Review'); }}>Clear video</button>
                      <span className="qs-hint">Your reel is kept for {RETENTION_DAYS} days — download it from the share sheet to keep it.</span>
                    </div>
                  </div>
                )}
                <div className="qs-callout"><b>After you press Generate:</b> you will see live progress, then a player to preview, download and share your reel. A rendered video stays in Projects.</div>
              </>)}
            </section>
          </main>

          {/* Live preview */}
          <aside className="qs-side" aria-label="Live reel preview">
            <div className="qs-side-card">
              <h3>Live reel preview</h3>
              <p className="qs-side-sub">Updates as you fill in the details. {qDescriptor} shows as the first frame.</p>
              <div className="qs-reel-frame">
                <div className="qs-reel-shell">
                  {qReel(300)}
                  <button type="button" className="qs-reel-play" onClick={() => setQPreviewOpen(true)} aria-label="Open full reel preview">▶</button>
                </div>
              </div>
              <div className="qs-summary">
                <div className="qs-summary-row"><span>Tier</span><b>{tierConfig.label}</b></div>
                <div className="qs-summary-row"><span>Length</span><b>{selectedConfig.duration} seconds</b></div>
                <div className="qs-summary-row"><span>Format</span><b>{aspectRatio} · {qAspectShort}</b></div>
                <div className="qs-summary-row"><span>Photos</span><b>{uploadedImages.length} of {selectedConfig.images}</b></div>
                <div className="qs-summary-row"><span>Voice</span><b>{noNarration ? 'Music only' : `${qVoiceName} · ${qLangLabel}`}</b></div>
                <div className="qs-summary-row"><span>Extras</span><b>{qExtrasSummary}</b></div>
                <div className="qs-summary-row"><span>Text overlay</span><b>{textLayers.length ? qOverlayLabel : 'None'}</b></div>
                <div className="qs-summary-row total"><span>Credits</span><b>{totalCredits} ⚡</b></div>
              </div>
              <div className="qs-side-note">Your draft is private to your account. You can edit every step until you press Generate.</div>
            </div>
          </aside>
        </div>

        {/* Bottom dock */}
        <div className="qs-dock">
          <div className="qs-dock-inner">
            <div className="qs-dock-meta">
              You are on <b>{QUIET_STEPS[qStep].label}</b> · Step {qStep + 1} of {QUIET_STEPS.length} · Draft saved
            </div>
            <div className="qs-dock-actions">
              <button type="button" className="qs-btn-ghost" onClick={() => goQ(qStep - 1)} disabled={qStep === 0 || langBusy}>← Back</button>
              {qStep < QUIET_STEPS.length - 1 && (
                <button type="button" className="qs-btn-ghost" onClick={() => toast.success('Draft saved')}>Save draft</button>
              )}
              {qStep < QUIET_STEPS.length - 1 ? (
                <button
                  type="button"
                  className="qs-btn-dark"
                  onClick={nextQ}
                  disabled={langBusy || (qStep === 3 && (uploadedImages.length === 0 || qPhotosMissingMeta > 0))}
                  title={qStep === 3 && uploadedImages.length === 0
                    ? 'Add at least one property photo to continue'
                    : qStep === 3 && qPhotosMissingMeta > 0
                      ? `Tag every photo with a room type and a camera move — ${qPhotosMissingMeta} still untagged`
                      : undefined}
                >
                  <span className="spark">✦</span> {QUIET_NEXT_LABEL[qStep]}
                </button>
              ) : (
                <button type="button" className="qs-btn-dark" onClick={requestGenerate} disabled={generating}>
                  <span className="spark">✦</span> {generating ? 'Rendering…' : `Generate video · ${totalCredits} ⚡`}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Full preview modal */}
        {qPreviewOpen && (
          <div className="qs-modal-scrim" onClick={e => { if (e.target === e.currentTarget) setQPreviewOpen(false); }}>
            <div className="qs-modal-card" role="dialog" aria-modal="true" aria-label="Reel preview">
              <button type="button" className="qs-modal-close" onClick={() => setQPreviewOpen(false)} aria-label="Close preview">×</button>
              <div className="qs-preview-grid">
                <div className="qs-modal-stage">{qReel(420)}</div>
                <div>
                  <p className="qs-eyebrow" style={{ marginBottom: 8 }}><span className="qs-dot" /> Full preview</p>
                  <h3 className="qs-modal-title">{qShortAddress}</h3>
                  <p className="qs-modal-sub">A {selectedConfig.duration}-second {tierConfig.label} reel · {aspectRatio} {qAspectShort}</p>
                  <div style={{ display: 'grid', gap: 7, borderTop: '1px solid var(--qs-line-2)', borderBottom: '1px solid var(--qs-line-2)', padding: '11px 0', margin: '12px 0' }}>
                    <div className="qs-summary-row"><span>Tier</span><b>{tierConfig.label} · {selectedConfig.duration}s</b></div>
                    <div className="qs-summary-row"><span>Format</span><b>{aspectRatio} {qAspectShort}</b></div>
                    <div className="qs-summary-row"><span>Photos</span><b>{uploadedImages.length} tagged</b></div>
                    <div className="qs-summary-row"><span>Voice</span><b>{noNarration ? 'Music only' : `${qVoiceName} · ${qLangLabel}`}</b></div>
                    <div className="qs-summary-row"><span>Extras</span><b>{qExtrasSummary}</b></div>
                    <div className="qs-summary-row"><span>Text overlay</span><b>{textLayers.length ? qOverlayLabel : 'None'}</b></div>
                  </div>
                  <p className="qs-hint" style={{ marginBottom: 12 }}>This is a visual preview of the layout. The final reel renders with motion, voiceover and music.</p>
                  <button type="button" className="qs-btn-outline" onClick={() => setQPreviewOpen(false)}>Back to studio</button>
                </div>
              </div>
            </div>
          </div>
        )}

        {shareSheet}
      </div>
    );
}
