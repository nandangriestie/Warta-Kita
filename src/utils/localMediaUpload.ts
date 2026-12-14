import type { MediaClipAsset, ScriptSegment } from '../types';

const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|ogv|ogg|mkv)$/i;
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|avif|bmp)$/i;

/**
 * Classifies an uploaded user file as 'video', 'image', or null (unsupported).
 * Checks MIME type first, then safely falls back to file extension for browsers
 * that report empty MIME types for .mov/.m4v/.mkv files.
 */
export function classifyUploadedMediaFile(
  fileName: string,
  mimeType: string,
): 'video' | 'image' | null {
  const mime = (mimeType || '').trim().toLowerCase();
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('image/')) return 'image';

  const name = (fileName || '').trim();
  if (VIDEO_EXT_RE.test(name)) return 'video';
  if (IMAGE_EXT_RE.test(name)) return 'image';
  return null;
}

/**
 * Builds a clean MediaClipAsset descriptor for a locally uploaded photo or video.
 */
export function buildLocalMediaClipAsset(opts: {
  fileName: string;
  kind: 'video' | 'image';
  blobUrl: string;
  posterUrl?: string;
  idSuffix?: string;
}): MediaClipAsset {
  const cleanName = (opts.fileName || (opts.kind === 'video' ? 'video-lokal.mp4' : 'foto-lokal.jpg')).trim();
  const suffix = opts.idSuffix || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  return {
    id: `local-${opts.kind}-${suffix}`,
    title: cleanName.slice(0, 64),
    type: opts.kind,
    url: opts.blobUrl,
    posterUrl: opts.kind === 'image' ? opts.blobUrl : opts.posterUrl || '',
    credit: `${opts.kind === 'video' ? 'Video Upload' : 'Foto Upload'} · ${cleanName.slice(0, 28)}`,
    license: 'Milik Pengguna · Upload Manual',
    queryTag: 'manual-upload',
  };
}

export interface AssignUploadedClipsResult {
  segments: ScriptSegment[];
  assignedCount: number;
  targetLabels: string[];
  firstAssignedSegmentId: string | null;
}

/**
 * Assigns one or multiple manually uploaded clips to script segments.
 * - Single clip: replaces the targeted segment cleanly (clearing stale brollCuts/secondary clips).
 * - Multiple clips: batch-assigns sequentially starting at targetSegmentId (or scene 0).
 */
export function assignUploadedClipsToSegments(
  segments: ScriptSegment[],
  targetSegmentId: string | null,
  clips: MediaClipAsset[],
): AssignUploadedClipsResult {
  if (!segments.length || !clips.length) {
    return {
      segments,
      assignedCount: 0,
      targetLabels: [],
      firstAssignedSegmentId: null,
    };
  }

  const foundIdx = targetSegmentId
    ? segments.findIndex((s) => s.id === targetSegmentId)
    : 0;
  const startIdx = foundIdx >= 0 ? foundIdx : 0;

  const targetLabels: string[] = [];
  let assignedCount = 0;
  let firstAssignedSegmentId: string | null = null;

  const updated = segments.map((seg, idx) => {
    const offset = idx - startIdx;
    if (offset < 0 || offset >= clips.length) {
      return seg;
    }
    const clip = clips[offset];
    assignedCount += 1;
    targetLabels.push(seg.label);
    if (!firstAssignedSegmentId) {
      firstAssignedSegmentId = seg.id;
    }
    return {
      ...seg,
      clipType: clip.type,
      clipUrl: clip.url,
      clipPosterUrl: clip.type === 'image' ? clip.url : clip.posterUrl || '',
      clipCredit: clip.credit,
      brollCuts: undefined,
      secondaryClipUrl: '',
      secondaryClipCredit: '',
      visualLayout: seg.visualLayout === 'pip-card' ? 'fullscreen' : seg.visualLayout,
    };
  });

  return {
    segments: updated,
    assignedCount,
    targetLabels,
    firstAssignedSegmentId,
  };
}

/**
 * Captures a crisp JPEG poster frame from a local video blob URL in the browser.
 * Returns an empty string gracefully if decoding fails or times out.
 */
export function extractVideoPosterFrame(blobUrl: string): Promise<string> {
  if (typeof document === 'undefined' || !blobUrl) {
    return Promise.resolve('');
  }
  return new Promise<string>((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';

    let settled = false;
    const finish = (dataUrl: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // ignore cleanup
      }
      resolve(dataUrl);
    };

    const timeoutId = window.setTimeout(() => finish(''), 3000);

    const captureFrame = () => {
      try {
        const vw = video.videoWidth || 640;
        const vh = video.videoHeight || 360;
        const maxW = 420;
        const scale = Math.min(1, maxW / Math.max(1, vw));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(2, Math.round(vw * scale));
        canvas.height = Math.max(2, Math.round(vh * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish('');
          return;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        finish(dataUrl);
      } catch {
        finish('');
      }
    };

    video.addEventListener(
      'loadeddata',
      () => {
        if (Number.isFinite(video.duration) && video.duration > 0.25) {
          try {
            video.currentTime = Math.min(0.15, video.duration * 0.15);
            return;
          } catch {
            // fall through to immediate capture
          }
        }
        captureFrame();
      },
      { once: true },
    );
    video.addEventListener('seeked', captureFrame, { once: true });
    video.addEventListener('error', () => finish(''), { once: true });

    video.src = blobUrl;
    video.load();
  });
}
