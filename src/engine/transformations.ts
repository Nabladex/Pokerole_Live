import { rollChanceDice, type ChanceRollResult } from './dice';
import { calculateDerivedStats } from './ranks';
import type {
  ActiveTransformation,
  BattlefieldState,
  DefenseRuleMode,
  ItemData,
  MoveCategory,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  RankId,
  Trainer,
  TransformationKind,
} from '../types';

export const TRANSFORMATION_LABELS_IT: Record<TransformationKind, string> = {
  none: 'Nessuna Trasformazione',
  mega: 'Megaevoluzione',
  dynamax: 'Dynamax',
  gigamax: 'Gigamax',
  terastallize: 'Teracristallizzazione',
};

export const MAX_MEGA_KEYSTONE_CHARGES = 10;
export const DYNAMAX_DURATION_ROUNDS = 3;
export const DYNAMAX_DAMAGE_BONUS_DICE = 2;
export const Z_MOVE_DAMAGE_BONUS_DICE = 3;
export const MEGA_ATTACK_BONUS = 2;
export const MEGA_DEFENSE_BONUS = 1;

export function createEmptyTransformation(): ActiveTransformation {
  return { kind: 'none', zMoveUsed: false, synchroUsed: false };
}

// ---------------------------------------------------------------------------
// Morfosintonia (Corebook 3.0 ITA pp. 614-615)
// ---------------------------------------------------------------------------

export interface MorphosynchroInfo {
  level: 0 | 1 | 2 | 3 | 4;
  titleIt: string;
  bondTotal: number;
  benefitsIt: string[];
}

export function getMorphosynchroInfo(pokemon: PokemonInstance): MorphosynchroInfo {
  const h = Math.max(0, Math.min(5, pokemon.happiness));
  const l = Math.max(0, Math.min(5, pokemon.loyalty));
  const bondTotal = h + l;

  if (h >= 5 && l >= 5) {
    return {
      level: 4,
      titleIt: 'Livello 4 — Sintonia Totale (Legame Massimo)',
      bondTotal,
      benefitsIt: [
        'Ritira tutti i dadi di un tiro e tieni il migliore',
        '5 Dadi Opportunità per liberarsi da un Problema di Stato',
        'Resiste a un colpo KO con 1 PS (1 volta per lotta)',
        '+PA bonus pari al Rango Allenatore',
      ],
    };
  }
  if (h >= 4 && l >= 4) {
    return {
      level: 3,
      titleIt: 'Livello 3 — Legame Profondo',
      bondTotal,
      benefitsIt: [
        'Ritira tutti i dadi di un tiro e tieni il migliore',
        '5 Dadi Opportunità per liberarsi da un Problema di Stato',
        'Contrasto riuscito applica l’intero danno accumulato',
      ],
    };
  }
  if (h >= 3 && l >= 3) {
    return {
      level: 2,
      titleIt: 'Livello 2 — Fiducia Reciproca',
      bondTotal,
      benefitsIt: [
        '5 Dadi Opportunità per liberarsi da un Problema di Stato',
        'Contrasto riuscito applica l’intero danno accumulato',
      ],
    };
  }
  if (h >= 2 && l >= 2) {
    return {
      level: 1,
      titleIt: 'Livello 1 — Voglio essere il migliore',
      bondTotal,
      benefitsIt: [
        'Ritira tutti i dadi di un tiro e tieni il migliore',
        '+PA bonus a fine battaglia pari al Rango Allenatore',
      ],
    };
  }
  return {
    level: 0,
    titleIt: 'Livello 0 — Nessuna Morfosintonia',
    bondTotal,
    benefitsIt: ['Raggiungi Felicità ≥ 2 e Lealtà ≥ 2 per sbloccare il Livello 1.'],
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
  const roll = rollChanceDice(5, rng);
  const cured = roll.triggered && pokemon.statuses.length > 0;
  const updatedPokemon: PokemonInstance = cured
    ? { ...pokemon, statuses: [] }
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

export function activateMegaEvolution(
  trainer: Trainer,
  current?: ActiveTransformation,
): {
  ok: boolean;
  updatedTrainer: Trainer;
  transform: ActiveTransformation;
  messageIt: string;
} {
  const charges = trainer.megaCharges ?? MAX_MEGA_KEYSTONE_CHARGES;
  if (charges <= 0) {
    return {
      ok: false,
      updatedTrainer: trainer,
      transform: current ?? createEmptyTransformation(),
      messageIt: 'Pietrachiave scarica (0/10 cariche Mega). Riposa per ricaricarla.',
    };
  }
  const nextCharges = charges - 1;
  return {
    ok: true,
    updatedTrainer: { ...trainer, megaCharges: nextCharges },
    transform: {
      ...(current ?? createEmptyTransformation()),
      kind: 'mega',
      roundsRemaining: undefined,
    },
    messageIt: `Megaevoluzione attivata! (−1 carica Mega, restano ${nextCharges}/10). +2 For/Spe, +1 Dif/Dif.Sp.`,
  };
}

export function maintainMegaEvolution(
  trainer: Trainer,
  current?: ActiveTransformation,
): {
  maintained: boolean;
  updatedTrainer: Trainer;
  transform: ActiveTransformation;
  messageIt: string;
} {
  if (current?.kind !== 'mega') {
    return {
      maintained: false,
      updatedTrainer: trainer,
      transform: current ?? createEmptyTransformation(),
      messageIt: 'Nessuna Megaevoluzione attiva.',
    };
  }
  const charges = trainer.megaCharges ?? MAX_MEGA_KEYSTONE_CHARGES;
  if (charges <= 0) {
    return {
      maintained: false,
      updatedTrainer: trainer,
      transform: { ...current, kind: 'none' },
      messageIt: 'Cariche Mega esaurite: la Megaevoluzione termina!',
    };
  }
  const nextCharges = charges - 1;
  return {
    maintained: true,
    updatedTrainer: { ...trainer, megaCharges: nextCharges },
    transform: current,
    messageIt: `Megaevoluzione mantenuta (−1 carica, restano ${nextCharges}/10).`,
  };
}

// ---------------------------------------------------------------------------
// Dynamax & Gigamax (Corebook 3.0 ITA pp. 616-617)
// ---------------------------------------------------------------------------

export function activateDynamax(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  defenseMode: DefenseRuleMode,
  isGigamax = false,
  current?: ActiveTransformation,
): {
  updatedPokemon: PokemonInstance;
  transform: ActiveTransformation;
  hpBonus: number;
  messageIt: string;
} {
  const derived = calculateDerivedStats(pokemon, species, defenseMode);
  const hpBonus = derived.maxHp;
  const kind: TransformationKind = isGigamax ? 'gigamax' : 'dynamax';
  return {
    updatedPokemon: {
      ...pokemon,
      currentHp: pokemon.currentHp + hpBonus,
    },
    transform: {
      ...(current ?? createEmptyTransformation()),
      kind,
      roundsRemaining: DYNAMAX_DURATION_ROUNDS,
      dynamaxHpBonus: hpBonus,
    },
    hpBonus,
    messageIt: `${pokemon.nickname} attiva ${isGigamax ? 'Gigamax' : 'Dynamax'}! (+${hpBonus} PS bonus, durata 3 Round, +2 dadi alle Mosse Max).`,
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
    const derived = calculateDerivedStats(pokemon, species, defenseMode);
    const clampedHp = Math.min(derived.maxHp, Math.max(0, pokemon.currentHp));
    return {
      updatedPokemon: { ...pokemon, currentHp: clampedHp },
      transform: {
        ...current,
        kind: 'none',
        roundsRemaining: undefined,
        dynamaxHpBonus: undefined,
      },
      eventIt: `${pokemon.nickname} torna alle dimensioni normali (fine ${current.kind === 'gigamax' ? 'Gigamax' : 'Dynamax'}).`,
    };
  }
  return {
    updatedPokemon: pokemon,
    transform: { ...current, roundsRemaining: nextRounds },
    eventIt: `${pokemon.nickname}: ${current.kind === 'gigamax' ? 'Gigamax' : 'Dynamax'} ancora attivo (${nextRounds} Round rimasti).`,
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
    Ghost: 'Dynaspettro',
    Dragon: 'Dynadragone',
    Dark: 'Dynabuio',
    Steel: 'Dynametallo',
    Fairy: 'Dynaastro',
  };
  return map[moveType] ?? `Dyna-${moveType}`;
}

// ---------------------------------------------------------------------------
// Teracristallizzazione (Corebook 3.0 ITA p. 624)
// ---------------------------------------------------------------------------

export function activateTerastallize(
  teraType: PokemonType,
  current?: ActiveTransformation,
): { transform: ActiveTransformation; messageIt: string } {
  return {
    transform: {
      ...(current ?? createEmptyTransformation()),
      kind: 'terastallize',
      teraType,
    },
    messageIt: `Teracristallizzazione attivata! Tipo difensivo cambiato in ${teraType} (STAB potenziato sul Tipo Tera).`,
  };
}

// ---------------------------------------------------------------------------
// Mosse Z (Corebook 3.0 ITA p. 626)
// ---------------------------------------------------------------------------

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

export const Z_CRYSTAL_TYPE_MAP: Record<string, PokemonType> = {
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
  const item = itemsMap?.[heldItemId];
  return (
    item?.zCrystalType ??
    item?.heldEffect?.zCrystalType ??
    Z_CRYSTAL_TYPE_MAP[heldItemId] ??
    null
  );
}

export function isMegaStoneItem(
  heldItemId?: string,
  itemsMap?: Record<string, ItemData>,
): boolean {
  if (!heldItemId) return false;
  const item = itemsMap?.[heldItemId];
  if (item?.isMegaStone || item?.heldEffect?.isMegaStone) return true;
  return heldItemId === 'megapietra' || heldItemId.endsWith('-ite');
}

export function getMegaFormsForSpecies(
  species: PokemonSpecies,
  allSpecies?: PokemonSpecies[],
): PokemonSpecies[] {
  if (!allSpecies || allSpecies.length === 0) return [];
  return allSpecies.filter(
    (entry) =>
      entry.dexNumber === species.dexNumber &&
      (entry.id.startsWith('mega-') || entry.id.includes('-mega')),
  );
}

export function getGigamaxFormsForSpecies(
  species: PokemonSpecies,
  allSpecies?: PokemonSpecies[],
): PokemonSpecies[] {
  if (!allSpecies || allSpecies.length === 0) return [];
  return allSpecies.filter(
    (entry) =>
      entry.dexNumber === species.dexNumber &&
      (entry.id.includes('gmax') || entry.id.includes('gigamax')),
  );
}

export interface DynamaxMoveMapping {
  moveId: string;
  originalNameIt: string;
  dynamaxNameIt: string;
  isBarrier: boolean;
  isGigamax: boolean;
  type: PokemonType;
  category: MoveCategory;
  bonusDamageDice: number;
}

export function mapMoveToDynamaxMove(
  move: MoveData,
  isGigamax = false,
): DynamaxMoveMapping {
  const isBarrier = move.category === 'Support';
  return {
    moveId: move.id,
    originalNameIt: move.nameIt,
    dynamaxNameIt: getDynamaxMoveNameIt(move.type, move.category),
    isBarrier,
    isGigamax,
    type: move.type,
    category: move.category,
    bonusDamageDice: isBarrier ? 0 : DYNAMAX_DAMAGE_BONUS_DICE,
  };
}

export function mapMovesToDynamaxMoves(
  moves: MoveData[],
  isGigamax = false,
): DynamaxMoveMapping[] {
  return moves.map((move) => mapMoveToDynamaxMove(move, isGigamax));
}

export interface TransformationDetectionContext {
  currentTransform?: ActiveTransformation;
  battlefield?: BattlefieldState;
  allowFreeTransformations?: boolean;
  dynamaxSpotActive?: boolean;
  teraUsedInBattle?: boolean;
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
    hasZRing: boolean;
    heldZCrystalType: PokemonType | null;
    compatibleZMoveIds: string[];
    reasonIt: string;
  };
  dynamax: {
    available: boolean;
    mode: 'dynamax' | 'gigamax';
    isGigamax: boolean;
    hasDynamaxBand: boolean;
    dynamaxSpotActive: boolean;
    reasonIt: string;
  };
  terastallize: {
    available: boolean;
    alreadyUsed: boolean;
    hasTeraOrb: boolean;
    teraType: PokemonType;
    reasonIt: string;
  };
  morphosynchro: {
    unlocked: boolean;
    level: MorphosynchroInfo['level'];
    info: MorphosynchroInfo;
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
  const hasMegaStone = isMegaStoneItem(pokemon.heldItem, context.itemsMap);
  const megaForms = getMegaFormsForSpecies(species, context.allSpecies);
  const hasMegaForm = Boolean(
    context.hasMegaForm ||
      megaForms.length > 0 ||
      species.id.startsWith('mega-'),
  );
  const hasKeystone = hasBagItem(trainer, 'pietrachiave');
  const chargesRemaining = trainer.megaCharges ?? MAX_MEGA_KEYSTONE_CHARGES;

  let megaAvailable = false;
  let megaReasonIt = '';
  if (isFainted) {
    megaReasonIt = `${pokemon.nickname} è svenuto.`;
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

  // 2. Mossa Z (1 uso/lotta)
  const zAlreadyUsed = Boolean(currentTransform?.zMoveUsed);
  const hasZRing = hasBagItem(trainer, 'cerchio-z');
  const heldZCrystalType = getZCrystalType(pokemon.heldItem, context.itemsMap);
  const knownMoves =
    pokemon.knownMoveIds.length > 0
      ? moves.filter((m) => pokemon.knownMoveIds.includes(m.id))
      : moves;
  const compatibleZMoveIds = heldZCrystalType
    ? knownMoves
        .filter((m) => m.type === heldZCrystalType)
        .map((m) => m.id)
    : allowFree
      ? knownMoves.map((m) => m.id)
      : [];

  let zAvailable = false;
  let zReasonIt = '';
  if (isFainted) {
    zReasonIt = `${pokemon.nickname} è svenuto.`;
  } else if (zAlreadyUsed) {
    zReasonIt = 'Mossa Z già utilizzata in questa lotta (1/lotta).';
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
    zReasonIt = allowFree
      ? `Mossa Z disponibile su ${compatibleZMoveIds.length} mosse (Override Master).`
      : `Mossa Z ${heldZCrystalType} pronta (${compatibleZMoveIds.length} mosse compatibili).`;
  }

  // 3. Dynamax / Gigamax
  const hasDynamaxBand = hasBagItem(trainer, 'polsino-dynamax');
  const gmaxForms = getGigamaxFormsForSpecies(species, context.allSpecies);
  const isGigamax = Boolean(
    pokemon.canGigamax || context.hasGigamaxForm || gmaxForms.length > 0,
  );
  const dynamaxMode: 'dynamax' | 'gigamax' = isGigamax ? 'gigamax' : 'dynamax';

  let dynamaxAvailable = false;
  let dynamaxReasonIt = '';
  if (isFainted) {
    dynamaxReasonIt = `${pokemon.nickname} è svenuto.`;
  } else if (alreadyMainTransformed) {
    dynamaxReasonIt = `Trasformazione già attiva (${TRANSFORMATION_LABELS_IT[activeKind]}).`;
  } else if (!allowFree && !hasDynamaxBand) {
    dynamaxReasonIt = 'Serve un Polsino Dynamax nello Zaino.';
  } else if (!allowFree && !dynamaxSpotActive) {
    dynamaxReasonIt = 'Serve un Punto Energetico Dynamax attivo.';
  } else {
    dynamaxAvailable = true;
    dynamaxReasonIt = allowFree
      ? `${isGigamax ? 'Gigamax' : 'Dynamax'} disponibile (Override Master).`
      : `${isGigamax ? 'Gigamax' : 'Dynamax'} pronto per 3 Round.`;
  }

  // 4. Teracristallizzazione (1 uso/lotta)
  const teraAlreadyUsed = Boolean(
    context.teraUsedInBattle || activeKind === 'terastallize',
  );
  const hasTeraOrb = hasBagItem(trainer, 'terasfera');
  const teraType: PokemonType = pokemon.teraType ?? species.types[0];

  let teraAvailable = false;
  let teraReasonIt = '';
  if (isFainted) {
    teraReasonIt = `${pokemon.nickname} è svenuto.`;
  } else if (teraAlreadyUsed) {
    teraReasonIt = 'Teracristallizzazione già utilizzata in questa lotta (1/lotta).';
  } else if (alreadyMainTransformed) {
    teraReasonIt = `Trasformazione già attiva (${TRANSFORMATION_LABELS_IT[activeKind]}).`;
  } else if (!allowFree && !hasTeraOrb) {
    teraReasonIt = 'Serve una Terasfera nello Zaino.';
  } else {
    teraAvailable = true;
    teraReasonIt = allowFree
      ? `Teracristallizzazione (${teraType}) disponibile (Override Master).`
      : `Teracristallizzazione (${teraType}) pronta.`;
  }

  // 5. Morfosintonia
  const morphoInfo = getMorphosynchroInfo(pokemon);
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
      hasZRing,
      heldZCrystalType,
      compatibleZMoveIds,
      reasonIt: zReasonIt,
    },
    dynamax: {
      available: dynamaxAvailable,
      mode: dynamaxMode,
      isGigamax,
      hasDynamaxBand,
      dynamaxSpotActive,
      reasonIt: dynamaxReasonIt,
    },
    terastallize: {
      available: teraAvailable,
      alreadyUsed: teraAlreadyUsed,
      hasTeraOrb,
      teraType,
      reasonIt: teraReasonIt,
    },
    morphosynchro: {
      unlocked: morphoUnlocked,
      level: morphoInfo.level,
      info: morphoInfo,
    },
    anyAvailable:
      megaAvailable || zAvailable || dynamaxAvailable || teraAvailable,
  };
}
