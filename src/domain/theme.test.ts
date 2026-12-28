import { describe, expect, it } from 'vitest';
import { resolveCategoryTone } from './theme';

describe('resolveCategoryTone', () => {
  it('infers amber for MVP/best labels, coral for worst labels, and sage otherwise', () => {
    expect(resolveCategoryTone('🏆 最佳 MVP')).toBe('amber');
    expect(resolveCategoryTone('💣 最雷戰犯')).toBe('coral');
    expect(resolveCategoryTone('✨ 最具創意')).toBe('sage');
  });

  it('respects explicit non-auto tone override', () => {
    expect(resolveCategoryTone('✨ 年度黑馬', 'amber')).toBe('amber');
    expect(resolveCategoryTone('🏆 最佳 MVP', 'coral')).toBe('coral');
    expect(resolveCategoryTone('🏆 最佳 MVP', 'auto')).toBe('amber');
  });
});
