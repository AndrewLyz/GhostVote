import { Crown } from 'lucide-react';
import type { RankedOptionResult } from '../domain/types';

interface VerticalBarChartProps {
  items: RankedOptionResult[];
  size?: 'compact' | 'projector';
  animationKey?: string;
  liveTally?: boolean;
  isFinal?: boolean;
}

export function VerticalBarChart({
  items,
  size = 'projector',
  animationKey = 'default',
  liveTally = false,
  isFinal = true,
}: VerticalBarChartProps) {
  const maxVotes = Math.max(...items.map((i) => i.votes), 1);
  const isProjector = size === 'projector';
  const trackHeightClass = isProjector
    ? 'h-[320px] md:h-[400px]'
    : 'h-[220px] md:h-[260px]';

  return (
    <div className="bg-[#181816] border border-[#2B2B27] rounded-2xl p-5 md:p-8">
      <div
        className="grid gap-3 md:gap-6 items-end"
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
              <div className="flex flex-col items-center justify-end min-h-[72px] md:min-h-[88px] pb-3 text-center">
                {highlightWinner ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#6F9475]/20 border border-[#6F9475]/50 text-[#8BB892] text-xs font-semibold mb-1.5">
                    <Crown className="w-3.5 h-3.5" /> #1
                  </span>
                ) : isLeader && liveTally ? (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#C99A52]/20 border border-[#C99A52]/50 text-[#E0B36B] text-[11px] font-semibold mb-1.5">
                    領先
                  </span>
                ) : (
                  <span className="text-xs font-mono text-[#726F68] mb-1.5">
                    #{item.rank}
                  </span>
                )}

                <span
                  className={`font-mono font-semibold leading-none transition-colors ${
                    isProjector
                      ? 'text-2xl md:text-4xl'
                      : 'text-xl md:text-2xl'
                  } ${
                    highlightWinner
                      ? 'text-[#8BB892]'
                      : isLeader && liveTally
                        ? 'text-[#E0B36B]'
                        : 'text-[#F5F4F0]'
                  }`}
                >
                  {item.votes}
                </span>

                <span
                  className={`font-mono text-[#A3A098] mt-1 ${
                    isProjector ? 'text-xs md:text-sm' : 'text-[11px]'
                  }`}
                >
                  {item.percentage.toFixed(1)}%
                </span>
              </div>

              {/* Vertical Bar Track */}
              <div
                className={`w-full max-w-[112px] ${trackHeightClass} flex items-end justify-center bg-[#141413] border border-[#262623] rounded-t-xl px-1.5 pt-2`}
              >
                <div
                  className={`w-full rounded-t-lg ${
                    liveTally
                      ? 'transition-[height] duration-200 ease-out'
                      : 'animate-bar-grow-y'
                  } ${
                    highlightWinner
                      ? 'bg-[#6F9475]'
                      : isLeader && liveTally
                        ? 'bg-[#C99A52]'
                        : 'bg-[#57554F]'
                  }`}
                  style={{
                    height: `${heightPercent}%`,
                    ...(liveTally ? {} : { animationDelay: `${idx * 70}ms` }),
                  }}
                />
              </div>

              {/* Candidate Label */}
              <div className="w-full pt-3.5 border-t border-[#31312D] text-center">
                <p
                  title={item.name}
                  className={`font-medium leading-snug break-words line-clamp-2 ${
                    isProjector
                      ? 'text-base md:text-xl'
                      : 'text-xs md:text-sm'
                  } ${
                    highlightWinner
                      ? 'text-[#F5F4F0]'
                      : 'text-[#EBE9E4]'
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
