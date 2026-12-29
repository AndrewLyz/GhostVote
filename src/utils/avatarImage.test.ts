import { describe, expect, it } from 'vitest';
import {
  estimateAvatarsSizeKB,
  getAvatarColor,
  getAvatarInitial,
  resolveAvatarUrl,
} from './avatarImage';

describe('avatarImage helpers', () => {
  it('extracts uppercase initial cleanly for CJK and ASCII names', () => {
    expect(getAvatarInitial('阿平')).toBe('阿');
    expect(getAvatarInitial('  eric  ')).toBe('E');
    expect(getAvatarInitial('')).toBe('?');
  });

  it('produces deterministic color swatches for the same name', () => {
    expect(getAvatarColor('敏敏')).toEqual(getAvatarColor('敏敏'));
    expect(getAvatarColor('Eric')).toEqual(getAvatarColor(' Eric '));
  });

  it('resolves avatar URLs safely and estimates total KB size', () => {
    const avatars = {
      阿平: 'data:image/webp;base64,' + 'A'.repeat(2048),
      敏敏: '',
    };
    expect(resolveAvatarUrl('阿平', avatars)).toBe(avatars['阿平']);
    expect(resolveAvatarUrl(' 敏敏 ', avatars)).toBeUndefined();
    expect(resolveAvatarUrl('不存在', avatars)).toBeUndefined();
    expect(estimateAvatarsSizeKB(avatars)).toBeGreaterThanOrEqual(2);
  });
});
