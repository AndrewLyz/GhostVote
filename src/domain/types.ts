export type Phase = 'collecting' | 'voting' | 'closed' | 'revealed';

export type EventTheme = 'minimal' | 'party' | 'neon';

export type RevealMode = 'all' | 'step';

export type RevealScope =
  | 'combined-category'
  | 'combined-all'
  | 'category'
  | 'round'
  | 'all';

export type RevealStyle = 'countdown' | 'tally' | 'election' | 'frenzy';

export type RevealChartMode = 'bar' | 'avatar-arena';

export type TallyMode = 'suspense' | 'random' | 'frenzy';

export interface OptionItem {
  id: string;
  name: string;
  owner?: string;
  submissionUid?: string;
}

export type CategoryTone = 'auto' | 'amber' | 'coral' | 'sage';

export type ResolvedTone = 'amber' | 'coral' | 'sage';

export interface CategoryConfig {
  id: string;
  label: string;
  maxVotes: number;
  allowDuplicateOption: boolean;
  tone?: CategoryTone;
}

export interface RoundConfig {
  id: string;
  title: string;
  options: OptionItem[];
  categories: CategoryConfig[];
  allowSameOptionAcrossCategories: boolean;
}

export interface EventSettings {
  eventTitle: string;
  theme?: EventTheme;
  audioSfxEnabled?: boolean;
  audioBgmEnabled?: boolean;
  audioSfxVolume?: number;
  audioBgmVolume?: number;
  phase: Phase;
  currentRoundIndex: number;
  revealMode: RevealMode;
  revealScope: RevealScope;
  revealStyle: RevealStyle;
  revealChartMode?: RevealChartMode;
  revealedStep: number;
  rounds: RoundConfig[];
  participants?: string[];
  participantAvatars?: Record<string, string>;
  revealGroupByOwner?: boolean;
}

export interface EventRecord extends EventSettings {
  id: string;
  isActive: boolean;
  createdAt: number | null;
  updatedAt: number | null;
}

/** categoryId -> chosen optionIds (length === category.maxVotes) */
export type RoundSelections = Record<string, string[]>;

export interface Ballot {
  uid: string;
  anonymousCode: string;
  rounds: Record<string, RoundSelections>;
  updatedAt?: number | null;
}

export interface ParticipantSubmission {
  uid: string;
  ownerName: string;
  /** roundId -> gift / option name */
  gifts: Record<string, string>;
  updatedAt?: number | null;
}

export interface RoundAggregate {
  roundId: string;
  voterCount: number;
  categories: Record<string, Record<string, number>>;
}

export interface RevealStepItem {
  stepIndex: number;
  roundIndex: number;
  roundId: string;
  roundTitle: string;
  categoryIndex: number;
  categoryId: string;
  categoryLabel: string;
  maxVotes: number;
  tone?: CategoryTone;
  isCombined?: boolean;
  combinedOptions?: OptionItem[];
  combinedCounts?: Record<string, number>;
  combinedVoterCount?: number;
}

export interface RankedOptionResult {
  optionId: string;
  name: string;
  avatarKey?: string;
  votes: number;
  percentage: number;
  rank: number;
}

export interface RevealGroup {
  groupIndex: number;
  title: string;
  subtitle: string;
  steps: RevealStepItem[];
}

export interface TallyFrame {
  atMs: number;
  openedVotes: number;
  totalVotes: number;
  counts: Record<string, number>;
  lastOptionId?: string;
}
