import type { EventTheme } from '../domain/types';
import { audioEngine } from './audioEngine';

const PENTATONIC_TAP_NOTES = [523.25, 587.33, 659.25, 783.99, 880.0]; // C5 D5 E5 G5 A5
const TALLY_PENTATONIC_NOTES = [
  'C4',
  'D4',
  'E4',
  'G4',
  'A4',
  'C5',
  'D5',
  'E5',
  'G5',
  'A5',
  'C6',
];

let tapCycleIndex = 0;
let lastTallyTickAt = 0;

/** Pure helper for unit testing musical pitch cycling */
export function getNextPentatonicPitch(stepIndex: number): number {
  return PENTATONIC_TAP_NOTES[Math.abs(stepIndex) % PENTATONIC_TAP_NOTES.length];
}

/**
 * 1. Mobile Option Tap (`tap`):
 * Tone.PluckSynth / round Tone.Synth cycling through pentatonic notes with organic ±2.5% jitter.
 */
export function playOptionTap(theme: EventTheme, selected = true): void {
  const jitter = 0.97 + Math.random() * 0.06;
  if (audioEngine.playSampleSfx(theme, 'tap', selected ? jitter : 0.88)) {
    return;
  }

  const inst = audioEngine.getSfxInstruments();
  if (!inst) return;

  const baseFreq = getNextPentatonicPitch(tapCycleIndex);
  tapCycleIndex += selected ? 1 : -1;
  if (tapCycleIndex < 0) tapCycleIndex = PENTATONIC_TAP_NOTES.length - 1;

  const freq = (selected ? baseFreq : baseFreq * 0.78) * jitter;
  const now = audioEngine.safeNow();

  if (theme === 'party') {
    inst.tapPluck.dampening = 4600;
    inst.tapPluck.triggerAttack(freq, now);
    inst.tapSynth.oscillator.type = 'triangle';
    inst.tapSynth.triggerAttackRelease(freq * 1.5, '32n', now + 0.008, 0.35);
    return;
  }

  if (theme === 'neon') {
    inst.tapSynth.oscillator.type = 'sawtooth';
    inst.tapSynth.triggerAttackRelease(freq, '32n', now, 0.45);
    inst.tapPluck.dampening = 5200;
    inst.tapPluck.triggerAttack(freq * 2, now + 0.01);
    return;
  }

  // Minimal: warm wooden kalimba pluck
  inst.tapPluck.dampening = 2600;
  inst.tapPluck.triggerAttack(freq, now);
}

/**
 * 2. Mobile Vote Submitted (`submit`):
 * 3-stage arc: crisp press -> ascending PolySynth arpeggio -> PingPongDelay + Reverb shimmer tail.
 */
export function playVoteSuccess(theme: EventTheme): void {
  if (audioEngine.playSampleSfx(theme, 'submit', 1.0)) {
    return;
  }

  const inst = audioEngine.getSfxInstruments();
  if (!inst) return;
  const now = audioEngine.safeNow();

  // Stage 1: crisp tactile press
  inst.noiseFilter.frequency.setValueAtTime(2600, now);
  inst.noisePop.triggerAttackRelease('32n', now, 0.35);

  // Stage 2: ascending major arpeggio
  const arp =
    theme === 'neon'
      ? ['D5', 'F#5', 'A5', 'D6']
      : ['C5', 'E5', 'G5', 'C6'];
  const spacing = theme === 'party' ? 0.065 : 0.08;

  arp.forEach((note, idx) => {
    inst.polyLush.triggerAttackRelease(
      note,
      idx === arp.length - 1 ? '4n' : '16n',
      now + 0.025 + idx * spacing,
      theme === 'minimal' ? 0.48 : 0.68
    );
  });

  // Stage 3: airy high shimmer tail through PingPongDelay + Reverb
  const shimmerTime = now + 0.025 + arp.length * spacing;
  const shimmerChord =
    theme === 'neon' ? ['A6', 'D7'] : ['G6', 'C7'];
  inst.polyLush.triggerAttackRelease(shimmerChord, '8n', shimmerTime, 0.28);
}

/**
 * 3. Projector Countdown (`tick`):
 * MembraneSynth heartbeat Kick + MetalSynth crisp tick rising 3 -> 2 -> 1,
 * followed by a 0.55s NoiseSynth filter-sweep Riser into step 0.
 */
export function playCountdownTick(
  theme: EventTheme,
  step: 3 | 2 | 1 | 0
): void {
  audioEngine.duckBgm(step === 0 ? 2200 : 1000, 0.18);

  const rate = step === 0 ? 1.25 : 0.94 + (3 - step) * 0.07;
  if (audioEngine.playSampleSfx(theme, 'tick', rate)) {
    return;
  }

  const inst = audioEngine.getSfxInstruments();
  if (!inst) return;
  const now = audioEngine.safeNow();

  if (step === 0) {
    inst.kick.triggerAttackRelease('C2', '8n', now, 0.95);
    inst.polyLush.triggerAttackRelease(['C5', 'G5', 'C6'], '4n', now, 0.75);
    return;
  }

  const idx = 3 - step; // 0, 1, 2
  const kickNote = ['C2', 'D2', 'E2'][idx];
  const velocity = 0.65 + idx * 0.14;

  // Heartbeat Kick + Metallic resonant tick
  inst.kick.triggerAttackRelease(kickNote, '8n', now, velocity);
  inst.metal.frequency.setValueAtTime(220 + idx * 95, now);
  inst.metal.triggerAttackRelease('16n', now, 0.35 + idx * 0.12);

  // Pitch-rising synth tension note
  const tickNote = ['D4', 'F4', 'A4'][idx];
  inst.polyLush.triggerAttackRelease(
    tickNote,
    '16n',
    now,
    theme === 'minimal' ? 0.4 : 0.58
  );

  // On "1", sweep a Riser right into the reveal!
  if (step === 1) {
    const riseAt = now + 0.14;
    inst.riserFilter.frequency.setValueAtTime(420, riseAt);
    inst.riserFilter.frequency.exponentialRampToValueAtTime(4600, riseAt + 0.58);
    inst.riserSynth.triggerAttackRelease(0.58, riseAt, 0.65);
  }
}

/**
 * 4. Projector Live Tally Tick:
 * Pentatonic PluckSynth climb + MembraneSynth heartbeat during final dramatic slow-down (>82%).
 */
export function playTallyTick(theme: EventTheme, progress01: number): void {
  const inst = audioEngine.getSfxInstruments();
  if (!inst) return;

  const nowMs = performance.now();
  if (nowMs - lastTallyTickAt < 58) return;
  lastTallyTickAt = nowMs;

  const clamped = Math.max(0, Math.min(1, progress01));
  const noteIdx = Math.min(
    TALLY_PENTATONIC_NOTES.length - 1,
    Math.floor(clamped * TALLY_PENTATONIC_NOTES.length)
  );
  const note = TALLY_PENTATONIC_NOTES[noteIdx];
  const now = audioEngine.safeNow();

  inst.tapPluck.dampening = theme === 'minimal' ? 2800 : 4400;
  inst.tapPluck.triggerAttack(note, now);

  if (clamped >= 0.82) {
    inst.kick.triggerAttackRelease('C2', '16n', now, 0.55);
  }
}

/**
 * 5. Projector Transition / Reveal Start:
 * Accelerating NoiseSynth drumroll + Kick & Clap accent.
 */
export function playTransitionDrumroll(theme: EventTheme): void {
  audioEngine.duckBgm(1200, 0.22);

  if (audioEngine.playSampleSfx(theme, 'drumroll', 1.0)) {
    return;
  }

  const inst = audioEngine.getSfxInstruments();
  if (!inst) return;
  const now = audioEngine.safeNow();

  if (theme === 'minimal') {
    inst.polyLush.triggerAttackRelease(['F4', 'A4', 'C5'], '8n', now, 0.35);
    inst.polyLush.triggerAttackRelease(['G4', 'B4', 'D5'], '4n', now + 0.18, 0.42);
    return;
  }

  let offset = 0;
  const hits = 9;
  for (let i = 0; i < hits; i += 1) {
    const gap = Math.max(0.038, 0.072 - i * 0.0035);
    const hitTime = now + offset;
    inst.noiseFilter.frequency.setValueAtTime(1100 + i * 120, hitTime);
    inst.noisePop.triggerAttackRelease('32n', hitTime, 0.18 + (i / hits) * 0.45);
    offset += gap;
  }

  const resolveAt = now + offset;
  inst.kick.triggerAttackRelease('C2', '8n', resolveAt, 0.8);
  inst.polyLush.triggerAttackRelease(['G4', 'C5'], '8n', resolveAt, 0.52);
}

/**
 * 6. Projector Winner Reveal (`reveal`):
 * ~2.0s celebration: NoiseSynth Confetti Pop + MembraneSynth Impact +
 * Layered Fat-Sawtooth Brass Fanfare + High Sparkle Chimes + BGM Ducking.
 */
export function playWinnerFanfare(theme: EventTheme): void {
  audioEngine.duckBgm(2600, 0.15);

  if (audioEngine.playSampleSfx(theme, 'reveal', 1.0)) {
    return;
  }

  const inst = audioEngine.getSfxInstruments();
  if (!inst) return;
  const now = audioEngine.safeNow();

  if (theme === 'minimal') {
    // Lush warm major-9th grand resolve
    inst.polyLush.triggerAttackRelease(
      ['C4', 'E4', 'G4', 'B4', 'D5'],
      '1n',
      now,
      0.52
    );
    inst.polyLush.triggerAttackRelease(['G5', 'C6'], '2n', now + 0.18, 0.35);
    return;
  }

  // 1) Confetti cannon Pop + Kick punch
  inst.kick.triggerAttackRelease('C2', '8n', now, 0.95);
  inst.noiseFilter.frequency.setValueAtTime(1900, now);
  inst.noiseFilter.frequency.exponentialRampToValueAtTime(750, now + 0.18);
  inst.noisePop.triggerAttackRelease('8n', now, 0.85);

  // 2) Triumphant brassy fanfare arpeggio -> sustained finale
  const isNeon = theme === 'neon';
  const fanfareSteps = isNeon
    ? [
        { notes: ['A4'], t: 0.04, d: '16n' },
        { notes: ['D5'], t: 0.17, d: '16n' },
        { notes: ['F#5'], t: 0.3, d: '16n' },
        { notes: ['A5'], t: 0.44, d: '8n' },
        { notes: ['D4', 'A4', 'D5', 'F#5', 'A5', 'D6'], t: 0.62, d: '1n' },
      ]
    : [
        { notes: ['G4'], t: 0.04, d: '16n' },
        { notes: ['C5'], t: 0.17, d: '16n' },
        { notes: ['E5'], t: 0.3, d: '16n' },
        { notes: ['G5'], t: 0.44, d: '8n' },
        { notes: ['C4', 'G4', 'C5', 'E5', 'G5', 'C6'], t: 0.62, d: '1n' },
      ];

  fanfareSteps.forEach((step, idx) => {
    const isFinale = idx === fanfareSteps.length - 1;
    inst.fanfareBrass.triggerAttackRelease(
      step.notes,
      step.d,
      now + step.t,
      isFinale ? 0.8 : 0.65
    );
  });

  // Finale kick + second confetti pop
  const finaleAt = now + 0.62;
  inst.kick.triggerAttackRelease('C2', '8n', finaleAt, 0.85);
  inst.noiseFilter.frequency.setValueAtTime(2200, finaleAt);
  inst.noisePop.triggerAttackRelease('16n', finaleAt, 0.55);

  // 3) High-frequency glitter sparkle chimes
  const sparkles = isNeon
    ? ['A6', 'D7', 'F#7']
    : ['G6', 'C7', 'E7'];
  sparkles.forEach((note, i) => {
    inst.polyLush.triggerAttackRelease(
      note,
      '8n',
      finaleAt + 0.08 + i * 0.1,
      0.26
    );
  });
}
