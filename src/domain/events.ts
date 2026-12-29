import { createDefaultEventSettings, createId } from './defaults';
import type { EventRecord, EventSettings } from './types';

export function generateEventId(): string {
  return createId('evt');
}

export function sanitizeEventId(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function validateEventId(id: string): string | null {
  if (!id.trim()) {
    return '活動代碼不可為空白。';
  }
  if (id.length < 2 || id.length > 48) {
    return '活動代碼長度需介於 2 至 48 個字元之間。';
  }
  if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(id)) {
    return '活動代碼僅可使用小寫英文字母、數字與連字號（-），且不可由連字號開頭或結尾。';
  }
  return null;
}

export function resolveFallbackEventId(events: EventRecord[]): string | null {
  if (events.length === 0) return null;
  const active = events.find((e) => e.isActive);
  if (active) return active.id;

  const sorted = [...events].sort(
    (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)
  );
  return sorted[0]?.id ?? null;
}

export function extractEventIdFromLocation(
  hashSearchParams: URLSearchParams,
  windowSearch: string
): string | null {
  const fromHash = hashSearchParams.get('event')?.trim();
  if (fromHash) return fromHash;

  if (windowSearch) {
    const rootParams = new URLSearchParams(windowSearch);
    const fromRoot = rootParams.get('event')?.trim();
    if (fromRoot) return fromRoot;
  }

  return null;
}

export function buildNewEventSettings(
  eventTitle: string,
  cloneFrom?: EventSettings | null
): EventSettings {
  const title = eventTitle.trim() || '未命名活動';

  if (!cloneFrom) {
    const defaults = createDefaultEventSettings();
    return {
      ...defaults,
      eventTitle: title,
    };
  }

  return {
    eventTitle: title,
    ...(cloneFrom.theme ? { theme: cloneFrom.theme } : {}),
    ...(typeof cloneFrom.audioSfxEnabled === 'boolean'
      ? { audioSfxEnabled: cloneFrom.audioSfxEnabled }
      : {}),
    ...(typeof cloneFrom.audioBgmEnabled === 'boolean'
      ? { audioBgmEnabled: cloneFrom.audioBgmEnabled }
      : {}),
    ...(typeof cloneFrom.audioSfxVolume === 'number'
      ? { audioSfxVolume: cloneFrom.audioSfxVolume }
      : {}),
    ...(typeof cloneFrom.audioBgmVolume === 'number'
      ? { audioBgmVolume: cloneFrom.audioBgmVolume }
      : {}),
    phase: 'voting',
    currentRoundIndex: 0,
    revealMode: cloneFrom.revealMode,
    revealScope: cloneFrom.revealScope,
    revealStyle: cloneFrom.revealStyle,
    ...(cloneFrom.revealChartMode
      ? { revealChartMode: cloneFrom.revealChartMode }
      : {}),
    revealedStep: 0,
    ...(cloneFrom.participants ? { participants: [...cloneFrom.participants] } : {}),
    ...(cloneFrom.participantAvatars
      ? { participantAvatars: { ...cloneFrom.participantAvatars } }
      : {}),
    ...(typeof cloneFrom.revealGroupByOwner === 'boolean'
      ? { revealGroupByOwner: cloneFrom.revealGroupByOwner }
      : {}),
    rounds: cloneFrom.rounds.map((round) => ({
      id: createId('round'),
      title: round.title,
      allowSameOptionAcrossCategories: round.allowSameOptionAcrossCategories,
      options: round.options.map((opt) => ({
        id: createId('opt'),
        name: opt.name,
        ...(opt.owner ? { owner: opt.owner } : {}),
      })),
      categories: round.categories.map((cat) => ({
        id: createId('cat'),
        label: cat.label,
        maxVotes: cat.maxVotes,
        allowDuplicateOption: cat.allowDuplicateOption,
        ...(cat.tone ? { tone: cat.tone } : {}),
      })),
    })),
  };
}
