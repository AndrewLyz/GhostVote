import type { EventTheme, Phase } from '../domain/types';
import { soundEngine } from './soundEngine';

export interface ThemeBgmSpec {
  bpm: number;
  baseVolume: number;
}

export function getBgmSpec(theme: EventTheme, phase: Phase): ThemeBgmSpec {
  if (theme === 'minimal') {
    return {
      bpm: 80,
      baseVolume: phase === 'closed' ? 0.12 : phase === 'revealed' ? 0.18 : 0.15,
    };
  }
  if (theme === 'party') {
    return {
      bpm: phase === 'revealed' ? 126 : 122,
      baseVolume: phase === 'closed' ? 0.15 : phase === 'revealed' ? 0.24 : 0.2,
    };
  }
  // neon
  return {
    bpm: phase === 'revealed' ? 130 : 126,
    baseVolume: phase === 'closed' ? 0.16 : phase === 'revealed' ? 0.25 : 0.21,
  };
}

/**
 * Lookahead Web Audio API background music loop scheduler.
 * Synthesizes 3 distinct theme loops with phase-aware arrangement changes.
 */
class BgmPlayer {
  private timerId: number | null = null;
  private isPlaying = false;
  private theme: EventTheme = 'minimal';
  private phase: Phase = 'voting';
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
    this.timerId = window.setInterval(() => this.schedulerTick(), 30);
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
      this.step = (this.step + 1) % 32;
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

  /** Minimal (80 BPM): Soft ambient chord pads every half-bar */
  private scheduleMinimalStep(
    ctx: AudioContext,
    out: GainNode,
    step: number,
    time: number,
    sixteenthSec: number
  ): void {
    const chords = [
      [220.0, 261.63, 329.63], // Am
      [174.61, 220.0, 261.63], // Fmaj
      [196.0, 246.94, 293.66], // G
      [164.81, 246.94, 329.63], // Em
    ];

    if (step % 8 === 0) {
      const chord = chords[Math.floor(step / 8) % chords.length];
      const padLen = sixteenthSec * 8.2;
      chord.forEach((freq) => {
        this.synthNote(ctx, out, {
          type: 'triangle',
          freq,
          time,
          duration: padLen,
          gain: 0.14,
          attack: 0.32,
          filterFreq: this.phase === 'closed' ? 620 : 880,
        });
      });
    }

    // Subtle bell shimmer on revealed phase
    if (this.phase === 'revealed' && (step === 4 || step === 20)) {
      this.synthNote(ctx, out, {
        type: 'sine',
        freq: step === 4 ? 659.25 : 783.99,
        time,
        duration: sixteenthSec * 3,
        gain: 0.09,
        attack: 0.04,
      });
    }
  }

  /** Party (122–126 BPM): Bouncy major arpeggio + light kick/hat groove */
  private schedulePartyStep(
    ctx: AudioContext,
    out: GainNode,
    step: number,
    time: number,
    sixteenthSec: number
  ): void {
    // 4-bar upbeat C -> G -> Am -> F bouncy arpeggio
    const arpScale = [
      261.63, 329.63, 392.0, 523.25, // C
      196.0, 246.94, 293.66, 392.0, // G
      220.0, 261.63, 329.63, 440.0, // Am
      174.61, 220.0, 261.63, 349.23, // F
    ];

    const bar = Math.floor(step / 8) % 4;
    const sub = step % 8;

    // Soft kick on quarters (muted during closed suspense except heartbeat on 0)
    if (sub % 4 === 0 && (this.phase !== 'closed' || sub === 0)) {
      this.synthKick(ctx, out, time, this.phase === 'revealed' ? 0.34 : 0.25);
    }

    // Crisp off-beat hi-hat
    if (this.phase !== 'closed' && sub % 4 === 2) {
      this.synthHat(ctx, out, time, 0.07);
    }

    // Bouncy pluck on 8th notes
    if (step % 2 === 0) {
      const noteIdx = bar * 4 + (Math.floor(sub / 2) % 4);
      const octaveBoost = this.phase === 'revealed' && sub === 6 ? 2 : 1;
      this.synthNote(ctx, out, {
        type: 'triangle',
        freq: arpScale[noteIdx] * octaveBoost,
        time,
        duration: sixteenthSec * 1.7,
        gain: 0.16,
        attack: 0.008,
        filterFreq: this.phase === 'closed' ? 1100 : 2400,
      });
    }
  }

  /** Neon Night (126–130 BPM): Pulsing filtered synth bassline + cyber arps */
  private scheduleNeonStep(
    ctx: AudioContext,
    out: GainNode,
    step: number,
    time: number,
    sixteenthSec: number
  ): void {
    const bassRoots = [73.42, 73.42, 87.31, 65.41]; // D2, D2, F2, C2
    const bar = Math.floor(step / 8) % 4;
    const sub = step % 8;
    const root = bassRoots[bar];

    // Four-on-the-floor punchy kick
    if (sub % 4 === 0 && (this.phase !== 'closed' || sub === 0)) {
      this.synthKick(ctx, out, time, 0.36);
    }

    // Pulsing 8th-note sawtooth bassline
    if (step % 2 === 0) {
      this.synthNote(ctx, out, {
        type: 'sawtooth',
        freq: sub % 4 === 2 ? root * 2 : root,
        time,
        duration: sixteenthSec * 1.6,
        gain: 0.15,
        attack: 0.006,
        filterFreq:
          this.phase === 'closed'
            ? 420
            : this.phase === 'revealed'
              ? 1450
              : 980,
        filterQ: 4.5,
      });
    }

    // Cyber synth lead shimmer on syncopated 16ths
    if (this.phase !== 'closed' && (sub === 3 || sub === 6)) {
      const leadFreq =
        bar === 2 ? 523.25 : bar === 3 ? 493.88 : sub === 3 ? 587.33 : 659.25;
      this.synthNote(ctx, out, {
        type: 'square',
        freq: leadFreq,
        time,
        duration: sixteenthSec * 1.4,
        gain: 0.07,
        attack: 0.006,
        filterFreq: this.phase === 'revealed' ? 2800 : 1800,
        filterQ: 3,
      });
    }
  }

  private synthNote(
    ctx: AudioContext,
    out: GainNode,
    opts: {
      type: OscillatorType;
      freq: number;
      time: number;
      duration: number;
      gain: number;
      attack: number;
      filterFreq?: number;
      filterQ?: number;
    }
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(opts.freq, opts.time);

    g.gain.setValueAtTime(0.0001, opts.time);
    g.gain.linearRampToValueAtTime(opts.gain, opts.time + opts.attack);
    g.gain.exponentialRampToValueAtTime(0.0001, opts.time + opts.duration);

    if (opts.filterFreq) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(opts.filterFreq, opts.time);
      if (opts.filterQ) filter.Q.setValueAtTime(opts.filterQ, opts.time);
      osc.connect(filter);
      filter.connect(g);
    } else {
      osc.connect(g);
    }

    g.connect(out);
    osc.start(opts.time);
    osc.stop(opts.time + opts.duration + 0.03);
  }

  private synthKick(
    ctx: AudioContext,
    out: GainNode,
    time: number,
    peakGain: number
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.09);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peakGain, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);

    osc.connect(g);
    g.connect(out);
    osc.start(time);
    osc.stop(time + 0.16);
  }

  private synthHat(
    ctx: AudioContext,
    out: GainNode,
    time: number,
    peakGain: number
  ): void {
    const buffer = soundEngine.getNoiseBuffer();
    if (!buffer) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(6500, time);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peakGain, time + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    src.connect(filter);
    filter.connect(g);
    g.connect(out);
    src.start(time);
    src.stop(time + 0.06);
  }
}

export const bgmPlayer = new BgmPlayer();
