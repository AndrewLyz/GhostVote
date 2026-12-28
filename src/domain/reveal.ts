import type {
  EventSettings,
  RankedOptionResult,
  RevealGroup,
  RevealScope,
  RevealStepItem,
  RoundAggregate,
  RoundConfig,
  TallyFrame,
} from './types';

export function flattenRevealSteps(rounds: RoundConfig[]): RevealStepItem[] {
  const steps: RevealStepItem[] = [];
  let stepIndex = 0;

  rounds.forEach((round, roundIndex) => {
    round.categories.forEach((category, categoryIndex) => {
      stepIndex += 1;
      steps.push({
        stepIndex,
        roundIndex,
        roundId: round.id,
        roundTitle: round.title,
        categoryIndex,
        categoryId: category.id,
        categoryLabel: category.label,
        maxVotes: category.maxVotes,
      });
    });
  });

  return steps;
}

export function resolveRevealScope(settings: EventSettings): RevealScope {
  if (settings.revealScope) return settings.revealScope;
  return settings.revealMode === 'all' ? 'all' : 'category';
}

export function buildRevealGroups(
  rounds: RoundConfig[],
  scope: RevealScope
): RevealGroup[] {
  const allSteps = flattenRevealSteps(rounds);

  if (scope === 'all') {
    if (allSteps.length === 0) return [];
    return [
      {
        groupIndex: 1,
        title: '全場開票總覽',
        subtitle: `共 ${rounds.length} 輪・${allSteps.length} 個子題`,
        steps: allSteps,
      },
    ];
  }

  if (scope === 'round') {
    return rounds
      .map((round, roundIndex) => {
        const steps = allSteps.filter((s) => s.roundIndex === roundIndex);
        return {
          groupIndex: roundIndex + 1,
          title: round.title,
          subtitle: `第 ${roundIndex + 1} / ${rounds.length} 輪（共 ${steps.length} 個子題）`,
          steps,
        };
      })
      .filter((g) => g.steps.length > 0);
  }

  // scope === 'category'
  return allSteps.map((step, idx) => ({
    groupIndex: idx + 1,
    title: step.categoryLabel,
    subtitle: `${step.roundTitle}・揭曉進度 ${idx + 1} / ${allSteps.length}`,
    steps: [step],
  }));
}

export function getVisibleRevealGroups(settings: EventSettings): RevealGroup[] {
  if (settings.phase !== 'revealed') {
    return [];
  }
  const scope = resolveRevealScope(settings);
  const groups = buildRevealGroups(settings.rounds, scope);
  if (scope === 'all') {
    return groups;
  }
  return groups.filter((g) => g.groupIndex <= settings.revealedStep);
}

export function isStepRevealed(
  settings: EventSettings,
  stepIndex: number
): boolean {
  const visible = getVisibleRevealSteps(settings);
  return visible.some((s) => s.stepIndex === stepIndex);
}

export function getVisibleRevealSteps(
  settings: EventSettings
): RevealStepItem[] {
  return getVisibleRevealGroups(settings).flatMap((g) => g.steps);
}

export function rankOptions(
  round: RoundConfig,
  categoryId: string,
  aggregate: RoundAggregate | undefined,
  overrideCounts?: Record<string, number>
): RankedOptionResult[] {
  const categoryCounts =
    overrideCounts ?? aggregate?.categories?.[categoryId] ?? {};
  const totalVotes = round.options.reduce(
    (sum, opt) => sum + (categoryCounts[opt.id] ?? 0),
    0
  );

  const items = round.options.map((opt, originalIndex) => {
    const votes = categoryCounts[opt.id] ?? 0;
    const percentage =
      totalVotes > 0 ? Math.round((votes / totalVotes) * 1000) / 10 : 0;
    return {
      optionId: opt.id,
      name: opt.name,
      votes,
      percentage,
      originalIndex,
    };
  });

  items.sort((a, b) => {
    if (b.votes !== a.votes) return b.votes - a.votes;
    return a.originalIndex - b.originalIndex;
  });

  let currentRank = 1;
  return items.map((item, idx) => {
    if (idx > 0 && item.votes < items[idx - 1].votes) {
      currentRank = idx + 1;
    }
    return {
      optionId: item.optionId,
      name: item.name,
      votes: item.votes,
      percentage: item.percentage,
      rank: currentRank,
    };
  });
}

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createSeededRandom(seed: string): () => number {
  let state = hashSeed(seed) || 1;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a deterministic ticket-by-ticket tally timeline from 0 votes to
 * final counts, keeping total duration around 5–6.5s with slower final 3 ticks
 * for live suspense.
 */
export function buildTallyTimeline(
  finalCounts: Record<string, number>,
  seed: string
): TallyFrame[] {
  const tickets: string[] = [];
  for (const [optionId, count] of Object.entries(finalCounts)) {
    const safeCount = Math.max(0, Math.floor(count));
    for (let i = 0; i < safeCount; i += 1) {
      tickets.push(optionId);
    }
  }

  const totalVotes = tickets.length;
  if (totalVotes === 0) {
    return [{ atMs: 0, openedVotes: 0, totalVotes: 0, counts: {} }];
  }

  // Deterministic Fisher-Yates shuffle
  const rand = createSeededRandom(seed);
  for (let i = tickets.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [tickets[i], tickets[j]] = [tickets[j], tickets[i]];
  }

  const slowTicks = Math.min(3, totalVotes);
  const fastTicks = totalVotes - slowTicks;
  const slowStepMs = 680;
  const targetFastDurationMs =
    fastTicks > 0 ? Math.min(4400, Math.max(2400, fastTicks * 340)) : 0;
  const fastStepMs = fastTicks > 0 ? targetFastDurationMs / fastTicks : 0;

  const frames: TallyFrame[] = [
    { atMs: 0, openedVotes: 0, totalVotes, counts: {} },
  ];

  const running: Record<string, number> = {};
  let elapsed = 0;

  for (let i = 0; i < totalVotes; i += 1) {
    const optionId = tickets[i];
    running[optionId] = (running[optionId] ?? 0) + 1;
    const isSlowZone = i >= fastTicks;
    elapsed += isSlowZone ? slowStepMs : fastStepMs;
    frames.push({
      atMs: Math.round(elapsed),
      openedVotes: i + 1,
      totalVotes,
      counts: { ...running },
    });
  }

  return frames;
}
