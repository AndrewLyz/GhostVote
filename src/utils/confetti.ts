import confetti from 'canvas-confetti';
import type { EventTheme } from '../domain/types';
import { getEventThemeMeta } from '../domain/theme';

const PARTY_COLORS = [
  '#FF4D6D',
  '#FFD60A',
  '#00BBF9',
  '#9B5DE5',
  '#00F5D4',
  '#FF8500',
];

const NEON_COLORS = [
  '#00F0FF',
  '#FF2E93',
  '#FFE600',
  '#A855F7',
  '#22F59E',
];

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getPalette(theme: EventTheme): string[] {
  return theme === 'neon' ? NEON_COLORS : PARTY_COLORS;
}

function canFire(theme: EventTheme): boolean {
  return getEventThemeMeta(theme).confettiEnabled && !prefersReducedMotion();
}

/** Dual-cannon celebration for projector winner reveal */
export function fireWinnerConfetti(theme: EventTheme): void {
  if (!canFire(theme)) return;
  const colors = getPalette(theme);

  confetti({
    particleCount: 55,
    angle: 60,
    spread: 62,
    origin: { x: 0.04, y: 0.68 },
    colors,
    scalar: 1.05,
    ticks: 220,
    disableForReducedMotion: true,
  });

  confetti({
    particleCount: 55,
    angle: 120,
    spread: 62,
    origin: { x: 0.96, y: 0.68 },
    colors,
    scalar: 1.05,
    ticks: 220,
    disableForReducedMotion: true,
  });

  window.setTimeout(() => {
    confetti({
      particleCount: 38,
      spread: 85,
      origin: { x: 0.5, y: 0.32 },
      colors,
      scalar: 0.95,
      ticks: 180,
      disableForReducedMotion: true,
    });
  }, 240);
}

/** Lighter celebratory burst for stage/round transitions on projector */
export function fireStageConfetti(theme: EventTheme): void {
  if (!canFire(theme)) return;
  const colors = getPalette(theme);

  confetti({
    particleCount: 34,
    spread: 72,
    origin: { x: 0.5, y: 0.25 },
    colors,
    scalar: 0.9,
    ticks: 150,
    disableForReducedMotion: true,
  });
}

/** Lightweight, mobile-friendly burst when a voter submits their round ballot */
export function fireVoteSuccessConfetti(theme: EventTheme): void {
  if (!canFire(theme)) return;
  const colors = getPalette(theme);

  confetti({
    particleCount: 42,
    spread: 68,
    origin: { x: 0.5, y: 0.72 },
    colors,
    scalar: 0.85,
    ticks: 140,
    disableForReducedMotion: true,
  });
}
