import {
  applyPainSplitNeutralDamage,
  buildBattleContext,
  resolveEffectiveMoveTypeWithContext,
} from '../../components/arena/battleContextHelpers';
import {
  checkEmergencyExitTrigger,
  getEffectiveAbilityId,
  hasAbility,
  resolveExtremeWeatherOnSwitchOut,
} from '../../engine/abilities';
import { resolveBallFetchEndOfBattle } from '../../engine/capture';
import {
  applyNonStackingStatChange,
  type DamageRollResult,
  type PostMoveEffectsResult,
} from '../../engine/combat';
import {
  resolvePostHitHeldItemPipeline,
  resolvePreMoveStancePipeline,
  type ReactiveSwitchPipelineInfo,
} from '../../engine/combatItemStancePipeline';
import type { InitiativeRollResult } from '../../engine/dice';
import {
  getHeldItemEffect,
  isAirBalloonActive,
  tryTriggerHeldBerry,
} from '../../engine/heldItems';
import {
  applyBatonPassPayload,
  applyPerishSongToCombatant,
  applyTransformToPokemon,
  clearSwitchResetVolatiles,
  createSubstituteForPokemon,
  doesMoveBypassSubstitute,
  extractBatonPassPayload,
  isItemRemovableByKnockOff,
  tickTailwindRounds,
  type BatonPassPayload,
} from '../../engine/moveFormulas';
import {
  pruneExpiredRedirections,
  resolveBattleSides,
  syncBattlefieldSides,
} from '../../engine/multiBattle';
import { calculateDerivedStats } from '../../engine/ranks';
import { processEndOfRoundStatuses } from '../../engine/statuses';
import {
  applyTerrainActivationToCombatants,
  resolveGrassyTerrainAppliesToSide,
} from '../../engine/terrain';
import { reconcileTransformationsOnSwitch } from '../../engine/transformations';
import {
  canUserRespondToPendingReaction,
  createDefaultTurnTracker,
  replaceCombatantOnSwitch,
} from '../../engine/turnTracker';
export { canUserRespondToPendingReaction };
import {
  BASE_WEATHER_ROUNDS,
  canOverwriteWeather,
  isExtremeWeather,
  resolvePokemonFieldContext,
} from '../../engine/weather';
import {
  MAX_COMBAT_DAMAGE,
  MAX_ICE_FACE_HP,
  MAX_INITIATIVE_VALUE,
  MAX_MOXIE_STACKS,
  MAX_TAILWIND_ROUNDS,
  MIN_INITIATIVE_VALUE,
  clampFiniteInt,
  clampNonNegativeInt,
  clampStatChannelValue,
  clampStatStage,
  isFiniteNumber,
  sanitizeDetailedStatModifiers,
  sanitizeStatModifierChannel,
  sanitizeStatModifiers,
} from './numericGuards';
import type {
  ActiveTransformation,
  ArenaState,
  BattleSide,
  BattlefieldState,
  CombatLogEntry,
  CombatantTurnEntry,
  DefenseRuleMode,
  DetailedStatModifiers,
  EntryHazardId,
  ItemData,
  MoveData,
  PendingEntryAbilityPrompt,
  PokemonInstance,
  PokemonSpecies,
  PokemonTransformSnapshot,
  ScreenId,
  StatModifiers,
  TerrainId,
  TurnTrackerState,
  WeatherId,
} from '../../types';
import {
  applyStatDeltaMapWithAbilities,
  cleanPokemonAfterBattle,
  cleanPokemonOnSwitchOut,
  // Note: clearNegativeModifiers handled by resolvePostHitHeldItemPipeline
  cloneModifierChannels,
  enqueueEntryAbilityPrompts,
  ensureBattlefield,
  type CombatStatChangeOutcome,
} from './combatAbilities';
import {
  clearPendingReactionBatchInArena,
  incrementTurnTrackerActionsForRef,
} from './combatReactions';
import {
  getScopedSyncEntryKey,
  normalizeArenaState,
  normalizeBattlefieldState,
  normalizePendingEntryAbilities,
  normalizePokemonInstance,
  normalizeRoomDocument,
  normalizeStringIdArray,
  normalizeTurnEntry,
  normalizeTurnTracker,
  resolveScopedSyncEntryInRoomDoc,
  scopedSyncEntryFromRefId,
  syncPokemonsAcrossRoomDoc,
  type ScopedPokemonSyncEntry,
} from './normalize';
import {
  DEFAULT_ROOM_PLAYER_MONEY,
  PLAYER_BOUNDS,
  VALID_WEATHER_IDS,
  clampNonNegativeBoundedInt,
  buildRoomCombatants,
  collectActiveArenaCombatants,
  createClearedBattlefield,
  createEmptyLiveBattle,
  generatePatchId,
  makeCombatantRef,
  makeLocalLogEntry,
  parseCombatantRef,
  resolveRoomCombatant,
  sanitizeFiniteInt,
  sanitizePositiveInt,
  stripUndefined,
  type RoomDocument,
  type RoomLiveBattleState,
} from './shared';
import { PLAYER_ALLOWED_COMBAT_LIVE_BATTLE_PATCH_KEYS } from './combatValidation';

interface ExtremeWeatherLeavingCandidate {
  pokemon?: PokemonInstance;
  refId?: string;
}

interface ExtremeWeatherRemainingCandidate {
  pokemon: PokemonInstance;
  refId?: string;
}

function applyExtremeWeatherExitCleanup(params: {
  battlefield: BattlefieldState;
  currentWeather: WeatherId;
  leaving: readonly ExtremeWeatherLeavingCandidate[];
  remainingActive: readonly ExtremeWeatherRemainingCandidate[];
  masterOverride?: boolean;
}): {
  battlefield: BattlefieldState;
  nextWeather: WeatherId;
  weatherChanged: boolean;
  battlefieldChanged: boolean;
  logNotes: string[];
} {
  let battlefield = params.battlefield;
  let nextWeather = params.currentWeather;
  let weatherChanged = false;
  let battlefieldChanged = false;
  const logNotes: string[] = [];

  if (!isExtremeWeather(nextWeather) || params.leaving.length === 0) {
    return {
      battlefield,
      nextWeather,
      weatherChanged,
      battlefieldChanged,
      logNotes,
    };
  }

  const remainingActivePokemons = params.remainingActive.map((entry) => ({
    ...entry.pokemon,
    ...(entry.refId ? { combatantRefId: entry.refId } : {}),
  }));

  for (const candidate of params.leaving) {
    if (!isExtremeWeather(nextWeather)) break;
    if (!candidate.pokemon && !candidate.refId) continue;
    const ewRes = resolveExtremeWeatherOnSwitchOut({
      leavingPokemon: candidate.pokemon,
      leavingCombatantRefId: candidate.refId,
      currentWeather: nextWeather,
      extremeWeatherOwnerId: battlefield.extremeWeatherOwnerId,
      remainingActivePokemons,
      masterOverride: params.masterOverride,
    });
    if (ewRes.shouldClearWeather) {
      nextWeather = ewRes.nextWeather;
      weatherChanged = true;
      battlefieldChanged = true;
      battlefield = {
        ...battlefield,
        weatherRoundsLeft: 0,
        extremeWeatherOwnerId: null,
      };
      if (ewRes.logText) logNotes.push(ewRes.logText);
    } else if (
      ewRes.nextOwnerId !== (battlefield.extremeWeatherOwnerId ?? null)
    ) {
      battlefieldChanged = true;
      battlefield = {
        ...battlefield,
        extremeWeatherOwnerId: ewRes.nextOwnerId,
      };
    }
  }

  return {
    battlefield,
    nextWeather,
    weatherChanged,
    battlefieldChanged,
    logNotes,
  };
}

function buildLiveBattlePatchFirestoreFields(
  patch: Partial<RoomLiveBattleState> | undefined,
  now: number,
): Record<string, unknown> {
  if (!patch) return {};
  const fields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (
      key === 'updatedAt' ||
      value === undefined ||
      !PLAYER_ALLOWED_COMBAT_LIVE_BATTLE_PATCH_KEYS.has(
        key as keyof RoomLiveBattleState,
      )
    ) {
      continue;
    }
    fields[`liveBattle.${key}`] = value;
  }
  if (Object.keys(fields).length === 0) return {};
  fields['liveBattle.updatedAt'] = now;
  return fields;
}

export interface CombatHitResolutionPayload {
  attackerPokemon?: PokemonInstance;
  defenderPokemon?: PokemonInstance;
  extraUpdatedPokemons?: PokemonInstance[];
  arenaPatch?: Partial<ArenaState>;
  clearPendingReaction?: boolean;
  logEntries?: CombatLogEntry[];
  weather?: WeatherId;
  liveBattlePatch?: Partial<RoomLiveBattleState>;
  // alpha-2.3.S Blocco D: estensioni atomiche opzionali (100% retrocompatibili)
  move?: MoveData;
  netDamage?: number;
  defenderHpBeforeHit?: number;
  defenderMaxHp?: number;
  attackerMaxHp?: number;
  attackerSpecies?: PokemonSpecies;
  defenderSpecies?: PokemonSpecies;
  defenseMode?: DefenseRuleMode;
  damageResult?: Partial<
    Pick<
      DamageRollResult,
      | 'damagePoolRolled'
      | 'knockOffDefenderItem'
      | 'setDisguiseBroken'
      | 'setIceFaceBroken'
      | 'nextIceFaceHp'
      | 'setThermalExchangeTriggered'
      | 'popDefenderAirBalloon'
      | 'consumeDefenderWeaknessPolicy'
      | 'defenderStatBoosts'
      | 'defenderStatBoostsStacking'
      | 'triggerDefenderPivot'
    >
  >;
  postMoveEffects?: Partial<PostMoveEffectsResult>;
  nextTerrain?: TerrainId;
  terrainRoundsLeft?: number;
  addAttackerScreen?: ScreenId;
  screenRoundsLeft?: number;
  addDefenderHazard?: EntryHazardId;
  weatherRoundsLeft?: number;
  attackerStatChanges?: Partial<StatModifiers>;
  defenderStatChanges?: Partial<StatModifiers>;
  attackerSide?: 'attacker' | 'defender';
  activePokemon?: readonly (PokemonInstance | null | undefined)[];
  itemsMap?: Record<string, ItemData>;
  masterOverride?: boolean;
  defenderWasInfatuatedBefore?: boolean;
}

/**
 * Shared pure resolver for atomic combat hit resolution (local `useGameStore`
 * and live `roomHelpers.applyCombatHitResolutionInRoomDoc`).
 */
export function resolveCombatHitResolutionState(params: {
  arena: ArenaState;
  weather: WeatherId;
  payload: CombatHitResolutionPayload;
  now?: number;
}): {
  attackerPokemon?: PokemonInstance;
  defenderPokemon?: PokemonInstance;
  nextArena: ArenaState;
  nextWeather: WeatherId;
  statChangeOutcomes: CombatStatChangeOutcome[];
  defenderEmergencyPivotPokemonId?: string;
  reactiveSwitch?: ReactiveSwitchPipelineInfo;
} {
  const now = params.now ?? Date.now();
  const payload = params.payload;
  const attackerSide: 'attacker' | 'defender' =
    payload.attackerSide ?? 'attacker';
  const defenderSide: 'attacker' | 'defender' =
    attackerSide === 'attacker' ? 'defender' : 'attacker';

  let attacker = payload.attackerPokemon
    ? { ...payload.attackerPokemon }
    : undefined;
  let defender = payload.defenderPokemon
    ? { ...payload.defenderPokemon }
    : undefined;
  let nextWeather: WeatherId = params.weather;
  const autoNotes: string[] = [];
  const statChangeOutcomes: CombatStatChangeOutcome[] = [];
  const requestedWeather =
    payload.weather ?? payload.postMoveEffects?.nextWeather ?? undefined;
  const requestedWeatherRounds =
    payload.weatherRoundsLeft ?? payload.postMoveEffects?.weatherRounds;
  let weatherApplied = false;
  const hitActivePokemon =
    payload.activePokemon && payload.activePokemon.length > 0
      ? payload.activePokemon.filter((m): m is PokemonInstance => Boolean(m))
      : [attacker, defender].filter((m): m is PokemonInstance => Boolean(m));
  if (requestedWeather !== undefined && requestedWeather !== params.weather) {
    const weatherOverwrite = canOverwriteWeather(
      params.weather,
      requestedWeather,
      {
        masterOverride: payload.masterOverride,
        activePokemon: hitActivePokemon,
      },
    );
    if (weatherOverwrite.allowed) {
      nextWeather = requestedWeather;
      weatherApplied = true;
    } else if (weatherOverwrite.reasonIt) {
      autoNotes.push(`⚠️ ${weatherOverwrite.reasonIt}`);
    }
  } else if (requestedWeather !== undefined && requestedWeather === params.weather) {
    weatherApplied = true;
  }

  const patch = payload.arenaPatch ?? {};
  const mergedBattlefield =
    patch.battlefield !== undefined
      ? {
          ...ensureBattlefield(params.arena.battlefield),
          ...patch.battlefield,
        }
      : undefined;
  let nextArena = normalizeArenaState({
    ...params.arena,
    ...patch,
    ...(mergedBattlefield !== undefined
      ? { battlefield: mergedBattlefield }
      : {}),
    ...(payload.clearPendingReaction !== false
      ? { pendingReaction: null, pendingReactions: [] }
      : {}),
  });
  if (
    weatherApplied &&
    requestedWeatherRounds !== undefined &&
    Number.isFinite(requestedWeatherRounds)
  ) {
    const bf = ensureBattlefield(nextArena.battlefield);
    nextArena = {
      ...nextArena,
      battlefield: {
        ...bf,
        weatherRoundsLeft: Math.max(0, Math.floor(requestedWeatherRounds)),
      },
    };
  }

  const dmg = payload.damageResult;
  const post = payload.postMoveEffects;
  const netDamage = clampNonNegativeInt(
    payload.netDamage,
    MAX_COMBAT_DAMAGE,
    0,
  );

  // 1. Accendilotta (Stance Change) pre-mossa — Corebook v3.0 [p. 552]:
  // forma bloccata a inizio round, avviso morbido + override Master in caso di mismatch
  if (attacker && payload.move) {
    const stanceRes = resolvePreMoveStancePipeline({
      attacker,
      move: payload.move,
      currentRound: nextArena.round,
      masterOverride: payload.masterOverride,
    });
    attacker = stanceRes.updatedAttacker;
    if (stanceRes.notes.length > 0) {
      autoNotes.push(...stanceRes.notes);
    }
  }

  // 2. Scudi reattivi, terreno/meteo da colpo subito & boost difensivi
  if (defender) {
    if (dmg?.setDisguiseBroken) {
      defender = { ...defender, disguiseBroken: true };
    }
    if (dmg?.nextIceFaceHp !== undefined && isFiniteNumber(dmg.nextIceFaceHp)) {
      defender = {
        ...defender,
        iceFaceHp: clampNonNegativeInt(dmg.nextIceFaceHp, MAX_ICE_FACE_HP, 0),
      };
    }
    if (dmg?.setIceFaceBroken) {
      defender = {
        ...defender,
        iceFaceBroken: true,
        iceFaceHp: 0,
        iceFaceHailRounds: 0,
      };
    }
    if (dmg?.setThermalExchangeTriggered) {
      defender = { ...defender, thermalExchangeTriggered: true };
    }
    const defenderFieldCtx = resolvePokemonFieldContext({
      subject: defender,
      activePokemon: hitActivePokemon,
      weather: nextWeather,
      masterOverride: payload.masterOverride,
    }).fieldContext;
    const defAb = getEffectiveAbilityId(defender, defenderFieldCtx);
    if (dmg && netDamage > 0 && defAb === 'spargisemi') {
      const bf = ensureBattlefield(nextArena.battlefield);
      if (bf.terrain !== 'grassy') {
        nextArena = {
          ...nextArena,
          battlefield: {
            ...bf,
            terrain: 'grassy',
            terrainRoundsLeft: 4,
            grassyTerrainOwnerSide: defenderSide,
          },
        };
        autoNotes.push(`🌿 ${defender.nickname} (Spargisemi): attiva Campo Erboso (4R)!`);
      }
    }
    const isMeleePhysicalMove = Boolean(
      payload.move &&
        payload.move.category === 'Physical' &&
        !payload.move.isRanged,
    );
    if (dmg && netDamage > 0 && isMeleePhysicalMove && defAb === 'sputasabbia') {
      if (nextWeather !== 'sandstorm') {
        const sandOverwrite = canOverwriteWeather(nextWeather, 'sandstorm', {
          masterOverride: payload.masterOverride,
          activePokemon: hitActivePokemon,
        });
        if (!sandOverwrite.allowed) {
          autoNotes.push(
            `⚠️ ${defender.nickname} (Sputasabbia): ${sandOverwrite.reasonIt}`,
          );
        } else {
          nextWeather = 'sandstorm';
          const bf = ensureBattlefield(nextArena.battlefield);
          nextArena = {
            ...nextArena,
            battlefield: { ...bf, weatherRoundsLeft: BASE_WEATHER_ROUNDS },
          };
          autoNotes.push(
            `🏜️ ${defender.nickname} (Sputasabbia): attiva Tempesta di Sabbia (${BASE_WEATHER_ROUNDS}R)!`,
          );
        }
      }
    }
    if (dmg?.defenderStatBoosts) {
      const isStackingDefenderBoost =
        Boolean(dmg.defenderStatBoostsStacking) ||
        Boolean(
          defender &&
            hasAbility(defender, 'giustizia') &&
            payload.move &&
            resolveEffectiveMoveTypeWithContext(
              payload.move,
              buildBattleContext({
                weather: nextWeather,
                terrain: ensureBattlefield(nextArena.battlefield).terrain,
              }),
            ) === 'Dark' &&
            (dmg.defenderStatBoosts.strength ?? 0) > 0,
        );
      nextArena = applyStatDeltaMapWithAbilities({
        arena: nextArena,
        targetSide: defenderSide,
        targetPokemon: defender,
        sourcePokemon: attacker,
        changes: dmg.defenderStatBoosts,
        isSelfInflicted: true,
        logs: autoNotes,
        stacking: isStackingDefenderBoost,
        onTargetPokemonUpdated: (u) => {
          defender = u;
        },
      });
    }
  }

  // Gelofaccia (Corebook v3.0 [p. 566]) restores only at end of round after
  // staying one full round under Hail/Snow (handled in processEndOfRoundStatuses).

  // 3. Tracciamento ultimo danno del Round (Contrattacco / Specchiovelo / Metalscoppio / Vendetta / Valanga)
  const damagePoolRolled =
    typeof dmg?.damagePoolRolled === 'number' &&
    Number.isFinite(dmg.damagePoolRolled) &&
    dmg.damagePoolRolled > 0
      ? Math.floor(dmg.damagePoolRolled)
      : undefined;
  if (
    defender &&
    (netDamage > 0 || (damagePoolRolled ?? 0) > 0) &&
    payload.move &&
    (payload.move.category === 'Physical' || payload.move.category === 'Special')
  ) {
    defender = {
      ...defender,
      lastDamageTakenThisRound: {
        amount: netDamage,
        category: payload.move.category.toLowerCase() as 'physical' | 'special',
        ...(attacker?.instanceId ? { attackerId: attacker.instanceId } : {}),
        ...(damagePoolRolled !== undefined ? { damagePoolRolled } : {}),
      },
    };
  }

  // 4. Privazione & Strumenti Tenuti Reattivi sul difensore
  if (defender) {
    if (
      dmg?.knockOffDefenderItem &&
      defender.heldItem &&
      !defender.itemKnockedOff &&
      !defender.itemConsumedInBattle &&
      isItemRemovableByKnockOff(defender.heldItem, payload.itemsMap)
    ) {
      defender = { ...defender, itemKnockedOff: true };
      autoNotes.push(
        `🥊 Privazione: ${defender.heldItem} di ${defender.nickname} è reso inattivo fino a fine lotta!`,
      );
    }
    if (
      dmg?.popDefenderAirBalloon &&
      !defender.itemKnockedOff &&
      !defender.itemConsumedInBattle &&
      isAirBalloonActive(defender, payload.itemsMap)
    ) {
      const nextDef: PokemonInstance = {
        ...defender,
        itemConsumedInBattle: true,
      };
      delete nextDef.heldItem;
      defender = nextDef;
      autoNotes.push(`🎈 Palloncino di ${defender.nickname} scoppia!`);
    }
    if (
      dmg?.consumeDefenderWeaknessPolicy &&
      defender.heldItem &&
      !defender.itemKnockedOff &&
      !defender.itemConsumedInBattle &&
      getHeldItemEffect(defender.heldItem, payload.itemsMap)?.weaknessPolicy ===
        true
    ) {
      nextArena = applyStatDeltaMapWithAbilities({
        arena: nextArena,
        targetSide: defenderSide,
        targetPokemon: defender,
        changes: { strength: 1, special: 1 },
        isSelfInflicted: true,
        logs: autoNotes,
      });
      const nextDef: PokemonInstance = {
        ...defender,
        itemConsumedInBattle: true,
      };
      delete nextDef.heldItem;
      defender = nextDef;
      autoNotes.push(
        `🛡️ Vulneropolizza di ${defender.nickname}: +1 Forza, +1 Speciale (strumento consumato)!`,
      );
    }
  }

  // Valutazione preventiva Sostituto PRIMA di applicare debuff/effetti secondari al difensore
  const bypassSub = payload.move
    ? doesMoveBypassSubstitute(payload.move, attacker)
    : false;
  const defenderProtectedBySub = Boolean(
    defender && (defender.substituteHp ?? 0) > 0 && !bypassSub,
  );
  const hasNegativeStatChanges = (changes?: Partial<StatModifiers>): boolean =>
    Boolean(
      changes &&
        Object.values(changes).some((v) => typeof v === 'number' && v < 0),
    );
  let subBlockLogged = false;

  // 5. Pipeline Modificatori Statistici (Inversione / Immunità / Blindospecchio)
  if (payload.attackerStatChanges) {
    nextArena = applyStatDeltaMapWithAbilities({
      arena: nextArena,
      targetSide: attackerSide,
      targetPokemon: attacker,
      sourcePokemon: defender,
      changes: payload.attackerStatChanges,
      isSelfInflicted: true,
      logs: autoNotes,
      allowMasterOverride: payload.masterOverride,
      outcomes: statChangeOutcomes,
      onTargetPokemonUpdated: (u) => {
        attacker = u;
      },
    });
  }
  if (post?.attackerStatChanges) {
    nextArena = applyStatDeltaMapWithAbilities({
      arena: nextArena,
      targetSide: attackerSide,
      targetPokemon: attacker,
      sourcePokemon: defender,
      changes: post.attackerStatChanges,
      isSelfInflicted: true,
      logs: autoNotes,
      allowMasterOverride: payload.masterOverride,
      outcomes: statChangeOutcomes,
      onTargetPokemonUpdated: (u) => {
        attacker = u;
      },
    });
  }
  if (payload.defenderStatChanges) {
    if (
      defenderProtectedBySub &&
      (Boolean(post?.blockedBySubstitute) ||
        hasNegativeStatChanges(payload.defenderStatChanges))
    ) {
      if (defender && !subBlockLogged) {
        autoNotes.push(
          `🪆 Il Sostituto di ${defender.nickname} blocca gli effetti diretti della mossa!`,
        );
        subBlockLogged = true;
      }
    } else {
      nextArena = applyStatDeltaMapWithAbilities({
        arena: nextArena,
        targetSide: defenderSide,
        targetPokemon: defender,
        sourcePokemon: attacker,
        changes: payload.defenderStatChanges,
        isSelfInflicted: false,
        logs: autoNotes,
        allowMasterOverride: payload.masterOverride,
        outcomes: statChangeOutcomes,
        onTargetPokemonUpdated: (u) => {
          defender = u;
        },
      });
    }
  }
  if (post?.defenderStatBoosts) {
    if (
      defenderProtectedBySub &&
      (Boolean(post.blockedBySubstitute) ||
        hasNegativeStatChanges(post.defenderStatBoosts))
    ) {
      if (defender && !subBlockLogged) {
        autoNotes.push(
          `🪆 Il Sostituto di ${defender.nickname} blocca gli effetti diretti della mossa!`,
        );
        subBlockLogged = true;
      }
    } else {
      nextArena = applyStatDeltaMapWithAbilities({
        arena: nextArena,
        targetSide: defenderSide,
        targetPokemon: defender,
        sourcePokemon: attacker,
        changes: post.defenderStatBoosts,
        isSelfInflicted: false,
        logs: autoNotes,
        allowMasterOverride: payload.masterOverride,
        outcomes: statChangeOutcomes,
        onTargetPokemonUpdated: (u) => {
          defender = u;
        },
      });
    }
  }

  // 6. Pulizia & Effetti di Campo Post-Mossa
  const effectiveNextTerrain = payload.nextTerrain ?? post?.nextTerrain ?? null;
  const effectiveTerrainRounds =
    payload.terrainRoundsLeft ?? post?.terrainRounds;
  const effectiveAddAttackerScreen =
    payload.addAttackerScreen ?? post?.addAttackerScreen ?? null;
  const effectiveScreenRounds = payload.screenRoundsLeft ?? post?.screenRounds;
  const effectiveAddDefenderHazard =
    payload.addDefenderHazard ?? post?.addDefenderHazard ?? null;

  if (
    post ||
    effectiveNextTerrain ||
    effectiveAddAttackerScreen ||
    effectiveAddDefenderHazard
  ) {
    let bf = ensureBattlefield(nextArena.battlefield);
    let bfDirty = false;
    if (post?.clearAttackerHazards) {
      const hzKey =
        attackerSide === 'attacker' ? 'attackerHazards' : 'defenderHazards';
      bf = { ...bf, [hzKey]: [] };
      bfDirty = true;
    }
    if (post?.clearAllHazards) {
      bf = { ...bf, attackerHazards: [], defenderHazards: [] };
      bfDirty = true;
    }
    if (post?.clearTerrain) {
      const clearedBf: BattlefieldState = { ...bf, terrain: 'none', terrainRoundsLeft: 0 };
      delete clearedBf.grassyTerrainOwnerSide;
      bf = clearedBf;
      bfDirty = true;
    }
    if (effectiveNextTerrain) {
      const nextBf: BattlefieldState = {
        ...bf,
        terrain: effectiveNextTerrain,
        ...(effectiveTerrainRounds !== undefined &&
        Number.isFinite(effectiveTerrainRounds)
          ? { terrainRoundsLeft: Math.max(0, Math.floor(effectiveTerrainRounds)) }
          : {}),
      };
      if (effectiveNextTerrain === 'grassy') {
        nextBf.grassyTerrainOwnerSide = attackerSide;
      } else {
        delete nextBf.grassyTerrainOwnerSide;
      }
      bf = nextBf;
      bfDirty = true;

      const terrainTargets = [
        ...(attacker
          ? [
              {
                refId: attacker.instanceId,
                pokemon: attacker,
                species: payload.attackerSpecies,
                activeTransform:
                  attackerSide === 'attacker'
                    ? bf.attackerTransform
                    : bf.defenderTransform,
                fieldContext: resolvePokemonFieldContext({
                  subject: attacker,
                  activePokemon: hitActivePokemon,
                  weather: nextWeather,
                  masterOverride: payload.masterOverride,
                }).fieldContext,
              },
            ]
          : []),
        ...(defender && defender.instanceId !== attacker?.instanceId
          ? [
              {
                refId: defender.instanceId,
                pokemon: defender,
                species: payload.defenderSpecies,
                activeTransform:
                  defenderSide === 'attacker'
                    ? bf.attackerTransform
                    : bf.defenderTransform,
                fieldContext: resolvePokemonFieldContext({
                  subject: defender,
                  activePokemon: hitActivePokemon,
                  weather: nextWeather,
                  masterOverride: payload.masterOverride,
                }).fieldContext,
              },
            ]
          : []),
      ];
      const terrainAct = applyTerrainActivationToCombatants(
        effectiveNextTerrain,
        terrainTargets,
        { itemsMap: payload.itemsMap },
      );
      if (attacker && terrainAct.updatedByRefId[attacker.instanceId]) {
        attacker = terrainAct.updatedByRefId[attacker.instanceId];
      }
      if (defender && terrainAct.updatedByRefId[defender.instanceId]) {
        defender = terrainAct.updatedByRefId[defender.instanceId];
      }
      if (terrainAct.summariesIt.length > 0) {
        autoNotes.push(...terrainAct.summariesIt);
      }
    }
    if (post?.clearAllScreens) {
      bf = {
        ...bf,
        attackerScreens: [],
        defenderScreens: [],
        screenRoundsLeft: { attacker: {}, defender: {} },
      };
      bfDirty = true;
    } else if (post?.clearDefenderScreens) {
      const defScKey =
        defenderSide === 'attacker' ? 'attackerScreens' : 'defenderScreens';
      const prevTimers = bf.screenRoundsLeft ?? { attacker: {}, defender: {} };
      bf = {
        ...bf,
        [defScKey]: [],
        screenRoundsLeft: {
          attacker: { ...(prevTimers.attacker ?? {}) },
          defender: { ...(prevTimers.defender ?? {}) },
          [defenderSide]: {},
        },
      };
      bfDirty = true;
    }
    if (effectiveAddAttackerScreen) {
      const scKey =
        attackerSide === 'attacker' ? 'attackerScreens' : 'defenderScreens';
      const existingScreens = bf[scKey] ?? [];
      const nextSideScreens = existingScreens.includes(effectiveAddAttackerScreen)
        ? existingScreens
        : [...existingScreens, effectiveAddAttackerScreen];
      const prevTimers = bf.screenRoundsLeft ?? { attacker: {}, defender: {} };
      const sideTimerKey = attackerSide;
      const otherSideTimerKey = defenderSide;
      bf = {
        ...bf,
        [scKey]: nextSideScreens,
        ...(effectiveScreenRounds !== undefined &&
        Number.isFinite(effectiveScreenRounds)
          ? {
              screenRoundsLeft: {
                [sideTimerKey]: {
                  ...(prevTimers[sideTimerKey] ?? {}),
                  [effectiveAddAttackerScreen]: Math.max(
                    0,
                    Math.floor(effectiveScreenRounds),
                  ),
                },
                [otherSideTimerKey]: {
                  ...(prevTimers[otherSideTimerKey] ?? {}),
                },
              } as BattlefieldState['screenRoundsLeft'],
            }
          : {}),
      };
      bfDirty = true;
    }
    if (effectiveAddDefenderHazard) {
      const hzKey =
        defenderSide === 'attacker' ? 'attackerHazards' : 'defenderHazards';
      const existingHazards = bf[hzKey] ?? [];
      if (!existingHazards.includes(effectiveAddDefenderHazard)) {
        bf = {
          ...bf,
          [hzKey]: [...existingHazards, effectiveAddDefenderHazard],
        };
        bfDirty = true;
      }
    }
    const tailwindRounds = isFiniteNumber(post?.setAttackerTailwindRounds)
      ? clampNonNegativeInt(
          post.setAttackerTailwindRounds,
          MAX_TAILWIND_ROUNDS,
          0,
        )
      : 0;
    if (tailwindRounds > 0) {
      const twKey =
        attackerSide === 'attacker'
          ? 'attackerTailwindRounds'
          : 'defenderTailwindRounds';
      bf = { ...bf, [twKey]: tailwindRounds };
      bfDirty = true;
      if (attacker && getEffectiveAbilityId(attacker) === 'vento-propizio') {
        nextArena = applyStatDeltaMapWithAbilities({
          arena: nextArena,
          targetSide: attackerSide,
          targetPokemon: attacker,
          changes: { strength: 1 },
          isSelfInflicted: true,
          logs: autoNotes,
          outcomes: statChangeOutcomes,
        });
        autoNotes.push(`💨 ${attacker.nickname} (Vento Propizio): +1 Forza!`);
      }
    }
    if (bfDirty) {
      nextArena = { ...nextArena, battlefield: bf };
    }

    if (post) {
    if (post.clearAllSubstitutes) {
      if (attacker && (attacker.substituteHp ?? 0) > 0) {
        const nextAtk: PokemonInstance = { ...attacker };
        delete nextAtk.substituteHp;
        attacker = nextAtk;
      }
      if (defender && (defender.substituteHp ?? 0) > 0) {
        const nextDef: PokemonInstance = { ...defender };
        delete nextDef.substituteHp;
        defender = nextDef;
      }
    }

    if (post.resetAllStatModifiers) {
      nextArena = {
        ...nextArena,
        attackerModifiers: {},
        attackerModifierChannels: {},
        defenderModifiers: {},
        defenderModifierChannels: {},
      };
    } else if (post.resetDefenderStatModifiers && !defenderProtectedBySub) {
      const modKey =
        defenderSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
      const chanKey =
        defenderSide === 'attacker'
          ? 'attackerModifierChannels'
          : 'defenderModifierChannels';
      nextArena = { ...nextArena, [modKey]: {}, [chanKey]: {} };
    }

    if (attacker) {
      if (post.clearAttackerTrapped) {
        attacker = { ...attacker, trappedRounds: 0 };
      }
      if (post.clearAttackerLeechSeed) {
        attacker = { ...attacker, isSeeded: false };
      }
      if (post.attackerSelfHpCost && post.attackerSelfHpCost > 0) {
        attacker = {
          ...attacker,
          currentHp: Math.max(0, attacker.currentHp - post.attackerSelfHpCost),
        };
      }
    }
    if (defender) {
      const blockedBySub =
        defenderProtectedBySub &&
        Boolean(
          post.blockedBySubstitute ||
            post.applyLeechSeedToDefender ||
            post.applyCurseToDefender,
        );
      if (blockedBySub) {
        if (!subBlockLogged) {
          autoNotes.push(
            `🪆 Il Sostituto di ${defender.nickname} blocca gli effetti diretti della mossa!`,
          );
          subBlockLogged = true;
        }
      } else {
        if (post.applyLeechSeedToDefender) {
          defender = { ...defender, isSeeded: true };
        }
        if (post.applyCurseToDefender) {
          defender = { ...defender, isCursed: true };
        }
        if (post.markDefenderHitByCatastrofe) {
          defender = { ...defender, hitByCatastrofeThisBattle: true };
        }
        if ((post.defenderNeutralDamage ?? 0) > 0) {
          const painSplitRes = applyPainSplitNeutralDamage(
            defender,
            post.defenderNeutralDamage,
          );
          if (painSplitRes.appliedDamage > 0) {
            defender = painSplitRes.updatedDefender;
            if (painSplitRes.noteIt) {
              autoNotes.push(painSplitRes.noteIt);
            }
          }
        }
      }
    }

    // v3.0.0 Blocco 3.0-A: Sostituto, Ultimocanto, Trasformazione
    if (post.createsSubstitute && attacker) {
      const subRes = createSubstituteForPokemon(attacker, payload.attackerMaxHp);
      attacker = subRes.updatedPokemon;
      autoNotes.push(`🪆 ${subRes.noteIt}`);
    }
    if (post.triggersPerishSong) {
      if (attacker && attacker.currentHp > 0) {
        const psA = applyPerishSongToCombatant(attacker, attacker);
        attacker = psA.updatedPokemon;
        autoNotes.push(psA.noteIt);
      }
      if (defender && defender.currentHp > 0) {
        const psD = applyPerishSongToCombatant(defender, attacker);
        defender = psD.updatedPokemon;
        autoNotes.push(psD.noteIt);
      }
    }
    if (post.triggersTransform && attacker && defender) {
      const atkModKeyT =
        attackerSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
      const defModKeyT =
        defenderSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
      const atkChanKeyT =
        attackerSide === 'attacker'
          ? 'attackerModifierChannels'
          : 'defenderModifierChannels';
      const defChanKeyT =
        defenderSide === 'attacker'
          ? 'attackerModifierChannels'
          : 'defenderModifierChannels';
      const copiedDefChannels = cloneModifierChannels(nextArena[defChanKeyT]);
      if (payload.defenderSpecies) {
        const trRes = applyTransformToPokemon({
          actor: attacker,
          target: defender,
          targetSpecies: payload.defenderSpecies,
          targetModifiers: nextArena[defModKeyT],
        });
        if (trRes.ok) {
          attacker = trRes.updatedActor;
          nextArena = {
            ...nextArena,
            ...(trRes.copiedModifiers
              ? { [atkModKeyT]: { ...trRes.copiedModifiers } }
              : {}),
            [atkChanKeyT]: copiedDefChannels,
          };
        }
        autoNotes.push(`🧬 ${trRes.noteIt}`);
      } else if (
        !attacker.transformedState &&
        !defender.transformedState &&
        (defender.substituteHp ?? 0) <= 0
      ) {
        const copiedAbilityId = getEffectiveAbilityId(defender) || undefined;
        const fallbackSnapshot: PokemonTransformSnapshot = {
          copiedSpeciesId: defender.speciesId,
          copiedName: defender.nickname || defender.speciesId,
          copiedTypes: defender.teraType ? [defender.teraType] : [],
          ...(copiedAbilityId ? { copiedAbilityId } : {}),
          originalSpeciesId: attacker.speciesId,
          originalAbilityId: attacker.abilityId,
          originalMoves: [...attacker.knownMoveIds],
          originalAttributes: { ...attacker.attributes },
        };
        attacker = {
          ...attacker,
          speciesId: defender.speciesId,
          knownMoveIds: [...defender.knownMoveIds],
          attributes: {
            ...defender.attributes,
            vitality: attacker.attributes.vitality,
          },
          ...(copiedAbilityId ? { volatileAbilityId: copiedAbilityId } : {}),
          transformedState: fallbackSnapshot,
        };
        nextArena = {
          ...nextArena,
          [atkModKeyT]: { ...(nextArena[defModKeyT] ?? {}) },
          [atkChanKeyT]: copiedDefChannels,
        };
        autoNotes.push(
          `🧬 ${attacker.nickname} si trasforma in ${fallbackSnapshot.copiedName}!`,
        );
      }
    }
    }
  }

  // 7. Uscita d'Emergenza (Fuggifuggi / Passoindietro) PRIMA delle bacche curative
  let defenderEmergencyPivotPokemonId: string | undefined;
  if (defender && defender.currentHp > 0) {
    const resolvedDefenderMaxHp =
      payload.defenderMaxHp ??
      (payload.defenderSpecies
        ? calculateDerivedStats(
            defender,
            payload.defenderSpecies,
            payload.defenseMode ?? 'videogame',
          ).maxHp
        : undefined);
    const halfThreshold =
      resolvedDefenderMaxHp !== undefined
        ? Math.floor(resolvedDefenderMaxHp / 2)
        : undefined;
    const wasAlreadyAtOrBelowHalf =
      payload.defenderHpBeforeHit !== undefined &&
      halfThreshold !== undefined &&
      payload.defenderHpBeforeHit <= halfThreshold;
    const explicitPivot =
      Boolean(dmg?.triggerDefenderPivot) && !wasAlreadyAtOrBelowHalf;
    const evaluated =
      payload.defenderHpBeforeHit !== undefined &&
      resolvedDefenderMaxHp !== undefined
        ? checkEmergencyExitTrigger(
            defender,
            payload.defenderHpBeforeHit,
            defender.currentHp,
            resolvedDefenderMaxHp,
          )
        : { triggerDefenderPivot: false, logText: undefined };
    if (explicitPivot || evaluated.triggerDefenderPivot) {
      defender = { ...defender, emergencyExitTriggered: true };
      defenderEmergencyPivotPokemonId = defender.instanceId;
      if (evaluated.logText) autoNotes.push(evaluated.logText);
    }
  }

  // Trigger condiviso Strumenti Tenuti post-colpo (Destincomune, Spray Gola, Cartelrosso/Pulsantefuga, Erbachiara, Mentalerba) + Bacche
  const atkModKey =
    attackerSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
  const defModKey =
    defenderSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
  const atkChanKey =
    attackerSide === 'attacker'
      ? 'attackerModifierChannels'
      : 'defenderModifierChannels';
  const defChanKey =
    defenderSide === 'attacker'
      ? 'attackerModifierChannels'
      : 'defenderModifierChannels';

  const attackerFieldCtxForItems = attacker
    ? resolvePokemonFieldContext({
        subject: attacker,
        activePokemon: hitActivePokemon,
        weather: nextWeather,
        itemsMap: payload.itemsMap,
        masterOverride: payload.masterOverride,
      }).fieldContext
    : undefined;

  const heldItemPipelineRes = resolvePostHitHeldItemPipeline({
    attacker,
    defender,
    attackerSpecies: payload.attackerSpecies,
    move: payload.move,
    damageTaken: netDamage,
    currentRound: nextArena.round,
    defenderWasInfatuatedBefore: payload.defenderWasInfatuatedBefore,
    attackerModifiers: nextArena[atkModKey] ?? {},
    attackerChannels: nextArena[atkChanKey] ?? {},
    defenderModifiers: nextArena[defModKey] ?? {},
    defenderChannels: nextArena[defChanKey] ?? {},
    weather: nextWeather,
    terrain: nextArena.battlefield?.terrain,
    attackerTransform:
      attackerSide === 'attacker'
        ? nextArena.battlefield?.attackerTransform
        : nextArena.battlefield?.defenderTransform,
    attackerFieldContext: attackerFieldCtxForItems,
    itemsMap: payload.itemsMap,
    masterOverride: payload.masterOverride,
  });
  if (heldItemPipelineRes.updatedAttacker) {
    attacker = heldItemPipelineRes.updatedAttacker;
  }
  if (heldItemPipelineRes.updatedDefender) {
    defender = heldItemPipelineRes.updatedDefender;
  }
  if (heldItemPipelineRes.attackerModifiersChanged) {
    nextArena = {
      ...nextArena,
      [atkModKey]: heldItemPipelineRes.attackerModifiers,
      [atkChanKey]: heldItemPipelineRes.attackerChannels,
    };
  }
  if (heldItemPipelineRes.defenderModifiersChanged) {
    nextArena = {
      ...nextArena,
      [defModKey]: heldItemPipelineRes.defenderModifiers,
      [defChanKey]: heldItemPipelineRes.defenderChannels,
    };
  }
  if (heldItemPipelineRes.notes.length > 0) {
    autoNotes.push(...heldItemPipelineRes.notes);
  }
  const reactiveSwitch = heldItemPipelineRes.reactiveSwitch ?? undefined;

  if (attacker && payload.attackerSpecies) {
    const br = tryTriggerHeldBerry(
      attacker,
      payload.attackerSpecies,
      payload.defenseMode ?? 'videogame',
      payload.itemsMap,
      {
        opposingPokemon: defender ? [defender] : [],
        envChallenge: nextArena.battlefield?.envChallenge,
        masterOverride: payload.masterOverride,
      },
    );
    if (br.triggered) {
      attacker = br.updatedPokemon;
      if (br.logText) autoNotes.push(br.logText);
    } else if (br.logText) {
      autoNotes.push(br.logText);
    }
  }

  if (defender && payload.defenderSpecies) {
    const br = tryTriggerHeldBerry(
      defender,
      payload.defenderSpecies,
      payload.defenseMode ?? 'videogame',
      payload.itemsMap,
      {
        opposingPokemon: attacker ? [attacker] : [],
        envChallenge: nextArena.battlefield?.envChallenge,
        masterOverride: payload.masterOverride,
      },
    );
    if (br.triggered) {
      defender = br.updatedPokemon;
      if (br.logText) autoNotes.push(br.logText);
    } else if (br.logText) {
      autoNotes.push(br.logText);
    }
  }

  // Corebook v3.0 [p. 564, 572, 593]: Extreme Weather ends when its setter faints
  if (isExtremeWeather(nextWeather)) {
    const attackerRefId =
      attackerSide === 'attacker'
        ? (nextArena.attackerId ?? undefined)
        : (nextArena.defenderId ?? undefined);
    const defenderRefId =
      defenderSide === 'attacker'
        ? (nextArena.attackerId ?? undefined)
        : (nextArena.defenderId ?? undefined);
    const faintedCandidates: ExtremeWeatherLeavingCandidate[] = [];
    if (attacker && attacker.currentHp <= 0) {
      faintedCandidates.push({ pokemon: attacker, refId: attackerRefId });
    }
    if (defender && defender.currentHp <= 0) {
      faintedCandidates.push({ pokemon: defender, refId: defenderRefId });
    }
    const remainingLiving: ExtremeWeatherRemainingCandidate[] = [];
    const seenRemaining = new Set<string>();
    const addRemaining = (mon?: PokemonInstance, refId?: string) => {
      if (!mon || mon.currentHp <= 0 || seenRemaining.has(mon.instanceId)) return;
      seenRemaining.add(mon.instanceId);
      remainingLiving.push({ pokemon: mon, refId });
    };
    addRemaining(attacker, attackerRefId);
    addRemaining(defender, defenderRefId);
    for (const mon of hitActivePokemon) {
      if (
        mon.instanceId !== attacker?.instanceId &&
        mon.instanceId !== defender?.instanceId
      ) {
        addRemaining(mon);
      }
    }
    const ewExit = applyExtremeWeatherExitCleanup({
      battlefield: ensureBattlefield(nextArena.battlefield),
      currentWeather: nextWeather,
      leaving: faintedCandidates,
      remainingActive: remainingLiving,
      masterOverride: payload.masterOverride,
    });
    if (ewExit.weatherChanged) {
      nextWeather = ewExit.nextWeather;
    }
    if (ewExit.battlefieldChanged) {
      nextArena = { ...nextArena, battlefield: ewExit.battlefield };
    }
    if (ewExit.logNotes.length > 0) {
      autoNotes.push(...ewExit.logNotes);
    }
  }

  const autoLogEntries: CombatLogEntry[] = autoNotes.map((msg) =>
    makeLocalLogEntry(nextArena.round, 'status', msg, now),
  );
  const incomingLogs = [
    ...(payload.logEntries ?? []),
    ...autoLogEntries,
  ];
  const nextCombatLog =
    incomingLogs.length > 0
      ? [...incomingLogs, ...(nextArena.combatLog ?? [])].slice(0, 40)
      : nextArena.combatLog;

  nextArena = {
    ...nextArena,
    combatLog: nextCombatLog,
  };

  if (
    defender &&
    defender.currentHp <= 0 &&
    attacker?.batonPassBoostLockRecipientId === defender.instanceId
  ) {
    const unlockedAttacker: PokemonInstance = { ...attacker };
    delete unlockedAttacker.batonPassBoostLockRecipientId;
    attacker = unlockedAttacker;
  }
  if (
    attacker &&
    attacker.currentHp <= 0 &&
    defender?.batonPassBoostLockRecipientId === attacker.instanceId
  ) {
    const unlockedDefender: PokemonInstance = { ...defender };
    delete unlockedDefender.batonPassBoostLockRecipientId;
    defender = unlockedDefender;
  }

  return {
    attackerPokemon: attacker,
    defenderPokemon: defender,
    nextArena,
    nextWeather,
    statChangeOutcomes,
    ...(defenderEmergencyPivotPokemonId
      ? { defenderEmergencyPivotPokemonId }
      : {}),
    ...(reactiveSwitch ? { reactiveSwitch } : {}),
  };
}

function collectActiveArenaRefIds(arena: ArenaState): string[] {
  const sides = resolveBattleSides(arena);
  const refs = new Set<string>(sides.allActiveIds);
  if (arena.attackerId) refs.add(arena.attackerId);
  if (arena.defenderId) refs.add(arena.defenderId);
  for (const entry of arena.turnTracker?.entries ?? []) {
    if (entry.refId) refs.add(entry.refId);
  }
  return Array.from(refs);
}

function collectBatonPassUnlockedPokemonsInRoomDoc(
  roomDoc: RoomDocument,
  updatedEntries: ScopedPokemonSyncEntry[],
): ScopedPokemonSyncEntry[] {
  const faintedByScope = new Map<string, Set<string>>();
  for (const entry of updatedEntries) {
    if (entry.pokemon.currentHp > 0) continue;
    const scopeKey =
      entry.ownerKind === 'player' ? `player:${entry.playerId}` : 'wild_or_npc';
    let set = faintedByScope.get(scopeKey);
    if (!set) {
      set = new Set<string>();
      faintedByScope.set(scopeKey, set);
    }
    set.add(entry.pokemon.instanceId);
  }
  if (faintedByScope.size === 0) return updatedEntries;

  const byScopedKey = new Map<string, ScopedPokemonSyncEntry>();
  for (const entry of updatedEntries) {
    const scopeKey =
      entry.ownerKind === 'player' ? `player:${entry.playerId}` : 'wild_or_npc';
    const faintedInScope = faintedByScope.get(scopeKey);
    const p = entry.pokemon;
    if (
      p.batonPassBoostLockRecipientId &&
      faintedInScope?.has(p.batonPassBoostLockRecipientId)
    ) {
      const unlocked: PokemonInstance = { ...p };
      delete unlocked.batonPassBoostLockRecipientId;
      const nextEntry: ScopedPokemonSyncEntry =
        entry.ownerKind === 'player'
          ? { ownerKind: 'player', playerId: entry.playerId, pokemon: unlocked }
          : { ownerKind: 'wild_or_npc', pokemon: unlocked };
      byScopedKey.set(getScopedSyncEntryKey(nextEntry), nextEntry);
    } else {
      byScopedKey.set(getScopedSyncEntryKey(entry), entry);
    }
  }

  const scanScopedRoster = (
    list: PokemonInstance[] | undefined,
    scope:
      | { ownerKind: 'player'; playerId: string }
      | { ownerKind: 'wild_or_npc' },
  ) => {
    const scopeKey =
      scope.ownerKind === 'player' ? `player:${scope.playerId}` : 'wild_or_npc';
    const faintedInScope = faintedByScope.get(scopeKey);
    if (!faintedInScope || faintedInScope.size === 0) return;
    for (const p of list ?? []) {
      const entryKey =
        scope.ownerKind === 'player'
          ? `player:${scope.playerId}:${p.instanceId}`
          : `wild_or_npc:${p.instanceId}`;
      if (
        !byScopedKey.has(entryKey) &&
        p.batonPassBoostLockRecipientId &&
        faintedInScope.has(p.batonPassBoostLockRecipientId)
      ) {
        const unlocked: PokemonInstance = { ...p };
        delete unlocked.batonPassBoostLockRecipientId;
        const nextEntry: ScopedPokemonSyncEntry =
          scope.ownerKind === 'player'
            ? {
                ownerKind: 'player',
                playerId: scope.playerId,
                pokemon: unlocked,
              }
            : { ownerKind: 'wild_or_npc', pokemon: unlocked };
        byScopedKey.set(entryKey, nextEntry);
      }
    }
  };

  for (const [pid, entry] of Object.entries(roomDoc.players ?? {})) {
    scanScopedRoster(entry.team, { ownerKind: 'player', playerId: pid });
  }
  scanScopedRoster(roomDoc.wildRoster, { ownerKind: 'wild_or_npc' });
  for (const npc of roomDoc.npcRoster ?? []) {
    scanScopedRoster(npc.team, { ownerKind: 'wild_or_npc' });
  }

  return Array.from(byScopedKey.values());
}

export function applyCombatHitResolutionInRoomDoc(
  roomDoc: RoomDocument,
  payload: CombatHitResolutionPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  nextArena: ArenaState;
  nextWeather: WeatherId;
  statChangeOutcomes: CombatStatChangeOutcome[];
  defenderEmergencyPivotPokemonId?: string;
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const resolved = resolveCombatHitResolutionState({
    arena: normalizedDoc.arena,
    weather: normalizedDoc.weather,
    payload,
    now,
  });

  const attackerSide = payload.attackerSide ?? 'attacker';
  const attackerRefId =
    attackerSide === 'attacker'
      ? normalizedDoc.arena.attackerId
      : normalizedDoc.arena.defenderId;
  const defenderRefId =
    attackerSide === 'attacker'
      ? normalizedDoc.arena.defenderId
      : normalizedDoc.arena.attackerId;
  const activeRefs = collectActiveArenaRefIds(normalizedDoc.arena);

  const baseUpdatedEntries: ScopedPokemonSyncEntry[] = [];
  const usedKeys = new Set<string>();
  const pushScoped = (entry: ScopedPokemonSyncEntry | null) => {
    if (!entry) return;
    usedKeys.add(getScopedSyncEntryKey(entry));
    baseUpdatedEntries.push(entry);
  };
  if (resolved.attackerPokemon) {
    pushScoped(
      scopedSyncEntryFromRefId(attackerRefId, resolved.attackerPokemon) ??
        resolveScopedSyncEntryInRoomDoc(
          normalizedDoc,
          resolved.attackerPokemon,
          activeRefs,
          usedKeys,
        ),
    );
  }
  if (resolved.defenderPokemon) {
    pushScoped(
      scopedSyncEntryFromRefId(defenderRefId, resolved.defenderPokemon) ??
        resolveScopedSyncEntryInRoomDoc(
          normalizedDoc,
          resolved.defenderPokemon,
          activeRefs,
          usedKeys,
        ),
    );
  }
  for (const extra of payload.extraUpdatedPokemons ?? []) {
    pushScoped(
      resolveScopedSyncEntryInRoomDoc(normalizedDoc, extra, activeRefs, usedKeys),
    );
  }
  const updatedEntries = collectBatonPassUnlockedPokemonsInRoomDoc(
    normalizedDoc,
    baseUpdatedEntries,
  );
  const syncRes = syncPokemonsAcrossRoomDoc(
    normalizedDoc,
    updatedEntries,
    patchId,
    now,
  );

  const liveBattleFields = buildLiveBattlePatchFirestoreFields(
    payload.liveBattlePatch,
    now,
  );
  if (payload.postMoveEffects?.clearDefenderShield) {
    liveBattleFields['liveBattle.shieldActive'] = false;
    liveBattleFields['liveBattle.updatedAt'] = now;
  }

  const firestoreFields: Record<string, unknown> = stripUndefined({
    ...syncRes.firestoreFields,
    ...liveBattleFields,
    arena: resolved.nextArena,
    ...(payload.weather !== undefined ||
    payload.postMoveEffects?.nextWeather !== undefined ||
    resolved.nextWeather !== normalizedDoc.weather
      ? { weather: resolved.nextWeather }
      : {}),
    updatedAt: now,
  });

  return {
    nextArena: resolved.nextArena,
    nextWeather: resolved.nextWeather,
    statChangeOutcomes: resolved.statChangeOutcomes,
    ...(resolved.defenderEmergencyPivotPokemonId
      ? { defenderEmergencyPivotPokemonId: resolved.defenderEmergencyPivotPokemonId }
      : {}),
    firestoreFields,
  };
}

function reconcileModifierMapsOnSwitch(params: {
  modifiersByRefId?: Record<string, StatModifiers>;
  modifierChannelsByRefId?: Record<string, DetailedStatModifiers>;
  outgoingRefId: string | null;
  nextRefId: string | null;
  isActuallyChanging: boolean;
  nextMods: StatModifiers;
  nextChannels: DetailedStatModifiers;
}): {
  modifiersByRefId: Record<string, StatModifiers>;
  modifierChannelsByRefId: Record<string, DetailedStatModifiers>;
} {
  const nextModifiersByRefId: Record<string, StatModifiers> = {
    ...(params.modifiersByRefId ?? {}),
  };
  const nextModifierChannelsByRefId: Record<string, DetailedStatModifiers> = {
    ...(params.modifierChannelsByRefId ?? {}),
  };

  if (params.isActuallyChanging && params.outgoingRefId) {
    delete nextModifiersByRefId[params.outgoingRefId];
    delete nextModifierChannelsByRefId[params.outgoingRefId];
  }

  if (params.nextRefId) {
    if (Object.keys(params.nextMods).length > 0) {
      nextModifiersByRefId[params.nextRefId] = params.nextMods;
    } else {
      delete nextModifiersByRefId[params.nextRefId];
    }
    if (Object.keys(params.nextChannels).length > 0) {
      nextModifierChannelsByRefId[params.nextRefId] = params.nextChannels;
    } else {
      delete nextModifierChannelsByRefId[params.nextRefId];
    }
  }

  return {
    modifiersByRefId: nextModifiersByRefId,
    modifierChannelsByRefId: nextModifierChannelsByRefId,
  };
}

function reconcileBattlefieldTransformsOnSwitch(
  battlefield: BattlefieldState,
  transformKey: 'attackerTransform' | 'defenderTransform',
  outgoingRefId: string,
  nextRefId: string | null,
  explicitIncomingTransform?: ActiveTransformation | null,
): void {
  const reconciled = reconcileTransformationsOnSwitch({
    transformsByRefId: battlefield.transformsByRefId,
    outgoingRefId,
    outgoingTransform: battlefield[transformKey] ?? null,
    incomingRefId: nextRefId,
    explicitIncomingTransform,
  });

  if (reconciled.transformsByRefId) {
    battlefield.transformsByRefId = reconciled.transformsByRefId;
  } else {
    delete battlefield.transformsByRefId;
  }

  if (reconciled.incomingTransform) {
    battlefield[transformKey] = reconciled.incomingTransform;
  } else {
    delete battlefield[transformKey];
  }
}

export interface CombatantSwitchPayload {
  side: 'attacker' | 'defender';
  nextRefId: string | null;
  outgoingRefId?: string | null;
  isPivot?: boolean;
  passesStatBoosts?: boolean;
  savedActionNumber?: number;
  savedModifiers?: StatModifiers;
  savedModifierChannels?: DetailedStatModifiers;
  savedInit?: InitiativeRollResult | null;
  updatedOutgoingPokemon?: PokemonInstance;
  updatedIncomingPokemon?: PokemonInstance;
  battlefieldPatch?: Partial<BattlefieldState>;
  nextTurnTracker?: TurnTrackerState;
  nextActionNumber?: number;
  incomingDexModifierDelta?: number;
  clearPendingReaction?: boolean;
  logEntries?: CombatLogEntry[];
  liveBattlePatch?: Partial<RoomLiveBattleState>;
}

export function applyCombatantSwitchInRoomDoc(
  roomDoc: RoomDocument,
  payload: CombatantSwitchPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  nextArena: ArenaState;
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const arena = normalizeArenaState(normalizedDoc.arena);
  const idKey = payload.side === 'attacker' ? 'attackerId' : 'defenderId';
  const modKey =
    payload.side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
  const chanKey =
    payload.side === 'attacker'
      ? 'attackerModifierChannels'
      : 'defenderModifierChannels';
  const actionKey =
    payload.side === 'attacker'
      ? 'attackerActionNumber'
      : 'defenderActionNumber';

  const outgoingRefId = payload.outgoingRefId ?? arena[idKey];
  const isActuallyChanging = Boolean(
    outgoingRefId && payload.nextRefId !== outgoingRefId,
  );

  // 1. Outgoing volatile reset + incoming hazard/berry Pokémon updates
  const toSyncByScopedKey = new Map<string, ScopedPokemonSyncEntry>();
  const setScopedSync = (entry: ScopedPokemonSyncEntry | null) => {
    if (!entry) return;
    toSyncByScopedKey.set(getScopedSyncEntryKey(entry), entry);
  };
  if (payload.updatedOutgoingPokemon) {
    const normalizedOut = normalizePokemonInstance(payload.updatedOutgoingPokemon);
    setScopedSync(
      scopedSyncEntryFromRefId(outgoingRefId, normalizedOut) ??
        resolveScopedSyncEntryInRoomDoc(normalizedDoc, normalizedOut, [outgoingRefId]),
    );
  } else if (isActuallyChanging && outgoingRefId) {
    const combatants = buildRoomCombatants(normalizedDoc, '');
    const outgoing = resolveRoomCombatant(combatants, outgoingRefId);
    if (outgoing) {
      const p = outgoing.pokemon;
      const needsReset =
        p.choiceLockedMoveId ||
        p.flinched ||
        (p.trappedRounds ?? 0) > 0 ||
        p.chargingMove ||
        p.outOfRange ||
        typeof p.dynamaxExtraHp === 'number' ||
        p.transformedState ||
        (p.substituteHp ?? 0) > 0 ||
        (p.perishSongRounds ?? 0) > 0;
      if (needsReset) {
        const cleanedBase = clearSwitchResetVolatiles(p);
        const cleaned: PokemonInstance = {
          ...cleanedBase,
          choiceLockedMoveId: null,
          flinched: false,
          trappedRounds: 0,
          chargingMove: null,
          outOfRange: null,
        };
        delete cleaned.dynamaxExtraHp;
        const normalizedCleaned = normalizePokemonInstance(cleaned);
        setScopedSync(
          scopedSyncEntryFromRefId(outgoing.refId, normalizedCleaned) ??
            scopedSyncEntryFromRefId(outgoingRefId, normalizedCleaned) ??
            resolveScopedSyncEntryInRoomDoc(normalizedDoc, normalizedCleaned, [
              outgoingRefId,
            ]),
        );
      }
    }
  }
  if (payload.updatedIncomingPokemon) {
    const normalizedIn = normalizePokemonInstance(payload.updatedIncomingPokemon);
    setScopedSync(
      scopedSyncEntryFromRefId(payload.nextRefId, normalizedIn) ??
        resolveScopedSyncEntryInRoomDoc(normalizedDoc, normalizedIn, [
          payload.nextRefId,
        ]),
    );
  }

  const updatedEntries = Array.from(toSyncByScopedKey.values());
  const syncRes =
    updatedEntries.length > 0
      ? syncPokemonsAcrossRoomDoc(normalizedDoc, updatedEntries, patchId, now)
      : {
          wildRoster: normalizedDoc.wildRoster,
          firestoreFields: {} as Record<string, unknown>,
        };

  // 2. Battlefield allySideIds / foeSideIds sync + outgoing transform cleanup (preserving persisted timers)
  const transformKey =
    payload.side === 'attacker' ? 'attackerTransform' : 'defenderTransform';
  let nextBattlefield = ensureBattlefield(arena.battlefield);
  if (payload.battlefieldPatch) {
    nextBattlefield = {
      ...nextBattlefield,
      ...payload.battlefieldPatch,
    };
  }
  if (
    isActuallyChanging &&
    outgoingRefId &&
    payload.nextRefId &&
    !payload.battlefieldPatch?.allySideIds &&
    !payload.battlefieldPatch?.foeSideIds
  ) {
    const prevAlly = nextBattlefield.allySideIds ?? [];
    const prevFoe = nextBattlefield.foeSideIds ?? [];
    const mappedAlly = prevAlly.map((id) =>
      id === outgoingRefId ? payload.nextRefId! : id,
    );
    const mappedFoe = prevFoe.map((id) =>
      id === outgoingRefId ? payload.nextRefId! : id,
    );
    const changed =
      mappedAlly.some((id, idx) => id !== prevAlly[idx]) ||
      mappedFoe.some((id, idx) => id !== prevFoe[idx]);
    if (changed) {
      nextBattlefield = {
        ...nextBattlefield,
        allySideIds: mappedAlly,
        foeSideIds: mappedFoe,
      };
    }
  }
  if (isActuallyChanging && outgoingRefId) {
    reconcileBattlefieldTransformsOnSwitch(
      nextBattlefield,
      transformKey,
      outgoingRefId,
      payload.nextRefId,
      payload.battlefieldPatch?.[transformKey] ?? null,
    );
  }

  // 3. Modifiers: reset -> pivot savedModifiers -> Sticky Web dexterity drop
  const nextMods: StatModifiers = {};
  const nextChannels: DetailedStatModifiers = {};
  if (payload.isPivot && payload.passesStatBoosts && payload.savedModifiers) {
    for (const [statKey, rawVal] of Object.entries(payload.savedModifiers) as Array<
      [keyof StatModifiers, number | undefined]
    >) {
      if (isFiniteNumber(rawVal) && rawVal !== 0) {
        const clamped = clampStatStage(rawVal, 0);
        if (clamped === 0) continue;
        nextMods[statKey] = clamped;
        const sanitizedExplicit = sanitizeStatModifierChannel(
          payload.savedModifierChannels?.[statKey],
        );
        if (sanitizedExplicit) {
          nextChannels[statKey] = sanitizedExplicit;
        } else {
          nextChannels[statKey] = {
            buff: clampStatChannelValue(Math.max(0, clamped), 0),
            debuff: clampStatChannelValue(Math.max(0, -clamped), 0),
          };
        }
      }
    }
  }
  if (
    isFiniteNumber(payload.incomingDexModifierDelta) &&
    payload.incomingDexModifierDelta < 0
  ) {
    const dexDelta = clampStatStage(payload.incomingDexModifierDelta, 0);
    if (dexDelta < 0) {
      const dexRes = applyNonStackingStatChange(
        nextChannels,
        'dexterity',
        dexDelta,
        nextMods.dexterity ?? 0,
      );
      nextMods.dexterity = dexRes.netValue;
      if (dexRes.next.dexterity) {
        nextChannels.dexterity = dexRes.next.dexterity;
      }
    }
  }

  // 4. Action number (turnTracker vs pivot savedActionNumber)
  let nextActionNumber = 1;
  if (payload.nextActionNumber !== undefined) {
    nextActionNumber = sanitizePositiveInt(payload.nextActionNumber, 1);
  }
  if (
    payload.isPivot &&
    payload.savedActionNumber !== undefined &&
    payload.savedActionNumber > 1
  ) {
    nextActionNumber = sanitizePositiveInt(payload.savedActionNumber, 1);
  }

  // 5. Turn tracker, extreme weather switch-out cleanup & combat log
  const nextTurnTracker = payload.nextTurnTracker
    ? normalizeTurnTracker(payload.nextTurnTracker)
    : arena.turnTracker;
  const switchExtraLogs: CombatLogEntry[] = [];
  let switchWeatherUpdate: WeatherId | undefined;
  if (
    isActuallyChanging &&
    outgoingRefId &&
    isExtremeWeather(normalizedDoc.weather)
  ) {
    const allCombatants = buildRoomCombatants(normalizedDoc, '');
    const outgoingEntry =
      payload.updatedOutgoingPokemon ??
      resolveRoomCombatant(allCombatants, outgoingRefId)?.pokemon;
    const remainingActive = collectActiveArenaCombatants(
      {
        attackerId:
          payload.side === 'attacker' ? payload.nextRefId : arena.attackerId,
        defenderId:
          payload.side === 'defender' ? payload.nextRefId : arena.defenderId,
        battlefield: nextBattlefield,
      },
      allCombatants,
      {
        updatedPokemons: payload.updatedIncomingPokemon
          ? [payload.updatedIncomingPokemon]
          : undefined,
        excludeRefIds: new Set([outgoingRefId]),
        livingOnly: true,
      },
    );
    const ewExit = applyExtremeWeatherExitCleanup({
      battlefield: nextBattlefield,
      currentWeather: normalizedDoc.weather,
      leaving: [{ pokemon: outgoingEntry, refId: outgoingRefId }],
      remainingActive,
    });
    if (ewExit.weatherChanged) {
      switchWeatherUpdate = ewExit.nextWeather;
    }
    if (ewExit.battlefieldChanged) {
      nextBattlefield = ewExit.battlefield;
    }
    for (const note of ewExit.logNotes) {
      switchExtraLogs.push(makeLocalLogEntry(arena.round, 'status', note, now));
    }
  }
  const incomingLogs = [...switchExtraLogs, ...(payload.logEntries ?? [])];
  const nextCombatLog =
    incomingLogs.length > 0
      ? [...incomingLogs, ...(arena.combatLog ?? [])].slice(0, 40)
      : arena.combatLog;

  const {
    modifiersByRefId: nextModifiersByRefId,
    modifierChannelsByRefId: nextModifierChannelsByRefId,
  } = reconcileModifierMapsOnSwitch({
    modifiersByRefId: arena.modifiersByRefId,
    modifierChannelsByRefId: arena.modifierChannelsByRefId,
    outgoingRefId,
    nextRefId: payload.nextRefId,
    isActuallyChanging,
    nextMods,
    nextChannels,
  });

  const nextArena = normalizeArenaState({
    ...arena,
    ...(payload.nextRefId !== null ? { battleStatus: 'active' as const } : {}),
    [idKey]: payload.nextRefId,
    [modKey]: nextMods,
    [chanKey]: nextChannels,
    modifiersByRefId: nextModifiersByRefId,
    modifierChannelsByRefId: nextModifierChannelsByRefId,
    [actionKey]: nextActionNumber,
    battlefield: nextBattlefield,
    ...(nextTurnTracker ? { turnTracker: nextTurnTracker } : {}),
    ...(isActuallyChanging && payload.clearPendingReaction !== false
      ? { pendingReaction: null, pendingReactions: [] }
      : {}),
    combatLog: nextCombatLog,
  });

  // 6. liveBattle roll reset + pivot initiative preservation
  const liveBattleFields: Record<string, unknown> = {
    ...(payload.side === 'attacker' ? { 'liveBattle.selectedMoveId': '' } : {}),
    'liveBattle.accuracyResult': null,
    'liveBattle.reactionResult': null,
    'liveBattle.damageResult': null,
    'liveBattle.damageApplied': false,
    'liveBattle.effectsApplied': false,
    'liveBattle.hitResolved': false,
    ...(payload.side === 'defender' ? { 'liveBattle.captureResult': null } : {}),
    ...(payload.isPivot && payload.savedInit
      ? payload.side === 'attacker'
        ? { 'liveBattle.attackerInit': payload.savedInit }
        : { 'liveBattle.defenderInit': payload.savedInit }
      : {}),
    ...(payload.liveBattlePatch?.lastActorName
      ? { 'liveBattle.lastActorName': payload.liveBattlePatch.lastActorName }
      : {}),
    'liveBattle.updatedAt': now,
  };

  const firestoreFields: Record<string, unknown> = stripUndefined({
    ...syncRes.firestoreFields,
    ...liveBattleFields,
    arena: nextArena,
    ...(switchWeatherUpdate !== undefined
      ? { weather: switchWeatherUpdate }
      : {}),
    updatedAt: now,
  });

  return {
    nextArena,
    firestoreFields,
  };
}

export interface DeployNpcReplacementPayload {
  npcTrainerId: string;
  nextPokemonId: string;
  slot: 'attacker' | 'defender';
  replacedCombatantRefId?: string;
  updatedNextPokemon?: PokemonInstance;
  newTurnEntry?: CombatantTurnEntry;
  arenaPatch?: Partial<ArenaState>;
  entryAbilityPrompt?: PendingEntryAbilityPrompt | null;
  logEntries?: CombatLogEntry[];
}

export function deployNpcReplacementInRoomDoc(
  roomDoc: RoomDocument,
  payload: DeployNpcReplacementPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  nextArena?: ArenaState;
  nextPokemon?: PokemonInstance;
  firestoreFields?: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const npcRoster = normalizedDoc.npcRoster ?? [];
  const npcTrainer = npcRoster.find((n) => n.id === payload.npcTrainerId);
  if (!npcTrainer) {
    return { ok: false, reason: 'Allenatore PNG non trovato.' };
  }
  const member = npcTrainer.team.find(
    (p) => p.instanceId === payload.nextPokemonId,
  );
  if (!member) {
    return {
      ok: false,
      reason: 'Pokémon non trovato nella squadra dell’Allenatore PNG.',
    };
  }

  const nextPokemon = normalizePokemonInstance(
    payload.updatedNextPokemon ?? cleanPokemonOnSwitchOut(member),
  );
  const toSync: ScopedPokemonSyncEntry[] = [
    { ownerKind: 'wild_or_npc', pokemon: nextPokemon },
  ];
  const nextScopeKey = `wild_or_npc:${nextPokemon.instanceId}`;
  if (payload.replacedCombatantRefId) {
    const combatants = buildRoomCombatants(normalizedDoc, '');
    const outgoing = resolveRoomCombatant(
      combatants,
      payload.replacedCombatantRefId,
    );
    if (outgoing) {
      const cleanedOut = cleanPokemonOnSwitchOut(outgoing.pokemon);
      const outgoingEntry =
        scopedSyncEntryFromRefId(outgoing.refId, cleanedOut) ??
        scopedSyncEntryFromRefId(payload.replacedCombatantRefId, cleanedOut);
      if (outgoingEntry && getScopedSyncEntryKey(outgoingEntry) !== nextScopeKey) {
        toSync.push(outgoingEntry);
      }
    }
  }
  const syncRes = syncPokemonsAcrossRoomDoc(
    normalizedDoc,
    toSync,
    patchId,
    now,
  );

  const slotRef = makeCombatantRef('wild', nextPokemon.instanceId);
  const prevSides = resolveBattleSides(normalizedDoc.arena);
  let allySideIds = [...prevSides.allySideIds];
  let foeSideIds = [...prevSides.foeSideIds];
  const outgoingRef =
    payload.replacedCombatantRefId ??
    (payload.slot === 'attacker'
      ? normalizedDoc.arena.attackerId
      : normalizedDoc.arena.defenderId);
  if (payload.slot === 'attacker') {
    if (outgoingRef) {
      const idx = allySideIds.indexOf(outgoingRef);
      if (idx !== -1) {
        allySideIds[idx] = slotRef;
      } else {
        allySideIds = allySideIds.filter((id) => id !== outgoingRef);
        if (!allySideIds.includes(slotRef)) allySideIds.unshift(slotRef);
      }
    } else if (!allySideIds.includes(slotRef)) {
      allySideIds.unshift(slotRef);
    }
    foeSideIds = outgoingRef
      ? foeSideIds.filter((id) => id !== outgoingRef)
      : foeSideIds;
  } else {
    if (outgoingRef) {
      const idx = foeSideIds.indexOf(outgoingRef);
      if (idx !== -1) {
        foeSideIds[idx] = slotRef;
      } else {
        foeSideIds = foeSideIds.filter((id) => id !== outgoingRef);
        if (!foeSideIds.includes(slotRef)) foeSideIds.unshift(slotRef);
      }
    } else if (!foeSideIds.includes(slotRef)) {
      foeSideIds.unshift(slotRef);
    }
    allySideIds = outgoingRef
      ? allySideIds.filter((id) => id !== outgoingRef)
      : allySideIds;
  }
  const syncedBattlefield = normalizeBattlefieldState(
    syncBattlefieldSides(
      ensureBattlefield(
        payload.arenaPatch?.battlefield ?? normalizedDoc.arena.battlefield,
      ),
      allySideIds,
      foeSideIds,
      prevSides.format,
    ),
  );

  const baseArena: ArenaState = {
    ...normalizedDoc.arena,
    ...(payload.arenaPatch ?? {}),
    battleStatus: 'active',
    ...(syncedBattlefield ? { battlefield: syncedBattlefield } : {}),
    activeNpcTrainerId: payload.npcTrainerId,
    ...(payload.slot === 'attacker'
      ? {
          attackerId: slotRef,
          attackerModifiers: {},
          attackerModifierChannels: {},
          attackerActionNumber: 1,
        }
      : {
          defenderId: slotRef,
          defenderModifiers: {},
          defenderModifierChannels: {},
          defenderActionNumber: 1,
        }),
  };

  let nextTracker = normalizeTurnTracker(baseArena.turnTracker, baseArena.round);
  if (nextTracker.active || payload.newTurnEntry) {
    const entries = [...nextTracker.entries];
    const replaceIdx = payload.replacedCombatantRefId
      ? entries.findIndex((e) => e.refId === payload.replacedCombatantRefId)
      : -1;

    if (payload.newTurnEntry) {
      const normalizedNew = normalizeTurnEntry(payload.newTurnEntry);
      if (normalizedNew) {
        if (replaceIdx >= 0) {
          entries[replaceIdx] = normalizedNew;
          if (nextTracker.activeTurnRefId === payload.replacedCombatantRefId) {
            nextTracker = { ...nextTracker, activeTurnRefId: normalizedNew.refId };
          }
        } else {
          const existingIdx = entries.findIndex(
            (e) => e.refId === normalizedNew.refId,
          );
          if (existingIdx >= 0) {
            entries[existingIdx] = normalizedNew;
          } else {
            entries.push(normalizedNew);
          }
        }
        nextTracker = { ...nextTracker, entries };
      }
    } else if (replaceIdx >= 0) {
      const existingEntry = entries[replaceIdx];
      if (existingEntry) {
        entries[replaceIdx] = {
          ...existingEntry,
          refId: slotRef,
          displayName: nextPokemon.nickname,
          entityKind: 'pokemon',
        };
        nextTracker = {
          ...nextTracker,
          entries,
          activeTurnRefId:
            nextTracker.activeTurnRefId === payload.replacedCombatantRefId
              ? slotRef
              : nextTracker.activeTurnRefId,
        };
      }
    }
  }

  const nextQueue = payload.entryAbilityPrompt
    ? enqueueEntryAbilityPrompts(
        baseArena.pendingEntryAbilities,
        payload.entryAbilityPrompt,
      )
    : normalizePendingEntryAbilities(baseArena.pendingEntryAbilities);

  const defaultLog = makeLocalLogEntry(
    baseArena.round,
    'info',
    `🔄 ${npcTrainer.name} manda in campo ${nextPokemon.nickname}!`,
    now,
  );
  const incomingLogs =
    payload.logEntries && payload.logEntries.length > 0
      ? payload.logEntries
      : [defaultLog];

  const nextArena = normalizeArenaState({
    ...baseArena,
    turnTracker: nextTracker,
    pendingEntryAbilities: nextQueue,
    combatLog: [...incomingLogs, ...(baseArena.combatLog ?? [])].slice(0, 40),
  });

  // Garantisce che il Pokémon PNG schierato in Arena sia sempre presente in wildRoster
  // (così buildRoomCombatants, danni, stati e azioni del Master lo trovano sempre).
  const currentWild = syncRes.wildRoster;
  const alreadyInWild = currentWild.some(
    (w) => w.instanceId === nextPokemon.instanceId,
  );
  const nextWildRoster = alreadyInWild
    ? currentWild
    : [...currentWild, nextPokemon];

  return {
    ok: true,
    nextPokemon,
    nextArena,
    firestoreFields: stripUndefined({
      ...syncRes.firestoreFields,
      wildRoster: nextWildRoster,
      updatedAt: now,
      arena: nextArena,
    }),
  };
}

export interface CompleteBattleWithRewardsPayload {
  grantRewards: boolean;
  moneyDelta?: number;
  trainingPointsDelta?: number;
  grantVictory?: boolean;
  targetPlayerIds?: string[];
  participantPokemonIds?: string[];
  cleanArena: boolean;
  logMessage?: string;
}

export function completeBattleWithRewardsInRoomDoc(
  roomDoc: RoomDocument,
  payload: CompleteBattleWithRewardsPayload,
  patchIdFactory: () => string = generatePatchId,
  now: number = Date.now(),
): {
  nextArena: ArenaState;
  nextWeather: WeatherId;
  affectedPlayerIds: string[];
  updatedPokemonCount: number;
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const firestoreFields: Record<string, unknown> = { updatedAt: now };
  const targetPlayerIds = Array.isArray(payload.targetPlayerIds)
    ? Array.from(new Set(payload.targetPlayerIds))
    : Object.keys(normalizedDoc.players ?? {});
  const targetSet = new Set(targetPlayerIds);
  const hasExplicitParticipants = Array.isArray(payload.participantPokemonIds);
  const participantSet = new Set(
    (payload.participantPokemonIds ?? []).filter(Boolean),
  );
  const moneyDelta = sanitizeFiniteInt(payload.moneyDelta);
  const tpDelta = sanitizeFiniteInt(payload.trainingPointsDelta);

  const affectedPlayerIds: string[] = [];
  let updatedPokemonCount = 0;
  const ballFetchNotes: string[] = [];

  for (const [pid, entry] of Object.entries(normalizedDoc.players ?? {})) {
    const isTarget = targetSet.has(pid);
    let playerDirty = false;
    let inventoryDirty = false;
    let nextMoney = clampNonNegativeBoundedInt(
      entry.money ?? DEFAULT_ROOM_PLAYER_MONEY,
      PLAYER_BOUNDS.money,
    );
    let nextTeam = Array.isArray(entry.team) ? entry.team : [];
    const nextInventory: Record<string, number> = {
      ...(entry.inventory ?? {}),
    };

    if (payload.grantRewards && isTarget && moneyDelta !== 0) {
      nextMoney = clampNonNegativeBoundedInt(
        nextMoney + moneyDelta,
        PLAYER_BOUNDS.money,
      );
      playerDirty = true;
    }

    nextTeam = nextTeam.map((pkmn) => {
      let updated = pkmn;
      let changed = false;

      if (
        payload.grantRewards &&
        isTarget &&
        tpDelta !== 0 &&
        (!hasExplicitParticipants || participantSet.has(pkmn.instanceId))
      ) {
        updated = {
          ...updated,
          trainingPoints: Math.max(
            0,
            sanitizeFiniteInt(updated.trainingPoints ?? 0) + tpDelta,
          ),
        };
        changed = true;
        updatedPokemonCount += 1;
      }

      if (payload.cleanArena) {
        updated = cleanPokemonAfterBattle(updated);
        changed = true;
      }

      if (changed) playerDirty = true;
      return updated;
    });

    if (isTarget) {
      const ballFetchRes = resolveBallFetchEndOfBattle({
        team: nextTeam.map((pokemon) => ({ pokemon })),
      });
      if (ballFetchRes.triggered) {
        for (const find of ballFetchRes.finds) {
          if (
            find.ballId in nextInventory ||
            Object.keys(nextInventory).length < PLAYER_BOUNDS.inventory
          ) {
            nextInventory[find.ballId] = (nextInventory[find.ballId] ?? 0) + 1;
          }
        }
        inventoryDirty = true;
        playerDirty = true;
        for (const note of ballFetchRes.notesIt) {
          ballFetchNotes.push(`[${entry.trainerName}] ${note}`);
        }
      }
    }

    if (playerDirty) {
      affectedPlayerIds.push(pid);
      firestoreFields[`players.${pid}.team`] = nextTeam;
      if (payload.grantRewards && isTarget && moneyDelta !== 0) {
        firestoreFields[`players.${pid}.money`] = nextMoney;
      }
      if (inventoryDirty) {
        firestoreFields[`players.${pid}.inventory`] = nextInventory;
      }
      firestoreFields[`players.${pid}.updatedAt`] = now;
      firestoreFields[`players.${pid}.lastPatchId`] = patchIdFactory();
    }
  }

  let nextArena = normalizedDoc.arena;
  let nextWeather: WeatherId = normalizedDoc.weather;

  if (payload.cleanArena) {
    const cleanedWild = (normalizedDoc.wildRoster ?? []).map(
      cleanPokemonAfterBattle,
    );
    firestoreFields.wildRoster = cleanedWild;

    if (normalizedDoc.npcRoster !== undefined) {
      const cleanedNpc = normalizedDoc.npcRoster.map((npc) => ({
        ...npc,
        team: (npc.team ?? []).map(cleanPokemonAfterBattle),
      }));
      firestoreFields.npcRoster = cleanedNpc;
    }

    nextWeather = 'none';
    firestoreFields.weather = 'none';

    nextArena = {
      ...nextArena,
      battleStatus: 'idle',
      attackerId: null,
      defenderId: null,
      round: 1,
      attackerActionNumber: 1,
      defenderActionNumber: 1,
      attackerModifiers: {},
      defenderModifiers: {},
      attackerModifierChannels: {},
      defenderModifierChannels: {},
      modifiersByRefId: {},
      modifierChannelsByRefId: {},
      battlefield: createClearedBattlefield(),
      turnTracker: createDefaultTurnTracker(1),
      pendingReaction: null,
      pendingReactions: [],
      pendingEntryAbilities: [],
      activeNpcTrainerId: null,
    };
    firestoreFields.liveBattle = createEmptyLiveBattle(now);
  }

  const rewardParts: string[] = [];
  if (payload.grantRewards) {
    if (moneyDelta !== 0) rewardParts.push(`₽${moneyDelta > 0 ? `+${moneyDelta}` : moneyDelta}`);
    if (tpDelta !== 0) rewardParts.push(`${tpDelta > 0 ? `+${tpDelta}` : tpDelta} PA`);
    if (payload.grantVictory) {
      rewardParts.push('Vittoria registrata nel diario/log di lotta (+1 Vittoria)');
    }
  }
  const summaryText =
    payload.logMessage?.trim() ||
    `🏁 Fine lotta${rewardParts.length > 0 ? ` — Ricompense: ${rewardParts.join(', ')}` : ''}${payload.cleanArena ? ' (Arena ripulita)' : ''}.`;
  const logEntry = makeLocalLogEntry(nextArena.round, 'round', summaryText, now);
  const ballFetchLogEntries = ballFetchNotes.map((note) =>
    makeLocalLogEntry(nextArena.round, 'info', `🎾 ${note}`, now),
  );
  nextArena = {
    ...nextArena,
    combatLog: [
      ...ballFetchLogEntries,
      logEntry,
      ...(nextArena.combatLog ?? []),
    ].slice(0, 40),
  };

  firestoreFields.arena = nextArena;

  return {
    nextArena,
    nextWeather,
    affectedPlayerIds,
    updatedPokemonCount,
    firestoreFields: stripUndefined(firestoreFields),
  };
}

// ---------------------------------------------------------------------------
// alpha-2.3.S Blocco D: End-of-Round Tick, Vitamine & Evoluzioni Atomiche
// ---------------------------------------------------------------------------

export interface EndOfRoundTickResult {
  nextArena: ArenaState;
  updatedAttacker?: PokemonInstance;
  updatedDefender?: PokemonInstance;
  events: string[];
}

/**
 * Pure End-of-Round helper shared by stores and ArenaTab (Blocco 2.3-E):
 * - decrements Tailwind counters (`tickTailwindRounds`)
 * - clears `lastDamageTakenThisRound` on active combatants
 * - runs `processEndOfRoundStatuses` (Idratazione, Velencura, Corpogelo,
 *   Acceleratore, Parassiseme + opponent heal, Avanzi, Fangopece, meteo/campo)
 */
export function applyEndOfRoundTickInArena(params: {
  arena: ArenaState;
  weather: WeatherId;
  attacker?: PokemonInstance;
  defender?: PokemonInstance;
  attackerSpecies?: PokemonSpecies;
  defenderSpecies?: PokemonSpecies;
  attackerMaxHp?: number;
  defenderMaxHp?: number;
  defenseMode?: DefenseRuleMode;
  attackerTransform?: ActiveTransformation;
  defenderTransform?: ActiveTransformation;
  itemsMap?: Record<string, ItemData>;
  activePokemon?: readonly (PokemonInstance | null | undefined)[];
  attackerOpponents?: readonly (PokemonInstance | null | undefined)[];
  defenderOpponents?: readonly (PokemonInstance | null | undefined)[];
  advanceRound?: boolean;
  masterOverride?: boolean;
  rng?: () => number;
  now?: number;
}): EndOfRoundTickResult {
  const now = params.now ?? Date.now();
  const defenseMode = params.defenseMode ?? 'videogame';
  let nextArena = normalizeArenaState(params.arena);
  const closingRound = nextArena.round;
  const events: string[] = [];

  const resolveLeechSeedMaxHp = (
    beneficiary: PokemonInstance,
    explicitMaxHp?: number,
    species?: PokemonSpecies,
    activeTransform?: ActiveTransformation,
  ): number => {
    if (
      typeof explicitMaxHp === 'number' &&
      Number.isFinite(explicitMaxHp) &&
      explicitMaxHp > 0
    ) {
      return Math.floor(explicitMaxHp);
    }
    if (species) {
      const derivedMax = calculateDerivedStats(
        beneficiary,
        species,
        defenseMode,
      ).maxHp;
      const isLegacyDynamaxPool =
        typeof beneficiary.dynamaxExtraHp !== 'number' &&
        beneficiary.currentHp > derivedMax &&
        Boolean(
          activeTransform &&
            (activeTransform.kind === 'dynamax' ||
              activeTransform.kind === 'gigamax'),
        );
      const dynamaxBonus = isLegacyDynamaxPool
        ? (activeTransform?.dynamaxHpBonus ?? 0)
        : 0;
      return Math.max(1, derivedMax + dynamaxBonus);
    }
    return Math.max(1, beneficiary.currentHp);
  };

  if (nextArena.battlefield) {
    nextArena = {
      ...nextArena,
      battlefield: tickTailwindRounds(nextArena.battlefield),
    };
  }

  let updatedAttacker = params.attacker ? { ...params.attacker } : undefined;
  let updatedDefender = params.defender ? { ...params.defender } : undefined;
  const eorActivePokemon =
    params.activePokemon ??
    [updatedAttacker, updatedDefender].filter((m): m is PokemonInstance =>
      Boolean(m),
    );
  const attackerOpponents =
    params.attackerOpponents ?? (updatedDefender ? [updatedDefender] : []);
  const defenderOpponents =
    params.defenderOpponents ?? (updatedAttacker ? [updatedAttacker] : []);

  if (updatedAttacker) {
    const res = processEndOfRoundStatuses(
      updatedAttacker,
      params.attackerSpecies,
      defenseMode,
      {
        weather: params.weather,
        terrain: nextArena.battlefield?.terrain,
        grassyTerrainAppliesToSide: resolveGrassyTerrainAppliesToSide(
          nextArena.battlefield,
          'attacker',
        ),
        rng: params.rng,
        activeTransform: params.attackerTransform,
        itemsMap: params.itemsMap,
        cover: nextArena.battlefield?.attackerCover,
        activePokemon: eorActivePokemon,
        opposingPokemon: attackerOpponents,
        masterOverride: params.masterOverride,
      },
    );
    const nextAtk: PokemonInstance = { ...res.updatedPokemon };
    delete nextAtk.lastDamageTakenThisRound;
    delete nextAtk.battleHpHealedThisRound;
    updatedAttacker = nextAtk;
    events.push(...res.events);
    if (res.speedBoostTriggered) {
      nextArena = applyStatDeltaMapWithAbilities({
        arena: nextArena,
        targetSide: 'attacker',
        targetPokemon: updatedAttacker,
        changes: { dexterity: 1 },
        isSelfInflicted: true,
        logs: events,
        stacking: true,
        onTargetPokemonUpdated: (u) => {
          updatedAttacker = u;
        },
      });
    }
    if ((res.leechSeedHealForOpponent ?? 0) > 0 && updatedDefender && updatedDefender.currentHp > 0) {
      const cap = resolveLeechSeedMaxHp(
        updatedDefender,
        params.defenderMaxHp,
        params.defenderSpecies,
        params.defenderTransform,
      );
      updatedDefender = {
        ...updatedDefender,
        currentHp: Math.min(cap, updatedDefender.currentHp + (res.leechSeedHealForOpponent ?? 0)),
      };
    }
  }

  if (updatedDefender) {
    const res = processEndOfRoundStatuses(
      updatedDefender,
      params.defenderSpecies,
      defenseMode,
      {
        weather: params.weather,
        terrain: nextArena.battlefield?.terrain,
        grassyTerrainAppliesToSide: resolveGrassyTerrainAppliesToSide(
          nextArena.battlefield,
          'defender',
        ),
        rng: params.rng,
        activeTransform: params.defenderTransform,
        itemsMap: params.itemsMap,
        cover: nextArena.battlefield?.defenderCover,
        activePokemon: eorActivePokemon,
        opposingPokemon: defenderOpponents,
        masterOverride: params.masterOverride,
      },
    );
    const nextDef: PokemonInstance = { ...res.updatedPokemon };
    delete nextDef.lastDamageTakenThisRound;
    delete nextDef.battleHpHealedThisRound;
    updatedDefender = nextDef;
    events.push(...res.events);
    if (res.speedBoostTriggered) {
      nextArena = applyStatDeltaMapWithAbilities({
        arena: nextArena,
        targetSide: 'defender',
        targetPokemon: updatedDefender,
        changes: { dexterity: 1 },
        isSelfInflicted: true,
        logs: events,
        stacking: true,
        onTargetPokemonUpdated: (u) => {
          updatedDefender = u;
        },
      });
    }
    if ((res.leechSeedHealForOpponent ?? 0) > 0 && updatedAttacker && updatedAttacker.currentHp > 0) {
      const cap = resolveLeechSeedMaxHp(
        updatedAttacker,
        params.attackerMaxHp,
        params.attackerSpecies,
        params.attackerTransform,
      );
      updatedAttacker = {
        ...updatedAttacker,
        currentHp: Math.min(cap, updatedAttacker.currentHp + (res.leechSeedHealForOpponent ?? 0)),
      };
    }
  }

  if (params.advanceRound !== false) {
    const nextRound = nextArena.round + 1;
    nextArena = {
      ...nextArena,
      round: nextRound,
      ...(nextArena.battlefield
        ? {
            battlefield: {
              ...nextArena.battlefield,
              activeRedirections: pruneExpiredRedirections(
                nextArena.battlefield.activeRedirections,
                nextRound,
              ),
            },
          }
        : {}),
    };
  }

  if (events.length > 0) {
    const logEntries = events.map((msg) =>
      makeLocalLogEntry(closingRound, 'round', msg, now),
    );
    nextArena = {
      ...nextArena,
      combatLog: [...logEntries, ...(nextArena.combatLog ?? [])].slice(0, 40),
    };
  }

  return {
    nextArena,
    updatedAttacker,
    updatedDefender,
    events,
  };
}

export interface EndRoundCommitPayload {
  updatedPokemons?: PokemonInstance[];
  scopedUpdatedPokemons?: ScopedPokemonSyncEntry[];
  attackerDexterityDelta?: number;
  defenderDexterityDelta?: number;
  battlefieldPatch?: Partial<BattlefieldState>;
  weather?: WeatherId;
  liveBattlePatch?: Partial<RoomLiveBattleState>;
  nextRound: number;
  turnTracker?: TurnTrackerState;
  attackerId?: string | null;
  defenderId?: string | null;
  attackerActionNumber?: number;
  defenderActionNumber?: number;
  clearPendingReaction?: boolean;
  logEntry?: { kind: CombatLogEntry['kind']; text: string };
}

/**
 * Pure helper shared between live `applyEndRoundCommitInRoomDoc` and offline
 * `useGameStore.commitLocalEndRound` to apply end-of-round dexterity deltas,
 * battlefield patches, weather updates, round/turn-tracker transitions, pending
 * reaction clearing, and combat log prepending in one deterministic pass.
 */
export function resolveEndRoundCommitState(params: {
  arena: ArenaState;
  weather: WeatherId;
  payload: EndRoundCommitPayload;
  now?: number;
}): {
  nextArena: ArenaState;
  nextWeather: WeatherId;
} {
  const now = params.now ?? Date.now();
  const { payload } = params;
  let nextArena = normalizeArenaState(params.arena);
  const nextWeather: WeatherId =
    payload.weather !== undefined && VALID_WEATHER_IDS.has(payload.weather)
      ? payload.weather
      : params.weather;

  if (
    typeof payload.attackerDexterityDelta === 'number' &&
    Number.isFinite(payload.attackerDexterityDelta) &&
    payload.attackerDexterityDelta !== 0
  ) {
    const prevMods = { ...(nextArena.attackerModifiers ?? {}) };
    const res = applyNonStackingStatChange(
      nextArena.attackerModifierChannels,
      'dexterity',
      payload.attackerDexterityDelta,
      prevMods.dexterity ?? 0,
    );
    prevMods.dexterity = res.netValue;
    const attackerRefId = nextArena.attackerId;
    nextArena = {
      ...nextArena,
      attackerModifiers: prevMods,
      attackerModifierChannels: res.next,
      ...(attackerRefId &&
      nextArena.modifiersByRefId &&
      Object.prototype.hasOwnProperty.call(
        nextArena.modifiersByRefId,
        attackerRefId,
      ) &&
      nextArena.modifiersByRefId[attackerRefId] !== undefined
        ? {
            modifiersByRefId: {
              ...nextArena.modifiersByRefId,
              [attackerRefId]: { ...prevMods },
            },
            modifierChannelsByRefId: {
              ...(nextArena.modifierChannelsByRefId ?? {}),
              [attackerRefId]: res.next,
            },
          }
        : {}),
    };
  }

  if (
    typeof payload.defenderDexterityDelta === 'number' &&
    Number.isFinite(payload.defenderDexterityDelta) &&
    payload.defenderDexterityDelta !== 0
  ) {
    const prevMods = { ...(nextArena.defenderModifiers ?? {}) };
    const res = applyNonStackingStatChange(
      nextArena.defenderModifierChannels,
      'dexterity',
      payload.defenderDexterityDelta,
      prevMods.dexterity ?? 0,
    );
    prevMods.dexterity = res.netValue;
    const defenderRefId = nextArena.defenderId;
    nextArena = {
      ...nextArena,
      defenderModifiers: prevMods,
      defenderModifierChannels: res.next,
      ...(defenderRefId &&
      nextArena.modifiersByRefId &&
      Object.prototype.hasOwnProperty.call(
        nextArena.modifiersByRefId,
        defenderRefId,
      ) &&
      nextArena.modifiersByRefId[defenderRefId] !== undefined
        ? {
            modifiersByRefId: {
              ...nextArena.modifiersByRefId,
              [defenderRefId]: { ...prevMods },
            },
            modifierChannelsByRefId: {
              ...(nextArena.modifierChannelsByRefId ?? {}),
              [defenderRefId]: res.next,
            },
          }
        : {}),
    };
  }

  if (
    payload.battlefieldPatch &&
    Object.keys(payload.battlefieldPatch).length > 0
  ) {
    const prevBf = normalizeBattlefieldState(nextArena.battlefield);
    nextArena = {
      ...nextArena,
      battlefield: normalizeBattlefieldState({
        ...prevBf,
        ...payload.battlefieldPatch,
      }),
    };
  }

  const resolvedNextRound = sanitizePositiveInt(
    payload.nextRound,
    (nextArena.round ?? 1) + 1,
  );
  const normalizedTracker: TurnTrackerState =
    payload.turnTracker !== undefined
      ? normalizeTurnTracker(payload.turnTracker, resolvedNextRound)
      : {
          ...normalizeTurnTracker(nextArena.turnTracker, resolvedNextRound),
          round: resolvedNextRound,
        };

  nextArena = {
    ...nextArena,
    round: resolvedNextRound,
    turnTracker: normalizedTracker,
    ...(payload.turnTracker !== undefined && normalizedTracker.active
      ? { battleStatus: 'active' as const }
      : {}),
    ...(payload.attackerId !== undefined
      ? { attackerId: payload.attackerId }
      : {}),
    ...(payload.defenderId !== undefined
      ? { defenderId: payload.defenderId }
      : {}),
    attackerActionNumber: sanitizePositiveInt(
      payload.attackerActionNumber ?? 1,
      1,
    ),
    defenderActionNumber: sanitizePositiveInt(
      payload.defenderActionNumber ?? 1,
      1,
    ),
  };

  if (payload.clearPendingReaction) {
    nextArena = clearPendingReactionBatchInArena(nextArena);
  }

  if (
    payload.logEntry &&
    typeof payload.logEntry.text === 'string' &&
    payload.logEntry.text.trim().length > 0
  ) {
    const entry = makeLocalLogEntry(
      resolvedNextRound,
      payload.logEntry.kind,
      payload.logEntry.text,
      now,
    );
    nextArena = {
      ...nextArena,
      combatLog: [entry, ...(nextArena.combatLog ?? [])].slice(0, 40),
    };
  }

  return {
    nextArena,
    nextWeather,
  };
}

export function applyEndRoundCommitInRoomDoc(
  roomDoc: RoomDocument,
  payload: EndRoundCommitPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  nextArena: ArenaState;
  nextWeather: WeatherId;
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const resolved = resolveEndRoundCommitState({
    arena: normalizedDoc.arena,
    weather: normalizedDoc.weather,
    payload,
    now,
  });

  const activeRefs = collectActiveArenaRefIds(normalizedDoc.arena);
  const endRoundEntries: ScopedPokemonSyncEntry[] = [];
  const usedKeys = new Set<string>();
  if (payload.scopedUpdatedPokemons?.length) {
    for (const entry of payload.scopedUpdatedPokemons) {
      if (!entry?.pokemon?.instanceId) continue;
      usedKeys.add(getScopedSyncEntryKey(entry));
      endRoundEntries.push(entry);
    }
  } else {
    for (const mon of payload.updatedPokemons ?? []) {
      const scoped = resolveScopedSyncEntryInRoomDoc(
        normalizedDoc,
        mon,
        activeRefs,
        usedKeys,
      );
      if (scoped) {
        usedKeys.add(getScopedSyncEntryKey(scoped));
        endRoundEntries.push(scoped);
      }
    }
  }

  const syncRes = syncPokemonsAcrossRoomDoc(
    normalizedDoc,
    endRoundEntries,
    patchId,
    now,
  );

  const liveBattleFields = buildLiveBattlePatchFirestoreFields(
    payload.liveBattlePatch,
    now,
  );

  const firestoreFields: Record<string, unknown> = stripUndefined({
    ...syncRes.firestoreFields,
    ...liveBattleFields,
    arena: resolved.nextArena,
    ...(payload.weather !== undefined ||
    resolved.nextWeather !== normalizedDoc.weather
      ? { weather: resolved.nextWeather }
      : {}),
    updatedAt: now,
  });

  return {
    nextArena: resolved.nextArena,
    nextWeather: resolved.nextWeather,
    firestoreFields,
  };
}

export interface MultiTargetResolutionEntry {
  targetRefId: string;
  targetOwnerId?: string;
  updatedPokemon?: PokemonInstance;
  statModifiers?: StatModifiers;
  damageDealt: number;
  koTriggered: boolean;
  dodgedOrBlocked?: boolean;
  absorbedByAbility?: boolean;
  abilityBoostSummary?: string;
}

export interface MultiTargetCombatHitPayload {
  attackerRefId: string;
  attackerOwnerId?: string;
  attackerPatch?: Partial<PokemonInstance>;
  updatedAttacker?: PokemonInstance;
  attackerStatModifiers?: StatModifiers;
  targetResolutions: MultiTargetResolutionEntry[];
  moxieStacksGained?: number;
  battlefieldPatch?: Partial<BattlefieldState>;
  clearReactionBatchId?: string;
  incrementAttackerActions?: number;
  logEntries: CombatLogEntry[];
  weather?: WeatherId;
  liveBattlePatch?: Partial<RoomLiveBattleState>;
}

export function applyMultiTargetCombatHitInArena(params: {
  arena: ArenaState;
  payload: MultiTargetCombatHitPayload;
  existingAttacker?: PokemonInstance;
  now?: number;
}): {
  nextArena: ArenaState;
  updatedAttacker?: PokemonInstance;
  updatedTargets: PokemonInstance[];
} {
  const now = params.now ?? Date.now();
  const { payload } = params;
  let nextArena = normalizeArenaState(params.arena);

  // Determine real combat side for attackerRefId (supports defender/foe attackers in 1v1/2v2/Horde)
  const sides = resolveBattleSides(nextArena);
  const attackerRef = payload.attackerRefId;
  const attackerSide: 'attacker' | 'defender' =
    attackerRef === nextArena.defenderId ||
    (attackerRef !== nextArena.attackerId &&
      !sides.allySideIds.includes(attackerRef) &&
      sides.foeSideIds.includes(attackerRef))
      ? 'defender'
      : 'attacker';
  const actorModKey =
    attackerSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
  const actorChanKey =
    attackerSide === 'attacker'
      ? 'attackerModifierChannels'
      : 'defenderModifierChannels';

  const clampAndBuildChannels = (
    rawMods: StatModifiers,
  ): { mods: StatModifiers; channels: DetailedStatModifiers } => {
    const mods: StatModifiers = {};
    const channels: DetailedStatModifiers = {};
    for (const [k, v] of Object.entries(rawMods) as Array<
      [keyof StatModifiers, number | undefined]
    >) {
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      const clamped = Math.max(-3, Math.min(3, Math.trunc(v)));
      mods[k] = clamped;
      channels[k] = {
        buff: Math.max(0, clamped),
        debuff: Math.max(0, -clamped),
      };
    }
    return { mods, channels };
  };

  // Attacker pokemon patch
  let updatedAttacker: PokemonInstance | undefined;
  if (payload.updatedAttacker) {
    updatedAttacker = normalizePokemonInstance(payload.updatedAttacker);
  } else if (payload.attackerPatch && params.existingAttacker) {
    updatedAttacker = normalizePokemonInstance({
      ...params.existingAttacker,
      ...payload.attackerPatch,
      instanceId: params.existingAttacker.instanceId,
    });
  }

  // Attacker stat modifiers & Moxie stack via non-stacking Pokérole channels on real side
  if (payload.attackerStatModifiers) {
    const built = clampAndBuildChannels(payload.attackerStatModifiers);
    nextArena = {
      ...nextArena,
      [actorModKey]: built.mods,
      [actorChanKey]: built.channels,
    };
  } else if (
    isFiniteNumber(payload.moxieStacksGained) &&
    payload.moxieStacksGained > 0
  ) {
    const stacks = clampNonNegativeInt(
      payload.moxieStacksGained,
      MAX_MOXIE_STACKS,
      0,
    );
    if (stacks > 0) {
      nextArena = applyStatDeltaMapWithAbilities({
        arena: nextArena,
        targetSide: attackerSide,
        targetPokemon: updatedAttacker ?? params.existingAttacker,
        changes: { strength: stacks },
        isSelfInflicted: true,
        logs: [],
      });
    }
  }

  // Collect updated target pokemons and sync primary slot + secondary target modifiers & channels
  const updatedTargets: PokemonInstance[] = [];
  for (const target of payload.targetResolutions) {
    if (target.updatedPokemon) {
      updatedTargets.push(normalizePokemonInstance(target.updatedPokemon));
    }
    if (target.statModifiers) {
      const built = clampAndBuildChannels(target.statModifiers);
      if (
        target.targetRefId === nextArena.defenderId ||
        target.targetRefId === nextArena.attackerId
      ) {
        const targetSide: 'attacker' | 'defender' =
          target.targetRefId === nextArena.attackerId ? 'attacker' : 'defender';
        const targetModKey =
          targetSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
        const targetChanKey =
          targetSide === 'attacker'
            ? 'attackerModifierChannels'
            : 'defenderModifierChannels';
        nextArena = {
          ...nextArena,
          [targetModKey]: built.mods,
          [targetChanKey]: built.channels,
          ...(nextArena.modifiersByRefId?.[target.targetRefId] !== undefined
            ? {
                modifiersByRefId: {
                  ...nextArena.modifiersByRefId,
                  [target.targetRefId]: built.mods,
                },
                modifierChannelsByRefId: {
                  ...(nextArena.modifierChannelsByRefId ?? {}),
                  [target.targetRefId]: built.channels,
                },
              }
            : {}),
        };
      } else {
        nextArena = {
          ...nextArena,
          modifiersByRefId: {
            ...(nextArena.modifiersByRefId ?? {}),
            [target.targetRefId]: built.mods,
          },
          modifierChannelsByRefId: {
            ...(nextArena.modifierChannelsByRefId ?? {}),
            [target.targetRefId]: built.channels,
          },
        };
      }
    }
  }

  // Single battlefield patch for the whole batch
  if (payload.battlefieldPatch) {
    const mergedField = normalizeBattlefieldState({
      ...ensureBattlefield(nextArena.battlefield),
      ...payload.battlefieldPatch,
    });
    if (mergedField) {
      nextArena = {
        ...nextArena,
        battlefield: mergedField,
      };
    }
  }

  // Clear pendingReactions batch if requested
  if (payload.clearReactionBatchId !== undefined) {
    nextArena = clearPendingReactionBatchInArena(
      nextArena,
      payload.clearReactionBatchId,
      undefined,
      now,
    );
  }

  // Increment attacker actionsUsed in turnTracker ONCE for the whole multi-target move
  if (payload.incrementAttackerActions && payload.incrementAttackerActions > 0) {
    const trackerRes = incrementTurnTrackerActionsForRef(
      nextArena.turnTracker,
      payload.attackerRefId,
      payload.incrementAttackerActions,
    );
    if (trackerRes.nextTracker) {
      nextArena = {
        ...nextArena,
        turnTracker: trackerRes.nextTracker,
      };
    }
  }

  // Prepend log entries
  if (payload.logEntries.length > 0) {
    nextArena = {
      ...nextArena,
      combatLog: [...payload.logEntries, ...(nextArena.combatLog ?? [])].slice(0, 40),
    };
  }

  return {
    nextArena,
    ...(updatedAttacker ? { updatedAttacker } : {}),
    updatedTargets,
  };
}

export function applyMultiTargetCombatHitInRoomDoc(
  roomDoc: RoomDocument,
  payload: MultiTargetCombatHitPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  nextArena: ArenaState;
  updatedAttacker?: PokemonInstance;
  updatedTargets: PokemonInstance[];
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const combatants = buildRoomCombatants(normalizedDoc, '');
  const existingAttacker = resolveRoomCombatant(
    combatants,
    payload.attackerRefId,
  )?.pokemon;

  const res = applyMultiTargetCombatHitInArena({
    arena: normalizedDoc.arena,
    payload,
    existingAttacker,
    now,
  });

  const basePokemonsToSync: PokemonInstance[] = [];
  const baseScopedToSync: ScopedPokemonSyncEntry[] = [];
  const activeRefs = collectActiveArenaRefIds(normalizedDoc.arena);
  const usedKeys = new Set<string>();
  if (res.updatedAttacker) {
    basePokemonsToSync.push(res.updatedAttacker);
    const atkEntry =
      scopedSyncEntryFromRefId(payload.attackerRefId, res.updatedAttacker) ??
      resolveScopedSyncEntryInRoomDoc(
        normalizedDoc,
        res.updatedAttacker,
        activeRefs,
        usedKeys,
      );
    if (atkEntry) {
      usedKeys.add(getScopedSyncEntryKey(atkEntry));
      baseScopedToSync.push(atkEntry);
    }
  }
  let targetIdx = 0;
  for (const target of payload.targetResolutions) {
    if (!target.updatedPokemon) continue;
    const updatedTarget = res.updatedTargets[targetIdx++];
    if (!updatedTarget) continue;
    basePokemonsToSync.push(updatedTarget);
    const targetEntry =
      scopedSyncEntryFromRefId(target.targetRefId, updatedTarget) ??
      resolveScopedSyncEntryInRoomDoc(
        normalizedDoc,
        updatedTarget,
        activeRefs,
        usedKeys,
      );
    if (targetEntry) {
      usedKeys.add(getScopedSyncEntryKey(targetEntry));
      baseScopedToSync.push(targetEntry);
    }
  }
  const scopedToSync = collectBatonPassUnlockedPokemonsInRoomDoc(
    normalizedDoc,
    baseScopedToSync,
  );

  const syncRes =
    scopedToSync.length > 0
      ? syncPokemonsAcrossRoomDoc(normalizedDoc, scopedToSync, patchId, now)
      : { firestoreFields: {} };

  const liveBattleFields = buildLiveBattlePatchFirestoreFields(
    payload.liveBattlePatch,
    now,
  );

  let nextArena = res.nextArena;
  const activeCombatantsAfterHit = collectActiveArenaCombatants(
    nextArena,
    combatants,
    { updatedPokemons: basePokemonsToSync },
  );
  let effectiveWeather: WeatherId = normalizedDoc.weather;
  let emitWeather = false;
  const weatherLogs: CombatLogEntry[] = [];

  if (payload.weather !== undefined && VALID_WEATHER_IDS.has(payload.weather)) {
    if (payload.weather === normalizedDoc.weather) {
      emitWeather = true;
    } else {
      const weatherOverwrite = canOverwriteWeather(
        normalizedDoc.weather,
        payload.weather,
        {
          masterOverride: false,
          activePokemon: activeCombatantsAfterHit.map((c) => c.pokemon),
        },
      );
      if (weatherOverwrite.allowed) {
        effectiveWeather = payload.weather;
        emitWeather = true;
      } else if (weatherOverwrite.reasonIt) {
        weatherLogs.push(
          makeLocalLogEntry(
            nextArena.round,
            'status',
            `⚠️ ${weatherOverwrite.reasonIt}`,
            now,
          ),
        );
      }
    }
  }

  // Corebook v3.0 [p. 564, 572, 593]: Extreme Weather ends or transfers when its setter faints on a multi-target hit
  if (isExtremeWeather(effectiveWeather)) {
    const faintedCandidates: ExtremeWeatherLeavingCandidate[] = [];
    const seenFainted = new Set<string>();
    const addFainted = (pokemon?: PokemonInstance, refId?: string) => {
      if (!pokemon || pokemon.currentHp > 0 || seenFainted.has(pokemon.instanceId)) {
        return;
      }
      seenFainted.add(pokemon.instanceId);
      faintedCandidates.push({ pokemon, refId });
    };
    for (const entry of activeCombatantsAfterHit) {
      if (entry.pokemon.currentHp <= 0) {
        addFainted(entry.pokemon, entry.refId);
      }
    }
    if (res.updatedAttacker && res.updatedAttacker.currentHp <= 0) {
      addFainted(res.updatedAttacker, payload.attackerRefId);
    }
    for (const target of payload.targetResolutions) {
      if (target.updatedPokemon && target.updatedPokemon.currentHp <= 0) {
        addFainted(target.updatedPokemon, target.targetRefId);
      }
    }
    const ewExit = applyExtremeWeatherExitCleanup({
      battlefield: ensureBattlefield(nextArena.battlefield),
      currentWeather: effectiveWeather,
      leaving: faintedCandidates,
      remainingActive: activeCombatantsAfterHit.filter(
        (c) => c.pokemon.currentHp > 0,
      ),
    });
    if (ewExit.weatherChanged) {
      effectiveWeather = ewExit.nextWeather;
      emitWeather = true;
    }
    if (ewExit.battlefieldChanged) {
      nextArena = { ...nextArena, battlefield: ewExit.battlefield };
    }
    for (const note of ewExit.logNotes) {
      weatherLogs.push(makeLocalLogEntry(nextArena.round, 'status', note, now));
    }
  }

  if (weatherLogs.length > 0) {
    nextArena = {
      ...nextArena,
      combatLog: [...weatherLogs, ...(nextArena.combatLog ?? [])].slice(0, 40),
    };
  }

  const nextWeatherField: { weather: WeatherId } | Record<string, never> =
    emitWeather ? { weather: effectiveWeather } : {};

  return {
    nextArena,
    ...(res.updatedAttacker ? { updatedAttacker: res.updatedAttacker } : {}),
    updatedTargets: res.updatedTargets,
    firestoreFields: stripUndefined({
      ...syncRes.firestoreFields,
      ...liveBattleFields,
      arena: nextArena,
      ...nextWeatherField,
      updatedAt: now,
    }),
  };
}

// --- Subentro Coordinato Multi-KO 1-Clic ---

export interface MultiKoReplacementEntry {
  side: BattleSide;
  replacedRefId: string;
  replacementRefId: string;
  replacementDisplayName: string;
  replacementBaseInitiative: number;
  replacementOwnerId?: string;
  isPivot?: boolean;
  outgoingPokemon?: PokemonInstance;
  updatedReplacementPokemon?: PokemonInstance;
}

export interface MultiKoReplacementsPayload {
  replacements: MultiKoReplacementEntry[];
  entryAbilityPrompts?: PendingEntryAbilityPrompt[];
  logEntries?: CombatLogEntry[];
  trickRoomActive?: boolean;
}

export function applyMultiKoReplacementsInArena(
  arena: ArenaState,
  payload: MultiKoReplacementsPayload,
): {
  nextArena: ArenaState;
  updatedPokemons: PokemonInstance[];
} {
  const normalizedArena = normalizeArenaState(arena);
  const sides = resolveBattleSides(normalizedArena);
  let allySideIds = [...sides.allySideIds];
  let foeSideIds = [...sides.foeSideIds];
  let nextAttackerId = normalizedArena.attackerId;
  let nextDefenderId = normalizedArena.defenderId;
  let resetAttackerPrimary = false;
  let resetDefenderPrimary = false;
  let nextTracker: TurnTrackerState = normalizedArena.turnTracker
    ? normalizeTurnTracker(normalizedArena.turnTracker, normalizedArena.round)
    : createDefaultTurnTracker(normalizedArena.round);
  const updatedPokemons: PokemonInstance[] = [];
  const replacedToReplacement = new Map<string, string>();
  const replacementIds = new Set(
    payload.replacements.map((r) => r.replacementRefId),
  );

  for (const rep of payload.replacements) {
    replacedToReplacement.set(rep.replacedRefId, rep.replacementRefId);
    if (rep.side === 'ally') {
      const idx = allySideIds.indexOf(rep.replacedRefId);
      if (idx !== -1) {
        allySideIds[idx] = rep.replacementRefId;
      } else if (!allySideIds.includes(rep.replacementRefId)) {
        allySideIds.push(rep.replacementRefId);
      }
      if (nextAttackerId === rep.replacedRefId) {
        nextAttackerId = rep.replacementRefId;
        resetAttackerPrimary = true;
      }
      if (nextDefenderId === rep.replacedRefId) {
        nextDefenderId = null;
        resetDefenderPrimary = true;
      }
    } else {
      const idx = foeSideIds.indexOf(rep.replacedRefId);
      if (idx !== -1) {
        foeSideIds[idx] = rep.replacementRefId;
      } else if (!foeSideIds.includes(rep.replacementRefId)) {
        foeSideIds.push(rep.replacementRefId);
      }
      if (nextDefenderId === rep.replacedRefId) {
        nextDefenderId = rep.replacementRefId;
        resetDefenderPrimary = true;
      }
      if (nextAttackerId === rep.replacedRefId) {
        nextAttackerId = null;
        resetAttackerPrimary = true;
      }
    }

    const switchRes = replaceCombatantOnSwitch(
      nextTracker,
      rep.replacedRefId,
      {
        refId: rep.replacementRefId,
        displayName: rep.replacementDisplayName,
        baseInitiative: clampFiniteInt(
          rep.replacementBaseInitiative,
          MIN_INITIATIVE_VALUE,
          MAX_INITIATIVE_VALUE,
          0,
        ),
        side: rep.side === 'ally' ? 'players' : 'foes',
        ...(rep.replacementOwnerId ? { ownerId: rep.replacementOwnerId } : {}),
      },
      {
        isPivot: Boolean(rep.isPivot),
        trickRoomActive:
          payload.trickRoomActive ??
          Boolean(normalizedArena.battlefield?.trickRoomActive),
      },
    );
    nextTracker = switchRes.tracker;

    if (rep.outgoingPokemon) {
      updatedPokemons.push(cleanPokemonOnSwitchOut(rep.outgoingPokemon));
    }
    if (rep.updatedReplacementPokemon) {
      updatedPokemons.push(normalizePokemonInstance(rep.updatedReplacementPokemon));
    }
  }

  // Purge any obsolete replacedRefId lingering across sides, primary slots, redirections, and tracker
  const obsoleteReplacedSet = new Set(
    Array.from(replacedToReplacement.keys()).filter(
      (id) => !replacementIds.has(id),
    ),
  );
  allySideIds = Array.from(
    new Set(allySideIds.filter((id) => !obsoleteReplacedSet.has(id))),
  );
  foeSideIds = Array.from(
    new Set(foeSideIds.filter((id) => !obsoleteReplacedSet.has(id))),
  );

  if (nextAttackerId && obsoleteReplacedSet.has(nextAttackerId)) {
    nextAttackerId = allySideIds[0] ?? null;
    resetAttackerPrimary = true;
  }
  if (nextDefenderId && obsoleteReplacedSet.has(nextDefenderId)) {
    nextDefenderId = foeSideIds[0] ?? null;
    resetDefenderPrimary = true;
  }
  const resolvedAttackerId = nextAttackerId ?? allySideIds[0] ?? null;
  const resolvedDefenderId = nextDefenderId ?? foeSideIds[0] ?? null;
  if (resolvedAttackerId !== normalizedArena.attackerId) {
    resetAttackerPrimary = true;
  }
  if (resolvedDefenderId !== normalizedArena.defenderId) {
    resetDefenderPrimary = true;
  }

  if (obsoleteReplacedSet.size > 0) {
    const cleanedEntries = nextTracker.entries.filter(
      (entry) => !obsoleteReplacedSet.has(entry.refId),
    );
    const nextActiveTurnRefId =
      nextTracker.activeTurnRefId &&
      obsoleteReplacedSet.has(nextTracker.activeTurnRefId)
        ? replacedToReplacement.get(nextTracker.activeTurnRefId) ??
          cleanedEntries[0]?.refId ??
          null
        : nextTracker.activeTurnRefId;
    nextTracker = {
      ...nextTracker,
      entries: cleanedEntries,
      activeTurnRefId: nextActiveTurnRefId,
    };
  }

  const prevBattlefield = ensureBattlefield(normalizedArena.battlefield);
  const cleanedSelectedTargets = (prevBattlefield.selectedTargetIds ?? []).map(
    (id) => replacedToReplacement.get(id) ?? id,
  );
  const cleanedRedirections = (prevBattlefield.activeRedirections ?? []).filter(
    (r) => !obsoleteReplacedSet.has(r.refId),
  );
  const syncedBattlefield = normalizeBattlefieldState(
    syncBattlefieldSides(
      {
        ...prevBattlefield,
        selectedTargetIds: cleanedSelectedTargets,
        activeRedirections: cleanedRedirections,
      },
      allySideIds,
      foeSideIds,
      sides.format,
    ),
  );

  const nextEntryQueue = payload.entryAbilityPrompts?.length
    ? enqueueEntryAbilityPrompts(
        normalizedArena.pendingEntryAbilities,
        payload.entryAbilityPrompts,
      )
    : normalizedArena.pendingEntryAbilities ?? [];

  const nextLog = payload.logEntries?.length
    ? [...payload.logEntries, ...(normalizedArena.combatLog ?? [])].slice(0, 40)
    : normalizedArena.combatLog ?? [];

  const nextArena: ArenaState = {
    ...normalizedArena,
    attackerId: resolvedAttackerId,
    defenderId: resolvedDefenderId,
    ...(resetAttackerPrimary
      ? {
          attackerModifiers: {},
          attackerModifierChannels: {},
          attackerActionNumber: 1,
        }
      : {}),
    ...(resetDefenderPrimary
      ? {
          defenderModifiers: {},
          defenderModifierChannels: {},
          defenderActionNumber: 1,
        }
      : {}),
    ...(syncedBattlefield ? { battlefield: syncedBattlefield } : {}),
    turnTracker: nextTracker,
    pendingEntryAbilities: nextEntryQueue,
    combatLog: nextLog,
  };

  return {
    nextArena,
    updatedPokemons,
  };
}

export function deployMultiKoReplacementsInRoomDoc(
  roomDoc: RoomDocument,
  payload: MultiKoReplacementsPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  nextArena: ArenaState;
  updatedPokemons: PokemonInstance[];
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const res = applyMultiKoReplacementsInArena(normalizedDoc.arena, payload);
  const combatants = buildRoomCombatants(normalizedDoc, '');

  const findNpcPokemonByRef = (refId: string): PokemonInstance | undefined => {
    const parsed = parseCombatantRef(refId);
    if (parsed && parsed.ownerId !== 'wild' && parsed.ownerId !== 'npc') {
      return undefined;
    }
    const targetId = parsed?.instanceId ?? refId;
    for (const npc of normalizedDoc.npcRoster ?? []) {
      const found = (npc.team ?? []).find((m) => m.instanceId === targetId);
      if (found) return found;
    }
    return undefined;
  };

  const incomingScopedKeys = new Set<string>();
  const npcReplacementsToEnsureInWild: PokemonInstance[] = [];
  const outgoingCleanedEntries: ScopedPokemonSyncEntry[] = [];
  const incomingEntries: ScopedPokemonSyncEntry[] = [];

  for (const rep of payload.replacements) {
    const parsedRep = parseCombatantRef(rep.replacementRefId);
    const repInstanceId =
      rep.updatedReplacementPokemon?.instanceId ??
      parsedRep?.instanceId ??
      rep.replacementRefId;
    const repScopeKey =
      parsedRep && parsedRep.ownerId !== 'wild' && parsedRep.ownerId !== 'npc'
        ? `player:${parsedRep.ownerId}:${repInstanceId}`
        : `wild_or_npc:${repInstanceId}`;
    incomingScopedKeys.add(repScopeKey);

    const npcMon = findNpcPokemonByRef(rep.replacementRefId);
    if (npcMon) {
      const canonicalIncoming = normalizePokemonInstance(
        rep.updatedReplacementPokemon ?? cleanPokemonOnSwitchOut(npcMon),
      );
      npcReplacementsToEnsureInWild.push(canonicalIncoming);
      incomingEntries.push({
        ownerKind: 'wild_or_npc',
        pokemon: canonicalIncoming,
      });
    } else if (rep.updatedReplacementPokemon) {
      const normalizedRep = normalizePokemonInstance(
        rep.updatedReplacementPokemon,
      );
      const entry =
        scopedSyncEntryFromRefId(rep.replacementRefId, normalizedRep) ??
        resolveScopedSyncEntryInRoomDoc(normalizedDoc, normalizedRep, [
          rep.replacementRefId,
        ]);
      if (entry) incomingEntries.push(entry);
    }
  }

  for (const rep of payload.replacements) {
    const outgoingMon =
      rep.outgoingPokemon ??
      resolveRoomCombatant(combatants, rep.replacedRefId)?.pokemon ??
      findNpcPokemonByRef(rep.replacedRefId);
    if (outgoingMon) {
      const cleanedOut = cleanPokemonOnSwitchOut(outgoingMon);
      const outEntry =
        scopedSyncEntryFromRefId(rep.replacedRefId, cleanedOut) ??
        resolveScopedSyncEntryInRoomDoc(normalizedDoc, cleanedOut, [
          rep.replacedRefId,
        ]);
      if (
        outEntry &&
        !incomingScopedKeys.has(getScopedSyncEntryKey(outEntry))
      ) {
        outgoingCleanedEntries.push(outEntry);
      }
    }
  }

  const combinedByScopedKey = new Map<string, ScopedPokemonSyncEntry>();
  for (const entry of outgoingCleanedEntries) {
    combinedByScopedKey.set(getScopedSyncEntryKey(entry), entry);
  }
  for (const entry of incomingEntries) {
    combinedByScopedKey.set(getScopedSyncEntryKey(entry), entry);
  }
  const allUpdatedEntries = Array.from(combinedByScopedKey.values());
  const allUpdatedPokemons = allUpdatedEntries.map((e) => e.pokemon);

  const syncRes =
    allUpdatedEntries.length > 0
      ? syncPokemonsAcrossRoomDoc(
          normalizedDoc,
          allUpdatedEntries,
          patchId,
          now,
        )
      : {
          wildRoster: normalizedDoc.wildRoster,
          firestoreFields: {} as Record<string, unknown>,
        };

  const nextWildRoster = [...syncRes.wildRoster];
  let wildAddedFromNpc = false;
  for (const npcIncoming of npcReplacementsToEnsureInWild) {
    if (!nextWildRoster.some((w) => w.instanceId === npcIncoming.instanceId)) {
      nextWildRoster.push(npcIncoming);
      wildAddedFromNpc = true;
    }
  }

  let nextArena = res.nextArena;
  let replacementWeatherUpdate: WeatherId | undefined;
  if (isExtremeWeather(normalizedDoc.weather) && payload.replacements.length > 0) {
    const replacementRefIds = new Set(
      payload.replacements.map((r) => r.replacementRefId),
    );
    const leavingRefIds = new Set(
      payload.replacements
        .map((r) => r.replacedRefId)
        .filter((id) => !replacementRefIds.has(id)),
    );
    const leavingCandidates: ExtremeWeatherLeavingCandidate[] = [];
    for (const rep of payload.replacements) {
      if (!leavingRefIds.has(rep.replacedRefId)) continue;
      const outgoingMon =
        rep.outgoingPokemon ??
        resolveRoomCombatant(combatants, rep.replacedRefId)?.pokemon ??
        findNpcPokemonByRef(rep.replacedRefId);
      leavingCandidates.push({ pokemon: outgoingMon, refId: rep.replacedRefId });
    }
    const remainingActive = collectActiveArenaCombatants(
      nextArena,
      combatants,
      {
        updatedPokemons: allUpdatedPokemons,
        excludeRefIds: leavingRefIds,
        livingOnly: true,
      },
    );
    const ewExit = applyExtremeWeatherExitCleanup({
      battlefield: ensureBattlefield(nextArena.battlefield),
      currentWeather: normalizedDoc.weather,
      leaving: leavingCandidates,
      remainingActive,
    });
    if (ewExit.weatherChanged) {
      replacementWeatherUpdate = ewExit.nextWeather;
    }
    if (ewExit.battlefieldChanged) {
      nextArena = { ...nextArena, battlefield: ewExit.battlefield };
    }
    if (ewExit.logNotes.length > 0) {
      const ewLogs = ewExit.logNotes.map((note) =>
        makeLocalLogEntry(nextArena.round, 'status', note, now),
      );
      nextArena = {
        ...nextArena,
        combatLog: [...ewLogs, ...(nextArena.combatLog ?? [])].slice(0, 40),
      };
    }
  }

  return {
    nextArena,
    updatedPokemons: allUpdatedPokemons,
    firestoreFields: stripUndefined({
      ...syncRes.firestoreFields,
      ...(wildAddedFromNpc ? { wildRoster: nextWildRoster } : {}),
      arena: nextArena,
      ...(replacementWeatherUpdate !== undefined
        ? { weather: replacementWeatherUpdate }
        : {}),
      updatedAt: now,
    }),
  };
}

// ---------------------------------------------------------------------------
// v3.0.0 Blocco 3.0-C: Staffetta, Raccattapalle, Campagna, Gare & Snapshot
// ---------------------------------------------------------------------------

export function applyBatonPassSwitchInArena(params: {
  arena: ArenaState;
  side: 'attacker' | 'defender';
  outgoingPokemon: PokemonInstance;
  incomingPokemon: PokemonInstance;
  incomingRefId: string;
  batonPassPayload?: BatonPassPayload;
  now?: number;
}): {
  nextArena: ArenaState;
  updatedOutgoing: PokemonInstance;
  updatedIncoming: PokemonInstance;
  payload: BatonPassPayload;
  logEntry: CombatLogEntry;
} {
  const now = params.now ?? Date.now();
  const arena = normalizeArenaState(params.arena);
  const modKey =
    params.side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
  const chanKey =
    params.side === 'attacker'
      ? 'attackerModifierChannels'
      : 'defenderModifierChannels';
  const idKey = params.side === 'attacker' ? 'attackerId' : 'defenderId';
  const actionKey =
    params.side === 'attacker' ? 'attackerActionNumber' : 'defenderActionNumber';
  const outgoingRefId = arena[idKey];

  const payload =
    params.batonPassPayload ??
    extractBatonPassPayload(
      params.outgoingPokemon,
      arena[modKey] ?? {},
      arena[chanKey],
    );

  const applied = applyBatonPassPayload(params.incomingPokemon, payload);
  const cleanedOutgoing: PokemonInstance = {
    ...cleanPokemonOnSwitchOut(params.outgoingPokemon),
    batonPassBoostLockRecipientId: params.incomingPokemon.instanceId,
  };
  const logEntry = makeLocalLogEntry(
    arena.round,
    'status',
    `🔁 ${applied.logNotesIt.join(' ')}`,
    now,
  );

  let nextTracker = arena.turnTracker;
  if (arena.turnTracker?.active && outgoingRefId) {
    const parsedIn = parseCombatantRef(params.incomingRefId);
    const incomingBaseInitiative =
      (params.incomingPokemon.attributes.dexterity ?? 1) +
      (params.incomingPokemon.skills?.alert ?? 0);
    const switchRes = replaceCombatantOnSwitch(
      arena.turnTracker,
      outgoingRefId,
      {
        refId: params.incomingRefId,
        displayName: params.incomingPokemon.nickname,
        baseInitiative: incomingBaseInitiative,
        side: params.side === 'attacker' ? 'players' : 'foes',
        ...(parsedIn && parsedIn.ownerId !== 'wild'
          ? { ownerId: parsedIn.ownerId }
          : {}),
      },
      { isPivot: true },
    );
    nextTracker = switchRes.tracker;
  }

  const sides = resolveBattleSides(arena);
  let allySideIds = [...sides.allySideIds];
  let foeSideIds = [...sides.foeSideIds];
  if (params.side === 'attacker') {
    if (outgoingRefId && allySideIds.includes(outgoingRefId)) {
      allySideIds = allySideIds.map((id) =>
        id === outgoingRefId ? params.incomingRefId : id,
      );
    } else if (!allySideIds.includes(params.incomingRefId)) {
      allySideIds = [params.incomingRefId, ...allySideIds];
    }
  } else {
    if (outgoingRefId && foeSideIds.includes(outgoingRefId)) {
      foeSideIds = foeSideIds.map((id) =>
        id === outgoingRefId ? params.incomingRefId : id,
      );
    } else if (!foeSideIds.includes(params.incomingRefId)) {
      foeSideIds = [params.incomingRefId, ...foeSideIds];
    }
  }
  const isActuallyChanging = Boolean(
    outgoingRefId && params.incomingRefId !== outgoingRefId,
  );
  const transformKey =
    params.side === 'attacker' ? 'attackerTransform' : 'defenderTransform';
  const syncedBattlefield = syncBattlefieldSides(
    ensureBattlefield(arena.battlefield),
    allySideIds,
    foeSideIds,
    sides.format,
  );
  if (isActuallyChanging && outgoingRefId) {
    reconcileBattlefieldTransformsOnSwitch(
      syncedBattlefield,
      transformKey,
      outgoingRefId,
      params.incomingRefId,
    );
  }
  const nextBattlefield = normalizeBattlefieldState(syncedBattlefield);

  const nextMods = sanitizeStatModifiers(applied.nextModifiers);
  const nextChannels = sanitizeDetailedStatModifiers(
    applied.nextModifierChannels ?? {},
  );
  const {
    modifiersByRefId: nextModifiersByRefId,
    modifierChannelsByRefId: nextModifierChannelsByRefId,
  } = reconcileModifierMapsOnSwitch({
    modifiersByRefId: arena.modifiersByRefId,
    modifierChannelsByRefId: arena.modifierChannelsByRefId,
    outgoingRefId,
    nextRefId: params.incomingRefId,
    isActuallyChanging,
    nextMods,
    nextChannels,
  });

  const nextArena: ArenaState = {
    ...arena,
    [idKey]: params.incomingRefId,
    [actionKey]: 1,
    [modKey]: nextMods,
    [chanKey]: nextChannels,
    modifiersByRefId: nextModifiersByRefId,
    modifierChannelsByRefId: nextModifierChannelsByRefId,
    ...(nextBattlefield ? { battlefield: nextBattlefield } : {}),
    ...(nextTracker ? { turnTracker: nextTracker } : {}),
    combatLog: [logEntry, ...(arena.combatLog ?? [])].slice(0, 40),
  };

  return {
    nextArena,
    updatedOutgoing: cleanedOutgoing,
    updatedIncoming: applied.updatedPokemon,
    payload,
    logEntry,
  };
}

export function recordBallFetchInArena(
  arena: ArenaState,
  refId: string,
): ArenaState {
  const normalized = normalizeArenaState(arena);
  const bf = ensureBattlefield(normalized.battlefield);
  const existing = normalizeStringIdArray(bf.ballFetchTriggeredByRefIds);
  if (!refId.trim() || existing.includes(refId)) {
    return normalized;
  }
  return {
    ...normalized,
    battlefield: {
      ...bf,
      ballFetchTriggeredByRefIds: [...existing, refId],
    },
  };
}
