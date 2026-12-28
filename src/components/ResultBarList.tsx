import type { RankedOptionResult } from '../domain/types';

interface ResultBarListProps {
  items: RankedOptionResult[];
  size?: 'compact' | 'projector';
  animationKey?: string;
  liveTally?: boolean;
  isFinal?: boolean;
}

export function ResultBarList({
  items,
  size = 'compact',
  animationKey = 'default',
  liveTally = false,
  isFinal = true,
}: ResultBarListProps) {
  const maxVotes = Math.max(...items.map((i) => i.votes), 1);
  const isProjector = size === 'projector';

  return (
    <div className={isProjector ? 'space-y-5' : 'space-y-3'}>
      {items.map((item, idx) => {
        const isLeader = item.rank === 1 && item.votes > 0;
        const highlightWinner = isLeader && isFinal;
        const barWidthPercent =
          item.votes > 0 ? Math.max((item.votes / maxVotes) * 100, 3) : 0;

        return (
          <div
            key={liveTally ? item.optionId : `${animationKey}-${item.optionId}`}
            className={`rounded-lg border transition-all duration-300 ${
              highlightWinner
                ? 'bg-[#232622] border-[#6F9475]/60'
                : isLeader && liveTally
                  ? 'bg-[#23211E] border-[#C99A52]/50'
                  : 'bg-[#1E1E1C] border-[#31312D]'
            } ${isProjector ? 'p-5' : 'p-3.5'}`}
          >
            <div className="flex items-baseline justify-between gap-4 mb-2.5">
              <div className="flex items-baseline gap-3 min-w-0">
                <span
                  className={`font-mono shrink-0 ${
                    isProjector ? 'text-2xl' : 'text-sm'
                  } ${
                    highlightWinner
                      ? 'text-[#8BB892] font-semibold'
                      : isLeader && liveTally
                        ? 'text-[#E0B36B] font-semibold'
                        : 'text-[#726F68]'
                  }`}
                >
                  #{item.rank}
                </span>
                <span
                  className={`truncate font-medium ${
                    isProjector ? 'text-2xl md:text-3xl' : 'text-base'
                  } ${isLeader ? 'text-[#F5F4F0]' : 'text-[#EBE9E4]'}`}
                >
                  {item.name}
                </span>
              </div>

              <div className="flex items-baseline gap-2.5 shrink-0 font-mono">
                <span
                  className={`font-semibold transition-colors ${
                    isProjector ? 'text-2xl md:text-3xl' : 'text-base'
                  } ${
                    highlightWinner
                      ? 'text-[#8BB892]'
                      : isLeader && liveTally
                        ? 'text-[#E0B36B]'
                        : 'text-[#EBE9E4]'
                  }`}
                >
                  {item.votes} 票
                </span>
                <span
                  className={`text-[#A3A098] ${
                    isProjector ? 'text-lg w-20 text-right' : 'text-xs w-12 text-right'
                  }`}
                >
                  {item.percentage.toFixed(1)}%
                </span>
              </div>
            </div>

            <div
              className={`w-full bg-[#141413] rounded-full overflow-hidden ${
                isProjector ? 'h-4' : 'h-2.5'
              }`}
            >
              <div
                className={`h-full rounded-full ${
                  liveTally
                    ? 'transition-[width] duration-200 ease-out'
                    : 'animate-bar-grow'
                } ${
                  highlightWinner
                    ? 'bg-[#6F9475]'
                    : isLeader && liveTally
                      ? 'bg-[#C99A52]'
                      : 'bg-[#57554F]'
                }`}
                style={{
                  width: `${barWidthPercent}%`,
                  ...(liveTally ? {} : { animationDelay: `${idx * 70}ms` }),
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
