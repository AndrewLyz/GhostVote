import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart2,
  Bomb,
  Crown,
  FastForward,
  Flame,
  RotateCcw,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  applyBubbleShockwave,
  buildOvertakeRaceTimeline,
  computeBaseDiameter,
  computeBubbleTargetScale,
  interpolateRaceCounts,
  stepBubblePhysics,
  type BubbleBody,
} from '../domain/bubblePhysics';
import { rankOptions } from '../domain/reveal';
import { getToneTokens } from '../domain/theme';
import type {
  CategoryTone,
  RankedOptionResult,
  RoundAggregate,
  RoundConfig,
  TallyMode,
} from '../domain/types';
import { resolveAvatarUrl } from '../utils/avatarImage';
import { ParticipantAvatar } from './ParticipantAvatar';

interface BubbleClashStageProps {
  round: RoundConfig;
  categoryId: string;
  categoryLabel: string;
  categoryTone?: CategoryTone;
  aggregate: RoundAggregate | undefined;
  animate: boolean;
  tallyMode?: TallyMode;
  skipSignal: number;
  size?: 'compact' | 'projector';
  showOwnerInLabel?: boolean;
  participantAvatars?: Record<string, string>;
  animationKey: string;
  onTick?: (progress01: number) => void;
  onProgress?: (openedVotes: number, totalVotes: number, finished: boolean) => void;
  onOvertake?: () => void;
  onFinished?: () => void;
  onSwitchToBarView?: () => void;
}

export function BubbleClashStage({
  round,
  categoryId,
  categoryLabel,
  categoryTone,
  aggregate,
  animate,
  tallyMode = 'suspense',
  skipSignal,
  size = 'projector',
  showOwnerInLabel = false,
  participantAvatars,
  animationKey,
  onTick,
  onProgress,
  onOvertake,
  onFinished,
  onSwitchToBarView,
}: BubbleClashStageProps) {
  const isCompact = size === 'compact';
  const tokens = getToneTokens(categoryLabel, categoryTone);
  const isWorstTone = tokens.tone === 'coral';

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

  const [replayNonce, setReplayNonce] = useState(0);
  const [localAnimate, setLocalAnimate] = useState(animate);

  useEffect(() => {
    setLocalAnimate(animate);
  }, [animate, animationKey]);

  const isFrenzy = tallyMode === 'frenzy';

  const timeline = useMemo(
    () =>
      buildOvertakeRaceTimeline(
        stableFinalCounts,
        `${round.id}-${categoryId}-${animationKey}-${replayNonce}`,
        isFrenzy ? 'frenzy' : 'standard'
      ),
    [stableFinalCounts, round.id, categoryId, animationKey, replayNonce, isFrenzy]
  );

  const lastIndex = timeline.length - 1;
  const [frameIndex, setFrameIndex] = useState<number>(
    localAnimate ? 0 : lastIndex
  );
  const [overtakeBanner, setOvertakeBanner] = useState<{
    name: string;
    seq: number;
  } | null>(null);
  const [shockwaveIds, setShockwaveIds] = useState<Set<string>>(
    () => new Set()
  );

  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ width: 860, height: 460 });
  const bodiesRef = useRef<BubbleBody[]>([]);
  const nodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const reducedMotionRef = useRef(false);

  // Continuous playback refs so 60fps physics smoothly interpolates sizes without stepping
  const raceStartMsRef = useRef<number>(performance.now());
  const isFinalRef = useRef<boolean>(!localAnimate);
  const timelineRef = useRef(timeline);
  timelineRef.current = timeline;
  const candidateIdsRef = useRef<string[]>([]);

  const onTickRef = useRef(onTick);
  onTickRef.current = onTick;
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;
  const onOvertakeRef = useRef(onOvertake);
  onOvertakeRef.current = onOvertake;
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mq.matches;
    const listener = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
    };
    mq.addEventListener?.('change', listener);
    return () => mq.removeEventListener?.('change', listener);
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Batched overtake race timeline driver (for banners, audio ticks & final finish)
  useEffect(() => {
    if (!localAnimate) {
      isFinalRef.current = true;
      setFrameIndex(lastIndex);
      return;
    }
    if (lastIndex <= 0) {
      isFinalRef.current = true;
      setFrameIndex(lastIndex);
      onFinishedRef.current?.();
      return;
    }

    isFinalRef.current = false;
    raceStartMsRef.current = performance.now();
    setFrameIndex(0);
    setOvertakeBanner(null);

    let lastNotified = 0;
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - raceStartMsRef.current;
      let nextIdx = 0;
      while (nextIdx < lastIndex && timeline[nextIdx + 1].atMs <= elapsed) {
        nextIdx += 1;
      }

      if (nextIdx > lastNotified) {
        lastNotified = nextIdx;
        const frame = timeline[nextIdx];
        if (frame && frame.totalVotes > 0) {
          onTickRef.current?.(frame.openedVotes / frame.totalVotes);
        }
      }

      setFrameIndex(nextIdx);
      if (nextIdx < lastIndex) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        isFinalRef.current = true;
        onFinishedRef.current?.();
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [localAnimate, animationKey, replayNonce, lastIndex, timeline]);

  useEffect(() => {
    if (skipSignal > 0 && frameIndex < lastIndex) {
      isFinalRef.current = true;
      setFrameIndex(lastIndex);
      onFinishedRef.current?.();
    }
  }, [skipSignal, lastIndex]);

  const currentFrame = timeline[Math.min(frameIndex, lastIndex)];
  const isFinished = frameIndex >= lastIndex;
  isFinalRef.current = isFinished;

  useEffect(() => {
    onProgressRef.current?.(
      currentFrame.openedVotes,
      currentFrame.totalVotes,
      isFinished
    );
  }, [currentFrame.openedVotes, currentFrame.totalVotes, isFinished]);

  // ALL participants enter the pool together (no 8/10 cap!)
  const allItems = useMemo(
    () =>
      rankOptions(
        round,
        categoryId,
        aggregate,
        localAnimate ? currentFrame.counts : undefined,
        { preserveOrder: true, showOwnerInLabel }
      ),
    [
      round,
      categoryId,
      aggregate,
      localAnimate,
      currentFrame.counts,
      showOwnerInLabel,
    ]
  );

  candidateIdsRef.current = useMemo(
    () => allItems.map((i) => i.optionId),
    [allItems]
  );

  const baseDiameter = computeBaseDiameter(
    stageSize.width,
    stageSize.height,
    allItems.length,
    isCompact
  );
  const baseRadius = baseDiameter / 2;
  const isCrowdedPool = allItems.length >= 14;

  // Sync physics body list & trigger overtake/surge shockwaves
  useEffect(() => {
    const { width, height } = stageSize;
    const cx = width / 2;
    const cy = height / 2;
    const existingMap = new Map(bodiesRef.current.map((b) => [b.id, b]));
    const count = Math.max(allItems.length, 1);

    const liveMax = Math.max(...allItems.map((i) => i.votes), 0);
    const liveMin = Math.min(...allItems.map((i) => i.votes), liveMax);

    const nextBodies: BubbleBody[] = allItems.map((item, idx) => {
      const isLeader = item.rank === 1 && item.votes > 0;
      const targetScale = computeBubbleTargetScale({
        votes: item.votes,
        liveMax,
        liveMin,
        isFinalChampion: isFinished && isLeader,
        compact: isCompact,
      });
      const ratio = liveMax > 0 ? Math.min(1, item.votes / liveMax) : 0;
      const prev = existingMap.get(item.optionId);

      if (prev) {
        prev.baseRadius = baseRadius;
        prev.votes = item.votes;
        prev.ratio = ratio;
        prev.isLeader = isLeader;
        if (isFinished) {
          prev.targetScale = targetScale;
        }
        return prev;
      }

      // Spawn bubbles along concentric golden-angle spiral so even 25+ start cleanly separated
      const goldenAngle = idx * 2.3999632;
      const maxRing = Math.min(width, height) * 0.34;
      const ringRadius = Math.sqrt((idx + 0.5) / count) * maxRing;
      return {
        id: item.optionId,
        x: cx + Math.cos(goldenAngle) * ringRadius,
        y: cy + Math.sin(goldenAngle) * ringRadius,
        vx: (Math.random() - 0.5) * 30,
        vy: (Math.random() - 0.5) * 30,
        baseRadius,
        targetScale,
        visualScale: 0.72,
        scaleVel: 0,
        votes: item.votes,
        ratio,
        isLeader,
      };
    });

    bodiesRef.current = nextBodies;

    if (localAnimate && currentFrame.boostedIds.length > 0 && !isFinished) {
      const boosted = new Set(currentFrame.boostedIds);
      setShockwaveIds(boosted);

      const strength = isFrenzy
        ? currentFrame.leaderChanged
          ? 520
          : 320
        : currentFrame.leaderChanged
          ? 380
          : 180;
      const scaleKick = isFrenzy ? 0.28 : 0.12;
      currentFrame.boostedIds.forEach((id) => {
        applyBubbleShockwave(nextBodies, id, strength, scaleKick);
      });

      if (currentFrame.leaderChanged && currentFrame.leaderId) {
        const newLeader = allItems.find(
          (i) => i.optionId === currentFrame.leaderId
        );
        if (newLeader) {
          setOvertakeBanner({ name: newLeader.name, seq: frameIndex });
          onOvertakeRef.current?.();
        }
      }

      const timer = window.setTimeout(() => setShockwaveIds(new Set()), 520);
      return () => window.clearTimeout(timer);
    }

    if (isFinished) {
      const champ = allItems.find((i) => i.rank === 1 && i.votes > 0);
      if (champ) {
        applyBubbleShockwave(nextBodies, champ.optionId, 340);
      }
    }
  }, [
    allItems,
    baseRadius,
    isFinished,
    isCompact,
    stageSize.width,
    stageSize.height,
    frameIndex,
    localAnimate,
  ]);

  // 60fps Continuous Interpolation + GPU Physics Loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const dtSec = (now - lastTime) / 1000;
      lastTime = now;

      const bodies = bodiesRef.current;
      const isFinalNow = isFinalRef.current;

      // Continuously interpolate smooth vote counts so bubbles smoothly inflate AND deflate!
      if (!isFinalNow && bodies.length > 0) {
        const elapsed = now - raceStartMsRef.current;
        const smoothCounts = interpolateRaceCounts(
          timelineRef.current,
          elapsed,
          candidateIdsRef.current
        );

        let liveMax = 0;
        let liveMin = Number.POSITIVE_INFINITY;
        for (const b of bodies) {
          const v = smoothCounts[b.id] ?? 0;
          if (v > liveMax) liveMax = v;
          if (v < liveMin) liveMin = v;
        }
        if (!Number.isFinite(liveMin)) liveMin = 0;

        for (const b of bodies) {
          const v = smoothCounts[b.id] ?? 0;
          const isLeaderNow = liveMax > 0.01 && v >= liveMax - 0.001;
          b.ratio = liveMax > 0.01 ? Math.min(1, v / liveMax) : 0;
          b.isLeader = isLeaderNow;
          b.targetScale = computeBubbleTargetScale({
            votes: v,
            liveMax,
            liveMin,
            isFinalChampion: false,
            compact: isCompact,
          });
        }
      }

      const fitFactor = stepBubblePhysics(
        bodies,
        stageSize.width,
        stageSize.height,
        dtSec,
        {
          isFinal: isFinalNow,
          reducedMotion: reducedMotionRef.current,
        }
      );

      for (const b of bodies) {
        const el = nodeRefs.current.get(b.id);
        if (!el) continue;
        const renderScale = b.visualScale * fitFactor;
        const tx = b.x - b.baseRadius;
        const ty = b.y - b.baseRadius;
        el.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${renderScale.toFixed(3)})`;
      }

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, [stageSize.width, stageSize.height, isCompact]);

  const avatarSrcOf = (item: RankedOptionResult) =>
    resolveAvatarUrl(item.avatarKey ?? item.name, participantAvatars);

  const handleReplay = () => {
    setOvertakeBanner(null);
    isFinalRef.current = false;
    setLocalAnimate(true);
    setReplayNonce((n) => n + 1);
  };

  const handleJumpFinal = () => {
    isFinalRef.current = true;
    setFrameIndex(lastIndex);
    onFinishedRef.current?.();
  };

  const maxLiveVotes = Math.max(...allItems.map((i) => i.votes), 1);

  return (
    <div className="glass-card p-3.5 md:p-5 flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
      {/* Top Arena Controls & Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          {!isFinished ? (
            <span className="inline-flex items-center gap-1.5 font-bold text-[var(--tone-coral-text)]">
              {isFrenzy ? (
                <Zap className="w-4 h-4 animate-pulse" />
              ) : (
                <Flame className="w-4 h-4 animate-pulse" />
              )}
              {isFrenzy
                ? `狂熱暴衝・連環搶位中！（${currentFrame.openedVotes} / ${currentFrame.totalVotes} 票）`
                : `全員 ${allItems.length} 人泡泡大亂鬥・搶奪 C 位中！（${currentFrame.openedVotes} / ${currentFrame.totalVotes} 票）`}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-bold text-[var(--tone-amber-text)]">
              <Sparkles className="w-4 h-4" />
              C 位霸主誕生！（全員 {allItems.length} 人）
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {!isFinished ? (
            <button
              type="button"
              onClick={handleJumpFinal}
              className="px-2.5 py-1 rounded-full glass-pill text-[11px] font-semibold text-[var(--tone-amber-text)] flex items-center gap-1 active:scale-95"
            >
              <FastForward className="w-3 h-3" /> 直接看最終結果
            </button>
          ) : (
            <button
              type="button"
              onClick={handleReplay}
              className="px-2.5 py-1 rounded-full glass-pill text-[11px] font-semibold text-[var(--text-primary)] flex items-center gap-1 active:scale-95"
            >
              <RotateCcw className="w-3 h-3" /> 重播這場亂鬥
            </button>
          )}

          {onSwitchToBarView && (
            <button
              type="button"
              onClick={onSwitchToBarView}
              className="px-2.5 py-1 rounded-full glass-pill text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-strong)] flex items-center gap-1 active:scale-95"
            >
              <BarChart2 className="w-3 h-3" /> 完整排名
            </button>
          )}
        </div>
      </div>

      {/* Full-Pool 2D Physics Collision Stage (zero clipping, all candidates inside!) */}
      <div
        ref={stageRef}
        className="relative flex-1 min-h-[320px] sm:min-h-[380px] w-full rounded-2xl bg-[var(--bg-well)] border-[length:var(--border-width)] border-[var(--border-subtle)] overflow-hidden"
      >
        {/* Subtle Center C-Spot Target Ring */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-36 h-36 md:w-52 md:h-52 rounded-full border border-dashed border-[var(--border-strong)] opacity-30 flex items-center justify-center"
        >
          <span className="text-[10px] font-mono tracking-[0.25em] uppercase text-[var(--text-muted)]">
            C-SPOT
          </span>
        </div>

        {/* Dramatic Overtake Banner when #1 C-spot changes hands */}
        {overtakeBanner && !isFinished && (
          <div
            key={`overtake-${overtakeBanner.seq}`}
            className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-40 animate-winner-spring"
          >
            <div
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border-[length:var(--border-width)] text-xs sm:text-sm font-extrabold shadow-lg whitespace-nowrap ${tokens.badgeBg}`}
            >
              <Zap className="w-4 h-4" />
              <span>反超！{overtakeBanner.name} 搶走 C 位！</span>
            </div>
          </div>
        )}

        {/* Physics-Driven Floating Avatar Bubbles (ALL participants!) */}
        {allItems.map((item) => {
          const isLeader = item.rank === 1 && item.votes > 0;
          const isSurging = shockwaveIds.has(item.optionId);
          const zIndex = isLeader
            ? 35
            : isSurging
              ? 25
              : 10 + Math.min(12, Math.round((item.votes / maxLiveVotes) * 12));

          return (
            <div
              key={item.optionId}
              ref={(el) => {
                if (el) {
                  nodeRefs.current.set(item.optionId, el);
                } else {
                  nodeRefs.current.delete(item.optionId);
                }
              }}
              className="absolute top-0 left-0 will-change-transform select-none"
              style={{
                width: baseDiameter,
                height: baseDiameter,
                transformOrigin: 'center center',
                zIndex,
              }}
            >
              {/* Expanding Shockwave Halo on Vote Surge / Overtake */}
              {isSurging && (
                <span
                  key={`wave-${item.optionId}-${frameIndex}`}
                  className={`pointer-events-none absolute -inset-2 rounded-full border-2 animate-overtake-ring ${tokens.borderActive}`}
                />
              )}

              {/* Leader Crown / Worst Bomb Dynamic Floating Badge */}
              {isLeader && (
                <span
                  className={`absolute -top-3 left-1/2 -translate-x-1/2 z-20 px-2 py-0.5 rounded-full border-[length:var(--border-width)] inline-flex items-center gap-0.5 text-[10px] font-extrabold animate-badge-bob shadow-md whitespace-nowrap ${tokens.badgeBg}`}
                >
                  {isWorstTone ? (
                    <>
                      <Bomb className="w-3 h-3" />
                      <span>C位戰犯</span>
                    </>
                  ) : (
                    <>
                      <Crown className="w-3 h-3" />
                      <span>C位冠軍</span>
                    </>
                  )}
                </span>
              )}

              {/* Circular Bubble Body */}
              <div
                className={`w-full h-full rounded-full overflow-hidden gv-arena-avatar transition-shadow duration-200 ${
                  isLeader
                    ? `gv-arena-leader ring-3 ${tokens.borderActive}`
                    : isSurging
                      ? 'ring-2 ring-[var(--border-strong)]'
                      : ''
                }`}
              >
                <ParticipantAvatar
                  name={item.avatarKey ?? item.name}
                  src={avatarSrcOf(item)}
                  className={`!w-full !h-full ${
                    isCrowdedPool ? '!text-base' : '!text-xl'
                  }`}
                />
              </div>

              {/* High-Contrast Name + Live Votes Pill anchored cleanly at bottom rim */}
              <div
                className={`pointer-events-none absolute -bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 rounded-full glass-pill whitespace-nowrap shadow-sm ${
                  isCrowdedPool
                    ? 'px-1.5 py-0.5 text-[9px] max-w-[110px]'
                    : 'px-2 py-0.5 text-[10px] max-w-[140px]'
                }`}
              >
                <span className="font-bold text-[var(--text-strong)] truncate max-w-[68px]">
                  {item.name}
                </span>
                <span
                  className={`font-mono tabular-nums font-extrabold ${
                    isLeader ? tokens.text : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {item.votes}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
