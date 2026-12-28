import { useState } from 'react';
import { AlertTriangle, Loader2, RotateCcw } from 'lucide-react';

interface ResetSectionProps {
  totalBallots: number;
  onReset: () => Promise<void>;
}

export function ResetSection({ totalBallots, onReset }: ResetSectionProps) {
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
    <section className="bg-[#1E1E1C] border border-[#C96B5B]/35 rounded-2xl p-5 space-y-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-[#C96B5B] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h2 className="text-base font-medium text-[#E59284]">
            一鍵重置票數（危險操作）
          </h2>
          <p className="text-xs text-[#A3A098] leading-relaxed">
            將清空所有已送出的 <code className="text-[#EBE9E4]">ballots</code>（目前 {totalBallots} 筆）與{' '}
            <code className="text-[#EBE9E4]">aggregates</code>，並將活動回到第 1 輪「投票進行中」階段。已設定好的輪次、子題與候選項名單將完整保留。
          </p>
        </div>
      </div>

      {doneNotice && (
        <p className="text-xs text-[#8BB892]">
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
        className="px-4 py-2.5 rounded-xl bg-[#C96B5B]/15 hover:bg-[#C96B5B]/25 border border-[#C96B5B]/40 text-[#E59284] text-xs font-semibold flex items-center gap-2 transition-colors"
      >
        <RotateCcw className="w-4 h-4" /> 重置所有票數與進度
      </button>

      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#1E1E1C] border border-[#C96B5B]/50 rounded-2xl p-6 space-y-4">
            <h3 className="text-lg font-medium text-[#E59284]">
              確定要清空所有票數嗎？
            </h3>
            <p className="text-xs text-[#A3A098] leading-relaxed">
              此動作無法復原。請先確認已匯出需要的 CSV 資料，並在下方輸入{' '}
              <strong className="font-mono text-[#EBE9E4]">RESET</strong> 以繼續：
            </p>
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="輸入 RESET"
              autoFocus
              className="w-full px-4 py-3 rounded-xl bg-[#141413] border border-[#31312D] focus:border-[#C96B5B] focus:outline-none text-sm font-mono"
            />
            {error && <p className="text-xs text-[#E59284]">{error}</p>}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                disabled={resetting}
                onClick={() => setConfirmOpen(false)}
                className="py-3 rounded-xl bg-[#262623] hover:bg-[#31312D] text-sm font-medium"
              >
                取消
              </button>
              <button
                type="button"
                disabled={
                  resetting || confirmText.trim().toUpperCase() !== 'RESET'
                }
                onClick={handleReset}
                className="py-3 rounded-xl bg-[#C96B5B] hover:bg-[#D47A6B] text-[#141413] text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40"
              >
                {resetting && <Loader2 className="w-4 h-4 animate-spin" />}
                確認清空重置
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
