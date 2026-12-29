export type AudioScope = 'voter' | 'projector';

export const DEFAULT_SFX_VOLUME = 80;
export const DEFAULT_BGM_VOLUME = 60;

export interface StoredAudioPrefs {
  sfxOverride: boolean | null;
  bgmOverride: boolean | null;
  sfxVolumeOverride: number | null;
  bgmVolumeOverride: number | null;
}

const KEY_PREFIX = 'ghostvote.audio.';

export function clampVolume(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, Math.round(val)));
}

export function loadAudioPrefs(scope: AudioScope): StoredAudioPrefs {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {
      sfxOverride: null,
      bgmOverride: null,
      sfxVolumeOverride: null,
      bgmVolumeOverride: null,
    };
  }
  try {
    const raw = window.localStorage.getItem(`${KEY_PREFIX}${scope}`);
    if (!raw) {
      return {
        sfxOverride: null,
        bgmOverride: null,
        sfxVolumeOverride: null,
        bgmVolumeOverride: null,
      };
    }
    const parsed = JSON.parse(raw) as Partial<StoredAudioPrefs>;
    return {
      sfxOverride:
        typeof parsed.sfxOverride === 'boolean' ? parsed.sfxOverride : null,
      bgmOverride:
        typeof parsed.bgmOverride === 'boolean' ? parsed.bgmOverride : null,
      sfxVolumeOverride:
        typeof parsed.sfxVolumeOverride === 'number'
          ? clampVolume(parsed.sfxVolumeOverride)
          : null,
      bgmVolumeOverride:
        typeof parsed.bgmVolumeOverride === 'number'
          ? clampVolume(parsed.bgmVolumeOverride)
          : null,
    };
  } catch {
    return {
      sfxOverride: null,
      bgmOverride: null,
      sfxVolumeOverride: null,
      bgmVolumeOverride: null,
    };
  }
}

export function saveAudioPrefs(
  scope: AudioScope,
  prefs: StoredAudioPrefs
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(`${KEY_PREFIX}${scope}`, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export interface EffectiveAudioState {
  sfxEnabled: boolean;
  bgmEnabled: boolean;
  sfxVolume: number;
  bgmVolume: number;
}

/**
 * Resolves effective SFX/BGM enabled flags and 0–100 volume levels:
 * - 'voter': muted by default unless user turned SFX on; BGM always off.
 * - 'projector': respects local override if set; otherwise follows host remote setting.
 */
export function resolveEffectiveAudio(
  scope: AudioScope,
  prefs: StoredAudioPrefs,
  remote?: {
    sfxEnabled?: boolean;
    bgmEnabled?: boolean;
    sfxVolume?: number;
    bgmVolume?: number;
  }
): EffectiveAudioState {
  if (scope === 'voter') {
    const sfxVolume = prefs.sfxVolumeOverride ?? DEFAULT_SFX_VOLUME;
    const sfxEnabled = (prefs.sfxOverride ?? false) && sfxVolume > 0;
    return {
      sfxEnabled,
      bgmEnabled: false,
      sfxVolume,
      bgmVolume: 0,
    };
  }

  const sfxVolume = clampVolume(
    prefs.sfxVolumeOverride ?? remote?.sfxVolume ?? DEFAULT_SFX_VOLUME
  );
  const bgmVolume = clampVolume(
    prefs.bgmVolumeOverride ?? remote?.bgmVolume ?? DEFAULT_BGM_VOLUME
  );

  const sfxEnabled =
    (prefs.sfxOverride ?? remote?.sfxEnabled ?? true) && sfxVolume > 0;
  const bgmEnabled =
    (prefs.bgmOverride ?? remote?.bgmEnabled ?? true) && bgmVolume > 0;

  return {
    sfxEnabled,
    bgmEnabled,
    sfxVolume,
    bgmVolume,
  };
}
