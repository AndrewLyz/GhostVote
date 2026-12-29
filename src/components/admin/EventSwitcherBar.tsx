import { useState } from 'react';
import { FolderKanban, Loader2, Plus, Star } from 'lucide-react';
import type { EventRecord } from '../../domain/types';

interface EventSwitcherBarProps {
  events: EventRecord[];
  selectedEvent: EventRecord | null;
  onSelectEvent: (eventId: string) => void;
  onOpenCreate: () => void;
  onSetActive: (eventId: string) => Promise<void>;
}

export function EventSwitcherBar({
  events,
  selectedEvent,
  onSelectEvent,
  onOpenCreate,
  onSetActive,
}: EventSwitcherBarProps) {
  const [updatingActive, setUpdatingActive] = useState(false);

  const handleSetActive = async () => {
    if (!selectedEvent || selectedEvent.isActive || updatingActive) return;
    setUpdatingActive(true);
    try {
      await onSetActive(selectedEvent.id);
    } finally {
      setUpdatingActive(false);
    }
  };

  return (
    <div className="border-b border-white/[0.06] bg-[#161614]/90 px-4 sm:px-6 py-2.5">
      <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-1 min-w-[220px]">
          <FolderKanban className="w-4 h-4 text-[#92BD9A] shrink-0" />
          <select
            aria-label="選擇要管理的活動"
            value={selectedEvent?.id ?? ''}
            onChange={(e) => onSelectEvent(e.target.value)}
            className="flex-1 max-w-sm px-3 py-1.5 rounded-xl bg-black/35 border border-white/[0.09] focus:border-[#74A07D] focus:outline-none text-xs sm:text-sm text-[#F6F5F0]"
          >
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.isActive ? '★ ' : ''}
                {ev.eventTitle}（{ev.id}）
              </option>
            ))}
          </select>

          {selectedEvent &&
            (selectedEvent.isActive ? (
              <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#D4A459]/15 border border-[#D4A459]/35 text-[#E3B873] text-[11px] font-medium">
                <Star className="w-3 h-3 fill-current" /> 預設活動
              </span>
            ) : (
              <button
                type="button"
                disabled={updatingActive}
                onClick={handleSetActive}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full glass-pill hover:bg-white/[0.08] text-[11px] text-[#A5A29A] hover:text-[#EEEDE8] transition-colors disabled:opacity-40"
              >
                {updatingActive ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Star className="w-3 h-3" />
                )}
                設為預設
              </button>
            ))}
        </div>

        <button
          type="button"
          onClick={onOpenCreate}
          className="px-3.5 py-1.5 rounded-xl bg-[#74A07D]/15 hover:bg-[#74A07D]/25 border border-[#74A07D]/40 text-[#92BD9A] text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0"
        >
          <Plus className="w-3.5 h-3.5" /> 建立新活動
        </button>
      </div>
    </div>
  );
}
