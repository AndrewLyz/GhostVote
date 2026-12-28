import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  ExternalLink,
  Loader2,
  LogOut,
  QrCode,
  Settings,
  Sliders,
} from 'lucide-react';
import {
  isAdminAuthUser,
  isFirebaseConfigured,
  signOutCurrentUser,
  subscribeAuthState,
} from '../services/firebase';
import {
  resetAllVotes,
  saveEventSettings,
  seedSimulatedVotes,
  subscribeAllAggregates,
  subscribeAllBallots,
  subscribeEventSettings,
  updateEventControl,
} from '../services/voteRepository';
import { createDefaultEventSettings } from '../domain/defaults';
import { getAppRouteUrl } from '../utils/url';
import type { Ballot, EventSettings, RoundAggregate } from '../domain/types';
import { FirebaseSetupNotice } from '../components/FirebaseSetupNotice';
import { GlassModal } from '../components/GlassModal';
import { AdminAuthGate } from '../components/admin/AdminAuthGate';
import { RoundEditorSection } from '../components/admin/RoundEditorSection';
import { QrCodeSection } from '../components/admin/QrCodeSection';
import { ControlPanelSection } from '../components/admin/ControlPanelSection';
import { AnalyticsSection } from '../components/admin/AnalyticsSection';
import { ResetSection } from '../components/admin/ResetSection';

type AdminTab = 'control' | 'editor' | 'qr' | 'analytics';

export function AdminPage() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [settings, setSettings] = useState<EventSettings | null | undefined>(
    undefined
  );
  const [aggregates, setAggregates] = useState<Record<string, RoundAggregate>>(
    {}
  );
  const [ballots, setBallots] = useState<Ballot[]>([]);
  const [activeTab, setActiveTab] = useState<AdminTab>('control');
  const [editorDirty, setEditorDirty] = useState(false);
  const [pendingTab, setPendingTab] = useState<AdminTab | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);

  const handleSelectTab = (nextTab: AdminTab) => {
    if (nextTab === activeTab) return;
    if (activeTab === 'editor' && editorDirty) {
      setPendingTab(nextTab);
      return;
    }
    setActiveTab(nextTab);
  };

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    return subscribeAuthState((nextUser) => setUser(nextUser));
  }, []);

  const isAdmin = isAdminAuthUser(user ?? null);

  useEffect(() => {
    if (!isFirebaseConfigured || !isAdmin) return;
    setDataError(null);

    const unsubSettings = subscribeEventSettings(
      (data) => setSettings(data),
      (err) => setDataError(err.message)
    );
    const unsubAggs = subscribeAllAggregates(
      (data) => setAggregates(data),
      (err) => setDataError(err.message)
    );
    const unsubBallots = subscribeAllBallots(
      (data) => setBallots(data),
      (err) => setDataError(err.message)
    );

    return () => {
      unsubSettings();
      unsubAggs();
      unsubBallots();
    };
  }, [isAdmin]);

  if (!isFirebaseConfigured) {
    return <FirebaseSetupNotice />;
  }

  if (user === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center gap-3 text-[#A5A29A]">
        <Loader2 className="w-6 h-6 animate-spin text-[#74A07D]" />
        <span className="text-sm">正在檢查登入狀態…</span>
      </div>
    );
  }

  const effectiveSettings = settings ?? createDefaultEventSettings();
  const isUninitialized = settings === null;

  return (
    <AdminAuthGate isFirebaseAdmin={isAdmin}>
      <div className="min-h-screen bg-[#131312] text-[#EEEDE8] flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 glass-bar border-b px-4 sm:px-6 pb-4 pt-safe">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-[0.25em] text-[#74716A]">
                  GhostVote Host Console
                </p>
                <h1 className="text-lg font-medium truncate">
                  {effectiveSettings.eventTitle}
                </h1>
              </div>
              <span
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border shrink-0 ${
                  effectiveSettings.phase === 'voting'
                    ? 'bg-[#74A07D]/15 border-[#74A07D]/40 text-[#92BD9A]'
                    : effectiveSettings.phase === 'closed'
                      ? 'bg-[#D4A459]/15 border-[#D4A459]/40 text-[#E3B873]'
                      : 'bg-[#D67A6A]/15 border-[#D67A6A]/40 text-[#E59789]'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current" />
                {effectiveSettings.phase === 'voting'
                  ? `投票中 · 第 ${effectiveSettings.currentRoundIndex + 1} 輪`
                  : effectiveSettings.phase === 'closed'
                    ? '已截止'
                    : '開票中'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <a
                href={getAppRouteUrl('/')}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 rounded-xl glass-pill hover:bg-white/[0.08] text-xs text-[#A5A29A] hover:text-[#EEEDE8] flex items-center gap-1.5 transition-colors"
              >
                投票頁 <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href={getAppRouteUrl('/results')}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2 rounded-xl glass-pill hover:bg-white/[0.08] text-xs text-[#A5A29A] hover:text-[#EEEDE8] flex items-center gap-1.5 transition-colors"
              >
                投影看板 <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={() => signOutCurrentUser()}
                className="px-3 py-2 rounded-xl glass-pill hover:bg-white/[0.08] text-xs text-[#A5A29A] hover:text-[#EEEDE8] flex items-center gap-1.5 transition-colors"
                title={user?.email ?? '登出'}
              >
                <LogOut className="w-3.5 h-3.5" /> 登出
              </button>
            </div>
          </div>
        </header>

        {/* Navigation Tabs */}
        <nav className="border-b border-white/[0.07] px-4 sm:px-6 bg-[#181816]/80">
          <div className="max-w-5xl mx-auto flex gap-1 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'control', label: '現場控場', icon: Sliders },
                { id: 'editor', label: '活動設定', icon: Settings },
                { id: 'qr', label: 'QR Code', icon: QrCode },
                { id: 'analytics', label: '開票分析', icon: BarChart3 },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectTab(id)}
                className={`px-4 py-3.5 text-xs sm:text-sm font-medium flex items-center gap-2 border-b-2 whitespace-nowrap transition-colors ${
                  activeTab === id
                    ? 'border-[#74A07D] text-[#F6F5F0]'
                    : 'border-transparent text-[#A5A29A] hover:text-[#EEEDE8]'
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
                {id === 'editor' && editorDirty && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[#D4A459]"
                    title="尚有未儲存變更"
                  />
                )}
              </button>
            ))}
          </div>
        </nav>

        {/* Main Content */}
        <main className="flex-1 px-4 sm:px-6 py-6 max-w-5xl w-full mx-auto space-y-6">
          {dataError && (
            <div className="p-4 rounded-xl bg-[#D67A6A]/15 border border-[#D67A6A]/40 text-xs text-[#E59789]">
              讀取 Firestore 資料時發生錯誤：{dataError}（請確認 firestore.rules 已發布）
            </div>
          )}

          {settings === undefined ? (
            <div className="py-20 flex items-center justify-center gap-3 text-[#A5A29A]">
              <Loader2 className="w-5 h-5 animate-spin text-[#74A07D]" />
              <span className="text-sm">正在同步活動資料…</span>
            </div>
          ) : (
            <>
              {isUninitialized && (
                <div className="p-4 rounded-xl bg-[#D4A459]/15 border border-[#D4A459]/40 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-[#E3B873]">
                      尚未在 Firestore 初始化活動設定
                    </p>
                    <p className="text-xs text-[#A5A29A]">
                      已為您預載一組 2 輪範例活動，您可以直接套用，或到「活動設定」調整後儲存。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => saveEventSettings(effectiveSettings)}
                    className="px-4 py-2 rounded-xl bg-[#D4A459] hover:bg-[#DFB26B] text-[#131312] text-xs font-semibold transition-colors"
                  >
                    一鍵套用範例活動
                  </button>
                </div>
              )}

              {activeTab === 'control' && (
                <div className="space-y-6">
                  <ControlPanelSection
                    settings={effectiveSettings}
                    aggregates={aggregates}
                    onUpdateControl={updateEventControl}
                  />
                  <ResetSection
                    totalBallots={ballots.length}
                    onReset={resetAllVotes}
                    onSeedVotes={(count) =>
                      seedSimulatedVotes(effectiveSettings, count)
                    }
                  />
                </div>
              )}

              {activeTab === 'editor' && (
                <RoundEditorSection
                  settings={effectiveSettings}
                  aggregates={aggregates}
                  onSave={saveEventSettings}
                  onDirtyChange={setEditorDirty}
                />
              )}

              {activeTab === 'qr' && (
                <QrCodeSection eventTitle={effectiveSettings.eventTitle} />
              )}

              {activeTab === 'analytics' && (
                <AnalyticsSection
                  settings={effectiveSettings}
                  ballots={ballots}
                  aggregates={aggregates}
                />
              )}
            </>
          )}
        </main>

        <footer className="px-4 sm:px-6 py-4 text-center text-[11px] font-mono text-[#74716A] border-t border-white/[0.05]">
          GhostVote · {__APP_VERSION__}
        </footer>

        <GlassModal
          open={pendingTab !== null}
          onClose={() => setPendingTab(null)}
          borderClass="border-[#D4A459]/45"
        >
          <div className="space-y-4">
            <h3 className="text-lg font-medium text-[#E3B873]">
              尚有未儲存的活動設定
            </h3>
            <p className="text-xs text-[#A5A29A] leading-relaxed">
              切換分頁會遺失剛才尚未儲存的修改。建議先按取消並點擊底部「儲存設定並同步至全場」。
            </p>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setPendingTab(null)}
                className="py-3 rounded-xl glass-pill hover:bg-white/[0.08] text-sm font-medium"
              >
                留下來儲存
              </button>
              <button
                type="button"
                onClick={() => {
                  if (pendingTab) {
                    setEditorDirty(false);
                    setActiveTab(pendingTab);
                  }
                  setPendingTab(null);
                }}
                className="py-3 rounded-xl bg-[#D4A459] hover:bg-[#DFB26B] text-[#131312] text-sm font-semibold"
              >
                放棄修改並切換
              </button>
            </div>
          </div>
        </GlassModal>
      </div>
    </AdminAuthGate>
  );
}
