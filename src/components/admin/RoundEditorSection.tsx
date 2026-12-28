import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Loader2,
  Lock,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { createId, duplicateRound } from '../../domain/defaults';
import { validateEventSettings } from '../../domain/voting';
import type {
  CategoryConfig,
  CategoryTone,
  EventSettings,
  RoundAggregate,
  RoundConfig,
} from '../../domain/types';

interface RoundEditorSectionProps {
  settings: EventSettings;
  aggregates: Record<string, RoundAggregate>;
  onSave: (next: EventSettings) => Promise<void>;
}

export function RoundEditorSection({
  settings,
  aggregates,
  onSave,
}: RoundEditorSectionProps) {
  const [draft, setDraft] = useState<EventSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const isRoundLocked = (roundId: string) =>
    (aggregates[roundId]?.voterCount ?? 0) > 0;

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

  const deleteRound = (index: number) => {
    const round = draft.rounds[index];
    if (!round || isRoundLocked(round.id) || draft.rounds.length <= 1) return;
    setDraft((prev) => {
      const nextRounds = prev.rounds.filter((_, i) => i !== index);
      return {
        ...prev,
        currentRoundIndex: Math.min(prev.currentRoundIndex, nextRounds.length - 1),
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
    <section className="space-y-6">
      {/* Event Title */}
      <div className="bg-[#1E1E1C] border border-[#31312D] rounded-2xl p-5 space-y-2.5">
        <label className="text-xs font-medium text-[#A3A098] tracking-wide">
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
          className="w-full px-4 py-3 rounded-xl bg-[#141413] border border-[#31312D] focus:border-[#6F9475] focus:outline-none text-base"
        />
      </div>

      {/* Rounds List */}
      <div className="space-y-5">
        {draft.rounds.map((round, roundIndex) => {
          const locked = isRoundLocked(round.id);
          const voterCount = aggregates[round.id]?.voterCount ?? 0;

          return (
            <div
              key={round.id}
              className="bg-[#1E1E1C] border border-[#31312D] rounded-2xl p-5 space-y-5"
            >
              {/* Round Header */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 flex-1 min-w-[220px]">
                  <span className="px-2.5 py-1 rounded-md bg-[#262623] text-xs font-mono text-[#A3A098] shrink-0">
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
                    className="flex-1 px-3 py-2 rounded-lg bg-[#141413] border border-[#31312D] focus:border-[#6F9475] focus:outline-none text-sm font-medium"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyRound(roundIndex)}
                    title="複製此輪次（含候選名單與子題設定）"
                    className="px-2.5 py-2 rounded-lg bg-[#262623] hover:bg-[#31312D] text-xs text-[#A3A098] hover:text-[#EBE9E4] flex items-center gap-1 transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" /> 複製此輪
                  </button>
                  <button
                    type="button"
                    disabled={roundIndex === 0}
                    onClick={() => moveRound(roundIndex, -1)}
                    title="上移輪次"
                    className="p-2 rounded-lg bg-[#262623] hover:bg-[#31312D] disabled:opacity-30"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={roundIndex === draft.rounds.length - 1}
                    onClick={() => moveRound(roundIndex, 1)}
                    title="下移輪次"
                    className="p-2 rounded-lg bg-[#262623] hover:bg-[#31312D] disabled:opacity-30"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={locked || draft.rounds.length <= 1}
                    onClick={() => deleteRound(roundIndex)}
                    title={
                      locked
                        ? '本輪已有投票紀錄，無法刪除'
                        : '刪除此輪次'
                    }
                    className="p-2 rounded-lg bg-[#262623] hover:bg-[#C96B5B]/20 text-[#C96B5B] disabled:opacity-30"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {locked && (
                <div className="flex items-center gap-2 text-xs text-[#E0B36B] bg-[#C99A52]/10 border border-[#C99A52]/30 rounded-lg px-3 py-2">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    本輪已有 {voterCount} 人投票：仍可修改顯示文字，但結構性變更（增刪選項、子題、票數規則）已鎖定，重置票數後即解鎖。
                  </span>
                </div>
              )}

              {/* Cross-category rule toggle */}
              <label className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#181816] border border-[#2B2B27] cursor-pointer">
                <div>
                  <p className="text-sm font-medium">
                    允許不同子題投給同一個候選項
                  </p>
                  <p className="text-xs text-[#726F68]">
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
                  className="w-5 h-5 accent-[#6F9475] disabled:opacity-40"
                />
              </label>

              {/* Options */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-medium uppercase tracking-wider text-[#A3A098]">
                    共用候選名單（{round.options.length}）
                  </h4>
                  {!locked && (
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
                      className="text-xs text-[#8BB892] hover:underline flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> 新增候選項
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {round.options.map((option, optIdx) => (
                    <div key={option.id} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={option.name}
                        onChange={(e) =>
                          updateRound(roundIndex, (r) => ({
                            ...r,
                            options: r.options.map((o, idx) =>
                              idx === optIdx ? { ...o, name: e.target.value } : o
                            ),
                          }))
                        }
                        className="flex-1 px-3 py-2 rounded-lg bg-[#141413] border border-[#31312D] focus:border-[#6F9475] focus:outline-none text-sm"
                      />
                      {!locked && (
                        <button
                          type="button"
                          disabled={round.options.length <= 1}
                          onClick={() =>
                            updateRound(roundIndex, (r) => ({
                              ...r,
                              options: r.options.filter((_, idx) => idx !== optIdx),
                            }))
                          }
                          className="p-2 rounded-lg bg-[#262623] hover:bg-[#C96B5B]/20 text-[#A3A098] hover:text-[#C96B5B] disabled:opacity-30"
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
                  <h4 className="text-xs font-medium uppercase tracking-wider text-[#A3A098]">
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
                      className="text-xs text-[#8BB892] hover:underline flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> 新增子題
                    </button>
                  )}
                </div>

                <div className="space-y-2.5">
                  {round.categories.map((cat, catIdx) => {
                    const updateCategory = (patch: Partial<CategoryConfig>) => {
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
                        className="p-3.5 rounded-xl bg-[#181816] border border-[#2B2B27] flex flex-wrap items-center gap-3"
                      >
                        <input
                          type="text"
                          value={cat.label}
                          onChange={(e) =>
                            updateCategory({ label: e.target.value })
                          }
                          placeholder="子題名稱"
                          className="flex-1 min-w-[160px] px-3 py-2 rounded-lg bg-[#141413] border border-[#31312D] focus:border-[#6F9475] focus:outline-none text-sm"
                        />

                        <label className="flex items-center gap-2 text-xs text-[#A3A098]">
                          每人固定投
                          <input
                            type="number"
                            min={1}
                            max={20}
                            disabled={locked}
                            value={cat.maxVotes}
                            onChange={(e) =>
                              updateCategory({
                                maxVotes: Math.max(
                                  1,
                                  Number.parseInt(e.target.value, 10) || 1
                                ),
                              })
                            }
                            className="w-16 px-2.5 py-1.5 rounded-lg bg-[#141413] border border-[#31312D] text-center font-mono text-sm text-[#EBE9E4] disabled:opacity-40"
                          />
                          票
                        </label>

                        <label className="flex items-center gap-2 text-xs text-[#A3A098] cursor-pointer">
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
                              { id: 'auto', label: '自動', swatch: 'bg-white/30' },
                              { id: 'amber', label: '琥珀金', swatch: 'bg-[#D4A459]' },
                              { id: 'coral', label: '珊瑚紅', swatch: 'bg-[#D67A6A]' },
                              { id: 'sage', label: '翡翠綠', swatch: 'bg-[#74A07D]' },
                            ] as const
                          ).map((toneOpt) => {
                            const active = (cat.tone ?? 'auto') === toneOpt.id;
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
                            className="p-2 rounded-lg bg-[#262623] hover:bg-[#C96B5B]/20 text-[#A3A098] hover:text-[#C96B5B] disabled:opacity-30 ml-auto"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Round + Validation + Save */}
      <div className="space-y-4">
        <button
          type="button"
          onClick={addRound}
          className="w-full py-3.5 rounded-xl border border-dashed border-[#464640] hover:border-[#6F9475] text-sm text-[#A3A098] hover:text-[#EBE9E4] flex items-center justify-center gap-2 transition-colors"
        >
          <Plus className="w-4 h-4" /> 新增一個輪次
        </button>

        {validationErrors.length > 0 && (
          <div className="p-4 rounded-xl bg-[#C96B5B]/15 border border-[#C96B5B]/40 space-y-1">
            {validationErrors.map((err, i) => (
              <p key={i} className="text-xs text-[#E59284]">
                • {err}
              </p>
            ))}
          </div>
        )}

        {saveNotice && (
          <div className="p-3.5 rounded-xl bg-[#6F9475]/15 border border-[#6F9475]/40 text-xs text-[#8BB892] flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            {saveNotice}
          </div>
        )}

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="w-full py-4 rounded-xl bg-[#6F9475] hover:bg-[#7FA685] text-[#141413] font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Save className="w-4 h-4" />
          )}
          儲存設定並同步至全場
        </button>
      </div>
    </section>
  );
}
