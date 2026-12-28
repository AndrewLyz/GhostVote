import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Flame,
  Loader2,
  Lock,
  Minus,
  Plus,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  ensureAnonymousSignIn,
  isFirebaseConfigured,
  subscribeAuthState,
} from '../services/firebase';
import {
  subscribeAllAggregates,
  subscribeEventSettings,
  subscribeUserBallot,
  submitRoundBallot,
} from '../services/voteRepository';
import {
  generateAnonymousCode,
  isOptionLockedByOtherCategory,
  validateBallotSubmission,
} from '../domain/voting';
import {
  getVisibleRevealGroups,
  isSingleShotRevealScope,
  rankOptions,
  resolveRevealScope,
  resolveStepData,
} from '../domain/reveal';
import type {
  Ballot,
  CategoryConfig,
  EventSettings,
  RoundAggregate,
  RoundSelections,
} from '../domain/types';
import { FirebaseSetupNotice } from '../components/FirebaseSetupNotice';
import { ResultBarList } from '../components/ResultBarList';

export function VotePage() {
  const [uid, setUid] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [settings, setSettings] = useState<EventSettings | null | undefined>(
    undefined
  );
  const [ballot, setBallot] = useState<Ballot | null>(null);
  const [aggregates, setAggregates] = useState<Record<string, RoundAggregate>>(
    {}
  );

  const [selections, setSelections] = useState<RoundSelections>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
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

    const unsubSettings = subscribeEventSettings(
      (data) => setSettings(data),
      (err) => setAuthError(err.message)
    );

    const unsubAggregates = subscribeAllAggregates(
      (data) => setAggregates(data),
      () => {
        // Aggregates errors are non-fatal during voting phase
      }
    );

    return () => {
      cancelled = true;
      unsubAuth();
      unsubSettings();
      unsubAggregates();
    };
  }, []);

  useEffect(() => {
    if (!uid || !isFirebaseConfigured) return;
    return subscribeUserBallot(uid, (data) => setBallot(data));
  }, [uid]);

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
      style === 'tally' &&
      prevKey !== '' &&
      prevKey !== key &&
      (isSingleShotRevealScope(scope) || settings.revealedStep > 0)
    ) {
      const holdIndex = isSingleShotRevealScope(scope)
        ? 1
        : settings.revealedStep;
      setSpoilerHoldGroup(holdIndex);
      const timer = window.setTimeout(() => setSpoilerHoldGroup(null), 6500);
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

  if (!isFirebaseConfigured) {
    return <FirebaseSetupNotice />;
  }

  if (authError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-[#1E1E1C] border border-[#C96B5B]/40 rounded-xl p-6 text-center space-y-3">
          <p className="text-[#C96B5B] font-medium">連線發生問題</p>
          <p className="text-sm text-[#A3A098]">{authError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full py-3 rounded-lg bg-[#262623] hover:bg-[#31312D] text-sm font-medium transition-colors"
          >
            重新整理
          </button>
        </div>
      </div>
    );
  }

  if (!uid || settings === undefined) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 text-[#A3A098]">
        <Loader2 className="w-6 h-6 animate-spin text-[#6F9475]" />
        <p className="text-sm tracking-wide">正在建立匿名連線…</p>
      </div>
    );
  }

  if (settings === null || settings.rounds.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-[#1E1E1C] border border-[#31312D] rounded-xl p-8 text-center space-y-3">
          <Clock className="w-8 h-8 mx-auto text-[#726F68]" />
          <h1 className="text-lg font-medium">活動尚未開始</h1>
          <p className="text-sm text-[#A3A098]">
            請等待主持人完成活動題目設定並開放投票。
          </p>
        </div>
      </div>
    );
  }

  const handleToggleOption = (category: CategoryConfig, optionId: string) => {
    if (!currentRound) return;
    if (
      isOptionLockedByOtherCategory(
        currentRound,
        selections,
        category.id,
        optionId
      )
    ) {
      return;
    }

    setSelections((prev) => {
      const current = prev[category.id] ?? [];
      if (current.includes(optionId)) {
        return {
          ...prev,
          [category.id]: current.filter((id) => id !== optionId),
        };
      }
      if (category.maxVotes === 1) {
        return { ...prev, [category.id]: [optionId] };
      }
      if (current.length >= category.maxVotes) {
        return prev;
      }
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
      isOptionLockedByOtherCategory(
        currentRound,
        selections,
        category.id,
        optionId
      )
    ) {
      return;
    }

    setSelections((prev) => {
      const current = prev[category.id] ?? [];
      if (delta === 1) {
        if (current.length >= category.maxVotes) return prev;
        return { ...prev, [category.id]: [...current, optionId] };
      }
      const idx = current.indexOf(optionId);
      if (idx === -1) return prev;
      const next = [...current];
      next.splice(idx, 1);
      return { ...prev, [category.id]: next };
    });
    setSubmitError(null);
  };

  const handleConfirmSubmit = async () => {
    if (!currentRound || !uid || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitRoundBallot(uid, currentRound.id, selections);
      setConfirmOpen(false);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : '送出失敗，請稍後再試。'
      );
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const visibleRevealGroups = getVisibleRevealGroups(settings, aggregates);

  return (
    <div className="min-h-screen flex flex-col bg-[#141413] text-[#EBE9E4]">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-[#141413]/95 backdrop-blur border-b border-[#262623] px-4 py-4">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs tracking-widest uppercase text-[#726F68]">
              GhostVote
            </p>
            <h1 className="text-base font-medium truncate">
              {settings.eventTitle}
            </h1>
          </div>

          <span
            className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-medium border ${
              settings.phase === 'voting'
                ? 'bg-[#6F9475]/15 text-[#8BB892] border-[#6F9475]/30'
                : settings.phase === 'closed'
                  ? 'bg-[#C99A52]/15 text-[#E0B36B] border-[#C99A52]/30'
                  : 'bg-[#EBE9E4]/10 text-[#EBE9E4] border-[#464640]'
            }`}
          >
            {settings.phase === 'voting'
              ? `第 ${settings.currentRoundIndex + 1} / ${settings.rounds.length} 輪`
              : settings.phase === 'closed'
                ? '已截止'
                : '開票結果'}
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 py-6 max-w-lg w-full mx-auto">
        {settings.phase === 'voting' && currentRound && (
          <>
            {hasVotedCurrentRound ? (
              <div className="mt-10 bg-[#1E1E1C] border border-[#31312D] rounded-2xl p-8 text-center space-y-4">
                <CheckCircle2 className="w-12 h-12 mx-auto text-[#6F9475]" />
                <div className="space-y-1.5">
                  <p className="text-xs text-[#726F68] tracking-wider">
                    {currentRound.title}
                  </p>
                  <h2 className="text-xl font-medium">已完成本輪投票！</h2>
                </div>
                <p className="text-sm text-[#A3A098] leading-relaxed">
                  您的匿名選票已安全送出。請稍候主持人切換至下一輪，或等待全場統一開票。
                </p>
                <div className="pt-2 text-xs text-[#726F68]">
                  畫面將隨主持人進度自動更新，無需重新整理
                </div>
              </div>
            ) : (
              <div className="space-y-6 pb-28">
                <div className="space-y-1">
                  <h2 className="text-xl font-medium tracking-tight">
                    {currentRound.title}
                  </h2>
                  {!currentRound.allowSameOptionAcrossCategories &&
                    currentRound.categories.length > 1 && (
                      <p className="text-xs text-[#A3A098]">
                        本輪規則：不同子題不可投給同一個候選項
                      </p>
                    )}
                </div>

                {currentRound.categories.map((category) => {
                  const chosen = selections[category.id] ?? [];
                  const isFilled = chosen.length === category.maxVotes;
                  const useStepper =
                    category.allowDuplicateOption && category.maxVotes > 1;

                  return (
                    <section
                      key={category.id}
                      className="bg-[#1E1E1C] border border-[#31312D] rounded-2xl p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <h3 className="text-base font-medium">
                            {category.label}
                          </h3>
                          <p className="text-xs text-[#A3A098]">
                            請投滿 {category.maxVotes} 票
                            {category.allowDuplicateOption &&
                            category.maxVotes > 1
                              ? '（可重複投給同一選項）'
                              : ''}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-md text-xs font-mono font-medium ${
                            isFilled
                              ? 'bg-[#6F9475]/20 text-[#8BB892]'
                              : 'bg-[#262623] text-[#A3A098]'
                          }`}
                        >
                          已選 {chosen.length} / {category.maxVotes}
                        </span>
                      </div>

                      <div className="space-y-2.5">
                        {currentRound.options.map((option) => {
                          const count = chosen.filter(
                            (id) => id === option.id
                          ).length;
                          const isSelected = count > 0;
                          const isLockedByOther = isOptionLockedByOtherCategory(
                            currentRound,
                            selections,
                            category.id,
                            option.id
                          );

                          if (useStepper) {
                            const canIncrement =
                              !isLockedByOther &&
                              chosen.length < category.maxVotes;
                            return (
                              <div
                                key={option.id}
                                className={`flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl border transition-colors ${
                                  isLockedByOther
                                    ? 'bg-[#171716] border-[#262623] opacity-45'
                                    : isSelected
                                      ? 'bg-[#232824] border-[#6F9475]'
                                      : 'bg-[#181816] border-[#31312D]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="text-base font-medium truncate">
                                    {option.name}
                                  </p>
                                  {isLockedByOther && (
                                    <p className="text-xs text-[#726F68] mt-0.5 flex items-center gap-1">
                                      <Lock className="w-3 h-3" /> 已於其他子題選取
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={count === 0}
                                    onClick={() =>
                                      handleAdjustCount(category, option.id, -1)
                                    }
                                    aria-label={`減少 ${option.name} 票數`}
                                    className="w-10 h-10 rounded-lg bg-[#262623] border border-[#3A3A35] flex items-center justify-center disabled:opacity-30 active:scale-95 transition"
                                  >
                                    <Minus className="w-4 h-4" />
                                  </button>
                                  <span className="w-7 text-center font-mono text-base font-semibold">
                                    {count}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={!canIncrement}
                                    onClick={() =>
                                      handleAdjustCount(category, option.id, 1)
                                    }
                                    aria-label={`增加 ${option.name} 票數`}
                                    className="w-10 h-10 rounded-lg bg-[#262623] border border-[#3A3A35] flex items-center justify-center disabled:opacity-30 active:scale-95 transition"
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
                              disabled={
                                isLockedByOther || isQuotaFullForUnselected
                              }
                              onClick={() =>
                                handleToggleOption(category, option.id)
                              }
                              className={`w-full text-left flex items-center justify-between gap-3 px-4 py-4 rounded-xl border transition-colors active:scale-[0.99] ${
                                isLockedByOther
                                  ? 'bg-[#171716] border-[#262623] opacity-40 cursor-not-allowed'
                                  : isSelected
                                    ? 'bg-[#232824] border-[#6F9475] text-[#F5F4F0]'
                                    : isQuotaFullForUnselected
                                      ? 'bg-[#181816] border-[#262623] opacity-55 cursor-not-allowed'
                                      : 'bg-[#181816] border-[#31312D] hover:border-[#464640]'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="text-base font-medium truncate">
                                  {option.name}
                                </p>
                                {isLockedByOther && (
                                  <p className="text-xs text-[#726F68] mt-0.5 flex items-center gap-1">
                                    <Lock className="w-3 h-3" /> 已於其他子題選取
                                  </p>
                                )}
                              </div>
                              <div
                                className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                                  isSelected
                                    ? 'bg-[#6F9475] border-[#6F9475] text-[#141413]'
                                    : 'border-[#464640]'
                                }`}
                              >
                                {isSelected && <Check className="w-4 h-4 stroke-[2.5]" />}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}

                {submitError && (
                  <div className="p-3.5 rounded-xl bg-[#C96B5B]/15 border border-[#C96B5B]/40 text-sm text-[#E59284]">
                    {submitError}
                  </div>
                )}

                {/* Fixed bottom submit bar */}
                <div className="fixed bottom-0 inset-x-0 bg-[#141413]/95 backdrop-blur border-t border-[#262623] p-4 z-20">
                  <div className="max-w-lg mx-auto">
                    <button
                      type="button"
                      disabled={!validation.valid || submitting}
                      onClick={() => setConfirmOpen(true)}
                      className="w-full py-4 rounded-xl font-medium text-base flex items-center justify-center gap-2 transition-colors bg-[#6F9475] text-[#141413] hover:bg-[#7FA685] disabled:bg-[#262623] disabled:text-[#726F68] disabled:cursor-not-allowed"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-5 h-5 animate-spin" />
                          送出中…
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4" />
                          一次送出本輪投票
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {settings.phase === 'closed' && (
          <div className="mt-10 bg-[#1E1E1C] border border-[#31312D] rounded-2xl p-8 text-center space-y-4">
            <Lock className="w-11 h-11 mx-auto text-[#C99A52]" />
            <h2 className="text-xl font-medium">所有輪次投票已截止</h2>
            <p className="text-sm text-[#A3A098] leading-relaxed">
              感謝參與！現場即將統一開票，請保持畫面開啟或看向大螢幕。
            </p>
          </div>
        )}

        {settings.phase === 'revealed' && (
          <div className="space-y-6 pb-8">
            <div className="flex items-center gap-2 text-[#8BB892]">
              <Sparkles className="w-5 h-5" />
              <h2 className="text-lg font-medium">開票結果同步中</h2>
            </div>

            {visibleRevealGroups.length === 0 ? (
              <div className="bg-[#1E1E1C] border border-[#31312D] rounded-2xl p-8 text-center space-y-2">
                <p className="text-base font-medium">即將揭曉開票結果…</p>
                <p className="text-sm text-[#A3A098]">
                  請注視大螢幕，等待主持人翻牌。
                </p>
              </div>
            ) : (
              <div className="space-y-6">
                {[...visibleRevealGroups].reverse().map((group) => {
                  const isHoldingSpoiler =
                    spoilerHoldGroup === group.groupIndex;

                  if (isHoldingSpoiler) {
                    return (
                      <section
                        key={`hold-${group.groupIndex}`}
                        className="bg-[#1E1E1C] border border-[#C99A52]/40 rounded-2xl p-6 text-center space-y-2.5"
                      >
                        <Flame className="w-8 h-8 mx-auto text-[#E0B36B] animate-pulse" />
                        <p className="text-xs text-[#A3A098]">
                          {group.subtitle}
                        </p>
                        <h3 className="text-lg font-medium">{group.title}</h3>
                        <p className="text-sm text-[#E0B36B]">
                          大螢幕正在緊張唱票中… 結果將於唱票結束後自動同步
                        </p>
                      </section>
                    );
                  }

                  return (
                    <div key={`group-${group.groupIndex}`} className="space-y-5">
                      {group.steps.map((step) => {
                        const resolved = resolveStepData(
                          settings,
                          step,
                          aggregates
                        );
                        if (!resolved) return null;
                        const ranked = rankOptions(
                          resolved.round,
                          step.categoryId,
                          resolved.aggregate
                        );

                        return (
                          <section
                            key={`${step.roundId}-${step.categoryId}`}
                            className="space-y-3"
                          >
                            <div className="flex items-baseline justify-between">
                              <div>
                                <p className="text-xs text-[#726F68]">
                                  {step.roundTitle}
                                </p>
                                <h3 className="text-lg font-medium">
                                  {step.categoryLabel}
                                </h3>
                              </div>
                              <span className="text-xs text-[#A3A098] font-mono">
                                {step.isCombined
                                  ? `累計 ${resolved.aggregate?.voterCount ?? 0} 人次`
                                  : `共 ${resolved.aggregate?.voterCount ?? 0} 人參與本輪`}
                              </span>
                            </div>
                            <ResultBarList
                              items={ranked}
                              size="compact"
                              animationKey={`${step.roundId}-${step.categoryId}`}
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

      {/* Subtle footer with anonymousCode */}
      <footer className="px-4 py-4 text-center text-xs text-[#726F68] border-t border-[#1E1E1C]">
        {anonymousCode && (
          <span>
            你的匿名代號：
            <strong className="font-mono text-[#A3A098] font-medium ml-1">
              {anonymousCode}
            </strong>
          </span>
        )}
      </footer>

      {/* Confirmation Modal */}
      {confirmOpen && currentRound && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#1E1E1C] border border-[#464640] rounded-2xl p-6 space-y-5">
            <div className="space-y-1">
              <h3 className="text-lg font-medium">確認送出本輪投票？</h3>
              <p className="text-xs text-[#A3A098]">
                送出後將無法修改本輪選擇，請確認以下投票內容：
              </p>
            </div>

            <div className="space-y-2.5 bg-[#141413] border border-[#31312D] rounded-xl p-4">
              {currentRound.categories.map((cat) => {
                const chosen = selections[cat.id] ?? [];
                const counts = new Map<string, number>();
                chosen.forEach((id) => counts.set(id, (counts.get(id) ?? 0) + 1));
                const labels = Array.from(counts.entries()).map(([id, cnt]) => {
                  const name =
                    currentRound.options.find((o) => o.id === id)?.name ?? id;
                  return cnt > 1 ? `${name} ×${cnt}` : name;
                });

                return (
                  <div
                    key={cat.id}
                    className="flex items-start justify-between gap-4 text-sm"
                  >
                    <span className="text-[#A3A098] shrink-0">{cat.label}</span>
                    <span className="text-right font-medium text-[#EBE9E4]">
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
                className="py-3.5 rounded-xl bg-[#262623] hover:bg-[#31312D] text-sm font-medium transition-colors"
              >
                返回修改
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmSubmit}
                className="py-3.5 rounded-xl bg-[#6F9475] hover:bg-[#7FA685] text-[#141413] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                確認送出
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
