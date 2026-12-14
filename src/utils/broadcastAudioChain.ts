/**
 * Broadcast Studio Vocal Mastering Chain (Web Audio API)
 * Shapes narrator audio like a Shure SM7B prime-time news studio desk:
 * - 85 Hz high-pass filter (removes low rumble)
 * - +2.2 dB warm chest presence at 185 Hz
 * - +2.0 dB vocal clarity at 3.1 kHz
 * - Gentle broadcast dynamics compressor so voice stays crisp and natural above news BGM
 */

export interface BroadcastVocalChain {
  input: AudioNode;
  output: AudioNode;
  disconnect: () => void;
}

export function createBroadcastVocalChain(ctx: AudioContext): BroadcastVocalChain {
  const highpass = ctx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 85;
  highpass.Q.value = 0.7;

  const warmth = ctx.createBiquadFilter();
  warmth.type = 'peaking';
  warmth.frequency.value = 185;
  warmth.Q.value = 1.0;
  warmth.gain.value = 2.2;

  const presence = ctx.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 3100;
  presence.Q.value = 1.2;
  presence.gain.value = 2.0;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -18;
  compressor.knee.value = 12;
  compressor.ratio.value = 3.2;
  compressor.attack.value = 0.008;
  compressor.release.value = 0.16;

  const makeupGain = ctx.createGain();
  makeupGain.gain.value = 1.12;

  highpass.connect(warmth);
  warmth.connect(presence);
  presence.connect(compressor);
  compressor.connect(makeupGain);

  return {
    input: highpass,
    output: makeupGain,
    disconnect: () => {
      try {
        highpass.disconnect();
        warmth.disconnect();
        presence.disconnect();
        compressor.disconnect();
        makeupGain.disconnect();
      } catch {
        // ignore disconnect errors
      }
    },
  };
}
