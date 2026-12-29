import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Plus } from 'lucide-react';
import {
  buildNewEventSettings,
  generateEventId,
  sanitizeEventId,
  validateEventId,
} from '../../domain/events';
import type { EventRecord, EventSettings } from '../../domain/types';
import { GlassModal } from '../GlassModal';

interface CreateEventModalProps {
  open: boolean;
  onClose: () => void;
  existingEvents: EventRecord[];
  onCreate: (
    eventId: string,
    settings: EventSettings,
    setAsActive: boolean
  ) => Promise<void>;
}

export function CreateEventModal({
  open,
  onClose,
  existingEvents,
  onCreate,
}: CreateEventModalProps) {
  const [title, setTitle] = useState('');
  const [customId, setCustomId] = useState('');
  const [cloneSourceId, setCloneSourceId] = useState<string>('');
  const [setAsActive, setSetAsActive] = useState<boolean>(
    existingEvents.length === 0
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTitle('');
      setCustomId('');
      setCloneSourceId('');
      setSetAsActive(existingEvents.length === 0);
      setError(null);
    }
  }, [open, existingEvents.length]);

  const previewId = customId.trim() ? sanitizeEventId(customId) : 'evt-自動產生';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!title.trim()) {
      setError('請輸入活動名稱。');
      return;
    }

    const finalId = customId.trim()
      ? sanitizeEventId(customId)
      : generateEventId();
    const idError = validateEventId(finalId);
    if (idError) {
      setError(idError);
      return;
    }

    if (existingEvents.some((ev) => ev.id === finalId)) {
      setError(`活動代碼「${finalId}」已經存在，請換一個代碼。`);
      return;
    }

    const sourceEvent = cloneSourceId
      ? existingEvents.find((ev) => ev.id === cloneSourceId) ?? null
      : null;

    const settings = buildNewEventSettings(title, sourceEvent);

    setSubmitting(true);
    setError(null);
    try {
      await onCreate(finalId, settings, setAsActive);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '建立活動失敗，請重試。');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <GlassModal
      open={open}
      onClose={onClose}
      closeDisabled={submitting}
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1">
          <h3 className="text-lg font-medium text-[#F6F5F0]">建立新活動</h3>
          <p className="text-xs text-[#A5A29A]">
            每個活動皆擁有獨立的投票網址、QR Code、匿名票軌與統計結果。
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-[#A5A29A]">活動名稱 *</label>
          <input
            type="text"
            required
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="例如：2027 尾牙票選活動"
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/[0.08] focus:border-[#74A07D] focus:outline-none text-sm text-[#F6F5F0]"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-[#A5A29A]">
            自訂網址代碼（選填，留空則自動產生）
          </label>
          <input
            type="text"
            value={customId}
            onChange={(e) => setCustomId(e.target.value)}
            placeholder="例如：ny2027（限英數與連字號）"
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/[0.08] focus:border-[#74A07D] focus:outline-none text-sm font-mono text-[#EEEDE8]"
          />
          <p className="text-[11px] font-mono text-[#74716A]">
            投票網址預覽：/#/?event={previewId}
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-[#A5A29A]">輪次與題目範本</label>
          <select
            value={cloneSourceId}
            onChange={(e) => setCloneSourceId(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/35 border border-white/[0.08] focus:border-[#74A07D] focus:outline-none text-sm text-[#EEEDE8]"
          >
            <option value="">使用內建預設範本（2 輪範例）</option>
            {existingEvents.map((ev) => (
              <option key={ev.id} value={ev.id}>
                從現有活動複製輪次：{ev.eventTitle}（{ev.rounds.length} 輪）
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl bg-white/[0.025] border border-white/[0.07] cursor-pointer">
          <div>
            <p className="text-xs font-medium text-[#EEEDE8]">
              設為預設活動（isActive）
            </p>
            <p className="text-[11px] text-[#74716A]">
              未帶 ?event 參數開啟首頁或投影看板時，預設顯示此活動
            </p>
          </div>
          <input
            type="checkbox"
            checked={setAsActive}
            onChange={(e) => setSetAsActive(e.target.checked)}
            className="w-4 h-4 accent-[#74A07D]"
          />
        </label>

        {error && <p className="text-xs text-[#E59789]">{error}</p>}

        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="py-3 rounded-xl glass-pill hover:bg-white/[0.08] text-sm font-medium"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="py-3 rounded-xl bg-[#74A07D] hover:bg-[#84B08D] text-[#131312] text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            建立並切換
          </button>
        </div>
      </form>
    </GlassModal>
  );
}
