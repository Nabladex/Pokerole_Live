import { getOwnRecordValue } from '../utils/recordGuards';
import { calculateBaseStats } from './baseStats';
import { rollChanceDice, type ChanceRollResult } from './dice';
import { MAX_COMBAT_STAT, getRankConfig } from './rankConfigs';
import type {
  ActiveTransformation,
  BattlefieldState,
  DefenseRuleMode,
  ItemData,
  MegaBaseSnapshot,
  MorphosynchroLevel,
  MoveCategory,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  RankId,
  StatModifiers,
  TerrainId,
  Trainer,
  TransformationKind,
  WeatherId,
} from '../types';

export const TRANSFORMATION_LABELS_IT: Record<TransformationKind, string> = {
  none: 'Nessuna Trasformazione',
  mega: 'Megaevoluzione',
  dynamax: 'Dynamax',
  gigamax: 'Gigamax',
  terastallize: 'Teracristallizzazione',
};

export const MAX_MEGA_KEYSTONE_CHARGES = 10;
const MEGA_WILL_COST = 1;
const TERA_WILL_COST = 1;
const DYNAMAX_DURATION_ROUNDS = 3;
export const DYNAMAX_EXTRA_HP = 6;
export const GIGAMAX_EXTRA_HP = 12;
const GIGAMAX_COMBAT_STAT_BONUS = 2;
const DYNAMAX_ACCURACY_BONUS_DICE = 2;
const DYNAMAX_DAMAGE_BONUS_DICE = 2;
const TERA_FIRST_MATCHING_BONUS_DICE = 5;
const TERA_FIRST_NON_MATCHING_BONUS_DICE = 3;
const TERA_SUBSEQUENT_BONUS_DICE = 2;
export const TERA_BLAST_MOVE_ID = 'terascoppio';

const PERMANENT_STATUS_PROBLEM_IDS: ReadonlySet<string> = new Set([
  'burn1',
  'burn2',
  'burn3',
  'frozen',
  'paralysis',
  'poison',
  'badlyPoisoned',
  'sleep',
]);

/**
 * Optional battle-wide transformation usage flags that may be stored on
 * `BattlefieldState` (both single-trainer booleans and multi-trainer maps)
 * without requiring schema migrations on existing saves or Firestore rooms.
 */
export interface BattleTransformationLimitState {
  dynamaxUsedInBattle?: boolean;
  dynamaxUsedByTrainerId?: Record<string, boolean>;
  teraUsedInBattle?: boolean;
  teraUsedByTrainerId?: Record<string, boolean>;
  zMoveUsedInBattle?: boolean;
  zMoveUsedByTrainerId?: Record<string, boolean>;
}

function resolveBattleWideFlag(
  directFlag: boolean | undefined,
  battlefieldFlag: boolean | undefined,
  byTrainerMap: Record<string, boolean> | undefined,
  trainerId: string | undefined,
): boolean {
  if (typeof directFlag === 'boolean') return directFlag;
  if (trainerId && byTrainerMap) {
    return Boolean(byTrainerMap[trainerId]);
  }
  return Boolean(battlefieldFlag);
}

/**
 * Official Italian Pokérole Corebook v3.0 [p. 28, 31, 42]:
 * Trainer Willpower = Insight + 3 (+3 flatStatBonus for Master & Champion).
 */
export function getTrainerFallbackWill(trainer: Trainer): number {
  const rankBonus = getRankConfig(trainer.rank).flatStatBonus;
  return trainer.insight + 3 + rankBonus;
}

function resolveTrainerCurrentWill(trainer: Trainer): number {
  return typeof trainer.currentWill === 'number'
    ? trainer.currentWill
    : getTrainerFallbackWill(trainer);
}

/**
 * Official Italian Pokérole Corebook v3.0 [p. 624]:
 * While Terastallized, a Pokémon has temporary access to Terascoppio (Tera Blast)
 * without mutating its permanent `knownMoveIds`.
 */
export function getEffectiveAvailableMoveIds(
  pokemon: Pick<PokemonInstance, 'knownMoveIds'>,
  activeTransform?: ActiveTransformation | null,
): string[] {
  const baseIds = Array.isArray(pokemon.knownMoveIds)
    ? [...pokemon.knownMoveIds]
    : [];
  if (
    activeTransform?.kind === 'terastallize' &&
    !baseIds.includes(TERA_BLAST_MOVE_ID)
  ) {
    baseIds.push(TERA_BLAST_MOVE_ID);
  }
  return baseIds;
}

export function createEmptyTransformation(): ActiveTransformation {
  return { kind: 'none', zMoveUsed: false, synchroUsed: false };
}

export function isMaxTransformation(
  transform?: ActiveTransformation | null,
): boolean {
  return transform?.kind === 'dynamax' || transform?.kind === 'gigamax';
}

export type MaxImmunityAction =
  | 'evasion'
  | 'clash'
  | 'flinch'
  | 'infatuation'
  | 'ohko'
  | 'weight_move'
  | 'transform'
  | 'destiny_bond'
  | 'forced_switch'
  | 'ability_change';

export interface MaxImmunityCheckResult {
  isMax: boolean;
  blocked: boolean;
  overriddenByMaster: boolean;
  reasonIt?: string;
  warningIt?: string;
}

const MAX_IMMUNITY_ACTION_LABELS_IT: Record<MaxImmunityAction, string> = {
  evasion: 'Schivata',
  clash: 'Contrasto',
  flinch: 'Tentennamento',
  infatuation: 'Infatuazione',
  ohko: 'mosse da KO istantaneo',
  weight_move: 'mosse basate sul peso',
  transform: 'Trasformazione',
  destiny_bond: 'Destinobbligato',
  forced_switch: 'Mosse di Scambio',
  ability_change: 'cambio o rimozione dell’Abilità',
};

/**
 * Evaluates Official Italian Pokérole Corebook v3.0 [p. 616] Dynamax/Gigamax
 * immunities (Evasion, Clash, Flinch, Infatuation, OHKO moves, weight moves,
 * Transform, Destinobbligato, forced-switch moves, and ability changes), with
 * Master override support.
 */
export function checkMaxImmunity(
  transform: ActiveTransformation | undefined | null,
  action: MaxImmunityAction,
  options?: {
    masterOverride?: boolean;
    targetName?: string;
    moveName?: string;
  },
): MaxImmunityCheckResult {
  if (!isMaxTransformation(transform)) {
    return { isMax: false, blocked: false, overriddenByMaster: false };
  }
  const formLabel = transform?.kind === 'gigamax' ? 'Gigamax' : 'Dynamax';
  const targetLabel = options?.targetName?.trim() || 'Il Pokémon';
  const actionLabel = MAX_IMMUNITY_ACTION_LABELS_IT[action];
  const moveSuffix = options?.moveName ? ` (${options.moveName})` : '';

  const baseRule =
    action === 'evasion' || action === 'clash'
      ? `${targetLabel} in forma ${formLabel} non può usare ${actionLabel} (immunità Max [p. 616]).`
      : `${targetLabel} in forma ${formLabel} è immune a ${actionLabel}${moveSuffix} (immunità Max [p. 616]).`;

  if (options?.masterOverride) {
    return {
      isMax: true,
      blocked: false,
      overriddenByMaster: true,
      warningIt: `⚠️ Override Master: ${baseRule}`,
    };
  }
  return {
    isMax: true,
    blocked: true,
    overriddenByMaster: false,
    reasonIt: baseRule,
  };
}

// ---------------------------------------------------------------------------
// Morfosintonia (Corebook 3.0 ITA pp. 614-615)
// ---------------------------------------------------------------------------

export interface MorphosynchroChoiceOption {
  id: string;
  labelIt: string;
  effectIt: string;
}

export interface MorphosynchroLevelEntry {
  level: MorphosynchroLevel;
  titleIt: string;
  effectIt: string;
  choicePromptIt?: string;
  choices?: readonly MorphosynchroChoiceOption[];
}

export const MORPHOSYNCHRO_LEVELS: readonly MorphosynchroLevelEntry[] = [
  {
    level: 1,
    titleIt: 'Livello 1 — Voglio essere il migliore',
    choicePromptIt: 'Scegli uno tra:',
    choices: [
      {
        id: 'lv1-reroll',
        labelIt: 'Ritira tutti i dadi',
        effectIt:
          'Ritira tutti i dadi di un tiro e tieni il risultato migliore (1 volta per lotta).',
      },
      {
        id: 'lv1-bonus-pa',
        labelIt: 'PA Bonus',
        effectIt: '+PA bonus a fine battaglia pari al Rango Allenatore.',
      },
    ],
    effectIt:
      'Scegli uno tra: Ritira tutti i dadi di un tiro e tieni il migliore; oppure +PA bonus a fine battaglia pari al Rango Allenatore.',
  },
  {
    level: 2,
    titleIt: 'Livello 2 — Tu insegni a me, io insegno a te!',
    choicePromptIt: 'Scegli uno tra:',
    choices: [
      {
        id: 'lv2-status-cure',
        labelIt: '5 Dadi Opportunità Cura Stato',
        effectIt: 'Tira 5 Dadi Opportunità per liberarsi da un Problema di Stato.',
      },
      {
        id: 'lv2-full-clash',
        labelIt: 'Contrasto Potenziato',
        effectIt: 'Contrasto riuscito applica l’intero danno accumulato.',
      },
    ],
    effectIt:
      'Scegli uno tra: 5 Dadi Opportunità per liberarsi da un Problema di Stato; oppure Contrasto riuscito applica l’intero danno accumulato.',
  },
  {
    level: 3,
    titleIt: 'Livello 3 — Io credo in te!',
    choicePromptIt: 'Scegli uno tra:',
    choices: [
      {
        id: 'lv3-will-recovery',
        labelIt: 'Recupero Volontà (Spesa Volontà + 3 Successi Extra)',
        effectIt:
          'Quando il Pokémon spende 1 Punto Volontà per un successo automatico e ottiene 3 successi extra sul tiro, recupera 1 Punto Volontà.',
      },
      {
        id: 'lv3-extra-damage',
        labelIt: '+3 Dadi Danno',
        effectIt: 'Aggiunge +3 dadi al pool dei danni di una mossa.',
      },
    ],
    effectIt:
      'Scegli uno tra: quando spende 1 Punto Volontà per un successo automatico e ottiene 3 successi extra, recupera 1 Punto Volontà; oppure aggiunge +3 dadi al pool dei danni.',
  },
  {
    level: 4,
    titleIt: 'Livello 4 — Imbattibili noi!',
    choicePromptIt: 'Scegli uno tra:',
    choices: [
      {
        id: 'lv4-first-initiative',
        labelIt: 'Primo in Iniziativa',
        effectIt: 'Agisce sempre per primo nell’ordine di Iniziativa.',
      },
      {
        id: 'lv4-dual-zone',
        labelIt: 'Presenza Doppia dell’Allenatore (Campo & Zona Allenatore)',
        effectIt:
          'Finché il Pokémon è cosciente, l’Allenatore conta come presente sia sul Campo di Battaglia sia nella Zona Allenatore.',
      },
    ],
    effectIt:
      'Scegli uno tra: agisce per primo in Iniziativa; oppure, finché il Pokémon è cosciente, l’Allenatore conta come presente sia sul Campo di Battaglia sia nella Zona Allenatore.',
  },
  {
    level: 5,
    titleIt: 'Livello 5 — Sempre Insieme Noi',
    effectIt:
      'Morfosintonia suprema «Sempre Insieme Noi»: il Pokémon si trasforma, recupera tutti i PS e Punti Volontà, guarisce da tutti i Problemi di Stato e resta cosciente a 0 PS fino alla fine del Round.',
  },
] as const;

export interface MorphosynchroInfoOptions {
  synchroChoices?: Partial<Record<1 | 2 | 3 | 4, string>>;
  unlockLevel5?: boolean;
  trainerRank?: RankId;
  allowMasterOverride?: boolean;
}

export interface MorphosynchroInfo {
  level: 0 | MorphosynchroLevel;
  titleIt: string;
  bondTotal: number;
  benefitsIt: string[];
  unlockedLevels: MorphosynchroLevelEntry[];
  allLevels: readonly MorphosynchroLevelEntry[];
  selectedChoices: Partial<Record<1 | 2 | 3 | 4, string>>;
  isDisobedient?: boolean;
  blockedByDisobedience?: boolean;
  reasonIt?: string;
  warningIt?: string;
}

function buildMorphosynchroBenefits(
  unlockedLevels: readonly MorphosynchroLevelEntry[],
  selectedChoices: Partial<Record<1 | 2 | 3 | 4, string>>,
): string[] {
  const benefits: string[] = [];
  for (const entry of unlockedLevels) {
    if (entry.level <= 4 && entry.choices && entry.choices.length > 0) {
      const pickedId = selectedChoices[entry.level as 1 | 2 | 3 | 4];
      const picked = pickedId
        ? entry.choices.find((c) => c.id === pickedId)
        : undefined;
      if (picked) {
        benefits.push(`${picked.labelIt}: ${picked.effectIt}`);
      } else {
        benefits.push(entry.effectIt);
      }
    } else {
      benefits.push(entry.effectIt);
    }
  }
  return benefits;
}

export function getMorphosynchroInfo(
  pokemon: PokemonInstance,
  options: MorphosynchroInfoOptions = {},
): MorphosynchroInfo {
  const h = Math.max(0, Math.min(5, pokemon.happiness));
  const l = Math.max(0, Math.min(5, pokemon.loyalty));
  const bondTotal = h + l;
  const selectedChoices = options.synchroChoices ?? {};

  // Corebook v3.0 ITA [p. 614]: "I Pokémon disobbedienti non possono usare la Morfosintonia."
  const pokemonRankCfg = getRankConfig(pokemon.rank);
  const trainerRankCfg = options.trainerRank
    ? getRankConfig(options.trainerRank)
    : undefined;
  const isDisobedient = Boolean(
    trainerRankCfg && pokemonRankCfg.tier > trainerRankCfg.tier,
  );
  if (isDisobedient && !options.allowMasterOverride) {
    const pokemonRankLabel = pokemonRankCfg.nameIt;
    const trainerRankLabel = trainerRankCfg!.nameIt;
    const reasonIt = `Pokémon disobbediente (Rango ${pokemonRankLabel} > Rango Allenatore ${trainerRankLabel}): i Pokémon disobbedienti non possono usare la Morfosintonia [p. 614].`;
    return {
      level: 0,
      titleIt: 'Morfosintonia bloccata — Pokémon disobbediente',
      bondTotal,
      benefitsIt: [reasonIt],
      unlockedLevels: [],
      allLevels: MORPHOSYNCHRO_LEVELS,
      selectedChoices,
      isDisobedient: true,
      blockedByDisobedience: true,
      reasonIt,
    };
  }

  const disobedienceWarningIt =
    isDisobedient && options.allowMasterOverride
      ? `⚠️ Override Master: ${pokemon.nickname} è disobbediente (Rango ${pokemonRankCfg.nameIt} > Rango Allenatore ${trainerRankCfg!.nameIt}); Morfosintonia consentita a discrezione del Narratore [p. 614].`
      : undefined;

  // Preserves existing Happiness/Loyalty dot thresholds (Corebook p. 615 dots are graphic-only)
  let level: 0 | MorphosynchroLevel = 0;
  if (h >= 5 && l >= 5) {
    level = options.unlockLevel5 ? 5 : 4;
  } else if (h >= 4 && l >= 4) {
    level = 3;
  } else if (h >= 3 && l >= 3) {
    level = 2;
  } else if (h >= 2 && l >= 2) {
    level = 1;
  }

  if (level === 0) {
    return {
      level: 0,
      titleIt: 'Livello 0 — Nessuna Morfosintonia',
      bondTotal,
      benefitsIt: ['Raggiungi Felicità ≥ 2 e Lealtà ≥ 2 per sbloccare il Livello 1.'],
      unlockedLevels: [],
      allLevels: MORPHOSYNCHRO_LEVELS,
      selectedChoices,
      ...(isDisobedient
        ? { isDisobedient: true, blockedByDisobedience: false }
        : {}),
      ...(disobedienceWarningIt ? { warningIt: disobedienceWarningIt } : {}),
    };
  }

  const unlockedLevels = MORPHOSYNCHRO_LEVELS.slice(0, level);
  const currentEntry = MORPHOSYNCHRO_LEVELS[level - 1];

  return {
    level,
    titleIt: currentEntry?.titleIt ?? 'Livello 0 — Nessuna Morfosintonia',
    bondTotal,
    benefitsIt: buildMorphosynchroBenefits(unlockedLevels, selectedChoices),
    unlockedLevels,
    allLevels: MORPHOSYNCHRO_LEVELS,
    selectedChoices,
    ...(isDisobedient
      ? { isDisobedient: true, blockedByDisobedience: false }
      : {}),
    ...(disobedienceWarningIt ? { warningIt: disobedienceWarningIt } : {}),
  };
}

export function rollMorphosynchroStatusCure(
  pokemon: PokemonInstance,
  rng: () => number = Math.random,
): {
  roll: ChanceRollResult;
  cured: boolean;
  updatedPokemon: PokemonInstance;
  summaryText: string;
} {
  const statuses = Array.isArray(pokemon.statuses) ? pokemon.statuses : [];
  // Corebook v3.0 ITA [p. 615]: cures permanent Status Problems only, preserving volatile conditions
  const permanentStatuses = statuses.filter((s) =>
    PERMANENT_STATUS_PROBLEM_IDS.has(s.id),
  );
  if (permanentStatuses.length === 0) {
    return {
      roll: { dice: [], triggered: false },
      cured: false,
      updatedPokemon: pokemon,
      summaryText: `Morfosintonia: ${pokemon.nickname} non ha Problemi di Stato da curare.`,
    };
  }
  const roll = rollChanceDice(5, rng);
  const cured = roll.triggered;
  const remainingStatuses = statuses.filter(
    (s) => !PERMANENT_STATUS_PROBLEM_IDS.has(s.id),
  );
  const updatedPokemon: PokemonInstance = cured
    ? { ...pokemon, statuses: remainingStatuses }
    : pokemon;
  return {
    roll,
    cured,
    updatedPokemon,
    summaryText: cured
      ? `Morfosintonia (5 Dadi Opp.): ${pokemon.nickname} si libera da tutti i Problemi di Stato!`
      : `Morfosintonia (5 Dadi Opp.): nessun 6 ottenuto (${roll.dice.join(', ')}).`,
  };
}

// ---------------------------------------------------------------------------
// Megaevoluzione (Corebook 3.0 ITA p. 622)
// ---------------------------------------------------------------------------

export interface ActivateMegaEvolutionOptions {
  allowFree?: boolean;
  speciesId?: string;
  pokemon?: PokemonInstance;
  species?: PokemonSpecies;
  defenseMode?: DefenseRuleMode;
  maxHp?: number;
}

function isAlreadyMegaSpeciesId(speciesId?: string): boolean {
  if (!speciesId) return false;
  const normalized = speciesId.trim().toLowerCase();
  return normalized.startsWith('mega-') || normalized.includes('-mega');
}

export function activateMegaEvolution(
  trainer: Trainer,
  current?: ActiveTransformation,
  options: ActivateMegaEvolutionOptions = {},
): {
  ok: boolean;
  updatedTrainer: Trainer;
  updatedPokemon?: PokemonInstance;
  transform: ActiveTransformation;
  willSpent: number;
  warningIt?: string;
  messageIt: string;
} {
  const effectiveSpeciesId =
    options.speciesId ?? options.species?.id ?? options.pokemon?.speciesId;
  if (current?.kind === 'mega' || isAlreadyMegaSpeciesId(effectiveSpeciesId)) {
    return {
      ok: false,
      updatedTrainer: trainer,
      ...(options.pokemon ? { updatedPokemon: options.pokemon } : {}),
      transform: current ?? createEmptyTransformation(),
      willSpent: 0,
      messageIt: 'Il Pokémon è già in forma Megaevoluta.',
    };
  }

  const charges = trainer.megaCharges ?? MAX_MEGA_KEYSTONE_CHARGES;
  if (!options.allowFree && charges <= 0) {
    return {
      ok: false,
      updatedTrainer: trainer,
      ...(options.pokemon ? { updatedPokemon: options.pokemon } : {}),
      transform: current ?? createEmptyTransformation(),
      willSpent: 0,
      warningIt:
        'Pietrachiave scarica (0/10 cariche Mega). Usa Override Master o riposa per ricaricarla.',
      messageIt:
        'Pietrachiave scarica (0/10 cariche Mega). Riposa per ricaricarla.',
    };
  }

  const currentTrainerWill = resolveTrainerCurrentWill(trainer);
  const isWillZero = currentTrainerWill <= 0;

  if (!options.allowFree && isWillZero) {
    const warningIt =
      'Avviso: Volontà Allenatore a 0 (serve 1 Punto Volontà per la Megaevoluzione; attiva Override Master per procedere comunque).';
    return {
      ok: false,
      updatedTrainer: trainer,
      ...(options.pokemon ? { updatedPokemon: options.pokemon } : {}),
      transform: current ?? createEmptyTransformation(),
      willSpent: 0,
      warningIt,
      messageIt: warningIt,
    };
  }

  const nextCharges = options.allowFree ? charges : charges - 1;
  const willSpent = options.allowFree ? 0 : MEGA_WILL_COST;
  const nextTrainerWill = options.allowFree
    ? currentTrainerWill
    : Math.max(0, currentTrainerWill - willSpent);

  const updatedTrainer: Trainer = options.allowFree
    ? trainer
    : {
        ...trainer,
        megaCharges: nextCharges,
        currentWill: nextTrainerWill,
      };

  let updatedPokemon: PokemonInstance | undefined;
  let megaBaseSnapshot: MegaBaseSnapshot | undefined;
  if (options.pokemon) {
    const basePokemon = options.pokemon;
    megaBaseSnapshot = {
      currentHp: basePokemon.currentHp,
      currentWill: basePokemon.currentWill,
      statuses: (basePokemon.statuses ?? []).map((s) => ({ ...s })),
      lethalDamage: basePokemon.lethalDamage ?? 0,
      lethalDamageStabilized: Boolean(basePokemon.lethalDamageStabilized),
      ...(typeof basePokemon.isSeeded === 'boolean'
        ? { isSeeded: basePokemon.isSeeded }
        : {}),
      ...(typeof basePokemon.isCursed === 'boolean'
        ? { isCursed: basePokemon.isCursed }
        : {}),
      ...(typeof basePokemon.isInfatuated === 'boolean'
        ? { isInfatuated: basePokemon.isInfatuated }
        : {}),
      ...(typeof basePokemon.flinched === 'boolean'
        ? { flinched: basePokemon.flinched }
        : {}),
      ...(typeof basePokemon.trappedRounds === 'number'
        ? { trappedRounds: basePokemon.trappedRounds }
        : {}),
      ...(typeof basePokemon.tauntedRounds === 'number'
        ? { tauntedRounds: basePokemon.tauntedRounds }
        : {}),
      ...(typeof basePokemon.encoreRounds === 'number'
        ? { encoreRounds: basePokemon.encoreRounds }
        : {}),
      ...(typeof basePokemon.perishSongRounds === 'number'
        ? { perishSongRounds: basePokemon.perishSongRounds }
        : {}),
    };

    const derived = options.species
      ? calculateBaseStats(
          basePokemon,
          options.species,
          options.defenseMode ?? 'videogame',
        )
      : undefined;
    const rankBonus = getRankConfig(basePokemon.rank).flatStatBonus;
    const restoredMaxWill =
      derived?.maxWill ?? basePokemon.attributes.insight + 3 + rankBonus;
    const restoredMaxHp =
      options.maxHp ?? derived?.maxHp ?? basePokemon.currentHp;
    const megaPokemon: PokemonInstance = {
      ...basePokemon,
      currentHp: restoredMaxHp,
      currentWill: restoredMaxWill,
      statuses: [],
      lethalDamage: 0,
      lethalDamageStabilized: false,
    };
    delete megaPokemon.isSeeded;
    delete megaPokemon.isCursed;
    delete megaPokemon.isInfatuated;
    delete megaPokemon.flinched;
    delete megaPokemon.trappedRounds;
    delete megaPokemon.tauntedRounds;
    delete megaPokemon.encoreRounds;
    delete megaPokemon.perishSongRounds;
    updatedPokemon = megaPokemon;
  }

  const nextTransform: ActiveTransformation = {
    ...(current ?? createEmptyTransformation()),
    kind: 'mega',
    ...(megaBaseSnapshot ? { megaBaseSnapshot } : {}),
  };
  delete nextTransform.roundsRemaining;

  const warningIt =
    options.allowFree && (isWillZero || charges <= 0)
      ? 'Avviso: Volontà o cariche a 0 — Megaevoluzione consentita tramite Override Master.'
      : undefined;

  const refreshSuffix = updatedPokemon
    ? ' PS, Volontà e Problemi di Stato ripristinati completamente.'
    : '';

  return {
    ok: true,
    updatedTrainer,
    ...(updatedPokemon ? { updatedPokemon } : {}),
    transform: nextTransform,
    willSpent,
    ...(warningIt ? { warningIt } : {}),
    messageIt: options.allowFree
      ? `Megaevoluzione attivata (Override Master, 0 Volontà / 0 cariche spese)!${refreshSuffix}`
      : `Megaevoluzione attivata! (−1 Volontà, −1 carica Mega: restano ${nextCharges}/10).${refreshSuffix}`,
  };
}

export function revertMegaEvolution(
  pokemon: PokemonInstance | undefined,
  current?: ActiveTransformation,
): {
  reverted: boolean;
  restoredFromSnapshot: boolean;
  updatedPokemon?: PokemonInstance;
  transform: ActiveTransformation;
  messageIt: string;
} {
  if (current?.kind !== 'mega') {
    return {
      reverted: false,
      restoredFromSnapshot: false,
      ...(pokemon ? { updatedPokemon: pokemon } : {}),
      transform: current ?? createEmptyTransformation(),
      messageIt: 'Nessuna Megaevoluzione attiva.',
    };
  }

  const nextTransform: ActiveTransformation = {
    ...current,
    kind: 'none',
  };
  delete nextTransform.megaBaseSnapshot;
  delete nextTransform.roundsRemaining;

  const snapshot = current.megaBaseSnapshot;
  if (!snapshot || !pokemon) {
    return {
      reverted: true,
      restoredFromSnapshot: false,
      ...(pokemon ? { updatedPokemon: pokemon } : {}),
      transform: nextTransform,
      messageIt: pokemon
        ? `${pokemon.nickname} termina la Megaevoluzione (nessuno stato base salvato da ripristinare).`
        : 'Megaevoluzione terminata.',
    };
  }

  const isFainted = pokemon.currentHp <= 0;
  const restored: PokemonInstance = {
    ...pokemon,
    currentHp: isFainted ? 0 : snapshot.currentHp,
    currentWill: snapshot.currentWill,
    statuses: (snapshot.statuses ?? []).map((s) => ({ ...s })),
    lethalDamage: snapshot.lethalDamage,
    lethalDamageStabilized: snapshot.lethalDamageStabilized,
  };

  if (typeof snapshot.isSeeded === 'boolean') {
    restored.isSeeded = snapshot.isSeeded;
  } else {
    delete restored.isSeeded;
  }
  if (typeof snapshot.isCursed === 'boolean') {
    restored.isCursed = snapshot.isCursed;
  } else {
    delete restored.isCursed;
  }
  if (typeof snapshot.isInfatuated === 'boolean') {
    restored.isInfatuated = snapshot.isInfatuated;
  } else {
    delete restored.isInfatuated;
  }
  if (typeof snapshot.flinched === 'boolean') {
    restored.flinched = snapshot.flinched;
  } else {
    delete restored.flinched;
  }
  if (typeof snapshot.trappedRounds === 'number') {
    restored.trappedRounds = snapshot.trappedRounds;
  } else {
    delete restored.trappedRounds;
  }
  if (typeof snapshot.tauntedRounds === 'number') {
    restored.tauntedRounds = snapshot.tauntedRounds;
  } else {
    delete restored.tauntedRounds;
  }
  if (typeof snapshot.encoreRounds === 'number') {
    restored.encoreRounds = snapshot.encoreRounds;
  } else {
    delete restored.encoreRounds;
  }
  if (typeof snapshot.perishSongRounds === 'number') {
    restored.perishSongRounds = snapshot.perishSongRounds;
  } else {
    delete restored.perishSongRounds;
  }

  return {
    reverted: true,
    restoredFromSnapshot: true,
    updatedPokemon: restored,
    transform: nextTransform,
    messageIt: isFainted
      ? `${pokemon.nickname} è svenuto durante la Megaevoluzione e ritorna alla sua forma originale privo di sensi (0 PS; Volontà, Stati e Danni Letali precedenti ripristinati).`
      : `${pokemon.nickname} termina la Megaevoluzione e torna allo stato base precedente (PS, Volontà, Stati e Danni Letali ripristinati).`,
  };
}

export function maintainMegaEvolution(
  trainer: Trainer,
  current?: ActiveTransformation,
  pokemon?: PokemonInstance,
): {
  maintained: boolean;
  updatedTrainer: Trainer;
  updatedPokemon?: PokemonInstance;
  transform: ActiveTransformation;
  messageIt: string;
} {
  if (current?.kind !== 'mega') {
    return {
      maintained: false,
      updatedTrainer: trainer,
      ...(pokemon ? { updatedPokemon: pokemon } : {}),
      transform: current ?? createEmptyTransformation(),
      messageIt: 'Nessuna Megaevoluzione attiva.',
    };
  }
  const charges = trainer.megaCharges ?? MAX_MEGA_KEYSTONE_CHARGES;
  if (charges <= 0) {
    const reverted = revertMegaEvolution(pokemon, current);
    return {
      maintained: false,
      updatedTrainer: trainer,
      ...(reverted.updatedPokemon
        ? { updatedPokemon: reverted.updatedPokemon }
        : {}),
      transform: reverted.transform,
      messageIt: reverted.restoredFromSnapshot
        ? `Cariche Mega esaurite: ${reverted.messageIt}`
        : 'Cariche Mega esaurite: la Megaevoluzione termina!',
    };
  }
  const nextCharges = charges - 1;
  return {
    maintained: true,
    updatedTrainer: { ...trainer, megaCharges: nextCharges },
    ...(pokemon ? { updatedPokemon: pokemon } : {}),
    transform: current,
    messageIt: `Megaevoluzione mantenuta (−1 carica, restano ${nextCharges}/10).`,
  };
}

// ---------------------------------------------------------------------------
// Dynamax & Gigamax (Corebook 3.0 ITA pp. 616-619)
// ---------------------------------------------------------------------------

export interface ActivateDynamaxOptions {
  dynamaxUsedInBattle?: boolean;
  battlefield?: BattlefieldState & BattleTransformationLimitState;
  trainerId?: string;
  allowFree?: boolean;
}

export function activateDynamax(
  pokemon: PokemonInstance,
  _species: PokemonSpecies,
  _defenseMode: DefenseRuleMode,
  isGigamax = false,
  current?: ActiveTransformation,
  options: ActivateDynamaxOptions = {},
): {
  ok: boolean;
  updatedPokemon: PokemonInstance;
  transform: ActiveTransformation;
  hpBonus: number;
  warningIt?: string;
  messageIt: string;
} {
  if (pokemon.currentHp <= 0) {
    return {
      ok: false,
      updatedPokemon: pokemon,
      transform: current ?? createEmptyTransformation(),
      hpBonus: 0,
      messageIt: `${pokemon.nickname} è svenuto (0 PS) e non può attivare ${isGigamax ? 'Gigamax' : 'Dynamax'}.`,
    };
  }
  if (current?.kind === 'dynamax' || current?.kind === 'gigamax') {
    return {
      ok: false,
      updatedPokemon: pokemon,
      transform: current,
      hpBonus: 0,
      messageIt: `${pokemon.nickname} è già in forma ${current.kind === 'gigamax' ? 'Gigamax' : 'Dynamax'}.`,
    };
  }
  const dynamaxAlreadyUsedInBattle = resolveBattleWideFlag(
    options.dynamaxUsedInBattle,
    options.battlefield?.dynamaxUsedInBattle,
    options.battlefield?.dynamaxUsedByTrainerId,
    options.trainerId,
  );
  if (dynamaxAlreadyUsedInBattle && !options.allowFree) {
    const warn =
      'Dynamax/Gigamax già utilizzato in questa lotta (massimo 1 Pokémon per Allenatore per lotta [p. 616]; attiva Override Master per procedere comunque).';
    return {
      ok: false,
      updatedPokemon: pokemon,
      transform: current ?? createEmptyTransformation(),
      hpBonus: 0,
      warningIt: warn,
      messageIt: warn,
    };
  }
  const warningIt =
    dynamaxAlreadyUsedInBattle && options.allowFree
      ? 'Avviso: Dynamax/Gigamax già utilizzato in questa lotta — consentito tramite Override Master [p. 616].'
      : undefined;
  const hpBonus = isGigamax ? GIGAMAX_EXTRA_HP : DYNAMAX_EXTRA_HP;
  const kind: TransformationKind = isGigamax ? 'gigamax' : 'dynamax';
  return {
    ok: true,
    updatedPokemon: {
      ...pokemon,
      dynamaxExtraHp: hpBonus,
    },
    transform: {
      ...(current ?? createEmptyTransformation()),
      kind,
      roundsRemaining: DYNAMAX_DURATION_ROUNDS,
      dynamaxHpBonus: hpBonus,
    },
    hpBonus,
    ...(warningIt ? { warningIt } : {}),
    messageIt: isGigamax
      ? `${pokemon.nickname} attiva Gigamax! (+${hpBonus} PS extra, +2 For/Spe/Des/Dif/Dif.Sp, durata 3 Round, +2 Precisione e +2 Danni alle Mosse Max).`
      : `${pokemon.nickname} attiva Dynamax! (+${hpBonus} PS extra, durata 3 Round, +2 Precisione e +2 Danni alle Mosse Max).`,
  };
}

export function tickTransformationEndOfRound(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  defenseMode: DefenseRuleMode,
  current?: ActiveTransformation,
): {
  updatedPokemon: PokemonInstance;
  transform: ActiveTransformation;
  eventIt: string | null;
} {
  if (!current || (current.kind !== 'dynamax' && current.kind !== 'gigamax')) {
    return {
      updatedPokemon: pokemon,
      transform: current ?? createEmptyTransformation(),
      eventIt: null,
    };
  }
  const nextRounds = (current.roundsRemaining ?? 1) - 1;
  if (nextRounds <= 0) {
    const derived = calculateBaseStats(pokemon, species, defenseMode);
    const updatedPokemon: PokemonInstance = { ...pokemon };
    if (typeof pokemon.dynamaxExtraHp === 'number') {
      delete updatedPokemon.dynamaxExtraHp;
      if (updatedPokemon.currentHp > derived.maxHp) {
        updatedPokemon.currentHp = derived.maxHp;
      }
    } else if (updatedPokemon.currentHp > derived.maxHp) {
      // Legacy save compatibility: old saves added dynamaxHpBonus directly to currentHp.
      // Clamp back to derived.maxHp without subtracting bonusToRemove from regular HP.
      updatedPokemon.currentHp = derived.maxHp;
    }
    const nextTransform: ActiveTransformation = {
      ...current,
      kind: 'none',
    };
    delete nextTransform.roundsRemaining;
    delete nextTransform.dynamaxHpBonus;
    delete nextTransform.maxMoveUsedThisRound;
    return {
      updatedPokemon,
      transform: nextTransform,
      eventIt: `${pokemon.nickname} torna alle dimensioni normali (fine ${current.kind === 'gigamax' ? 'Gigamax' : 'Dynamax'}).`,
    };
  }
  const nextTransform: ActiveTransformation = {
    ...current,
    roundsRemaining: nextRounds,
  };
  delete nextTransform.maxMoveUsedThisRound;
  return {
    updatedPokemon: pokemon,
    transform: nextTransform,
    eventIt: `${pokemon.nickname}: ${current.kind === 'gigamax' ? 'Gigamax' : 'Dynamax'} ancora attivo (${nextRounds} Round rimasti).`,
  };
}

function clearDynamaxHpFromPokemon(
  pokemon: PokemonInstance,
  species?: PokemonSpecies,
  defenseMode?: DefenseRuleMode,
): PokemonInstance {
  const hasExtraHp = typeof pokemon.dynamaxExtraHp === 'number';
  const maxHp =
    species && defenseMode
      ? calculateBaseStats(pokemon, species, defenseMode).maxHp
      : undefined;
  const needsClamp = maxHp !== undefined && pokemon.currentHp > maxHp;
  if (!hasExtraHp && !needsClamp) {
    return pokemon;
  }
  const updated: PokemonInstance = { ...pokemon };
  if (hasExtraHp) {
    delete updated.dynamaxExtraHp;
  }
  if (needsClamp && maxHp !== undefined) {
    updated.currentHp = maxHp;
  }
  return updated;
}

export interface ReconcileTransformationsOnSwitchParams {
  transformsByRefId?: Record<string, ActiveTransformation | null>;
  outgoingRefId?: string | null;
  outgoingTransform?: ActiveTransformation | null;
  outgoingPokemon?: PokemonInstance;
  outgoingSpecies?: PokemonSpecies;
  defenseMode?: DefenseRuleMode;
  incomingRefId?: string | null;
  explicitIncomingTransform?: ActiveTransformation | null;
}

export interface ReconcileTransformationsOnSwitchResult {
  transformsByRefId: Record<string, ActiveTransformation | null> | undefined;
  incomingTransform: ActiveTransformation | null;
  updatedOutgoingPokemon?: PokemonInstance;
  endedMaxKind?: 'dynamax' | 'gigamax';
  eventIt: string | null;
}

/**
 * Shared pure lifecycle helper for switching Pokémon out/in
 * (Corebook v3.0 ITA [p. 616, 622, 624]):
 * - Mega Evolution (with `megaBaseSnapshot`) and Terastallization persist in
 *   `transformsByRefId` across switches and are restored when switching back in.
 * - Dynamax and Gigamax end immediately on switch-out, clearing `dynamaxExtraHp`,
 *   clamping `currentHp` to `derived.maxHp`, and removing Max state from
 *   `transformsByRefId`.
 */
export function reconcileTransformationsOnSwitch(
  params: ReconcileTransformationsOnSwitchParams,
): ReconcileTransformationsOnSwitchResult {
  const nextTransformsByRefId: Record<string, ActiveTransformation | null> = {
    ...(params.transformsByRefId ?? {}),
  };
  let updatedOutgoingPokemon = params.outgoingPokemon;
  let endedMaxKind: 'dynamax' | 'gigamax' | undefined;
  let eventIt: string | null = null;

  if (params.outgoingRefId) {
    const resolvedOutgoing =
      nextTransformsByRefId[params.outgoingRefId] ??
      params.outgoingTransform ??
      null;

    if (
      resolvedOutgoing?.kind === 'dynamax' ||
      resolvedOutgoing?.kind === 'gigamax'
    ) {
      endedMaxKind = resolvedOutgoing.kind;
      delete nextTransformsByRefId[params.outgoingRefId];
      if (updatedOutgoingPokemon) {
        updatedOutgoingPokemon = clearDynamaxHpFromPokemon(
          updatedOutgoingPokemon,
          params.outgoingSpecies,
          params.defenseMode,
        );
      }
      const label = endedMaxKind === 'gigamax' ? 'Gigamax' : 'Dynamax';
      eventIt = `${updatedOutgoingPokemon?.nickname ?? 'Il Pokémon'} torna alle dimensioni normali al cambio (fine ${label}).`;
    } else if (
      resolvedOutgoing?.kind === 'mega' ||
      resolvedOutgoing?.kind === 'terastallize'
    ) {
      // Preserve Mega (including megaBaseSnapshot) and Terastallization on bench
      nextTransformsByRefId[params.outgoingRefId] = resolvedOutgoing;
    } else {
      if (
        updatedOutgoingPokemon &&
        typeof updatedOutgoingPokemon.dynamaxExtraHp === 'number'
      ) {
        updatedOutgoingPokemon = clearDynamaxHpFromPokemon(
          updatedOutgoingPokemon,
          params.outgoingSpecies,
          params.defenseMode,
        );
      }
      if (
        resolvedOutgoing === null ||
        (resolvedOutgoing.kind === 'none' && !resolvedOutgoing.zMoveUsed)
      ) {
        delete nextTransformsByRefId[params.outgoingRefId];
      }
    }
  }

  const normalizedMap =
    Object.keys(nextTransformsByRefId).length > 0
      ? nextTransformsByRefId
      : undefined;

  const incomingTransform =
    params.explicitIncomingTransform ??
    (params.incomingRefId
      ? (normalizedMap?.[params.incomingRefId] ?? null)
      : null);

  return {
    transformsByRefId: normalizedMap,
    incomingTransform,
    ...(updatedOutgoingPokemon ? { updatedOutgoingPokemon } : {}),
    ...(endedMaxKind ? { endedMaxKind } : {}),
    eventIt,
  };
}

export interface ReconcileTransformationOnFaintResult {
  updatedPokemon: PokemonInstance;
  transform: ActiveTransformation | null;
  removeFromMap: boolean;
  changed: boolean;
  endedMaxKind?: 'dynamax' | 'gigamax';
  eventIt: string | null;
}

/**
 * Shared pure lifecycle helper for fainted Pokémon (`currentHp <= 0`)
 * (Corebook v3.0 ITA [p. 616, 622, 624]):
 * - Dynamax and Gigamax end immediately on fainting, clearing `dynamaxExtraHp`,
 *   clamping `currentHp` to `derived.maxHp`, and removing Max state from
 *   `transformsByRefId`.
 * - Mega Evolution (with `megaBaseSnapshot`) and Terastallization are retained.
 */
export function reconcileTransformationOnFaint(
  pokemon: PokemonInstance,
  species?: PokemonSpecies,
  defenseMode?: DefenseRuleMode,
  current?: ActiveTransformation | null,
): ReconcileTransformationOnFaintResult {
  if (pokemon.currentHp > 0) {
    return {
      updatedPokemon: pokemon,
      transform: current ?? null,
      removeFromMap: false,
      changed: false,
      eventIt: null,
    };
  }

  if (current?.kind === 'dynamax' || current?.kind === 'gigamax') {
    const updatedPokemon = clearDynamaxHpFromPokemon(
      pokemon,
      species,
      defenseMode,
    );
    const label = current.kind === 'gigamax' ? 'Gigamax' : 'Dynamax';
    return {
      updatedPokemon,
      transform: null,
      removeFromMap: true,
      changed: true,
      endedMaxKind: current.kind,
      eventIt: `${pokemon.nickname} torna alle dimensioni normali (svenuto, fine ${label}).`,
    };
  }

  if (current?.kind === 'mega' || current?.kind === 'terastallize') {
    return {
      updatedPokemon: pokemon,
      transform: current,
      removeFromMap: false,
      changed: false,
      eventIt: null,
    };
  }

  if (typeof pokemon.dynamaxExtraHp === 'number') {
    const updatedPokemon = clearDynamaxHpFromPokemon(
      pokemon,
      species,
      defenseMode,
    );
    return {
      updatedPokemon,
      transform: current ?? null,
      removeFromMap: false,
      changed: updatedPokemon !== pokemon,
      eventIt: null,
    };
  }

  return {
    updatedPokemon: pokemon,
    transform: current ?? null,
    removeFromMap: false,
    changed: false,
    eventIt: null,
  };
}

export function getDynamaxMoveNameIt(
  moveType: PokemonType,
  category: MoveCategory,
): string {
  if (category === 'Support') return 'Dynabarriera';
  const map: Record<PokemonType, string> = {
    Normal: 'Dynattacco',
    Fire: 'Dynafiammata',
    Water: 'Dynaflusso',
    Grass: 'Dynaflora',
    Electric: 'Dynasaetta',
    Ice: 'Dynagelo',
    Fight: 'Dynapugno',
    Poison: 'Dynacorrosione',
    Ground: 'Dynasisma',
    Flying: 'Dynajet',
    Psychic: 'Dynapsiche',
    Bug: 'Dynainsetto',
    Rock: 'Dynamacigno',
    Ghost: 'Dynavuoto',
    Dragon: 'Dynadragone',
    Dark: 'Dynatenebre',
    Steel: 'Dynametallo',
    Fairy: 'Dynafata',
  };
  return map[moveType] ?? `Dyna-${moveType}`;
}

// ---------------------------------------------------------------------------
// Teracristallizzazione (Corebook 3.0 ITA p. 624)
// ---------------------------------------------------------------------------

export interface ActivateTerastallizeOptions {
  pokemon?: PokemonInstance;
  trainer?: Trainer;
  teraUsedInBattle?: boolean;
  battlefield?: BattlefieldState & BattleTransformationLimitState;
  trainerId?: string;
  allowFree?: boolean;
}

export function activateTerastallize(
  teraType: PokemonType,
  current?: ActiveTransformation,
  options: ActivateTerastallizeOptions = {},
): {
  ok: boolean;
  transform: ActiveTransformation;
  updatedPokemon?: PokemonInstance;
  updatedTrainer?: Trainer;
  willSpent: number;
  temporaryMoveIds: string[];
  warningIt?: string;
  messageIt: string;
} {
  if (options.pokemon && options.pokemon.currentHp <= 0) {
    return {
      ok: false,
      transform: current ?? createEmptyTransformation(),
      updatedPokemon: options.pokemon,
      ...(options.trainer ? { updatedTrainer: options.trainer } : {}),
      willSpent: 0,
      temporaryMoveIds: [],
      messageIt: `${options.pokemon.nickname} è svenuto (0 PS) e non può Teracristallizzare.`,
    };
  }

  const teraAlreadyUsedInBattle = resolveBattleWideFlag(
    options.teraUsedInBattle,
    options.battlefield?.teraUsedInBattle,
    options.battlefield?.teraUsedByTrainerId,
    options.trainerId,
  );
  if (teraAlreadyUsedInBattle && !options.allowFree) {
    const warn =
      'Teracristallizzazione già utilizzata in questa lotta (massimo 1 Pokémon per Allenatore per lotta [p. 624]; attiva Override Master per procedere comunque).';
    return {
      ok: false,
      transform: current ?? createEmptyTransformation(),
      ...(options.pokemon ? { updatedPokemon: options.pokemon } : {}),
      ...(options.trainer ? { updatedTrainer: options.trainer } : {}),
      willSpent: 0,
      temporaryMoveIds: [],
      warningIt: warn,
      messageIt: warn,
    };
  }

  const hasActor = Boolean(options.pokemon || options.trainer);
  let willSpent = 0;
  const warnings: string[] = [];
  if (teraAlreadyUsedInBattle && options.allowFree) {
    warnings.push(
      'Avviso: Teracristallizzazione già utilizzata in questa lotta — consentita tramite Override Master [p. 624].',
    );
  }
  let updatedPokemon = options.pokemon;
  let updatedTrainer = options.trainer;

  if (options.pokemon) {
    const currentWill = options.pokemon.currentWill ?? 0;
    if (currentWill <= 0) {
      if (!options.allowFree) {
        const warn =
          'Avviso: Volontà del Pokémon a 0 (serve 1 Punto Volontà per Teracristallizzare; attiva Override Master per procedere comunque).';
        return {
          ok: false,
          transform: current ?? createEmptyTransformation(),
          updatedPokemon: options.pokemon,
          ...(options.trainer ? { updatedTrainer: options.trainer } : {}),
          willSpent: 0,
          temporaryMoveIds: [],
          warningIt: warn,
          messageIt: warn,
        };
      }
      warnings.push(
        'Avviso: Volontà a 0 — Teracristallizzazione consentita tramite Override Master.',
      );
    } else if (!options.allowFree) {
      willSpent = TERA_WILL_COST;
      updatedPokemon = {
        ...options.pokemon,
        currentWill: Math.max(0, currentWill - willSpent),
      };
    }
  } else if (options.trainer) {
    const currentWill = resolveTrainerCurrentWill(options.trainer);
    if (currentWill <= 0) {
      if (!options.allowFree) {
        const warn =
          'Avviso: Volontà Allenatore a 0 (serve 1 Punto Volontà per Teracristallizzare; attiva Override Master per procedere comunque).';
        return {
          ok: false,
          transform: current ?? createEmptyTransformation(),
          updatedTrainer: options.trainer,
          willSpent: 0,
          temporaryMoveIds: [],
          warningIt: warn,
          messageIt: warn,
        };
      }
      warnings.push(
        'Avviso: Volontà a 0 — Teracristallizzazione consentita tramite Override Master.',
      );
    } else if (!options.allowFree) {
      willSpent = TERA_WILL_COST;
      updatedTrainer = {
        ...options.trainer,
        currentWill: Math.max(0, currentWill - willSpent),
      };
    }
  }

  const warningIt = warnings.length > 0 ? warnings.join(' ') : undefined;

  const transform: ActiveTransformation = {
    ...(current ?? createEmptyTransformation()),
    kind: 'terastallize',
    teraType,
    teraFirstMoveUsed: false,
  };

  const costNote = !hasActor
    ? ''
    : options.allowFree
      ? ' (Override Master, 0 Volontà spese)'
      : ' (−1 Volontà)';

  return {
    ok: true,
    transform,
    ...(updatedPokemon ? { updatedPokemon } : {}),
    ...(updatedTrainer ? { updatedTrainer } : {}),
    willSpent,
    temporaryMoveIds: [TERA_BLAST_MOVE_ID],
    ...(warningIt ? { warningIt } : {}),
    messageIt: `Teracristallizzazione attivata${costNote}! Tipo difensivo cambiato in ${teraType} (STAB nativo + Tipo Tera; +5 dadi alla 1ª mossa di Tipo Tera nativo o +3 dadi alla 1ª mossa se non nativo, +2 dadi alle mosse successive; Tera vs Tera = Super Efficace; accesso temporaneo a Terascoppio).`,
  };
}

export interface ShouldConsumeTeraFirstMoveContext {
  attackerTransform?: ActiveTransformation;
  attackerSpecies?: PokemonSpecies;
  effectiveAttackerTypes?: PokemonType[];
  move?: Pick<MoveData, 'category' | 'type'>;
  effectiveMoveType?: PokemonType;
}

export function shouldConsumeTeraFirstMove(
  context: ShouldConsumeTeraFirstMoveContext = {},
): boolean {
  const {
    attackerTransform,
    attackerSpecies,
    effectiveAttackerTypes,
    move,
    effectiveMoveType,
  } = context;
  if (
    !attackerTransform ||
    attackerTransform.kind !== 'terastallize' ||
    attackerTransform.teraFirstMoveUsed
  ) {
    return false;
  }
  const teraType = attackerTransform.teraType;
  if (!teraType || !move || move.category === 'Support') {
    return false;
  }
  const baseAttackerTypes =
    effectiveAttackerTypes ?? attackerSpecies?.types ?? [];
  const teraMatchesBaseType = baseAttackerTypes.includes(teraType);
  const moveType = effectiveMoveType ?? move.type;
  return !teraMatchesBaseType || moveType === teraType;
}

export function markTeraFirstMoveUsed(
  current?: ActiveTransformation,
): ActiveTransformation {
  if (!current || current.kind !== 'terastallize') {
    return current ?? createEmptyTransformation();
  }
  return {
    ...current,
    teraFirstMoveUsed: true,
  };
}

// ---------------------------------------------------------------------------
// Mosse Z (Corebook 3.0 ITA pp. 626-627)
// ---------------------------------------------------------------------------

export const Z_MOVE_REPEAT_WILL_COST = 3;

export interface ActivateZMoveOptions {
  trainer?: Trainer;
  pokemon?: PokemonInstance;
  zMoveUsedToday?: boolean;
  zMoveUsedInBattle?: boolean;
  battlefield?: BattlefieldState & BattleTransformationLimitState;
  trainerId?: string;
  allowFree?: boolean;
}

export interface ActivateZMoveResult {
  ok: boolean;
  transform: ActiveTransformation;
  updatedTrainer?: Trainer;
  updatedPokemon?: PokemonInstance;
  trainerWillSpent: number;
  pokemonWillSpent: number;
  isDailyRepeat: boolean;
  warningIt?: string;
  messageIt: string;
}

/**
 * Pure Z-Move activation helper (Corebook v3.0 ITA [p. 626]):
 * - First Z-Move of the day costs 0 Will Points.
 * - Repeating a Z-Move on the same in-game day costs 3 Will Points for BOTH
 *   Trainer and Pokémon.
 * - Enforces 1 Z-Crystal resonance per battle (`zMoveUsed`) unless `allowFree`
 *   Master override is enabled.
 */
export function activateZMove(
  current?: ActiveTransformation,
  options: ActivateZMoveOptions = {},
): ActivateZMoveResult {
  const isDailyRepeat = Boolean(options.zMoveUsedToday);
  const baseTransform = current ?? createEmptyTransformation();

  if (options.pokemon && options.pokemon.currentHp <= 0) {
    return {
      ok: false,
      transform: baseTransform,
      ...(options.trainer ? { updatedTrainer: options.trainer } : {}),
      updatedPokemon: options.pokemon,
      trainerWillSpent: 0,
      pokemonWillSpent: 0,
      isDailyRepeat,
      messageIt: `${options.pokemon.nickname} è svenuto (0 PS) e non può usare una Mossa Z.`,
    };
  }

  const zAlreadyUsedInBattle =
    Boolean(current?.zMoveUsed) ||
    resolveBattleWideFlag(
      options.zMoveUsedInBattle,
      options.battlefield?.zMoveUsedInBattle,
      options.battlefield?.zMoveUsedByTrainerId,
      options.trainerId,
    );

  if (zAlreadyUsedInBattle && !options.allowFree) {
    const warn =
      'Mossa Z già utilizzata in questa lotta (massimo 1 Cristallo Z per lotta [p. 626]; attiva Override Master per procedere comunque).';
    return {
      ok: false,
      transform: baseTransform,
      ...(options.trainer ? { updatedTrainer: options.trainer } : {}),
      ...(options.pokemon ? { updatedPokemon: options.pokemon } : {}),
      trainerWillSpent: 0,
      pokemonWillSpent: 0,
      isDailyRepeat,
      warningIt: warn,
      messageIt: warn,
    };
  }

  const nextTransform: ActiveTransformation = {
    ...baseTransform,
    zMoveUsed: true,
  };

  if (!isDailyRepeat) {
    const warningIt =
      zAlreadyUsedInBattle && options.allowFree
        ? 'Avviso: Mossa Z già utilizzata in questa lotta — consentita tramite Override Master [p. 626].'
        : undefined;
    return {
      ok: true,
      transform: nextTransform,
      ...(options.trainer ? { updatedTrainer: options.trainer } : {}),
      ...(options.pokemon ? { updatedPokemon: options.pokemon } : {}),
      trainerWillSpent: 0,
      pokemonWillSpent: 0,
      isDailyRepeat: false,
      ...(warningIt ? { warningIt } : {}),
      messageIt: options.allowFree
        ? 'Mossa Z attivata (Override Master, 0 Punti Volontà spesi)!'
        : 'Mossa Z attivata! (1° utilizzo giornaliero: 0 Punti Volontà spesi [p. 626]).',
    };
  }

  const trainerCurrentWill = options.trainer
    ? resolveTrainerCurrentWill(options.trainer)
    : undefined;
  const pokemonCurrentWill = options.pokemon
    ? (options.pokemon.currentWill ?? 0)
    : undefined;

  const trainerInsufficient =
    typeof trainerCurrentWill === 'number' &&
    trainerCurrentWill < Z_MOVE_REPEAT_WILL_COST;
  const pokemonInsufficient =
    typeof pokemonCurrentWill === 'number' &&
    pokemonCurrentWill < Z_MOVE_REPEAT_WILL_COST;
  const insufficientWill = trainerInsufficient || pokemonInsufficient;

  if (insufficientWill && !options.allowFree) {
    const warn =
      'Avviso: Punti Volontà insufficienti per ripetere una Mossa Z oggi (servono 3 Punti Volontà sia all’Allenatore sia al Pokémon [p. 626]; attiva Override Master per procedere comunque).';
    return {
      ok: false,
      transform: baseTransform,
      ...(options.trainer ? { updatedTrainer: options.trainer } : {}),
      ...(options.pokemon ? { updatedPokemon: options.pokemon } : {}),
      trainerWillSpent: 0,
      pokemonWillSpent: 0,
      isDailyRepeat: true,
      warningIt: warn,
      messageIt: warn,
    };
  }

  if (options.allowFree) {
    const baseRepeatWarning = insufficientWill
      ? 'Avviso: Punti Volontà insufficienti (< 3) — ripetizione giornaliera Mossa Z consentita tramite Override Master [p. 626].'
      : 'Avviso: ripetizione giornaliera Mossa Z consentita tramite Override Master (0 Punti Volontà spesi) [p. 626].';
    const warningIt = zAlreadyUsedInBattle
      ? `Avviso: Mossa Z già utilizzata in questa lotta — ${baseRepeatWarning}`
      : baseRepeatWarning;
    return {
      ok: true,
      transform: nextTransform,
      ...(options.trainer ? { updatedTrainer: options.trainer } : {}),
      ...(options.pokemon ? { updatedPokemon: options.pokemon } : {}),
      trainerWillSpent: 0,
      pokemonWillSpent: 0,
      isDailyRepeat: true,
      warningIt,
      messageIt:
        'Mossa Z attivata (ripetizione giornaliera con Override Master, 0 Punti Volontà spesi)!',
    };
  }

  const trainerWillSpent = options.trainer ? Z_MOVE_REPEAT_WILL_COST : 0;
  const pokemonWillSpent = options.pokemon ? Z_MOVE_REPEAT_WILL_COST : 0;
  const updatedTrainer =
    options.trainer && typeof trainerCurrentWill === 'number'
      ? {
          ...options.trainer,
          currentWill: Math.max(0, trainerCurrentWill - trainerWillSpent),
        }
      : options.trainer;
  const updatedPokemon =
    options.pokemon && typeof pokemonCurrentWill === 'number'
      ? {
          ...options.pokemon,
          currentWill: Math.max(0, pokemonCurrentWill - pokemonWillSpent),
        }
      : options.pokemon;

  const warningIt =
    'Avviso: ripetizione giornaliera Mossa Z — spesi 3 Punti Volontà sia dall’Allenatore sia dal Pokémon [p. 626].';
  return {
    ok: true,
    transform: nextTransform,
    ...(updatedTrainer ? { updatedTrainer } : {}),
    ...(updatedPokemon ? { updatedPokemon } : {}),
    trainerWillSpent,
    pokemonWillSpent,
    isDailyRepeat: true,
    warningIt,
    messageIt:
      'Mossa Z attivata (ripetizione giornaliera: −3 Punti Volontà Allenatore e −3 Punti Volontà Pokémon [p. 626])!',
  };
}

export function getZMoveDamageBonusDice(
  pokemon: Pick<PokemonInstance, 'happiness' | 'loyalty'>,
): number {
  const happiness = Math.max(0, pokemon.happiness ?? 0);
  const loyalty = Math.max(0, pokemon.loyalty ?? 0);
  return happiness + loyalty;
}

// ---------------------------------------------------------------------------
// Unified Combat Transformation & Stat Cap Resolver
// (Corebook 3.0 ITA pp. 31, 79, 615-619, 622, 624, 626-627)
// ---------------------------------------------------------------------------

export interface CombatStatCapOptions {
  rank?: RankId;
  attributeLimitBonus?: number;
  transform?: ActiveTransformation;
  speciesId?: string;
  baseCap?: number;
}

export function resolveCombatStatCap(
  options: CombatStatCapOptions = {},
): number {
  if (
    options.transform?.kind === 'mega' ||
    isAlreadyMegaSpeciesId(options.speciesId)
  ) {
    return Number.POSITIVE_INFINITY;
  }
  const baseCap = options.baseCap ?? MAX_COMBAT_STAT;
  const rankBonus =
    options.attributeLimitBonus ??
    (options.rank ? getRankConfig(options.rank).attributeLimitBonus : 0);
  return baseCap + rankBonus;
}

export interface TransformationCombatContext {
  attacker?: PokemonInstance;
  attackerSpecies?: PokemonSpecies;
  defender?: PokemonInstance;
  defenderSpecies?: PokemonSpecies;
  move?: MoveData;
  effectiveMoveType?: PokemonType;
  attackerTransform?: ActiveTransformation;
  defenderTransform?: ActiveTransformation;
  useZMove?: boolean;
  effectiveAttackerTypes?: PokemonType[];
}

export interface TransformationCombatModifiers {
  attackerStrengthBonus: number;
  attackerSpecialBonus: number;
  attackerDexterityBonus: number;
  defenderDefenseBonus: number;
  defenderSpDefenseBonus: number;
  defenderDexterityBonus: number;
  accuracyBonusDice: number;
  dynamaxDamageBonusDice: number;
  teraDamageBonusDice: number;
  zMoveDamageBonusDice: number;
  totalDamageBonusDice: number;
  teraMatchesBaseType: boolean;
  teraIsFirstMove: boolean;
  teraVsTeraSuperEffective: boolean;
  temporaryMoveIds: string[];
  attackerStatCap: number;
  defenderStatCap: number;
  notesIt: string[];
}

export function resolveTransformationCombatModifiers(
  context: TransformationCombatContext = {},
): TransformationCombatModifiers {
  const {
    attacker,
    attackerSpecies,
    defender,
    defenderSpecies,
    move,
    effectiveMoveType,
    attackerTransform,
    defenderTransform,
    useZMove = false,
    effectiveAttackerTypes,
  } = context;

  const isSupportMove = move?.category === 'Support';
  const moveType = effectiveMoveType ?? move?.type;
  const notesIt: string[] = [];

  // 1. Dynamic Combat Stat Caps (Champion +2 [p. 31, 79]; Mega uncapped [p. 622])
  const attackerStatCap = resolveCombatStatCap({
    rank: attacker?.rank,
    transform: attackerTransform,
    speciesId: attackerSpecies?.id ?? attacker?.speciesId,
  });
  const defenderStatCap = resolveCombatStatCap({
    rank: defender?.rank,
    transform: defenderTransform,
    speciesId: defenderSpecies?.id ?? defender?.speciesId,
  });

  // 2. Gigamax +2 Combat Stats (Strength, Special, Dexterity, Defense, Sp.Def) [p. 616-619]
  const isAttackerGigamax = attackerTransform?.kind === 'gigamax';
  const isDefenderGigamax = defenderTransform?.kind === 'gigamax';
  const attackerStrengthBonus = isAttackerGigamax ? GIGAMAX_COMBAT_STAT_BONUS : 0;
  const attackerSpecialBonus = isAttackerGigamax ? GIGAMAX_COMBAT_STAT_BONUS : 0;
  const attackerDexterityBonus = isAttackerGigamax ? GIGAMAX_COMBAT_STAT_BONUS : 0;
  const defenderDefenseBonus = isDefenderGigamax ? GIGAMAX_COMBAT_STAT_BONUS : 0;
  const defenderSpDefenseBonus = isDefenderGigamax ? GIGAMAX_COMBAT_STAT_BONUS : 0;
  const defenderDexterityBonus = isDefenderGigamax ? GIGAMAX_COMBAT_STAT_BONUS : 0;

  if (isAttackerGigamax) {
    notesIt.push('Gigamax: +2 For/Spe/Des');
  }
  if (isDefenderGigamax) {
    notesIt.push('Gigamax difensore: +2 Dif/Dif.Sp/Des');
  }

  // 3. Dynamax / Gigamax Max Moves: +2 Accuracy & +2 Damage on non-Support moves [p. 616-619]
  const isAttackerMax =
    attackerTransform?.kind === 'dynamax' || attackerTransform?.kind === 'gigamax';
  const accuracyBonusDice =
    isAttackerMax && !isSupportMove ? DYNAMAX_ACCURACY_BONUS_DICE : 0;
  const dynamaxDamageBonusDice =
    isAttackerMax && !isSupportMove ? DYNAMAX_DAMAGE_BONUS_DICE : 0;

  if (accuracyBonusDice > 0) {
    notesIt.push(`Mossa Max: +${accuracyBonusDice} Precisione`);
  }
  if (dynamaxDamageBonusDice > 0) {
    notesIt.push(`Mossa Max: +${dynamaxDamageBonusDice} Danni`);
  }

  // 4. Teracristallizzazione [p. 624]
  const isAttackerTera = attackerTransform?.kind === 'terastallize';
  const isDefenderTera = defenderTransform?.kind === 'terastallize';
  const teraType = isAttackerTera ? attackerTransform?.teraType : undefined;
  const baseAttackerTypes =
    effectiveAttackerTypes ?? attackerSpecies?.types ?? [];
  const teraMatchesBaseType = Boolean(
    teraType && baseAttackerTypes.includes(teraType),
  );
  const teraIsFirstMove = !attackerTransform?.teraFirstMoveUsed;

  let teraDamageBonusDice = 0;
  if (isAttackerTera && !isSupportMove && teraType) {
    if (teraIsFirstMove) {
      if (teraMatchesBaseType) {
        if (moveType === teraType) {
          teraDamageBonusDice = TERA_FIRST_MATCHING_BONUS_DICE;
        }
      } else {
        teraDamageBonusDice = TERA_FIRST_NON_MATCHING_BONUS_DICE;
      }
    } else {
      teraDamageBonusDice = TERA_SUBSEQUENT_BONUS_DICE;
    }
    if (teraDamageBonusDice > 0) {
      notesIt.push(
        `Tera (${teraType}): +${teraDamageBonusDice} dadi${
          teraIsFirstMove
            ? teraMatchesBaseType
              ? ' (1ª mossa tipo nativo)'
              : ' (1ª mossa tipo non nativo)'
            : ' (mosse successive)'
        }`,
      );
    }
  }

  const teraVsTeraSuperEffective = Boolean(
    isAttackerTera && isDefenderTera && !isSupportMove,
  );
  if (teraVsTeraSuperEffective) {
    notesIt.push('Tera vs Tera: Super Efficace (+1)');
  }
  const temporaryMoveIds = isAttackerTera ? [TERA_BLAST_MOVE_ID] : [];

  // 5. Mosse Z: +Felicità + Lealtà damage dice [p. 626-627]
  const zMoveDamageBonusDice =
    useZMove && !isSupportMove && attacker
      ? getZMoveDamageBonusDice(attacker)
      : 0;
  if (zMoveDamageBonusDice > 0) {
    notesIt.push(`Mossa Z: +${zMoveDamageBonusDice} dadi (Felicità + Lealtà)`);
  }

  const totalDamageBonusDice =
    dynamaxDamageBonusDice + teraDamageBonusDice + zMoveDamageBonusDice;

  return {
    attackerStrengthBonus,
    attackerSpecialBonus,
    attackerDexterityBonus,
    defenderDefenseBonus,
    defenderSpDefenseBonus,
    defenderDexterityBonus,
    accuracyBonusDice,
    dynamaxDamageBonusDice,
    teraDamageBonusDice,
    zMoveDamageBonusDice,
    totalDamageBonusDice,
    teraMatchesBaseType,
    teraIsFirstMove,
    teraVsTeraSuperEffective,
    temporaryMoveIds,
    attackerStatCap,
    defenderStatCap,
    notesIt,
  };
}

export function getZMoveMaxEffects(rank: RankId): number {
  switch (rank) {
    case 'starter':
    case 'rookie':
      return 1;
    case 'standard':
      return 2;
    case 'advanced':
      return 3;
    case 'expert':
      return 4;
    case 'ace':
      return 5;
    case 'master':
    case 'champion':
      return 6;
  }
}

// ---------------------------------------------------------------------------
// Rilevamento Trasformazioni & Mappatura Mosse Dynamax
// ---------------------------------------------------------------------------

const Z_CRYSTAL_TYPE_MAP: Record<string, PokemonType> = {
  'normium-z': 'Normal',
  'pirium-z': 'Fire',
  'idrium-z': 'Water',
  'herbium-z': 'Grass',
  'electrium-z': 'Electric',
  'glacium-z': 'Ice',
  'luctium-z': 'Fight',
  'venenium-z': 'Poison',
  'terrium-z': 'Ground',
  'volantium-z': 'Flying',
  'psichium-z': 'Psychic',
  'insectium-z': 'Bug',
  'petrium-z': 'Rock',
  'spectrium-z': 'Ghost',
  'draconium-z': 'Dragon',
  'obscurium-z': 'Dark',
  'metallium-z': 'Steel',
  'folium-z': 'Fairy',
};

export function getZCrystalType(
  heldItemId?: string,
  itemsMap?: Record<string, ItemData>,
): PokemonType | null {
  if (!heldItemId) return null;
  const item = getOwnRecordValue(itemsMap, heldItemId);
  return (
    item?.zCrystalType ??
    item?.heldEffect?.zCrystalType ??
    getOwnRecordValue(Z_CRYSTAL_TYPE_MAP, heldItemId) ??
    null
  );
}

function isMegaStoneItem(
  heldItemId?: string,
  itemsMap?: Record<string, ItemData>,
): boolean {
  if (!heldItemId) return false;
  const item = getOwnRecordValue(itemsMap, heldItemId);
  if (item?.isMegaStone || item?.heldEffect?.isMegaStone) return true;
  return heldItemId === 'megapietra' || heldItemId.endsWith('-ite');
}

function isTeraCrystalItem(
  heldItemId?: string,
  itemsMap?: Record<string, ItemData>,
): boolean {
  if (!heldItemId) return false;
  const item = getOwnRecordValue(itemsMap, heldItemId);
  if (item?.isTeraCrystal || item?.heldEffect?.isTeraCrystal) return true;
  const normalized = heldItemId.trim().toLowerCase();
  return normalized === 'teracristallo' || normalized.includes('teracristallo');
}

interface TransformationFormIndex {
  megaByDex: Map<number, PokemonSpecies[]>;
  gigamaxByDex: Map<number, PokemonSpecies[]>;
}

const transformationFormIndexCache = new WeakMap<
  readonly PokemonSpecies[],
  TransformationFormIndex
>();

function getTransformationFormIndex(
  allSpecies: readonly PokemonSpecies[],
): TransformationFormIndex {
  const cached = transformationFormIndexCache.get(allSpecies);
  if (cached) return cached;

  const megaByDex = new Map<number, PokemonSpecies[]>();
  const gigamaxByDex = new Map<number, PokemonSpecies[]>();

  for (const entry of allSpecies) {
    const id = entry.id;
    if (id.startsWith('mega-') || id.includes('-mega')) {
      const dexNumber = entry.dexNumber;
      const bucket = megaByDex.get(dexNumber);
      if (bucket) {
        bucket.push(entry);
      } else {
        megaByDex.set(dexNumber, [entry]);
      }
    }
    if (id.includes('gmax') || id.includes('gigamax')) {
      const dexNumber = entry.dexNumber;
      const bucket = gigamaxByDex.get(dexNumber);
      if (bucket) {
        bucket.push(entry);
      } else {
        gigamaxByDex.set(dexNumber, [entry]);
      }
    }
  }

  const index: TransformationFormIndex = { megaByDex, gigamaxByDex };
  transformationFormIndexCache.set(allSpecies, index);
  return index;
}

export function getMegaFormsForSpecies(
  species: PokemonSpecies,
  allSpecies?: readonly PokemonSpecies[],
): PokemonSpecies[] {
  if (!allSpecies || allSpecies.length === 0) return [];
  const bucket = getTransformationFormIndex(allSpecies).megaByDex.get(
    species.dexNumber,
  );
  return bucket ? [...bucket] : [];
}

export function getGigamaxFormsForSpecies(
  species: PokemonSpecies,
  allSpecies?: readonly PokemonSpecies[],
): PokemonSpecies[] {
  if (!allSpecies || allSpecies.length === 0) return [];
  const bucket = getTransformationFormIndex(allSpecies).gigamaxByDex.get(
    species.dexNumber,
  );
  return bucket ? [...bucket] : [];
}

export const DYNABARRIERA_REACTION_PRIORITY = 5;

export interface MaxMoveEffectSpec {
  nameIt: string;
  type: PokemonType;
  isBarrier: boolean;
  isShield?: boolean;
  reactionPriority?: number;
  weather?: WeatherId;
  terrain?: TerrainId;
  allyStatChanges?: Partial<StatModifiers>;
  targetStatChanges?: Partial<StatModifiers>;
  requiresMasterRuling?: boolean;
  masterRulingPromptIt?: string;
  summaryIt: string;
}

/**
 * Official Italian Pokérole Corebook v3.0 [p. 616]:
 * All Support moves become Dynabarriera (Shield, Reaction 5), protecting the
 * user from incoming attacks (including other Max Moves).
 */
export const DYNABARRIERA_EFFECT: Readonly<MaxMoveEffectSpec> = {
  nameIt: 'Dynabarriera',
  type: 'Normal',
  isBarrier: true,
  isShield: true,
  reactionPriority: DYNABARRIERA_REACTION_PRIORITY,
  summaryIt:
    'Scudo, Reazione 5 [p. 616]: protegge l’utilizzatore dagli attacchi (anche da altre Mosse Max).',
};

/**
 * Official Italian Pokérole Corebook v3.0 [p. 617-619] declarative Max Move
 * secondary effect registry.
 * Note: Dynatenebre [p. 619] is intentionally excluded from automated stat
 * drops because the Corebook prose states Special -1 while the side icon states
 * Sp. Defense -1; it emits a soft Master ruling prompt instead.
 */
export const MAX_MOVE_EFFECT_REGISTRY: Readonly<
  Record<PokemonType, Readonly<MaxMoveEffectSpec>>
> = {
  Normal: {
    nameIt: 'Dynattacco',
    type: 'Normal',
    isBarrier: false,
    targetStatChanges: { dexterity: -1 },
    summaryIt: 'Riduce di 1 la Destrezza del bersaglio [p. 617].',
  },
  Fire: {
    nameIt: 'Dynafiammata',
    type: 'Fire',
    isBarrier: false,
    weather: 'sunny',
    summaryIt: 'Attiva il Meteo Soleggiato [p. 617].',
  },
  Water: {
    nameIt: 'Dynaflusso',
    type: 'Water',
    isBarrier: false,
    weather: 'rain',
    summaryIt: 'Attiva il Meteo Pioggia [p. 617].',
  },
  Grass: {
    nameIt: 'Dynaflora',
    type: 'Grass',
    isBarrier: false,
    terrain: 'grassy',
    summaryIt: 'Attiva Campo Erboso [p. 617].',
  },
  Electric: {
    nameIt: 'Dynasaetta',
    type: 'Electric',
    isBarrier: false,
    terrain: 'electric',
    summaryIt: 'Attiva Campo Elettrico [p. 618].',
  },
  Ice: {
    nameIt: 'Dynagelo',
    type: 'Ice',
    isBarrier: false,
    weather: 'hail',
    summaryIt: 'Attiva il Meteo Bufera [p. 618].',
  },
  Fight: {
    nameIt: 'Dynapugno',
    type: 'Fight',
    isBarrier: false,
    allyStatChanges: { strength: 1 },
    summaryIt: 'Aumenta di 1 la Forza dell’utilizzatore e degli alleati [p. 618].',
  },
  Poison: {
    nameIt: 'Dynacorrosione',
    type: 'Poison',
    isBarrier: false,
    allyStatChanges: { special: 1 },
    summaryIt:
      'Aumenta di 1 lo Speciale dell’utilizzatore e degli alleati [p. 618].',
  },
  Ground: {
    nameIt: 'Dynasisma',
    type: 'Ground',
    isBarrier: false,
    allyStatChanges: { spDefense: 1 },
    summaryIt:
      'Aumenta di 1 la Difesa Speciale dell’utilizzatore e degli alleati [p. 618].',
  },
  Flying: {
    nameIt: 'Dynajet',
    type: 'Flying',
    isBarrier: false,
    allyStatChanges: { dexterity: 1 },
    summaryIt:
      'Aumenta di 1 la Destrezza dell’utilizzatore e degli alleati [p. 618].',
  },
  Psychic: {
    nameIt: 'Dynapsiche',
    type: 'Psychic',
    isBarrier: false,
    terrain: 'psychic',
    summaryIt: 'Attiva Campo Psichico [p. 618].',
  },
  Bug: {
    nameIt: 'Dynainsetto',
    type: 'Bug',
    isBarrier: false,
    targetStatChanges: { special: -1 },
    summaryIt: 'Riduce di 1 lo Speciale del bersaglio [p. 618].',
  },
  Rock: {
    nameIt: 'Dynamacigno',
    type: 'Rock',
    isBarrier: false,
    weather: 'sandstorm',
    summaryIt: 'Attiva il Meteo Tempesta di Sabbia [p. 619].',
  },
  Ghost: {
    nameIt: 'Dynavuoto',
    type: 'Ghost',
    isBarrier: false,
    targetStatChanges: { defense: -1 },
    summaryIt: 'Riduce di 1 la Difesa del bersaglio [p. 619].',
  },
  Dragon: {
    nameIt: 'Dynadragone',
    type: 'Dragon',
    isBarrier: false,
    targetStatChanges: { strength: -1 },
    summaryIt: 'Riduce di 1 la Forza del bersaglio [p. 619].',
  },
  Dark: {
    nameIt: 'Dynatenebre',
    type: 'Dark',
    isBarrier: false,
    requiresMasterRuling: true,
    masterRulingPromptIt:
      '⚠️ Dynatenebre [p. 619]: il Corebook indica Speciale -1 nel testo ma Dif. Sp. -1 nell’icona laterale. Nessun malus applicato automaticamente: il Master applica manualmente il ruling scelto al tavolo.',
    summaryIt:
      'Richiede ruling del Master [p. 619] (testo: -1 Speciale vs icona: -1 Dif. Sp.).',
  },
  Steel: {
    nameIt: 'Dynametallo',
    type: 'Steel',
    isBarrier: false,
    allyStatChanges: { defense: 1 },
    summaryIt:
      'Aumenta di 1 la Difesa dell’utilizzatore e degli alleati [p. 619].',
  },
  Fairy: {
    nameIt: 'Dynafata',
    type: 'Fairy',
    isBarrier: false,
    terrain: 'misty',
    summaryIt: 'Attiva Campo Nebbioso [p. 619].',
  },
};

export function getMaxMoveEffectSpec(
  moveType: PokemonType,
  category: MoveCategory,
): Readonly<MaxMoveEffectSpec> {
  if (category === 'Support') {
    return DYNABARRIERA_EFFECT;
  }
  return (
    getOwnRecordValue(MAX_MOVE_EFFECT_REGISTRY, moveType) ?? {
      nameIt: getDynamaxMoveNameIt(moveType, category),
      type: moveType,
      isBarrier: false,
      summaryIt: 'Mossa Max.',
    }
  );
}

export interface MaxMoveRoundLimitResult {
  isMax: boolean;
  alreadyUsedThisRound: boolean;
  overriddenByMaster: boolean;
  warningIt?: string;
}

/**
 * Official Italian Pokérole Corebook v3.0 [p. 617]:
 * A Dynamax/Gigamax Pokémon can use only 1 Max Move per Round.
 * Emits a soft warning (never a rigid block) with Master override acknowledgment.
 */
export function checkMaxMoveRoundLimit(
  transform: ActiveTransformation | undefined | null,
  options?: {
    masterOverride?: boolean;
    pokemonName?: string;
    moveName?: string;
  },
): MaxMoveRoundLimitResult {
  if (!isMaxTransformation(transform)) {
    return {
      isMax: false,
      alreadyUsedThisRound: false,
      overriddenByMaster: false,
    };
  }
  if (!transform?.maxMoveUsedThisRound) {
    return {
      isMax: true,
      alreadyUsedThisRound: false,
      overriddenByMaster: false,
    };
  }
  const label = options?.pokemonName?.trim() || 'Il Pokémon';
  const moveSuffix = options?.moveName ? ` (${options.moveName})` : '';
  if (options?.masterOverride) {
    return {
      isMax: true,
      alreadyUsedThisRound: true,
      overriddenByMaster: true,
      warningIt: `⚠️ Override Master: ${label} usa una seconda Mossa Max${moveSuffix} in questo Round [p. 617].`,
    };
  }
  return {
    isMax: true,
    alreadyUsedThisRound: true,
    overriddenByMaster: false,
    warningIt: `⚠️ Limite Mossa Max [p. 617]: ${label} ha già usato una Mossa Max in questo Round${moveSuffix} (max 1 per Round; attiva Override Master se voluto per roleplay).`,
  };
}

export function markMaxMoveUsedThisRound(
  transform?: ActiveTransformation,
): ActiveTransformation {
  if (!transform || !isMaxTransformation(transform)) {
    return transform ?? createEmptyTransformation();
  }
  return {
    ...transform,
    maxMoveUsedThisRound: true,
  };
}

export function clearMaxMoveUsedThisRound(
  transform?: ActiveTransformation,
): ActiveTransformation {
  if (!transform) return createEmptyTransformation();
  if (!transform.maxMoveUsedThisRound) return transform;
  const next: ActiveTransformation = { ...transform };
  delete next.maxMoveUsedThisRound;
  return next;
}

export interface DynamaxMoveMapping {
  moveId: string;
  originalNameIt: string;
  dynamaxNameIt: string;
  isBarrier: boolean;
  isShield: boolean;
  reactionPriority?: number;
  isGigamax: boolean;
  type: PokemonType;
  category: MoveCategory;
  bonusAccuracyDice: number;
  bonusDamageDice: number;
  effect: Readonly<MaxMoveEffectSpec>;
}

export function mapMoveToDynamaxMove(
  move: MoveData,
  isGigamax = false,
): DynamaxMoveMapping {
  const isBarrier = move.category === 'Support';
  const effect = getMaxMoveEffectSpec(move.type, move.category);
  return {
    moveId: move.id,
    originalNameIt: move.nameIt,
    dynamaxNameIt: effect.nameIt,
    isBarrier,
    isShield: Boolean(effect.isShield),
    ...(effect.reactionPriority !== undefined
      ? { reactionPriority: effect.reactionPriority }
      : {}),
    isGigamax,
    type: move.type,
    category: move.category,
    bonusAccuracyDice: isBarrier ? 0 : DYNAMAX_ACCURACY_BONUS_DICE,
    bonusDamageDice: isBarrier ? 0 : DYNAMAX_DAMAGE_BONUS_DICE,
    effect,
  };
}

export interface TransformationDetectionContext {
  currentTransform?: ActiveTransformation;
  battlefield?: BattlefieldState & BattleTransformationLimitState;
  trainerId?: string;
  allowFreeTransformations?: boolean;
  dynamaxSpotActive?: boolean;
  dynamaxUsedInBattle?: boolean;
  zMoveUsedInBattle?: boolean;
  teraUsedInBattle?: boolean;
  zMoveUsedToday?: boolean;
  allSpecies?: PokemonSpecies[];
  hasMegaForm?: boolean;
  hasGigamaxForm?: boolean;
  itemsMap?: Record<string, ItemData>;
}

export interface AvailableTransformationsResult {
  mega: {
    available: boolean;
    hasMegaStone: boolean;
    hasMegaForm: boolean;
    hasKeystone: boolean;
    chargesRemaining: number;
    reasonIt: string;
  };
  zMove: {
    available: boolean;
    alreadyUsed: boolean;
    usedToday: boolean;
    repeatWillCost: number;
    hasZRing: boolean;
    heldZCrystalType: PokemonType | null;
    compatibleZMoveIds: string[];
    reasonIt: string;
    warningIt?: string;
  };
  dynamax: {
    available: boolean;
    alreadyUsed: boolean;
    mode: 'dynamax' | 'gigamax';
    isGigamax: boolean;
    hasDynamaxBand: boolean;
    hasDynamaxBall: boolean;
    dynamaxSpotActive: boolean;
    reasonIt: string;
    warningIt?: string;
  };
  terastallize: {
    available: boolean;
    alreadyUsed: boolean;
    hasTeraOrb: boolean;
    hasTeraCrystal: boolean;
    teraType: PokemonType;
    reasonIt: string;
    warningIt?: string;
  };
  morphosynchro: {
    unlocked: boolean;
    level: MorphosynchroInfo['level'];
    info: MorphosynchroInfo;
    reasonIt?: string;
    warningIt?: string;
  };
  anyAvailable: boolean;
}

function hasBagItem(trainer: Trainer, itemId: string): boolean {
  return (trainer.inventory?.[itemId] ?? 0) > 0;
}

export function getAvailableTransformations(
  trainer: Trainer,
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  moves: MoveData[],
  context: TransformationDetectionContext = {},
): AvailableTransformationsResult {
  const currentTransform = context.currentTransform;
  const allowFree = Boolean(
    context.allowFreeTransformations ??
      context.battlefield?.allowFreeTransformations,
  );
  const dynamaxSpotActive = Boolean(
    context.dynamaxSpotActive ?? context.battlefield?.dynamaxSpotActive,
  );
  const activeKind: TransformationKind = currentTransform?.kind ?? 'none';
  const alreadyMainTransformed = activeKind !== 'none';
  const isFainted = pokemon.currentHp <= 0;

  // 1. Megaevoluzione
  const isAlreadyMegaSpecies = isAlreadyMegaSpeciesId(species.id);
  const hasMegaStone = isMegaStoneItem(pokemon.heldItem, context.itemsMap);
  const hasMegaForm =
    !isAlreadyMegaSpecies &&
    (Boolean(context.hasMegaForm) ||
      getMegaFormsForSpecies(species, context.allSpecies).length > 0);
  const hasKeystone = hasBagItem(trainer, 'pietrachiave');
  const chargesRemaining = trainer.megaCharges ?? MAX_MEGA_KEYSTONE_CHARGES;

  let megaAvailable = false;
  let megaReasonIt = '';
  if (isFainted) {
    megaReasonIt = `${pokemon.nickname} è svenuto.`;
  } else if (isAlreadyMegaSpecies) {
    megaReasonIt = `${species.name} è già in forma Megaevoluta.`;
  } else if (alreadyMainTransformed) {
    megaReasonIt = `Trasformazione già attiva (${TRANSFORMATION_LABELS_IT[activeKind]}).`;
  } else if (!hasMegaForm) {
    megaReasonIt = `${species.name} non possiede una forma Mega nel Pokédex.`;
  } else if (!allowFree && !hasMegaStone) {
    megaReasonIt = 'Serve una Megapietra equipaggiata.';
  } else if (!allowFree && !hasKeystone) {
    megaReasonIt = 'Serve una Pietrachiave nello Zaino.';
  } else if (!allowFree && chargesRemaining <= 0) {
    megaReasonIt = 'Pietrachiave scarica (0 cariche rimaste).';
  } else {
    megaAvailable = true;
    megaReasonIt = allowFree
      ? 'Megaevoluzione disponibile (Override Master).'
      : `Megaevoluzione pronta (${chargesRemaining}/${MAX_MEGA_KEYSTONE_CHARGES} cariche).`;
  }

  // 2. Mossa Z (1 Cristallo Z per lotta; 1/giorno gratis, ripetizione = 3 Punti Volontà a testa [p. 626])
  const zAlreadyUsed =
    Boolean(currentTransform?.zMoveUsed) ||
    resolveBattleWideFlag(
      context.zMoveUsedInBattle,
      context.battlefield?.zMoveUsedInBattle,
      context.battlefield?.zMoveUsedByTrainerId,
      context.trainerId,
    );
  const zUsedToday = Boolean(context.zMoveUsedToday);
  const zRepeatWillCost = zUsedToday && !allowFree ? Z_MOVE_REPEAT_WILL_COST : 0;
  const hasZRing = hasBagItem(trainer, 'cerchio-z');
  const heldZCrystalType = getZCrystalType(pokemon.heldItem, context.itemsMap);
  const knownMoveIdSet =
    pokemon.knownMoveIds.length > 0 ? new Set(pokemon.knownMoveIds) : null;
  const knownMoves = knownMoveIdSet
    ? moves.filter((m) => knownMoveIdSet.has(m.id))
    : [];
  const compatibleZMoveIds = heldZCrystalType
    ? knownMoves
        .filter((m) => m.type === heldZCrystalType)
        .map((m) => m.id)
    : allowFree
      ? knownMoves.map((m) => m.id)
      : [];

  let zAvailable = false;
  let zReasonIt = '';
  let zWarningIt: string | undefined;
  if (isFainted) {
    zReasonIt = `${pokemon.nickname} è svenuto.`;
  } else if (zAlreadyUsed && !allowFree) {
    zReasonIt =
      'Mossa Z già utilizzata in questa lotta (massimo 1 Cristallo Z per lotta [p. 626]).';
  } else if (!allowFree && !hasZRing) {
    zReasonIt = 'Serve un Cerchio Z nello Zaino.';
  } else if (!allowFree && !heldZCrystalType) {
    zReasonIt = 'Serve un Cristallo Z compatibile equipaggiato.';
  } else if (compatibleZMoveIds.length === 0) {
    zReasonIt = heldZCrystalType
      ? `Nessuna mossa conosciuta di Tipo ${heldZCrystalType} per il Cristallo Z.`
      : 'Nessuna mossa disponibile per la Mossa Z.';
  } else {
    zAvailable = true;
    if (allowFree) {
      zReasonIt = zAlreadyUsed
        ? `Mossa Z disponibile su ${compatibleZMoveIds.length} mosse (Override Master — già utilizzata in questa lotta).`
        : `Mossa Z disponibile su ${compatibleZMoveIds.length} mosse (Override Master).`;
      if (zAlreadyUsed) {
        zWarningIt =
          '⚠️ Override Master: Mossa Z già utilizzata in questa lotta (massimo 1 Cristallo Z per lotta [p. 626]).';
      }
    } else if (zUsedToday) {
      zReasonIt = `Mossa Z ${heldZCrystalType} pronta (${compatibleZMoveIds.length} mosse compatibili — ripetizione giornaliera: costo 3 Punti Volontà sia all’Allenatore sia al Pokémon [p. 626]).`;
      zWarningIt =
        '⚠️ Avviso: Mossa Z già usata oggi — ripeterla costa 3 Punti Volontà sia all’Allenatore sia al Pokémon [p. 626].';
    } else {
      zReasonIt = `Mossa Z ${heldZCrystalType} pronta (${compatibleZMoveIds.length} mosse compatibili).`;
    }
  }

  // 3. Dynamax / Gigamax
  // Corebook v3.0 ITA [p. 616]: Solo un Pokémon per Allenatore per lotta può Dynamaxizzarsi o Gigamaxizzarsi.
  // Corebook v3.0 ITA [p. 616]: Solo esemplari individualmente abilitati (canGigamax)
  // accedono al Gigamax; gli altri esemplari della stessa specie usano Dynamax standard
  // salvo Override Master (allowFree) con avviso morbido.
  // Corebook v3.0 ITA [p. 616]: richiede Polsino Dynamax + Dynamax Ball nello Zaino
  // (avviso morbido se manca la Dynamax Ball per preservare i salvataggi esistenti).
  const dynamaxAlreadyUsed =
    activeKind === 'dynamax' ||
    activeKind === 'gigamax' ||
    resolveBattleWideFlag(
      context.dynamaxUsedInBattle,
      context.battlefield?.dynamaxUsedInBattle,
      context.battlefield?.dynamaxUsedByTrainerId,
      context.trainerId,
    );
  const hasDynamaxBand = hasBagItem(trainer, 'polsino-dynamax');
  const hasDynamaxBall = hasBagItem(trainer, 'dynamax-ball');
  const hasIndividualGigamax = Boolean(pokemon.canGigamax);
  const speciesHasGigamaxForm =
    !hasIndividualGigamax && allowFree
      ? Boolean(context.hasGigamaxForm) ||
        getGigamaxFormsForSpecies(species, context.allSpecies).length > 0
      : false;
  const gigamaxViaMasterOverride =
    !hasIndividualGigamax && speciesHasGigamaxForm && allowFree;
  const isGigamax = hasIndividualGigamax || gigamaxViaMasterOverride;
  const dynamaxMode: 'dynamax' | 'gigamax' = isGigamax ? 'gigamax' : 'dynamax';
  const dynamaxWarnings: string[] = [];
  if (dynamaxAlreadyUsed && allowFree && !alreadyMainTransformed) {
    dynamaxWarnings.push(
      '⚠️ Override Master: Dynamax/Gigamax già utilizzato in questa lotta (massimo 1 Pokémon per Allenatore per lotta [p. 616]).',
    );
  }
  if (gigamaxViaMasterOverride) {
    dynamaxWarnings.push(
      `⚠️ Override Master: ${pokemon.nickname} non ha il fattore Gigamax (canGigamax) attivo; Gigamax abilitato a discrezione del Narratore.`,
    );
  } else if (!allowFree && !hasDynamaxBall) {
    dynamaxWarnings.push(
      '⚠️ Avviso: nessuna Dynamax Ball nello Zaino (richiesta da Corebook v3.0 [p. 616] insieme al Polsino Dynamax; attivazione comunque consentita per compatibilità).',
    );
  }
  const dynamaxWarningIt =
    dynamaxWarnings.length > 0 ? dynamaxWarnings.join(' ') : undefined;

  let dynamaxAvailable = false;
  let dynamaxReasonIt = '';
  if (isFainted) {
    dynamaxReasonIt = `${pokemon.nickname} è svenuto.`;
  } else if (alreadyMainTransformed) {
    dynamaxReasonIt = `Trasformazione già attiva (${TRANSFORMATION_LABELS_IT[activeKind]}).`;
  } else if (dynamaxAlreadyUsed && !allowFree) {
    dynamaxReasonIt =
      'Dynamax/Gigamax già utilizzato in questa lotta (massimo 1 Pokémon per Allenatore per lotta [p. 616]).';
  } else if (!allowFree && !hasDynamaxBand) {
    dynamaxReasonIt = 'Serve un Polsino Dynamax nello Zaino.';
  } else if (!allowFree && !dynamaxSpotActive) {
    dynamaxReasonIt = 'Serve un Punto Energetico Dynamax attivo.';
  } else {
    dynamaxAvailable = true;
    dynamaxReasonIt = gigamaxViaMasterOverride
      ? 'Gigamax disponibile (Override Master — fattore Gigamax non attivo su questo esemplare).'
      : allowFree
        ? dynamaxAlreadyUsed
          ? `${isGigamax ? 'Gigamax' : 'Dynamax'} disponibile (Override Master — già utilizzato in questa lotta).`
          : `${isGigamax ? 'Gigamax' : 'Dynamax'} disponibile (Override Master).`
        : `${isGigamax ? 'Gigamax' : 'Dynamax'} pronto per 3 Round.`;
  }

  // 4. Teracristallizzazione (1 uso/lotta; Corebook v3.0 ITA [p. 624]: Terasfera nello Zaino + Teracristallo tenuto)
  const teraAlreadyUsed =
    activeKind === 'terastallize' ||
    resolveBattleWideFlag(
      context.teraUsedInBattle,
      context.battlefield?.teraUsedInBattle,
      context.battlefield?.teraUsedByTrainerId,
      context.trainerId,
    );
  const hasTeraOrb = hasBagItem(trainer, 'terasfera');
  const hasTeraCrystal = isTeraCrystalItem(pokemon.heldItem, context.itemsMap);
  const teraType: PokemonType = pokemon.teraType ?? species.types[0];
  const teraWarnings: string[] = [];
  if (teraAlreadyUsed && allowFree && !alreadyMainTransformed) {
    teraWarnings.push(
      '⚠️ Override Master: Teracristallizzazione già utilizzata in questa lotta (massimo 1 Pokémon per Allenatore per lotta [p. 624]).',
    );
  }
  if (!allowFree && !hasTeraCrystal) {
    teraWarnings.push(
      '⚠️ Avviso: nessun Teracristallo equipaggiato dal Pokémon (richiesto da Corebook v3.0 [p. 624] insieme alla Terasfera; attivazione comunque consentita per compatibilità).',
    );
  }
  const teraWarningIt =
    teraWarnings.length > 0 ? teraWarnings.join(' ') : undefined;

  let teraAvailable = false;
  let teraReasonIt = '';
  if (isFainted) {
    teraReasonIt = `${pokemon.nickname} è svenuto.`;
  } else if (alreadyMainTransformed) {
    teraReasonIt = `Trasformazione già attiva (${TRANSFORMATION_LABELS_IT[activeKind]}).`;
  } else if (teraAlreadyUsed && !allowFree) {
    teraReasonIt = 'Teracristallizzazione già utilizzata in questa lotta (1/lotta).';
  } else if (!allowFree && !hasTeraOrb) {
    teraReasonIt = 'Serve una Terasfera nello Zaino.';
  } else {
    teraAvailable = true;
    teraReasonIt = allowFree
      ? teraAlreadyUsed
        ? `Teracristallizzazione (${teraType}) disponibile (Override Master — già utilizzata in questa lotta).`
        : `Teracristallizzazione (${teraType}) disponibile (Override Master).`
      : `Teracristallizzazione (${teraType}) pronta.`;
  }

  // 5. Morfosintonia (Corebook v3.0 ITA [p. 614]: i Pokémon disobbedienti non possono usare la Morfosintonia)
  const morphoInfo = getMorphosynchroInfo(pokemon, {
    trainerRank: trainer.rank,
    allowMasterOverride: allowFree,
  });
  const morphoUnlocked = morphoInfo.level >= 1;

  return {
    mega: {
      available: megaAvailable,
      hasMegaStone,
      hasMegaForm,
      hasKeystone,
      chargesRemaining,
      reasonIt: megaReasonIt,
    },
    zMove: {
      available: zAvailable,
      alreadyUsed: zAlreadyUsed,
      usedToday: zUsedToday,
      repeatWillCost: zRepeatWillCost,
      hasZRing,
      heldZCrystalType,
      compatibleZMoveIds,
      reasonIt: zReasonIt,
      ...(zWarningIt ? { warningIt: zWarningIt } : {}),
    },
    dynamax: {
      available: dynamaxAvailable,
      alreadyUsed: dynamaxAlreadyUsed,
      mode: dynamaxMode,
      isGigamax,
      hasDynamaxBand,
      hasDynamaxBall,
      dynamaxSpotActive,
      reasonIt: dynamaxReasonIt,
      ...(dynamaxWarningIt ? { warningIt: dynamaxWarningIt } : {}),
    },
    terastallize: {
      available: teraAvailable,
      alreadyUsed: teraAlreadyUsed,
      hasTeraOrb,
      hasTeraCrystal,
      teraType,
      reasonIt: teraReasonIt,
      ...(teraWarningIt ? { warningIt: teraWarningIt } : {}),
    },
    morphosynchro: {
      unlocked: morphoUnlocked,
      level: morphoInfo.level,
      info: morphoInfo,
      ...(morphoInfo.reasonIt ? { reasonIt: morphoInfo.reasonIt } : {}),
      ...(morphoInfo.warningIt ? { warningIt: morphoInfo.warningIt } : {}),
    },
    anyAvailable:
      megaAvailable || zAvailable || dynamaxAvailable || teraAvailable,
  };
}
