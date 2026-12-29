import { useMemo } from 'react';
import { Bomb, Crown, Swords, Zap } from 'lucide-react';
import { getToneTokens } from '../domain/theme';
import type { CategoryTone, RankedOptionResult } from '../domain/types';
import { resolveAvatarUrl } from '../utils/avatarImage';
import { ParticipantAvatar } from './ParticipantAvatar';

const TOP_STAGE_THRESHOLD = 12;
const TOP_STAGE_LIMIT = 8;

interface VerticalBarChartProps {
  items: RankedOptionResult[];
  size?: 'compact' | 'projector';
  animationKey?: string;
  liveTally?: boolean;
  isFinal?: boolean;
  tallyProgress?: number;
  scaleMax?: number;
  lastTickOptionId?: string;
  tickSequence?: number;
  categoryLabel?: string;
  categoryTone?: CategoryTone;
  participantAvatars?: Record<string, string>;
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
  tallyProgress = 1,
  scaleMax,
  lastTickOptionId,
  tickSequence = 0,
  categoryLabel = '',
  categoryTone,
  participantAvatars,
}: VerticalBarChartProps) {
  const maxVotes = Math.max(scaleMax ?? 0, ...items.map((i) => i.votes), 1);
  const isProjector = size === 'projector';
  const tokens = getToneTokens(categoryLabel, categoryTone);
  const isWorstTone = tokens.tone === 'coral';

  const isTopStageMode = items.length > TOP_STAGE_THRESHOLD;

  const sortedByVotes = useMemo(() => {
    const indexed = items.map((item, idx) => ({ item, idx }));
    return [...indexed]
      .sort((a, b) => {
        if (b.item.votes !== a.item.votes) return b.item.votes - a.item.votes;
        return a.idx - b.idx;
      })
      .map((s) => s.item);
  }, [items]);

  const { barItems, wallItems } = useMemo(() => {
    if (!isTopStageMode) {
      return { barItems: items, wallItems: [] as RankedOptionResult[] };
    }
    return {
      barItems: sortedByVotes.slice(0, TOP_STAGE_LIMIT),
      wallItems: sortedByVotes.slice(TOP_STAGE_LIMIT),
    };
  }, [items, isTopStageMode, sortedByVotes]);

  const top1 = sortedByVotes[0];
  const top2 = sortedByVotes[1];
  const top3 = sortedByVotes[2];

  const showVsDuel =
    liveTally &&
    !isFinal &&
    tallyProgress >= 0.58 &&
    Boolean(top1 && top2 && top1.votes > 0);

  const showWinnerPodium =
    isFinal && Boolean(top1 && top1.votes > 0);

  const colCount = Math.max(barItems.length, 1);
  const isDense = colCount >= 9;
  const gridGapClass = isDense
    ? 'gap-x-1.5 sm:gap-x-2.5 md:gap-x-3.5'
    : 'gap-x-2 sm:gap-x-4 md:gap-x-6';
  const gridStyle = {
    gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
  };
  const barTrackMinHeightClass = isProjector
    ? 'min-h-[165px] sm:min-h-[200px] md:min-h-[235px]'
    : 'min-h-[140px] sm:min-h-[165px] md:min-h-[185px]';

  const avatarSrcOf = (item: RankedOptionResult) =>
    resolveAvatarUrl(item.avatarKey ?? item.name, participantAvatars);

  return (
    <div className="glass-card p-4 md:p-5 flex-1 min-h-0 flex flex-col gap-2.5">
      {/* Stage Banner 1: Top 2 Head-to-Head VS Duel during late live tally */}
      {showVsDuel && top1 && top2 && (
        <div className="shrink-0 rounded-2xl bg-[var(--bg-well)] border-[length:var(--border-width)] border-[var(--tone-amber-border-strong)] px-3.5 py-2.5 flex items-center justify-between gap-3 animate-card-reveal">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="animate-vs-pulse shrink-0">
              <ParticipantAvatar
                name={top1.avatarKey ?? top1.name}
                src={avatarSrcOf(top1)}
                size="md"
                className="ring-2 ring-[var(--tone-amber)]"
              />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-[var(--tone-amber-text)]">
                目前領先 #1
              </p>
              <p className="text-sm md:text-base font-bold text-[var(--text-strong)] truncate">
                {top1.name}
              </p>
              <p className="text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                {top1.votes} 票
              </p>
            </div>
          </div>

          <div className="shrink-0 flex flex-col items-center justify-center px-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--tone-coral-badge-bg)] border border-[var(--tone-coral-border)] text-[var(--tone-coral-badge-text)] text-xs font-extrabold tracking-wider">
              <Swords className="w-3.5 h-3.5" />
              VS
            </span>
            <span className="text-[10px] font-mono tabular-nums text-[var(--text-muted)] mt-1">
              {top1.votes === top2.votes
                ? '平手拉鋸！'
                : `差 ${top1.votes - top2.votes} 票`}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2.5 min-w-0 flex-1 text-right">
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-[var(--text-secondary)]">
                緊追在後 #{top2.rank}
              </p>
              <p className="text-sm md:text-base font-bold text-[var(--text-strong)] truncate">
                {top2.name}
              </p>
              <p className="text-xs font-mono tabular-nums text-[var(--text-secondary)]">
                {top2.votes} 票
              </p>
            </div>
            <div className="animate-vs-pulse shrink-0">
              <ParticipantAvatar
                name={top2.avatarKey ?? top2.name}
                src={avatarSrcOf(top2)}
                size="md"
                className="ring-2 ring-[var(--border-strong)]"
              />
            </div>
          </div>
        </div>
      )}

      {/* Stage Banner 2: Final Winner Podium Spotlight */}
      {showWinnerPodium && top1 && (
        <div
          key={`podium-${animationKey}-${top1.optionId}`}
          className={`shrink-0 rounded-2xl border-[length:var(--border-width)] px-3.5 py-2.5 flex items-center justify-center gap-4 sm:gap-7 ${tokens.winnerCard}`}
        >
          {/* #2 Runner-up */}
          {top2 && top2.votes > 0 && (
            <div className="hidden sm:flex items-center gap-2 min-w-0 opacity-85 animate-card-reveal">
              <ParticipantAvatar
                name={top2.avatarKey ?? top2.name}
                src={avatarSrcOf(top2)}
                size="sm"
              />
              <div className="min-w-0">
                <p className="text-[10px] font-mono text-[var(--text-muted)]">
                  #{top2.rank} · {top2.votes} 票
                </p>
                <p className="text-xs font-semibold text-[var(--text-primary)] truncate max-w-[110px]">
                  {top2.name}
                </p>
              </div>
            </div>
          )}

          {/* #1 Champion Spotlight with Spring Bounce + Animated Crown/Bomb Badge */}
          <div className="flex items-center gap-3 animate-winner-spring">
            <div className="relative shrink-0">
              <span
                className={`absolute -top-2.5 -right-2 z-10 w-6 h-6 rounded-full border-[length:var(--border-width)] flex items-center justify-center animate-badge-bob shadow-sm ${tokens.badgeBg}`}
              >
                {isWorstTone ? (
                  <Bomb className="w-3.5 h-3.5" />
                ) : (
                  <Crown className="w-3.5 h-3.5" />
                )}
              </span>
              <ParticipantAvatar
                name={top1.avatarKey ?? top1.name}
                src={avatarSrcOf(top1)}
                size={isProjector ? 'lg' : 'md'}
                className="ring-2 ring-[var(--border-strong)] shadow-[var(--shadow-control)]"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-extrabold ${tokens.badgeBg}`}
                >
                  {isWorstTone ? (
                    <>
                      <Zap className="w-3 h-3" /> 冠軍戰犯 #1
                    </>
                  ) : (
                    <>
                      <Crown className="w-3 h-3" /> 票選冠軍 #1
                    </>
                  )}
                </span>
                <span className="font-mono tabular-nums text-xs font-bold text-[var(--text-secondary)]">
                  {top1.votes} 票（{top1.percentage.toFixed(0)}%）
                </span>
              </div>
              <p className="gv-heading text-base md:text-xl font-bold text-[var(--text-strong)] truncate max-w-[220px] md:max-w-[300px] mt-0.5">
                {top1.name}
              </p>
            </div>
          </div>

          {/* #3 Third place */}
          {top3 && top3.votes > 0 && (
            <div className="hidden md:flex items-center gap-2 min-w-0 opacity-75 animate-card-reveal">
              <ParticipantAvatar
                name={top3.avatarKey ?? top3.name}
                src={avatarSrcOf(top3)}
                size="sm"
              />
              <div className="min-w-0">
                <p className="text-[10px] font-mono text-[var(--text-muted)]">
                  #{top3.rank} · {top3.votes} 票
                </p>
                <p className="text-xs font-semibold text-[var(--text-primary)] truncate max-w-[110px]">
                  {top3.name}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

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

      {/* 3-Band Aligned Layout: Vote Header / Racing Avatar Bar Tracks (flex-1) / Baseline Labels */}
      <div
        className={`flex-1 min-h-0 flex flex-col w-full ${
          colCount <= 4 ? 'max-w-4xl mx-auto' : ''
        }`}
      >
        {/* Band 1: Compact Vote Stats */}
        <div className={`grid shrink-0 pb-1 ${gridGapClass}`} style={gridStyle}>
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
                <div className="h-[20px] flex items-center justify-center">
                  {highlightWinner ? (
                    <span
                      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full border text-[10px] md:text-xs font-bold ${tokens.badgeBg}`}
                    >
                      {isWorstTone ? (
                        <Bomb className="w-3 h-3" />
                      ) : (
                        <Crown className="w-3 h-3" />
                      )}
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
                          ? 'text-lg sm:text-xl md:text-2xl'
                          : 'text-xl sm:text-2xl md:text-3xl'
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

        {/* Band 2: Tall Adaptive Racing Bar Tracks with Live-Moving Avatars */}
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
              item.votes > 0 ? Math.max((item.votes / maxVotes) * 100, 4) : 0;

            return (
              <div
                key={
                  liveTally ? item.optionId : `${animationKey}-${item.optionId}`
                }
                className="h-full flex justify-center min-w-0"
              >
                <div
                  className={`h-full w-full max-w-[116px] flex flex-col justify-end rounded-t-xl px-1 md:px-1.5 pt-9 md:pt-11 border-[length:var(--border-width)] transition-colors duration-200 ${
                    highlightWinner
                      ? `bg-[var(--bar-track-bg)] ${tokens.borderActive}`
                      : justScored
                        ? 'bg-[var(--bar-track-bg)] border-[var(--border-strong)]'
                        : 'bg-[var(--bar-track-bg)] border-[var(--bar-track-border)]'
                  }`}
                >
                  {/* Inner track area: 100% maps cleanly below the top avatar headroom */}
                  <div className="relative w-full flex-1 flex items-end justify-center">
                    {/* Racing Avatar riding on top of the growing bar */}
                    <div
                      className={`pointer-events-none absolute left-1/2 -translate-x-1/2 z-10 transition-[bottom,transform] duration-200 ease-out ${
                        justScored ? 'scale-115' : highlightWinner ? 'scale-110' : 'scale-100'
                      }`}
                      style={{
                        bottom: `calc(${heightPercent}% + 4px)`,
                      }}
                    >
                      <ParticipantAvatar
                        name={item.avatarKey ?? item.name}
                        src={avatarSrcOf(item)}
                        size={isDense || !isProjector ? 'xs' : 'sm'}
                        className={
                          highlightWinner
                            ? 'ring-2 ring-[var(--tone-amber)] shadow-md'
                            : 'shadow-sm'
                        }
                      />
                    </div>

                    {/* Vertical Bar Fill */}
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
              </div>
            );
          })}
        </div>

        {/* Band 3: Auto-fit Candidate Names */}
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
        <div className="pt-2 border-t border-[var(--border-subtle)] shrink-0">
          <div className="flex flex-wrap gap-1.5">
            {wallItems.map((item) => (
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
