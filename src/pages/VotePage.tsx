import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  Loader2,
  Lock,
  Minus,
  Plus,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ensureAnonymousSignIn,
  isFirebaseConfigured,
  subscribeAuthState,
} from '../services/firebase';
import {
  saveUserSubmission,
  subscribeAllAggregates,
  subscribeUserBallot,
  subscribeUserSubmission,
  submitRoundBallot,
} from '../services/voteRepository';
import { useResolvedEvent } from '../hooks/useResolvedEvent';
import { useEventTheme } from '../hooks/useEventTheme';
import { useAudio } from '../hooks/useAudio';
import {
  generateAnonymousCode,
  getLockingCategoryLabel,
  validateBallotSubmission,
} from '../domain/voting';
import {
  getVisibleRevealGroups,
  isSingleShotRevealScope,
  isTallyRevealStyle,
  rankOptions,
  resolveRevealScope,
  resolveStepData,
} from '../domain/reveal';
import { getToneTokens } from '../domain/theme';
import { fireVoteSuccessConfetti } from '../utils/confetti';
import type {
  Ballot,
  CategoryConfig,
  ParticipantSubmission,
  RoundAggregate,
  RoundSelections,
} from '../domain/types';
import { EventNotFoundNotice } from '../components/EventNotFoundNotice';
import { FirebaseSetupNotice } from '../components/FirebaseSetupNotice';
import { GiftSubmissionPanel } from '../components/GiftSubmissionPanel';
import { GlassModal } from '../components/GlassModal';
import { ParticipantAvatar } from '../components/ParticipantAvatar';
import { ResultBarList } from '../components/ResultBarList';
import { resolveAvatarUrl } from '../utils/avatarImage';
import { ThemeAmbientBackdrop } from '../components/ThemeAmbientBackdrop';

export function VotePage() {
  const [uid, setUid] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const resolved = useResolvedEvent();
  const settings = resolved.event;
  const eventId = resolved.eventId;
  const activeTheme = useEventTheme(settings?.theme);
  const audio = useAudio({
    scope: 'voter',
    theme: activeTheme,
    phase: settings?.phase ?? 'voting',
  });

  const [ballot, setBallot] = useState<Ballot | null>(null);
  const [submission, setSubmission] = useState<ParticipantSubmission | null>(
    null
  );
  const [aggregates, setAggregates] = useState<Record<string, RoundAggregate>>(
    {}
  );

  const [selections, setSelections] = useState<RoundSelections>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showMyReceipt, setShowMyReceipt] = useState(false);
  const [spoilerHoldGroup, setSpoilerHoldGroup] = useState<number | null>(null);
  const prevRevealKeyRef = useRef<string>('');

  useEffect(() => {
    if (!isFirebaseConfigured) return;

    let cancelled = false;
    const unsubAuth = subscribeAuthState((user) => {
      if (cancelled) return;
      if (user) {
        setUid(user.uid);
        setAuthError(null);
      } else {
        setUid(null);
        ensureAnonymousSignIn().catch((err) => {
          if (!cancelled) {
            setAuthError(
              err instanceof Error
                ? err.message
                : '匿名登入失敗，請重新整理頁面。'
            );
          }
        });
      }
    });

    return () => {
      cancelled = true;
      unsubAuth();
    };
  }, []);

  useEffect(() => {
    if (!eventId || !isFirebaseConfigured) {
      setAggregates({});
      return;
    }
    return subscribeAllAggregates(
      eventId,
      (data) => setAggregates(data),
      () => {
        // Aggregates errors are non-fatal during voting phase
      }
    );
  }, [eventId]);

  useEffect(() => {
    if (!eventId || !uid || !isFirebaseConfigured) {
      setBallot(null);
      setSubmission(null);
      return;
    }
    const unsubBallot = subscribeUserBallot(eventId, uid, (data) =>
      setBallot(data)
    );
    const unsubSub = subscribeUserSubmission(
      eventId,
      uid,
      (data) => setSubmission(data),
      () => {
        // Non-fatal if rules not yet published
      }
    );
    return () => {
      unsubBallot();
      unsubSub();
    };
  }, [eventId, uid]);

  const currentRound = settings?.rounds[settings.currentRoundIndex];
  const currentRoundId = currentRound?.id;

  // Reset local selections whenever the active round changes
  useEffect(() => {
    if (!currentRound) {
      setSelections({});
      return;
    }
    const empty: RoundSelections = {};
    for (const cat of currentRound.categories) {
      empty[cat.id] = [];
    }
    setSelections(empty);
    setConfirmOpen(false);
    setSubmitError(null);
    setShowMyReceipt(false);
  }, [currentRoundId]);

  // Anti-spoiler hold on mobile during live tally reveal on the projector
  useEffect(() => {
    if (!settings) return;
    const scope = resolveRevealScope(settings);
    const style = settings.revealStyle ?? 'countdown';
    const key = `${settings.phase}:${scope}:${settings.revealedStep}`;
    const prevKey = prevRevealKeyRef.current;
    prevRevealKeyRef.current = key;

    if (
      settings.phase === 'revealed' &&
      isTallyRevealStyle(style) &&
      prevKey !== '' &&
      prevKey !== key &&
      (isSingleShotRevealScope(scope) || settings.revealedStep > 0)
    ) {
      const holdIndex = isSingleShotRevealScope(scope)
        ? 1
        : settings.revealedStep;
      setSpoilerHoldGroup(holdIndex);
      const timer = window.setTimeout(() => setSpoilerHoldGroup(null), 8200);
      return () => window.clearTimeout(timer);
    }

    if (settings.phase !== 'revealed') {
      setSpoilerHoldGroup(null);
    }
  }, [
    settings?.phase,
    settings?.revealScope,
    settings?.revealMode,
    settings?.revealStyle,
    settings?.revealedStep,
  ]);

  const anonymousCode = useMemo(() => {
    if (ballot?.anonymousCode) return ballot.anonymousCode;
    return uid ? generateAnonymousCode(uid) : '';
  }, [ballot?.anonymousCode, uid]);

  const hasVotedCurrentRound = Boolean(
    currentRoundId && ballot?.rounds?.[currentRoundId]
  );

  const validation = useMemo(() => {
    if (!settings || !currentRound) {
      return { valid: false, reason: '等待活動資料載入' };
    }
    return validateBallotSubmission(
      settings,
      currentRound.id,
      ballot,
      selections
    );
  }, [settings, currentRound, ballot, selections]);

  const remainingStats = useMemo(() => {
    if (!currentRound) return { remainingCategories: 0, remainingVotes: 0 };
    let remainingCategories = 0;
    let remainingVotes = 0;
    for (const cat of currentRound.categories) {
      const count = selections[cat.id]?.length ?? 0;
      const diff = Math.max(0, cat.maxVotes - count);
      if (diff > 0) {
        remainingCategories += 1;
        remainingVotes += diff;
      }
    }
    return { remainingCategories, remainingVotes };
  }, [currentRound, selections]);

  if (!isFirebaseConfigured) {
    return <FirebaseSetupNotice />;
  }

  const combinedError = authError ?? resolved.error;

  if (combinedError) {
    return (
      <div className="min-h-screen gv-stage-bg flex items-center justify-center p-6">
        <div className="max-w-sm w-full glass-card border-[var(--tone-coral-border-strong)] p-6 text-center space-y-3">
          <p className="text-[var(--tone-coral-text)] font-bold">連線發生問題</p>
          <p className="text-sm text-[var(--text-secondary)]">{combinedError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full py-3 rounded-xl glass-pill text-sm font-semibold text-[var(--text-primary)] transition-transform active:scale-95"
          >
            重新整理
          </button>
        </div>
      </div>
    );
  }

  if (resolved.status === 'not_found' && resolved.requestedEventId) {
    return (
      <EventNotFoundNotice
        requestedEventId={resolved.requestedEventId}
        targetRoute="/"
      />
    );
  }

  if (!uid || resolved.status === 'loading') {
    return (
      <div className="min-h-screen gv-stage-bg flex flex-col items-center justify-center gap-3 text-[var(--text-secondary)]">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-sage)]" />
        <p className="text-sm tracking-wide">正在建立匿名連線…</p>
      </div>
    );
  }

  if (!settings || settings.rounds.length === 0) {
    return (
      <div className="min-h-screen gv-stage-bg flex items-center justify-center p-6">
        <div className="max-w-sm w-full glass-card p-8 text-center space-y-3">
          <Clock className="w-8 h-8 mx-auto text-[var(--text-muted)]" />
          <h1 className="gv-heading text-lg font-bold text-[var(--text-strong)]">
            活動尚未開始
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            請等待主持人完成活動題目設定並開放投票。
          </p>
        </div>
      </div>
    );
  }

  const handleToggleOption = (category: CategoryConfig, optionId: string) => {
    if (!currentRound) return;
    if (
      getLockingCategoryLabel(currentRound, selections, category.id, optionId)
    ) {
      return;
    }

    setSelections((prev) => {
      const current = prev[category.id] ?? [];
      if (current.includes(optionId)) {
        audio.sfx.optionTap(false);
        return {
          ...prev,
          [category.id]: current.filter((id) => id !== optionId),
        };
      }
      if (category.maxVotes === 1) {
        audio.sfx.optionTap(true);
        return { ...prev, [category.id]: [optionId] };
      }
      if (current.length >= category.maxVotes) {
        return prev;
      }
      audio.sfx.optionTap(true);
      return { ...prev, [category.id]: [...current, optionId] };
    });
    setSubmitError(null);
  };

  const handleAdjustCount = (
    category: CategoryConfig,
    optionId: string,
    delta: 1 | -1
  ) => {
    if (!currentRound) return;
    if (
      delta > 0 &&
      getLockingCategoryLabel(currentRound, selections, category.id, optionId)
    ) {
      return;
    }

    setSelections((prev) => {
      const current = prev[category.id] ?? [];
      if (delta === 1) {
        if (current.length >= category.maxVotes) return prev;
        audio.sfx.optionTap(true);
        return { ...prev, [category.id]: [...current, optionId] };
      }
      const idx = current.indexOf(optionId);
      if (idx === -1) return prev;
      audio.sfx.optionTap(false);
      const next = [...current];
      next.splice(idx, 1);
      return { ...prev, [category.id]: next };
    });
    setSubmitError(null);
  };

  const handleConfirmSubmit = async () => {
    if (!eventId || !currentRound || !uid || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitRoundBallot(eventId, uid, currentRound.id, selections);
      setConfirmOpen(false);
      fireVoteSuccessConfetti(activeTheme);
      audio.sfx.voteSuccess();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : '送出失敗，請稍後再試。'
      );
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const scrollToCategory = (categoryId: string) => {
    const el = document.getElementById(`cat-${categoryId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const visibleRevealGroups = getVisibleRevealGroups(settings, aggregates);
  const showCategoryPills =
    settings.phase === 'voting' &&
    currentRound &&
    !hasVotedCurrentRound &&
    currentRound.categories.length > 0;

  return (
    <div className="min-h-screen gv-stage-bg flex flex-col">
      <ThemeAmbientBackdrop theme={activeTheme} density="mobile" />

      {/* Sticky Header */}
      <header className="sticky top-0 z-20 glass-bar px-4 pb-3.5 pt-safe">
        <div className="max-w-lg mx-auto space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] tracking-[0.22em] uppercase text-[var(--text-muted)] font-semibold truncate">
                {settings.phase === 'voting' && currentRound
                  ? settings.eventTitle
                  : 'GhostVote'}
              </p>
              <h1 className="gv-heading text-[16px] font-bold truncate text-[var(--text-strong)]">
                {settings.phase === 'voting' && currentRound
                  ? currentRound.title
                  : settings.eventTitle}
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={audio.toggleSfx}
                aria-label={audio.sfxEnabled ? '關閉投票音效' : '開啟投票音效'}
                title={audio.sfxEnabled ? '音效已開啟（點擊靜音）' : '音效已靜音（點擊開啟）'}
                className={`w-8 h-8 rounded-full glass-pill flex items-center justify-center transition-transform active:scale-95 ${
                  audio.sfxEnabled
                    ? 'text-[var(--tone-sage-text)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                {audio.sfxEnabled ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
              </button>

              <span
                className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-bold border-[length:var(--border-width)] tabular-nums shadow-[var(--shadow-pill)] ${
                  settings.phase === 'collecting'
                    ? 'bg-[var(--tone-amber-badge-bg)] text-[var(--tone-amber-badge-text)] border-[var(--tone-amber-border)]'
                    : settings.phase === 'voting'
                      ? 'bg-[var(--tone-sage-badge-bg)] text-[var(--tone-sage-badge-text)] border-[var(--tone-sage-border)]'
                      : settings.phase === 'closed'
                        ? 'bg-[var(--tone-amber-badge-bg)] text-[var(--tone-amber-badge-text)] border-[var(--tone-amber-border)]'
                        : 'bg-[var(--pill-active-bg)] text-[var(--text-strong)] border-[var(--pill-active-border)]'
                }`}
              >
                {settings.phase === 'collecting'
                  ? '秘密登記中'
                  : settings.phase === 'voting'
                    ? `第 ${settings.currentRoundIndex + 1} / ${settings.rounds.length} 輪`
                    : settings.phase === 'closed'
                      ? '投票已截止'
                      : '開票結果'}
              </span>
            </div>
          </div>

          {/* Sticky Round Title + Category Progress Pills */}
          {showCategoryPills && currentRound && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 -mx-1 px-1">
              {currentRound.categories.map((cat) => {
                const count = selections[cat.id]?.length ?? 0;
                const done = count === cat.maxVotes;
                const tokens = getToneTokens(cat.label, cat.tone);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => scrollToCategory(cat.id)}
                    className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border-[length:var(--border-width)] transition-colors tabular-nums font-semibold ${
                      done
                        ? 'bg-[var(--tone-sage-badge-bg)] border-[var(--tone-sage-border)] text-[var(--tone-sage-badge-text)]'
                        : 'glass-pill text-[var(--text-secondary)] hover:text-[var(--text-strong)]'
                    }`}
                  >
                    {done ? (
                      <Check className="w-3 h-3 stroke-[2.75]" />
                    ) : (
                      <span className={`w-1.5 h-1.5 rounded-full ${tokens.dot}`} />
                    )}
                    <span className="max-w-[120px] truncate">{cat.label}</span>
                    <span className="font-mono text-[11px] opacity-85">
                      {count}/{cat.maxVotes}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 px-4 py-6 max-w-lg w-full mx-auto">
        {settings.phase === 'collecting' && eventId && uid && (
          <GiftSubmissionPanel
            settings={settings}
            existingSubmission={submission}
            onTapOption={() => audio.sfx.optionTap(true)}
            onSubmit={async (ownerName, gifts) => {
              await saveUserSubmission(eventId, uid, ownerName, gifts);
              fireVoteSuccessConfetti(activeTheme);
              audio.sfx.voteSuccess();
            }}
          />
        )}

        {settings.phase === 'voting' && currentRound && (
          <div key={`voting-${currentRound.id}`} className="animate-stage-enter">
            {hasVotedCurrentRound ? (
              <div className="mt-8 glass-card p-8 text-center space-y-5 animate-vote-done">
                <div className="w-16 h-16 mx-auto rounded-full bg-[var(--tone-sage-badge-bg)] border-[length:var(--border-width)] border-[var(--tone-sage-border)] flex items-center justify-center shadow-[var(--shadow-pill)]">
                  <CheckCircle2 className="w-8 h-8 text-[var(--tone-sage-badge-text)]" />
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs text-[var(--text-muted)] tracking-wider font-semibold">
                    {currentRound.title}
                  </p>
                  <h2 className="gv-heading text-2xl font-bold text-[var(--text-strong)]">
                    已完成本輪投票！
                  </h2>
                </div>
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  您的匿名選票已安全送出。請稍候主持人切換下一輪，或等待全場統一開票。
                </p>

                {anonymousCode && (
                  <div className="pt-1">
                    <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full glass-pill text-xs text-[var(--text-secondary)]">
                      <span>你的匿名代號</span>
                      <strong className="font-mono text-sm text-[var(--text-strong)] tracking-wider">
                        {anonymousCode}
                      </strong>
                    </div>
                  </div>
                )}

                {ballot?.rounds?.[currentRound.id] && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setShowMyReceipt((v) => !v)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-strong)] transition-colors"
                    >
                      檢視我本輪的選擇
                      {showMyReceipt ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>

                    {showMyReceipt && (
                      <div className="mt-3 text-left space-y-2.5 bg-[var(--bg-well)] border-[length:var(--border-width)] border-[var(--border-subtle)] rounded-xl p-4 animate-card-reveal">
                        {currentRound.categories.map((cat) => {
                          const chosen =
                            ballot.rounds[currentRound.id]?.[cat.id] ?? [];
                          const counts = new Map<string, number>();
                          chosen.forEach((id) =>
                            counts.set(id, (counts.get(id) ?? 0) + 1)
                          );
                          const labels = Array.from(counts.entries()).map(
                            ([id, cnt]) => {
                              const name =
                                currentRound.options.find((o) => o.id === id)
                                  ?.name ?? id;
                              return cnt > 1 ? `${name} ×${cnt}` : name;
                            }
                          );
                          const tokens = getToneTokens(cat.label, cat.tone);
                          return (
                            <div
                              key={cat.id}
                              className="flex items-start justify-between gap-3 text-xs"
                            >
                              <span className="text-[var(--text-secondary)] shrink-0 flex items-center gap-1.5 font-medium">
                                <span
                                  className={`w-2 h-2 rounded-full ${tokens.dot}`}
                                />
                                {cat.label}
                              </span>
                              <span className="text-right font-semibold text-[var(--text-strong)]">
                                {labels.join('、') || '—'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <p className="text-[11px] text-[var(--text-muted)]">
                  畫面將隨主持人進度自動同步，無需重新整理
                </p>
              </div>
            ) : (
              <div className="space-y-6 pb-40">
                <div className="space-y-1.5">
                  <h2 className="gv-heading text-2xl font-bold tracking-tight text-[var(--text-strong)]">
                    {currentRound.title}
                  </h2>
                  {!currentRound.allowSameOptionAcrossCategories &&
                    currentRound.categories.length > 1 && (
                      <p className="text-xs text-[var(--text-secondary)] font-medium">
                        本輪規則：不同子題不可投給同一個候選項
                      </p>
                    )}
                </div>

                {currentRound.categories.map((category) => {
                  const chosen = selections[category.id] ?? [];
                  const isFilled = chosen.length === category.maxVotes;
                  const useStepper =
                    category.allowDuplicateOption && category.maxVotes > 1;
                  const tokens = getToneTokens(category.label, category.tone);

                  return (
                    <section
                      key={category.id}
                      id={`cat-${category.id}`}
                      className="scroll-mt-28 glass-card p-4 sm:p-5 space-y-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${tokens.dot}`}
                            />
                            <h3 className="gv-heading text-lg font-bold text-[var(--text-strong)] truncate">
                              {category.label}
                            </h3>
                          </div>
                          <p className="text-xs text-[var(--text-secondary)] pl-4.5 font-medium">
                            請投滿 {category.maxVotes} 票
                            {category.allowDuplicateOption &&
                            category.maxVotes > 1
                              ? '（可重複投給同一選項）'
                              : ''}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-mono font-bold border-[length:var(--border-width)] tabular-nums shadow-[var(--shadow-pill)] ${
                            isFilled
                              ? 'bg-[var(--tone-sage-badge-bg)] border-[var(--tone-sage-border)] text-[var(--tone-sage-badge-text)]'
                              : 'glass-pill text-[var(--text-secondary)]'
                          }`}
                        >
                          已選 {chosen.length} / {category.maxVotes} 票
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {currentRound.options.map((option) => {
                          const count = chosen.filter(
                            (id) => id === option.id
                          ).length;
                          const isSelected = count > 0;
                          const lockingLabel = getLockingCategoryLabel(
                            currentRound,
                            selections,
                            category.id,
                            option.id
                          );
                          const isLockedByOther = lockingLabel !== null;

                          // Blind-voting privacy: ONLY show avatar on VotePage if option.name itself
                          // matches a known participant name (never reveal hidden option.owner!).
                          const trimmedOptName = option.name.trim();
                          const optAvatarUrl = resolveAvatarUrl(
                            trimmedOptName,
                            settings.participantAvatars
                          );
                          const showOptionAvatar =
                            Boolean(optAvatarUrl) ||
                            Boolean(
                              settings.participants?.includes(trimmedOptName)
                            );

                          if (useStepper) {
                            const canIncrement =
                              !isLockedByOther &&
                              chosen.length < category.maxVotes;
                            return (
                              <div
                                key={option.id}
                                data-selected={isSelected ? 'true' : undefined}
                                className={`gv-option-card min-h-[54px] flex items-center justify-between gap-3 px-4 py-3 ${
                                  isLockedByOther
                                    ? 'bg-[var(--bg-option-disabled)] border-[var(--border-subtle)] opacity-55 shadow-none'
                                    : isSelected
                                      ? `${tokens.surfaceActive} text-[var(--text-strong)]`
                                      : 'bg-[var(--bg-option)] border-[var(--border-subtle)] text-[var(--text-primary)]'
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  {showOptionAvatar && (
                                    <ParticipantAvatar
                                      name={trimmedOptName}
                                      src={optAvatarUrl}
                                      size="sm"
                                    />
                                  )}
                                  <div className="min-w-0 space-y-1">
                                    <p className="text-[15px] font-semibold truncate">
                                      {option.name}
                                    </p>
                                    {isLockedByOther && (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg-well)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]">
                                        <Lock className="w-3 h-3 shrink-0" />
                                        已於「{lockingLabel}」選擇
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={count === 0}
                                    onClick={() =>
                                      handleAdjustCount(category, option.id, -1)
                                    }
                                    aria-label={`減少 ${option.name} 票數`}
                                    className="w-10 h-10 rounded-xl glass-pill flex items-center justify-center disabled:opacity-30 active:scale-95 transition"
                                  >
                                    <Minus className="w-4 h-4" />
                                  </button>
                                  <span className="w-7 text-center font-mono tabular-nums text-base font-bold text-[var(--text-strong)]">
                                    {count}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={!canIncrement}
                                    onClick={() =>
                                      handleAdjustCount(category, option.id, 1)
                                    }
                                    aria-label={`增加 ${option.name} 票數`}
                                    className="w-10 h-10 rounded-xl glass-pill flex items-center justify-center disabled:opacity-30 active:scale-95 transition"
                                  >
                                    <Plus className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            );
                          }

                          const isQuotaFullForUnselected =
                            !isSelected &&
                            category.maxVotes > 1 &&
                            chosen.length >= category.maxVotes;

                          return (
                            <button
                              key={option.id}
                              type="button"
                              data-selected={isSelected ? 'true' : undefined}
                              disabled={
                                isLockedByOther || isQuotaFullForUnselected
                              }
                              onClick={() =>
                                handleToggleOption(category, option.id)
                              }
                              className={`gv-option-card w-full min-h-[54px] text-left flex items-center justify-between gap-3 px-4 py-3.5 ${
                                isLockedByOther
                                  ? 'bg-[var(--bg-option-disabled)] border-[var(--border-subtle)] opacity-55 shadow-none cursor-not-allowed'
                                  : isSelected
                                    ? `${tokens.surfaceActive} text-[var(--text-strong)]`
                                    : isQuotaFullForUnselected
                                      ? 'bg-[var(--bg-option-disabled)] border-[var(--border-subtle)] opacity-45 shadow-none cursor-not-allowed'
                                      : 'bg-[var(--bg-option)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-option-hover)] hover:border-[var(--border-strong)]'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                {showOptionAvatar && (
                                  <ParticipantAvatar
                                    name={trimmedOptName}
                                    src={optAvatarUrl}
                                    size="sm"
                                  />
                                )}
                                <div className="min-w-0 space-y-1">
                                  <p className="text-[15px] font-semibold truncate">
                                    {option.name}
                                  </p>
                                  {isLockedByOther && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--bg-well)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)]">
                                      <Lock className="w-3 h-3 shrink-0" />
                                      已於「{lockingLabel}」選擇
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div
                                className={`w-6 h-6 rounded-full border-[length:var(--border-width)] flex items-center justify-center shrink-0 transition-all duration-150 ${
                                  isSelected
                                    ? `${tokens.barFill} border-[var(--border-strong)] text-[var(--check-ink)] scale-105`
                                    : 'border-[var(--border-strong)]'
                                }`}
                              >
                                {isSelected && (
                                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}

                {submitError && (
                  <div className="p-3.5 rounded-xl bg-[var(--tone-coral-badge-bg)] border-[length:var(--border-width)] border-[var(--tone-coral-border-strong)] text-sm font-medium text-[var(--tone-coral-badge-text)]">
                    {submitError}
                  </div>
                )}

                {/* Sticky Bottom Action Bar */}
                <div className="fixed bottom-0 inset-x-0 glass-bar-bottom px-4 pt-3.5 pb-safe z-20">
                  <div className="max-w-lg mx-auto space-y-2">
                    {!validation.valid &&
                      remainingStats.remainingVotes > 0 && (
                        <p className="text-center text-xs text-[var(--text-secondary)] tabular-nums font-medium">
                          還差{' '}
                          <strong className="text-[var(--text-strong)] font-bold">
                            {remainingStats.remainingVotes}
                          </strong>{' '}
                          票（{remainingStats.remainingCategories}{' '}
                          個子題）即可送出
                        </p>
                      )}
                    <button
                      type="button"
                      disabled={!validation.valid || submitting}
                      onClick={() => setConfirmOpen(true)}
                      className="gv-btn-primary w-full py-3.5 font-bold text-[15px] flex items-center justify-center gap-2 disabled:cursor-not-allowed"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" />
                          送出中…
                        </>
                      ) : validation.valid ? (
                        <>
                          <Send className="w-4 h-4" />
                          一次送出本輪投票
                        </>
                      ) : (
                        <>請完成全部子題選擇</>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {settings.phase === 'closed' && (
          <div className="mt-10 glass-card p-8 text-center space-y-4 animate-stage-enter">
            <div className="w-14 h-14 mx-auto rounded-full bg-[var(--tone-amber-badge-bg)] border-[length:var(--border-width)] border-[var(--tone-amber-border)] flex items-center justify-center">
              <Lock className="w-6 h-6 text-[var(--tone-amber-badge-text)]" />
            </div>
            <h2 className="gv-heading text-2xl font-bold text-[var(--text-strong)]">
              所有輪次投票已截止
            </h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              感謝參與！現場即將統一開票，請保持畫面開啟或看向大螢幕。
            </p>
          </div>
        )}

        {settings.phase === 'revealed' && (
          <div className="space-y-6 pb-8 animate-stage-enter">
            <div className="flex items-center gap-2 text-[var(--tone-sage-text)]">
              <Sparkles className="w-5 h-5" />
              <h2 className="gv-heading text-xl font-bold">開票結果同步中</h2>
            </div>

            {visibleRevealGroups.length === 0 ? (
              <div className="glass-card p-8 text-center space-y-2">
                <p className="gv-heading text-lg font-bold text-[var(--text-strong)]">
                  即將揭曉開票結果…
                </p>
                <p className="text-sm text-[var(--text-secondary)]">
                  請注視大螢幕，等待主持人翻牌。
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {visibleRevealGroups.length > 2 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
                    {[...visibleRevealGroups].reverse().map((g) => (
                      <button
                        key={`jump-${g.groupIndex}`}
                        type="button"
                        onClick={() => {
                          document
                            .getElementById(`reveal-group-${g.groupIndex}`)
                            ?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'start',
                            });
                        }}
                        className="shrink-0 px-3 py-1.5 rounded-full glass-pill text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-strong)] transition-colors"
                      >
                        {g.title}
                      </button>
                    ))}
                  </div>
                )}

                {[...visibleRevealGroups].reverse().map((group) => {
                  const isHoldingSpoiler =
                    spoilerHoldGroup === group.groupIndex;

                  if (isHoldingSpoiler) {
                    return (
                      <section
                        key={`hold-${group.groupIndex}`}
                        id={`reveal-group-${group.groupIndex}`}
                        className="scroll-mt-24 glass-card border-[var(--tone-amber-border-strong)] p-6 text-center space-y-2.5 animate-card-reveal"
                      >
                        <Flame className="w-8 h-8 mx-auto text-[var(--tone-amber-text)] animate-pulse" />
                        <p className="text-xs text-[var(--text-secondary)] font-medium">
                          {group.subtitle}
                        </p>
                        <h3 className="gv-heading text-xl font-bold text-[var(--text-strong)]">
                          {group.title}
                        </h3>
                        <p className="text-sm font-semibold text-[var(--tone-amber-text)]">
                          大螢幕正在緊張唱票中… 結果將於唱票結束後自動同步
                        </p>
                      </section>
                    );
                  }

                  return (
                    <div
                      key={`group-${group.groupIndex}`}
                      id={`reveal-group-${group.groupIndex}`}
                      className="scroll-mt-24 space-y-5 animate-card-reveal"
                    >
                      {group.steps.map((step) => {
                        const resolvedStep = resolveStepData(
                          settings,
                          step,
                          aggregates
                        );
                        if (!resolvedStep) return null;
                        const ranked = rankOptions(
                          resolvedStep.round,
                          step.categoryId,
                          resolvedStep.aggregate,
                          undefined,
                          { showOwnerInLabel: !step.isCombined }
                        );

                        return (
                          <section
                            key={`${step.roundId}-${step.categoryId}`}
                            className="space-y-3"
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <div>
                                <p className="text-xs text-[var(--text-muted)] font-medium">
                                  {step.roundTitle}
                                </p>
                                <h3 className="gv-heading text-lg font-bold text-[var(--text-strong)]">
                                  {step.categoryLabel}
                                </h3>
                              </div>
                              <span className="text-xs text-[var(--text-secondary)] font-mono tabular-nums font-medium">
                                {step.isCombined
                                  ? `累計 ${resolvedStep.aggregate?.voterCount ?? 0} 人次`
                                  : `共 ${resolvedStep.aggregate?.voterCount ?? 0} 人參與本輪`}
                              </span>
                            </div>
                            <ResultBarList
                              items={ranked}
                              size="compact"
                              animationKey={`${step.roundId}-${step.categoryId}`}
                              categoryLabel={step.categoryLabel}
                              categoryTone={step.tone}
                              participantAvatars={settings.participantAvatars}
                            />
                          </section>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Subtle footer with anonymousCode & version */}
      <footer className="relative z-10 px-4 py-4 text-center text-xs text-[var(--text-muted)] border-t border-[var(--border-subtle)] space-y-1">
        {anonymousCode && (
          <div>
            匿名代號
            <strong className="font-mono text-[var(--text-secondary)] font-semibold ml-1.5 tracking-wider">
              {anonymousCode}
            </strong>
          </div>
        )}
        <div className="text-[10px] font-mono opacity-80">{__APP_VERSION__}</div>
      </footer>

      {/* Confirmation Modal */}
      <GlassModal
        open={confirmOpen && Boolean(currentRound)}
        onClose={() => setConfirmOpen(false)}
        closeDisabled={submitting}
        alignBottomOnMobile
      >
        {currentRound && (
          <div className="space-y-5">
            <div className="space-y-1">
              <h3 className="gv-heading text-xl font-bold text-[var(--text-strong)]">
                確認送出本輪投票？
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                送出後將無法修改本輪選擇，請核對以下投票清單：
              </p>
            </div>

            <div className="space-y-3 bg-[var(--bg-well)] border-[length:var(--border-width)] border-[var(--border-subtle)] rounded-xl p-4">
              {currentRound.categories.map((cat) => {
                const chosen = selections[cat.id] ?? [];
                const counts = new Map<string, number>();
                chosen.forEach((id) =>
                  counts.set(id, (counts.get(id) ?? 0) + 1)
                );
                const labels = Array.from(counts.entries()).map(([id, cnt]) => {
                  const name =
                    currentRound.options.find((o) => o.id === id)?.name ?? id;
                  return cnt > 1 ? `${name} ×${cnt}` : name;
                });
                const tokens = getToneTokens(cat.label, cat.tone);

                return (
                  <div
                    key={cat.id}
                    className="flex items-start justify-between gap-4 text-sm"
                  >
                    <span className="text-[var(--text-secondary)] shrink-0 flex items-center gap-1.5 font-medium">
                      <span
                        className={`w-2 h-2 rounded-full ${tokens.dot}`}
                      />
                      {cat.label}
                    </span>
                    <span className="text-right font-bold text-[var(--text-strong)]">
                      {labels.join('、')}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                className="py-3.5 rounded-xl glass-pill text-sm font-semibold text-[var(--text-primary)] transition-transform active:scale-95"
              >
                返回修改
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmSubmit}
                className="gv-btn-primary py-3.5 text-sm font-bold flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                確認送出
              </button>
            </div>
          </div>
        )}
      </GlassModal>
    </div>
  );
}
