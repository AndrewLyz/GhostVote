import type {
  EventSettings,
  OptionItem,
  RankedOptionResult,
  RevealGroup,
  RevealScope,
  RevealStepItem,
  RevealStyle,
  RoundAggregate,
  RoundConfig,
  TallyFrame,
  TallyMode,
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
        tone: category.tone,
      });
    });
  });

  return steps;
}

export function resolveRevealScope(settings: EventSettings): RevealScope {
  if (settings.revealScope) return settings.revealScope;
  return settings.revealMode === 'all' ? 'all' : 'combined-category';
}

export function isSingleShotRevealScope(scope: RevealScope): boolean {
  return scope === 'all' || scope === 'combined-all';
}

export function isTallyRevealStyle(style: RevealStyle | undefined): boolean {
  return style === 'tally' || style === 'election' || style === 'frenzy';
}

export function hasAnyOptionOwner(rounds: RoundConfig[]): boolean {
  return rounds.some((r) =>
    r.options.some((o) => Boolean(o.owner && o.owner.trim()))
  );
}

export function resolveGroupByOwner(settings: EventSettings): boolean {
  if (typeof settings.revealGroupByOwner === 'boolean') {
    return settings.revealGroupByOwner;
  }
  return hasAnyOptionOwner(settings.rounds);
}

function buildCombinedSteps(
  rounds: RoundConfig[],
  aggregates: Record<string, RoundAggregate> = {},
  groupByOwner = false
): RevealStepItem[] {
  interface Bucket {
    label: string;
    optionOrder: string[];
    optionSet: Set<string>;
    counts: Record<string, number>;
    contributingRoundIds: Set<string>;
    voterCount: number;
    maxVotes: number;
    tone?: RoundConfig['categories'][number]['tone'];
  }

  const bucketOrder: string[] = [];
  const buckets = new Map<string, Bucket>();

  rounds.forEach((round) => {
    const agg = aggregates[round.id];
    round.categories.forEach((category) => {
      const labelKey = category.label.trim() || category.id;
      let bucket = buckets.get(labelKey);
      if (!bucket) {
        bucket = {
          label: labelKey,
          optionOrder: [],
          optionSet: new Set<string>(),
          counts: {},
          contributingRoundIds: new Set<string>(),
          voterCount: 0,
          maxVotes: category.maxVotes,
          tone: category.tone,
        };
        buckets.set(labelKey, bucket);
        bucketOrder.push(labelKey);
      }

      if (!bucket.contributingRoundIds.has(round.id)) {
        bucket.contributingRoundIds.add(round.id);
        bucket.voterCount += agg?.voterCount ?? 0;
      }

      const categoryCounts = agg?.categories?.[category.id] ?? {};
      round.options.forEach((opt) => {
        const ownerName = opt.owner?.trim();
        const optKey =
          groupByOwner && ownerName ? ownerName : opt.name.trim() || opt.id;
        if (!bucket.optionSet.has(optKey)) {
          bucket.optionSet.add(optKey);
          bucket.optionOrder.push(optKey);
          bucket.counts[optKey] = 0;
        }
        bucket.counts[optKey] += categoryCounts[opt.id] ?? 0;
      });
    });
  });

  return bucketOrder.map((key, idx) => {
    const bucket = buckets.get(key)!;
    const roundCount = bucket.contributingRoundIds.size;
    const combinedOptions: OptionItem[] = bucket.optionOrder.map((name) => ({
      id: name,
      name,
    }));

    return {
      stepIndex: idx + 1,
      roundIndex: 0,
      roundId: `combined-${idx + 1}`,
      roundTitle: groupByOwner
        ? `全 ${roundCount} 輪依歸屬人合併`
        : `全 ${roundCount} 輪合併累計`,
      categoryIndex: idx,
      categoryId: `combined-cat-${idx + 1}`,
      categoryLabel: bucket.label,
      maxVotes: bucket.maxVotes,
      tone: bucket.tone,
      isCombined: true,
      combinedOptions,
      combinedCounts: bucket.counts,
      combinedVoterCount: bucket.voterCount,
    };
  });
}

export function buildRevealGroups(
  rounds: RoundConfig[],
  scope: RevealScope,
  aggregates: Record<string, RoundAggregate> = {},
  options?: { groupByOwner?: boolean }
): RevealGroup[] {
  if (scope === 'combined-category' || scope === 'combined-all') {
    const groupByOwner = options?.groupByOwner ?? false;
    const combinedSteps = buildCombinedSteps(rounds, aggregates, groupByOwner);
    if (combinedSteps.length === 0) return [];

    if (scope === 'combined-all') {
      return [
        {
          groupIndex: 1,
          title: groupByOwner ? '全輪次依人名開票總覽' : '全輪次合併開票總覽',
          subtitle: `共 ${rounds.length} 輪合併・${combinedSteps.length} 個子題`,
          steps: combinedSteps,
        },
      ];
    }

    return combinedSteps.map((step, idx) => ({
      groupIndex: idx + 1,
      title: step.categoryLabel,
      subtitle: `${step.roundTitle}・揭曉進度 ${idx + 1} / ${combinedSteps.length}`,
      steps: [step],
    }));
  }

  const allSteps = flattenRevealSteps(rounds);

  if (scope === 'all') {
    if (allSteps.length === 0) return [];
    return [
      {
        groupIndex: 1,
        title: '全場分輪開票總覽',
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

export function getVisibleRevealGroups(
  settings: EventSettings,
  aggregates: Record<string, RoundAggregate> = {}
): RevealGroup[] {
  if (settings.phase !== 'revealed') {
    return [];
  }
  const scope = resolveRevealScope(settings);
  const groups = buildRevealGroups(settings.rounds, scope, aggregates, {
    groupByOwner: resolveGroupByOwner(settings),
  });
  if (isSingleShotRevealScope(scope)) {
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
  settings: EventSettings,
  aggregates: Record<string, RoundAggregate> = {}
): RevealStepItem[] {
  return getVisibleRevealGroups(settings, aggregates).flatMap((g) => g.steps);
}

export function resolveStepData(
  settings: EventSettings,
  step: RevealStepItem,
  aggregates: Record<string, RoundAggregate>
): { round: RoundConfig; aggregate: RoundAggregate | undefined } | null {
  if (step.isCombined && step.combinedOptions) {
    const syntheticRound: RoundConfig = {
      id: step.roundId,
      title: step.roundTitle,
      allowSameOptionAcrossCategories: true,
      options: step.combinedOptions,
      categories: [
        {
          id: step.categoryId,
          label: step.categoryLabel,
          maxVotes: step.maxVotes,
          allowDuplicateOption: false,
        },
      ],
    };
    const syntheticAggregate: RoundAggregate = {
      roundId: step.roundId,
      voterCount: step.combinedVoterCount ?? 0,
      categories: {
        [step.categoryId]: step.combinedCounts ?? {},
      },
    };
    return { round: syntheticRound, aggregate: syntheticAggregate };
  }

  const round = settings.rounds[step.roundIndex];
  if (!round) return null;
  return { round, aggregate: aggregates[round.id] };
}

export function rankOptions(
  round: RoundConfig,
  categoryId: string,
  aggregate: RoundAggregate | undefined,
  overrideCounts?: Record<string, number>,
  options?: { preserveOrder?: boolean; showOwnerInLabel?: boolean }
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
    const owner = opt.owner?.trim();
    const displayName =
      options?.showOwnerInLabel && owner ? `${opt.name}（${owner}）` : opt.name;
    return {
      optionId: opt.id,
      name: displayName,
      avatarKey: owner || opt.name.trim(),
      votes,
      percentage,
      originalIndex,
    };
  });

  const sorted = [...items].sort((a, b) => {
    if (b.votes !== a.votes) return b.votes - a.votes;
    return a.originalIndex - b.originalIndex;
  });

  const rankByOptionId = new Map<string, number>();
  let currentRank = 1;
  sorted.forEach((item, idx) => {
    if (idx > 0 && item.votes < sorted[idx - 1].votes) {
      currentRank = idx + 1;
    }
    rankByOptionId.set(item.optionId, currentRank);
  });

  const outputSource = options?.preserveOrder ? items : sorted;
  return outputSource.map((item) => ({
    optionId: item.optionId,
    name: item.name,
    avatarKey: item.avatarKey,
    votes: item.votes,
    percentage: item.percentage,
    rank: rankByOptionId.get(item.optionId) ?? 1,
  }));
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
 * Generates a deterministic 3-Act suspense ticket-by-ticket tally timeline:
 * - Act 1 (first ~35%): dark-horse / runner-up leads while holding back winner's votes
 * - Act 2 (middle ~50%): tug-of-war lead changes between top contenders
 * - Act 3 (final 4 ticks, slowed to 760ms each): dramatic finish sealing exact real totals
 */
export function buildTallyTimeline(
  finalCounts: Record<string, number>,
  seed: string,
  mode: TallyMode = 'suspense'
): TallyFrame[] {
  const entries = Object.entries(finalCounts)
    .map(([optionId, count]) => ({
      optionId,
      count: Math.max(0, Math.floor(count)),
    }))
    .filter((e) => e.count > 0)
    .sort((a, b) =>
      b.count !== a.count ? b.count - a.count : a.optionId.localeCompare(b.optionId)
    );

  const totalVotes = entries.reduce((sum, e) => sum + e.count, 0);
  if (totalVotes === 0) {
    return [{ atMs: 0, openedVotes: 0, totalVotes: 0, counts: {} }];
  }

  const rand = createSeededRandom(seed);
  const shuffle = <T,>(arr: T[]): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  let tickets: string[];

  if (mode === 'frenzy') {
    const remaining = new Map<string, number>(
      entries.map((e) => [e.optionId, e.count])
    );
    const running: Record<string, number> = {};
    entries.forEach((e) => {
      running[e.optionId] = 0;
    });

    const frames: TallyFrame[] = [
      { atMs: 0, openedVotes: 0, totalVotes, counts: { ...running } },
    ];

    const findLeader = (): string | null => {
      let bestId: string | null = null;
      let bestVal = 0;
      for (const [id, val] of Object.entries(running)) {
        if (val > bestVal) {
          bestVal = val;
          bestId = id;
        }
      }
      return bestId;
    };

    let opened = 0;
    let elapsed = 0;
    let prevLeader: string | null = null;
    const minBatch = totalVotes <= 12 ? 2 : totalVotes <= 60 ? 2 : Math.ceil(totalVotes / 24);
    const maxBatch = totalVotes <= 12 ? 3 : totalVotes <= 60 ? 4 : Math.ceil(totalVotes / 16);

    while (opened < totalVotes) {
      const leftTotal = totalVotes - opened;
      const isFinalBurst = leftTotal <= maxBatch;
      const burstSize = isFinalBurst
        ? leftTotal
        : Math.min(
            leftTotal,
            minBatch + Math.floor(rand() * (maxBatch - minBatch + 1))
          );

      let focusId = entries[0].optionId;

      if (isFinalBurst) {
        // Flush all remaining votes accurately
        let lastId = focusId;
        for (const [id, rem] of remaining.entries()) {
          if (rem > 0) {
            running[id] += rem;
            remaining.set(id, 0);
            opened += rem;
            lastId = id;
          }
        }
        focusId = lastId;
      } else {
        const leaderVotes = prevLeader ? running[prevLeader] : 0;
        const avail = entries
          .map((e) => e.optionId)
          .filter((id) => (remaining.get(id) ?? 0) > 0);
        const nonLeaders = avail.filter((id) => id !== prevLeader);
        const overtakers = nonLeaders.filter(
          (id) =>
            running[id] + Math.min(remaining.get(id) ?? 0, burstSize) >
            leaderVotes
        );

        focusId =
          overtakers.length > 0
            ? overtakers[Math.floor(rand() * overtakers.length)]
            : nonLeaders.length > 0
              ? nonLeaders[Math.floor(rand() * nonLeaders.length)]
              : avail[0];

        let leftInBurst = burstSize;
        const focusRem = remaining.get(focusId) ?? 0;
        const takeFocus = Math.min(focusRem, leftInBurst);
        running[focusId] += takeFocus;
        remaining.set(focusId, focusRem - takeFocus);
        opened += takeFocus;
        leftInBurst -= takeFocus;

        // If focus ran out mid-burst, spill remainder to another contender
        while (leftInBurst > 0) {
          const nextAvail = entries
            .map((e) => e.optionId)
            .filter((id) => (remaining.get(id) ?? 0) > 0);
          if (nextAvail.length === 0) break;
          const pick = nextAvail[Math.floor(rand() * nextAvail.length)];
          const r = remaining.get(pick) ?? 0;
          const take = Math.min(r, leftInBurst);
          running[pick] += take;
          remaining.set(pick, r - take);
          opened += take;
          leftInBurst -= take;
        }
      }

      const gapMs = isFinalBurst ? 460 : 320 + Math.round(rand() * 140);
      elapsed += gapMs;
      prevLeader = findLeader();
      frames.push({
        atMs: elapsed,
        openedVotes: opened,
        totalVotes,
        counts: { ...running },
        lastOptionId: focusId,
      });
    }

    return frames;
  }

  if (mode === 'random') {
    const flat: string[] = [];
    for (const entry of entries) {
      for (let i = 0; i < entry.count; i += 1) {
        flat.push(entry.optionId);
      }
    }
    tickets = shuffle(flat);

    const targetDurationMs = Math.min(7600, Math.max(4500, totalVotes * 260));
    const stepMs = targetDurationMs / totalVotes;
    const frames: TallyFrame[] = [
      { atMs: 0, openedVotes: 0, totalVotes, counts: {} },
    ];
    const running: Record<string, number> = {};
    for (let i = 0; i < totalVotes; i += 1) {
      const optionId = tickets[i];
      running[optionId] = (running[optionId] ?? 0) + 1;
      frames.push({
        atMs: Math.round((i + 1) * stepMs),
        openedVotes: i + 1,
        totalVotes,
        counts: { ...running },
        lastOptionId: optionId,
      });
    }
    return frames;
  }

  if (entries.length === 1) {
    tickets = Array.from({ length: totalVotes }, () => entries[0].optionId);
  } else {
    const remaining = new Map<string, number>(
      entries.map((e) => [e.optionId, e.count])
    );
    const winnerId = entries[0].optionId;
    const runnerUpId = entries[1].optionId;

    const take = (id: string): boolean => {
      const left = remaining.get(id) ?? 0;
      if (left <= 0) return false;
      remaining.set(id, left - 1);
      return true;
    };

    // Reserve Act 3 finale (up to 4 ticks), ensuring winner seals the final tick
    const finaleRev: string[] = [];
    const finaleTarget = Math.min(4, totalVotes);
    if (take(winnerId)) finaleRev.push(winnerId);
    if (finaleRev.length < finaleTarget && take(runnerUpId)) {
      finaleRev.push(runnerUpId);
    }
    if (finaleRev.length < finaleTarget && take(winnerId)) {
      finaleRev.push(winnerId);
    }
    if (finaleRev.length < finaleTarget) {
      const fallback = entries.find((e) => (remaining.get(e.optionId) ?? 0) > 0);
      if (fallback && take(fallback.optionId)) {
        finaleRev.push(fallback.optionId);
      }
    }
    const act3 = finaleRev.reverse();

    // Act 1 (~35% of non-finale votes): favor non-winners so dark horses lead early
    const nonFinaleTotal = totalVotes - act3.length;
    const act1Target = Math.floor(nonFinaleTotal * 0.35);
    const act1Pool: string[] = [];
    const winnerCapInAct1 = Math.max(
      0,
      Math.floor((remaining.get(winnerId) ?? 0) * 0.25)
    );
    let winnerUsedInAct1 = 0;

    const nonWinnerTickets: string[] = [];
    for (const [id, left] of remaining.entries()) {
      if (id === winnerId) continue;
      for (let i = 0; i < left; i += 1) nonWinnerTickets.push(id);
    }
    const shuffledNonWinners = shuffle(nonWinnerTickets);

    for (let i = 0; i < act1Target; i += 1) {
      const canAddWinner =
        winnerUsedInAct1 < winnerCapInAct1 &&
        (remaining.get(winnerId) ?? 0) > 0 &&
        rand() < 0.2;
      if (canAddWinner && take(winnerId)) {
        act1Pool.push(winnerId);
        winnerUsedInAct1 += 1;
      } else if (shuffledNonWinners.length > 0) {
        const nextId = shuffledNonWinners.pop()!;
        if (take(nextId)) act1Pool.push(nextId);
      } else if (take(winnerId)) {
        act1Pool.push(winnerId);
      }
    }

    // Act 2: tug-of-war interleaving between remaining winner votes & other votes
    const runningAct2 = new Map<string, number>();
    for (const id of act1Pool) {
      runningAct2.set(id, (runningAct2.get(id) ?? 0) + 1);
    }

    const act2: string[] = [];
    const otherPool: string[] = [];
    for (const [id, left] of remaining.entries()) {
      if (id === winnerId) continue;
      for (let i = 0; i < left; i += 1) otherPool.push(id);
    }
    const shuffledOthers = shuffle(otherPool);
    let winnerLeft = remaining.get(winnerId) ?? 0;

    while (winnerLeft > 0 || shuffledOthers.length > 0) {
      if (winnerLeft === 0) {
        act2.push(shuffledOthers.pop()!);
        continue;
      }
      if (shuffledOthers.length === 0) {
        act2.push(winnerId);
        winnerLeft -= 1;
        continue;
      }

      const wScore = runningAct2.get(winnerId) ?? 0;
      const rScore = runningAct2.get(runnerUpId) ?? 0;
      // Bias toward whichever contender is trailing or tied to create lead swaps
      const pickWinnerChance =
        wScore < rScore ? 0.72 : wScore === rScore ? 0.52 : 0.3;
      if (rand() < pickWinnerChance) {
        act2.push(winnerId);
        winnerLeft -= 1;
        runningAct2.set(winnerId, wScore + 1);
      } else {
        const nextOther = shuffledOthers.pop()!;
        act2.push(nextOther);
        runningAct2.set(nextOther, (runningAct2.get(nextOther) ?? 0) + 1);
      }
    }

    tickets = [...act1Pool, ...act2, ...act3];
  }

  const slowTicks = Math.min(4, totalVotes);
  const fastTicks = totalVotes - slowTicks;
  const slowStepMs = 760;
  const targetFastDurationMs =
    fastTicks > 0 ? Math.min(4800, Math.max(3000, fastTicks * 320)) : 0;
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
      lastOptionId: optionId,
    });
  }

  return frames;
}
