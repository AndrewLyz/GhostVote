import { describe, expect, it } from 'vitest';
import {
  computeAggregateIncrements,
  generateAnonymousCode,
  generateSimulatedVotes,
  isOptionLockedByOtherCategory,
  validateBallotSubmission,
  validateEventSettings,
  validateRoundConfig,
} from './voting';
import type { Ballot, EventSettings, RoundConfig } from './types';

function makeRound(overrides: Partial<RoundConfig> = {}): RoundConfig {
  return {
    id: 'round-1',
    title: '第一輪',
    allowSameOptionAcrossCategories: false,
    options: [
      { id: 'optA', name: '選項 A' },
      { id: 'optB', name: '選項 B' },
      { id: 'optC', name: '選項 C' },
    ],
    categories: [
      { id: 'best', label: '最佳 MVP', maxVotes: 1, allowDuplicateOption: false },
      { id: 'worst', label: '最雷戰犯', maxVotes: 1, allowDuplicateOption: false },
    ],
    ...overrides,
  };
}

function makeSettings(overrides: Partial<EventSettings> = {}): EventSettings {
  return {
    eventTitle: '測試活動',
    phase: 'voting',
    currentRoundIndex: 0,
    revealMode: 'step',
    revealScope: 'category',
    revealStyle: 'countdown',
    revealedStep: 0,
    rounds: [makeRound()],
    ...overrides,
  };
}

describe('generateAnonymousCode', () => {
  it('deterministically generates P-XXXX uppercase alphanumeric code from uid', () => {
    const code1 = generateAnonymousCode('firebase-uid-123456');
    const code2 = generateAnonymousCode('firebase-uid-123456');
    const code3 = generateAnonymousCode('firebase-uid-abcdef');

    expect(code1).toMatch(/^P-[0-9A-Z]{4}$/);
    expect(code1).toBe(code2);
    expect(code1).not.toBe(code3);
  });
});

describe('validateRoundConfig & validateEventSettings', () => {
  it('accepts a valid round where options satisfy cross-category exclusivity', () => {
    const errors = validateRoundConfig(makeRound());
    expect(errors).toEqual([]);
  });

  it('rejects a round when allowSameOptionAcrossCategories is false and total required votes exceed option count', () => {
    const round = makeRound({
      allowSameOptionAcrossCategories: false,
      options: [
        { id: 'optA', name: '選項 A' },
        { id: 'optB', name: '選項 B' },
      ],
      categories: [
        { id: 'best', label: '最佳', maxVotes: 2, allowDuplicateOption: false },
        { id: 'worst', label: '最雷', maxVotes: 1, allowDuplicateOption: false },
      ],
    });
    const errors = validateRoundConfig(round);
    expect(errors.length).toBeGreaterThan(0);
  });

  it('allows fewer options than sum of maxVotes when allowSameOptionAcrossCategories is true and allowDuplicateOption is true', () => {
    const round = makeRound({
      allowSameOptionAcrossCategories: true,
      options: [
        { id: 'optA', name: '選項 A' },
        { id: 'optB', name: '選項 B' },
      ],
      categories: [
        { id: 'best', label: '最佳', maxVotes: 3, allowDuplicateOption: true },
        { id: 'worst', label: '最雷', maxVotes: 2, allowDuplicateOption: true },
      ],
    });
    expect(validateRoundConfig(round)).toEqual([]);
  });

  it('rejects a category with allowDuplicateOption=false when maxVotes exceeds option count', () => {
    const round = makeRound({
      allowSameOptionAcrossCategories: true,
      options: [
        { id: 'optA', name: '選項 A' },
        { id: 'optB', name: '選項 B' },
      ],
      categories: [
        { id: 'best', label: '最佳', maxVotes: 3, allowDuplicateOption: false },
      ],
    });
    expect(validateRoundConfig(round).length).toBeGreaterThan(0);
  });

  it('rejects empty event title or empty rounds in validateEventSettings', () => {
    const errors = validateEventSettings(
      makeSettings({ eventTitle: '   ', rounds: [] })
    );
    expect(errors.length).toBeGreaterThanOrEqual(2);
  });
});

describe('isOptionLockedByOtherCategory', () => {
  it('locks option chosen in another category when allowSameOptionAcrossCategories is false', () => {
    const round = makeRound({ allowSameOptionAcrossCategories: false });
    const selections = { best: ['optA'], worst: [] };

    expect(isOptionLockedByOtherCategory(round, selections, 'worst', 'optA')).toBe(true);
    expect(isOptionLockedByOtherCategory(round, selections, 'worst', 'optB')).toBe(false);
    expect(isOptionLockedByOtherCategory(round, selections, 'best', 'optA')).toBe(false);
  });

  it('does not lock option when allowSameOptionAcrossCategories is true', () => {
    const round = makeRound({ allowSameOptionAcrossCategories: true });
    const selections = { best: ['optA'], worst: [] };

    expect(isOptionLockedByOtherCategory(round, selections, 'worst', 'optA')).toBe(false);
  });
});

describe('validateBallotSubmission', () => {
  it('accepts a valid submission during voting phase for current round', () => {
    const settings = makeSettings();
    const result = validateBallotSubmission(settings, 'round-1', null, {
      best: ['optA'],
      worst: ['optC'],
    });
    expect(result).toEqual({ valid: true });
  });

  it('rejects when phase is not voting', () => {
    const settings = makeSettings({ phase: 'closed' });
    const result = validateBallotSubmission(settings, 'round-1', null, {
      best: ['optA'],
      worst: ['optC'],
    });
    expect(result.valid).toBe(false);
  });

  it('rejects when submitting to a non-current round', () => {
    const settings = makeSettings({
      currentRoundIndex: 0,
      rounds: [makeRound({ id: 'round-1' }), makeRound({ id: 'round-2' })],
    });
    const result = validateBallotSubmission(settings, 'round-2', null, {
      best: ['optA'],
      worst: ['optC'],
    });
    expect(result.valid).toBe(false);
  });

  it('rejects double voting in the same round', () => {
    const settings = makeSettings();
    const existingBallot: Ballot = {
      uid: 'u1',
      anonymousCode: 'P-1234',
      rounds: { 'round-1': { best: ['optA'], worst: ['optB'] } },
    };
    const result = validateBallotSubmission(settings, 'round-1', existingBallot, {
      best: ['optA'],
      worst: ['optC'],
    });
    expect(result.valid).toBe(false);
  });

  it('requires exact maxVotes per category (rejects under-voting and over-voting)', () => {
    const settings = makeSettings({
      rounds: [
        makeRound({
          categories: [
            { id: 'best', label: '最佳', maxVotes: 2, allowDuplicateOption: false },
          ],
        }),
      ],
    });

    expect(
      validateBallotSubmission(settings, 'round-1', null, { best: ['optA'] }).valid
    ).toBe(false);
    expect(
      validateBallotSubmission(settings, 'round-1', null, {
        best: ['optA', 'optB', 'optC'],
      }).valid
    ).toBe(false);
    expect(
      validateBallotSubmission(settings, 'round-1', null, {
        best: ['optA', 'optB'],
      }).valid
    ).toBe(true);
  });

  it('enforces allowDuplicateOption=false and allows duplicates when true', () => {
    const noDupSettings = makeSettings({
      rounds: [
        makeRound({
          categories: [
            { id: 'best', label: '最佳', maxVotes: 2, allowDuplicateOption: false },
          ],
        }),
      ],
    });
    expect(
      validateBallotSubmission(noDupSettings, 'round-1', null, {
        best: ['optA', 'optA'],
      }).valid
    ).toBe(false);

    const dupSettings = makeSettings({
      rounds: [
        makeRound({
          categories: [
            { id: 'best', label: '最佳', maxVotes: 2, allowDuplicateOption: true },
          ],
        }),
      ],
    });
    expect(
      validateBallotSubmission(dupSettings, 'round-1', null, {
        best: ['optA', 'optA'],
      }).valid
    ).toBe(true);
  });

  it('enforces allowSameOptionAcrossCategories=false and permits overlap when true', () => {
    const strictSettings = makeSettings({
      rounds: [makeRound({ allowSameOptionAcrossCategories: false })],
    });
    expect(
      validateBallotSubmission(strictSettings, 'round-1', null, {
        best: ['optA'],
        worst: ['optA'],
      }).valid
    ).toBe(false);

    const relaxedSettings = makeSettings({
      rounds: [makeRound({ allowSameOptionAcrossCategories: true })],
    });
    expect(
      validateBallotSubmission(relaxedSettings, 'round-1', null, {
        best: ['optA'],
        worst: ['optA'],
      }).valid
    ).toBe(true);
  });
});

describe('computeAggregateIncrements', () => {
  it('tallies duplicate votes per category and option accurately', () => {
    const increments = computeAggregateIncrements({
      best: ['optA', 'optA', 'optB'],
      worst: ['optC'],
    });
    expect(increments).toEqual({
      best: { optA: 2, optB: 1 },
      worst: { optC: 1 },
    });
  });
});

describe('generateSimulatedVotes', () => {
  it('produces valid ballots respecting cross-category exclusivity and matching aggregate totals', () => {
    const settings = makeSettings();
    const { ballots, roundIncrements } = generateSimulatedVotes(settings, 15);

    expect(ballots).toHaveLength(15);
    expect(roundIncrements['round-1'].voterCount).toBe(15);

    for (const b of ballots) {
      const check = validateBallotSubmission(
        settings,
        'round-1',
        null,
        b.rounds['round-1']
      );
      expect(check.valid).toBe(true);
    }

    const totalBest = Object.values(
      roundIncrements['round-1'].categories.best
    ).reduce((sum, n) => sum + n, 0);
    expect(totalBest).toBe(15);
  });
});
