import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ImageOff,
  Loader2,
  Lock,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  createId,
  duplicateRound,
  syncRoundToOthers,
  type RoundSyncMode,
} from '../../domain/defaults';
import { parseBulkOptionsText } from '../../domain/submissions';
import { validateEventSettings } from '../../domain/voting';
import {
  compressAvatarFile,
  estimateAvatarsSizeKB,
} from '../../utils/avatarImage';
import { GlassModal } from '../GlassModal';
import { ParticipantAvatar } from '../ParticipantAvatar';
import { QuickOwnerAssignModal } from './QuickOwnerAssignModal';
import { ThemeSelectorCard } from './ThemeSelectorCard';
import type {
  CategoryConfig,
  CategoryTone,
  EventSettings,
  EventTheme,
  RoundAggregate,
  RoundConfig,
} from '../../domain/types';

interface RoundEditorSectionProps {
  settings: EventSettings;
  aggregates: Record<string, RoundAggregate>;
  onSave: (next: EventSettings) => Promise<void>;
  onSelectTheme?: (theme: EventTheme) => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
}

function VoteCountInput({
  value,
  disabled,
  onChange,
}: {
  value: number;
  disabled: boolean;
  onChange: (next: number) => void;
}) {
  const [text, setText] = useState<string>(String(value));

  useEffect(() => {
    setText(String(value));
  }, [value]);

  const commit = (raw: string) => {
    const parsed = Number.parseInt(raw, 10);
    const clamped = Number.isNaN(parsed)
      ? 1
      : Math.min(20, Math.max(1, parsed));
    setText(String(clamped));
    onChange(clamped);
  };

  return (
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        disabled={disabled || value <= 1}
        onClick={() => onChange(Math.max(1, value - 1))}
        aria-label="減少票數"
        className="w-7 h-7 rounded-lg glass-pill hover:bg-white/[0.08] flex items-center justify-center disabled:opacity-30"
      >
        <Minus className="w-3.5 h-3.5" />
      </button>
      <input
        type="text"
        inputMode="numeric"
        disabled={disabled}
        value={text}
        onChange={(e) => {
          const digits = e.target.value.replace(/[^\d]/g, '');
          setText(digits);
          const parsed = Number.parseInt(digits, 10);
          if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 20) {
            onChange(parsed);
          }
        }}
        onBlur={() => commit(text)}
        className="w-11 py-1 rounded-lg bg-black/35 border border-white/[0.08] focus:border-[#74A07D] focus:outline-none text-center font-mono tabular-nums text-sm text-[#EEEDE8] disabled:opacity-40"
      />
      <button
        type="button"
        disabled={disabled || value >= 20}
        onClick={() => onChange(Math.min(20, value + 1))}
        aria-label="增加票數"
        className="w-7 h-7 rounded-lg glass-pill hover:bg-white/[0.08] flex items-center justify-center disabled:opacity-30"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

export function RoundEditorSection({
  settings,
  aggregates,
  onSave,
  onSelectTheme,
  onDirtyChange,
}: RoundEditorSectionProps) {
  const [draft, setDraft] = useState<EventSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());
  const [syncSourceIndex, setSyncSourceIndex] = useState<number | null>(null);
  const [participantInput, setParticipantInput] = useState('');
  const [quickAssignOpen, setQuickAssignOpen] = useState(false);
  const [bulkRoundId, setBulkRoundId] = useState<string | null>(null);
  const [bulkText, setBulkText] = useState('');
  const [uploadingAvatarFor, setUploadingAvatarFor] = useState<string | null>(
    null
  );
  const [draggingAvatarFor, setDraggingAvatarFor] = useState<string | null>(
    null
  );
  const [avatarError, setAvatarError] = useState<string | null>(null);

  const participants = draft.participants ?? [];
  const participantAvatars = draft.participantAvatars ?? {};
  const uploadedAvatarCount = Object.keys(participantAvatars).length;
  const avatarsSizeKB = estimateAvatarsSizeKB(participantAvatars);

  const handleUploadAvatar = async (person: string, file: File | undefined) => {
    if (!file) return;
    setUploadingAvatarFor(person);
    setAvatarError(null);
    try {
      const dataUrl = await compressAvatarFile(file);
      setDraft((prev) => ({
        ...prev,
        participantAvatars: {
          ...(prev.participantAvatars ?? {}),
          [person]: dataUrl,
        },
      }));
      setSaveNotice(null);
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : '頭像壓縮失敗，請換一張圖片。'
      );
    } finally {
      setUploadingAvatarFor(null);
    }
  };

  const handleRemoveAvatar = (person: string) => {
    setDraft((prev) => {
      const next = { ...(prev.participantAvatars ?? {}) };
      delete next[person];
      return {
        ...prev,
        participantAvatars: next,
      };
    });
    setSaveNotice(null);
  };

  const handleAddParticipants = () => {
    const tokens = participantInput
      .split(/[,，、\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;
    const existing = new Set(participants);
    const merged = [...participants];
    for (const name of tokens) {
      if (!existing.has(name)) {
        existing.add(name);
        merged.push(name);
      }
    }
    setDraft((prev) => ({ ...prev, participants: merged }));
    setParticipantInput('');
    setSaveNotice(null);
  };

  const handleRemoveParticipant = (name: string) => {
    setDraft((prev) => {
      const nextAvatars = { ...(prev.participantAvatars ?? {}) };
      delete nextAvatars[name];
      return {
        ...prev,
        participants: (prev.participants ?? []).filter((p) => p !== name),
        participantAvatars: nextAvatars,
      };
    });
    setSaveNotice(null);
  };

  const handleAssignOptionOwner = (
    roundIndex: number,
    optionIndex: number,
    owner: string
  ) => {
    const trimmed = owner.trim();
    updateRound(roundIndex, (r) => ({
      ...r,
      options: r.options.map((o, idx) => {
        if (idx !== optionIndex) return o;
        if (!trimmed) {
          const { owner: _removed, ...rest } = o;
          return rest;
        }
        return { ...o, owner: trimmed };
      }),
    }));
  };

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(settings),
    [draft, settings]
  );

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  const isRoundLocked = (roundId: string) =>
    (aggregates[roundId]?.voterCount ?? 0) > 0;

  const toggleCollapse = (roundId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(roundId)) {
        next.delete(roundId);
      } else {
        next.add(roundId);
      }
      return next;
    });
  };

  const allCollapsed =
    draft.rounds.length > 0 &&
    draft.rounds.every((r) => collapsedIds.has(r.id));

  const toggleAllCollapse = () => {
    if (allCollapsed) {
      setCollapsedIds(new Set());
    } else {
      setCollapsedIds(new Set(draft.rounds.map((r) => r.id)));
    }
  };

  const updateRound = (
    roundIndex: number,
    updater: (round: RoundConfig) => RoundConfig
  ) => {
    setDraft((prev) => ({
      ...prev,
      rounds: prev.rounds.map((r, i) => (i === roundIndex ? updater(r) : r)),
    }));
    setSaveNotice(null);
  };

  const addRound = () => {
    const num = draft.rounds.length + 1;
    const newRound: RoundConfig = {
      id: createId('round'),
      title: `第 ${num} 輪：票選活動`,
      allowSameOptionAcrossCategories: false,
      options: [
        { id: createId('opt'), name: '候選項 1' },
        { id: createId('opt'), name: '候選項 2' },
        { id: createId('opt'), name: '候選項 3' },
      ],
      categories: [
        {
          id: createId('cat'),
          label: '🏆 最佳 MVP',
          maxVotes: 1,
          allowDuplicateOption: false,
        },
        {
          id: createId('cat'),
          label: '💣 最雷戰犯',
          maxVotes: 1,
          allowDuplicateOption: false,
        },
      ],
    };
    setDraft((prev) => ({ ...prev, rounds: [...prev.rounds, newRound] }));
    setSaveNotice(null);
  };

  const moveRound = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draft.rounds.length) return;
    setDraft((prev) => {
      const nextRounds = [...prev.rounds];
      const [moved] = nextRounds.splice(index, 1);
      nextRounds.splice(target, 0, moved);
      return { ...prev, rounds: nextRounds };
    });
    setSaveNotice(null);
  };

  const copyRound = (index: number) => {
    const source = draft.rounds[index];
    if (!source) return;
    const cloned = duplicateRound(source);
    setDraft((prev) => {
      const nextRounds = [...prev.rounds];
      nextRounds.splice(index + 1, 0, cloned);
      return { ...prev, rounds: nextRounds };
    });
    setSaveNotice(null);
  };

  const handleSyncToOthers = (mode: RoundSyncMode) => {
    if (syncSourceIndex === null) return;
    const lockedSet = new Set(
      draft.rounds.filter((r) => isRoundLocked(r.id)).map((r) => r.id)
    );
    const result = syncRoundToOthers(
      draft.rounds,
      syncSourceIndex,
      mode,
      lockedSet
    );
    setDraft((prev) => ({ ...prev, rounds: result.rounds }));
    setSyncSourceIndex(null);
    const label =
      mode === 'options-only' ? '候選名單' : '候選名單與子題規則';
    setSaveNotice(
      `已將${label}同步至其他 ${result.updatedCount} 個輪次${
        result.skippedCount > 0
          ? `（自動略過 ${result.skippedCount} 個已有票數之鎖定輪次）`
          : ''
      }，記得點擊下方「儲存設定並同步至全場」！`
    );
  };

  const deleteRound = (index: number) => {
    const round = draft.rounds[index];
    if (!round || isRoundLocked(round.id) || draft.rounds.length <= 1) return;
    setDraft((prev) => {
      const nextRounds = prev.rounds.filter((_, i) => i !== index);
      return {
        ...prev,
        currentRoundIndex: Math.min(
          prev.currentRoundIndex,
          nextRounds.length - 1
        ),
        rounds: nextRounds,
      };
    });
    setSaveNotice(null);
  };

  const handleSave = async () => {
    const errors = validateEventSettings(draft);
    setValidationErrors(errors);
    if (errors.length > 0) return;

    setSaving(true);
    setSaveNotice(null);
    try {
      await onSave(draft);
      setSaveNotice('設定已同步至 Firestore，全場畫面即時生效！');
    } catch (err) {
      setValidationErrors([
        err instanceof Error ? err.message : '儲存失敗，請確認權限設定。',
      ]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-6 pb-28 animate-stage-enter">
      {/* Event Title */}
      <div className="glass-card rounded-2xl p-5 space-y-2.5">
        <label className="text-xs font-medium text-[#A5A29A] tracking-wide">
          活動總名稱
        </label>
        <input
          type="text"
          value={draft.eventTitle}
          onChange={(e) => {
            setDraft((prev) => ({ ...prev, eventTitle: e.target.value }));
            setSaveNotice(null);
          }}
          placeholder="例如：2026 年度團體賽現場票選"
          className="w-full px-4 py-3 rounded-xl bg-black/35 border border-white/[0.08] focus:border-[#74A07D] focus:outline-none text-base text-[#F6F5F0]"
        />
      </div>

      {/* Event Theme Selector (Instant Sync) */}
      {onSelectTheme && (
        <ThemeSelectorCard
          currentTheme={settings.theme}
          onSelectTheme={async (theme) => {
            setDraft((prev) => ({ ...prev, theme }));
            await onSelectTheme(theme);
          }}
          variant="cards"
        />
      )}

      {/* Blind-Voting Owner / Participants Pool (Optional) */}
      <div className="glass-card rounded-2xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-sm font-medium text-[#F6F5F0] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#92BD9A]" />
              歸屬人名單（盲投禮物配對用・選填）
            </h3>
            <p className="text-xs text-[#A5A29A]">
              盲投時手機只顯示禮物名，主持人可事前或投完後把禮物歸屬到人名，開票時自動按人名合併總結。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setQuickAssignOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-[#74A07D]/15 hover:bg-[#74A07D]/25 border border-[#74A07D]/40 text-[#92BD9A] text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0"
          >
            <UserCheck className="w-3.5 h-3.5" /> 快速歸屬配對表
          </button>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={participantInput}
            onChange={(e) => setParticipantInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddParticipants();
              }
            }}
            placeholder="輸入人名（可用逗號一次貼上多位，如：敏敏, 彥竹, Eric, 小綠）"
            className="flex-1 px-3.5 py-2 rounded-xl bg-black/35 border border-white/[0.08] focus:border-[#74A07D] focus:outline-none text-xs sm:text-sm text-[#EEEDE8]"
          />
          <button
            type="button"
            onClick={handleAddParticipants}
            className="px-4 py-2 rounded-xl glass-pill hover:bg-white/[0.08] text-xs font-medium text-[#EEEDE8] shrink-0"
          >
            加入名單
          </button>
        </div>

        {avatarError && (
          <p className="text-xs text-[#E59789]">{avatarError}</p>
        )}

        {participants.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#74716A]">
              <span>
                支援點擊或拖曳照片至頭像卡片上傳（自動置中裁切並壓縮為 160×160 WebP）
              </span>
              {uploadedAvatarCount > 0 && (
                <span className="font-mono tabular-nums text-[#A5A29A]">
                  已上傳 {uploadedAvatarCount} 張 · 約 {avatarsSizeKB} KB
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {participants.map((person) => {
                const avatarSrc = participantAvatars[person];
                const isUploading = uploadingAvatarFor === person;
                const isDragging = draggingAvatarFor === person;

                return (
                  <div
                    key={person}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDraggingAvatarFor(person);
                    }}
                    onDragLeave={() => setDraggingAvatarFor(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDraggingAvatarFor(null);
                      const file = e.dataTransfer.files?.[0];
                      void handleUploadAvatar(person, file);
                    }}
                    className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border transition-colors ${
                      isDragging
                        ? 'bg-[#74A07D]/15 border-[#74A07D]'
                        : 'bg-white/[0.02] border-white/[0.08]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ParticipantAvatar
                        name={person}
                        src={avatarSrc}
                        size="sm"
                      />
                      <span className="text-xs sm:text-sm font-medium text-[#EEEDE8] truncate">
                        {person}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <label
                        className="cursor-pointer inline-flex items-center gap-1 px-2 py-1 rounded-lg glass-pill hover:bg-white/[0.08] text-[11px] text-[#A5A29A] hover:text-[#F6F5F0] transition-colors"
                        title={avatarSrc ? '更換頭像' : '上傳頭像'}
                      >
                        {isUploading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#92BD9A]" />
                        ) : (
                          <Camera className="w-3.5 h-3.5" />
                        )}
                        <span>{avatarSrc ? '更換' : '頭像'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="sr-only"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            void handleUploadAvatar(person, file);
                          }}
                        />
                      </label>

                      {avatarSrc && (
                        <button
                          type="button"
                          onClick={() => handleRemoveAvatar(person)}
                          aria-label={`移除 ${person} 的頭像`}
                          title="移除頭像"
                          className="p-1.5 rounded-lg hover:bg-white/[0.08] text-[#74716A] hover:text-[#E59789] transition-colors"
                        >
                          <ImageOff className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveParticipant(person)}
                        aria-label={`移除 ${person}`}
                        title="從名單移除"
                        className="p-1.5 rounded-lg hover:bg-white/[0.08] text-[#74716A] hover:text-[#E59789] transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Rounds Toolbar */}
      {draft.rounds.length > 1 && (
        <div className="flex items-center justify-between text-xs text-[#A5A29A] px-1">
          <span className="tabular-nums">共 {draft.rounds.length} 個輪次</span>
          <button
            type="button"
            onClick={toggleAllCollapse}
            className="hover:text-[#EEEDE8] transition-colors"
          >
            {allCollapsed ? '全部展開' : '全部收合'}
          </button>
        </div>
      )}

      {/* Rounds List */}
      <div className="space-y-4">
        {draft.rounds.map((round, roundIndex) => {
          const locked = isRoundLocked(round.id);
          const voterCount = aggregates[round.id]?.voterCount ?? 0;
          const isCollapsed = collapsedIds.has(round.id);

          return (
            <div
              key={round.id}
              className="glass-card rounded-2xl p-5 space-y-5"
            >
              {/* Round Header */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 flex-1 min-w-[220px]">
                  <button
                    type="button"
                    onClick={() => toggleCollapse(round.id)}
                    aria-label={isCollapsed ? '展開輪次' : '收合輪次'}
                    className="p-1.5 rounded-lg glass-pill hover:bg-white/[0.08] text-[#A5A29A] shrink-0"
                  >
                    {isCollapsed ? (
                      <ChevronRight className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  <span className="px-2.5 py-1 rounded-md glass-pill text-xs font-mono tabular-nums text-[#A5A29A] shrink-0">
                    R{roundIndex + 1}
                  </span>
                  <input
                    type="text"
                    value={round.title}
                    onChange={(e) =>
                      updateRound(roundIndex, (r) => ({
                        ...r,
                        title: e.target.value,
                      }))
                    }
                    className="flex-1 px-3 py-2 rounded-lg bg-black/35 border border-white/[0.08] focus:border-[#74A07D] focus:outline-none text-sm font-medium text-[#F6F5F0]"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  {draft.rounds.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setSyncSourceIndex(roundIndex)}
                      title="將本輪的候選名單或子題同步套用到其他輪次"
                      className="px-2.5 py-2 rounded-lg glass-pill hover:bg-white/[0.08] text-xs text-[#92BD9A] hover:text-[#B4DDBB] flex items-center gap-1 transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> 同步至其他輪
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => copyRound(roundIndex)}
                    title="複製此輪次（含候選名單與子題設定）"
                    className="px-2.5 py-2 rounded-lg glass-pill hover:bg-white/[0.08] text-xs text-[#A5A29A] hover:text-[#EEEDE8] flex items-center gap-1 transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" /> 複製此輪
                  </button>
                  <button
                    type="button"
                    disabled={roundIndex === 0}
                    onClick={() => moveRound(roundIndex, -1)}
                    title="上移輪次"
                    className="p-2 rounded-lg glass-pill hover:bg-white/[0.08] disabled:opacity-25"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={roundIndex === draft.rounds.length - 1}
                    onClick={() => moveRound(roundIndex, 1)}
                    title="下移輪次"
                    className="p-2 rounded-lg glass-pill hover:bg-white/[0.08] disabled:opacity-25"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={locked || draft.rounds.length <= 1}
                    onClick={() => deleteRound(roundIndex)}
                    title={
                      locked ? '本輪已有投票紀錄，無法刪除' : '刪除此輪次'
                    }
                    className="p-2 rounded-lg glass-pill hover:bg-[#D67A6A]/20 text-[#E59789] disabled:opacity-25"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {isCollapsed ? (
                <div className="flex flex-wrap items-center gap-3 text-xs text-[#A5A29A] pl-9 tabular-nums">
                  <span>{round.options.length} 位候選人</span>
                  <span>·</span>
                  <span>{round.categories.length} 個子題</span>
                  <span>·</span>
                  <span>{voterCount} 人已投</span>
                  {locked && (
                    <span className="inline-flex items-center gap-1 text-[#E3B873]">
                      <Lock className="w-3 h-3" /> 結構已鎖定
                    </span>
                  )}
                </div>
              ) : (
                <>
                  {locked && (
                    <div className="flex items-center gap-2 text-xs text-[#E3B873] bg-[#D4A459]/12 border border-[#D4A459]/30 rounded-xl px-3.5 py-2.5">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        本輪已有 {voterCount}{' '}
                        人投票：仍可修改顯示文字與色票，但結構性變更（增刪選項、子題、票數規則）已鎖定，重置票數後即解鎖。
                      </span>
                    </div>
                  )}

                  {/* Cross-category rule toggle */}
                  <label className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-white/[0.025] border border-white/[0.07] cursor-pointer">
                    <div>
                      <p className="text-sm font-medium text-[#EEEDE8]">
                        允許不同子題投給同一個候選項
                      </p>
                      <p className="text-xs text-[#74716A]">
                        關閉（預設）時，已在「最佳」選取的選項在「最雷」會自動鎖定不可重複選擇
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      disabled={locked}
                      checked={round.allowSameOptionAcrossCategories}
                      onChange={(e) =>
                        updateRound(roundIndex, (r) => ({
                          ...r,
                          allowSameOptionAcrossCategories: e.target.checked,
                        }))
                      }
                      className="w-5 h-5 accent-[#74A07D] disabled:opacity-40"
                    />
                  </label>

                  {/* Options */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-medium uppercase tracking-wider text-[#A5A29A] tabular-nums">
                        共用候選名單（{round.options.length}）
                      </h4>
                      {!locked && (
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              setBulkRoundId((cur) =>
                                cur === round.id ? null : round.id
                              );
                              setBulkText('');
                            }}
                            className="text-xs text-[#E3B873] hover:underline"
                          >
                            {bulkRoundId === round.id
                              ? '取消批量輸入'
                              : '批量貼上 / 語音匯入'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateRound(roundIndex, (r) => ({
                                ...r,
                                options: [
                                  ...r.options,
                                  {
                                    id: createId('opt'),
                                    name: `候選項 ${r.options.length + 1}`,
                                  },
                                ],
                              }))
                            }
                            className="text-xs text-[#92BD9A] hover:underline flex items-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" /> 新增候選項
                          </button>
                        </div>
                      )}
                    </div>

                    {!locked && bulkRoundId === round.id && (
                      <div className="p-3.5 rounded-xl bg-black/35 border border-[#D4A459]/35 space-y-2.5">
                        <p className="text-[11px] text-[#A5A29A]">
                          一行輸入一個禮物名稱（或用逗號／頓號分隔，可直接用手機語音輸入）：
                        </p>
                        <textarea
                          rows={4}
                          value={bulkText}
                          onChange={(e) => setBulkText(e.target.value)}
                          placeholder={'紅色保溫杯\n造型頸枕\n辣椒醬禮盒'}
                          className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/[0.1] focus:border-[#74A07D] focus:outline-none text-xs text-[#F6F5F0]"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const names = parseBulkOptionsText(bulkText);
                              if (names.length === 0) return;
                              updateRound(roundIndex, (r) => ({
                                ...r,
                                options: names.map((name) => ({
                                  id: createId('opt'),
                                  name,
                                })),
                              }));
                              setBulkRoundId(null);
                              setBulkText('');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[#D4A459]/20 border border-[#D4A459]/45 text-[#E3B873] text-xs font-medium"
                          >
                            取代本輪名單
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const names = parseBulkOptionsText(bulkText);
                              if (names.length === 0) return;
                              updateRound(roundIndex, (r) => ({
                                ...r,
                                options: [
                                  ...r.options,
                                  ...names.map((name) => ({
                                    id: createId('opt'),
                                    name,
                                  })),
                                ],
                              }));
                              setBulkRoundId(null);
                              setBulkText('');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[#74A07D] text-[#131312] text-xs font-semibold"
                          >
                            附加至本輪
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {round.options.map((option, optIdx) => (
                        <div
                          key={option.id}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            value={option.name}
                            onChange={(e) =>
                              updateRound(roundIndex, (r) => ({
                                ...r,
                                options: r.options.map((o, idx) =>
                                  idx === optIdx
                                    ? { ...o, name: e.target.value }
                                    : o
                                ),
                              }))
                            }
                            className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-black/35 border border-white/[0.08] focus:border-[#74A07D] focus:outline-none text-sm text-[#EEEDE8]"
                          />
                          {(participants.length > 0 || option.owner) && (
                            <select
                              aria-label={`${option.name} 歸屬人`}
                              title="歸屬人（盲投時對參與者隱藏，開票可依人名合併）"
                              value={option.owner ?? ''}
                              onChange={(e) =>
                                handleAssignOptionOwner(
                                  roundIndex,
                                  optIdx,
                                  e.target.value
                                )
                              }
                              className="px-2 py-2 rounded-lg bg-black/35 border border-white/[0.08] focus:border-[#74A07D] focus:outline-none text-xs text-[#A5A29A] max-w-[104px] shrink-0"
                            >
                              <option value="">歸屬人</option>
                              {participants.map((p) => (
                                <option key={p} value={p}>
                                  {p}
                                </option>
                              ))}
                              {option.owner &&
                                !participants.includes(option.owner) && (
                                  <option value={option.owner}>
                                    {option.owner}
                                  </option>
                                )}
                            </select>
                          )}
                          {!locked && (
                            <button
                              type="button"
                              disabled={round.options.length <= 1}
                              onClick={() =>
                                updateRound(roundIndex, (r) => ({
                                  ...r,
                                  options: r.options.filter(
                                    (_, idx) => idx !== optIdx
                                  ),
                                }))
                              }
                              className="p-2 rounded-lg glass-pill hover:bg-[#D67A6A]/20 text-[#A5A29A] hover:text-[#E59789] disabled:opacity-25 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Categories */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-medium uppercase tracking-wider text-[#A5A29A] tabular-nums">
                        投票子題（{round.categories.length}）
                      </h4>
                      {!locked && (
                        <button
                          type="button"
                          onClick={() =>
                            updateRound(roundIndex, (r) => ({
                              ...r,
                              categories: [
                                ...r.categories,
                                {
                                  id: createId('cat'),
                                  label: `新子題 ${r.categories.length + 1}`,
                                  maxVotes: 1,
                                  allowDuplicateOption: false,
                                },
                              ],
                            }))
                          }
                          className="text-xs text-[#92BD9A] hover:underline flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" /> 新增子題
                        </button>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      {round.categories.map((cat, catIdx) => {
                        const updateCategory = (
                          patch: Partial<CategoryConfig>
                        ) => {
                          updateRound(roundIndex, (r) => ({
                            ...r,
                            categories: r.categories.map((c, idx) =>
                              idx === catIdx ? { ...c, ...patch } : c
                            ),
                          }));
                        };

                        return (
                          <div
                            key={cat.id}
                            className="p-3.5 rounded-xl bg-white/[0.025] border border-white/[0.07] flex flex-wrap items-center gap-3"
                          >
                            <input
                              type="text"
                              value={cat.label}
                              onChange={(e) =>
                                updateCategory({ label: e.target.value })
                              }
                              placeholder="子題名稱"
                              className="flex-1 min-w-[160px] px-3 py-2 rounded-lg bg-black/35 border border-white/[0.08] focus:border-[#74A07D] focus:outline-none text-sm text-[#EEEDE8]"
                            />

                            <div className="flex items-center gap-2 text-xs text-[#A5A29A]">
                              <span>每人固定投</span>
                              <VoteCountInput
                                value={cat.maxVotes}
                                disabled={locked}
                                onChange={(next) =>
                                  updateCategory({ maxVotes: next })
                                }
                              />
                              <span>票</span>
                            </div>

                            <label className="flex items-center gap-2 text-xs text-[#A5A29A] cursor-pointer">
                              <input
                                type="checkbox"
                                disabled={locked}
                                checked={cat.allowDuplicateOption}
                                onChange={(e) =>
                                  updateCategory({
                                    allowDuplicateOption: e.target.checked,
                                  })
                                }
                                className="w-4 h-4 accent-[#74A07D] disabled:opacity-40"
                              />
                              允許同子題重複投同一人
                            </label>

                            <div
                              className="flex items-center gap-1.5 text-xs text-[#A5A29A]"
                              title="子題語意色（自動會依最佳／最雷關鍵字對應）"
                            >
                              {(
                                [
                                  {
                                    id: 'auto',
                                    label: '自動',
                                    swatch: 'bg-white/30',
                                  },
                                  {
                                    id: 'amber',
                                    label: '琥珀金',
                                    swatch: 'bg-[#D4A459]',
                                  },
                                  {
                                    id: 'coral',
                                    label: '珊瑚紅',
                                    swatch: 'bg-[#D67A6A]',
                                  },
                                  {
                                    id: 'sage',
                                    label: '翡翠綠',
                                    swatch: 'bg-[#74A07D]',
                                  },
                                ] as const
                              ).map((toneOpt) => {
                                const active =
                                  (cat.tone ?? 'auto') === toneOpt.id;
                                return (
                                  <button
                                    key={toneOpt.id}
                                    type="button"
                                    onClick={() =>
                                      updateCategory({
                                        tone: toneOpt.id as CategoryTone,
                                      })
                                    }
                                    title={`強調色：${toneOpt.label}`}
                                    className={`px-2 py-1 rounded-md text-[11px] flex items-center gap-1 border transition-colors ${
                                      active
                                        ? 'bg-white/[0.1] border-white/[0.28] text-[#F6F5F0]'
                                        : 'bg-transparent border-white/[0.06] text-[#74716A] hover:text-[#A5A29A]'
                                    }`}
                                  >
                                    <span
                                      className={`w-2 h-2 rounded-full ${toneOpt.swatch}`}
                                    />
                                    {toneOpt.id === 'auto' ? '自動' : ''}
                                  </button>
                                );
                              })}
                            </div>

                            {!locked && (
                              <button
                                type="button"
                                disabled={round.categories.length <= 1}
                                onClick={() =>
                                  updateRound(roundIndex, (r) => ({
                                    ...r,
                                    categories: r.categories.filter(
                                      (_, idx) => idx !== catIdx
                                    ),
                                  }))
                                }
                                className="p-2 rounded-lg glass-pill hover:bg-[#D67A6A]/20 text-[#A5A29A] hover:text-[#E59789] disabled:opacity-25 ml-auto"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Add Round + Validation + Notice */}
      <div className="space-y-4">
        <button
          type="button"
          onClick={addRound}
          className="w-full py-3.5 rounded-xl border border-dashed border-white/[0.16] hover:border-[#74A07D] text-sm text-[#A5A29A] hover:text-[#F6F5F0] flex items-center justify-center gap-2 transition-colors"
        >
          <Plus className="w-4 h-4" /> 新增一個輪次
        </button>

        {validationErrors.length > 0 && (
          <div className="p-4 rounded-xl bg-[#D67A6A]/15 border border-[#D67A6A]/40 space-y-1">
            {validationErrors.map((err, i) => (
              <p key={i} className="text-xs text-[#E59789]">
                • {err}
              </p>
            ))}
          </div>
        )}

        {saveNotice && (
          <div className="p-3.5 rounded-xl bg-[#74A07D]/15 border border-[#74A07D]/40 text-xs text-[#92BD9A] flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            {saveNotice}
          </div>
        )}
      </div>

      {/* Sticky Bottom Save Bar */}
      <div className="fixed bottom-0 inset-x-0 glass-bar border-t px-4 sm:px-6 pt-3.5 pb-safe z-20">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            {isDirty ? (
              <span className="inline-flex items-center gap-1.5 text-[#E3B873]">
                <span className="w-2 h-2 rounded-full bg-[#D4A459] animate-pulse" />
                尚有未儲存的設定變更
              </span>
            ) : (
              <span className="text-[#74716A]">所有設定皆已同步</span>
            )}
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            {isDirty && (
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setDraft(settings);
                  setValidationErrors([]);
                  setSaveNotice(null);
                }}
                className="px-3.5 py-2.5 rounded-xl glass-pill hover:bg-white/[0.08] text-xs font-medium text-[#A5A29A] hover:text-[#EEEDE8] flex items-center gap-1.5 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" /> 還原變更
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className={`px-5 py-2.5 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50 ${
                isDirty
                  ? 'bg-[#74A07D] hover:bg-[#84B08D] text-[#131312]'
                  : 'bg-white/[0.08] hover:bg-white/[0.12] text-[#EEEDE8] border border-white/[0.1]'
              }`}
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              儲存設定並同步至全場
            </button>
          </div>
        </div>
      </div>

      {/* Sync Round To Others Modal */}
      <GlassModal
        open={syncSourceIndex !== null}
        onClose={() => setSyncSourceIndex(null)}
      >
        {syncSourceIndex !== null && draft.rounds[syncSourceIndex] && (
          <div className="space-y-4">
            <div className="space-y-1">
              <h3 className="text-lg font-medium text-[#F6F5F0]">
                同步「{draft.rounds[syncSourceIndex].title}」到其他輪次
              </h3>
              <p className="text-xs text-[#A5A29A] leading-relaxed">
                將套用到其他尚未鎖定的輪次（已有投票紀錄的輪次會自動跳過，各輪標題皆會保留）。
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => handleSyncToOthers('options-only')}
                className="w-full p-4 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] text-left space-y-1 transition-colors"
              >
                <p className="text-sm font-semibold text-[#F6F5F0]">
                  僅同步「共用候選名單（人選）」
                </p>
                <p className="text-xs text-[#A5A29A]">
                  更新其他輪次的候選人名單，保留各輪原本的投票子題與票數設定
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleSyncToOthers('options-and-categories')}
                className="w-full p-4 rounded-xl bg-[#74A07D]/15 hover:bg-[#74A07D]/25 border border-[#74A07D]/45 text-left space-y-1 transition-colors"
              >
                <p className="text-sm font-semibold text-[#92BD9A]">
                  同步「候選名單 ＋ 投票子題與規則」
                </p>
                <p className="text-xs text-[#A5A29A]">
                  把本輪的人選、子題、票數與跨子題互斥規則完整套用到其他所有輪次
                </p>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSyncSourceIndex(null)}
              className="w-full py-2.5 rounded-xl glass-pill hover:bg-white/[0.08] text-xs font-medium text-[#A5A29A]"
            >
              取消
            </button>
          </div>
        )}
      </GlassModal>
      <QuickOwnerAssignModal
        open={quickAssignOpen}
        onClose={() => setQuickAssignOpen(false)}
        rounds={draft.rounds}
        participants={participants}
        onAssignOwner={handleAssignOptionOwner}
      />
    </section>
  );
}
