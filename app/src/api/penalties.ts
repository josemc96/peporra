import { apiFetch } from './client';
import { CardKey } from './cards';

export interface PenaltyEntry {
  position: number;
  amount: number;
}

export interface PenaltyConfig {
  _id: string;
  group: string;
  season: string;
  penalties: PenaltyEntry[];
  missingPredictionsThreshold: number;
  missingPredictionsAmount: number;
}

export interface CardNote {
  icon: string;
  text: string;
  delta: number | null;
}

export interface MatchCardNote {
  icon: string;
  text: string;
  delta?: number | null;
}

export interface MatchBreakdown {
  matchId: string;
  homeTeam: string;
  awayTeam: string;
  homeCrest?: string;
  awayCrest?: string;
  homeScore: number | null;
  awayScore: number | null;
  predictedHome: number | null;
  predictedAway: number | null;
  isExact: boolean;
  points: number | null;
  cardPointsDelta: number | null;
  cardNotes: MatchCardNote[];
}

export interface DealtCard {
  card: CardKey;
  status: 'locked' | 'pending' | 'played' | 'expired';
}

export interface RankingEntry {
  user: { id: string; alias: string; email: string };
  points: number;
  exactScores: number;
  debt: number;
  cardNotes: CardNote[];
  matches: MatchBreakdown[];
  dealtCard: DealtCard | null;
}

export interface DebtEntry {
  user: { id: string; alias: string; email: string };
  total: number;
}

export const penaltiesApi = {
  getConfig: (groupId: string, season: string) =>
    apiFetch<{ config: PenaltyConfig | null }>(
      `/groups/${groupId}/penalties/config?season=${encodeURIComponent(season)}`
    ).then((r) => r.config),

  updateConfig: (
    groupId: string, season: string, penalties: PenaltyEntry[],
    missingPredictionsThreshold?: number, missingPredictionsAmount?: number
  ) =>
    apiFetch<{ config: PenaltyConfig }>(`/groups/${groupId}/penalties/config`, {
      method: 'PUT',
      body: JSON.stringify({ season, penalties, missingPredictionsThreshold, missingPredictionsAmount }),
    }).then((r) => r.config),

  recalculate: (groupId: string, season: string) =>
    apiFetch<{ message: string }>(`/groups/${groupId}/penalties/config/recalculate`, {
      method: 'POST',
      body: JSON.stringify({ season }),
    }),

  getMatchdayRanking: (groupId: string, season: string, matchday: number) =>
    apiFetch<{ ranking: RankingEntry[]; matchday: number; matchdayComplete: boolean }>(
      `/groups/${groupId}/penalties/matchday?season=${encodeURIComponent(season)}&matchday=${matchday}`
    ),

  getDebt: (groupId: string, season: string) =>
    apiFetch<{ debt: DebtEntry[] }>(
      `/groups/${groupId}/penalties/debt?season=${encodeURIComponent(season)}`
    ).then((r) => r.debt),
};
