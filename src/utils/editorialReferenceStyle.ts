/**
 * Editorial Reference Video Style Engine
 * Faithfully reproduces the signature visual & typographic grammar of the YouTube reference
 * (https://www.youtube.com/watch?v=u1EuVvX2X_A&t=91s):
 * - Full-bleed darkened documentary B-roll video backdrop (high readability dark cinema scrim)
 * - Center-stage HUGE extra-bold all-caps 2-line kinetic typography:
 *     Line 1: Pure White (#FFFFFF)
 *     Line 2: Vibrant Golden Yellow (#FFD600)
 * - Centered medium-bold channel label directly underneath (e.g. YOUTUBE CHANNEL RUANG KISAH KITA)
 * - Top-Left: Clean transparent brand logo (no heavy dark box)
 * - Top-Right: Dual-color bold uppercase hashtag (#INDONESIA in White + MENANG in Red #EF4444)
 * - Bottom-Left: Delicate white calligraphic signature script
 * - Bottom-Right: Bold "PRODUKSI" + regular "DD/MM/YYYY" production date stamp
 */

import { FPS } from './studioLogic';
import { springValue } from './remotionMotion';

export const DEFAULT_EDITORIAL_HASHTAG_PREFIX = '#INDONESIA';
export const DEFAULT_EDITORIAL_HASHTAG_ACCENT = 'MENANG';
export const DEFAULT_EDITORIAL_CHANNEL_LABEL = 'YOUTUBE CHANNEL RUANG KISAH KITA';
export const DEFAULT_EDITORIAL_SIGNATURE = 'Ruang Kisah Kita';

export function formatProductionDateStamp(date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export interface EditorialKineticBeat {
  line1: string;
  line2: string;
  beatIndex: number;
  totalBeats: number;
  beatProgress: number; // 0..1 within this beat
}

/**
 * Splits a single phrase of words evenly across 2 crisp uppercase display lines
 * so Line 1 (White) and Line 2 (Golden Yellow) stay visually balanced like the reference video.
 */
function splitWordsIntoTwoBalancedLines(words: string[]): { line1: string; line2: string } {
  const cleaned = words.map((w) => w.trim()).filter(Boolean);
  if (cleaned.length === 0) return { line1: '', line2: '' };
  if (cleaned.length === 1) return { line1: cleaned[0].toUpperCase(), line2: '' };
  if (cleaned.length === 2) {
    return {
      line1: cleaned[0].toUpperCase(),
      line2: cleaned[1].toUpperCase(),
    };
  }

  // Pick the split point that minimizes character-length difference between Line 1 and Line 2
  const totalChars = cleaned.reduce((sum, w) => sum + w.length, 0) + (cleaned.length - 1);
  let bestIdx = Math.ceil(cleaned.length / 2);
  let bestDiff = Infinity;
  let running = 0;

  for (let i = 1; i < cleaned.length; i++) {
    running += cleaned[i - 1].length + (i > 1 ? 1 : 0);
    const rem = totalChars - running - 1;
    // Slight preference for Line 2 being equal or slightly longer (matches reference typography!)
    const diff = Math.abs(rem - running) + (running > rem + 6 ? 3 : 0);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }

  return {
    line1: cleaned.slice(0, bestIdx).join(' ').toUpperCase(),
    line2: cleaned.slice(bestIdx).join(' ').toUpperCase(),
  };
}

/**
 * Breaks narration/caption text into synchronized 2-line punchy kinetic beats
 * (each beat displays ~5-8 words on 16:9 or ~4-6 words on 9:16, split cleanly across White Line 1 & Yellow Line 2).
 */
export function getEditorialKineticLines(
  rawText: string,
  progress: number,
  speechRatio = 1,
  isVertical = false,
): EditorialKineticBeat {
  const normalized = rawText.replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return { line1: '', line2: '', beatIndex: 0, totalBeats: 1, beatProgress: 0 };
  }

  const maxWordsPerBeat = isVertical ? 6 : 8;
  const minWordsPerBeat = 3;

  // First respect natural clause pauses (, . ; : ! ?) then pack into balanced beats
  const clauses = normalized
    .split(/(?<=[,;:.!?])\s+/)
    .map((c) => c.trim())
    .filter(Boolean);

  const beats: string[][] = [];
  for (const clause of clauses) {
    const words = clause.split(/\s+/).filter(Boolean);
    let cursor = 0;
    while (cursor < words.length) {
      const remaining = words.length - cursor;
      let take = Math.min(maxWordsPerBeat, remaining);
      // Avoid leaving a tiny 1-2 word orphan at the end of a clause
      if (remaining > maxWordsPerBeat && remaining - take < minWordsPerBeat) {
        take = Math.ceil(remaining / 2);
      }
      const slice = words.slice(cursor, cursor + take);
      // Merge very short 1-2 word clause fragments into previous beat if room permits
      if (
        beats.length > 0 &&
        slice.length <= 2 &&
        beats[beats.length - 1].length + slice.length <= maxWordsPerBeat + 1
      ) {
        beats[beats.length - 1].push(...slice);
      } else {
        beats.push(slice);
      }
      cursor += take;
    }
  }

  if (beats.length === 0) {
    return { line1: '', line2: '', beatIndex: 0, totalBeats: 1, beatProgress: 0 };
  }

  // Weight each beat's timeline share by real spoken syllable rhythm + punctuation breath pauses
  // so 2-line display text flips at the exact instant the narrator speaks the next clause!
  const weights = beats.map((b) => {
    let w = 0;
    for (const word of b) {
      const letters = word.replace(/[^\p{L}\p{N}]/gu, '');
      const vowels = (letters.match(/[aiueoAIUEO]/g) || []).length;
      const digits = (letters.match(/\d/g) || []).length;
      // Numbers take ~3x longer to speak aloud in Indonesian/English (e.g. "2026" = "dua ribu dua puluh enam")
      w += Math.max(2.2, letters.length * 0.72 + vowels * 1.15 + digits * 2.8 + 1.2);
      if (/[,;:]$/.test(word)) w += 5.5;
      else if (/[.!?]$/.test(word)) w += 9.5;
    }
    return Math.max(5, w);
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  const clampedSpeechRatio = Math.max(0.4, Math.min(1, speechRatio));
  const speechProgress = Math.max(0, Math.min(0.9999, progress / clampedSpeechRatio));

  let accWeight = 0;
  let activeIdx = beats.length - 1;
  let beatProgress = 1;

  for (let i = 0; i < beats.length; i++) {
    const startFrac = accWeight / totalWeight;
    const spanFrac = weights[i] / totalWeight;
    if (speechProgress < startFrac + spanFrac || i === beats.length - 1) {
      activeIdx = i;
      beatProgress = Math.max(0, Math.min(1, (speechProgress - startFrac) / Math.max(0.001, spanFrac)));
      break;
    }
    accWeight += weights[i];
  }

  // Strip trailing sentence punctuation cleanly for bold poster-like display typography
  const activeWords = beats[activeIdx].map((w, i, arr) =>
    i === arr.length - 1 ? w.replace(/[.,;:]+$/, '') : w.replace(/[,;]+$/, ''),
  );
  const { line1, line2 } = splitWordsIntoTwoBalancedLines(activeWords);

  return {
    line1,
    line2,
    beatIndex: activeIdx,
    totalBeats: beats.length,
    beatProgress,
  };
}

export interface EditorialReferenceOverlayOptions {
  width: number;
  height: number;
  text: string;
  progress: number;
  speechRatio?: number;
  segDurationFrames: number;
  isVertical: boolean;
  showCaptions?: boolean;
  showBrandLogo?: boolean;
  brandLogoImg?: HTMLImageElement | null;
  hashtagPrefix?: string;
  hashtagAccent?: string;
  channelLabel?: string;
  signatureText?: string;
  productionDate?: string;
  isRemotionIllustration?: boolean;
}

/**
 * Draws the exact YouTube reference visual layout (https://www.youtube.com/watch?v=u1EuVvX2X_A&t=91s)
 * identically onto BOTH live preview canvas and Full HD 1080p exported MP4/WebM frames!
 */
export function drawEditorialReferenceOverlay(
  ctx: CanvasRenderingContext2D,
  opts: EditorialReferenceOverlayOptions,
): void {
  const { width: W, height: H, isVertical } = opts;
  const base = Math.min(W, H);
  const padX = Math.round(W * (isVertical ? 0.06 : 0.048));
  const padTop = Math.round(H * (isVertical ? 0.045 : 0.062));
  const padBot = Math.round(H * (isVertical ? 0.055 : 0.072));

  ctx.save();

  // 1. Signature Darkened Documentary Scrim over Full-Bleed B-Roll Video (exact reference mood & contrast)
  const baseScrimAlpha = opts.isRemotionIllustration ? 0.42 : 0.68;
  ctx.fillStyle = `rgba(10, 11, 14, ${baseScrimAlpha})`;
  ctx.fillRect(0, 0, W, H);

  // Soft cinematic edge vignette darkening top/bottom slightly more for crisp corner branding
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, base * 0.22, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  // 2. TOP-LEFT: Clean Transparent Brand Logo (No heavy box — matches reference top-left emblem)
  if (opts.showBrandLogo !== false && opts.brandLogoImg && opts.brandLogoImg.complete && opts.brandLogoImg.naturalWidth > 0) {
    const logo = opts.brandLogoImg;
    const logoH = Math.round(base * (isVertical ? 0.095 : 0.092));
    const aspect = logo.naturalWidth / Math.max(1, logo.naturalHeight);
    const logoW = Math.min(Math.round(W * 0.26), Math.round(logoH * aspect));
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
    ctx.shadowBlur = Math.round(base * 0.015);
    ctx.drawImage(logo, padX, padTop, logoW, logoH);
    ctx.restore();
  }

  // 3. TOP-RIGHT: Dual-Color Bold Uppercase Campaign Hashtag (#INDONESIA white + MENANG red)
  const hashPrefix = (opts.hashtagPrefix ?? DEFAULT_EDITORIAL_HASHTAG_PREFIX).trim().toUpperCase();
  const hashAccent = (opts.hashtagAccent ?? DEFAULT_EDITORIAL_HASHTAG_ACCENT).trim().toUpperCase();
  if (hashPrefix || hashAccent) {
    ctx.save();
    const hashSize = Math.max(14, Math.round(base * (isVertical ? 0.044 : 0.048)));
    ctx.font = `900 ${hashSize}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = Math.round(base * 0.014);
    ctx.shadowOffsetY = Math.max(1, Math.round(base * 0.003));

    const accentW = hashAccent ? ctx.measureText(hashAccent).width : 0;
    const prefixW = hashPrefix ? ctx.measureText(hashPrefix).width : 0;
    const hashY = padTop + Math.round(base * (isVertical ? 0.045 : 0.046));
    const rightEdge = W - padX;

    if (hashAccent) {
      ctx.fillStyle = '#e51923';
      ctx.textAlign = 'right';
      ctx.fillText(hashAccent, rightEdge, hashY);
    }
    if (hashPrefix) {
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'right';
      ctx.fillText(hashPrefix, rightEdge - accentW, hashY);
    }
    void prefixW;
    ctx.restore();
  }

  // 4. CENTER-STAGE: HUGE 2-Line Dual-Color Kinetic Typography (Line 1 White, Line 2 Golden Yellow #FFD600)
  if (opts.showCaptions !== false && opts.text.trim()) {
    const beat = getEditorialKineticLines(
      opts.text,
      opts.progress,
      opts.speechRatio ?? 1,
      isVertical,
    );

    if (beat.line1 || beat.line2) {
      // Smooth spring entrance on each spoken phrase beat
      const framesPerBeat = Math.max(14, Math.round(opts.segDurationFrames / Math.max(1, beat.totalBeats)));
      const beatLocalFrame = Math.round(beat.beatProgress * framesPerBeat);
      const pop =
        beatLocalFrame <= 0
          ? 1
          : springValue(beatLocalFrame, FPS, { damping: 15, stiffness: 210 });
      const scalePop = 0.94 + Math.min(1.02, pop) * 0.06;
      const alphaPop = Math.min(1, 0.45 + pop * 0.55);

      const maxTextW = W * (isVertical ? 0.88 : 0.86);
      let headlineSize = Math.round(base * (isVertical ? 0.078 : 0.088));
      const minSize = Math.round(base * 0.044);

      ctx.save();
      // Dynamically shrink font if a long phrase exceeds 86% canvas width so ZERO clipping ever happens
      while (headlineSize > minSize) {
        ctx.font = `900 ${headlineSize}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
        const w1 = beat.line1 ? ctx.measureText(beat.line1).width : 0;
        const w2 = beat.line2 ? ctx.measureText(beat.line2).width : 0;
        if (Math.max(w1, w2) <= maxTextW) break;
        headlineSize -= 2;
      }

      ctx.font = `900 ${headlineSize}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.globalAlpha = alphaPop;

      const centerX = W * 0.5;
      const centerY = H * (isVertical ? 0.47 : 0.485);
      const lineSpacing = Math.round(headlineSize * 1.24);

      ctx.translate(centerX, centerY);
      ctx.scale(scalePop, scalePop);

      ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
      ctx.shadowBlur = Math.round(headlineSize * 0.28);
      ctx.shadowOffsetY = Math.max(2, Math.round(headlineSize * 0.07));

      if (beat.line1 && beat.line2) {
        // Line 1: Pure White
        ctx.fillStyle = '#ffffff';
        ctx.fillText(beat.line1, 0, -lineSpacing * 0.5);

        // Line 2: Signature Vibrant Golden Yellow (#FFD600)
        ctx.fillStyle = '#ffd600';
        ctx.fillText(beat.line2, 0, lineSpacing * 0.5);
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.fillText(beat.line1 || beat.line2, 0, 0);
      }
      ctx.restore();

      // 5. Centered Channel Subtitle Line directly below Yellow Line 2
      const channelText = (opts.channelLabel ?? DEFAULT_EDITORIAL_CHANNEL_LABEL).trim().toUpperCase();
      if (channelText) {
        ctx.save();
        const subSize = Math.max(11, Math.round(base * (isVertical ? 0.028 : 0.030)));
        ctx.font = `600 ${subSize}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
        ctx.shadowBlur = Math.round(subSize * 0.5);
        const subY =
          centerY +
          (beat.line1 && beat.line2 ? lineSpacing * 1.18 : lineSpacing * 0.85);
        ctx.fillText(channelText, centerX, subY);
        ctx.restore();
      }
    }
  }

  // 6. BOTTOM-LEFT: Calligraphic White Signature Watermark (matches reference script signature)
  const sigText = (opts.signatureText ?? DEFAULT_EDITORIAL_SIGNATURE).trim();
  if (sigText) {
    ctx.save();
    const sigSize = Math.max(16, Math.round(base * (isVertical ? 0.052 : 0.056)));
    ctx.font = `700 italic ${sigSize}px "Dancing Script", Georgia, cursive`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = Math.round(sigSize * 0.35);
    ctx.fillText(sigText, padX, H - padBot);
    ctx.restore();
  }

  // 7. BOTTOM-RIGHT: Production Date Stamp ("PRODUKSI 12/12/2026" — bold label + regular date)
  const prodDate = (opts.productionDate || '').trim() || formatProductionDateStamp();
  ctx.save();
  const dateSize = Math.max(12, Math.round(base * (isVertical ? 0.030 : 0.033)));
  const dateY = H - padBot;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = Math.round(dateSize * 0.4);

  ctx.font = `500 ${dateSize}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = 'rgba(241, 245, 249, 0.94)';
  const dateNumText = ` ${prodDate}`;
  const dateNumW = ctx.measureText(dateNumText).width;
  ctx.fillText(dateNumText, W - padX, dateY);

  ctx.font = `800 ${dateSize}px "Montserrat", "Plus Jakarta Sans", sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText('PRODUKSI', W - padX - dateNumW, dateY);
  ctx.restore();

  ctx.restore();
}
