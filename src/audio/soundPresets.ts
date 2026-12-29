import type { EventTheme } from '../domain/types';
import { soundEngine } from './soundEngine';

let lastTallyTickAt = 0;

function getReadyNodes(): { ctx: AudioContext; out: GainNode } | null {
  if (!soundEngine.isUnlocked()) return null;
  const ctx = soundEngine.getContext();
  const out = soundEngine.getSfxOutput();
  if (!ctx || !out) return null;
  return { ctx, out };
}

function playTone(
  ctx: AudioContext,
  out: GainNode,
  opts: {
    type: OscillatorType;
    freqStart: number;
    freqEnd?: number;
    startAt: number;
    duration: number;
    peakGain: number;
    attack?: number;
    filterFreq?: number;
    filterQ?: number;
  }
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type;
  osc.frequency.setValueAtTime(opts.freqStart, opts.startAt);
  if (opts.freqEnd !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, opts.freqEnd),
      opts.startAt + opts.duration
    );
  }

  const attack = opts.attack ?? 0.008;
  gain.gain.setValueAtTime(0.0001, opts.startAt);
  gain.gain.linearRampToValueAtTime(opts.peakGain, opts.startAt + attack);
  gain.gain.exponentialRampToValueAtTime(
    0.0001,
    opts.startAt + opts.duration
  );

  if (opts.filterFreq) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(opts.filterFreq, opts.startAt);
    if (opts.filterQ) filter.Q.setValueAtTime(opts.filterQ, opts.startAt);
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }

  gain.connect(out);
  osc.start(opts.startAt);
  osc.stop(opts.startAt + opts.duration + 0.02);
}

function playNoiseBurst(
  ctx: AudioContext,
  out: GainNode,
  opts: {
    startAt: number;
    duration: number;
    peakGain: number;
    filterType: BiquadFilterType;
    filterFreq: number;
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
  if (opts.filterQ) filter.Q.setValueAtTime(opts.filterQ, opts.startAt);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, opts.startAt);
  gain.gain.linearRampToValueAtTime(opts.peakGain, opts.startAt + 0.005);
  gain.gain.exponentialRampToValueAtTime(
    0.0001,
    opts.startAt + opts.duration
  );

  src.connect(filter);
  filter.connect(gain);
  gain.connect(out);

  src.start(opts.startAt);
  src.stop(opts.startAt + opts.duration + 0.02);
}

/** Mobile option tap: crisp click (minimal), bouncy bubble pop (party), cyber blip (neon) */
export function playOptionTap(theme: EventTheme, selected = true): void {
  const ready = getReadyNodes();
  if (!ready) return;
  const { ctx, out } = ready;
  const now = ctx.currentTime;

  if (theme === 'party') {
    playTone(ctx, out, {
      type: 'sine',
      freqStart: selected ? 420 : 340,
      freqEnd: selected ? 780 : 250,
      startAt: now,
      duration: 0.085,
      peakGain: 0.24,
      attack: 0.005,
    });
    return;
  }

  if (theme === 'neon') {
    playTone(ctx, out, {
      type: 'triangle',
      freqStart: selected ? 520 : 380,
      freqEnd: selected ? 920 : 260,
      startAt: now,
      duration: 0.075,
      peakGain: 0.2,
      filterFreq: 2600,
      filterQ: 4,
    });
    return;
  }

  // Minimal: restrained crisp wooden click
  playTone(ctx, out, {
    type: 'sine',
    freqStart: selected ? 620 : 480,
    freqEnd: selected ? 680 : 420,
    startAt: now,
    duration: 0.055,
    peakGain: 0.14,
    attack: 0.004,
  });
}

/** Mobile ballot submitted: bright ascending major triad chime */
export function playVoteSuccess(theme: EventTheme): void {
  const ready = getReadyNodes();
  if (!ready) return;
  const { ctx, out } = ready;
  const now = ctx.currentTime;

  const notes =
    theme === 'party'
      ? [523.25, 659.25, 783.99, 1046.5] // C5 E5 G5 C6
      : theme === 'neon'
        ? [587.33, 739.99, 880, 1174.66] // D5 F#5 A5 D6
        : [523.25, 659.25, 783.99]; // C5 E5 G5

  const oscType: OscillatorType =
    theme === 'neon' ? 'triangle' : theme === 'party' ? 'triangle' : 'sine';
  const spacing = theme === 'party' ? 0.07 : 0.085;

  notes.forEach((freq, idx) => {
    playTone(ctx, out, {
      type: oscType,
      freqStart: freq,
      startAt: now + idx * spacing,
      duration: idx === notes.length - 1 ? 0.36 : 0.18,
      peakGain: theme === 'minimal' ? 0.14 : 0.2,
      filterFreq: theme === 'neon' ? 3200 : undefined,
    });
  });
}

/** Projector countdown: tense low tick on 3, 2, 1 and high release on 0 */
export function playCountdownTick(
  theme: EventTheme,
  step: 3 | 2 | 1 | 0
): void {
  const ready = getReadyNodes();
  if (!ready) return;
  const { ctx, out } = ready;
  const now = ctx.currentTime;

  soundEngine.duckBgm(step === 0 ? 1800 : 900, 0.2);

  if (step === 0) {
    playTone(ctx, out, {
      type: theme === 'minimal' ? 'sine' : 'triangle',
      freqStart: 880,
      freqEnd: 1046.5,
      startAt: now,
      duration: 0.28,
      peakGain: 0.26,
    });
    return;
  }

  const baseFreq = step === 3 ? 220 : step === 2 ? 246.94 : 293.66;
  playTone(ctx, out, {
    type: theme === 'neon' ? 'sawtooth' : 'triangle',
    freqStart: baseFreq,
    freqEnd: baseFreq * 0.85,
    startAt: now,
    duration: 0.22,
    peakGain: theme === 'minimal' ? 0.2 : 0.26,
    filterFreq: theme === 'neon' ? 1400 : 1200,
    filterQ: 2.5,
  });
  playNoiseBurst(ctx, out, {
    startAt: now,
    duration: 0.04,
    peakGain: 0.08,
    filterType: 'highpass',
    filterFreq: 1800,
  });
}

/** Projector live tally tick: pitch rises smoothly as tally approaches final votes */
export function playTallyTick(theme: EventTheme, progress01: number): void {
  const ready = getReadyNodes();
  if (!ready) return;

  const nowMs = performance.now();
  if (nowMs - lastTallyTickAt < 55) return;
  lastTallyTickAt = nowMs;

  const { ctx, out } = ready;
  const now = ctx.currentTime;
  const clamped = Math.max(0, Math.min(1, progress01));
  const freq = 340 + clamped * 440;

  playTone(ctx, out, {
    type: theme === 'neon' ? 'triangle' : 'sine',
    freqStart: freq,
    freqEnd: freq * 1.12,
    startAt: now,
    duration: 0.06,
    peakGain: theme === 'minimal' ? 0.1 : 0.16,
    attack: 0.004,
    filterFreq: theme === 'neon' ? 2800 : undefined,
  });
}

/** Projector round switch / reveal start: crisp drumroll + rising whoosh */
export function playTransitionDrumroll(theme: EventTheme): void {
  const ready = getReadyNodes();
  if (!ready) return;
  const { ctx, out } = ready;
  const now = ctx.currentTime;

  soundEngine.duckBgm(950, 0.25);

  if (theme === 'minimal') {
    // Subtle two-note ascending chime
    [440, 587.33].forEach((freq, idx) => {
      playTone(ctx, out, {
        type: 'sine',
        freqStart: freq,
        startAt: now + idx * 0.11,
        duration: 0.26,
        peakGain: 0.14,
      });
    });
    return;
  }

  // Synthesized snare drumroll (9 rapid accelerating hits)
  const hitCount = 9;
  for (let i = 0; i < hitCount; i += 1) {
    const t = now + i * 0.058;
    const intensity = 0.06 + (i / hitCount) * 0.14;
    playNoiseBurst(ctx, out, {
      startAt: t,
      duration: 0.048,
      peakGain: intensity,
      filterType: 'bandpass',
      filterFreq: theme === 'neon' ? 1700 + i * 110 : 1200 + i * 80,
      filterQ: 2.2,
    });
  }

  // Accent resolve note at the end of drumroll
  playTone(ctx, out, {
    type: theme === 'neon' ? 'sawtooth' : 'triangle',
    freqStart: 392,
    freqEnd: 523.25,
    startAt: now + hitCount * 0.058,
    duration: 0.24,
    peakGain: 0.18,
    filterFreq: 2200,
  });
}

/** Projector winner reveal: celebratory brassy fanfare + confetti pop */
export function playWinnerFanfare(theme: EventTheme): void {
  const ready = getReadyNodes();
  if (!ready) return;
  const { ctx, out } = ready;
  const now = ctx.currentTime;

  soundEngine.duckBgm(2100, 0.16);

  // Confetti pop (short resonant noise snap)
  if (theme !== 'minimal') {
    playNoiseBurst(ctx, out, {
      startAt: now,
      duration: 0.11,
      peakGain: 0.24,
      filterType: 'bandpass',
      filterFreq: 1900,
      filterQ: 1.4,
    });
    playTone(ctx, out, {
      type: 'sine',
      freqStart: 220,
      freqEnd: 70,
      startAt: now,
      duration: 0.09,
      peakGain: 0.22,
    });
  }

  if (theme === 'minimal') {
    // Clean, warm major-9th resolve chord
    const notes = [392.0, 493.88, 587.33, 783.99];
    notes.forEach((freq, i) => {
      playTone(ctx, out, {
        type: 'sine',
        freqStart: freq,
        startAt: now + i * 0.065,
        duration: 0.7,
        peakGain: 0.13,
      });
    });
    return;
  }

  // Party & Neon fanfare: rhythmic trumpet-like arpeggio + grand final chord
  const leadNotes =
    theme === 'neon'
      ? [
          { f: 587.33, t: 0.02, d: 0.14 },
          { f: 739.99, t: 0.15, d: 0.14 },
          { f: 880.0, t: 0.28, d: 0.16 },
          { f: 1174.66, t: 0.44, d: 0.75 },
        ]
      : [
          { f: 523.25, t: 0.02, d: 0.13 },
          { f: 659.25, t: 0.14, d: 0.13 },
          { f: 783.99, t: 0.26, d: 0.15 },
          { f: 1046.5, t: 0.42, d: 0.78 },
        ];

  const oscType: OscillatorType = theme === 'neon' ? 'sawtooth' : 'triangle';

  leadNotes.forEach((n) => {
    playTone(ctx, out, {
      type: oscType,
      freqStart: n.f,
      startAt: now + n.t,
      duration: n.d,
      peakGain: 0.19,
      filterFreq: theme === 'neon' ? 3200 : 2800,
      filterQ: theme === 'neon' ? 3 : 1,
    });
  });

  // Final rich chord underneath the high note
  const chord =
    theme === 'neon' ? [293.66, 440.0, 587.33] : [261.63, 329.63, 392.0, 523.25];
  chord.forEach((freq) => {
    playTone(ctx, out, {
      type: 'triangle',
      freqStart: freq,
      startAt: now + 0.42,
      duration: 0.85,
      peakGain: 0.11,
      filterFreq: 2000,
    });
  });
}
