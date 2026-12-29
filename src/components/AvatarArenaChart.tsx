import { useEffect, useMemo, useRef, useState } from 'react';
import { Bomb, Crown, Flame, Sparkles, Zap } from 'lucide-react';
import {
  ARENA_TOP_LIMIT,
  buildArenaLayout,
  partitionArenaCandidates,
  type ArenaCandidateLayout,
  type ArenaStage,
} from '../domain/avatarArena';
import { getToneTokens } from '../domain/theme';
import type { CategoryTone, RankedOptionResult } from '../domain/types';
import { resolveAvatarUrl } from '../utils/avatarImage';
import { ParticipantAvatar } from './ParticipantAvatar';

interface AvatarArenaChartProps {
  items: RankedOptionResult[];
  size?: 'compact' | 'projector';
  animationKey?: string;
  liveTally?: boolean;
  isFinal?: boolean;
  scaleMax?: number;
  lastTickOptionId?: string;
  tickSequence?: number;
  categoryLabel?: string;
  categoryTone?: CategoryTone;
  participantAvatars?: Record<string, string>;
}

export function AvatarArenaChart({
  items,
  size = 'projector',
  animationKey = 'default',
  liveTally = false,
  isFinal = true,
  scaleMax,
  lastTickOptionId,
  tickSequence = 0,
  categoryLabel = '',
  categoryTone,
  participantAvatars,
}: AvatarArenaChartProps) {
  const isCompact = size === 'compact';
  const tokens = getToneTokens(categoryLabel, categoryTone);
  const isWorstTone = tokens.tone === 'coral';
  const totalVotes = items.reduce((sum, i) => sum + i.votes, 0);
  const effectiveScaleMax = Math.max(
    scaleMax ?? 0,
    ...items.map((i) => i.votes),
    1
  );

  const stage: ArenaStage = isFinal
    ? 'final'
    : liveTally && totalVotes === 0
      ? 'warmup'
      : 'racing';

  const { arenaItems, benchItems, isOverflowMode } = useMemo(
    () => partitionArenaCandidates(items),
    [items]
  );

  // Detect rank overtakes between frames to trigger halo + high z-index
  const prevRanksRef = useRef<Map<string, number>>(new Map());
  const [overtookIds, setOvertookIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (stage !== 'racing') {
      prevRanksRef.current = new Map(items.map((i) => [i.optionId, i.rank]));
      if (overtookIds.size > 0) setOvertookIds(new Set());
      return;
    }

    const newlyOvertook = new Set<string>();
    items.forEach((item) => {
      const prev = prevRanksRef.current.get(item.optionId);
      if (prev !== undefined && item.rank < prev && item.votes > 0) {
        newlyOvertook.add(item.optionId);
      }
    });
    prevRanksRef.current = new Map(items.map((i) => [i.optionId, i.rank]));

    if (newlyOvertook.size > 0) {
      setOvertookIds(newlyOvertook);
      const timer = window.setTimeout(() => setOvertookIds(new Set()), 650);
      return () => window.clearTimeout(timer);
    }
  }, [items, stage]);

  const layouts = useMemo(
    () =>
      buildArenaLayout({
        items: arenaItems,
        scaleMax: effectiveScaleMax,
        stage,
        compact: isCompact,
        lastTickOptionId: liveTally && !isFinal ? lastTickOptionId : undefined,
        overtookIds,
      }),
    [
      arenaItems,
      effectiveScaleMax,
      stage,
      isCompact,
      liveTally,
      isFinal,
      lastTickOptionId,
      overtookIds,
    ]
  );

  const champions =
    stage === 'final'
      ? layouts.filter((l) => l.isChampionSpot)
      : [];
  const challengers =
    stage === 'final' && champions.length > 0
      ? layouts.filter((l) => !l.isChampionSpot)
      : layouts;

  const avatarSrcOf = (item: RankedOptionResult) =>
    resolveAvatarUrl(item.avatarKey ?? item.name, participantAvatars);

  const renderCandidateNode = (
    entry: ArenaCandidateLayout,
    isCenterChampion = false
  ) => {
    const { item, scale, isLeader, isTiedLeader, zIndex } = entry;
    const justScored =
      stage === 'racing' && lastTickOptionId === item.optionId;
    const overtook = overtookIds.has(item.optionId);
    const showCrownBadge =
      isLeader && (stage === 'final' || stage === 'racing');

    return (
      <div
        key={`${animationKey}-${item.optionId}`}
        className={`relative flex flex-col items-center justify-center select-none ${
          isCenterChampion
            ? 'px-5 py-3'
            : isCompact
              ? 'w-[106px] sm:w-[118px] py-2'
              : 'w-[118px] sm:w-[136px] md:w-[152px] py-3'
        }`}
        style={{ zIndex }}
      >
        {/* +1 Floating Indicator */}
        {justScored && (
          <span
            key={`plus-${item.optionId}-${tickSequence}`}
            className={`pointer-events-none absolute -top-2 font-mono text-sm md:text-base font-extrabold animate-plus-one z-30 ${tokens.text}`}
          >
            +1
          </span>
        )}

        {/* Fixed-layout wrapper holding the GPU-scaled avatar */}
        <div
          className={`relative flex items-center justify-center ${
            isCenterChampion
              ? 'w-28 h-28 md:w-36 md:h-36'
              : isCompact
                ? 'w-20 h-20'
                : 'w-24 h-24 md:w-28 md:h-28'
          }`}
        >
          {/* Overtake Expanding Halo Ring */}
          {(overtook || justScored) && (
            <span
              key={`halo-${item.optionId}-${tickSequence}`}
              className={`pointer-events-none absolute inset-2 rounded-full border-2 animate-overtake-ring ${tokens.borderActive}`}
            />
          )}

          {/* GPU transform: scale() container (no width/height reflow!) */}
          <div
            className={`gv-arena-scaler relative flex items-center justify-center transition-transform duration-300 ease-out will-change-transform ${
              stage === 'warmup'
                ? 'animate-arena-warmup'
                : isTiedLeader && stage === 'racing'
                  ? 'animate-tie-wobble'
                  : isCenterChampion
                    ? 'animate-winner-spring'
                    : ''
            }`}
            style={{
              transform: `scale(${scale})`,
            }}
          >
            {/* Leader Crown / Bomb Dynamic Floating Badge */}
            {showCrownBadge && (
              <span
                className={`absolute -top-3 -right-2 z-20 w-7 h-7 rounded-full border-[length:var(--border-width)] flex items-center justify-center animate-badge-bob shadow-md ${tokens.badgeBg}`}
              >
                {isWorstTone ? (
                  <Bomb className="w-3.5 h-3.5" />
                ) : (
                  <Crown className="w-3.5 h-3.5" />
                )}
              </span>
            )}

            <ParticipantAvatar
              name={item.avatarKey ?? item.name}
              src={avatarSrcOf(item)}
              size="lg"
              className={`gv-arena-avatar transition-shadow duration-200 ${
                isLeader
                  ? `gv-arena-leader ring-3 ${tokens.borderActive}`
                  : justScored || overtook
                    ? 'ring-2 ring-[var(--border-strong)]'
                    : ''
              }`}
            />
          </div>
        </div>

        {/* Name & Live Score Pill */}
        <div className="mt-2 text-center space-y-0.5 max-w-full px-1">
          <p
            title={item.name}
            className={`font-bold truncate ${
              isCenterChampion
                ? 'gv-heading text-lg md:text-2xl text-[var(--text-strong)] max-w-[260px]'
                : isCompact
                  ? 'text-xs text-[var(--text-primary)] max-w-[100px]'
                  : 'text-xs sm:text-sm md:text-base text-[var(--text-strong)] max-w-[130px]'
            }`}
          >
            {item.name}
          </p>
          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full glass-pill font-mono tabular-nums text-[11px] md:text-xs">
            <span
              className={`font-bold ${
                isLeader ? tokens.text : 'text-[var(--text-muted)]'
              }`}
            >
              #{item.rank}
            </span>
            <span className="font-bold text-[var(--text-strong)]">
              {item.votes} 票
            </span>
            <span className="text-[var(--text-secondary)] text-[10px]">
              {item.percentage.toFixed(0)}%
            </span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="glass-card p-4 md:p-6 flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
      {/* Stage Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)] shrink-0">
        <span className="inline-flex items-center gap-1.5 font-semibold">
          {stage === 'warmup' ? (
            <>
              <Sparkles className="w-3.5 h-3.5 text-[var(--tone-amber-text)] animate-pulse" />
              準備開票 · 頭像暖場洗牌中…
            </>
          ) : stage === 'racing' ? (
            <>
              <Flame className="w-3.5 h-3.5 text-[var(--tone-coral-text)] animate-pulse" />
              頭像大小角逐中！票數越高體積越大
            </>
          ) : (
            <>
              {isWorstTone ? (
                <Zap className="w-3.5 h-3.5 text-[var(--tone-coral-text)]" />
              ) : (
                <Crown className="w-3.5 h-3.5 text-[var(--tone-amber-text)]" />
              )}
              開票定格揭曉！
            </>
          )}
        </span>

        {isOverflowMode && (
          <span className="text-[11px] text-[var(--text-muted)]">
            前 {ARENA_TOP_LIMIT} 名角逐舞台（共 {items.length} 位候選人）
          </span>
        )}
      </div>

      {/* Main Arena Stage */}
      <div className="flex-1 min-h-[260px] flex flex-col items-center justify-center gap-3 overflow-y-auto no-scrollbar py-2">
        {/* Final Champion Centerpiece Row */}
        {stage === 'final' && champions.length > 0 && (
          <div className="w-full flex flex-wrap items-center justify-center gap-6 pb-2 border-b border-[var(--border-subtle)]">
            {champions.map((entry) => renderCandidateNode(entry, true))}
          </div>
        )}

        {/* Challengers / Active Arena Cluster */}
        <div
          className={`w-full flex flex-wrap items-center justify-center content-center ${
            isCompact
              ? 'gap-x-3 gap-y-3'
              : 'gap-x-5 gap-y-5 sm:gap-x-8 sm:gap-y-6'
          }`}
        >
          {challengers.map((entry) => renderCandidateNode(entry, false))}
        </div>
      </div>

      {/* Overflow Bench Row (> 12 candidates) */}
      {benchItems.length > 0 && (
        <div className="pt-2.5 border-t border-[var(--border-subtle)] shrink-0">
          <div className="flex flex-wrap gap-1.5">
            {benchItems.map((item) => (
              <div
                key={item.optionId}
                className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-full glass-pill text-[11px] md:text-xs tabular-nums"
              >
                <ParticipantAvatar
                  name={item.avatarKey ?? item.name}
                  src={avatarSrcOf(item)}
                  size="xs"
                />
                <span className="font-mono text-[var(--text-muted)] text-[10px]">
                  #{item.rank}
                </span>
                <span className="text-[var(--text-primary)] font-medium max-w-[100px] truncate">
                  {item.name}
                </span>
                <span className="font-mono font-bold text-[var(--text-secondary)]">
                  {item.votes}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
