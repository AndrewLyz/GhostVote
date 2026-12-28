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
  subscribeAllAggregates,
  subscribeAllBallots,
  subscribeEventSettings,
  updateEventControl,
} from '../services/voteRepository';
import { createDefaultEventSettings } from '../domain/defaults';
import type { Ballot, EventSettings, RoundAggregate } from '../domain/types';
import { FirebaseSetupNotice } from '../components/FirebaseSetupNotice';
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
  const [dataError, setDataError] = useState<string | null>(null);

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
      <div className="min-h-screen flex items-center justify-center gap-3 text-[#A3A098]">
        <Loader2 className="w-6 h-6 animate-spin text-[#6F9475]" />
        <span className="text-sm">正在檢查登入狀態…</span>
      </div>
    );
  }

  const effectiveSettings = settings ?? createDefaultEventSettings();
  const isUninitialized = settings === null;

  return (
    <AdminAuthGate isFirebaseAdmin={isAdmin}>
      <div className="min-h-screen bg-[#141413] text-[#EBE9E4] flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 bg-[#141413]/95 backdrop-blur border-b border-[#262623] px-4 sm:px-6 py-4">
          <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-[0.25em] text-[#726F68]">
                GhostVote Host Console
              </p>
              <h1 className="text-lg font-medium">
                {effectiveSettings.eventTitle}
              </h1>
            </div>

            <div className="flex items-center gap-2">
              <a
                href="#/"
                target="_blank"
                rel="noreferrer"
                className="px-3 py-2 rounded-lg bg-[#1E1E1C] hover:bg-[#262623] border border-[#31312D] text-xs text-[#A3A098] hover:text-[#EBE9E4] flex items-center gap-1.5"
              >
                投票頁 <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <a
                href="#/results"
                target="_blank"
                rel="noreferrer"
                className="px-3 py-2 rounded-lg bg-[#1E1E1C] hover:bg-[#262623] border border-[#31312D] text-xs text-[#A3A098] hover:text-[#EBE9E4] flex items-center gap-1.5"
              >
                投影看板 <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={() => signOutCurrentUser()}
                className="px-3 py-2 rounded-lg bg-[#1E1E1C] hover:bg-[#262623] border border-[#31312D] text-xs text-[#A3A098] hover:text-[#EBE9E4] flex items-center gap-1.5"
                title={user?.email ?? '登出'}
              >
                <LogOut className="w-3.5 h-3.5" /> 登出
              </button>
            </div>
          </div>
        </header>

        {/* Navigation Tabs */}
        <nav className="border-b border-[#262623] px-4 sm:px-6 bg-[#181816]">
          <div className="max-w-5xl mx-auto flex gap-1 overflow-x-auto">
            {(
              [
                { id: 'control', label: '控場面板', icon: Sliders },
                { id: 'editor', label: '題目與輪次設定', icon: Settings },
                { id: 'qr', label: 'QR Code', icon: QrCode },
                { id: 'analytics', label: '票軌與交叉分析', icon: BarChart3 },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`px-4 py-3.5 text-xs sm:text-sm font-medium flex items-center gap-2 border-b-2 whitespace-nowrap transition-colors ${
                  activeTab === id
                    ? 'border-[#6F9475] text-[#EBE9E4]'
                    : 'border-transparent text-[#A3A098] hover:text-[#EBE9E4]'
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            ))}
          </div>
        </nav>

        {/* Main Content */}
        <main className="flex-1 px-4 sm:px-6 py-6 max-w-5xl w-full mx-auto space-y-6">
          {dataError && (
            <div className="p-4 rounded-xl bg-[#C96B5B]/15 border border-[#C96B5B]/40 text-xs text-[#E59284]">
              讀取 Firestore 資料時發生錯誤：{dataError}（請確認 firestore.rules 已發布）
            </div>
          )}

          {settings === undefined ? (
            <div className="py-20 flex items-center justify-center gap-3 text-[#A3A098]">
              <Loader2 className="w-5 h-5 animate-spin text-[#6F9475]" />
              <span className="text-sm">正在同步活動資料…</span>
            </div>
          ) : (
            <>
              {isUninitialized && (
                <div className="p-4 rounded-xl bg-[#C99A52]/15 border border-[#C99A52]/40 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-[#E0B36B]">
                      尚未在 Firestore 初始化活動設定
                    </p>
                    <p className="text-xs text-[#A3A098]">
                      已為您預載一組 2 輪範例活動，您可以直接套用，或到「題目與輪次設定」調整後儲存。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => saveEventSettings(effectiveSettings)}
                    className="px-4 py-2 rounded-xl bg-[#C99A52] hover:bg-[#D6A962] text-[#141413] text-xs font-semibold transition-colors"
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
                  />
                </div>
              )}

              {activeTab === 'editor' && (
                <RoundEditorSection
                  settings={effectiveSettings}
                  aggregates={aggregates}
                  onSave={saveEventSettings}
                />
              )}

              {activeTab === 'qr' && (
                <QrCodeSection eventTitle={effectiveSettings.eventTitle} />
              )}

              {activeTab === 'analytics' && (
                <AnalyticsSection
                  settings={effectiveSettings}
                  ballots={ballots}
                />
              )}
            </>
          )}
        </main>
      </div>
    </AdminAuthGate>
  );
}
