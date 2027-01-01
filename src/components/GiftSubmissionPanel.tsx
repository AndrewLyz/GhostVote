import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Gift,
  Loader2,
  Lock,
  Send,
  UserCheck,
} from 'lucide-react';
import type { EventSettings, ParticipantSubmission } from '../domain/types';
import { resolveAvatarUrl } from '../utils/avatarImage';
import { ParticipantAvatar } from './ParticipantAvatar';

interface GiftSubmissionPanelProps {
  settings: EventSettings;
  existingSubmission: ParticipantSubmission | null;
  onSubmit: (ownerName: string, gifts: Record<string, string>) => Promise<void>;
  onTapOption?: () => void;
}

export function GiftSubmissionPanel({
  settings,
  existingSubmission,
  onSubmit,
  onTapOption,
}: GiftSubmissionPanelProps) {
  const participants = settings.participants ?? [];
  const [ownerName, setOwnerName] = useState<string>(
    existingSubmission?.ownerName ?? ''
  );
  const [useCustomName, setUseCustomName] = useState<boolean>(
    participants.length === 0
  );
  const [gifts, setGifts] = useState<Record<string, string>>(
    existingSubmission?.gifts ?? {}
  );
  const [editing, setEditing] = useState<boolean>(!existingSubmission);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!existingSubmission) return;
    setOwnerName(existingSubmission.ownerName);
    setGifts(existingSubmission.gifts);
    setEditing(false);
    if (
      participants.length > 0 &&
      !participants.includes(existingSubmission.ownerName)
    ) {
      setUseCustomName(true);
    }
  }, [existingSubmission?.uid, existingSubmission?.updatedAt]);

  const filledCount = settings.rounds.filter((r) =>
    Boolean(gifts[r.id]?.trim())
  ).length;
  const canSubmit = ownerName.trim().length > 0 && filledCount > 0 && !submitting;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(ownerName, gifts);
      setEditing(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : '登記失敗，請確認網路或稍後再試。'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (existingSubmission && !editing) {
    const ownerAvatar = resolveAvatarUrl(
      existingSubmission.ownerName,
      settings.participantAvatars
    );

    return (
      <div className="mt-4 glass-card p-6 sm:p-8 text-center space-y-5 animate-vote-done">
        <div className="w-16 h-16 mx-auto rounded-full bg-[var(--tone-sage-badge-bg)] border-[length:var(--border-width)] border-[var(--tone-sage-border)] flex items-center justify-center shadow-[var(--shadow-pill)]">
          <CheckCircle2 className="w-8 h-8 text-[var(--tone-sage-badge-text)]" />
        </div>

        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full glass-pill text-xs font-bold text-[var(--text-strong)]">
            <ParticipantAvatar
              name={existingSubmission.ownerName}
              src={ownerAvatar}
              size="xs"
            />
            <span>{existingSubmission.ownerName}</span>
          </div>
          <h2 className="gv-heading text-2xl font-bold text-[var(--text-strong)] pt-1">
            已秘密登記完成！
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
            你的禮物清單對其他參與者完全保密，請等待主持人開放投票。
          </p>
        </div>

        <div className="text-left space-y-2 bg-[var(--bg-well)] border-[length:var(--border-width)] border-[var(--border-subtle)] rounded-xl p-4">
          {settings.rounds.map((r, idx) => {
            const val = existingSubmission.gifts[r.id]?.trim();
            return (
              <div
                key={r.id}
                className="flex items-start justify-between gap-3 text-xs"
              >
                <span className="text-[var(--text-secondary)] shrink-0 font-medium">
                  R{idx + 1} · {r.title}
                </span>
                <span
                  className={`text-right font-semibold ${
                    val
                      ? 'text-[var(--text-strong)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {val || '（尚未填寫）'}
                </span>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setEditing(true)}
          className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl glass-pill text-xs sm:text-sm font-semibold text-[var(--text-strong)] active:scale-95 transition-transform"
        >
          <Edit3 className="w-4 h-4" /> 修改或補填其他輪次
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-5 pb-32 animate-stage-enter">
      <div className="glass-card p-5 space-y-2">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--tone-amber-badge-bg)] border border-[var(--tone-amber-border)] text-[var(--tone-amber-badge-text)] text-xs font-bold">
          <Lock className="w-3.5 h-3.5" />
          彼此完全保密・不劇透
        </div>
        <h2 className="gv-heading text-xl sm:text-2xl font-bold text-[var(--text-strong)]">
          秘密登記你準備的禮物
        </h2>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
          選好自己是誰並填入禮物名稱，開票時系統會自動歸戶算總分；可一次填完所有輪次，或只填目前輪次稍後再補填。
        </p>
      </div>

      {/* Step 1: Who am I? */}
      <section className="glass-card p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="gv-heading text-base font-bold text-[var(--text-strong)] flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[var(--tone-sage-text)]" />
            1. 請選擇「我是誰」
          </h3>
          {participants.length > 0 && (
            <button
              type="button"
              onClick={() => setUseCustomName((v) => !v)}
              className="text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-strong)] underline underline-offset-2"
            >
              {useCustomName ? '從名單選擇' : '名單沒有我？手打'}
            </button>
          )}
        </div>

        {!useCustomName && participants.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {participants.map((person) => {
              const selected = ownerName.trim() === person;
              const src = resolveAvatarUrl(person, settings.participantAvatars);
              return (
                <button
                  key={person}
                  type="button"
                  data-selected={selected ? 'true' : undefined}
                  onClick={() => {
                    onTapOption?.();
                    setOwnerName(person);
                    setError(null);
                  }}
                  className={`gv-option-card px-3 py-2.5 flex items-center gap-2.5 text-left min-w-0 ${
                    selected
                      ? 'bg-[var(--tone-sage-surface)] border-[var(--tone-sage-border-strong)] text-[var(--text-strong)]'
                      : 'bg-[var(--bg-option)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-option-hover)]'
                  }`}
                >
                  <ParticipantAvatar name={person} src={src} size="xs" />
                  <span className="text-sm font-semibold truncate">
                    {person}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <input
            type="text"
            value={ownerName}
            onChange={(e) => {
              setOwnerName(e.target.value);
              setError(null);
            }}
            placeholder="輸入你的名字或暱稱（例如：阿平）"
            className="w-full px-4 py-3 rounded-xl bg-[var(--bg-well)] border-[length:var(--border-width)] border-[var(--border-subtle)] focus:border-[var(--accent-sage)] focus:outline-none text-sm font-medium text-[var(--text-strong)]"
          />
        )}
      </section>

      {/* Step 2: Gifts per Round */}
      <section className="glass-card p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="gv-heading text-base font-bold text-[var(--text-strong)] flex items-center gap-2">
            <Gift className="w-4 h-4 text-[var(--tone-amber-text)]" />
            2. 填寫各輪禮物名稱
          </h3>
          <span className="text-xs font-mono tabular-nums text-[var(--text-secondary)]">
            已填 {filledCount} / {settings.rounds.length} 輪
          </span>
        </div>

        <div className="space-y-3">
          {settings.rounds.map((round, idx) => (
            <label key={round.id} className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  R{idx + 1} · {round.title}
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  選填
                </span>
              </div>
              <input
                type="text"
                value={gifts[round.id] ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setGifts((prev) => ({ ...prev, [round.id]: val }));
                  setError(null);
                }}
                placeholder={`輸入你在「${round.title}」準備的禮物名稱`}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-well)] border-[length:var(--border-width)] border-[var(--border-subtle)] focus:border-[var(--accent-sage)] focus:outline-none text-sm text-[var(--text-strong)]"
              />
            </label>
          ))}
        </div>
      </section>

      {error && (
        <div className="p-3.5 rounded-xl bg-[var(--tone-coral-badge-bg)] border-[length:var(--border-width)] border-[var(--tone-coral-border-strong)] text-sm font-medium text-[var(--tone-coral-badge-text)]">
          {error}
        </div>
      )}

      {/* Sticky Bottom Submit Bar */}
      <div className="fixed bottom-0 inset-x-0 glass-bar-bottom px-4 pt-3.5 pb-safe z-20">
        <div className="max-w-lg mx-auto">
          <button
            type="submit"
            disabled={!canSubmit}
            className="gv-btn-primary w-full py-3.5 font-bold text-[15px] flex items-center justify-center gap-2 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                秘密送出中…
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                {existingSubmission ? '更新我的秘密禮物清單' : '秘密送出禮物登記'}
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}
