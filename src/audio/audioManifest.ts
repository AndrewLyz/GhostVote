import type { EventTheme } from '../domain/types';

export type SfxFileKey = 'tap' | 'submit' | 'tick' | 'drumroll' | 'reveal';

export const SFX_FILE_MAP: Record<SfxFileKey, string> = {
  tap: 'tap.mp3',
  submit: 'submit.mp3',
  tick: 'tick.mp3',
  drumroll: 'drumroll.mp3',
  reveal: 'reveal.mp3',
};

export const BGM_FILE_NAME = 'bgm.mp3';

/**
 * Builds a GitHub Pages subpath-safe URL using Vite's `import.meta.env.BASE_URL`.
 */
export function buildAudioUrl(
  relativePath: string,
  baseUrl = import.meta.env.BASE_URL ?? '/'
): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const normalizedRel = relativePath.replace(/^\/+/, '');
  return `${normalizedBase}${normalizedRel}`;
}

/**
 * Two-tier lookup order for SFX mp3s:
 * 1. Theme-specific override: `audio/<theme>/<file>.mp3`
 * 2. Shared common fallback: `audio/common/<file>.mp3`
 * If neither exists, the audio engine falls back to Tone.js synthesis.
 */
export function getSfxCandidatePaths(
  theme: EventTheme,
  key: SfxFileKey,
  baseUrl?: string
): string[] {
  const file = SFX_FILE_MAP[key];
  return [
    buildAudioUrl(`audio/${theme}/${file}`, baseUrl),
    buildAudioUrl(`audio/common/${file}`, baseUrl),
  ];
}

/**
 * Theme-specific BGM path: `audio/<theme>/bgm.mp3`.
 * If missing, falls back to Tone.js 4-track synthesized BGM.
 */
export function getBgmCandidatePath(
  theme: EventTheme,
  baseUrl?: string
): string {
  return buildAudioUrl(`audio/${theme}/${BGM_FILE_NAME}`, baseUrl);
}
