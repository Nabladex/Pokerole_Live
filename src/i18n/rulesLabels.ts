import type {
  AttributeOrTraitKey,
  ContestCategory,
  CoverLevel,
  EntryHazardId,
  EnvChallengeId,
  ItemCategory,
  MoveCategory,
  MoveTarget,
  PokemonType,
  RankId,
  SceneEnvironmentId,
  ScreenId,
  SkillKey,
  StatModifiers,
  StatusAilmentId,
  TerrainId,
  TimeOfDayId,
  TransformationKind,
  VitaminTarget,
  WeatherId,
} from '../types';
import { getLanguage, type AppLanguage } from './store';

export interface BilingualLabel {
  it: string;
  en: string;
}

export const TYPE_LABELS: Record<PokemonType, BilingualLabel> = {
  Normal: { it: 'Normale', en: 'Normal' },
  Bug: { it: 'Coleottero', en: 'Bug' },
  Dark: { it: 'Buio', en: 'Dark' },
  Dragon: { it: 'Drago', en: 'Dragon' },
  Electric: { it: 'Elettro', en: 'Electric' },
  Fairy: { it: 'Folletto', en: 'Fairy' },
  Fight: { it: 'Lotta', en: 'Fighting' },
  Fire: { it: 'Fuoco', en: 'Fire' },
  Flying: { it: 'Volante', en: 'Flying' },
  Ghost: { it: 'Spettro', en: 'Ghost' },
  Grass: { it: 'Erba', en: 'Grass' },
  Ground: { it: 'Terra', en: 'Ground' },
  Ice: { it: 'Ghiaccio', en: 'Ice' },
  Poison: { it: 'Veleno', en: 'Poison' },
  Psychic: { it: 'Psico', en: 'Psychic' },
  Rock: { it: 'Roccia', en: 'Rock' },
  Steel: { it: 'Acciaio', en: 'Steel' },
  Water: { it: 'Acqua', en: 'Water' },
};

export const RANK_LABELS: Record<RankId, BilingualLabel> = {
  starter: { it: 'Iniziale', en: 'Starter' },
  rookie: { it: 'Principiante', en: 'Rookie' },
  standard: { it: 'Standard', en: 'Standard' },
  advanced: { it: 'Avanzato', en: 'Advanced' },
  expert: { it: 'Esperto', en: 'Expert' },
  ace: { it: 'Asso', en: 'Ace' },
  master: { it: 'Maestro', en: 'Master' },
  champion: { it: 'Campione', en: 'Champion' },
};

export const ATTRIBUTE_LABELS: Record<AttributeOrTraitKey, BilingualLabel> = {
  strength: { it: 'Forza', en: 'Strength' },
  dexterity: { it: 'Destrezza', en: 'Dexterity' },
  vitality: { it: 'Vitalità', en: 'Vitality' },
  special: { it: 'Speciale', en: 'Special' },
  insight: { it: 'Percezione', en: 'Insight' },
  tough: { it: 'Grinta', en: 'Tough' },
  cool: { it: 'Classe', en: 'Cool' },
  beauty: { it: 'Bellezza', en: 'Beauty' },
  cute: { it: 'Grazia', en: 'Cute' },
  clever: { it: 'Acume', en: 'Clever' },
  will: { it: 'Volontà', en: 'Will' },
};

export const SKILL_LABELS: Record<SkillKey, BilingualLabel> = {
  brawl: { it: 'Rissa', en: 'Brawl' },
  channel: { it: 'Incanalare', en: 'Channel' },
  clash: { it: 'Contrasto', en: 'Clash' },
  evasion: { it: 'Evasione', en: 'Evasion' },
  alert: { it: 'Allerta', en: 'Alert' },
  athletic: { it: 'Atletica', en: 'Athletic' },
  nature: { it: 'Natura', en: 'Nature' },
  stealth: { it: 'Furtività', en: 'Stealth' },
  charm: { it: 'Fascino', en: 'Allure' },
  etiquette: { it: 'Etichetta', en: 'Etiquette' },
  intimidate: { it: 'Intimidire', en: 'Intimidate' },
  perform: { it: 'Esibire', en: 'Perform' },
  throw: { it: 'Lancio', en: 'Throw' },
  weapons: { it: 'Armi', en: 'Weapons' },
  medicine: { it: 'Medicina', en: 'Medicine' },
  science: { it: 'Scienza', en: 'Science' },
  lore: { it: 'Storia', en: 'Lore' },
  crafts: { it: 'Artigianato', en: 'Crafts' },
  empathy: { it: 'Empatia', en: 'Empathy' },
};

export const STATUS_LABELS: Record<StatusAilmentId, BilingualLabel> = {
  burn1: { it: 'Bruciatura 1°', en: 'Burn 1' },
  burn2: { it: 'Bruciatura 2°', en: 'Burn 2' },
  burn3: { it: 'Bruciatura 3°', en: 'Burn 3' },
  paralysis: { it: 'Paralisi', en: 'Paralysis' },
  poison: { it: 'Avvelenamento', en: 'Poison' },
  badlyPoisoned: { it: 'Intossicazione', en: 'Badly Poisoned' },
  sleep: { it: 'Sonno', en: 'Sleep' },
  confusion: { it: 'Confusione', en: 'Confusion' },
  frozen: { it: 'Congelamento', en: 'Frozen' },
  infatuation: { it: 'Infatuazione', en: 'Infatuation' },
  disabled: { it: 'Inibizione', en: 'Disabled' },
};

export const MOVE_CATEGORY_LABELS: Record<MoveCategory, BilingualLabel> = {
  Physical: { it: 'Fisica', en: 'Physical' },
  Special: { it: 'Speciale', en: 'Special' },
  Support: { it: 'Supporto', en: 'Support' },
};

export const CONTEST_CATEGORY_LABELS: Record<ContestCategory, BilingualLabel> = {
  cool: { it: 'Classe', en: 'Cool' },
  beauty: { it: 'Bellezza', en: 'Beauty' },
  cute: { it: 'Grazia', en: 'Cute' },
  clever: { it: 'Acume', en: 'Clever' },
  tough: { it: 'Grinta', en: 'Tough' },
};

export const CONTEST_CATEGORY_DESCRIPTIONS: Record<
  ContestCategory,
  BilingualLabel
> = {
  cool: {
    it: 'Mosse scenografiche, carismatiche e decise che conquistano il pubblico con stile.',
    en: 'Bold, charismatic, and show-stopping moves that win over the crowd with style.',
  },
  beauty: {
    it: 'Mosse eleganti, luminose ed eteree capaci di incantare la giuria.',
    en: 'Graceful, radiant, and ethereal moves capable of enchanting the judges.',
  },
  cute: {
    it: 'Mosse tenere, gioiose e vivaci che strappano un sorriso agli spettatori.',
    en: 'Endearing, lively, and charming moves that bring a smile to the audience.',
  },
  clever: {
    it: 'Mosse astuta, tecniche e tattiche che sorprendono rivali e giudici.',
    en: 'Shrewd, technical, and tactical moves that surprise rivals and judges alike.',
  },
  tough: {
    it: 'Mosse potenti, coraggiose e resilienti che mostrano forza d’animo.',
    en: 'Powerful, fearless, and resilient moves that display sheer willpower.',
  },
};

export const WEATHER_LABELS: Record<WeatherId, BilingualLabel> = {
  none: { it: 'Nessun Meteo', en: 'Clear' },
  sunny: { it: 'Sole Cocente', en: 'Sunny' },
  rain: { it: 'Pioggia', en: 'Rain' },
  sandstorm: { it: 'Tempesta di Sabbia', en: 'Sandstorm' },
  hail: { it: 'Bufera', en: 'Hail' },
  snow: { it: 'Neve', en: 'Snow' },
  'harsh-sunlight': { it: 'Desertico', en: 'Harsh Sunlight' },
  'heavy-rain': { it: 'Temporale', en: 'Heavy Rain' },
  'strong-winds': { it: 'Vento Misterioso', en: 'Strong Winds' },
};

export const TERRAIN_LABELS: Record<TerrainId, BilingualLabel> = {
  none: { it: 'Nessun Campo', en: 'No Terrain' },
  grassy: { it: 'Campo Erboso', en: 'Grassy Terrain' },
  electric: { it: 'Campo Elettrico', en: 'Electric Terrain' },
  psychic: { it: 'Campo Psichico', en: 'Psychic Terrain' },
  misty: { it: 'Campo Nebbioso', en: 'Misty Terrain' },
};

export const ITEM_CATEGORY_LABELS: Record<ItemCategory, BilingualLabel> = {
  pokeball: { it: 'Poké Ball', en: 'Poké Balls' },
  healing: { it: 'Cure PS', en: 'HP Recovery' },
  status: { it: 'Cure Stato', en: 'Status Heals' },
  berry: { it: 'Bacche', en: 'Berries' },
  drink: { it: 'Bevande', en: 'Drinks' },
  care: { it: 'Cura & Cibo', en: 'Care & Food' },
  evolution: { it: 'Evolutivi', en: 'Evolution' },
  held: { it: 'Strumenti Tenuti', en: 'Held Items' },
  vitamin: { it: 'Vitamine', en: 'Vitamins' },
  tm: { it: 'MT / DT', en: 'TMs / TRs' },
  key: { it: 'Oggetti Chiave', en: 'Key Items' },
};

export const TIME_OF_DAY_LABELS: Record<TimeOfDayId, BilingualLabel> = {
  day: { it: 'Giorno', en: 'Day' },
  night: { it: 'Notte', en: 'Night' },
};

export const SCENE_ENVIRONMENT_LABELS: Record<
  SceneEnvironmentId,
  BilingualLabel
> = {
  open: { it: 'Aperto', en: 'Open' },
  cave: { it: 'Caverna', en: 'Cave' },
  water: { it: 'Acqua', en: 'Water' },
};

export const HAZARD_LABELS: Record<EntryHazardId, BilingualLabel> = {
  'stealth-rock': { it: 'Levitoroccia', en: 'Stealth Rock' },
  spikes: { it: 'Punte', en: 'Spikes' },
  'toxic-spikes': { it: 'Fielepunte', en: 'Toxic Spikes' },
  'sticky-web': { it: 'Rete Vischiosa', en: 'Sticky Web' },
};

export const SCREEN_LABELS: Record<ScreenId, BilingualLabel> = {
  reflect: { it: 'Riflesso (−1 Fis.)', en: 'Reflect (−1 Phys.)' },
  'light-screen': {
    it: 'Schermoluce (−1 Spe.)',
    en: 'Light Screen (−1 Spec.)',
  },
  'aurora-veil': { it: 'Velaurora (−1 Tutti)', en: 'Aurora Veil (−1 All)' },
};

export const COVER_LABELS: Record<CoverLevel, BilingualLabel> = {
  none: { it: 'Nessun Riparo', en: 'No Cover' },
  quarter: { it: 'Riparo 1/4 (+1 Dif)', en: '1/4 Cover (+1 Def)' },
  half: { it: 'Riparo 1/2 (+2 Dif)', en: '1/2 Cover (+2 Def)' },
  threeQuarters: { it: 'Riparo 3/4 (+3 Dif)', en: '3/4 Cover (+3 Def)' },
  full: { it: 'Riparo Completo (Blocco)', en: 'Full Cover (Block)' },
};

export const ENV_CHALLENGE_LABELS: Record<EnvChallengeId, BilingualLabel> = {
  none: {
    it: 'Nessuna Sfida Ambientale',
    en: 'No Environmental Challenge',
  },
  'enchanted-flowers': {
    it: 'Fiori Incantevoli',
    en: 'Enchanted Flowers',
  },
  sewer: {
    it: 'Fogna / Discarica',
    en: 'Sewer / Junkyard',
  },
  'dense-jungle': {
    it: 'Giungla Fitta',
    en: 'Dense Jungle',
  },
  'elevated-platforms': {
    it: 'Piattaforme Elevate',
    en: 'Elevated Platforms',
  },
  sprinklers: {
    it: 'Irrigatori',
    en: 'Sprinklers',
  },
  'fog-darkness': {
    it: 'Nebbia / Oscurità',
    en: 'Fog / Darkness',
  },
  mud: {
    it: 'Fango',
    en: 'Mud',
  },
  underwater: {
    it: "Sott'acqua",
    en: 'Underwater',
  },
  'on-fire': {
    it: 'Al Fuoco!',
    en: 'On Fire!',
  },
  'electric-discharges': {
    it: 'Scariche Elettriche',
    en: 'Electric Discharges',
  },
  'pokemon-graveyard': {
    it: 'Cimitero Pokémon',
    en: 'Pokémon Graveyard',
  },
  minefield: {
    it: 'Campo Minato',
    en: 'Minefield',
  },
  'healing-zones': {
    it: 'Zone di Cura',
    en: 'Healing Zones',
  },
  'shattered-world': {
    it: 'Mondo Infranto',
    en: 'Shattered World',
  },
  'final-destination': {
    it: 'Destinazione Finale',
    en: 'Final Destination',
  },
};

export const ENV_CHALLENGE_EFFECTS: Record<EnvChallengeId, BilingualLabel> = {
  none: {
    it: 'Campo standard senza pericoli ambientali.',
    en: 'Standard field with no environmental hazards.',
  },
  'enchanted-flowers': {
    it: 'Petali protettivi: blocca la Schivata (override Master) e riduce di 2 i danni subiti.',
    en: 'Protective petals: blocks Evade (GM override) and reduces damage taken by 2.',
  },
  sewer: {
    it: 'Miasmi tossici: a fine round 3 Dadi Opp. di Veleno (immuni Veleno/Acciaio).',
    en: 'Toxic fumes: at end of round roll 3 Chance Dice for Poison (Poison/Steel immune).',
  },
  'dense-jungle': {
    it: 'Fogliame fitto: +2 dadi alle prove di Furtività e Natura (nessuna penalità alle mosse a distanza).',
    en: 'Thick foliage: +2 dice to Stealth and Nature checks (no penalty to ranged moves).',
  },
  'elevated-platforms': {
    it: 'Equilibrio precario: a fine round i Pokémon non Volante fanno una prova Destrezza + Atletica (1 succ.) o subiscono 2 Danni Neutrali.',
    en: 'Precarious footing: at end of round non-Flying Pokémon roll Dexterity + Athletic (1 success) or take 2 Neutral Damage.',
  },
  sprinklers: {
    it: 'Acqua continua: tutti i Pokémon in campo sono considerati di Tipo Acqua per la Scena.',
    en: 'Constant water: all Pokémon on the field are treated as Water-type for the Scene.',
  },
  'fog-darkness': {
    it: 'Visibilità ridotta: tutte le Mosse hanno Bassa Precisione 1 (override Master disponibile).',
    en: 'Reduced visibility: all Moves have Low Accuracy 1 (GM override available).',
  },
  mud: {
    it: 'Terreno paludoso: −1 Destrezza e bloccati sul posto per tutti i Pokémon che toccano terra (override Master disponibile).',
    en: 'Boggy ground: −1 Dexterity and rooted in place for all grounded Pokémon (GM override available).',
  },
  underwater: {
    it: "Immersione: a fine round i Pokémon che non respirano sott'acqua tirano Vitalità (difficoltà +2 ogni round); chi fallisce Sviene immediatamente.",
    en: 'Submerged: at end of round Pokémon unable to breathe underwater roll Vitality (difficulty +2 each round); failure causes immediate Fainting.',
  },
  'on-fire': {
    it: 'Fiamme divampanti: a fine round 3 Dadi Opp. di Bruciatura di 2° grado a ogni Pokémon (immuni Fuoco).',
    en: 'Raging flames: at end of round roll 3 Chance Dice for 2nd-degree Burn on every Pokémon (Fire immune).',
  },
  'electric-discharges': {
    it: 'Aria elettrizzata: le Mosse di Tipo Elettro ottengono +1 Dado aggiuntivo ai danni.',
    en: 'Charged air: Electric-type Moves gain +1 extra Die to damage.',
  },
  'pokemon-graveyard': {
    it: 'Atmosfera spettrale: +2 Dadi ai tiri di Intimidire; i Pokémon non Spettro ottengono Fugafacile.',
    en: 'Eerie atmosphere: +2 Dice to Intimidate rolls; non-Ghost Pokémon gain Run Away.',
  },
  minefield: {
    it: 'Trappole esplosive: un Pokémon appena entrato in Campo subisce 1 Danno Neutrale (override Master disponibile).',
    en: 'Explosive traps: a Pokémon entering the Field takes 1 Neutral Damage (GM override available).',
  },
  'healing-zones': {
    it: "Punti rigenerativi: un Pokémon può spendere un'Azione per recuperare 2 PS o curare un Problema di Stato.",
    en: 'Restorative spots: a Pokémon may spend an Action to recover 2 HP or cure a Status Ailment.',
  },
  'shattered-world': {
    it: 'Distorsione spaziale: il bersaglio di ogni Mossa viene scelto casualmente tra tutti i Pokémon in campo (override Master disponibile).',
    en: 'Spatial distortion: each Move target is chosen randomly among all Pokémon on the field (GM override available).',
  },
  'final-destination': {
    it: 'Duello puro: non si possono usare Strumenti né le Manovre di Schivata o Scontro (override Master disponibile).',
    en: 'Pure duel: Items and Evade or Clash Maneuvers cannot be used (GM override available).',
  },
};

export const TRANSFORMATION_LABELS: Record<TransformationKind, BilingualLabel> =
  {
    none: { it: 'Nessuna Trasformazione', en: 'No Transformation' },
    mega: { it: 'Megaevoluzione', en: 'Mega Evolution' },
    dynamax: { it: 'Dynamax', en: 'Dynamax' },
    gigamax: { it: 'Gigamax', en: 'Gigantamax' },
    terastallize: { it: 'Teracristallizzazione', en: 'Terastallization' },
  };

export const NATURE_LABELS: Record<string, BilingualLabel> = {
  Allegra: { it: 'Allegra', en: 'Jolly' },
  Ardente: { it: 'Ardente', en: 'Rash' },
  Ardita: { it: 'Ardita', en: 'Hardy' },
  Audace: { it: 'Audace', en: 'Brave' },
  Birbona: { it: 'Birbona', en: 'Naughty' },
  Calma: { it: 'Calma', en: 'Calm' },
  Cauta: { it: 'Cauta', en: 'Careful' },
  Decisa: { it: 'Decisa', en: 'Adamant' },
  Docile: { it: 'Docile', en: 'Docile' },
  Fiacca: { it: 'Fiacca', en: 'Lax' },
  Furba: { it: 'Furba', en: 'Quirky' },
  Gentile: { it: 'Gentile', en: 'Gentle' },
  Ingenua: { it: 'Ingenua', en: 'Naive' },
  Lesta: { it: 'Lesta', en: 'Hasty' },
  Mite: { it: 'Mite', en: 'Mild' },
  Modesta: { it: 'Modesta', en: 'Modest' },
  Placida: { it: 'Placida', en: 'Relaxed' },
  Quieta: { it: 'Quieta', en: 'Quiet' },
  Ritrosa: { it: 'Ritrosa', en: 'Bashful' },
  Scaltra: { it: 'Scaltra', en: 'Impish' },
  Schiva: { it: 'Schiva', en: 'Lonely' },
  Seria: { it: 'Seria', en: 'Serious' },
  Sicura: { it: 'Sicura', en: 'Bold' },
  Timida: { it: 'Timida', en: 'Timid' },
  Vivace: { it: 'Vivace', en: 'Sassy' },
};

export const VITAMIN_TARGET_LABELS: Record<VitaminTarget, BilingualLabel> = {
  hp: { it: 'PS Base', en: 'Base HP' },
  strength: { it: 'Forza', en: 'Strength' },
  dexterity: { it: 'Destrezza', en: 'Dexterity' },
  vitality: { it: 'Vitalità', en: 'Vitality' },
  special: { it: 'Speciale', en: 'Special' },
  insight: { it: 'Percezione', en: 'Insight' },
  defense: { it: 'Difesa', en: 'Defense' },
  spDefense: { it: 'Difesa Speciale', en: 'Special Defense' },
  will: { it: 'Volontà (PV Max)', en: 'Will (Max Will)' },
};

export const MOVE_TARGET_LABELS: Record<MoveTarget, BilingualLabel> = {
  single: { it: 'Singolo', en: 'Single' },
  allFoes: { it: 'Tutti i nemici', en: 'All Foes' },
  self: { it: 'Sé stesso', en: 'Self' },
  ally: { it: 'Alleato', en: 'Ally' },
  allies: { it: 'Alleati', en: 'Allies' },
  area: { it: 'Area', en: 'Area' },
  battlefield: { it: 'Campo', en: 'Battlefield' },
};

export const STAT_MODIFIER_LABELS: Record<keyof StatModifiers, BilingualLabel> =
  {
    strength: { it: 'Forza', en: 'Strength' },
    special: { it: 'Speciale', en: 'Special' },
    dexterity: { it: 'Destrezza', en: 'Dexterity' },
    defense: { it: 'Difesa', en: 'Defense' },
    spDefense: { it: 'Dif. Sp.', en: 'Sp. Def.' },
    accuracy: { it: 'Precisione', en: 'Accuracy' },
  };

export const STATUS_SHORT_LABELS: Record<StatusAilmentId, BilingualLabel> = {
  burn1: { it: 'BRU', en: 'BRN' },
  burn2: { it: 'BRU 2', en: 'BRN 2' },
  burn3: { it: 'BRU 3', en: 'BRN 3' },
  paralysis: { it: 'PAR', en: 'PAR' },
  poison: { it: 'VEL', en: 'PSN' },
  badlyPoisoned: { it: 'TOS', en: 'TOX' },
  sleep: { it: 'SON', en: 'SLP' },
  confusion: { it: 'CON', en: 'CNF' },
  frozen: { it: 'GEL', en: 'FRZ' },
  infatuation: { it: 'INF', en: 'INF' },
  disabled: { it: 'INI', en: 'DIS' },
};

export const STAT_MODIFIER_SHORT_LABELS: Record<
  keyof StatModifiers,
  BilingualLabel
> = {
  strength: { it: 'For', en: 'Str' },
  special: { it: 'Spe', en: 'Spe' },
  dexterity: { it: 'Des', en: 'Dex' },
  defense: { it: 'Dif', en: 'Def' },
  spDefense: { it: 'D.Sp', en: 'Sp.D' },
  accuracy: { it: 'Prec', en: 'Acc' },
};

export const DYNAMAX_BARRIER_LABEL: BilingualLabel = {
  it: 'Dynabarriera',
  en: 'Max Guard',
};

export const DYNAMAX_MOVE_LABELS: Record<PokemonType, BilingualLabel> = {
  Normal: { it: 'Dynattacco', en: 'Max Strike' },
  Fire: { it: 'Dynafiammata', en: 'Max Flare' },
  Water: { it: 'Dynaflusso', en: 'Max Geyser' },
  Grass: { it: 'Dynaflora', en: 'Max Overgrowth' },
  Electric: { it: 'Dynasaetta', en: 'Max Lightning' },
  Ice: { it: 'Dynagelo', en: 'Max Hailstorm' },
  Fight: { it: 'Dynapugno', en: 'Max Knuckle' },
  Poison: { it: 'Dynacorrosione', en: 'Max Ooze' },
  Ground: { it: 'Dynasisma', en: 'Max Quake' },
  Flying: { it: 'Dynajet', en: 'Max Airstream' },
  Psychic: { it: 'Dynapsiche', en: 'Max Mindstorm' },
  Bug: { it: 'Dynainsetto', en: 'Max Flutterby' },
  Rock: { it: 'Dynamacigno', en: 'Max Rockfall' },
  Ghost: { it: 'Dynavuoto', en: 'Max Phantasm' },
  Dragon: { it: 'Dynadragone', en: 'Max Wyrmwind' },
  Dark: { it: 'Dynatenebre', en: 'Max Darkness' },
  Steel: { it: 'Dynametallo', en: 'Max Steelspike' },
  Fairy: { it: 'Dynafata', en: 'Max Starfall' },
};

export const TRADE_EVOLUTION_ITEM_LABELS: Record<string, BilingualLabel> = {
  metalcoperta: { it: 'Metalcoperta', en: 'Metal Coat' },
  'roccia-di-re': { it: 'Roccia di Re', en: "King's Rock" },
  elettrorizzatore: { it: 'Elettrorizzatore', en: 'Electirizer' },
  magmatore: { it: 'Magmatore', en: 'Magmarizer' },
  copertura: { it: 'Copertura', en: 'Protector' },
  dubbiodisco: { it: 'Dubbiodisco', en: 'Dubious Disc' },
  'squama-drago': { it: 'Squama Drago', en: 'Dragon Scale' },
  upgrade: { it: 'Upgrade', en: 'Upgrade' },
  'dente-abissi': { it: 'Dente Abissi', en: 'Deep Sea Tooth' },
  'squama-abissi': { it: 'Squama Abissi', en: 'Deep Sea Scale' },
  'squama-bella': { it: 'Squama Bella', en: 'Prism Scale' },
  'bustina-aromi': { it: 'Bustina Aromi', en: 'Sachet' },
  dolcespuma: { it: 'Dolcespuma', en: 'Whipped Dream' },
  terrorpanno: { it: 'Terrorpanno', en: 'Reaper Cloth' },
};

function resolveLabel(
  map: Record<string, BilingualLabel>,
  key: string | null | undefined,
  lang: AppLanguage,
): string {
  if (typeof key !== 'string' || key.length === 0) {
    return '';
  }
  const entry = Object.prototype.hasOwnProperty.call(map, key)
    ? map[key]
    : undefined;
  if (!entry) {
    return key;
  }
  return entry[lang] ?? entry.it ?? key;
}

export function getLocalizedTypeLabel(
  type: PokemonType | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(TYPE_LABELS, type, lang);
}

export function getLocalizedRankLabel(
  rank: RankId | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(RANK_LABELS, rank, lang);
}

export function getLocalizedAttributeLabel(
  attr: AttributeOrTraitKey | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(ATTRIBUTE_LABELS, attr, lang);
}

export function getLocalizedSkillLabel(
  skill: SkillKey | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(SKILL_LABELS, skill, lang);
}

export function getLocalizedStatusLabel(
  statusId: StatusAilmentId | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(STATUS_LABELS, statusId, lang);
}

export function getLocalizedMoveCategoryLabel(
  category: MoveCategory | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(MOVE_CATEGORY_LABELS, category, lang);
}

export function getLocalizedContestCategoryLabel(
  category: ContestCategory | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(CONTEST_CATEGORY_LABELS, category, lang);
}

export function getLocalizedContestCategoryDescription(
  category: ContestCategory | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(CONTEST_CATEGORY_DESCRIPTIONS, category, lang);
}

export function getLocalizedWeatherLabel(
  weather: WeatherId | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(WEATHER_LABELS, weather, lang);
}

export function getLocalizedTerrainLabel(
  terrain: TerrainId | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(TERRAIN_LABELS, terrain, lang);
}

export function getLocalizedItemCategoryLabel(
  category: ItemCategory | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(ITEM_CATEGORY_LABELS, category, lang);
}

export function getLocalizedTimeOfDayLabel(
  timeOfDay: TimeOfDayId | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(TIME_OF_DAY_LABELS, timeOfDay, lang);
}

export function getLocalizedSceneEnvironmentLabel(
  environment: SceneEnvironmentId | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(SCENE_ENVIRONMENT_LABELS, environment, lang);
}

export function getLocalizedHazardLabel(
  hazard: EntryHazardId | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(HAZARD_LABELS, hazard, lang);
}

export function getLocalizedScreenLabel(
  screen: ScreenId | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(SCREEN_LABELS, screen, lang);
}

export function getLocalizedCoverLabel(
  cover: CoverLevel | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(COVER_LABELS, cover, lang);
}

export function getLocalizedEnvChallengeLabel(
  challenge: EnvChallengeId | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(ENV_CHALLENGE_LABELS, challenge, lang);
}

export function getLocalizedEnvChallengeEffect(
  challenge: EnvChallengeId | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(ENV_CHALLENGE_EFFECTS, challenge, lang);
}

export function getLocalizedTransformationLabel(
  kind: TransformationKind | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(TRANSFORMATION_LABELS, kind, lang);
}

export function getLocalizedNatureLabel(
  nature: string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(NATURE_LABELS, nature, lang);
}

export function getLocalizedVitaminTargetLabel(
  target: VitaminTarget | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(VITAMIN_TARGET_LABELS, target, lang);
}

export function getLocalizedMoveTargetLabel(
  target: MoveTarget | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(MOVE_TARGET_LABELS, target, lang);
}

export function getLocalizedStatModifierLabel(
  stat: keyof StatModifiers | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(STAT_MODIFIER_LABELS, stat, lang);
}

export function getLocalizedTradeEvolutionItemLabel(
  itemId: string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(TRADE_EVOLUTION_ITEM_LABELS, itemId, lang);
}

export function getLocalizedStatusShortLabel(
  statusId: StatusAilmentId | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(STATUS_SHORT_LABELS, statusId, lang);
}

export function getLocalizedStatModifierShortLabel(
  stat: keyof StatModifiers | string,
  lang: AppLanguage = getLanguage(),
): string {
  return resolveLabel(STAT_MODIFIER_SHORT_LABELS, stat, lang);
}

export function getLocalizedDynamaxMoveName(
  moveType: PokemonType | string,
  category: MoveCategory | string,
  lang: AppLanguage = getLanguage(),
): string {
  if (category === 'Support') {
    return DYNAMAX_BARRIER_LABEL[lang] ?? DYNAMAX_BARRIER_LABEL.it;
  }
  const entry = Object.prototype.hasOwnProperty.call(
    DYNAMAX_MOVE_LABELS,
    moveType,
  )
    ? DYNAMAX_MOVE_LABELS[moveType as PokemonType]
    : undefined;
  if (!entry) {
    return lang === 'en' ? `Max ${moveType}` : `Dyna-${moveType}`;
  }
  return entry[lang] ?? entry.it;
}
