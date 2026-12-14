import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateSentiment,
  applyEditionToProject,
  applyVoiceoverTimingsToSegments,
  buildMonthCalendarGrid,
  computeVoiceFingerprint,
  evaluateExportGate,
  frameToTimecode,
  getActiveCaptionChunk,
  getActiveSegmentAtFrame,
  getNarratorVoiceDirection,
  getTotalFrames,
  isVoiceoverSyncedWithScript,
  snapshotCurrentEdition,
  switchCachedLanguageEdition,
} from './studioLogic';
import {
  concatWavSegments,
  normalizeWavLoudness,
  parseWavBuffer,
  tightenParagraphGapsInWav,
  trimWavSilence,
} from './wavSync';
import { VOICE_NARRATOR_PROFILES } from '../data/seedData';
import { NEWS_BGM_PRESETS } from './newsMusicEngine';
import {
  concatMp3Segments,
  ensureWavBuffer,
  estimateSegmentTimingsFromDuration,
  parseMp3Frames,
  splitTextForTtsChunks,
} from './audioSync';
import {
  alignWavBoundariesToBreathPauses,
  computeSpokenDurationWeight,
  evaluateFreeLicense,
  extractSafePublicUrl,
  extractYoutubeVideoClipsFromInitialData,
  filterVideoOnlyClips,
  isAnimatedVideoClipUrl,
  parseMixkitVideoCards,
  scoreMediaClipRelevance,
} from './mediaRelevance';
import {
  detectNewsVisualTheme,
  getRemotionThemePalette,
  interpolate,
  springValue,
} from './remotionMotion';
import { buildNarrationIllustrationSpec } from './remotionIllustration';
import {
  buildNonRepeatingBrollSequence,
  clampTargetDuration,
  getHdExportSpec,
  getOutroStateAtFrame,
  getTotalFramesWithOutro,
  resolveActiveBrollCut,
  scaleSegmentsToTargetDuration,
} from './proEditorEngine';
import {
  formatProductionDateStamp,
  getEditorialKineticLines,
} from './editorialReferenceStyle';
import {
  buildFallbackThumbnailVariants,
  getThumbnailExportDimensions,
  normalizeThumbnailCopy,
  THUMBNAIL_STYLE_PALETTES,
} from './thumbnailStudio';
import {
  buildAiSceneVisualPrompt,
  buildProceduralEditorialSvg,
  detectAiVisualTheme,
  sanitizeAndValidateAiSvg,
  svgToDataUrl,
} from './aiVisualGenerator';
import {
  assignUploadedClipsToSegments,
  buildLocalMediaClipAsset,
  classifyUploadedMediaFile,
} from './localMediaUpload';
import {
  AI_PHOTOREALISTIC_NEWS_BANK,
  buildGeminiPhotoDirectorPrompt,
  selectPhotorealisticAiPhotos,
} from './aiPhotoCurator';
import {
  DEFAULT_UPLOAD_CHUNK_BYTES,
  formatFileSizeLabel,
  sanitizeExportFilename,
  sliceByteRanges,
} from './videoExportDownload';
import { computeBackgroundMotionTransform } from './backgroundMotion';
import type { AudienceComment, MediaClipAsset, NewsProject, ScriptSegment, VoiceNarratorProfile } from '../types';

const sampleSegments: ScriptSegment[] = [
  {
    id: 's1',
    label: 'Hook Visual',
    narration: 'Indonesia resmi mempercepat proyek energi surya terapung.',
    caption: 'Indonesia resmi mempercepat proyek energi surya terapung nasional.',
    lowerThird: 'BREAKING: AKSELERASI ENERGI SURYA TERAPUNG',
    durationFrames: 180,
    cameraPreset: 'medium',
    emotion: 'emphatic',
    visualQuery: 'floating solar panels',
    visualLayout: 'fullscreen',
    sourceName: 'Kementerian ESDM',
    clipType: 'image',
    clipUrl: '/src/assets/images/broll_floating_solar_1797036302504.jpg',
    clipCredit: 'Dokumentasi Udara',
  },
  {
    id: 's2',
    label: 'Fakta Sumber',
    narration: 'Kapasitas pembangkit ditargetkan menembus dua gigawatt pada akhir tahun depan.',
    caption: 'Target kapasitas mencapai 2 GW untuk pasokan listrik bersih.',
    lowerThird: 'TARGET 2 GW ENERGI BERSIH 2027',
    durationFrames: 210,
    cameraPreset: 'closeup',
    emotion: 'serious',
    visualQuery: 'solar energy grid',
    visualLayout: 'pip-card',
    sourceName: 'IEA Report',
    clipType: 'image',
    clipUrl: '/src/assets/images/broll_reservoir_panels_1797036303023.jpg',
    clipCredit: 'Cuplikan Lapangan',
  },
];

function buildDummyWav(durationSec: number, sampleRate = 24000): Uint8Array {
  const numSamples = Math.round(durationSec * sampleRate);
  const pcmBytes = numSamples * 2;
  const buf = new Uint8Array(44 + pcmBytes);
  const view = new DataView(buf.buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcmBytes, true);
  return buf;
}

test('timeline frame calculations and timecode formatting', () => {
  assert.equal(getTotalFrames(sampleSegments), 390);
  assert.equal(frameToTimecode(0), '00:00:00');
  assert.equal(frameToTimecode(45), '00:01:15');
  assert.equal(frameToTimecode(1830), '01:01:00');
});

test('getActiveSegmentAtFrame resolves segment boundaries accurately', () => {
  const first = getActiveSegmentAtFrame(sampleSegments, 90);
  assert.ok(first);
  assert.equal(first.segment.id, 's1');
  assert.equal(first.index, 0);
  assert.equal(first.localFrame, 90);

  const second = getActiveSegmentAtFrame(sampleSegments, 180);
  assert.ok(second);
  assert.equal(second.segment.id, 's2');
  assert.equal(second.index, 1);
  assert.equal(second.localFrame, 0);
});

test('getActiveCaptionChunk pages words and weights active word by speech cadence', () => {
  const chunk = getActiveCaptionChunk('Satu dua tiga empat lima enam tujuh delapan sembilan sepuluh', 0.85, 6);
  assert.deepEqual(chunk.words, ['tujuh', 'delapan', 'sembilan', 'sepuluh']);
  assert.equal(chunk.activeWordIndex, 2);

  // When progress enters trailing breath pause (progress > speechRatio), highlight stays on last word
  const trailing = getActiveCaptionChunk('Berita terkini dari Jakarta hari ini.', 0.96, 8, 0.9);
  assert.equal(trailing.activeWordIndex, trailing.words.length - 1);
});

test('parseWavBuffer and concatWavSegments compute exact per-segment voiceover timings', () => {
  const seg1Wav = buildDummyWav(2.5);
  const seg2Wav = buildDummyWav(3.0);
  const parsed = parseWavBuffer(seg1Wav);
  assert.equal(parsed.sampleRate, 24000);
  assert.equal(parsed.durationSec, 2.5);

  const combined = concatWavSegments(
    [
      { id: 's1', wavBytes: seg1Wav },
      { id: 's2', wavBytes: seg2Wav },
    ],
    { pauseMsBetweenSegments: 250, fps: 30 },
  );

  assert.equal(combined.segmentTimings.length, 2);
  assert.equal(combined.segmentTimings[0].startSec, 0);
  assert.equal(combined.segmentTimings[0].speechDurationSec, 2.5);
  assert.equal(combined.segmentTimings[0].durationSec, 2.75);
  assert.equal(combined.segmentTimings[0].durationFrames, 83);
  assert.equal(combined.segmentTimings[1].startSec, 2.75);
  assert.equal(combined.segmentTimings[1].durationSec, 3.0);
  assert.equal(combined.segmentTimings[1].durationFrames, 90);
  assert.equal(combined.totalDurationSec, 5.75);

  const reparsed = parseWavBuffer(combined.wavBytes);
  assert.equal(reparsed.durationSec, 5.75);
});

test('applyVoiceoverTimingsToSegments syncs segment duration and caption text verbatim', () => {
  const synced = applyVoiceoverTimingsToSegments(
    sampleSegments,
    [
      { id: 's1', startSec: 0, endSec: 4.2, speechDurationSec: 3.96, durationSec: 4.2, durationFrames: 126 },
      { id: 's2', startSec: 4.2, endSec: 9.0, speechDurationSec: 4.8, durationSec: 4.8, durationFrames: 144 },
    ],
    true,
  );
  assert.equal(synced[0].durationFrames, 126);
  assert.equal(synced[0].caption, sampleSegments[0].narration);
  assert.equal(synced[0].voiceSpeechDurationSec, 3.96);
  assert.equal(synced[1].durationFrames, 144);
  assert.equal(synced[1].voiceStartSec, 4.2);
});

test('evaluateExportGate blocks hoax scripts and allows verified scripts', () => {
  const blocked = evaluateExportGate('hoax', 18);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.severity, 'blocked');

  const verified = evaluateExportGate('verified', 94);
  assert.equal(verified.allowed, true);
  assert.equal(verified.severity, 'ok');

  const warning = evaluateExportGate('needs_review', 65);
  assert.equal(warning.allowed, true);
  assert.equal(warning.severity, 'warning');
});

test('buildMonthCalendarGrid builds a 42-cell Monday-aligned grid', () => {
  const grid = buildMonthCalendarGrid(2026, 11); // December 2026
  assert.equal(grid.length, 42);
  const inMonth = grid.filter((c) => c.inCurrentMonth);
  assert.equal(inMonth.length, 31);
  assert.equal(inMonth[0].dateStr, '2026-12-01');
  assert.equal(inMonth[30].dateStr, '2026-12-31');
});

test('aggregateSentiment computes exact percentage breakdown', () => {
  const comments: AudienceComment[] = [
    { id: '1', author: 'A', platform: 'youtube', videoTitle: 'V1', text: 'Bagus', likes: 5, timestamp: '1j', sentiment: 'positive', score: 90 },
    { id: '2', author: 'B', platform: 'tiktok', videoTitle: 'V1', text: 'Mantap', likes: 3, timestamp: '2j', sentiment: 'positive', score: 85 },
    { id: '3', author: 'C', platform: 'instagram', videoTitle: 'V1', text: 'Biasa saja', likes: 1, timestamp: '3j', sentiment: 'neutral', score: 70 },
    { id: '4', author: 'D', platform: 'x', videoTitle: 'V1', text: 'Kurang jelas', likes: 2, timestamp: '4j', sentiment: 'negative', score: 80 },
  ];
  const dist = aggregateSentiment(comments);
  assert.equal(dist.total, 4);
  assert.equal(dist.positivePct, 50);
  assert.equal(dist.neutralPct, 25);
  assert.equal(dist.negativePct, 25);
});

test('getNarratorVoiceDirection picks native Indonesian or English vocal direction', () => {
  const narrator: VoiceNarratorProfile = {
    id: 'n1',
    name: 'Narator Berita',
    role: 'Desk',
    specialty: 'Berita Utama',
    voiceName: 'Kore',
    voiceStyle: 'Tegas Bahasa Indonesia',
    voiceStyleEn: 'Crisp international English news narration',
    accentColor: '#38bdf8',
    studioColor: '#0f172a',
  };
  assert.equal(getNarratorVoiceDirection(narrator, 'id'), 'Tegas Bahasa Indonesia');
  assert.equal(getNarratorVoiceDirection(narrator, 'en'), 'Crisp international English news narration');
});

test('bilingual edition snapshot and instant switching preserve independent ID and EN voiceovers and clips', () => {
  const baseProject: NewsProject = {
    id: 'p1',
    title: 'Judul Berita Indonesia',
    summary: 'Ringkasan berita Indonesia',
    category: 'Energi',
    language: 'id',
    aspectRatio: '9:16',
    avatarId: 'n1',
    suitColor: '#0f172a',
    studioColor: '#020617',
    cameraPreset: 'medium',
    gestureIntensity: 60,
    showCaptions: true,
    showLowerThird: true,
    showSourceBadge: true,
    showBrandLogo: true,
    brandLogoUrl: '/assets/aistudio/KISAH_KITA_LOGO_PODCAST_NO_BG_1_bbcc3ff3.png',
    brandLogoPosition: 'top-right',
    bgmEnabled: true,
    bgmTrackId: 'breaking-pulse',
    bgmVolume: 0.16,
    bgmAutoDuck: true,
    syncCaptionsWithVoice: true,
    tags: ['#BeritaIndonesia'],
    sources: [],
    mediaPool: [],
    segments: sampleSegments,
    voiceAudioUrl: 'data:audio/wav;base64,SUQ=',
    voiceSynced: true,
    voiceTotalDurationSec: 12.5,
    factCheckStatus: 'verified',
    accuracyScore: 94,
    updatedAt: '2026-12-11T00:00:00.000Z',
  };

  // Cache miss when English edition has not been created yet
  const miss = switchCachedLanguageEdition(baseProject, 'en');
  assert.equal(miss.hitCache, false);
  assert.equal(miss.project.language, 'id');

  // Apply an English edition with its own voiceover
  const enEdition = {
    language: 'en' as const,
    title: 'English Global Headline',
    summary: 'English global summary',
    tags: ['#GlobalNews'],
    segments: [
      {
        id: 's1',
        label: 'Visual Hook',
        narration: 'Indonesia accelerates floating solar deployment.',
        caption: 'Indonesia accelerates floating solar deployment.',
        lowerThird: 'BREAKING: FLOATING SOLAR PUSH',
        durationFrames: 150,
        voiceStartSec: 0,
        voiceEndSec: 5,
        voiceSpeechDurationSec: 4.8,
      },
      {
        id: 's2',
        label: 'Source Data',
        narration: 'Total capacity targets two gigawatts next year.',
        caption: 'Target capacity hits 2 GW next year.',
        lowerThird: '2 GW CLEAN ENERGY TARGET',
        durationFrames: 165,
        voiceStartSec: 5,
        voiceEndSec: 10.5,
        voiceSpeechDurationSec: 5.5,
      },
    ],
    voiceAudioUrl: 'data:audio/wav;base64,RU4=',
    voiceSynced: true,
    voiceTotalDurationSec: 10.5,
    updatedAt: '2026-12-11T00:01:00.000Z',
  };

  const switchedToEn = applyEditionToProject(baseProject, 'en', enEdition);
  assert.equal(switchedToEn.language, 'en');
  assert.equal(switchedToEn.title, 'English Global Headline');
  assert.equal(switchedToEn.voiceAudioUrl, 'data:audio/wav;base64,RU4=');
  assert.equal(switchedToEn.segments[0].clipUrl, sampleSegments[0].clipUrl); // visual clip preserved
  assert.equal(switchedToEn.segments[0].durationFrames, 150);
  assert.equal(switchedToEn.editions?.id?.voiceAudioUrl, 'data:audio/wav;base64,SUQ=');

  // Switch back to ID instantaneously using cache
  const backToId = switchCachedLanguageEdition(switchedToEn, 'id');
  assert.equal(backToId.hitCache, true);
  assert.equal(backToId.project.language, 'id');
  assert.equal(backToId.project.title, 'Judul Berita Indonesia');
  assert.equal(backToId.project.voiceAudioUrl, 'data:audio/wav;base64,SUQ=');
  assert.equal(backToId.project.editions?.en?.voiceAudioUrl, 'data:audio/wav;base64,RU4=');

  // Snapshot reflects active language accurately
  const snap = snapshotCurrentEdition(backToId.project);
  assert.equal(snap.language, 'id');
  assert.equal(snap.segments.length, 2);
});

function buildDummyMp3(frameCount: number): Uint8Array {
  // MPEG-2 Layer III, 64 kbps, 24000 Hz, mono => 192 bytes/frame, 24ms/frame
  const frameSize = 192;
  const out = new Uint8Array(frameCount * frameSize);
  for (let i = 0; i < frameCount; i++) {
    const off = i * frameSize;
    out[off] = 0xff;
    out[off + 1] = 0xf3;
    out[off + 2] = 0x84;
    out[off + 3] = 0xc4;
  }
  return out;
}

test('ensureWavBuffer wraps headerless PCM in a valid RIFF/WAV header', () => {
  const rawPcm = new Uint8Array(48000); // 1.0 sec at 24kHz 16-bit mono
  const wrapped = ensureWavBuffer(rawPcm);
  assert.equal(wrapped.byteLength, 44 + 48000);
  const parsed = parseWavBuffer(wrapped);
  assert.equal(parsed.durationSec, 1);
  assert.equal(parsed.sampleRate, 24000);
  // Already-valid WAV stays unchanged
  const again = ensureWavBuffer(wrapped);
  assert.equal(again.byteLength, wrapped.byteLength);
});

test('parseMp3Frames and concatMp3Segments compute exact per-segment durations and pauses', () => {
  const seg1 = buildDummyMp3(100); // 100 * 0.024s = 2.400s
  const seg2 = buildDummyMp3(125); // 125 * 0.024s = 3.000s

  const parsed1 = parseMp3Frames(seg1);
  assert.equal(parsed1.frameCount, 100);
  assert.equal(parsed1.sampleRate, 24000);
  assert.ok(Math.abs(parsed1.durationSec - 2.4) < 0.001);

  const combined = concatMp3Segments(
    [
      { id: 's1', mp3Bytes: seg1 },
      { id: 's2', mp3Bytes: seg2 },
    ],
    { pauseMsBetweenSegments: 240, fps: 30 }, // 10 silent frames = 0.240s
  );
  assert.equal(combined.segmentTimings.length, 2);
  assert.equal(combined.segmentTimings[0].startSec, 0);
  assert.equal(combined.segmentTimings[0].speechDurationSec, 2.4);
  assert.equal(combined.segmentTimings[0].durationSec, 2.64);
  assert.equal(combined.segmentTimings[0].durationFrames, 79);
  assert.equal(combined.segmentTimings[1].startSec, 2.64);
  assert.equal(combined.segmentTimings[1].durationSec, 3);
  assert.equal(combined.totalDurationSec, 5.64);

  const reparsed = parseMp3Frames(combined.mp3Bytes);
  assert.equal(reparsed.frameCount, 235); // 100 + 10 silent + 125
});

test('splitTextForTtsChunks splits long sentences cleanly without exceeding max length', () => {
  const longText =
    'Indonesia resmi mempercepat ekspansi pembangkit listrik tenaga surya terapung di sejumlah waduk strategis nasional. Target kapasitas menembus dua gigawatt untuk mendukung pasokan listrik bersih regional pada akhir tahun depan.';
  const chunks = splitTextForTtsChunks(longText, 120);
  assert.ok(chunks.length >= 2);
  for (const c of chunks) {
    assert.ok(c.length <= 120);
  }
  assert.equal(chunks.join(' '), longText);
});

test('estimateSegmentTimingsFromDuration allocates total audio duration proportionally', () => {
  const timings = estimateSegmentTimingsFromDuration(
    [
      { id: 'a', text: 'Berita singkat hari ini.' },
      { id: 'b', text: 'Laporan investigasi lengkap mengenai akselerasi proyek energi terbarukan di seluruh Asia Tenggara.' },
    ],
    12.0,
    30,
  );
  assert.equal(timings.length, 2);
  assert.equal(timings[0].startSec, 0);
  assert.equal(timings[1].endSec, 12);
  assert.ok(timings[1].durationSec > timings[0].durationSec);
});

test('scoreMediaClipRelevance rejects logos/maps/diagrams and prioritizes accurate editorial photos', () => {
  // Reject logos, maps, diagrams, tiny icons
  assert.equal(
    scoreMediaClipRelevance(
      { title: 'File:Antam_official_logo.png', type: 'image', width: 800, height: 600, sourceKind: 'wikimedia-commons' },
      'gold bullion bars market',
      'Antam',
    ),
    -1,
  );
  assert.equal(
    scoreMediaClipRelevance(
      { title: 'File:Indonesia_locator_map.png', type: 'image', width: 1000, height: 700, sourceKind: 'wikimedia-commons' },
      'Indonesia economy',
    ),
    -1,
  );
  assert.equal(
    scoreMediaClipRelevance(
      { title: 'File:Gold_bars.jpg', type: 'image', width: 200, height: 150, sourceKind: 'wikimedia-commons' },
      'gold bars',
    ),
    -1,
  );
  // Zero-match Wikimedia hit gets 0
  assert.equal(
    scoreMediaClipRelevance(
      { title: 'File:Random_mountain_sunset.jpg', type: 'image', width: 1200, height: 800, sourceKind: 'wikimedia-commons' },
      'central bank interest rate',
      'Bank Indonesia',
    ),
    0,
  );
  // High relevance for matched Wikipedia lead photo and matched Commons photo
  const wikiScore = scoreMediaClipRelevance(
    { title: 'Gold bar bullion reserves', type: 'image', width: 1200, height: 800, sourceKind: 'wikipedia-lead' },
    'gold bar bullion',
    'Gold',
  );
  const commonsScore = scoreMediaClipRelevance(
    { title: 'File:Gold_bullion_bars_vault.jpg', type: 'image', width: 1200, height: 800, sourceKind: 'wikimedia-commons' },
    'gold bar bullion',
    'Gold',
  );
  assert.ok(wikiScore > 15);
  assert.ok(commonsScore >= 5);
});

test('extractSafePublicUrl extracts public news URLs and blocks private/loopback hosts', () => {
  assert.equal(
    extractSafePublicUrl('Buatkan video dari berita ini: https://www.kompas.com/tren/read/2026/emas-antam.'),
    'https://www.kompas.com/tren/read/2026/emas-antam',
  );
  assert.equal(extractSafePublicUrl('http://localhost:3000/secret'), null);
  assert.equal(extractSafePublicUrl('http://127.0.0.1/admin'), null);
  assert.equal(extractSafePublicUrl('http://169.254.169.254/latest/meta-data/'), null);
  assert.equal(extractSafePublicUrl('http://192.168.1.10/internal'), null);
  assert.equal(extractSafePublicUrl('http://10.0.0.5/private'), null);
  assert.equal(extractSafePublicUrl('Harga emas Antam naik hari ini'), null);
});

test('alignWavBoundariesToBreathPauses snaps segment boundaries onto real PCM silence valleys', () => {
  // Construct a 6.0s 16-bit 24kHz mono WAV with speech tone everywhere EXCEPT a real 300ms breath silence at 2.60s..2.90s
  const sampleRate = 24000;
  const wav = buildDummyWav(6.0, sampleRate);
  const view = new DataView(wav.buffer, 44);
  const totalSamples = 6 * sampleRate;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const inBreathPause = t >= 2.6 && t <= 2.9;
    const amp = inBreathPause ? 0 : Math.round(Math.sin(2 * Math.PI * 220 * t) * 14000);
    view.setInt16(i * 2, amp, true);
  }

  // Two equal-length texts would naively split at 3.00s, so breath-pause alignment must snap into ~2.60..2.90s!
  const aligned = alignWavBoundariesToBreathPauses(
    wav,
    [
      { id: 's1', text: 'Harga emas batangan hari ini kembali mencatat rekor tertinggi.' },
      { id: 's2', text: 'Lonjakan permintaan global mendorong nilai logam mulia menguat.' },
    ],
    30,
  );

  assert.equal(aligned.totalDurationSec, 6);
  assert.equal(aligned.segmentTimings.length, 2);
  const cut = aligned.segmentTimings[0].endSec;
  assert.ok(cut >= 2.58 && cut <= 2.92, `Expected boundary to snap into breath pause [2.58..2.92], got ${cut}`);
  assert.equal(aligned.segmentTimings[1].startSec, cut);
  assert.equal(aligned.segmentTimings[1].endSec, 6);
});

test('remotionMotion interpolate and springValue produce deterministic clamped motion curves', () => {
  assert.equal(interpolate(0, [0, 10], [100, 200]), 100);
  assert.equal(interpolate(5, [0, 10], [100, 200]), 150);
  assert.equal(interpolate(15, [0, 10], [100, 200]), 200);
  assert.equal(interpolate(-5, [0, 10], [100, 200]), 100);

  assert.equal(springValue(0, 30), 0);
  const mid = springValue(8, 30);
  const settled = springValue(45, 30);
  assert.ok(mid > 0.3 && mid <= 1.12, `Expected mid spring > 0.3, got ${mid}`);
  assert.ok(Math.abs(settled - 1) < 0.05, `Expected settled spring ~1, got ${settled}`);
});

test('detectNewsVisualTheme maps news stories to accurate Remotion motion-graphic themes', () => {
  assert.equal(
    detectNewsVisualTheme({ category: 'Ekonomi', headline: 'Harga Emas Antam Naik Jelang Rapat FOMC' }),
    'finance',
  );
  assert.equal(
    detectNewsVisualTheme({ category: 'Energi', headline: 'Ekspansi PLTS Terapung Target 2 GW' }),
    'energy',
  );
  assert.equal(
    detectNewsVisualTheme({ category: 'Teknologi', headline: 'Chip AI Generasi Baru Resmi Diluncurkan' }),
    'tech',
  );
  assert.equal(
    detectNewsVisualTheme({ category: 'Internasional', headline: 'KTT Diplomasi Global Bahas Kebijakan Baru' }),
    'geopolitics',
  );
  assert.equal(
    detectNewsVisualTheme({ category: 'Olahraga', headline: 'Timnas Siap Hadapi Laga Kualifikasi' }),
    'breaking',
  );
  assert.equal(getRemotionThemePalette('finance').primary, '#f59e0b');
});

test('evaluateFreeLicense approves CC0/Public Domain/CC-BY and strictly rejects NC/ND/Fair Use/Copyrighted', () => {
  const cc0 = evaluateFreeLicense('CC0 1.0');
  assert.equal(cc0.isFree, true);
  assert.equal(cc0.tier, 'zero-copyright');

  const pd = evaluateFreeLicense('Public domain');
  assert.equal(pd.isFree, true);
  assert.equal(pd.tier, 'zero-copyright');

  const ccBy = evaluateFreeLicense('CC BY 4.0');
  assert.equal(ccBy.isFree, true);
  assert.equal(ccBy.tier, 'open-commercial');
  assert.ok(cc0.bonusScore > ccBy.bonusScore);

  // Strict rejections for monetization safety
  assert.equal(evaluateFreeLicense('CC BY-NC 4.0').isFree, false);
  assert.equal(evaluateFreeLicense('CC BY-ND 4.0').isFree, false);
  assert.equal(evaluateFreeLicense('Fair use').isFree, false);
  assert.equal(evaluateFreeLicense('All rights reserved').isFree, false);
  assert.equal(evaluateFreeLicense('Copyrighted').isFree, false);
  assert.equal(evaluateFreeLicense('').isFree, false);
});

test('scoreMediaClipRelevance enforces free license, rejects toys/watermarks, and blocks off-topic entity hits', () => {
  // Reject non-commercial / copyrighted license even when title matches
  assert.equal(
    scoreMediaClipRelevance(
      {
        title: 'Gold bullion bars vault',
        type: 'image',
        width: 1200,
        height: 800,
        license: 'CC BY-NC 4.0',
        sourceKind: 'wikimedia-commons',
      },
      'gold bullion bars',
    ),
    -1,
  );

  // Reject toy / Lego / watermarked stock hits
  assert.equal(
    scoreMediaClipRelevance(
      {
        title: 'Fischertechnik solar power toy animation',
        type: 'video',
        width: 1280,
        height: 720,
        license: 'CC BY 3.0',
        sourceKind: 'wikimedia-commons',
      },
      'solar power energy',
    ),
    -1,
  );

  // Reject off-topic entity hit (e.g., LRT train in Palembang during a gold-price economy story)
  assert.equal(
    scoreMediaClipRelevance(
      {
        title: 'LRT Palembang station train',
        type: 'image',
        width: 1280,
        height: 720,
        license: 'CC BY-SA 4.0',
        sourceKind: 'wikipedia-free',
      },
      'gold jewelry shop display',
      'Palembang',
      'Ekonomi Harga Emas Antam',
    ),
    0,
  );

  // Prioritize zero-copyright Public Domain / CC0 theme-matched video over CC-BY image
  const pdVideoScore = scoreMediaClipRelevance(
    {
      title: 'NASA Solar Power Energy Array',
      type: 'video',
      width: 1280,
      height: 720,
      license: 'Public domain',
      sourceKind: 'wikimedia-commons',
    },
    'solar power energy',
    undefined,
    'Energi Surya PLTS',
  );
  const ccByImgScore = scoreMediaClipRelevance(
    {
      title: 'Solar power panels field',
      type: 'image',
      width: 1280,
      height: 720,
      license: 'CC BY 4.0',
      sourceKind: 'wikimedia-commons',
    },
    'solar power energy',
    undefined,
    'Energi Surya PLTS',
  );
  assert.ok(pdVideoScore > ccByImgScore, `Expected PD video (${pdVideoScore}) > CC-BY image (${ccByImgScore})`);
});

test('buildNarrationIllustrationSpec derives accurate Remotion motif, metric, and bullets from scene narration', () => {
  const goldUp = buildNarrationIllustrationSpec({
    category: 'Ekonomi',
    headline: 'Harga Emas Antam Menguat',
    narration: 'Harga emas Antam hari ini naik menembus Rp 1,92 juta per gram akibat lonjakan permintaan global.',
  });
  assert.equal(goldUp.motif, 'chart-up');
  assert.equal(goldUp.trendDirection, 'up');
  assert.equal(goldUp.highlightMetric, 'RP 1,92 JUTA');
  assert.ok(goldUp.bulletPoints.length >= 1);

  const marketDown = buildNarrationIllustrationSpec({
    category: 'Ekonomi',
    headline: 'IHSG Terkoreksi',
    narration: 'Indeks saham gabungan turun 2,4% di sesi penutupan sore ini akibat tekanan aksi jual investor.',
  });
  assert.equal(marketDown.motif, 'chart-down');
  assert.equal(marketDown.trendDirection, 'down');
  assert.equal(marketDown.highlightMetric, '2,4%');

  const energy = buildNarrationIllustrationSpec({
    category: 'Energi',
    headline: 'Ekspansi PLTS Terapung',
    narration: 'Pembangkit listrik tenaga surya terapung menargetkan kapasitas 2 GW di beberapa waduk utama.',
  });
  assert.equal(energy.motif, 'energy-grid');
  assert.equal(energy.highlightMetric, '2 GW');

  const ai = buildNarrationIllustrationSpec({
    category: 'Teknologi',
    headline: 'Chip AI Generasi Baru',
    narration: 'Produsen semikonduktor meluncurkan chip kecerdasan buatan hemat daya untuk pusat data regional.',
    bulletPoints: ['Chip AI Baru', 'Hemat Daya 40%'],
  });
  assert.equal(ai.motif, 'ai-network');
  assert.deepEqual(ai.bulletPoints, ['Chip AI Baru', 'Hemat Daya 40%']);

  const infra = buildNarrationIllustrationSpec({
    category: 'Nasional',
    headline: 'Uji Coba MRT Jalur Baru',
    narration: 'Proyek transportasi kereta MRT fase dua mulai uji coba lintas pusat kota Jakarta tahun 2026.',
  });
  assert.equal(infra.motif, 'infrastructure');

  const diplomacy = buildNarrationIllustrationSpec({
    category: 'Internasional',
    headline: 'KTT ASEAN Bahas Perdagangan',
    narration: 'Para pemimpin negara ASEAN sepakat memperkuat jalur ekspor dan diplomasi kawasan.',
  });
  assert.equal(diplomacy.motif, 'globe-diplomacy');
});

test('computeVoiceFingerprint and isVoiceoverSyncedWithScript detect stale voiceover on narration or narrator changes', () => {
  const fp1 = computeVoiceFingerprint(sampleSegments, 'id', 'n1');
  const projectSynced = {
    segments: sampleSegments,
    language: 'id' as const,
    avatarId: 'n1',
    voiceAudioUrl: 'data:audio/wav;base64,AAA',
    voiceSynced: true,
    voiceFingerprint: fp1,
  };
  assert.equal(isVoiceoverSyncedWithScript(projectSynced), true);

  // Editing narration invalidates sync immediately
  const editedSegments = [
    { ...sampleSegments[0], narration: 'Narasi baru yang sudah diubah oleh pengguna.' },
    sampleSegments[1],
  ];
  assert.equal(
    isVoiceoverSyncedWithScript({ ...projectSynced, segments: editedSegments }),
    false,
  );

  // Switching narrator voice invalidates sync
  assert.equal(
    isVoiceoverSyncedWithScript({ ...projectSynced, avatarId: 'n2' }),
    false,
  );

  // Switching language invalidates sync
  assert.equal(
    isVoiceoverSyncedWithScript({ ...projectSynced, language: 'en' as const }),
    false,
  );
});

test('100% video-only pipeline parses YouTube & Mixkit clips, detects animated WebP clips, and rejects static photos', () => {
  const sampleMixkitHtml = `
    <div data-item-grid--video-player-item-id-value="46623">
      <img src="https://assets.mixkit.co/videos/46623/46623-thumb-360-0.jpg" alt="Aerial shot of solar farm">
    </div>
    <div data-item-grid--video-player-item-id-value="23083">
      <img src="https://assets.mixkit.co/videos/23083/23083-thumb-360-2.jpg" alt="Field of solar panels">
    </div>
  `;
  const mixkitCards = parseMixkitVideoCards(sampleMixkitHtml);
  assert.equal(mixkitCards.length, 2);
  assert.equal(mixkitCards[0].id, '46623');
  assert.equal(mixkitCards[0].mp4Url, 'https://assets.mixkit.co/videos/46623/46623-720.mp4');
  assert.ok(mixkitCards[0].title.toLowerCase().includes('solar'));

  const sampleYtData = {
    contents: {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [
              {
                itemSectionRenderer: {
                  contents: [
                    {
                      videoRenderer: {
                        videoId: 'abc123XYZ00',
                        title: { runs: [{ text: 'Floating Solar Power Plant Indonesia News' }] },
                        ownerText: { runs: [{ text: 'Global Energy News' }] },
                        thumbnail: {
                          thumbnails: [{ url: 'https://i.ytimg.com/vi/abc123XYZ00/hqdefault.jpg' }],
                        },
                        richThumbnail: {
                          movingThumbnailRenderer: {
                            movingThumbnailDetails: {
                              thumbnails: [
                                {
                                  url: 'https://i.ytimg.com/an_webp/abc123XYZ00/mqdefault_6s.webp?du=3000&sqp=TEST',
                                },
                              ],
                            },
                          },
                        },
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      },
    },
  };
  const ytClips = extractYoutubeVideoClipsFromInitialData(sampleYtData, 5);
  assert.equal(ytClips.length, 1);
  assert.equal(ytClips[0].videoId, 'abc123XYZ00');
  assert.equal(ytClips[0].channel, 'Global Energy News');
  assert.ok(ytClips[0].movingWebpUrl.includes('/an_webp/'));
  assert.equal(isAnimatedVideoClipUrl(ytClips[0].movingWebpUrl), true);
  assert.equal(
    isAnimatedVideoClipUrl(
      `/api/media/proxy?url=${encodeURIComponent(ytClips[0].movingWebpUrl)}`,
    ),
    true,
  );
  assert.equal(
    isAnimatedVideoClipUrl(
      '/api/media/proxy?url=https%3A%2F%2Fassets.mixkit.co%2Fvideos%2F46623%2F46623-720.mp4',
    ),
    false,
  );

  const mixed = [
    {
      id: 'v1',
      type: 'video' as const,
      url: '/api/media/proxy?url=https%3A%2F%2Fassets.mixkit.co%2Fvideos%2F46623%2F46623-720.mp4',
    },
    { id: 'img1', type: 'image' as const, url: 'https://example.com/photo.jpg' },
    {
      id: 'yt1',
      type: 'video' as const,
      url: '/api/media/proxy?url=https%3A%2F%2Fi.ytimg.com%2Fan_webp%2Fabc123XYZ00%2Fmqdefault_6s.webp',
    },
  ];
  const videoOnly = filterVideoOnlyClips(mixed);
  assert.equal(videoOnly.length, 2);
  assert.ok(videoOnly.every((c) => c.type === 'video'));

  const ytScore = scoreMediaClipRelevance(
    {
      title: 'Floating Solar Power Plant Indonesia News',
      description: 'Global Energy News',
      type: 'video',
      sourceKind: 'youtube-clip',
    },
    'floating solar power plant',
    'PLTS Terapung Indonesia',
  );
  const mixkitScore = scoreMediaClipRelevance(
    {
      title: 'Aerial shot of solar panel farm',
      type: 'video',
      sourceKind: 'mixkit-free',
    },
    'solar panel farm',
    'Energi Surya',
  );
  assert.ok(ytScore >= 18, `Expected YouTube matching clip score >= 18, got ${ytScore}`);
  assert.ok(mixkitScore >= 18, `Expected Mixkit matching clip score >= 18, got ${mixkitScore}`);
});

test('proEditorEngine enforces Short (<=60s) & Long YouTube (>=600s) durations, Full HD 1080p specs, and Animated Logo Outro state', () => {
  // Short strictly clamped 15..60s; Long strictly clamped 600..1800s
  assert.equal(clampTargetDuration('short', 90), 60);
  assert.equal(clampTargetDuration('short', 5), 15);
  assert.equal(clampTargetDuration('short', 45), 45);
  assert.equal(clampTargetDuration('long', 120), 600);
  assert.equal(clampTargetDuration('long', 600), 600);
  assert.equal(clampTargetDuration('long', 2400), 1800);

  // Full HD 1080p & HD 720p specs
  const fhd16 = getHdExportSpec('16:9', 'fhd1080');
  assert.equal(fhd16.width, 1920);
  assert.equal(fhd16.height, 1080);
  const fhd9 = getHdExportSpec('9:16', 'fhd1080');
  assert.equal(fhd9.width, 1080);
  assert.equal(fhd9.height, 1920);
  const hd16 = getHdExportSpec('16:9', 'hd720');
  assert.equal(hd16.width, 1280);
  assert.equal(hd16.height, 720);

  // Exact scaling to 60s Short & 600s Long including 4.5s Outro Logo
  const scaledShort = scaleSegmentsToTargetDuration(sampleSegments, 'short', 60, true, 4.5);
  const totalShortFrames = getTotalFramesWithOutro(scaledShort, true, 4.5);
  assert.equal(totalShortFrames, 1800); // exact 60.0s @ 30fps

  const scaledLong = scaleSegmentsToTargetDuration(sampleSegments, 'long', 600, true, 4.5);
  const totalLongFrames = getTotalFramesWithOutro(scaledLong, true, 4.5);
  assert.equal(totalLongFrames, 18000); // exact 10:00 @ 30fps

  // Outro state triggers right after narrative segments end
  const narrativeEnd = totalShortFrames - 135; // 4.5s * 30fps = 135 frames
  const beforeOutro = getOutroStateAtFrame(scaledShort, narrativeEnd - 1, true, 4.5);
  assert.equal(beforeOutro.isOutroActive, false);
  const insideOutro = getOutroStateAtFrame(scaledShort, narrativeEnd + 60, true, 4.5);
  assert.equal(insideOutro.isOutroActive, true);
  assert.equal(insideOutro.outroLocalFrame, 60);
  assert.ok(insideOutro.outroProgress > 0.4 && insideOutro.outroProgress < 0.5);
});

test('buildNonRepeatingBrollSequence & resolveActiveBrollCut prevent duplicate adjacent clips and slice long chapters into varied sub-cuts', () => {
  const videoPool: MediaClipAsset[] = Array.from({ length: 12 }).map((_, i) => ({
    id: `vid-${i}`,
    title: `Unique News Video ${i + 1}`,
    type: 'video',
    url: `/api/media/proxy?url=https%3A%2F%2Fassets.mixkit.co%2Fvideos%2F${1000 + i}%2F${1000 + i}-720.mp4`,
    posterUrl: `https://assets.mixkit.co/videos/${1000 + i}/thumb.jpg`,
    credit: `Mixkit Clip ${i + 1}`,
  }));

  // Deliberately give 3 long chapters the SAME duplicate clipUrl to test deduplication + multi-shot sub-cut slicing
  const duplicatedChapters: ScriptSegment[] = [0, 1, 2].map((idx) => ({
    ...sampleSegments[0],
    id: `ch-${idx + 1}`,
    label: `Bab ${idx + 1}`,
    durationFrames: 30 * 30, // 30s each -> should auto-slice into ~4 varied sub-cuts
    clipType: 'video',
    clipUrl: videoPool[0].url,
  }));

  const sequenced = buildNonRepeatingBrollSequence(duplicatedChapters, videoPool, 'Energi');
  assert.equal(sequenced.length, 3);

  // Collect every consecutive clip across ALL chapters and sub-cuts: ZERO consecutive repeated video URLs!
  const allCuts = sequenced.flatMap((seg) => seg.brollCuts || []);
  assert.ok(allCuts.length >= 9, `Expected >= 9 multi-shot sub-cuts, got ${allCuts.length}`);

  for (let i = 1; i < allCuts.length; i++) {
    const prev = allCuts[i - 1];
    const curr = allCuts[i];
    if (prev.clipType === 'video' && curr.clipType === 'video') {
      assert.notEqual(
        prev.clipUrl,
        curr.clipUrl,
        `Consecutive B-roll cuts ${i - 1} and ${i} must never repeat the same video URL`,
      );
    }
  }

  // Verify resolveActiveBrollCut switches shots mid-chapter
  const cutStart = resolveActiveBrollCut(sequenced[0], 10);
  const cutMiddle = resolveActiveBrollCut(sequenced[0], 450);
  assert.notEqual(cutStart.cutIndex, cutMiddle.cutIndex);
  assert.ok(cutMiddle.totalCuts >= 3);
});

test('getEditorialKineticLines & formatProductionDateStamp match YouTube editorial reference typography', () => {
  const sampleNarration =
    'Faksi jaringan lama pasca-penetapan tersangka. Apalagi kasus penyadapan ini kini terus didalami penyidik secara intensif di Jakarta.';

  const startBeat = getEditorialKineticLines(sampleNarration, 0.05, 1, false);
  const midBeat = getEditorialKineticLines(sampleNarration, 0.55, 1, false);
  const endBeat = getEditorialKineticLines(sampleNarration, 0.95, 1, false);

  assert.ok(startBeat.totalBeats >= 2, `Expected multiple kinetic beats, got ${startBeat.totalBeats}`);
  assert.equal(startBeat.beatIndex, 0);
  assert.ok(endBeat.beatIndex > startBeat.beatIndex, 'Kinetic beats must advance across timeline progress');
  assert.equal(startBeat.line1, startBeat.line1.toUpperCase());
  assert.equal(startBeat.line2, startBeat.line2.toUpperCase());
  assert.ok(startBeat.line1.length > 0 && startBeat.line2.length > 0, 'Should balance across both White Line 1 and Yellow Line 2');
  assert.ok(!startBeat.line2.endsWith('.'), 'Should strip trailing punctuation for clean display poster text');

  // Vertical mode uses tighter word count per beat
  const vertBeat = getEditorialKineticLines(sampleNarration, 0.1, 1, true);
  const vertWordCount = `${vertBeat.line1} ${vertBeat.line2}`.trim().split(/\s+/).length;
  assert.ok(vertWordCount <= 7, `Expected <= 7 words per vertical beat, got ${vertWordCount}`);

  // Date stamp matches DD/MM/YYYY format
  assert.equal(formatProductionDateStamp(new Date(2026, 11, 5)), '05/12/2026');
  assert.ok(midBeat.line1.length > 0);
});

test('aiVisualGenerator detects news themes, sanitizes AI SVGs strictly, and builds crisp procedural editorial artwork', () => {
  assert.equal(detectAiVisualTheme('Harga Emas Antam Tembus Rekor Bank Sentral', 'Ekonomi'), 'finance');
  assert.equal(detectAiVisualTheme('Ekspansi PLTS Terapung Waduk Cirata', 'Energi'), 'energy');
  assert.equal(detectAiVisualTheme('Sidang Kasus Korupsi dan Penyadapan KPK', 'Hukum'), 'law');
  assert.equal(detectAiVisualTheme('Chip AI Semikonduktor Generasi Baru', 'Teknologi'), 'tech');

  const prompt = buildAiSceneVisualPrompt({
    query: 'golden hour floating solar panels on misty reservoir',
    headline: 'Ekspansi PLTS Terapung 2 GW',
    category: 'Energi',
    aspectRatio: '16:9',
    variantIndex: 1,
  });
  assert.ok(prompt.includes('viewBox="0 0 1280 720"'));
  assert.ok(prompt.includes('ZERO text'));

  // Sanitizer strips <script>, event handlers, external hrefs, and embedded <text> while preserving clean vector shapes
  const unsafeSvg = `\`\`\`svg
  <svg xmlns="http://www.w3.org/2000/svg" onclick="alert(1)">
    <script>alert('xss')</script>
    <text x="10" y="20">BAD WATERMARK</text>
    <rect width="1280" height="720" fill="#0f172a" onmouseover="evil()"/>
    <circle cx="200" cy="200" r="80" fill="#fbbf24"/>
    <circle cx="400" cy="250" r="60" fill="#38bdf8"/>
    <path d="M0 500 L1280 500 L1280 720 L0 720 Z" fill="#020617"/>
    <polygon points="100,400 300,300 500,400" fill="#1e293b"/>
    <polygon points="400,420 650,280 900,420" fill="#1e293b"/>
    <rect x="100" y="520" width="220" height="80" fill="#0ea5e9"/>
    <rect x="360" y="520" width="220" height="80" fill="#0ea5e9"/>
    <rect x="620" y="520" width="220" height="80" fill="#0ea5e9"/>
    <line x1="0" y1="500" x2="1280" y2="500" stroke="#fde047"/>
  </svg>
  \`\`\``;
  const sanitized = sanitizeAndValidateAiSvg(unsafeSvg, 1280, 720);
  assert.equal(sanitized.valid, true);
  assert.ok(sanitized.primitiveCount >= 8);
  assert.ok(!sanitized.svg.includes('<script'));
  assert.ok(!sanitized.svg.includes('<text'));
  assert.ok(!sanitized.svg.includes('onclick'));
  assert.ok(!sanitized.svg.includes('onmouseover'));
  assert.ok(sanitized.svg.includes('viewBox="0 0 1280 720"'));

  const dataUrl = svgToDataUrl(sanitized.svg);
  assert.ok(dataUrl.startsWith('data:image/svg+xml;base64,'));

  // Procedural fallback generates valid high-craft SVG for both 16:9 and 9:16
  const fallback16 = buildProceduralEditorialSvg({
    query: 'kenaikan harga emas global bank sentral',
    category: 'Ekonomi',
    aspectRatio: '16:9',
    variantIndex: 0,
  });
  const check16 = sanitizeAndValidateAiSvg(fallback16, 1280, 720);
  assert.equal(check16.valid, true);
  assert.ok(check16.primitiveCount >= 18);

  const fallback9 = buildProceduralEditorialSvg({
    query: 'sidang kasus penyadapan',
    category: 'Hukum',
    aspectRatio: '9:16',
    variantIndex: 2,
  });
  const check9 = sanitizeAndValidateAiSvg(fallback9, 720, 1280);
  assert.equal(check9.valid, true);
});

test('buildNonRepeatingBrollSequence & resolveActiveBrollCut preserve AI image assets without coercing to video', () => {
  const aiImagePool: MediaClipAsset[] = Array.from({ length: 6 }).map((_, i) => ({
    id: `ai-img-${i}`,
    title: `Visual AI Adegan ${i + 1}`,
    type: 'image',
    url: `data:image/svg+xml;base64,QUlWSVNVQUw=${i}`,
    posterUrl: `data:image/svg+xml;base64,QUlWSVNVQUw=${i}`,
    credit: 'AI Visual · Gemini',
    license: '100% AI Generated · Bebas Hak Cipta',
  }));

  const aiSegments: ScriptSegment[] = [0, 1].map((idx) => ({
    ...sampleSegments[0],
    id: `ai-seg-${idx}`,
    durationFrames: 24 * 30,
    clipType: 'image',
    clipUrl: aiImagePool[0].url,
    clipPosterUrl: aiImagePool[0].url,
  }));

  const sequenced = buildNonRepeatingBrollSequence(aiSegments, aiImagePool, 'Ekonomi');
  const cuts = sequenced.flatMap((s) => s.brollCuts || []);
  const imageCuts = cuts.filter((c) => c.clipType === 'image');
  assert.ok(imageCuts.length >= 4, `Expected >= 4 AI image cuts, got ${imageCuts.length}`);
  for (let i = 1; i < cuts.length; i++) {
    if (cuts[i - 1].clipUrl && cuts[i].clipUrl) {
      assert.notEqual(cuts[i - 1].clipUrl, cuts[i].clipUrl);
    }
  }

  // Fallback resolveActiveBrollCut when brollCuts is omitted preserves clipType: 'image'
  const directCut = resolveActiveBrollCut(
    { ...sampleSegments[0], brollCuts: undefined, clipType: 'image' },
    15,
  );
  assert.equal(directCut.cut.clipType, 'image');
  assert.equal(directCut.cut.clipUrl, sampleSegments[0].clipUrl);
});

test('thumbnailStudio normalizes clickbait viral-portal headlines, dimensions, and builds 3 distinct cover variants', () => {
  assert.deepEqual(getThumbnailExportDimensions('16:9'), { width: 1280, height: 720 });
  assert.deepEqual(getThumbnailExportDimensions('9:16'), { width: 1080, height: 1920 });

  // Normalizer clamps overly long AI text so portal & poster typography never clips
  const norm = normalizeThumbnailCopy({
    kickerBadge: 'viral fakta mengejutkan hari ini juga',
    headlineLine1: 'harga emas dunia melejit drastis melampaui rekor sepanjang masa',
    headlineLine2: 'bank sentral borong cadangan besar besaran seluruh dunia',
    shockBanner: 'nomor 3 paling sering dilewatkan investor ritel setiap bulan sekali',
    teaserExcerpt: 'Lonjakan harga emas dunia kembali mencuri perhatian pasar global saat bank sentral terus memperbesar cadangan.',
    bottomHookLine1: 'tapi apa sebenarnya fakta terbesar',
    bottomHookLine2: 'nomor 3 hari ini?',
    statCallout: 'rekor tertinggi 2026 dunia',
    fallbackTitle: 'Harga Emas Dunia',
    language: 'id',
  });
  assert.ok(norm.kickerBadge.length <= 18);
  assert.ok(norm.headlineLine1.length <= 34);
  assert.ok(norm.headlineLine2.length <= 34);
  assert.ok(norm.shockBanner.length <= 46);
  assert.ok(norm.bottomHookLine1.length <= 20);
  assert.ok(norm.bottomHookLine2.length <= 20);
  assert.ok(norm.statCallout.length <= 18);
  assert.equal(norm.kickerBadge, norm.kickerBadge.toUpperCase());
  assert.equal(norm.portalName, 'BERITA HARI INI');

  // Fallback variants produce 3 distinct clickbait style presets in both ID and EN
  const idVariants = buildFallbackThumbnailVariants({
    title: 'Indonesia Percepat Ekspansi Energi Surya Terapung Menuju Target 2 GW',
    summary: 'Pemanfaatan permukaan waduk strategis meningkatkan efisiensi panel surya.',
    category: 'Energi & Ekonomi',
    language: 'id',
    keyStat: 'TARGET 2 GW',
    backgroundUrl: 'data:image/svg+xml;base64,QUEx',
    altBackgroundUrls: ['data:image/svg+xml;base64,QUIy', 'data:image/svg+xml;base64,QUMz'],
  });
  assert.equal(idVariants.length, 3);
  assert.equal(new Set(idVariants.map((v) => v.stylePreset)).size, 3);
  assert.equal(idVariants[0].layoutMode, 'viral-portal');
  assert.equal(idVariants[0].kickerBadge, 'VIRAL!');
  assert.ok((idVariants[0].shockBanner || '').length > 6);
  assert.ok((idVariants[0].teaserExcerpt || '').length > 20);
  assert.equal(idVariants[0].backgroundUrl, 'data:image/svg+xml;base64,QUEx');
  assert.equal(idVariants[1].backgroundUrl, 'data:image/svg+xml;base64,QUIy');
  assert.ok(THUMBNAIL_STYLE_PALETTES[idVariants[0].stylePreset]);

  const enVariants = buildFallbackThumbnailVariants({
    title: 'Global Gold Prices Surge Past Record Highs Amid Central Bank Buying',
    category: 'Finance',
    language: 'en',
    keyStat: 'RECORD HIGH',
    backgroundUrl: 'data:image/svg+xml;base64,QUEx',
  });
  assert.equal(enVariants.length, 3);
  assert.equal(enVariants[0].kickerBadge, 'VIRAL!');
  assert.equal(enVariants[0].layoutMode, 'viral-portal');
});

test('aiPhotoCurator matches 12+ news themes to 28 real photorealistic .jpg documentary photos with strict theme locking', () => {
  // Every bank entry must be a real .jpg photo (zero vector SVGs, zero external URLs)
  assert.ok(AI_PHOTOREALISTIC_NEWS_BANK.length >= 28, `Expected >= 28 photos, got ${AI_PHOTOREALISTIC_NEWS_BANK.length}`);
  for (const asset of AI_PHOTOREALISTIC_NEWS_BANK) {
    assert.ok(asset.url.startsWith('/src/assets/images/'), `Expected local AI image path, got ${asset.url}`);
    assert.ok(asset.url.endsWith('.jpg'), `Expected .jpg real photograph, got ${asset.url}`);
  }

  // Theme matching accuracy across 12 diverse Indonesian news beats
  const cases: Array<[string, string, string]> = [
    ['Harga emas Antam dunia melonjak ke rekor tertinggi bank sentral', 'Ekonomi', 'ai-photo-finance-gold'],
    ['IHSG bursa saham menguat dan analis pasar pantau suku bunga', 'Ekonomi', 'ai-photo-finance-stock-exchange'],
    ['3 kebiasaan sehari-hari yang ternyata bikin kamu cepat lelah dan kurang tidur', 'Kesehatan', 'ai-photo-tech-smartphone-work'],
    ['Timnas Indonesia menang dramatis di stadion kualifikasi Piala Dunia sepak bola', 'Olahraga', 'ai-photo-sports-football-stadium'],
    ['Dokter spesialis rumah sakit bahas layanan BPJS Kesehatan terbaru', 'Kesehatan', 'ai-photo-health-hospital-doctor'],
    ['Pengembangan chip AI semikonduktor di laboratorium riset', 'Teknologi', 'ai-photo-tech-microchip-lab'],
    ['Pabrik mobil listrik dan baterai EV Indonesia tingkatkan produksi', 'Otomotif', 'ai-photo-auto-ev-factory'],
    ['Sidang vonis pengadilan dan putusan hakim kasus pidana', 'Hukum', 'ai-photo-law-court'],
    ['KPK gelar konferensi pers penetapan tersangka kasus korupsi', 'Hukum', 'ai-photo-law-investigation-police'],
    ['Peringatan BMKG cuaca ekstrem dan banjir bandang tim SAR evakuasi warga', 'Lingkungan', 'ai-photo-climate-weather-disaster'],
    ['Panen raya padi petani jaga ketahanan pangan dan stok beras nasional', 'Pertanian', 'ai-photo-agriculture-rice-harvest'],
    ['Beasiswa LPDP dan kurikulum mahasiswa kampus di perguruan tinggi', 'Pendidikan', 'ai-photo-education-university-campus'],
  ];

  for (const [query, category, expectedPrefix] of cases) {
    const picks = selectPhotorealisticAiPhotos({ query, category, count: 3, strictTopicLock: true });
    assert.ok(picks.length >= 1);
    assert.ok(
      picks[0].id.startsWith(expectedPrefix),
      `Query "${query}" expected ${expectedPrefix}, got ${picks[0].id}`,
    );
  }

  // Strict domain lock: Football & Fatigue/Health results must NEVER leak solar panels or gold bars!
  const footballPicks = selectPhotorealisticAiPhotos({
    query: 'Timnas Indonesia sepak bola laga stadion kualifikasi',
    category: 'Olahraga',
    count: 4,
    strictTopicLock: true,
  });
  for (const pick of footballPicks) {
    assert.ok(!pick.id.includes('solar') && !pick.id.includes('gold'), `Leaked off-topic photo ${pick.id} into football story`);
  }

  // Exclusion prevents consecutive repetition while staying on-theme
  const goldPick = selectPhotorealisticAiPhotos({
    query: 'Harga emas dunia dan pasar investasi saham',
    category: 'Ekonomi',
    count: 1,
  });
  const nextGoldPick = selectPhotorealisticAiPhotos({
    query: 'Harga emas dunia dan pasar investasi saham',
    category: 'Ekonomi',
    count: 1,
    excludeUrls: [goldPick[0].url],
  });
  assert.notEqual(nextGoldPick[0].url, goldPick[0].url);
  assert.ok(!nextGoldPick[0].id.includes('solar'), `Leaked solar into finance story: ${nextGoldPick[0].id}`);

  // Gemini Photo Director prompt includes catalog IDs, video title, coverPhotoId instruction, and narration
  const directorPrompt = buildGeminiPhotoDirectorPrompt(
    [
      { index: 0, headline: 'Harga Emas Rekor', narration: 'Harga emas batangan mencetak rekor tertinggi.' },
      { index: 1, headline: 'Dampak Investor', narration: 'Investor global memburu aset lindung nilai.' },
    ],
    'Ekonomi',
    'Harga Emas Dunia 2026',
  );
  assert.ok(directorPrompt.includes('ai-photo-finance-gold'));
  assert.ok(directorPrompt.includes('ai-photo-sports-football-stadium'));
  assert.ok(directorPrompt.includes('coverPhotoId'));

  // buildNonRepeatingBrollSequence produces ZERO remotion-illustration cuts and ZERO SVG URLs
  const emptyPoolSegments: ScriptSegment[] = [
    { ...sampleSegments[0], id: 'real-1', clipType: 'image', clipUrl: '', durationFrames: 360 },
    { ...sampleSegments[1], id: 'real-2', clipType: 'image', clipUrl: '', durationFrames: 360 },
  ];
  const realSeq = buildNonRepeatingBrollSequence(emptyPoolSegments, [], 'Ekonomi');
  const realCuts = realSeq.flatMap((s) => s.brollCuts || []);
  assert.ok(realCuts.length >= 4);
  for (const cut of realCuts) {
    assert.equal(cut.clipType, 'image', `Expected real image cut, got ${cut.clipType}`);
    assert.ok(cut.clipUrl.endsWith('.jpg'), `Expected .jpg real photo URL, got ${cut.clipUrl}`);
    assert.ok(!cut.clipUrl.startsWith('data:image/svg'), 'Must never return SVG cartoon');
  }
});

test('localMediaUpload classifies photo/video files accurately and supports single-scene and batch per-scene assignment', () => {
  // MIME + extension fallback classification
  assert.equal(classifyUploadedMediaFile('clip.mp4', 'video/mp4'), 'video');
  assert.equal(classifyUploadedMediaFile('iphone_shoot.MOV', ''), 'video');
  assert.equal(classifyUploadedMediaFile('broll.webm', 'video/webm'), 'video');
  assert.equal(classifyUploadedMediaFile('cover.jpg', 'image/jpeg'), 'image');
  assert.equal(classifyUploadedMediaFile('frame.webp', ''), 'image');
  assert.equal(classifyUploadedMediaFile('script.pdf', 'application/pdf'), null);
  assert.equal(classifyUploadedMediaFile('notes.txt', 'text/plain'), null);

  // Build local clips
  const imgClip = buildLocalMediaClipAsset({
    fileName: 'lapangan-berita.jpg',
    kind: 'image',
    blobUrl: 'blob:http://localhost:3000/img-1',
    idSuffix: 't1',
  });
  assert.equal(imgClip.type, 'image');
  assert.equal(imgClip.posterUrl, 'blob:http://localhost:3000/img-1');
  assert.ok(imgClip.credit.includes('Foto Upload'));

  const vidClip = buildLocalMediaClipAsset({
    fileName: 'wawancara-warga.mp4',
    kind: 'video',
    blobUrl: 'blob:http://localhost:3000/vid-2',
    idSuffix: 't2',
  });
  assert.equal(vidClip.type, 'video');
  assert.equal(vidClip.posterUrl, '');
  assert.ok(vidClip.credit.includes('Video Upload'));

  // Prepare 3 scenes with existing brollCuts
  const baseSegments: ScriptSegment[] = [
    {
      ...sampleSegments[0],
      id: 'seg-a',
      label: 'Hook Visual',
      brollCuts: [
        {
          id: 'cut-old',
          clipType: 'image',
          clipUrl: '/old.jpg',
          clipPosterUrl: '/old.jpg',
          clipCredit: 'Old',
          transitionIn: 'zoom-punch',
          cameraPreset: sampleSegments[0].cameraPreset,
        },
      ],
    },
    { ...sampleSegments[1], id: 'seg-b', label: 'Fakta Sumber' },
    { ...sampleSegments[0], id: 'seg-c', label: 'Dampak', clipUrl: '/orig-c.jpg' },
  ];

  // Single-scene upload targets seg-b ONLY, clears brollCuts, leaves seg-a & seg-c untouched
  const singleRes = assignUploadedClipsToSegments(baseSegments, 'seg-b', [vidClip]);
  assert.equal(singleRes.assignedCount, 1);
  assert.deepEqual(singleRes.targetLabels, ['Fakta Sumber']);
  assert.equal(singleRes.firstAssignedSegmentId, 'seg-b');
  assert.equal(singleRes.segments[0].clipUrl, baseSegments[0].clipUrl);
  assert.equal(singleRes.segments[1].clipType, 'video');
  assert.equal(singleRes.segments[1].clipUrl, 'blob:http://localhost:3000/vid-2');
  assert.equal(singleRes.segments[1].brollCuts, undefined);
  assert.equal(singleRes.segments[2].clipUrl, '/orig-c.jpg');

  // Batch upload of 2 files starting from seg-a assigns seg-a and seg-b sequentially, clearing old brollCuts
  const batchRes = assignUploadedClipsToSegments(baseSegments, 'seg-a', [imgClip, vidClip]);
  assert.equal(batchRes.assignedCount, 2);
  assert.deepEqual(batchRes.targetLabels, ['Hook Visual', 'Fakta Sumber']);
  assert.equal(batchRes.segments[0].clipUrl, 'blob:http://localhost:3000/img-1');
  assert.equal(batchRes.segments[0].brollCuts, undefined);
  assert.equal(batchRes.segments[1].clipUrl, 'blob:http://localhost:3000/vid-2');
  assert.equal(batchRes.segments[1].clipType, 'video');
  assert.equal(batchRes.segments[2].clipUrl, '/orig-c.jpg');
});

test('voiceover-to-text sync (trimWavSilence + zero-drift audio clock) and Sport/Horror backgrounds, voices & BGM', () => {
  // 1. Build a 3.0s 16-bit 24kHz WAV with 0.8s leading silence, 1.2s active speech tone, and 1.0s trailing silence
  const sr = 24000;
  const paddedWav = buildDummyWav(3.0, sr);
  const view = new DataView(paddedWav.buffer, 44);
  for (let i = 0; i < 3 * sr; i++) {
    const t = i / sr;
    const isSpeech = t >= 0.8 && t <= 2.0;
    const amp = isSpeech ? Math.round(Math.sin(2 * Math.PI * 300 * t) * 14000) : 0;
    view.setInt16(i * 2, amp, true);
  }
  const parsedPadded = parseWavBuffer(paddedWav);
  const trimmedPcm = trimWavSilence(parsedPadded.pcmData, sr, 1, 16);
  const trimmedDurationSec = trimmedPcm.byteLength / (sr * 2);
  // Active speech is 1.2s + 40ms lead-in + 60ms release (~1.30s), definitely much shorter than 3.0s
  assert.ok(
    trimmedDurationSec >= 1.22 && trimmedDurationSec <= 1.4,
    `Expected trimmed duration in [1.22..1.40]s, got ${trimmedDurationSec}s`,
  );

  // 2. concatWavSegments with trimDeadAir=true computes exact cumulative non-drifting durationFrames
  const combined = concatWavSegments(
    [
      { id: 'seg1', wavBytes: paddedWav },
      { id: 'seg2', wavBytes: paddedWav },
    ],
    { pauseMsBetweenSegments: 210, fps: 30, trimDeadAir: true },
  );
  assert.equal(combined.segmentTimings.length, 2);
  const totalFrames = combined.segmentTimings.reduce((acc, t) => acc + t.durationFrames, 0);
  const expectedTotalFrames = Math.round(combined.totalDurationSec * 30);
  assert.ok(
    Math.abs(totalFrames - expectedTotalFrames) <= 1,
    `Expected zero cumulative frame drift (${totalFrames} vs ${expectedTotalFrames})`,
  );

  // 3. getActiveSegmentAtFrame locks onto [voiceStartSec, voiceEndSec] directly without frame-rounding drift
  const syncedSegments: ScriptSegment[] = [
    {
      ...sampleSegments[0],
      id: 'sync-1',
      durationFrames: 100, // intentionally mismatched rounded frames
      voiceStartSec: 0,
      voiceEndSec: 3.1,
      voiceSpeechDurationSec: 2.9,
    },
    {
      ...sampleSegments[1],
      id: 'sync-2',
      durationFrames: 100,
      voiceStartSec: 3.1,
      voiceEndSec: 6.4,
      voiceSpeechDurationSec: 6.4 - 3.1,
    },
  ];
  // Frame 92 = 3.067s -> still inside sync-1; Frame 94 = 3.133s -> must already be in sync-2!
  const at92 = getActiveSegmentAtFrame(syncedSegments, 92);
  const at94 = getActiveSegmentAtFrame(syncedSegments, 94);
  assert.equal(at92?.segment.id, 'sync-1');
  assert.equal(at94?.segment.id, 'sync-2');
  assert.ok((at94?.progress ?? 1) < 0.05, `Expected fresh progress inside sync-2, got ${at94?.progress}`);

  // 4. Sport & Horror photo pools return distinct photorealistic .jpg backgrounds with strict topic lock
  assert.ok(AI_PHOTOREALISTIC_NEWS_BANK.length >= 34, `Expected >= 34 photos, got ${AI_PHOTOREALISTIC_NEWS_BANK.length}`);
  const sportPicks = selectPhotorealisticAiPhotos({
    query: 'Timnas sepak bola badminton basket atletik stadion laga final',
    category: 'Olahraga / Sport',
    count: 4,
    strictTopicLock: true,
  });
  assert.equal(sportPicks.length, 4);
  assert.equal(new Set(sportPicks.map((p) => p.url)).size, 4);
  for (const p of sportPicks) {
    assert.ok(p.id.startsWith('ai-photo-sports-'), `Expected sport photo, got ${p.id}`);
    assert.ok(p.url.endsWith('.jpg'));
  }

  const horrorPicks = selectPhotorealisticAiPhotos({
    query: 'kisah horor misteri rumah tua angker lorong rumah sakit hutan mistis malam',
    category: 'Horor & Misteri',
    count: 3,
    strictTopicLock: true,
  });
  assert.equal(horrorPicks.length, 3);
  assert.equal(new Set(horrorPicks.map((p) => p.url)).size, 3);
  for (const p of horrorPicks) {
    assert.ok(p.id.startsWith('ai-photo-horror-'), `Expected horror photo, got ${p.id}`);
    assert.ok(p.url.endsWith('.jpg'));
  }

  // 5. Dedicated Sport & Horror narrator characters and procedural BGM presets exist
  const sportNarrator = VOICE_NARRATOR_PROFILES.find((n) => n.id === 'narrator-sport');
  const horrorNarrator = VOICE_NARRATOR_PROFILES.find((n) => n.id === 'narrator-horor');
  assert.ok(sportNarrator && sportNarrator.voiceName === 'Puck');
  assert.ok(horrorNarrator && horrorNarrator.voiceName === 'Enceladus');

  const sportBgm = NEWS_BGM_PRESETS.find((b) => b.id === 'sport-anthem');
  const horrorBgm = NEWS_BGM_PRESETS.find((b) => b.id === 'horror-suspense');
  assert.ok(sportBgm && sportBgm.bpm >= 125);
  assert.ok(horrorBgm && horrorBgm.bpm <= 75);
});

test('single-take continuous TTS consistency: loudness normalization, Viterbi DP paragraph-valley alignment, and smooth gap tightening', () => {
  const sr = 24000;

  // 1. normalizeWavLoudness matches quiet and loud takes to the exact same steady broadcast RMS (~0.135)
  const quietWav = buildDummyWav(2.0, sr);
  const loudWav = buildDummyWav(2.0, sr);
  const qv = new DataView(quietWav.buffer, 44);
  const lv = new DataView(loudWav.buffer, 44);
  for (let i = 0; i < 2 * sr; i++) {
    const t = i / sr;
    qv.setInt16(i * 2, Math.round(Math.sin(2 * Math.PI * 260 * t) * 2800), true); // RMS ~0.06
    lv.setInt16(i * 2, Math.round(Math.sin(2 * Math.PI * 260 * t) * 16000), true); // RMS ~0.34
  }
  const measureRms = (pcm: Uint8Array) => {
    const dv = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
    let sum = 0;
    const n = pcm.byteLength / 2;
    for (let i = 0; i < n; i++) {
      const s = dv.getInt16(i * 2, true) / 32768;
      sum += s * s;
    }
    return Math.sqrt(sum / n);
  };
  const normQuietRms = measureRms(normalizeWavLoudness(parseWavBuffer(quietWav).pcmData, sr, 1, 16));
  const normLoudRms = measureRms(normalizeWavLoudness(parseWavBuffer(loudWav).pcmData, sr, 1, 16));
  assert.ok(
    Math.abs(normQuietRms - normLoudRms) < 0.015,
    `Expected matched broadcast RMS, got quiet=${normQuietRms.toFixed(3)} vs loud=${normLoudRms.toFixed(3)}`,
  );

  // 2. computeSpokenDurationWeight weights digits & punctuation higher than short words
  assert.ok(
    computeSpokenDurationWeight('Target 2026 mencapai Rp 1,92 juta, naik tajam.') >
      computeSpokenDurationWeight('Target baru naik.'),
  );

  // 3. Construct a realistic 16.0s 4-paragraph single-take WAV with:
  //    - 0.4s leading dead air (0.0..0.4)
  //    - Paragraph 1 speech (0.4..3.8) + brief 180ms comma pause at 2.10..2.28 + LONG 900ms paragraph valley at 3.8..4.7
  //    - Paragraph 2 speech (4.7..7.9) + LONG 850ms paragraph valley at 7.9..8.75
  //    - Paragraph 3 speech (8.75..11.8) + brief 160ms comma pause at 10.2..10.36 + LONG 950ms paragraph valley at 11.8..12.75
  //    - Paragraph 4 speech (12.75..15.4) + 0.6s trailing dead air (15.4..16.0)
  const continuousWav = buildDummyWav(16.0, sr);
  const cv = new DataView(continuousWav.buffer, 44);
  const isSilentAt = (t: number) =>
    t < 0.4 ||
    (t >= 2.1 && t <= 2.28) ||
    (t >= 3.8 && t <= 4.7) ||
    (t >= 7.9 && t <= 8.75) ||
    (t >= 10.2 && t <= 10.36) ||
    (t >= 11.8 && t <= 12.75) ||
    t > 15.4;
  for (let i = 0; i < 16 * sr; i++) {
    const t = i / sr;
    const amp = isSilentAt(t) ? 0 : Math.round(Math.sin(2 * Math.PI * 240 * t) * 11000);
    cv.setInt16(i * 2, amp, true);
  }

  const fourSegs = [
    { id: 'p1', text: 'Indonesia resmi mempercepat ekspansi pembangkit energi surya terapung nasional.' },
    { id: 'p2', text: 'Pemanfaatan permukaan waduk meningkatkan efisiensi panel surya secara signifikan.' },
    { id: 'p3', text: 'Langkah ini memperkuat bauran energi bersih dan menarik investasi hijau regional.' },
    { id: 'p4', text: 'Pemerintah menargetkan jaringan pintar menjaga pasokan listrik stabil sepanjang tahun.' },
  ];

  const aligned = alignWavBoundariesToBreathPauses(continuousWav, fourSegs, 30);
  assert.equal(aligned.matchedValleys.length, 3, 'Must detect all 3 true inter-paragraph valleys');
  // Must lock onto the 3 LONG paragraph breaks (~3.8..4.7, ~7.9..8.75, ~11.8..12.75) and IGNORE the 180ms comma pauses!
  assert.ok(aligned.matchedValleys[0].startSec >= 3.7 && aligned.matchedValleys[0].endSec <= 4.8);
  assert.ok(aligned.matchedValleys[1].startSec >= 7.8 && aligned.matchedValleys[1].endSec <= 8.85);
  assert.ok(aligned.matchedValleys[2].startSec >= 11.7 && aligned.matchedValleys[2].endSec <= 12.85);

  // 4. tightenParagraphGapsInWav trims dead air + compresses ~900ms gaps to ~250ms while preserving zero-drift cumulative frames
  const polished = tightenParagraphGapsInWav(
    continuousWav,
    fourSegs.map((s) => s.id),
    aligned.matchedValleys,
    { targetPauseMs: 250, fps: 30, normalizeLoudness: true },
  );
  assert.equal(polished.segmentTimings.length, 4);
  // Original 16.0s minus ~0.9s lead/trail dead air minus ~3 * 0.65s compressed gap ≈ ~13.0..13.5s
  assert.ok(
    polished.totalDurationSec >= 12.6 && polished.totalDurationSec <= 13.8,
    `Expected tightened continuous WAV in [12.6..13.8]s, got ${polished.totalDurationSec}s`,
  );
  const sumFrames = polished.segmentTimings.reduce((acc, t) => acc + t.durationFrames, 0);
  const expectedFrames = Math.round(polished.totalDurationSec * 30);
  assert.ok(Math.abs(sumFrames - expectedFrames) <= 1, `Expected zero cumulative frame drift (${sumFrames} vs ${expectedFrames})`);
});

test('videoExportDownload slices large renders into safe <=4MiB chunks and sanitizes MP4/WebM filenames', () => {
  // 10.5 MiB file splits cleanly into 3 chunks (4 + 4 + 2.5 MiB)
  const totalBytes = Math.round(10.5 * 1024 * 1024);
  const ranges = sliceByteRanges(totalBytes, DEFAULT_UPLOAD_CHUNK_BYTES);
  assert.equal(ranges.length, 3);
  assert.equal(ranges[0].start, 0);
  assert.equal(ranges[0].end, DEFAULT_UPLOAD_CHUNK_BYTES);
  assert.equal(ranges[1].start, DEFAULT_UPLOAD_CHUNK_BYTES);
  assert.equal(ranges[2].end, totalBytes);
  assert.equal(ranges[2].totalChunks, 3);
  assert.deepEqual(sliceByteRanges(0), []);

  // Safe ASCII filenames
  assert.equal(
    sanitizeExportFilename('WartaKlip Berita / Khusus: 2026!!.mp4', 'mp4'),
    'wartaklip-berita-khusus-2026.mp4',
  );
  assert.equal(sanitizeExportFilename('   ', 'webm'), 'wartaklip-video.webm');

  // Human-readable byte labels
  assert.equal(formatFileSizeLabel(512 * 1024), '512 KB');
  assert.equal(formatFileSizeLabel(14.2 * 1024 * 1024), '14.2 MB');
});

test('computeBackgroundMotionTransform produces visible, deterministic Ken Burns motion without exposing black borders', () => {
  const presets = ['dynamic', 'closeup', 'wide', 'medium'] as const;

  for (const preset of presets) {
    const start = computeBackgroundMotionTransform({
      cutProgress: 0.05,
      cutLocalFrame: 15,
      timelineSec: 0.5,
      cameraPreset: preset,
      cutIndex: 0,
      motionIntensity: 65,
    });
    const mid = computeBackgroundMotionTransform({
      cutProgress: 0.5,
      cutLocalFrame: 90,
      timelineSec: 3.0,
      cameraPreset: preset,
      cutIndex: 0,
      motionIntensity: 65,
    });
    const end = computeBackgroundMotionTransform({
      cutProgress: 0.95,
      cutLocalFrame: 170,
      timelineSec: 5.7,
      cameraPreset: preset,
      cutIndex: 0,
      motionIntensity: 65,
    });

    // Must visibly animate zoom and/or pan across frames (never static!)
    const scaleDelta = Math.abs(end.scale - start.scale);
    const panDelta = Math.abs(end.panNormX - start.panNormX);
    assert.ok(
      scaleDelta >= 0.06 || panDelta >= 0.025,
      `Expected visible motion for preset=${preset}, got scaleDelta=${scaleDelta}, panDelta=${panDelta}`,
    );

    // Every sample must exceed safe overscan so rotation + pan never reveal black edges
    for (const sample of [start, mid, end]) {
      const rotEnvelope = Math.abs(Math.cos(sample.rotateRad)) + Math.abs(Math.sin(sample.rotateRad)) * 1.78;
      const neededScale =
        Math.max(1 + Math.abs(sample.panNormX) * 2, 1 + Math.abs(sample.panNormY) * 2) * rotEnvelope;
      assert.ok(
        sample.scale >= neededScale,
        `Scale ${sample.scale} below safe overscan ${neededScale} for preset=${preset}`,
      );
    }
  }

  // Consecutive cuts alternate pan direction and entrance punch decays over first 12 frames
  const cut0 = computeBackgroundMotionTransform({
    cutProgress: 0.85,
    cutLocalFrame: 120,
    timelineSec: 4.0,
    cameraPreset: 'wide',
    cutIndex: 0,
    motionIntensity: 65,
  });
  const cut1 = computeBackgroundMotionTransform({
    cutProgress: 0.85,
    cutLocalFrame: 120,
    timelineSec: 4.0,
    cameraPreset: 'wide',
    cutIndex: 1,
    motionIntensity: 65,
  });
  assert.ok(cut0.panNormX * cut1.panNormX < 0, 'Consecutive cuts must alternate horizontal pan direction');

  const punchFrame0 = computeBackgroundMotionTransform({
    cutProgress: 0,
    cutLocalFrame: 0,
    timelineSec: 0,
    cameraPreset: 'dynamic',
    cutIndex: 0,
    motionIntensity: 65,
  });
  const punchFrame12 = computeBackgroundMotionTransform({
    cutProgress: 0.05,
    cutLocalFrame: 12,
    timelineSec: 0.4,
    cameraPreset: 'dynamic',
    cutIndex: 0,
    motionIntensity: 65,
  });
  assert.ok(punchFrame0.cutPunchScale > 0.07 && punchFrame12.cutPunchScale === 0);
});




