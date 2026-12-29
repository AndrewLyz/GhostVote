import type { EventTheme, Phase } from '../domain/types';
import { soundEngine } from './soundEngine';

export interface ThemeBgmSpec {
  bpm: number;
  baseVolume: number;
  progression: string;
}

export function getBgmSpec(theme: EventTheme, phase: Phase): ThemeBgmSpec {
  if (theme === 'minimal') {
    return {
      bpm: 82,
      baseVolume: phase === 'closed' ? 0.14 : phase === 'revealed' ? 0.21 : 0.18,
      progression: 'Fmaj7 – Em7 – Dm9 – Cmaj7',
    };
  }
  if (theme === 'party') {
    return {
      bpm: phase === 'revealed' ? 126 : 124,
      baseVolume: phase === 'closed' ? 0.17 : phase === 'revealed' ? 0.28 : 0.23,
      progression: 'C – G – Am – F',
    };
  }
  // neon
  return {
    bpm: phase === 'revealed' ? 130 : 128,
    baseVolume: phase === 'closed' ? 0.18 : phase === 'revealed' ? 0.29 : 0.24,
    progression: 'Dm – Bb – F – C',
  };
}

/**
 * Multi-track 4-bar Lookahead Web Audio BGM Composer (zero external files):
 * - Track 1: Drums (Kick / Snare / 3-burst Clap / Hi-hat + bar-8 fills)
 * - Track 2: Bassline (Groove syncopation or Sidechain-pumped Synthwave bass)
 * - Track 3: Chord Pad / Electric Piano / Pluck (full 4-bar chord progressions)
 * - Track 4: Melodic Arpeggio / Shimmer (with organic rests & 8-bar variation)
 */
class BgmPlayer {
  private timerId: number | null = null;
  private isPlaying = false;
  private theme: EventTheme = 'minimal';
  private phase: Phase = 'voting';
  /** 128 sixteenth-notes = 8 bars (two 4-bar cycles, bar 8 includes fill/variation) */
  private step = 0;
  private nextNoteTime = 0;
  private unsubVisibility: (() => void) | null = null;

  public start(theme: EventTheme, phase: Phase): void {
    this.theme = theme;
    this.phase = phase;

    const spec = getBgmSpec(theme, phase);
    soundEngine.setBgmBaseVolume(spec.baseVolume);

    if (this.isPlaying) return;
    if (!soundEngine.isUnlocked()) return;
    const ctx = soundEngine.getContext();
    if (!ctx) return;

    this.isPlaying = true;
    this.step = 0;
    this.nextNoteTime = ctx.currentTime + 0.06;

    if (!this.unsubVisibility) {
      this.unsubVisibility = soundEngine.subscribeVisibility((visible) => {
        if (!visible) {
          this.clearTimer();
        } else if (this.isPlaying) {
          const activeCtx = soundEngine.getContext();
          if (activeCtx) {
            this.nextNoteTime = activeCtx.currentTime + 0.08;
            this.ensureTimer();
          }
        }
      });
    }

    this.ensureTimer();
  }

  public update(theme: EventTheme, phase: Phase): void {
    this.theme = theme;
    this.phase = phase;
    const spec = getBgmSpec(theme, phase);
    soundEngine.setBgmBaseVolume(spec.baseVolume);
  }

  public stop(): void {
    this.isPlaying = false;
    this.clearTimer();
  }

  private ensureTimer(): void {
    if (this.timerId !== null) return;
    this.timerId = window.setInterval(() => this.schedulerTick(), 28);
  }

  private clearTimer(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private schedulerTick(): void {
    if (!this.isPlaying || !soundEngine.isUnlocked()) return;
    const ctx = soundEngine.getContext();
    const out = soundEngine.getBgmOutput();
    if (!ctx || !out) return;

    const scheduleAheadSec = 0.14;
    const spec = getBgmSpec(this.theme, this.phase);
    const sixteenthSec = 60 / spec.bpm / 4;

    while (this.nextNoteTime < ctx.currentTime + scheduleAheadSec) {
      this.scheduleStep(ctx, out, this.step, this.nextNoteTime, sixteenthSec);
      this.nextNoteTime += sixteenthSec;
      this.step = (this.step + 1) % 128; // 8-bar phrasing
    }
  }

  private scheduleStep(
    ctx: AudioContext,
    out: GainNode,
    step: number,
    time: number,
    sixteenthSec: number
  ): void {
    if (this.theme === 'minimal') {
      this.scheduleMinimalStep(ctx, out, step, time, sixteenthSec);
    } else if (this.theme === 'party') {
      this.schedulePartyStep(ctx, out, step, time, sixteenthSec);
    } else {
      this.scheduleNeonStep(ctx, out, step, time, sixteenthSec);
    }
  }

  // ===========================================================================
  // THEME 1: MINIMAL (82 BPM) — Warm Lo-fi Electric Piano + Sub Bass + Soft Brush
  // Progression: Fmaj7 -> Em7 -> Dm9 -> Cmaj7
  // ===========================================================================
  private scheduleMinimalStep(
    ctx: AudioContext,
    out: GainNode,
    step: number,
    time: number,
    sixteenthSec: number
  ): void {
    const bar = Math.floor(step / 16) % 4;
    const pos = step % 16;
    const isSecondCycle = step >= 64;

    const chords = [
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [164.81, 196.0, 246.94, 293.66], // Em7
      [146.83, 174.61, 220.0, 329.63], // Dm9
      [130.81, 164.81, 196.0, 246.94], // Cmaj7
    ];
    const bassRoots = [87.31, 82.41, 73.42, 65.41]; // F2 E2 D2 C2

    // Track 3: Warm Lo-fi Electric Piano chord (gentle Rhodes-like attack & detune)
    if (pos === 0 || (pos === 10 && this.phase !== 'closed')) {
      const chord = chords[bar];
      const len = pos === 0 ? sixteenthSec * 10.5 : sixteenthSec * 6.2;
      chord.forEach((freq, i) => {
        this.synthDetunedVoice(ctx, out, {
          type: 'triangle',
          freq,
          time: time + i * 0.018, // subtle natural strum
          duration: len,
          gain: pos === 0 ? 0.095 : 0.06,
          attack: 0.045,
          detuneCents: 6,
          filterStart: this.phase === 'closed' ? 950 : 1450,
          filterEnd: 620,
        });
      });
    }

    // Track 2: Warm Sub Bass
    if (pos === 0 || pos === 8) {
      this.synthTone(ctx, out, {
        type: 'sine',
        freq: bassRoots[bar],
        time,
        duration: sixteenthSec * 7.5,
        gain: pos === 0 ? 0.16 : 0.1,
        attack: 0.04,
      });
    }

    // Track 1: Soft Lo-fi Kick & Brush Hat (muted on closed phase)
    if (this.phase !== 'closed') {
      if (pos === 0 || pos === 10) {
        this.synthKick(ctx, out, time, 0.15, 95);
      }
      if (pos === 4 || pos === 12) {
        this.synthHat(ctx, out, time, 0.035, 4800, 0.065);
      }
      if (pos % 4 === 2) {
        this.synthHat(ctx, out, time, 0.02, 6200, 0.035);
      }
    }

    // Track 4: Gentle bell melody shimmer (active in revealed, subtle in 2nd cycle)
    if (
      (this.phase === 'revealed' || isSecondCycle) &&
      (pos === 6 || pos === 14)
    ) {
      const melody = [659.25, 587.33, 523.25, 493.88];
      const note = melody[(bar + (pos === 14 ? 1 : 0)) % melody.length];
      if (pos === 6 || Math.random() > 0.35) {
        this.synthDetunedVoice(ctx, out, {
          type: 'sine',
          freq: note,
          time,
          duration: sixteenthSec * 4.5,
          gain: this.phase === 'revealed' ? 0.08 : 0.045,
          attack: 0.02,
          detuneCents: 5,
          filterStart: 2800,
          filterEnd: 1200,
        });
      }
    }
  }

  // ===========================================================================
  // THEME 2: PARTY (124–126 BPM) — Bright Funky Pop Groove
  // Progression: C -> G -> Am -> F (I - V - vi - IV) + Bar 8 Drum Fill
  // ===========================================================================
  private schedulePartyStep(
    ctx: AudioContext,
    out: GainNode,
    step: number,
    time: number,
    sixteenthSec: number
  ): void {
    const bar = Math.floor(step / 16) % 4;
    const pos = step % 16;
    const isBar8Fill = step >= 112; // Last bar of 8-bar phrase

    const chords = [
      [261.63, 329.63, 392.0], // C
      [196.0, 246.94, 293.66], // G
      [220.0, 261.63, 329.63], // Am
      [174.61, 220.0, 261.63], // F
    ];
    const bassRoots = [130.81, 98.0, 110.0, 87.31]; // C3 G2 A2 F2
    const arpNotes = [
      [523.25, 659.25, 783.99, 1046.5],
      [392.0, 493.88, 587.33, 783.99],
      [440.0, 523.25, 659.25, 880.0],
      [349.23, 440.0, 523.25, 698.46],
    ];

    // Track 1: Funky Pop Drum Kit
    if (this.phase === 'closed') {
      // Suspense mode: steady heartbeat kick + accelerating 16th hi-hats
      if (pos === 0 || pos === 8) {
        this.synthKick(ctx, out, time, 0.28, 130);
      }
      if (pos % 2 === 0) {
        this.synthHat(ctx, out, time, 0.045, 7200, 0.04);
      }
    } else {
      // Upbeat party groove: Kick on 0, 4, 8, 10, 12; Clap on 4 & 12
      if (pos === 0 || pos === 4 || pos === 8 || pos === 10 || pos === 12) {
        this.synthKick(
          ctx,
          out,
          time,
          this.phase === 'revealed' ? 0.34 : 0.27,
          135
        );
      }
      if (pos === 4 || pos === 12) {
        this.synthClap(ctx, out, time, this.phase === 'revealed' ? 0.17 : 0.13);
      }
      // Crisp funky hi-hats (open on off-beat)
      if (pos % 2 === 0) {
        const isOffbeat = pos % 4 === 2;
        this.synthHat(
          ctx,
          out,
          time,
          isOffbeat ? 0.08 : 0.04,
          7000,
          isOffbeat ? 0.075 : 0.032
        );
      }
      // Bar 8 playful snare/clap fill
      if (isBar8Fill && (pos === 13 || pos === 14 || pos === 15)) {
        this.synthClap(ctx, out, time, 0.14 + (pos - 13) * 0.03);
      }
    }

    // Track 2: Bouncy Funky Syncopated Bassline
    if (pos === 0 || pos === 3 || pos === 6 || pos === 10 || pos === 14) {
      const root = bassRoots[bar];
      const freq = pos === 6 || pos === 14 ? root * 1.5 : pos === 10 ? root * 2 : root;
      this.synthDetunedVoice(ctx, out, {
        type: 'triangle',
        freq,
        time,
        duration: sixteenthSec * 1.8,
        gain: 0.2,
        attack: 0.007,
        detuneCents: 4,
        filterStart: 1350,
        filterEnd: 420,
      });
    }

    // Track 3: Warm Pluck Chords (syncopated sunny stabs)
    if (pos === 0 || pos === 6 || pos === 12) {
      const chord = chords[bar];
      chord.forEach((freq) => {
        this.synthDetunedVoice(ctx, out, {
          type: 'triangle',
          freq,
          time,
          duration: sixteenthSec * (pos === 0 ? 4.2 : 2.5),
          gain: 0.075,
          attack: 0.01,
          detuneCents: 8,
          filterStart: this.phase === 'closed' ? 1000 : 2500,
          filterEnd: 900,
        });
      });
    }

    // Track 4: Sunny Melodic Arpeggio (muted on closed, fullest on revealed, organic rests)
    if (this.phase !== 'closed' && pos % 2 === 0) {
      const skipChance = this.phase === 'revealed' ? 0.12 : 0.28;
      if (Math.random() > skipChance) {
        const pool = arpNotes[bar];
        const note = pool[(Math.floor(pos / 2) + (isBar8Fill ? 1 : 0)) % pool.length];
        const boost = this.phase === 'revealed' && pos === 14 ? 2 : 1;
        this.synthDetunedVoice(ctx, out, {
          type: 'triangle',
          freq: note * boost,
          time,
          duration: sixteenthSec * 1.65,
          gain: this.phase === 'revealed' ? 0.11 : 0.08,
          attack: 0.006,
          detuneCents: 7,
          filterStart: 3600,
          filterEnd: 1300,
        });
      }
    }
  }

  // ===========================================================================
  // THEME 3: NEON NIGHT (128–130 BPM) — Synthwave / House Stage Pulse
  // Progression: Dm -> Bb -> F -> C (vi - IV - I - V) + Sidechain Pump
  // ===========================================================================
  private scheduleNeonStep(
    ctx: AudioContext,
    out: GainNode,
    step: number,
    time: number,
    sixteenthSec: number
  ): void {
    const bar = Math.floor(step / 16) % 4;
    const pos = step % 16;
    const isBar8Fill = step >= 112;

    const chords = [
      [293.66, 349.23, 440.0], // Dm
      [233.08, 293.66, 349.23], // Bb
      [174.61, 220.0, 261.63], // F
      [196.0, 261.63, 329.63], // C (inv)
    ];
    const bassRoots = [73.42, 58.27, 87.31, 65.41]; // D2 Bb1 F2 C2
    const leadScale = [587.33, 659.25, 698.46, 880.0, 1046.5]; // D5 E5 F5 A5 C6

    // Track 1: Four-on-the-floor punchy House Kick + Crisp Clap + 16th Hats
    if (pos % 4 === 0 && (this.phase !== 'closed' || pos % 8 === 0)) {
      this.synthKick(ctx, out, time, 0.38, 150);
    }
    if (this.phase !== 'closed' && (pos === 4 || pos === 12)) {
      this.synthClap(ctx, out, time, 0.16);
    }
    if (this.phase === 'closed' || this.phase === 'revealed' || pos % 2 === 0) {
      const isOff = pos % 4 === 2;
      this.synthHat(
        ctx,
        out,
        time,
        this.phase === 'closed' ? 0.055 : isOff ? 0.085 : 0.035,
        8200,
        isOff ? 0.07 : 0.03
      );
    }

    // Track 2: Sidechain-pumped Synthwave Saw Bass (ducks on beat 0, swells on 2 & 3!)
    const subPos = pos % 4;
    const sidechainGain = subPos === 0 ? 0.07 : subPos === 1 ? 0.14 : 0.18;
    if (pos % 2 === 0 || subPos === 3) {
      const root = bassRoots[bar];
      const freq = subPos === 2 ? root * 2 : root;
      this.synthDetunedVoice(ctx, out, {
        type: 'sawtooth',
        freq,
        time,
        duration: sixteenthSec * 1.45,
        gain: sidechainGain,
        attack: 0.008,
        detuneCents: 9,
        filterStart:
          this.phase === 'closed'
            ? 460
            : this.phase === 'revealed'
              ? 1850
              : 1200,
        filterEnd: 320,
        filterQ: 4,
      });
    }

    // Track 3: Sidechain-pumped Detuned Sawtooth Pad Chords (swells on off-beats 2, 6, 10, 14)
    if (pos % 4 === 2) {
      const chord = chords[bar];
      chord.forEach((freq) => {
        this.synthDetunedVoice(ctx, out, {
          type: 'sawtooth',
          freq,
          time,
          duration: sixteenthSec * 3.1,
          gain: this.phase === 'closed' ? 0.045 : 0.065,
          attack: 0.055, // Pumping sidechain swell!
          detuneCents: 13,
          filterStart:
            this.phase === 'closed'
              ? 680
              : this.phase === 'revealed'
                ? 2800
                : 1750,
          filterEnd: 720,
          filterQ: 2.5,
        });
      });
    }

    // Track 4: Electric Cyber Arpeggio (with bar-8 sweep fill)
    if (
      this.phase !== 'closed' &&
      (pos === 3 || pos === 6 || pos === 11 || pos === 14)
    ) {
      if (this.phase === 'revealed' || Math.random() > 0.25) {
        const idx = (bar + Math.floor(pos / 3) + (isBar8Fill ? 2 : 0)) % leadScale.length;
        this.synthDetunedVoice(ctx, out, {
          type: 'sawtooth',
          freq: leadScale[idx],
          time,
          duration: sixteenthSec * 1.5,
          gain: this.phase === 'revealed' ? 0.095 : 0.065,
          attack: 0.005,
          detuneCents: 10,
          filterStart: isBar8Fill ? 4200 : 2800,
          filterEnd: 900,
          filterQ: 3.5,
        });
      }
    }
  }

  // ===========================================================================
  // Low-level Multi-layer Voice & Percussion Helpers
  // ===========================================================================

  private synthTone(
    ctx: AudioContext,
    out: GainNode,
    opts: {
      type: OscillatorType;
      freq: number;
      time: number;
      duration: number;
      gain: number;
      attack: number;
    }
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(opts.freq, opts.time);
    g.gain.setValueAtTime(0.0001, opts.time);
    g.gain.linearRampToValueAtTime(opts.gain, opts.time + opts.attack);
    g.gain.exponentialRampToValueAtTime(0.0001, opts.time + opts.duration);
    osc.connect(g);
    g.connect(out);
    osc.start(opts.time);
    osc.stop(opts.time + opts.duration + 0.03);
  }

  private synthDetunedVoice(
    ctx: AudioContext,
    out: GainNode,
    opts: {
      type: OscillatorType;
      freq: number;
      time: number;
      duration: number;
      gain: number;
      attack: number;
      detuneCents: number;
      filterStart: number;
      filterEnd: number;
      filterQ?: number;
    }
  ): void {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, opts.time);
    g.gain.linearRampToValueAtTime(opts.gain, opts.time + opts.attack);
    g.gain.exponentialRampToValueAtTime(0.0001, opts.time + opts.duration);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(opts.filterStart, opts.time);
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(120, opts.filterEnd),
      opts.time + opts.duration
    );
    if (opts.filterQ) filter.Q.setValueAtTime(opts.filterQ, opts.time);

    filter.connect(g);
    g.connect(out);

    [-opts.detuneCents, opts.detuneCents].forEach((cents) => {
      const osc = ctx.createOscillator();
      osc.type = opts.type;
      osc.frequency.setValueAtTime(opts.freq, opts.time);
      osc.detune.setValueAtTime(cents, opts.time);
      const subG = ctx.createGain();
      subG.gain.setValueAtTime(0.55, opts.time);
      osc.connect(subG);
      subG.connect(filter);
      osc.start(opts.time);
      osc.stop(opts.time + opts.duration + 0.04);
    });
  }

  private synthKick(
    ctx: AudioContext,
    out: GainNode,
    time: number,
    peakGain: number,
    startFreq: number
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.095);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peakGain, time + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.16);

    osc.connect(g);
    g.connect(out);
    osc.start(time);
    osc.stop(time + 0.18);
  }

  private synthClap(
    ctx: AudioContext,
    out: GainNode,
    time: number,
    peakGain: number
  ): void {
    const buffer = soundEngine.getNoiseBuffer();
    if (!buffer) return;
    [0, 0.01, 0.02].forEach((offset, idx) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1400, time + offset);
      filter.Q.setValueAtTime(1.6, time + offset);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, time + offset);
      g.gain.linearRampToValueAtTime(
        idx === 2 ? peakGain : peakGain * 0.6,
        time + offset + 0.003
      );
      g.gain.exponentialRampToValueAtTime(
        0.0001,
        time + offset + (idx === 2 ? 0.12 : 0.028)
      );
      src.connect(filter);
      filter.connect(g);
      g.connect(out);
      src.start(time + offset);
      src.stop(time + offset + 0.14);
    });
  }

  private synthHat(
    ctx: AudioContext,
    out: GainNode,
    time: number,
    peakGain: number,
    cutoff: number,
    duration: number
  ): void {
    const buffer = soundEngine.getNoiseBuffer();
    if (!buffer) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(cutoff, time);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peakGain, time + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(time);
    src.stop(time + duration + 0.02);
  }
}

export const bgmPlayer = new BgmPlayer();
