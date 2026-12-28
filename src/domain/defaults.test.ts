import { describe, expect, it } from 'vitest';
import { duplicateRound } from './defaults';
import type { RoundConfig } from './types';

describe('duplicateRound', () => {
  it('clones options, categories, and rules with fresh IDs and appends copy suffix', () => {
    const source: RoundConfig = {
      id: 'round-1',
      title: '第一輪：團體賽',
      allowSameOptionAcrossCategories: true,
      options: [
        { id: 'opt-1', name: 'A 組' },
        { id: 'opt-2', name: 'B 組' },
      ],
      categories: [
        { id: 'cat-1', label: '最佳 MVP', maxVotes: 2, allowDuplicateOption: true },
        { id: 'cat-2', label: '最雷戰犯', maxVotes: 1, allowDuplicateOption: false },
      ],
    };

    const copy = duplicateRound(source);

    expect(copy.id).not.toBe(source.id);
    expect(copy.title).toBe('第一輪：團體賽（複製）');
    expect(copy.allowSameOptionAcrossCategories).toBe(true);
    expect(copy.options.map((o) => o.name)).toEqual(['A 組', 'B 組']);
    expect(copy.options[0].id).not.toBe(source.options[0].id);
    expect(copy.categories.map((c) => ({
      label: c.label,
      maxVotes: c.maxVotes,
      allowDuplicateOption: c.allowDuplicateOption,
    }))).toEqual([
      { label: '最佳 MVP', maxVotes: 2, allowDuplicateOption: true },
      { label: '最雷戰犯', maxVotes: 1, allowDuplicateOption: false },
    ]);
    expect(copy.categories[0].id).not.toBe(source.categories[0].id);

    // Mutating the copy does not mutate the source
    copy.options[0].name = '改名';
    expect(source.options[0].name).toBe('A 組');
  });
});
