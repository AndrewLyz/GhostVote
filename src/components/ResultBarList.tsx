import { Crown } from 'lucide-react';
import { getToneTokens } from '../domain/theme';
import type { CategoryTone, RankedOptionResult } from '../domain/types';
import { resolveAvatarUrl } from '../utils/avatarImage';
import { ParticipantAvatar } from './ParticipantAvatar';

interface ResultBarListProps {
  items: RankedOptionResult[];
  size?: 'compact' | 'projector';
  animationKey?: string;
  liveTally?: boolean;
  isFinal?: boolean;
  scaleMax?: number;
  categoryLabel?: string;
  categoryTone?: CategoryTone;
  participantAvatars?: Record<string, string>;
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
  participantAvatars,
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
            className={`rounded-xl border-[length:var(--border-width)] transition-all duration-300 ${
              highlightWinner
                ? `${tokens.winnerCard} shadow-[var(--shadow-control)]`
                : isLeader && liveTally
                  ? 'bg-[var(--tone-amber-winner-bg)] border-[var(--tone-amber-border-strong)] shadow-[var(--shadow-control)]'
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
                      ? `${tokens.text} font-bold`
                      : isLeader && liveTally
                        ? 'text-[var(--tone-amber-text)] font-bold'
                        : 'text-[var(--text-muted)]'
                  }`}
                >
                  {highlightWinner && <Crown className="w-3.5 h-3.5" />}#
                  {item.rank}
                </span>
                {participantAvatars && Object.keys(participantAvatars).length > 0 && (
                  <ParticipantAvatar
                    name={item.avatarKey ?? item.name}
                    src={resolveAvatarUrl(
                      item.avatarKey ?? item.name,
                      participantAvatars
                    )}
                    size="xs"
                  />
                )}
                <span
                  className={`truncate font-semibold ${
                    isProjector ? 'text-2xl md:text-3xl' : 'text-[15px]'
                  } ${
                    isLeader
                      ? 'text-[var(--text-strong)]'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {item.name}
                </span>
              </div>

              <div className="flex items-baseline gap-2 shrink-0 font-mono tabular-nums">
                <span
                  className={`font-bold transition-colors ${
                    isProjector ? 'text-2xl md:text-3xl' : 'text-sm'
                  } ${
                    highlightWinner
                      ? tokens.text
                      : isLeader && liveTally
                        ? 'text-[var(--tone-amber-text)]'
                        : 'text-[var(--text-primary)]'
                  }`}
                >
                  {item.votes} 票
                </span>
                <span
                  className={`text-[var(--text-secondary)] ${
                    isProjector
                      ? 'text-lg w-20 text-right'
                      : 'text-xs w-12 text-right'
                  }`}
                >
                  {item.percentage.toFixed(1)}%
                </span>
              </div>
            </div>

            <div
              className={`w-full bg-[var(--bar-track-bg)] border border-[var(--bar-track-border)] rounded-full overflow-hidden ${
                isProjector ? 'h-3.5' : 'h-2.5'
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
                      ? 'bg-[var(--tone-amber-bar)]'
                      : 'bg-[var(--bar-neutral-fill)]'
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
