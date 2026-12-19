import { Link } from 'react-router-dom';
import { ShareSheet } from './ui';
import BrandingOverlay from './BrandingOverlay';
import { brandingCssVars, type AspectRatio } from '../../lib/textTemplates';
import { useState, useEffect, useRef, type CSSProperties } from 'react';
import { useCredit } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ORIENTATIONS, RETENTION_DAYS, ORIENTATION_PHOTO_TIP } from '../lib/constants';
import { PropReelAPI, useUploadWait } from '../lib/api';
import { drainBacklog, enqueueImagesForAI, uploadStatusText, useUploadQueue } from '../lib/uploadQueue';
import { guardAIRender } from '../lib/aiDisclaimer';
import { useStudioDraft, studioDraftKey } from '../lib/studioDrafts';
import { useRepairDraftPhotos } from '../lib/repairDraftPhotos';
import { useReorderable } from '../lib/reorder';
import { type PhotoMeta, movesForRoomType, CAMERA_MOVE_LABEL, ROOM_TYPE_LABEL } from '../../lib/videoPrompts';
import { buildBudgetCameraPayload } from '../../lib/budgetVideoPrompts';
import { TIERS as VIDEO_TIERS } from '../../lib/videoTiers';
import { playRenderComplete } from '../lib/renderSound';
import { useRenderProgress, typicalVideoSeconds } from '../lib/useRenderProgress';
import { rerenderClipCredits } from '../../lib/renderPricing';
import { pollRenderJob, pollRerender, type RenderClip } from '../lib/renderPoll';
import ClipReviewPanel from './ClipReviewPanel';
import RenderProgressBar from './RenderProgressBar';
import { QuietDock, QuietRail } from './QuietChrome';
import { Share2, X } from 'lucide-react';
import CreditAmount from './CreditAmount';
import { track } from '../lib/analytics';
import { workerHeaders, jobHeaders } from '../lib/workerAuth';
import { RENDER_ENDPOINT } from '../lib/renderEndpoint';
// ═══════════════════════════════════════════════════════════════════════════
// BUDGET AI VIDEO — the gentle-motion tier (MiniMax Hailuo-02 standard)
// ═══════════════════════════════════════════════════════════════════════════
// A second, slimmer render studio on the SAME pipeline as VideoTab, pinned
// to the BUDGET tier only: 512p or 768p generation, 30s from 6 photos, and
// deliberately NO voiceover step, NO AI Avatar step and NO listing-details
// form (they exist to ground a narration budget never has). The gentleness
// promise is stated before credits can be spent — page subtitle, the amber
// box on Step 1, and the config cards — because calmer motion IS the tier's
// product decision, not a side effect. Per-photo camera prompts come from
// lib/budgetVideoPrompts.ts and ride the request's `image_prompts` field,
// which the worker's AI path consumes with precedence over its A/B/C deck.
const BUDGET_TIER_ID = 'BUDGET';

export function BudgetVideoTab() {
  const { user, refundCredits, refresh } = useCredit();
  const toast = useToast();
  const uploadWait = useUploadWait();
  const uploadQueue = useUploadQueue('budget');
  // The single tier this studio renders — catalog-driven so its prices can
  // never drift from the job_token charge (lib/videoTiers → lib/renderPricing).
  const budgetTier = VIDEO_TIERS.find(t => t.id === BUDGET_TIER_ID);
  const [configIndex, setConfigIndex] = useState(0);
  // Config-level resolution: the two cards ARE the 512p/768p choice — the
  // only tier where the agent picks fal resolution instead of duration.
  const selectedConfig = budgetTier?.configurations[configIndex];
  const [orientation, setOrientation] = useState('LANDSCAPE');
  const [branding, setBranding] = useState(true);
  // The default Agent Branding profile drives the initial toggle state
  useEffect(() => {
    const def = user?.agentProfiles?.find(p => p.isDefault);
    if (def && typeof def.includeBranding === 'boolean') setBranding(def.includeBranding);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.agentProfiles]);
  const [selectedMusic, setSelectedMusic] = useState<string | null>(null);
  const [musicTracks, setMusicTracks] = useState<Array<{ id: string; name: string; genre: string; url: string }>>([]);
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

  const [musicPreviewError, setMusicPreviewError] = useState<string | null>(null);
  const musicRetryRef = useRef(false);
  const [musicPlaying, setMusicPlaying] = useState<string | null>(null);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);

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

  const stopMusicSample = () => {
    if (musicAudioRef.current) {
      musicAudioRef.current.onended = null;
      musicAudioRef.current.onerror = null;
      musicAudioRef.current.pause();
      musicAudioRef.current = null;
    }
    setMusicPlaying(null);
  };
  const playMusicSample = (url: string) => {
    if (musicPlaying === url) { stopMusicSample(); return; }
    stopMusicSample();
    setMusicPreviewError(null);
    musicRetryRef.current = false;
    const a = new Audio(url);
    musicAudioRef.current = a;
    setMusicPlaying(url);
    a.onended = () => {
      if (musicAudioRef.current === a) { musicAudioRef.current = null; setMusicPlaying(null); }
    };
    a.onerror = () => {
      if (musicAudioRef.current === a) { musicAudioRef.current = null; setMusicPlaying(null); }
      if (musicRetryRef.current) {
        setMusicPreviewError('This track could not be played. Pick another track, or try again in a moment.');
        return;
      }
      musicRetryRef.current = true;
      setMusicPreviewError('Refreshing the preview link…');
      void loadMusicTracks().then(() => setMusicPreviewError('Preview link refreshed — press play again.'));
    };
    void a.play().catch(() => {
      if (musicAudioRef.current === a) { musicAudioRef.current = null; setMusicPlaying(null); }
      setMusicPreviewError('Tap play again to hear the sample');
    });
  };

  useEffect(() => {
    void loadMusicTracks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // `step` is declared further down the component, so this effect carries no
  // dependency array — referencing it there would hit the temporal dead zone.
  // A ref keeps it to exactly one re-sign per arrival on the music step.
  const onMusicStepRef = useRef(false);
  useEffect(() => {
    if (step !== 3) {
      onMusicStepRef.current = false;
      return;
    }
    if (onMusicStepRef.current) return;
    onMusicStepRef.current = true;
    musicRetryRef.current = false;
    setMusicPreviewError(null);
    void loadMusicTracks();
  });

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
  // Separate IndexedDB drafts from the main wizard — an agent drafting a
  // budget reel and a cinematic reel in one session never cross-contaminate.
  const [uploadedImages, setUploadedImages] = useStudioDraft<string[]>(studioDraftKey(user?.id, 'budget:images'), []);
  const draftKey = studioDraftKey(user?.id, 'budget:images');
  const budgetPhotoRepair = useRepairDraftPhotos(draftKey, uploadedImages, setUploadedImages);
  const userFacingPhoto = (src: string) => budgetPhotoRepair.display[src] || src;
  const budgetOrder = useReorderable(setUploadedImages);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [photoDrag, setPhotoDrag] = useState(false);
  const photosInputRef = useRef<HTMLInputElement>(null);
  // Per-photo (roomType, move) tags — the same taxonomy the main Photos step
  // speaks, but resolved through the GENTLE prompt library. Gates leaving the
  // Photos step exactly like VideoTab's does.
  const [photoMeta, setPhotoMeta] = useStudioDraft<Record<string, PhotoMeta>>(studioDraftKey(user?.id, 'budget:photoMeta'), {});
  const setPhotoMetaFor = (url: string, patch: Partial<PhotoMeta>) =>
    setPhotoMeta(prev => {
      const prior = prev[url];
      // Explicit precedence (patch > existing > default) — see VideoTab's
      // identical helper for why object-spread was wrong here.
      const roomType = patch.roomType ?? prior?.roomType ?? 'interior';
      const move = patch.move ?? prior?.move ?? 'in';
      // 2026-10-29: day→night drift defaults ON — the deck's historic
      // behaviour — so a draft saved before the toggle renders unchanged.
      const dayToNight = patch.dayToNight ?? prior?.dayToNight ?? true;
      return { ...prev, [url]: { roomType, move, dayToNight } };
    });
  // Seed the visible default tags (Interior, Zoom in, Day → Night) for every
  // uploaded photo, so the step gate and the gentle camera prompts agree with
  // what the buttons show without needing a click first.
  useEffect(() => {
    const missing = uploadedImages.filter(u => !photoMeta[u]);
    if (!missing.length) return;
    setPhotoMeta(prev => {
      const next = { ...prev };
      let changed = false;
      for (const u of missing) {
        if (!next[u]) { next[u] = { roomType: 'interior', move: 'in', dayToNight: true }; changed = true; }
      }
      return changed ? next : prev;
    });
  }, [uploadedImages, photoMeta, setPhotoMeta]);
  // Backlog drain — photos uploaded while this route was unmounted land here.
  useEffect(() => {
    const urls = drainBacklog('budget');
    if (urls.length) setUploadedImages(prev => [...prev, ...urls].slice(0, selectedConfig?.images ?? 5));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploadQueue, setUploadedImages]);
  const handlePhotos = (list: FileList | null) => {
    if (!list || !list.length) return;
    const room = (selectedConfig?.images ?? 5) - uploadedImages.length - uploadQueue.pending;
    if (room <= 0) {
      toast.error(`A budget reel takes ${selectedConfig?.images ?? 5} photos — remove one first`, 'Photo limit reached');
      return;
    }
    setUploadingPhotos(true);
    enqueueImagesForAI(list, user?.id, room, {
      scope: 'budget',
    }).finally(() => {
      setUploadingPhotos(false);
      if (photosInputRef.current) photosInputRef.current.value = '';
    });
  };
  const [generating, setGenerating] = useState(false);
  const [lastRenderUrl, setLastRenderUrl] = useState<string | null>(null);
  const [renderStatus, setRenderStatus] = useState('');
  // Cancel plumbing — same refs-as-flags contract as VideoTab's poll loop.
  const cancelRequestedRef = useRef(false);
  const recordIdRef = useRef<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  // Elapsed-vs-typical progress — budget is always 30s, but the helper
  // scales with clip count so the bar's expectation tracks the real job.
  const reelProgress = useRenderProgress(typicalVideoSeconds(uploadedImages.length || 1));
  // ── PER-CLIP REVIEW (Option 2, 2026-10-23) — same gate as the main tab.
  // The worker parks AI-tier renders at `clips_ready`; the panel re-rolls
  // bad clips (paid per clip) and only then stitches the reel.
  const [clipReview, setClipReview] = useState<{ recordId: string; clips: RenderClip[]; projectId?: string } | null>(null);
  const [rerollingIndex, setRerollingIndex] = useState<number | null>(null);
  const [assemblingReview, setAssemblingReview] = useState(false);

  // No avatar phase exists here (budget has no add-on), so cancel is one
  // worker call — the poll loop stops on its next tick and the catch path
  // refunds whatever actually landed.
  const cancelRender = async () => {
    if (cancelRequestedRef.current) return;
    cancelRequestedRef.current = true;
    setCancelling(true);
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

  // ── PER-CLIP REVIEW actions (Option 2, budget) ────────────────────────
  const rerollCredits = rerenderClipCredits(BUDGET_TIER_ID, configIndex);

  /** Budget twin of VideoTab's finalize: player + READY row + fanfare. */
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
    toast.success('Budget reel rendered successfully!', 'Render Complete');
  };

  /** Shared verdict for "the job left the review without us" — mirrors
   *  VideoTab's handleReviewEnded exactly (finalize / fail+refund / still
   *  parked at `clips_ready`), so both tabs behave the same. */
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

  /** Re-roll ONE budget clip: paid mint → /rerender_clip → bounded marker
   *  watch. Non-success refunds the charge; the old clip always stays. */
  const handleRerender = async (index: number, promptOverride?: string) => {
    if (!clipReview || rerollingIndex !== null || assemblingReview) return;
    const { recordId, clips, projectId: pid } = clipReview;
    const previous = clips[index]?.rerendered_at;
    setRerollingIndex(index);
    let charged = false;
    try {
      const mint = await jobHeaders('rerender', {
        tier: BUDGET_TIER_ID,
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
        track('clip_rerolled', { tier: BUDGET_TIER_ID, clip_index: index });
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

  /** Assemble the reviewed clips (free — the render charge paid for this
   *  reel) and poll through the SAME shared loop. The tab's Cancel button
   *  works during assembly via cancelRequestedRef. */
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
      track('render_assembled', { tier: BUDGET_TIER_ID });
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

  /** Cancel from the review panel — worker cancel, FAILED row, render charge
   *  refunded (re-roll charges stand: those fal calls really ran). */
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

  const generateReel = async () => {
    if (!budgetTier || !selectedConfig) return;
    if (uploadedImages.length === 0) {
      toast.error('Add at least one property photo on the Photos step first', 'Photos needed');
      return;
    }
    setGenerating(true);
    reelProgress.start();
    const recordId = `pr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    recordIdRef.current = recordId;
    cancelRequestedRef.current = false; // the flag belongs to THIS render only
    setCancelling(false);
    // Hoisted out of the try: the catch path fails the project record so the
    // nightly reaper (PROCESSING rows only) can never refund it a second time.
    let projectId: string | null = null;
    let wasCancelled = false;
    // Refund only if THIS deduction actually landed — a mint that failed
    // (not enough credits) must not add credits to the balance.
    let charged = false;

    try {
      // 1) Project record first — a budget reel is still a real render row.
      if (user) {
        try {
          const project = await PropReelAPI.createProject({
            userId: user.id,
            title: 'Budget Property Video',
            status: 'PROCESSING',
            videoTier: BUDGET_TIER_ID,
            durationSeconds: selectedConfig.duration,
            jobId: recordId,
            creditsSpent: selectedConfig.credits,
          } as any);
          projectId = project.id;
        } catch { /* non-fatal — render can still proceed */ }
      }

      // 2) Pay at mint time: the server prices from lib/videoTiers' BUDGET
      //    configs (20⚡ 512p / 34⚡ 768p) and hands back a single-use token
      //    the worker refuses to render without.
      const usePool = (user?.agencyPoolCredits ?? 0) > 0;
      const jobToken = await jobHeaders('render', {
        tier: BUDGET_TIER_ID,
        configIndex,
        metadata: { tier: BUDGET_TIER_ID, duration: selectedConfig.duration, recordId },
        pool: usePool ? 'agency' : 'personal',
      });
      charged = true;
      void refresh(); // the balance display — the charge landed server-side

      const brandProfile = user?.agentProfiles?.find(p => p.isDefault) || user?.agentProfiles?.[0];
      const contactLine = brandProfile
        ? [brandProfile.fullName, brandProfile.phone, brandProfile.email].filter(Boolean).join(' · ')
        : '';
      const hostedPhoto = brandProfile?.photoUrl && !brandProfile.photoUrl.startsWith('data:') ? brandProfile.photoUrl : undefined;
      const brandingPayload = branding ? {
        photo_url: hostedPhoto,
        logo_url: brandProfile?.logoUrl || undefined,
        contact_line: contactLine || undefined,
      } : undefined;

      // 3) Start the async render job (bounded — a hung POST on a Modal cold
      //    container used to leave the spinner in dead-air for the deadline).
      if (cancelRequestedRef.current) { wasCancelled = true; throw new Error('Render cancelled'); }
      const START_TIMEOUT_MS = 45_000;
      let response: Response;
      try {
        response = await fetch(`${RENDER_ENDPOINT}/render_video`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...jobToken },
          body: JSON.stringify({
            record_id: recordId,
            tier: BUDGET_TIER_ID,
            config_index: configIndex,
            orientation,
            images: uploadedImages,
            // The gentle prompts ride `image_prompts` — the field the worker's
            // AI path reads (prompt per image, precedence over its deck).
            // photo_meta in that request model carries roomType/move, NOT
            // prompt text, so it is deliberately not sent here.
            image_prompts: buildBudgetCameraPayload(uploadedImages, photoMeta),
            // Silent by design: no voiceover, no avatar — but a selected
            // music track still beds under the cuts (the worker mixes it
            // for silent AI reels).
            voiceover_text: '',
            include_agent_branding: branding,
            audio: false,
            // PER-CLIP REVIEW (Option 2): pause at `clips_ready` before
            // assembly so the agent watches and re-rolls each clip.
            review: true,
            music_url: (await freshMusicUrl()) || undefined,
            branding: brandingPayload,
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
        throw new Error(err.detail || 'Failed to start budget video generation');
      }

      const result = await response.json();
      track('render_started', { tier: BUDGET_TIER_ID, orientation });      // 4) Poll /render_status until terminal (the worker may still answer
      // synchronously for a finished job). One shared state machine with the
      // main wizard — lib/renderPoll owns the review gate for BOTH tabs.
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
          // PER-CLIP REVIEW GATE (Option 2): clips exist, reel not assembled.
          // The render charge stands (generation happened) — return BEFORE
          // the catch path: no refund, no FAILED row.
          setClipReview({ recordId: result.record_id, clips: outcome.clips, projectId: projectId ?? undefined });
          track('render_review_entered', { tier: BUDGET_TIER_ID });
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

      // 5) Finalize the project record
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
      toast.success('Budget reel rendered successfully!', 'Render Complete');
    } catch (error: any) {
      console.error('Error generating budget video:', error);
      // Fail the record FIRST: the nightly reaper only refunds PROCESSING
      // rows, so once this lands the refund below is the only one that runs.
      if (user && projectId) {
        PropReelAPI.updateProject(user.id, projectId, { status: 'FAILED' }).catch(() => {});
      }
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

  // ── 5-step wizard — the main flow minus voiceover, avatar and listing
  // details (those steps exist only to ground a narration budget never has).
  const WIZARD_STEPS = [
    { id: 'config', label: 'Resolution & Price' },
    { id: 'orientation', label: 'Orientation' },
    { id: 'photos', label: 'Photos' },
    { id: 'extras', label: 'Music & Branding' },
    { id: 'render', label: 'Render' },
  ];
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (step !== 3) stopMusicSample();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);
  useEffect(() => () => stopMusicSample(), []);
  // Every photo must carry room type + camera move before rendering, same
  // gate as the main wizard — the gentle prompts are per-photo by design.
  // Missing tags mean the visible defaults (Interior, Zoom in, Day → Night),
  // which buildBudgetCameraPayload already renders with — so only a partial
  // tag entry can block the step.
  const photosMissingMeta = step === 2
    ? uploadedImages.filter(u => { const m = photoMeta[u]; return m && (!m.roomType || !m.move); }).length
    : 0;
  const canNext = step !== 2 || (uploadedImages.length > 0 && photosMissingMeta === 0);
  const nextStep = () => { if (step < WIZARD_STEPS.length - 1 && canNext) setStep(step + 1); };
  const prevStep = () => setStep(s => Math.max(0, s - 1));

  if (!budgetTier || !selectedConfig) {
    return <p className="text-sm text-ink-400">The Budget tier is missing from the price catalog — please reload the page. If it persists, contact support.</p>;
  }

  // Quiet Studio skin (/budget-video): same warm light workspace, rail, live
  // preview and dock as the main Quiet Studio.
  const qStep = WIZARD_STEPS[step];
    const qArc = orientation === 'PORTRAIT' ? '9 / 16' : orientation === 'SQUARE' ? '1 / 1' : '16 / 9';
    const qAspect: AspectRatio = orientation === 'PORTRAIT' ? '9:16' : orientation === 'SQUARE' ? '1:1' : '16:9';
    const budgetBrandProfile = user?.agentProfiles?.find(p => p.isDefault) || user?.agentProfiles?.[0];
    const budgetBrandAgent = budgetBrandProfile?.fullName || user?.fullName || 'Your name';
    const budgetBrandPhoto = budgetBrandProfile?.photoUrl || user?.avatarUrl || null;
    const budgetBrandLogo = budgetBrandProfile?.logoUrl || null;
    const budgetBrandContact = budgetBrandProfile
      ? [budgetBrandProfile.fullName || user?.fullName, budgetBrandProfile.phone, budgetBrandProfile.email].filter(Boolean).join(' · ')
      : '';
    const budgetBrandInitial = (budgetBrandAgent || 'A').charAt(0).toUpperCase();
    const budgetRatio = qAspect === '9:16' ? 9 / 16 : qAspect === '1:1' ? 1 : 16 / 9;
    const budgetReelStyle: CSSProperties = {
      aspectRatio: qArc,
      maxHeight: 300,
      width: budgetRatio < 1 ? `${Math.round(300 * budgetRatio)}px` : '100%',
      maxWidth: `${Math.round(300 * budgetRatio)}px`,
      ...brandingCssVars(qAspect),
    };
    const qNextLabel = ['Continue to orientation', 'Continue to photos', 'Continue to extras', 'Continue to render'];
    const lowCredits = (user?.credits ?? 0) < selectedConfig.credits && !((user?.agencyPoolCredits ?? 0) > 0);
    return (
      <div className="quiet-studio">
        <div className="qs-layout">
          <QuietRail
            title="Build your reel"
            steps={WIZARD_STEPS}
            current={step}
            onSelect={i => { if (!generating) setStep(i); }}
          />

          <main className="qs-stage">
            <section className="qs-pane" key={step}>
              <div className="qs-eyebrow">
                <span className="qs-dot" /> Step {String(step + 1).padStart(2, '0')} of {WIZARD_STEPS.length} · {qStep.label}
              </div>

              {/* 01 — Resolution & price */}
              {step === 0 && (<>
                <h1 className="qs-h1">A calm reel,<br />ready in a minute.</h1>
                <p className="qs-lede">Budget reels use gentle, slower camera motion — no voiceover and no AI avatar. Pick how sharp the source clips should be.</p>
                <div className="qs-callout warn">
                  <b>Gentler motion is the point.</b> Slower and calmer than the Video Generator's cinematic tiers. For bold walk-throughs and fly-throughs, use the <Link to="/quiet-studio" className="qs-tiny-link accent">Video Generator</Link> instead.
                </div>
                <div className="qs-section-head">
                  <span className="h">Resolution &amp; price</span>
                  <span className="muted">Every reel is {selectedConfig.duration}s from {selectedConfig.images} photos</span>
                </div>
                <div className="qs-choice-grid">
                  {budgetTier.configurations.map((config, idx) => (
                    <button
                      key={idx}
                      type="button"
                      aria-pressed={configIndex === idx}
                      onClick={() => setConfigIndex(idx)}
                      className={`qs-choice-card${configIndex === idx ? ' on' : ''}`}
                    >
                      <span className="qs-choice-icon" aria-hidden="true">{idx === 0 ? 'SD' : 'HD'}</span>
                      <span>
                        <b>{config.resolution} · {config.duration}s from {config.images} photos</b>
                        <small>Gentle cinematic motion, no voiceover · <CreditAmount credits={config.credits} /></small>
                        {configIndex === idx && lowCredits && (
                          <small style={{ color: '#b45309', marginTop: 4 }}>
                            You have <CreditAmount credits={user?.credits ?? 0} /> — <Link to="/dashboard/credits" className="qs-tiny-link accent">top up</Link> before rendering.
                          </small>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
                <p className="qs-hint" style={{ marginTop: 10 }}>Budget reels are always {selectedConfig.duration}s from {selectedConfig.images} photos — the only choice is how sharp the source generation is.</p>
              </>)}

              {/* 02 — Orientation */}
              {step === 1 && (<>
                <h1 className="qs-h1">Pick the frame<br />for the room.</h1>
                <p className="qs-lede">Choose the shape of the final reel. The camera prompts stay the same — only the crop changes.</p>
                <div className="qs-choice-grid">
                  {ORIENTATIONS.map(o => (
                    <button
                      key={o.id}
                      type="button"
                      aria-pressed={orientation === o.id}
                      onClick={() => setOrientation(o.id)}
                      className={`qs-choice-card${orientation === o.id ? ' on' : ''}`}
                    >
                      <span className="qs-choice-icon" aria-hidden="true">{o.icon}</span>
                      <span><b>{o.label}</b><small>{o.ratio}</small></span>
                    </button>
                  ))}
                </div>
                {ORIENTATION_PHOTO_TIP[orientation] && (
                  <div className="qs-callout" style={{ marginTop: 14 }}>
                    <b>Photo tip:</b> {ORIENTATION_PHOTO_TIP[orientation].replace(/^Best photos:\s*/i, '')}
                  </div>
                )}
              </>)}

              {/* 03 — Photos + per-photo camera tags */}
              {step === 2 && (<>
                <h1 className="qs-h1">Choose the frames<br />that sell.</h1>
                <p className="qs-lede">Upload up to {selectedConfig.images} photos for a {selectedConfig.duration}-second reel. Tag each one so the AI knows the room and how the camera should move.</p>
                <input
                  ref={photosInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={e => handlePhotos(e.target.files)}
                />
                <div className="qs-section-head">
                  <span className="h">Property photos ({uploadedImages.length} / {selectedConfig.images})</span>
                  {uploadedImages.length > 0 && (
                    <button type="button" className="qs-tiny-link" onClick={() => { setUploadedImages([]); setPhotoMeta({}); }}>Clear all</button>
                  )}
                </div>
                <div className="qs-photo-grid">
                  {uploadedImages.map((src, i) => {
                    const meta = photoMeta[src];
                    return (
                      <div key={src} className={budgetOrder.dragClass(i, 'qs-photo-card')} {...budgetOrder.dragProps(i)}>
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
                              {(['interior', 'exterior'] as const).map(rt => {
                                const selected = (meta?.roomType ?? 'interior') === rt;
                                return (
                                  <button
                                    key={rt}
                                    type="button"
                                    aria-pressed={selected}
                                    aria-label={`${ROOM_TYPE_LABEL[rt]} for photo ${i + 1}`}
                                    onClick={e => { e.stopPropagation(); setPhotoMetaFor(src, { roomType: rt, move: 'in' }); }}
                                    className={`qs-tag-btn${selected ? ' on' : ''}`}
                                  >
                                    {ROOM_TYPE_LABEL[rt]}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                          <div>
                            <span className="qs-tag-label">Camera move</span>
                            <div className="qs-tag-row">
                              {movesForRoomType(meta?.roomType ?? 'interior').map(mv => {
                                const selected = (meta?.move ?? 'in') === mv;
                                return (
                                  <button
                                    key={mv}
                                    type="button"
                                    aria-pressed={selected}
                                    aria-label={`${CAMERA_MOVE_LABEL[mv]} for photo ${i + 1}`}
                                    onClick={e => { e.stopPropagation(); setPhotoMetaFor(src, { move: mv }); }}
                                    className={`qs-tag-btn${selected ? ' on' : ''}`}
                                  >
                                    {CAMERA_MOVE_LABEL[mv]}
                                  </button>
                                );
                              })}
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
                  <b>{photosMissingMeta > 0 ? 'Room and camera tags are required.' : 'Drag to reorder.'}</b>{' '}
                  {photosMissingMeta > 0
                    ? `${photosMissingMeta} photo${photosMissingMeta === 1 ? '' : 's'} still need a room type and a camera move.`
                    : 'The number on each photo shows its order in the reel.'}
                </div>
              </>)}

              {/* 04 — Music & branding */}
              {step === 3 && (<>
                <h1 className="qs-h1">Add music and<br />your brand.</h1>
                <p className="qs-lede">Both are optional. Budget reels have no voiceover, so the track you pick plays under the whole reel.</p>
                <div className="qs-section-head">
                  <span className="h">Enhancements</span>
                  {(branding || selectedMusic) && (
                    <button type="button" className="qs-tiny-link" onClick={() => { setBranding(false); setSelectedMusic(null); stopMusicSample(); }}>Clear both</button>
                  )}
                </div>
                <div className="qs-choice-grid">
                  <button
                    type="button"
                    aria-pressed={branding}
                    onClick={() => setBranding(!branding)}
                    className={`qs-choice-card${branding ? ' on' : ''}`}
                  >
                    <span className="qs-choice-icon" aria-hidden="true">✦</span>
                    <span><b>Agent profile branding</b><small>Profile picture, agency logo and contact details on the reel.</small></span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={!!selectedMusic}
                    disabled={musicTracks.length === 0}
                    onClick={() => setSelectedMusic(selectedMusic ? null : (musicTracks[0]?.url || 'default'))}
                    className={`qs-choice-card${selectedMusic ? ' on' : ''}`}
                  >
                    <span className="qs-choice-icon" aria-hidden="true">♫</span>
                    <span><b>Background music</b><small>{musicTracks.length ? 'A calm track plays under the whole reel.' : 'No tracks available yet.'}</small></span>
                  </button>
                </div>
                <div className="qs-section-head" style={{ marginTop: 18 }}>
                  <span className="h">Background music</span>
                  <span className="muted">Tap play for a sample</span>
                </div>
                {musicTracks.length === 0 ? (
                  <p className="qs-hint">No music tracks available yet — your administrator can upload tracks in Admin → Music Library.</p>
                ) : (
                  <div className="qs-voice-list" role="radiogroup" aria-label="Background music">
                    <div
                      role="radio"
                      aria-checked={!selectedMusic}
                      tabIndex={0}
                      className={`qs-voice-card${!selectedMusic ? ' on' : ''}`}
                      onClick={() => { stopMusicSample(); setSelectedMusic(null); setMusicPreviewError(null); }}
                      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); stopMusicSample(); setSelectedMusic(null); setMusicPreviewError(null); } }}
                    >
                      <span className="qs-voice-ava">∅</span>
                      <span className="qs-voice-info"><b>No music</b><small>Silent reel</small></span>
                    </div>
                    {musicTracks.map(t => {
                      const selected = selectedMusic === t.url;
                      const playing = musicPlaying === t.url;
                      return (
                        <div
                          key={t.id}
                          role="radio"
                          aria-checked={selected}
                          tabIndex={0}
                          className={`qs-voice-card${selected ? ' on' : ''}${playing ? ' playing' : ''}`}
                          onClick={() => { setSelectedMusic(t.url); setMusicPreviewError(null); musicRetryRef.current = false; }}
                          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedMusic(t.url); setMusicPreviewError(null); musicRetryRef.current = false; } }}
                        >
                          <span className="qs-voice-ava">{(t.name[0] || 'M').toUpperCase()}</span>
                          <span className="qs-voice-info"><b>{t.name}</b><small>{t.genre}</small></span>
                          <span className="qs-wave" aria-hidden="true"><i /><i /><i /><i /><i /><i /><i /><i /></span>
                          <button
                            type="button"
                            className="qs-voice-sample"
                            onClick={e => { e.stopPropagation(); playMusicSample(t.url); }}
                            aria-label={`Preview ${t.name}`}
                          >
                            {playing ? '■ Stop' : '▶ Sample'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
                {musicPreviewError && <p className="qs-hint" style={{ marginTop: 8, color: '#b91c1c' }}>{musicPreviewError}</p>}
                <p className="qs-hint" style={{ marginTop: 8 }}>The selected track plays under the whole reel. Music tracks are managed by administrators.</p>
              </>)}

              {/* 05 — Render */}
              {step === 4 && (<>
                <h1 className="qs-h1">Ready to render<br />your reel.</h1>
                <p className="qs-lede">
                  {uploadedImages.length === 0
                  ? `Upload at least one photo on the Photos step to render a ${selectedConfig.duration}-second gentle reel at ${selectedConfig.resolution}.`
                  : `A ${selectedConfig.duration}-second gentle reel from ${uploadedImages.length} photo${uploadedImages.length === 1 ? '' : 's'} at ${selectedConfig.resolution}.`}
                </p>
                <div className="qs-callout">
                  <b>Before you generate:</b> {orientation === 'PORTRAIT' ? 'Portrait 9:16' : orientation === 'SQUARE' ? 'Square 1:1' : 'Landscape 16:9'} · gentle motion, no voiceover or avatar{selectedMusic ? ' · music included' : ''}{branding ? ' · agent branding included' : ''} · <CreditAmount credits={selectedConfig.credits} />.
                </div>
                {!generating && !clipReview && lowCredits && (
                  <div className="qs-callout warn">
                    You have <CreditAmount credits={user?.credits ?? 0} /> — this render costs <CreditAmount credits={selectedConfig.credits} />. <Link to="/dashboard/credits" className="qs-tiny-link accent">Top up</Link> before generating.
                  </div>
                )}
                {!generating && clipReview && (
                  <div className="qs-review-card">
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
                {generating && (
                  <>
                    <RenderProgressBar
                      progress={reelProgress}
                      stage={renderStatus === 'processing' ? 'processing' : renderStatus === 'queued' ? 'queued' : ''}
                      label="Rendering your budget reel"
                    />
                    <button
                      type="button"
                      onClick={cancelRender}
                      disabled={cancelling}
                      className="qs-btn-outline"
                      style={{ marginTop: 10 }}
                    >
                      {cancelling ? 'Cancelling… saving your credits' : 'Cancel render — unused credits come back'}
                    </button>
                  </>
                )}
                {!generating && lastRenderUrl && (
                  <div style={{ marginTop: 16 }}>
                    <div className="qs-review-card" style={{ padding: 0, overflow: 'hidden', background: '#000' }}>
                      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
                      <video controls playsInline src={lastRenderUrl} style={{ width: '100%', maxHeight: 420, display: 'block' }} aria-label="Rendered video preview" />
                    </div>
                    <p className="qs-hint" style={{ marginTop: 8 }}>
                      Your reel is kept for {RETENTION_DAYS} days — download it from the share sheet to keep it.
                    </p>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                      <button type="button" className="qs-btn-dark" onClick={() => setShareOpen(true)}>
                        <Share2 className="w-4 h-4" /> Share to social media
                      </button>
                      <button
                        type="button"
                        className="qs-btn-ghost"
                        onClick={() => { setLastRenderUrl(null); setShareOpen(false); toast.info('Finished video cleared from this page — it stays in Projects', 'Render'); }}
                      >
                        Clear video
                      </button>
                    </div>
                  </div>
                )}
              </>)}
            </section>
          </main>

          {/* Live preview */}
          <aside className="qs-side" aria-label="Live reel preview">
            <div className="qs-side-card">
              <h3>Live reel preview</h3>
              <p className="qs-side-sub">Updates as you choose. Your first photo shows as the first frame.</p>
              <div className="qs-reel-frame">
                <div className="qs-reel-shell" style={{ width: '100%' }}>
                  <div className="qs-reel" style={budgetReelStyle}>
                    {uploadedImages[0]
                      ? <img className="qs-reel-art" src={userFacingPhoto(uploadedImages[0])} alt="" />
                      : <div className="qs-reel-art qs-reel-placeholder" />}
                    <div className="qs-reel-overlay">
                      <div className="qs-ov-safe">
                        <div className="qs-ov-badges">
                          {selectedMusic && <span className="qs-ov-music" title="Music on">♫</span>}
                        </div>
                      </div>
                    </div>
                    <BrandingOverlay
                      enabled={branding}
                      photoUrl={budgetBrandPhoto}
                      initial={budgetBrandInitial}
                      logoUrl={budgetBrandLogo}
                      contactLine={budgetBrandContact}
                    />
                  </div>
                </div>
              </div>
              <div className="qs-summary">
                <div className="qs-summary-row"><span>Resolution</span><b>{selectedConfig.resolution}</b></div>
                <div className="qs-summary-row"><span>Length</span><b>{selectedConfig.duration} seconds</b></div>
                <div className="qs-summary-row"><span>Format</span><b>{orientation === 'PORTRAIT' ? 'Portrait 9:16' : orientation === 'SQUARE' ? 'Square 1:1' : 'Landscape 16:9'}</b></div>
                <div className="qs-summary-row"><span>Photos</span><b>{uploadedImages.length} / {selectedConfig.images}</b></div>
                <div className="qs-summary-row"><span>Extras</span><b>{[selectedMusic ? 'Music' : null, branding ? 'Branding' : null].filter(Boolean).join(' · ') || 'None'}</b></div>
                <div className="qs-summary-row total"><span>Credits</span><b>{selectedConfig.credits} ⚡</b></div>
              </div>
              <div className="qs-side-note">
                Gentle motion, no voiceover. Want a narrated cinematic reel? Open the <Link to="/quiet-studio" className="qs-tiny-link accent">Video Generator</Link>.
              </div>
            </div>
          </aside>
        </div>

        <QuietDock
          meta={<>You are on <b>{qStep.label}</b> · Step {step + 1} of {WIZARD_STEPS.length} · Draft saved</>}
        >
          <button type="button" className="qs-btn-ghost" onClick={prevStep} disabled={step === 0 || generating}>← Back</button>
          {step < WIZARD_STEPS.length - 1 ? (
            <button
              type="button"
              className="qs-btn-dark"
              onClick={nextStep}
              disabled={!canNext}
              title={canNext ? undefined : 'Add and tag at least one photo to continue'}
            >
              <span className="spark">✦</span> {qNextLabel[step]}
            </button>
          ) : !clipReview ? (
            <button
              type="button"
              className="qs-btn-dark"
              onClick={() => guardAIRender(generateReel)}
              disabled={generating || uploadedImages.length === 0}
              title={uploadedImages.length === 0 ? 'Add at least one photo on the Photos step first' : undefined}
            >
              <span className="spark">✦</span> {generating ? 'Rendering…' : `Generate video · ${selectedConfig.credits} ⚡`}
            </button>
          ) : null}
        </QuietDock>

        {shareOpen && lastRenderUrl && (
          <ShareSheet
            videoUrl={lastRenderUrl}
            caption=""
            hashtags={['PropertyForSale', 'SouthAfrica', 'RealEstate']}
            onClose={() => setShareOpen(false)}
          />
        )}
      </div>
    );
}
