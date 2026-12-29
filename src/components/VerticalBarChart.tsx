import { useMemo } from 'react';
import { Crown } from 'lucide-react';
import { getToneTokens } from '../domain/theme';
import type { CategoryTone, RankedOptionResult } from '../domain/types';

const TOP_STAGE_THRESHOLD = 12;
const TOP_STAGE_LIMIT = 8;

interface VerticalBarChartProps {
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
}

/** Visual width units: CJK / full-width chars count as 2, ASCII as 1. */
function visualLength(text: string): number {
  let len = 0;
  for (const ch of text) {
    len += /[\u3000-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(ch) ? 2 : 1;
  }
  return len;
}

function getCandidateNameClass(
  name: string,
  colCount: number,
  isProjector: boolean
): string {
  const vLen = visualLength(name.trim());
  const dense = colCount >= 9;

  if (!isProjector) {
    if (vLen <= 6 && !dense) return 'text-xs md:text-sm';
    if (vLen <= 12) return 'text-[11px] md:text-xs';
    return 'text-[10px] md:text-[11px]';
  }

  if (dense) {
    if (vLen <= 6) return 'text-xs md:text-base';
    if (vLen <= 10) return 'text-[11px] md:text-sm';
    return 'text-[10px] md:text-xs';
  }

  if (vLen <= 6) return 'text-sm md:text-xl';
  if (vLen <= 10) return 'text-xs md:text-lg';
  if (vLen <= 16) return 'text-xs md:text-sm';
  return 'text-[11px] md:text-xs';
}

export function VerticalBarChart({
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
}: VerticalBarChartProps) {
  const maxVotes = Math.max(scaleMax ?? 0, ...items.map((i) => i.votes), 1);
  const isProjector = size === 'projector';
  const tokens = getToneTokens(categoryLabel, categoryTone);

  const isTopStageMode = items.length > TOP_STAGE_THRESHOLD;

  const { barItems, wallItems } = useMemo(() => {
    if (!isTopStageMode) {
      return { barItems: items, wallItems: [] as RankedOptionResult[] };
    }
    const indexed = items.map((item, idx) => ({ item, idx }));
    const sorted = [...indexed].sort((a, b) => {
      if (b.item.votes !== a.item.votes) return b.item.votes - a.item.votes;
      return a.idx - b.idx;
    });
    return {
      barItems: sorted.slice(0, TOP_STAGE_LIMIT).map((s) => s.item),
      wallItems: sorted.slice(TOP_STAGE_LIMIT).map((s) => s.item),
    };
  }, [items, isTopStageMode]);

  const colCount = Math.max(barItems.length, 1);
  const isDense = colCount >= 9;
  const gridGapClass = isDense
    ? 'gap-x-1.5 sm:gap-x-2.5 md:gap-x-3.5'
    : 'gap-x-2 sm:gap-x-4 md:gap-x-6';
  const gridStyle = {
    gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
  };
  const barTrackMinHeightClass = isProjector
    ? 'min-h-[180px] sm:min-h-[220px] md:min-h-[260px]'
    : 'min-h-[150px] sm:min-h-[180px] md:min-h-[200px]';

  return (
    <div className="glass-card p-4 md:p-6 flex-1 min-h-0 flex flex-col gap-3">
      {isTopStageMode && (
        <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] shrink-0">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className={`w-2 h-2 rounded-full ${tokens.dot}`} />
            領先榜 Top {TOP_STAGE_LIMIT}（共 {items.length} 位候選人）
          </span>
          <span className="text-[var(--text-muted)]">
            其餘人選即時顯示於下方全員牆
          </span>
        </div>
      )}

      {/* 3-Band Aligned Layout: Vote Header / Tall Bar Tracks (flex-1) / Auto-fit Baseline Labels */}
      <div
        className={`flex-1 min-h-0 flex flex-col w-full ${
          colCount <= 4 ? 'max-w-4xl mx-auto' : ''
        }`}
      >
        {/* Band 1: Compact Vote Stats */}
        <div className={`grid shrink-0 pb-1.5 ${gridGapClass}`} style={gridStyle}>
          {barItems.map((item) => {
            const isLeader = item.rank === 1 && item.votes > 0;
            const highlightWinner = isLeader && isFinal;
            const justScored =
              liveTally && !isFinal && lastTickOptionId === item.optionId;

            return (
              <div
                key={`stat-${item.optionId}`}
                className="relative flex flex-col items-center justify-end text-center tabular-nums min-w-0"
              >
                {justScored && (
                  <span
                    key={`plus-${item.optionId}-${tickSequence}`}
                    className={`pointer-events-none absolute -top-4 font-mono text-xs md:text-sm font-bold animate-plus-one ${tokens.text}`}
                  >
                    +1
                  </span>
                )}
                <div className="h-[22px] flex items-center justify-center">
                  {highlightWinner ? (
                    <span
                      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full border text-[10px] md:text-xs font-bold ${tokens.badgeBg}`}
                    >
                      <Crown className="w-3 h-3" />
                      <span>#1</span>
                    </span>
                  ) : isLeader && liveTally ? (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-[var(--tone-amber-badge-bg)] border border-[var(--tone-amber-border)] text-[var(--tone-amber-badge-text)] text-[10px] font-bold">
                      領先
                    </span>
                  ) : (
                    <span className="text-[10px] md:text-xs font-mono text-[var(--text-muted)] font-medium">
                      #{item.rank}
                    </span>
                  )}
                </div>

                <div className="flex items-baseline justify-center gap-1 mt-0.5 leading-none">
                  <span
                    key={justScored ? `v-${item.votes}` : 'static'}
                    className={`font-mono font-bold transition-colors ${
                      justScored ? 'animate-number-pop' : ''
                    } ${
                      isProjector
                        ? isDense
                          ? 'text-lg sm:text-xl md:text-3xl'
                          : 'text-xl sm:text-2xl md:text-4xl'
                        : 'text-base sm:text-lg md:text-2xl'
                    } ${
                      highlightWinner
                        ? tokens.text
                        : isLeader && liveTally
                          ? 'text-[var(--tone-amber-text)]'
                          : 'text-[var(--text-strong)]'
                    }`}
                  >
                    {item.votes}
                  </span>
                  <span className="hidden sm:inline font-mono text-[var(--text-secondary)] text-[10px] md:text-xs">
                    {item.percentage.toFixed(0)}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Band 2: Tall Adaptive Bar Tracks — identical baseline across all columns */}
        <div
          className={`flex-1 ${barTrackMinHeightClass} grid items-stretch ${gridGapClass}`}
          style={gridStyle}
        >
          {barItems.map((item, idx) => {
            const isLeader = item.rank === 1 && item.votes > 0;
            const highlightWinner = isLeader && isFinal;
            const justScored =
              liveTally && !isFinal && lastTickOptionId === item.optionId;
            const heightPercent =
              item.votes > 0 ? Math.max((item.votes / maxVotes) * 100, 3) : 0;

            return (
              <div
                key={
                  liveTally ? item.optionId : `${animationKey}-${item.optionId}`
                }
                className="h-full flex justify-center min-w-0"
              >
                <div
                  className={`h-full w-full max-w-[116px] flex items-end justify-center rounded-t-xl px-1 md:px-1.5 pt-1.5 border-[length:var(--border-width)] transition-colors duration-200 ${
                    highlightWinner
                      ? `bg-[var(--bar-track-bg)] ${tokens.borderActive}`
                      : justScored
                        ? 'bg-[var(--bar-track-bg)] border-[var(--border-strong)]'
                        : 'bg-[var(--bar-track-bg)] border-[var(--bar-track-border)]'
                  }`}
                >
                  <div
                    className={`w-full rounded-t-lg gv-bar-fill ${
                      highlightWinner ? 'gv-bar-winner' : ''
                    } ${
                      liveTally
                        ? 'transition-[height] duration-200 ease-out'
                        : 'animate-bar-grow-y'
                    } ${
                      highlightWinner
                        ? tokens.barFill
                        : isLeader && liveTally
                          ? 'bg-[var(--tone-amber-bar)]'
                          : 'bg-[var(--bar-neutral-fill)]'
                    }`}
                    style={{
                      height: `${heightPercent}%`,
                      ...(liveTally ? {} : { animationDelay: `${idx * 65}ms` }),
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Band 3: Auto-fit Candidate Names — hugs 1 or 2 lines tightly with zero wasted space */}
        <div
          className={`grid shrink-0 pt-2 border-t border-[var(--border-subtle)] ${gridGapClass}`}
          style={gridStyle}
        >
          {barItems.map((item) => {
            const isLeader = item.rank === 1 && item.votes > 0;
            const highlightWinner = isLeader && isFinal;
            const nameSizeClass = getCandidateNameClass(
              item.name,
              colCount,
              isProjector
            );

            return (
              <div
                key={`label-${item.optionId}`}
                className="flex items-start justify-center text-center min-w-0"
              >
                <p
                  title={item.name}
                  className={`font-semibold leading-[1.25] break-words line-clamp-2 w-full px-0.5 ${nameSizeClass} ${
                    highlightWinner
                      ? 'text-[var(--text-strong)]'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {item.name}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Compact All-Candidates Live Pill Wall when > 12 candidates */}
      {wallItems.length > 0 && (
        <div className="pt-2.5 border-t border-[var(--border-subtle)] shrink-0">
          <div className="flex flex-wrap gap-1.5">
            {wallItems.map((item) => (
              <div
                key={item.optionId}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full glass-pill text-[11px] md:text-xs tabular-nums"
              >
                <span className="font-mono text-[var(--text-muted)] text-[10px]">
                  #{item.rank}
                </span>
                <span className="text-[var(--text-primary)] font-medium max-w-[110px] truncate">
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
