import { createId } from './defaults';
import type {
  OptionItem,
  ParticipantSubmission,
  RoundConfig,
} from './types';

function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface MergeSubmissionsResult {
  rounds: RoundConfig[];
  participants: string[];
  importedOptionCount: number;
  updatedRoundCount: number;
  skippedLockedRoundCount: number;
}

/**
 * Merges secret participant submissions into each unlocked round's `options`
 * while automatically assigning `owner` and optionally shuffling option order per round
 * so voters cannot guess owners by position.
 *
 * Idempotent: re-importing updates existing options matched by `owner` instead of duplicating.
 */
export function mergeSubmissionsIntoRounds(
  rounds: RoundConfig[],
  existingParticipants: string[],
  submissions: ParticipantSubmission[],
  options?: {
    shuffle?: boolean;
    lockedRoundIds?: Set<string>;
    rng?: () => number;
  }
): MergeSubmissionsResult {
  const shouldShuffle = options?.shuffle ?? true;
  const lockedRoundIds = options?.lockedRoundIds ?? new Set<string>();
  const rng = options?.rng ?? Math.random;

  // Deduplicate submissions by trimmed ownerName (latest updatedAt wins)
  const sortedSubs = [...submissions].sort(
    (a, b) => (a.updatedAt ?? 0) - (b.updatedAt ?? 0)
  );
  const byOwner = new Map<string, ParticipantSubmission>();
  for (const sub of sortedSubs) {
    const owner = sub.ownerName.trim();
    if (!owner) continue;
    byOwner.set(owner, { ...sub, ownerName: owner });
  }

  const participantSet = new Set(
    existingParticipants.map((p) => p.trim()).filter(Boolean)
  );
  const nextParticipants = Array.from(participantSet);
  for (const owner of byOwner.keys()) {
    if (!participantSet.has(owner)) {
      participantSet.add(owner);
      nextParticipants.push(owner);
    }
  }

  let importedOptionCount = 0;
  let updatedRoundCount = 0;
  let skippedLockedRoundCount = 0;

  const nextRounds = rounds.map((round) => {
    // Collect submitted gifts for this specific round
    const submittedForRound: Array<{ owner: string; giftName: string }> = [];
    for (const [owner, sub] of byOwner.entries()) {
      const giftName = sub.gifts[round.id]?.trim();
      if (giftName) {
        submittedForRound.push({ owner, giftName });
      }
    }

    if (submittedForRound.length === 0) {
      return round;
    }

    if (lockedRoundIds.has(round.id)) {
      skippedLockedRoundCount += 1;
      return round;
    }

    updatedRoundCount += 1;

    // Preserve existing options that aren't placeholder defaults or update matched owners in-place
    const submittedOwnerSet = new Set(submittedForRound.map((s) => s.owner));
    const existingByOwner = new Map<string, OptionItem>();
    const manualOptions: OptionItem[] = [];

    for (const opt of round.options) {
      const trimmedOwner = opt.owner?.trim();
      if (trimmedOwner && submittedOwnerSet.has(trimmedOwner)) {
        existingByOwner.set(trimmedOwner, opt);
      } else if (trimmedOwner) {
        // Keep options manually assigned to other owners
        manualOptions.push(opt);
      }
      // Note: unowned default placeholder options are replaced when submissions exist for this round
    }

    const mergedOptions: OptionItem[] = [...manualOptions];
    for (const { owner, giftName } of submittedForRound) {
      importedOptionCount += 1;
      const existing = existingByOwner.get(owner);
      if (existing) {
        mergedOptions.push({
          ...existing,
          name: giftName,
          owner,
        });
      } else {
        mergedOptions.push({
          id: createId('opt'),
          name: giftName,
          owner,
        });
      }
    }

    return {
      ...round,
      options: shouldShuffle
        ? shuffleArray(mergedOptions, rng)
        : mergedOptions,
    };
  });

  return {
    rounds: nextRounds,
    participants: nextParticipants,
    importedOptionCount,
    updatedRoundCount,
    skippedLockedRoundCount,
  };
}

export interface SubmissionProgressSummary {
  submittedOwners: string[];
  missingOwners: string[];
  perRoundCounts: Record<string, number>;
  totalSubmittedGifts: number;
}

export function summarizeSubmissionProgress(
  participants: string[],
  submissions: ParticipantSubmission[],
  rounds: RoundConfig[]
): SubmissionProgressSummary {
  const submittedOwnerSet = new Set<string>();
  const perRoundCounts: Record<string, number> = {};
  for (const r of rounds) {
    perRoundCounts[r.id] = 0;
  }

  let totalSubmittedGifts = 0;
  for (const sub of submissions) {
    const owner = sub.ownerName.trim();
    if (!owner) continue;
    let hasAnyGift = false;
    for (const r of rounds) {
      if (sub.gifts[r.id]?.trim()) {
        perRoundCounts[r.id] = (perRoundCounts[r.id] ?? 0) + 1;
        totalSubmittedGifts += 1;
        hasAnyGift = true;
      }
    }
    if (hasAnyGift) {
      submittedOwnerSet.add(owner);
    }
  }

  const submittedOwners = Array.from(submittedOwnerSet);
  const missingOwners = participants.filter(
    (p) => !submittedOwnerSet.has(p.trim())
  );

  return {
    submittedOwners,
    missingOwners,
    perRoundCounts,
    totalSubmittedGifts,
  };
}

/**
 * Splits multi-line or comma-separated bulk text (e.g. from mobile voice dictation)
 * into clean candidate option names.
 */
export function parseBulkOptionsText(rawText: string): string[] {
  return rawText
    .split(/[\n,，、]+/)
    .map((line) => line.trim())
    .filter(Boolean);
}
