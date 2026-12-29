import type { EventSettings, RoundConfig } from './types';

export function createDefaultEventSettings(): EventSettings {
  return {
    eventTitle: 'GhostVote 現場票選活動',
    phase: 'voting',
    currentRoundIndex: 0,
    revealMode: 'step',
    revealScope: 'combined-category',
    revealStyle: 'tally',
    revealedStep: 0,
    rounds: [
      {
        id: 'round-1',
        title: '第一輪：團體賽票選',
        allowSameOptionAcrossCategories: false,
        options: [
          { id: 'opt-1', name: 'A 組 — 極簡建築師' },
          { id: 'opt-2', name: 'B 組 — 深夜除錯隊' },
          { id: 'opt-3', name: 'C 組 — 無限重構團' },
          { id: 'opt-4', name: 'D 組 — 臨陣磨槍組' },
        ],
        categories: [
          {
            id: 'best',
            label: '🏆 最佳 MVP',
            maxVotes: 1,
            allowDuplicateOption: false,
          },
          {
            id: 'worst',
            label: '💣 最雷戰犯',
            maxVotes: 1,
            allowDuplicateOption: false,
          },
        ],
      },
      {
        id: 'round-2',
        title: '第二輪：決賽加碼票選',
        allowSameOptionAcrossCategories: false,
        options: [
          { id: 'opt-1', name: 'A 組 — 極簡建築師' },
          { id: 'opt-2', name: 'B 組 — 深夜除錯隊' },
          { id: 'opt-3', name: 'C 組 — 無限重構團' },
          { id: 'opt-4', name: 'D 組 — 臨陣磨槍組' },
        ],
        categories: [
          {
            id: 'creative',
            label: '✨ 最具創意獎',
            maxVotes: 1,
            allowDuplicateOption: false,
          },
        ],
      },
    ],
  };
}

export function createId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${random}`;
}

export function duplicateRound(source: RoundConfig): RoundConfig {
  const baseTitle = source.title.trim() || '未命名輪次';
  return {
    id: createId('round'),
    title: `${baseTitle}（複製）`,
    allowSameOptionAcrossCategories: source.allowSameOptionAcrossCategories,
    options: source.options.map((opt) => ({
      id: createId('opt'),
      name: opt.name,
      ...(opt.owner ? { owner: opt.owner } : {}),
    })),
    categories: source.categories.map((cat) => ({
      id: createId('cat'),
      label: cat.label,
      maxVotes: cat.maxVotes,
      allowDuplicateOption: cat.allowDuplicateOption,
      ...(cat.tone ? { tone: cat.tone } : {}),
    })),
  };
}

export type RoundSyncMode = 'options-only' | 'options-and-categories';

export function syncRoundToOthers(
  rounds: RoundConfig[],
  sourceIndex: number,
  mode: RoundSyncMode,
  lockedRoundIds: Set<string>
): { rounds: RoundConfig[]; updatedCount: number; skippedCount: number } {
  const source = rounds[sourceIndex];
  if (!source) {
    return { rounds, updatedCount: 0, skippedCount: 0 };
  }

  let updatedCount = 0;
  let skippedCount = 0;

  const nextRounds = rounds.map((round, idx) => {
    if (idx === sourceIndex) return round;
    if (lockedRoundIds.has(round.id)) {
      skippedCount += 1;
      return round;
    }

    updatedCount += 1;
    const clonedOptions = source.options.map((opt) => ({
      id: createId('opt'),
      name: opt.name,
      ...(opt.owner ? { owner: opt.owner } : {}),
    }));

    if (mode === 'options-only') {
      return {
        ...round,
        options: clonedOptions,
      };
    }

    return {
      ...round,
      allowSameOptionAcrossCategories: source.allowSameOptionAcrossCategories,
      options: clonedOptions,
      categories: source.categories.map((cat) => ({
        id: createId('cat'),
        label: cat.label,
        maxVotes: cat.maxVotes,
        allowDuplicateOption: cat.allowDuplicateOption,
        ...(cat.tone ? { tone: cat.tone } : {}),
      })),
    };
  });

  return { rounds: nextRounds, updatedCount, skippedCount };
}
