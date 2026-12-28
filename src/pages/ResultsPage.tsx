import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ChevronLeft,
  ChevronRight,
  FastForward,
  Loader2,
  Maximize,
  Minimize,
  Sparkles,
  Users,
} from 'lucide-react';
import { isFirebaseConfigured } from '../services/firebase';
import {
  subscribeAllAggregates,
  subscribeEventSettings,
} from '../services/voteRepository';
import {
  buildRevealGroups,
  getVisibleRevealGroups,
  isSingleShotRevealScope,
  resolveRevealScope,
  resolveStepData,
} from '../domain/reveal';
import type { EventSettings, RoundAggregate } from '../domain/types';
import { getVotingUrl } from '../utils/url';
import { FirebaseSetupNotice } from '../components/FirebaseSetupNotice';
import { TallyResultCard } from '../components/TallyResultCard';

export function ResultsPage() {
  const [settings, setSettings] = useState<EventSettings | null | undefined>(
    undefined
  );
  const [aggregates, setAggregates] = useState<Record<string, RoundAggregate>>(
    {}
  );
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [focusedGroupIndex, setFocusedGroupIndex] = useState<number>(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [animateGroupIndex, setAnimateGroupIndex] = useState<number | null>(
    null
  );
  const [skipSignal, setSkipSignal] = useState<number>(0);
  const [tallyRunning, setTallyRunning] = useState<boolean>(false);

  const prevRevealedStepRef = useRef<number>(0);
  const prevPhaseRef = useRef<string>('');

  useEffect(() => {
    if (!isFirebaseConfigured) return;

    const unsubSettings = subscribeEventSettings((data) => setSettings(data));
    const unsubAggs = subscribeAllAggregates((data) => setAggregates(data));
    return () => {
      unsubSettings();
      unsubAggs();
    };
  }, []);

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

    if (settings.phase !== 'revealed') {
      setCountdown(null);
      setAnimateGroupIndex(null);
      setTallyRunning(false);
      return;
    }

    if (isSingleShotRevealScope(scope)) {
      if (prevPhase !== 'revealed' && style === 'tally') {
        setAnimateGroupIndex(1);
        setTallyRunning(true);
        setSkipSignal(0);
      } else if (style !== 'tally') {
        setAnimateGroupIndex(null);
        setTallyRunning(false);
      }
      return;
    }

    // scope === 'category' | 'round'
    if (nextStep === 0) {
      setFocusedGroupIndex(0);
      setCountdown(null);
      setAnimateGroupIndex(null);
      setTallyRunning(false);
      return;
    }

    setFocusedGroupIndex(nextStep);

    if (nextStep > prevStep) {
      if (style === 'tally') {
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

  const votingUrl = useMemo(() => getVotingUrl(), []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen rejection in restricted browsers
    }
  };

  if (!isFirebaseConfigured) {
    return <FirebaseSetupNotice />;
  }

  if (settings === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center gap-3 text-[#A3A098]">
        <Loader2 className="w-7 h-7 animate-spin text-[#6F9475]" />
        <span className="text-lg">載入投影看板中…</span>
      </div>
    );
  }

  if (settings === null || settings.rounds.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8 text-center">
        <div className="space-y-3">
          <p className="text-sm uppercase tracking-[0.25em] text-[#726F68]">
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
  const allGroups = buildRevealGroups(settings.rounds, revealScope, aggregates);
  const visibleGroups = getVisibleRevealGroups(settings, aggregates);
  const activeGroup =
    visibleGroups.find((g) => g.groupIndex === focusedGroupIndex) ??
    visibleGroups[visibleGroups.length - 1];

  return (
    <div className="min-h-screen flex flex-col bg-[#141413] text-[#EBE9E4] p-6 md:p-10">
      {/* Top Bar */}
      <header className="flex items-center justify-between gap-4 pb-6 border-b border-[#262623]">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-[#726F68]">
            GhostVote
          </p>
          <h1 className="text-2xl md:text-4xl font-medium tracking-tight mt-0.5">
            {settings.eventTitle}
          </h1>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {settings.phase === 'revealed' && tallyRunning && (
            <button
              type="button"
              onClick={() => {
                setSkipSignal((s) => s + 1);
                setTallyRunning(false);
              }}
              className="px-3.5 py-2.5 rounded-xl bg-[#262623] hover:bg-[#31312D] border border-[#464640] text-sm text-[#E0B36B] flex items-center gap-1.5 transition-colors"
            >
              <FastForward className="w-4 h-4" /> 略過動畫
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            className="px-4 py-2.5 rounded-xl bg-[#1E1E1C] hover:bg-[#262623] border border-[#31312D] text-sm text-[#A3A098] hover:text-[#EBE9E4] flex items-center gap-2 transition-colors"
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
        </div>
      </header>

      {/* Main Projector Body */}
      <main className="flex-1 flex flex-col justify-center py-8 max-w-6xl w-full mx-auto">
        {/* PHASE: VOTING */}
        {settings.phase === 'voting' && currentRound && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
            <div className="space-y-8">
              <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-[#6F9475]/15 border border-[#6F9475]/35 text-[#8BB892] text-lg font-medium">
                <span className="w-2.5 h-2.5 rounded-full bg-[#8BB892] animate-pulse" />
                第 {settings.currentRoundIndex + 1} / {settings.rounds.length}{' '}
                輪進行中
              </div>

              <div className="space-y-3">
                <h2 className="text-4xl md:text-5xl font-medium leading-tight">
                  {currentRound.title}
                </h2>
                <p className="text-xl text-[#A3A098]">
                  本輪子題：
                  {currentRound.categories.map((c) => c.label).join(' ／ ')}
                </p>
              </div>

              <div className="bg-[#1E1E1C] border border-[#31312D] rounded-2xl p-6 inline-flex items-center gap-5">
                <Users className="w-10 h-10 text-[#6F9475]" />
                <div>
                  <p className="text-sm text-[#A3A098] tracking-wide">
                    本輪已投票人數
                  </p>
                  <p className="text-5xl font-mono font-semibold text-[#F5F4F0] mt-1">
                    {currentVoterCount}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center bg-[#1E1E1C] border border-[#31312D] rounded-3xl p-8 md:p-10 space-y-5">
              <div className="bg-[#F5F4F0] p-5 rounded-2xl">
                <QRCodeSVG
                  value={votingUrl}
                  size={280}
                  level="M"
                  bgColor="#F5F4F0"
                  fgColor="#141413"
                />
              </div>
              <div className="text-center space-y-1">
                <p className="text-xl font-medium">掃碼加入匿名投票</p>
                <p className="text-sm text-[#A3A098] font-mono break-all">
                  {votingUrl}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* PHASE: CLOSED */}
        {settings.phase === 'closed' && (
          <div className="text-center space-y-8 py-12">
            <div className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-[#C99A52]/15 border border-[#C99A52]/35 text-[#E0B36B] text-lg font-medium">
              全部輪次投票已截止
            </div>
            <h2 className="text-4xl md:text-6xl font-medium tracking-tight">
              準備統一開票…
            </h2>
            <p className="text-2xl text-[#A3A098]">
              最高單輪累計{' '}
              <span className="font-mono text-[#F5F4F0] font-semibold text-3xl mx-1">
                {maxRoundVoterCount}
              </span>{' '}
              位匿名參與者完成投票
            </p>
          </div>
        )}

        {/* PHASE: REVEALED */}
        {settings.phase === 'revealed' && (
          <>
            {countdown !== null ? (
              <div className="flex flex-col items-center justify-center py-20 space-y-6">
                <p className="text-2xl text-[#A3A098] tracking-widest">
                  即將揭曉：{activeGroup?.title}
                </p>
                <div
                  key={countdown}
                  className="text-[9rem] leading-none font-mono font-semibold text-[#8BB892] animate-countdown-step"
                >
                  {countdown}
                </div>
              </div>
            ) : !isSingleShot ? (
              visibleGroups.length === 0 || !activeGroup ? (
                <div className="text-center space-y-5 py-20">
                  <Sparkles className="w-14 h-14 mx-auto text-[#C99A52]" />
                  <h2 className="text-4xl md:text-5xl font-medium">
                    開票時刻到來
                  </h2>
                  <p className="text-xl text-[#A3A098]">
                    等待主持人揭曉第 1 {revealScope === 'round' ? '輪' : '個子題'}
                    （共 {allGroups.length}{' '}
                    {revealScope === 'round' ? '輪' : '項'}）…
                  </p>
                </div>
              ) : (
                <div className="space-y-8">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div className="space-y-1.5">
                      <p className="text-lg text-[#8BB892] font-medium">
                        {activeGroup.subtitle}
                      </p>
                      <h2 className="text-4xl md:text-5xl font-semibold">
                        {activeGroup.title}
                      </h2>
                    </div>

                    {visibleGroups.length > 1 && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={activeGroup.groupIndex <= 1}
                          onClick={() =>
                            setFocusedGroupIndex((i) => Math.max(1, i - 1))
                          }
                          aria-label="上一項已揭曉結果"
                          className="p-2.5 rounded-xl bg-[#1E1E1C] border border-[#31312D] disabled:opacity-30 hover:bg-[#262623]"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          disabled={activeGroup.groupIndex >= visibleGroups.length}
                          onClick={() =>
                            setFocusedGroupIndex((i) =>
                              Math.min(visibleGroups.length, i + 1)
                            )
                          }
                          aria-label="下一項已揭曉結果"
                          className="p-2.5 rounded-xl bg-[#1E1E1C] border border-[#31312D] disabled:opacity-30 hover:bg-[#262623]"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div
                    className={
                      activeGroup.steps.length > 1
                        ? 'grid grid-cols-1 lg:grid-cols-2 gap-8'
                        : ''
                    }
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
                        <div key={`${step.roundId}-${step.categoryId}`}>
                          <TallyResultCard
                            round={resolved.round}
                            categoryId={step.categoryId}
                            categoryLabel={step.categoryLabel}
                            aggregate={resolved.aggregate}
                            animate={shouldAnimate}
                            skipSignal={skipSignal}
                            size={
                              activeGroup.steps.length > 1
                                ? 'compact'
                                : 'projector'
                            }
                            chartVariant="vertical"
                            animationKey={`group-${activeGroup.groupIndex}-${step.categoryId}`}
                            onFinished={() => setTallyRunning(false)}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )
            ) : (
              /* Reveal Scope: combined-all | all */
              <div className="space-y-8">
                {allGroups[0] && (
                  <div className="space-y-1">
                    <p className="text-base text-[#8BB892] font-medium">
                      {allGroups[0].subtitle}
                    </p>
                    <h2 className="text-3xl md:text-4xl font-semibold">
                      {allGroups[0].title}
                    </h2>
                  </div>
                )}
                <div
                  className={
                    (allGroups[0]?.steps.length ?? 0) > 1
                      ? 'grid grid-cols-1 xl:grid-cols-2 gap-8'
                      : ''
                  }
                >
                  {allGroups[0]?.steps.map((step) => {
                    const resolved = resolveStepData(
                      settings,
                      step,
                      aggregates
                    );
                    if (!resolved) return null;

                    return (
                      <section key={`${step.roundId}-${step.categoryId}`}>
                        <TallyResultCard
                          round={resolved.round}
                          categoryId={step.categoryId}
                          categoryLabel={step.categoryLabel}
                          roundTitle={step.roundTitle}
                          aggregate={resolved.aggregate}
                          animate={animateGroupIndex === 1}
                          skipSignal={skipSignal}
                          size={
                            (allGroups[0]?.steps.length ?? 0) > 1
                              ? 'compact'
                              : 'projector'
                          }
                          chartVariant="vertical"
                          animationKey={`all-${step.stepIndex}`}
                          onFinished={() => setTallyRunning(false)}
                        />
                      </section>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
