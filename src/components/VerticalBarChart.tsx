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
  categoryLabel?: string;
  categoryTone?: CategoryTone;
}

export function VerticalBarChart({
  items,
  size = 'projector',
  animationKey = 'default',
  liveTally = false,
  isFinal = true,
  scaleMax,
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

  const isDense = barItems.length >= 9;
  const trackHeightClass = isTopStageMode
    ? isProjector
      ? 'h-[260px] md:h-[330px]'
      : 'h-[190px] md:h-[220px]'
    : isProjector
      ? 'h-[320px] md:h-[410px]'
      : 'h-[220px] md:h-[260px]';

  return (
    <div className="glass-card rounded-2xl p-5 md:p-8 space-y-6">
      {isTopStageMode && (
        <div className="flex items-center justify-between text-xs text-[#A5A29A]">
          <span className="inline-flex items-center gap-1.5">
            <span className={`w-1.5 h-1.5 rounded-full ${tokens.dot}`} />
            領先榜 Top {TOP_STAGE_LIMIT}（共 {items.length} 位候選人）
          </span>
          <span className="text-[#74716A]">其餘人選即時顯示於下方全員牆</span>
        </div>
      )}

      {/* Main Vertical Bar Stage */}
      <div className="overflow-x-auto no-scrollbar -mx-1 px-1">
        <div
          className={`grid items-end ${
            isDense ? 'gap-2 md:gap-4' : 'gap-3 md:gap-7'
          }`}
          style={{
            gridTemplateColumns: `repeat(${Math.max(barItems.length, 1)}, minmax(${
              isDense ? '68px' : '76px'
            }, 1fr))`,
          }}
        >
          {barItems.map((item, idx) => {
            const isLeader = item.rank === 1 && item.votes > 0;
            const highlightWinner = isLeader && isFinal;
            const heightPercent =
              item.votes > 0 ? Math.max((item.votes / maxVotes) * 100, 4) : 0;

            return (
              <div
                key={
                  liveTally ? item.optionId : `${animationKey}-${item.optionId}`
                }
                className="flex flex-col items-center min-w-0"
              >
                {/* Vote count + percentage + winner badge above bar */}
                <div className="flex flex-col items-center justify-end min-h-[78px] md:min-h-[100px] pb-3 text-center tabular-nums">
                  {highlightWinner ? (
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-xs font-semibold mb-2 ${tokens.badgeBg}`}
                    >
                      <Crown className="w-3.5 h-3.5" /> #1
                    </span>
                  ) : isLeader && liveTally ? (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#D4A459]/20 border border-[#D4A459]/45 text-[#E3B873] text-[11px] font-semibold mb-2">
                      領先中
                    </span>
                  ) : (
                    <span className="text-xs font-mono text-[#74716A] mb-2">
                      #{item.rank}
                    </span>
                  )}

                  <span
                    className={`font-mono font-semibold leading-none transition-colors ${
                      isProjector
                        ? isDense
                          ? 'text-2xl md:text-4xl'
                          : 'text-3xl md:text-5xl'
                        : 'text-xl md:text-2xl'
                    } ${
                      highlightWinner
                        ? tokens.text
                        : isLeader && liveTally
                          ? 'text-[#E3B873]'
                          : 'text-[#F6F5F0]'
                    }`}
                  >
                    {item.votes}
                  </span>

                  <span
                    className={`font-mono text-[#A5A29A] mt-1.5 ${
                      isProjector
                        ? isDense
                          ? 'text-[11px] md:text-sm'
                          : 'text-xs md:text-base'
                        : 'text-[11px]'
                    }`}
                  >
                    {item.percentage.toFixed(1)}%
                  </span>
                </div>

                {/* Vertical Bar Track */}
                <div
                  className={`w-full max-w-[120px] ${trackHeightClass} flex items-end justify-center rounded-t-xl px-1.5 pt-2 border transition-colors duration-300 ${
                    highlightWinner
                      ? `bg-black/40 ${tokens.borderActive}`
                      : 'bg-black/35 border-white/[0.06]'
                  }`}
                >
                  <div
                    className={`w-full rounded-t-lg ${
                      liveTally
                        ? 'transition-[height] duration-200 ease-out'
                        : 'animate-bar-grow-y'
                    } ${
                      highlightWinner
                        ? tokens.barFill
                        : isLeader && liveTally
                          ? 'bg-[#D4A459]'
                          : 'bg-white/[0.26]'
                    }`}
                    style={{
                      height: `${heightPercent}%`,
                      ...(liveTally ? {} : { animationDelay: `${idx * 65}ms` }),
                    }}
                  />
                </div>

                {/* Candidate Label */}
                <div className="w-full pt-3.5 border-t border-white/[0.09] text-center">
                  <p
                    title={item.name}
                    className={`font-medium leading-snug break-words line-clamp-2 ${
                      isProjector
                        ? isDense
                          ? 'text-sm md:text-lg'
                          : 'text-lg md:text-2xl'
                        : 'text-xs md:text-base'
                    } ${
                      highlightWinner ? 'text-[#F6F5F0]' : 'text-[#EEEDE8]'
                    }`}
                  >
                    {item.name}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom All-Candidates Live Pill Wall when > 12 candidates */}
      {wallItems.length > 0 && (
        <div className="pt-5 border-t border-white/[0.08] space-y-3">
          <p className="text-xs text-[#74716A] tabular-nums">
            其餘 {wallItems.length} 位候選人即時票數
          </p>
          <div className="flex flex-wrap gap-2">
            {wallItems.map((item) => (
              <div
                key={item.optionId}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full glass-pill text-xs md:text-sm tabular-nums"
              >
                <span className="font-mono text-[#74716A] text-[11px]">
                  #{item.rank}
                </span>
                <span className="text-[#EEEDE8] font-medium">{item.name}</span>
                <span className="font-mono font-semibold text-[#A5A29A]">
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
