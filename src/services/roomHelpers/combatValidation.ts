import { getHeldItemEffect } from '../../engine/heldItems';
import { canOverwriteWeather } from '../../engine/weather';
import type {
  ArenaState,
  BattlefieldState,
  CombatLogEntry,
  DetailedStatModifiers,
  EntryHazardId,
  MasterBattleOptions,
  PendingEntryAbilityPrompt,
  PendingReactionPrompt,
  PokemonInstance,
  ScreenId,
  StatModifiers,
  TerrainId,
  WeatherId,
} from '../../types';
import type {
  CombatantSwitchPayload,
  CombatHitResolutionPayload,
  MultiKoReplacementEntry,
  MultiKoReplacementsPayload,
  MultiTargetCombatHitPayload,
  MultiTargetResolutionEntry,
} from './combat';
import {
  MAX_LIVE_BATTLE_EXTRA_DICE,
  MIN_LIVE_BATTLE_EXTRA_DICE,
  isFiniteNumber,
  validateRollResultObject,
  validateSceneIgnoredPainMap,
} from './numericGuards';
import {
  clampPokemonCombatVitals,
  normalizePokemonInstance,
} from './normalize';
import {
  VALID_WEATHER_IDS,
  buildRoomCombatants,
  isPlainObject,
  resolveRoomCombatant,
  type RoomDocument,
  type RoomLiveBattleState,
  type RoomRole,
} from './shared';

export const PLAYER_COMBAT_MASTER_ONLY_ERROR =
  'Azione consentita solo al Master della stanza.';
export const PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR =
  'Puoi modificare solo il tuo allenatore e la tua squadra.';

export interface PlayerCombatValidationContext {
  roomDoc: RoomDocument | null;
  playerId: string;
  role?: RoomRole | null;
}

export const PLAYER_NON_OWNED_COMBAT_SAFE_KEYS: ReadonlyArray<
  keyof PokemonInstance
> = [
  'currentHp',
  'currentWill',
  'lethalDamage',
  'lethalDamageStabilized',
  'statuses',
  'flinched',
  'flinchedThisRound',
  'trappedRounds',
  'choiceLockedMoveId',
  'chargingMove',
  'outOfRange',
  'itemKnockedOff',
  'itemConsumedInBattle',
  'leftoversHealedTotal',
  'isSeeded',
  'isCursed',
  'isInfatuated',
  'tauntedRounds',
  'encoreRounds',
  'substituteHp',
  'perishSongRounds',
  'transformedState',
  'volatileAbilityId',
  'disguiseBroken',
  'iceFaceBroken',
  'iceFaceHp',
  'bladeFormeActive',
  'emergencyExitTriggered',
  'sturdyUsedThisScene',
  'hitByCatastrofeThisBattle',
  'lastDamageTakenThisRound',
  'batonPassBoostLockRecipientId',
  'healLockedUntilNextDay',
  'battleHpHealedThisRound',
];

/**
 * Optional combat-safe PokemonInstance keys that non-owners can clear via a
 * `null` sentinel in `arena_patch_pokemon` (excludes required `currentHp`,
 * `currentWill`, and `statuses`).
 */
export const CLEARABLE_NON_OWNED_COMBAT_SAFE_POKEMON_KEYS: ReadonlySet<string> =
  new Set(
    PLAYER_NON_OWNED_COMBAT_SAFE_KEYS.filter(
      (k) => k !== 'currentHp' && k !== 'currentWill' && k !== 'statuses',
    ),
  );

export const MASTER_BATTLE_OPTION_KEYS: ReadonlyArray<
  keyof MasterBattleOptions
> = [
  'allowFreeTransformations',
  'dynamaxSpotActive',
  'hideMoveEffectiveness',
  'freePokeballs',
  'lockManualPokedexAdd',
];

export const PLAYER_ALLOWED_COMBAT_HIT_BATTLEFIELD_KEYS: ReadonlySet<
  keyof BattlefieldState
> = new Set([
  'terrain',
  'terrainRoundsLeft',
  'grassyTerrainOwnerSide',
  'weatherRoundsLeft',
  'attackerScreens',
  'defenderScreens',
  'screenRoundsLeft',
  'attackerHazards',
  'defenderHazards',
  'attackerMustRecharge',
  'attackerChargingMoveId',
  'attackerTailwindRounds',
  'activeRedirections',
  'trickRoomActive',
  'attackerTransform',
  'transformsByRefId',
  'mustRechargeByRefId',
  'dynamaxUsedInBattle',
  'dynamaxUsedByTrainerId',
  'teraUsedInBattle',
  'teraUsedByTrainerId',
  'zMoveUsedInBattle',
  'zMoveUsedByTrainerId',
]);

export const PLAYER_ALLOWED_COMBAT_ARENA_PATCH_KEYS: ReadonlySet<
  keyof ArenaState
> = new Set([
  'attackerActionNumber',
  'defenderActionNumber',
  'attackerModifiers',
  'attackerModifierChannels',
  'battlefield',
]);

const VALID_STAT_MODIFIER_KEYS: ReadonlySet<keyof StatModifiers> = new Set([
  'strength',
  'dexterity',
  'special',
  'defense',
  'spDefense',
  'accuracy',
]);

const VALID_TERRAIN_IDS: ReadonlySet<TerrainId> = new Set([
  'none',
  'grassy',
  'electric',
  'psychic',
  'misty',
]);

const VALID_SCREEN_IDS: ReadonlySet<ScreenId> = new Set([
  'reflect',
  'light-screen',
  'aurora-veil',
]);

const VALID_HAZARD_IDS: ReadonlySet<EntryHazardId> = new Set([
  'stealth-rock',
  'spikes',
  'toxic-spikes',
  'sticky-web',
]);

const PLAYER_ALLOWED_COMBAT_LOG_KINDS: ReadonlySet<CombatLogEntry['kind']> =
  new Set(['attack', 'damage', 'reaction', 'status', 'check', 'info']);

const MAX_PLAYER_COMBAT_LOG_ENTRIES = 20;
const MAX_PLAYER_COMBAT_LOG_TEXT_LENGTH = 600;
const MAX_PLAYER_ACTION_NUMBER = 20;
const MAX_PLAYER_EFFECT_ROUNDS = 8;
const MAX_PLAYER_TAILWIND_ROUNDS = 4;

const KNOCK_OFF_MOVE_IDS: ReadonlySet<string> = new Set([
  'privazione',
  'knock-off',
]);
const CLEAR_ALL_HAZARDS_MOVE_IDS: ReadonlySet<string> = new Set([
  'scacciabruma',
  'defog',
]);
const CLEAR_ALL_SCREENS_MOVE_IDS: ReadonlySet<string> = new Set([
  'scacciabruma',
  'defog',
  'breccia',
  'brick-break',
  'psicozanna',
  'psychic-fangs',
  'ira-funesta',
  'raging-bull',
]);
const CLEAR_ATTACKER_HAZARDS_MOVE_IDS: ReadonlySet<string> = new Set([
  'rapigiro',
  'rapid-spin',
  'glitturbine',
  'mortal-spin',
]);
const CLEAR_TERRAIN_MOVE_IDS: ReadonlySet<string> = new Set([
  'rapigiro',
  'rapid-spin',
  'scacciabruma',
  'defog',
  'ferrorullo',
  'steel-roller',
  'vortighiaccio',
  'ice-spinner',
]);
const RESET_ALL_STAT_MODIFIERS_MOVE_IDS: ReadonlySet<string> = new Set([
  'nube',
  'haze',
]);
const RESET_DEFENDER_STAT_MODIFIERS_MOVE_IDS: ReadonlySet<string> = new Set([
  'pulifumo',
  'clear-smog',
]);
const TAILWIND_MOVE_IDS: ReadonlySet<string> = new Set([
  'ventoincoda',
  'tailwind',
]);
const LEECH_SEED_MOVE_IDS: ReadonlySet<string> = new Set([
  'parassiseme',
  'leech-seed',
]);
const CURSE_MOVE_IDS: ReadonlySet<string> = new Set([
  'maledizione',
  'maledizione-non-spettro',
  'curse',
]);
const CATASTROFE_MOVE_IDS: ReadonlySet<string> = new Set([
  'catastrofe',
  'ruination',
]);
const SUBSTITUTE_MOVE_IDS: ReadonlySet<string> = new Set([
  'sostituto',
  'substitute',
]);
const PERISH_SONG_MOVE_IDS: ReadonlySet<string> = new Set([
  'ultimocanto',
  'perish-song',
]);
const TRANSFORM_MOVE_IDS: ReadonlySet<string> = new Set([
  'trasformazione',
  'transform',
]);

export const PLAYER_ALLOWED_COMBAT_LIVE_BATTLE_PATCH_KEYS: ReadonlySet<
  keyof RoomLiveBattleState
> = new Set([
  'accuracyResult',
  'reactionResult',
  'damageResult',
  'damageApplied',
  'effectsApplied',
  'hitResolved',
  'lastActorName',
]);

export const PLAYER_ALLOWED_LIVE_BATTLE_PATCH_KEYS: ReadonlySet<
  keyof RoomLiveBattleState
> = new Set([
  'selectedMoveId',
  'ballId',
  'holdBackHalf',
  'shieldActive',
  'extraDice',
  'sceneIgnoredPain',
  'attackerInit',
  'defenderInit',
  'accuracyResult',
  'reactionResult',
  'damageResult',
  'throwRollResult',
  'manualTargetIds',
  'useZMoveNext',
]);

export const FORBIDDEN_LIVE_BATTLE_PATCH_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

export function isBattleActiveInRoomDoc(
  roomDoc: RoomDocument | null | undefined,
): boolean {
  return roomDoc?.arena?.battleStatus === 'active';
}

export function isPlayerActiveBattleParticipantInRoomDoc(
  roomDoc: RoomDocument | null | undefined,
  playerId: string | null | undefined,
): boolean {
  if (!isBattleActiveInRoomDoc(roomDoc) || !playerId) return false;
  const activeRefIds: Array<string | null | undefined> = [
    roomDoc?.arena?.attackerId,
    roomDoc?.arena?.defenderId,
    ...(roomDoc?.arena?.battlefield?.allySideIds ?? []),
    ...(roomDoc?.arena?.battlefield?.foeSideIds ?? []),
  ];
  return activeRefIds.some((refId) =>
    isPokemonOwnedByPlayerInRoomDoc(roomDoc, playerId, refId),
  );
}

export function isPendingReactionPromptAllowedForPlayerInRoomDoc(
  context: PlayerCombatValidationContext,
  prompt: PendingReactionPrompt | null | undefined,
): boolean {
  if (context.role === 'master') return true;
  if (!isBattleActiveInRoomDoc(context.roomDoc)) return false;
  if (!prompt || !prompt.attackerRefId || !prompt.defenderRefId) return false;
  if (
    !isPokemonRefAllowedForPlayerInRoomDoc(context, prompt.attackerRefId) ||
    !isPokemonRefAllowedForPlayerInRoomDoc(context, prompt.defenderRefId)
  ) {
    return false;
  }
  return (
    isPokemonOwnedByPlayerInRoomDoc(
      context.roomDoc,
      context.playerId,
      prompt.attackerRefId,
    ) ||
    isPokemonOwnedByPlayerInRoomDoc(
      context.roomDoc,
      context.playerId,
      prompt.defenderRefId,
    )
  );
}

export function isMoveStatChangeAllowedForPlayerInRoomDoc(
  context: PlayerCombatValidationContext,
  side: 'attacker' | 'defender',
): boolean {
  if (context.role === 'master') return true;
  if (!isBattleActiveInRoomDoc(context.roomDoc)) return false;
  const arena = context.roomDoc?.arena;
  const targetSideRefId =
    side === 'attacker' ? arena?.attackerId : arena?.defenderId;
  if (!targetSideRefId) return false;
  return (
    isPokemonRefAllowedForPlayerInRoomDoc(context, targetSideRefId) &&
    (isPokemonOwnedByPlayerInRoomDoc(
      context.roomDoc,
      context.playerId,
      arena?.attackerId,
    ) ||
      isPokemonOwnedByPlayerInRoomDoc(
        context.roomDoc,
        context.playerId,
        arena?.defenderId,
      ))
  );
}

export function isBallFetchAllowedForPlayerInRoomDoc(
  context: PlayerCombatValidationContext,
  refId: string | null | undefined,
): boolean {
  if (context.role === 'master') return true;
  if (!isBattleActiveInRoomDoc(context.roomDoc)) return false;
  return (
    isPokemonOwnedByPlayerInRoomDoc(context.roomDoc, context.playerId, refId) &&
    isActiveArenaCombatantRefInRoomDoc(context.roomDoc, refId)
  );
}

function validateLiveBattleFieldValue(
  key: keyof RoomLiveBattleState,
  value: unknown,
): { ok: true; value: unknown } | { ok: false; reason: string } {
  switch (key) {
    case 'selectedMoveId':
      return typeof value === 'string'
        ? { ok: true, value }
        : { ok: false, reason: 'Mossa selezionata non valida.' };
    case 'ballId':
      return typeof value === 'string' && value.trim().length > 0
        ? { ok: true, value }
        : { ok: false, reason: 'Tipo di Poké Ball non valido.' };
    case 'holdBackHalf':
    case 'shieldActive':
    case 'useZMoveNext':
    case 'damageApplied':
    case 'effectsApplied':
    case 'hitResolved':
      return typeof value === 'boolean'
        ? { ok: true, value }
        : { ok: false, reason: `Valore booleano non valido per ${key}.` };
    case 'extraDice':
      if (
        !isFiniteNumber(value) ||
        value < MIN_LIVE_BATTLE_EXTRA_DICE ||
        value > MAX_LIVE_BATTLE_EXTRA_DICE
      ) {
        return {
          ok: false,
          reason: `Dadi extra non validi (consentiti da ${MIN_LIVE_BATTLE_EXTRA_DICE} a ${MAX_LIVE_BATTLE_EXTRA_DICE}).`,
        };
      }
      return { ok: true, value: Math.trunc(value) };
    case 'sceneIgnoredPain': {
      const painRes = validateSceneIgnoredPainMap(value);
      return painRes.ok
        ? { ok: true, value: painRes.value }
        : { ok: false, reason: 'Mappa dolore ignorato non valida.' };
    }
    case 'attackerInit':
    case 'defenderInit':
    case 'accuracyResult':
    case 'reactionResult':
    case 'damageResult':
    case 'throwRollResult': {
      const rollRes = validateRollResultObject(value);
      if (!rollRes.ok) {
        return {
          ok: false,
          reason: `Risultato lancio non valido per ${key}.`,
        };
      }
      return { ok: true, value: rollRes.value };
    }
    case 'manualTargetIds':
      if (
        !Array.isArray(value) ||
        value.some((item) => typeof item !== 'string')
      ) {
        return { ok: false, reason: 'Elenco bersagli manuali non valido.' };
      }
      return { ok: true, value: [...value] };
    case 'lastActorName':
      return value === null || typeof value === 'string'
        ? { ok: true, value }
        : { ok: false, reason: 'Nome attore non valido.' };
    default:
      return {
        ok: false,
        reason:
          'Solo il Master può modificare questo campo dello stato battaglia.',
      };
  }
}

export function validatePlayerLiveBattlePatchIntent(
  roomDoc: RoomDocument | null | undefined,
  playerId: string | null | undefined,
  candidatePatch: unknown,
):
  | { ok: true; patch: Record<string, unknown> }
  | { ok: false; reason: string } {
  if (!isBattleActiveInRoomDoc(roomDoc)) {
    return {
      ok: false,
      reason: 'Nessuna battaglia attiva per aggiornare lo stato battaglia.',
    };
  }
  if (!isPlayerActiveBattleParticipantInRoomDoc(roomDoc, playerId)) {
    return {
      ok: false,
      reason: 'Azione consentita solo ai partecipanti della battaglia attiva.',
    };
  }
  if (!isPlainObject(candidatePatch)) {
    return { ok: false, reason: 'Patch liveBattle non valida.' };
  }
  const sanitizedPatch: Record<string, unknown> = {};
  const ownKeys = Object.getOwnPropertyNames(candidatePatch);
  for (const key of ownKeys) {
    if (FORBIDDEN_LIVE_BATTLE_PATCH_KEYS.has(key) || key.includes('.')) {
      return { ok: false, reason: 'Chiave liveBattle non consentita.' };
    }
    const rawValue = candidatePatch[key];
    if (rawValue === undefined) {
      continue;
    }
    if (
      key !== 'lastActorName' &&
      !PLAYER_ALLOWED_LIVE_BATTLE_PATCH_KEYS.has(
        key as keyof RoomLiveBattleState,
      )
    ) {
      return {
        ok: false,
        reason:
          'Solo il Master può modificare questo campo dello stato battaglia.',
      };
    }
    const fieldRes = validateLiveBattleFieldValue(
      key as keyof RoomLiveBattleState,
      rawValue,
    );
    if (!fieldRes.ok) {
      return { ok: false, reason: fieldRes.reason };
    }
    sanitizedPatch[key] = fieldRes.value;
  }
  return { ok: true, patch: sanitizedPatch };
}

export function isPokemonOwnedByPlayerInRoomDoc(
  roomDoc: RoomDocument | null | undefined,
  playerId: string | null | undefined,
  refId: string | null | undefined,
): boolean {
  if (!refId || !playerId) return false;
  const ownTeam = roomDoc?.players?.[playerId]?.team ?? [];
  if (refId.startsWith(`${playerId}:`)) {
    const instanceId = refId.slice(playerId.length + 1);
    return (
      Boolean(instanceId) && ownTeam.some((p) => p.instanceId === instanceId)
    );
  }
  if (!refId.includes(':')) {
    return ownTeam.some((p) => p.instanceId === refId);
  }
  return false;
}

export function isActiveArenaCombatantRefInRoomDoc(
  roomDoc: RoomDocument | null | undefined,
  refId: string | null | undefined,
): boolean {
  if (!refId) return false;
  const arena = roomDoc?.arena;
  if (!arena) return false;
  if (arena.attackerId === refId || arena.defenderId === refId) return true;

  const bf = arena.battlefield;
  if (bf) {
    if (bf.selectedTargetIds?.includes(refId)) return true;
    if (bf.allySideIds?.includes(refId)) return true;
    if (bf.foeSideIds?.includes(refId)) return true;
    if (bf.extraAttackerIds?.includes(refId)) return true;
    if (bf.extraDefenderIds?.includes(refId)) return true;
  }

  if (arena.turnTracker?.entries?.some((e) => e.refId === refId)) {
    return true;
  }

  if (
    arena.pendingReaction &&
    (arena.pendingReaction.attackerRefId === refId ||
      arena.pendingReaction.defenderRefId === refId)
  ) {
    return true;
  }

  if (
    arena.pendingReactions?.some(
      (r) => r.attackerRefId === refId || r.defenderRefId === refId,
    )
  ) {
    return true;
  }

  return false;
}

export function isPokemonRefAllowedForPlayerInRoomDoc(
  context: PlayerCombatValidationContext,
  refId: string,
): boolean {
  if (context.role === 'master') return true;
  if (isPokemonOwnedByPlayerInRoomDoc(context.roomDoc, context.playerId, refId)) {
    return true;
  }
  return isActiveArenaCombatantRefInRoomDoc(context.roomDoc, refId);
}

export function restrictToBattleSafePokemonFields(
  prev: PokemonInstance,
  candidate: PokemonInstance,
): PokemonInstance {
  const next: PokemonInstance = { ...prev };
  for (const key of PLAYER_NON_OWNED_COMBAT_SAFE_KEYS) {
    if (key in candidate) {
      if (candidate[key] === undefined) {
        delete next[key];
      } else {
        (next as unknown as Record<string, unknown>)[key] = candidate[key];
      }
    } else if (
      key in prev &&
      CLEARABLE_NON_OWNED_COMBAT_SAFE_POKEMON_KEYS.has(key)
    ) {
      delete next[key];
    }
  }
  return clampPokemonCombatVitals(prev, next);
}

export function sanitizePlayerLiveBattlePatch(
  candidate: unknown,
):
  | { ok: true; liveBattlePatch: Partial<RoomLiveBattleState> }
  | { ok: false } {
  if (!isPlainObject(candidate)) {
    return { ok: false };
  }
  const sanitized: Partial<RoomLiveBattleState> = {};
  for (const key of Object.getOwnPropertyNames(candidate)) {
    if (FORBIDDEN_LIVE_BATTLE_PATCH_KEYS.has(key)) {
      return { ok: false };
    }
    const value = candidate[key];
    if (value === undefined) continue;
    if (
      !PLAYER_ALLOWED_COMBAT_LIVE_BATTLE_PATCH_KEYS.has(
        key as keyof RoomLiveBattleState,
      )
    ) {
      return { ok: false };
    }
    const fieldRes = validateLiveBattleFieldValue(
      key as keyof RoomLiveBattleState,
      value,
    );
    if (!fieldRes.ok) {
      return { ok: false };
    }
    (sanitized as Record<string, unknown>)[key] = fieldRes.value;
  }
  return { ok: true, liveBattlePatch: sanitized };
}

export function sanitizePlayerCombatPokemon(
  context: PlayerCombatValidationContext,
  candidate: PokemonInstance,
  explicitRefId?: string,
):
  | { ok: true; pokemon: PokemonInstance; owned: boolean; refId?: string }
  | { ok: false } {
  if (context.role === 'master') {
    return {
      ok: true,
      pokemon: normalizePokemonInstance(candidate),
      owned: true,
      refId: explicitRefId,
    };
  }
  if (!context.roomDoc || !isPlainObject(candidate)) return { ok: false };
  const combatants = buildRoomCombatants(context.roomDoc, context.playerId);
  const resolved = resolveRoomCombatant(
    combatants,
    explicitRefId ?? candidate.instanceId,
  );
  if (!resolved) return { ok: false };
  if (
    isPokemonOwnedByPlayerInRoomDoc(
      context.roomDoc,
      context.playerId,
      resolved.refId,
    )
  ) {
    return {
      ok: true,
      pokemon: clampPokemonCombatVitals(resolved.pokemon, candidate),
      owned: true,
      refId: resolved.refId,
    };
  }
  if (isPokemonRefAllowedForPlayerInRoomDoc(context, resolved.refId)) {
    return {
      ok: true,
      pokemon: restrictToBattleSafePokemonFields(resolved.pokemon, candidate),
      owned: false,
      refId: resolved.refId,
    };
  }
  return { ok: false };
}

function areBattlefieldValuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (
    a === null ||
    b === null ||
    typeof a !== 'object' ||
    typeof b !== 'object'
  ) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    return a.every((item, idx) => areBattlefieldValuesEqual(item, b[idx]));
  }
  const recA = a as Record<string, unknown>;
  const recB = b as Record<string, unknown>;
  const keysA = Object.keys(recA).filter((k) => recA[k] !== undefined);
  const keysB = Object.keys(recB).filter((k) => recB[k] !== undefined);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (
      !Object.prototype.hasOwnProperty.call(recB, key) ||
      !areBattlefieldValuesEqual(recA[key], recB[key])
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Validates that a side slot array (`allySideIds` / `foeSideIds`) keeps the same
 * length and only replaces Pokémon owned by `playerId` with other Pokémon owned
 * by `playerId`.
 */
export function isAllowedPlayerSideSwitchIds(
  roomDoc: RoomDocument | null | undefined,
  playerId: string | null | undefined,
  prevIds: readonly string[],
  nextIds: unknown,
): boolean {
  if (!Array.isArray(nextIds) || nextIds.length !== prevIds.length) {
    return false;
  }
  for (let i = 0; i < prevIds.length; i += 1) {
    const nextId = nextIds[i];
    if (typeof nextId !== 'string') return false;
    if (prevIds[i] === nextId) continue;
    if (
      !isPokemonOwnedByPlayerInRoomDoc(roomDoc, playerId, prevIds[i]) ||
      !isPokemonOwnedByPlayerInRoomDoc(roomDoc, playerId, nextId)
    ) {
      return false;
    }
  }
  return true;
}

const BATTLE_WIDE_USAGE_FLAG_KEYS: ReadonlySet<keyof BattlefieldState> =
  new Set(['dynamaxUsedInBattle', 'teraUsedInBattle', 'zMoveUsedInBattle']);

const BATTLE_WIDE_USAGE_MAP_KEYS: ReadonlySet<keyof BattlefieldState> = new Set(
  ['dynamaxUsedByTrainerId', 'teraUsedByTrainerId', 'zMoveUsedByTrainerId'],
);

function isAllowedPlayerBattleUsageMapChange(
  prevValue: unknown,
  nextValue: unknown,
  playerId: string | null | undefined,
): boolean {
  if (!playerId || !isPlainObject(nextValue)) return false;
  if (
    Object.getOwnPropertyNames(nextValue).some((k) =>
      FORBIDDEN_LIVE_BATTLE_PATCH_KEYS.has(k),
    )
  ) {
    return false;
  }
  const prevMap = isPlainObject(prevValue) ? prevValue : {};
  const allKeys = new Set([
    ...Object.keys(prevMap),
    ...Object.keys(nextValue),
  ]);
  for (const key of allKeys) {
    if (key === playerId) {
      if (!areBattlefieldValuesEqual(prevMap[key], nextValue[key])) {
        if (nextValue[key] !== true) return false;
      }
      continue;
    }
    if (!areBattlefieldValuesEqual(prevMap[key], nextValue[key])) {
      return false;
    }
  }
  return true;
}

/**
 * Shared client + Master validation policy for player battlefield patches.
 *
 * Non-Master players may ONLY submit:
 * 1. Self-owned `allySideIds` / `foeSideIds` slot switches.
 * 2. Self-owned `attackerTransform` (with optional `transformsByRefId` where
 *    only the owned `attackerId` entry is modified, plus battle-wide usage
 *    flags/maps scoped strictly to the player's own `playerId`).
 */
export function isAllowedPlayerBattlefieldPatchInRoomDoc(
  context: PlayerCombatValidationContext,
  patch: Partial<BattlefieldState> | null | undefined,
): boolean {
  if (context.role === 'master') return true;
  if (!isPlainObject(patch)) return false;

  const ownKeys = Object.getOwnPropertyNames(patch);
  if (ownKeys.some((k) => FORBIDDEN_LIVE_BATTLE_PATCH_KEYS.has(k))) {
    return false;
  }
  const definedKeys = ownKeys.filter(
    (k) => patch[k as keyof BattlefieldState] !== undefined,
  ) as (keyof BattlefieldState)[];
  if (definedKeys.length === 0) return false;

  const arena = context.roomDoc?.arena;
  const currentBf = arena?.battlefield;

  const isSideSwitchKey = (k: keyof BattlefieldState): boolean =>
    k === 'allySideIds' || k === 'foeSideIds';
  const isTransformScopedKey = (k: keyof BattlefieldState): boolean =>
    k === 'attackerTransform' ||
    k === 'transformsByRefId' ||
    BATTLE_WIDE_USAGE_FLAG_KEYS.has(k) ||
    BATTLE_WIDE_USAGE_MAP_KEYS.has(k);

  // Every defined key (including explicit `null` sentinels) must belong to the
  // player-allowed side-switch or attackerTransform sets; Master-only keys are
  // always rejected even when their value is `null`.
  if (!definedKeys.every((k) => isSideSwitchKey(k) || isTransformScopedKey(k))) {
    return false;
  }

  const hasSideSwitch = definedKeys.some(isSideSwitchKey);
  const hasTransformScoped = definedKeys.some(isTransformScopedKey);

  // 1. Scoped self-switch slot updates (allySideIds / foeSideIds replacing own Pokémon)
  if (hasSideSwitch) {
    if (
      patch.allySideIds !== undefined &&
      !isAllowedPlayerSideSwitchIds(
        context.roomDoc,
        context.playerId,
        currentBf?.allySideIds ?? [],
        patch.allySideIds,
      )
    ) {
      return false;
    }
    if (
      patch.foeSideIds !== undefined &&
      !isAllowedPlayerSideSwitchIds(
        context.roomDoc,
        context.playerId,
        currentBf?.foeSideIds ?? [],
        patch.foeSideIds,
      )
    ) {
      return false;
    }
  }

  // 2. Scoped self-owned attackerTransform (including `null` clear sentinel,
  //    and matching transformsByRefId / battle-wide usage) updates
  if (hasTransformScoped) {
    if (!definedKeys.includes('attackerTransform')) {
      return false;
    }
    const attackerId = arena?.attackerId ?? null;
    if (
      !attackerId ||
      !isPokemonOwnedByPlayerInRoomDoc(
        context.roomDoc,
        context.playerId,
        attackerId,
      )
    ) {
      return false;
    }
    if (patch.transformsByRefId !== undefined) {
      if (!isPlainObject(patch.transformsByRefId)) {
        return false;
      }
      if (
        Object.getOwnPropertyNames(patch.transformsByRefId).some((k) =>
          FORBIDDEN_LIVE_BATTLE_PATCH_KEYS.has(k),
        )
      ) {
        return false;
      }
      const prevMap = isPlainObject(currentBf?.transformsByRefId)
        ? currentBf.transformsByRefId
        : {};
      const nextMap = patch.transformsByRefId;
      const allKeys = new Set([
        ...Object.keys(prevMap),
        ...Object.keys(nextMap),
      ]);
      for (const refKey of allKeys) {
        if (refKey === attackerId) continue;
        if (
          !areBattlefieldValuesEqual(
            prevMap[refKey] ?? null,
            nextMap[refKey] ?? null,
          )
        ) {
          return false;
        }
      }
    }
    for (const flagKey of BATTLE_WIDE_USAGE_FLAG_KEYS) {
      const nextVal = patch[flagKey];
      if (nextVal === undefined) continue;
      const prevVal = currentBf?.[flagKey];
      if (!areBattlefieldValuesEqual(prevVal, nextVal) && nextVal !== true) {
        return false;
      }
    }
    for (const mapKey of BATTLE_WIDE_USAGE_MAP_KEYS) {
      const nextVal = patch[mapKey];
      if (nextVal === undefined) continue;
      if (
        !isAllowedPlayerBattleUsageMapChange(
          currentBf?.[mapKey],
          nextVal,
          context.playerId,
        )
      ) {
        return false;
      }
    }
  }

  return hasSideSwitch || hasTransformScoped;
}

export function sanitizePlayerCombatBattlefield<
  T extends Partial<BattlefieldState>,
>(
  context: PlayerCombatValidationContext,
  candidate: T,
): { ok: true; battlefield: T } | { ok: false } {
  if (!isPlainObject(candidate)) {
    return { ok: false };
  }
  if (context.role === 'master') {
    return { ok: true, battlefield: { ...candidate } as T };
  }
  const candidateRec = candidate as Record<string, unknown>;
  const currentBf = context.roomDoc?.arena?.battlefield as
    | Record<string, unknown>
    | undefined;
  const sanitized: Record<string, unknown> = {};
  for (const key of Object.getOwnPropertyNames(candidateRec)) {
    if (FORBIDDEN_LIVE_BATTLE_PATCH_KEYS.has(key)) {
      return { ok: false };
    }
    const value = candidateRec[key];
    if (value === undefined) {
      continue;
    }
    const currentValue = currentBf?.[key];
    if (areBattlefieldValuesEqual(value, currentValue)) {
      continue;
    }
    if (
      !PLAYER_ALLOWED_COMBAT_HIT_BATTLEFIELD_KEYS.has(
        key as keyof BattlefieldState,
      )
    ) {
      return { ok: false };
    }
    if (
      key === 'grassyTerrainOwnerSide' &&
      value !== 'attacker' &&
      value !== 'defender'
    ) {
      return { ok: false };
    }
    if (key === 'attackerTransform') {
      const attackerId = context.roomDoc?.arena?.attackerId ?? null;
      if (
        !attackerId ||
        !isPokemonOwnedByPlayerInRoomDoc(
          context.roomDoc,
          context.playerId,
          attackerId,
        )
      ) {
        return { ok: false };
      }
    } else if (key === 'transformsByRefId') {
      if (!isPlainObject(value)) {
        return { ok: false };
      }
      if (
        Object.getOwnPropertyNames(value).some((k) =>
          FORBIDDEN_LIVE_BATTLE_PATCH_KEYS.has(k),
        )
      ) {
        return { ok: false };
      }
      const prevMap = isPlainObject(currentValue) ? currentValue : {};
      const allRefIds = new Set([
        ...Object.keys(prevMap),
        ...Object.keys(value),
      ]);
      for (const refId of allRefIds) {
        if (
          !areBattlefieldValuesEqual(
            prevMap[refId] ?? null,
            value[refId] ?? null,
          ) &&
          !isPokemonOwnedByPlayerInRoomDoc(
            context.roomDoc,
            context.playerId,
            refId,
          )
        ) {
          return { ok: false };
        }
      }
    } else if (
      BATTLE_WIDE_USAGE_FLAG_KEYS.has(key as keyof BattlefieldState)
    ) {
      const attackerId = context.roomDoc?.arena?.attackerId ?? null;
      if (
        !attackerId ||
        !isPokemonOwnedByPlayerInRoomDoc(
          context.roomDoc,
          context.playerId,
          attackerId,
        ) ||
        value !== true
      ) {
        return { ok: false };
      }
    } else if (
      BATTLE_WIDE_USAGE_MAP_KEYS.has(key as keyof BattlefieldState)
    ) {
      const attackerId = context.roomDoc?.arena?.attackerId ?? null;
      if (
        !attackerId ||
        !isPokemonOwnedByPlayerInRoomDoc(
          context.roomDoc,
          context.playerId,
          attackerId,
        ) ||
        !isAllowedPlayerBattleUsageMapChange(
          currentValue,
          value,
          context.playerId,
        )
      ) {
        return { ok: false };
      }
    } else if (key === 'mustRechargeByRefId') {
      if (!isPlainObject(value)) {
        return { ok: false };
      }
      if (
        Object.getOwnPropertyNames(value).some((k) =>
          FORBIDDEN_LIVE_BATTLE_PATCH_KEYS.has(k),
        )
      ) {
        return { ok: false };
      }
      const prevMap = isPlainObject(currentValue) ? currentValue : {};
      const allRefIds = new Set([
        ...Object.keys(prevMap),
        ...Object.keys(value),
      ]);
      for (const refId of allRefIds) {
        const nextEntry = value[refId];
        if (nextEntry !== undefined && typeof nextEntry !== 'boolean') {
          return { ok: false };
        }
        if (
          !areBattlefieldValuesEqual(
            prevMap[refId] ?? false,
            nextEntry ?? false,
          ) &&
          !isPokemonOwnedByPlayerInRoomDoc(
            context.roomDoc,
            context.playerId,
            refId,
          )
        ) {
          return { ok: false };
        }
      }
    }
    sanitized[key] = value;
  }
  return { ok: true, battlefield: sanitized as T };
}

function hasForbiddenPrototypeKeys(obj: Record<string, unknown>): boolean {
  return Object.getOwnPropertyNames(obj).some((k) =>
    FORBIDDEN_LIVE_BATTLE_PATCH_KEYS.has(k),
  );
}

function sanitizePlayerStatModifiers(
  candidate: unknown,
): { ok: true; modifiers: StatModifiers } | { ok: false } {
  if (!isPlainObject(candidate) || hasForbiddenPrototypeKeys(candidate)) {
    return { ok: false };
  }
  const sanitized: StatModifiers = {};
  for (const key of Object.getOwnPropertyNames(candidate)) {
    const rawVal = candidate[key];
    if (rawVal === undefined) continue;
    if (!VALID_STAT_MODIFIER_KEYS.has(key as keyof StatModifiers)) {
      return { ok: false };
    }
    if (
      typeof rawVal !== 'number' ||
      !Number.isFinite(rawVal) ||
      !Number.isInteger(rawVal) ||
      rawVal < -3 ||
      rawVal > 3
    ) {
      return { ok: false };
    }
    sanitized[key as keyof StatModifiers] = rawVal;
  }
  return { ok: true, modifiers: sanitized };
}

function sanitizePlayerStatModifierChannels(
  candidate: unknown,
): { ok: true; channels: DetailedStatModifiers } | { ok: false } {
  if (!isPlainObject(candidate) || hasForbiddenPrototypeKeys(candidate)) {
    return { ok: false };
  }
  const sanitized: DetailedStatModifiers = {};
  for (const key of Object.getOwnPropertyNames(candidate)) {
    const rawChan = candidate[key];
    if (rawChan === undefined) continue;
    if (!VALID_STAT_MODIFIER_KEYS.has(key as keyof StatModifiers)) {
      return { ok: false };
    }
    if (!isPlainObject(rawChan) || hasForbiddenPrototypeKeys(rawChan)) {
      return { ok: false };
    }
    const buff = rawChan.buff;
    const debuff = rawChan.debuff;
    if (
      typeof buff !== 'number' ||
      !Number.isFinite(buff) ||
      !Number.isInteger(buff) ||
      buff < 0 ||
      buff > 3 ||
      typeof debuff !== 'number' ||
      !Number.isFinite(debuff) ||
      !Number.isInteger(debuff) ||
      debuff < -3 ||
      debuff > 3
    ) {
      return { ok: false };
    }
    sanitized[key as keyof StatModifiers] = { buff, debuff };
  }
  return { ok: true, channels: sanitized };
}

function clampAuthoritativeModifiers(
  raw: StatModifiers | undefined,
): StatModifiers {
  const out: StatModifiers = {};
  if (!raw || !isPlainObject(raw as unknown)) return out;
  for (const key of Object.keys(raw) as (keyof StatModifiers)[]) {
    if (!VALID_STAT_MODIFIER_KEYS.has(key)) continue;
    const val = raw[key];
    if (typeof val === 'number' && Number.isFinite(val) && val !== 0) {
      out[key] = Math.max(-3, Math.min(3, Math.trunc(val)));
    }
  }
  return out;
}

function clampAuthoritativeModifierChannels(
  raw: DetailedStatModifiers | undefined,
): DetailedStatModifiers | undefined {
  if (!raw || !isPlainObject(raw as unknown)) return undefined;
  const out: DetailedStatModifiers = {};
  let hasAny = false;
  for (const key of Object.keys(raw) as (keyof StatModifiers)[]) {
    if (!VALID_STAT_MODIFIER_KEYS.has(key)) continue;
    const chan = raw[key];
    if (!chan || !isPlainObject(chan as unknown)) continue;
    if (
      typeof chan.buff === 'number' &&
      Number.isFinite(chan.buff) &&
      typeof chan.debuff === 'number' &&
      Number.isFinite(chan.debuff)
    ) {
      out[key] = {
        buff: Math.max(0, Math.min(3, Math.trunc(chan.buff))),
        debuff: Math.max(-3, Math.min(3, Math.trunc(chan.debuff))),
      };
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

function sanitizePlayerCombatLogEntries(
  context: PlayerCombatValidationContext,
  rawEntries: unknown,
):
  | { ok: true; logEntries: CombatLogEntry[] }
  | { ok: false; errorMessage: string } {
  if (!Array.isArray(rawEntries)) {
    return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
  }
  if (rawEntries.length > MAX_PLAYER_COMBAT_LOG_ENTRIES) {
    return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
  }
  const authoritativeRound =
    typeof context.roomDoc?.arena?.round === 'number' &&
    Number.isFinite(context.roomDoc.arena.round) &&
    context.roomDoc.arena.round >= 1
      ? Math.floor(context.roomDoc.arena.round)
      : 1;
  const sanitized: CombatLogEntry[] = [];
  for (let i = 0; i < rawEntries.length; i += 1) {
    const raw = rawEntries[i];
    if (!isPlainObject(raw) || hasForbiddenPrototypeKeys(raw)) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    const rawType = raw.type;
    const rawKind = raw.kind;
    if (rawType === 'system' || rawKind === 'system') {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    if (rawType !== undefined && typeof rawType !== 'string') {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    let resolvedKind: CombatLogEntry['kind'] = 'info';
    if (rawKind !== undefined) {
      if (
        typeof rawKind !== 'string' ||
        !PLAYER_ALLOWED_COMBAT_LOG_KINDS.has(
          rawKind as CombatLogEntry['kind'],
        )
      ) {
        return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
      }
      resolvedKind = rawKind as CombatLogEntry['kind'];
    }
    if (typeof raw.text !== 'string') {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    const trimmedText = raw.text.trim();
    if (trimmedText.length === 0) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    const boundedText = trimmedText.slice(0, MAX_PLAYER_COMBAT_LOG_TEXT_LENGTH);
    const id =
      typeof raw.id === 'string' && raw.id.trim().length > 0
        ? raw.id.trim().slice(0, 120)
        : `plr-log-${context.playerId}-${i}`;
    const timestamp =
      typeof raw.timestamp === 'string' && raw.timestamp.trim().length > 0
        ? raw.timestamp.trim().slice(0, 40)
        : new Date().toLocaleTimeString('it-IT', {
            hour: '2-digit',
            minute: '2-digit',
          });
    const entry = {
      id,
      timestamp,
      round: authoritativeRound,
      kind: resolvedKind,
      text: boundedText,
      playerId: context.playerId,
    } as CombatLogEntry & { playerId: string };
    sanitized.push(entry);
  }
  return { ok: true, logEntries: sanitized };
}

function sanitizeNonNegativeIntInRange(
  value: unknown,
  max: number,
): number | null {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > max
  ) {
    return null;
  }
  return value;
}

function sanitizePlayerDamageResult(
  raw: unknown,
  activeMoveId: string,
  ownsAttacker: boolean,
  defenderHeldItem?: string,
):
  | { ok: true; damageResult: NonNullable<CombatHitResolutionPayload['damageResult']> }
  | { ok: false; errorMessage: string } {
  if (!isPlainObject(raw) || hasForbiddenPrototypeKeys(raw)) {
    return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
  }
  const out: NonNullable<CombatHitResolutionPayload['damageResult']> = {};
  if (raw.damagePoolRolled !== undefined) {
    const val = sanitizeNonNegativeIntInRange(raw.damagePoolRolled, 100);
    if (val === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    out.damagePoolRolled = val;
  }
  if (raw.knockOffDefenderItem !== undefined) {
    if (typeof raw.knockOffDefenderItem !== 'boolean') {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    if (
      raw.knockOffDefenderItem &&
      (!ownsAttacker || !KNOCK_OFF_MOVE_IDS.has(activeMoveId))
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    if (raw.knockOffDefenderItem) {
      out.knockOffDefenderItem = true;
    }
  }
  if (raw.popDefenderAirBalloon !== undefined) {
    if (typeof raw.popDefenderAirBalloon !== 'boolean') {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    if (
      raw.popDefenderAirBalloon &&
      getHeldItemEffect(defenderHeldItem)?.airBalloon !== true
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    if (raw.popDefenderAirBalloon) {
      out.popDefenderAirBalloon = true;
    }
  }
  if (raw.consumeDefenderWeaknessPolicy !== undefined) {
    if (typeof raw.consumeDefenderWeaknessPolicy !== 'boolean') {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    if (
      raw.consumeDefenderWeaknessPolicy &&
      getHeldItemEffect(defenderHeldItem)?.weaknessPolicy !== true
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    if (raw.consumeDefenderWeaknessPolicy) {
      out.consumeDefenderWeaknessPolicy = true;
    }
  }
  const boolKeys = [
    'setDisguiseBroken',
    'setIceFaceBroken',
    'defenderStatBoostsStacking',
    'triggerDefenderPivot',
  ] as const;
  for (const key of boolKeys) {
    const val = raw[key];
    if (val !== undefined) {
      if (typeof val !== 'boolean') {
        return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
      }
      if (val) {
        out[key] = true;
      }
    }
  }
  if (raw.nextIceFaceHp !== undefined) {
    const val = sanitizeNonNegativeIntInRange(raw.nextIceFaceHp, 100);
    if (val === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    out.nextIceFaceHp = val;
  }
  if (raw.defenderStatBoosts !== undefined) {
    const modsRes = sanitizePlayerStatModifiers(raw.defenderStatBoosts);
    if (!modsRes.ok) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    out.defenderStatBoosts = modsRes.modifiers;
  }
  return { ok: true, damageResult: out };
}

function sanitizePlayerPostMoveEffects(
  raw: unknown,
  activeMoveId: string,
  ownsAttacker: boolean,
):
  | { ok: true; postMoveEffects: NonNullable<CombatHitResolutionPayload['postMoveEffects']> }
  | { ok: false; errorMessage: string } {
  if (!isPlainObject(raw) || hasForbiddenPrototypeKeys(raw)) {
    return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
  }
  const out: NonNullable<CombatHitResolutionPayload['postMoveEffects']> = {};

  if (raw.nextWeather !== undefined) {
    if (raw.nextWeather === null) {
      out.nextWeather = null;
    } else if (
      typeof raw.nextWeather === 'string' &&
      VALID_WEATHER_IDS.has(raw.nextWeather as WeatherId)
    ) {
      out.nextWeather = raw.nextWeather as WeatherId;
    } else {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
  }
  if (raw.weatherRounds !== undefined) {
    const val = sanitizeNonNegativeIntInRange(
      raw.weatherRounds,
      MAX_PLAYER_EFFECT_ROUNDS,
    );
    if (val === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    out.weatherRounds = val;
  }
  if (raw.nextTerrain !== undefined) {
    if (raw.nextTerrain === null) {
      out.nextTerrain = null;
    } else if (
      typeof raw.nextTerrain === 'string' &&
      VALID_TERRAIN_IDS.has(raw.nextTerrain as TerrainId)
    ) {
      out.nextTerrain = raw.nextTerrain as TerrainId;
    } else {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
  }
  if (raw.terrainRounds !== undefined) {
    const val = sanitizeNonNegativeIntInRange(
      raw.terrainRounds,
      MAX_PLAYER_EFFECT_ROUNDS,
    );
    if (val === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    out.terrainRounds = val;
  }
  if (raw.addAttackerScreen !== undefined) {
    if (raw.addAttackerScreen === null) {
      out.addAttackerScreen = null;
    } else if (
      typeof raw.addAttackerScreen === 'string' &&
      VALID_SCREEN_IDS.has(raw.addAttackerScreen as ScreenId)
    ) {
      out.addAttackerScreen = raw.addAttackerScreen as ScreenId;
    } else {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
  }
  if (raw.screenRounds !== undefined) {
    const val = sanitizeNonNegativeIntInRange(
      raw.screenRounds,
      MAX_PLAYER_EFFECT_ROUNDS,
    );
    if (val === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    out.screenRounds = val;
  }
  if (raw.addDefenderHazard !== undefined) {
    if (raw.addDefenderHazard === null) {
      out.addDefenderHazard = null;
    } else if (
      typeof raw.addDefenderHazard === 'string' &&
      VALID_HAZARD_IDS.has(raw.addDefenderHazard as EntryHazardId)
    ) {
      out.addDefenderHazard = raw.addDefenderHazard as EntryHazardId;
    } else {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
  }

  const moveGatedBoolFlags: ReadonlyArray<
    readonly [
      keyof NonNullable<CombatHitResolutionPayload['postMoveEffects']>,
      ReadonlySet<string>,
    ]
  > = [
    ['clearAllHazards', CLEAR_ALL_HAZARDS_MOVE_IDS],
    ['clearAllScreens', CLEAR_ALL_SCREENS_MOVE_IDS],
    ['clearAttackerHazards', CLEAR_ATTACKER_HAZARDS_MOVE_IDS],
    ['clearTerrain', CLEAR_TERRAIN_MOVE_IDS],
    ['clearAttackerTrapped', CLEAR_ATTACKER_HAZARDS_MOVE_IDS],
    ['clearAttackerLeechSeed', CLEAR_ATTACKER_HAZARDS_MOVE_IDS],
    ['resetAllStatModifiers', RESET_ALL_STAT_MODIFIERS_MOVE_IDS],
    ['resetDefenderStatModifiers', RESET_DEFENDER_STAT_MODIFIERS_MOVE_IDS],
    ['applyLeechSeedToDefender', LEECH_SEED_MOVE_IDS],
    ['applyCurseToDefender', CURSE_MOVE_IDS],
    ['markDefenderHitByCatastrofe', CATASTROFE_MOVE_IDS],
    ['createsSubstitute', SUBSTITUTE_MOVE_IDS],
    ['triggersPerishSong', PERISH_SONG_MOVE_IDS],
    ['triggersTransform', TRANSFORM_MOVE_IDS],
  ];

  for (const [flagKey, allowedMoves] of moveGatedBoolFlags) {
    const val = raw[flagKey];
    if (val !== undefined) {
      if (typeof val !== 'boolean') {
        return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
      }
      if (val) {
        if (!ownsAttacker || !allowedMoves.has(activeMoveId)) {
          return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
        }
        (out as Record<string, unknown>)[flagKey] = true;
      }
    }
  }

  if (raw.setAttackerTailwindRounds !== undefined) {
    const val = sanitizeNonNegativeIntInRange(
      raw.setAttackerTailwindRounds,
      MAX_PLAYER_TAILWIND_ROUNDS,
    );
    if (val === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    if (val > 0) {
      if (!ownsAttacker || !TAILWIND_MOVE_IDS.has(activeMoveId)) {
        return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
      }
      out.setAttackerTailwindRounds = val;
    }
  }

  if (raw.blockedBySubstitute !== undefined) {
    if (typeof raw.blockedBySubstitute !== 'boolean') {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    if (raw.blockedBySubstitute) {
      out.blockedBySubstitute = true;
    }
  }
  if (raw.attackerSelfHpCost !== undefined) {
    const val = sanitizeNonNegativeIntInRange(raw.attackerSelfHpCost, 100);
    if (val === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    if (val > 0) {
      out.attackerSelfHpCost = val;
    }
  }
  if (raw.attackerStatChanges !== undefined) {
    const modsRes = sanitizePlayerStatModifiers(raw.attackerStatChanges);
    if (!modsRes.ok) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    out.attackerStatChanges = modsRes.modifiers;
  }
  if (raw.defenderStatBoosts !== undefined) {
    const modsRes = sanitizePlayerStatModifiers(raw.defenderStatBoosts);
    if (!modsRes.ok) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    out.defenderStatBoosts = modsRes.modifiers;
  }

  return { ok: true, postMoveEffects: out };
}

export function sanitizePlayerCombatHitPayload(
  context: PlayerCombatValidationContext,
  payload: CombatHitResolutionPayload,
):
  | { ok: true; payload: CombatHitResolutionPayload }
  | { ok: false; errorMessage: string } {
  if (
    !isPlainObject(payload as unknown) ||
    hasForbiddenPrototypeKeys(payload as unknown as Record<string, unknown>)
  ) {
    return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
  }
  if (!isBattleActiveInRoomDoc(context.roomDoc)) {
    return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
  }
  if (
    !isPlayerActiveBattleParticipantInRoomDoc(context.roomDoc, context.playerId)
  ) {
    return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
  }

  const requestedWeathers = [
    payload.weather,
    payload.postMoveEffects?.nextWeather,
  ];
  for (const requestedWeather of requestedWeathers) {
    if (requestedWeather === undefined || requestedWeather === null) continue;
    if (!VALID_WEATHER_IDS.has(requestedWeather)) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    const weatherOverwrite = canOverwriteWeather(
      context.roomDoc?.weather,
      requestedWeather,
      { masterOverride: false },
    );
    if (!weatherOverwrite.allowed) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
  }

  const ownsAttackerSlot = isPokemonOwnedByPlayerInRoomDoc(
    context.roomDoc,
    context.playerId,
    context.roomDoc?.arena?.attackerId,
  );
  const ownsDefenderSlot = isPokemonOwnedByPlayerInRoomDoc(
    context.roomDoc,
    context.playerId,
    context.roomDoc?.arena?.defenderId,
  );

  let sanitizedAttackerSide: 'attacker' | 'defender' | undefined;
  if (payload.attackerSide !== undefined) {
    if (
      payload.attackerSide !== 'attacker' &&
      payload.attackerSide !== 'defender'
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    const ownsRequestedSide =
      payload.attackerSide === 'attacker' ? ownsAttackerSlot : ownsDefenderSlot;
    if (!ownsRequestedSide) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
    sanitizedAttackerSide = payload.attackerSide;
  }
  const effectiveOwnsActor =
    (sanitizedAttackerSide ?? 'attacker') === 'attacker'
      ? ownsAttackerSlot
      : ownsDefenderSlot;

  let sanitizedMove: CombatHitResolutionPayload['move'];
  const liveSelectedMoveId =
    typeof context.roomDoc?.liveBattle?.selectedMoveId === 'string'
      ? context.roomDoc.liveBattle.selectedMoveId.trim().toLowerCase()
      : '';
  let activeMoveId = liveSelectedMoveId;
  if (payload.move !== undefined) {
    if (
      !isPlainObject(payload.move as unknown) ||
      hasForbiddenPrototypeKeys(
        payload.move as unknown as Record<string, unknown>,
      ) ||
      typeof payload.move.id !== 'string' ||
      payload.move.id.trim().length === 0 ||
      payload.move.id.length > 80
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    const normalizedPayloadMoveId = payload.move.id.trim().toLowerCase();
    if (liveSelectedMoveId && normalizedPayloadMoveId !== liveSelectedMoveId) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    activeMoveId = normalizedPayloadMoveId;
    sanitizedMove = payload.move;
  }

  let sanitizedLiveBattlePatch: Partial<RoomLiveBattleState> | undefined;
  if (payload.liveBattlePatch !== undefined) {
    const lbRes = sanitizePlayerLiveBattlePatch(payload.liveBattlePatch);
    if (!lbRes.ok) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedLiveBattlePatch = lbRes.liveBattlePatch;
  }

  let sanitizedArenaPatch: Partial<ArenaState> | undefined;
  if (payload.arenaPatch !== undefined) {
    if (
      !isPlainObject(payload.arenaPatch as unknown) ||
      hasForbiddenPrototypeKeys(
        payload.arenaPatch as unknown as Record<string, unknown>,
      )
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    const nextPatch: Partial<ArenaState> = {};
    for (const key of Object.getOwnPropertyNames(
      payload.arenaPatch,
    ) as (keyof ArenaState)[]) {
      const value = payload.arenaPatch[key];
      if (value === undefined) continue;
      // Strip client-supplied turnTracker (never allow players to mutate turn order)
      if (key === 'turnTracker') {
        continue;
      }
      if (!PLAYER_ALLOWED_COMBAT_ARENA_PATCH_KEYS.has(key)) {
        return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
      }
      if (key === 'battlefield') {
        if (!isPlainObject(value as unknown)) {
          return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
        }
        const bfRes = sanitizePlayerCombatBattlefield(
          context,
          value as BattlefieldState,
        );
        if (!bfRes.ok) {
          return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
        }
        nextPatch.battlefield = bfRes.battlefield;
      } else if (key === 'attackerModifiers') {
        if (!ownsAttackerSlot) {
          return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
        }
        const modsRes = sanitizePlayerStatModifiers(value);
        if (!modsRes.ok) {
          return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
        }
        nextPatch.attackerModifiers = modsRes.modifiers;
      } else if (key === 'attackerModifierChannels') {
        if (!ownsAttackerSlot) {
          return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
        }
        const chanRes = sanitizePlayerStatModifierChannels(value);
        if (!chanRes.ok) {
          return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
        }
        nextPatch.attackerModifierChannels = chanRes.channels;
      } else if (key === 'attackerActionNumber') {
        if (!ownsAttackerSlot) {
          return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
        }
        const actionNum = sanitizeNonNegativeIntInRange(
          value,
          MAX_PLAYER_ACTION_NUMBER,
        );
        if (actionNum === null || actionNum < 1) {
          return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
        }
        nextPatch.attackerActionNumber = actionNum;
      } else if (key === 'defenderActionNumber') {
        if (!ownsDefenderSlot) {
          return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
        }
        const actionNum = sanitizeNonNegativeIntInRange(
          value,
          MAX_PLAYER_ACTION_NUMBER,
        );
        if (actionNum === null || actionNum < 1) {
          return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
        }
        nextPatch.defenderActionNumber = actionNum;
      }
    }
    if (Object.keys(nextPatch).length > 0) {
      sanitizedArenaPatch = nextPatch;
    }
  }

  let hasOwnedCombatant = ownsAttackerSlot || ownsDefenderSlot;

  let sanitizedAttacker: PokemonInstance | undefined;
  if (payload.attackerPokemon) {
    const res = sanitizePlayerCombatPokemon(context, payload.attackerPokemon);
    if (!res.ok) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
    sanitizedAttacker = res.pokemon;
    if (
      res.owned &&
      isActiveArenaCombatantRefInRoomDoc(context.roomDoc, res.refId)
    ) {
      hasOwnedCombatant = true;
    }
  }

  let sanitizedDefender: PokemonInstance | undefined;
  if (payload.defenderPokemon) {
    const res = sanitizePlayerCombatPokemon(context, payload.defenderPokemon);
    if (!res.ok) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
    sanitizedDefender = res.pokemon;
    if (
      res.owned &&
      isActiveArenaCombatantRefInRoomDoc(context.roomDoc, res.refId)
    ) {
      hasOwnedCombatant = true;
    }
  }

  let sanitizedExtra: PokemonInstance[] | undefined;
  if (payload.extraUpdatedPokemons !== undefined) {
    if (!Array.isArray(payload.extraUpdatedPokemons)) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
    const nextExtra: PokemonInstance[] = [];
    for (const mon of payload.extraUpdatedPokemons) {
      const res = sanitizePlayerCombatPokemon(context, mon);
      if (!res.ok) {
        return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
      }
      nextExtra.push(res.pokemon);
      if (
        res.owned &&
        isActiveArenaCombatantRefInRoomDoc(context.roomDoc, res.refId)
      ) {
        hasOwnedCombatant = true;
      }
    }
    sanitizedExtra = nextExtra;
  }

  if (!hasOwnedCombatant) {
    return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
  }

  let authoritativeDefenderHeldItem = sanitizedDefender?.heldItem;
  if (!sanitizedDefender && context.roomDoc) {
    const defenderSlotRefId =
      (sanitizedAttackerSide ?? 'attacker') === 'attacker'
        ? context.roomDoc.arena?.defenderId
        : context.roomDoc.arena?.attackerId;
    if (defenderSlotRefId) {
      const combatants = buildRoomCombatants(context.roomDoc, context.playerId);
      authoritativeDefenderHeldItem = resolveRoomCombatant(
        combatants,
        defenderSlotRefId,
      )?.pokemon.heldItem;
    }
  }

  let sanitizedDamageResult:
    | CombatHitResolutionPayload['damageResult']
    | undefined;
  if (payload.damageResult !== undefined) {
    const dmgRes = sanitizePlayerDamageResult(
      payload.damageResult,
      activeMoveId,
      effectiveOwnsActor,
      authoritativeDefenderHeldItem,
    );
    if (!dmgRes.ok) {
      return dmgRes;
    }
    sanitizedDamageResult = dmgRes.damageResult;
  }

  let sanitizedPostMoveEffects:
    | CombatHitResolutionPayload['postMoveEffects']
    | undefined;
  if (payload.postMoveEffects !== undefined) {
    const postRes = sanitizePlayerPostMoveEffects(
      payload.postMoveEffects,
      activeMoveId,
      effectiveOwnsActor,
    );
    if (!postRes.ok) {
      return postRes;
    }
    sanitizedPostMoveEffects = postRes.postMoveEffects;
  }

  let sanitizedAttackerStatChanges: Partial<StatModifiers> | undefined;
  if (payload.attackerStatChanges !== undefined) {
    const modsRes = sanitizePlayerStatModifiers(payload.attackerStatChanges);
    if (!modsRes.ok) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedAttackerStatChanges = modsRes.modifiers;
  }

  let sanitizedDefenderStatChanges: Partial<StatModifiers> | undefined;
  if (payload.defenderStatChanges !== undefined) {
    const modsRes = sanitizePlayerStatModifiers(payload.defenderStatChanges);
    if (!modsRes.ok) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedDefenderStatChanges = modsRes.modifiers;
  }

  let sanitizedLogEntries: CombatLogEntry[] | undefined;
  if (payload.logEntries !== undefined) {
    const logRes = sanitizePlayerCombatLogEntries(context, payload.logEntries);
    if (!logRes.ok) {
      return logRes;
    }
    sanitizedLogEntries = logRes.logEntries;
  }

  let sanitizedNextTerrain: TerrainId | undefined;
  if (payload.nextTerrain !== undefined) {
    if (
      typeof payload.nextTerrain !== 'string' ||
      !VALID_TERRAIN_IDS.has(payload.nextTerrain)
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedNextTerrain = payload.nextTerrain;
  }

  let sanitizedTerrainRoundsLeft: number | undefined;
  if (payload.terrainRoundsLeft !== undefined) {
    const val = sanitizeNonNegativeIntInRange(
      payload.terrainRoundsLeft,
      MAX_PLAYER_EFFECT_ROUNDS,
    );
    if (val === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedTerrainRoundsLeft = val;
  }

  let sanitizedAddAttackerScreen: ScreenId | undefined;
  if (payload.addAttackerScreen !== undefined) {
    if (
      typeof payload.addAttackerScreen !== 'string' ||
      !VALID_SCREEN_IDS.has(payload.addAttackerScreen)
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedAddAttackerScreen = payload.addAttackerScreen;
  }

  let sanitizedScreenRoundsLeft: number | undefined;
  if (payload.screenRoundsLeft !== undefined) {
    const val = sanitizeNonNegativeIntInRange(
      payload.screenRoundsLeft,
      MAX_PLAYER_EFFECT_ROUNDS,
    );
    if (val === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedScreenRoundsLeft = val;
  }

  let sanitizedAddDefenderHazard: EntryHazardId | undefined;
  if (payload.addDefenderHazard !== undefined) {
    if (
      typeof payload.addDefenderHazard !== 'string' ||
      !VALID_HAZARD_IDS.has(payload.addDefenderHazard)
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedAddDefenderHazard = payload.addDefenderHazard;
  }

  let sanitizedWeatherRoundsLeft: number | undefined;
  if (payload.weatherRoundsLeft !== undefined) {
    const val = sanitizeNonNegativeIntInRange(
      payload.weatherRoundsLeft,
      MAX_PLAYER_EFFECT_ROUNDS,
    );
    if (val === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedWeatherRoundsLeft = val;
  }

  let sanitizedClearPendingReaction: boolean | undefined;
  if (payload.clearPendingReaction !== undefined) {
    if (typeof payload.clearPendingReaction !== 'boolean') {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedClearPendingReaction = payload.clearPendingReaction;
  }

  let sanitizedNetDamage: number | undefined;
  if (payload.netDamage !== undefined) {
    const val = sanitizeNonNegativeIntInRange(payload.netDamage, 500);
    if (val === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedNetDamage = val;
  }

  let sanitizedDefenderHpBeforeHit: number | undefined;
  if (payload.defenderHpBeforeHit !== undefined) {
    const val = sanitizeNonNegativeIntInRange(payload.defenderHpBeforeHit, 500);
    if (val === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedDefenderHpBeforeHit = val;
  }

  let sanitizedDefenderMaxHp: number | undefined;
  if (payload.defenderMaxHp !== undefined) {
    const val = sanitizeNonNegativeIntInRange(payload.defenderMaxHp, 500);
    if (val === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedDefenderMaxHp = val;
  }

  let sanitizedAttackerMaxHp: number | undefined;
  if (payload.attackerMaxHp !== undefined) {
    const val = sanitizeNonNegativeIntInRange(payload.attackerMaxHp, 500);
    if (val === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedAttackerMaxHp = val;
  }

  let sanitizedDefenseMode: CombatHitResolutionPayload['defenseMode'];
  if (payload.defenseMode !== undefined) {
    if (
      payload.defenseMode !== 'videogame' &&
      payload.defenseMode !== 'tabletop'
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedDefenseMode = payload.defenseMode;
  }

  let sanitizedAttackerSpecies: CombatHitResolutionPayload['attackerSpecies'];
  if (payload.attackerSpecies !== undefined) {
    if (
      !isPlainObject(payload.attackerSpecies as unknown) ||
      hasForbiddenPrototypeKeys(
        payload.attackerSpecies as unknown as Record<string, unknown>,
      )
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedAttackerSpecies = payload.attackerSpecies;
  }

  let sanitizedDefenderSpecies: CombatHitResolutionPayload['defenderSpecies'];
  if (payload.defenderSpecies !== undefined) {
    if (
      !isPlainObject(payload.defenderSpecies as unknown) ||
      hasForbiddenPrototypeKeys(
        payload.defenderSpecies as unknown as Record<string, unknown>,
      )
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedDefenderSpecies = payload.defenderSpecies;
  }

  // Strip client-supplied itemsMap on player combat hit payloads so untrusted
  // clients cannot forge heldEffect definitions; built-in HELD_ITEM_EFFECTS
  // and berry fallbacks remain authoritative.

  const sanitizedPayload: CombatHitResolutionPayload = {
    ...(sanitizedAttacker !== undefined
      ? { attackerPokemon: sanitizedAttacker }
      : {}),
    ...(sanitizedDefender !== undefined
      ? { defenderPokemon: sanitizedDefender }
      : {}),
    ...(sanitizedExtra !== undefined
      ? { extraUpdatedPokemons: sanitizedExtra }
      : {}),
    ...(sanitizedArenaPatch !== undefined
      ? { arenaPatch: sanitizedArenaPatch }
      : {}),
    ...(sanitizedClearPendingReaction !== undefined
      ? { clearPendingReaction: sanitizedClearPendingReaction }
      : {}),
    ...(sanitizedLogEntries !== undefined
      ? { logEntries: sanitizedLogEntries }
      : {}),
    ...(payload.weather !== undefined ? { weather: payload.weather } : {}),
    ...(sanitizedLiveBattlePatch !== undefined
      ? { liveBattlePatch: sanitizedLiveBattlePatch }
      : {}),
    ...(sanitizedMove !== undefined ? { move: sanitizedMove } : {}),
    ...(sanitizedNetDamage !== undefined
      ? { netDamage: sanitizedNetDamage }
      : {}),
    ...(sanitizedDefenderHpBeforeHit !== undefined
      ? { defenderHpBeforeHit: sanitizedDefenderHpBeforeHit }
      : {}),
    ...(sanitizedDefenderMaxHp !== undefined
      ? { defenderMaxHp: sanitizedDefenderMaxHp }
      : {}),
    ...(sanitizedAttackerMaxHp !== undefined
      ? { attackerMaxHp: sanitizedAttackerMaxHp }
      : {}),
    ...(sanitizedAttackerSpecies !== undefined
      ? { attackerSpecies: sanitizedAttackerSpecies }
      : {}),
    ...(sanitizedDefenderSpecies !== undefined
      ? { defenderSpecies: sanitizedDefenderSpecies }
      : {}),
    ...(sanitizedDefenseMode !== undefined
      ? { defenseMode: sanitizedDefenseMode }
      : {}),
    ...(sanitizedDamageResult !== undefined
      ? { damageResult: sanitizedDamageResult }
      : {}),
    ...(sanitizedPostMoveEffects !== undefined
      ? { postMoveEffects: sanitizedPostMoveEffects }
      : {}),
    ...(sanitizedNextTerrain !== undefined
      ? { nextTerrain: sanitizedNextTerrain }
      : {}),
    ...(sanitizedTerrainRoundsLeft !== undefined
      ? { terrainRoundsLeft: sanitizedTerrainRoundsLeft }
      : {}),
    ...(sanitizedAddAttackerScreen !== undefined
      ? { addAttackerScreen: sanitizedAddAttackerScreen }
      : {}),
    ...(sanitizedScreenRoundsLeft !== undefined
      ? { screenRoundsLeft: sanitizedScreenRoundsLeft }
      : {}),
    ...(sanitizedAddDefenderHazard !== undefined
      ? { addDefenderHazard: sanitizedAddDefenderHazard }
      : {}),
    ...(sanitizedWeatherRoundsLeft !== undefined
      ? { weatherRoundsLeft: sanitizedWeatherRoundsLeft }
      : {}),
    ...(sanitizedAttackerStatChanges !== undefined
      ? { attackerStatChanges: sanitizedAttackerStatChanges }
      : {}),
    ...(sanitizedDefenderStatChanges !== undefined
      ? { defenderStatChanges: sanitizedDefenderStatChanges }
      : {}),
    ...(sanitizedAttackerSide !== undefined
      ? { attackerSide: sanitizedAttackerSide }
      : {}),
  };

  return {
    ok: true,
    payload: sanitizedPayload,
  };
}

export function sanitizePlayerCombatantSwitchPayload(
  context: PlayerCombatValidationContext,
  payload: CombatantSwitchPayload,
):
  | { ok: true; payload: CombatantSwitchPayload }
  | { ok: false; errorMessage: string } {
  if (
    !isPlainObject(payload) ||
    hasForbiddenPrototypeKeys(payload as unknown as Record<string, unknown>)
  ) {
    return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
  }
  if (!isBattleActiveInRoomDoc(context.roomDoc)) {
    return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
  }
  if (
    !isPlayerActiveBattleParticipantInRoomDoc(context.roomDoc, context.playerId)
  ) {
    return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
  }
  if (payload.side !== 'attacker' && payload.side !== 'defender') {
    return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
  }
  const currentSlotRefId =
    payload.side === 'attacker'
      ? (context.roomDoc?.arena?.attackerId ?? null)
      : (context.roomDoc?.arena?.defenderId ?? null);
  if (
    !currentSlotRefId ||
    !isPokemonOwnedByPlayerInRoomDoc(
      context.roomDoc,
      context.playerId,
      currentSlotRefId,
    )
  ) {
    return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
  }
  if (payload.outgoingRefId !== undefined && payload.outgoingRefId !== null) {
    if (
      typeof payload.outgoingRefId !== 'string' ||
      payload.outgoingRefId !== currentSlotRefId ||
      !isPokemonOwnedByPlayerInRoomDoc(
        context.roomDoc,
        context.playerId,
        payload.outgoingRefId,
      )
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
  }
  if (
    typeof payload.nextRefId !== 'string' ||
    !isPokemonOwnedByPlayerInRoomDoc(
      context.roomDoc,
      context.playerId,
      payload.nextRefId,
    )
  ) {
    return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
  }

  let sanitizedBattlefieldPatch: Partial<BattlefieldState> | undefined;
  if (payload.battlefieldPatch !== undefined) {
    if (!isPlainObject(payload.battlefieldPatch)) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    const ownKeys = Object.getOwnPropertyNames(payload.battlefieldPatch);
    if (ownKeys.some((k) => FORBIDDEN_LIVE_BATTLE_PATCH_KEYS.has(k))) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    const definedKeys = ownKeys.filter(
      (k) => payload.battlefieldPatch![k as keyof BattlefieldState] !== undefined,
    ) as (keyof BattlefieldState)[];
    if (
      definedKeys.length > 0 &&
      !isAllowedPlayerBattlefieldPatchInRoomDoc(
        context,
        payload.battlefieldPatch,
      )
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    const nextPatch: Partial<BattlefieldState> = {};
    for (const key of definedKeys) {
      (nextPatch as Record<string, unknown>)[key] =
        payload.battlefieldPatch[key];
    }
    sanitizedBattlefieldPatch = nextPatch;
  }

  const expectedOutgoingInstanceId = currentSlotRefId.startsWith(
    `${context.playerId}:`,
  )
    ? currentSlotRefId.slice(context.playerId.length + 1)
    : currentSlotRefId;
  const expectedIncomingInstanceId = payload.nextRefId.startsWith(
    `${context.playerId}:`,
  )
    ? payload.nextRefId.slice(context.playerId.length + 1)
    : payload.nextRefId;

  let sanitizedOutgoing: PokemonInstance | undefined;
  if (payload.updatedOutgoingPokemon !== undefined) {
    const outRes = sanitizePlayerCombatPokemon(
      context,
      payload.updatedOutgoingPokemon,
      currentSlotRefId,
    );
    if (
      !outRes.ok ||
      !outRes.owned ||
      outRes.pokemon.instanceId !== expectedOutgoingInstanceId
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
    sanitizedOutgoing = outRes.pokemon;
  }

  let sanitizedIncoming: PokemonInstance | undefined;
  if (payload.updatedIncomingPokemon !== undefined) {
    const inRes = sanitizePlayerCombatPokemon(
      context,
      payload.updatedIncomingPokemon,
      payload.nextRefId,
    );
    if (
      !inRes.ok ||
      !inRes.owned ||
      inRes.pokemon.instanceId !== expectedIncomingInstanceId
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
    sanitizedIncoming = inRes.pokemon;
  }

  let sanitizedLiveBattlePatch: Partial<RoomLiveBattleState> | undefined;
  if (payload.liveBattlePatch !== undefined) {
    const lbRes = sanitizePlayerLiveBattlePatch(payload.liveBattlePatch);
    if (!lbRes.ok) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedLiveBattlePatch = lbRes.liveBattlePatch;
  }

  let sanitizedLogEntries: CombatLogEntry[] | undefined;
  if (payload.logEntries !== undefined) {
    const logRes = sanitizePlayerCombatLogEntries(context, payload.logEntries);
    if (!logRes.ok) {
      return logRes;
    }
    sanitizedLogEntries = logRes.logEntries;
  }

  if (payload.isPivot !== undefined && typeof payload.isPivot !== 'boolean') {
    return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
  }
  if (
    payload.passesStatBoosts !== undefined &&
    typeof payload.passesStatBoosts !== 'boolean'
  ) {
    return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
  }
  if (
    payload.clearPendingReaction !== undefined &&
    typeof payload.clearPendingReaction !== 'boolean'
  ) {
    return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
  }

  let sanitizedIncomingDexModifierDelta: number | undefined;
  if (payload.incomingDexModifierDelta !== undefined) {
    if (
      payload.incomingDexModifierDelta !== -1 &&
      payload.incomingDexModifierDelta !== 0
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedIncomingDexModifierDelta = payload.incomingDexModifierDelta;
  }

  let sanitizedNextActionNumber: number | undefined;
  if (payload.nextActionNumber !== undefined) {
    const actionNum = sanitizeNonNegativeIntInRange(
      payload.nextActionNumber,
      MAX_PLAYER_ACTION_NUMBER,
    );
    if (actionNum === null || actionNum < 1) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedNextActionNumber = actionNum;
  }

  // Derive pivot savedModifiers, savedModifierChannels, savedActionNumber, and savedInit
  // authoritatively from roomDoc.arena / roomDoc.liveBattle instead of trusting client values.
  // Never copy client-supplied nextTurnTracker.
  const isPivot = Boolean(payload.isPivot);
  const passesStatBoosts = isPivot && Boolean(payload.passesStatBoosts);
  const arena = context.roomDoc?.arena;
  const isAttackerSide = payload.side === 'attacker';

  let derivedSavedModifiers: StatModifiers | undefined;
  let derivedSavedModifierChannels: DetailedStatModifiers | undefined;
  if (passesStatBoosts) {
    const rawAuthoritativeMods =
      (isAttackerSide ? arena?.attackerModifiers : arena?.defenderModifiers) ??
      arena?.modifiersByRefId?.[currentSlotRefId];
    derivedSavedModifiers = clampAuthoritativeModifiers(rawAuthoritativeMods);
    const rawAuthoritativeChannels =
      (isAttackerSide
        ? arena?.attackerModifierChannels
        : arena?.defenderModifierChannels) ??
      arena?.modifierChannelsByRefId?.[currentSlotRefId];
    derivedSavedModifierChannels = clampAuthoritativeModifierChannels(
      rawAuthoritativeChannels,
    );
  }

  let derivedSavedActionNumber: number | undefined;
  if (isPivot) {
    const rawAction = isAttackerSide
      ? arena?.attackerActionNumber
      : arena?.defenderActionNumber;
    if (typeof rawAction === 'number' && Number.isFinite(rawAction)) {
      derivedSavedActionNumber = Math.max(
        1,
        Math.min(MAX_PLAYER_ACTION_NUMBER, Math.floor(rawAction)),
      );
    }
  }

  const derivedSavedInit =
    isPivot && payload.savedInit !== undefined
      ? (isAttackerSide
          ? context.roomDoc?.liveBattle?.attackerInit
          : context.roomDoc?.liveBattle?.defenderInit) ?? null
      : undefined;

  const sanitizedPayload: CombatantSwitchPayload = {
    side: payload.side,
    nextRefId: payload.nextRefId,
    outgoingRefId: currentSlotRefId,
    ...(isPivot ? { isPivot: true } : {}),
    ...(passesStatBoosts ? { passesStatBoosts: true } : {}),
    ...(derivedSavedActionNumber !== undefined
      ? { savedActionNumber: derivedSavedActionNumber }
      : {}),
    ...(derivedSavedModifiers !== undefined
      ? { savedModifiers: derivedSavedModifiers }
      : {}),
    ...(derivedSavedModifierChannels !== undefined
      ? { savedModifierChannels: derivedSavedModifierChannels }
      : {}),
    ...(derivedSavedInit !== undefined ? { savedInit: derivedSavedInit } : {}),
    ...(sanitizedOutgoing !== undefined
      ? { updatedOutgoingPokemon: sanitizedOutgoing }
      : {}),
    ...(sanitizedIncoming !== undefined
      ? { updatedIncomingPokemon: sanitizedIncoming }
      : {}),
    ...(sanitizedBattlefieldPatch !== undefined
      ? { battlefieldPatch: sanitizedBattlefieldPatch }
      : {}),
    ...(sanitizedNextActionNumber !== undefined
      ? { nextActionNumber: sanitizedNextActionNumber }
      : {}),
    ...(sanitizedIncomingDexModifierDelta !== undefined
      ? { incomingDexModifierDelta: sanitizedIncomingDexModifierDelta }
      : {}),
    ...(payload.clearPendingReaction !== undefined
      ? { clearPendingReaction: payload.clearPendingReaction }
      : {}),
    ...(sanitizedLogEntries !== undefined
      ? { logEntries: sanitizedLogEntries }
      : {}),
    ...(sanitizedLiveBattlePatch !== undefined
      ? { liveBattlePatch: sanitizedLiveBattlePatch }
      : {}),
  };

  return {
    ok: true,
    payload: sanitizedPayload,
  };
}

export function sanitizePlayerMultiTargetCombatHitPayload(
  context: PlayerCombatValidationContext,
  payload: MultiTargetCombatHitPayload,
):
  | { ok: true; payload: MultiTargetCombatHitPayload }
  | { ok: false; errorMessage: string } {
  if (
    !isPlainObject(payload) ||
    hasForbiddenPrototypeKeys(payload as unknown as Record<string, unknown>)
  ) {
    return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
  }
  if (!isBattleActiveInRoomDoc(context.roomDoc)) {
    return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
  }
  if (
    !isPlayerActiveBattleParticipantInRoomDoc(context.roomDoc, context.playerId)
  ) {
    return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
  }
  if (payload.weather !== undefined) {
    if (!VALID_WEATHER_IDS.has(payload.weather)) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    const weatherOverwrite = canOverwriteWeather(
      context.roomDoc?.weather,
      payload.weather,
      { masterOverride: false },
    );
    if (!weatherOverwrite.allowed) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
  }

  let sanitizedLiveBattlePatch: Partial<RoomLiveBattleState> | undefined;
  if (payload.liveBattlePatch !== undefined) {
    const lbRes = sanitizePlayerLiveBattlePatch(payload.liveBattlePatch);
    if (!lbRes.ok) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedLiveBattlePatch = lbRes.liveBattlePatch;
  }

  if (
    typeof payload.attackerRefId !== 'string' ||
    !isPokemonOwnedByPlayerInRoomDoc(
      context.roomDoc,
      context.playerId,
      payload.attackerRefId,
    ) ||
    !isActiveArenaCombatantRefInRoomDoc(context.roomDoc, payload.attackerRefId)
  ) {
    return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
  }

  if (!Array.isArray(payload.targetResolutions)) {
    return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
  }

  let sanitizedBattlefieldPatch: Partial<BattlefieldState> | undefined;
  if (payload.battlefieldPatch !== undefined) {
    const bfRes = sanitizePlayerCombatBattlefield(
      context,
      payload.battlefieldPatch,
    );
    if (!bfRes.ok) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedBattlefieldPatch = bfRes.battlefield;
  }

  const combatants = buildRoomCombatants(context.roomDoc!, context.playerId);
  const existingAttacker = resolveRoomCombatant(
    combatants,
    payload.attackerRefId,
  )?.pokemon;
  if (!existingAttacker) {
    return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
  }

  let sanitizedAttacker: PokemonInstance | undefined;
  if (payload.updatedAttacker !== undefined) {
    if (
      !isPlainObject(payload.updatedAttacker as unknown) ||
      (payload.updatedAttacker.instanceId !== undefined &&
        payload.updatedAttacker.instanceId !== existingAttacker.instanceId)
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
    const res = sanitizePlayerCombatPokemon(
      context,
      payload.updatedAttacker,
      payload.attackerRefId,
    );
    if (
      !res.ok ||
      !res.owned ||
      res.pokemon.instanceId !== existingAttacker.instanceId
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
    sanitizedAttacker = res.pokemon;
  } else if (payload.attackerPatch !== undefined) {
    if (
      !isPlainObject(payload.attackerPatch as unknown) ||
      hasForbiddenPrototypeKeys(
        payload.attackerPatch as unknown as Record<string, unknown>,
      )
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    if (
      'instanceId' in payload.attackerPatch &&
      payload.attackerPatch.instanceId !== existingAttacker.instanceId
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
    const mergedAttackerCandidate: PokemonInstance = {
      ...existingAttacker,
      ...payload.attackerPatch,
      instanceId: existingAttacker.instanceId,
    };
    const res = sanitizePlayerCombatPokemon(
      context,
      mergedAttackerCandidate,
      payload.attackerRefId,
    );
    if (
      !res.ok ||
      !res.owned ||
      res.pokemon.instanceId !== existingAttacker.instanceId
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
    sanitizedAttacker = res.pokemon;
  }

  const activeSelectedMoveId =
    typeof context.roomDoc?.liveBattle?.selectedMoveId === 'string'
      ? context.roomDoc.liveBattle.selectedMoveId.trim().toLowerCase()
      : '';

  let sanitizedAttackerStatModifiers: StatModifiers | undefined;
  if (payload.attackerStatModifiers !== undefined) {
    if (!activeSelectedMoveId) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    const modsRes = sanitizePlayerStatModifiers(payload.attackerStatModifiers);
    if (!modsRes.ok) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedAttackerStatModifiers = modsRes.modifiers;
  }

  const sanitizedTargets: MultiTargetResolutionEntry[] = [];
  let koCount = 0;
  for (const target of payload.targetResolutions) {
    if (
      !isPlainObject(target) ||
      hasForbiddenPrototypeKeys(target as unknown as Record<string, unknown>) ||
      typeof target.targetRefId !== 'string' ||
      !isPokemonRefAllowedForPlayerInRoomDoc(context, target.targetRefId)
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
    let sanitizedTargetPokemon: PokemonInstance | undefined;
    if (target.updatedPokemon !== undefined) {
      const existingTarget = resolveRoomCombatant(
        combatants,
        target.targetRefId,
      )?.pokemon;
      if (
        !existingTarget ||
        !isPlainObject(target.updatedPokemon as unknown) ||
        (target.updatedPokemon.instanceId !== undefined &&
          target.updatedPokemon.instanceId !== existingTarget.instanceId)
      ) {
        return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
      }
      const res = sanitizePlayerCombatPokemon(
        context,
        target.updatedPokemon,
        target.targetRefId,
      );
      if (!res.ok || res.pokemon.instanceId !== existingTarget.instanceId) {
        return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
      }
      sanitizedTargetPokemon = res.pokemon;
    }

    let sanitizedTargetMods: StatModifiers | undefined;
    if (target.statModifiers !== undefined) {
      if (!activeSelectedMoveId) {
        return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
      }
      const modsRes = sanitizePlayerStatModifiers(target.statModifiers);
      if (!modsRes.ok) {
        return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
      }
      sanitizedTargetMods = modsRes.modifiers;
    }

    const damageDealt =
      target.damageDealt === undefined
        ? 0
        : sanitizeNonNegativeIntInRange(target.damageDealt, 500);
    if (damageDealt === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    if (
      target.koTriggered !== undefined &&
      typeof target.koTriggered !== 'boolean'
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    const koTriggered = Boolean(target.koTriggered);
    if (koTriggered) koCount += 1;

    if (
      target.dodgedOrBlocked !== undefined &&
      typeof target.dodgedOrBlocked !== 'boolean'
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    if (
      target.absorbedByAbility !== undefined &&
      typeof target.absorbedByAbility !== 'boolean'
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    if (
      target.targetOwnerId !== undefined &&
      typeof target.targetOwnerId !== 'string'
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    if (
      target.abilityBoostSummary !== undefined &&
      typeof target.abilityBoostSummary !== 'string'
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }

    sanitizedTargets.push({
      targetRefId: target.targetRefId,
      ...(target.targetOwnerId !== undefined
        ? { targetOwnerId: target.targetOwnerId.slice(0, 120) }
        : {}),
      ...(sanitizedTargetPokemon !== undefined
        ? { updatedPokemon: sanitizedTargetPokemon }
        : {}),
      ...(sanitizedTargetMods !== undefined
        ? { statModifiers: sanitizedTargetMods }
        : {}),
      damageDealt,
      koTriggered,
      ...(target.dodgedOrBlocked !== undefined
        ? { dodgedOrBlocked: target.dodgedOrBlocked }
        : {}),
      ...(target.absorbedByAbility !== undefined
        ? { absorbedByAbility: target.absorbedByAbility }
        : {}),
      ...(target.abilityBoostSummary !== undefined
        ? { abilityBoostSummary: target.abilityBoostSummary.slice(0, 200) }
        : {}),
    });
  }

  let sanitizedMoxieStacks: number | undefined;
  if (payload.moxieStacksGained !== undefined) {
    const val = sanitizeNonNegativeIntInRange(
      payload.moxieStacksGained,
      Math.min(3, koCount),
    );
    if (val === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    if (val > 0) {
      sanitizedMoxieStacks = val;
    }
  }

  let sanitizedIncrementActions: number | undefined;
  if (payload.incrementAttackerActions !== undefined) {
    const val = sanitizeNonNegativeIntInRange(
      payload.incrementAttackerActions,
      1,
    );
    if (val === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedIncrementActions = val;
  }

  let sanitizedClearReactionBatchId: string | undefined;
  if (payload.clearReactionBatchId !== undefined) {
    if (typeof payload.clearReactionBatchId !== 'string') {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedClearReactionBatchId = payload.clearReactionBatchId.slice(0, 120);
  }

  const logRes = sanitizePlayerCombatLogEntries(
    context,
    payload.logEntries ?? [],
  );
  if (!logRes.ok) {
    return logRes;
  }

  const sanitizedPayload: MultiTargetCombatHitPayload = {
    attackerRefId: payload.attackerRefId,
    attackerOwnerId: context.playerId,
    ...(sanitizedAttacker !== undefined
      ? { updatedAttacker: sanitizedAttacker }
      : {}),
    ...(sanitizedAttackerStatModifiers !== undefined
      ? { attackerStatModifiers: sanitizedAttackerStatModifiers }
      : {}),
    targetResolutions: sanitizedTargets,
    ...(sanitizedMoxieStacks !== undefined
      ? { moxieStacksGained: sanitizedMoxieStacks }
      : {}),
    ...(sanitizedBattlefieldPatch !== undefined
      ? { battlefieldPatch: sanitizedBattlefieldPatch }
      : {}),
    ...(sanitizedClearReactionBatchId !== undefined
      ? { clearReactionBatchId: sanitizedClearReactionBatchId }
      : {}),
    ...(sanitizedIncrementActions !== undefined
      ? { incrementAttackerActions: sanitizedIncrementActions }
      : {}),
    logEntries: logRes.logEntries,
    ...(payload.weather !== undefined ? { weather: payload.weather } : {}),
    ...(sanitizedLiveBattlePatch !== undefined
      ? { liveBattlePatch: sanitizedLiveBattlePatch }
      : {}),
  };

  return {
    ok: true,
    payload: sanitizedPayload,
  };
}

export function areEntryAbilityPromptsAllowedForPlayerInRoomDoc(
  context: PlayerCombatValidationContext,
  prompts: readonly PendingEntryAbilityPrompt[],
): boolean {
  for (const prompt of prompts) {
    if (
      !prompt ||
      !isPokemonOwnedByPlayerInRoomDoc(
        context.roomDoc,
        context.playerId,
        prompt.combatantRefId,
      )
    ) {
      return false;
    }
    if (
      prompt.targetRefId &&
      !isPokemonRefAllowedForPlayerInRoomDoc(context, prompt.targetRefId)
    ) {
      return false;
    }
    if (
      prompt.targetRefIds &&
      prompt.targetRefIds.some(
        (ref) => !isPokemonRefAllowedForPlayerInRoomDoc(context, ref),
      )
    ) {
      return false;
    }
  }
  return true;
}

export function sanitizePlayerMultiKoReplacementsPayload(
  context: PlayerCombatValidationContext,
  payload: MultiKoReplacementsPayload,
):
  | { ok: true; payload: MultiKoReplacementsPayload }
  | { ok: false; errorMessage: string } {
  if (
    !isPlainObject(payload) ||
    hasForbiddenPrototypeKeys(payload as unknown as Record<string, unknown>)
  ) {
    return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
  }
  if (!isBattleActiveInRoomDoc(context.roomDoc)) {
    return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
  }
  if (
    !isPlayerActiveBattleParticipantInRoomDoc(context.roomDoc, context.playerId)
  ) {
    return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
  }
  if (!Array.isArray(payload.replacements) || payload.replacements.length === 0) {
    return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
  }

  const sanitizedReplacements: MultiKoReplacementEntry[] = [];
  for (const rep of payload.replacements) {
    if (
      !isPlainObject(rep) ||
      hasForbiddenPrototypeKeys(rep as unknown as Record<string, unknown>) ||
      (rep.side !== 'ally' && rep.side !== 'foe') ||
      typeof rep.replacedRefId !== 'string' ||
      typeof rep.replacementRefId !== 'string' ||
      typeof rep.replacementDisplayName !== 'string' ||
      !isPokemonOwnedByPlayerInRoomDoc(
        context.roomDoc,
        context.playerId,
        rep.replacedRefId,
      ) ||
      !isActiveArenaCombatantRefInRoomDoc(
        context.roomDoc,
        rep.replacedRefId,
      ) ||
      !isPokemonOwnedByPlayerInRoomDoc(
        context.roomDoc,
        context.playerId,
        rep.replacementRefId,
      )
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
    const baseInit = sanitizeNonNegativeIntInRange(
      rep.replacementBaseInitiative,
      50,
    );
    if (baseInit === null) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    if (rep.isPivot !== undefined && typeof rep.isPivot !== 'boolean') {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }

    const expectedOutgoingInstanceId = rep.replacedRefId.startsWith(
      `${context.playerId}:`,
    )
      ? rep.replacedRefId.slice(context.playerId.length + 1)
      : rep.replacedRefId;
    const expectedIncomingInstanceId = rep.replacementRefId.startsWith(
      `${context.playerId}:`,
    )
      ? rep.replacementRefId.slice(context.playerId.length + 1)
      : rep.replacementRefId;

    let outgoingPokemon: PokemonInstance | undefined;
    if (rep.outgoingPokemon !== undefined) {
      const res = sanitizePlayerCombatPokemon(
        context,
        rep.outgoingPokemon,
        rep.replacedRefId,
      );
      if (
        !res.ok ||
        !res.owned ||
        res.pokemon.instanceId !== expectedOutgoingInstanceId
      ) {
        return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
      }
      outgoingPokemon = res.pokemon;
    }
    let updatedReplacementPokemon: PokemonInstance | undefined;
    if (rep.updatedReplacementPokemon !== undefined) {
      const res = sanitizePlayerCombatPokemon(
        context,
        rep.updatedReplacementPokemon,
        rep.replacementRefId,
      );
      if (
        !res.ok ||
        !res.owned ||
        res.pokemon.instanceId !== expectedIncomingInstanceId
      ) {
        return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
      }
      updatedReplacementPokemon = res.pokemon;
    }
    sanitizedReplacements.push({
      side: rep.side,
      replacedRefId: rep.replacedRefId,
      replacementRefId: rep.replacementRefId,
      replacementDisplayName: rep.replacementDisplayName.trim().slice(0, 80),
      replacementBaseInitiative: baseInit,
      replacementOwnerId: context.playerId,
      ...(rep.isPivot !== undefined ? { isPivot: rep.isPivot } : {}),
      ...(outgoingPokemon !== undefined ? { outgoingPokemon } : {}),
      ...(updatedReplacementPokemon !== undefined
        ? { updatedReplacementPokemon }
        : {}),
    });
  }

  let sanitizedEntryPrompts: PendingEntryAbilityPrompt[] | undefined;
  if (payload.entryAbilityPrompts !== undefined) {
    if (!Array.isArray(payload.entryAbilityPrompts)) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
    if (
      payload.entryAbilityPrompts.length > 0 &&
      !areEntryAbilityPromptsAllowedForPlayerInRoomDoc(
        context,
        payload.entryAbilityPrompts,
      )
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
    sanitizedEntryPrompts = payload.entryAbilityPrompts;
  }

  let sanitizedLogEntries: CombatLogEntry[] | undefined;
  if (payload.logEntries !== undefined) {
    const logRes = sanitizePlayerCombatLogEntries(context, payload.logEntries);
    if (!logRes.ok) {
      return logRes;
    }
    sanitizedLogEntries = logRes.logEntries;
  }

  const authoritativeTrickRoomActive = Boolean(
    context.roomDoc?.arena?.battlefield?.trickRoomActive,
  );

  const sanitizedPayload: MultiKoReplacementsPayload = {
    replacements: sanitizedReplacements,
    ...(sanitizedEntryPrompts !== undefined
      ? { entryAbilityPrompts: sanitizedEntryPrompts }
      : {}),
    ...(sanitizedLogEntries !== undefined
      ? { logEntries: sanitizedLogEntries }
      : {}),
    ...(payload.trickRoomActive !== undefined
      ? { trickRoomActive: authoritativeTrickRoomActive }
      : {}),
  };

  return {
    ok: true,
    payload: sanitizedPayload,
  };
}
