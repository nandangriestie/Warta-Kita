/**
 * Pure binary WAV parsing and concatenation utilities for Gemini 3.8 TTS
 * per-segment audio synchronization.
 *
 * Gemini unary TTS returns 24kHz mono 16-bit PCM wrapped in a RIFF/WAV header.
 * Parsing the actual 'fmt ' and 'data' chunks guarantees exact millisecond
 * durations and glitch-free concatenation with natural breath pauses.
 */

export interface ParsedWavChunk {
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  pcmData: Uint8Array;
  durationSec: number;
}

function readAscii(view: DataView, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

export function parseWavBuffer(bytes: Uint8Array): ParsedWavChunk {
  const defaultSampleRate = 24000;
  const defaultChannels = 1;
  const defaultBits = 16;

  if (bytes.byteLength < 44) {
    const byteRate = defaultSampleRate * defaultChannels * (defaultBits / 8);
    return {
      sampleRate: defaultSampleRate,
      numChannels: defaultChannels,
      bitsPerSample: defaultBits,
      pcmData: bytes,
      durationSec: bytes.byteLength / byteRate,
    };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riff = readAscii(view, 0, 4);
  const wave = readAscii(view, 8, 4);

  // If raw headerless PCM was ever returned, treat full buffer as 24kHz mono 16-bit PCM
  if (riff !== 'RIFF' || wave !== 'WAVE') {
    const byteRate = defaultSampleRate * defaultChannels * (defaultBits / 8);
    return {
      sampleRate: defaultSampleRate,
      numChannels: defaultChannels,
      bitsPerSample: defaultBits,
      pcmData: bytes,
      durationSec: bytes.byteLength / byteRate,
    };
  }

  let sampleRate = defaultSampleRate;
  let numChannels = defaultChannels;
  let bitsPerSample = defaultBits;
  let dataOffset = 44;
  let dataSize = bytes.byteLength - 44;

  let cursor = 12;
  while (cursor + 8 <= bytes.byteLength) {
    const chunkId = readAscii(view, cursor, 4);
    const chunkSize = view.getUint32(cursor + 4, true);
    const chunkStart = cursor + 8;

    if (chunkId === 'fmt ' && chunkStart + 16 <= bytes.byteLength) {
      numChannels = view.getUint16(chunkStart + 2, true) || defaultChannels;
      sampleRate = view.getUint32(chunkStart + 4, true) || defaultSampleRate;
      bitsPerSample = view.getUint16(chunkStart + 14, true) || defaultBits;
    } else if (chunkId === 'data') {
      dataOffset = chunkStart;
      dataSize = Math.min(chunkSize, bytes.byteLength - chunkStart);
      break;
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    cursor = chunkStart + paddedSize;
  }

  const pcmData = bytes.subarray(dataOffset, dataOffset + Math.max(0, dataSize));
  const byteRate = Math.max(1, sampleRate * numChannels * (bitsPerSample / 8));
  return {
    sampleRate,
    numChannels,
    bitsPerSample,
    pcmData,
    durationSec: pcmData.byteLength / byteRate,
  };
}

export interface ConcatenatedSegmentTiming {
  id: string;
  startSec: number;
  endSec: number;
  speechDurationSec: number;
  durationSec: number;
  durationFrames: number;
}

export interface ConcatenatedWavResult {
  wavBytes: Uint8Array;
  totalDurationSec: number;
  segmentTimings: ConcatenatedSegmentTiming[];
}

/**
 * Trims excessive leading/trailing dead-air silence from a 16-bit PCM buffer
 * (preserving a crisp ~40ms natural breath lead-in and ~60ms release) so spoken
 * voiceover starts immediately on Frame 0 of each scene with zero audio lag.
 */
export function trimWavSilence(
  pcmData: Uint8Array,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16,
  options?: { leadPadMs?: number; trailPadMs?: number; rmsThreshold?: number },
): Uint8Array {
  if (bitsPerSample !== 16 || pcmData.byteLength < 64) return pcmData;
  const bytesPerFrame = numChannels * 2;
  const totalFrames = Math.floor(pcmData.byteLength / bytesPerFrame);
  const windowFrames = Math.max(1, Math.floor((sampleRate * 10) / 1000)); // 10ms analysis frames
  if (totalFrames < windowFrames * 4) return pcmData;

  const view = new DataView(pcmData.buffer, pcmData.byteOffset, pcmData.byteLength);
  const rmsThreshold = options?.rmsThreshold ?? 0.0085;
  const numWindows = Math.floor(totalFrames / windowFrames);

  let firstActiveWin = -1;
  let lastActiveWin = -1;

  for (let w = 0; w < numWindows; w++) {
    let sumSq = 0;
    const startFrame = w * windowFrames;
    for (let f = 0; f < windowFrames; f++) {
      const bytePos = (startFrame + f) * bytesPerFrame;
      const sample = view.getInt16(bytePos, true) / 32768;
      sumSq += sample * sample;
    }
    const rms = Math.sqrt(sumSq / windowFrames);
    if (rms >= rmsThreshold) {
      if (firstActiveWin === -1) firstActiveWin = w;
      lastActiveWin = w;
    }
  }

  // If completely silent (e.g., synthetic test buffer of zeros), return unchanged!
  if (firstActiveWin === -1 || lastActiveWin === -1) {
    return pcmData;
  }

  const leadPadFrames = Math.floor(((options?.leadPadMs ?? 40) / 1000) * sampleRate);
  const trailPadFrames = Math.floor(((options?.trailPadMs ?? 60) / 1000) * sampleRate);

  const sliceStartFrame = Math.max(0, firstActiveWin * windowFrames - leadPadFrames);
  const sliceEndFrame = Math.min(totalFrames, (lastActiveWin + 1) * windowFrames + trailPadFrames);

  if (sliceEndFrame <= sliceStartFrame + windowFrames * 2) {
    return pcmData;
  }

  return pcmData.subarray(sliceStartFrame * bytesPerFrame, sliceEndFrame * bytesPerFrame);
}

/**
 * Wraps raw PCM bytes in a standard RIFF/WAV header.
 */
export function buildWavFromPcm(
  pcmData: Uint8Array,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16,
): Uint8Array {
  const bytesPerSampleFrame = numChannels * (bitsPerSample / 8);
  const byteRate = sampleRate * bytesPerSampleFrame;
  const totalPcmBytes = pcmData.byteLength;

  const outBytes = new Uint8Array(44 + totalPcmBytes);
  const view = new DataView(outBytes.buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + totalPcmBytes, true);
  writeAscii(view, 8, 'WAVE');

  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, bytesPerSampleFrame, true);
  view.setUint16(34, bitsPerSample, true);

  writeAscii(view, 36, 'data');
  view.setUint32(40, totalPcmBytes, true);

  outBytes.set(pcmData, 44);
  return outBytes;
}

/**
 * Applies constant-gain broadcast loudness normalization (measuring active-speech RMS
 * only, never pumping silence) with a gentle soft-knee limiter above 0.88 so vocal
 * presence and volume remain completely consistent across a full track or multi-batch chapters.
 */
export function normalizeWavLoudness(
  pcmData: Uint8Array,
  sampleRate = 24000,
  numChannels = 1,
  bitsPerSample = 16,
  options?: { targetRms?: number; maxGain?: number; minGain?: number },
): Uint8Array {
  if (bitsPerSample !== 16 || pcmData.byteLength < 64) return pcmData;
  const bytesPerFrame = numChannels * 2;
  const totalFrames = Math.floor(pcmData.byteLength / bytesPerFrame);
  const windowFrames = Math.max(1, Math.floor((sampleRate * 20) / 1000));
  const numWindows = Math.floor(totalFrames / windowFrames);
  if (numWindows < 2) return pcmData;

  const srcView = new DataView(pcmData.buffer, pcmData.byteOffset, pcmData.byteLength);

  // Measure active speech RMS (ignore silence frames below -38 dBFS)
  let activeSumSq = 0;
  let activeCount = 0;
  for (let w = 0; w < numWindows; w++) {
    let winSq = 0;
    const startFrame = w * windowFrames;
    for (let f = 0; f < windowFrames; f++) {
      const s = srcView.getInt16((startFrame + f) * bytesPerFrame, true) / 32768;
      winSq += s * s;
    }
    const winRms = Math.sqrt(winSq / windowFrames);
    if (winRms >= 0.012) {
      activeSumSq += winSq;
      activeCount += windowFrames;
    }
  }

  if (activeCount === 0) return pcmData;

  const activeRms = Math.sqrt(activeSumSq / activeCount);
  const targetRms = options?.targetRms ?? 0.135; // clean ~-17.4 dBFS broadcast narration level
  const maxGain = options?.maxGain ?? 2.4;
  const minGain = options?.minGain ?? 0.32;
  const gain = Math.max(minGain, Math.min(maxGain, targetRms / Math.max(0.005, activeRms)));

  // Skip copying if already within ±4% of target loudness
  if (Math.abs(gain - 1) < 0.04) {
    return pcmData;
  }

  const out = new Uint8Array(pcmData.byteLength);
  const dstView = new DataView(out.buffer);
  const totalSamples = Math.floor(pcmData.byteLength / 2);

  for (let i = 0; i < totalSamples; i++) {
    let sample = (srcView.getInt16(i * 2, true) / 32768) * gain;
    // Gentle soft-knee limiter above 0.88 to eliminate digital clipping while keeping warmth
    const abs = Math.abs(sample);
    if (abs > 0.88) {
      const excess = (abs - 0.88) / 0.12;
      const limited = 0.88 + 0.11 * Math.tanh(excess);
      sample = sample < 0 ? -limited : limited;
    }
    const clamped = Math.max(-1, Math.min(0.999969, sample));
    dstView.setInt16(i * 2, Math.round(clamped * 32767), true);
  }

  return out;
}

export interface DetectedSilenceValley {
  startSec: number;
  endSec: number;
  durationMs: number;
}

/**
 * Takes a single continuous studio-recorded WAV (one uninterrupted narrator performance
 * with 100% consistent pitch, timbre, and natural pacing) plus the detected inter-paragraph
 * silence valleys, trims dead air at the very start/end of the track, gently tightens
 * overly long paragraph gaps down to a crisp natural broadcast breath pause (with smooth
 * 10ms cosine fades so there are zero clicks), and normalizes loudness — returning both
 * the polished WAV and exact zero-drift per-segment timings.
 */
export function tightenParagraphGapsInWav(
  wavBytes: Uint8Array,
  segIds: string[],
  valleys: DetectedSilenceValley[],
  options?: {
    targetPauseMs?: number;
    fps?: number;
    normalizeLoudness?: boolean;
  },
): ConcatenatedWavResult {
  const fps = options?.fps ?? 30;
  const targetPauseMs = Math.max(120, Math.min(600, options?.targetPauseMs ?? 270));
  const shouldNormalize = options?.normalizeLoudness ?? true;

  const parsed = parseWavBuffer(wavBytes);
  const { sampleRate, numChannels, bitsPerSample } = parsed;
  const bytesPerFrame = Math.max(2, numChannels * (bitsPerSample / 8));
  const byteRate = Math.max(1, sampleRate * bytesPerFrame);

  if (segIds.length === 0 || parsed.pcmData.byteLength < 64 || bitsPerSample !== 16) {
    return {
      wavBytes,
      totalDurationSec: Number(parsed.durationSec.toFixed(3)),
      segmentTimings: [],
    };
  }

  // Apply gentle constant-gain loudness normalization across the ENTIRE single-take recording first
  const fullPcm = shouldNormalize
    ? normalizeWavLoudness(parsed.pcmData, sampleRate, numChannels, bitsPerSample)
    : parsed.pcmData;
  const totalPcmFrames = Math.floor(fullPcm.byteLength / bytesPerFrame);

  // Locate actual speech start & end of the whole continuous recording (trim leading/trailing dead air)
  const trimmedWhole = trimWavSilence(fullPcm, sampleRate, numChannels, bitsPerSample, {
    leadPadMs: 35,
    trailPadMs: 70,
  });
  const trackStartFrame = Math.floor((trimmedWhole.byteOffset - fullPcm.byteOffset) / bytesPerFrame);
  const trackEndFrame = Math.min(
    totalPcmFrames,
    trackStartFrame + Math.floor(trimmedWhole.byteLength / bytesPerFrame),
  );

  // Single-segment recording: just return trimmed + loudness-normalized continuous take
  if (segIds.length === 1 || valleys.length < segIds.length - 1) {
    const outWav = buildWavFromPcm(trimmedWhole, sampleRate, numChannels, bitsPerSample);
    const durSec = Number((trimmedWhole.byteLength / byteRate).toFixed(3));
    return {
      wavBytes: outWav,
      totalDurationSec: durSec,
      segmentTimings: [
        {
          id: segIds[0],
          startSec: 0,
          endSec: durSec,
          speechDurationSec: durSec,
          durationSec: durSec,
          durationFrames: Math.max(15, Math.round(durSec * fps)),
        },
      ],
    };
  }

  // For multi-scene single-take recordings:
  // Each scene slice runs from prevResumeFrame -> valleyStartFrame + tailKeepFrames,
  // followed by only enough silence to reach targetPauseMs (if the AI paused longer),
  // preserving natural vocal decay & inhale with smooth 10ms cosine crossfades!
  const tailKeepFrames = Math.floor((0.065) * sampleRate); // keep 65ms natural consonant/vowel decay
  const headKeepFrames = Math.floor((0.045) * sampleRate); // keep 45ms natural breath inhale
  const fadeFrames = Math.max(16, Math.floor(0.01 * sampleRate)); // 10ms click-free fade
  const targetGapFrames = Math.floor((targetPauseMs / 1000) * sampleRate);

  const chunks: Array<{
    id: string;
    speechPcm: Uint8Array;
    extraSilenceFrames: number;
    speechKeepSec: number;
  }> = [];

  let cursorFrame = trackStartFrame;
  for (let i = 0; i < segIds.length; i++) {
    const isLast = i === segIds.length - 1;
    if (isLast) {
      const sliceEnd = Math.max(cursorFrame + 1, trackEndFrame);
      const speechPcm = fullPcm.slice(cursorFrame * bytesPerFrame, sliceEnd * bytesPerFrame);
      chunks.push({
        id: segIds[i],
        speechPcm,
        extraSilenceFrames: 0,
        speechKeepSec: speechPcm.byteLength / byteRate,
      });
      break;
    }

    const v = valleys[i];
    const vStartFrame = Math.max(cursorFrame + 1, Math.min(trackEndFrame, Math.round(v.startSec * sampleRate)));
    const vEndFrame = Math.max(vStartFrame, Math.min(trackEndFrame, Math.round(v.endSec * sampleRate)));
    const rawGapFrames = vEndFrame - vStartFrame;

    if (rawGapFrames <= targetGapFrames + tailKeepFrames + headKeepFrames) {
      // Natural pause is already tight & crisp: keep the ORIGINAL untouched continuous waveform!
      const splitFrame = Math.max(
        cursorFrame + 1,
        Math.min(trackEndFrame, Math.round((vStartFrame + vEndFrame) / 2)),
      );
      const speechPcm = fullPcm.slice(cursorFrame * bytesPerFrame, splitFrame * bytesPerFrame);
      const actualSpeechFrames = Math.max(1, vStartFrame - cursorFrame);
      chunks.push({
        id: segIds[i],
        speechPcm,
        extraSilenceFrames: 0,
        speechKeepSec: actualSpeechFrames / sampleRate,
      });
      cursorFrame = splitFrame;
    } else {
      // AI paused too long (e.g. 900-1200ms): keep 65ms tail + tighten dead-air middle to targetPauseMs + keep 45ms next inhale
      const cutOutFrame = Math.min(vEndFrame, vStartFrame + tailKeepFrames);
      const nextResumeFrame = Math.max(cutOutFrame, vEndFrame - headKeepFrames);
      const speechPcm = fullPcm.slice(cursorFrame * bytesPerFrame, cutOutFrame * bytesPerFrame);

      // Apply ultra-gentle 10ms fade-out at the very end of the 65ms tail (already near silence)
      const pcmFrames = Math.floor(speechPcm.byteLength / bytesPerFrame);
      const dv = new DataView(speechPcm.buffer, speechPcm.byteOffset, speechPcm.byteLength);
      const actualFade = Math.min(fadeFrames, Math.floor(pcmFrames / 4));
      for (let f = 0; f < actualFade; f++) {
        const t = 0.5 * (1 + Math.cos((Math.PI * f) / Math.max(1, actualFade)));
        const off = (pcmFrames - actualFade + f) * bytesPerFrame;
        const s = dv.getInt16(off, true);
        dv.setInt16(off, Math.round(s * t), true);
      }

      const extraSilenceFrames = Math.max(0, targetGapFrames - tailKeepFrames - headKeepFrames);
      const actualSpeechFrames = Math.max(1, vStartFrame - cursorFrame);
      chunks.push({
        id: segIds[i],
        speechPcm,
        extraSilenceFrames,
        speechKeepSec: actualSpeechFrames / sampleRate,
      });
      cursorFrame = nextResumeFrame;
    }
  }

  // Apply gentle 10ms fade-in only on slices that resumed after a trimmed gap
  let totalOutBytes = 0;
  for (let i = 0; i < chunks.length; i++) {
    if (i > 0 && chunks[i - 1].extraSilenceFrames > 0) {
      const pcm = chunks[i].speechPcm;
      const pcmFrames = Math.floor(pcm.byteLength / bytesPerFrame);
      const dv = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
      const actualFade = Math.min(fadeFrames, Math.floor(pcmFrames / 4));
      for (let f = 0; f < actualFade; f++) {
        const t = 0.5 * (1 - Math.cos((Math.PI * f) / Math.max(1, actualFade)));
        const off = f * bytesPerFrame;
        const s = dv.getInt16(off, true);
        dv.setInt16(off, Math.round(s * t), true);
      }
    }
    totalOutBytes += chunks[i].speechPcm.byteLength + chunks[i].extraSilenceFrames * bytesPerFrame;
  }

  const combinedPcm = new Uint8Array(totalOutBytes);
  const segmentTimings: ConcatenatedSegmentTiming[] = [];
  let writeByteOffset = 0;
  let cursorSec = 0;
  let cumulativeFrames = 0;

  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    combinedPcm.set(ch.speechPcm, writeByteOffset);
    writeByteOffset += ch.speechPcm.byteLength;
    const silenceBytes = ch.extraSilenceFrames * bytesPerFrame;
    writeByteOffset += silenceBytes; // Uint8Array is zero-filled

    const segTotalSec = (ch.speechPcm.byteLength + silenceBytes) / byteRate;
    const endSec = cursorSec + segTotalSec;
    const targetEndFrame = Math.round(endSec * fps);
    const segFrames = Math.max(15, targetEndFrame - cumulativeFrames);
    cumulativeFrames += segFrames;

    const speechDurSec = Math.min(segTotalSec, Math.max(0.4, ch.speechKeepSec));
    segmentTimings.push({
      id: ch.id,
      startSec: Number(cursorSec.toFixed(3)),
      endSec: Number(endSec.toFixed(3)),
      speechDurationSec: Number(speechDurSec.toFixed(3)),
      durationSec: Number(segTotalSec.toFixed(3)),
      durationFrames: segFrames,
    });
    cursorSec = endSec;
  }

  return {
    wavBytes: buildWavFromPcm(combinedPcm, sampleRate, numChannels, bitsPerSample),
    totalDurationSec: Number(cursorSec.toFixed(3)),
    segmentTimings,
  };
}

/**
 * Concatenates multiple per-segment WAV buffers into one clean RIFF/WAV file
 * with a crisp broadcast breath pause between segments, returning exact
 * per-segment start/end timestamps and cumulative non-drifting frame boundaries.
 */
export function concatWavSegments(
  items: Array<{ id: string; wavBytes: Uint8Array }>,
  options?: {
    pauseMsBetweenSegments?: number;
    fps?: number;
    trimDeadAir?: boolean;
    normalizeLoudness?: boolean;
  },
): ConcatenatedWavResult {
  const pauseMs = options?.pauseMsBetweenSegments ?? 240;
  const fps = options?.fps ?? 30;
  const trimDeadAir = options?.trimDeadAir ?? false;
  const shouldNormalize = options?.normalizeLoudness ?? false;

  if (items.length === 0) {
    return {
      wavBytes: new Uint8Array(0),
      totalDurationSec: 0,
      segmentTimings: [],
    };
  }

  const parsed = items.map((item) => {
    const wav = parseWavBuffer(item.wavBytes);
    let pcmData = trimDeadAir
      ? trimWavSilence(wav.pcmData, wav.sampleRate, wav.numChannels, wav.bitsPerSample)
      : wav.pcmData;
    if (shouldNormalize) {
      pcmData = normalizeWavLoudness(pcmData, wav.sampleRate, wav.numChannels, wav.bitsPerSample);
    }
    const byteRate = Math.max(1, wav.sampleRate * wav.numChannels * (wav.bitsPerSample / 8));
    return {
      id: item.id,
      wav: {
        ...wav,
        pcmData,
        durationSec: pcmData.byteLength / byteRate,
      },
    };
  });

  const sampleRate = parsed[0].wav.sampleRate || 24000;
  const numChannels = parsed[0].wav.numChannels || 1;
  const bitsPerSample = parsed[0].wav.bitsPerSample || 16;
  const bytesPerSampleFrame = numChannels * (bitsPerSample / 8);
  const byteRate = sampleRate * bytesPerSampleFrame;

  const pauseSamples = Math.round((pauseMs / 1000) * sampleRate);
  const pauseByteLength = pauseSamples * bytesPerSampleFrame;
  const pauseSec = pauseByteLength / byteRate;

  let totalPcmBytes = 0;
  const segmentTimings: ConcatenatedSegmentTiming[] = [];
  let cursorSec = 0;
  let cumulativeFrames = 0;

  for (let i = 0; i < parsed.length; i++) {
    const seg = parsed[i];
    const hasTrailingPause = i < parsed.length - 1 && pauseByteLength > 0;
    const speechSec = seg.wav.durationSec;
    const segTotalSec = speechSec + (hasTrailingPause ? pauseSec : 0);
    const endSec = cursorSec + segTotalSec;

    // Cumulative frame boundary prevents rounding drift across multiple scenes!
    const targetEndFrame = Math.round(endSec * fps);
    const segFrames = Math.max(15, targetEndFrame - cumulativeFrames);
    cumulativeFrames += segFrames;

    totalPcmBytes += seg.wav.pcmData.byteLength + (hasTrailingPause ? pauseByteLength : 0);
    segmentTimings.push({
      id: seg.id,
      startSec: Number(cursorSec.toFixed(3)),
      endSec: Number(endSec.toFixed(3)),
      speechDurationSec: Number(speechSec.toFixed(3)),
      durationSec: Number(segTotalSec.toFixed(3)),
      durationFrames: segFrames,
    });
    cursorSec = endSec;
  }

  const outBytes = new Uint8Array(44 + totalPcmBytes);
  const view = new DataView(outBytes.buffer);

  // RIFF Header
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + totalPcmBytes, true);
  writeAscii(view, 8, 'WAVE');

  // fmt subchunk
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, bytesPerSampleFrame, true);
  view.setUint16(34, bitsPerSample, true);

  // data subchunk
  writeAscii(view, 36, 'data');
  view.setUint32(40, totalPcmBytes, true);

  let writeOffset = 44;
  for (let i = 0; i < parsed.length; i++) {
    const pcm = parsed[i].wav.pcmData;
    outBytes.set(pcm, writeOffset);
    writeOffset += pcm.byteLength;
    if (i < parsed.length - 1 && pauseByteLength > 0) {
      // Uint8Array is zero-initialized, so advancing offset inserts clean silence
      writeOffset += pauseByteLength;
    }
  }

  return {
    wavBytes: outBytes,
    totalDurationSec: Number(cursorSec.toFixed(3)),
    segmentTimings,
  };
}
