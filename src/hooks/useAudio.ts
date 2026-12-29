import { useCallback, useEffect, useState } from 'react';
import type { EventTheme, Phase } from '../domain/types';
import { audioEngine } from '../audio/audioEngine';
import { bgmPlayer } from '../audio/musicPresets';
import {
  playCountdownTick,
  playOptionTap,
  playOvertakeClash,
  playTallyTick,
  playTransitionDrumroll,
  playVoteSuccess,
  playWinnerFanfare,
} from '../audio/soundPresets';
import {
  clampVolume,
  DEFAULT_BGM_VOLUME,
  DEFAULT_SFX_VOLUME,
  loadAudioPrefs,
  resolveEffectiveAudio,
  saveAudioPrefs,
  type AudioScope,
  type StoredAudioPrefs,
} from '../audio/audioPrefs';

interface UseAudioOptions {
  scope: AudioScope;
  theme: EventTheme;
  phase?: Phase;
  remoteSfxEnabled?: boolean;
  remoteBgmEnabled?: boolean;
  remoteSfxVolume?: number;
  remoteBgmVolume?: number;
}

export function useAudio({
  scope,
  theme,
  phase = 'voting',
  remoteSfxEnabled,
  remoteBgmEnabled,
  remoteSfxVolume,
  remoteBgmVolume,
}: UseAudioOptions) {
  const [prefs, setPrefs] = useState<StoredAudioPrefs>(() =>
    loadAudioPrefs(scope)
  );
  const [unlocked, setUnlocked] = useState<boolean>(() =>
    audioEngine.isUnlocked()
  );

  // Sync local override reset when host explicitly changes remote settings on projector
  const [lastRemoteSfx, setLastRemoteSfx] = useState<boolean | undefined>(
    remoteSfxEnabled
  );
  const [lastRemoteBgm, setLastRemoteBgm] = useState<boolean | undefined>(
    remoteBgmEnabled
  );
  const [lastRemoteSfxVol, setLastRemoteSfxVol] = useState<number | undefined>(
    remoteSfxVolume
  );
  const [lastRemoteBgmVol, setLastRemoteBgmVol] = useState<number | undefined>(
    remoteBgmVolume
  );

  useEffect(() => {
    if (scope !== 'projector') return;
    if (remoteSfxEnabled !== lastRemoteSfx) {
      setLastRemoteSfx(remoteSfxEnabled);
      if (lastRemoteSfx !== undefined) {
        setPrefs((prev) => {
          const next = { ...prev, sfxOverride: null };
          saveAudioPrefs(scope, next);
          return next;
        });
      }
    }
  }, [scope, remoteSfxEnabled, lastRemoteSfx]);

  useEffect(() => {
    if (scope !== 'projector') return;
    if (remoteBgmEnabled !== lastRemoteBgm) {
      setLastRemoteBgm(remoteBgmEnabled);
      if (lastRemoteBgm !== undefined) {
        setPrefs((prev) => {
          const next = { ...prev, bgmOverride: null };
          saveAudioPrefs(scope, next);
          return next;
        });
      }
    }
  }, [scope, remoteBgmEnabled, lastRemoteBgm]);

  useEffect(() => {
    if (scope !== 'projector') return;
    if (remoteSfxVolume !== lastRemoteSfxVol) {
      setLastRemoteSfxVol(remoteSfxVolume);
      if (lastRemoteSfxVol !== undefined) {
        setPrefs((prev) => {
          const next = { ...prev, sfxVolumeOverride: null };
          saveAudioPrefs(scope, next);
          return next;
        });
      }
    }
  }, [scope, remoteSfxVolume, lastRemoteSfxVol]);

  useEffect(() => {
    if (scope !== 'projector') return;
    if (remoteBgmVolume !== lastRemoteBgmVol) {
      setLastRemoteBgmVol(remoteBgmVolume);
      if (lastRemoteBgmVol !== undefined) {
        setPrefs((prev) => {
          const next = { ...prev, bgmVolumeOverride: null };
          saveAudioPrefs(scope, next);
          return next;
        });
      }
    }
  }, [scope, remoteBgmVolume, lastRemoteBgmVol]);

  useEffect(() => {
    audioEngine.bindAutoUnlock();
    return audioEngine.subscribeUnlock((nextUnlocked) =>
      setUnlocked(nextUnlocked)
    );
  }, []);

  // Preload theme MP3 assets (if present in public/audio/) whenever unlocked or theme changes
  useEffect(() => {
    if (!unlocked) return;
    audioEngine.preloadThemeAudio(theme, scope === 'projector');
  }, [unlocked, theme, scope]);

  const effective = resolveEffectiveAudio(scope, prefs, {
    sfxEnabled: remoteSfxEnabled,
    bgmEnabled: remoteBgmEnabled,
    sfxVolume: remoteSfxVolume,
    bgmVolume: remoteBgmVolume,
  });

  // Apply live volume levels to Tone.js master buses
  useEffect(() => {
    if (!unlocked) return;
    audioEngine.setSfxVolume(effective.sfxEnabled ? effective.sfxVolume : 0);
  }, [unlocked, effective.sfxEnabled, effective.sfxVolume]);

  useEffect(() => {
    if (!unlocked || scope !== 'projector') return;
    audioEngine.setBgmUserVolume(
      effective.bgmEnabled ? effective.bgmVolume : 0
    );
  }, [unlocked, scope, effective.bgmEnabled, effective.bgmVolume]);

  // Drive projector BGM loop reactively (MP3 first, fallback to Tone.js synth)
  useEffect(() => {
    if (scope !== 'projector') return;

    if (effective.bgmEnabled && unlocked) {
      bgmPlayer.start(theme, phase);
      bgmPlayer.update(theme, phase);
    } else {
      bgmPlayer.stop();
    }
  }, [scope, effective.bgmEnabled, unlocked, theme, phase]);

  // Ensure BGM always stops when leaving projector page
  useEffect(() => {
    if (scope !== 'projector') return;
    return () => {
      bgmPlayer.stop();
    };
  }, [scope]);

  const unlockAudio = useCallback(async () => {
    const ok = await audioEngine.unlock();
    if (ok && effective.sfxEnabled) {
      playOptionTap(theme, true);
    }
  }, [effective.sfxEnabled, theme]);

  const toggleSfx = useCallback(async () => {
    const nextVal = !effective.sfxEnabled;
    if (nextVal) {
      await audioEngine.unlock();
    }
    setPrefs((prev) => {
      const next: StoredAudioPrefs = {
        ...prev,
        sfxOverride: nextVal,
        sfxVolumeOverride:
          nextVal && effective.sfxVolume === 0
            ? DEFAULT_SFX_VOLUME
            : prev.sfxVolumeOverride,
      };
      saveAudioPrefs(scope, next);
      return next;
    });
    if (nextVal) {
      audioEngine.setSfxVolume(
        effective.sfxVolume === 0 ? DEFAULT_SFX_VOLUME : effective.sfxVolume
      );
      playOptionTap(theme, true);
    }
  }, [effective.sfxEnabled, effective.sfxVolume, scope, theme]);

  const toggleBgm = useCallback(async () => {
    if (scope !== 'projector') return;
    const nextVal = !effective.bgmEnabled;
    if (nextVal) {
      await audioEngine.unlock();
    }
    setPrefs((prev) => {
      const next: StoredAudioPrefs = {
        ...prev,
        bgmOverride: nextVal,
        bgmVolumeOverride:
          nextVal && effective.bgmVolume === 0
            ? DEFAULT_BGM_VOLUME
            : prev.bgmVolumeOverride,
      };
      saveAudioPrefs(scope, next);
      return next;
    });
  }, [effective.bgmEnabled, effective.bgmVolume, scope]);

  const setSfxVolume = useCallback(
    (raw: number) => {
      const vol = clampVolume(raw);
      audioEngine.setSfxVolume(vol);
      setPrefs((prev) => {
        const next: StoredAudioPrefs = {
          ...prev,
          sfxVolumeOverride: vol,
          sfxOverride: vol > 0,
        };
        saveAudioPrefs(scope, next);
        return next;
      });
    },
    [scope]
  );

  const setBgmVolume = useCallback(
    (raw: number) => {
      if (scope !== 'projector') return;
      const vol = clampVolume(raw);
      audioEngine.setBgmUserVolume(vol);
      setPrefs((prev) => {
        const next: StoredAudioPrefs = {
          ...prev,
          bgmVolumeOverride: vol,
          bgmOverride: vol > 0,
        };
        saveAudioPrefs(scope, next);
        return next;
      });
    },
    [scope]
  );

  const previewSfx = useCallback(async () => {
    const ok = await audioEngine.unlock();
    if (ok && effective.sfxVolume > 0) {
      playOptionTap(theme, true);
    }
  }, [effective.sfxVolume, theme]);

  const sfx = {
    optionTap: (selected = true) => {
      if (!effective.sfxEnabled) return;
      audioEngine.unlock().then((ok) => {
        if (ok) playOptionTap(theme, selected);
      });
    },
    voteSuccess: () => {
      if (!effective.sfxEnabled) return;
      playVoteSuccess(theme);
    },
    countdownTick: (step: 3 | 2 | 1 | 0) => {
      if (!effective.sfxEnabled) return;
      playCountdownTick(theme, step);
    },
    tallyTick: (progress01: number) => {
      if (!effective.sfxEnabled) return;
      playTallyTick(theme, progress01);
    },
    overtakeClash: () => {
      if (!effective.sfxEnabled) return;
      playOvertakeClash(theme);
    },
    transitionDrumroll: () => {
      if (!effective.sfxEnabled) return;
      playTransitionDrumroll(theme);
    },
    winnerFanfare: () => {
      if (!effective.sfxEnabled) return;
      playWinnerFanfare(theme);
    },
  };

  return {
    unlocked,
    sfxEnabled: effective.sfxEnabled,
    bgmEnabled: effective.bgmEnabled,
    sfxVolume: effective.sfxVolume,
    bgmVolume: effective.bgmVolume,
    needsUnlockPrompt:
      scope === 'projector' &&
      !unlocked &&
      (effective.sfxEnabled || effective.bgmEnabled),
    unlockAudio,
    toggleSfx,
    toggleBgm,
    setSfxVolume,
    setBgmVolume,
    previewSfx,
    sfx,
  };
}
