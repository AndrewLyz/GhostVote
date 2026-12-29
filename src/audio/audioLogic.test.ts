import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BGM_VOLUME,
  DEFAULT_SFX_VOLUME,
  resolveEffectiveAudio,
} from './audioPrefs';
import {
  buildAudioUrl,
  getBgmCandidatePath,
  getSfxCandidatePaths,
} from './audioManifest';
import { getBgmSpec } from './musicPresets';
import { getNextPentatonicPitch } from './soundPresets';

const EMPTY_PREFS = {
  sfxOverride: null,
  bgmOverride: null,
  sfxVolumeOverride: null,
  bgmVolumeOverride: null,
};

describe('resolveEffectiveAudio', () => {
  it('defaults voter scope to muted SFX and always-off BGM', () => {
    expect(resolveEffectiveAudio('voter', EMPTY_PREFS)).toEqual({
      sfxEnabled: false,
      bgmEnabled: false,
      sfxVolume: DEFAULT_SFX_VOLUME,
      bgmVolume: 0,
    });

    expect(
      resolveEffectiveAudio('voter', {
        ...EMPTY_PREFS,
        sfxOverride: true,
        bgmOverride: true,
      })
    ).toEqual({
      sfxEnabled: true,
      bgmEnabled: false,
      sfxVolume: DEFAULT_SFX_VOLUME,
      bgmVolume: 0,
    });
  });

  it('uses remote host flags and volume on projector when no local override is set', () => {
    expect(
      resolveEffectiveAudio('projector', EMPTY_PREFS, {
        sfxEnabled: true,
        bgmEnabled: true,
        sfxVolume: 90,
        bgmVolume: 35,
      })
    ).toEqual({
      sfxEnabled: true,
      bgmEnabled: true,
      sfxVolume: 90,
      bgmVolume: 35,
    });
  });

  it('treats 0% volume as muted and lets local overrides take precedence', () => {
    expect(
      resolveEffectiveAudio(
        'projector',
        {
          sfxOverride: true,
          bgmOverride: true,
          sfxVolumeOverride: 0,
          bgmVolumeOverride: 45,
        },
        { sfxEnabled: true, bgmEnabled: false, sfxVolume: 80, bgmVolume: 60 }
      )
    ).toEqual({
      sfxEnabled: false,
      bgmEnabled: true,
      sfxVolume: 0,
      bgmVolume: 45,
    });

    expect(resolveEffectiveAudio('projector', EMPTY_PREFS)).toEqual({
      sfxEnabled: true,
      bgmEnabled: true,
      sfxVolume: DEFAULT_SFX_VOLUME,
      bgmVolume: DEFAULT_BGM_VOLUME,
    });
  });
});

describe('audioManifest subpath & fallback resolution', () => {
  it('combines GitHub Pages BASE_URL cleanly without double slashes', () => {
    expect(buildAudioUrl('audio/party/bgm.mp3', '/GhostVote/')).toBe(
      '/GhostVote/audio/party/bgm.mp3'
    );
    expect(buildAudioUrl('/audio/common/reveal.mp3', '/GhostVote')).toBe(
      '/GhostVote/audio/common/reveal.mp3'
    );
  });

  it('resolves theme-specific SFX first, then common fallback', () => {
    expect(getSfxCandidatePaths('party', 'reveal', '/GhostVote/')).toEqual([
      '/GhostVote/audio/party/reveal.mp3',
      '/GhostVote/audio/common/reveal.mp3',
    ]);
    expect(getBgmCandidatePath('neon', '/GhostVote/')).toBe(
      '/GhostVote/audio/neon/bgm.mp3'
    );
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
