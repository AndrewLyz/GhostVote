import { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { GlassModal } from '../GlassModal';

interface ResetSectionProps {
  totalBallots: number;
  onReset: () => Promise<void>;
}

export function ResetSection({ totalBallots, onReset }: ResetSectionProps) {
  const [expanded, setExpanded] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneNotice, setDoneNotice] = useState(false);

  const handleReset = async () => {
    if (confirmText.trim().toUpperCase() !== 'RESET' || resetting) return;
    setResetting(true);
    setError(null);
    try {
      await onReset();
      setConfirmOpen(false);
      setConfirmText('');
      setDoneNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : '重置失敗，請稍後再試。');
    } finally {
      setResetting(false);
    }
  };

  return (
    <section className="glass-card border-[#D67A6A]/25 rounded-2xl overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-white/[0.02] transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-[#D67A6A] shrink-0" />
          <span className="text-sm font-medium text-[#E59789]">
            危險操作區：重置所有票數
          </span>
        </div>
        <span className="text-xs text-[#74716A] flex items-center gap-1">
          {expanded ? '收合' : '展開'}
          {expanded ? (
            <ChevronDown className="w-4 h-4" />
          ) : (
            <ChevronRight className="w-4 h-4" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="px-5 pb-5 pt-2 border-t border-white/[0.06] space-y-4">
          <p className="text-xs text-[#A5A29A] leading-relaxed">
            將清空所有已送出的{' '}
            <code className="text-[#EEEDE8]">ballots</code>（目前{' '}
            <span className="font-mono tabular-nums">{totalBallots}</span> 筆）與{' '}
            <code className="text-[#EEEDE8]">aggregates</code>
            ，並將活動回到第 1 輪「投票進行中」階段。已設定好的輪次、子題與候選項名單將完整保留。
          </p>

          {doneNotice && (
            <p className="text-xs text-[#92BD9A]">
              已完成重置！票數已清空並回到第 1 輪。
            </p>
          )}

          <button
            type="button"
            onClick={() => {
              setDoneNotice(false);
              setConfirmText('');
              setError(null);
              setConfirmOpen(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-[#D67A6A]/15 hover:bg-[#D67A6A]/25 border border-[#D67A6A]/40 text-[#E59789] text-xs font-semibold flex items-center gap-2 transition-colors"
          >
            <RotateCcw className="w-4 h-4" /> 重置所有票數與進度
          </button>
        </div>
      )}

      <GlassModal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        closeDisabled={resetting}
        borderClass="border-[#D67A6A]/50"
      >
        <div className="space-y-4">
          <h3 className="text-lg font-medium text-[#E59789]">
            確定要清空所有票數嗎？
          </h3>
          <p className="text-xs text-[#A5A29A] leading-relaxed">
            此動作無法復原。請先確認已匯出需要的 CSV 資料，並在下方輸入{' '}
            <strong className="font-mono text-[#F6F5F0]">RESET</strong> 以繼續：
          </p>
          <input
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="輸入 RESET"
            autoFocus
            className="w-full px-4 py-3 rounded-xl bg-black/35 border border-white/[0.1] focus:border-[#D67A6A] focus:outline-none text-sm font-mono"
          />
          {error && <p className="text-xs text-[#E59789]">{error}</p>}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              disabled={resetting}
              onClick={() => setConfirmOpen(false)}
              className="py-3 rounded-xl glass-pill hover:bg-white/[0.08] text-sm font-medium"
            >
              取消
            </button>
            <button
              type="button"
              disabled={
                resetting || confirmText.trim().toUpperCase() !== 'RESET'
              }
              onClick={handleReset}
              className="py-3 rounded-xl bg-[#D67A6A] hover:bg-[#E08A7B] text-[#131312] text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40"
            >
              {resetting && <Loader2 className="w-4 h-4 animate-spin" />}
              確認清空重置
            </button>
          </div>
        </div>
      </GlassModal>
    </section>
  );
}
