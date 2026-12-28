import {
  calculateDerivedStats,
  doesMoveBypassSubstitute,
  findNpcTrainerForPokemon,
  getCombatantSide,
  getEffectiveAbilityId,
  normalizeTrainer,
  resolveBattleSides,
  stripWildNicknameSuffix,
  type AccuracyInput,
  type DamageRollResult,
  type TurnTrackerCombatantInput,
} from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  STAT_MODIFIER_LABELS,
  formatLocalizedTime,
  getLocalizedAbilityName,
  getLocalizedStatModifierShortLabel,
  translate,
  type AppLanguage,
} from '../../i18n';
import {
  resolveRoomCombatant,
  type RoomCombatant,
} from '../../services/roomHelpers';
import type {
  AbilityData,
  ActiveTransformation,
  ArenaState,
  AttributeOrTraitKey,
  BattleSide,
  BattlefieldState,
  CombatLogEntry,
  CombatantTurnEntry,
  CombatantTurnSide,
  DefenseRuleMode,
  ItemData,
  MoveData,
  NpcTrainer,
  PendingReactionPrompt,
  PokeBallId,
  PokemonInstance,
  PokemonSpecies,
  ScreenId,
  SkillKey,
  StatModifiers,
  StatusAilmentId,
  Trainer,
  WeatherId,
} from '../../types';
import type {
  CombatantOwnerBadge,
  MasterBannerToneStylesMap,
} from './types';

export const BALL_IDS: PokeBallId[] = [
  'poke-ball',
  'great-ball',
  'ultra-ball',
  'dusk-ball',
  'fast-ball',
  'heavy-ball',
  'quick-ball',
  'luxury-ball',
  'net-ball',
  'dive-ball',
  'timer-ball',
  'heal-ball',
  'repeat-ball',
  'premier-ball',
  'nest-ball',
  'safari-ball',
  'dynamax-ball',
  'master-ball',
];

export const STAT_MODIFIER_ORDER: readonly (keyof StatModifiers)[] = [
  'strength',
  'special',
  'dexterity',
  'defense',
  'spDefense',
  'accuracy',
];

export function getLocalizedModifierKeys(
  lang?: AppLanguage,
): Array<{ key: keyof StatModifiers; label: string }> {
  return STAT_MODIFIER_ORDER.map((key) => ({
    key,
    label: getLocalizedStatModifierShortLabel(key, lang),
  }));
}

export const MODIFIER_KEYS: Array<{ key: keyof StatModifiers; label: string }> =
  getLocalizedModifierKeys('it');

export const MODIFIER_LABELS_IT: Record<keyof StatModifiers, string> = {
  strength: STAT_MODIFIER_LABELS.strength.it,
  special: STAT_MODIFIER_LABELS.special.it,
  dexterity: STAT_MODIFIER_LABELS.dexterity.it,
  defense: STAT_MODIFIER_LABELS.defense.it,
  spDefense: STAT_MODIFIER_LABELS.spDefense.it,
  accuracy: STAT_MODIFIER_LABELS.accuracy.it,
};

export const STATUS_OPTIONS: StatusAilmentId[] = [
  'burn1',
  'burn2',
  'burn3',
  'paralysis',
  'poison',
  'badlyPoisoned',
  'sleep',
  'confusion',
  'frozen',
];

export const MASTER_BANNER_TONE_STYLES: MasterBannerToneStylesMap = {
  action_you: {
    container:
      'border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-accent-emerald)]/12',
    dot: 'bg-[var(--pr-accent-emerald)]',
    badge:
      'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]',
  },
  reaction_you: {
    container:
      'border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-accent-crimson)]/12',
    dot: 'bg-[var(--pr-accent-crimson)] ring-2 ring-[var(--pr-accent-crimson)]/40 pr-pulse-once',
    badge:
      'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson-text)]',
  },
  waiting: {
    container:
      'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/10',
    dot: 'bg-[var(--pr-accent-sky)] ring-2 ring-[var(--pr-accent-sky)]/35 pr-pulse-once',
    badge:
      'border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]',
  },
  paused: {
    container:
      'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/12',
    dot: 'bg-[var(--pr-accent-gold)]',
    badge:
      'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]',
  },
  warning: {
    container:
      'border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-accent-crimson)]/12',
    dot: 'bg-[var(--pr-accent-crimson)]',
    badge:
      'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson-text)]',
  },
  round_end: {
    container:
      'border-[var(--pr-accent-emerald)]/55 bg-[var(--pr-accent-emerald)]/12',
    dot: 'bg-[var(--pr-accent-emerald)]',
    badge:
      'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]',
  },
  idle: {
    container: 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)]',
    dot: 'bg-[var(--pr-text-muted)]',
    badge:
      'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]',
  },
};

export function buildNpcByPokemonIdMap(
  npcRoster: readonly NpcTrainer[],
  activeNpcTrainerId?: string | null,
): Map<string, NpcTrainer> {
  const map = new Map<string, NpcTrainer>();
  if (activeNpcTrainerId) {
    const active = npcRoster.find((n) => n.id === activeNpcTrainerId);
    if (active) {
      for (const p of active.team) {
        if (!map.has(p.instanceId)) {
          map.set(p.instanceId, active);
        }
      }
    }
  }
  for (const npc of npcRoster) {
    for (const p of npc.team) {
      if (!map.has(p.instanceId)) {
        map.set(p.instanceId, npc);
      }
    }
  }
  return map;
}

export function buildRoomCombatantByRefIdMap(
  roomCombatants: readonly RoomCombatant[],
): Map<string, RoomCombatant> {
  const map = new Map<string, RoomCombatant>();
  for (const c of roomCombatants) {
    if (!map.has(c.refId)) {
      map.set(c.refId, c);
    }
  }
  for (const c of roomCombatants) {
    if (!map.has(c.pokemon.instanceId)) {
      map.set(c.pokemon.instanceId, c);
    }
  }
  return map;
}

function findRoomCombatantReadonly(
  roomCombatants: readonly RoomCombatant[],
  refId: string,
): RoomCombatant | null {
  for (const c of roomCombatants) {
    if (c.refId === refId) return c;
  }
  for (const c of roomCombatants) {
    if (c.pokemon.instanceId === refId) return c;
  }
  return null;
}

export function resolveCombatantOwnerBadge(params: {
  pkmn: PokemonInstance | null;
  refId: string | null;
  isLive: boolean;
  roomCombatants: readonly RoomCombatant[];
  npcRoster: readonly NpcTrainer[];
  activeNpcTrainerId?: string | null;
  localTrainerName: string;
  npcByPokemonId?: ReadonlyMap<string, NpcTrainer>;
  roomCombatantByRefId?: ReadonlyMap<string, RoomCombatant>;
  lang?: AppLanguage;
}): CombatantOwnerBadge {
  const {
    pkmn,
    refId,
    isLive,
    roomCombatants,
    npcRoster,
    activeNpcTrainerId,
    localTrainerName,
    npcByPokemonId,
    roomCombatantByRefId,
    lang,
  } = params;
  if (pkmn) {
    const npc = npcByPokemonId
      ? (npcByPokemonId.get(pkmn.instanceId) ?? null)
      : findNpcTrainerForPokemon(
          npcRoster,
          pkmn.instanceId,
          activeNpcTrainerId,
        );
    if (npc) {
      return { kind: 'npc', label: npc.name };
    }
  }
  const trainerFallback = translate(
    'arena.helpers.trainerFallback',
    undefined,
    lang,
  );
  const wildLabel = translate('arena.helpers.wildLabel', undefined, lang);
  if (isLive && refId) {
    const rc = roomCombatantByRefId
      ? (roomCombatantByRefId.get(refId) ?? null)
      : findRoomCombatantReadonly(roomCombatants, refId);
    if (rc && rc.ownerId !== 'wild') {
      return { kind: 'player', label: rc.ownerName || trainerFallback };
    }
  }
  if (pkmn?.isWild) {
    return { kind: 'wild', label: wildLabel };
  }
  if (!isLive && pkmn) {
    return { kind: 'player', label: localTrainerName || trainerFallback };
  }
  return { kind: 'wild', label: wildLabel };
}

export function formatCombatantDisplayName(
  pkmn: PokemonInstance | null | undefined,
  isNpcOwned = false,
): string {
  if (!pkmn) return '—';
  if (pkmn.isWild || isNpcOwned) {
    return stripWildNicknameSuffix(pkmn.nickname);
  }
  return pkmn.nickname;
}

export function sanitizeTwoTurnState(p: PokemonInstance): PokemonInstance {
  if (!p.chargingMove && !p.outOfRange) return p;
  const isInterrupted =
    p.currentHp <= 0 ||
    Boolean(p.flinched) ||
    p.statuses.some((s) => s.id === 'sleep' || s.id === 'frozen');
  if (!isInterrupted) return p;
  return {
    ...p,
    chargingMove: null,
    outOfRange: null,
  };
}

export function createCombatLogEntry(
  round: number,
  kind: CombatLogEntry['kind'],
  text: string,
  suffix = '',
  lang?: AppLanguage,
): CombatLogEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${suffix}`,
    timestamp: formatLocalizedTime(
      new Date(),
      {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      },
      lang,
    ),
    round,
    kind,
    text,
  };
}

const abilityIndexCache = new WeakMap<
  GameData['abilities'],
  Map<string, AbilityData>
>();

function getAbilityIndex(
  abilities: GameData['abilities'],
): Map<string, AbilityData> {
  const cached = abilityIndexCache.get(abilities);
  if (cached) return cached;
  const index = new Map<string, AbilityData>();
  for (const a of abilities) {
    const idKey = a.id.toLowerCase();
    if (!index.has(idKey)) index.set(idKey, a);
    const nameKey = a.name.toLowerCase();
    if (!index.has(nameKey)) index.set(nameKey, a);
    const nameItKey = a.nameIt.toLowerCase();
    if (!index.has(nameItKey)) index.set(nameItKey, a);
  }
  abilityIndexCache.set(abilities, index);
  return index;
}

export function resolveAbilityName(
  data: GameData,
  abilityId: string,
  lang?: AppLanguage,
): string {
  const exact = data.abilitiesMap?.[abilityId];
  if (exact) return getLocalizedAbilityName(exact, lang);
  if (!Array.isArray(data.abilities)) return abilityId;
  const norm = abilityId.trim().toLowerCase();
  const matched = getAbilityIndex(data.abilities).get(norm);
  return matched ? getLocalizedAbilityName(matched, lang) : abilityId;
}

export function resolveAbilityNameIt(data: GameData, abilityId: string): string {
  return resolveAbilityName(data, abilityId, 'it');
}

export function resolveCombatantByRefPure(params: {
  refId: string | null;
  isLive: boolean;
  roomCombatants: RoomCombatant[];
  allLocalCombatants: readonly PokemonInstance[];
  combatantsById: Record<string, PokemonInstance | undefined>;
  roomCombatantByRefId?: ReadonlyMap<string, RoomCombatant>;
}): PokemonInstance | null {
  const {
    refId,
    isLive,
    roomCombatants,
    allLocalCombatants,
    combatantsById,
    roomCombatantByRefId,
  } = params;
  if (!refId) return null;
  if (isLive) {
    if (roomCombatantByRefId) {
      return roomCombatantByRefId.get(refId)?.pokemon ?? null;
    }
    return resolveRoomCombatant(roomCombatants, refId)?.pokemon ?? null;
  }
  return (
    combatantsById[refId] ??
    allLocalCombatants.find((p) => p.instanceId === refId) ??
    null
  );
}

export function resolveTrainerEntryHpPure(params: {
  entry: CombatantTurnEntry;
  isLive: boolean;
  roomPlayerId: string | null;
  trainer: Trainer;
  normalizedTrainer?: Trainer;
}): number {
  const { entry, isLive, roomPlayerId, trainer, normalizedTrainer } = params;
  const isSelfTrainer =
    entry.refId === 'trainer:local' ||
    (isLive && roomPlayerId && entry.ownerId === roomPlayerId);
  if (isSelfTrainer) {
    const normT = normalizedTrainer ?? normalizeTrainer(trainer);
    return normT.currentHp ?? Math.max(1, (normT.vitality ?? 1) + 4);
  }
  return 5;
}

export function buildHpByRefIdPure(params: {
  isLive: boolean;
  roomCombatants: readonly RoomCombatant[];
  allLocalCombatants: readonly PokemonInstance[];
  turnEntries: readonly CombatantTurnEntry[];
  roomPlayerId: string | null;
  trainer: Trainer;
  overrides?: Record<string, number>;
}): Record<string, number> {
  const {
    isLive,
    roomCombatants,
    allLocalCombatants,
    turnEntries,
    roomPlayerId,
    trainer,
    overrides,
  } = params;
  const map: Record<string, number> = {};
  if (isLive) {
    for (const c of roomCombatants) {
      map[c.refId] = c.pokemon.currentHp;
    }
  } else {
    for (const p of allLocalCombatants) {
      map[p.instanceId] = p.currentHp;
    }
  }
  for (const entry of turnEntries) {
    if (entry.entityKind === 'trainer') {
      map[entry.refId] = resolveTrainerEntryHpPure({
        entry,
        isLive,
        roomPlayerId,
        trainer,
      });
    }
  }
  if (overrides) {
    for (const [k, v] of Object.entries(overrides)) {
      map[k] = v;
    }
  }
  return map;
}

export function buildTurnCombatantInputPure(params: {
  refId: string;
  attackerRefId: string | null;
  defenderRefId: string | null;
  activeArena: ArenaState;
  activeWeather: WeatherId;
  activeBattlefield: BattlefieldState;
  activeDefenseMode: DefenseRuleMode;
  isLive: boolean;
  roomCombatants: RoomCombatant[];
  allLocalCombatants: readonly PokemonInstance[];
  team: readonly PokemonInstance[];
  speciesMap: GameData['speciesMap'];
}): TurnTrackerCombatantInput | null {
  const {
    refId,
    attackerRefId,
    defenderRefId,
    activeArena,
    activeWeather,
    activeBattlefield,
    activeDefenseMode,
    isLive,
    roomCombatants,
    allLocalCombatants,
    team,
    speciesMap,
  } = params;
  const isAtkRef = refId === attackerRefId;
  const isDefRef = refId === defenderRefId;
  const sideMods = isAtkRef
    ? activeArena.attackerModifiers
    : isDefRef
      ? activeArena.defenderModifiers
      : undefined;
  const derivedOpts = {
    weather: activeWeather,
    terrain: activeBattlefield.terrain,
    tailwindActive: isAtkRef
      ? (activeBattlefield.attackerTailwindRounds ?? 0) > 0
      : isDefRef
        ? (activeBattlefield.defenderTailwindRounds ?? 0) > 0
        : false,
  };
  if (isLive) {
    const rc = resolveRoomCombatant(roomCombatants, refId);
    if (!rc) return null;
    const sp = speciesMap[rc.pokemon.speciesId];
    if (!sp) return null;
    const dv = calculateDerivedStats(
      rc.pokemon,
      sp,
      activeDefenseMode,
      sideMods,
      derivedOpts,
    );
    const side: CombatantTurnSide = rc.ownerId === 'wild' ? 'foes' : 'players';
    return {
      refId: rc.refId,
      ownerId: rc.ownerId,
      displayName: rc.pokemon.nickname,
      side,
      baseInitiative: dv.baseInitiative,
      currentHp: rc.pokemon.currentHp,
    };
  }
  const pkmn = allLocalCombatants.find((p) => p.instanceId === refId);
  if (!pkmn) return null;
  const sp = speciesMap[pkmn.speciesId];
  if (!sp) return null;
  const dv = calculateDerivedStats(
    pkmn,
    sp,
    activeDefenseMode,
    sideMods,
    derivedOpts,
  );
  const isPlayerSide = team.some((p) => p.instanceId === refId);
  return {
    refId: pkmn.instanceId,
    ownerId: isPlayerSide ? 'local-player' : 'wild',
    displayName: pkmn.nickname,
    side: isPlayerSide ? 'players' : 'foes',
    baseInitiative: dv.baseInitiative,
    currentHp: pkmn.currentHp,
  };
}

export function isMasterPromptDefenderNpcOrWildPure(params: {
  prompt: PendingReactionPrompt;
  resolveCombatantByRef: (refId: string | null) => PokemonInstance | null;
  activeNpcRoster: readonly NpcTrainer[];
  activeNpcTrainerId?: string | null;
  npcByPokemonId?: ReadonlyMap<string, NpcTrainer>;
}): boolean {
  const {
    prompt,
    resolveCombatantByRef,
    activeNpcRoster,
    activeNpcTrainerId,
    npcByPokemonId,
  } = params;
  if (prompt.defenderRefId.startsWith('wild:')) return true;
  if (
    !prompt.defenderOwnerId ||
    prompt.defenderOwnerId === 'wild' ||
    prompt.defenderOwnerId === 'npc'
  ) {
    return true;
  }
  const mon = resolveCombatantByRef(prompt.defenderRefId);
  if (!mon) return false;
  if (mon.isWild) return true;
  if (npcByPokemonId) {
    return npcByPokemonId.has(mon.instanceId);
  }
  return Boolean(
    findNpcTrainerForPokemon(activeNpcRoster, mon.instanceId, activeNpcTrainerId),
  );
}

export function resolveMasterOwnerLabelPure(params: {
  ownerId?: string;
  refId?: string;
  isLive: boolean;
  trainerName: string;
  roomPlayers?: Record<string, { trainerName: string }>;
  roomCombatants: readonly RoomCombatant[];
  activeNpcRoster: readonly NpcTrainer[];
  activeNpcTrainerId?: string | null;
  resolveCombatantByRef: (refId: string | null) => PokemonInstance | null;
  npcByPokemonId?: ReadonlyMap<string, NpcTrainer>;
  roomCombatantByRefId?: ReadonlyMap<string, RoomCombatant>;
  lang?: AppLanguage;
}): string | null {
  const {
    ownerId,
    refId,
    isLive,
    trainerName,
    roomPlayers,
    roomCombatants,
    activeNpcRoster,
    activeNpcTrainerId,
    resolveCombatantByRef,
    npcByPokemonId,
    roomCombatantByRefId,
    lang,
  } = params;
  const trainerFallback = translate(
    'arena.helpers.trainerFallback',
    undefined,
    lang,
  );
  const masterLabel = translate('arena.helpers.masterLabel', undefined, lang);
  const wildLabel = translate('arena.helpers.wildLabel', undefined, lang);
  if (refId?.startsWith('trainer:')) {
    if (refId === 'trainer:local') {
      return trainerName.trim() || trainerFallback;
    }
    if (refId.startsWith('trainer:player:')) {
      const pid = refId.slice('trainer:player:'.length);
      return roomPlayers?.[pid]?.trainerName || trainerFallback;
    }
    if (refId.startsWith('trainer:npc:')) {
      const npcId = refId.slice('trainer:npc:'.length);
      return activeNpcRoster.find((n) => n.id === npcId)?.name || masterLabel;
    }
  }
  const pkmn = refId ? resolveCombatantByRef(refId) : null;
  if (pkmn || refId) {
    const badge = resolveCombatantOwnerBadge({
      pkmn,
      refId: refId ?? null,
      isLive,
      roomCombatants,
      npcRoster: activeNpcRoster,
      activeNpcTrainerId,
      localTrainerName: trainerName.trim() || trainerFallback,
      npcByPokemonId,
      roomCombatantByRefId,
      lang,
    });
    if (
      badge.kind === 'wild' &&
      !pkmn &&
      isLive &&
      ownerId &&
      ownerId !== 'wild' &&
      ownerId !== 'npc'
    ) {
      return roomPlayers?.[ownerId]?.trainerName || badge.label;
    }
    return badge.label;
  }
  if (ownerId === 'wild') return wildLabel;
  if (ownerId === 'npc') return masterLabel;
  if (ownerId && isLive) {
    return roomPlayers?.[ownerId]?.trainerName || null;
  }
  return null;
}

export function buildCombatantTransformPatch(params: {
  battlefield: Pick<
    BattlefieldState,
    | 'transformsByRefId'
    | 'dynamaxUsedByTrainerId'
    | 'teraUsedByTrainerId'
    | 'zMoveUsedByTrainerId'
  >;
  slot: 'attacker' | 'defender';
  refId?: string | null;
  transform: ActiveTransformation;
  trainerId?: string | null;
}): Partial<BattlefieldState> {
  const { battlefield, slot, refId, transform, trainerId } = params;
  const patch: Partial<BattlefieldState> =
    slot === 'attacker'
      ? { attackerTransform: transform }
      : { defenderTransform: transform };
  if (refId) {
    patch.transformsByRefId = {
      ...(battlefield.transformsByRefId ?? {}),
      [refId]: transform,
    };
  }
  if (transform.kind === 'dynamax' || transform.kind === 'gigamax') {
    patch.dynamaxUsedInBattle = true;
    if (trainerId) {
      patch.dynamaxUsedByTrainerId = {
        ...(battlefield.dynamaxUsedByTrainerId ?? {}),
        [trainerId]: true,
      };
    }
  }
  if (transform.kind === 'terastallize') {
    patch.teraUsedInBattle = true;
    if (trainerId) {
      patch.teraUsedByTrainerId = {
        ...(battlefield.teraUsedByTrainerId ?? {}),
        [trainerId]: true,
      };
    }
  }
  if (transform.zMoveUsed) {
    patch.zMoveUsedInBattle = true;
    if (trainerId) {
      patch.zMoveUsedByTrainerId = {
        ...(battlefield.zMoveUsedByTrainerId ?? {}),
        [trainerId]: true,
      };
    }
  }
  return patch;
}

export function clampDynamaxHpForMega(
  pokemon: PokemonInstance | null | undefined,
  maxHp: number | undefined,
  prevTransform: ActiveTransformation | null | undefined,
): PokemonInstance | null | undefined {
  if (
    pokemon &&
    typeof maxHp === 'number' &&
    (prevTransform?.kind === 'dynamax' || prevTransform?.kind === 'gigamax') &&
    pokemon.currentHp > maxHp
  ) {
    return { ...pokemon, currentHp: maxHp };
  }
  return pokemon;
}

export function resolveCombatantTransform(params: {
  battlefield: BattlefieldState;
  refId?: string | null;
  role?: 'attacker' | 'defender';
  attackerRefId?: string | null;
  defenderRefId?: string | null;
}): ActiveTransformation | undefined {
  const { battlefield, refId, role, attackerRefId, defenderRefId } = params;
  const mapped = refId
    ? battlefield.transformsByRefId?.[refId] ?? undefined
    : undefined;
  if (mapped && mapped.kind !== 'none') {
    return mapped;
  }
  if (role === 'attacker' || (refId && attackerRefId && refId === attackerRefId)) {
    const slotTransform = battlefield.attackerTransform ?? undefined;
    if (slotTransform && slotTransform.kind !== 'none') {
      return slotTransform;
    }
    return mapped ?? slotTransform;
  }
  if (role === 'defender' || (refId && defenderRefId && refId === defenderRefId)) {
    const slotTransform = battlefield.defenderTransform ?? undefined;
    if (slotTransform && slotTransform.kind !== 'none') {
      return slotTransform;
    }
    return mapped ?? slotTransform;
  }
  return mapped;
}

export interface ResolveTargetCombatContextParams {
  arena: Pick<
    ArenaState,
    | 'attackerId'
    | 'defenderId'
    | 'attackerModifiers'
    | 'defenderModifiers'
    | 'modifiersByRefId'
    | 'battlefield'
  >;
  battlefield?: BattlefieldState;
  targetRefId: string;
  attackerRefId?: string | null;
  defenderRefId?: string | null;
}

export interface TargetCombatContext {
  targetSide: BattleSide | null;
  modifiers: StatModifiers;
  transform: ActiveTransformation | undefined;
  screens: ScreenId[];
}

/**
 * Resolves a target's combat context in multi-target and single-target Arena flows:
 * - `modifiers` from `arena.modifiersByRefId` with primary slot fallback
 * - `transform` via `resolveCombatantTransform` (`battlefield.transformsByRefId` + slot fallback)
 * - side-specific `screens` via `resolveBattleSides` and `getCombatantSide`
 */
export function resolveTargetCombatContext(
  params: ResolveTargetCombatContextParams,
): TargetCombatContext {
  const { arena, targetRefId } = params;
  const primaryAttackerId =
    params.attackerRefId !== undefined ? params.attackerRefId : arena.attackerId;
  const primaryDefenderId =
    params.defenderRefId !== undefined ? params.defenderRefId : arena.defenderId;
  const battlefield = params.battlefield ?? arena.battlefield;

  const mappedMods = arena.modifiersByRefId?.[targetRefId];
  let modifiers: StatModifiers;
  if (mappedMods && Object.keys(mappedMods).length > 0) {
    modifiers = { ...mappedMods };
  } else if (primaryDefenderId && targetRefId === primaryDefenderId) {
    modifiers = { ...(arena.defenderModifiers ?? {}) };
  } else if (primaryAttackerId && targetRefId === primaryAttackerId) {
    modifiers = { ...(arena.attackerModifiers ?? {}) };
  } else {
    modifiers = { ...(mappedMods ?? {}) };
  }

  const transform = battlefield
    ? resolveCombatantTransform({
        battlefield,
        refId: targetRefId,
        attackerRefId: primaryAttackerId,
        defenderRefId: primaryDefenderId,
      })
    : undefined;

  const sides = resolveBattleSides({
    attackerId: primaryAttackerId ?? null,
    defenderId: primaryDefenderId ?? null,
    battlefield,
  });
  const targetSide = getCombatantSide(targetRefId, sides);
  const attackerSide = primaryAttackerId
    ? getCombatantSide(primaryAttackerId, sides)
    : null;
  const defenderSide = primaryDefenderId
    ? getCombatantSide(primaryDefenderId, sides)
    : null;

  const attackerScreens = battlefield?.attackerScreens ?? [];
  const defenderScreens = battlefield?.defenderScreens ?? [];
  let screens: ScreenId[];
  if (primaryAttackerId && targetRefId === primaryAttackerId) {
    screens = [...attackerScreens];
  } else if (primaryDefenderId && targetRefId === primaryDefenderId) {
    screens = [...defenderScreens];
  } else if (targetSide && attackerSide && targetSide === attackerSide) {
    screens = [...attackerScreens];
  } else if (targetSide && defenderSide && targetSide === defenderSide) {
    screens = [...defenderScreens];
  } else if (targetSide === 'ally') {
    screens = [...attackerScreens];
  } else {
    screens = [...defenderScreens];
  }

  return {
    targetSide,
    modifiers,
    transform,
    screens,
  };
}

export function resolveCombatantTailwindActive(params: {
  battlefield: BattlefieldState;
  targetRefId?: string | null;
  attackerRefId?: string | null;
  defenderRefId?: string | null;
  allySideIds?: readonly string[];
  foeSideIds?: readonly string[];
}): boolean {
  const {
    battlefield,
    targetRefId,
    attackerRefId,
    defenderRefId,
    allySideIds,
    foeSideIds,
  } = params;
  const attackerTailwind = (battlefield.attackerTailwindRounds ?? 0) > 0;
  const defenderTailwind = (battlefield.defenderTailwindRounds ?? 0) > 0;

  if (targetRefId && attackerRefId && targetRefId === attackerRefId) {
    return attackerTailwind;
  }
  if (targetRefId && defenderRefId && targetRefId === defenderRefId) {
    return defenderTailwind;
  }

  const allies = allySideIds ?? battlefield.allySideIds ?? [];
  const foes = foeSideIds ?? battlefield.foeSideIds ?? [];
  if (targetRefId) {
    if (allies.includes(targetRefId)) {
      if (attackerRefId && allies.includes(attackerRefId)) {
        return attackerTailwind;
      }
      if (defenderRefId && allies.includes(defenderRefId)) {
        return defenderTailwind;
      }
      return attackerTailwind;
    }
    if (foes.includes(targetRefId)) {
      if (attackerRefId && foes.includes(attackerRefId)) {
        return attackerTailwind;
      }
      if (defenderRefId && foes.includes(defenderRefId)) {
        return defenderTailwind;
      }
      return defenderTailwind;
    }
  }

  return defenderTailwind;
}

export interface BuildAccuracyInputParams {
  attacker: PokemonInstance;
  attackerSpecies: PokemonSpecies;
  move: MoveData;
  defender?: PokemonInstance | null;
  actionNumber: number;
  defenseMode: DefenseRuleMode;
  battlefield: BattlefieldState;
  weather?: WeatherId;
  attackerRefId?: string | null;
  defenderRefId?: string | null;
  attackerModifiers?: StatModifiers;
  ignorePainWithWill?: boolean;
  ignoredPainSuccesses?: number;
  extraDice?: number;
  preferredAttribute?: AttributeOrTraitKey;
  preferredSkill?: SkillKey;
  masterOverride?: boolean;
}

export function buildAccuracyInput(
  params: BuildAccuracyInputParams,
): AccuracyInput {
  const {
    attacker,
    attackerSpecies,
    move,
    defender,
    actionNumber,
    defenseMode,
    battlefield,
    weather,
    attackerRefId,
    defenderRefId,
    attackerModifiers,
    ignorePainWithWill,
    ignoredPainSuccesses,
    extraDice,
    preferredAttribute,
    preferredSkill,
    masterOverride,
  } = params;

  return {
    attacker,
    attackerSpecies,
    move,
    defender: defender ?? undefined,
    actionNumber,
    defenseMode,
    attackerModifiers,
    ignorePainWithWill,
    ignoredPainSuccesses,
    extraDice,
    preferredAttribute,
    preferredSkill,
    weather,
    terrain: battlefield.terrain,
    envChallenge: battlefield.envChallenge,
    attackerTransform: resolveCombatantTransform({
      battlefield,
      refId: attackerRefId,
      role: 'attacker',
      attackerRefId,
      defenderRefId,
    }),
    defenderTransform: resolveCombatantTransform({
      battlefield,
      refId: defenderRefId,
      role: 'defender',
      attackerRefId,
      defenderRefId,
    }),
    ...(masterOverride !== undefined ? { masterOverride } : {}),
  };
}

export interface BuildReactionOptionsParams {
  attacker?: PokemonInstance | null;
  battlefield: BattlefieldState;
  weather?: WeatherId;
  targetDefenderRefId?: string | null;
  targetAttackerRefId?: string | null;
  attackerRefId?: string | null;
  defenderRefId?: string | null;
  allySideIds?: readonly string[];
  foeSideIds?: readonly string[];
  defenderModifiers?: StatModifiers;
  ignorePainWithWill?: boolean;
  ignoredPainSuccesses?: number;
  clashMove?: MoveData;
  itemsMap?: Record<string, ItemData>;
  isReactionMove?: boolean;
  isDelayedReactionMove?: boolean;
  isZMove?: boolean;
  clashUsesZMove?: boolean;
  masterOverride?: boolean;
}

export function buildReactionOptions(params: BuildReactionOptionsParams) {
  const {
    attacker,
    battlefield,
    weather,
    targetDefenderRefId,
    targetAttackerRefId,
    attackerRefId,
    defenderRefId,
    allySideIds,
    foeSideIds,
    defenderModifiers,
    ignorePainWithWill,
    ignoredPainSuccesses,
    clashMove,
    itemsMap,
    isReactionMove,
    isDelayedReactionMove,
    isZMove,
    clashUsesZMove,
    masterOverride,
  } = params;

  const effectiveDefRefId = targetDefenderRefId ?? defenderRefId;
  const effectiveAtkRefId = targetAttackerRefId ?? attackerRefId;

  return {
    attacker: attacker ?? undefined,
    weather,
    terrain: battlefield.terrain,
    envChallenge: battlefield.envChallenge,
    defenderTailwindActive: resolveCombatantTailwindActive({
      battlefield,
      targetRefId: effectiveDefRefId,
      attackerRefId,
      defenderRefId,
      allySideIds,
      foeSideIds,
    }),
    attackerTransform: resolveCombatantTransform({
      battlefield,
      refId: effectiveAtkRefId,
      role: effectiveAtkRefId === attackerRefId || !effectiveAtkRefId ? 'attacker' : undefined,
      attackerRefId,
      defenderRefId,
    }),
    defenderTransform: resolveCombatantTransform({
      battlefield,
      refId: effectiveDefRefId,
      role: effectiveDefRefId === defenderRefId || !effectiveDefRefId ? 'defender' : undefined,
      attackerRefId,
      defenderRefId,
    }),
    defenderModifiers,
    ignorePainWithWill,
    ignoredPainSuccesses,
    clashMove,
    itemsMap,
    isReactionMove,
    isDelayedReactionMove,
    ...(isZMove !== undefined ? { isZMove } : {}),
    ...(clashUsesZMove !== undefined ? { clashUsesZMove } : {}),
    masterOverride,
  };
}

export interface BuildDamageApplicationOptionsParams {
  attacker?: PokemonInstance | string | null;
  move?: MoveData | null;
  damageResult?: Pick<
    DamageRollResult,
    'applyLethalDamage' | 'breakdown' | 'isZMove'
  > | null;
  isLethal?: boolean;
  isZMove?: boolean;
  masterOverride?: boolean;
  isOhko?: boolean;
  bypassSubstitute?: boolean;
  itemsMap?: Record<string, ItemData>;
  rng?: () => number;
}

export function buildDamageApplicationOptions(
  params: BuildDamageApplicationOptionsParams,
) {
  const {
    attacker,
    move,
    damageResult,
    isLethal,
    isZMove,
    masterOverride,
    isOhko,
    bypassSubstitute,
    itemsMap,
    rng,
  } = params;

  const attackerObj =
    typeof attacker === 'object' && attacker !== null ? attacker : undefined;
  const attackerAbility = attackerObj
    ? getEffectiveAbilityId(attackerObj)
    : typeof attacker === 'string'
      ? attacker
      : undefined;

  const resolvedBypassSubstitute =
    bypassSubstitute !== undefined
      ? bypassSubstitute
      : move
        ? doesMoveBypassSubstitute(move, attackerObj, attackerAbility)
        : false;

  const baseIsLethal =
    isLethal !== undefined
      ? isLethal
      : Boolean(move?.isLethal || damageResult?.applyLethalDamage);

  // Corebook v3.0 ITA [p. 626]: Le Mosse Z non infliggono mai Danni Letali (salvo Override Master)
  const effectiveIsZMove = Boolean(isZMove ?? damageResult?.isZMove);
  const resolvedIsLethal =
    effectiveIsZMove && !masterOverride ? false : baseIsLethal;

  const resolvedIsOhko =
    isOhko !== undefined ? isOhko : Boolean(damageResult?.breakdown?.isOhko);

  return {
    attacker: attacker ?? undefined,
    isLethal: resolvedIsLethal,
    isOhko: resolvedIsOhko,
    bypassSubstitute: resolvedBypassSubstitute,
    itemsMap,
    ...(rng ? { rng } : {}),
  };
}
