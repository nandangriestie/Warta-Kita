/**
 * Royalty-Free / Non-Copyright Broadcast News Background Music Engine
 *
 * Procedurally synthesizes original newsroom background beds using the Web Audio API:
 * - Zero copyright claims (100% original procedural synthesis)
 * - Instant zero-latency playback & seamless looping
 * - Smooth broadcast auto-ducking under AI narrator voiceover
 * - Direct routing into both live speakers and MediaStreamDestination for .webm video export
 */

export type NewsBgmTrackId =
  | 'breaking-pulse'
  | 'investigative-depth'
  | 'tech-economy'
  | 'global-bulletin'
  | 'sport-anthem'
  | 'horror-suspense'
  | 'custom';

export interface NewsBgmPreset {
  id: Exclude<NewsBgmTrackId, 'custom'>;
  name: string;
  mood: string;
  bpm: number;
  licenseBadge: string;
  description: string;
}

export const NEWS_BGM_PRESETS: NewsBgmPreset[] = [
  {
    id: 'breaking-pulse',
    name: 'Breaking News Pulse',
    mood: 'Tegas & Aktual',
    bpm: 118,
    licenseBadge: 'Bebas Hak Cipta · Original',
    description: 'Denyut bas ruang redaksi modern dengan arpeggio ticker lembut untuk berita utama.',
  },
  {
    id: 'investigative-depth',
    name: 'Investigasi & Fakta',
    mood: 'Analitik & Mendalam',
    bpm: 96,
    licenseBadge: 'Bebas Hak Cipta · Original',
    description: 'Lapisan pad dokumenter tenang dengan ketukan presisi untuk cek fakta dan liputan khusus.',
  },
  {
    id: 'tech-economy',
    name: 'Ekonomi & Inovasi',
    mood: 'Cerah & Progresif',
    bpm: 112,
    licenseBadge: 'Bebas Hak Cipta · Original',
    description: 'Synth-piano bersih bergaya explainer modern untuk berita ekonomi, energi, dan teknologi.',
  },
  {
    id: 'global-bulletin',
    name: 'Buletin Global Hangat',
    mood: 'Seimbang & Elegan',
    bpm: 104,
    licenseBadge: 'Bebas Hak Cipta · Original',
    description: 'Harmoni hangat dan ritme broadcast stabil untuk rangkuman berita internasional.',
  },
  {
    id: 'sport-anthem',
    name: 'Arena Sport & Aksi',
    mood: 'Enerjik & Adrenalin',
    bpm: 132,
    licenseBadge: 'Bebas Hak Cipta · Original',
    description: 'Ketukan stadion bertenaga dan riff sport upbeat untuk sepak bola, badminton, dan highlight olahraga.',
  },
  {
    id: 'horror-suspense',
    name: 'Horor & Misteri Malam',
    mood: 'Mencekam & Mistis',
    bpm: 68,
    licenseBadge: 'Bebas Hak Cipta · Original',
    description: 'Drone gelap sinematik, detak jantung pelan, dan denting misterius untuk cerita horor & kisah gaib.',
  },
];

interface TrackPattern {
  bpm: number;
  bassNotes: number[]; // MIDI notes per 8th-note step (16 steps = 2 bars)
  pluckNotes: number[]; // MIDI notes per 16th-note step (16 steps = 1 bar)
  padChords: number[][]; // 4 chords across 4 bars
  filterCutoff: number;
  pluckWave: OscillatorType;
  bassWave: OscillatorType;
}

const TRACK_PATTERNS: Record<Exclude<NewsBgmTrackId, 'custom'>, TrackPattern> = {
  'breaking-pulse': {
    bpm: 118,
    // D minor broadcast urgency
    bassNotes: [38, 38, 0, 38, 41, 38, 0, 45, 43, 43, 0, 43, 41, 40, 0, 38],
    pluckNotes: [62, 69, 65, 69, 62, 70, 69, 65, 62, 69, 65, 74, 72, 69, 65, 64],
    padChords: [
      [50, 57, 62, 65],
      [48, 55, 60, 64],
      [46, 53, 58, 62],
      [45, 52, 57, 64],
    ],
    filterCutoff: 1450,
    pluckWave: 'triangle',
    bassWave: 'sawtooth',
  },
  'investigative-depth': {
    bpm: 96,
    // C minor documentary tension
    bassNotes: [36, 0, 36, 0, 39, 0, 36, 0, 41, 0, 41, 0, 43, 0, 39, 0],
    pluckNotes: [60, 0, 67, 63, 60, 0, 72, 67, 60, 0, 68, 67, 63, 0, 62, 67],
    padChords: [
      [48, 55, 60, 63],
      [44, 51, 56, 60],
      [41, 48, 53, 56],
      [43, 50, 55, 59],
    ],
    filterCutoff: 1050,
    pluckWave: 'sine',
    bassWave: 'triangle',
  },
  'tech-economy': {
    bpm: 112,
    // E minor / G major crisp explainer
    bassNotes: [40, 0, 40, 43, 45, 0, 45, 43, 47, 0, 47, 45, 43, 0, 42, 40],
    pluckNotes: [64, 71, 67, 74, 64, 71, 76, 74, 67, 71, 74, 79, 76, 74, 71, 67],
    padChords: [
      [52, 59, 64, 67],
      [48, 55, 60, 64],
      [55, 62, 67, 71],
      [50, 57, 62, 66],
    ],
    filterCutoff: 1850,
    pluckWave: 'triangle',
    bassWave: 'triangle',
  },
  'global-bulletin': {
    bpm: 104,
    // A minor / C major warm editorial
    bassNotes: [45, 0, 45, 0, 48, 0, 45, 43, 41, 0, 41, 0, 43, 0, 40, 0],
    pluckNotes: [69, 72, 76, 72, 69, 74, 76, 72, 65, 69, 72, 76, 67, 71, 74, 72],
    padChords: [
      [57, 60, 64, 69],
      [53, 57, 60, 64],
      [48, 55, 60, 64],
      [55, 59, 62, 67],
    ],
    filterCutoff: 1350,
    pluckWave: 'sine',
    bassWave: 'triangle',
  },
  'sport-anthem': {
    bpm: 132,
    // E minor / G major driving stadium sports energy
    bassNotes: [40, 40, 43, 40, 45, 45, 47, 45, 48, 48, 47, 45, 43, 42, 40, 47],
    pluckNotes: [64, 67, 71, 76, 64, 71, 74, 76, 67, 71, 74, 79, 76, 74, 71, 76],
    padChords: [
      [52, 59, 64, 67],
      [55, 62, 67, 71],
      [48, 55, 60, 64],
      [50, 57, 62, 66],
    ],
    filterCutoff: 2450,
    pluckWave: 'sawtooth',
    bassWave: 'sawtooth',
  },
  'horror-suspense': {
    bpm: 68,
    // C# / D Phrygian dark horror drone + sparse eerie music-box chimes
    bassNotes: [32, 0, 0, 0, 33, 0, 0, 0, 31, 0, 0, 0, 32, 0, 0, 0],
    pluckNotes: [73, 0, 0, 74, 0, 0, 0, 0, 79, 0, 0, 0, 74, 0, 73, 0],
    padChords: [
      [44, 45, 50, 56], // eerie minor-2nd + tritone cluster
      [43, 44, 49, 55],
      [41, 44, 47, 53],
      [40, 44, 46, 52],
    ],
    filterCutoff: 680,
    pluckWave: 'sine',
    bassWave: 'sine',
  },
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Schedules a single synthesized step on any Web AudioContext + destination gain node.
 * Shared between live playback and offline/export audio stream mixing.
 */
export function scheduleNewsStep(
  ctx: AudioContext,
  masterGain: GainNode,
  noiseBuffer: AudioBuffer,
  trackId: Exclude<NewsBgmTrackId, 'custom'>,
  stepIndex: number,
  when: number,
  stepDurationSec: number,
): void {
  const pattern = TRACK_PATTERNS[trackId] || TRACK_PATTERNS['breaking-pulse'];
  const step16 = stepIndex % 16;
  const barIndex = Math.floor(stepIndex / 16) % pattern.padChords.length;

  // 1. Broadcast news ticker pluck (every 16th note)
  const pluckMidi = pattern.pluckNotes[step16];
  if (pluckMidi > 0) {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();
    osc.type = pattern.pluckWave;
    osc.frequency.setValueAtTime(midiToFreq(pluckMidi), when);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(pattern.filterCutoff, when);
    filter.frequency.exponentialRampToValueAtTime(420, when + stepDurationSec * 1.4);

    const accent = step16 % 4 === 0 ? 0.14 : 0.085;
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(accent, when + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, when + stepDurationSec * 1.45);

    osc.connect(filter);
    filter.connect(env);
    env.connect(masterGain);
    osc.start(when);
    osc.stop(when + stepDurationSec * 1.6);
  }

  // 2. Rhythmic broadcast sub-bass pulse (every 8th note)
  if (stepIndex % 2 === 0) {
    const bassStep = Math.floor(stepIndex / 2) % pattern.bassNotes.length;
    const bassMidi = pattern.bassNotes[bassStep];
    if (bassMidi > 0) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const env = ctx.createGain();
      osc.type = pattern.bassWave;
      osc.frequency.setValueAtTime(midiToFreq(bassMidi), when);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, when);
      filter.Q.setValueAtTime(1.5, when);

      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(0.24, when + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, when + stepDurationSec * 2.1);

      osc.connect(filter);
      filter.connect(env);
      env.connect(masterGain);
      osc.start(when);
      osc.stop(when + stepDurationSec * 2.25);
    }
  }

  const isHorror = trackId === 'horror-suspense';
  const isSport = trackId === 'sport-anthem';

  // 3. Soft brushed percussion tick (disabled on eerie horror track; punchier on sport track)
  if (!isHorror && (isSport || step16 % 2 === 0)) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(step16 % 4 === 0 ? 5200 : 7600, when);

    const env = ctx.createGain();
    const vol = isSport
      ? step16 % 4 === 2
        ? 0.085
        : 0.038
      : step16 % 4 === 0
        ? 0.055
        : 0.025;
    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(vol, when + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, when + (isSport ? 0.055 : 0.045));

    src.connect(hp);
    hp.connect(env);
    env.connect(masterGain);
    src.start(when);
    src.stop(when + 0.065);
  }

  // 4. Kick pulse: 4-on-the-floor on Sport, eerie double-heartbeat on Horror, beat 1 & 3 on News
  const triggerKick = isHorror
    ? step16 === 0 || step16 === 3
    : isSport
      ? step16 % 4 === 0
      : step16 === 0 || step16 === 8;
  if (triggerKick) {
    const kick = ctx.createOscillator();
    const env = ctx.createGain();
    kick.type = 'sine';
    kick.frequency.setValueAtTime(isHorror ? 66 : isSport ? 130 : 110, when);
    kick.frequency.exponentialRampToValueAtTime(isHorror ? 30 : 42, when + (isHorror ? 0.22 : 0.09));

    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(isSport ? 0.28 : isHorror ? 0.2 : 0.22, when + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, when + (isHorror ? 0.3 : 0.14));

    kick.connect(env);
    env.connect(masterGain);
    kick.start(when);
    kick.stop(when + (isHorror ? 0.34 : 0.16));
  }

  // 5. Atmospheric synth pad chord on bar start (eerie detuned dark drone for Horror, warm strings otherwise)
  if (step16 === 0) {
    const chord = pattern.padChords[barIndex];
    const barDuration = stepDurationSec * 16;
    for (const midi of chord) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const env = ctx.createGain();
      osc.type = isHorror ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(midiToFreq(midi), when);
      if (isHorror) {
        osc.detune.setValueAtTime((midi % 2 === 0 ? -9 : 9), when);
      }
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(isHorror ? 360 : 920, when);

      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(isHorror ? 0.048 : 0.055, when + (isHorror ? 0.65 : 0.28));
      env.gain.setValueAtTime(isHorror ? 0.042 : 0.05, when + barDuration - 0.35);
      env.gain.exponentialRampToValueAtTime(0.0001, when + barDuration + 0.08);

      osc.connect(filter);
      filter.connect(env);
      env.connect(masterGain);
      osc.start(when);
      osc.stop(when + barDuration + 0.1);
    }
  }
}

export function createNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 0.12);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

/**
 * Live looping background music player for Studio preview playback and auditioning.
 */
export class NewsMusicPlayer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timerId: number | null = null;
  private stepIndex = 0;
  private nextStepTime = 0;
  private trackId: Exclude<NewsBgmTrackId, 'custom'> = 'breaking-pulse';
  private baseVolume = 0.28;
  private ducked = false;
  private running = false;

  public start(options: {
    trackId: Exclude<NewsBgmTrackId, 'custom'>;
    volume: number;
    ducked?: boolean;
  }): void {
    this.trackId = options.trackId;
    this.baseVolume = Math.max(0, Math.min(1, options.volume));
    this.ducked = Boolean(options.ducked);

    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = createNoiseBuffer(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    this.applyGain();

    if (this.running) return;
    this.running = true;
    this.stepIndex = 0;
    this.nextStepTime = this.ctx.currentTime + 0.04;

    const tick = () => {
      if (!this.running || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
      const pattern = TRACK_PATTERNS[this.trackId] || TRACK_PATTERNS['breaking-pulse'];
      const stepDur = 60 / pattern.bpm / 4; // 16th note
      while (this.nextStepTime < this.ctx.currentTime + 0.18) {
        scheduleNewsStep(
          this.ctx,
          this.masterGain,
          this.noiseBuffer,
          this.trackId,
          this.stepIndex,
          this.nextStepTime,
          stepDur,
        );
        this.nextStepTime += stepDur;
        this.stepIndex++;
      }
    };

    tick();
    this.timerId = window.setInterval(tick, 50);
  }

  public update(options: {
    trackId?: Exclude<NewsBgmTrackId, 'custom'>;
    volume?: number;
    ducked?: boolean;
  }): void {
    if (options.trackId) this.trackId = options.trackId;
    if (typeof options.volume === 'number') {
      this.baseVolume = Math.max(0, Math.min(1, options.volume));
    }
    if (typeof options.ducked === 'boolean') {
      this.ducked = options.ducked;
    }
    this.applyGain();
  }

  private applyGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const effective = this.baseVolume * (this.ducked ? 0.52 : 1.0);
    this.masterGain.gain.setTargetAtTime(effective, this.ctx.currentTime, 0.08);
  }

  public stop(): void {
    this.running = false;
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.ctx && this.masterGain) {
      try {
        this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
      } catch {
        // ignore
      }
    }
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.noiseBuffer = null;
    }
  }
}

export function getBgmPresetMeta(trackId: NewsBgmTrackId): NewsBgmPreset | null {
  if (trackId === 'custom') return null;
  return NEWS_BGM_PRESETS.find((t) => t.id === trackId) || NEWS_BGM_PRESETS[0];
}
