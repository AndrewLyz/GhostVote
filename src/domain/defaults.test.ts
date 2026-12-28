import { describe, expect, it } from 'vitest';
import { duplicateRound, syncRoundToOthers } from './defaults';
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

describe('syncRoundToOthers', () => {
  const r1: RoundConfig = {
    id: 'r1',
    title: '第一輪',
    allowSameOptionAcrossCategories: true,
    options: [
      { id: 'o1', name: '敏敏' },
      { id: 'o2', name: '彥竹' },
    ],
    categories: [
      { id: 'c1', label: '最佳 MVP', maxVotes: 2, allowDuplicateOption: false, tone: 'amber' },
    ],
  };

  const r2: RoundConfig = {
    id: 'r2',
    title: '第二輪',
    allowSameOptionAcrossCategories: false,
    options: [{ id: 'o-old', name: '舊選項' }],
    categories: [
      { id: 'c-old', label: '舊子題', maxVotes: 1, allowDuplicateOption: false },
    ],
  };

  const r3: RoundConfig = {
    id: 'r3',
    title: '第三輪（已鎖定）',
    allowSameOptionAcrossCategories: false,
    options: [{ id: 'o-lock', name: '鎖定選項' }],
    categories: [
      { id: 'c-lock', label: '鎖定子題', maxVotes: 1, allowDuplicateOption: false },
    ],
  };

  it('syncs options only to unlocked rounds while keeping target titles and categories', () => {
    const result = syncRoundToOthers(
      [r1, r2, r3],
      0,
      'options-only',
      new Set(['r3'])
    );

    expect(result.updatedCount).toBe(1);
    expect(result.skippedCount).toBe(1);
    expect(result.rounds[1].title).toBe('第二輪');
    expect(result.rounds[1].options.map((o) => o.name)).toEqual(['敏敏', '彥竹']);
    expect(result.rounds[1].categories[0].label).toBe('舊子題');
    expect(result.rounds[2].options[0].name).toBe('鎖定選項');
  });

  it('syncs both options and categories/rules while preserving target titles', () => {
    const result = syncRoundToOthers(
      [r1, r2, r3],
      0,
      'options-and-categories',
      new Set(['r3'])
    );

    expect(result.updatedCount).toBe(1);
    expect(result.skippedCount).toBe(1);
    expect(result.rounds[1].title).toBe('第二輪');
    expect(result.rounds[1].allowSameOptionAcrossCategories).toBe(true);
    expect(result.rounds[1].options.map((o) => o.name)).toEqual(['敏敏', '彥竹']);
    expect(result.rounds[1].categories[0]).toMatchObject({
      label: '最佳 MVP',
      maxVotes: 2,
      tone: 'amber',
    });
    expect(result.rounds[2].categories[0].label).toBe('鎖定子題');
  });
});
