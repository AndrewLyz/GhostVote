import { describe, expect, it } from 'vitest';
import {
  EVENT_THEMES,
  getEventThemeMeta,
  getToneTokens,
  resolveCategoryTone,
  resolveEventTheme,
} from './theme';

describe('resolveCategoryTone', () => {
  it('auto-detects amber for MVP/best labels and coral for worst labels', () => {
    expect(resolveCategoryTone('🏆 最佳 MVP')).toBe('amber');
    expect(resolveCategoryTone('💣 最雷戰犯')).toBe('coral');
    expect(resolveCategoryTone('✨ 最具創意獎')).toBe('sage');
  });

  it('respects explicit tone overrides', () => {
    expect(resolveCategoryTone('🏆 最佳 MVP', 'coral')).toBe('coral');
    expect(resolveCategoryTone('一般獎項', 'amber')).toBe('amber');
    expect(getToneTokens('💣 最雷戰犯').tone).toBe('coral');
  });
});

describe('event theme resolution', () => {
  it('resolves valid event themes and falls back to minimal for unknown values', () => {
    expect(resolveEventTheme('minimal')).toBe('minimal');
    expect(resolveEventTheme('party')).toBe('party');
    expect(resolveEventTheme('neon')).toBe('neon');
    expect(resolveEventTheme(undefined)).toBe('minimal');
    expect(resolveEventTheme('unknown')).toBe('minimal');
  });

  it('exposes metadata for all built-in themes with confetti enabled for party and neon', () => {
    expect(EVENT_THEMES.map((t) => t.id)).toEqual(['minimal', 'party', 'neon']);
    expect(getEventThemeMeta('minimal').confettiEnabled).toBe(false);
    expect(getEventThemeMeta('party').confettiEnabled).toBe(true);
    expect(getEventThemeMeta('neon').confettiEnabled).toBe(true);
  });
});
