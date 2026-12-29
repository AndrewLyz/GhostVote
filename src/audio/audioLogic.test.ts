import { describe, expect, it } from 'vitest';
import { resolveEffectiveAudio } from './audioPrefs';
import { getBgmSpec } from './musicPresets';
import { getNextPentatonicPitch } from './soundPresets';

describe('resolveEffectiveAudio', () => {
  it('defaults voter scope to muted SFX and always-off BGM', () => {
    expect(
      resolveEffectiveAudio('voter', { sfxOverride: null, bgmOverride: null })
    ).toEqual({
      sfxEnabled: false,
      bgmEnabled: false,
    });

    expect(
      resolveEffectiveAudio('voter', { sfxOverride: true, bgmOverride: true })
    ).toEqual({
      sfxEnabled: true,
      bgmEnabled: false,
    });
  });

  it('uses remote host flags on projector when no local override is set', () => {
    expect(
      resolveEffectiveAudio(
        'projector',
        { sfxOverride: null, bgmOverride: null },
        { sfxEnabled: true, bgmEnabled: false }
      )
    ).toEqual({
      sfxEnabled: true,
      bgmEnabled: false,
    });
  });

  it('lets local projector override take precedence over remote flags', () => {
    expect(
      resolveEffectiveAudio(
        'projector',
        { sfxOverride: false, bgmOverride: true },
        { sfxEnabled: true, bgmEnabled: false }
      )
    ).toEqual({
      sfxEnabled: false,
      bgmEnabled: true,
    });
  });
});

describe('getBgmSpec & pentatonic tap cycling', () => {
  it('assigns distinct BPM, 4-bar chord progressions, and softer closed-phase volume per theme', () => {
    const minimalVoting = getBgmSpec('minimal', 'voting');
    const partyVoting = getBgmSpec('party', 'voting');
    const partyClosed = getBgmSpec('party', 'closed');
    const neonRevealed = getBgmSpec('neon', 'revealed');

    expect(minimalVoting.bpm).toBe(82);
    expect(minimalVoting.progression).toContain('Fmaj7');
    expect(partyVoting.bpm).toBeGreaterThanOrEqual(120);
    expect(partyVoting.progression).toBe('C – G – Am – F');
    expect(partyClosed.baseVolume).toBeLessThan(partyVoting.baseVolume);
    expect(neonRevealed.bpm).toBeGreaterThanOrEqual(128);
    expect(neonRevealed.progression).toBe('Dm – Bb – F – C');
  });

  it('cycles through distinct pentatonic pitches on consecutive taps', () => {
    const seq = [0, 1, 2, 3, 4].map((i) => getNextPentatonicPitch(i));
    expect(new Set(seq).size).toBe(5);
    expect(getNextPentatonicPitch(5)).toBe(seq[0]);
  });
});
