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
 * Playful bouncy bubble "boing" (party), cyber blip (neon), or warm kalimba (minimal)
 * — all leveled to comfortable, consistent loudness.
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
    // Cute cartoon bubble "po-ing!" upward pitch glide
    inst.tapSynth.oscillator.type = 'sine';
    inst.tapSynth.frequency.setValueAtTime(
      selected ? freq * 0.62 : freq * 1.05,
      now
    );
    inst.tapSynth.frequency.exponentialRampToValueAtTime(
      selected ? freq * 1.25 : freq * 0.72,
      now + 0.08
    );
    inst.tapSynth.triggerAttackRelease(
      selected ? freq * 0.62 : freq * 1.05,
      '16n',
      now,
      0.58
    );
    return;
  }

  if (theme === 'neon') {
    inst.tapSynth.oscillator.type = 'triangle';
    inst.tapSynth.triggerAttackRelease(freq, '32n', now, 0.55);
    inst.tapPluck.dampening = 3800;
    inst.tapPluck.triggerAttack(freq * 1.5, now + 0.01);
    return;
  }

  // Minimal: gentle wooden marimba pluck
  inst.tapPluck.dampening = 2500;
  inst.tapPluck.triggerAttack(freq, now);
}

/**
 * 2. Mobile Vote Submitted (`submit`):
 * Arcade "Coin Ba-Ding! + Mini Victory Pop" — joyful, crisp, and evenly leveled.
 */
export function playVoteSuccess(theme: EventTheme): void {
  if (audioEngine.playSampleSfx(theme, 'submit', 1.0)) {
    return;
  }

  const inst = audioEngine.getSfxInstruments();
  if (!inst) return;
  const now = audioEngine.safeNow();

  if (theme === 'party') {
    // Classic arcade coin "B5 -> E6" + cheerful major chord pop
    inst.polyLush.triggerAttackRelease('B5', '32n', now, 0.58);
    inst.polyLush.triggerAttackRelease('E6', '8n', now + 0.075, 0.65);
    inst.polyLush.triggerAttackRelease(
      ['E5', 'G#5', 'B5'],
      '4n',
      now + 0.14,
      0.48
    );
    return;
  }

  const arp =
    theme === 'neon'
      ? ['D5', 'F#5', 'A5', 'D6']
      : ['C5', 'E5', 'G5', 'C6'];
  const spacing = 0.07;

  arp.forEach((note, idx) => {
    inst.polyLush.triggerAttackRelease(
      note,
      idx === arp.length - 1 ? '4n' : '16n',
      now + idx * spacing,
      0.55
    );
  });
}

/**
 * 3. Projector Countdown (`tick`):
 * Game-show "Bum! Bum! Bum! Ding!" — consistent level, fun energy, upward Riser on 1.
 */
export function playCountdownTick(
  theme: EventTheme,
  step: 3 | 2 | 1 | 0
): void {
  audioEngine.duckBgm(step === 0 ? 2200 : 1000, 0.24);

  const rate = step === 0 ? 1.25 : 0.94 + (3 - step) * 0.07;
  if (audioEngine.playSampleSfx(theme, 'tick', rate)) {
    return;
  }

  const inst = audioEngine.getSfxInstruments();
  if (!inst) return;
  const now = audioEngine.safeNow();

  if (step === 0) {
    inst.kick.triggerAttackRelease('C2', '8n', now, 0.65);
    inst.polyLush.triggerAttackRelease(['C5', 'E5', 'G5', 'C6'], '4n', now, 0.62);
    return;
  }

  const idx = 3 - step; // 0, 1, 2
  const kickNote = ['C2', 'D2', 'E2'][idx];
  inst.kick.triggerAttackRelease(kickNote, '8n', now, 0.56);

  const tickNotes = ['G4', 'A4', 'B4'];
  inst.polyLush.triggerAttackRelease(
    tickNotes[idx],
    '16n',
    now,
    theme === 'minimal' ? 0.45 : 0.58
  );

  if (step === 1) {
    const riseAt = now + 0.14;
    inst.riserFilter.frequency.setValueAtTime(480, riseAt);
    inst.riserFilter.frequency.exponentialRampToValueAtTime(3800, riseAt + 0.55);
    inst.riserSynth.triggerAttackRelease(0.55, riseAt, 0.52);
  }
}

/**
 * 4. Projector Live Tally Tick:
 * Slot-machine / wheel-of-fortune playful pentatonic bounce + suspense heartbeat near the end.
 */
export function playTallyTick(theme: EventTheme, progress01: number): void {
  const nowMs = performance.now();
  if (nowMs - lastTallyTickAt < 60) return;
  lastTallyTickAt = nowMs;

  const clamped = Math.max(0, Math.min(1, progress01));
  if (audioEngine.playSampleSfx(theme, 'tick', 0.92 + clamped * 0.32)) {
    return;
  }

  const inst = audioEngine.getSfxInstruments();
  if (!inst) return;
  const noteIdx = Math.min(
    TALLY_PENTATONIC_NOTES.length - 1,
    Math.floor(clamped * TALLY_PENTATONIC_NOTES.length)
  );
  const note = TALLY_PENTATONIC_NOTES[noteIdx];
  const now = audioEngine.safeNow();

  if (theme === 'party') {
    // Bouncy game-show marimba + playful pitch pop
    inst.polyLush.triggerAttackRelease(note, '32n', now, 0.44);
  } else {
    inst.tapPluck.dampening = theme === 'minimal' ? 2600 : 3800;
    inst.tapPluck.triggerAttack(note, now);
  }

  if (clamped >= 0.82) {
    inst.kick.triggerAttackRelease('C2', '16n', now, 0.48);
  }
}

/**
 * 4b. Bubble Clash Overtake (`overtake`):
 * Playful bouncy bump + rising sparkle swoosh when a contender steals the #1 C-spot!
 */
export function playOvertakeClash(theme: EventTheme): void {
  if (audioEngine.playSampleSfx(theme, 'tap', 1.25)) {
    return;
  }

  const inst = audioEngine.getSfxInstruments();
  if (!inst) return;
  const now = audioEngine.safeNow();

  // Elastic bump thud
  inst.kick.triggerAttackRelease('E2', '16n', now, 0.56);

  if (theme === 'minimal') {
    inst.polyLush.triggerAttackRelease(['G4', 'D5'], '16n', now, 0.42);
    return;
  }

  // Upward comedic/party "whoosh-ding!" overtake chime
  const notes = theme === 'neon' ? ['A4', 'D5', 'F#5'] : ['G4', 'C5', 'E5'];
  notes.forEach((n, i) => {
    inst.polyLush.triggerAttackRelease(n, '32n', now + i * 0.045, 0.54);
  });
}

/**
 * 5. Projector Transition / Reveal Start:
 * Snappy variety-show drumroll + upbeat brass stab (smoothly leveled).
 */
export function playTransitionDrumroll(theme: EventTheme): void {
  audioEngine.duckBgm(1150, 0.25);

  if (audioEngine.playSampleSfx(theme, 'drumroll', 1.0)) {
    return;
  }

  const inst = audioEngine.getSfxInstruments();
  if (!inst) return;
  const now = audioEngine.safeNow();

  if (theme === 'minimal') {
    inst.polyLush.triggerAttackRelease(['F4', 'A4', 'C5'], '8n', now, 0.4);
    inst.polyLush.triggerAttackRelease(['G4', 'B4', 'D5'], '4n', now + 0.18, 0.46);
    return;
  }

  let offset = 0;
  const hits = 8;
  for (let i = 0; i < hits; i += 1) {
    const gap = Math.max(0.042, 0.072 - i * 0.003);
    const hitTime = now + offset;
    inst.noiseFilter.frequency.setValueAtTime(1200 + i * 110, hitTime);
    inst.noisePop.triggerAttackRelease('32n', hitTime, 0.25 + (i / hits) * 0.3);
    offset += gap;
  }

  const resolveAt = now + offset;
  inst.kick.triggerAttackRelease('C2', '8n', resolveAt, 0.58);
  inst.fanfareBrass.triggerAttackRelease(['G4', 'C5', 'E5'], '8n', resolveAt, 0.55);
}

/**
 * 6. Projector Winner Reveal (`reveal`):
 * Classic variety-show grand prize "Da-da-da-DAAA! Ta-Da!!" fanfare
 * with playful grace notes, party pop, and celebratory glitter — smooth, never ear-piercing!
 */
export function playWinnerFanfare(theme: EventTheme): void {
  audioEngine.duckBgm(2600, 0.18);

  if (audioEngine.playSampleSfx(theme, 'reveal', 1.0)) {
    return;
  }

  const inst = audioEngine.getSfxInstruments();
  if (!inst) return;
  const now = audioEngine.safeNow();

  if (theme === 'minimal') {
    inst.polyLush.triggerAttackRelease(
      ['C4', 'E4', 'G4', 'B4', 'D5'],
      '1n',
      now,
      0.5
    );
    inst.polyLush.triggerAttackRelease(['G5', 'C6'], '2n', now + 0.18, 0.38);
    return;
  }

  // 1) Party popper snap (leveled & punchy, not startling)
  inst.kick.triggerAttackRelease('C2', '8n', now, 0.62);
  inst.noiseFilter.frequency.setValueAtTime(1750, now);
  inst.noiseFilter.frequency.exponentialRampToValueAtTime(780, now + 0.15);
  inst.noisePop.triggerAttackRelease('8n', now, 0.52);

  // 2) Iconic joyful variety-show fanfare: "C5 - E5 - G5 - G5! -> A5 - G5 - C6!!"
  const isNeon = theme === 'neon';
  const fanfareSteps = isNeon
    ? [
        { notes: ['D5', 'F#5'], t: 0.03, d: '16n' },
        { notes: ['F#5', 'A5'], t: 0.14, d: '16n' },
        { notes: ['A5', 'D6'], t: 0.25, d: '8n' },
        { notes: ['B5'], t: 0.42, d: '16n' },
        { notes: ['D4', 'A4', 'D5', 'F#5', 'A5', 'D6'], t: 0.56, d: '1n' },
      ]
    : [
        { notes: ['C5', 'E5'], t: 0.03, d: '16n' },
        { notes: ['E5', 'G5'], t: 0.14, d: '16n' },
        { notes: ['G5', 'C6'], t: 0.25, d: '8n' },
        { notes: ['A5'], t: 0.42, d: '16n' },
        { notes: ['C4', 'G4', 'C5', 'E5', 'G5', 'C6'], t: 0.56, d: '1n' },
      ];

  fanfareSteps.forEach((step, idx) => {
    const isFinale = idx === fanfareSteps.length - 1;
    inst.fanfareBrass.triggerAttackRelease(
      step.notes,
      step.d,
      now + step.t,
      isFinale ? 0.62 : 0.52
    );
  });

  // 3) Playful celebratory sparkle cascade (like falling confetti!)
  const finaleAt = now + 0.56;
  inst.kick.triggerAttackRelease('C2', '8n', finaleAt, 0.6);
  const sparkles = isNeon
    ? ['A5', 'D6', 'F#6', 'A6', 'D7']
    : ['G5', 'C6', 'E6', 'G6', 'C7'];
  sparkles.forEach((note, i) => {
    inst.polyLush.triggerAttackRelease(
      note,
      '16n',
      finaleAt + 0.08 + i * 0.085,
      0.32
    );
  });
}
