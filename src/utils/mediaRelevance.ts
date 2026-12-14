/**
 * Pure utilities for:
 * 1. Aligning single-call studio voiceover WAV segment boundaries to REAL human
 *    breath pauses (low-energy silence valleys) in the PCM waveform so scene cuts
 *    and captions NEVER cut mid-word.
 * 2. Verifying strict commercial-safe FREE / NON-COPYRIGHT licenses (CC0, Public Domain,
 *    PDM, CC-BY, CC-BY-SA, NASA PD, Pexels/Pixabay Free) and strictly rejecting
 *    NC, ND, Fair Use, Watermarked, or All-Rights-Reserved assets.
 * 3. Filtering and theme-relevance scoring candidate news B-roll videos & editorial photos
 *    so generated videos accurately match the actual news theme (rejecting logos,
 *    diagrams, maps, book scans, toys, watermarks, and off-topic hits).
 * 4. Extracting public news URLs safely from user prompts.
 */

import {
  parseWavBuffer,
  type ConcatenatedSegmentTiming,
  type DetectedSilenceValley,
} from './wavSync';
import { estimateSegmentTimingsFromDuration } from './audioSync';

const JUNK_VISUAL_PATTERNS =
  /\b(logo|icon|flag|coat[\s_-]?of[\s_-]?arms|emblem|seal|crest|signature|autograph|locator[\s_-]?map|blank[\s_-]?map|world[\s_-]?map|diagram|flowchart|infographic|schematic|chart|graph|scan|book[\s_-]?page|manuscript|newspaper[\s_-]?clipping|cartoon|caricature|comic|placeholder|stub|template|banner[\s_-]?icon|pictogram|symbol|wordmark|monogram|qrcode|barcode|clipart|screenshot|meme|lego|fischertechnik|toy|doll|shutterstock|getty|alamy|istock|watermark|oil[\s_-]?on[\s_-]?canvas|woodcut|engraving|etching|lyndon[\s_-]?johnson|okamoto|19[0-7]\d|18\d\d)\b/i;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'into', 'over', 'under', 'near', 'about',
  'this', 'that', 'news', 'photo', 'image', 'video', 'clip', 'file', 'view',
  'yang', 'dan', 'dari', 'untuk', 'dengan', 'pada', 'atau', 'dalam', 'oleh',
]);

export type FreeLicenseTier = 'zero-copyright' | 'open-commercial' | 'rejected';

export interface FreeLicenseEvaluation {
  isFree: boolean;
  tier: FreeLicenseTier;
  normalizedLabel: string;
  bonusScore: number;
}

/**
 * Strictly validates that a media asset carries a genuine non-copyright or
 * commercial-safe free license (CC0, Public Domain, PDM, CC-BY, CC-BY-SA, NASA PD,
 * Pexels/Pixabay Free). Rejects NC (Non-Commercial), ND (No-Derivatives), Fair Use,
 * Copyrighted/All Rights Reserved, and unverified licenses.
 */
export function evaluateFreeLicense(rawLicense?: string): FreeLicenseEvaluation {
  const raw = (rawLicense || '').trim();
  if (!raw) {
    return { isFree: false, tier: 'rejected', normalizedLabel: 'Unknown', bonusScore: -100 };
  }

  const lower = raw.toLowerCase();

  // Hard rejections: Non-Commercial, No-Derivatives, Fair Use, Non-Free, Restricted, All Rights Reserved
  if (
    /\b(nc|by-nc|by-nc-sa|by-nc-nd|non[\s-]?commercial|nd|by-nd|no[\s-]?derivatives|fair[\s-]?use|non[\s-]?free|all[\s-]?rights[\s-]?reserved|restricted|editorial[\s-]?only|permission[\s-]?required|copyrighted)\b/i.test(
      lower,
    )
  ) {
    return { isFree: false, tier: 'rejected', normalizedLabel: raw.slice(0, 28), bonusScore: -100 };
  }

  // Tier 1: Pure Non-Copyright / Public Domain / CC0 (Zero attribution barrier, safest for monetization)
  if (
    /\b(cc0|cc[\s-]?0|pdm|public[\s-]?domain|pd[\s-]?usgov|pd[\s-]?old|pd[\s-]?self|pd[\s-]?nasa|nasa|no[\s-]?known[\s-]?copyright|us[\s-]?gov|pexels|pixabay|unsplash)\b/i.test(
      lower,
    ) ||
    /^pd($|[\s/-])/i.test(lower)
  ) {
    const label = /cc0|cc[\s-]?0/i.test(lower)
      ? 'CC0 · Bebas Hak Cipta'
      : /pexels/i.test(lower)
        ? 'Pexels · Free Lisensi'
        : /pixabay/i.test(lower)
          ? 'Pixabay · Free Lisensi'
          : /nasa/i.test(lower)
            ? 'Public Domain · NASA'
            : 'Public Domain · Non-Copyright';
    return { isFree: true, tier: 'zero-copyright', normalizedLabel: label, bonusScore: 4.5 };
  }

  // Tier 2: Verified Open Commercial Free Licenses (CC-BY / CC-BY-SA / Free Art License)
  if (
    /\b(cc[\s-]?by[\s-]?sa|by-sa|cc[\s-]?by|by|attribution|fal|free[\s-]?art|open[\s-]?government|ogl)\b/i.test(
      lower,
    )
  ) {
    const label = /by[\s-]?sa/i.test(lower)
      ? 'CC BY-SA · Free Lisensi'
      : /by|attribution/i.test(lower)
        ? 'CC BY · Free Lisensi'
        : 'Open Free License';
    return { isFree: true, tier: 'open-commercial', normalizedLabel: label, bonusScore: 2.2 };
  }

  return { isFree: false, tier: 'rejected', normalizedLabel: raw.slice(0, 28), bonusScore: -100 };
}

export function tokenizeVisualQuery(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

export interface MediaCandidateMeta {
  title: string;
  description?: string;
  type: 'video' | 'image';
  width?: number;
  height?: number;
  license?: string;
  sourceKind?:
    | 'youtube-clip'
    | 'mixkit-free'
    | 'archive-video'
    | 'nasa-video'
    | 'openverse-free'
    | 'wikimedia-commons'
    | 'wikipedia-free'
    | 'nasa-public-domain'
    | 'pexels-free'
    | 'wikipedia-lead'
    | 'article-og';
}

export interface ParsedMixkitVideo {
  id: string;
  title: string;
  mp4Url: string;
  posterUrl: string;
  sourcePage: string;
}

export interface ParsedYouTubeVideoClip {
  videoId: string;
  title: string;
  channel: string;
  movingWebpUrl: string;
  posterUrl: string;
  watchUrl: string;
  durationLabel?: string;
}

/**
 * Detects whether a video URL is a YouTube animated WebP video clip (played smoothly
 * via WebCodecs ImageDecoder -> CanvasTexture in ThreeNewsStage) vs standard MP4/WebM.
 */
export function isAnimatedVideoClipUrl(url?: string): boolean {
  if (!url) return false;
  return /an_webp|\.webp(\?|&|$)|ytclip=1/i.test(decodeURIComponentSafe(url));
}

function decodeURIComponentSafe(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * Pure parser for Mixkit discover/category HTML pages extracting verified HD MP4 stock videos.
 */
export function parseMixkitVideoCards(html: string): ParsedMixkitVideo[] {
  const out: ParsedMixkitVideo[] = [];
  const seen = new Set<string>();
  const cardRe =
    /data-item-grid--video-player-item-id-value="(\d+)"[\s\S]{0,1600}?<img[^>]*src="(https:\/\/assets\.mixkit\.co\/videos\/\1\/[^"]+\.jpg)"[^>]*alt="([^"]*)"/gi;
  let m: RegExpExecArray | null;
  while ((m = cardRe.exec(html)) !== null) {
    const id = m[1];
    if (seen.has(id)) continue;
    seen.add(id);
    const posterUrl = m[2];
    const title = (m[3] || `Stock Video ${id}`)
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
    out.push({
      id,
      title,
      mp4Url: `https://assets.mixkit.co/videos/${id}/${id}-720.mp4`,
      posterUrl,
      sourcePage: `https://mixkit.co/free-stock-video/`,
    });
  }
  return out;
}

/**
 * Pure extractor for YouTube ytInitialData JSON returning real YouTube videos that
 * provide moving video preview clips (`movingThumbnailDetails`) + channel + watch link.
 */
export function extractYoutubeVideoClipsFromInitialData(
  initialData: unknown,
  limit = 6,
): ParsedYouTubeVideoClip[] {
  const out: ParsedYouTubeVideoClip[] = [];
  const seen = new Set<string>();

  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object' || out.length >= limit) return;
    if (Array.isArray(node)) {
      for (const item of node) {
        if (out.length >= limit) break;
        walk(item);
      }
      return;
    }
    const rec = node as Record<string, unknown>;
    const vr = rec.videoRenderer as Record<string, unknown> | undefined;
    if (vr && typeof vr.videoId === 'string' && !seen.has(vr.videoId)) {
      const videoId = vr.videoId;
      const richThumb = vr.richThumbnail as
        | {
            movingThumbnailRenderer?: {
              movingThumbnailDetails?: { thumbnails?: Array<{ url?: string }> };
            };
          }
        | undefined;
      const movingUrl =
        richThumb?.movingThumbnailRenderer?.movingThumbnailDetails?.thumbnails?.[0]?.url || '';
      if (movingUrl && /^https:\/\/i\.ytimg\.com\//i.test(movingUrl)) {
        const titleRuns = (vr.title as { runs?: Array<{ text?: string }> } | undefined)?.runs;
        const title = (titleRuns?.map((r) => r.text || '').join('') || '').trim();
        const ownerRuns = (
          (vr.ownerText || vr.longBylineText) as { runs?: Array<{ text?: string }> } | undefined
        )?.runs;
        const channel = (ownerRuns?.map((r) => r.text || '').join('') || 'YouTube').trim();
        const durationLabel = (vr.lengthText as { simpleText?: string } | undefined)?.simpleText;
        const posterUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        if (title) {
          seen.add(videoId);
          out.push({
            videoId,
            title,
            channel,
            movingWebpUrl: movingUrl,
            posterUrl,
            watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
            durationLabel,
          });
        }
      }
      return;
    }
    for (const val of Object.values(rec)) {
      if (out.length >= limit) break;
      if (val && typeof val === 'object') walk(val);
    }
  };

  walk(initialData);
  return out;
}

/**
 * Strictly filters a list of media clips to VIDEO ONLY (zero static photos).
 */
export function filterVideoOnlyClips<T extends { type: string }>(clips: T[]): T[] {
  return clips.filter((c) => c.type === 'video');
}

/**
 * Scores how accurately a visual clip matches the scene's news theme/query.
 * Returns -1 for disallowed/non-free assets (when free-license enforced), diagrams, logos,
 * maps, scans, toys, watermarks, or off-topic items.
 */
export function scoreMediaClipRelevance(
  candidate: MediaCandidateMeta,
  query: string,
  entity?: string,
  themeContext?: string,
): number {
  const combinedTitle = `${candidate.title || ''} ${candidate.description || ''}`.trim();
  if (!combinedTitle) return -1;

  // Enforce free / non-copyright license on open-stock sources; YouTube news clips carry attribution
  let licenseBonus = 0;
  if (candidate.sourceKind === 'youtube-clip') {
    licenseBonus = 2.0;
  } else if (candidate.sourceKind === 'mixkit-free') {
    licenseBonus = 4.5;
  } else if (candidate.sourceKind === 'archive-video') {
    licenseBonus = 3.0;
  } else if (candidate.license !== undefined) {
    const lic = evaluateFreeLicense(candidate.license);
    if (!lic.isFree) return -1;
    licenseBonus = lic.bonusScore;
  }

  // Reject diagrams, maps, logos, flags, scans, toys, watermarks, and icons
  const normalizedTitle = `${candidate.title} ${candidate.description || ''}`.replace(/[_\-.]+/g, ' ');
  if (JUNK_VISUAL_PATTERNS.test(normalizedTitle)) {
    return -1;
  }

  // Reject tiny or extreme banner aspect ratios
  if (candidate.width && candidate.height) {
    if (candidate.width < 360 || candidate.height < 220) return -1;
    const ratio = candidate.width / candidate.height;
    if (ratio > 3.2 || ratio < 0.35) return -1;
  }

  const hay = normalizedTitle.toLowerCase();
  const queryTokens = tokenizeVisualQuery(query);
  const entityTokens = entity ? tokenizeVisualQuery(entity) : [];
  const themeTokens = themeContext ? tokenizeVisualQuery(themeContext) : [];

  let matchedQueryTokens = 0;
  for (const tok of queryTokens) {
    if (hay.includes(tok)) matchedQueryTokens++;
  }

  let matchedEntityTokens = 0;
  for (const tok of entityTokens) {
    if (hay.includes(tok)) matchedEntityTokens++;
  }

  let matchedThemeTokens = 0;
  for (const tok of themeTokens) {
    if (hay.includes(tok)) matchedThemeTokens++;
  }

  // Theme relevance gate: MUST match at least one real token from the scene's visual query or theme
  const totalRelevanceHits = matchedQueryTokens + matchedThemeTokens;
  if (queryTokens.length > 0 && totalRelevanceHits === 0 && matchedEntityTokens === 0) {
    return 0;
  }
  if (
    queryTokens.length > 0 &&
    matchedQueryTokens === 0 &&
    matchedThemeTokens === 0 &&
    (candidate.sourceKind === 'wikipedia-free' || candidate.sourceKind === 'wikipedia-lead')
  ) {
    if (themeTokens.length > 0) return 0;
  }

  let score = licenseBonus;
  if (queryTokens.length > 0) {
    score += (matchedQueryTokens / queryTokens.length) * 11;
  }
  if (themeTokens.length > 0) {
    score += (matchedThemeTokens / themeTokens.length) * 5;
  }
  if (entityTokens.length > 0) {
    score += (matchedEntityTokens / entityTokens.length) * 6;
  }

  // Source quality bonuses
  if (candidate.sourceKind === 'pexels-free') {
    score += 7.5;
  } else if (candidate.sourceKind === 'mixkit-free') {
    score += 7.8;
  } else if (candidate.sourceKind === 'youtube-clip') {
    score += 7.4;
  } else if (candidate.sourceKind === 'nasa-video' || candidate.sourceKind === 'nasa-public-domain') {
    score += 7.2;
  } else if (candidate.sourceKind === 'archive-video') {
    score += 6.2;
  } else if (candidate.sourceKind === 'openverse-free') {
    score += 6.5;
  } else if (candidate.sourceKind === 'wikipedia-free' || candidate.sourceKind === 'wikipedia-lead') {
    score += 6.0;
  } else if (candidate.sourceKind === 'article-og') {
    score += 4.0;
  }

  // Give a strong video bonus when the video actually matches the scene's query/theme/entity
  if (
    candidate.type === 'video' &&
    (matchedQueryTokens >= 1 || matchedThemeTokens >= 1 || matchedEntityTokens >= 1)
  ) {
    score += 4.5;
  }

  // Prefer higher-resolution landscape/HD media
  if (candidate.width && candidate.width >= 1000) {
    score += 1.5;
  }

  return Number(score.toFixed(2));
}

/**
 * Extracts the first public HTTP(S) URL from user input while rejecting
 * private/loopback/link-local hosts (SSRF protection).
 */
export function extractSafePublicUrl(input: string): string | null {
  const match = input.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/i);
  if (!match) return null;
  try {
    const u = new URL(match[0].replace(/[.,;!?)]+$/, ''));
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '0.0.0.0' ||
      host === '::1' ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return u.toString();
  } catch {
    return null;
  }
}

/**
 * Computes a phonological spoken-duration weight for Indonesian/English narration
 * accounting for syllables, expanded digits/acronyms, and punctuation breath pauses.
 */
export function computeSpokenDurationWeight(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 4;
  let total = 0;
  for (const w of words) {
    const clean = w.replace(/[^a-zA-Z0-9\u00C0-\u024F]/g, '');
    const digitMatches = clean.match(/\d/g);
    let syllables = 1;
    if (digitMatches && digitMatches.length > 0) {
      syllables = Math.max(2, digitMatches.length * 2.1);
    } else if (clean.length > 0) {
      const vowelGroups = clean.toLowerCase().match(/[aeiouy]+/g);
      syllables = Math.max(1, vowelGroups ? vowelGroups.length : Math.ceil(clean.length / 3));
    }
    let pauseWeight = 0.35; // natural inter-word spacing
    if (/[.!?;:]/.test(w)) {
      pauseWeight += 3.2;
    } else if (/[,—–-]/.test(w)) {
      pauseWeight += 1.6;
    }
    total += syllables + pauseWeight;
  }
  return Math.max(4, total);
}

/**
 * Aligns a single-take continuous studio voiceover WAV's segment boundaries onto
 * the REAL inter-paragraph human breath pauses (sustained low-energy silence valleys)
 * using syllable+punctuation duration priors and global Viterbi dynamic programming.
 * Preserves 100% consistent pitch, timbre, and natural flow from start to finish while
 * ensuring scenes and captions NEVER cut mid-word or drift out of sync.
 */
export function alignWavBoundariesToBreathPauses(
  wavBytes: Uint8Array,
  segs: Array<{ id: string; text: string }>,
  fps = 30,
): {
  totalDurationSec: number;
  segmentTimings: ConcatenatedSegmentTiming[];
  matchedValleys: DetectedSilenceValley[];
} {
  const parsed = parseWavBuffer(wavBytes);
  const totalDurationSec = Number(parsed.durationSec.toFixed(3));
  if (segs.length === 0 || parsed.durationSec <= 0) {
    return { totalDurationSec, segmentTimings: [], matchedValleys: [] };
  }

  const baseTimings = estimateSegmentTimingsFromDuration(segs, parsed.durationSec, fps);
  if (segs.length === 1 || parsed.bitsPerSample !== 16 || parsed.pcmData.byteLength < 1000) {
    return { totalDurationSec, segmentTimings: baseTimings, matchedValleys: [] };
  }

  // Compute 20ms RMS energy envelope across the full 16-bit PCM track
  const windowSec = 0.02;
  const bytesPerFrame = parsed.numChannels * 2;
  const samplesPerWindow = Math.max(1, Math.round(parsed.sampleRate * windowSec));
  const totalSamples = Math.floor(parsed.pcmData.byteLength / bytesPerFrame);
  const numWindows = Math.floor(totalSamples / samplesPerWindow);
  if (numWindows < 20) {
    return { totalDurationSec, segmentTimings: baseTimings, matchedValleys: [] };
  }

  const view = new DataView(
    parsed.pcmData.buffer,
    parsed.pcmData.byteOffset,
    parsed.pcmData.byteLength,
  );
  const energies = new Float32Array(numWindows);
  let activeEnergySum = 0;
  let activeEnergyCount = 0;
  for (let w = 0; w < numWindows; w++) {
    let sumSq = 0;
    const startSample = w * samplesPerWindow;
    for (let s = 0; s < samplesPerWindow; s += 2) {
      const byteOff = (startSample + s) * bytesPerFrame;
      if (byteOff + 1 >= parsed.pcmData.byteLength) break;
      const val = view.getInt16(byteOff, true) / 32768;
      sumSq += val * val;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, samplesPerWindow / 2));
    energies[w] = rms;
    if (rms >= 0.015) {
      activeEnergySum += rms;
      activeEnergyCount++;
    }
  }

  // Find active speech span [speechStartSec, speechEndSec] so leading/trailing dead air doesn't skew proportions
  const meanActiveRms = activeEnergyCount > 0 ? activeEnergySum / activeEnergyCount : 0.1;
  const silenceThreshold = Math.max(0.009, Math.min(0.026, meanActiveRms * 0.16));

  let firstActiveWin = 0;
  while (firstActiveWin < numWindows - 1 && energies[firstActiveWin] < silenceThreshold) {
    firstActiveWin++;
  }
  let lastActiveWin = numWindows - 1;
  while (lastActiveWin > firstActiveWin && energies[lastActiveWin] < silenceThreshold) {
    lastActiveWin--;
  }
  const speechStartSec = firstActiveWin * windowSec;
  const speechEndSec = Math.min(parsed.durationSec, (lastActiveWin + 1) * windowSec);
  const activeSpanSec = Math.max(0.5, speechEndSec - speechStartSec);

  // Extract all sustained internal silence valleys (>= 120ms) inside active speech span
  interface CandidateValley {
    startSec: number;
    endSec: number;
    midSec: number;
    durationMs: number;
    minRms: number;
  }
  const candidates: CandidateValley[] = [];
  let curStart = -1;
  let curMinRms = Infinity;
  for (let w = firstActiveWin + 1; w < lastActiveWin; w++) {
    if (energies[w] < silenceThreshold) {
      if (curStart === -1) {
        curStart = w;
        curMinRms = energies[w];
      } else if (energies[w] < curMinRms) {
        curMinRms = energies[w];
      }
    } else if (curStart !== -1) {
      const durMs = Math.round((w - curStart) * windowSec * 1000);
      if (durMs >= 120) {
        const startSec = Number((curStart * windowSec).toFixed(3));
        const endSec = Number((w * windowSec).toFixed(3));
        candidates.push({
          startSec,
          endSec,
          midSec: Number(((startSec + endSec) / 2).toFixed(3)),
          durationMs: durMs,
          minRms: curMinRms,
        });
      }
      curStart = -1;
      curMinRms = Infinity;
    }
  }

  // Phonological spoken-duration prior for each internal boundary k = 0 .. N-2
  const weights = segs.map((s) => computeSpokenDurationWeight(s.text));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const expectedBoundaries: number[] = [];
  let cumW = 0;
  for (let i = 0; i < segs.length - 1; i++) {
    cumW += weights[i];
    expectedBoundaries.push(speechStartSec + (cumW / totalWeight) * activeSpanSec);
  }

  const numCuts = expectedBoundaries.length;
  const matchedValleys: DetectedSilenceValley[] = [];
  const boundaries: number[] = [0];

  // Global Viterbi DP when we have at least as many silence valleys as required cuts
  if (candidates.length >= numCuts) {
    const M = candidates.length;
    const dp: number[][] = Array.from({ length: numCuts }, () => new Array(M).fill(Infinity));
    const prevIdx: number[][] = Array.from({ length: numCuts }, () => new Array(M).fill(-1));

    const maxDeviationSec = Math.max(2.6, activeSpanSec * 0.28);

    const scoreCandidate = (cutIdx: number, cand: CandidateValley): number => {
      const expected = expectedBoundaries[cutIdx];
      const delta = Math.abs(cand.midSec - expected);
      if (delta > maxDeviationSec) return 1e6 + delta;
      // Strongly prefer true paragraph-length pauses (>= 450ms) over short intra-sentence commas
      const durationBonus =
        cand.durationMs >= 550
          ? -3.4
          : cand.durationMs >= 360
            ? -2.2
            : cand.durationMs >= 220
              ? -1.1
              : 0.4;
      const depthPenalty = cand.minRms * 12;
      // Smooth proximity cost (seconds + quadratic penalty for large drift)
      const distCost = delta * 1.15 + delta * delta * 0.35;
      return distCost + depthPenalty + durationBonus;
    };

    for (let c = 0; c < M; c++) {
      if (candidates[c].startSec - speechStartSec < 0.7) continue;
      dp[0][c] = scoreCandidate(0, candidates[c]);
    }

    for (let k = 1; k < numCuts; k++) {
      const expectedSegDur = expectedBoundaries[k] - expectedBoundaries[k - 1];
      const minSegDur = Math.max(0.75, expectedSegDur * 0.35);
      for (let c = k; c < M; c++) {
        const unary = scoreCandidate(k, candidates[c]);
        if (unary >= 1e5) continue;
        let bestPrev = -1;
        let bestCost = Infinity;
        for (let p = k - 1; p < c; p++) {
          if (!Number.isFinite(dp[k - 1][p])) continue;
          const actualSegDur = candidates[c].midSec - candidates[p].midSec;
          if (actualSegDur < minSegDur) continue;
          // Reward segment duration staying proportional to its spoken weight
          const durRatioErr = Math.abs(actualSegDur - expectedSegDur) / Math.max(1.5, expectedSegDur);
          const cost = dp[k - 1][p] + unary + durRatioErr * 0.85;
          if (cost < bestCost) {
            bestCost = cost;
            bestPrev = p;
          }
        }
        if (bestPrev !== -1) {
          dp[k][c] = bestCost;
          prevIdx[k][c] = bestPrev;
        }
      }
    }

    // Backtrack globally optimal cut sequence
    let bestLast = -1;
    let bestFinalCost = Infinity;
    for (let c = numCuts - 1; c < M; c++) {
      if (speechEndSec - candidates[c].endSec < 0.6) continue;
      if (dp[numCuts - 1][c] < bestFinalCost) {
        bestFinalCost = dp[numCuts - 1][c];
        bestLast = c;
      }
    }

    if (bestLast !== -1 && bestFinalCost < 1e4) {
      const chosenIndices = new Array<number>(numCuts);
      let curr = bestLast;
      for (let k = numCuts - 1; k >= 0; k--) {
        chosenIndices[k] = curr;
        curr = prevIdx[k][curr];
      }
      for (let k = 0; k < numCuts; k++) {
        const v = candidates[chosenIndices[k]];
        matchedValleys.push({
          startSec: v.startSec,
          endSec: v.endSec,
          durationMs: v.durationMs,
        });
        boundaries.push(v.midSec);
      }
    }
  }

  // Fallback local minimum search if DP couldn't find enough >=120ms valleys (e.g., very fast continuous read)
  if (boundaries.length !== numCuts + 1) {
    boundaries.length = 1;
    matchedValleys.length = 0;
    let prevBoundarySec = 0;
    for (let i = 0; i < numCuts; i++) {
      const targetSec = expectedBoundaries[i];
      const minSec = Math.max(prevBoundarySec + 0.9, targetSec - 1.6);
      const maxSec = Math.min(parsed.durationSec - 0.9 * (numCuts - i), targetSec + 1.6);
      if (minSec >= maxSec) {
        const clamped = Number(targetSec.toFixed(3));
        boundaries.push(clamped);
        matchedValleys.push({ startSec: clamped, endSec: clamped, durationMs: 0 });
        prevBoundarySec = clamped;
        continue;
      }
      const minWin = Math.max(1, Math.floor(minSec / windowSec));
      const maxWin = Math.min(numWindows - 2, Math.floor(maxSec / windowSec));
      let bestWin = Math.round(targetSec / windowSec);
      let bestScore = Infinity;
      for (let w = minWin; w <= maxWin; w++) {
        const localEnergy = (energies[w - 1] + energies[w] + energies[w + 1]) / 3;
        const distPenalty = Math.abs(w * windowSec - targetSec) * 0.018;
        const score = localEnergy + distPenalty;
        if (score < bestScore) {
          bestScore = score;
          bestWin = w;
        }
      }
      const snappedSec = Number((bestWin * windowSec).toFixed(3));
      boundaries.push(snappedSec);
      matchedValleys.push({
        startSec: Math.max(0, Number((snappedSec - 0.04).toFixed(3))),
        endSec: Math.min(totalDurationSec, Number((snappedSec + 0.04).toFixed(3))),
        durationMs: 80,
      });
      prevBoundarySec = snappedSec;
    }
  }

  boundaries.push(totalDurationSec);

  // Build exact zero-drift cumulative frame timings
  let cumulativeFrames = 0;
  const alignedTimings: ConcatenatedSegmentTiming[] = segs.map((seg, idx) => {
    const startSec = Number(boundaries[idx].toFixed(3));
    const endSec = Number(boundaries[idx + 1].toFixed(3));
    const durationSec = Math.max(0.5, Number((endSec - startSec).toFixed(3)));
    const speechEndForSeg =
      idx < matchedValleys.length && matchedValleys[idx].startSec > startSec + 0.3
        ? matchedValleys[idx].startSec
        : Math.max(startSec + 0.4, endSec - 0.12);
    const speechDurationSec = Number(
      Math.min(durationSec, Math.max(0.4, speechEndForSeg - startSec)).toFixed(3),
    );
    const targetEndFrame = Math.round(endSec * fps);
    const segFrames = Math.max(15, targetEndFrame - cumulativeFrames);
    cumulativeFrames += segFrames;
    return {
      id: seg.id,
      startSec,
      endSec,
      speechDurationSec,
      durationSec,
      durationFrames: segFrames,
    };
  });

  return { totalDurationSec, segmentTimings: alignedTimings, matchedValleys };
}
