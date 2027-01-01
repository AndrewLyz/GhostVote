import { describe, expect, it } from 'vitest';
import {
  disambiguateDuplicateOptionNames,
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
    expect(res.rounds[1].options.map((o) => [o.name, o.owner])).toEqual([
      ['手工圍巾', '敏敏'],
      ['橘子香氛蠟燭', '阿平'],
    ]);
  });

  it('never stacks duplicate options on repeated imports, even if a participant renames themselves', () => {
    const firstSubs: ParticipantSubmission[] = [
      { uid: 'u1', ownerName: '自己', gifts: { r1: '洗衣球' }, updatedAt: 100 },
    ];
    const first = mergeSubmissionsIntoRounds(sampleRounds, [], firstSubs, {
      shuffle: false,
    });
    expect(first.rounds[0].options).toHaveLength(1);
    const originalId = first.rounds[0].options[0].id;

    // Same device renames themselves from "自己" -> "阿平" and edits gift
    const renamedSubs: ParticipantSubmission[] = [
      { uid: 'u1', ownerName: '阿平', gifts: { r1: '高級洗衣球' }, updatedAt: 200 },
    ];
    const second = mergeSubmissionsIntoRounds(
      first.rounds,
      first.participants,
      renamedSubs,
      { shuffle: false }
    );

    expect(second.rounds[0].options).toHaveLength(1);
    expect(second.rounds[0].options[0].id).toBe(originalId);
    expect(second.rounds[0].options[0].name).toBe('高級洗衣球');
    expect(second.rounds[0].options[0].owner).toBe('阿平');

    // Re-importing a 3rd time with identical data stays length 1
    const third = mergeSubmissionsIntoRounds(
      second.rounds,
      second.participants,
      renamedSubs,
      { shuffle: false }
    );
    expect(third.rounds[0].options).toHaveLength(1);
  });

  it('updates matched option names in-place even on locked rounds without adding new options', () => {
    const subs: ParticipantSubmission[] = [
      {
        uid: 'u1',
        ownerName: '敏敏',
        gifts: { r2: '高級手工圍巾' },
        updatedAt: null, // pending serverTimestamp should win as newest
      },
      {
        uid: 'u2',
        ownerName: '阿平',
        gifts: { r1: '紅色保溫杯', r2: '橘色頸枕' },
        updatedAt: 200,
      },
    ];
    const res = mergeSubmissionsIntoRounds(sampleRounds, ['敏敏', '阿平'], subs, {
      shuffle: false,
      lockedRoundIds: new Set(['r2']),
    });
    // r2 stays at 1 option (does not add 阿平), but updates 敏敏's existing option name in-place!
    expect(res.rounds[1].options).toHaveLength(1);
    expect(res.rounds[1].options[0].id).toBe('opt-manual');
    expect(res.rounds[1].options[0].name).toBe('高級手工圍巾');
  });

  it('automatically disambiguates duplicate gift names with #1, #2 without double-tagging on re-import', () => {
    const subs: ParticipantSubmission[] = [
      { uid: 'u1', ownerName: '阿平', gifts: { r1: '保溫杯' }, updatedAt: 100 },
      { uid: 'u2', ownerName: 'Eric', gifts: { r1: '保溫杯' }, updatedAt: 200 },
      { uid: 'u3', ownerName: '敏敏', gifts: { r1: '馬克杯' }, updatedAt: 300 },
    ];

    const first = mergeSubmissionsIntoRounds(sampleRounds, [], subs, {
      shuffle: false,
    });
    expect(first.rounds[0].options.map((o) => o.name)).toEqual([
      '保溫杯 #1',
      '保溫杯 #2',
      '馬克杯',
    ]);

    // Re-importing should NOT produce "保溫杯 #1 #1"
    const second = mergeSubmissionsIntoRounds(
      first.rounds,
      first.participants,
      subs,
      { shuffle: false }
    );
    expect(second.rounds[0].options.map((o) => o.name)).toEqual([
      '保溫杯 #1',
      '保溫杯 #2',
      '馬克杯',
    ]);
  });
});

describe('disambiguateDuplicateOptionNames & summarizeSubmissionProgress', () => {
  it('leaves unique names untouched and numbers duplicates cleanly', () => {
    const res = disambiguateDuplicateOptionNames([
      { id: '1', name: '衛生紙' },
      { id: '2', name: '水壺' },
      { id: '3', name: '衛生紙' },
    ]);
    expect(res.map((o) => o.name)).toEqual(['衛生紙 #1', '水壺', '衛生紙 #2']);
  });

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
