import type { Ballot, EventSettings, RoundConfig } from './types';

export interface BallotTableColumn {
  key: string;
  roundId: string;
  roundTitle: string;
  categoryId: string;
  categoryLabel: string;
  header: string;
}

export interface BallotTableRow {
  uid: string;
  anonymousCode: string;
  cells: string[];
  updatedAt: number | null;
}

export interface CrossAnalysisFilter {
  roundId: string;
  categoryId: string;
  optionId: string;
}

export interface CrossAnalysisOptionStat {
  optionId: string;
  name: string;
  votes: number;
  percentage: number;
}

export interface CrossAnalysisDistribution {
  roundId: string;
  roundTitle: string;
  categoryId: string;
  categoryLabel: string;
  totalVotes: number;
  items: CrossAnalysisOptionStat[];
}

export interface CrossAnalysisResult {
  cohortVoterCount: number;
  cohortCodes: string[];
  distributions: CrossAnalysisDistribution[];
}

function formatOptionWithOwner(
  option: { id: string; name: string; owner?: string } | undefined,
  fallbackId: string
): string {
  if (!option) return fallbackId;
  const owner = option.owner?.trim();
  return owner ? `${option.name} (${owner})` : option.name;
}

function formatChosenOptions(round: RoundConfig, chosenIds: string[]): string {
  const optionById = new Map(round.options.map((o) => [o.id, o]));
  const counts = new Map<string, number>();

  for (const id of chosenIds) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .map(([id, count]) => {
      const label = formatOptionWithOwner(optionById.get(id), id);
      return count > 1 ? `${label} ×${count}` : label;
    })
    .join('、');
}

export function buildBallotTableRows(
  settings: EventSettings,
  ballots: Ballot[]
): { columns: BallotTableColumn[]; rows: BallotTableRow[] } {
  const columns: BallotTableColumn[] = [];

  settings.rounds.forEach((round, rIdx) => {
    round.categories.forEach((category) => {
      columns.push({
        key: `${round.id}::${category.id}`,
        roundId: round.id,
        roundTitle: round.title,
        categoryId: category.id,
        categoryLabel: category.label,
        header: `R${rIdx + 1}-${category.label}`,
      });
    });
  });

  const sortedBallots = [...ballots].sort((a, b) =>
    a.anonymousCode.localeCompare(b.anonymousCode)
  );

  const roundMap = new Map(settings.rounds.map((r) => [r.id, r]));

  const rows: BallotTableRow[] = sortedBallots.map((ballot) => {
    const cells = columns.map((col) => {
      const chosenIds = ballot.rounds?.[col.roundId]?.[col.categoryId];
      if (!chosenIds || chosenIds.length === 0) {
        return '—';
      }
      const round = roundMap.get(col.roundId);
      if (!round) return chosenIds.join('、');
      return formatChosenOptions(round, chosenIds);
    });

    return {
      uid: ballot.uid,
      anonymousCode: ballot.anonymousCode,
      cells,
      updatedAt: ballot.updatedAt ?? null,
    };
  });

  return { columns, rows };
}

export function buildCrossAnalysis(
  settings: EventSettings,
  ballots: Ballot[],
  filter: CrossAnalysisFilter
): CrossAnalysisResult {
  const cohort = ballots
    .filter((ballot) => {
      const chosen = ballot.rounds?.[filter.roundId]?.[filter.categoryId];
      return Array.isArray(chosen) && chosen.includes(filter.optionId);
    })
    .sort((a, b) => a.anonymousCode.localeCompare(b.anonymousCode));

  const distributions: CrossAnalysisDistribution[] = [];

  for (const round of settings.rounds) {
    for (const category of round.categories) {
      if (round.id === filter.roundId && category.id === filter.categoryId) {
        continue;
      }

      const voteCounts = new Map<string, number>();
      let totalVotes = 0;

      for (const ballot of cohort) {
        const chosen = ballot.rounds?.[round.id]?.[category.id] ?? [];
        for (const optionId of chosen) {
          voteCounts.set(optionId, (voteCounts.get(optionId) ?? 0) + 1);
          totalVotes += 1;
        }
      }

      const items: CrossAnalysisOptionStat[] = round.options
        .map((opt, idx) => {
          const votes = voteCounts.get(opt.id) ?? 0;
          const percentage =
            totalVotes > 0 ? Math.round((votes / totalVotes) * 1000) / 10 : 0;
          return {
            optionId: opt.id,
            name: opt.name,
            votes,
            percentage,
            idx,
          };
        })
        .sort((a, b) => (b.votes !== a.votes ? b.votes - a.votes : a.idx - b.idx))
        .map(({ optionId, name, votes, percentage }) => ({
          optionId,
          name,
          votes,
          percentage,
        }));

      distributions.push({
        roundId: round.id,
        roundTitle: round.title,
        categoryId: category.id,
        categoryLabel: category.label,
        totalVotes,
        items,
      });
    }
  }

  return {
    cohortVoterCount: cohort.length,
    cohortCodes: cohort.map((b) => b.anonymousCode),
    distributions,
  };
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportBallotsToCsv(
  settings: EventSettings,
  ballots: Ballot[]
): string {
  const { columns, rows } = buildBallotTableRows(settings, ballots);
  const headerLine = ['匿名代號', ...columns.map((c) => c.header)]
    .map(escapeCsvCell)
    .join(',');

  const dataLines = rows.map((row) =>
    [row.anonymousCode, ...row.cells].map(escapeCsvCell).join(',')
  );

  return `\uFEFF${[headerLine, ...dataLines].join('\n')}`;
}
