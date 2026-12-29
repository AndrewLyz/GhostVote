import type { RankedOptionResult } from './types';

export const ARENA_OVERFLOW_THRESHOLD = 12;
export const ARENA_TOP_LIMIT = 8;

export type ArenaStage = 'warmup' | 'racing' | 'final';

export interface ArenaCandidateLayout {
  item: RankedOptionResult;
  scale: number;
  isLeader: boolean;
  isTiedLeader: boolean;
  isChampionSpot: boolean;
  zIndex: number;
}

export function clampNumber(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Computes GPU `transform: scale()` value clamped safely so 0-vote avatars remain legible
 * and top-voted avatars never blow out the stage layout.
 */
export function computeAvatarScale(opts: {
  votes: number;
  scaleMax: number;
  stage: ArenaStage;
  isLeader: boolean;
  compact: boolean;
}): number {
  const { votes, scaleMax, stage, isLeader, compact } = opts;

  if (stage === 'warmup') {
    return compact ? 0.8 : 0.85;
  }

  const denom = Math.max(scaleMax, 1);
  const ratio = clampNumber(votes / denom, 0, 1);
  const curved = Math.pow(ratio, 0.72);

  if (stage === 'final') {
    if (isLeader && votes > 0) {
      return compact ? 1.38 : 1.62;
    }
    const minS = compact ? 0.6 : 0.62;
    const maxS = compact ? 1.06 : 1.18;
    return Number((minS + curved * (maxS - minS)).toFixed(3));
  }

  // Racing stage
  const minS = compact ? 0.6 : 0.62;
  const maxS = compact ? 1.32 : 1.56;
  return Number((minS + curved * (maxS - minS)).toFixed(3));
}

/**
 * Splits candidates into the active arena (all if <= 12, else Top 8 by live votes)
 * and a compact bench row for remaining candidates.
 */
export function partitionArenaCandidates(items: RankedOptionResult[]): {
  arenaItems: RankedOptionResult[];
  benchItems: RankedOptionResult[];
  isOverflowMode: boolean;
} {
  if (items.length <= ARENA_OVERFLOW_THRESHOLD) {
    return {
      arenaItems: items,
      benchItems: [],
      isOverflowMode: false,
    };
  }

  const indexed = items.map((item, idx) => ({ item, idx }));
  const sorted = [...indexed].sort((a, b) => {
    if (b.item.votes !== a.item.votes) return b.item.votes - a.item.votes;
    return a.idx - b.idx;
  });

  return {
    arenaItems: sorted.slice(0, ARENA_TOP_LIMIT).map((s) => s.item),
    benchItems: sorted.slice(ARENA_TOP_LIMIT).map((s) => s.item),
    isOverflowMode: true,
  };
}

/**
 * Builds layout metadata (scale, leader/tie flags, z-index) for the active arena stage.
 */
export function buildArenaLayout(opts: {
  items: RankedOptionResult[];
  scaleMax: number;
  stage: ArenaStage;
  compact: boolean;
  lastTickOptionId?: string;
  overtookIds?: Set<string>;
}): ArenaCandidateLayout[] {
  const { items, scaleMax, stage, compact, lastTickOptionId, overtookIds } =
    opts;

  const leaderCount = items.filter((i) => i.rank === 1 && i.votes > 0).length;

  return items.map((item) => {
    const isLeader = item.rank === 1 && item.votes > 0;
    const isTiedLeader = isLeader && leaderCount > 1;
    const isChampionSpot = stage === 'final' && isLeader;
    const justScored =
      stage === 'racing' && lastTickOptionId === item.optionId;
    const overtook = Boolean(overtookIds?.has(item.optionId));

    const scale = computeAvatarScale({
      votes: item.votes,
      scaleMax,
      stage,
      isLeader,
      compact,
    });

    let zIndex = 10 + Math.round((item.votes / Math.max(scaleMax, 1)) * 10);
    if (isLeader) zIndex += 10;
    if (justScored || overtook) zIndex += 20;

    return {
      item,
      scale,
      isLeader,
      isTiedLeader,
      isChampionSpot,
      zIndex,
    };
  });
}
