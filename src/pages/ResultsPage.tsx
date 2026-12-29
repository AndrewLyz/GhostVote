import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FastForward,
  Loader2,
  Lock,
  Maximize,
  Minimize,
  Sparkles,
  Users,
} from 'lucide-react';
import { isFirebaseConfigured } from '../services/firebase';
import { subscribeAllAggregates } from '../services/voteRepository';
import { useResolvedEvent } from '../hooks/useResolvedEvent';
import {
  buildRevealGroups,
  getVisibleRevealGroups,
  isSingleShotRevealScope,
  isTallyRevealStyle,
  resolveGroupByOwner,
  resolveRevealScope,
  resolveStepData,
} from '../domain/reveal';
import { getToneTokens } from '../domain/theme';
import type { RoundAggregate } from '../domain/types';
import { getVotingUrl } from '../utils/url';
import { EventNotFoundNotice } from '../components/EventNotFoundNotice';
import { FirebaseSetupNotice } from '../components/FirebaseSetupNotice';
import { TallyResultCard } from '../components/TallyResultCard';

export function ResultsPage() {
  const resolved = useResolvedEvent();
  const settings = resolved.event;
  const eventId = resolved.eventId;

  const [aggregates, setAggregates] = useState<Record<string, RoundAggregate>>(
    {}
  );
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [focusedGroupIndex, setFocusedGroupIndex] = useState<number>(0);
  const [reviewRoundId, setReviewRoundId] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [animateGroupIndex, setAnimateGroupIndex] = useState<number | null>(
    null
  );
  const [skipSignal, setSkipSignal] = useState<number>(0);
  const [tallyRunning, setTallyRunning] = useState<boolean>(false);

  const prevRevealedStepRef = useRef<number>(0);
  const prevPhaseRef = useRef<string>('');
  const completedCardsRef = useRef<Set<string>>(new Set());

  const handleCardFinished = (cardKey: string, totalInGroup: number) => {
    completedCardsRef.current.add(cardKey);
    if (completedCardsRef.current.size >= totalInGroup) {
      setTallyRunning(false);
      setAnimateGroupIndex(null);
    }
  };

  const focusGroupForReview = (groupIndex: number) => {
    setFocusedGroupIndex(groupIndex);
    setAnimateGroupIndex(null);
    setTallyRunning(false);
  };

  useEffect(() => {
    if (!eventId || !isFirebaseConfigured) {
      setAggregates({});
      return;
    }
    return subscribeAllAggregates(eventId, (data) => setAggregates(data));
  }, [eventId]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Trigger countdown or live tally animation when reveal advances
  useEffect(() => {
    if (!settings) return;
    const scope = resolveRevealScope(settings);
    const style = settings.revealStyle ?? 'countdown';
    const prevStep = prevRevealedStepRef.current;
    const prevPhase = prevPhaseRef.current;
    const nextStep = settings.revealedStep;

    prevRevealedStepRef.current = nextStep;
    prevPhaseRef.current = settings.phase;
    setReviewRoundId(null);

    if (settings.phase !== 'revealed') {
      setCountdown(null);
      setAnimateGroupIndex(null);
      setTallyRunning(false);
      return;
    }

    if (isSingleShotRevealScope(scope)) {
      if (prevPhase !== 'revealed' && isTallyRevealStyle(style)) {
        completedCardsRef.current = new Set();
        setAnimateGroupIndex(1);
        setTallyRunning(true);
        setSkipSignal(0);
      } else if (!isTallyRevealStyle(style)) {
        setAnimateGroupIndex(null);
        setTallyRunning(false);
      }
      return;
    }

    if (nextStep === 0) {
      setFocusedGroupIndex(0);
      setCountdown(null);
      setAnimateGroupIndex(null);
      setTallyRunning(false);
      return;
    }

    setFocusedGroupIndex(nextStep);

    if (nextStep > prevStep) {
      if (isTallyRevealStyle(style)) {
        completedCardsRef.current = new Set();
        setCountdown(null);
        setAnimateGroupIndex(nextStep);
        setTallyRunning(true);
        setSkipSignal(0);
      } else {
        setAnimateGroupIndex(null);
        setTallyRunning(false);
        setCountdown(3);
        const t1 = window.setTimeout(() => setCountdown(2), 800);
        const t2 = window.setTimeout(() => setCountdown(1), 1600);
        const t3 = window.setTimeout(() => setCountdown(null), 2400);
        return () => {
          window.clearTimeout(t1);
          window.clearTimeout(t2);
          window.clearTimeout(t3);
        };
      }
    }
  }, [
    settings?.phase,
    settings?.revealScope,
    settings?.revealMode,
    settings?.revealStyle,
    settings?.revealedStep,
  ]);

  const votingUrl = useMemo(() => getVotingUrl(eventId), [eventId]);

  const canFullscreen = useMemo(() => {
    if (typeof document === 'undefined') return false;
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    return Boolean(
      document.fullscreenEnabled ||
        (typeof docEl.webkitRequestFullscreen === 'function' &&
          !/iPhone|iPod/i.test(navigator.userAgent))
    );
  }, []);

  const toggleFullscreen = async () => {
    try {
      const doc = document as Document & {
        webkitExitFullscreen?: () => Promise<void> | void;
        webkitFullscreenElement?: Element | null;
      };
      const docEl = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void;
      };
      if (!document.fullscreenElement && !doc.webkitFullscreenElement) {
        if (docEl.requestFullscreen) {
          await docEl.requestFullscreen();
        } else if (docEl.webkitRequestFullscreen) {
          await docEl.webkitRequestFullscreen();
        }
      } else if (document.exitFullscreen) {
        await document.exitFullscreen();
      } else if (doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen();
      }
    } catch {
      // Ignore fullscreen rejection in restricted browsers
    }
  };

  if (!isFirebaseConfigured) {
    return <FirebaseSetupNotice />;
  }

  if (resolved.status === 'not_found' && resolved.requestedEventId) {
    return (
      <EventNotFoundNotice
        requestedEventId={resolved.requestedEventId}
        targetRoute="/results"
      />
    );
  }

  if (resolved.status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center gap-3 text-[#A5A29A]">
        <Loader2 className="w-7 h-7 animate-spin text-[#74A07D]" />
        <span className="text-lg">載入投影看板中…</span>
      </div>
    );
  }

  if (!settings || settings.rounds.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8 text-center">
        <div className="space-y-3">
          <p className="text-sm uppercase tracking-[0.25em] text-[#74716A]">
            GhostVote Projector
          </p>
          <h1 className="text-3xl font-medium">等待主持人初始化活動</h1>
        </div>
      </div>
    );
  }

  const currentRound = settings.rounds[settings.currentRoundIndex];
  const currentVoterCount = currentRound
    ? aggregates[currentRound.id]?.voterCount ?? 0
    : 0;
  const maxRoundVoterCount = Math.max(
    0,
    ...Object.values(aggregates).map((a) => a.voterCount)
  );

  const revealScope = resolveRevealScope(settings);
  const isSingleShot = isSingleShotRevealScope(revealScope);
  const groupByOwner = resolveGroupByOwner(settings);
  const allGroups = buildRevealGroups(settings.rounds, revealScope, aggregates, {
    groupByOwner,
  });
  const visibleGroups = getVisibleRevealGroups(settings, aggregates);
  const activeGroup =
    visibleGroups.find((g) => g.groupIndex === focusedGroupIndex) ??
    visibleGroups[visibleGroups.length - 1];

  const reviewRound = reviewRoundId
    ? settings.rounds.find((r) => r.id === reviewRoundId) ?? null
    : null;

  const isAllRevealed =
    settings.phase === 'revealed' &&
    countdown === null &&
    !tallyRunning &&
    (isSingleShot ||
      (allGroups.length > 0 && visibleGroups.length >= allGroups.length));

  const showRoundReviewBar = isAllRevealed && settings.rounds.length > 1;

  const lockViewportHeight =
    settings.phase === 'revealed' &&
    countdown === null &&
    (visibleGroups.length > 0 || isSingleShot);

  return (
    <div
      className={`flex flex-col bg-[#131312] text-[#EEEDE8] px-4 pt-safe pb-safe md:px-10 md:py-5 ${
        lockViewportHeight
          ? 'min-h-dvh lg:h-dvh lg:overflow-hidden'
          : 'min-h-dvh'
      }`}
    >
      {/* Compact Top Bar */}
      <header className="flex items-center justify-between gap-4 pb-3.5 border-b border-white/[0.07] shrink-0">
        <div className="min-w-0 flex items-baseline gap-3">
          <p className="text-[10px] uppercase tracking-[0.26em] text-[#74716A] shrink-0 hidden sm:block">
            GhostVote
          </p>
          <h1 className="text-lg md:text-2xl font-medium tracking-tight truncate text-[#F6F5F0]">
            {settings.eventTitle}
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {settings.phase === 'revealed' && tallyRunning && (
            <button
              type="button"
              onClick={() => {
                setSkipSignal((s) => s + 1);
                setTallyRunning(false);
                setAnimateGroupIndex(null);
              }}
              className="px-3.5 py-2 rounded-xl glass-pill hover:bg-white/[0.08] text-xs md:text-sm text-[#E3B873] flex items-center gap-1.5 transition-colors"
            >
              <FastForward className="w-3.5 h-3.5" /> 略過動畫
            </button>
          )}

          {canFullscreen && (
            <button
              type="button"
              onClick={toggleFullscreen}
              className={`px-3.5 py-2 rounded-xl glass-pill hover:bg-white/[0.08] text-xs md:text-sm text-[#A5A29A] hover:text-[#EEEDE8] flex items-center gap-1.5 transition-all ${
                isFullscreen ? 'opacity-35 hover:opacity-100' : ''
              }`}
            >
              {isFullscreen ? (
                <>
                  <Minimize className="w-4 h-4" /> 離開全螢幕
                </>
              ) : (
                <>
                  <Maximize className="w-4 h-4" /> 全螢幕投影
                </>
              )}
            </button>
          )}
        </div>
      </header>

      {/* Main Projector Body */}
      <main
        className={`flex-1 flex flex-col max-w-7xl w-full mx-auto min-h-0 ${
          lockViewportHeight ? 'pt-3.5 pb-1' : 'justify-center py-6'
        }`}
      >
        {/* PHASE: VOTING */}
        {settings.phase === 'voting' && currentRound && (
          <div
            key={`voting-${currentRound.id}`}
            className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center animate-stage-enter"
          >
            <div className="space-y-8">
              <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-[#74A07D]/15 border border-[#74A07D]/35 text-[#92BD9A] text-lg font-medium tabular-nums">
                <span className="w-2.5 h-2.5 rounded-full bg-[#92BD9A] animate-pulse" />
                第 {settings.currentRoundIndex + 1} / {settings.rounds.length}{' '}
                輪進行中
              </div>

              <div className="space-y-4">
                <h2 className="text-4xl md:text-6xl font-medium leading-tight tracking-tight text-[#F6F5F0]">
                  {currentRound.title}
                </h2>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  {currentRound.categories.map((cat) => {
                    const tokens = getToneTokens(cat.label, cat.tone);
                    return (
                      <span
                        key={cat.id}
                        className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-base ${tokens.badgeBg}`}
                      >
                        <span className={`w-2 h-2 rounded-full ${tokens.dot}`} />
                        {cat.label}
                      </span>
                    );
                  })}
                </div>
              </div>

              <div className="glass-card rounded-2xl p-6 inline-flex items-center gap-6">
                <div className="w-14 h-14 rounded-2xl bg-[#74A07D]/15 border border-[#74A07D]/35 flex items-center justify-center">
                  <Users className="w-7 h-7 text-[#92BD9A]" />
                </div>
                <div>
                  <p className="text-sm text-[#A5A29A] tracking-wide">
                    本輪已投票人數
                  </p>
                  <p className="text-5xl md:text-6xl font-mono tabular-nums font-semibold text-[#F6F5F0] mt-1">
                    <span key={currentVoterCount} className="animate-number-pop">
                      {currentVoterCount}
                    </span>
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center glass-card rounded-3xl p-6 sm:p-8 md:p-12 space-y-6">
              <div className="bg-[#F6F5F0] p-5 sm:p-6 rounded-2xl shadow-lg w-full max-w-[300px]">
                <QRCodeSVG
                  value={votingUrl}
                  size={256}
                  style={{ width: '100%', height: 'auto' }}
                  level="M"
                  bgColor="#F6F5F0"
                  fgColor="#131312"
                />
              </div>
              <div className="text-center space-y-1.5">
                <p className="text-2xl font-medium text-[#F6F5F0]">
                  掃碼加入匿名投票
                </p>
                <p className="text-sm text-[#A5A29A] font-mono break-all">
                  {votingUrl}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* PHASE: CLOSED */}
        {settings.phase === 'closed' && (
          <div
            key="phase-closed"
            className="text-center space-y-8 py-14 animate-stage-enter"
          >
            <div className="inline-flex items-center gap-2.5 px-5 py-2 rounded-full bg-[#D4A459]/15 border border-[#D4A459]/35 text-[#E3B873] text-lg font-medium">
              <Lock className="w-5 h-5" />
              全部輪次投票已截止
            </div>
            <h2 className="text-5xl md:text-7xl font-medium tracking-tight text-[#F6F5F0]">
              準備統一開票…
            </h2>
            <p className="text-2xl md:text-3xl text-[#A5A29A] tabular-nums">
              最高單輪累計{' '}
              <span className="font-mono text-[#F6F5F0] font-semibold text-4xl mx-1.5">
                {maxRoundVoterCount}
              </span>{' '}
              位匿名參與者完成投票
            </p>
          </div>
        )}

        {/* PHASE: REVEALED */}
        {settings.phase === 'revealed' && (
          <div
            key="phase-revealed"
            className="animate-stage-enter flex-1 flex flex-col min-h-0 gap-3"
          >
            {/* Post-Reveal Round Switcher Bar */}
            {showRoundReviewBar && (
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <span className="text-[11px] text-[#74716A] shrink-0 mr-1">
                  檢視切換：
                </span>
                <button
                  type="button"
                  onClick={() => setReviewRoundId(null)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs border transition-colors ${
                    reviewRoundId === null
                      ? 'bg-[#74A07D]/20 border-[#74A07D]/60 text-[#92BD9A] font-medium'
                      : 'glass-pill text-[#A5A29A] hover:text-[#EEEDE8]'
                  }`}
                >
                  {revealScope.startsWith('combined')
                    ? '全輪合併總計'
                    : '開票主畫面'}
                </button>
                {settings.rounds.map((r, idx) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setReviewRoundId(r.id)}
                    className={`shrink-0 px-3 py-1.5 rounded-full text-xs border transition-colors tabular-nums ${
                      reviewRoundId === r.id
                        ? 'bg-white/[0.14] border-white/[0.3] text-[#F6F5F0] font-medium'
                        : 'glass-pill text-[#A5A29A] hover:text-[#EEEDE8]'
                    }`}
                  >
                    R{idx + 1} · {r.title}
                  </button>
                ))}
              </div>
            )}

            {reviewRound ? (
              <div
                key={`review-round-${reviewRound.id}`}
                className="flex-1 flex flex-col min-h-0 gap-3 animate-card-reveal"
              >
                <div className="flex items-baseline justify-between gap-3 shrink-0">
                  <h2 className="text-xl md:text-2xl font-semibold text-[#F6F5F0]">
                    {reviewRound.title}
                  </h2>
                  <p className="text-xs md:text-sm text-[#A5A29A] font-mono tabular-nums">
                    本輪共 {aggregates[reviewRound.id]?.voterCount ?? 0} 人參與
                  </p>
                </div>
                <div
                  className={`flex-1 min-h-0 ${
                    reviewRound.categories.length > 1
                      ? 'grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6'
                      : 'flex flex-col'
                  }`}
                >
                  {reviewRound.categories.map((cat) => (
                    <section
                      key={`${reviewRound.id}-${cat.id}`}
                      className="flex-1 min-h-0 flex flex-col"
                    >
                      <TallyResultCard
                        round={reviewRound}
                        categoryId={cat.id}
                        categoryLabel={cat.label}
                        categoryTone={cat.tone}
                        aggregate={aggregates[reviewRound.id]}
                        animate={false}
                        skipSignal={0}
                        size={
                          reviewRound.categories.length > 1
                            ? 'compact'
                            : 'projector'
                        }
                        chartVariant="vertical"
                        showOwnerInLabel
                        animationKey={`review-${reviewRound.id}-${cat.id}`}
                      />
                    </section>
                  ))}
                </div>
              </div>
            ) : countdown !== null ? (
              <div className="flex flex-col items-center justify-center py-20 space-y-6">
                <p className="text-2xl md:text-3xl text-[#A5A29A] tracking-widest">
                  即將揭曉：{activeGroup?.title}
                </p>
                <div
                  key={countdown}
                  className="text-[10rem] leading-none font-mono tabular-nums font-semibold text-[#E3B873] animate-countdown-step"
                >
                  {countdown}
                </div>
              </div>
            ) : !isSingleShot ? (
              visibleGroups.length === 0 || !activeGroup ? (
                /* Unrevealed Liquid Glass Mystery Cards */
                <div className="space-y-10 py-6">
                  <div className="text-center space-y-3">
                    <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full glass-pill text-sm text-[#E3B873]">
                      <Sparkles className="w-4 h-4" />
                      開票時刻到來
                    </div>
                    <h2 className="text-4xl md:text-5xl font-medium text-[#F6F5F0]">
                      等待主持人依序揭曉
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 max-w-5xl mx-auto">
                    {allGroups.map((group) => (
                      <div
                        key={group.groupIndex}
                        className="glass-card rounded-2xl p-6 flex flex-col justify-between gap-5 min-h-[156px]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono tabular-nums text-xs px-2.5 py-1 rounded-full glass-pill text-[#A5A29A]">
                            #{group.groupIndex}
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-xs text-[#74716A]">
                            <Lock className="w-3.5 h-3.5" /> 尚未揭曉
                          </span>
                        </div>
                        <div className="space-y-1">
                          <p className="text-xs text-[#74716A]">
                            {group.subtitle}
                          </p>
                          <p className="text-2xl font-medium text-[#EEEDE8]/85">
                            {group.title}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col min-h-0 gap-3">
                  {/* Compact Top Frosted Reveal Progress Rail */}
                  {allGroups.length > 1 && (
                    <div className="flex items-center justify-between gap-3 shrink-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {allGroups.map((group) => {
                          const isRevealed =
                            group.groupIndex <= visibleGroups.length;
                          const isFocused =
                            group.groupIndex === activeGroup.groupIndex;
                          return (
                            <button
                              key={group.groupIndex}
                              type="button"
                              disabled={!isRevealed}
                              onClick={() =>
                                focusGroupForReview(group.groupIndex)
                              }
                              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border transition-all tabular-nums ${
                                isFocused
                                  ? 'bg-white/[0.12] border-white/[0.28] text-[#F6F5F0] font-medium'
                                  : isRevealed
                                    ? 'glass-pill text-[#A5A29A] hover:text-[#EEEDE8]'
                                    : 'bg-white/[0.02] border-white/[0.05] text-[#74716A] cursor-not-allowed'
                              }`}
                            >
                              {isRevealed ? (
                                <Check className="w-3 h-3 text-[#92BD9A]" />
                              ) : (
                                <Lock className="w-3 h-3" />
                              )}
                              <span>
                                #{group.groupIndex} {group.title}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {visibleGroups.length > 1 && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={activeGroup.groupIndex <= 1}
                            onClick={() =>
                              focusGroupForReview(
                                Math.max(1, activeGroup.groupIndex - 1)
                              )
                            }
                            aria-label="上一項已揭曉結果"
                            className="p-2 rounded-xl glass-pill disabled:opacity-25 hover:bg-white/[0.08]"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={
                              activeGroup.groupIndex >= visibleGroups.length
                            }
                            onClick={() =>
                              focusGroupForReview(
                                Math.min(
                                  visibleGroups.length,
                                  activeGroup.groupIndex + 1
                                )
                              )
                            }
                            aria-label="下一項已揭曉結果"
                            className="p-2 rounded-xl glass-pill disabled:opacity-25 hover:bg-white/[0.08]"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Active Revealed Group — stretches to fill remaining viewport height */}
                  <div
                    key={`revealed-group-${activeGroup.groupIndex}`}
                    className="flex-1 flex flex-col min-h-0 animate-card-reveal"
                  >
                    <div
                      className={`flex-1 min-h-0 ${
                        activeGroup.steps.length > 1
                          ? 'grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6'
                          : 'flex flex-col'
                      }`}
                    >
                      {activeGroup.steps.map((step) => {
                        const resolved = resolveStepData(
                          settings,
                          step,
                          aggregates
                        );
                        if (!resolved) return null;
                        const shouldAnimate =
                          animateGroupIndex === activeGroup.groupIndex;

                        return (
                          <div
                            key={`${step.roundId}-${step.categoryId}`}
                            className="flex-1 min-h-0 flex flex-col"
                          >
                            <TallyResultCard
                              round={resolved.round}
                              categoryId={step.categoryId}
                              categoryLabel={step.categoryLabel}
                              categoryTone={step.tone}
                              roundTitle={activeGroup.subtitle}
                              aggregate={resolved.aggregate}
                              animate={shouldAnimate}
                              tallyMode={
                                settings.revealStyle === 'election'
                                  ? 'random'
                                  : 'suspense'
                              }
                              skipSignal={skipSignal}
                              size={
                                activeGroup.steps.length > 1
                                  ? 'compact'
                                  : 'projector'
                              }
                              chartVariant="vertical"
                              showOwnerInLabel={!step.isCombined}
                              animationKey={`group-${activeGroup.groupIndex}-${step.categoryId}`}
                              onFinished={() =>
                                handleCardFinished(
                                  `${step.roundId}-${step.categoryId}`,
                                  activeGroup.steps.length
                                )
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )
            ) : (
              /* Reveal Scope: combined-all | all */
              <div className="flex-1 flex flex-col min-h-0 gap-3 animate-card-reveal">
                {allGroups[0] && (
                  <div className="flex items-baseline justify-between gap-3 shrink-0">
                    <h2 className="text-xl md:text-2xl font-semibold text-[#F6F5F0]">
                      {allGroups[0].title}
                    </h2>
                    <p className="text-xs md:text-sm text-[#92BD9A] font-medium">
                      {allGroups[0].subtitle}
                    </p>
                  </div>
                )}
                <div
                  className={`flex-1 min-h-0 ${
                    (allGroups[0]?.steps.length ?? 0) > 1
                      ? 'grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6'
                      : 'flex flex-col'
                  }`}
                >
                  {allGroups[0]?.steps.map((step) => {
                    const resolved = resolveStepData(
                      settings,
                      step,
                      aggregates
                    );
                    if (!resolved) return null;

                    return (
                      <section
                        key={`${step.roundId}-${step.categoryId}`}
                        className="flex-1 min-h-0 flex flex-col"
                      >
                        <TallyResultCard
                          round={resolved.round}
                          categoryId={step.categoryId}
                          categoryLabel={step.categoryLabel}
                          categoryTone={step.tone}
                          roundTitle={step.roundTitle}
                          aggregate={resolved.aggregate}
                          animate={animateGroupIndex === 1}
                          tallyMode={
                            settings.revealStyle === 'election'
                              ? 'random'
                              : 'suspense'
                          }
                          skipSignal={skipSignal}
                          size={
                            (allGroups[0]?.steps.length ?? 0) > 1
                              ? 'compact'
                              : 'projector'
                          }
                          chartVariant="vertical"
                          showOwnerInLabel={!step.isCombined}
                          animationKey={`all-${step.stepIndex}`}
                          onFinished={() =>
                            handleCardFinished(
                              `all-${step.stepIndex}`,
                              allGroups[0]?.steps.length ?? 1
                            )
                          }
                        />
                      </section>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
