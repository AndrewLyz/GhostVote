import { describe, expect, it } from 'vitest';
import {
  buildRevealGroups,
  buildTallyTimeline,
  flattenRevealSteps,
  getVisibleRevealGroups,
  getVisibleRevealSteps,
  isStepRevealed,
  rankOptions,
} from './reveal';
import type { EventSettings, RoundAggregate, RoundConfig } from './types';

const round1: RoundConfig = {
  id: 'round-1',
  title: '第一輪',
  allowSameOptionAcrossCategories: false,
  options: [
    { id: 'optA', name: 'A 組' },
    { id: 'optB', name: 'B 組' },
    { id: 'optC', name: 'C 組' },
  ],
  categories: [
    { id: 'best', label: '最佳 MVP', maxVotes: 1, allowDuplicateOption: false },
    { id: 'worst', label: '最雷戰犯', maxVotes: 1, allowDuplicateOption: false },
  ],
};

const round2: RoundConfig = {
  id: 'round-2',
  title: '第二輪',
  allowSameOptionAcrossCategories: false,
  options: [
    { id: 'optA', name: 'A 組' },
    { id: 'optB', name: 'B 組' },
  ],
  categories: [
    { id: 'creative', label: '最具創意', maxVotes: 1, allowDuplicateOption: false },
  ],
};

function makeSettings(overrides: Partial<EventSettings> = {}): EventSettings {
  return {
    eventTitle: '測試活動',
    phase: 'revealed',
    currentRoundIndex: 1,
    revealMode: 'step',
    revealScope: 'category',
    revealStyle: 'countdown',
    revealedStep: 0,
    rounds: [round1, round2],
    ...overrides,
  };
}

describe('flattenRevealSteps', () => {
  it('flattens all rounds and categories linearly in order', () => {
    const steps = flattenRevealSteps([round1, round2]);
    expect(steps.map((s) => `${s.stepIndex}:${s.roundId}:${s.categoryId}`)).toEqual([
      '1:round-1:best',
      '2:round-1:worst',
      '3:round-2:creative',
    ]);
  });
});

describe('isStepRevealed & getVisibleRevealSteps', () => {
  it('reveals nothing when phase is not revealed', () => {
    const settings = makeSettings({ phase: 'voting', revealMode: 'all', revealedStep: 3 });
    expect(isStepRevealed(settings, 1)).toBe(false);
    expect(getVisibleRevealSteps(settings)).toEqual([]);
  });

  it('reveals nothing at revealedStep=0 in step mode', () => {
    const settings = makeSettings({ phase: 'revealed', revealMode: 'step', revealedStep: 0 });
    expect(isStepRevealed(settings, 1)).toBe(false);
    expect(getVisibleRevealSteps(settings)).toEqual([]);
  });

  it('reveals steps up to revealedStep in step mode', () => {
    const settings = makeSettings({ phase: 'revealed', revealMode: 'step', revealedStep: 2 });
    expect(isStepRevealed(settings, 1)).toBe(true);
    expect(isStepRevealed(settings, 2)).toBe(true);
    expect(isStepRevealed(settings, 3)).toBe(false);
    expect(getVisibleRevealSteps(settings).map((s) => s.categoryId)).toEqual([
      'best',
      'worst',
    ]);
  });

  it('reveals all steps in all mode', () => {
    const settings = makeSettings({
      phase: 'revealed',
      revealMode: 'all',
      revealScope: 'all',
      revealedStep: 0,
    });
    expect(getVisibleRevealSteps(settings)).toHaveLength(3);
  });

  it('groups by round when revealScope is round and reveals one full round per step', () => {
    const groups = buildRevealGroups([round1, round2], 'round');
    expect(groups).toHaveLength(2);
    expect(groups[0].steps.map((s) => s.categoryId)).toEqual(['best', 'worst']);
    expect(groups[1].steps.map((s) => s.categoryId)).toEqual(['creative']);

    const step1Settings = makeSettings({
      phase: 'revealed',
      revealScope: 'round',
      revealedStep: 1,
    });
    expect(getVisibleRevealGroups(step1Settings)).toHaveLength(1);
    expect(getVisibleRevealSteps(step1Settings).map((s) => s.categoryId)).toEqual([
      'best',
      'worst',
    ]);
  });
});

describe('buildTallyTimeline', () => {
  it('builds a deterministic ticket-by-ticket tally ending at exact final counts with slower final 3 ticks', () => {
    const counts = { optA: 6, optB: 4, optC: 2 };
    const timeline = buildTallyTimeline(counts, 'seed-r1-best');

    // Frame 0 is 0 votes; 12 total votes => 13 frames
    expect(timeline).toHaveLength(13);
    expect(timeline[0].openedVotes).toBe(0);
    expect(timeline[0].counts).toEqual({});

    const last = timeline[timeline.length - 1];
    expect(last.openedVotes).toBe(12);
    expect(last.totalVotes).toBe(12);
    expect(last.counts).toEqual(counts);

    // Total duration stays within the 5s - 8.5s dramatic sweet spot
    expect(last.atMs).toBeGreaterThanOrEqual(5000);
    expect(last.atMs).toBeLessThanOrEqual(8500);
    expect(last.lastOptionId).toBe('optA');

    // Final 4 ticks are noticeably slower than earlier ticks
    const earlyGap = timeline[2].atMs - timeline[1].atMs;
    const finalGap = last.atMs - timeline[timeline.length - 2].atMs;
    expect(finalGap).toBeGreaterThan(earlyGap);

    // Act 1 dark-horse suspense: winner (optA) does NOT dominate immediately at tick 3
    const earlyFrame = timeline[3];
    expect(earlyFrame.counts.optA ?? 0).toBeLessThanOrEqual(1);
  });

  it('handles zero votes gracefully with a single terminal frame', () => {
    const timeline = buildTallyTimeline({}, 'seed-empty');
    expect(timeline).toEqual([
      { atMs: 0, openedVotes: 0, totalVotes: 0, counts: {} },
    ]);
  });

  it('supports pure random election-style mode with uniform pacing and exact final counts', () => {
    const counts = { optA: 8, optB: 6, optC: 4 };
    const timeline = buildTallyTimeline(counts, 'election-seed-1', 'random');
    expect(timeline).toHaveLength(19);
    const last = timeline[timeline.length - 1];
    expect(last.counts).toEqual(counts);
    expect(last.openedVotes).toBe(18);
    expect(last.atMs).toBeGreaterThanOrEqual(4500);
    expect(last.atMs).toBeLessThanOrEqual(7600);

    // Uniform pacing: early gap and final gap are approximately equal
    const earlyGap = timeline[2].atMs - timeline[1].atMs;
    const finalGap = last.atMs - timeline[timeline.length - 2].atMs;
    expect(Math.abs(finalGap - earlyGap)).toBeLessThanOrEqual(2);
  });
});

describe('combined across-rounds reveal & fixed-order ranking', () => {
  it('merges same category labels and option names across rounds even when option IDs differ', () => {
    const duplicatedRound2: RoundConfig = {
      id: 'round-2',
      title: '第二輪',
      allowSameOptionAcrossCategories: false,
      options: [
        { id: 'optA-copy', name: 'A 組' },
        { id: 'optB-copy', name: 'B 組' },
        { id: 'optC-copy', name: 'C 組' },
      ],
      categories: [
        { id: 'best-copy', label: '最佳 MVP', maxVotes: 1, allowDuplicateOption: false },
        { id: 'worst-copy', label: '最雷戰犯', maxVotes: 1, allowDuplicateOption: false },
      ],
    };

    const aggregates: Record<string, RoundAggregate> = {
      'round-1': {
        roundId: 'round-1',
        voterCount: 5,
        categories: {
          best: { optA: 3, optB: 2, optC: 0 },
          worst: { optA: 0, optB: 1, optC: 4 },
        },
      },
      'round-2': {
        roundId: 'round-2',
        voterCount: 4,
        categories: {
          'best-copy': { 'optA-copy': 1, 'optB-copy': 3, 'optC-copy': 0 },
          'worst-copy': { 'optA-copy': 1, 'optB-copy': 0, 'optC-copy': 3 },
        },
      },
    };

    const groups = buildRevealGroups(
      [round1, duplicatedRound2],
      'combined-category',
      aggregates
    );

    expect(groups).toHaveLength(2);
    expect(groups[0].title).toBe('最佳 MVP');
    const bestStep = groups[0].steps[0];
    expect(bestStep.isCombined).toBe(true);
    expect(bestStep.combinedVoterCount).toBe(9);
    expect(bestStep.combinedCounts).toEqual({
      'A 組': 4,
      'B 組': 5,
      'C 組': 0,
    });

    const worstStep = groups[1].steps[0];
    expect(worstStep.combinedCounts).toEqual({
      'A 組': 1,
      'B 組': 1,
      'C 組': 7,
    });
  });

  it('merges votes by option.owner across rounds with different gift names when groupByOwner is true', () => {
    const giftRound1: RoundConfig = {
      id: 'gift-r1',
      title: '紅色禮物',
      allowSameOptionAcrossCategories: false,
      options: [
        { id: 'g1', name: '神秘紅盒', owner: '敏敏' },
        { id: 'g2', name: '草莓抱枕', owner: '彥竹' },
      ],
      categories: [
        { id: 'best', label: '🏆 最佳 MVP', maxVotes: 1, allowDuplicateOption: false },
      ],
    };

    const giftRound2: RoundConfig = {
      id: 'gift-r2',
      title: '橙色禮物',
      allowSameOptionAcrossCategories: false,
      options: [
        { id: 'g3', name: '暖暖包禮盒', owner: '敏敏' },
        { id: 'g4', name: '橘子香氛' }, // no owner -> falls back to gift name
      ],
      categories: [
        { id: 'best2', label: '🏆 最佳 MVP', maxVotes: 1, allowDuplicateOption: false },
      ],
    };

    const aggregates: Record<string, RoundAggregate> = {
      'gift-r1': {
        roundId: 'gift-r1',
        voterCount: 5,
        categories: { best: { g1: 3, g2: 2 } },
      },
      'gift-r2': {
        roundId: 'gift-r2',
        voterCount: 4,
        categories: { best2: { g3: 3, g4: 1 } },
      },
    };

    const groups = buildRevealGroups(
      [giftRound1, giftRound2],
      'combined-category',
      aggregates,
      { groupByOwner: true }
    );

    expect(groups).toHaveLength(1);
    const step = groups[0].steps[0];
    expect(step.combinedCounts).toEqual({
      敏敏: 6,
      彥竹: 2,
      橘子香氛: 1,
    });
  });

  it('preserves original option order when preserveOrder is true while still computing accurate ranks', () => {
    const aggregate: RoundAggregate = {
      roundId: 'round-1',
      voterCount: 5,
      categories: {
        best: { optA: 1, optB: 3, optC: 1 },
      },
    };

    const ordered = rankOptions(round1, 'best', aggregate, undefined, {
      preserveOrder: true,
    });
    expect(ordered.map((o) => `${o.optionId}:#${o.rank}:${o.votes}`)).toEqual([
      'optA:#2:1',
      'optB:#1:3',
      'optC:#2:1',
    ]);
  });
});

describe('rankOptions', () => {
  it('ranks options by votes descending and preserves option order on ties', () => {
    const aggregate: RoundAggregate = {
      roundId: 'round-1',
      voterCount: 5,
      categories: {
        best: { optA: 1, optB: 3, optC: 1 },
      },
    };

    const ranked = rankOptions(round1, 'best', aggregate);
    expect(ranked).toEqual([
      { optionId: 'optB', name: 'B 組', avatarKey: 'B 組', votes: 3, percentage: 60, rank: 1 },
      { optionId: 'optA', name: 'A 組', avatarKey: 'A 組', votes: 1, percentage: 20, rank: 2 },
      { optionId: 'optC', name: 'C 組', avatarKey: 'C 組', votes: 1, percentage: 20, rank: 2 },
    ]);
  });

  it('handles zero total votes gracefully without NaN', () => {
    const ranked = rankOptions(round1, 'best', undefined);
    expect(ranked.every((r) => r.votes === 0 && r.percentage === 0 && r.rank === 1)).toBe(true);
  });
});
