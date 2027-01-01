import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { User } from 'firebase/auth';
import {
  BarChart3,
  ExternalLink,
  FolderPlus,
  Import,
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
  createEvent,
  deleteEvent,
  deleteSubmission,
  fetchLegacySingleEvent,
  resetEventVotes,
  saveEventSettings,
  seedEventSimulatedVotes,
  setActiveEvent,
  subscribeAllAggregates,
  subscribeAllBallots,
  subscribeAllSubmissions,
  subscribeEventsList,
  updateEventControl,
} from '../services/voteRepository';
import {
  extractEventIdFromLocation,
  generateEventId,
  resolveFallbackEventId,
} from '../domain/events';
import { mergeSubmissionsIntoRounds } from '../domain/submissions';
import { getAppRouteUrl } from '../utils/url';
import type {
  Ballot,
  EventRecord,
  EventSettings,
  ParticipantSubmission,
  RoundAggregate,
} from '../domain/types';
import { FirebaseSetupNotice } from '../components/FirebaseSetupNotice';
import { GlassModal } from '../components/GlassModal';
import { AdminAuthGate } from '../components/admin/AdminAuthGate';
import { EventSwitcherBar } from '../components/admin/EventSwitcherBar';
import { CreateEventModal } from '../components/admin/CreateEventModal';
import { RoundEditorSection } from '../components/admin/RoundEditorSection';
import { QrCodeSection } from '../components/admin/QrCodeSection';
import { ControlPanelSection } from '../components/admin/ControlPanelSection';
import { AnalyticsSection } from '../components/admin/AnalyticsSection';
import { ResetSection } from '../components/admin/ResetSection';

type AdminTab = 'control' | 'editor' | 'qr' | 'analytics';

type PendingSwitch =
  | { kind: 'tab'; tab: AdminTab }
  | { kind: 'event'; eventId: string };

export function AdminPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [events, setEvents] = useState<EventRecord[] | undefined>(undefined);
  const [legacySettings, setLegacySettings] = useState<EventSettings | null>(
    null
  );
  const [migratingLegacy, setMigratingLegacy] = useState(false);

  const [aggregates, setAggregates] = useState<Record<string, RoundAggregate>>(
    {}
  );
  const [ballots, setBallots] = useState<Ballot[]>([]);
  const [submissions, setSubmissions] = useState<ParticipantSubmission[]>([]);
  const [activeTab, setActiveTab] = useState<AdminTab>('control');
  const [editorDirty, setEditorDirty] = useState(false);
  const [pendingSwitch, setPendingSwitch] = useState<PendingSwitch | null>(
    null
  );
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  useEffect(() => {
    if (!isFirebaseConfigured) return;
    return subscribeAuthState((nextUser) => setUser(nextUser));
  }, []);

  const isAdmin = isAdminAuthUser(user ?? null);

  useEffect(() => {
    if (!isFirebaseConfigured || !isAdmin) return;
    setDataError(null);
    return subscribeEventsList(
      (list) => setEvents(list),
      (err) => setDataError(err.message)
    );
  }, [isAdmin]);

  // Check for legacy single-event config when events collection is empty
  useEffect(() => {
    if (!isAdmin || !events || events.length > 0) {
      setLegacySettings(null);
      return;
    }
    let cancelled = false;
    fetchLegacySingleEvent().then((legacy) => {
      if (!cancelled) setLegacySettings(legacy);
    });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, events]);

  const urlEventId = useMemo(
    () => extractEventIdFromLocation(searchParams, window.location.search),
    [searchParams]
  );

  const selectedEvent = useMemo(() => {
    if (!events || events.length === 0) return null;
    if (urlEventId) {
      const matched = events.find((e) => e.id === urlEventId);
      if (matched) return matched;
    }
    const fallbackId = resolveFallbackEventId(events);
    return events.find((e) => e.id === fallbackId) ?? events[0];
  }, [events, urlEventId]);

  const selectedEventId = selectedEvent?.id ?? null;

  useEffect(() => {
    if (!isFirebaseConfigured || !isAdmin || !selectedEventId) {
      setAggregates({});
      setBallots([]);
      setSubmissions([]);
      return;
    }
    setDataError(null);

    const unsubAggs = subscribeAllAggregates(
      selectedEventId,
      (data) => setAggregates(data),
      (err) => setDataError(err.message)
    );
    const unsubBallots = subscribeAllBallots(
      selectedEventId,
      (data) => setBallots(data),
      (err) => setDataError(err.message)
    );
    const unsubSubs = subscribeAllSubmissions(
      selectedEventId,
      (data) => setSubmissions(data),
      () => {
        // Non-fatal if rules not yet updated
      }
    );

    return () => {
      unsubAggs();
      unsubBallots();
      unsubSubs();
    };
  }, [isAdmin, selectedEventId]);

  const commitSelectEvent = (eventId: string) => {
    setSearchParams({ event: eventId }, { replace: true });
  };

  const handleSelectTab = (nextTab: AdminTab) => {
    if (nextTab === activeTab) return;
    if (activeTab === 'editor' && editorDirty) {
      setPendingSwitch({ kind: 'tab', tab: nextTab });
      return;
    }
    setActiveTab(nextTab);
  };

  const handleSelectEvent = (eventId: string) => {
    if (eventId === selectedEventId) return;
    if (activeTab === 'editor' && editorDirty) {
      setPendingSwitch({ kind: 'event', eventId });
      return;
    }
    commitSelectEvent(eventId);
  };

  const handleMigrateLegacy = async () => {
    if (!legacySettings || migratingLegacy) return;
    setMigratingLegacy(true);
    try {
      const newId = await createEvent(generateEventId(), legacySettings, true);
      commitSelectEvent(newId);
    } catch (err) {
      setDataError(
        err instanceof Error ? err.message : '匯入舊活動失敗，請重試。'
      );
    } finally {
      setMigratingLegacy(false);
    }
  };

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
                  {selectedEvent?.eventTitle ?? '多活動管理後台'}
                </h1>
              </div>
              {selectedEvent && (
                <span
                  className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border shrink-0 ${
                    selectedEvent.phase === 'collecting'
                      ? 'bg-[#D4A459]/15 border-[#D4A459]/40 text-[#E3B873]'
                      : selectedEvent.phase === 'voting'
                        ? 'bg-[#74A07D]/15 border-[#74A07D]/40 text-[#92BD9A]'
                        : selectedEvent.phase === 'closed'
                          ? 'bg-[#D4A459]/15 border-[#D4A459]/40 text-[#E3B873]'
                          : 'bg-[#D67A6A]/15 border-[#D67A6A]/40 text-[#E59789]'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-current" />
                  {selectedEvent.phase === 'collecting'
                    ? '秘密登記中'
                    : selectedEvent.phase === 'voting'
                      ? `投票中 · 第 ${selectedEvent.currentRoundIndex + 1} 輪`
                      : selectedEvent.phase === 'closed'
                        ? '已截止'
                        : '開票中'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {selectedEventId && (
                <>
                  <a
                    href={getAppRouteUrl('/', selectedEventId)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 rounded-xl glass-pill hover:bg-white/[0.08] text-xs text-[#A5A29A] hover:text-[#EEEDE8] flex items-center gap-1.5 transition-colors"
                  >
                    投票頁 <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <a
                    href={getAppRouteUrl('/results', selectedEventId)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 rounded-xl glass-pill hover:bg-white/[0.08] text-xs text-[#A5A29A] hover:text-[#EEEDE8] flex items-center gap-1.5 transition-colors"
                  >
                    投影看板 <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </>
              )}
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

        {/* Multi-Event Switcher Bar */}
        {events && events.length > 0 && (
          <EventSwitcherBar
            events={events}
            selectedEvent={selectedEvent}
            onSelectEvent={handleSelectEvent}
            onOpenCreate={() => setCreateModalOpen(true)}
            onSetActive={setActiveEvent}
          />
        )}

        {/* Navigation Tabs */}
        {selectedEvent && (
          <nav className="border-b border-white/[0.07] px-2 sm:px-6 bg-[#181816]/80">
            <div className="max-w-5xl mx-auto grid grid-cols-4 sm:flex sm:gap-1">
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
                  className={`px-1.5 sm:px-4 py-3 sm:py-3.5 text-[11px] sm:text-sm font-medium flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 border-b-2 whitespace-nowrap transition-colors ${
                    activeTab === id
                      ? 'border-[#74A07D] text-[#F6F5F0]'
                      : 'border-transparent text-[#A5A29A] hover:text-[#EEEDE8]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="inline-flex items-center gap-1">
                    {label}
                    {id === 'editor' && editorDirty && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-[#D4A459]"
                        title="尚有未儲存變更"
                      />
                    )}
                  </span>
                </button>
              ))}
            </div>
          </nav>
        )}

        {/* Main Content */}
        <main className="flex-1 px-4 sm:px-6 py-6 max-w-5xl w-full mx-auto space-y-6">
          {dataError && (
            <div className="p-4 rounded-xl bg-[#D67A6A]/15 border border-[#D67A6A]/40 text-xs text-[#E59789]">
              讀取 Firestore 資料時發生錯誤：{dataError}（請確認新版多活動 firestore.rules 已發布）
            </div>
          )}

          {events === undefined ? (
            <div className="py-20 flex items-center justify-center gap-3 text-[#A5A29A]">
              <Loader2 className="w-5 h-5 animate-spin text-[#74A07D]" />
              <span className="text-sm">正在同步活動清單…</span>
            </div>
          ) : events.length === 0 ? (
            <div className="max-w-lg mx-auto my-8 space-y-4">
              {legacySettings && (
                <div className="glass-card border-[#D4A459]/40 rounded-2xl p-6 space-y-4">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-[#E3B873]">
                      偵測到舊版單一活動資料
                    </p>
                    <h2 className="text-lg font-medium text-[#F6F5F0]">
                      匯入「{legacySettings.eventTitle}」至多活動架構
                    </h2>
                    <p className="text-xs text-[#A5A29A] leading-relaxed">
                      可直接將舊設定中的 {legacySettings.rounds.length}{' '}
                      個輪次、候選名單與子題完整匯入為第一個活動並設為預設。
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={migratingLegacy}
                    onClick={handleMigrateLegacy}
                    className="w-full py-3 rounded-xl bg-[#D4A459] hover:bg-[#DFB26B] text-[#131312] text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    {migratingLegacy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Import className="w-4 h-4" />
                    )}
                    一鍵匯入舊活動設定
                  </button>
                </div>
              )}

              <div className="glass-card rounded-2xl p-8 text-center space-y-4">
                <FolderPlus className="w-10 h-10 mx-auto text-[#74A07D]" />
                <div className="space-y-1">
                  <h2 className="text-lg font-medium text-[#F6F5F0]">
                    建立你的第一場投票活動
                  </h2>
                  <p className="text-xs text-[#A5A29A]">
                    建立後即可取得專屬投票網址與 QR Code，並可隨時建立多場活動自由切換。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(true)}
                  className="px-6 py-3 rounded-xl bg-[#74A07D] hover:bg-[#84B08D] text-[#131312] text-sm font-semibold transition-colors"
                >
                  ＋ 建立新活動
                </button>
              </div>
            </div>
          ) : (
            selectedEvent && (
              <>
                {activeTab === 'control' && (
                  <div className="space-y-6">
                    <ControlPanelSection
                      eventId={selectedEvent.id}
                      settings={selectedEvent}
                      aggregates={aggregates}
                      submissions={submissions}
                      onUpdateControl={(patch) =>
                        updateEventControl(selectedEvent.id, patch)
                      }
                      onImportSubmissions={async () => {
                        const lockedIds = new Set(
                          Object.entries(aggregates)
                            .filter(([, agg]) => agg.voterCount > 0)
                            .map(([roundId]) => roundId)
                        );
                        const merged = mergeSubmissionsIntoRounds(
                          selectedEvent.rounds,
                          selectedEvent.participants ?? [],
                          submissions,
                          { shuffle: true, lockedRoundIds: lockedIds }
                        );
                        await saveEventSettings(selectedEvent.id, {
                          eventTitle: selectedEvent.eventTitle,
                          theme: selectedEvent.theme,
                          phase: selectedEvent.phase,
                          currentRoundIndex: selectedEvent.currentRoundIndex,
                          revealMode: selectedEvent.revealMode,
                          revealScope: selectedEvent.revealScope,
                          revealStyle: selectedEvent.revealStyle,
                          ...(selectedEvent.revealChartMode
                            ? { revealChartMode: selectedEvent.revealChartMode }
                            : {}),
                          revealedStep: selectedEvent.revealedStep,
                          rounds: merged.rounds,
                          participants: merged.participants,
                          ...(selectedEvent.participantAvatars
                            ? {
                                participantAvatars:
                                  selectedEvent.participantAvatars,
                              }
                            : {}),
                          revealGroupByOwner: true,
                        });
                        return merged;
                      }}
                      onDeleteSubmission={(uid) =>
                        deleteSubmission(selectedEvent.id, uid)
                      }
                    />
                    <ResetSection
                      eventTitle={selectedEvent.eventTitle}
                      totalBallots={ballots.length}
                      onReset={() => resetEventVotes(selectedEvent.id)}
                      onSeedVotes={(count) =>
                        seedEventSimulatedVotes(
                          selectedEvent.id,
                          selectedEvent,
                          count
                        )
                      }
                      onDeleteEvent={async () => {
                        await deleteEvent(selectedEvent.id);
                        setSearchParams({}, { replace: true });
                      }}
                    />
                  </div>
                )}

                {activeTab === 'editor' && (
                  <RoundEditorSection
                    key={selectedEvent.id}
                    settings={selectedEvent}
                    aggregates={aggregates}
                    onSave={(next) => saveEventSettings(selectedEvent.id, next)}
                    onSelectTheme={(theme) =>
                      updateEventControl(selectedEvent.id, { theme })
                    }
                    onDirtyChange={setEditorDirty}
                  />
                )}

                {activeTab === 'qr' && (
                  <QrCodeSection
                    eventId={selectedEvent.id}
                    eventTitle={selectedEvent.eventTitle}
                  />
                )}

                {activeTab === 'analytics' && (
                  <AnalyticsSection
                    key={selectedEvent.id}
                    settings={selectedEvent}
                    ballots={ballots}
                    aggregates={aggregates}
                  />
                )}
              </>
            )
          )}
        </main>

        <footer className="px-4 sm:px-6 py-4 text-center text-[11px] font-mono text-[#74716A] border-t border-white/[0.05]">
          GhostVote · {__APP_VERSION__}
        </footer>

        <CreateEventModal
          open={createModalOpen}
          onClose={() => setCreateModalOpen(false)}
          existingEvents={events ?? []}
          onCreate={async (eventId, nextSettings, setAsActive) => {
            await createEvent(eventId, nextSettings, setAsActive);
            commitSelectEvent(eventId);
          }}
        />

        <GlassModal
          open={pendingSwitch !== null}
          onClose={() => setPendingSwitch(null)}
          borderClass="border-[#D4A459]/45"
        >
          <div className="space-y-4">
            <h3 className="text-lg font-medium text-[#E3B873]">
              尚有未儲存的活動設定
            </h3>
            <p className="text-xs text-[#A5A29A] leading-relaxed">
              切換頁面或切換活動會遺失剛才尚未儲存的修改。建議先按取消並點擊底部「儲存設定並同步至全場」。
            </p>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setPendingSwitch(null)}
                className="py-3 rounded-xl glass-pill hover:bg-white/[0.08] text-sm font-medium"
              >
                留下來儲存
              </button>
              <button
                type="button"
                onClick={() => {
                  if (pendingSwitch?.kind === 'tab') {
                    setEditorDirty(false);
                    setActiveTab(pendingSwitch.tab);
                  } else if (pendingSwitch?.kind === 'event') {
                    setEditorDirty(false);
                    commitSelectEvent(pendingSwitch.eventId);
                  }
                  setPendingSwitch(null);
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
