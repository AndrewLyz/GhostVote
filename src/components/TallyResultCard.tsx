import { useEffect, useMemo, useState } from 'react';
import { buildTallyTimeline, rankOptions } from '../domain/reveal';
import type { RoundAggregate, RoundConfig } from '../domain/types';
import { ResultBarList } from './ResultBarList';
import { VerticalBarChart } from './VerticalBarChart';

interface TallyResultCardProps {
  round: RoundConfig;
  categoryId: string;
  categoryLabel: string;
  roundTitle?: string;
  aggregate: RoundAggregate | undefined;
  animate: boolean;
  skipSignal: number;
  size?: 'compact' | 'projector';
  chartVariant?: 'vertical' | 'horizontal';
  animationKey: string;
  onFinished?: () => void;
}

export function TallyResultCard({
  round,
  categoryId,
  categoryLabel,
  roundTitle,
  aggregate,
  animate,
  skipSignal,
  size = 'projector',
  chartVariant = 'vertical',
  animationKey,
  onFinished,
}: TallyResultCardProps) {
  const finalCounts = useMemo(
    () => aggregate?.categories?.[categoryId] ?? {},
    [aggregate, categoryId]
  );

  const timeline = useMemo(
    () => buildTallyTimeline(finalCounts, `${round.id}-${categoryId}`),
    [finalCounts, round.id, categoryId]
  );

  const lastIndex = timeline.length - 1;
  const [frameIndex, setFrameIndex] = useState<number>(animate ? 0 : lastIndex);

  useEffect(() => {
    if (!animate || lastIndex <= 0) {
      setFrameIndex(lastIndex);
      onFinished?.();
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
        onFinished?.();
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [animate, animationKey, lastIndex, timeline]);

  useEffect(() => {
    if (skipSignal > 0) {
      setFrameIndex(lastIndex);
      onFinished?.();
    }
  }, [skipSignal, lastIndex]);

  const currentFrame = timeline[Math.min(frameIndex, lastIndex)];
  const isFinished = frameIndex >= lastIndex;

  const ranked = useMemo(
    () =>
      rankOptions(
        round,
        categoryId,
        aggregate,
        animate ? currentFrame.counts : undefined,
        { preserveOrder: chartVariant === 'vertical' }
      ),
    [round, categoryId, aggregate, animate, currentFrame.counts, chartVariant]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          {roundTitle && (
            <p className="text-xs text-[#726F68]">{roundTitle}</p>
          )}
          <h3
            className={
              size === 'projector'
                ? 'text-2xl md:text-3xl font-medium'
                : 'text-xl font-medium'
            }
          >
            {categoryLabel}
          </h3>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs sm:text-sm">
          {animate && !isFinished ? (
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#C99A52]/15 border border-[#C99A52]/40 text-[#E0B36B]">
              <span className="w-2 h-2 rounded-full bg-[#E0B36B] animate-pulse" />
              開票中 {currentFrame.openedVotes} / {currentFrame.totalVotes} 票
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#6F9475]/15 border border-[#6F9475]/35 text-[#8BB892]">
              已開完 · 共 {currentFrame.totalVotes} 票（累計 {aggregate?.voterCount ?? 0} 人次）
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
        />
      ) : (
        <ResultBarList
          items={ranked}
          size={size}
          animationKey={animationKey}
          liveTally={animate}
          isFinal={isFinished}
        />
      )}
    </div>
  );
}
