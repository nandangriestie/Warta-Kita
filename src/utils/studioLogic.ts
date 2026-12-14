import type {
  AudienceComment,
  BilingualEdition,
  FactCheckVerdict,
  LanguageCode,
  NewsProject,
  ScriptSegment,
  SegmentVoiceTiming,
  VoiceNarratorProfile,
} from '../types';

export const FPS = 30;

export function getTotalFrames(segments: ScriptSegment[]): number {
  if (!segments.length) return FPS * 10;
  return segments.reduce((sum, seg) => sum + Math.max(30, seg.durationFrames), 0);
}

export function frameToTimecode(frame: number, fps = FPS): string {
  const safeFrame = Math.max(0, Math.floor(frame));
  const totalSeconds = Math.floor(safeFrame / fps);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const remFrames = safeFrame % fps;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}:${String(remFrames).padStart(2, '0')}`;
}

export interface ActiveSegmentState {
  segment: ScriptSegment;
  index: number;
  localFrame: number;
  progress: number; // 0..1 within segment
  startFrame: number;
  endFrame: number;
}

export function getActiveSegmentAtFrame(
  segments: ScriptSegment[],
  frame: number,
): ActiveSegmentState | null {
  if (!segments.length) return null;

  // When segments carry exact synthesized voiceover timestamps (voiceStartSec / voiceEndSec),
  // lock segment & intra-segment progress directly to audio time (frame / FPS) for zero drift!
  const hasVoiceClock = segments.every(
    (s) =>
      typeof s.voiceStartSec === 'number' &&
      typeof s.voiceEndSec === 'number' &&
      s.voiceEndSec > s.voiceStartSec,
  );
  if (hasVoiceClock) {
    const totalVoiceEnd = segments[segments.length - 1].voiceEndSec!;
    const timeSec = Math.max(0, Math.min(totalVoiceEnd, frame / FPS));
    let frameCursor = 0;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const dur = Math.max(15, seg.durationFrames);
      const startSec = seg.voiceStartSec!;
      const endSec = seg.voiceEndSec!;
      if (timeSec < endSec || i === segments.length - 1) {
        const spanSec = Math.max(0.05, endSec - startSec);
        const progress = Math.max(0, Math.min(1, (timeSec - startSec) / spanSec));
        const localFrame = Math.max(0, Math.round((timeSec - startSec) * FPS));
        return {
          segment: seg,
          index: i,
          localFrame,
          progress,
          startFrame: frameCursor,
          endFrame: frameCursor + dur,
        };
      }
      frameCursor += dur;
    }
  }

  const total = getTotalFrames(segments);
  const clamped = Math.max(0, Math.min(total - 1, Math.floor(frame)));
  let cursor = 0;

  for (let i = 0; i < segments.length; i++) {
    const dur = Math.max(15, segments[i].durationFrames);
    const end = cursor + dur;
    if (clamped < end || i === segments.length - 1) {
      const localFrame = Math.max(0, clamped - cursor);
      return {
        segment: segments[i],
        index: i,
        localFrame,
        progress: Math.min(1, localFrame / Math.max(1, dur - 1)),
        startFrame: cursor,
        endFrame: end,
      };
    }
    cursor = end;
  }
  return null;
}

/**
 * Estimates relative spoken duration weight for a word based on letter count
 * and punctuation pauses so captions stay locked to natural voiceover rhythm.
 */
function estimateWordSpeechWeight(word: string): number {
  const cleanLen = word.replace(/[^\p{L}\p{N}]/gu, '').length;
  let weight = Math.max(2, cleanLen + 1.5);
  if (/[,;:]$/.test(word)) weight += 2.8;
  else if (/[.!?]$/.test(word)) weight += 4.2;
  return weight;
}

/**
 * Computes progressive karaoke-like active word window for auto-captions
 * weighted by speech cadence (syllable/character length + punctuation pauses)
 * and clamped to the actual spoken portion before any trailing inter-segment pause.
 */
export function getActiveCaptionChunk(
  caption: string,
  progress: number,
  maxWordsPerLine = 8,
  speechRatio = 1,
): { words: string[]; activeWordIndex: number } {
  const allWords = caption.trim().split(/\s+/).filter(Boolean);
  if (allWords.length === 0) return { words: [], activeWordIndex: -1 };

  const safeSpeechRatio = Math.max(0.25, Math.min(1, speechRatio));
  const normalizedProgress = Math.max(0, Math.min(0.9999, progress / safeSpeechRatio));

  const weights = allWords.map(estimateWordSpeechWeight);
  const totalWeight = weights.reduce((acc, w) => acc + w, 0);
  const targetWeight = normalizedProgress * totalWeight;

  let accum = 0;
  let globalWordIdx = allWords.length - 1;
  for (let i = 0; i < weights.length; i++) {
    accum += weights[i];
    if (targetWeight < accum) {
      globalWordIdx = i;
      break;
    }
  }

  const page = Math.floor(globalWordIdx / maxWordsPerLine);
  const start = page * maxWordsPerLine;
  const slice = allWords.slice(start, start + maxWordsPerLine);
  return {
    words: slice,
    activeWordIndex: globalWordIdx - start,
  };
}

/**
 * Synchronizes every segment's timeline durationFrames and exact audio window
 * to the real generated voiceover WAV timings, optionally aligning the visible
 * caption verbatim with the spoken narration so voiceover & on-video text match.
 */
export function applyVoiceoverTimingsToSegments(
  segments: ScriptSegment[],
  timings: SegmentVoiceTiming[],
  syncCaptionToNarration = true,
): ScriptSegment[] {
  if (!timings.length) return segments;
  const byId = new Map(timings.map((t) => [t.id, t]));
  let cumulativeFrames = 0;
  return segments.map((seg, idx) => {
    const match = byId.get(seg.id) || timings[idx];
    if (!match) return seg;
    const exactEndFrame = Math.round(match.endSec * FPS);
    const syncedFrames =
      match.endSec > match.startSec && exactEndFrame > cumulativeFrames
        ? Math.max(15, exactEndFrame - cumulativeFrames)
        : Math.max(15, match.durationFrames);
    cumulativeFrames += syncedFrames;
    return {
      ...seg,
      durationFrames: syncedFrames,
      voiceStartSec: match.startSec,
      voiceEndSec: match.endSec,
      voiceSpeechDurationSec: match.speechDurationSec,
      caption: syncCaptionToNarration && seg.narration.trim() ? seg.narration.trim() : seg.caption,
    };
  });
}

/**
 * Returns language-appropriate vocal direction for Gemini TTS so Indonesian and English
 * voiceovers both sound natural and broadcast-ready for their respective audiences.
 */
export function getNarratorVoiceDirection(
  profile: VoiceNarratorProfile,
  language: LanguageCode,
): string {
  if (language === 'en') {
    return profile.voiceStyleEn || 'Clear, natural international English broadcast news narrator';
  }
  return profile.voiceStyle || 'Jernih, natural, ritme berita Bahasa Indonesia yang tegas';
}

/**
 * Deterministic fingerprint of the exact spoken script, language, and narrator voice.
 * Any edit to narration text, segment count/order, language, or narrator invalidates
 * an older voiceover so preview and MP4 export NEVER play mismatched audio.
 */
export function computeVoiceFingerprint(
  segments: Array<{ id: string; narration: string }>,
  language: LanguageCode,
  avatarId: string,
): string {
  const segSig = segments
    .map((s) => `${s.id}:${s.narration.trim().replace(/\s+/g, ' ')}`)
    .join('|');
  return `${language}::${avatarId}::${segSig}`;
}

export function isVoiceoverSyncedWithScript(project: Pick<
  NewsProject,
  'segments' | 'language' | 'avatarId' | 'voiceAudioUrl' | 'voiceSynced' | 'voiceFingerprint'
>): boolean {
  if (!project.voiceAudioUrl || !project.voiceSynced) return false;
  if (!project.voiceFingerprint) return true;
  return (
    project.voiceFingerprint ===
    computeVoiceFingerprint(project.segments, project.language, project.avatarId)
  );
}

/**
 * Snapshots the active language's text, timings, and synced voiceover into a BilingualEdition
 * so switching between Indonesian (id) and English (en) preserves both editions independently.
 */
export function snapshotCurrentEdition(project: NewsProject): BilingualEdition {
  return {
    language: project.language,
    title: project.title,
    summary: project.summary,
    tags: [...project.tags],
    segments: project.segments.map((seg) => ({
      id: seg.id,
      label: seg.label,
      narration: seg.narration,
      caption: seg.caption,
      lowerThird: seg.lowerThird,
      keyStat: seg.keyStat,
      durationFrames: seg.durationFrames,
      voiceStartSec: seg.voiceStartSec,
      voiceEndSec: seg.voiceEndSec,
      voiceSpeechDurationSec: seg.voiceSpeechDurationSec,
    })),
    voiceAudioUrl: project.voiceAudioUrl,
    voiceSynced: project.voiceSynced,
    voiceTotalDurationSec: project.voiceTotalDurationSec,
    voiceFingerprint: project.voiceFingerprint,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Applies a target language BilingualEdition onto the project while preserving all visual B-roll
 * clips, news sources, brand logo, and background music settings.
 */
export function applyEditionToProject(
  project: NewsProject,
  targetLang: LanguageCode,
  edition: BilingualEdition,
): NewsProject {
  const prevEdition = snapshotCurrentEdition(project);
  const nextEditions: Partial<Record<LanguageCode, BilingualEdition>> = {
    ...(project.editions || {}),
    [project.language]: prevEdition,
    [targetLang]: edition,
  };

  return {
    ...project,
    language: targetLang,
    title: edition.title || project.title,
    summary: edition.summary || project.summary,
    tags: edition.tags?.length ? [...edition.tags] : project.tags,
    voiceAudioUrl: edition.voiceAudioUrl,
    voiceSynced: Boolean(edition.voiceSynced),
    voiceTotalDurationSec: edition.voiceTotalDurationSec,
    voiceFingerprint: edition.voiceFingerprint,
    segments: project.segments.map((seg, idx) => {
      const match = edition.segments.find((s) => s.id === seg.id) || edition.segments[idx];
      if (!match) return seg;
      return {
        ...seg,
        label: match.label || seg.label,
        narration: match.narration || seg.narration,
        caption: match.caption || seg.caption,
        lowerThird: match.lowerThird || seg.lowerThird,
        keyStat: match.keyStat !== undefined ? match.keyStat : seg.keyStat,
        durationFrames:
          typeof match.durationFrames === 'number' && match.durationFrames >= 30
            ? match.durationFrames
            : seg.durationFrames,
        voiceStartSec: match.voiceStartSec,
        voiceEndSec: match.voiceEndSec,
        voiceSpeechDurationSec: match.voiceSpeechDurationSec,
      };
    }),
    editions: nextEditions,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Attempts an instant local switch to a cached Indonesian/English edition.
 * Returns hitCache: false if the target language needs AI translation first.
 */
export function switchCachedLanguageEdition(
  project: NewsProject,
  targetLang: LanguageCode,
): { project: NewsProject; hitCache: boolean } {
  if (project.language === targetLang) {
    return { project, hitCache: true };
  }
  const cached = project.editions?.[targetLang];
  if (!cached || !cached.segments || cached.segments.length === 0) {
    return { project, hitCache: false };
  }
  return {
    project: applyEditionToProject(project, targetLang, cached),
    hitCache: true,
  };
}

/**
 * Pre-render verification gate preventing accidental publication of detected hoax scripts.
 */
export function evaluateExportGate(
  status: FactCheckVerdict,
  accuracyScore: number,
): { allowed: boolean; severity: 'ok' | 'warning' | 'blocked'; message: string } {
  if (status === 'hoax') {
    return {
      allowed: false,
      severity: 'blocked',
      message:
        'Render ditahan: Deteksi hoaks menemukan indikasi disinformasi pada skrip. Perbaiki klaim dan verifikasi ulang sebelum merender.',
    };
  }
  if (status === 'unchecked') {
    return {
      allowed: true,
      severity: 'warning',
      message:
        'Skrip belum diverifikasi secara real-time. Disarankan menjalankan Cek Fakta & Hoaks sebelum mengunggah.',
    };
  }
  if (status === 'needs_review' || accuracyScore < 75) {
    return {
      allowed: true,
      severity: 'warning',
      message: `Skor akurasi ${accuracyScore}%. Beberapa klaim perlu klarifikasi sumber sebelum distribusi luas.`,
    };
  }
  return {
    allowed: true,
    severity: 'ok',
    message: `Terverifikasi (${accuracyScore}% akurasi). Siap dirender dan dijadwalkan ke media sosial.`,
  };
}

export interface CalendarCell {
  dateStr: string; // YYYY-MM-DD
  dayNumber: number;
  inCurrentMonth: boolean;
}

/**
 * Generates a 42-cell (6 weeks x 7 days, Monday-first) monthly calendar grid.
 */
export function buildMonthCalendarGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const startWeekday = (firstDay.getUTCDay() + 6) % 7; // 0 = Monday ... 6 = Sunday
  const gridStart = new Date(Date.UTC(year, monthIndex, 1 - startWeekday));
  const cells: CalendarCell[] = [];

  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart.getTime() + i * 86400000);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    cells.push({
      dateStr: `${yyyy}-${mm}-${dd}`,
      dayNumber: d.getUTCDate(),
      inCurrentMonth: d.getUTCMonth() === monthIndex,
    });
  }
  return cells;
}

export interface SentimentDistribution {
  total: number;
  positive: number;
  neutral: number;
  negative: number;
  positivePct: number;
  neutralPct: number;
  negativePct: number;
}

export function aggregateSentiment(comments: AudienceComment[]): SentimentDistribution {
  const total = comments.length;
  if (total === 0) {
    return { total: 0, positive: 0, neutral: 0, negative: 0, positivePct: 0, neutralPct: 0, negativePct: 0 };
  }
  let positive = 0;
  let neutral = 0;
  let negative = 0;
  for (const c of comments) {
    if (c.sentiment === 'positive') positive++;
    else if (c.sentiment === 'negative') negative++;
    else neutral++;
  }
  return {
    total,
    positive,
    neutral,
    negative,
    positivePct: Math.round((positive / total) * 100),
    neutralPct: Math.round((neutral / total) * 100),
    negativePct: Math.round((negative / total) * 100),
  };
}
