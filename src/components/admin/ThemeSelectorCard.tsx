import { useState } from 'react';
import { Check, Loader2, Palette, Sparkles } from 'lucide-react';
import { EVENT_THEMES, resolveEventTheme } from '../../domain/theme';
import type { EventTheme } from '../../domain/types';

interface ThemeSelectorCardProps {
  currentTheme?: EventTheme;
  onSelectTheme: (theme: EventTheme) => Promise<void>;
  variant?: 'cards' | 'compact';
  disabled?: boolean;
}

export function ThemeSelectorCard({
  currentTheme,
  onSelectTheme,
  variant = 'cards',
  disabled = false,
}: ThemeSelectorCardProps) {
  const active = resolveEventTheme(currentTheme);
  const [updatingTheme, setUpdatingTheme] = useState<EventTheme | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSelect = async (theme: EventTheme) => {
    if (disabled || updatingTheme || theme === active) return;
    setUpdatingTheme(theme);
    setError(null);
    try {
      await onSelectTheme(theme);
    } catch (err) {
      setError(err instanceof Error ? err.message : '主題切換失敗，請重試。');
    } finally {
      setUpdatingTheme(null);
    }
  };

  if (variant === 'compact') {
    return (
      <div className="glass-card rounded-2xl p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-[#92BD9A]" />
            <h2 className="text-sm font-medium text-[#F6F5F0]">
              大螢幕與手機主題風格
            </h2>
          </div>
          <span className="text-[11px] text-[#74716A]">
            點擊即同步全場（後台維持深色）
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {EVENT_THEMES.map((meta) => {
            const isSelected = meta.id === active;
            const isLoading = updatingTheme === meta.id;
            return (
              <button
                key={meta.id}
                type="button"
                disabled={disabled || Boolean(updatingTheme)}
                onClick={() => handleSelect(meta.id)}
                className={`p-3 rounded-xl border text-left transition-all active:scale-[0.98] ${
                  isSelected
                    ? 'bg-[#74A07D]/15 border-[#74A07D] text-[#F6F5F0]'
                    : 'bg-white/[0.02] border-white/[0.08] hover:border-white/[0.2] text-[#A5A29A]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 mb-2">
                  <div className="flex items-center gap-1">
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-white/25 shrink-0"
                      style={{ background: meta.swatches.canvas }}
                    />
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-white/25 shrink-0 -ml-1.5"
                      style={{ background: meta.swatches.accent1 }}
                    />
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-white/25 shrink-0 -ml-1.5"
                      style={{ background: meta.swatches.accent2 }}
                    />
                  </div>
                  {isLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#92BD9A]" />
                  ) : isSelected ? (
                    <Check className="w-3.5 h-3.5 text-[#92BD9A]" />
                  ) : null}
                </div>
                <p className="text-xs sm:text-sm font-medium truncate">
                  {meta.name}
                </p>
              </button>
            );
          })}
        </div>

        {error && <p className="text-xs text-[#E59789]">{error}</p>}
      </div>
    );
  }

  return (
    <div className="glass-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-[#92BD9A]" />
            <h3 className="text-sm font-medium text-[#F6F5F0]">
              活動主題風格（點擊即時生效）
            </h3>
          </div>
          <p className="text-xs text-[#A5A29A]">
            即時同步套用至本活動的大螢幕投影看板與手機端投票頁；後台維持深色控場介面。
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {EVENT_THEMES.map((meta) => {
          const isSelected = meta.id === active;
          const isLoading = updatingTheme === meta.id;
          const isBrutal = meta.id === 'party';

          return (
            <button
              key={meta.id}
              type="button"
              disabled={disabled || Boolean(updatingTheme)}
              onClick={() => handleSelect(meta.id)}
              className={`group rounded-2xl border p-3.5 text-left transition-all flex flex-col gap-3 active:scale-[0.99] ${
                isSelected
                  ? 'bg-[#74A07D]/12 border-[#74A07D] ring-1 ring-[#74A07D]/45'
                  : 'bg-white/[0.02] border-white/[0.08] hover:border-white/[0.22]'
              }`}
            >
              {/* Miniature Visual Preview Swatch */}
              <div
                className="w-full h-24 rounded-xl p-2.5 flex flex-col justify-between overflow-hidden relative"
                style={{
                  background: meta.swatches.canvas,
                  border: `1.5px solid ${meta.swatches.border}`,
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold"
                    style={{
                      backgroundColor: meta.swatches.accent2,
                      color: isBrutal ? '#18181B' : '#131312',
                      border: isBrutal ? '1.5px solid #18181B' : 'none',
                    }}
                  >
                    {meta.confettiEnabled ? '✨ 彩帶特效' : '無印極簡'}
                  </span>
                  {isLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-white drop-shadow" />
                  ) : isSelected ? (
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#131312]/85 text-[#92BD9A] text-[10px] font-semibold">
                      <Check className="w-3 h-3" /> 使用中
                    </span>
                  ) : null}
                </div>

                {/* Mini card preview */}
                <div
                  className="rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: meta.swatches.card,
                    border: `${isBrutal ? '2px' : '1px'} solid ${meta.swatches.border}`,
                    boxShadow: isBrutal ? '3px 3px 0px #18181B' : 'none',
                    color: meta.swatches.ink,
                  }}
                >
                  <span className="text-[11px] font-bold truncate">
                    🏆 最佳 MVP
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <span
                      className="w-5 h-2 rounded-full"
                      style={{ backgroundColor: meta.swatches.accent1 }}
                    />
                    <span
                      className="w-3 h-2 rounded-full"
                      style={{ backgroundColor: meta.swatches.accent2 }}
                    />
                  </div>
                </div>
              </div>

              {/* Label & description */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#F6F5F0] flex items-center gap-1.5">
                    {meta.name}
                    {meta.confettiEnabled && (
                      <Sparkles className="w-3.5 h-3.5 text-[#E3B873]" />
                    )}
                  </span>
                  <span className="text-[10px] font-mono text-[#74716A]">
                    {meta.tagline}
                  </span>
                </div>
                <p className="text-xs text-[#A5A29A] leading-relaxed">
                  {meta.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {error && <p className="text-xs text-[#E59789]">{error}</p>}
    </div>
  );
}
