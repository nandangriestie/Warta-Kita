/**
 * Pure utilities for reliable large-file chunked MP4 uploads and safe browser
 * downloads (including inside sandboxed iframes after long async renders).
 */

export const DEFAULT_UPLOAD_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MiB safely under 32 MiB proxy caps

export interface BlobChunkRange {
  index: number;
  start: number;
  end: number;
  totalChunks: number;
}

/**
 * Splits a byte length into sequential chunk ranges for reliable chunked uploads.
 */
export function sliceByteRanges(
  totalBytes: number,
  chunkSizeBytes = DEFAULT_UPLOAD_CHUNK_BYTES,
): BlobChunkRange[] {
  const safeTotal = Math.max(0, Math.floor(totalBytes));
  const safeChunk = Math.max(64 * 1024, Math.floor(chunkSizeBytes));
  if (safeTotal === 0) return [];

  const totalChunks = Math.ceil(safeTotal / safeChunk);
  const ranges: BlobChunkRange[] = [];
  for (let i = 0; i < totalChunks; i++) {
    const start = i * safeChunk;
    const end = Math.min(safeTotal, start + safeChunk);
    ranges.push({ index: i, start, end, totalChunks });
  }
  return ranges;
}

/**
 * Produces a clean, cross-platform safe ASCII filename with the requested extension.
 */
export function sanitizeExportFilename(rawBase: string, ext: 'mp4' | 'webm'): string {
  const cleaned = (rawBase || 'wartaklip-video')
    .toLowerCase()
    .replace(/\.(mp4|webm)$/i, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72);
  return `${cleaned || 'wartaklip-video'}.${ext}`;
}

/**
 * Formats file byte size into a compact human-readable label (e.g., "14.2 MB").
 */
export function formatFileSizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Triggers a browser file download using a DOM-attached anchor element without
 * prematurely revoking URLs or navigating away from the SPA.
 */
export function triggerSafeFileDownload(url: string, filename: string): void {
  if (typeof document === 'undefined' || !url) return;
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener noreferrer';
  a.style.display = 'none';
  document.body.appendChild(a);
  try {
    a.click();
  } finally {
    window.setTimeout(() => {
      if (a.parentNode) a.parentNode.removeChild(a);
    }, 250);
  }
}
