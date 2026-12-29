export type AudioScope = 'voter' | 'projector';

export interface StoredAudioPrefs {
  sfxOverride: boolean | null;
  bgmOverride: boolean | null;
}

const KEY_PREFIX = 'ghostvote.audio.';

export function loadAudioPrefs(scope: AudioScope): StoredAudioPrefs {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { sfxOverride: null, bgmOverride: null };
  }
  try {
    const raw = window.localStorage.getItem(`${KEY_PREFIX}${scope}`);
    if (!raw) return { sfxOverride: null, bgmOverride: null };
    const parsed = JSON.parse(raw) as Partial<StoredAudioPrefs>;
    return {
      sfxOverride:
        typeof parsed.sfxOverride === 'boolean' ? parsed.sfxOverride : null,
      bgmOverride:
        typeof parsed.bgmOverride === 'boolean' ? parsed.bgmOverride : null,
    };
  } catch {
    return { sfxOverride: null, bgmOverride: null };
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

/**
 * Resolves effective SFX/BGM enabled flags:
 * - For 'voter': strictly muted by default (false) unless user explicitly turned SFX on; BGM always false.
 * - For 'projector': respects local override if user clicked toggle on this screen; otherwise follows
 *   host's remote Firestore setting (defaulting to true).
 */
export function resolveEffectiveAudio(
  scope: AudioScope,
  prefs: StoredAudioPrefs,
  remote?: { sfxEnabled?: boolean; bgmEnabled?: boolean }
): { sfxEnabled: boolean; bgmEnabled: boolean } {
  if (scope === 'voter') {
    return {
      sfxEnabled: prefs.sfxOverride ?? false,
      bgmEnabled: false,
    };
  }

  return {
    sfxEnabled: prefs.sfxOverride ?? remote?.sfxEnabled ?? true,
    bgmEnabled: prefs.bgmOverride ?? remote?.bgmEnabled ?? true,
  };
}
