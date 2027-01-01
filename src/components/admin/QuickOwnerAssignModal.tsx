import { UserCheck, X } from 'lucide-react';
import type { RoundConfig } from '../../domain/types';
import { GlassModal } from '../GlassModal';

interface QuickOwnerAssignModalProps {
  open: boolean;
  onClose: () => void;
  rounds: RoundConfig[];
  participants: string[];
  onAssignOwner: (
    roundIndex: number,
    optionIndex: number,
    owner: string
  ) => void;
}

export function QuickOwnerAssignModal({
  open,
  onClose,
  rounds,
  participants,
  onAssignOwner,
}: QuickOwnerAssignModalProps) {
  const totalOptions = rounds.reduce((sum, r) => sum + r.options.length, 0);
  const assignedCount = rounds.reduce(
    (sum, r) =>
      sum + r.options.filter((o) => Boolean(o.owner && o.owner.trim())).length,
    0
  );

  return (
    <GlassModal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="text-lg font-medium text-[#F6F5F0] flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-[#92BD9A]" />
              快速歸屬配對表（盲投禮物 → 送禮人）
            </h3>
            <p className="text-xs text-[#A5A29A] tabular-nums">
              已配對{' '}
              <strong className="text-[#92BD9A] font-mono">
                {assignedCount} / {totalOptions}
              </strong>{' '}
              個候選項。投票時手機端只顯示禮物名稱；開票時自動按歸屬人名加總！
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉快速配對表"
            className="p-2 rounded-xl glass-pill hover:bg-white/[0.08] text-[#A5A29A]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {participants.length === 0 ? (
          <div className="p-6 rounded-xl bg-white/[0.025] border border-dashed border-white/[0.12] text-center space-y-1.5">
            <p className="text-sm text-[#EEEDE8]">尚未建立歸屬人名單</p>
            <p className="text-xs text-[#A5A29A]">
              請先在上方「歸屬人名單」加入參與者人名（例如：敏敏、彥竹、Eric…），再回來快速下拉配對。
            </p>
          </div>
        ) : (
          <div className="max-h-[58vh] overflow-y-auto space-y-4 pr-1">
            {rounds.map((round, roundIndex) => (
              <div
                key={round.id}
                className="rounded-xl bg-white/[0.025] border border-white/[0.07] p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#F6F5F0]">
                    R{roundIndex + 1} · {round.title}
                  </span>
                  <span className="font-mono tabular-nums text-[#74716A]">
                    {
                      round.options.filter((o) =>
                        Boolean(o.owner && o.owner.trim())
                      ).length
                    }
                    /{round.options.length}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {round.options.map((opt, optIndex) => {
                    const usedInRound = new Set(
                      round.options
                        .filter((other) => other.id !== opt.id)
                        .map((other) => other.owner?.trim())
                        .filter(Boolean)
                    );
                    const sortedParticipants = [
                      ...participants.filter((p) => !usedInRound.has(p)),
                      ...participants.filter((p) => usedInRound.has(p)),
                    ];

                    return (
                      <div
                        key={opt.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-black/30 border border-white/[0.06]"
                      >
                        <span
                          title={opt.name}
                          className="text-xs text-[#EEEDE8] truncate flex-1"
                        >
                          {opt.name}
                        </span>
                        <select
                          aria-label={`${opt.name} 的歸屬人`}
                          value={opt.owner ?? ''}
                          onChange={(e) =>
                            onAssignOwner(roundIndex, optIndex, e.target.value)
                          }
                          className="px-2.5 py-1 rounded-md bg-[#1C1C1A] border border-white/[0.1] focus:border-[#74A07D] focus:outline-none text-xs text-[#F6F5F0] max-w-[140px]"
                        >
                          <option value="">未指定</option>
                          {sortedParticipants.map((person) => (
                            <option key={person} value={person}>
                              {usedInRound.has(person)
                                ? `${person}（本輪已配）`
                                : person}
                            </option>
                          ))}
                          {opt.owner && !participants.includes(opt.owner) && (
                            <option value={opt.owner}>{opt.owner}</option>
                          )}
                        </select>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-[#74716A]">
            配對完成後請記得點擊底部「儲存設定並同步至全場」
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-[#74A07D] hover:bg-[#84B08D] text-[#131312] text-xs font-semibold transition-colors"
          >
            完成配對
          </button>
        </div>
      </div>
    </GlassModal>
  );
}
