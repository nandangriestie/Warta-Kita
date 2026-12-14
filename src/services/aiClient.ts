import type {
  AudienceComment,
  CameraPreset,
  FactCheckReport,
  LanguageCode,
  MediaClipAsset,
  NewsSourceItem,
  RemotionIllustrationSpec,
  SceneTransitionType,
  ScriptSegment,
  SegmentBrollCut,
  SegmentVoiceTiming,
  SentimentAnalysisResult,
  TrendingTopic,
  VideoFormatMode,
  VideoQualityPreset,
  VideoThumbnailVariant,
  VisualLayoutStyle,
} from '../types';
import { FPS } from '../utils/studioLogic';
import { buildNarrationIllustrationSpec } from '../utils/remotionIllustration';
import { selectPhotorealisticAiPhotos } from '../utils/aiPhotoCurator';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Permintaan gagal (HTTP ${res.status})`);
  }
  return data;
}

export async function generateNewsScript(params: {
  rawNews: string;
  category: string;
  language: LanguageCode;
  aspectRatio?: '16:9' | '9:16';
  formatMode?: VideoFormatMode;
  targetDurationSec?: number;
  tone?: string;
}): Promise<{
  title: string;
  summary: string;
  category: string;
  formatMode: VideoFormatMode;
  targetDurationSec: number;
  tags: string[];
  sources: NewsSourceItem[];
  mediaPool: MediaClipAsset[];
  segments: ScriptSegment[];
  thumbnail?: VideoThumbnailVariant;
  thumbnailVariants?: VideoThumbnailVariant[];
}> {
  const data = await postJson<{
    title: string;
    summary: string;
    category: string;
    formatMode?: VideoFormatMode;
    targetDurationSec?: number;
    tags: string[];
    sources?: NewsSourceItem[];
    mediaPool?: MediaClipAsset[];
    thumbnail?: VideoThumbnailVariant;
    thumbnailVariants?: VideoThumbnailVariant[];
    segments: Array<{
      id?: string;
      label: string;
      chapterNumber?: number;
      narration: string;
      caption: string;
      lowerThird: string;
      durationSeconds: number;
      durationFrames?: number;
      cameraPreset: string;
      emotion: string;
      visualQuery?: string;
      visualLayout?: string;
      keyStat?: string;
      sourceName?: string;
      sourceUrl?: string;
      clipType?: 'video' | 'image' | 'remotion-illustration';
      clipUrl?: string;
      clipPosterUrl?: string;
      clipCredit?: string;
      secondaryClipUrl?: string;
      secondaryClipCredit?: string;
      transitionIn?: SceneTransitionType;
      brollCuts?: SegmentBrollCut[];
      illustrationSpec?: RemotionIllustrationSpec;
    }>;
  }>('/api/ai/generate-script', params);

  const validCameras: CameraPreset[] = ['closeup', 'medium', 'wide', 'dynamic'];
  const validEmotions = ['neutral', 'serious', 'emphatic', 'warm'] as const;
  const validLayouts: VisualLayoutStyle[] = ['fullscreen', 'split-source', 'pip-card', 'data-focus'];
  const effectiveCategory = data.category || params.category;
  const effectiveFormat: VideoFormatMode =
    data.formatMode || params.formatMode || 'short';

  return {
    title: data.title,
    summary: data.summary,
    category: effectiveCategory,
    formatMode: effectiveFormat,
    targetDurationSec: data.targetDurationSec || params.targetDurationSec || (effectiveFormat === 'long' ? 600 : 45),
    tags: Array.isArray(data.tags) ? data.tags.slice(0, 10) : [],
    sources: Array.isArray(data.sources) ? data.sources : [],
    mediaPool: Array.isArray(data.mediaPool)
      ? data.mediaPool.filter((c) => (c.type === 'image' || c.type === 'video') && Boolean(c.url))
      : [],
    thumbnail: data.thumbnail,
    thumbnailVariants: Array.isArray(data.thumbnailVariants) ? data.thumbnailVariants : undefined,
    segments: (data.segments || []).map((seg, idx) => {
      const fallbackPhoto =
        !seg.clipUrl || seg.clipType === 'remotion-illustration'
          ? selectPhotorealisticAiPhotos({
              query: seg.visualQuery || data.title || '',
              headline: seg.lowerThird || data.title || '',
              narration: seg.narration || seg.caption || '',
              category: effectiveCategory,
              language: params.language,
              count: 1,
            })[0]
          : null;
      const clipUrl = fallbackPhoto ? fallbackPhoto.url : seg.clipUrl || '';
      const resolvedClipType: 'video' | 'image' =
        !fallbackPhoto && seg.clipType === 'video' ? 'video' : 'image';
      const illustrationSpec =
        seg.illustrationSpec ||
        buildNarrationIllustrationSpec({
          category: effectiveCategory,
          headline: seg.lowerThird || data.title.slice(0, 52),
          narration: seg.narration || seg.caption || '',
          keyStat: seg.keyStat,
        });

      const maxFrames = effectiveFormat === 'long' ? FPS * 180 : FPS * 30;
      const computedFrames =
        typeof seg.durationFrames === 'number' && seg.durationFrames >= 90
          ? seg.durationFrames
          : Math.round((seg.durationSeconds || 7) * FPS);

      return {
        id: seg.id || `seg-${Date.now()}-${idx}`,
        label: seg.label || `Bab ${idx + 1}`,
        chapterNumber: seg.chapterNumber ?? idx + 1,
        narration: seg.narration || '',
        caption: seg.caption || seg.narration || '',
        lowerThird: seg.lowerThird || data.title.slice(0, 52),
        durationFrames: Math.max(90, Math.min(maxFrames, computedFrames)),
        cameraPreset: validCameras.includes(seg.cameraPreset as CameraPreset)
          ? (seg.cameraPreset as CameraPreset)
          : 'dynamic',
        emotion: validEmotions.includes(seg.emotion as (typeof validEmotions)[number])
          ? (seg.emotion as (typeof validEmotions)[number])
          : 'neutral',
        visualQuery: seg.visualQuery || data.title.slice(0, 40),
        visualLayout:
          validLayouts.includes(seg.visualLayout as VisualLayoutStyle) &&
          seg.visualLayout !== 'pip-card'
            ? (seg.visualLayout as VisualLayoutStyle)
            : idx === 3
              ? 'data-focus'
              : 'fullscreen',
        keyStat: seg.keyStat || '',
        sourceName: seg.sourceName || data.sources?.[idx % Math.max(1, (data.sources || []).length)]?.publisher || 'Sumber Berita',
        sourceUrl: seg.sourceUrl || '',
        clipType: resolvedClipType,
        clipUrl,
        clipPosterUrl: seg.clipPosterUrl || clipUrl,
        clipCredit:
          fallbackPhoto?.credit ||
          seg.clipCredit ||
          (params.language === 'en'
            ? 'Real AI Photo · Gemini Documentary HD'
            : 'Foto Real AI · Dokumenter Gemini HD'),
        secondaryClipUrl: '',
        secondaryClipCredit: '',
        transitionIn: seg.transitionIn,
        brollCuts: Array.isArray(seg.brollCuts) ? seg.brollCuts : undefined,
        illustrationSpec,
      };
    }),
  };
}

export async function searchMediaClips(
  query: string,
  options?: {
    headline?: string;
    narration?: string;
    category?: string;
    aspectRatio?: '16:9' | '9:16';
    count?: number;
  },
): Promise<MediaClipAsset[]> {
  const data = await postJson<{ clips?: MediaClipAsset[] }>('/api/ai/generate-visual', {
    query,
    headline: options?.headline,
    narration: options?.narration,
    category: options?.category,
    aspectRatio: options?.aspectRatio,
    count: options?.count ?? 4,
  });
  return Array.isArray(data.clips)
    ? data.clips.filter((c) => (c.type === 'image' || c.type === 'video') && Boolean(c.url))
    : [];
}

export async function generateAiThumbnails(params: {
  title: string;
  summary?: string;
  narration?: string;
  category?: string;
  language?: LanguageCode;
  aspectRatio?: '16:9' | '9:16';
  keyStat?: string;
  customAngle?: string;
  existingBackgroundUrls?: string[];
}): Promise<{
  thumbnail: VideoThumbnailVariant;
  variants: VideoThumbnailVariant[];
}> {
  const data = await postJson<{
    thumbnail?: VideoThumbnailVariant;
    variants?: VideoThumbnailVariant[];
  }>('/api/ai/generate-thumbnail', params);
  const variants = Array.isArray(data.variants) ? data.variants : [];
  const primary = data.thumbnail || variants[0];
  if (!primary) {
    throw new Error('Cover AI belum berhasil dibuat. Silakan coba lagi.');
  }
  return {
    thumbnail: primary,
    variants: variants.length > 0 ? variants : [primary],
  };
}

export async function runRealTimeFactCheck(params: {
  headline: string;
  text: string;
}): Promise<FactCheckReport> {
  const data = await postJson<{
    verdict: 'verified' | 'needs_review' | 'hoax';
    accuracyScore: number;
    summary: string;
    hoaxIndicators: string[];
    claims: Array<{ claim: string; status: 'verified' | 'disputed' | 'hoax'; explanation: string }>;
    sources: Array<{ title: string; uri: string }>;
  }>('/api/ai/fact-check', params);

  return {
    id: `fc-${Date.now()}`,
    headline: params.headline || 'Pemeriksaan Berita Real-Time',
    claimText: params.text,
    verdict: data.verdict,
    accuracyScore: data.accuracyScore,
    summary: data.summary,
    hoaxIndicators: data.hoaxIndicators || [],
    claims: data.claims || [],
    sources: data.sources || [],
    checkedAt: new Date().toISOString(),
  };
}

export async function generateNaturalVoiceover(params: {
  text?: string;
  segments?: Array<{ id: string; text: string }>;
  voiceName: string;
  style: string;
  language?: LanguageCode;
}): Promise<{
  audioDataUrl: string;
  voiceName: string;
  totalDurationSec: number;
  segmentTimings: SegmentVoiceTiming[];
}> {
  const data = await postJson<{
    audioBase64: string;
    mimeType: string;
    voiceName: string;
    totalDurationSec?: number;
    segmentTimings?: SegmentVoiceTiming[];
  }>('/api/ai/tts', params);
  return {
    audioDataUrl: `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`,
    voiceName: data.voiceName,
    totalDurationSec: Number(data.totalDurationSec || 0),
    segmentTimings: Array.isArray(data.segmentTimings) ? data.segmentTimings : [],
  };
}

export async function translateProjectContent(params: {
  targetLanguage: LanguageCode;
  targetLanguageName: string;
  title: string;
  summary: string;
  tags: string[];
  segments: ScriptSegment[];
}): Promise<{
  title: string;
  summary: string;
  tags: string[];
  segments: Array<{
    id: string;
    label: string;
    narration: string;
    caption: string;
    lowerThird: string;
    keyStat?: string;
  }>;
}> {
  return postJson('/api/ai/translate', params);
}

export async function generateViralMetadata(params: {
  scriptText: string;
  category: string;
  language: LanguageCode;
}): Promise<{
  titles: Array<{ headline: string; hookStyle: string; estimatedCtrLabel: string }>;
  socialCaption: string;
  tags: string[];
}> {
  return postJson('/api/ai/metadata', params);
}

export async function analyzeCommentsSentiment(
  comments: AudienceComment[],
): Promise<{
  items: Array<{ id: string; sentiment: 'positive' | 'neutral' | 'negative'; score: number; reason: string }>;
  summary: SentimentAnalysisResult;
}> {
  const data = await postJson<{
    items: Array<{ id: string; sentiment: string; score: number; reason: string }>;
    overallTone: string;
    keyThemes: string[];
    suggestedReply: string;
  }>('/api/ai/sentiment', {
    comments: comments.map((c) => ({ id: c.id, author: c.author, text: c.text })),
  });

  return {
    items: (data.items || []).map((item) => ({
      id: item.id,
      sentiment:
        item.sentiment === 'positive' || item.sentiment === 'negative'
          ? item.sentiment
          : 'neutral',
      score: Math.max(0, Math.min(100, Math.round(item.score || 75))),
      reason: item.reason || '',
    })),
    summary: {
      overallTone: data.overallTone || 'Respons audiens seimbang dan konstruktif.',
      keyThemes: data.keyThemes || [],
      suggestedReply: data.suggestedReply || '',
    },
  };
}

export async function fetchTrendingTopics(params: {
  region?: string;
  category?: string;
}): Promise<TrendingTopic[]> {
  const data = await postJson<{
    topics: Array<{
      title: string;
      category: string;
      searchVolume: string;
      velocity: string;
      summary: string;
      suggestedAngle: string;
      publisher?: string;
      sourceUrl?: string;
    }>;
  }>('/api/ai/trending', params);

  return (data.topics || []).map((t, i) => ({
    id: `tr-live-${Date.now()}-${i}`,
    title: t.title,
    category: t.category || 'Nasional',
    searchVolume: t.searchVolume || 'Tren Naik',
    velocity: t.velocity || '+120% hari ini',
    summary: t.summary,
    suggestedAngle: t.suggestedAngle,
    publisher: t.publisher,
    sourceUrl: t.sourceUrl,
  }));
}

export interface Mp4ServerExportResult {
  jobId: string;
  filename: string;
  sizeBytes: number;
  mimeType: string;
  downloadUrl: string;
  previewUrl: string;
}

/**
 * Uploads a recorded WebM video in 4 MiB chunks (safely bypassing 32 MiB proxy/Cloud Run caps),
 * converts to Full HD H.264/AAC MP4 on the server via FFmpeg, and returns a persistent
 * streaming HTTP download URL that works reliably in iframes and all browsers.
 */
export async function convertWebmToServerMp4Job(
  webmBlob: Blob,
  options?: {
    quality?: VideoQualityPreset;
    filename?: string;
    abortSignal?: AbortSignal;
    onProgress?: (stage: 'uploading' | 'converting', chunkIndex: number, totalChunks: number) => void;
  },
): Promise<Mp4ServerExportResult> {
  const quality = options?.quality ?? 'fhd1080';
  const filename = options?.filename ?? 'wartaklip-video.mp4';
  const signal = options?.abortSignal;

  // 1. Initialize server conversion job
  const initRes = await fetch('/api/video/mp4-job/init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename }),
    signal,
  });
  if (!initRes.ok) {
    const errData = (await initRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || `Gagal memulai sesi konversi MP4 (HTTP ${initRes.status})`);
  }
  const initData = (await initRes.json()) as { jobId: string; filename: string };
  const { jobId } = initData;

  // 2. Upload in 4 MiB sequential chunks
  const chunkSize = 4 * 1024 * 1024;
  const totalChunks = Math.max(1, Math.ceil(webmBlob.size / chunkSize));
  for (let i = 0; i < totalChunks; i++) {
    if (signal?.aborted) {
      throw new Error('Render video dibatalkan oleh pengguna.');
    }
    options?.onProgress?.('uploading', i + 1, totalChunks);
    const start = i * chunkSize;
    const end = Math.min(webmBlob.size, start + chunkSize);
    const slice = webmBlob.slice(start, end, 'application/octet-stream');
    const chunkRes = await fetch(
      `/api/video/mp4-job/${encodeURIComponent(jobId)}/chunk?index=${i}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: slice,
        signal,
      },
    );
    if (!chunkRes.ok) {
      const errData = (await chunkRes.json().catch(() => ({}))) as { error?: string };
      throw new Error(
        errData.error || `Gagal mengunggah potongan video ${i + 1}/${totalChunks} (HTTP ${chunkRes.status})`,
      );
    }
  }

  // 3. Finalize FFmpeg H.264/AAC MP4 transcode on server
  options?.onProgress?.('converting', totalChunks, totalChunks);
  const finRes = await fetch(
    `/api/video/mp4-job/${encodeURIComponent(jobId)}/finalize?quality=${encodeURIComponent(quality)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quality, filename }),
      signal,
    },
  );
  if (!finRes.ok) {
    const errData = (await finRes.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || `Konversi ke MP4 gagal (HTTP ${finRes.status})`);
  }
  return (await finRes.json()) as Mp4ServerExportResult;
}

export async function convertWebmBlobToMp4(
  webmBlob: Blob,
  quality: VideoQualityPreset = 'fhd1080',
): Promise<Blob> {
  const job = await convertWebmToServerMp4Job(webmBlob, { quality });
  const dlRes = await fetch(job.downloadUrl);
  if (!dlRes.ok) {
    throw new Error(`Gagal mengambil file MP4 hasil konversi (HTTP ${dlRes.status})`);
  }
  return dlRes.blob();
}
