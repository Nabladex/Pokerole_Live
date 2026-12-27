import { rollDicePool, type DiceRollResult } from './dice';
import { RANK_CONFIGS } from './ranks';
import type {
  ContestAppealEntry,
  ContestCategory,
  ContestParticipant,
  ContestPhase,
  ContestState,
  MoveData,
  PokemonType,
  RankId,
} from '../types';

export interface ContestCategoryMeta {
  id: ContestCategory;
  labelIt: string;
  color: string;
  textColorLight: string;
  textColorDark: string;
  textColorVar: string;
  icon: string;
  descriptionIt: string;
}

export const CONTEST_CATEGORIES_META: Record<ContestCategory, ContestCategoryMeta> = {
  cool: {
    id: 'cool',
    labelIt: 'Classe',
    color: '#f97316',
    textColorLight: '#8a2c0c',
    textColorDark: '#fdba74',
    textColorVar: 'var(--pr-contest-cool-text)',
    icon: '😎',
    descriptionIt: 'Mosse scenografiche, carismatiche e decise che conquistano il pubblico con stile.',
  },
  beauty: {
    id: 'beauty',
    labelIt: 'Bellezza',
    color: '#38bdf8',
    textColorLight: '#035388',
    textColorDark: '#7dd3fc',
    textColorVar: 'var(--pr-contest-beauty-text)',
    icon: '✨',
    descriptionIt: 'Mosse eleganti, luminose ed eteree capaci di incantare la giuria.',
  },
  cute: {
    id: 'cute',
    labelIt: 'Grazia',
    color: '#f472b6',
    textColorLight: '#9d174d',
    textColorDark: '#f9a8d4',
    textColorVar: 'var(--pr-contest-cute-text)',
    icon: '🌸',
    descriptionIt: 'Mosse tenere, gioiose e vivaci che strappano un sorriso agli spettatori.',
  },
  clever: {
    id: 'clever',
    labelIt: 'Acume',
    color: '#4ade80',
    textColorLight: '#166534',
    textColorDark: '#86efac',
    textColorVar: 'var(--pr-contest-clever-text)',
    icon: '🧠',
    descriptionIt: 'Mosse astuta, tecniche e tattiche che sorprendono rivali e giudici.',
  },
  tough: {
    id: 'tough',
    labelIt: 'Grinta',
    color: '#ef4444',
    textColorLight: '#991b1b',
    textColorDark: '#fca5a5',
    textColorVar: 'var(--pr-contest-tough-text)',
    icon: '🔥',
    descriptionIt: 'Mosse potenti, coraggiose e resilienti che mostrano forza d’animo.',
  },
};

const TYPE_TO_CONTEST_CATEGORY: Record<PokemonType, ContestCategory> = {
  Normal: 'cute',
  Fire: 'beauty',
  Water: 'beauty',
  Grass: 'clever',
  Electric: 'cool',
  Ice: 'beauty',
  Fight: 'tough',
  Poison: 'clever',
  Ground: 'tough',
  Flying: 'cool',
  Psychic: 'clever',
  Bug: 'cute',
  Rock: 'tough',
  Ghost: 'clever',
  Dragon: 'cool',
  Dark: 'cool',
  Steel: 'cool',
  Fairy: 'cute',
};

export function getMoveContestCategory(
  move: Pick<MoveData, 'type' | 'category'>,
): ContestCategory {
  if (move.category === 'Support' && move.type === 'Normal') {
    return 'cute';
  }
  return TYPE_TO_CONTEST_CATEGORY[move.type] ?? 'cool';
}

export function buildContestRibbonName(
  title: string,
  category: ContestCategory,
  rank: RankId,
): string {
  const catLabel = CONTEST_CATEGORIES_META[category].labelIt;
  const rankLabel = RANK_CONFIGS[rank]?.nameIt ?? rank;
  const cleanTitle = title.trim() || 'Gara Pokémon';
  return `Fiocco ${catLabel} — ${cleanTitle} (${rankLabel})`;
}

export function computeContestStandings(contest: ContestState): ContestParticipant[] {
  return [...contest.participants].sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.appealScore !== a.appealScore) return b.appealScore - a.appealScore;
    if (b.introScore !== a.introScore) return b.introScore - a.introScore;
    // Keep deterministic 'it' collation so contest standings remain identical
    // across multiplayer clients regardless of each user's UI language.
    return a.name.localeCompare(b.name, 'it');
  });
}

export interface CreateContestStateInput {
  id?: string;
  title: string;
  category: ContestCategory;
  rank: RankId;
  maxRounds?: number;
  initialPhase?: ContestPhase;
  participants: Array<{
    id?: string;
    refId: string;
    name: string;
    speciesId: string;
    ownerPlayerId?: string;
    ownerName: string;
    socialStats: Record<ContestCategory, number>;
    performSkill: number;
  }>;
  now?: number;
}

export const MIN_CONTEST_BONUS_DICE = -10;
export const MAX_CONTEST_BONUS_DICE = 10;

function clampFiniteInt(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, Math.floor(value)));
}

export function createContestState(input: CreateContestStateInput): ContestState {
  const now =
    typeof input.now === 'number' && Number.isFinite(input.now)
      ? Math.floor(input.now)
      : Date.now();
  const maxRounds = clampFiniteInt(input.maxRounds, 3, 1, 10);
  const participants: ContestParticipant[] = input.participants.map((p, idx) => ({
    id: p.id?.trim() || `cp-${idx + 1}-${p.refId}`,
    refId: p.refId,
    name: p.name.trim() || `Concorrente ${idx + 1}`,
    speciesId: p.speciesId,
    ...(p.ownerPlayerId ? { ownerPlayerId: p.ownerPlayerId } : {}),
    ownerName: p.ownerName.trim() || 'Partecipante',
    socialStats: {
      tough: clampFiniteInt(p.socialStats?.tough, 1, 1, 5),
      cool: clampFiniteInt(p.socialStats?.cool, 1, 1, 5),
      beauty: clampFiniteInt(p.socialStats?.beauty, 1, 1, 5),
      cute: clampFiniteInt(p.socialStats?.cute, 1, 1, 5),
      clever: clampFiniteInt(p.socialStats?.clever, 1, 1, 5),
    },
    performSkill: clampFiniteInt(p.performSkill, 0, 0, 5),
    introScore: 0,
    appealScore: 0,
    totalScore: 0,
  }));

  return {
    id: input.id?.trim() || `contest-${now}`,
    title: input.title.trim() || 'Gara Pokémon',
    category: input.category,
    rank: input.rank,
    phase: input.initialPhase ?? 'introduction',
    currentRound: 1,
    maxRounds,
    crowdHype: 0,
    participants,
    activeTurnIndex: 0,
    appeals: [],
    updatedAt: now,
  };
}

export interface ContestIntroductionResult {
  contest: ContestState;
  participant: ContestParticipant;
  dicePool: number;
  roll: DiceRollResult;
  introScore: number;
  allIntroCompleted: boolean;
  summaryIt: string;
}

export function rollContestIntroduction(
  contest: ContestState,
  participantId: string,
  options: {
    bonusDice?: number;
    advancePhaseWhenAllDone?: boolean;
    rng?: () => number;
    now?: number;
  } = {},
): ContestIntroductionResult {
  const rng = options.rng ?? Math.random;
  const now =
    typeof options.now === 'number' && Number.isFinite(options.now)
      ? Math.floor(options.now)
      : Date.now();
  const idx = contest.participants.findIndex((p) => p.id === participantId);
  const target = idx >= 0 ? contest.participants[idx] : undefined;
  if (!target) {
    throw new Error(`Partecipante non trovato: ${participantId}`);
  }
  const socialStat = clampFiniteInt(target.socialStats[contest.category], 1, 1, 5);
  const performSkill = clampFiniteInt(target.performSkill, 0, 0, 5);
  const bonusDice = clampFiniteInt(
    options.bonusDice,
    0,
    MIN_CONTEST_BONUS_DICE,
    MAX_CONTEST_BONUS_DICE,
  );
  const dicePool = Math.max(1, socialStat + performSkill + bonusDice);
  const roll = rollDicePool(dicePool, rng);
  const introScore = roll.successes;

  const updatedParticipants = contest.participants.map((p, i) =>
    i === idx
      ? {
          ...p,
          introScore,
          introCompleted: true,
          totalScore: introScore + p.appealScore,
        }
      : p,
  );

  const allIntroCompleted = updatedParticipants.every((p) => Boolean(p.introCompleted));
  const shouldAdvance =
    options.advancePhaseWhenAllDone === true &&
    contest.phase === 'introduction' &&
    allIntroCompleted;

  const finalParticipants = shouldAdvance
    ? [...updatedParticipants].sort((a, b) => b.introScore - a.introScore)
    : updatedParticipants;

  const nextContest: ContestState = {
    ...contest,
    phase: shouldAdvance ? 'appeal' : contest.phase,
    participants: finalParticipants,
    activeTurnIndex: shouldAdvance ? 0 : contest.activeTurnIndex,
    updatedAt: now,
  };

  const updatedParticipant =
    finalParticipants.find((p) => p.id === participantId) ?? target;
  const catLabel = CONTEST_CATEGORIES_META[contest.category].labelIt;

  return {
    contest: nextContest,
    participant: updatedParticipant,
    dicePool,
    roll,
    introScore,
    allIntroCompleted,
    summaryIt: `✨ Introduzione (${catLabel}) di ${target.name}: ${dicePool} d6 → ${introScore} punti${
      shouldAdvance ? ' (tutti pronti → fase Esibizione!)' : ''
    }.`,
  };
}

export interface ContestAppealInput {
  participantId: string;
  move: Pick<MoveData, 'id' | 'name' | 'nameIt' | 'type' | 'category'>;
  overrideCategory?: ContestCategory;
  applyJamToParticipantId?: string;
  bonusDice?: number;
  rng?: () => number;
  now?: number;
}

export interface ContestAppealResult {
  ok?: boolean;
  errorIt?: string;
  contest: ContestState;
  entry: ContestAppealEntry;
  roll: DiceRollResult;
  jammedTargetId?: string;
  finished: boolean;
}

export function rollContestAppeal(
  contest: ContestState,
  input: ContestAppealInput,
): ContestAppealResult {
  const rng = input.rng ?? Math.random;
  const now =
    typeof input.now === 'number' && Number.isFinite(input.now)
      ? Math.floor(input.now)
      : Date.now();
  const moveCategory = input.overrideCategory ?? getMoveContestCategory(input.move);
  const moveName = input.move.nameIt || input.move.name || input.move.id;
  const hypeBefore = clampFiniteInt(contest.crowdHype, 0, 0, 5);

  const buildBlockedResult = (
    errorIt: string,
    finished: boolean,
  ): ContestAppealResult => ({
    ok: false,
    errorIt,
    contest,
    entry: {
      id: `appeal-blocked-${contest.currentRound}-${input.participantId}-${now}`,
      round: contest.currentRound,
      participantId: input.participantId,
      moveId: input.move.id,
      moveName,
      moveCategory,
      dicePool: 0,
      successes: 0,
      jamApplied: 0,
      hypeBefore,
      hypeAfter: hypeBefore,
      crowdBonus: 0,
      repeatPenalty: false,
      totalPoints: 0,
      noteIt: errorIt,
    },
    roll: {
      dice: [],
      successes: 0,
      diceCount: 0,
    },
    finished,
  });

  // P2-M12: blocca appelli a gara già conclusa
  if (contest.phase === 'results') {
    return buildBlockedResult(
      'La Gara è già conclusa: non è possibile registrare altri appelli.',
      true,
    );
  }

  const idx = contest.participants.findIndex((p) => p.id === input.participantId);
  if (idx === -1) {
    return buildBlockedResult(
      `Partecipante non trovato: ${input.participantId}.`,
      false,
    );
  }

  // P2-M12: verifica che il partecipante corrisponda al turno corrente
  const currentTurnParticipant = contest.participants[contest.activeTurnIndex];
  if (
    !currentTurnParticipant ||
    currentTurnParticipant.id !== input.participantId
  ) {
    return buildBlockedResult(
      currentTurnParticipant
        ? `Non è il turno di questo partecipante (turno attuale: ${currentTurnParticipant.name}).`
        : 'Nessun partecipante attivo per questo turno.',
      false,
    );
  }

  const actor = contest.participants[idx] ?? currentTurnParticipant;
  const categoryMatches = moveCategory === contest.category;
  const repeatPenalty = Boolean(actor.lastMoveId && actor.lastMoveId === input.move.id);
  const wasJammed = Boolean(actor.isJammed);

  const baseSocial = clampFiniteInt(actor.socialStats[moveCategory], 1, 1, 5);
  const performSkill = clampFiniteInt(actor.performSkill, 0, 0, 5);
  const affinityBonus = categoryMatches ? 1 : 0;
  const repeatDiceMod = repeatPenalty ? -2 : 0;
  const jamDiceMod = wasJammed ? -1 : 0;
  const extraDice = clampFiniteInt(
    input.bonusDice,
    0,
    MIN_CONTEST_BONUS_DICE,
    MAX_CONTEST_BONUS_DICE,
  );
  const dicePool = Math.max(
    1,
    baseSocial + performSkill + affinityBonus + repeatDiceMod + jamDiceMod + extraDice,
  );

  const roll = rollDicePool(dicePool, rng);
  const successes = roll.successes;

  let hypeAfter = hypeBefore;
  let crowdBonus = 0;
  if (categoryMatches) {
    hypeAfter = hypeBefore + 1;
    if (hypeAfter >= 5) {
      crowdBonus = 2;
      hypeAfter = 0;
    }
  }

  const totalPoints = Math.max(0, successes + crowdBonus);
  const jamApplied =
    input.applyJamToParticipantId &&
    input.applyJamToParticipantId !== actor.id &&
    contest.participants.some((p) => p.id === input.applyJamToParticipantId)
      ? 1
      : 0;

  const updatedParticipants = contest.participants.map((p) => {
    if (p.id === actor.id) {
      const nextAppealScore = p.appealScore + totalPoints;
      return {
        ...p,
        appealScore: nextAppealScore,
        totalScore: p.introScore + nextAppealScore,
        lastMoveId: input.move.id,
        isJammed: false,
      };
    }
    if (jamApplied > 0 && p.id === input.applyJamToParticipantId) {
      return {
        ...p,
        isJammed: true,
      };
    }
    return p;
  });

  const notes: string[] = [];
  if (categoryMatches) notes.push('In categoria (+1 dado, +1 Emozione)');
  if (repeatPenalty) notes.push('Mossa ripetuta (-2 dadi)');
  if (wasJammed) notes.push('Intralciato (-1 dado)');
  if (crowdBonus > 0) notes.push(`Applauso del pubblico! (+${crowdBonus} punti, Emozione reset)`);
  if (jamApplied > 0) {
    const rival = contest.participants.find((p) => p.id === input.applyJamToParticipantId);
    notes.push(`Intralcia ${rival?.name ?? 'il rivale'}!`);
  }

  const entry: ContestAppealEntry = {
    id: `appeal-${contest.currentRound}-${actor.id}-${now}`,
    round: contest.currentRound,
    participantId: actor.id,
    moveId: input.move.id,
    moveName,
    moveCategory,
    dicePool,
    successes,
    jamApplied,
    hypeBefore,
    hypeAfter,
    crowdBonus,
    repeatPenalty,
    totalPoints,
    noteIt: notes.join(' · ') || 'Esibizione regolare.',
  };

  let nextTurnIndex = contest.activeTurnIndex + 1;
  let nextRound = contest.currentRound;
  let nextPhase: ContestPhase = contest.phase === 'setup' ? 'appeal' : contest.phase;
  if (nextPhase === 'introduction') {
    nextPhase = 'appeal';
  }
  let finished = false;
  let winnerParticipantId = contest.winnerParticipantId;
  let awardedRibbonName = contest.awardedRibbonName;

  if (nextTurnIndex >= updatedParticipants.length) {
    nextTurnIndex = 0;
    if (nextRound >= contest.maxRounds) {
      nextPhase = 'results';
      finished = true;
      const tempContest: ContestState = {
        ...contest,
        participants: updatedParticipants,
      };
      const standings = computeContestStandings(tempContest);
      winnerParticipantId = standings[0]?.id;
      awardedRibbonName = buildContestRibbonName(
        contest.title,
        contest.category,
        contest.rank,
      );
    } else {
      nextRound += 1;
    }
  }

  const nextContest: ContestState = {
    ...contest,
    phase: nextPhase,
    currentRound: nextRound,
    crowdHype: hypeAfter,
    participants: updatedParticipants,
    activeTurnIndex: nextTurnIndex,
    appeals: [...contest.appeals, entry],
    ...(winnerParticipantId ? { winnerParticipantId } : {}),
    ...(awardedRibbonName ? { awardedRibbonName } : {}),
    updatedAt: now,
  };

  return {
    ok: true,
    contest: nextContest,
    entry,
    roll,
    ...(jamApplied > 0 ? { jammedTargetId: input.applyJamToParticipantId } : {}),
    finished,
  };
}
