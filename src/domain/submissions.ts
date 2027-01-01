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

/** Strips any previously appended ` #1`, ` #2` suffix so re-imports never double-tag. */
export function stripDuplicateSuffix(name: string): string {
  return name.trim().replace(/\s+#\d+$/, '').trim();
}

/**
 * Automatically disambiguates identical gift/option names within the same round
 * by appending ` #1`, ` #2`, ... in display order (after shuffling so owners stay secret).
 */
export function disambiguateDuplicateOptionNames(
  options: OptionItem[]
): OptionItem[] {
  const baseNames = options.map((opt) => stripDuplicateSuffix(opt.name));
  const counts = new Map<string, number>();

  for (const base of baseNames) {
    const key = base.toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const seen = new Map<string, number>();
  return options.map((opt, idx) => {
    const base = baseNames[idx];
    const key = base.toLowerCase();
    if ((counts.get(key) ?? 0) <= 1) {
      return { ...opt, name: base };
    }
    const seq = (seen.get(key) ?? 0) + 1;
    seen.set(key, seq);
    return {
      ...opt,
      name: `${base} #${seq}`,
    };
  });
}

export interface MergeSubmissionsResult {
  rounds: RoundConfig[];
  participants: string[];
  importedOptionCount: number;
  updatedRoundCount: number;
  skippedLockedRoundCount: number;
}

/**
 * Merges secret participant submissions into each unlocked round's `options`:
 * - Tracks `submissionUid` so re-importing is 100% idempotent even if a participant
 *   renames themselves, edits their gift, or has their submission deleted.
 * - Shuffles option order per round to prevent guessing owners by position.
 * - Disambiguates duplicate gift names (`保溫杯 #1`, `保溫杯 #2`) after shuffling.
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

  // Deduplicate by trimmed ownerName (latest updatedAt wins; pending null timestamp is newest!)
  const sortedSubs = [...submissions].sort(
    (a, b) =>
      (a.updatedAt ?? Number.MAX_SAFE_INTEGER) -
      (b.updatedAt ?? Number.MAX_SAFE_INTEGER)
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
    const submittedForRound: Array<{
      uid: string;
      owner: string;
      giftName: string;
    }> = [];
    for (const [owner, sub] of byOwner.entries()) {
      const giftName = stripDuplicateSuffix(sub.gifts[round.id] ?? '');
      if (giftName) {
        submittedForRound.push({ uid: sub.uid, owner, giftName });
      }
    }

    const hadSubmissionOptions = round.options.some((o) =>
      Boolean(o.submissionUid)
    );

    if (submittedForRound.length === 0 && !hadSubmissionOptions) {
      return round;
    }

    if (lockedRoundIds.has(round.id)) {
      // Round already has votes: safely update matched option names/owners in-place
      // without changing option IDs, adding/removing options, or shuffling!
      const subByUid = new Map(submittedForRound.map((s) => [s.uid, s]));
      const subByOwner = new Map(submittedForRound.map((s) => [s.owner, s]));
      let touched = false;

      const updatedOptions = round.options.map((opt) => {
        const matched =
          (opt.submissionUid ? subByUid.get(opt.submissionUid) : undefined) ??
          (opt.owner ? subByOwner.get(opt.owner.trim()) : undefined);
        if (!matched) return opt;
        touched = true;
        importedOptionCount += 1;
        return {
          ...opt,
          name: matched.giftName,
          owner: matched.owner,
          submissionUid: matched.uid,
        };
      });

      if (touched) {
        updatedRoundCount += 1;
        return {
          ...round,
          options: disambiguateDuplicateOptionNames(updatedOptions),
        };
      }
      skippedLockedRoundCount += 1;
      return round;
    }

    updatedRoundCount += 1;

    const submittedOwnerSet = new Set(submittedForRound.map((s) => s.owner));
    const existingByUid = new Map<string, OptionItem>();
    const existingByOwner = new Map<string, OptionItem>();
    const manualOptions: OptionItem[] = [];

    for (const opt of round.options) {
      if (opt.submissionUid) {
        // Previously imported from a submission: managed strictly by latest submissions list
        existingByUid.set(opt.submissionUid, opt);
        continue;
      }

      const trimmedOwner = opt.owner?.trim();
      if (trimmedOwner && submittedOwnerSet.has(trimmedOwner)) {
        // Legacy option matching a current submitter's owner: adopt it in-place
        existingByOwner.set(trimmedOwner, opt);
      } else if (trimmedOwner) {
        // Manually added option owned by someone outside submissions: preserve
        manualOptions.push(opt);
      }
      // Unowned default placeholder options are replaced once submissions are imported
    }

    const mergedOptions: OptionItem[] = [...manualOptions];
    for (const { uid, owner, giftName } of submittedForRound) {
      importedOptionCount += 1;
      const existing = existingByUid.get(uid) ?? existingByOwner.get(owner);
      if (existing) {
        mergedOptions.push({
          ...existing,
          name: giftName,
          owner,
          submissionUid: uid,
        });
      } else {
        mergedOptions.push({
          id: createId('opt'),
          name: giftName,
          owner,
          submissionUid: uid,
        });
      }
    }

    const ordered = shouldShuffle
      ? shuffleArray(mergedOptions, rng)
      : mergedOptions;

    return {
      ...round,
      options: disambiguateDuplicateOptionNames(ordered),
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
