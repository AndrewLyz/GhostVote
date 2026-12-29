import { describe, expect, it } from 'vitest';
import {
  ARENA_TOP_LIMIT,
  buildArenaLayout,
  computeAvatarScale,
  partitionArenaCandidates,
} from './avatarArena';
import type { RankedOptionResult } from './types';

function makeItems(votesList: number[]): RankedOptionResult[] {
  const total = votesList.reduce((a, b) => a + b, 0);
  const sorted = [...votesList].sort((a, b) => b - a);
  return votesList.map((votes, idx) => ({
    optionId: `opt-${idx + 1}`,
    name: `候選人 ${idx + 1}`,
    avatarKey: `候選人 ${idx + 1}`,
    votes,
    percentage: total > 0 ? Math.round((votes / total) * 1000) / 10 : 0,
    rank: sorted.indexOf(votes) + 1,
  }));
}

describe('computeAvatarScale', () => {
  it('returns uniform warmup scale for all candidates', () => {
    expect(
      computeAvatarScale({
        votes: 0,
        scaleMax: 10,
        stage: 'warmup',
        isLeader: false,
        compact: false,
      })
    ).toBe(0.85);
  });

  it('clamps racing scale between legible minimum and bounded maximum', () => {
    const zeroScale = computeAvatarScale({
      votes: 0,
      scaleMax: 20,
      stage: 'racing',
      isLeader: false,
      compact: false,
    });
    const topScale = computeAvatarScale({
      votes: 20,
      scaleMax: 20,
      stage: 'racing',
      isLeader: true,
      compact: false,
    });
    const overflowScale = computeAvatarScale({
      votes: 50,
      scaleMax: 20,
      stage: 'racing',
      isLeader: true,
      compact: false,
    });

    expect(zeroScale).toBe(0.62);
    expect(topScale).toBe(1.56);
    expect(overflowScale).toBe(1.56);
  });

  it('boosts final champion scale above non-leaders', () => {
    const champ = computeAvatarScale({
      votes: 15,
      scaleMax: 15,
      stage: 'final',
      isLeader: true,
      compact: false,
    });
    const runner = computeAvatarScale({
      votes: 14,
      scaleMax: 15,
      stage: 'final',
      isLeader: false,
      compact: false,
    });
    expect(champ).toBeGreaterThan(runner);
  });
});

describe('partitionArenaCandidates & buildArenaLayout', () => {
  it('keeps all candidates in arena when <= 12 and splits Top 8 + bench when > 12', () => {
    const small = makeItems([5, 3, 2, 1]);
    expect(partitionArenaCandidates(small).isOverflowMode).toBe(false);
    expect(partitionArenaCandidates(small).arenaItems).toHaveLength(4);

    const large = makeItems([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    const res = partitionArenaCandidates(large);
    expect(res.isOverflowMode).toBe(true);
    expect(res.arenaItems).toHaveLength(ARENA_TOP_LIMIT);
    expect(res.benchItems).toHaveLength(6);
    expect(res.arenaItems[0].votes).toBe(14);
  });

  it('detects tied leaders and raises z-index for overtaking candidate', () => {
    const tied = makeItems([5, 5, 2]);
    const layout = buildArenaLayout({
      items: tied,
      scaleMax: 5,
      stage: 'racing',
      compact: false,
      lastTickOptionId: 'opt-2',
      overtookIds: new Set(['opt-2']),
    });
    expect(layout[0].isTiedLeader).toBe(true);
    expect(layout[1].isTiedLeader).toBe(true);
    expect(layout[2].isTiedLeader).toBe(false);
    expect(layout[1].zIndex).toBeGreaterThan(layout[0].zIndex);
  });
});
