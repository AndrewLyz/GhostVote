import type { CategoryTone, EventTheme, ResolvedTone } from './types';

export interface EventThemeMeta {
  id: EventTheme;
  name: string;
  tagline: string;
  description: string;
  /** Preview swatches for Admin selector card: [bg, card, accent1, accent2, ink] */
  swatches: {
    canvas: string;
    card: string;
    accent1: string;
    accent2: string;
    ink: string;
    border: string;
  };
  themeColor: string;
  confettiEnabled: boolean;
}

export const EVENT_THEMES: EventThemeMeta[] = [
  {
    id: 'minimal',
    name: '簡約科技',
    tagline: 'Minimal · Default',
    description: '深炭灰無印風 × 毛玻璃質感，克制沉穩、聚焦票數資訊。',
    swatches: {
      canvas: '#131312',
      card: '#1E1E1C',
      accent1: '#74A07D',
      accent2: '#D4A459',
      ink: '#EEEDE8',
      border: 'rgba(255,255,255,0.16)',
    },
    themeColor: '#131312',
    confettiEnabled: false,
  },
  {
    id: 'party',
    name: '歡樂派對',
    tagline: 'Neubrutalism · Party',
    description: '高飽和暖亮漸層 × 粗墨黑框與硬陰影，搭配冠軍彩帶噴射與彈跳回饋。',
    swatches: {
      canvas: 'linear-gradient(135deg, #FFF3B0 0%, #FFB5A7 52%, #A0E7E5 100%)',
      card: '#FFFDF7',
      accent1: '#FF4D6D',
      accent2: '#FFD60A',
      ink: '#18181B',
      border: '#18181B',
    },
    themeColor: '#FFE599',
    confettiEnabled: true,
  },
  {
    id: 'neon',
    name: '霓虹夜店',
    tagline: 'Cyber · Neon Night',
    description: '深紫夜幕 × 電光青與霓虹桃紅發光粗框，暗場尾牙與跨年投影最吸睛。',
    swatches: {
      canvas: 'linear-gradient(135deg, #0D0620 0%, #1B0B3A 55%, #07192E 100%)',
      card: '#160E2E',
      accent1: '#00F0FF',
      accent2: '#FF2E93',
      ink: '#F8F7FF',
      border: '#00F0FF',
    },
    themeColor: '#0D0620',
    confettiEnabled: true,
  },
];

export function resolveEventTheme(raw: unknown): EventTheme {
  if (raw === 'party' || raw === 'neon' || raw === 'minimal') {
    return raw;
  }
  return 'minimal';
}

export function getEventThemeMeta(theme: EventTheme): EventThemeMeta {
  return EVENT_THEMES.find((t) => t.id === theme) ?? EVENT_THEMES[0];
}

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
    dot: 'bg-[var(--tone-amber)]',
    text: 'text-[var(--tone-amber-text)]',
    badgeBg:
      'bg-[var(--tone-amber-badge-bg)] border-[var(--tone-amber-border)] text-[var(--tone-amber-badge-text)]',
    borderActive: 'border-[var(--tone-amber-border-strong)]',
    surfaceActive:
      'bg-[var(--tone-amber-surface)] border-[var(--tone-amber-border-strong)]',
    barFill: 'bg-[var(--tone-amber-bar)]',
    winnerCard:
      'bg-[var(--tone-amber-winner-bg)] border-[var(--tone-amber-border-strong)]',
  },
  coral: {
    tone: 'coral',
    dot: 'bg-[var(--tone-coral)]',
    text: 'text-[var(--tone-coral-text)]',
    badgeBg:
      'bg-[var(--tone-coral-badge-bg)] border-[var(--tone-coral-border)] text-[var(--tone-coral-badge-text)]',
    borderActive: 'border-[var(--tone-coral-border-strong)]',
    surfaceActive:
      'bg-[var(--tone-coral-surface)] border-[var(--tone-coral-border-strong)]',
    barFill: 'bg-[var(--tone-coral-bar)]',
    winnerCard:
      'bg-[var(--tone-coral-winner-bg)] border-[var(--tone-coral-border-strong)]',
  },
  sage: {
    tone: 'sage',
    dot: 'bg-[var(--tone-sage)]',
    text: 'text-[var(--tone-sage-text)]',
    badgeBg:
      'bg-[var(--tone-sage-badge-bg)] border-[var(--tone-sage-border)] text-[var(--tone-sage-badge-text)]',
    borderActive: 'border-[var(--tone-sage-border-strong)]',
    surfaceActive:
      'bg-[var(--tone-sage-surface)] border-[var(--tone-sage-border-strong)]',
    barFill: 'bg-[var(--tone-sage-bar)]',
    winnerCard:
      'bg-[var(--tone-sage-winner-bg)] border-[var(--tone-sage-border-strong)]',
  },
};

export function getToneTokens(
  label: string,
  explicitTone?: CategoryTone
): ToneTokens {
  return TONE_MAP[resolveCategoryTone(label, explicitTone)];
}
