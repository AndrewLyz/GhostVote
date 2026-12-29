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
      <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        {/* Row 1 on mobile: Event Selector */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <FolderKanban className="w-4 h-4 text-[#92BD9A] shrink-0" />
          <select
            aria-label="選擇要管理的活動"
            value={selectedEvent?.id ?? ''}
            onChange={(e) => onSelectEvent(e.target.value)}
            className="flex-1 min-w-0 w-full sm:max-w-sm px-3 py-2 sm:py-1.5 rounded-xl bg-black/35 border border-white/[0.09] focus:border-[#74A07D] focus:outline-none text-xs sm:text-sm text-[#F6F5F0] truncate"
          >
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.isActive ? '★ ' : ''}
                {ev.eventTitle}（{ev.id}）
              </option>
            ))}
          </select>
        </div>

        {/* Row 2 on mobile / Right side on desktop: Active Badge + Create Button */}
        <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
          {selectedEvent &&
            (selectedEvent.isActive ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#D4A459]/15 border border-[#D4A459]/35 text-[#E3B873] text-xs font-medium whitespace-nowrap">
                <Star className="w-3 h-3 fill-current shrink-0" /> 預設活動
              </span>
            ) : (
              <button
                type="button"
                disabled={updatingActive}
                onClick={handleSetActive}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl glass-pill hover:bg-white/[0.08] text-xs text-[#A5A29A] hover:text-[#EEEDE8] transition-colors disabled:opacity-40 whitespace-nowrap"
              >
                {updatingActive ? (
                  <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                ) : (
                  <Star className="w-3 h-3 shrink-0" />
                )}
                設為預設
              </button>
            ))}

          <button
            type="button"
            onClick={onOpenCreate}
            className="px-3.5 py-1.5 rounded-xl bg-[#74A07D]/15 hover:bg-[#74A07D]/25 border border-[#74A07D]/40 text-[#92BD9A] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" /> 建立新活動
          </button>
        </div>
      </div>
    </div>
  );
}
