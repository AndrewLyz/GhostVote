import { Crown } from 'lucide-react';
import { getToneTokens } from '../domain/theme';
import type { CategoryTone, RankedOptionResult } from '../domain/types';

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
  const trackHeightClass = isProjector
    ? 'h-[320px] md:h-[410px]'
    : 'h-[220px] md:h-[260px]';

  return (
    <div className="glass-card rounded-2xl p-6 md:p-9">
      <div
        className="grid gap-3 md:gap-7 items-end"
        style={{
          gridTemplateColumns: `repeat(${Math.max(items.length, 1)}, minmax(0, 1fr))`,
        }}
      >
        {items.map((item, idx) => {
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
              <div className="flex flex-col items-center justify-end min-h-[82px] md:min-h-[104px] pb-3.5 text-center tabular-nums">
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
                      ? 'text-3xl md:text-5xl'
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
                    isProjector ? 'text-xs md:text-base' : 'text-[11px]'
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
              <div className="w-full pt-4 border-t border-white/[0.09] text-center">
                <p
                  title={item.name}
                  className={`font-medium leading-snug break-words line-clamp-2 ${
                    isProjector
                      ? 'text-lg md:text-2xl'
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
  );
}
