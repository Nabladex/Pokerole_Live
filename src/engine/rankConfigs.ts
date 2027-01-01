import type { RankId } from '../types';

export interface RankConfig {
  id: RankId;
  nameIt: string;
  nameEn: string;
  tier: number;
  attributePoints: number;
  socialPoints: number;
  skillPoints: number;
  skillLimit: number;
  maxTargets: number;
  rankUpTpCost: number;
  catchRequired: number;
  beyondStandardCatchTable: boolean;
  skillRollBonusDice: number;
  flatStatBonus: number;
  attributeLimitBonus: number;
  color: string;
  iconColorLight: string;
  iconColorDark: string;
  iconColorVar: string;
}

export const RANK_ORDER: readonly RankId[] = [
  'starter',
  'rookie',
  'standard',
  'advanced',
  'expert',
  'ace',
  'master',
  'champion',
] as const;

export const RANK_CONFIGS: Record<RankId, RankConfig> = {
  starter: {
    id: 'starter',
    nameIt: 'Iniziale',
    nameEn: 'Starter',
    tier: 1,
    attributePoints: 0,
    socialPoints: 0,
    skillPoints: 5,
    skillLimit: 1,
    maxTargets: 1,
    rankUpTpCost: 0,
    catchRequired: 3,
    beyondStandardCatchTable: false,
    skillRollBonusDice: 0,
    flatStatBonus: 0,
    attributeLimitBonus: 0,
    color: '#cbd5e1',
    iconColorLight: '#475569',
    iconColorDark: '#cbd5e1',
    iconColorVar: 'var(--pr-rank-starter-icon)',
  },
  rookie: {
    id: 'rookie',
    nameIt: 'Principiante',
    nameEn: 'Rookie',
    tier: 2,
    attributePoints: 2,
    socialPoints: 2,
    skillPoints: 10,
    skillLimit: 2,
    maxTargets: 2,
    rankUpTpCost: 5,
    catchRequired: 4,
    beyondStandardCatchTable: false,
    skillRollBonusDice: 0,
    flatStatBonus: 0,
    attributeLimitBonus: 0,
    color: '#ef4444',
    iconColorLight: '#991b1b',
    iconColorDark: '#fca5a5',
    iconColorVar: 'var(--pr-rank-rookie-icon)',
  },
  standard: {
    id: 'standard',
    nameIt: 'Standard',
    nameEn: 'Standard',
    tier: 3,
    attributePoints: 4,
    socialPoints: 4,
    skillPoints: 14,
    skillLimit: 3,
    maxTargets: 3,
    rankUpTpCost: 15,
    catchRequired: 6,
    beyondStandardCatchTable: false,
    skillRollBonusDice: 0,
    flatStatBonus: 0,
    attributeLimitBonus: 0,
    color: '#3b82f6',
    iconColorLight: '#1e40af',
    iconColorDark: '#93c5fd',
    iconColorVar: 'var(--pr-rank-standard-icon)',
  },
  advanced: {
    id: 'advanced',
    nameIt: 'Avanzato',
    nameEn: 'Advanced',
    tier: 4,
    attributePoints: 6,
    socialPoints: 6,
    skillPoints: 17,
    skillLimit: 4,
    maxTargets: 4,
    rankUpTpCost: 25,
    catchRequired: 8,
    beyondStandardCatchTable: false,
    skillRollBonusDice: 0,
    flatStatBonus: 0,
    attributeLimitBonus: 0,
    color: '#eab308',
    iconColorLight: '#785000',
    iconColorDark: '#fde047',
    iconColorVar: 'var(--pr-rank-advanced-icon)',
  },
  expert: {
    id: 'expert',
    nameIt: 'Esperto',
    nameEn: 'Expert',
    tier: 5,
    attributePoints: 8,
    socialPoints: 8,
    skillPoints: 19,
    skillLimit: 5,
    maxTargets: 5,
    rankUpTpCost: 30,
    catchRequired: 9,
    beyondStandardCatchTable: false,
    skillRollBonusDice: 0,
    flatStatBonus: 0,
    attributeLimitBonus: 0,
    color: '#22c55e',
    iconColorLight: '#145c30',
    iconColorDark: '#4ade80',
    iconColorVar: 'var(--pr-rank-expert-icon)',
  },
  ace: {
    id: 'ace',
    nameIt: 'Asso',
    nameEn: 'Ace',
    tier: 6,
    attributePoints: 10,
    socialPoints: 10,
    skillPoints: 20,
    skillLimit: 5,
    maxTargets: 6,
    rankUpTpCost: 35,
    catchRequired: 10,
    beyondStandardCatchTable: false,
    skillRollBonusDice: 0,
    flatStatBonus: 0,
    attributeLimitBonus: 0,
    color: '#f97316',
    iconColorLight: '#8a2c0c',
    iconColorDark: '#fdba74',
    iconColorVar: 'var(--pr-rank-ace-icon)',
  },
  master: {
    id: 'master',
    nameIt: 'Maestro',
    nameEn: 'Master',
    tier: 7,
    attributePoints: 10,
    socialPoints: 10,
    skillPoints: 22,
    skillLimit: 5,
    maxTargets: 8,
    rankUpTpCost: 40,
    catchRequired: 12,
    beyondStandardCatchTable: true,
    skillRollBonusDice: 2,
    flatStatBonus: 3,
    attributeLimitBonus: 0,
    color: '#c084fc',
    iconColorLight: '#6b21a8',
    iconColorDark: '#d8b4fe',
    iconColorVar: 'var(--pr-rank-master-icon)',
  },
  champion: {
    id: 'champion',
    nameIt: 'Campione',
    nameEn: 'Champion',
    tier: 8,
    attributePoints: 14,
    socialPoints: 14,
    skillPoints: 25,
    skillLimit: 5,
    maxTargets: 10,
    rankUpTpCost: 50,
    catchRequired: 14,
    beyondStandardCatchTable: true,
    skillRollBonusDice: 2,
    flatStatBonus: 3,
    attributeLimitBonus: 2,
    color: '#f59e0b',
    iconColorLight: '#7c4408',
    iconColorDark: '#fcd34d',
    iconColorVar: 'var(--pr-rank-champion-icon)',
  },
};

export function isRankId(rank: unknown): rank is RankId {
  return (
    typeof rank === 'string' &&
    Object.prototype.hasOwnProperty.call(RANK_CONFIGS, rank)
  );
}

export function findRankConfig(rank: unknown): RankConfig | undefined {
  return isRankId(rank) ? RANK_CONFIGS[rank] : undefined;
}

export function getRankConfig(
  rank: unknown,
  fallback: RankId = 'rookie',
): RankConfig {
  return findRankConfig(rank) ?? RANK_CONFIGS[fallback];
}

export function getTrainerAttributeCap(rank?: RankId): number {
  return 5 + getRankConfig(rank).attributeLimitBonus;
}

export const POKEROLE_NATURES_IT: readonly string[] = [
  'Allegra',
  'Ardente',
  'Ardita',
  'Audace',
  'Birbona',
  'Calma',
  'Cauta',
  'Decisa',
  'Docile',
  'Fiacca',
  'Furba',
  'Gentile',
  'Ingenua',
  'Lesta',
  'Mite',
  'Modesta',
  'Placida',
  'Quieta',
  'Ritrosa',
  'Scaltra',
  'Schiva',
  'Seria',
  'Sicura',
  'Timida',
  'Vivace',
] as const;

export function getRankIndex(rank: RankId): number {
  return RANK_ORDER.indexOf(rank);
}

export function getNextRank(rank: RankId): RankId | null {
  const idx = getRankIndex(rank);
  if (idx < 0 || idx >= RANK_ORDER.length - 1) return null;
  return RANK_ORDER[idx + 1] ?? null;
}

export const MAX_COMBAT_STAT = 10;

export function clampCombatStat(
  value: number,
  maxCap: number = MAX_COMBAT_STAT,
): number {
  return Math.min(maxCap, Math.max(1, value));
}

export function clampDefenseStat(
  value: number,
  maxCap: number = MAX_COMBAT_STAT,
): number {
  return Math.min(maxCap, Math.max(1, value));
}

export interface PainPenalizationInfo {
  penalty: 0 | 1 | 3;
  fainted: boolean;
  labelIt: string;
}

export function getPainPenalization(
  currentHp: number,
  maxHp: number,
): PainPenalizationInfo {
  if (currentHp <= 0) {
    return {
      penalty: 0,
      fainted: true,
      labelIt: 'KO (Svenuto)',
    };
  }
  if (currentHp < maxHp && currentHp === 1) {
    return {
      penalty: 3,
      fainted: false,
      labelIt: '1 PS rimasto (-3 successi)',
    };
  }
  if (currentHp <= Math.floor(maxHp / 2)) {
    return {
      penalty: 1,
      fainted: false,
      labelIt: 'Metà PS (-1 successo)',
    };
  }
  return {
    penalty: 0,
    fainted: false,
    labelIt: 'Nessuna penalità',
  };
}
