import { canOverwriteWeather } from '../../engine/weather';
import type {
  ArenaState,
  BattlefieldState,
  MasterBattleOptions,
  PendingEntryAbilityPrompt,
  PendingReactionPrompt,
  PokemonInstance,
} from '../../types';
import type {
  CombatantSwitchPayload,
  CombatHitResolutionPayload,
  MultiKoReplacementsPayload,
  MultiTargetCombatHitPayload,
} from './combat';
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
]);

export const PLAYER_ALLOWED_COMBAT_ARENA_PATCH_KEYS: ReadonlySet<
  keyof ArenaState
> = new Set([
  'attackerActionNumber',
  'defenderActionNumber',
  'attackerModifiers',
  'defenderModifiers',
  'attackerModifierChannels',
  'defenderModifierChannels',
  'modifiersByRefId',
  'modifierChannelsByRefId',
  'battlefield',
  'turnTracker',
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
  const ownKeys = Object.getOwnPropertyNames(candidatePatch);
  for (const key of ownKeys) {
    if (FORBIDDEN_LIVE_BATTLE_PATCH_KEYS.has(key) || key.includes('.')) {
      return { ok: false, reason: 'Chiave liveBattle non consentita.' };
    }
    if (key === 'lastActorName') {
      continue;
    }
    if (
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
  }
  return { ok: true, patch: candidatePatch };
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
  for (const [key, value] of Object.entries(candidate)) {
    if (value === undefined) continue;
    if (
      !PLAYER_ALLOWED_COMBAT_LIVE_BATTLE_PATCH_KEYS.has(
        key as keyof RoomLiveBattleState,
      )
    ) {
      return { ok: false };
    }
    (sanitized as Record<string, unknown>)[key] = value;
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

/**
 * Shared client + Master validation policy for player battlefield patches.
 *
 * Non-Master players may ONLY submit:
 * 1. Self-owned `allySideIds` / `foeSideIds` slot switches.
 * 2. Self-owned `attackerTransform` (with optional `transformsByRefId` where
 *    only the owned `attackerId` entry is modified).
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

  // 1. Scoped self-switch slot updates (allySideIds / foeSideIds replacing own Pokémon)
  const isSideSwitchOnly = definedKeys.every(
    (k) => k === 'allySideIds' || k === 'foeSideIds',
  );
  if (isSideSwitchOnly) {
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
    return true;
  }

  // 2. Scoped self-owned attackerTransform (and matching transformsByRefId entry) updates
  const isAttackerTransformOnly =
    definedKeys.includes('attackerTransform') &&
    definedKeys.every(
      (k) => k === 'attackerTransform' || k === 'transformsByRefId',
    );
  if (isAttackerTransformOnly) {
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
    return true;
  }

  return false;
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

export function sanitizePlayerCombatHitPayload(
  context: PlayerCombatValidationContext,
  payload: CombatHitResolutionPayload,
):
  | { ok: true; payload: CombatHitResolutionPayload }
  | { ok: false; errorMessage: string } {
  if (!isPlainObject(payload as unknown)) {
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

  let sanitizedLiveBattlePatch = payload.liveBattlePatch;
  if (payload.liveBattlePatch !== undefined) {
    const lbRes = sanitizePlayerLiveBattlePatch(payload.liveBattlePatch);
    if (!lbRes.ok) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedLiveBattlePatch = lbRes.liveBattlePatch;
  }

  let sanitizedArenaPatch: Partial<ArenaState> | undefined = payload.arenaPatch;
  if (payload.arenaPatch !== undefined) {
    if (!isPlainObject(payload.arenaPatch as unknown)) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    const nextPatch: Partial<ArenaState> = {};
    for (const key of Object.keys(payload.arenaPatch) as (keyof ArenaState)[]) {
      const value = payload.arenaPatch[key];
      if (value === undefined) continue;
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
      } else {
        (nextPatch as Record<string, unknown>)[key] = value;
      }
    }
    sanitizedArenaPatch = nextPatch;
  }

  let hasOwnedCombatant =
    isPokemonOwnedByPlayerInRoomDoc(
      context.roomDoc,
      context.playerId,
      context.roomDoc?.arena?.attackerId,
    ) ||
    isPokemonOwnedByPlayerInRoomDoc(
      context.roomDoc,
      context.playerId,
      context.roomDoc?.arena?.defenderId,
    );

  let sanitizedAttacker = payload.attackerPokemon;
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

  let sanitizedDefender = payload.defenderPokemon;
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

  let sanitizedExtra = payload.extraUpdatedPokemons;
  if (payload.extraUpdatedPokemons !== undefined) {
    if (!Array.isArray(payload.extraUpdatedPokemons)) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
    if (payload.extraUpdatedPokemons.length > 0) {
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
  }

  if (!hasOwnedCombatant) {
    return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
  }

  const { masterOverride: _strippedMasterOverride, ...rest } = payload;
  void _strippedMasterOverride;

  return {
    ok: true,
    payload: {
      ...rest,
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
      ...(sanitizedLiveBattlePatch !== undefined
        ? { liveBattlePatch: sanitizedLiveBattlePatch }
        : {}),
    },
  };
}

export function sanitizePlayerCombatantSwitchPayload(
  context: PlayerCombatValidationContext,
  payload: CombatantSwitchPayload,
):
  | { ok: true; payload: CombatantSwitchPayload }
  | { ok: false; errorMessage: string } {
  if (!isPlainObject(payload)) {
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

  let sanitizedBattlefieldPatch = payload.battlefieldPatch;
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

  let sanitizedOutgoing = payload.updatedOutgoingPokemon;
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

  let sanitizedIncoming = payload.updatedIncomingPokemon;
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

  let sanitizedLiveBattlePatch = payload.liveBattlePatch;
  if (payload.liveBattlePatch !== undefined) {
    const lbRes = sanitizePlayerLiveBattlePatch(payload.liveBattlePatch);
    if (!lbRes.ok) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedLiveBattlePatch = lbRes.liveBattlePatch;
  }

  return {
    ok: true,
    payload: {
      ...payload,
      ...(sanitizedBattlefieldPatch !== undefined
        ? { battlefieldPatch: sanitizedBattlefieldPatch }
        : {}),
      ...(sanitizedOutgoing !== undefined
        ? { updatedOutgoingPokemon: sanitizedOutgoing }
        : {}),
      ...(sanitizedIncoming !== undefined
        ? { updatedIncomingPokemon: sanitizedIncoming }
        : {}),
      ...(sanitizedLiveBattlePatch !== undefined
        ? { liveBattlePatch: sanitizedLiveBattlePatch }
        : {}),
    },
  };
}

export function sanitizePlayerMultiTargetCombatHitPayload(
  context: PlayerCombatValidationContext,
  payload: MultiTargetCombatHitPayload,
):
  | { ok: true; payload: MultiTargetCombatHitPayload }
  | { ok: false; errorMessage: string } {
  if (!isPlainObject(payload)) {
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

  let sanitizedLiveBattlePatch = payload.liveBattlePatch;
  if (payload.liveBattlePatch !== undefined) {
    const lbRes = sanitizePlayerLiveBattlePatch(payload.liveBattlePatch);
    if (!lbRes.ok) {
      return { ok: false, errorMessage: PLAYER_COMBAT_MASTER_ONLY_ERROR };
    }
    sanitizedLiveBattlePatch = lbRes.liveBattlePatch;
  }

  if (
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

  let sanitizedBattlefieldPatch = payload.battlefieldPatch;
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

  let sanitizedAttacker = payload.updatedAttacker;
  if (payload.updatedAttacker) {
    const res = sanitizePlayerCombatPokemon(
      context,
      payload.updatedAttacker,
      payload.attackerRefId,
    );
    if (!res.ok) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
    sanitizedAttacker = res.pokemon;
  }

  const sanitizedTargets = [];
  for (const target of payload.targetResolutions) {
    if (
      !isPlainObject(target) ||
      typeof target.targetRefId !== 'string' ||
      !isPokemonRefAllowedForPlayerInRoomDoc(context, target.targetRefId)
    ) {
      return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
    }
    if (target.updatedPokemon) {
      const res = sanitizePlayerCombatPokemon(
        context,
        target.updatedPokemon,
        target.targetRefId,
      );
      if (!res.ok) {
        return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
      }
      sanitizedTargets.push({ ...target, updatedPokemon: res.pokemon });
    } else {
      sanitizedTargets.push(target);
    }
  }

  return {
    ok: true,
    payload: {
      ...payload,
      ...(sanitizedAttacker !== undefined
        ? { updatedAttacker: sanitizedAttacker }
        : {}),
      ...(sanitizedBattlefieldPatch !== undefined
        ? { battlefieldPatch: sanitizedBattlefieldPatch }
        : {}),
      ...(sanitizedLiveBattlePatch !== undefined
        ? { liveBattlePatch: sanitizedLiveBattlePatch }
        : {}),
      targetResolutions: sanitizedTargets,
    },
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
  if (!isPlainObject(payload)) {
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

  const sanitizedReplacements = [];
  for (const rep of payload.replacements) {
    if (
      !isPlainObject(rep) ||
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
    let outgoingPokemon = rep.outgoingPokemon;
    if (rep.outgoingPokemon) {
      const res = sanitizePlayerCombatPokemon(
        context,
        rep.outgoingPokemon,
        rep.replacedRefId,
      );
      if (!res.ok) {
        return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
      }
      outgoingPokemon = res.pokemon;
    }
    let updatedReplacementPokemon = rep.updatedReplacementPokemon;
    if (rep.updatedReplacementPokemon) {
      const res = sanitizePlayerCombatPokemon(
        context,
        rep.updatedReplacementPokemon,
        rep.replacementRefId,
      );
      if (!res.ok) {
        return { ok: false, errorMessage: PLAYER_COMBAT_OWNERSHIP_ONLY_ERROR };
      }
      updatedReplacementPokemon = res.pokemon;
    }
    sanitizedReplacements.push({
      ...rep,
      ...(outgoingPokemon !== undefined ? { outgoingPokemon } : {}),
      ...(updatedReplacementPokemon !== undefined
        ? { updatedReplacementPokemon }
        : {}),
    });
  }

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
  }

  return {
    ok: true,
    payload: {
      ...payload,
      replacements: sanitizedReplacements,
    },
  };
}
