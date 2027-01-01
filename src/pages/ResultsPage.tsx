import { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  BarChart2,
  Check,
  ChevronLeft,
  ChevronRight,
  FastForward,
  Gift,
  Loader2,
  Lock,
  Maximize,
  Minimize,
  Music,
  SlidersHorizontal,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { isFirebaseConfigured } from '../services/firebase';
import { subscribeAllAggregates } from '../services/voteRepository';
import { useResolvedEvent } from '../hooks/useResolvedEvent';
import { useEventTheme } from '../hooks/useEventTheme';
import { useAudio } from '../hooks/useAudio';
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
import type { RevealChartMode, RoundAggregate } from '../domain/types';
import { getVotingUrl } from '../utils/url';
import { fireStageConfetti, fireWinnerConfetti } from '../utils/confetti';
import { EventNotFoundNotice } from '../components/EventNotFoundNotice';
import { FirebaseSetupNotice } from '../components/FirebaseSetupNotice';
import { TallyResultCard } from '../components/TallyResultCard';
import { ThemeAmbientBackdrop } from '../components/ThemeAmbientBackdrop';

export function ResultsPage() {
  const resolved = useResolvedEvent();
  const settings = resolved.event;
  const eventId = resolved.eventId;
  const activeTheme = useEventTheme(settings?.theme);
  const audio = useAudio({
    scope: 'projector',
    theme: activeTheme,
    phase: settings?.phase ?? 'voting',
    remoteSfxEnabled: settings?.audioSfxEnabled,
    remoteBgmEnabled: settings?.audioBgmEnabled,
    remoteSfxVolume: settings?.audioSfxVolume,
    remoteBgmVolume: settings?.audioBgmVolume,
  });
  const audioRef = useRef(audio);
  audioRef.current = audio;
  const [volumeOpen, setVolumeOpen] = useState(false);
  const volumePopoverRef = useRef<HTMLDivElement | null>(null);

  const [localChartOverride, setLocalChartOverride] =
    useState<RevealChartMode | null>(() => {
      try {
        const saved = window.localStorage.getItem('ghostvote.chartMode');
        return saved === 'bar' || saved === 'avatar-arena' ? saved : null;
      } catch {
        return null;
      }
    });
  const [lastRemoteChartMode, setLastRemoteChartMode] = useState<
    RevealChartMode | undefined
  >(settings?.revealChartMode);

  useEffect(() => {
    if (settings?.revealChartMode !== lastRemoteChartMode) {
      setLastRemoteChartMode(settings?.revealChartMode);
      if (lastRemoteChartMode !== undefined) {
        setLocalChartOverride(null);
        try {
          window.localStorage.removeItem('ghostvote.chartMode');
        } catch {
          // Ignore storage failures
        }
      }
    }
  }, [settings?.revealChartMode, lastRemoteChartMode]);

  const effectiveChartMode: RevealChartMode =
    localChartOverride ?? settings?.revealChartMode ?? 'bar';

  const toggleChartMode = () => {
    const next: RevealChartMode =
      effectiveChartMode === 'bar' ? 'avatar-arena' : 'bar';
    setLocalChartOverride(next);
    try {
      window.localStorage.setItem('ghostvote.chartMode', next);
    } catch {
      // Ignore storage failures
    }
  };

  useEffect(() => {
    if (!volumeOpen) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (
        volumePopoverRef.current &&
        !volumePopoverRef.current.contains(e.target as Node)
      ) {
        setVolumeOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, [volumeOpen]);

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
  const prevRoundIndexRef = useRef<number | null>(null);
  const completedCardsRef = useRef<Set<string>>(new Set());

  const handleCardFinished = (cardKey: string, totalInGroup: number) => {
    if (animateGroupIndex === null) return;
    completedCardsRef.current.add(cardKey);
    if (completedCardsRef.current.size >= totalInGroup) {
      setTallyRunning(false);
      setAnimateGroupIndex(null);
      fireWinnerConfetti(activeTheme);
      audioRef.current.sfx.winnerFanfare();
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

  // Subtle celebratory confetti when switching voting rounds on projector
  useEffect(() => {
    if (!settings) return;
    const prevIdx = prevRoundIndexRef.current;
    prevRoundIndexRef.current = settings.currentRoundIndex;

    if (
      prevIdx !== null &&
      prevIdx !== settings.currentRoundIndex &&
      settings.phase === 'voting'
    ) {
      fireStageConfetti(activeTheme);
      audioRef.current.sfx.transitionDrumroll();
    }
  }, [settings?.currentRoundIndex, settings?.phase, activeTheme]);

  // Trigger countdown, live tally animation, and confetti when reveal advances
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

    if (prevPhase !== '' && prevPhase !== 'revealed') {
      fireStageConfetti(activeTheme);
      audioRef.current.sfx.transitionDrumroll();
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
        if (prevPhase !== '' && prevPhase !== 'revealed') {
          window.setTimeout(() => {
            fireWinnerConfetti(activeTheme);
            audioRef.current.sfx.winnerFanfare();
          }, 350);
        }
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
        audioRef.current.sfx.transitionDrumroll();
      } else {
        setAnimateGroupIndex(null);
        setTallyRunning(false);
        setCountdown(3);
        audioRef.current.sfx.countdownTick(3);
        const t1 = window.setTimeout(() => {
          setCountdown(2);
          audioRef.current.sfx.countdownTick(2);
        }, 800);
        const t2 = window.setTimeout(() => {
          setCountdown(1);
          audioRef.current.sfx.countdownTick(1);
        }, 1600);
        const t3 = window.setTimeout(() => {
          setCountdown(null);
          audioRef.current.sfx.countdownTick(0);
          fireWinnerConfetti(activeTheme);
          window.setTimeout(() => audioRef.current.sfx.winnerFanfare(), 160);
        }, 2400);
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
    activeTheme,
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
      <div className="min-h-screen gv-stage-bg flex items-center justify-center gap-3 text-[var(--text-secondary)]">
        <Loader2 className="w-7 h-7 animate-spin text-[var(--accent-sage)]" />
        <span className="text-lg">載入投影看板中…</span>
      </div>
    );
  }

  if (!settings || settings.rounds.length === 0) {
    return (
      <div className="min-h-screen gv-stage-bg flex items-center justify-center p-8 text-center">
        <div className="space-y-3">
          <p className="text-sm uppercase tracking-[0.25em] text-[var(--text-muted)]">
            GhostVote Projector
          </p>
          <h1 className="gv-heading text-3xl font-semibold text-[var(--text-strong)]">
            等待主持人初始化活動
          </h1>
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
      className={`gv-stage-bg flex flex-col px-4 pt-safe pb-safe md:px-10 md:py-5 ${
        lockViewportHeight
          ? 'min-h-dvh lg:h-dvh lg:overflow-hidden'
          : 'min-h-dvh'
      }`}
    >
      <ThemeAmbientBackdrop theme={activeTheme} density="projector" />

      {/* Compact Top Bar — z-30 so volume popover cleanly floats above <main> (z-10) */}
      <header className="relative z-30 flex items-center justify-between gap-4 pb-3.5 border-b-[length:var(--border-width)] border-[var(--border-subtle)] shrink-0">
        <div className="min-w-0 flex items-baseline gap-3">
          <p className="text-[10px] uppercase tracking-[0.26em] text-[var(--text-muted)] shrink-0 hidden sm:block font-semibold">
            GhostVote
          </p>
          <h1 className="gv-heading text-lg md:text-2xl font-bold tracking-tight truncate text-[var(--text-strong)]">
            {settings.eventTitle}
          </h1>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {audio.needsUnlockPrompt && (
            <button
              type="button"
              onClick={audio.unlockAudio}
              className="px-3 py-1.5 sm:py-2 rounded-xl bg-[var(--tone-amber-badge-bg)] border-[length:var(--border-width)] border-[var(--tone-amber-border)] text-[var(--tone-amber-badge-text)] text-xs font-bold flex items-center gap-1.5 shadow-[var(--shadow-pill)] animate-pulse"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">點擊啟用現場音效</span>
              <span className="sm:hidden">啟用音效</span>
            </button>
          )}

          <button
            type="button"
            onClick={audio.toggleSfx}
            aria-label={audio.sfxEnabled ? '關閉現場音效' : '開啟現場音效'}
            title={audio.sfxEnabled ? '音效：開啟' : '音效：關閉'}
            className={`px-2.5 py-2 rounded-xl glass-pill text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 ${
              audio.sfxEnabled
                ? 'text-[var(--tone-sage-text)]'
                : 'text-[var(--text-muted)] opacity-75'
            }`}
          >
            {audio.sfxEnabled ? (
              <Volume2 className="w-4 h-4" />
            ) : (
              <VolumeX className="w-4 h-4" />
            )}
            <span className="hidden md:inline">音效</span>
          </button>

          <button
            type="button"
            onClick={audio.toggleBgm}
            aria-label={audio.bgmEnabled ? '關閉背景音樂' : '開啟背景音樂'}
            title={audio.bgmEnabled ? '背景音樂：開啟' : '背景音樂：關閉'}
            className={`px-2.5 py-2 rounded-xl glass-pill text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 ${
              audio.bgmEnabled
                ? 'text-[var(--tone-amber-text)]'
                : 'text-[var(--text-muted)] opacity-75'
            }`}
          >
            <Music className="w-4 h-4" />
            <span className="hidden md:inline">BGM</span>
          </button>

          <div ref={volumePopoverRef} className="relative">
            <button
              type="button"
              onClick={() => setVolumeOpen((v) => !v)}
              aria-label="調整音效與音樂音量"
              title="調整音量"
              className={`p-2 rounded-xl glass-pill text-xs font-semibold flex items-center justify-center transition-all active:scale-95 ${
                volumeOpen
                  ? 'text-[var(--text-strong)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-strong)]'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>

            {volumeOpen && (
              <div className="absolute right-0 mt-2 w-64 glass-card p-4 space-y-3.5 z-50 animate-card-reveal shadow-2xl">
                <p className="text-xs font-bold text-[var(--text-strong)]">
                  本機音量調整
                </p>

                <label className="space-y-1.5 block">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-secondary)] flex items-center gap-1.5 font-medium">
                      <Volume2 className="w-3.5 h-3.5 text-[var(--tone-sage-text)]" />
                      互動音效
                    </span>
                    <span className="font-mono tabular-nums font-bold text-[var(--text-strong)]">
                      {audio.sfxEnabled ? `${audio.sfxVolume}%` : '靜音'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={audio.sfxEnabled ? audio.sfxVolume : 0}
                    onChange={(e) => audio.setSfxVolume(Number(e.target.value))}
                    onPointerUp={() => void audio.previewSfx()}
                    onTouchEnd={() => void audio.previewSfx()}
                    className="w-full accent-[var(--accent-sage)] cursor-pointer h-1.5"
                  />
                </label>

                <label className="space-y-1.5 block">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-secondary)] flex items-center gap-1.5 font-medium">
                      <Music className="w-3.5 h-3.5 text-[var(--tone-amber-text)]" />
                      主題 BGM
                    </span>
                    <span className="font-mono tabular-nums font-bold text-[var(--text-strong)]">
                      {audio.bgmEnabled ? `${audio.bgmVolume}%` : '靜音'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={audio.bgmEnabled ? audio.bgmVolume : 0}
                    onChange={(e) => audio.setBgmVolume(Number(e.target.value))}
                    className="w-full accent-[var(--accent-amber)] cursor-pointer h-1.5"
                  />
                </label>
              </div>
            )}
          </div>

          {settings.phase === 'revealed' && (
            <button
              type="button"
              onClick={toggleChartMode}
              title={
                effectiveChartMode === 'avatar-arena'
                  ? '切換回直條圖檢視'
                  : '切換至泡泡大亂鬥（搶 C 位）模式'
              }
              className={`px-2.5 py-2 rounded-xl glass-pill text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 ${
                effectiveChartMode === 'avatar-arena'
                  ? 'text-[var(--tone-coral-text)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-strong)]'
              }`}
            >
              {effectiveChartMode === 'avatar-arena' ? (
                <>
                  <BarChart2 className="w-4 h-4" />
                  <span className="hidden sm:inline">直條圖</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span className="hidden sm:inline">泡泡大亂鬥</span>
                </>
              )}
            </button>
          )}

          {settings.phase === 'revealed' && tallyRunning && (
            <button
              type="button"
              onClick={() => {
                setSkipSignal((s) => s + 1);
                setTallyRunning(false);
                setAnimateGroupIndex(null);
                fireWinnerConfetti(activeTheme);
                audioRef.current.sfx.winnerFanfare();
              }}
              className="px-3.5 py-2 rounded-xl glass-pill text-xs md:text-sm text-[var(--tone-amber-text)] font-semibold flex items-center gap-1.5 transition-transform active:scale-95"
            >
              <FastForward className="w-3.5 h-3.5" /> 略過動畫
            </button>
          )}

          {canFullscreen && (
            <button
              type="button"
              onClick={toggleFullscreen}
              className={`px-3.5 py-2 rounded-xl glass-pill text-xs md:text-sm text-[var(--text-secondary)] hover:text-[var(--text-strong)] font-medium flex items-center gap-1.5 transition-all active:scale-95 ${
                isFullscreen ? 'opacity-40 hover:opacity-100' : ''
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
        className={`relative z-10 flex-1 flex flex-col max-w-7xl w-full mx-auto min-h-0 ${
          lockViewportHeight ? 'pt-3.5 pb-1' : 'justify-center py-6'
        }`}
      >
        {/* PHASE: COLLECTING (Secret Gift Self-Submission) */}
        {settings.phase === 'collecting' && (
          <div
            key="phase-collecting"
            className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center animate-stage-enter"
          >
            <div className="space-y-8">
              <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-[var(--tone-amber-badge-bg)] border-[length:var(--border-width)] border-[var(--tone-amber-border)] text-[var(--tone-amber-badge-text)] text-lg font-bold shadow-[var(--shadow-pill)]">
                <Gift className="w-5 h-5" />
                秘密登記禮物中
              </div>

              <div className="space-y-4">
                <h2 className="gv-heading text-4xl md:text-6xl font-bold leading-tight tracking-tight text-[var(--text-strong)]">
                  掃碼偷偷登記你準備的禮物！
                </h2>
                <p className="text-lg md:text-xl text-[var(--text-secondary)] leading-relaxed">
                  大家在自己手機上填寫各輪禮物名稱，彼此完全看不到內容，開票時將自動歸戶揭曉冠軍！
                </p>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center glass-card p-6 sm:p-8 md:p-12 space-y-6">
              <div className="bg-[#FFFFFF] p-5 sm:p-6 rounded-2xl border-[length:var(--border-width)] border-[var(--border-strong)] shadow-[var(--shadow-control)] w-full max-w-[300px]">
                <QRCodeSVG
                  value={votingUrl}
                  size={256}
                  style={{ width: '100%', height: 'auto' }}
                  level="M"
                  bgColor="#FFFFFF"
                  fgColor="#131312"
                />
              </div>
              <div className="text-center space-y-1.5">
                <p className="gv-heading text-2xl font-bold text-[var(--text-strong)]">
                  掃碼秘密登記禮物
                </p>
                <p className="text-sm text-[var(--text-secondary)] font-mono break-all">
                  {votingUrl}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* PHASE: VOTING */}
        {settings.phase === 'voting' && currentRound && (
          <div
            key={`voting-${currentRound.id}`}
            className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center animate-stage-enter"
          >
            <div className="space-y-8">
              <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-full bg-[var(--tone-sage-badge-bg)] border-[length:var(--border-width)] border-[var(--tone-sage-border)] text-[var(--tone-sage-badge-text)] text-lg font-bold tabular-nums shadow-[var(--shadow-pill)]">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--tone-sage)] animate-pulse" />
                第 {settings.currentRoundIndex + 1} / {settings.rounds.length}{' '}
                輪進行中
              </div>

              <div className="space-y-4">
                <h2 className="gv-heading text-4xl md:text-6xl font-bold leading-tight tracking-tight text-[var(--text-strong)]">
                  {currentRound.title}
                </h2>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  {currentRound.categories.map((cat) => {
                    const tokens = getToneTokens(cat.label, cat.tone);
                    return (
                      <span
                        key={cat.id}
                        className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border-[length:var(--border-width)] text-base font-semibold shadow-[var(--shadow-pill)] ${tokens.badgeBg}`}
                      >
                        <span className={`w-2 h-2 rounded-full ${tokens.dot}`} />
                        {cat.label}
                      </span>
                    );
                  })}
                </div>
              </div>

              <div className="glass-card p-6 inline-flex items-center gap-6">
                <div className="w-14 h-14 rounded-2xl bg-[var(--tone-sage-badge-bg)] border-[length:var(--border-width)] border-[var(--tone-sage-border)] flex items-center justify-center">
                  <Users className="w-7 h-7 text-[var(--tone-sage-badge-text)]" />
                </div>
                <div>
                  <p className="text-sm text-[var(--text-secondary)] tracking-wide font-medium">
                    本輪已投票人數
                  </p>
                  <p className="text-5xl md:text-6xl font-mono tabular-nums font-bold text-[var(--text-strong)] mt-1">
                    <span key={currentVoterCount} className="animate-number-pop">
                      {currentVoterCount}
                    </span>
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center glass-card p-6 sm:p-8 md:p-12 space-y-6">
              <div className="bg-[#FFFFFF] p-5 sm:p-6 rounded-2xl border-[length:var(--border-width)] border-[var(--border-strong)] shadow-[var(--shadow-control)] w-full max-w-[300px]">
                <QRCodeSVG
                  value={votingUrl}
                  size={256}
                  style={{ width: '100%', height: 'auto' }}
                  level="M"
                  bgColor="#FFFFFF"
                  fgColor="#131312"
                />
              </div>
              <div className="text-center space-y-1.5">
                <p className="gv-heading text-2xl font-bold text-[var(--text-strong)]">
                  掃碼加入匿名投票
                </p>
                <p className="text-sm text-[var(--text-secondary)] font-mono break-all">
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
            <div className="inline-flex items-center gap-2.5 px-5 py-2 rounded-full bg-[var(--tone-amber-badge-bg)] border-[length:var(--border-width)] border-[var(--tone-amber-border)] text-[var(--tone-amber-badge-text)] text-lg font-bold shadow-[var(--shadow-pill)]">
              <Lock className="w-5 h-5" />
              全部輪次投票已截止
            </div>
            <h2 className="gv-heading text-5xl md:text-7xl font-bold tracking-tight text-[var(--text-strong)]">
              準備統一開票…
            </h2>
            <p className="text-2xl md:text-3xl text-[var(--text-secondary)] tabular-nums font-medium">
              最高單輪累計{' '}
              <span className="font-mono text-[var(--text-strong)] font-bold text-4xl mx-1.5">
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
                <span className="text-[11px] text-[var(--text-muted)] font-semibold shrink-0 mr-1">
                  檢視切換：
                </span>
                <button
                  type="button"
                  onClick={() => setReviewRoundId(null)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs border-[length:var(--border-width)] transition-all ${
                    reviewRoundId === null
                      ? 'bg-[var(--tone-sage-badge-bg)] border-[var(--tone-sage-border)] text-[var(--tone-sage-badge-text)] font-bold shadow-[var(--shadow-pill)]'
                      : 'glass-pill text-[var(--text-secondary)] hover:text-[var(--text-strong)]'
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
                    className={`shrink-0 px-3 py-1.5 rounded-full text-xs border-[length:var(--border-width)] transition-all tabular-nums ${
                      reviewRoundId === r.id
                        ? 'bg-[var(--pill-active-bg)] border-[var(--pill-active-border)] text-[var(--text-strong)] font-bold shadow-[var(--shadow-pill)]'
                        : 'glass-pill text-[var(--text-secondary)] hover:text-[var(--text-strong)]'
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
                  <h2 className="gv-heading text-xl md:text-2xl font-bold text-[var(--text-strong)]">
                    {reviewRound.title}
                  </h2>
                  <p className="text-xs md:text-sm text-[var(--text-secondary)] font-mono tabular-nums font-medium">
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
                        chartVariant={
                          effectiveChartMode === 'avatar-arena'
                            ? 'avatar-arena'
                            : 'vertical'
                        }
                        showOwnerInLabel
                        participantAvatars={settings.participantAvatars}
                        animationKey={`review-${reviewRound.id}-${cat.id}`}
                        onOvertake={() => audioRef.current.sfx.overtakeClash()}
                        onSwitchToBarView={() => setLocalChartOverride('bar')}
                      />
                    </section>
                  ))}
                </div>
              </div>
            ) : countdown !== null ? (
              <div className="flex flex-col items-center justify-center py-20 space-y-6">
                <p className="gv-heading text-2xl md:text-3xl text-[var(--text-secondary)] tracking-widest font-semibold">
                  即將揭曉：{activeGroup?.title}
                </p>
                <div
                  key={countdown}
                  className="gv-heading text-[10rem] leading-none font-mono tabular-nums font-bold text-[var(--tone-amber-text)] animate-countdown-step"
                >
                  {countdown}
                </div>
              </div>
            ) : !isSingleShot ? (
              visibleGroups.length === 0 || !activeGroup ? (
                /* Unrevealed Mystery Cards */
                <div className="space-y-10 py-6">
                  <div className="text-center space-y-3">
                    <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full glass-pill text-sm font-bold text-[var(--tone-amber-text)]">
                      <Sparkles className="w-4 h-4" />
                      開票時刻到來
                    </div>
                    <h2 className="gv-heading text-4xl md:text-5xl font-bold text-[var(--text-strong)]">
                      等待主持人依序揭曉
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 max-w-5xl mx-auto">
                    {allGroups.map((group) => (
                      <div
                        key={group.groupIndex}
                        className="glass-card p-6 flex flex-col justify-between gap-5 min-h-[156px]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono tabular-nums text-xs px-2.5 py-1 rounded-full glass-pill text-[var(--text-secondary)] font-semibold">
                            #{group.groupIndex}
                          </span>
                          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] font-medium">
                            <Lock className="w-3.5 h-3.5" /> 尚未揭曉
                          </span>
                        </div>
                        <div className="space-y-1">
                          <p className="text-xs text-[var(--text-muted)] font-medium">
                            {group.subtitle}
                          </p>
                          <p className="gv-heading text-2xl font-bold text-[var(--text-strong)]">
                            {group.title}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col min-h-0 gap-3">
                  {/* Compact Top Reveal Progress Rail */}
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
                              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border-[length:var(--border-width)] transition-all tabular-nums ${
                                isFocused
                                  ? 'bg-[var(--pill-active-bg)] border-[var(--pill-active-border)] text-[var(--text-strong)] font-bold shadow-[var(--shadow-pill)]'
                                  : isRevealed
                                    ? 'glass-pill text-[var(--text-secondary)] hover:text-[var(--text-strong)]'
                                    : 'bg-[var(--bg-option-disabled)] border-[var(--border-subtle)] opacity-55 text-[var(--text-muted)] cursor-not-allowed'
                              }`}
                            >
                              {isRevealed ? (
                                <Check className="w-3 h-3 text-[var(--tone-sage-text)]" />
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
                            className="p-2 rounded-xl glass-pill disabled:opacity-30 active:scale-95"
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
                            className="p-2 rounded-xl glass-pill disabled:opacity-30 active:scale-95"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Active Revealed Group */}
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
                        const resolvedStep = resolveStepData(
                          settings,
                          step,
                          aggregates
                        );
                        if (!resolvedStep) return null;
                        const shouldAnimate =
                          animateGroupIndex === activeGroup.groupIndex;

                        return (
                          <div
                            key={`${step.roundId}-${step.categoryId}`}
                            className="flex-1 min-h-0 flex flex-col"
                          >
                            <TallyResultCard
                              round={resolvedStep.round}
                              categoryId={step.categoryId}
                              categoryLabel={step.categoryLabel}
                              categoryTone={step.tone}
                              roundTitle={activeGroup.subtitle}
                              aggregate={resolvedStep.aggregate}
                              animate={shouldAnimate}
                              tallyMode={
                                settings.revealStyle === 'frenzy'
                                  ? 'frenzy'
                                  : settings.revealStyle === 'election'
                                    ? 'random'
                                    : 'suspense'
                              }
                              skipSignal={skipSignal}
                              size={
                                activeGroup.steps.length > 1
                                  ? 'compact'
                                  : 'projector'
                              }
                              chartVariant={
                                effectiveChartMode === 'avatar-arena'
                                  ? 'avatar-arena'
                                  : 'vertical'
                              }
                              showOwnerInLabel={!step.isCombined}
                              participantAvatars={settings.participantAvatars}
                              animationKey={`group-${activeGroup.groupIndex}-${step.categoryId}`}
                              onTick={(p) => audioRef.current.sfx.tallyTick(p)}
                              onOvertake={() =>
                                audioRef.current.sfx.overtakeClash()
                              }
                              onSwitchToBarView={() =>
                                setLocalChartOverride('bar')
                              }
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
                    <h2 className="gv-heading text-xl md:text-2xl font-bold text-[var(--text-strong)]">
                      {allGroups[0].title}
                    </h2>
                    <p className="text-xs md:text-sm text-[var(--tone-sage-text)] font-semibold">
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
                    const resolvedStep = resolveStepData(
                      settings,
                      step,
                      aggregates
                    );
                    if (!resolvedStep) return null;

                    return (
                      <section
                        key={`${step.roundId}-${step.categoryId}`}
                        className="flex-1 min-h-0 flex flex-col"
                      >
                        <TallyResultCard
                          round={resolvedStep.round}
                          categoryId={step.categoryId}
                          categoryLabel={step.categoryLabel}
                          categoryTone={step.tone}
                          roundTitle={step.roundTitle}
                          aggregate={resolvedStep.aggregate}
                          animate={animateGroupIndex === 1}
                          tallyMode={
                            settings.revealStyle === 'frenzy'
                              ? 'frenzy'
                              : settings.revealStyle === 'election'
                                ? 'random'
                                : 'suspense'
                          }
                          skipSignal={skipSignal}
                          size={
                            (allGroups[0]?.steps.length ?? 0) > 1
                              ? 'compact'
                              : 'projector'
                          }
                          chartVariant={
                            effectiveChartMode === 'avatar-arena'
                              ? 'avatar-arena'
                              : 'vertical'
                          }
                          showOwnerInLabel={!step.isCombined}
                          participantAvatars={settings.participantAvatars}
                          animationKey={`all-${step.stepIndex}`}
                          onTick={(p) => audioRef.current.sfx.tallyTick(p)}
                          onOvertake={() => audioRef.current.sfx.overtakeClash()}
                          onSwitchToBarView={() => setLocalChartOverride('bar')}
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
