/**
 * Pure binary WAV & MPEG Layer III (MP3) framing, concatenation, and exact
 * timing utilities so generated voiceover audio ALWAYS has valid container
 * headers and exact per-segment millisecond timestamps for frame-locked sync.
 */

import { parseWavBuffer, type ConcatenatedSegmentTiming } from './wavSync';

export interface ParsedMp3Result {
  frameBytes: Uint8Array;
  durationSec: number;
  frameCount: number;
  sampleRate: number;
  bitrateKbps: number;
  mpegVersion: '1' | '2' | '2.5';
  firstFrameHeader: [number, number, number, number] | null;
  firstFrameSize: number;
}

const BITRATES_MPEG1_L3 = [
  0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0,
];
const BITRATES_MPEG2_L3 = [
  0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0,
];

const SAMPLE_RATES: Record<number, [number, number, number, number]> = {
  3: [44100, 48000, 32000, 0], // MPEG-1
  2: [22050, 24000, 16000, 0], // MPEG-2
  0: [11025, 12000, 8000, 0], // MPEG-2.5
};

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length && offset + i < bytes.byteLength; i++) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

/**
 * Guarantees a valid RIFF/WAV container header around PCM bytes (e.g. if Gemini
 * TTS returns raw 24kHz mono 16-bit PCM without a RIFF header).
 */
export function ensureWavBuffer(
  bytes: Uint8Array,
  defaultSampleRate = 24000,
  defaultChannels = 1,
  defaultBitsPerSample = 16,
): Uint8Array {
  if (bytes.byteLength >= 44) {
    const riff = readAscii(bytes, 0, 4);
    const wave = readAscii(bytes, 8, 4);
    if (riff === 'RIFF' && wave === 'WAVE') {
      return bytes;
    }
  }

  const pcmSize = bytes.byteLength;
  const bytesPerFrame = defaultChannels * (defaultBitsPerSample / 8);
  const byteRate = defaultSampleRate * bytesPerFrame;
  const out = new Uint8Array(44 + pcmSize);
  const view = new DataView(out.buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + pcmSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, defaultChannels, true);
  view.setUint32(24, defaultSampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, bytesPerFrame, true);
  view.setUint16(34, defaultBitsPerSample, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, pcmSize, true);
  out.set(bytes, 44);
  return out;
}

/**
 * Computes speech-cadence weighted per-segment timings when audio is synthesized
 * in a single combined clip, ensuring durations sum to the exact real audio duration.
 */
export function estimateSegmentTimingsFromDuration(
  segs: Array<{ id: string; text: string }>,
  totalDurationSec: number,
  fps = 30,
): ConcatenatedSegmentTiming[] {
  if (segs.length === 0) return [];

  const weights = segs.map((seg) => {
    const words = seg.text.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return 10;
    return words.reduce((acc, w) => {
      const clean = w.replace(/[^\p{L}\p{N}]/gu, '').length;
      let weight = Math.max(2, clean + 1.5);
      if (/[,;:]$/.test(w)) weight += 2.8;
      else if (/[.!?]$/.test(w)) weight += 4.2;
      return acc + weight;
    }, 0);
  });

  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const safeTotal = Math.max(segs.length * 1.0, totalDurationSec);
  let cursorSec = 0;

  return segs.map((seg, idx) => {
    const share = weights[idx] / totalWeight;
    const durationSec =
      idx === segs.length - 1
        ? Math.max(1, Number((safeTotal - cursorSec).toFixed(3)))
        : Math.max(1, Number((safeTotal * share).toFixed(3)));
    const startSec = Number(cursorSec.toFixed(3));
    const endSec = Number((cursorSec + durationSec).toFixed(3));
    cursorSec = endSec;
    return {
      id: seg.id,
      startSec,
      endSec,
      speechDurationSec: Number(Math.max(0.8, durationSec - 0.12).toFixed(3)),
      durationSec,
      durationFrames: Math.max(30, Math.round(durationSec * fps)),
    };
  });
}

/**
 * Splits long narration text cleanly at sentence/clause/word boundaries so
 * TTS providers with per-request character limits never truncate narration.
 */
export function splitTextForTtsChunks(text: string, maxChars = 175): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChars) return [cleaned];

  const chunks: string[] = [];
  let remaining = cleaned;

  while (remaining.length > maxChars) {
    const window = remaining.slice(0, maxChars + 1);
    let splitIdx = -1;

    // Prefer sentence ending, then comma/semicolon, then space
    for (const pattern of [/[.!?]\s+(?=[^\s])/g, /[,;:]\s+(?=[^\s])/g]) {
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(window)) !== null) {
        if (match.index + 1 >= Math.floor(maxChars * 0.4)) {
          splitIdx = match.index + 1;
        }
      }
      if (splitIdx > 0) break;
    }

    if (splitIdx <= 0) {
      splitIdx = window.lastIndexOf(' ');
    }
    if (splitIdx <= 0) {
      splitIdx = maxChars;
    }

    const piece = remaining.slice(0, splitIdx).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(splitIdx).trim();
  }

  if (remaining) chunks.push(remaining);
  return chunks;
}

/**
 * Scans MPEG-1 / MPEG-2 / MPEG-2.5 Layer III frames, skipping ID3v2/ID3v1 tags,
 * returning clean audio frame bytes and exact millisecond duration.
 */
export function parseMp3Frames(bytes: Uint8Array): ParsedMp3Result {
  let offset = 0;
  let end = bytes.byteLength;

  // Skip ID3v2 tag at beginning if present
  if (end >= 10 && readAscii(bytes, 0, 3) === 'ID3') {
    const size =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);
    offset = Math.min(end, 10 + size);
  }

  // Strip ID3v1 tag at end if present
  if (end - offset >= 128 && readAscii(bytes, end - 128, 3) === 'TAG') {
    end -= 128;
  }

  const slices: Uint8Array[] = [];
  let totalBytes = 0;
  let durationSec = 0;
  let frameCount = 0;
  let sampleRate = 24000;
  let bitrateKbps = 64;
  let mpegVersion: '1' | '2' | '2.5' = '2';
  let firstFrameHeader: [number, number, number, number] | null = null;
  let firstFrameSize = 0;

  while (offset + 4 <= end) {
    const b0 = bytes[offset];
    const b1 = bytes[offset + 1];
    const b2 = bytes[offset + 2];
    const b3 = bytes[offset + 3];

    if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) {
      offset++;
      continue;
    }

    const versionBits = (b1 >> 3) & 0x03;
    const layerBits = (b1 >> 1) & 0x03;
    const bitrateIdx = (b2 >> 4) & 0x0f;
    const sampleRateIdx = (b2 >> 2) & 0x03;
    const paddingBit = (b2 >> 1) & 0x01;

    // Must be valid MPEG version (not 1) and Layer III (01)
    if (versionBits === 1 || layerBits !== 1 || bitrateIdx === 0 || bitrateIdx === 15 || sampleRateIdx === 3) {
      offset++;
      continue;
    }

    const srTable = SAMPLE_RATES[versionBits];
    const sr = srTable ? srTable[sampleRateIdx] : 0;
    const isMpeg1 = versionBits === 3;
    const br = isMpeg1 ? BITRATES_MPEG1_L3[bitrateIdx] : BITRATES_MPEG2_L3[bitrateIdx];
    if (!sr || !br) {
      offset++;
      continue;
    }

    const frameSize = Math.floor(((isMpeg1 ? 144 : 72) * br * 1000) / sr) + paddingBit;
    if (frameSize < 4 || offset + frameSize > end) {
      break;
    }

    const frameSlice = bytes.subarray(offset, offset + frameSize);
    slices.push(frameSlice);
    totalBytes += frameSize;

    const samplesPerFrame = isMpeg1 ? 1152 : 576;
    durationSec += samplesPerFrame / sr;
    frameCount++;

    if (!firstFrameHeader) {
      firstFrameHeader = [b0, b1, b2 & 0xfd, b3]; // clear padding bit for silent frame template
      firstFrameSize = Math.floor(((isMpeg1 ? 144 : 72) * br * 1000) / sr);
      sampleRate = sr;
      bitrateKbps = br;
      mpegVersion = versionBits === 3 ? '1' : versionBits === 2 ? '2' : '2.5';
    }

    offset += frameSize;
  }

  const out = new Uint8Array(totalBytes);
  let cursor = 0;
  for (const s of slices) {
    out.set(s, cursor);
    cursor += s.byteLength;
  }

  return {
    frameBytes: out,
    durationSec,
    frameCount,
    sampleRate,
    bitrateKbps,
    mpegVersion,
    firstFrameHeader,
    firstFrameSize,
  };
}

/**
 * Concatenates per-segment MP3 audio buffers into a single clean MP3 stream
 * with crisp silent MPEG breath pauses between segments, returning exact
 * per-segment timestamps for frame-locked video & caption sync.
 */
export function concatMp3Segments(
  items: Array<{ id: string; mp3Bytes: Uint8Array }>,
  options?: { pauseMsBetweenSegments?: number; fps?: number },
): {
  mp3Bytes: Uint8Array;
  totalDurationSec: number;
  segmentTimings: ConcatenatedSegmentTiming[];
} {
  const pauseMs = options?.pauseMsBetweenSegments ?? 240;
  const fps = options?.fps ?? 30;

  if (items.length === 0) {
    return { mp3Bytes: new Uint8Array(0), totalDurationSec: 0, segmentTimings: [] };
  }

  const parsed = items.map((item) => ({
    id: item.id,
    mp3: parseMp3Frames(item.mp3Bytes),
  }));

  const ref = parsed.find((p) => p.mp3.firstFrameHeader !== null)?.mp3;
  const samplesPerFrame = ref?.mpegVersion === '1' ? 1152 : 576;
  const frameDurSec = ref ? samplesPerFrame / ref.sampleRate : 0.024;
  const silentFrameCount = ref && pauseMs > 0 ? Math.max(0, Math.round(pauseMs / 1000 / frameDurSec)) : 0;

  let silentBlock = new Uint8Array(0);
  if (ref && ref.firstFrameHeader && ref.firstFrameSize >= 4 && silentFrameCount > 0) {
    silentBlock = new Uint8Array(ref.firstFrameSize * silentFrameCount);
    for (let f = 0; f < silentFrameCount; f++) {
      const base = f * ref.firstFrameSize;
      silentBlock[base] = ref.firstFrameHeader[0];
      silentBlock[base + 1] = ref.firstFrameHeader[1];
      silentBlock[base + 2] = ref.firstFrameHeader[2];
      silentBlock[base + 3] = ref.firstFrameHeader[3];
    }
  }
  const actualPauseSec = silentFrameCount * frameDurSec;

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let cursorSec = 0;
  const segmentTimings: ConcatenatedSegmentTiming[] = [];

  for (let i = 0; i < parsed.length; i++) {
    const seg = parsed[i];
    const hasPause = i < parsed.length - 1 && silentBlock.byteLength > 0;
    const speechSec = seg.mp3.durationSec;
    const segTotalSec = speechSec + (hasPause ? actualPauseSec : 0);

    chunks.push(seg.mp3.frameBytes);
    totalBytes += seg.mp3.frameBytes.byteLength;
    if (hasPause) {
      chunks.push(silentBlock);
      totalBytes += silentBlock.byteLength;
    }

    segmentTimings.push({
      id: seg.id,
      startSec: Number(cursorSec.toFixed(3)),
      endSec: Number((cursorSec + segTotalSec).toFixed(3)),
      speechDurationSec: Number(speechSec.toFixed(3)),
      durationSec: Number(segTotalSec.toFixed(3)),
      durationFrames: Math.max(30, Math.round(segTotalSec * fps)),
    });
    cursorSec += segTotalSec;
  }

  const out = new Uint8Array(totalBytes);
  let writeOff = 0;
  for (const c of chunks) {
    out.set(c, writeOff);
    writeOff += c.byteLength;
  }

  return {
    mp3Bytes: out,
    totalDurationSec: Number(cursorSec.toFixed(3)),
    segmentTimings,
  };
}

/**
 * Helper to validate WAV duration safely after ensuring RIFF header exists.
 */
export function normalizeAndMeasureWav(rawBytes: Uint8Array): {
  wavBytes: Uint8Array;
  durationSec: number;
} {
  const wavBytes = ensureWavBuffer(rawBytes);
  const parsed = parseWavBuffer(wavBytes);
  return {
    wavBytes,
    durationSec: Number(parsed.durationSec.toFixed(3)),
  };
}
