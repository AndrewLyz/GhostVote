import { useEffect, useMemo, useRef, useState } from 'react';
import { buildTallyTimeline, rankOptions } from '../domain/reveal';
import { getToneTokens } from '../domain/theme';
import type {
  CategoryTone,
  RoundAggregate,
  RoundConfig,
  TallyMode,
} from '../domain/types';
import { ResultBarList } from './ResultBarList';
import { VerticalBarChart } from './VerticalBarChart';

interface TallyResultCardProps {
  round: RoundConfig;
  categoryId: string;
  categoryLabel: string;
  categoryTone?: CategoryTone;
  roundTitle?: string;
  aggregate: RoundAggregate | undefined;
  animate: boolean;
  tallyMode?: TallyMode;
  skipSignal: number;
  size?: 'compact' | 'projector';
  chartVariant?: 'vertical' | 'horizontal';
  showOwnerInLabel?: boolean;
  animationKey: string;
  onFinished?: () => void;
}

export function TallyResultCard({
  round,
  categoryId,
  categoryLabel,
  categoryTone,
  roundTitle,
  aggregate,
  animate,
  tallyMode = 'suspense',
  skipSignal,
  size = 'projector',
  chartVariant = 'vertical',
  showOwnerInLabel = false,
  animationKey,
  onFinished,
}: TallyResultCardProps) {
  const rawCounts = aggregate?.categories?.[categoryId];
  const countsSignature = useMemo(() => {
    if (!rawCounts) return '';
    return Object.keys(rawCounts)
      .sort()
      .map((k) => `${k}:${rawCounts[k]}`)
      .join('|');
  }, [rawCounts]);

  const stableFinalCounts = useMemo<Record<string, number>>(() => {
    if (!rawCounts) return {};
    return { ...rawCounts };
  }, [countsSignature]);

  const randomNonceRef = useRef<string>(Math.random().toString(36).slice(2, 10));

  const timeline = useMemo(() => {
    const seed =
      tallyMode === 'random'
        ? `${round.id}-${categoryId}-${animationKey}-${randomNonceRef.current}`
        : `${round.id}-${categoryId}`;
    return buildTallyTimeline(stableFinalCounts, seed, tallyMode);
  }, [stableFinalCounts, round.id, categoryId, tallyMode, animationKey]);

  const finalMaxVotes = useMemo(
    () => Math.max(...Object.values(stableFinalCounts), 1),
    [stableFinalCounts]
  );

  const lastIndex = timeline.length - 1;
  const [frameIndex, setFrameIndex] = useState<number>(animate ? 0 : lastIndex);
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  useEffect(() => {
    if (!animate || lastIndex <= 0) {
      setFrameIndex(lastIndex);
      onFinishedRef.current?.();
      return;
    }

    setFrameIndex(0);
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      let nextIdx = 0;
      while (nextIdx < lastIndex && timeline[nextIdx + 1].atMs <= elapsed) {
        nextIdx += 1;
      }
      setFrameIndex(nextIdx);
      if (nextIdx < lastIndex) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        onFinishedRef.current?.();
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [animate, animationKey, lastIndex, timeline]);

  useEffect(() => {
    if (skipSignal > 0) {
      setFrameIndex(lastIndex);
      onFinishedRef.current?.();
    }
  }, [skipSignal, lastIndex]);

  const currentFrame = timeline[Math.min(frameIndex, lastIndex)];
  const isFinished = frameIndex >= lastIndex;
  const tokens = getToneTokens(categoryLabel, categoryTone);

  const ranked = useMemo(
    () =>
      rankOptions(
        round,
        categoryId,
        aggregate,
        animate ? currentFrame.counts : undefined,
        {
          preserveOrder: chartVariant === 'vertical',
          showOwnerInLabel,
        }
      ),
    [
      round,
      categoryId,
      aggregate,
      animate,
      currentFrame.counts,
      chartVariant,
      showOwnerInLabel,
    ]
  );

  return (
    <div className="h-full flex flex-col gap-3 min-h-0">
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${tokens.dot}`} />
          <div className="min-w-0">
            {roundTitle && (
              <p className="text-[11px] text-[#74716A] leading-tight">
                {roundTitle}
              </p>
            )}
            <h3
              className={`truncate font-medium text-[#F6F5F0] leading-tight ${
                size === 'projector'
                  ? 'text-xl md:text-3xl'
                  : 'text-lg md:text-xl'
              }`}
            >
              {categoryLabel}
            </h3>
          </div>
        </div>

        <div className="flex items-center gap-2 font-mono tabular-nums text-xs">
          {animate && !isFinished ? (
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#D4A459]/15 border border-[#D4A459]/40 text-[#E3B873]">
              <span className="w-2 h-2 rounded-full bg-[#E3B873] animate-pulse" />
              開票中 {currentFrame.openedVotes} / {currentFrame.totalVotes} 票
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#74A07D]/15 border border-[#74A07D]/35 text-[#92BD9A]">
              已開完 · 共 {currentFrame.totalVotes} 票（累計{' '}
              {aggregate?.voterCount ?? 0} 人次）
            </span>
          )}
        </div>
      </div>

      {chartVariant === 'vertical' ? (
        <VerticalBarChart
          items={ranked}
          size={size}
          animationKey={animationKey}
          liveTally={animate}
          isFinal={isFinished}
          scaleMax={finalMaxVotes}
          lastTickOptionId={
            animate && !isFinished ? currentFrame.lastOptionId : undefined
          }
          tickSequence={currentFrame.openedVotes}
          categoryLabel={categoryLabel}
          categoryTone={categoryTone}
        />
      ) : (
        <ResultBarList
          items={ranked}
          size={size}
          animationKey={animationKey}
          liveTally={animate}
          isFinal={isFinished}
          scaleMax={finalMaxVotes}
          categoryLabel={categoryLabel}
          categoryTone={categoryTone}
        />
      )}
    </div>
  );
}
