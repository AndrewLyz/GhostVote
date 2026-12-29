import { describe, expect, it } from 'vitest';
import {
  buildNewEventSettings,
  extractEventIdFromLocation,
  resolveFallbackEventId,
  sanitizeEventId,
  validateEventId,
} from './events';
import type { EventRecord } from './types';

function makeEvent(overrides: Partial<EventRecord> = {}): EventRecord {
  return {
    id: 'evt-1',
    eventTitle: '活動一',
    isActive: false,
    createdAt: 1000,
    updatedAt: 1000,
    phase: 'voting',
    currentRoundIndex: 0,
    revealMode: 'step',
    revealScope: 'combined-category',
    revealStyle: 'tally',
    revealedStep: 0,
    rounds: [
      {
        id: 'r1',
        title: '第一輪',
        allowSameOptionAcrossCategories: false,
        options: [
          { id: 'o1', name: '敏敏' },
          { id: 'o2', name: '彥竹' },
        ],
        categories: [
          {
            id: 'c1',
            label: '🏆 最佳 MVP',
            maxVotes: 1,
            allowDuplicateOption: false,
            tone: 'amber',
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe('sanitizeEventId & validateEventId', () => {
  it('sanitizes input to lowercase URL-safe slug', () => {
    expect(sanitizeEventId('  NY 2026!@#  ')).toBe('ny-2026');
    expect(sanitizeEventId('Event_Test--01')).toBe('event-test-01');
  });

  it('validates eventId length and allowed characters', () => {
    expect(validateEventId('ny2026')).toBeNull();
    expect(validateEventId('evt-a3f9k2')).toBeNull();
    expect(validateEventId('a')).not.toBeNull();
    expect(validateEventId('bad/id')).not.toBeNull();
  });
});

describe('resolveFallbackEventId', () => {
  it('prefers the event marked isActive=true', () => {
    const events = [
      makeEvent({ id: 'evt-new', isActive: false, createdAt: 3000 }),
      makeEvent({ id: 'evt-active', isActive: true, createdAt: 1000 }),
      makeEvent({ id: 'evt-mid', isActive: false, createdAt: 2000 }),
    ];
    expect(resolveFallbackEventId(events)).toBe('evt-active');
  });

  it('falls back to the most recently created event when none is active', () => {
    const events = [
      makeEvent({ id: 'evt-old', isActive: false, createdAt: 1000 }),
      makeEvent({ id: 'evt-newest', isActive: false, createdAt: 5000 }),
      makeEvent({ id: 'evt-mid', isActive: false, createdAt: 2000 }),
    ];
    expect(resolveFallbackEventId(events)).toBe('evt-newest');
  });

  it('returns null when event list is empty', () => {
    expect(resolveFallbackEventId([])).toBeNull();
  });
});

describe('extractEventIdFromLocation', () => {
  it('reads event param from HashRouter search params first, then window.location.search', () => {
    expect(
      extractEventIdFromLocation(new URLSearchParams('event=ny2026'), '')
    ).toBe('ny2026');

    expect(
      extractEventIdFromLocation(new URLSearchParams(''), '?event=from-root')
    ).toBe('from-root');

    expect(
      extractEventIdFromLocation(
        new URLSearchParams('event=from-hash'),
        '?event=from-root'
      )
    ).toBe('from-hash');

    expect(
      extractEventIdFromLocation(new URLSearchParams(''), '')
    ).toBeNull();
  });
});

describe('buildNewEventSettings', () => {
  it('clones rounds with fresh IDs from source event and resets phase to voting round 0', () => {
    const source = makeEvent({
      phase: 'revealed',
      currentRoundIndex: 2,
      revealedStep: 4,
    });
    const next = buildNewEventSettings('2027 跨年活動', source);

    expect(next.eventTitle).toBe('2027 跨年活動');
    expect(next.phase).toBe('voting');
    expect(next.currentRoundIndex).toBe(0);
    expect(next.revealedStep).toBe(0);
    expect(next.rounds).toHaveLength(1);
    expect(next.rounds[0].id).not.toBe(source.rounds[0].id);
    expect(next.rounds[0].options[0].id).not.toBe(source.rounds[0].options[0].id);
    expect(next.rounds[0].options.map((o) => o.name)).toEqual(['敏敏', '彥竹']);
    expect(next.rounds[0].categories[0].tone).toBe('amber');
  });

  it('creates default template rounds when no source event is provided', () => {
    const next = buildNewEventSettings('全新活動');
    expect(next.eventTitle).toBe('全新活動');
    expect(next.rounds.length).toBeGreaterThanOrEqual(1);
  });
});
