import * as Tone from 'tone';
import type { EventTheme, Phase } from '../domain/types';
import { audioEngine } from './audioEngine';

export interface ThemeBgmSpec {
  bpm: number;
  baseVolume: number;
  progression: string;
}

export function getBgmSpec(theme: EventTheme, phase: Phase): ThemeBgmSpec {
  if (theme === 'minimal') {
    return {
      bpm: 82,
      baseVolume: phase === 'closed' ? 0.15 : phase === 'revealed' ? 0.22 : 0.18,
      progression: 'Fmaj7 – Em7 – Dm9 – Cmaj7',
    };
  }
  if (theme === 'party') {
    return {
      bpm: phase === 'revealed' ? 132 : 128,
      baseVolume: phase === 'closed' ? 0.2 : phase === 'revealed' ? 0.3 : 0.25,
      progression: 'C – G – Am – F',
    };
  }
  // neon
  return {
    bpm: phase === 'revealed' ? 132 : 130,
    baseVolume: phase === 'closed' ? 0.2 : phase === 'revealed' ? 0.3 : 0.25,
    progression: 'Dm – Bb – F – C',
  };
}

const STEPS_8_BARS = Array.from({ length: 128 }, (_, i) => i);

/**
 * Tone.Transport + Tone.Sequence 4-track, 4-bar (+ 8-bar fill) BGM Composer.
 * Reuses the singleton BGM instruments from audioEngine and disposes sequences cleanly on stop.
 */
class BgmPlayer {
  private sequence: Tone.Sequence<number> | null = null;
  private isPlaying = false;
  private usingSample = false;
  private theme: EventTheme = 'minimal';
  private phase: Phase = 'voting';
  private startRequestSeq = 0;
  private unsubVisibility: (() => void) | null = null;

  public start(theme: EventTheme, phase: Phase): void {
    const themeChanged = this.theme !== theme;
    this.theme = theme;
    this.phase = phase;

    if (!audioEngine.isUnlocked()) return;
    this.applyThemeVoicing(theme, phase);

    if (this.isPlaying && !themeChanged) {
      return;
    }

    this.isPlaying = true;
    const reqId = ++this.startRequestSeq;

    if (!this.unsubVisibility) {
      this.unsubVisibility = audioEngine.subscribeVisibility((visible) => {
        if (visible && this.isPlaying && audioEngine.isUnlocked()) {
          if (this.usingSample) {
            void audioEngine.startSampleBgm(this.theme);
          } else {
            Tone.getTransport().start();
          }
        }
      });
    }

    // Try real MP3 BGM first; seamlessly fall back to Tone.js 4-track synth BGM if missing
    void audioEngine.startSampleBgm(theme).then((startedSample) => {
      if (reqId !== this.startRequestSeq || !this.isPlaying) {
        if (startedSample) audioEngine.stopSampleBgm();
        return;
      }
      if (startedSample) {
        this.usingSample = true;
        this.stopSynthTransport();
        return;
      }
      this.usingSample = false;
      this.startSynthSequence();
    });
  }

  private startSynthSequence(): void {
    const inst = audioEngine.getBgmInstruments();
    if (!inst) return;

    this.disposeSequence();

    this.sequence = new Tone.Sequence<number>(
      (time, step) => {
        if (!this.isPlaying || this.usingSample) return;
        this.scheduleStep(step, time);
      },
      STEPS_8_BARS,
      '16n'
    );

    const transport = Tone.getTransport();
    transport.stop();
    transport.position = 0;
    this.sequence.start(0);
    transport.start();
  }

  private stopSynthTransport(): void {
    this.disposeSequence();
    try {
      const transport = Tone.getTransport();
      transport.stop();
      transport.cancel(0);
    } catch {
      // Ignore if AudioContext not yet created
    }
    audioEngine.resetSidechain();
  }

  public update(theme: EventTheme, phase: Phase): void {
    const themeChanged = this.theme !== theme;
    this.theme = theme;
    this.phase = phase;
    if (!audioEngine.isUnlocked()) return;
    this.applyThemeVoicing(theme, phase);

    if (this.isPlaying && themeChanged) {
      this.start(theme, phase);
    }
  }

  public stop(): void {
    this.startRequestSeq += 1;
    this.isPlaying = false;
    this.usingSample = false;
    audioEngine.stopSampleBgm();
    this.stopSynthTransport();
  }

  private disposeSequence(): void {
    if (this.sequence) {
      this.sequence.stop();
      this.sequence.dispose();
      this.sequence = null;
    }
  }

  private applyThemeVoicing(theme: EventTheme, phase: Phase): void {
    const spec = getBgmSpec(theme, phase);
    audioEngine.setBgmBaseVolume(spec.baseVolume);
    Tone.getTransport().bpm.rampTo(spec.bpm, 0.35);

    const inst = audioEngine.getBgmInstruments();
    if (!inst) return;

    if (theme === 'minimal') {
      audioEngine.resetSidechain();
      inst.chordFilter.frequency.rampTo(phase === 'closed' ? 850 : 1400, 0.25);
      inst.chords.set({
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.045, decay: 0.4, sustain: 0.45, release: 0.7 },
      });
      inst.bass.set({
        oscillator: { type: 'sine' },
        filterEnvelope: { baseFrequency: 140, octaves: 1.2 },
      });
      inst.leadFilter.frequency.rampTo(2400, 0.2);
      inst.lead.oscillator.type = 'sine';
      return;
    }

    if (theme === 'party') {
      audioEngine.resetSidechain();
      inst.chordFilter.frequency.rampTo(phase === 'closed' ? 1200 : 3200, 0.25);
      inst.chords.set({
        oscillator: { type: 'fatsawtooth', count: 2, spread: 10 },
        envelope: { attack: 0.01, decay: 0.16, sustain: 0.12, release: 0.2 },
      });
      inst.bass.set({
        oscillator: { type: 'sawtooth' },
        filterEnvelope: { baseFrequency: 260, octaves: 2.5 },
      });
      inst.leadFilter.frequency.rampTo(3600, 0.2);
      inst.lead.oscillator.type = 'triangle';
      inst.arp.dampening = phase === 'revealed' ? 4200 : 3400;
      return;
    }

    // Neon Night: Synthwave / House
    inst.chordFilter.frequency.rampTo(
      phase === 'closed' ? 700 : phase === 'revealed' ? 3000 : 1800,
      0.25
    );
    inst.chords.set({
      oscillator: { type: 'fatsawtooth', count: 2, spread: 18 },
      envelope: { attack: 0.03, decay: 0.3, sustain: 0.55, release: 0.45 },
    });
    inst.bass.set({
      oscillator: { type: 'sawtooth' },
      filterEnvelope: {
        baseFrequency: phase === 'closed' ? 160 : 280,
        octaves: phase === 'revealed' ? 3.2 : 2.5,
      },
    });
    inst.leadFilter.frequency.rampTo(phase === 'revealed' ? 3600 : 2200, 0.25);
    inst.lead.oscillator.type = 'sawtooth';
  }

  private scheduleStep(step: number, time: number): void {
    if (this.theme === 'minimal') {
      this.scheduleMinimal(step, time);
    } else if (this.theme === 'party') {
      this.scheduleParty(step, time);
    } else {
      this.scheduleNeon(step, time);
    }
  }

  // ===========================================================================
  // 1. MINIMAL (82 BPM) — Lo-fi Electric Piano + Sub Bass + Soft Brush
  // Progression: Fmaj7 -> Em7 -> Dm9 -> Cmaj7
  // ===========================================================================
  private scheduleMinimal(step: number, time: number): void {
    const inst = audioEngine.getBgmInstruments();
    if (!inst) return;
    const bar = Math.floor(step / 16) % 4;
    const pos = step % 16;
    const isSecondCycle = step >= 64;

    const chords = [
      ['F3', 'A3', 'C4', 'E4'], // Fmaj7
      ['E3', 'G3', 'B3', 'D4'], // Em7
      ['D3', 'F3', 'A3', 'E4'], // Dm9
      ['C3', 'E3', 'G3', 'B3'], // Cmaj7
    ];
    const bassRoots = ['F2', 'E2', 'D2', 'C2'];

    if (pos === 0 || (pos === 10 && this.phase !== 'closed')) {
      inst.chords.triggerAttackRelease(
        chords[bar],
        pos === 0 ? '2n.' : '4n.',
        time,
        pos === 0 ? 0.55 : 0.35
      );
    }

    if (pos === 0 || pos === 8) {
      inst.bass.triggerAttackRelease(
        bassRoots[bar],
        '2n',
        time,
        pos === 0 ? 0.55 : 0.35
      );
    }

    if (this.phase !== 'closed') {
      if (pos === 0 || pos === 10) {
        inst.kick.triggerAttackRelease('C2', '16n', time, 0.38);
      }
      if (pos === 4 || pos === 12) {
        inst.hat.triggerAttackRelease('32n', time, 0.25);
      }
    }

    if (
      (this.phase === 'revealed' || isSecondCycle) &&
      (pos === 6 || pos === 14)
    ) {
      const notes = ['E5', 'D5', 'C5', 'B4'];
      const note = notes[(bar + (pos === 14 ? 1 : 0)) % notes.length];
      if (pos === 6 || Math.random() > 0.35) {
        inst.lead.triggerAttackRelease(
          note,
          '8n',
          time,
          this.phase === 'revealed' ? 0.55 : 0.3
        );
      }
    }
  }

  // ===========================================================================
  // 2. PARTY (128–132 BPM) — High-Energy Variety Show × Disco Funk Party Game!
  // Progression: C -> G -> Am -> F (I - V - vi - IV)
  // Features: Catchy 8-bar Mario-Party-style Hook + Octave Disco Bass + Brass Stabs + Tom Fills
  // ===========================================================================
  private scheduleParty(step: number, time: number): void {
    const inst = audioEngine.getBgmInstruments();
    if (!inst) return;
    const bar = Math.floor(step / 16) % 4;
    const pos = step % 16;
    const isPhraseEnd = step >= 112 || (step >= 48 && step < 64);

    const chords = [
      ['C4', 'E4', 'G4'], // C
      ['B3', 'D4', 'G4'], // G
      ['C4', 'E4', 'A4'], // Am
      ['C4', 'F4', 'A4'], // F
    ];
    // Octave-jumping disco bass (low -> high bounce!)
    const bassLow = ['C2', 'G1', 'A1', 'F1'];
    const bassHigh = ['C3', 'G2', 'A2', 'F2'];

    // Catchy, upbeat 4-bar party-game melody hook (per 16th step inside each bar)
    const hookByBar: Record<number, Record<number, string>> = {
      0: { 0: 'E5', 2: 'G5', 4: 'A5', 6: 'G5', 8: 'C6', 11: 'A5', 14: 'G5' },
      1: { 0: 'D5', 2: 'G5', 4: 'B5', 6: 'A5', 8: 'G5', 12: 'D5', 14: 'E5' },
      2: { 0: 'E5', 2: 'A5', 4: 'C6', 6: 'B5', 8: 'A5', 11: 'G5', 14: 'E5' },
      3: { 0: 'F5', 2: 'A5', 4: 'C6', 6: 'A5', 8: 'G5', 10: 'A5', 12: 'G5', 14: 'E5' },
    };

    // Track 1: Energetic Disco/Party Drum Kit + Bar 4/8 Tom Fill
    if (this.phase === 'closed') {
      if (pos % 4 === 0) {
        inst.kick.triggerAttackRelease('C2', '16n', time, 0.58);
      }
      if (pos % 2 === 0) {
        inst.hat.triggerAttackRelease('32n', time, 0.32);
      }
    } else {
      // Punchy four-on-the-floor disco kick
      if (pos % 4 === 0) {
        inst.kick.triggerAttackRelease('C2', '16n', time, 0.72);
      }
      // Snappy party claps on beats 2 & 4
      if (pos === 4 || pos === 12) {
        inst.clap.triggerAttackRelease('16n', time, 0.65);
      }
      // Driving off-beat disco hi-hat
      if (pos % 2 === 0) {
        const isOff = pos % 4 === 2;
        inst.hat.triggerAttackRelease('32n', time, isOff ? 0.45 : 0.18);
      }
      // Playful descending Tom + Clap fill at end of every 4th bar!
      if (isPhraseEnd && pos >= 12) {
        const tomNotes = ['G2', 'F2', 'D2', 'C2'];
        inst.kick.triggerAttackRelease(tomNotes[pos - 12], '16n', time, 0.64);
      }
    }

    // Track 2: Bouncy Octave Disco Funk Bass (low on beat, high on off-beat!)
    if (pos % 2 === 0) {
      const isOff = pos % 4 === 2;
      inst.bass.triggerAttackRelease(
        isOff ? bassHigh[bar] : bassLow[bar],
        '16n',
        time,
        isOff ? 0.68 : 0.74
      );
    }

    // Track 3: Syncopated Brass-like Party Stabs (off-beat funky rhythm)
    if (pos === 2 || pos === 6 || pos === 10 || pos === 14) {
      inst.chords.triggerAttackRelease(
        chords[bar],
        '16n',
        time,
        this.phase === 'closed' ? 0.3 : 0.52
      );
    }

    // Track 4: Catchy Variety-Show Melody Hook!
    if (this.phase !== 'closed') {
      const hookNote = hookByBar[bar]?.[pos];
      if (hookNote) {
        inst.lead.triggerAttackRelease(
          hookNote,
          pos === 8 ? '8n' : '16n',
          time,
          this.phase === 'revealed' ? 0.68 : 0.54
        );
      }
      // Extra sparkle pluck on revealed phase
      if (this.phase === 'revealed' && (pos === 0 || pos === 8)) {
        inst.arp.triggerAttack(chords[bar][2], time);
      }
    }
  }

  // ===========================================================================
  // 3. NEON NIGHT (130–132 BPM) — High-Energy EDM / Synthwave Stage Anthem
  // Progression: Dm -> Bb -> F -> C (vi - IV - I - V) + Sidechain + Catchy EDM Lead
  // ===========================================================================
  private scheduleNeon(step: number, time: number): void {
    const inst = audioEngine.getBgmInstruments();
    if (!inst) return;
    const bar = Math.floor(step / 16) % 4;
    const pos = step % 16;
    const isPhraseEnd = step >= 112;

    const chords = [
      ['D4', 'F4', 'A4'], // Dm
      ['Bb3', 'D4', 'F4'], // Bb
      ['F3', 'A3', 'C4'], // F
      ['C4', 'E4', 'G4'], // C
    ];
    const bassRoots = ['D2', 'Bb1', 'F2', 'C2'];
    const bassOctaves = ['D3', 'Bb2', 'F3', 'C3'];

    // Anthemic 4-bar EDM hook
    const edmLeadByBar: Record<number, Record<number, string>> = {
      0: { 0: 'A5', 3: 'F5', 6: 'D5', 8: 'A5', 11: 'G5', 14: 'F5' },
      1: { 0: 'F5', 3: 'D5', 6: 'Bb4', 8: 'F5', 11: 'G5', 14: 'A5' },
      2: { 0: 'C6', 3: 'A5', 6: 'F5', 8: 'C6', 11: 'Bb5', 14: 'A5' },
      3: { 0: 'G5', 3: 'E5', 6: 'C5', 8: 'G5', 10: 'A5', 12: 'G5', 14: 'E5' },
    };

    // Track 1: Four-on-the-floor Club Kick + Sidechain pump + Snare/Clap
    if (pos % 4 === 0 && (this.phase !== 'closed' || pos % 8 === 0)) {
      inst.kick.triggerAttackRelease('C2', '8n', time, 0.78);
      audioEngine.triggerSidechainPump(time, 0.24, 0.22);
    }
    if (this.phase !== 'closed' && (pos === 4 || pos === 12)) {
      inst.clap.triggerAttackRelease('16n', time, 0.64);
    }
    if (this.phase === 'closed' || this.phase === 'revealed' || pos % 2 === 0) {
      const isOff = pos % 4 === 2;
      inst.hat.triggerAttackRelease(
        '32n',
        time,
        this.phase === 'closed' ? 0.35 : isOff ? 0.48 : 0.18
      );
    }
    // Bar 8 EDM snare buildup fill
    if (isPhraseEnd && pos >= 12) {
      inst.clap.triggerAttackRelease('32n', time, 0.5 + (pos - 12) * 0.08);
    }

    // Track 2: Sidechain-pumped Driving Club Bass
    if (pos % 2 === 0) {
      const isOff = pos % 4 === 2;
      inst.bass.triggerAttackRelease(
        isOff ? bassOctaves[bar] : bassRoots[bar],
        '16n',
        time,
        0.72
      );
    }

    // Track 3: Sidechain-pumped Supersaw Chords
    if (pos === 0 || pos === 8) {
      inst.chords.triggerAttackRelease(
        chords[bar],
        '2n',
        time,
        this.phase === 'closed' ? 0.34 : 0.52
      );
    }

    // Track 4: Catchy EDM Anthem Lead Hook!
    if (this.phase !== 'closed') {
      const leadNote = edmLeadByBar[bar]?.[pos];
      if (leadNote) {
        inst.lead.triggerAttackRelease(
          leadNote,
          pos === 0 || pos === 8 ? '8n' : '16n',
          time,
          this.phase === 'revealed' ? 0.68 : 0.52
        );
      }
    }
  }
}

export const bgmPlayer = new BgmPlayer();
