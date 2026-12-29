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
      bpm: phase === 'revealed' ? 126 : 124,
      baseVolume: phase === 'closed' ? 0.18 : phase === 'revealed' ? 0.3 : 0.24,
      progression: 'C – G – Am – F',
    };
  }
  // neon
  return {
    bpm: phase === 'revealed' ? 130 : 128,
    baseVolume: phase === 'closed' ? 0.19 : phase === 'revealed' ? 0.31 : 0.25,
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
      inst.chordFilter.frequency.rampTo(phase === 'closed' ? 1050 : 2600, 0.25);
      inst.chords.set({
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.012, decay: 0.24, sustain: 0.25, release: 0.32 },
      });
      inst.bass.set({
        oscillator: { type: 'triangle' },
        filterEnvelope: { baseFrequency: 240, octaves: 2.2 },
      });
      inst.arp.dampening = phase === 'revealed' ? 4400 : 3400;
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
  // 2. PARTY (124–126 BPM) — Bright Funky Pop Groove
  // Progression: C -> G -> Am -> F (I - V - vi - IV) + Bar 8 Clap Fill
  // ===========================================================================
  private scheduleParty(step: number, time: number): void {
    const inst = audioEngine.getBgmInstruments();
    if (!inst) return;
    const bar = Math.floor(step / 16) % 4;
    const pos = step % 16;
    const isBar8Fill = step >= 112;

    const chords = [
      ['C4', 'E4', 'G4'], // C
      ['G3', 'B3', 'D4'], // G
      ['A3', 'C4', 'E4'], // Am
      ['F3', 'A3', 'C4'], // F
    ];
    const bassLines = [
      ['C2', 'G2', 'C3'],
      ['G2', 'D3', 'G2'],
      ['A2', 'E3', 'A2'],
      ['F2', 'C3', 'F2'],
    ];
    const arpPools = [
      ['C5', 'E5', 'G5', 'C6'],
      ['G4', 'B4', 'D5', 'G5'],
      ['A4', 'C5', 'E5', 'A5'],
      ['F4', 'A4', 'C5', 'F5'],
    ];

    // Track 1: Drums
    if (this.phase === 'closed') {
      if (pos === 0 || pos === 8) {
        inst.kick.triggerAttackRelease('C2', '16n', time, 0.72);
      }
      if (pos % 2 === 0) {
        inst.hat.triggerAttackRelease('32n', time, 0.35);
      }
    } else {
      if (pos === 0 || pos === 4 || pos === 8 || pos === 10 || pos === 12) {
        inst.kick.triggerAttackRelease(
          'C2',
          '16n',
          time,
          this.phase === 'revealed' ? 0.85 : 0.7
        );
      }
      if (pos === 4 || pos === 12) {
        inst.clap.triggerAttackRelease(
          '16n',
          time,
          this.phase === 'revealed' ? 0.75 : 0.58
        );
      }
      if (pos % 2 === 0) {
        const isOff = pos % 4 === 2;
        inst.hat.triggerAttackRelease('32n', time, isOff ? 0.45 : 0.22);
      }
      if (isBar8Fill && (pos === 13 || pos === 14 || pos === 15)) {
        inst.clap.triggerAttackRelease('32n', time, 0.55 + (pos - 13) * 0.12);
      }
    }

    // Track 2: Syncopated Funky Bass
    if (pos === 0 || pos === 3 || pos === 6 || pos === 10 || pos === 14) {
      const pool = bassLines[bar];
      const note =
        pos === 6 || pos === 14 ? pool[1] : pos === 10 ? pool[2] : pool[0];
      inst.bass.triggerAttackRelease(note, '16n', time, 0.72);
    }

    // Track 3: Sunny Pluck Chords
    if (pos === 0 || pos === 6 || pos === 12) {
      inst.chords.triggerAttackRelease(
        chords[bar],
        pos === 0 ? '4n' : '8n',
        time,
        0.5
      );
    }

    // Track 4: Playful PluckSynth Arpeggio with organic rests
    if (this.phase !== 'closed' && pos % 2 === 0) {
      const skipChance = this.phase === 'revealed' ? 0.12 : 0.28;
      if (Math.random() > skipChance) {
        const pool = arpPools[bar];
        const note =
          pool[(Math.floor(pos / 2) + (isBar8Fill ? 1 : 0)) % pool.length];
        inst.arp.triggerAttack(note, time);
      }
    }
  }

  // ===========================================================================
  // 3. NEON NIGHT (128–130 BPM) — Synthwave / House Stage Pulse + Sidechain Pump
  // Progression: Dm -> Bb -> F -> C (vi - IV - I - V)
  // ===========================================================================
  private scheduleNeon(step: number, time: number): void {
    const inst = audioEngine.getBgmInstruments();
    if (!inst) return;
    const bar = Math.floor(step / 16) % 4;
    const pos = step % 16;
    const isBar8Fill = step >= 112;

    const chords = [
      ['D4', 'F4', 'A4'], // Dm
      ['Bb3', 'D4', 'F4'], // Bb
      ['F3', 'A3', 'C4'], // F
      ['C4', 'E4', 'G4'], // C
    ];
    const bassRoots = ['D2', 'Bb1', 'F2', 'C2'];
    const bassOctaves = ['D3', 'Bb2', 'F3', 'C3'];
    const leadNotes = ['D5', 'E5', 'F5', 'A5', 'C6'];

    // Track 1: Four-on-the-floor Kick + Sidechain trigger!
    if (pos % 4 === 0 && (this.phase !== 'closed' || pos % 8 === 0)) {
      inst.kick.triggerAttackRelease('C2', '8n', time, 0.92);
      audioEngine.triggerSidechainPump(time, 0.2, 0.23);
    }
    if (this.phase !== 'closed' && (pos === 4 || pos === 12)) {
      inst.clap.triggerAttackRelease('16n', time, 0.68);
    }
    if (this.phase === 'closed' || this.phase === 'revealed' || pos % 2 === 0) {
      const isOff = pos % 4 === 2;
      inst.hat.triggerAttackRelease(
        '32n',
        time,
        this.phase === 'closed' ? 0.35 : isOff ? 0.5 : 0.2
      );
    }

    // Track 2: Sidechain-pumped 8th-note Sawtooth Bassline
    if (pos % 2 === 0) {
      const isOff = pos % 4 === 2;
      inst.bass.triggerAttackRelease(
        isOff ? bassOctaves[bar] : bassRoots[bar],
        '16n',
        time,
        0.78
      );
    }

    // Track 3: Sidechain-pumped Detuned Sawtooth Chords
    if (pos === 0 || pos === 8) {
      inst.chords.triggerAttackRelease(
        chords[bar],
        '2n',
        time,
        this.phase === 'closed' ? 0.38 : 0.58
      );
    }

    // Track 4: Cyber Arpeggio Lead (with bar-8 sweep variation)
    if (
      this.phase !== 'closed' &&
      (pos === 3 || pos === 6 || pos === 11 || pos === 14)
    ) {
      if (this.phase === 'revealed' || Math.random() > 0.24) {
        const idx =
          (bar + Math.floor(pos / 3) + (isBar8Fill ? 2 : 0)) % leadNotes.length;
        inst.lead.triggerAttackRelease(
          leadNotes[idx],
          '16n',
          time,
          this.phase === 'revealed' ? 0.68 : 0.45
        );
      }
    }
  }
}

export const bgmPlayer = new BgmPlayer();
