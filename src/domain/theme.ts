import type { CategoryTone, ResolvedTone } from './types';

const CORAL_KEYWORDS = [
  '最雷',
  '戰犯',
  '地雷',
  '踩雷',
  '雷',
  '最爛',
  '最差',
  '背鍋',
  '💣',
  '💩',
  'worst',
];

const AMBER_KEYWORDS = [
  '最佳',
  'mvp',
  '冠軍',
  '第一',
  '最愛',
  '最讚',
  '最棒',
  '人氣',
  '🏆',
  '👑',
  '⭐',
  'best',
];

export function resolveCategoryTone(
  label: string,
  explicitTone?: CategoryTone
): ResolvedTone {
  if (explicitTone && explicitTone !== 'auto') {
    return explicitTone;
  }
  const normalized = label.toLowerCase();
  if (CORAL_KEYWORDS.some((kw) => normalized.includes(kw))) {
    return 'coral';
  }
  if (AMBER_KEYWORDS.some((kw) => normalized.includes(kw))) {
    return 'amber';
  }
  return 'sage';
}

export interface ToneTokens {
  tone: ResolvedTone;
  dot: string;
  text: string;
  badgeBg: string;
  borderActive: string;
  surfaceActive: string;
  barFill: string;
  winnerCard: string;
}

const TONE_MAP: Record<ResolvedTone, ToneTokens> = {
  amber: {
    tone: 'amber',
    dot: 'bg-[#D4A459]',
    text: 'text-[#E3B873]',
    badgeBg: 'bg-[#D4A459]/15 border-[#D4A459]/35 text-[#E3B873]',
    borderActive: 'border-[#D4A459]/70',
    surfaceActive: 'bg-[#D4A459]/[0.09] border-[#D4A459]/65',
    barFill: 'bg-[#D4A459]',
    winnerCard: 'bg-[#26231C]/80 border-[#D4A459]/55',
  },
  coral: {
    tone: 'coral',
    dot: 'bg-[#D67A6A]',
    text: 'text-[#E59789]',
    badgeBg: 'bg-[#D67A6A]/15 border-[#D67A6A]/35 text-[#E59789]',
    borderActive: 'border-[#D67A6A]/70',
    surfaceActive: 'bg-[#D67A6A]/[0.09] border-[#D67A6A]/65',
    barFill: 'bg-[#D67A6A]',
    winnerCard: 'bg-[#261E1D]/80 border-[#D67A6A]/55',
  },
  sage: {
    tone: 'sage',
    dot: 'bg-[#74A07D]',
    text: 'text-[#92BD9A]',
    badgeBg: 'bg-[#74A07D]/15 border-[#74A07D]/35 text-[#92BD9A]',
    borderActive: 'border-[#74A07D]/70',
    surfaceActive: 'bg-[#74A07D]/[0.10] border-[#74A07D]/65',
    barFill: 'bg-[#74A07D]',
    winnerCard: 'bg-[#1E2520]/80 border-[#74A07D]/55',
  },
};

export function getToneTokens(
  label: string,
  explicitTone?: CategoryTone
): ToneTokens {
  return TONE_MAP[resolveCategoryTone(label, explicitTone)];
}
