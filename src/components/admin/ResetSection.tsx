import { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  FlaskConical,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { GlassModal } from '../GlassModal';

interface ResetSectionProps {
  totalBallots: number;
  onReset: () => Promise<void>;
  onSeedVotes?: (count: number) => Promise<number>;
}

export function ResetSection({
  totalBallots,
  onReset,
  onSeedVotes,
}: ResetSectionProps) {
  const [expanded, setExpanded] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleReset = async () => {
    if (confirmText.trim().toUpperCase() !== 'RESET' || resetting) return;
    setResetting(true);
    setError(null);
    try {
      await onReset();
      setConfirmOpen(false);
      setConfirmText('');
      setNotice('已完成重置！所有票數已清空並回到第 1 輪。');
    } catch (err) {
      setError(err instanceof Error ? err.message : '重置失敗，請稍後再試。');
    } finally {
      setResetting(false);
    }
  };

  const handleSeed = async (count: number) => {
    if (!onSeedVotes || seeding || resetting) return;
    setSeeding(true);
    setError(null);
    setNotice(null);
    try {
      const added = await onSeedVotes(count);
      setNotice(`已成功寫入 ${added} 位隨機匿名投票者的各輪模擬票數！`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : '產生模擬票數失敗，請稍後再試。'
      );
    } finally {
      setSeeding(false);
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
            測試與危險操作區：產生模擬票數 ／ 重置票數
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
        <div className="px-5 pb-5 pt-3 border-t border-white/[0.06] space-y-5">
          {notice && <p className="text-xs text-[#92BD9A]">{notice}</p>}
          {error && <p className="text-xs text-[#E59789]">{error}</p>}

          {/* Simulated test data generator */}
          {onSeedVotes && (
            <div className="space-y-2.5 pb-4 border-b border-white/[0.06]">
              <div className="flex items-center gap-2 text-xs font-medium text-[#E3B873]">
                <FlaskConical className="w-3.5 h-3.5" />
                一鍵產生隨機模擬投票（彩排／壓力測試用）
              </div>
              <p className="text-xs text-[#A5A29A] leading-relaxed">
                依目前各輪次的票數與互斥規則，自動寫入隨機匿名投票紀錄至 Firestore，方便直接彩排直條圖唱票、交叉分析與 CSV 匯出；測完後按下方「重置所有票數」即可清空。
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {[10, 20, 30].map((count) => (
                  <button
                    key={count}
                    type="button"
                    disabled={seeding || resetting}
                    onClick={() => handleSeed(count)}
                    className="px-3.5 py-2 rounded-xl bg-[#D4A459]/15 hover:bg-[#D4A459]/25 border border-[#D4A459]/40 text-[#E3B873] text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-40"
                  >
                    {seeding && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    ＋ 產生 {count} 位模擬投票者
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Danger reset */}
          <div className="space-y-3">
            <p className="text-xs text-[#A5A29A] leading-relaxed">
              將清空所有已送出的{' '}
              <code className="text-[#EEEDE8]">ballots</code>（目前{' '}
              <span className="font-mono tabular-nums">{totalBallots}</span> 筆）與{' '}
              <code className="text-[#EEEDE8]">aggregates</code>
              ，並將活動回到第 1 輪「投票進行中」階段。已設定好的輪次、子題與候選項名單將完整保留。
            </p>

            <button
              type="button"
              disabled={seeding || resetting}
              onClick={() => {
                setNotice(null);
                setConfirmText('');
                setError(null);
                setConfirmOpen(true);
              }}
              className="px-4 py-2.5 rounded-xl bg-[#D67A6A]/15 hover:bg-[#D67A6A]/25 border border-[#D67A6A]/40 text-[#E59789] text-xs font-semibold flex items-center gap-2 transition-colors disabled:opacity-40"
            >
              <RotateCcw className="w-4 h-4" /> 重置所有票數與進度
            </button>
          </div>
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
