import { describe, expect, it } from 'vitest';
import {
  mergeSubmissionsIntoRounds,
  parseBulkOptionsText,
  summarizeSubmissionProgress,
} from './submissions';
import type { ParticipantSubmission, RoundConfig } from './types';

const sampleRounds: RoundConfig[] = [
  {
    id: 'r1',
    title: '第一輪：紅色禮物',
    allowSameOptionAcrossCategories: false,
    options: [
      { id: 'opt-default-1', name: 'A 組 — 極簡建築師' },
      { id: 'opt-default-2', name: 'B 組 — 深夜除錯隊' },
    ],
    categories: [
      { id: 'best', label: '最佳 MVP', maxVotes: 1, allowDuplicateOption: false },
    ],
  },
  {
    id: 'r2',
    title: '第二輪：橙色禮物',
    allowSameOptionAcrossCategories: false,
    options: [{ id: 'opt-manual', name: '手工圍巾', owner: '敏敏' }],
    categories: [
      { id: 'best', label: '最佳 MVP', maxVotes: 1, allowDuplicateOption: false },
    ],
  },
];

describe('mergeSubmissionsIntoRounds', () => {
  it('replaces unowned placeholders with submitted gifts, auto-assigns owners, and preserves other manual owners', () => {
    const subs: ParticipantSubmission[] = [
      {
        uid: 'u1',
        ownerName: '阿平',
        gifts: { r1: '紅色馬克杯', r2: '橘子香氛蠟燭' },
        updatedAt: 100,
      },
      {
        uid: 'u2',
        ownerName: 'Eric',
        gifts: { r1: '辣椒醬禮盒' },
        updatedAt: 200,
      },
    ];

    const res = mergeSubmissionsIntoRounds(sampleRounds, ['敏敏'], subs, {
      shuffle: false,
    });

    expect(res.participants).toEqual(['敏敏', '阿平', 'Eric']);
    expect(res.updatedRoundCount).toBe(2);
    expect(res.importedOptionCount).toBe(3);

    expect(res.rounds[0].options.map((o) => [o.name, o.owner])).toEqual([
      ['紅色馬克杯', '阿平'],
      ['辣椒醬禮盒', 'Eric'],
    ]);
    // r2 keeps manual owner 敏敏 and adds 阿平
    expect(res.rounds[1].options.map((o) => [o.name, o.owner])).toEqual([
      ['手工圍巾', '敏敏'],
      ['橘子香氛蠟燭', '阿平'],
    ]);
  });

  it('is idempotent on re-import (updates gift name in-place without duplicating) and skips locked rounds', () => {
    const initialSubs: ParticipantSubmission[] = [
      { uid: 'u1', ownerName: '阿平', gifts: { r1: '紅杯子' }, updatedAt: 100 },
    ];
    const first = mergeSubmissionsIntoRounds(sampleRounds, ['阿平'], initialSubs, {
      shuffle: false,
    });
    const optionIdBefore = first.rounds[0].options[0].id;

    const updatedSubs: ParticipantSubmission[] = [
      {
        uid: 'u1',
        ownerName: '阿平',
        gifts: { r1: '紅色保溫杯', r2: '橘色頸枕' },
        updatedAt: 200,
      },
    ];
    const second = mergeSubmissionsIntoRounds(
      first.rounds,
      first.participants,
      updatedSubs,
      {
        shuffle: false,
        lockedRoundIds: new Set(['r2']),
      }
    );

    expect(second.rounds[0].options).toHaveLength(1);
    expect(second.rounds[0].options[0].id).toBe(optionIdBefore);
    expect(second.rounds[0].options[0].name).toBe('紅色保溫杯');
    expect(second.skippedLockedRoundCount).toBe(1);
    expect(second.rounds[1].options).toHaveLength(1);
  });
});

describe('summarizeSubmissionProgress & parseBulkOptionsText', () => {
  it('computes submitted vs missing participants and per-round counts', () => {
    const subs: ParticipantSubmission[] = [
      { uid: 'u1', ownerName: '阿平', gifts: { r1: '紅杯', r2: '橘蠟燭' } },
      { uid: 'u2', ownerName: 'Eric', gifts: { r1: '辣椒醬', r2: '' } },
    ];
    const summary = summarizeSubmissionProgress(
      ['阿平', 'Eric', '敏敏'],
      subs,
      sampleRounds
    );

    expect(summary.submittedOwners).toEqual(['阿平', 'Eric']);
    expect(summary.missingOwners).toEqual(['敏敏']);
    expect(summary.perRoundCounts).toEqual({ r1: 2, r2: 1 });
    expect(summary.totalSubmittedGifts).toBe(3);
  });

  it('splits newline and comma separated voice/bulk input cleanly', () => {
    expect(
      parseBulkOptionsText('紅色馬克杯\n造型頸枕, 保溫瓶、 行動電源 \n')
    ).toEqual(['紅色馬克杯', '造型頸枕', '保溫瓶', '行動電源']);
  });
});
