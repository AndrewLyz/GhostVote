import { Crown } from 'lucide-react';
import { getToneTokens } from '../domain/theme';
import type { CategoryTone, RankedOptionResult } from '../domain/types';

interface ResultBarListProps {
  items: RankedOptionResult[];
  size?: 'compact' | 'projector';
  animationKey?: string;
  liveTally?: boolean;
  isFinal?: boolean;
  scaleMax?: number;
  categoryLabel?: string;
  categoryTone?: CategoryTone;
}

export function ResultBarList({
  items,
  size = 'compact',
  animationKey = 'default',
  liveTally = false,
  isFinal = true,
  scaleMax,
  categoryLabel = '',
  categoryTone,
}: ResultBarListProps) {
  const maxVotes = Math.max(scaleMax ?? 0, ...items.map((i) => i.votes), 1);
  const isProjector = size === 'projector';
  const tokens = getToneTokens(categoryLabel, categoryTone);

  return (
    <div className={isProjector ? 'space-y-4' : 'space-y-2.5'}>
      {items.map((item, idx) => {
        const isLeader = item.rank === 1 && item.votes > 0;
        const highlightWinner = isLeader && isFinal;
        const barWidthPercent =
          item.votes > 0 ? Math.max((item.votes / maxVotes) * 100, 3) : 0;

        return (
          <div
            key={liveTally ? item.optionId : `${animationKey}-${item.optionId}`}
            className={`rounded-xl border transition-all duration-300 ${
              highlightWinner
                ? tokens.winnerCard
                : isLeader && liveTally
                  ? 'bg-[#25221C]/80 border-[#D4A459]/45'
                  : 'glass-card'
            } ${isProjector ? 'p-5' : 'p-3.5'}`}
          >
            <div className="flex items-baseline justify-between gap-3 mb-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`font-mono tabular-nums shrink-0 inline-flex items-center gap-1 ${
                    isProjector ? 'text-2xl' : 'text-xs'
                  } ${
                    highlightWinner
                      ? `${tokens.text} font-semibold`
                      : isLeader && liveTally
                        ? 'text-[#E3B873] font-semibold'
                        : 'text-[#74716A]'
                  }`}
                >
                  {highlightWinner && <Crown className="w-3.5 h-3.5" />}#
                  {item.rank}
                </span>
                <span
                  className={`truncate font-medium ${
                    isProjector ? 'text-2xl md:text-3xl' : 'text-[15px]'
                  } ${isLeader ? 'text-[#F6F5F0]' : 'text-[#EEEDE8]'}`}
                >
                  {item.name}
                </span>
              </div>

              <div className="flex items-baseline gap-2 shrink-0 font-mono tabular-nums">
                <span
                  className={`font-semibold transition-colors ${
                    isProjector ? 'text-2xl md:text-3xl' : 'text-sm'
                  } ${
                    highlightWinner
                      ? tokens.text
                      : isLeader && liveTally
                        ? 'text-[#E3B873]'
                        : 'text-[#EEEDE8]'
                  }`}
                >
                  {item.votes} 票
                </span>
                <span
                  className={`text-[#A5A29A] ${
                    isProjector ? 'text-lg w-20 text-right' : 'text-xs w-12 text-right'
                  }`}
                >
                  {item.percentage.toFixed(1)}%
                </span>
              </div>
            </div>

            <div
              className={`w-full bg-black/35 rounded-full overflow-hidden ${
                isProjector ? 'h-3.5' : 'h-2'
              }`}
            >
              <div
                className={`h-full rounded-full ${
                  liveTally
                    ? 'transition-[width] duration-200 ease-out'
                    : 'animate-bar-grow'
                } ${
                  highlightWinner
                    ? tokens.barFill
                    : isLeader && liveTally
                      ? 'bg-[#D4A459]'
                      : 'bg-white/25'
                }`}
                style={{
                  width: `${barWidthPercent}%`,
                  ...(liveTally ? {} : { animationDelay: `${idx * 65}ms` }),
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
