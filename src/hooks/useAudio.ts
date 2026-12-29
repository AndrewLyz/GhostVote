import { useCallback, useEffect, useState } from 'react';
import type { EventTheme, Phase } from '../domain/types';
import { audioEngine } from '../audio/audioEngine';
import { bgmPlayer } from '../audio/musicPresets';
import {
  playCountdownTick,
  playOptionTap,
  playTallyTick,
  playTransitionDrumroll,
  playVoteSuccess,
  playWinnerFanfare,
} from '../audio/soundPresets';
import {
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
}

export function useAudio({
  scope,
  theme,
  phase = 'voting',
  remoteSfxEnabled,
  remoteBgmEnabled,
}: UseAudioOptions) {
  const [prefs, setPrefs] = useState<StoredAudioPrefs>(() =>
    loadAudioPrefs(scope)
  );
  const [unlocked, setUnlocked] = useState<boolean>(() =>
    audioEngine.isUnlocked()
  );

  // Sync local override reset when host explicitly changes remote setting on projector
  const [lastRemoteSfx, setLastRemoteSfx] = useState<boolean | undefined>(
    remoteSfxEnabled
  );
  const [lastRemoteBgm, setLastRemoteBgm] = useState<boolean | undefined>(
    remoteBgmEnabled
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
    audioEngine.bindAutoUnlock();
    return audioEngine.subscribeUnlock((nextUnlocked) =>
      setUnlocked(nextUnlocked)
    );
  }, []);

  const effective = resolveEffectiveAudio(scope, prefs, {
    sfxEnabled: remoteSfxEnabled,
    bgmEnabled: remoteBgmEnabled,
  });

  // Drive projector BGM loop reactively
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
    await audioEngine.unlock();
  }, []);

  const toggleSfx = useCallback(async () => {
    const nextVal = !effective.sfxEnabled;
    if (nextVal) {
      await audioEngine.unlock();
    }
    setPrefs((prev) => {
      const next: StoredAudioPrefs = { ...prev, sfxOverride: nextVal };
      saveAudioPrefs(scope, next);
      return next;
    });
    if (nextVal) {
      playOptionTap(theme, true);
    }
  }, [effective.sfxEnabled, scope, theme]);

  const toggleBgm = useCallback(async () => {
    if (scope !== 'projector') return;
    const nextVal = !effective.bgmEnabled;
    if (nextVal) {
      await audioEngine.unlock();
    }
    setPrefs((prev) => {
      const next: StoredAudioPrefs = { ...prev, bgmOverride: nextVal };
      saveAudioPrefs(scope, next);
      return next;
    });
  }, [effective.bgmEnabled, scope]);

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
    needsUnlockPrompt:
      scope === 'projector' &&
      !unlocked &&
      (effective.sfxEnabled || effective.bgmEnabled),
    unlockAudio,
    toggleSfx,
    toggleBgm,
    sfx,
  };
}
