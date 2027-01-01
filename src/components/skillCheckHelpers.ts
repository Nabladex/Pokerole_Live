import {
  RANK_CONFIGS,
  TRAINER_SKILL_GROUPS,
  calculateDerivedStats,
  calculateTrainerDerivedStats,
  getEffectivePhysicalAttribute,
  rollDicePool,
  type SkillCheckResult,
} from '../engine';
import type { TranslationKey } from '../i18n';
import {
  buildRoomCombatants,
  type RoomPlayerEntry,
} from '../services/roomHelpers';
import type {
  AttributeOrTraitKey,
  NpcTrainer,
  PokemonInstance,
  PokemonSkillKey,
  SocialAttributeKey,
  Trainer,
  TrainerSkillKey,
} from '../types';

export type StandardActorKind = 'trainer' | 'pokemon' | 'custom';

export type RosterPokemonSource = 'team' | 'player' | 'wild' | 'npc';

export interface RosterPokemonOption {
  key: string;
  label: string;
  groupKey: string;
  groupLabel: string;
  source: RosterPokemonSource;
  npcId?: string;
  pokemon: PokemonInstance;
  isLocalOwned: boolean;
  isLocallyEditable: boolean;
}

export interface RosterPokemonGroup {
  groupKey: string;
  groupLabel: string;
  options: RosterPokemonOption[];
}

export function buildSkillCheckPokemonRoster(params: {
  isLive: boolean;
  isMasterOrLocal: boolean;
  roomPlayers?: Record<string, RoomPlayerEntry>;
  roomWildRoster?: readonly PokemonInstance[];
  roomNpcRoster?: readonly NpcTrainer[];
  roomPlayerId: string;
  localTeam: readonly PokemonInstance[];
  localWildRoster: readonly PokemonInstance[];
  localNpcRoster: readonly NpcTrainer[];
  labels: {
    team: string;
    wild: string;
    npcFallback: string;
  };
}): RosterPokemonOption[] {
  const {
    isLive,
    isMasterOrLocal,
    roomPlayers,
    roomWildRoster,
    roomNpcRoster,
    roomPlayerId,
    localTeam,
    localWildRoster,
    localNpcRoster,
    labels,
  } = params;

  const result: RosterPokemonOption[] = [];
  const seenInstanceIds = new Set<string>();

  const pushUnique = (opt: RosterPokemonOption) => {
    const id = opt.pokemon.instanceId;
    if (!id || seenInstanceIds.has(id)) return;
    seenInstanceIds.add(id);
    result.push(opt);
  };

  if (isLive) {
    const combatants = buildRoomCombatants(
      {
        players: roomPlayers ?? {},
        wildRoster: [...(roomWildRoster ?? [])],
      },
      roomPlayerId,
    );

    for (const c of combatants) {
      if (c.ownerId === 'wild') {
        pushUnique({
          key: c.refId,
          label: `${c.pokemon.nickname} (${labels.wild})`,
          groupKey: 'wild',
          groupLabel: labels.wild,
          source: 'wild',
          pokemon: c.pokemon,
          isLocalOwned: false,
          isLocallyEditable: isMasterOrLocal,
        });
      } else {
        const groupLabel = c.isLocalOwner
          ? labels.team
          : c.ownerName.trim() || labels.team;
        pushUnique({
          key: c.refId,
          label: `${c.pokemon.nickname} (${c.ownerName})`,
          groupKey: c.isLocalOwner ? 'team' : `player:${c.ownerId}`,
          groupLabel,
          source: c.isLocalOwner ? 'team' : 'player',
          pokemon: c.pokemon,
          isLocalOwned: c.isLocalOwner,
          isLocallyEditable: c.isLocalOwner,
        });
      }
    }

    for (const npc of roomNpcRoster ?? []) {
      const npcLabel = npc.name.trim() || labels.npcFallback;
      for (const pkmn of npc.team ?? []) {
        pushUnique({
          key: `npc:${npc.id}:${pkmn.instanceId}`,
          label: `${pkmn.nickname} (${npcLabel})`,
          groupKey: `npc:${npc.id}`,
          groupLabel: npcLabel,
          source: 'npc',
          npcId: npc.id,
          pokemon: pkmn,
          isLocalOwned: false,
          isLocallyEditable: isMasterOrLocal,
        });
      }
    }

    return result;
  }

  for (const p of localTeam) {
    pushUnique({
      key: `team:${p.instanceId}`,
      label: `${p.nickname} (${labels.team})`,
      groupKey: 'team',
      groupLabel: labels.team,
      source: 'team',
      pokemon: p,
      isLocalOwned: true,
      isLocallyEditable: true,
    });
  }

  for (const w of localWildRoster) {
    pushUnique({
      key: `wild:${w.instanceId}`,
      label: `${w.nickname} (${labels.wild})`,
      groupKey: 'wild',
      groupLabel: labels.wild,
      source: 'wild',
      pokemon: w,
      isLocalOwned: false,
      isLocallyEditable: true,
    });
  }

  for (const npc of localNpcRoster) {
    const npcLabel = npc.name.trim() || labels.npcFallback;
    for (const pkmn of npc.team ?? []) {
      pushUnique({
        key: `npc:${npc.id}:${pkmn.instanceId}`,
        label: `${pkmn.nickname} (${npcLabel})`,
        groupKey: `npc:${npc.id}`,
        groupLabel: npcLabel,
        source: 'npc',
        npcId: npc.id,
        pokemon: pkmn,
        isLocalOwned: false,
        isLocallyEditable: true,
      });
    }
  }

  return result;
}

export function groupRosterPokemonOptions(
  options: readonly RosterPokemonOption[],
): RosterPokemonGroup[] {
  const groups: RosterPokemonGroup[] = [];
  const byKey = new Map<string, RosterPokemonGroup>();

  for (const opt of options) {
    let group = byKey.get(opt.groupKey);
    if (!group) {
      group = {
        groupKey: opt.groupKey,
        groupLabel: opt.groupLabel,
        options: [],
      };
      byKey.set(opt.groupKey, group);
      groups.push(group);
    }
    group.options.push(opt);
  }

  return groups;
}

export interface CustomPoolSkillCheckResult
  extends Omit<SkillCheckResult, 'actorKind'> {
  actorKind: 'custom';
}

export type StandardSkillCheckResult =
  | SkillCheckResult
  | CustomPoolSkillCheckResult;

export function rollCustomPoolSkillCheck(
  input: {
    label?: string;
    dicePool: number;
    bonusSuccesses?: number;
    requiredSuccesses?: number;
    contextLabel?: string;
    labels: {
      defaultActor: string;
      succShort: string;
      succeeded: string;
      failed: string;
      critSucceeded: string;
      critFailed: string;
      formatSummary: (params: {
        prefix: string;
        actor: string;
        pool: number;
        mod: string;
        required: number;
        net: number;
        succShort: string;
        outcome: string;
      }) => string;
    };
  },
  rng: () => number = Math.random,
): CustomPoolSkillCheckResult {
  const dicePool = Number.isFinite(input.dicePool)
    ? Math.max(1, Math.min(20, Math.trunc(input.dicePool)))
    : 1;
  const bonusDelta = Number.isFinite(input.bonusSuccesses ?? 0)
    ? Math.max(-5, Math.min(5, Math.trunc(input.bonusSuccesses ?? 0)))
    : 0;
  const requiredSuccesses = Number.isFinite(input.requiredSuccesses ?? 1)
    ? Math.max(1, Math.min(10, Math.trunc(input.requiredSuccesses ?? 1)))
    : 1;

  const diceRoll = rollDicePool(dicePool, rng);
  const netSuccesses = Math.max(0, diceRoll.successes + bonusDelta);
  const succeeded = netSuccesses >= requiredSuccesses;
  const isCriticalSuccess = succeeded && netSuccesses >= requiredSuccesses + 3;
  const isCriticalFailure =
    !succeeded && netSuccesses <= requiredSuccesses - 3;

  const actorName = input.label?.trim() || input.labels.defaultActor;
  const modSuffix =
    bonusDelta !== 0
      ? ` (${bonusDelta > 0 ? '+' : ''}${bonusDelta} ${input.labels.succShort})`
      : '';
  const outcomeTag = isCriticalSuccess
    ? input.labels.critSucceeded
    : succeeded
      ? input.labels.succeeded
      : isCriticalFailure
        ? input.labels.critFailed
        : input.labels.failed;
  const trimmedContext = input.contextLabel?.trim() ?? '';
  const prefix = trimmedContext ? `[${trimmedContext}] ` : '';

  const formulaText = `${dicePool} d6${modSuffix}`;
  const summaryText = input.labels.formatSummary({
    prefix,
    actor: actorName,
    pool: dicePool,
    mod: modSuffix,
    required: requiredSuccesses,
    net: netSuccesses,
    succShort: input.labels.succShort,
    outcome: outcomeTag,
  });

  return {
    actorName,
    actorKind: 'custom',
    attributeLabel: formulaText,
    attributeValue: dicePool,
    skillLabel: '',
    skillValue: 0,
    rankBonusDice: 0,
    extraDice: 0,
    dicePool,
    requiredSuccesses,
    painPenalty: 0,
    confusionPenalty: 0,
    bonusWillSuccess: bonusDelta > 0 ? bonusDelta : 0,
    diceRoll,
    netSuccesses,
    succeeded,
    isCriticalSuccess,
    isCriticalFailure,
    formulaText,
    summaryText,
  };
}

export type TrainerAttrKey =
  | 'strength'
  | 'dexterity'
  | 'vitality'
  | 'insight'
  | SocialAttributeKey
  | 'will';

export type OpposedSourceKind = 'trainer' | 'pokemon' | 'custom';

export interface OpposedSideState {
  source: OpposedSourceKind;
  pokemonKey: string;
  trainerAttr: TrainerAttrKey;
  trainerSkill: string;
  pokemonAttr: AttributeOrTraitKey;
  pokemonSkill: PokemonSkillKey | 'none';
  extraDice: number;
  extraDiceDraft: string;
  spendWill: boolean;
  customName: string;
  customPool: number;
  customPoolDraft: string;
  customBonusSuccesses: number;
  customBonusSuccessesDraft: string;
}

export const TRAINER_ATTR_LIST: TrainerAttrKey[] = [
  'strength',
  'dexterity',
  'vitality',
  'insight',
  'tough',
  'cool',
  'beauty',
  'cute',
  'clever',
  'will',
];

export const POKEMON_ATTR_LIST: Array<{ key: AttributeOrTraitKey }> = [
  { key: 'strength' },
  { key: 'dexterity' },
  { key: 'vitality' },
  { key: 'special' },
  { key: 'insight' },
  { key: 'tough' },
  { key: 'cool' },
  { key: 'beauty' },
  { key: 'cute' },
  { key: 'clever' },
  { key: 'will' },
];

export const POKEMON_SKILL_LIST: Array<{ key: PokemonSkillKey }> = [
  { key: 'alert' },
  { key: 'athletic' },
  { key: 'nature' },
  { key: 'stealth' },
  { key: 'charm' },
  { key: 'etiquette' },
  { key: 'intimidate' },
  { key: 'perform' },
  { key: 'brawl' },
  { key: 'channel' },
  { key: 'clash' },
  { key: 'evasion' },
];

export const POKEMON_PRESETS: Array<{
  label: string;
  labelKey: TranslationKey;
  attr: AttributeOrTraitKey;
  skill: PokemonSkillKey;
}> = [
  {
    label: 'Esplorazione (Per + Allerta)',
    labelKey: 'skillCheck.preset.pokemon.explore',
    attr: 'insight',
    skill: 'alert',
  },
  {
    label: 'Atletica (For + Atletica)',
    labelKey: 'skillCheck.preset.pokemon.athletic',
    attr: 'strength',
    skill: 'athletic',
  },
  {
    label: 'Furtività (Des + Furtività)',
    labelKey: 'skillCheck.preset.pokemon.stealth',
    attr: 'dexterity',
    skill: 'stealth',
  },
  {
    label: 'Natura (Per + Natura)',
    labelKey: 'skillCheck.preset.pokemon.nature',
    attr: 'insight',
    skill: 'nature',
  },
  {
    label: 'Intimidire (Grinta + Intimidire)',
    labelKey: 'skillCheck.preset.pokemon.intimidate',
    attr: 'tough',
    skill: 'intimidate',
  },
  {
    label: 'Fascino (Grazia + Fascino)',
    labelKey: 'skillCheck.preset.pokemon.allure',
    attr: 'cute',
    skill: 'charm',
  },
  {
    label: 'Esibizione (Classe + Esibire)',
    labelKey: 'skillCheck.preset.pokemon.perform',
    attr: 'cool',
    skill: 'perform',
  },
  {
    label: 'Schivata (Des + Evasione)',
    labelKey: 'skillCheck.preset.pokemon.evasion',
    attr: 'dexterity',
    skill: 'evasion',
  },
];

export function getPokemonAttributeRating(
  pokemon: PokemonInstance | null,
  attr: AttributeOrTraitKey,
  derived: ReturnType<typeof calculateDerivedStats> | null,
): number {
  if (!pokemon) return 0;
  if (attr === 'will') {
    return derived?.maxWill ?? (pokemon.attributes.insight ?? 1) + 2;
  }
  if (
    attr === 'strength' ||
    attr === 'dexterity' ||
    attr === 'vitality' ||
    attr === 'special' ||
    attr === 'insight'
  ) {
    return pokemon.attributes[attr] ?? 1;
  }
  return pokemon.socialAttributes?.[attr] ?? 1;
}

export function computeStandardPoolPreview(params: {
  actorKind: StandardActorKind;
  trainer: Trainer;
  trainerDerived: ReturnType<typeof calculateTrainerDerivedStats>;
  trainerAttr: TrainerAttrKey;
  trainerSkill: string;
  pokemon: PokemonInstance | null;
  pokemonDerived: ReturnType<typeof calculateDerivedStats> | null;
  pokemonSpeciesId?: string;
  pokemonAttr: AttributeOrTraitKey;
  pokemonSkill: PokemonSkillKey | 'none';
  extraDice: number;
  customPool?: number;
}): number {
  if (params.actorKind === 'custom') {
    const raw = params.customPool ?? 1;
    if (!Number.isFinite(raw)) return 1;
    return Math.max(1, Math.min(20, Math.trunc(raw)));
  }
  if (params.actorKind === 'trainer') {
    const { trainer, trainerDerived, trainerAttr, trainerSkill, extraDice } =
      params;
    const rankCfg = RANK_CONFIGS[trainer.rank] ?? RANK_CONFIGS.starter;
    const isParalyzed = (trainer.statuses ?? []).some(
      (s) => s.id === 'paralysis',
    );
    const effDex = isParalyzed
      ? Math.max(0, trainer.dexterity - 2)
      : trainer.dexterity;

    let attrValue = 1;
    if (trainerAttr === 'will') {
      attrValue = trainerDerived.maxWill;
    } else if (trainerAttr === 'dexterity') {
      attrValue = effDex;
    } else if (
      trainerAttr === 'strength' ||
      trainerAttr === 'vitality' ||
      trainerAttr === 'insight'
    ) {
      attrValue = trainer[trainerAttr];
    } else {
      attrValue = trainer.socialAttributes?.[trainerAttr] ?? 1;
    }

    let skillValue = 0;
    if (trainerSkill.startsWith('extra:')) {
      const extraSkillId = trainerSkill.slice(6);
      const found = (trainer.extraSkills ?? []).find(
        (s) => s.id === extraSkillId,
      );
      skillValue = found?.value ?? 0;
    } else if (trainerSkill !== 'none') {
      skillValue = trainer.skills?.[trainerSkill as TrainerSkillKey] ?? 0;
    }

    return Math.max(
      0,
      attrValue + skillValue + rankCfg.skillRollBonusDice + extraDice,
    );
  }

  const {
    pokemon,
    pokemonDerived,
    pokemonSpeciesId,
    pokemonAttr,
    pokemonSkill,
    extraDice,
  } = params;
  if (!pokemon) return 0;
  const rankCfg = RANK_CONFIGS[pokemon.rank] ?? RANK_CONFIGS.rookie;

  let attrValue = 1;
  if (pokemonAttr === 'will') {
    attrValue =
      pokemonDerived?.maxWill ?? (pokemon.attributes.insight ?? 1) + 2;
  } else if (
    pokemonAttr === 'strength' ||
    pokemonAttr === 'dexterity' ||
    pokemonAttr === 'vitality' ||
    pokemonAttr === 'special' ||
    pokemonAttr === 'insight'
  ) {
    attrValue = getEffectivePhysicalAttribute(pokemon, pokemonAttr, undefined, {
      speciesId: pokemonSpeciesId ?? pokemon.speciesId,
    });
  } else {
    attrValue = pokemon.socialAttributes?.[pokemonAttr] ?? 1;
  }

  const skillValue =
    pokemonSkill !== 'none' ? (pokemon.skills?.[pokemonSkill] ?? 0) : 0;

  return Math.max(
    0,
    attrValue + skillValue + rankCfg.skillRollBonusDice + extraDice,
  );
}

export function computeOpposedSidePoolPreview(params: {
  side: Pick<
    OpposedSideState,
    | 'source'
    | 'trainerAttr'
    | 'trainerSkill'
    | 'pokemonAttr'
    | 'pokemonSkill'
    | 'extraDice'
    | 'customPool'
  >;
  trainer: Trainer;
  trainerDerived: ReturnType<typeof calculateTrainerDerivedStats>;
  pokemon: PokemonInstance | null;
  pokemonDerived: ReturnType<typeof calculateDerivedStats> | null;
  pokemonSpeciesId?: string;
}): number {
  const {
    side,
    trainer,
    trainerDerived,
    pokemon,
    pokemonDerived,
    pokemonSpeciesId,
  } = params;
  if (side.source === 'custom') {
    if (!Number.isFinite(side.customPool)) return 0;
    return Math.max(0, Math.min(30, Math.trunc(side.customPool)));
  }
  return computeStandardPoolPreview({
    actorKind: side.source,
    trainer,
    trainerDerived,
    trainerAttr: side.trainerAttr,
    trainerSkill: side.trainerSkill,
    pokemon,
    pokemonDerived,
    pokemonSpeciesId,
    pokemonAttr: side.pokemonAttr,
    pokemonSkill: side.pokemonSkill,
    extraDice: side.extraDice,
  });
}

export const POKEMON_SKILL_SET = new Set<string>(
  POKEMON_SKILL_LIST.map((s) => s.key),
);
export const TRAINER_SKILL_SET = new Set<string>(
  TRAINER_SKILL_GROUPS.flatMap((g) => g.items.map((it) => it.key)),
);

export interface PrefillSelection {
  trainerAttr: TrainerAttrKey;
  trainerSkill: string;
  pokemonAttr: AttributeOrTraitKey;
  pokemonSkill: PokemonSkillKey | 'none';
}

export interface PrefillTokenUpdate {
  dialogView: 'skill' | 'medicine';
  checkMode: 'standard';
  attachToExtended: boolean;
  clearExtendedFeedback: boolean;
  selection: PrefillSelection | null;
  actorKind?: 'trainer' | 'pokemon';
  pokemonId?: string;
}

function resolvePrefillTrainerAttr(raw?: string): TrainerAttrKey {
  if (!raw) return 'insight';
  const normalized = raw.trim().toLowerCase();
  return TRAINER_ATTR_LIST.includes(normalized as TrainerAttrKey)
    ? (normalized as TrainerAttrKey)
    : 'insight';
}

function resolvePrefillPokemonAttr(raw?: string): AttributeOrTraitKey {
  if (!raw) return 'vitality';
  const normalized = raw.trim().toLowerCase();
  return POKEMON_ATTR_LIST.some((a) => a.key === normalized)
    ? (normalized as AttributeOrTraitKey)
    : 'vitality';
}

function resolvePrefillTrainerSkill(raw?: string): string {
  if (!raw) return 'alert';
  const trimmed = raw.trim();
  const normalized = trimmed.toLowerCase();
  if (normalized === 'none') return 'none';
  if (normalized.startsWith('extra:')) {
    const extraId = trimmed.slice(6).trim();
    return extraId ? `extra:${extraId}` : 'alert';
  }
  return TRAINER_SKILL_SET.has(normalized) ? normalized : 'alert';
}

function resolvePrefillPokemonSkill(
  raw?: string,
): PokemonSkillKey | 'none' {
  if (!raw) return 'athletic';
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'none') return 'none';
  return POKEMON_SKILL_SET.has(normalized)
    ? (normalized as PokemonSkillKey)
    : 'athletic';
}

export function resolvePrefillSelection(
  prefillAttribute?: string,
  prefillSkill?: string,
): PrefillSelection {
  return {
    trainerAttr: resolvePrefillTrainerAttr(prefillAttribute),
    trainerSkill: resolvePrefillTrainerSkill(prefillSkill),
    pokemonAttr: resolvePrefillPokemonAttr(prefillAttribute),
    pokemonSkill: resolvePrefillPokemonSkill(prefillSkill),
  };
}

export function computePrefillTokenUpdate(params: {
  initialMode: 'standard' | 'extended' | 'medicine';
  hasMasterRequest: boolean;
  prefillAttribute?: string;
  prefillSkill?: string;
  prefillActorKind?: 'trainer' | 'pokemon';
  prefillPokemonId?: string;
}): PrefillTokenUpdate {
  const isExtended = params.initialMode === 'extended';
  const shouldApplyPrefill =
    !params.hasMasterRequest &&
    (isExtended || params.initialMode === 'standard');
  const trimmedPokemonId = params.prefillPokemonId?.trim();
  return {
    dialogView: params.initialMode === 'medicine' ? 'medicine' : 'skill',
    checkMode: 'standard',
    attachToExtended: isExtended,
    clearExtendedFeedback: isExtended,
    selection: shouldApplyPrefill
      ? resolvePrefillSelection(params.prefillAttribute, params.prefillSkill)
      : null,
    ...(!params.hasMasterRequest && params.prefillActorKind
      ? { actorKind: params.prefillActorKind }
      : {}),
    ...(!params.hasMasterRequest && trimmedPokemonId
      ? { pokemonId: trimmedPokemonId }
      : {}),
  };
}
