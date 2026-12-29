import { describe, expect, it } from 'vitest';
import {
  buildBallotTableRows,
  buildCrossAnalysis,
  exportBallotsToCsv,
} from './analytics';
import type { Ballot, EventSettings } from './types';

const settings: EventSettings = {
  eventTitle: '年度票選',
  phase: 'revealed',
  currentRoundIndex: 1,
  revealMode: 'all',
  revealScope: 'all',
  revealStyle: 'countdown',
  revealedStep: 3,
  rounds: [
    {
      id: 'round-1',
      title: '第一輪',
      allowSameOptionAcrossCategories: false,
      options: [
        { id: 'optA', name: '選項 A' },
        { id: 'optB', name: '選項 B' },
        { id: 'optC', name: '選項 C' },
      ],
      categories: [
        { id: 'best', label: '最佳', maxVotes: 2, allowDuplicateOption: true },
        { id: 'worst', label: '最雷', maxVotes: 1, allowDuplicateOption: false },
      ],
    },
    {
      id: 'round-2',
      title: '第二輪',
      allowSameOptionAcrossCategories: false,
      options: [
        { id: 'optA', name: '選項 A' },
        { id: 'optB', name: '選項 B' },
      ],
      categories: [
        { id: 'mvp', label: '總冠軍', maxVotes: 1, allowDuplicateOption: false },
      ],
    },
  ],
};

const ballots: Ballot[] = [
  {
    uid: 'u1',
    anonymousCode: 'P-1111',
    rounds: {
      'round-1': { best: ['optA', 'optA'], worst: ['optC'] },
      'round-2': { mvp: ['optB'] },
    },
    updatedAt: 1000,
  },
  {
    uid: 'u2',
    anonymousCode: 'P-2222',
    rounds: {
      'round-1': { best: ['optA', 'optB'], worst: ['optC'] },
      // skipped round-2
    },
    updatedAt: 2000,
  },
  {
    uid: 'u3',
    anonymousCode: 'P-3333',
    rounds: {
      'round-1': { best: ['optB', 'optB'], worst: ['optA'] },
      'round-2': { mvp: ['optA'] },
    },
    updatedAt: 3000,
  },
];

describe('buildBallotTableRows', () => {
  it('maps each voter across all rounds and shows dash for skipped rounds', () => {
    const { columns, rows } = buildBallotTableRows(settings, ballots);
    expect(columns.map((c) => c.header)).toEqual([
      'R1-最佳',
      'R1-最雷',
      'R2-總冠軍',
    ]);
    expect(rows).toHaveLength(3);

    const p1 = rows.find((r) => r.anonymousCode === 'P-1111');
    expect(p1?.cells).toEqual(['選項 A ×2', '選項 C', '選項 B']);

    const p2 = rows.find((r) => r.anonymousCode === 'P-2222');
    expect(p2?.cells).toEqual(['選項 A、選項 B', '選項 C', '—']);
  });
});

describe('buildCrossAnalysis', () => {
  it('counts unique voters in the cohort and aggregates their votes across all other categories', () => {
    const analysis = buildCrossAnalysis(settings, ballots, {
      roundId: 'round-1',
      categoryId: 'best',
      optionId: 'optA',
    });

    // u1 voted optA twice, u2 voted optA once -> cohort size is 2 unique voters
    expect(analysis.cohortVoterCount).toBe(2);
    expect(analysis.cohortCodes).toEqual(['P-1111', 'P-2222']);

    // Should exclude the filter's own (round-1, best) and show (round-1, worst) & (round-2, mvp)
    expect(analysis.distributions).toHaveLength(2);

    const r1Worst = analysis.distributions.find(
      (d) => d.roundId === 'round-1' && d.categoryId === 'worst'
    );
    expect(r1Worst?.totalVotes).toBe(2);
    expect(r1Worst?.items[0]).toMatchObject({
      optionId: 'optC',
      votes: 2,
      percentage: 100,
    });

    const r2Mvp = analysis.distributions.find(
      (d) => d.roundId === 'round-2' && d.categoryId === 'mvp'
    );
    expect(r2Mvp?.totalVotes).toBe(1);
    expect(r2Mvp?.items[0]).toMatchObject({
      optionId: 'optB',
      votes: 1,
      percentage: 100,
    });
  });
});

describe('exportBallotsToCsv', () => {
  it('exports UTF-8 BOM CSV with escaped values', () => {
    const csv = exportBallotsToCsv(settings, ballots);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).trim().split('\n');
    expect(lines[0]).toBe('匿名代號,R1-最佳,R1-最雷,R2-總冠軍');
    expect(lines[1]).toContain('P-1111');
    expect(lines[2]).toContain('P-2222');
    expect(lines[2]).toContain('—');
  });

  it('appends option owner name in ballot table and CSV when owner is assigned', () => {
    const blindSettings: EventSettings = {
      ...settings,
      rounds: [
        {
          ...settings.rounds[0],
          options: [
            { id: 'optA', name: '神秘紅盒', owner: '敏敏' },
            { id: 'optB', name: '草莓抱枕', owner: '彥竹' },
            { id: 'optC', name: '神秘小包' },
          ],
        },
      ],
    };
    const { rows } = buildBallotTableRows(blindSettings, [ballots[0]]);
    expect(rows[0].cells).toEqual(['神秘紅盒 (敏敏) ×2', '神秘小包']);
  });
});
