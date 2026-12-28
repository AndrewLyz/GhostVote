import type {
  Ballot,
  EventSettings,
  RoundConfig,
  RoundSelections,
} from './types';

const CODE_ALPHABET = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Deterministically derives a short human-readable anonymous code (e.g. P-A3F9)
 * from a Firebase Anonymous Auth uid.
 */
export function generateAnonymousCode(uid: string): string {
  let hash = 2166136261;
  for (let i = 0; i < uid.length; i += 1) {
    hash ^= uid.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let value = hash >>> 0;
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += CODE_ALPHABET[value % CODE_ALPHABET.length];
    value = Math.floor(value / CODE_ALPHABET.length) + (hash >>> (i * 5));
  }
  return `P-${suffix}`;
}

export function validateRoundConfig(round: RoundConfig): string[] {
  const errors: string[] = [];

  if (!round.title.trim()) {
    errors.push('輪次名稱不可為空白。');
  }

  if (round.options.length === 0) {
    errors.push(`「${round.title || round.id}」至少需要 1 個候選項。`);
  }

  const emptyOption = round.options.find((opt) => !opt.name.trim());
  if (emptyOption) {
    errors.push(`「${round.title || round.id}」包含空白的候選項名稱。`);
  }

  if (round.categories.length === 0) {
    errors.push(`「${round.title || round.id}」至少需要 1 個投票子題。`);
  }

  let minimumDistinctOptionsNeeded = 0;

  for (const category of round.categories) {
    if (!category.label.trim()) {
      errors.push(`「${round.title || round.id}」包含空白的子題名稱。`);
    }
    if (!Number.isInteger(category.maxVotes) || category.maxVotes < 1) {
      errors.push(`子題「${category.label || category.id}」的票數必須為大於 0 的整數。`);
    }
    if (!category.allowDuplicateOption && category.maxVotes > round.options.length) {
      errors.push(
        `子題「${category.label}」需投滿 ${category.maxVotes} 票且不可重複，但目前僅有 ${round.options.length} 個候選項。`
      );
    }

    if (!round.allowSameOptionAcrossCategories) {
      minimumDistinctOptionsNeeded += category.allowDuplicateOption
        ? 1
        : category.maxVotes;
    }
  }

  if (
    !round.allowSameOptionAcrossCategories &&
    minimumDistinctOptionsNeeded > round.options.length
  ) {
    errors.push(
      `「${round.title || round.id}」已禁止跨子題重複選擇同一候選項，至少需要 ${minimumDistinctOptionsNeeded} 個候選項（目前僅 ${round.options.length} 個）。`
    );
  }

  return errors;
}

export function validateEventSettings(settings: EventSettings): string[] {
  const errors: string[] = [];

  if (!settings.eventTitle.trim()) {
    errors.push('活動總名稱不可為空白。');
  }

  if (settings.rounds.length === 0) {
    errors.push('活動至少需要 1 個輪次。');
  }

  for (const round of settings.rounds) {
    errors.push(...validateRoundConfig(round));
  }

  return errors;
}

export function getLockingCategoryLabel(
  round: RoundConfig,
  selections: RoundSelections,
  currentCategoryId: string,
  optionId: string
): string | null {
  if (round.allowSameOptionAcrossCategories) {
    return null;
  }
  for (const [categoryId, chosenIds] of Object.entries(selections)) {
    if (categoryId === currentCategoryId) continue;
    if (chosenIds.includes(optionId)) {
      const cat = round.categories.find((c) => c.id === categoryId);
      return cat?.label ?? '其他子題';
    }
  }
  return null;
}

export function isOptionLockedByOtherCategory(
  round: RoundConfig,
  selections: RoundSelections,
  currentCategoryId: string,
  optionId: string
): boolean {
  return (
    getLockingCategoryLabel(round, selections, currentCategoryId, optionId) !==
    null
  );
}

export interface BallotValidationResult {
  valid: boolean;
  reason?: string;
}

export function validateBallotSubmission(
  settings: EventSettings,
  roundId: string,
  existingBallot: Ballot | null,
  selections: RoundSelections
): BallotValidationResult {
  if (settings.phase !== 'voting') {
    return { valid: false, reason: '目前非投票進行中階段，無法送出選票。' };
  }

  const currentRound = settings.rounds[settings.currentRoundIndex];
  if (!currentRound || currentRound.id !== roundId) {
    return { valid: false, reason: '目前開放的輪次已切換，請重新確認題目。' };
  }

  if (existingBallot?.rounds?.[roundId]) {
    return { valid: false, reason: '您已經完成本輪投票，無法重複送出。' };
  }

  const validOptionIds = new Set(currentRound.options.map((o) => o.id));
  const usedAcrossCategories = new Set<string>();

  for (const category of currentRound.categories) {
    const chosen = selections[category.id] ?? [];
    if (chosen.length !== category.maxVotes) {
      return {
        valid: false,
        reason: `「${category.label}」必須剛好投滿 ${category.maxVotes} 票（目前已選 ${chosen.length} 票）。`,
      };
    }

    const seenInCategory = new Set<string>();
    for (const optionId of chosen) {
      if (!validOptionIds.has(optionId)) {
        return { valid: false, reason: '包含無效的候選項，請重新整理頁面。' };
      }

      if (!category.allowDuplicateOption && seenInCategory.has(optionId)) {
        return {
          valid: false,
          reason: `「${category.label}」不允許重複投給同一個候選項。`,
        };
      }
      seenInCategory.add(optionId);
    }

    if (!currentRound.allowSameOptionAcrossCategories) {
      for (const optionId of seenInCategory) {
        if (usedAcrossCategories.has(optionId)) {
          return {
            valid: false,
            reason: '本輪禁止在不同子題投給同一個候選項。',
          };
        }
        usedAcrossCategories.add(optionId);
      }
    }
  }

  return { valid: true };
}

export function computeAggregateIncrements(
  selections: RoundSelections
): Record<string, Record<string, number>> {
  const increments: Record<string, Record<string, number>> = {};

  for (const [categoryId, chosenIds] of Object.entries(selections)) {
    const counts: Record<string, number> = {};
    for (const optionId of chosenIds) {
      counts[optionId] = (counts[optionId] ?? 0) + 1;
    }
    increments[categoryId] = counts;
  }

  return increments;
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export interface SimulatedVotesBundle {
  ballots: Ballot[];
  roundIncrements: Record<
    string,
    { voterCount: number; categories: Record<string, Record<string, number>> }
  >;
}

/**
 * Generates realistic random anonymous ballots that strictly satisfy every
 * round's maxVotes, allowDuplicateOption, and allowSameOptionAcrossCategories
 * constraints.
 */
export function generateSimulatedVotes(
  settings: EventSettings,
  voterCount: number
): SimulatedVotesBundle {
  const safeCount = Math.max(1, Math.min(100, Math.floor(voterCount)));
  const ballots: Ballot[] = [];
  const roundIncrements: SimulatedVotesBundle['roundIncrements'] = {};

  for (const round of settings.rounds) {
    roundIncrements[round.id] = { voterCount: 0, categories: {} };
  }

  const batchPrefix = `sim-${Date.now().toString(36)}`;

  for (let i = 0; i < safeCount; i += 1) {
    const uid = `${batchPrefix}-${i + 1}-${Math.random().toString(36).slice(2, 6)}`;
    const anonymousCode = generateAnonymousCode(uid);
    const roundsMap: Record<string, RoundSelections> = {};

    for (const round of settings.rounds) {
      if (round.options.length === 0 || round.categories.length === 0) continue;

      // Give a slight organic bias so results have natural leaders rather than flat ties
      const weightedPool = round.options.flatMap((opt, idx) => {
        const weight = idx < 3 ? 3 : idx < 6 ? 2 : 1;
        return Array.from({ length: weight }, () => opt.id);
      });

      const usedAcross = new Set<string>();
      const roundSelections: RoundSelections = {};
      let roundValid = true;

      for (const category of round.categories) {
        const chosen: string[] = [];
        const usedInCategory = new Set<string>();

        for (let v = 0; v < category.maxVotes; v += 1) {
          const available = weightedPool.filter((id) => {
            if (!round.allowSameOptionAcrossCategories && usedAcross.has(id)) {
              return false;
            }
            if (!category.allowDuplicateOption && usedInCategory.has(id)) {
              return false;
            }
            return true;
          });

          if (available.length === 0) {
            roundValid = false;
            break;
          }

          const picked = pickRandom(available);
          chosen.push(picked);
          usedInCategory.add(picked);
        }

        if (!roundValid) break;
        roundSelections[category.id] = chosen;
        if (!round.allowSameOptionAcrossCategories) {
          usedInCategory.forEach((id) => usedAcross.add(id));
        }
      }

      if (!roundValid) continue;

      roundsMap[round.id] = roundSelections;
      const inc = computeAggregateIncrements(roundSelections);
      const target = roundIncrements[round.id];
      target.voterCount += 1;

      for (const [catId, optMap] of Object.entries(inc)) {
        target.categories[catId] ??= {};
        for (const [optId, delta] of Object.entries(optMap)) {
          target.categories[catId][optId] =
            (target.categories[catId][optId] ?? 0) + delta;
        }
      }
    }

    ballots.push({
      uid,
      anonymousCode,
      rounds: roundsMap,
      updatedAt: Date.now(),
    });
  }

  return { ballots, roundIncrements };
}
