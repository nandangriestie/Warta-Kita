/**
 * Pro-Editor Engine for WartaKlip Studio:
 * - Short (<= 60s) vs Long YouTube Documentary (>= 10 min / 600s) duration governance
 * - Non-repeating multi-shot B-roll sequencing (Bossman Mardigu / documentary pacing:
 *   fresh B-roll cut every 5-8s, varied transitions, varied camera presets, zero looping!)
 * - Full HD 1080p / HD 720p export dimension resolver
 * - Animated End-of-Video Logo Outro (pitch-black + neon-green Ruang Kisah Kita sting)
 * - Pro-editor transition overlays (whip-pan, flash-cut, film-wipe, zoom-punch, chapter card)
 */

import type {
  AspectRatio,
  CameraPreset,
  MediaClipAsset,
  SceneTransitionType,
  ScriptSegment,
  SegmentBrollCut,
  VideoFormatMode,
  VideoQualityPreset,
} from '../types';
import { FPS, getTotalFrames } from './studioLogic';
import { buildNarrationIllustrationSpec } from './remotionIllustration';
import { selectPhotorealisticAiPhotos } from './aiPhotoCurator';
import { interpolate, springValue } from './remotionMotion';

export const DEFAULT_OUTRO_LOGO_URL = '/assets/aistudio/KISAH_KITA_LOGO_PODCAST_1_ec95a827.png';
export const DEFAULT_OUTRO_DURATION_SEC = 4.5;
export const SHORT_MIN_SEC = 15;
export const SHORT_MAX_SEC = 60;
export const LONG_MIN_SEC = 600; // 10 minutes minimum for YouTube Long Video
export const LONG_MAX_SEC = 1800; // 30 minutes max

const PRO_TRANSITIONS: SceneTransitionType[] = [
  'zoom-punch',
  'whip-pan',
  'cross-dissolve',
  'flash-cut',
  'film-wipe',
];

const PRO_CAMERAS: CameraPreset[] = ['dynamic', 'closeup', 'wide', 'medium'];

/**
 * Clamps user-selected duration strictly to Short (15-60s) or Long YouTube (600-1800s).
 */
export function clampTargetDuration(mode: VideoFormatMode, requestedSec: number): number {
  const safe = Number.isFinite(requestedSec) ? Math.round(requestedSec) : mode === 'long' ? 600 : 45;
  if (mode === 'short') {
    return Math.max(SHORT_MIN_SEC, Math.min(SHORT_MAX_SEC, safe));
  }
  return Math.max(LONG_MIN_SEC, Math.min(LONG_MAX_SEC, safe));
}

/**
 * Resolves crisp HD/Full HD canvas export dimensions and bitrate for 16:9 and 9:16.
 */
export function getHdExportSpec(
  aspectRatio: AspectRatio,
  quality: VideoQualityPreset = 'fhd1080',
): { width: number; height: number; videoBitsPerSecond: number; label: string } {
  const isVert = aspectRatio === '9:16';
  if (quality === 'hd720') {
    return {
      width: isVert ? 720 : 1280,
      height: isVert ? 1280 : 720,
      videoBitsPerSecond: 5_000_000,
      label: isVert ? 'HD 720×1280' : 'HD 1280×720',
    };
  }
  return {
    width: isVert ? 1080 : 1920,
    height: isVert ? 1920 : 1080,
    videoBitsPerSecond: 8_500_000,
    label: isVert ? 'Full HD 1080×1920' : 'Full HD 1920×1080',
  };
}

/**
 * Returns total timeline frames INCLUDING the trailing Animated Logo Outro when enabled.
 */
export function getOutroFrames(outroEnabled = true, outroDurationSec = DEFAULT_OUTRO_DURATION_SEC): number {
  if (!outroEnabled) return 0;
  const clampedSec = Math.max(2.5, Math.min(8, Number.isFinite(outroDurationSec) ? outroDurationSec : DEFAULT_OUTRO_DURATION_SEC));
  return Math.round(clampedSec * FPS);
}

export function getTotalFramesWithOutro(
  segments: ScriptSegment[],
  outroEnabled = true,
  outroDurationSec = DEFAULT_OUTRO_DURATION_SEC,
): number {
  return getTotalFrames(segments) + getOutroFrames(outroEnabled, outroDurationSec);
}

export interface OutroTimelineState {
  isOutroActive: boolean;
  outroStartFrame: number;
  outroDurationFrames: number;
  outroLocalFrame: number;
  outroProgress: number; // 0..1
}

export function getOutroStateAtFrame(
  segments: ScriptSegment[],
  frame: number,
  outroEnabled = true,
  outroDurationSec = DEFAULT_OUTRO_DURATION_SEC,
): OutroTimelineState {
  const narrativeFrames = getTotalFrames(segments);
  const outroDurationFrames = getOutroFrames(outroEnabled, outroDurationSec);
  if (outroDurationFrames <= 0 || frame < narrativeFrames) {
    return {
      isOutroActive: false,
      outroStartFrame: narrativeFrames,
      outroDurationFrames,
      outroLocalFrame: 0,
      outroProgress: 0,
    };
  }
  const outroLocalFrame = Math.min(outroDurationFrames - 1, Math.max(0, Math.floor(frame - narrativeFrames)));
  return {
    isOutroActive: true,
    outroStartFrame: narrativeFrames,
    outroDurationFrames,
    outroLocalFrame,
    outroProgress: Math.min(1, outroLocalFrame / Math.max(1, outroDurationFrames - 1)),
  };
}

/**
 * Rescales all narrative segment durations proportionally so the COMPLETE video
 * (narrative chapters + Animated Outro Logo) matches the exact requested duration
 * (e.g., 45s Short, 60s Short, 10m00s YouTube Long Video, 15m00s YouTube Long Video).
 */
export function scaleSegmentsToTargetDuration(
  segments: ScriptSegment[],
  formatMode: VideoFormatMode,
  requestedSec: number,
  outroEnabled = true,
  outroDurationSec = DEFAULT_OUTRO_DURATION_SEC,
): ScriptSegment[] {
  if (!segments.length) return segments;
  const targetTotalSec = clampTargetDuration(formatMode, requestedSec);
  const outroSec = outroEnabled ? Math.max(2.5, Math.min(8, outroDurationSec)) : 0;
  const targetNarrativeSec = Math.max(8, targetTotalSec - outroSec);
  const targetNarrativeFrames = Math.round(targetNarrativeSec * FPS);

  const currentFrames = segments.reduce((sum, s) => sum + Math.max(30, s.durationFrames), 0);
  if (currentFrames <= 0) return segments;

  const scale = targetNarrativeFrames / currentFrames;
  let assigned = 0;

  return segments.map((seg, idx) => {
    const isLast = idx === segments.length - 1;
    const minFrames = formatMode === 'long' ? FPS * 18 : FPS * 3;
    const rawFrames = isLast
      ? Math.max(minFrames, targetNarrativeFrames - assigned)
      : Math.max(minFrames, Math.round(seg.durationFrames * scale));
    assigned += rawFrames;
    return {
      ...seg,
      durationFrames: rawFrames,
    };
  });
}

/**
 * Pro-Editor Non-Repeating B-Roll Sequencer:
 * Guarantees NO two consecutive segments OR sub-cuts repeat the same video clip or camera angle.
 * For scenes longer than 8 seconds (and especially 45-75s YouTube Long Documentary chapters),
 * automatically creates dynamic B-roll sub-cuts every 6-8 seconds alternating unique real video clips
 * from the multi-source pool with narration-matched Remotion documentary explainers + varied transitions!
 */
export function buildNonRepeatingBrollSequence(
  segments: ScriptSegment[],
  mediaPool: MediaClipAsset[],
  category = 'Nasional',
): ScriptSegment[] {
  const visualPool = mediaPool.filter(
    (c) => (c.type === 'video' || c.type === 'image') && Boolean(c.url),
  );
  const globalUsedUrls = new Set<string>();
  let lastUrl = '';
  let lastCamera: CameraPreset | null = null;
  let transitionCursor = 0;

  const pickNextTransition = (): SceneTransitionType => {
    const t = PRO_TRANSITIONS[transitionCursor % PRO_TRANSITIONS.length];
    transitionCursor++;
    return t;
  };

  const pickNextCamera = (preferred?: CameraPreset): CameraPreset => {
    if (preferred && preferred !== lastCamera) {
      lastCamera = preferred;
      return preferred;
    }
    const next = PRO_CAMERAS.find((c) => c !== lastCamera) || 'dynamic';
    lastCamera = next;
    return next;
  };

  // Helper: pick an unused visual asset from pool (AI image or video)
  const recentUrls: string[] = [];
  const takeUniquePoolClip = (preferredUrl?: string): MediaClipAsset | null => {
    if (preferredUrl && !globalUsedUrls.has(preferredUrl) && preferredUrl !== lastUrl) {
      const found = visualPool.find((c) => c.url === preferredUrl);
      if (found) {
        globalUsedUrls.add(found.url);
        lastUrl = found.url;
        recentUrls.push(found.url);
        if (recentUrls.length > 5) recentUrls.shift();
        return found;
      }
    }
    const fresh = visualPool.find((c) => !globalUsedUrls.has(c.url) && c.url !== lastUrl);
    if (fresh) {
      globalUsedUrls.add(fresh.url);
      lastUrl = fresh.url;
      recentUrls.push(fresh.url);
      if (recentUrls.length > 5) recentUrls.shift();
      return fresh;
    }
    return null;
  };

  return segments.map((seg, segIdx) => {
    const segSec = Math.max(3, seg.durationFrames / FPS);
    // Cut pace: pro YouTube editors cut every ~6-8 seconds so visuals always stay fresh & engaging
    const desiredCuts =
      segSec <= 8.5 ? 1 : Math.min(10, Math.max(2, Math.round(segSec / 7.5)));

    const cuts: SegmentBrollCut[] = [];
    const baseSpec =
      seg.illustrationSpec ||
      buildNarrationIllustrationSpec({
        category,
        headline: seg.lowerThird,
        narration: seg.narration || seg.caption,
        keyStat: seg.keyStat,
      });

    const fallbackRealPhotos = selectPhotorealisticAiPhotos({
      query: seg.visualQuery || seg.lowerThird || '',
      headline: seg.lowerThird || '',
      narration: seg.narration || seg.caption || '',
      category,
      count: 6,
      excludeUrls: lastUrl ? [lastUrl] : [],
      strictTopicLock: true,
    });

    const pickRealFallbackPhoto = () => {
      const fresh =
        fallbackRealPhotos.find((p) => !recentUrls.includes(p.url) && p.url !== lastUrl) ||
        fallbackRealPhotos.find((p) => p.url !== lastUrl) ||
        fallbackRealPhotos[0];
      if (fresh) {
        lastUrl = fresh.url;
        recentUrls.push(fresh.url);
        if (recentUrls.length > 4) recentUrls.shift();
      }
      return fresh;
    };

    // Cut 0: Primary shot of this segment (preserve Gemini Photo Director's exact narration-matched shot unless empty or adjacent duplicate!)
    let primaryUrl =
      seg.clipType === 'video' || seg.clipType === 'image' ? seg.clipUrl : '';
    let primaryPoster = seg.clipPosterUrl || (seg.clipType === 'image' ? primaryUrl : '');
    let primaryCredit = seg.clipCredit;
    let primaryType: 'video' | 'image' | 'remotion-illustration' =
      seg.clipType === 'video' && primaryUrl ? 'video' : 'image';

    if (!primaryUrl || primaryUrl === lastUrl) {
      const replacement = takeUniquePoolClip() || pickRealFallbackPhoto();
      if (replacement) {
        primaryType = replacement.type === 'video' ? 'video' : 'image';
        primaryUrl = replacement.url;
        primaryPoster = replacement.posterUrl || replacement.url;
        primaryCredit = replacement.credit;
      }
    } else {
      globalUsedUrls.add(primaryUrl);
      lastUrl = primaryUrl;
      recentUrls.push(primaryUrl);
      if (recentUrls.length > 4) recentUrls.shift();
    }

    const segTransition = seg.transitionIn || pickNextTransition();
    const firstCam = pickNextCamera(seg.cameraPreset);

    cuts.push({
      id: `${seg.id}-cut-0`,
      clipType: primaryType,
      clipUrl: primaryUrl,
      clipPosterUrl: primaryPoster,
      clipCredit: primaryCredit,
      transitionIn: segTransition,
      cameraPreset: firstCam,
      illustrationSpec: baseSpec,
    });

    // Additional varied sub-cuts inside longer chapters using real non-repeating photorealistic visuals (ZERO Remotion charts!)
    const sentences = seg.narration
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    for (let c = 1; c < desiredCuts; c++) {
      const subSentence = sentences[c % Math.max(1, sentences.length)] || seg.narration;
      const subSpec = buildNarrationIllustrationSpec({
        category,
        headline: seg.lowerThird,
        narration: subSentence,
        keyStat: c === 1 ? seg.keyStat : undefined,
      });

      const nextPoolClip =
        takeUniquePoolClip() ||
        visualPool.find((v) => !recentUrls.includes(v.url) && v.url !== lastUrl) ||
        visualPool.find((v) => v.url !== lastUrl) ||
        pickRealFallbackPhoto();

      if (nextPoolClip) {
        lastUrl = nextPoolClip.url;
        recentUrls.push(nextPoolClip.url);
        if (recentUrls.length > 5) recentUrls.shift();
        cuts.push({
          id: `${seg.id}-cut-${c}`,
          clipType: nextPoolClip.type === 'video' ? 'video' : 'image',
          clipUrl: nextPoolClip.url,
          clipPosterUrl: nextPoolClip.posterUrl || nextPoolClip.url,
          clipCredit: nextPoolClip.credit,
          transitionIn: pickNextTransition(),
          cameraPreset: pickNextCamera(),
          illustrationSpec: subSpec,
        });
      }
    }

    return {
      ...seg,
      chapterNumber: seg.chapterNumber ?? segIdx + 1,
      clipType: primaryType,
      clipUrl: primaryUrl,
      clipPosterUrl: primaryPoster,
      clipCredit: primaryCredit,
      cameraPreset: firstCam,
      transitionIn: segTransition,
      brollCuts: cuts,
    };
  });
}

export interface ActiveBrollCutState {
  cut: SegmentBrollCut;
  cutIndex: number;
  totalCuts: number;
  cutLocalFrame: number;
  cutDurationFrames: number;
  cutProgress: number; // 0..1
}

/**
 * Resolves the active non-repeating B-roll sub-cut at a given segment localFrame.
 */
export function resolveActiveBrollCut(
  segment: ScriptSegment,
  localFrame: number,
): ActiveBrollCutState {
  const cuts: SegmentBrollCut[] =
    segment.brollCuts && segment.brollCuts.length > 0
      ? segment.brollCuts
      : [
          {
            id: `${segment.id}-cut-0`,
            clipType:
              segment.clipType === 'remotion-illustration' || !segment.clipUrl
                ? 'remotion-illustration'
                : segment.clipType === 'image'
                  ? 'image'
                  : 'video',
            clipUrl: segment.clipUrl || '',
            clipPosterUrl:
              segment.clipPosterUrl || (segment.clipType === 'image' ? segment.clipUrl || '' : ''),
            clipCredit: segment.clipCredit || 'AI Visual · Gemini',
            transitionIn: segment.transitionIn || 'zoom-punch',
            cameraPreset: segment.cameraPreset || 'dynamic',
            illustrationSpec: segment.illustrationSpec,
          },
        ];

  const totalDur = Math.max(30, segment.durationFrames);
  const clamped = Math.max(0, Math.min(totalDur - 1, Math.floor(localFrame)));
  const perCut = totalDur / cuts.length;
  const cutIndex = Math.min(cuts.length - 1, Math.floor(clamped / Math.max(1, perCut)));
  const cutStart = Math.floor(cutIndex * perCut);
  const cutEnd = cutIndex === cuts.length - 1 ? totalDur : Math.floor((cutIndex + 1) * perCut);
  const cutDurationFrames = Math.max(1, cutEnd - cutStart);
  const cutLocalFrame = Math.max(0, clamped - cutStart);

  return {
    cut: cuts[cutIndex],
    cutIndex,
    totalCuts: cuts.length,
    cutLocalFrame,
    cutDurationFrames,
    cutProgress: Math.min(1, cutLocalFrame / Math.max(1, cutDurationFrames - 1)),
  };
}

/**
 * Draws pro-editor documentary transitions (whip-pan, flash-cut, film-wipe, zoom-punch)
 * + Bossman-Mardigu-style subtle cinema vignette & chapter slam badge onto Canvas 2D.
 */
export function drawProEditorTransitionOverlay(
  ctx: CanvasRenderingContext2D,
  opts: {
    width: number;
    height: number;
    transition: SceneTransitionType;
    cutLocalFrame: number;
    segLocalFrame: number;
    chapterNumber?: number;
    chapterLabel?: string;
    accentColor: string;
    isVertical: boolean;
  },
): void {
  const { width: W, height: H, transition, cutLocalFrame, segLocalFrame, accentColor, isVertical } = opts;

  // 1. Subtle Documentary Cinema Vignette (professional color-graded editorial depth)
  ctx.save();
  const vig = ctx.createRadialGradient(
    W * 0.5,
    H * 0.5,
    Math.min(W, H) * 0.34,
    W * 0.5,
    H * 0.5,
    Math.max(W, H) * 0.72,
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(2,6,23,0.38)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // 2. Crisp Pro-Editor Cut Transition Accent (first 11 frames of each sub-cut)
  if (cutLocalFrame >= 0 && cutLocalFrame <= 11) {
    const t = cutLocalFrame / 11; // 0..1
    const fade = Math.max(0, 1 - t);
    ctx.save();

    if (transition === 'flash-cut') {
      // Warm documentary lens-flare / film-burn flash cut
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, `rgba(255, 245, 220, ${fade * 0.42})`);
      grad.addColorStop(0.5, `rgba(245, 158, 11, ${fade * 0.24})`);
      grad.addColorStop(1, `rgba(255, 255, 255, ${fade * 0.32})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    } else if (transition === 'whip-pan') {
      // Horizontal motion-blur speed streaks sweeping across frame
      const sweepX = interpolate(t, [0, 1], [-W * 0.25, W * 1.15]);
      const bandW = W * 0.32;
      const g = ctx.createLinearGradient(sweepX - bandW, 0, sweepX + bandW, 0);
      g.addColorStop(0, 'rgba(15, 23, 42, 0)');
      g.addColorStop(0.5, `rgba(248, 250, 252, ${fade * 0.28})`);
      g.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = `rgba(255, 255, 255, ${fade * 0.34})`;
      ctx.lineWidth = Math.max(1.5, H * 0.0025);
      for (let i = 0; i < 7; i++) {
        const y = (H / 8) * (i + 1);
        ctx.beginPath();
        ctx.moveTo(sweepX - bandW * 0.7, y);
        ctx.lineTo(sweepX + bandW * 0.7, y);
        ctx.stroke();
      }
    } else if (transition === 'film-wipe') {
      // Sleek angled broadcast editorial shutter wipe
      const wipeX = interpolate(t, [0, 1], [0, W * 1.25]);
      ctx.fillStyle = `rgba(2, 6, 23, ${fade * 0.78})`;
      ctx.beginPath();
      ctx.moveTo(wipeX, 0);
      ctx.lineTo(W, 0);
      ctx.lineTo(W, H);
      ctx.lineTo(wipeX - W * 0.14, H);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = accentColor || '#e11d48';
      ctx.lineWidth = Math.max(3, W * 0.004);
      ctx.beginPath();
      ctx.moveTo(wipeX, 0);
      ctx.lineTo(wipeX - W * 0.14, H);
      ctx.stroke();
    } else if (transition === 'cross-dissolve') {
      // Smooth cinema dip-dissolve
      ctx.fillStyle = `rgba(2, 6, 23, ${fade * 0.55})`;
      ctx.fillRect(0, 0, W, H);
    } else {
      // zoom-punch: subtle dark edge-impact pulse
      ctx.strokeStyle = `rgba(255, 255, 255, ${fade * 0.22})`;
      ctx.lineWidth = Math.max(4, W * 0.008) * fade;
      ctx.strokeRect(4, 4, W - 8, H - 8);
    }
    ctx.restore();
  }

  // 3. Bossman-Mardigu / Pro Documentary Chapter Slam Pill (shows cleanly on frames 4..58 of a new chapter)
  if (opts.chapterNumber && opts.chapterLabel && segLocalFrame >= 2 && segLocalFrame <= 64) {
    const enter = springValue(segLocalFrame - 2, FPS, { damping: 14, stiffness: 190 });
    const exit = segLocalFrame > 48 ? Math.max(0, 1 - (segLocalFrame - 48) / 16) : 1;
    const alpha = Math.min(1, enter) * exit;
    if (alpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = alpha;
      const scaleF = W / (isVertical ? 540 : 960);
      const numText = String(opts.chapterNumber).padStart(2, '0');
      const labelText = opts.chapterLabel.slice(0, 26).toUpperCase();
      const fontSize = Math.round((isVertical ? 11 : 12) * scaleF);
      ctx.font = `800 ${fontSize}px sans-serif`;
      const textW = ctx.measureText(`${numText} · ${labelText}`).width;
      const padX = Math.round(12 * scaleF);
      const boxH = Math.round(24 * scaleF);
      const boxW = Math.min(W * 0.65, textW + padX * 2 + Math.round(8 * scaleF));
      const x = Math.round(18 * scaleF) - (1 - enter) * Math.round(20 * scaleF);
      const y = Math.round((isVertical ? 102 : 76) * scaleF);

      ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
      ctx.beginPath();
      ctx.roundRect(x, y, boxW, boxH, Math.round(5 * scaleF));
      ctx.fill();

      ctx.fillStyle = accentColor || '#e11d48';
      ctx.fillRect(x, y, Math.round(4 * scaleF), boxH);

      ctx.fillStyle = '#f8fafc';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${numText} · ${labelText}`, x + padX, y + boxH / 2);
      ctx.restore();
    }
  }
}

/**
 * Draws the Animated End-of-Video Logo Outro (Ruang Kisah Kita black + neon-green sting)
 * identically onto BOTH live preview Canvas 2D AND Full HD MP4/WebM export!
 */
export function drawAnimatedOutroLogo(
  ctx: CanvasRenderingContext2D,
  opts: {
    width: number;
    height: number;
    outroLocalFrame: number;
    outroDurationFrames: number;
    outroProgress: number; // 0..1
    logoImg: HTMLImageElement | null;
    tagline?: string;
    isEnglish?: boolean;
    isVertical: boolean;
  },
): void {
  const { width: W, height: H, outroLocalFrame, outroDurationFrames, outroProgress, logoImg, isVertical } = opts;

  // 1. Smooth black cinema curtain fade-in (first 12 frames) -> pure #000000 matching attached logo seamlessly
  const fadeIn = Math.min(1, outroLocalFrame / 12);
  const fadeOut =
    outroLocalFrame > outroDurationFrames - 16
      ? Math.max(0, (outroDurationFrames - outroLocalFrame) / 16)
      : 1;
  const masterAlpha = fadeIn * fadeOut;

  ctx.save();
  ctx.fillStyle = `rgba(0, 0, 0, ${Math.min(1, fadeIn * 1.15)})`;
  ctx.fillRect(0, 0, W, H);

  const cx = W * 0.5;
  const cy = H * 0.43;
  const baseUnit = Math.min(W, H);

  // 2. Subtle neon-green radial energy bloom behind logo (#39FF14 matching Ruang Kisah Kita logo)
  const glowPulse = 0.75 + Math.sin(outroProgress * Math.PI * 3) * 0.25;
  const glowRadius = baseUnit * (0.40 + outroProgress * 0.14);
  const radial = ctx.createRadialGradient(cx, cy, baseUnit * 0.04, cx, cy, glowRadius);
  radial.addColorStop(0, `rgba(57, 255, 20, ${0.24 * masterAlpha * glowPulse})`);
  radial.addColorStop(0.55, `rgba(34, 197, 94, ${0.07 * masterAlpha})`);
  radial.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, W, H);

  // 3. Expanding Neon Acoustic Pulse Rings (2 staggered sonic waves)
  for (let r = 0; r < 2; r++) {
    const waveT = Math.max(0, Math.min(1, (outroProgress - r * 0.16) / 0.65));
    if (waveT > 0 && waveT < 1) {
      const ringRadius = baseUnit * (0.16 + waveT * 0.44);
      ctx.beginPath();
      ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(57, 255, 20, ${(1 - waveT) * 0.42 * masterAlpha})`;
      ctx.lineWidth = Math.max(1.5, baseUnit * 0.004 * (1 - waveT * 0.5));
      ctx.stroke();
    }
  }

  // 4. Dual Horizontal Neon EKG / Soundwave Scanlines sweeping symmetrically outward from center
  const lineReach = interpolate(outroProgress, [0.06, 0.45], [0, W * 0.42]);
  const waveY = cy + baseUnit * 0.26;
  if (lineReach > 4) {
    ctx.save();
    ctx.strokeStyle = `rgba(57, 255, 20, ${0.45 * masterAlpha})`;
    ctx.lineWidth = Math.max(1.5, baseUnit * 0.003);
    ctx.beginPath();
    const steps = 44;
    for (let i = -steps; i <= steps; i++) {
      const frac = i / steps; // -1..1
      const px = cx + frac * lineReach;
      const dist = Math.abs(frac);
      const envelope = Math.max(0, 1 - dist * 1.15);
      const spike =
        Math.sin(frac * 18 - outroProgress * 14) *
        Math.cos(frac * 7 + outroProgress * 6) *
        baseUnit *
        0.020 *
        envelope;
      const py = waveY + spike;
      if (i === -steps) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }

  // 5. Attached Ruang Kisah Kita Logo — Spring Scale-In + Soft Radial Glint (Zero Box Edges)
  const logoSpring = springValue(Math.max(0, outroLocalFrame - 5), FPS, {
    damping: 12,
    stiffness: 155,
  });
  const logoScale = 0.76 + logoSpring * 0.24 + outroProgress * 0.04;
  const maxLogoW = isVertical ? W * 0.86 : W * 0.56;
  const maxLogoH = isVertical ? H * 0.44 : H * 0.62;

  if (logoImg && logoImg.complete && logoImg.naturalWidth > 0) {
    const imgAspect = logoImg.naturalWidth / Math.max(1, logoImg.naturalHeight);
    let drawW = maxLogoW;
    let drawH = drawW / imgAspect;
    if (drawH > maxLogoH) {
      drawH = maxLogoH;
      drawW = drawH * imgAspect;
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(logoScale, logoScale);
    ctx.globalAlpha = Math.min(1, logoSpring) * masterAlpha;
    // Screen blend mode ensures the pure black logo backdrop merges seamlessly with glow & rings
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(logoImg, -drawW / 2, -drawH / 2, drawW, drawH);

    // Soft radial luminous orb sweeping cleanly across the neon typography (zero rectangular edges)
    if (outroProgress > 0.24 && outroProgress < 0.72) {
      const glintT = (outroProgress - 0.24) / 0.48;
      const gx = interpolate(glintT, [0, 1], [-drawW * 0.34, drawW * 0.34]);
      const orbR = Math.min(drawW, drawH) * 0.28;
      const orb = ctx.createRadialGradient(gx, 0, 0, gx, 0, orbR);
      orb.addColorStop(0, `rgba(187, 247, 208, ${0.28 * masterAlpha * Math.sin(glintT * Math.PI)})`);
      orb.addColorStop(0.55, `rgba(57, 255, 20, ${0.10 * masterAlpha * Math.sin(glintT * Math.PI)})`);
      orb.addColorStop(1, 'rgba(57, 255, 20, 0)');
      ctx.fillStyle = orb;
      ctx.beginPath();
      ctx.arc(gx, 0, orbR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
  } else {
    // Graceful typographic fallback while logo image finishes loading
    ctx.save();
    ctx.globalAlpha = Math.min(1, logoSpring) * masterAlpha;
    ctx.fillStyle = '#39FF14';
    ctx.textAlign = 'center';
    ctx.font = `900 ${Math.round(baseUnit * 0.085)}px sans-serif`;
    ctx.fillText('RUANG KISAH KITA', cx, cy);
    ctx.restore();
  }

  // 6. Clean Outro Tagline / Subscribe Call-To-Action fading smoothly below the EKG pulse line
  const tagSpring = springValue(Math.max(0, outroLocalFrame - 24), FPS, {
    damping: 15,
    stiffness: 150,
  });
  const taglineText =
    (opts.tagline || '').trim() ||
    (opts.isEnglish
      ? 'THANKS FOR WATCHING · SUBSCRIBE RUANG KISAH KITA'
      : 'TERIMA KASIH SUDAH MENONTON · SUBSCRIBE RUANG KISAH KITA');
  if (tagSpring > 0.02) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, tagSpring) * masterAlpha;
    ctx.textAlign = 'center';
    const tagSize = Math.max(11, Math.round(baseUnit * (isVertical ? 0.024 : 0.023)));
    ctx.font = `700 ${tagSize}px sans-serif`;
    const tagY = waveY + baseUnit * 0.095 + (1 - tagSpring) * 12;
    ctx.fillStyle = '#f1f5f9';
    ctx.fillText(taglineText.toUpperCase(), cx, tagY);

    // Thin neon accent underline cleanly below tagline
    const barW = Math.min(W * 0.36, baseUnit * 0.24) * tagSpring;
    ctx.fillStyle = '#39FF14';
    ctx.fillRect(cx - barW / 2, tagY + Math.round(tagSize * 0.65), barW, Math.max(2, baseUnit * 0.004));
    ctx.restore();
  }

  ctx.restore();
}
