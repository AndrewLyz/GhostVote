import type { EventTheme } from '../domain/types';
import { soundEngine } from './soundEngine';

const PENTATONIC_TAP_NOTES = [523.25, 587.33, 659.25, 783.99, 880.0]; // C5 D5 E5 G5 A5
const TALLY_PENTATONIC_SCALE = [
  261.63, 293.66, 329.63, 392.0, 440.0, // C4..A4
  523.25, 587.33, 659.25, 783.99, 880.0, // C5..A5
  1046.5, // C6
];

let tapCycleIndex = 0;
let lastTallyTickAt = 0;

/** Pure helper for unit testing musical pitch cycling */
export function getNextPentatonicPitch(stepIndex: number): number {
  return PENTATONIC_TAP_NOTES[Math.abs(stepIndex) % PENTATONIC_TAP_NOTES.length];
}

function getReadyBuses(): {
  ctx: AudioContext;
  dry: GainNode;
  lush: GainNode;
  delay: GainNode | null;
} | null {
  if (!soundEngine.isUnlocked()) return null;
  const ctx = soundEngine.getContext();
  const dry = soundEngine.getSfxOutput();
  const lush = soundEngine.getSfxLushOutput();
  if (!ctx || !dry || !lush) return null;
  return { ctx, dry, lush, delay: soundEngine.getDelayOutput() };
}

/**
 * Multi-layer voice synthesizer: stacks primary oscillator + detuned twin + optional harmonic overtone
 * through a resonant lowpass filter envelope for warm, rich musical tone (never dry single-osc beeps).
 */
function playLayeredVoice(
  ctx: AudioContext,
  out: GainNode,
  opts: {
    type: OscillatorType;
    subType?: OscillatorType;
    freqStart: number;
    freqEnd?: number;
    startAt: number;
    duration: number;
    peakGain: number;
    attack?: number;
    detuneCents?: number;
    harmonicRatio?: number;
    harmonicGain?: number;
    filterStart?: number;
    filterEnd?: number;
    filterQ?: number;
    delaySend?: GainNode | null;
  }
): void {
  const voiceGain = ctx.createGain();
  const attack = opts.attack ?? 0.008;
  voiceGain.gain.setValueAtTime(0.0001, opts.startAt);
  voiceGain.gain.linearRampToValueAtTime(opts.peakGain, opts.startAt + attack);
  voiceGain.gain.exponentialRampToValueAtTime(
    0.0001,
    opts.startAt + opts.duration
  );

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  const fStart = opts.filterStart ?? 3400;
  const fEnd = opts.filterEnd ?? Math.max(500, fStart * 0.45);
  filter.frequency.setValueAtTime(fStart, opts.startAt);
  filter.frequency.exponentialRampToValueAtTime(
    fEnd,
    opts.startAt + opts.duration
  );
  if (opts.filterQ) {
    filter.Q.setValueAtTime(opts.filterQ, opts.startAt);
  }

  filter.connect(voiceGain);
  voiceGain.connect(out);
  if (opts.delaySend) {
    voiceGain.connect(opts.delaySend);
  }

  const detune = opts.detuneCents ?? 7;
  const detunePair = [-detune, detune];

  // Detuned stereo-thick oscillator pair
  detunePair.forEach((cents) => {
    const osc = ctx.createOscillator();
    osc.type = opts.type;
    osc.detune.setValueAtTime(cents, opts.startAt);
    osc.frequency.setValueAtTime(opts.freqStart, opts.startAt);
    if (opts.freqEnd !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, opts.freqEnd),
        opts.startAt + opts.duration
      );
    }
    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.55, opts.startAt);
    osc.connect(oscGain);
    oscGain.connect(filter);
    osc.start(opts.startAt);
    osc.stop(opts.startAt + opts.duration + 0.04);
  });

  // Optional harmonic overtone (octave or fifth) for richness
  if (opts.harmonicRatio) {
    const hOsc = ctx.createOscillator();
    hOsc.type = opts.subType ?? 'triangle';
    hOsc.frequency.setValueAtTime(
      opts.freqStart * opts.harmonicRatio,
      opts.startAt
    );
    if (opts.freqEnd !== undefined) {
      hOsc.frequency.exponentialRampToValueAtTime(
        Math.max(20, opts.freqEnd * opts.harmonicRatio),
        opts.startAt + opts.duration
      );
    }
    const hGain = ctx.createGain();
    hGain.gain.setValueAtTime(opts.harmonicGain ?? 0.3, opts.startAt);
    hOsc.connect(hGain);
    hGain.connect(filter);
    hOsc.start(opts.startAt);
    hOsc.stop(opts.startAt + opts.duration + 0.04);
  }
}

function playNoiseHit(
  ctx: AudioContext,
  out: GainNode,
  opts: {
    startAt: number;
    duration: number;
    peakGain: number;
    filterType: BiquadFilterType;
    filterFreq: number;
    filterEndFreq?: number;
    filterQ?: number;
  }
): void {
  const buffer = soundEngine.getNoiseBuffer();
  if (!buffer) return;
  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType;
  filter.frequency.setValueAtTime(opts.filterFreq, opts.startAt);
  if (opts.filterEndFreq !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(60, opts.filterEndFreq),
      opts.startAt + opts.duration
    );
  }
  if (opts.filterQ) filter.Q.setValueAtTime(opts.filterQ, opts.startAt);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, opts.startAt);
  g.gain.linearRampToValueAtTime(opts.peakGain, opts.startAt + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, opts.startAt + opts.duration);

  src.connect(filter);
  filter.connect(g);
  g.connect(out);
  src.start(opts.startAt);
  src.stop(opts.startAt + opts.duration + 0.03);
}

/** Synthesized punchy low-end Kick drum */
function playKick(
  ctx: AudioContext,
  out: GainNode,
  startAt: number,
  peakGain = 0.35
): void {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(145, startAt);
  osc.frequency.exponentialRampToValueAtTime(44, startAt + 0.11);

  g.gain.setValueAtTime(0.0001, startAt);
  g.gain.linearRampToValueAtTime(peakGain, startAt + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.22);

  osc.connect(g);
  g.connect(out);
  osc.start(startAt);
  osc.stop(startAt + 0.24);
}

/** Realistic layered handclap (3 micro-staggered bandpass noise bursts) */
function playClap(
  ctx: AudioContext,
  out: GainNode,
  startAt: number,
  peakGain = 0.2
): void {
  [0, 0.011, 0.022].forEach((offset, i) => {
    playNoiseHit(ctx, out, {
      startAt: startAt + offset,
      duration: i === 2 ? 0.14 : 0.032,
      peakGain: i === 2 ? peakGain : peakGain * 0.65,
      filterType: 'bandpass',
      filterFreq: 1350,
      filterQ: 1.6,
    });
  });
}

/**
 * 1. Mobile Option Tap (`tap`):
 * Pentatonic cycling + subtle ±2.5% human pitch variation + layered overtone.
 */
export function playOptionTap(theme: EventTheme, selected = true): void {
  const ready = getReadyBuses();
  if (!ready) return;
  const { ctx, dry, lush } = ready;
  const now = ctx.currentTime;

  const baseFreq = getNextPentatonicPitch(tapCycleIndex);
  tapCycleIndex += selected ? 1 : -1;
  if (tapCycleIndex < 0) tapCycleIndex = PENTATONIC_TAP_NOTES.length - 1;

  const jitter = 0.975 + Math.random() * 0.05; // ±2.5% organic variation
  const freq = (selected ? baseFreq : baseFreq * 0.78) * jitter;

  // Crisp woody/tactile transient click
  playNoiseHit(ctx, dry, {
    startAt: now,
    duration: 0.022,
    peakGain: 0.06,
    filterType: 'bandpass',
    filterFreq: 2400,
    filterQ: 2,
  });

  if (theme === 'party') {
    playLayeredVoice(ctx, lush, {
      type: 'triangle',
      subType: 'sine',
      freqStart: selected ? freq * 0.72 : freq * 1.05,
      freqEnd: selected ? freq * 1.18 : freq * 0.78,
      startAt: now,
      duration: 0.11,
      peakGain: 0.24,
      attack: 0.005,
      detuneCents: 9,
      harmonicRatio: 2,
      harmonicGain: 0.28,
      filterStart: 3600,
      filterEnd: 1400,
    });
    return;
  }

  if (theme === 'neon') {
    playLayeredVoice(ctx, lush, {
      type: 'sawtooth',
      subType: 'triangle',
      freqStart: selected ? freq * 0.85 : freq,
      freqEnd: selected ? freq * 1.15 : freq * 0.75,
      startAt: now,
      duration: 0.095,
      peakGain: 0.18,
      attack: 0.004,
      detuneCents: 11,
      harmonicRatio: 1.5,
      harmonicGain: 0.25,
      filterStart: 4200,
      filterEnd: 900,
      filterQ: 3.5,
    });
    return;
  }

  // Minimal: warm marimba/kalimba pluck
  playLayeredVoice(ctx, lush, {
    type: 'sine',
    subType: 'triangle',
    freqStart: freq,
    startAt: now,
    duration: 0.09,
    peakGain: 0.16,
    attack: 0.004,
    detuneCents: 5,
    harmonicRatio: 2,
    harmonicGain: 0.16,
    filterStart: 2200,
    filterEnd: 900,
  });
}

/**
 * 2. Mobile Vote Submitted (`submit`):
 * 3-stage arc: tactile press -> bright ascending arpeggio -> shimmering bell tail.
 */
export function playVoteSuccess(theme: EventTheme): void {
  const ready = getReadyBuses();
  if (!ready) return;
  const { ctx, dry, lush, delay } = ready;
  const now = ctx.currentTime;

  // Stage 1: crisp tactile confirmation snap
  playNoiseHit(ctx, dry, {
    startAt: now,
    duration: 0.03,
    peakGain: 0.11,
    filterType: 'highpass',
    filterFreq: 2200,
  });

  // Stage 2: ascending major-9th arpeggio
  const notes =
    theme === 'neon'
      ? [587.33, 739.99, 880.0, 1174.66] // D5 F#5 A5 D6
      : [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
  const spacing = theme === 'party' ? 0.068 : 0.08;

  notes.forEach((freq, idx) => {
    playLayeredVoice(ctx, lush, {
      type: theme === 'neon' ? 'sawtooth' : 'triangle',
      subType: 'sine',
      freqStart: freq,
      startAt: now + 0.02 + idx * spacing,
      duration: idx === notes.length - 1 ? 0.55 : 0.24,
      peakGain: theme === 'minimal' ? 0.14 : 0.19,
      detuneCents: 8,
      harmonicRatio: 2,
      harmonicGain: 0.25,
      filterStart: theme === 'minimal' ? 2400 : 4200,
      filterEnd: 1100,
      delaySend: theme !== 'minimal' ? delay : null,
    });
  });

  // Stage 3: airy high shimmer tail
  const shimmerStart = now + 0.02 + notes.length * spacing;
  const shimmerFreqs =
    theme === 'neon' ? [1760.0, 2349.32] : [1567.98, 2093.0];
  shimmerFreqs.forEach((f, i) => {
    playLayeredVoice(ctx, lush, {
      type: 'sine',
      freqStart: f,
      startAt: shimmerStart + i * 0.045,
      duration: 0.65,
      peakGain: 0.08,
      attack: 0.02,
      detuneCents: 12,
      filterStart: 6000,
      filterEnd: 2400,
      delaySend: delay,
    });
  });
}

/**
 * 3. Projector Countdown (`tick`):
 * Layered heartbeat Kick + metallic resonant tick; pitches & filter rise 3 -> 2 -> 1,
 * with a tense 0.45s upward Riser leading into step 0.
 */
export function playCountdownTick(
  theme: EventTheme,
  step: 3 | 2 | 1 | 0
): void {
  const ready = getReadyBuses();
  if (!ready) return;
  const { ctx, dry, lush } = ready;
  const now = ctx.currentTime;

  soundEngine.duckBgm(step === 0 ? 2200 : 1000, 0.18);

  if (step === 0) {
    // Release impact + bright chord stab
    playKick(ctx, dry, now, 0.42);
    playLayeredVoice(ctx, lush, {
      type: theme === 'neon' ? 'sawtooth' : 'triangle',
      freqStart: 880,
      freqEnd: 1046.5,
      startAt: now,
      duration: 0.42,
      peakGain: 0.24,
      harmonicRatio: 1.5,
      harmonicGain: 0.35,
      filterStart: 4800,
      filterEnd: 1600,
    });
    return;
  }

  // Heartbeat kick layer
  playKick(ctx, dry, now, 0.38);

  // Metallic resonant tick layer rising 3 -> 2 -> 1
  const idx = 3 - step; // 0, 1, 2
  const freq = [293.66, 349.23, 440.0][idx];
  const cutoff = [1600, 2400, 3600][idx];

  playLayeredVoice(ctx, lush, {
    type: theme === 'minimal' ? 'triangle' : 'sawtooth',
    subType: 'sine',
    freqStart: freq,
    freqEnd: freq * 0.92,
    startAt: now,
    duration: 0.24,
    peakGain: theme === 'minimal' ? 0.16 : 0.22,
    detuneCents: 10,
    harmonicRatio: 2.5,
    harmonicGain: 0.22,
    filterStart: cutoff,
    filterEnd: 650,
    filterQ: 3,
  });

  // Crisp metallic click transient
  playNoiseHit(ctx, dry, {
    startAt: now,
    duration: 0.045,
    peakGain: 0.12,
    filterType: 'bandpass',
    filterFreq: 2200 + idx * 650,
    filterQ: 3.5,
  });

  // On "1", add a 0.62s rising filter sweep Riser right into the reveal!
  if (step === 1) {
    playNoiseHit(ctx, lush, {
      startAt: now + 0.14,
      duration: 0.62,
      peakGain: 0.16,
      filterType: 'bandpass',
      filterFreq: 450,
      filterEndFreq: 4200,
      filterQ: 2.8,
    });
    playLayeredVoice(ctx, lush, {
      type: 'sawtooth',
      freqStart: 220,
      freqEnd: 880,
      startAt: now + 0.14,
      duration: 0.62,
      peakGain: 0.14,
      attack: 0.12,
      detuneCents: 14,
      filterStart: 600,
      filterEnd: 4600,
      filterQ: 3.2,
    });
  }
}

/**
 * 4. Projector Live Tally Tick:
 * Pentatonic marimba climb + heartbeat Kick during final dramatic slow-down votes (> 82% progress).
 */
export function playTallyTick(theme: EventTheme, progress01: number): void {
  const ready = getReadyBuses();
  if (!ready) return;

  const nowMs = performance.now();
  if (nowMs - lastTallyTickAt < 58) return;
  lastTallyTickAt = nowMs;

  const { ctx, dry, lush } = ready;
  const now = ctx.currentTime;
  const clamped = Math.max(0, Math.min(1, progress01));
  const scaleIdx = Math.min(
    TALLY_PENTATONIC_SCALE.length - 1,
    Math.floor(clamped * TALLY_PENTATONIC_SCALE.length)
  );
  const freq = TALLY_PENTATONIC_SCALE[scaleIdx];

  playLayeredVoice(ctx, lush, {
    type: theme === 'neon' ? 'sawtooth' : 'triangle',
    subType: 'sine',
    freqStart: freq,
    startAt: now,
    duration: 0.095,
    peakGain: theme === 'minimal' ? 0.11 : 0.16,
    attack: 0.004,
    detuneCents: 6,
    harmonicRatio: 2,
    harmonicGain: 0.2,
    filterStart: 1800 + clamped * 2400,
    filterEnd: 800,
  });

  // Dramatic heartbeat kick on the final suspenseful votes
  if (clamped >= 0.82) {
    playKick(ctx, dry, now, 0.24);
  }
}

/**
 * 5. Projector Transition / Reveal Start:
 * Accelerating white-noise snare drumroll + clap accent + rising sweep.
 */
export function playTransitionDrumroll(theme: EventTheme): void {
  const ready = getReadyBuses();
  if (!ready) return;
  const { ctx, dry, lush, delay } = ready;
  const now = ctx.currentTime;

  soundEngine.duckBgm(1100, 0.22);

  if (theme === 'minimal') {
    // Warm two-chord electric piano swell
    [
      [349.23, 440.0, 523.25],
      [392.0, 493.88, 587.33],
    ].forEach((chord, idx) => {
      chord.forEach((f) => {
        playLayeredVoice(ctx, lush, {
          type: 'triangle',
          freqStart: f,
          startAt: now + idx * 0.16,
          duration: 0.42,
          peakGain: 0.08,
          detuneCents: 6,
          filterStart: 1900,
          filterEnd: 850,
        });
      });
    });
    return;
  }

  // Accelerating 10-hit snare drumroll
  const hits = 10;
  let offset = 0;
  for (let i = 0; i < hits; i += 1) {
    const gap = Math.max(0.036, 0.068 - i * 0.003);
    const intensity = 0.05 + (i / hits) * 0.16;
    playNoiseHit(ctx, dry, {
      startAt: now + offset,
      duration: 0.055,
      peakGain: intensity,
      filterType: 'bandpass',
      filterFreq: 1100 + i * 110,
      filterQ: 2,
    });
    offset += gap;
  }

  // Finish roll with punchy kick + handclap + rising chime
  playKick(ctx, dry, now + offset, 0.34);
  playClap(ctx, lush, now + offset, 0.18);
  playLayeredVoice(ctx, lush, {
    type: theme === 'neon' ? 'sawtooth' : 'triangle',
    freqStart: 392,
    freqEnd: 523.25,
    startAt: now + offset,
    duration: 0.32,
    peakGain: 0.16,
    harmonicRatio: 1.5,
    harmonicGain: 0.25,
    filterStart: 3200,
    delaySend: delay,
  });
}

/**
 * 6. Projector Winner Reveal (`reveal`):
 * Full ~2.0s celebration: Confetti Pop + Party Clap + Layered Brass Fanfare + Sparkle Shimmer.
 */
export function playWinnerFanfare(theme: EventTheme): void {
  const ready = getReadyBuses();
  if (!ready) return;
  const { ctx, dry, lush, delay } = ready;
  const now = ctx.currentTime;

  soundEngine.duckBgm(2600, 0.14);

  if (theme === 'minimal') {
    // Lush warm major-9th grand resolve with gentle sparkle
    const chord = [261.63, 329.63, 392.0, 493.88, 587.33];
    chord.forEach((freq, i) => {
      playLayeredVoice(ctx, lush, {
        type: 'triangle',
        subType: 'sine',
        freqStart: freq,
        startAt: now + i * 0.06,
        duration: 1.4,
        peakGain: 0.11,
        attack: 0.025,
        detuneCents: 8,
        harmonicRatio: 2,
        harmonicGain: 0.15,
        filterStart: 2400,
        filterEnd: 900,
        delaySend: delay,
      });
    });
    return;
  }

  // 1) Confetti cannon POP (low punch + crisp burst + party handclaps)
  playKick(ctx, dry, now, 0.45);
  playNoiseHit(ctx, lush, {
    startAt: now,
    duration: 0.18,
    peakGain: 0.28,
    filterType: 'bandpass',
    filterFreq: 1850,
    filterEndFreq: 750,
    filterQ: 1.2,
  });
  playClap(ctx, lush, now + 0.06, 0.18);
  playClap(ctx, lush, now + 0.48, 0.2);

  // 2) Triumphant layered brassy fanfare melody (G4 -> C5 -> E5 -> G5 -> C6!)
  const isNeon = theme === 'neon';
  const fanfareLead = isNeon
    ? [
        { f: 440.0, t: 0.04, d: 0.14 },
        { f: 587.33, t: 0.18, d: 0.14 },
        { f: 739.99, t: 0.32, d: 0.16 },
        { f: 880.0, t: 0.48, d: 0.18 },
        { f: 1174.66, t: 0.66, d: 1.25 },
      ]
    : [
        { f: 392.0, t: 0.04, d: 0.13 },
        { f: 523.25, t: 0.17, d: 0.13 },
        { f: 659.25, t: 0.3, d: 0.15 },
        { f: 783.99, t: 0.45, d: 0.17 },
        { f: 1046.5, t: 0.62, d: 1.3 },
      ];

  fanfareLead.forEach((n, idx) => {
    const isFinalHold = idx === fanfareLead.length - 1;
    playLayeredVoice(ctx, lush, {
      type: 'sawtooth',
      subType: 'triangle',
      freqStart: n.f,
      startAt: now + n.t,
      duration: n.d,
      peakGain: isFinalHold ? 0.21 : 0.17,
      attack: 0.015,
      detuneCents: isFinalHold ? 12 : 9,
      harmonicRatio: isFinalHold ? 0.5 : 1.5, // Fat sub-octave on the grand finale note
      harmonicGain: 0.32,
      filterStart: isNeon ? 4200 : 3400,
      filterEnd: isFinalHold ? 1500 : 1200,
      filterQ: isNeon ? 3 : 1.5,
      delaySend: delay,
    });
  });

  // 3) Grand stadium backing chord on the final note
  const grandChord = isNeon
    ? [146.83, 293.66, 369.99, 440.0, 587.33] // D major
    : [130.81, 261.63, 329.63, 392.0, 523.25]; // C major
  const chordStart = now + (isNeon ? 0.66 : 0.62);

  playKick(ctx, dry, chordStart, 0.4);
  grandChord.forEach((freq) => {
    playLayeredVoice(ctx, lush, {
      type: 'triangle',
      subType: 'sawtooth',
      freqStart: freq,
      startAt: chordStart,
      duration: 1.45,
      peakGain: 0.1,
      attack: 0.03,
      detuneCents: 10,
      filterStart: 2600,
      filterEnd: 1100,
    });
  });

  // 4) Sparkle high-frequency chimes (celebratory confetti glitter)
  const sparkles = isNeon
    ? [1760.0, 2349.32, 2959.96, 3520.0]
    : [1567.98, 2093.0, 2637.02, 3135.96];
  sparkles.forEach((f, idx) => {
    playLayeredVoice(ctx, lush, {
      type: 'sine',
      freqStart: f,
      startAt: chordStart + 0.08 + idx * 0.09,
      duration: 0.72,
      peakGain: 0.065,
      attack: 0.015,
      detuneCents: 14,
      filterStart: 7000,
      filterEnd: 2800,
      delaySend: delay,
    });
  });
}
