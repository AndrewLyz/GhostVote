import { useEffect, useState } from 'react';
import {
  BarChart2,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  ExternalLink,
  Eye,
  Flame,
  Gift,
  Loader2,
  Lock,
  Music,
  Play,
  RotateCcw,
  Shuffle,
  Sparkles,
  Timer,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  buildRevealGroups,
  hasAnyOptionOwner,
  isSingleShotRevealScope,
  resolveGroupByOwner,
  resolveRevealScope,
} from '../../domain/reveal';
import {
  summarizeSubmissionProgress,
  type MergeSubmissionsResult,
} from '../../domain/submissions';
import { resolveAvatarUrl } from '../../utils/avatarImage';
import { GlassModal } from '../GlassModal';
import { ParticipantAvatar } from '../ParticipantAvatar';
import { ThemeSelectorCard } from './ThemeSelectorCard';
import { getAppRouteUrl } from '../../utils/url';
import type {
  EventSettings,
  ParticipantSubmission,
  Phase,
  RevealChartMode,
  RevealScope,
  RevealStyle,
  RoundAggregate,
} from '../../domain/types';

type ControlPatch = Partial<
  Pick<
    EventSettings,
    | 'theme'
    | 'audioSfxEnabled'
    | 'audioBgmEnabled'
    | 'audioSfxVolume'
    | 'audioBgmVolume'
    | 'phase'
    | 'currentRoundIndex'
    | 'revealMode'
    | 'revealScope'
    | 'revealStyle'
    | 'revealChartMode'
    | 'revealGroupByOwner'
    | 'revealedStep'
  >
>;

interface ControlPanelSectionProps {
  eventId: string;
  settings: EventSettings;
  aggregates: Record<string, RoundAggregate>;
  submissions?: ParticipantSubmission[];
  onUpdateControl: (patch: ControlPatch) => Promise<void>;
  onImportSubmissions?: () => Promise<MergeSubmissionsResult>;
  onDeleteSubmission?: (uid: string) => Promise<void>;
}

export function ControlPanelSection({
  eventId,
  settings,
  aggregates,
  submissions = [],
  onUpdateControl,
  onImportSubmissions,
  onDeleteSubmission,
}: ControlPanelSectionProps) {
  const [busy, setBusy] = useState(false);
  const [confirmBackToVoting, setConfirmBackToVoting] = useState(false);
  const [importingSubs, setImportingSubs] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [showSubDetails, setShowSubDetails] = useState(false);

  const subSummary = summarizeSubmissionProgress(
    settings.participants ?? [],
    submissions,
    settings.rounds
  );

  const handleImportSubmissions = async () => {
    if (!onImportSubmissions || importingSubs) return;
    setImportingSubs(true);
    setImportNotice(null);
    try {
      const res = await onImportSubmissions();
      setImportNotice(
        `已匯入 ${res.importedOptionCount} 件禮物至 ${res.updatedRoundCount} 個輪次並完成自動歸戶與洗牌！${
          res.skippedLockedRoundCount > 0
            ? `（已略過 ${res.skippedLockedRoundCount} 個已有票數之輪次）`
            : ''
        }`
      );
    } catch (err) {
      setImportNotice(
        err instanceof Error ? err.message : '匯入失敗，請重試。'
      );
    } finally {
      setImportingSubs(false);
    }
  };

  const runAction = async (patch: ControlPatch) => {
    setBusy(true);
    try {
      await onUpdateControl(patch);
    } finally {
      setBusy(false);
    }
  };

  const currentRound = settings.rounds[settings.currentRoundIndex];
  const currentVoterCount = currentRound
    ? aggregates[currentRound.id]?.voterCount ?? 0
    : 0;

  const revealScope = resolveRevealScope(settings);
  const isSingleShot = isSingleShotRevealScope(revealScope);
  const revealStyle: RevealStyle = settings.revealStyle ?? 'countdown';
  const revealChartMode: RevealChartMode = settings.revealChartMode ?? 'bar';
  const hasOwners = hasAnyOptionOwner(settings.rounds);
  const groupByOwner = resolveGroupByOwner(settings);
  const revealGroups = buildRevealGroups(
    settings.rounds,
    revealScope,
    aggregates,
    { groupByOwner }
  );
  const nextGroup = revealGroups[settings.revealedStep];

  const handlePhaseChange = (phase: Phase) => {
    if (phase === 'voting' && settings.phase === 'revealed') {
      setConfirmBackToVoting(true);
      return Promise.resolve();
    }
    if (phase === 'revealed') {
      return runAction({
        phase: 'revealed',
        revealedStep: isSingleShot ? revealGroups.length : 0,
      });
    }
    return runAction({ phase });
  };

  const handleRevealScopeChange = (nextScope: RevealScope) => {
    const nextGroups = buildRevealGroups(
      settings.rounds,
      nextScope,
      aggregates
    );
    const singleShot = isSingleShotRevealScope(nextScope);
    return runAction({
      revealScope: nextScope,
      revealMode: singleShot ? 'all' : 'step',
      revealedStep: singleShot ? nextGroups.length : 0,
    });
  };

  const handleRevealStyleChange = (nextStyle: RevealStyle) => {
    return runAction({ revealStyle: nextStyle });
  };

  const remoteSfxEnabled = settings.audioSfxEnabled ?? true;
  const remoteBgmEnabled = settings.audioBgmEnabled ?? true;
  const remoteSfxVolume = settings.audioSfxVolume ?? 80;
  const remoteBgmVolume = settings.audioBgmVolume ?? 60;
  const allMuted = !remoteSfxEnabled && !remoteBgmEnabled;

  const [draftSfxVol, setDraftSfxVol] = useState<number>(remoteSfxVolume);
  const [draftBgmVol, setDraftBgmVol] = useState<number>(remoteBgmVolume);

  useEffect(() => {
    setDraftSfxVol(remoteSfxVolume);
  }, [remoteSfxVolume]);

  useEffect(() => {
    setDraftBgmVol(remoteBgmVolume);
  }, [remoteBgmVolume]);

  const commitSfxVolume = (vol: number) => {
    void runAction({
      audioSfxVolume: vol,
      audioSfxEnabled: vol > 0,
    });
  };

  const commitBgmVolume = (vol: number) => {
    void runAction({
      audioBgmVolume: vol,
      audioBgmEnabled: vol > 0,
    });
  };

  return (
    <section className="space-y-6 animate-stage-enter">
      {/* Quick Theme Switcher */}
      <ThemeSelectorCard
        currentTheme={settings.theme}
        onSelectTheme={(theme) => runAction({ theme })}
        variant="compact"
        disabled={busy}
      />

      {/* Remote Projector Audio & BGM Control */}
      <div className="glass-card rounded-2xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-[#92BD9A]" />
            <h2 className="text-sm font-medium text-[#F6F5F0]">
              大螢幕音效與主題背景音樂
            </h2>
          </div>
          <span className="text-[11px] text-[#74716A]">
            遠端即時同步大螢幕（手機端預設靜音）
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => runAction({ audioSfxEnabled: !remoteSfxEnabled })}
            className={`p-3 rounded-xl border text-left transition-all active:scale-[0.98] ${
              remoteSfxEnabled
                ? 'bg-[#74A07D]/15 border-[#74A07D] text-[#F6F5F0]'
                : 'bg-white/[0.02] border-white/[0.08] text-[#A5A29A]'
            }`}
          >
            <div className="flex items-center justify-between mb-1.5">
              {remoteSfxEnabled ? (
                <Volume2 className="w-4 h-4 text-[#92BD9A]" />
              ) : (
                <VolumeX className="w-4 h-4 text-[#74716A]" />
              )}
              <span className="text-[10px] font-mono">
                {remoteSfxEnabled ? 'ON' : 'OFF'}
              </span>
            </div>
            <p className="text-xs sm:text-sm font-medium truncate">互動音效</p>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => runAction({ audioBgmEnabled: !remoteBgmEnabled })}
            className={`p-3 rounded-xl border text-left transition-all active:scale-[0.98] ${
              remoteBgmEnabled
                ? 'bg-[#D4A459]/15 border-[#D4A459] text-[#F6F5F0]'
                : 'bg-white/[0.02] border-white/[0.08] text-[#A5A29A]'
            }`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <Music
                className={`w-4 h-4 ${
                  remoteBgmEnabled ? 'text-[#E3B873]' : 'text-[#74716A]'
                }`}
              />
              <span className="text-[10px] font-mono">
                {remoteBgmEnabled ? 'ON' : 'OFF'}
              </span>
            </div>
            <p className="text-xs sm:text-sm font-medium truncate">主題 BGM</p>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() =>
              runAction({
                audioSfxEnabled: allMuted,
                audioBgmEnabled: allMuted,
              })
            }
            className={`p-3 rounded-xl border text-left transition-all active:scale-[0.98] ${
              allMuted
                ? 'bg-[#D67A6A]/15 border-[#D67A6A] text-[#E59789]'
                : 'bg-white/[0.02] border-white/[0.08] hover:border-white/[0.2] text-[#A5A29A]'
            }`}
          >
            <div className="flex items-center justify-between mb-1.5">
              {allMuted ? (
                <VolumeX className="w-4 h-4 text-[#E59789]" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#A5A29A]" />
              )}
              <span className="text-[10px] font-mono">
                {allMuted ? 'MUTED' : 'ALL'}
              </span>
            </div>
            <p className="text-xs sm:text-sm font-medium truncate">
              {allMuted ? '恢復聲音' : '一鍵靜音'}
            </p>
          </button>
        </div>

        {/* Remote SFX & BGM Volume Sliders */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-white/[0.06]">
          <label className="space-y-1.5 block">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#A5A29A] flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-[#92BD9A]" />
                互動音效音量
              </span>
              <span className="font-mono tabular-nums text-[#F6F5F0] font-medium">
                {draftSfxVol}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              disabled={busy}
              value={draftSfxVol}
              onChange={(e) => setDraftSfxVol(Number(e.target.value))}
              onPointerUp={() => commitSfxVolume(draftSfxVol)}
              onTouchEnd={() => commitSfxVolume(draftSfxVol)}
              onKeyUp={() => commitSfxVolume(draftSfxVol)}
              className="w-full accent-[#74A07D] cursor-pointer h-1.5 bg-white/10 rounded-lg"
            />
          </label>

          <label className="space-y-1.5 block">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#A5A29A] flex items-center gap-1.5">
                <Music className="w-3.5 h-3.5 text-[#E3B873]" />
                主題 BGM 音量
              </span>
              <span className="font-mono tabular-nums text-[#F6F5F0] font-medium">
                {draftBgmVol}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              disabled={busy}
              value={draftBgmVol}
              onChange={(e) => setDraftBgmVol(Number(e.target.value))}
              onPointerUp={() => commitBgmVolume(draftBgmVol)}
              onTouchEnd={() => commitBgmVolume(draftBgmVol)}
              onKeyUp={() => commitBgmVolume(draftBgmVol)}
              className="w-full accent-[#D4A459] cursor-pointer h-1.5 bg-white/10 rounded-lg"
            />
          </label>
        </div>
      </div>

      {/* Phase selector */}
      <div className="glass-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-medium text-[#F6F5F0]">
              現場階段控制
            </h2>
            <p className="text-xs text-[#A5A29A] mt-0.5">
              切換階段或輪次後，所有參與者手機與投影看板將即時同步
            </p>
          </div>
          <a
            href={getAppRouteUrl('/results', eventId)}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2 rounded-xl glass-pill hover:bg-white/[0.08] text-xs font-medium flex items-center gap-1.5 transition-colors"
          >
            開啟投影看板 <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => handlePhaseChange('collecting')}
            className={`p-4 rounded-2xl border text-left space-y-2 transition-all active:scale-[0.99] ${
              settings.phase === 'collecting'
                ? 'bg-[#D4A459]/20 border-[#D4A459] ring-1 ring-[#D4A459]/50 text-[#F6F5F0]'
                : 'bg-white/[0.02] border-white/[0.08] hover:border-white/[0.18] text-[#A5A29A]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Gift className="w-4 h-4 text-[#E3B873]" />
                秘密登記禮物
              </div>
              {settings.phase === 'collecting' && (
                <span className="px-2 py-0.5 rounded-full bg-[#D4A459]/25 text-[#E3B873] text-[10px] font-semibold">
                  目前階段
                </span>
              )}
            </div>
            <p className="text-xs opacity-80">參與者手機各自偷填禮物與歸戶</p>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handlePhaseChange('voting')}
            className={`p-4 rounded-2xl border text-left space-y-2 transition-all active:scale-[0.99] ${
              settings.phase === 'voting'
                ? 'bg-[#74A07D]/20 border-[#74A07D] ring-1 ring-[#74A07D]/50 text-[#F6F5F0]'
                : 'bg-white/[0.02] border-white/[0.08] hover:border-white/[0.18] text-[#A5A29A]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Play className="w-4 h-4 text-[#92BD9A]" />
                投票進行中
              </div>
              {settings.phase === 'voting' && (
                <span className="px-2 py-0.5 rounded-full bg-[#74A07D]/25 text-[#92BD9A] text-[10px] font-semibold">
                  目前階段
                </span>
              )}
            </div>
            <p className="text-xs opacity-80">開放參與者對當前輪次投票</p>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handlePhaseChange('closed')}
            className={`p-4 rounded-2xl border text-left space-y-2 transition-all active:scale-[0.99] ${
              settings.phase === 'closed'
                ? 'bg-[#D4A459]/20 border-[#D4A459] ring-1 ring-[#D4A459]/50 text-[#F6F5F0]'
                : 'bg-white/[0.02] border-white/[0.08] hover:border-white/[0.18] text-[#A5A29A]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Lock className="w-4 h-4 text-[#E3B873]" />
                全部截止（鎖定）
              </div>
              {settings.phase === 'closed' && (
                <span className="px-2 py-0.5 rounded-full bg-[#D4A459]/25 text-[#E3B873] text-[10px] font-semibold">
                  目前階段
                </span>
              )}
            </div>
            <p className="text-xs opacity-80">鎖定投票，準備進入開票</p>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => handlePhaseChange('revealed')}
            className={`p-4 rounded-2xl border text-left space-y-2 transition-all active:scale-[0.99] ${
              settings.phase === 'revealed'
                ? 'bg-[#D67A6A]/20 border-[#D67A6A] ring-1 ring-[#D67A6A]/50 text-[#F6F5F0]'
                : 'bg-white/[0.02] border-white/[0.08] hover:border-white/[0.18] text-[#A5A29A]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Sparkles className="w-4 h-4 text-[#E59789]" />
                進入統一開票
              </div>
              {settings.phase === 'revealed' && (
                <span className="px-2 py-0.5 rounded-full bg-[#D67A6A]/25 text-[#E59789] text-[10px] font-semibold">
                  目前階段
                </span>
              )}
            </div>
            <p className="text-xs opacity-80">於大螢幕與手機公開票數結果</p>
          </button>
        </div>
      </div>

      {/* Secret Gift Self-Submission Progress & One-Click Auto-Import */}
      {(settings.phase === 'collecting' || submissions.length > 0) && (
        <div className="glass-card rounded-2xl p-6 space-y-4 border-[#D4A459]/30">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-medium text-[#F6F5F0] flex items-center gap-2">
                <Gift className="w-4 h-4 text-[#E3B873]" />
                參與者秘密登記進度（自動歸戶）
              </h3>
              <p className="text-xs text-[#A5A29A] mt-0.5 tabular-nums">
                已登記{' '}
                <strong className="text-[#92BD9A] font-mono">
                  {subSummary.submittedOwners.length}
                </strong>{' '}
                人（共 {subSummary.totalSubmittedGifts} 件禮物）
                {settings.participants && settings.participants.length > 0
                  ? ` ／ 預設名單 ${settings.participants.length} 人`
                  : ''}
              </p>
            </div>

            {onImportSubmissions && (
              <button
                type="button"
                disabled={importingSubs || subSummary.totalSubmittedGifts === 0}
                onClick={handleImportSubmissions}
                className="px-4 py-2.5 rounded-xl bg-[#74A07D] hover:bg-[#84B08D] text-[#131312] disabled:bg-white/[0.06] disabled:text-[#74716A] text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors"
              >
                {importingSubs ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                一鍵匯入各輪並自動歸戶（隨機洗牌）
              </button>
            )}
          </div>

          {importNotice && (
            <div className="p-3 rounded-xl bg-[#74A07D]/15 border border-[#74A07D]/40 text-xs text-[#92BD9A]">
              {importNotice}
            </div>
          )}

          {/* Submitted vs Missing Pills */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl bg-white/[0.02] border border-white/[0.07] p-3.5 space-y-2">
              <p className="text-[#92BD9A] font-medium flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                已登記（{subSummary.submittedOwners.length}）
              </p>
              {subSummary.submittedOwners.length === 0 ? (
                <p className="text-[#74716A]">尚無人送出登記</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {subSummary.submittedOwners.map((name) => (
                    <span
                      key={name}
                      className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-full glass-pill text-[#EEEDE8]"
                    >
                      <ParticipantAvatar
                        name={name}
                        src={resolveAvatarUrl(
                          name,
                          settings.participantAvatars
                        )}
                        size="xs"
                      />
                      <span>{name}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl bg-white/[0.02] border border-white/[0.07] p-3.5 space-y-2">
              <p className="text-[#E3B873] font-medium flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                尚未登記（{subSummary.missingOwners.length}）
              </p>
              {subSummary.missingOwners.length === 0 ? (
                <p className="text-[#92BD9A]">
                  {settings.participants && settings.participants.length > 0
                    ? '全員皆已登記完成！'
                    : '未設定名單（自由輸入模式）'}
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {subSummary.missingOwners.map((name) => (
                    <span
                      key={name}
                      className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-full bg-[#D4A459]/10 border border-[#D4A459]/30 text-[#E3B873]"
                    >
                      <ParticipantAvatar
                        name={name}
                        src={resolveAvatarUrl(
                          name,
                          settings.participantAvatars
                        )}
                        size="xs"
                      />
                      <span>{name}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Collapsible Submission Details for Host Inspection / Cleanup */}
          {submissions.length > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowSubDetails((v) => !v)}
                className="text-xs text-[#A5A29A] hover:text-[#F6F5F0] inline-flex items-center gap-1"
              >
                {showSubDetails ? '收合登記明細' : '檢視全部登記明細（僅主持人可見）'}
                {showSubDetails ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {showSubDetails && (
                <div className="mt-2.5 space-y-2 max-h-64 overflow-y-auto pr-1">
                  {submissions.map((sub) => (
                    <div
                      key={sub.uid}
                      className="rounded-xl bg-black/30 border border-white/[0.07] p-3 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <p className="font-semibold text-[#F6F5F0]">
                          {sub.ownerName}
                        </p>
                        <div className="flex flex-wrap gap-1.5 text-[11px] text-[#A5A29A]">
                          {settings.rounds.map((r, idx) =>
                            sub.gifts[r.id]?.trim() ? (
                              <span
                                key={r.id}
                                className="px-2 py-0.5 rounded bg-white/[0.05] text-[#EEEDE8]"
                              >
                                R{idx + 1}: {sub.gifts[r.id]}
                              </span>
                            ) : null
                          )}
                        </div>
                      </div>
                      {onDeleteSubmission && (
                        <button
                          type="button"
                          onClick={() => void onDeleteSubmission(sub.uid)}
                          title="刪除此筆誤填登記"
                          className="p-1.5 rounded-lg hover:bg-white/[0.08] text-[#74716A] hover:text-[#E59789] shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Round switcher */}
      <div className="glass-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs text-[#74716A]">目前開放輪次</p>
            <h3 className="text-lg font-medium mt-0.5 tabular-nums text-[#F6F5F0]">
              第 {settings.currentRoundIndex + 1} / {settings.rounds.length} 輪：
              {currentRound?.title ?? '—'}
            </h3>
          </div>
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl glass-pill font-mono tabular-nums text-sm">
            <Users className="w-4 h-4 text-[#92BD9A]" />
            <span>{currentVoterCount} 人已投本輪</span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3.5">
          <button
            type="button"
            disabled={busy || settings.currentRoundIndex <= 0}
            onClick={() =>
              runAction({
                phase: 'voting',
                currentRoundIndex: Math.max(0, settings.currentRoundIndex - 1),
              })
            }
            className="py-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.09] disabled:opacity-30 text-sm font-medium flex items-center justify-center gap-1.5 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" /> 上一輪（可補投）
          </button>

          <button
            type="button"
            disabled={
              busy || settings.currentRoundIndex >= settings.rounds.length - 1
            }
            onClick={() =>
              runAction({
                phase: 'voting',
                currentRoundIndex: Math.min(
                  settings.rounds.length - 1,
                  settings.currentRoundIndex + 1
                ),
              })
            }
            className="py-4 rounded-xl bg-[#74A07D] hover:bg-[#84B08D] text-[#131312] disabled:bg-white/[0.05] disabled:text-[#74716A] text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors"
          >
            切換下一輪 <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Reveal controls */}
      <div className="glass-card rounded-2xl p-6 space-y-5">
        <div>
          <h3 className="text-base font-medium text-[#F6F5F0]">
            開票模式與揭曉控制
          </h3>
          <p className="text-xs text-[#A5A29A] mt-0.5">
            自由搭配「揭曉單位」與「開票演出效果」，營造最適合現場的開票節奏
          </p>
        </div>

        {settings.phase === 'revealed' && settings.revealedStep > 0 && (
          <div className="px-3.5 py-2.5 rounded-xl bg-[#D4A459]/12 border border-[#D4A459]/30 text-xs text-[#E3B873]">
            目前正在開票中：切換「揭曉方式」會重設目前揭曉進度，請確認後再切換。
          </div>
        )}

        {/* Axis 1: Reveal Scope */}
        <div className="space-y-2.5">
          <p className="text-xs font-medium text-[#A5A29A]">
            1. 揭曉方式（跨輪合併總開票 ／ 分輪各自開票）
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(
              [
                {
                  id: 'combined-category',
                  title: '跨輪合併・逐子題開票（推薦）',
                  desc: '所有輪次票數加總在一起，每次全畫面單張超大直條圖開 1 個子題',
                },
                {
                  id: 'combined-all',
                  title: '跨輪合併・全部子題同時開',
                  desc: '所有輪次票數加總在一起，一次顯示所有子題直條圖',
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={busy}
                onClick={() => handleRevealScopeChange(opt.id)}
                className={`p-3.5 rounded-xl border text-left space-y-1 transition-colors ${
                  revealScope === opt.id
                    ? 'bg-white/[0.07] border-[#74A07D] text-[#F6F5F0]'
                    : 'bg-white/[0.02] border-white/[0.07] hover:border-white/[0.16] text-[#A5A29A]'
                }`}
              >
                <p className="text-xs font-semibold">{opt.title}</p>
                <p className="text-[11px] opacity-75 leading-snug">{opt.desc}</p>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(
              [
                {
                  id: 'category',
                  title: '分輪・逐子題揭曉',
                  desc: '不合併，依序開每輪的每個子題',
                },
                {
                  id: 'round',
                  title: '分輪・逐輪次揭曉',
                  desc: '不合併，一個輪次一個輪次開',
                },
                {
                  id: 'all',
                  title: '分輪・全部一次開完',
                  desc: '不合併，一次展開所有輪次結果',
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={busy}
                onClick={() => handleRevealScopeChange(opt.id)}
                className={`p-3 rounded-xl border text-left space-y-1 transition-colors ${
                  revealScope === opt.id
                    ? 'bg-white/[0.07] border-[#74A07D] text-[#F6F5F0]'
                    : 'bg-white/[0.02] border-white/[0.07] hover:border-white/[0.16] text-[#A5A29A]'
                }`}
              >
                <p className="text-xs font-semibold">{opt.title}</p>
                <p className="text-[11px] opacity-75 leading-snug">{opt.desc}</p>
              </button>
            ))}
          </div>
          {revealScope.startsWith('combined') && hasOwners && (
            <label className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#74A07D]/10 border border-[#74A07D]/30 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-[#92BD9A]">
                  依「歸屬人（人名）」跨輪合併總開票
                </p>
                <p className="text-[11px] text-[#A5A29A]">
                  開啟時將不同輪次的盲投禮物自動歸戶到送禮人名下加總；關閉則依原禮物名稱合併
                </p>
              </div>
              <input
                type="checkbox"
                disabled={busy}
                checked={groupByOwner}
                onChange={(e) =>
                  runAction({ revealGroupByOwner: e.target.checked })
                }
                className="w-4 h-4 accent-[#74A07D]"
              />
            </label>
          )}
        </div>

        {/* Axis 2: Reveal Style */}
        <div className="space-y-2">
          <p className="text-xs font-medium text-[#A5A29A]">
            2. 開票演出效果（揭曉時怎麼演？）
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleRevealStyleChange('tally')}
              className={`p-3.5 rounded-xl border text-left space-y-1 transition-colors ${
                revealStyle === 'tally'
                  ? 'bg-white/[0.07] border-[#D67A6A] text-[#F6F5F0]'
                  : 'bg-white/[0.02] border-white/[0.07] hover:border-white/[0.16] text-[#A5A29A]'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Flame className="w-3.5 h-3.5 text-[#E59789]" />
                懸念劇本唱票
              </div>
              <p className="text-[11px] opacity-75 leading-snug">
                黑馬先領跑 → 中段拉鋸超車 → 最後 4 票放慢逆轉定格
              </p>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => handleRevealStyleChange('election')}
              className={`p-3.5 rounded-xl border text-left space-y-1 transition-colors ${
                revealStyle === 'election'
                  ? 'bg-white/[0.07] border-[#D4A459] text-[#F6F5F0]'
                  : 'bg-white/[0.02] border-white/[0.07] hover:border-white/[0.16] text-[#A5A29A]'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Shuffle className="w-3.5 h-3.5 text-[#E3B873]" />
                模擬選舉・完全隨機
              </div>
              <p className="text-[11px] opacity-75 leading-snug">
                100% 純隨機均勻洗牌，穩定節奏一票一票真實開出
              </p>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => handleRevealStyleChange('countdown')}
              className={`p-3.5 rounded-xl border text-left space-y-1 transition-colors ${
                revealStyle === 'countdown'
                  ? 'bg-white/[0.07] border-[#74A07D] text-[#F6F5F0]'
                  : 'bg-white/[0.02] border-white/[0.07] hover:border-white/[0.16] text-[#A5A29A]'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Timer className="w-3.5 h-3.5 text-[#92BD9A]" />
                3-2-1 倒數直接揭曉
              </div>
              <p className="text-[11px] opacity-75 leading-snug">
                簡短 3-2-1 視覺倒數後，一次展開最終得票長條圖
              </p>
            </button>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => handleRevealStyleChange('frenzy')}
            className={`w-full p-3.5 rounded-xl border text-left space-y-1 transition-colors ${
              revealStyle === 'frenzy'
                ? 'bg-white/[0.08] border-[#FF758F] ring-1 ring-[#FF758F]/40 text-[#F6F5F0]'
                : 'bg-white/[0.02] border-white/[0.07] hover:border-white/[0.16] text-[#A5A29A]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Zap className="w-3.5 h-3.5 text-[#FF758F]" />
                狂熱暴衝・連環搶位
              </div>
              <span className="px-2 py-0.5 rounded-full bg-[#FF758F]/15 text-[#FF9EB1] text-[10px] font-medium">
                推薦搭配泡泡大亂鬥
              </span>
            </div>
            <p className="text-[11px] opacity-75 leading-snug">
              節奏極快、多波暴衝灌票，讓領先球瘋狂洗牌互撞搶 C 位
            </p>
          </button>
        </div>

        {/* Visual Mode: Vertical Bar Chart vs Avatar Size Arena */}
        <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
          <p className="text-xs font-medium text-[#A5A29A]">
            3. 大螢幕開票視覺模式（即時同步切換）
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction({ revealChartMode: 'bar' })}
              className={`p-3.5 rounded-xl border text-left space-y-1 transition-colors ${
                revealChartMode === 'bar'
                  ? 'bg-white/[0.07] border-[#74A07D] text-[#F6F5F0]'
                  : 'bg-white/[0.02] border-white/[0.07] hover:border-white/[0.16] text-[#A5A29A]'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <BarChart2 className="w-3.5 h-3.5 text-[#92BD9A]" />
                直條圖賽跑 ＋ 頒獎台
              </div>
              <p className="text-[11px] opacity-75 leading-snug">
                清楚比較票數差距，附頭像賽跑衝線與冠亞軍 VS 對決
              </p>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => runAction({ revealChartMode: 'avatar-arena' })}
              className={`p-3.5 rounded-xl border text-left space-y-1 transition-colors ${
                revealChartMode === 'avatar-arena'
                  ? 'bg-white/[0.07] border-[#D67A6A] text-[#F6F5F0]'
                  : 'bg-white/[0.02] border-white/[0.07] hover:border-white/[0.16] text-[#A5A29A]'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5 text-[#E59789]" />
                泡泡大亂鬥・搶 C 位
              </div>
              <p className="text-[11px] opacity-75 leading-snug">
                2D 物理碰撞推擠搶 C 位、Q 彈果凍膨脹與頻繁反超演出
              </p>
            </button>
          </div>
        </div>

        {/* Stepper button when scope is stepped */}
        {!isSingleShot && (
          <div className="space-y-3 pt-2 border-t border-white/[0.08]">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A5A29A]">
              <span>
                目前進度：已揭曉{' '}
                <strong className="font-mono tabular-nums text-[#F6F5F0]">
                  {settings.revealedStep} / {revealGroups.length}
                </strong>{' '}
                {revealScope === 'round' ? '輪' : '個子題'}
                <span className="ml-2 px-2 py-0.5 rounded-full glass-pill text-[11px] text-[#EEEDE8]">
                  {revealStyle === 'frenzy'
                    ? '狂熱暴衝'
                    : revealStyle === 'tally'
                      ? '懸念唱票'
                      : revealStyle === 'election'
                        ? '模擬選舉隨機'
                        : '3-2-1 倒數'}
                </span>
              </span>
              {settings.revealedStep > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction({ revealedStep: 0 })}
                  className="text-[#A5A29A] hover:text-[#F6F5F0] flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> 歸零重開
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={
                busy ||
                settings.phase !== 'revealed' ||
                settings.revealedStep >= revealGroups.length
              }
              onClick={() =>
                runAction({
                  revealedStep: Math.min(
                    revealGroups.length,
                    settings.revealedStep + 1
                  ),
                })
              }
              className="w-full py-4 rounded-xl bg-[#D67A6A] hover:bg-[#E08A7B] text-[#131312] font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:bg-white/[0.06] disabled:text-[#74716A]"
            >
              <Eye className="w-4 h-4" />
              {settings.phase !== 'revealed'
                ? '請先切換至「進入統一開票」階段'
                : nextGroup
                  ? `揭曉下${revealScope === 'round' ? '一輪' : '一個子題'}：${nextGroup.title}`
                  : '所有項目皆已揭曉完畢'}
            </button>
          </div>
        )}
      </div>

      {/* Guard modal when switching from revealed back to voting */}
      <GlassModal
        open={confirmBackToVoting}
        onClose={() => setConfirmBackToVoting(false)}
        closeDisabled={busy}
        borderClass="border-[#D4A459]/45"
      >
        <div className="space-y-4">
          <h3 className="text-lg font-medium text-[#E3B873]">
            確定要從「開票中」切回「投票進行中」嗎？
          </h3>
          <p className="text-xs text-[#A5A29A] leading-relaxed">
            目前投影看板正在顯示開票結果，切回投票中會立即將全場大螢幕切換回 QR Code 畫面。
          </p>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmBackToVoting(false)}
              className="py-3 rounded-xl glass-pill hover:bg-white/[0.08] text-sm font-medium"
            >
              取消
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                await runAction({ phase: 'voting' });
                setConfirmBackToVoting(false);
              }}
              className="py-3 rounded-xl bg-[#D4A459] hover:bg-[#DFB26B] text-[#131312] text-sm font-semibold"
            >
              確認切回投票
            </button>
          </div>
        </div>
      </GlassModal>
    </section>
  );
}
