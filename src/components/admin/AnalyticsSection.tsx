import { useEffect, useMemo, useState } from 'react';
import { BarChart3, Download, Filter, Search, Table2, Users } from 'lucide-react';
import {
  buildBallotTableRows,
  buildCrossAnalysis,
  exportBallotsToCsv,
} from '../../domain/analytics';
import { rankOptions } from '../../domain/reveal';
import { ResultBarList } from '../ResultBarList';
import type { Ballot, EventSettings, RoundAggregate } from '../../domain/types';

interface AnalyticsSectionProps {
  settings: EventSettings;
  ballots: Ballot[];
  aggregates?: Record<string, RoundAggregate>;
}

export function AnalyticsSection({
  settings,
  ballots,
  aggregates = {},
}: AnalyticsSectionProps) {
  const firstRound = settings.rounds[0];
  const [filterRoundId, setFilterRoundId] = useState(firstRound?.id ?? '');
  const [filterCategoryId, setFilterCategoryId] = useState(
    firstRound?.categories[0]?.id ?? ''
  );
  const [filterOptionId, setFilterOptionId] = useState(
    firstRound?.options[0]?.id ?? ''
  );
  const [summaryRoundId, setSummaryRoundId] = useState(firstRound?.id ?? '');
  const [searchCode, setSearchCode] = useState('');

  // Keep filter selections valid if rounds change
  useEffect(() => {
    const round =
      settings.rounds.find((r) => r.id === filterRoundId) ?? settings.rounds[0];
    if (!round) return;
    if (round.id !== filterRoundId) {
      setFilterRoundId(round.id);
    }
    if (!round.categories.some((c) => c.id === filterCategoryId)) {
      setFilterCategoryId(round.categories[0]?.id ?? '');
    }
    if (!round.options.some((o) => o.id === filterOptionId)) {
      setFilterOptionId(round.options[0]?.id ?? '');
    }
  }, [settings.rounds, filterRoundId, filterCategoryId, filterOptionId]);

  const selectedRound = settings.rounds.find((r) => r.id === filterRoundId);
  const selectedCategory = selectedRound?.categories.find(
    (c) => c.id === filterCategoryId
  );
  const selectedOption = selectedRound?.options.find(
    (o) => o.id === filterOptionId
  );
  const summaryRound =
    settings.rounds.find((r) => r.id === summaryRoundId) ?? settings.rounds[0];

  const { columns, rows } = useMemo(
    () => buildBallotTableRows(settings, ballots),
    [settings, ballots]
  );

  const filteredRows = useMemo(() => {
    const q = searchCode.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => r.anonymousCode.toLowerCase().includes(q));
  }, [rows, searchCode]);

  const crossAnalysis = useMemo(() => {
    if (!filterRoundId || !filterCategoryId || !filterOptionId) return null;
    return buildCrossAnalysis(settings, ballots, {
      roundId: filterRoundId,
      categoryId: filterCategoryId,
      optionId: filterOptionId,
    });
  }, [settings, ballots, filterRoundId, filterCategoryId, filterOptionId]);

  const handleExportCsv = () => {
    const csv = exportBallotsToCsv(settings, ballots);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeTitle = settings.eventTitle.replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
    link.download = `${safeTitle || 'ghostvote'}_ballots.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="space-y-6 animate-stage-enter">
      {/* Per-Round Participation Summary Strip */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-[#74716A] mr-1">各輪參與人數：</span>
        {settings.rounds.map((r, idx) => (
          <span
            key={r.id}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass-pill text-xs tabular-nums"
          >
            <span className="font-mono text-[#74716A]">R{idx + 1}</span>
            <span className="text-[#EEEDE8] max-w-[140px] truncate">
              {r.title}
            </span>
            <strong className="font-mono text-[#92BD9A]">
              {aggregates[r.id]?.voterCount ?? 0} 人
            </strong>
          </span>
        ))}
      </div>

      {/* Per-Round Results Summary */}
      {summaryRound && (
        <div className="glass-card rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="text-base font-medium flex items-center gap-2 text-[#F6F5F0]">
                <BarChart3 className="w-4 h-4 text-[#92BD9A]" />
                各輪得票總覽（單輪明細）
              </h2>
              <p className="text-xs text-[#A5A29A]">
                點擊下方輪次切換，直接查看每一輪各自的子題完整排名與得票數
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {settings.rounds.map((r, idx) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSummaryRoundId(r.id)}
                  className={`px-3 py-1.5 rounded-full text-xs border transition-colors tabular-nums ${
                    summaryRound.id === r.id
                      ? 'bg-[#74A07D]/20 border-[#74A07D]/60 text-[#92BD9A] font-medium'
                      : 'glass-pill text-[#A5A29A] hover:text-[#EEEDE8]'
                  }`}
                >
                  R{idx + 1} · {r.title}（{aggregates[r.id]?.voterCount ?? 0} 人）
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {summaryRound.categories.map((cat) => (
              <div key={cat.id} className="space-y-2.5">
                <h3 className="text-sm font-medium text-[#EEEDE8]">
                  {cat.label}
                </h3>
                <ResultBarList
                  items={rankOptions(
                    summaryRound,
                    cat.id,
                    aggregates[summaryRound.id]
                  )}
                  size="compact"
                  categoryLabel={cat.label}
                  categoryTone={cat.tone}
                  animationKey={`admin-summary-${summaryRound.id}-${cat.id}`}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Cross-Analysis Filter */}
      <div className="glass-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-medium flex items-center gap-2 text-[#F6F5F0]">
              <Filter className="w-4 h-4 text-[#92BD9A]" />
              交叉分析（誰投給 A，同時也投給誰？）
            </h2>
            <p className="text-xs text-[#A5A29A]">
              篩選「在某子題投給特定候選項的那群人」，看看他們在其他子題或其他輪次都把票投給了誰。
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1.5 text-xs text-[#A5A29A]">
            <span>輪次</span>
            <select
              value={filterRoundId}
              onChange={(e) => {
                const nextRound = settings.rounds.find(
                  (r) => r.id === e.target.value
                );
                setFilterRoundId(e.target.value);
                setFilterCategoryId(nextRound?.categories[0]?.id ?? '');
                setFilterOptionId(nextRound?.options[0]?.id ?? '');
              }}
              className="w-full px-3 py-2.5 rounded-xl bg-black/35 border border-white/[0.08] text-sm text-[#EEEDE8] focus:border-[#74A07D] focus:outline-none"
            >
              {settings.rounds.map((r, i) => (
                <option key={r.id} value={r.id}>
                  R{i + 1}：{r.title}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 text-xs text-[#A5A29A]">
            <span>子題</span>
            <select
              value={filterCategoryId}
              onChange={(e) => setFilterCategoryId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-black/35 border border-white/[0.08] text-sm text-[#EEEDE8] focus:border-[#74A07D] focus:outline-none"
            >
              {selectedRound?.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 text-xs text-[#A5A29A]">
            <span>投給此候選項的人</span>
            <select
              value={filterOptionId}
              onChange={(e) => setFilterOptionId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl bg-black/35 border border-white/[0.08] text-sm text-[#EEEDE8] focus:border-[#74A07D] focus:outline-none"
            >
              {selectedRound?.options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {crossAnalysis && (
          <div className="space-y-4 pt-3 border-t border-white/[0.08]">
            <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.07] flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#92BD9A] shrink-0" />
                <span>
                  在「{selectedRound?.title} · {selectedCategory?.label}」投給「
                  <strong className="text-[#F6F5F0]">
                    {selectedOption?.name}
                  </strong>
                  」的{' '}
                  <strong className="font-mono tabular-nums text-[#92BD9A] mx-0.5">
                    {crossAnalysis.cohortVoterCount}
                  </strong>{' '}
                  位匿名參與者，在其他項目投給了：
                </span>
              </div>
              {crossAnalysis.cohortCodes.length > 0 && (
                <p className="text-xs font-mono text-[#74716A]">
                  {crossAnalysis.cohortCodes.slice(0, 12).join(', ')}
                  {crossAnalysis.cohortCodes.length > 12 ? ' …' : ''}
                </p>
              )}
            </div>

            {crossAnalysis.distributions.length === 0 ? (
              <p className="text-xs text-[#74716A]">
                目前活動僅有 1 個子題，新增更多子題或輪次即可檢視交叉分佈。
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {crossAnalysis.distributions.map((dist) => (
                  <div
                    key={`${dist.roundId}-${dist.categoryId}`}
                    className="bg-white/[0.025] border border-white/[0.07] rounded-xl p-4 space-y-3"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        <p className="text-[11px] text-[#74716A]">
                          {dist.roundTitle}
                        </p>
                        <h4 className="text-sm font-medium text-[#F6F5F0]">
                          {dist.categoryLabel}
                        </h4>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-[#A5A29A]">
                        共 {dist.totalVotes} 票
                      </span>
                    </div>

                    <div className="space-y-2">
                      {dist.items.map((item) => (
                        <div key={item.optionId} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="truncate text-[#EEEDE8]">
                              {item.name}
                            </span>
                            <span className="font-mono tabular-nums text-[#A5A29A] shrink-0 ml-2">
                              {item.votes} 票 ({item.percentage.toFixed(1)}%)
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-black/35 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#74A07D]"
                              style={{ width: `${item.percentage}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Full Anonymous Tracking Table + CSV Export */}
      <div className="glass-card rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="text-base font-medium flex items-center gap-2">
              <Table2 className="w-4 h-4 text-[#92BD9A]" />
              匿名票軌總表（共 {rows.length} 位參與者）
            </h2>
            <p className="text-xs text-[#A5A29A]">
              每一列代表一位不重複匿名代號在各輪次、各子題的完整選擇紀錄
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {rows.length > 0 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#74716A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchCode}
                  onChange={(e) => setSearchCode(e.target.value)}
                  placeholder="搜尋代號（如 A3F9）"
                  className="pl-8 pr-3 py-2 rounded-xl bg-black/35 border border-white/[0.08] focus:border-[#74A07D] focus:outline-none text-xs text-[#EEEDE8] w-44 font-mono"
                />
              </div>
            )}
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={handleExportCsv}
              className="px-4 py-2.5 rounded-xl bg-[#74A07D] hover:bg-[#84B08D] text-[#131312] font-semibold text-xs flex items-center gap-1.5 transition-colors disabled:bg-white/[0.06] disabled:text-[#74716A]"
            >
              <Download className="w-4 h-4" /> 匯出 CSV
            </button>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#74716A] border border-dashed border-white/[0.08] rounded-xl">
            目前尚無任何投票紀錄
          </div>
        ) : (
          <div className="overflow-auto max-h-[540px] border border-white/[0.08] rounded-xl">
            <table className="w-full text-left text-xs border-collapse min-w-max">
              <thead className="sticky top-0 z-10">
                <tr className="bg-[#1A1A18] border-b border-white/[0.09] text-[#A5A29A]">
                  <th className="py-3.5 px-4 font-medium whitespace-nowrap sticky left-0 z-20 bg-[#1A1A18] border-r border-white/[0.06]">
                    匿名代號
                  </th>
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      className="py-3.5 px-4 font-medium whitespace-nowrap"
                    >
                      {col.header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filteredRows.map((row) => (
                  <tr
                    key={row.uid}
                    className="odd:bg-white/[0.018] even:bg-transparent hover:bg-white/[0.045] transition-colors"
                  >
                    <td className="py-3 px-4 font-mono tabular-nums font-medium text-[#92BD9A] whitespace-nowrap sticky left-0 bg-[#1C1C1A] border-r border-white/[0.06]">
                      {row.anonymousCode}
                    </td>
                    {row.cells.map((cell, idx) => (
                      <td
                        key={columns[idx]?.key ?? idx}
                        className={`py-3 px-4 whitespace-nowrap ${
                          cell === '—' ? 'text-[#74716A]' : 'text-[#EEEDE8]'
                        }`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
