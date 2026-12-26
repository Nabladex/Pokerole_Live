import { rollDicePool } from './dice';
import { adjustInventory, getInventoryCount } from './items';
import { generateWildPokemon, parseEvolutionRequirement } from './leveling';
import { clearSwitchResetVolatiles } from './moveFormulas';
import { RANK_CONFIGS } from './ranks';
import { isTemporaryStatus } from './statuses';
import type {
  BattleVictorySummary,
  DefenseRuleMode,
  MoveData,
  NpcTrainer,
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  RankId,
  Trainer,
} from '../types';

// ---------------------------------------------------------------------------
// 8 Habitat Ufficiali (Corebook 3.0 ITA p. 610)
// ---------------------------------------------------------------------------

export type HabitatId =
  | 'urban'
  | 'plains'
  | 'forest'
  | 'water'
  | 'mountain'
  | 'desert'
  | 'volcano'
  | 'arctic';

export interface HabitatConfig {
  id: HabitatId;
  nameIt: string;
  descriptionIt: string;
  types: PokemonType[];
}

export const HABITAT_CONFIGS: Record<HabitatId, HabitatConfig> = {
  urban: {
    id: 'urban',
    nameIt: 'Città / Centri Urbani',
    descriptionIt: 'Vicoli, parchi cittadini, centrali elettriche e fabbriche.',
    types: ['Normal', 'Electric', 'Steel', 'Poison', 'Psychic', 'Ghost', 'Fairy'],
  },
  plains: {
    id: 'plains',
    nameIt: 'Pianure / Praterie',
    descriptionIt: 'Distese erbose aperte, percorsi battuti e fattorie.',
    types: ['Normal', 'Grass', 'Flying', 'Electric', 'Fight', 'Fairy'],
  },
  forest: {
    id: 'forest',
    nameIt: 'Foreste / Giungle',
    descriptionIt: 'Boschi fitti, alberi secolari e sottobosco umido.',
    types: ['Grass', 'Bug', 'Poison', 'Flying', 'Dark', 'Fairy'],
  },
  water: {
    id: 'water',
    nameIt: 'Laghi / Fiumi / Mare',
    descriptionIt: 'Coste, fondali, paludi e corsi d’acqua.',
    types: ['Water', 'Ice', 'Dragon', 'Electric', 'Poison'],
  },
  mountain: {
    id: 'mountain',
    nameIt: 'Grotte / Montagne',
    descriptionIt: 'Caverne buie, pareti rocciose e vette alpine.',
    types: ['Rock', 'Ground', 'Steel', 'Fight', 'Dark', 'Flying', 'Dragon'],
  },
  desert: {
    id: 'desert',
    nameIt: 'Deserti / Dune',
    descriptionIt: 'Distese aride, oasi e canyon sabbiosi.',
    types: ['Ground', 'Rock', 'Fire', 'Dark', 'Bug'],
  },
  volcano: {
    id: 'volcano',
    nameIt: 'Vulcani / Zone Laviche',
    descriptionIt: 'Crateri attivi, sorgenti termali e colate magmatiche.',
    types: ['Fire', 'Rock', 'Ground', 'Dragon', 'Steel'],
  },
  arctic: {
    id: 'arctic',
    nameIt: 'Regioni Artiche / Ghiacciai',
    descriptionIt: 'Tundre innevate, ghiacciai perenni e picchi gelidi.',
    types: ['Ice', 'Water', 'Steel', 'Psychic', 'Ghost'],
  },
};

const EMPTY_POKEDEX_FALLBACK_SPECIES: PokemonSpecies = {
  id: 'unknown-wild',
  dexNumber: 0,
  name: 'Pokémon Sconosciuto',
  types: ['Normal'],
  baseHp: 4,
  suggestedRank: 'starter',
  evolutiveStage: 'Final',
  evolutionInfoIt: '',
  heightM: 1,
  weightKg: 20,
  attributes: {
    strength: { min: 1, max: 5 },
    dexterity: { min: 1, max: 5 },
    vitality: { min: 1, max: 5 },
    special: { min: 1, max: 5 },
    insight: { min: 1, max: 5 },
  },
  abilities: ['run-away'],
  descriptionIt: 'Specie segnaposto generata in assenza di voci nel Pokédex.',
  learnset: [],
};

export function pickSpeciesForHabitat(
  habitatId: HabitatId,
  pokedex: PokemonSpecies[],
  rng: () => number = Math.random,
): PokemonSpecies | null {
  if (!Array.isArray(pokedex) || pokedex.length === 0) {
    return null;
  }
  const cfg = HABITAT_CONFIGS[habitatId];
  const matching = pokedex.filter((sp) =>
    sp.types.some((t) => cfg.types.includes(t)),
  );
  const pool = matching.length > 0 ? matching : pokedex;
  const rawRoll = rng();
  const safeRoll = Number.isFinite(rawRoll)
    ? Math.max(0, Math.min(0.999999999999, rawRoll))
    : 0;
  const idx = Math.max(
    0,
    Math.min(pool.length - 1, Math.floor(safeRoll * pool.length)),
  );
  return pool[idx];
}

/**
 * Rimuove eventuali suffissi legacy " Selvatico" / " (Selvatico)" dal nickname
 * (es. salvataggi precedenti o Pokémon selvatici catturati).
 */
export function stripWildNicknameSuffix(name: string): string {
  const cleaned = name
    .replace(/\s*\(\s*selvatico\s*\)\s*$/i, '')
    .replace(/\s+selvatico\s*$/i, '')
    .trim();
  return cleaned || name.trim();
}

export function generateHabitatEncounter(
  habitatId: HabitatId,
  rank: RankId,
  pokedex: PokemonSpecies[],
  movesMap: Record<string, MoveData>,
  defenseMode: DefenseRuleMode = 'videogame',
  rng: () => number = Math.random,
): {
  habitat: HabitatConfig;
  species: PokemonSpecies;
  pokemon: PokemonInstance;
  emptyPokedexFallback?: boolean;
} {
  const habitat = HABITAT_CONFIGS[habitatId];
  const picked = pickSpeciesForHabitat(habitatId, pokedex, rng);
  const species = picked ?? EMPTY_POKEDEX_FALLBACK_SPECIES;
  const pokemon = generateWildPokemon(
    species,
    rank,
    movesMap,
    {
      defenseMode,
      nickname: `${species.name} (${habitat.nameIt.split(' ')[0]})`,
    },
    rng,
  );
  if (!picked) {
    return { habitat, species, pokemon, emptyPokedexFallback: true };
  }
  return { habitat, species, pokemon };
}

// ---------------------------------------------------------------------------
// Generatore Orde (2–5 Pokémon)
// ---------------------------------------------------------------------------

export function generateHordeEncounter(
  species: PokemonSpecies,
  rank: RankId,
  count: number,
  movesMap: Record<string, MoveData>,
  defenseMode: DefenseRuleMode = 'videogame',
  rng: () => number = Math.random,
): PokemonInstance[] {
  const safeCount = Number.isFinite(count)
    ? Math.max(2, Math.min(5, Math.floor(count)))
    : 2;
  const horde: PokemonInstance[] = [];
  for (let i = 1; i <= safeCount; i++) {
    const member = generateWildPokemon(
      species,
      rank,
      movesMap,
      {
        defenseMode,
        nickname: `${species.name} #${i}`,
      },
      rng,
    );
    horde.push({
      ...member,
      instanceId: `horde-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
    });
  }
  return horde;
}

// ---------------------------------------------------------------------------
// Tiri Segreti del Master
// ---------------------------------------------------------------------------

export interface SecretRollEntry {
  id: string;
  timestamp: string;
  label: string;
  dicePool: number;
  dice: number[];
  successes: number;
  revealed: boolean;
}

export function createSecretMasterRoll(
  label: string,
  dicePool: number,
  rng: () => number = Math.random,
): SecretRollEntry {
  const safePool = Number.isFinite(dicePool)
    ? Math.max(1, Math.min(20, Math.floor(dicePool)))
    : 1;
  const roll = rollDicePool(safePool, rng);
  return {
    id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
    }),
    label: label.trim() || 'Tiro Segreto Master',
    dicePool: safePool,
    dice: roll.dice,
    successes: roll.successes,
    revealed: false,
  };
}

// ---------------------------------------------------------------------------
// Scambio Oggetti & Pokémon tra Partecipanti (con Trigger Evoluzione da Scambio)
// ---------------------------------------------------------------------------

export function executeItemTrade(
  fromTrainer: Trainer,
  toTrainer: Trainer,
  itemId: string,
  quantity = 1,
): {
  ok: boolean;
  errorIt?: string;
  updatedFrom: Trainer;
  updatedTo: Trainer;
} {
  if (!Number.isFinite(quantity) || !Number.isInteger(quantity) || quantity <= 0) {
    return {
      ok: false,
      errorIt: 'Quantità non valida: inserisci un numero intero positivo.',
      updatedFrom: fromTrainer,
      updatedTo: toTrainer,
    };
  }
  const safeQty = quantity;
  const owned = getInventoryCount(fromTrainer, itemId);
  if (owned < safeQty) {
    return {
      ok: false,
      errorIt: `Quantità insufficiente nello Zaino (posseduti: ${owned}).`,
      updatedFrom: fromTrainer,
      updatedTo: toTrainer,
    };
  }
  return {
    ok: true,
    updatedFrom: adjustInventory(fromTrainer, itemId, -safeQty),
    updatedTo: adjustInventory(toTrainer, itemId, safeQty),
  };
}

export function executeMoneyTransfer(
  fromTrainer: Trainer,
  toTrainer: Trainer,
  amount: number,
): {
  ok: boolean;
  errorIt?: string;
  amount: number;
  updatedFrom: Trainer;
  updatedTo: Trainer;
} {
  if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount <= 0) {
    return {
      ok: false,
      errorIt: 'Inserisci un importo valido maggiore di ₽0.',
      amount: 0,
      updatedFrom: fromTrainer,
      updatedTo: toTrainer,
    };
  }
  if (!Number.isFinite(fromTrainer.money) || !Number.isFinite(toTrainer.money)) {
    return {
      ok: false,
      errorIt: 'Saldo Pokédollari non valido.',
      amount: 0,
      updatedFrom: fromTrainer,
      updatedTo: toTrainer,
    };
  }
  if (fromTrainer.money < amount) {
    return {
      ok: false,
      errorIt: `Pokédollari insufficienti (disponibili: ₽${fromTrainer.money}).`,
      amount: 0,
      updatedFrom: fromTrainer,
      updatedTo: toTrainer,
    };
  }
  return {
    ok: true,
    amount,
    updatedFrom: { ...fromTrainer, money: fromTrainer.money - amount },
    updatedTo: { ...toTrainer, money: toTrainer.money + amount },
  };
}

export interface PokemonTradeResult {
  ok: boolean;
  errorIt?: string;
  updatedTeamA: PokemonInstance[];
  updatedTeamB: PokemonInstance[];
  tradeEvolutionTriggers: Array<{
    recipient: 'A' | 'B';
    pokemon: PokemonInstance;
    speciesName: string;
  }>;
}

export interface ExecutePokemonSwapOptions {
  skipBondPenalty?: boolean;
}

function clonePokemonWithTradeBond(
  pokemon: PokemonInstance,
  skipBondPenalty: boolean,
): PokemonInstance {
  const baseHappiness =
    typeof pokemon.happiness === 'number' && Number.isFinite(pokemon.happiness)
      ? pokemon.happiness
      : 0;
  const baseLoyalty =
    typeof pokemon.loyalty === 'number' && Number.isFinite(pokemon.loyalty)
      ? pokemon.loyalty
      : 0;
  return {
    ...pokemon,
    happiness: skipBondPenalty
      ? Math.max(0, baseHappiness)
      : Math.max(0, baseHappiness - 1),
    loyalty: skipBondPenalty
      ? Math.max(0, baseLoyalty)
      : Math.max(0, baseLoyalty - 1),
  };
}

export function executePokemonSwap(
  teamA: PokemonInstance[],
  pokemonAId: string,
  teamB: PokemonInstance[],
  pokemonBId: string,
  speciesMap: Record<string, PokemonSpecies>,
  options?: ExecutePokemonSwapOptions,
): PokemonTradeResult {
  const idxA = teamA.findIndex((p) => p.instanceId === pokemonAId);
  const idxB = teamB.findIndex((p) => p.instanceId === pokemonBId);
  if (idxA < 0 || idxB < 0) {
    return {
      ok: false,
      errorIt: 'Seleziona un Pokémon valido per entrambi i partecipanti.',
      updatedTeamA: teamA,
      updatedTeamB: teamB,
      tradeEvolutionTriggers: [],
    };
  }

  const skipBondPenalty = Boolean(options?.skipBondPenalty);
  const tradedA = clonePokemonWithTradeBond(teamA[idxA], skipBondPenalty);
  const tradedB = clonePokemonWithTradeBond(teamB[idxB], skipBondPenalty);
  const updatedTeamA = [...teamA];
  const updatedTeamB = [...teamB];
  updatedTeamA[idxA] = tradedB;
  updatedTeamB[idxB] = tradedA;

  const tradeEvolutionTriggers: PokemonTradeResult['tradeEvolutionTriggers'] = [];
  const spB = speciesMap[tradedB.speciesId];
  if (spB && parseEvolutionRequirement(spB).isTradeEvolution) {
    tradeEvolutionTriggers.push({
      recipient: 'A',
      pokemon: tradedB,
      speciesName: spB.name,
    });
  }
  const spA = speciesMap[tradedA.speciesId];
  if (spA && parseEvolutionRequirement(spA).isTradeEvolution) {
    tradeEvolutionTriggers.push({
      recipient: 'B',
      pokemon: tradedA,
      speciesName: spA.name,
    });
  }

  return {
    ok: true,
    updatedTeamA,
    updatedTeamB,
    tradeEvolutionTriggers,
  };
}

// ---------------------------------------------------------------------------
// Blocco 4 (alpha-1.1.S): Cheat-Sheet Rapido & 3 Micro-Generatori del Master
// ---------------------------------------------------------------------------

export interface CheatSheetRow {
  labelIt: string;
  valueIt: string;
  noteIt: string;
}

export const MASTER_CHEAT_SHEET: {
  difficulties: CheatSheetRow[];
  painPenalties: CheatSheetRow[];
  statusEffects: CheatSheetRow[];
} = {
  difficulties: [
    {
      labelIt: 'Fastidioso',
      valueIt: '1 successo',
      noteIt: 'Azione semplice sotto pressione; sicura (nessun Fallimento Critico, Corebook p. 35).',
    },
    {
      labelIt: 'Impegnativo',
      valueIt: '2 successi',
      noteIt: 'Prova standard per personaggi addestrati; sicura (nessun Fallimento Critico, p. 35).',
    },
    {
      labelIt: 'Difficile',
      valueIt: '3 successi',
      noteIt: 'Ostacolo serio; Fallimento Critico possibile con 0 successi netti (≤ Soglia − 3).',
    },
    {
      labelIt: 'Molto Difficile',
      valueIt: '4 successi',
      noteIt: 'Impresa rischiosa; richiede alta specializzazione.',
    },
    {
      labelIt: 'Quasi Impossibile',
      valueIt: '5+ successi',
      noteIt: 'Successo Critico con +3 successi oltre la soglia richiesta.',
    },
  ],
  painPenalties: [
    {
      labelIt: 'Oltre 50% PS',
      valueIt: '0 penalità',
      noteIt: 'Nessun malus ai tiri.',
    },
    {
      labelIt: 'Metà PS (≤ 50%)',
      valueIt: '−1 successo',
      noteIt: 'Ignorabile per 1 scena spendendo 1 PV.',
    },
    {
      labelIt: 'Ultimo PS (≤ 1 PS)',
      valueIt: '−3 successi',
      noteIt: 'Ignorabile per 1 scena spendendo fino a 3 PV (1 PV per −1; Corebook p. 66).',
    },
    {
      labelIt: '0 PS (K.O.)',
      valueIt: 'Fuori combattimento',
      noteIt: 'Colpi extra o condizioni gravi infliggono Danni Letali.',
    },
  ],
  statusEffects: [
    {
      labelIt: 'Bruciatura 1 / 2 / 3',
      valueIt: '1 / 2 Let. / 3+1/round Let.',
      noteIt: 'Danni all’applicazione e a fine Round (liv. 2–3 Letali); Bruciatura 3 scala di +1/round (Corebook p. 88).',
    },
    {
      labelIt: 'Paralisi',
      valueIt: '−2 Destrezza',
      noteIt: 'Riduce Iniziativa/Schivata e ostacola i movimenti.',
    },
    {
      labelIt: 'Veleno / Intossicazione',
      valueIt: '2 danni / 2+1/round',
      noteIt: '2 danni all’applicazione e a fine Round; Intossicazione scala di +1/round.',
    },
    {
      labelIt: 'Sonno / Gelo',
      valueIt: 'Azioni bloccate',
      noteIt: 'Sonno: tiro Percezione a inizio turno (5 successi cumulativi, p. 89/91). Gelo: si spezza con qualsiasi mossa superefficace contro Ghiaccio (p. 89–90).',
    },
    {
      labelIt: 'Confusione',
      valueIt: '−1 / −2 / −3 succ.',
      noteIt: 'Scala col Rango; se l’azione fallisce subisce 1 danno.',
    },
  ],
};

export type QuickNpcCategory = 'any' | 'trainer' | 'leader' | 'civilian';

export interface QuickNpcProfile {
  category: QuickNpcCategory;
  fullName: string;
  roleIt: string;
  traitIt: string;
  summaryIt: string;
}

const NPC_FIRST_NAMES = [
  'Aldo',
  'Bianca',
  'Camilla',
  'Dario',
  'Elena',
  'Fabio',
  'Giada',
  'Hugo',
  'Iris',
  'Leo',
  'Maya',
  'Niko',
  'Olivia',
  'Pietro',
  'Rocco',
  'Sara',
  'Tazio',
  'Vera',
  'Zeno',
  'Lidia',
];

const NPC_SURNAMES = [
  'Selva',
  'Roccia',
  'Marini',
  'Fiamma',
  'Venti',
  'Bruma',
  'Costa',
  'Ferri',
  'Luce',
  'Ombra',
  'Riva',
  'Sassi',
  'Tuono',
  'Valle',
  'Zaffiro',
  'Spina',
];

const NPC_ROLES_BY_CATEGORY: Record<
  Exclude<QuickNpcCategory, 'any'>,
  string[]
> = {
  trainer: [
    'Allenatore Rivale',
    'Avventuriero di Percorso',
    'Cacciatore di Coleotteri',
    'Ranger Esploratore',
    'Specialista Lotta',
    'Coordinatore Itinerante',
  ],
  leader: [
    'Capopalestra Locale',
    'Supervisore della Lega',
    'Ufficiale Team Rivale',
    'Custode del Santuario',
    'Maestro di Dojo',
  ],
  civilian: [
    'Ricercatore sul Campo',
    'Mercante Girovago',
    'Allevatore di Bacche',
    'Artigiano di Poké Ball',
    'Guida Alpina / Marina',
    'Giornalista Pokémon',
  ],
};

const NPC_TRAITS = [
  'Annota tutto su un taccuino logoro.',
  'Offre sempre tè di Bacche prima di parlare d’affari.',
  'Viaggia con un Pokémon fuori dalla Ball sulla spalla.',
  'Parla a bassa voce ma osserva ogni dettaglio.',
  'Sfida chiunque abbia almeno una Medaglia.',
  'Conosce una scorciatoia locale ma chiede un piccolo favore.',
  'Ha appena perso una mappa o uno strumento importante.',
  'È superstizioso sul meteo e sui Pokémon Spettro.',
];

function clampRngUnit(rng: () => number): number {
  const raw = rng();
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(0.999999999999, raw));
}

export function pickFrom<T>(items: readonly T[], rng: () => number): T {
  if (items.length === 0) {
    return undefined as T;
  }
  const roll = clampRngUnit(rng);
  const idx = Math.min(
    items.length - 1,
    Math.max(0, Math.floor(roll * items.length)),
  );
  return items[idx];
}

export function generateQuickNpcProfile(
  category: QuickNpcCategory = 'any',
  rng: () => number = Math.random,
): QuickNpcProfile {
  const effectiveCat: Exclude<QuickNpcCategory, 'any'> =
    category === 'any'
      ? pickFrom(['trainer', 'leader', 'civilian'] as const, rng)
      : category;
  const first = pickFrom(NPC_FIRST_NAMES, rng);
  const last = pickFrom(NPC_SURNAMES, rng);
  const fullName = `${first} ${last}`;
  const roleIt = pickFrom(NPC_ROLES_BY_CATEGORY[effectiveCat], rng);
  const traitIt = pickFrom(NPC_TRAITS, rng);

  return {
    category: effectiveCat,
    fullName,
    roleIt,
    traitIt,
    summaryIt: `👤 PNG: ${fullName} (${roleIt}) — ${traitIt}`,
  };
}

export interface TravelComplication {
  id: string;
  environment: 'open' | 'cave' | 'water' | 'any';
  titleIt: string;
  descriptionIt: string;
  suggestedCheckIt: string;
  difficulty: number;
  summaryIt: string;
}

const TRAVEL_COMPLICATIONS_POOL: Array<Omit<TravelComplication, 'summaryIt'>> = [
  {
    id: 'collapsed-bridge',
    environment: 'open',
    titleIt: 'Ponte Sospeso Danneggiato',
    descriptionIt:
      'Le assi del ponte sul torrente hanno ceduto: serve ripararlo o trovare un guado sicuro.',
    suggestedCheckIt: 'Percezione + Artigianato o Atletica',
    difficulty: 2,
  },
  {
    id: 'sudden-storm',
    environment: 'open',
    titleIt: 'Acquazzone Improvviso',
    descriptionIt:
      'Un fronte temporalesco riduce la visibilità e bagna le provviste se il gruppo non trova riparo.',
    suggestedCheckIt: 'Percezione + Natura',
    difficulty: 2,
  },
  {
    id: 'territorial-swarm',
    environment: 'open',
    titleIt: 'Territorio di uno Sciame',
    descriptionIt:
      'Alberi segnati e ronzii avvertono che un gruppo di Pokémon selvatici difende il sentiero.',
    suggestedCheckIt: 'Destrezza + Furtività o Grazia + Empatia',
    difficulty: 2,
  },
  {
    id: 'stranded-merchant',
    environment: 'any',
    titleIt: 'Carretto Impantanato',
    descriptionIt:
      'Un mercante itinerante ha una ruota bloccata e promette uno sconto o rifornimenti a chi lo aiuta.',
    suggestedCheckIt: 'Forza + Atletica (anche con aiuto Pokémon)',
    difficulty: 2,
  },
  {
    id: 'lost-pokemon-tracks',
    environment: 'any',
    titleIt: 'Tracce Fresche Insolite',
    descriptionIt:
      'Impronte recenti deviano dal sentiero verso una radura o nicchia nascosta con possibili risorse.',
    suggestedCheckIt: 'Percezione + Allerta o Natura',
    difficulty: 3,
  },
  {
    id: 'abandoned-camp',
    environment: 'any',
    titleIt: 'Accampamento Abbandonato in Fretta',
    descriptionIt:
      'Braci ancora tiepide e uno zaino lasciato a metà: qualcuno è fuggito poco fa.',
    suggestedCheckIt: 'Acume + Allerta',
    difficulty: 2,
  },
  {
    id: 'cave-rockfall',
    environment: 'cave',
    titleIt: 'Crollo in Galleria',
    descriptionIt:
      'Massi instabili ostruiscono il tunnel principale; rumori forti potrebbero causare altre frane.',
    suggestedCheckIt: 'Forza + Atletica o Percezione + Natura',
    difficulty: 3,
  },
  {
    id: 'cave-maze',
    environment: 'cave',
    titleIt: 'Bivio Labirintico ed Eco',
    descriptionIt:
      'Tre cunicoli identici e correnti d’aria ingannevoli rischiano di far perdere ore di marcia.',
    suggestedCheckIt: 'Percezione + Natura o Allerta',
    difficulty: 2,
  },
  {
    id: 'water-current',
    environment: 'water',
    titleIt: 'Corrente Trasversale Forte',
    descriptionIt:
      'Un mulinello o corrente improvvisa spinge fuori rotta imbarcazioni e nuotatori.',
    suggestedCheckIt: 'Forza + Atletica o Percezione + Natura',
    difficulty: 3,
  },
  {
    id: 'sea-fog',
    environment: 'water',
    titleIt: 'Banco di Nebbia Fitta',
    descriptionIt:
      'Una coltre umida azzera i punti di riferimento visivi lungo la costa o lo specchio d’acqua.',
    suggestedCheckIt: 'Percezione + Allerta',
    difficulty: 2,
  },
];

export function generateTravelComplication(
  environment: 'open' | 'cave' | 'water' | 'any' = 'any',
  rng: () => number = Math.random,
): TravelComplication {
  const candidates =
    environment === 'any'
      ? TRAVEL_COMPLICATIONS_POOL
      : TRAVEL_COMPLICATIONS_POOL.filter(
          (c) => c.environment === environment || c.environment === 'any',
        );
  const picked = pickFrom(
    candidates.length > 0 ? candidates : TRAVEL_COMPLICATIONS_POOL,
    rng,
  );
  return {
    ...picked,
    summaryIt: `🧭 Imprevisto (${picked.titleIt}): ${picked.descriptionIt} [Prova consigliata: ${picked.suggestedCheckIt}, Diff. ${picked.difficulty}]`,
  };
}

export interface QuickLootResult {
  rank: RankId;
  rankNameIt: string;
  money: number;
  itemId: string;
  itemNameIt: string;
  itemQty: number;
  summaryIt: string;
}

const LOOT_TIER_BY_RANK: Record<
  RankId,
  {
    nameIt: string;
    minMoney: number;
    maxMoney: number;
    maxItemPrice: number;
    minItemPrice: number;
    maxQty: number;
  }
> = {
  starter: {
    nameIt: 'Iniziale',
    minMoney: 150,
    maxMoney: 350,
    minItemPrice: 50,
    maxItemPrice: 300,
    maxQty: 2,
  },
  rookie: {
    nameIt: 'Principiante',
    minMoney: 300,
    maxMoney: 650,
    minItemPrice: 100,
    maxItemPrice: 600,
    maxQty: 2,
  },
  standard: {
    nameIt: 'Standard',
    minMoney: 600,
    maxMoney: 1200,
    minItemPrice: 200,
    maxItemPrice: 1200,
    maxQty: 3,
  },
  advanced: {
    nameIt: 'Avanzato',
    minMoney: 1200,
    maxMoney: 2200,
    minItemPrice: 400,
    maxItemPrice: 2500,
    maxQty: 3,
  },
  expert: {
    nameIt: 'Esperto',
    minMoney: 2200,
    maxMoney: 3800,
    minItemPrice: 600,
    maxItemPrice: 4000,
    maxQty: 3,
  },
  ace: {
    nameIt: 'Asso',
    minMoney: 3800,
    maxMoney: 6000,
    minItemPrice: 800,
    maxItemPrice: 6000,
    maxQty: 3,
  },
  master: {
    nameIt: 'Maestro',
    minMoney: 6000,
    maxMoney: 9500,
    minItemPrice: 1000,
    maxItemPrice: 10000,
    maxQty: 4,
  },
  champion: {
    nameIt: 'Campione',
    minMoney: 10000,
    maxMoney: 15000,
    minItemPrice: 1200,
    maxItemPrice: 20000,
    maxQty: 4,
  },
};

export function generateQuickLootForRank(
  rank: RankId,
  itemsCatalog: ReadonlyArray<{
    id: string;
    nameIt: string;
    price?: number | null;
  }>,
  rng: () => number = Math.random,
): QuickLootResult {
  const cfg = LOOT_TIER_BY_RANK[rank] ?? LOOT_TIER_BY_RANK.starter;
  const steps = Math.max(1, Math.floor((cfg.maxMoney - cfg.minMoney) / 50) + 1);
  const moneyRoll = clampRngUnit(rng);
  const money =
    cfg.minMoney +
    Math.min(steps - 1, Math.max(0, Math.floor(moneyRoll * steps))) * 50;

  const pricedPool = itemsCatalog.filter((it) => {
    const p = it.price ?? 0;
    return p > 0 && p >= cfg.minItemPrice && p <= cfg.maxItemPrice;
  });
  const fallbackPool =
    pricedPool.length > 0
      ? pricedPool
      : itemsCatalog.length > 0
        ? itemsCatalog
        : [{ id: 'poke-ball', nameIt: 'Poké Ball', price: 200 }];

  const pickedItem = pickFrom(fallbackPool, rng);
  const qtyRoll = clampRngUnit(rng);
  const itemQty =
    1 + Math.min(cfg.maxQty - 1, Math.max(0, Math.floor(qtyRoll * cfg.maxQty)));

  return {
    rank,
    rankNameIt: cfg.nameIt,
    money,
    itemId: pickedItem.id,
    itemNameIt: pickedItem.nameIt,
    itemQty,
    summaryIt: `🎁 Bottino (${cfg.nameIt}): ₽${money.toLocaleString('it-IT')} + ${itemQty}× ${pickedItem.nameIt}`,
  };
}

// =============================================================================
// alpha-2.2.S — Fine Lotta & PNG
// =============================================================================

const NPC_PRIZE_MONEY_BY_RANK: Record<RankId, number> = {
  starter: 200,
  rookie: 450,
  standard: 900,
  advanced: 1700,
  expert: 3000,
  ace: 4900,
  master: 7750,
  champion: 12500,
};

export type BattleTrainingOutcome =
  | 'won'
  | 'lost'
  | 'won_fainted_or_recalled';

export interface CalculateBattleTrainingPointsInput {
  participantRank?: RankId | null;
  strongestOpponentRank?: RankId | null;
  opponentCount?: number;
  outcome?: BattleTrainingOutcome;
}

/**
 * Corebook 3.0 ITA p. 108 ("Circostanze di Battaglia"):
 * Additive Training Points (PA) awarded after a battle:
 * - Rank difference vs strongest opponent:
 *   higher = +0, equal = +1, 1 rank lower = +2, 2+ ranks lower = +3
 * - Outcome: won = +2, lost = +1, won while fainted or recalled = +1
 * - Multiple opponents (2+): +2
 */
export function calculateBattleTrainingPoints(
  input: CalculateBattleTrainingPointsInput = {},
): number {
  const participantTier = input.participantRank
    ? RANK_CONFIGS[input.participantRank]?.tier
    : undefined;
  const opponentTier = input.strongestOpponentRank
    ? RANK_CONFIGS[input.strongestOpponentRank]?.tier
    : undefined;

  let rankPa = 1; // default: equal rank
  if (participantTier !== undefined && opponentTier !== undefined) {
    const tierGap = opponentTier - participantTier;
    if (tierGap < 0) {
      rankPa = 0;
    } else if (tierGap === 0) {
      rankPa = 1;
    } else if (tierGap === 1) {
      rankPa = 2;
    } else {
      rankPa = 3;
    }
  }

  const outcome = input.outcome ?? 'won';
  const outcomePa = outcome === 'won' ? 2 : 1;

  const normalizedOpponentCount =
    typeof input.opponentCount === 'number' &&
    Number.isFinite(input.opponentCount)
      ? Math.floor(input.opponentCount)
      : 1;
  const multiOpponentPa = normalizedOpponentCount >= 2 ? 2 : 0;

  return rankPa + outcomePa + multiOpponentPa;
}

/**
 * alpha-2.2.S: Finds the NPC Trainer owning a given Pokémon instanceId,
 * prioritizing `activeNpcTrainerId` when provided.
 */
export function findNpcTrainerForPokemon(
  npcRoster: readonly NpcTrainer[],
  pokemonId: string,
  activeNpcTrainerId?: string | null,
): NpcTrainer | null {
  if (activeNpcTrainerId) {
    const active = npcRoster.find((n) => n.id === activeNpcTrainerId);
    if (active && active.team.some((p) => p.instanceId === pokemonId)) {
      return active;
    }
  }
  return (
    npcRoster.find((npc) => npc.team.some((p) => p.instanceId === pokemonId)) ??
    null
  );
}

/**
 * alpha-2.2.S: Returns all living Pokémon (currentHp > 0) in an NPC Trainer's team.
 */
export function getAliveNpcTeamPokemon(npcTrainer: NpcTrainer): PokemonInstance[] {
  return npcTrainer.team.filter((p) => p.currentHp > 0);
}

export interface BuildBattleVictorySummaryInput {
  encounterKind: 'wild' | 'npc';
  npcTrainer?: Pick<NpcTrainer, 'id' | 'name' | 'rank'> | null;
  participantPokemonIds?: readonly string[];
  participantRank?: RankId | null;
  strongestOpponentRank?: RankId | null;
  opponentCount?: number;
  outcome?: BattleTrainingOutcome;
  isBossOrAlphaWild?: boolean;
  grantVictory?: boolean;
}

/**
 * alpha-2.2.S: Builds the post-battle victory summary with rank-based prize money
 * for NPC trainers (0 for wild), additive Corebook 3.0 ITA p. 108 suggested
 * Training Points (PA), and participant IDs.
 */
export function buildBattleVictorySummary(
  input: BuildBattleVictorySummaryInput,
): BattleVictorySummary {
  const uniqueParticipants = Array.from(
    new Set((input.participantPokemonIds ?? []).filter(Boolean)),
  );
  const grantVictory = input.grantVictory ?? true;
  const outcome: BattleTrainingOutcome =
    input.outcome ?? (grantVictory ? 'won' : 'lost');

  if (input.encounterKind === 'npc' && input.npcTrainer) {
    const rank = input.npcTrainer.rank;
    const suggestedTrainingPoints = calculateBattleTrainingPoints({
      participantRank: input.participantRank,
      strongestOpponentRank: input.strongestOpponentRank ?? rank,
      opponentCount: input.opponentCount ?? 1,
      outcome,
    });
    return {
      encounterKind: 'npc',
      npcTrainerId: input.npcTrainer.id,
      npcTrainerName: input.npcTrainer.name,
      npcRank: rank,
      suggestedMoney: NPC_PRIZE_MONEY_BY_RANK[rank],
      suggestedTrainingPoints,
      grantVictory,
      participantPokemonIds: uniqueParticipants,
    };
  }

  const suggestedTrainingPoints = calculateBattleTrainingPoints({
    participantRank: input.participantRank,
    strongestOpponentRank: input.strongestOpponentRank,
    opponentCount: input.opponentCount ?? 1,
    outcome,
  });

  return {
    encounterKind: 'wild',
    suggestedMoney: 0,
    suggestedTrainingPoints,
    grantVictory,
    participantPokemonIds: uniqueParticipants,
  };
}

/**
 * alpha-2.2.S: Cleans transient in-battle flags on a Pokémon after combat ends,
 * strictly preserving currentHp, currentWill, lethalDamage, and persistent statuses.
 */
export function cleanPokemonAfterBattle(
  pokemon: PokemonInstance,
): PokemonInstance {
  const base = clearSwitchResetVolatiles(pokemon);
  const cleaned: PokemonInstance = {
    ...base,
    statuses: Array.isArray(base.statuses)
      ? base.statuses.filter((s) => !isTemporaryStatus(s.id))
      : [],
  };
  delete cleaned.chargingMove;
  delete cleaned.outOfRange;
  delete cleaned.flinched;
  delete cleaned.trappedRounds;
  delete cleaned.choiceLockedMoveId;
  delete cleaned.itemKnockedOff;
  delete cleaned.itemConsumedInBattle;
  delete cleaned.isSeeded;
  delete cleaned.isInfatuated;
  delete cleaned.tauntedRounds;
  delete cleaned.encoreRounds;
  delete cleaned.substituteHp;
  delete cleaned.perishSongRounds;
  delete cleaned.transformedState;
  delete cleaned.volatileAbilityId;
  delete cleaned.disguiseBroken;
  delete cleaned.iceFaceBroken;
  delete cleaned.iceFaceHp;
  delete cleaned.bladeFormeActive;
  delete cleaned.emergencyExitTriggered;
  delete cleaned.sturdyUsedThisScene;
  delete cleaned.hitByCatastrofeThisBattle;
  delete cleaned.lastDamageTakenThisRound;
  delete cleaned.batonPassBoostLockRecipientId;
  delete cleaned.battleHpHealedThisRound;
  delete cleaned.dynamaxExtraHp;
  return cleaned;
}
