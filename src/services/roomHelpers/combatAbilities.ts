import {
  getEffectiveAbilityId,
  isImmuneToIntimidate,
  resolveEntryAbilityApplication,
  resolveStatChangeWithAbilities,
  type AbilityFieldContext,
  type AbilityTrackedPokemon,
  type ExtremeWeatherBattlefieldState,
} from '../../engine/abilities';
import { applyNonStackingStatChange } from '../../engine/combat';
import { checkClearAmuletStatDropBlock } from '../../engine/heldItems';
import {
  applyTransformToPokemon,
  clearSwitchResetVolatiles,
} from '../../engine/moveFormulas';
import { resolveBattleSides } from '../../engine/multiBattle';
import { isTemporaryStatus } from '../../engine/statuses';
import {
  applyTerrainActivationToCombatants,
  type TerrainActivationCombatantInput,
} from '../../engine/terrain';
import { canOverwriteWeather } from '../../engine/weather';
import type {
  ArenaState,
  BattlefieldState,
  CombatLogEntry,
  DetailedStatModifiers,
  ItemData,
  PendingEntryAbilityPrompt,
  PokemonInstance,
  PokemonSpecies,
  PokemonTransformSnapshot,
  StatModifiers,
  WeatherId,
} from '../../types';
import {
  getScopedSyncEntryKey,
  normalizeArenaState,
  normalizePendingEntryAbilities,
  normalizePendingEntryAbility,
  normalizeRoomDocument,
  normalizeStringIdArray,
  resolveScopedSyncEntryInRoomDoc,
  scopedSyncEntryFromRefId,
  syncPokemonsAcrossRoomDoc,
  type ScopedPokemonSyncEntry,
} from './normalize';
import {
  buildRoomCombatants,
  generatePatchId,
  makeLocalLogEntry,
  resolveRoomCombatant,
  stripUndefined,
  type RoomDocument,
} from './shared';

export function enqueueEntryAbilityPrompts(
  queue: readonly PendingEntryAbilityPrompt[] | undefined,
  incoming: PendingEntryAbilityPrompt | readonly PendingEntryAbilityPrompt[],
): PendingEntryAbilityPrompt[] {
  const list = Array.isArray(incoming) ? incoming : [incoming];
  const current = normalizePendingEntryAbilities(queue);
  const seen = new Set(
    current.map((p) => `${p.combatantRefId}::${p.abilityId}`),
  );
  const next = [...current];
  for (const raw of list) {
    const norm = normalizePendingEntryAbility(raw);
    if (!norm) continue;
    const key = `${norm.combatantRefId}::${norm.abilityId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    next.push(norm);
  }
  return next;
}

export function dismissEntryAbilityPromptInList(
  queue: readonly PendingEntryAbilityPrompt[] | undefined,
  promptId: string,
): PendingEntryAbilityPrompt[] {
  return normalizePendingEntryAbilities(queue).filter((p) => p.id !== promptId);
}

/**
 * alpha-2.3.S: Clears volatile statuses/flags bound to active field presence
 * when a Pokémon switches out (standard switch, pivot move, NPC replacement).
 * Strictly preserves battle-long flags (`itemKnockedOff`, `itemConsumedInBattle`,
 * `disguiseBroken`, `iceFaceBroken`) until `cleanPokemonAfterBattle`.
 */
export function cleanPokemonOnSwitchOut(
  pokemon: PokemonInstance,
): PokemonInstance {
  const base = clearSwitchResetVolatiles(pokemon);
  const cleaned: AbilityTrackedPokemon = {
    ...base,
    statuses: Array.isArray(base.statuses)
      ? base.statuses.filter((s) => !isTemporaryStatus(s.id))
      : [],
    flinched: false,
    trappedRounds: 0,
    choiceLockedMoveId: null,
    chargingMove: null,
    outOfRange: null,
    isSeeded: false,
    isInfatuated: false,
    tauntedRounds: 0,
    encoreRounds: 0,
    emergencyExitTriggered: false,
  };
  delete cleaned.volatileAbilityId;
  delete cleaned.bladeFormeActive;
  delete cleaned.stanceLockedRound;
  delete cleaned.iceFaceHailRounds;
  delete cleaned.underwaterRounds;
  delete cleaned.lastDamageTakenThisRound;
  delete cleaned.substituteHp;
  delete cleaned.perishSongRounds;
  delete cleaned.transformedState;
  return cleaned;
}

export { cleanPokemonAfterBattle } from '../../engine/encounters';

export function cloneModifierChannels(
  channels?: DetailedStatModifiers,
): DetailedStatModifiers {
  if (!channels) return {};
  const out: DetailedStatModifiers = {};
  for (const [k, v] of Object.entries(channels) as Array<
    [keyof StatModifiers, DetailedStatModifiers[keyof StatModifiers]]
  >) {
    if (v && (v.buff !== 0 || v.debuff !== 0)) {
      out[k] = { buff: v.buff, debuff: v.debuff };
    }
  }
  return out;
}

export function ensureBattlefield(field?: BattlefieldState): BattlefieldState {
  return {
    terrain: 'none',
    attackerHazards: [],
    defenderHazards: [],
    attackerScreens: [],
    defenderScreens: [],
    ...(field ?? {}),
  };
}

export interface CombatStatChangeOutcome {
  side: 'attacker' | 'defender';
  stat: keyof StatModifiers;
  delta: number;
  effectiveDelta: number;
  changed: boolean;
  netValue: number;
  buff: number;
  debuff: number;
  blocked?: boolean;
  reasonIt?: string;
}

export interface ApplyStatDeltaMapParams {
  arena: ArenaState;
  targetSide: 'attacker' | 'defender';
  targetPokemon?: PokemonInstance;
  sourcePokemon?: PokemonInstance;
  changes: Partial<StatModifiers>;
  isSelfInflicted: boolean;
  logs: string[];
  allowMasterOverride?: boolean;
  stacking?: boolean;
  outcomes?: CombatStatChangeOutcome[];
  fieldContext?: AbilityFieldContext;
  itemsMap?: Record<string, ItemData>;
  onTargetPokemonUpdated?: (updated: PokemonInstance) => void;
}

export function applyStatDeltaMapWithAbilitiesResult(
  params: ApplyStatDeltaMapParams,
): {
  arena: ArenaState;
  updatedTargetPokemon?: PokemonInstance;
} {
  let nextArena = params.arena;
  let currentTarget = params.targetPokemon;
  const sourceSide: 'attacker' | 'defender' =
    params.targetSide === 'attacker' ? 'defender' : 'attacker';
  const effectiveFieldContext: AbilityFieldContext | undefined =
    params.fieldContext ??
    (!params.isSelfInflicted && params.sourcePokemon
      ? { opponents: [params.sourcePokemon] }
      : undefined);

  const applySingle = (
    side: 'attacker' | 'defender',
    stat: keyof StatModifiers,
    delta: number,
    useStacking = false,
  ) => {
    const modKey =
      side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
    const chanKey =
      side === 'attacker'
        ? 'attackerModifierChannels'
        : 'defenderModifierChannels';
    const prevMods = { ...(nextArena[modKey] ?? {}) };
    const res = applyNonStackingStatChange(
      nextArena[chanKey],
      stat,
      delta,
      prevMods[stat] ?? 0,
      useStacking ? { stacking: true } : undefined,
    );
    prevMods[stat] = res.netValue;
    nextArena = {
      ...nextArena,
      [modKey]: prevMods,
      [chanKey]: res.next,
    };
    return res;
  };

  for (const [statKey, rawDelta] of Object.entries(params.changes) as Array<
    [keyof StatModifiers, number | undefined]
  >) {
    if (typeof rawDelta !== 'number' || !Number.isFinite(rawDelta)) continue;
    const delta = Math.trunc(rawDelta);
    if (!delta) continue;
    if (currentTarget) {
      if (delta < 0) {
        const clearAmuletCheck = checkClearAmuletStatDropBlock(currentTarget, {
          isSelfInflicted: params.isSelfInflicted,
          itemsMap: params.itemsMap,
          masterOverride: params.allowMasterOverride,
          attacker: params.sourcePokemon,
          fieldContext: effectiveFieldContext,
        });
        if (clearAmuletCheck.blocked) {
          if (clearAmuletCheck.blockedReason) {
            params.logs.push(clearAmuletCheck.blockedReason);
          }
          const modKey =
            params.targetSide === 'attacker'
              ? 'attackerModifiers'
              : 'defenderModifiers';
          const chanKey =
            params.targetSide === 'attacker'
              ? 'attackerModifierChannels'
              : 'defenderModifierChannels';
          const curChan = nextArena[chanKey]?.[statKey];
          const curNet = nextArena[modKey]?.[statKey] ?? 0;
          params.outcomes?.push({
            side: params.targetSide,
            stat: statKey,
            delta,
            effectiveDelta: 0,
            changed: false,
            netValue: curNet,
            buff: curChan?.buff ?? (curNet > 0 ? curNet : 0),
            debuff: curChan?.debuff ?? (curNet < 0 ? curNet : 0),
            blocked: true,
            reasonIt: clearAmuletCheck.blockedReason,
          });
          continue;
        }
        if (
          params.allowMasterOverride &&
          checkClearAmuletStatDropBlock(currentTarget, {
            isSelfInflicted: params.isSelfInflicted,
            itemsMap: params.itemsMap,
            masterOverride: false,
            attacker: params.sourcePokemon,
            fieldContext: effectiveFieldContext,
          }).blocked
        ) {
          params.logs.push(
            `Override Master: Ciondolochiaro (${currentTarget.nickname}) aggirato per ${statKey}.`,
          );
        }
      }
      const piped = resolveStatChangeWithAbilities({
        target: currentTarget,
        source: params.sourcePokemon,
        stat: statKey,
        delta,
        isSelfInflicted: params.isSelfInflicted,
        fieldContext: effectiveFieldContext,
      });
      if (piped.reasonIt) {
        params.logs.push(piped.reasonIt);
      }
      if (piped.reflectedToSource) {
        const refRes = applySingle(
          sourceSide,
          piped.reflectedToSource.stat,
          piped.reflectedToSource.delta,
          false,
        );
        params.outcomes?.push({
          side: sourceSide,
          stat: piped.reflectedToSource.stat,
          delta: piped.reflectedToSource.delta,
          effectiveDelta: piped.reflectedToSource.delta,
          changed: refRes.changed,
          netValue: refRes.netValue,
          buff: refRes.buff,
          debuff: refRes.debuff,
        });
      }
      if (!piped.blocked && piped.effectiveDelta !== 0) {
        const hasBatonPassBoostLock = Boolean(
          params.isSelfInflicted &&
            piped.effectiveDelta > 0 &&
            currentTarget.batonPassBoostLockRecipientId,
        );
        if (hasBatonPassBoostLock && !params.allowMasterOverride) {
          const lockMsg = `🔁 ${currentTarget.nickname} non può incrementare ${statKey} (vincolo Staffetta attivo finché il compagno sostituito non sviene o termina la scena — override Master consentito).`;
          params.logs.push(lockMsg);
          const modKey =
            params.targetSide === 'attacker'
              ? 'attackerModifiers'
              : 'defenderModifiers';
          const chanKey =
            params.targetSide === 'attacker'
              ? 'attackerModifierChannels'
              : 'defenderModifierChannels';
          const curChan = nextArena[chanKey]?.[statKey];
          const curNet = nextArena[modKey]?.[statKey] ?? 0;
          params.outcomes?.push({
            side: params.targetSide,
            stat: statKey,
            delta,
            effectiveDelta: 0,
            changed: false,
            netValue: curNet,
            buff: curChan?.buff ?? (curNet > 0 ? curNet : 0),
            debuff: curChan?.debuff ?? (curNet < 0 ? curNet : 0),
            blocked: true,
            reasonIt: lockMsg,
          });
          continue;
        }
        if (hasBatonPassBoostLock && params.allowMasterOverride) {
          params.logs.push(
            `⚠️ Override Master: ${currentTarget.nickname} incrementa ${statKey} nonostante il vincolo Staffetta.`,
          );
        }
        const applied = applySingle(
          params.targetSide,
          statKey,
          piped.effectiveDelta,
          Boolean(params.stacking),
        );
        params.outcomes?.push({
          side: params.targetSide,
          stat: statKey,
          delta,
          effectiveDelta: piped.effectiveDelta,
          changed: applied.changed,
          netValue: applied.netValue,
          buff: applied.buff,
          debuff: applied.debuff,
          ...(piped.reasonIt ? { reasonIt: piped.reasonIt } : {}),
        });
        if (piped.reactiveStatBoost) {
          const boostRes = applySingle(
            params.targetSide,
            piped.reactiveStatBoost.stat,
            piped.reactiveStatBoost.delta,
            false,
          );
          currentTarget = {
            ...currentTarget,
            [piped.reactiveStatBoost.markFlag]: true,
          };
          params.outcomes?.push({
            side: params.targetSide,
            stat: piped.reactiveStatBoost.stat,
            delta: piped.reactiveStatBoost.delta,
            effectiveDelta: piped.reactiveStatBoost.delta,
            changed: boostRes.changed,
            netValue: boostRes.netValue,
            buff: boostRes.buff,
            debuff: boostRes.debuff,
          });
        }
      } else {
        const modKey =
          params.targetSide === 'attacker'
            ? 'attackerModifiers'
            : 'defenderModifiers';
        const chanKey =
          params.targetSide === 'attacker'
            ? 'attackerModifierChannels'
            : 'defenderModifierChannels';
        const curChan = nextArena[chanKey]?.[statKey];
        const curNet = nextArena[modKey]?.[statKey] ?? 0;
        params.outcomes?.push({
          side: params.targetSide,
          stat: statKey,
          delta,
          effectiveDelta: 0,
          changed: false,
          netValue: curNet,
          buff: curChan?.buff ?? (curNet > 0 ? curNet : 0),
          debuff: curChan?.debuff ?? (curNet < 0 ? curNet : 0),
          blocked: piped.blocked,
          ...(piped.reasonIt ? { reasonIt: piped.reasonIt } : {}),
        });
      }
    } else {
      const applied = applySingle(
        params.targetSide,
        statKey,
        delta,
        Boolean(params.stacking),
      );
      params.outcomes?.push({
        side: params.targetSide,
        stat: statKey,
        delta,
        effectiveDelta: delta,
        changed: applied.changed,
        netValue: applied.netValue,
        buff: applied.buff,
        debuff: applied.debuff,
      });
    }
  }

  return {
    arena: nextArena,
    ...(currentTarget && currentTarget !== params.targetPokemon
      ? { updatedTargetPokemon: currentTarget }
      : {}),
  };
}

export function applyStatDeltaMapWithAbilities(
  params: ApplyStatDeltaMapParams,
): ArenaState {
  const res = applyStatDeltaMapWithAbilitiesResult(params);
  if (res.updatedTargetPokemon) {
    if (params.onTargetPokemonUpdated) {
      params.onTargetPokemonUpdated(res.updatedTargetPokemon);
    } else if (params.targetPokemon) {
      const legacyTarget = params.targetPokemon as AbilityTrackedPokemon;
      if (res.updatedTargetPokemon.defiantTriggered) {
        legacyTarget.defiantTriggered = true;
      }
      if (res.updatedTargetPokemon.competitiveTriggered) {
        legacyTarget.competitiveTriggered = true;
      }
    }
  }
  return res.arena;
}

export function clearNegativeModifiers(
  arena: ArenaState,
  side: 'attacker' | 'defender',
  clearedChannels: Array<keyof StatModifiers>,
): ArenaState {
  if (clearedChannels.length === 0) return arena;
  const modKey =
    side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
  const chanKey =
    side === 'attacker'
      ? 'attackerModifierChannels'
      : 'defenderModifierChannels';
  const nextMods: StatModifiers = { ...(arena[modKey] ?? {}) };
  const nextChannels: DetailedStatModifiers = { ...(arena[chanKey] ?? {}) };
  for (const ch of clearedChannels) {
    const prevChan = nextChannels[ch];
    if (prevChan) {
      nextChannels[ch] = {
        ...prevChan,
        debuff: 0,
      };
      nextMods[ch] = prevChan.buff;
    } else if ((nextMods[ch] ?? 0) < 0) {
      nextMods[ch] = 0;
    }
  }
  return {
    ...arena,
    [modKey]: nextMods,
    [chanKey]: nextChannels,
  };
}

export interface ApplyEntryAbilityOptions {
  isTargetImmuneToIntimidate?: boolean;
  defenderAbilityIds?: string[];
  actorPokemon?: PokemonInstance;
  opponentPokemon?: PokemonInstance;
  opponentSpecies?: PokemonSpecies;
  speciesMap?: Record<string, PokemonSpecies>;
  opponentPokemonsByRef?: Record<string, PokemonInstance>;
  activePokemonsByRef?: Record<string, PokemonInstance>;
  targetAbilityIdsByRef?: Record<string, string[]>;
  immuneTargetRefIds?: string[];
  masterOverride?: boolean;
  stealItem?: boolean;
  itemsMap?: Record<string, import('../../types').ItemData>;
}

export function applyEntryAbilityPromptInArena(params: {
  arena: ArenaState;
  weather: WeatherId;
  promptId: string;
  options?: ApplyEntryAbilityOptions;
  now?: number;
}): {
  applied: boolean;
  prompt: PendingEntryAbilityPrompt | null;
  nextArena: ArenaState;
  nextWeather: WeatherId;
  updatedActorPokemon?: PokemonInstance;
  updatedOpponentPokemon?: PokemonInstance;
  updatedTerrainPokemons?: PokemonInstance[];
  affectedTargetRefIds?: string[];
  immuneTargetRefIds?: string[];
  logEntry?: CombatLogEntry;
} {
  const now = params.now ?? Date.now();
  const arena = normalizeArenaState(params.arena);
  const queue = normalizePendingEntryAbilities(arena.pendingEntryAbilities);
  const prompt = queue.find((p) => p.id === params.promptId) ?? null;
  if (!prompt) {
    return {
      applied: false,
      prompt: null,
      nextArena: arena,
      nextWeather: params.weather,
    };
  }

  const nextQueue = queue.filter((p) => p.id !== params.promptId);
  let nextWeather: WeatherId = params.weather;
  let nextArena: ArenaState = {
    ...arena,
    pendingEntryAbilities: nextQueue,
  };
  let updatedActorPokemon = params.options?.actorPokemon;
  const promptTargetRef =
    prompt.targetRefId ?? normalizeStringIdArray(prompt.targetRefIds)[0];
  let updatedOpponentPokemon =
    params.options?.opponentPokemon ??
    (promptTargetRef
      ? params.options?.opponentPokemonsByRef?.[promptTargetRef]
      : undefined);

  const sides = resolveBattleSides(arena);
  const actorSide: 'attacker' | 'defender' =
    prompt.combatantRefId === arena.attackerId ||
    sides.allySideIds.includes(prompt.combatantRefId)
      ? 'attacker'
      : prompt.combatantRefId === arena.defenderId ||
          sides.foeSideIds.includes(prompt.combatantRefId)
        ? 'defender'
        : prompt.side === 'attacker' || prompt.side === 'player'
          ? 'attacker'
          : 'defender';
  const targetSide: 'attacker' | 'defender' =
    actorSide === 'attacker' ? 'defender' : 'attacker';
  const actorModKey =
    actorSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
  const targetModKey =
    targetSide === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
  const actorChanKey =
    actorSide === 'attacker'
      ? 'attackerModifierChannels'
      : 'defenderModifierChannels';
  const targetChanKey =
    targetSide === 'attacker'
      ? 'attackerModifierChannels'
      : 'defenderModifierChannels';

  const resolved = resolveEntryAbilityApplication(prompt, {
    actor: updatedActorPokemon,
    opponent: updatedOpponentPokemon,
    opponentModifiers: arena[targetModKey],
    stealItem: params.options?.stealItem,
    itemsMap: params.options?.itemsMap,
    masterOverride: params.options?.masterOverride,
  });

  let affectedTargetRefIds: string[] | undefined;
  let immuneTargetRefIds: string[] | undefined;
  let updatedTerrainPokemons: PokemonInstance[] | undefined;
  const extraLogs: string[] = [];
  let logText = `✨ ${prompt.pokemonName} (${prompt.abilityNameIt}): ${resolved.logText || prompt.summaryIt || 'abilità d’ingresso applicata.'}`;

  const entryActivePokemons: PokemonInstance[] = [
    ...(updatedActorPokemon ? [updatedActorPokemon] : []),
    ...(updatedOpponentPokemon ? [updatedOpponentPokemon] : []),
    ...Object.values(params.options?.opponentPokemonsByRef ?? {}),
  ];

  if (
    (prompt.effectKind === 'weather' || prompt.effectKind === 'orichalcum-pulse') &&
    resolved.weather
  ) {
    const overwriteCheck = canOverwriteWeather(
      params.weather,
      resolved.weather,
      {
        masterOverride: params.options?.masterOverride,
        activePokemon: entryActivePokemons,
      },
    );
    if (!overwriteCheck.allowed) {
      logText = `⚠️ ${prompt.pokemonName} (${prompt.abilityNameIt}): ${overwriteCheck.reasonIt}`;
    } else {
      nextWeather = resolved.weather;
      const prevField = ensureBattlefield(
        nextArena.battlefield,
      ) as ExtremeWeatherBattlefieldState;
      const nextField: ExtremeWeatherBattlefieldState = {
        ...prevField,
        weatherRoundsLeft: resolved.weatherRounds ?? 0,
        extremeWeatherOwnerId: resolved.extremeWeatherOwnerId ?? null,
      };
      nextArena = {
        ...nextArena,
        battlefield: nextField,
      };
      const roundsTxt = resolved.weatherRounds ? ` (${resolved.weatherRounds} round)` : '';
      logText = `🌦️ ${prompt.pokemonName} (${prompt.abilityNameIt}): meteo impostato su ${resolved.weather}${roundsTxt}.`;
    }
  } else if (
    (prompt.effectKind === 'terrain' || prompt.effectKind === 'hadron-engine') &&
    resolved.terrain
  ) {
    const prevField = ensureBattlefield(nextArena.battlefield);
    const nextField: BattlefieldState = {
      ...prevField,
      terrain: resolved.terrain,
      terrainRoundsLeft: resolved.terrainRounds ?? 0,
    };
    if (resolved.terrain === 'grassy') {
      nextField.grassyTerrainOwnerSide = actorSide;
    } else {
      delete nextField.grassyTerrainOwnerSide;
    }
    nextArena = {
      ...nextArena,
      battlefield: nextField,
    };

    const speciesMap = params.options?.speciesMap;
    const terrainInputs: TerrainActivationCombatantInput[] = [];
    const seenIds = new Set<string>();
    const pushInput = (refId: string, mon: PokemonInstance | undefined) => {
      if (!mon || seenIds.has(mon.instanceId)) return;
      seenIds.add(mon.instanceId);
      const sp =
        speciesMap?.[mon.speciesId] ??
        (mon.instanceId === updatedOpponentPokemon?.instanceId
          ? params.options?.opponentSpecies
          : undefined);
      const transform =
        nextField.transformsByRefId?.[refId] ??
        (refId === nextArena.attackerId
          ? nextField.attackerTransform
          : refId === nextArena.defenderId
            ? nextField.defenderTransform
            : undefined);
      terrainInputs.push({
        refId,
        pokemon: mon,
        species: sp,
        activeTransform: transform,
        fieldContext: {
          opponents: entryActivePokemons.filter((m) => m.instanceId !== mon.instanceId),
          weather: nextWeather,
          masterOverride: params.options?.masterOverride,
        },
      });
    };
    pushInput(prompt.combatantRefId || (actorSide === 'attacker' ? nextArena.attackerId ?? 'actor' : nextArena.defenderId ?? 'actor'), updatedActorPokemon);
    pushInput(promptTargetRef || (targetSide === 'attacker' ? nextArena.attackerId ?? 'opponent' : nextArena.defenderId ?? 'opponent'), updatedOpponentPokemon);
    for (const [refId, mon] of Object.entries(params.options?.activePokemonsByRef ?? {})) {
      pushInput(refId, mon);
    }
    for (const [refId, mon] of Object.entries(params.options?.opponentPokemonsByRef ?? {})) {
      pushInput(refId, mon);
    }

    const terrainAct = applyTerrainActivationToCombatants(
      resolved.terrain,
      terrainInputs,
      { itemsMap: params.options?.itemsMap },
    );
    if (terrainAct.updatedList.length > 0) {
      updatedTerrainPokemons = terrainAct.updatedList;
      if (updatedActorPokemon) {
        const updatedActor = terrainAct.updatedList.find(
          (m) => m.instanceId === updatedActorPokemon!.instanceId,
        );
        if (updatedActor) updatedActorPokemon = updatedActor;
      }
      if (updatedOpponentPokemon) {
        const updatedOpp = terrainAct.updatedList.find(
          (m) => m.instanceId === updatedOpponentPokemon!.instanceId,
        );
        if (updatedOpp) updatedOpponentPokemon = updatedOpp;
      }
      extraLogs.push(...terrainAct.summariesIt);
    }

    const roundsTxt = resolved.terrainRounds ? ` (${resolved.terrainRounds} round)` : '';
    logText = `🌿 ${prompt.pokemonName} (${prompt.abilityNameIt}): campo impostato su ${resolved.terrain}${roundsTxt}.`;
  } else if (prompt.effectKind === 'intimidate') {
    const multiTargets = normalizeStringIdArray(prompt.targetRefIds);
    if (multiTargets.length >= 2) {
      const affected: string[] = [];
      const immune: string[] = [];
      const inverted: string[] = [];
      const reflected: string[] = [];
      const outcomeDetails: string[] = [];
      const immuneSet = new Set(params.options?.immuneTargetRefIds ?? []);
      const labelFor = (refId: string) =>
        params.options?.opponentPokemonsByRef?.[refId]?.nickname ?? refId;

      for (const refId of multiTargets) {
        const oppMon = params.options?.opponentPokemonsByRef?.[refId];
        const abilityIds =
          params.options?.targetAbilityIdsByRef?.[refId] ??
          (oppMon ? [getEffectiveAbilityId(oppMon)] : []);
        const autoImmune =
          abilityIds.length > 0 &&
          abilityIds.every((id) => isImmuneToIntimidate(id));
        if (immuneSet.has(refId) || autoImmune) {
          immune.push(refId);
          outcomeDetails.push(`${labelFor(refId)}: immune`);
          continue;
        }
        const evalTarget =
          oppMon ?? (abilityIds[0] ? { abilityId: abilityIds[0] } : undefined);
        const oppFieldCtx: AbilityFieldContext = {
          opponents: updatedActorPokemon ? [updatedActorPokemon] : [],
          allies: Object.entries(params.options?.opponentPokemonsByRef ?? {})
            .filter(([id]) => id !== refId)
            .map(([, mon]) => mon),
          weather: nextWeather,
        };
        if (evalTarget) {
          const piped = resolveStatChangeWithAbilities({
            target: evalTarget,
            source: updatedActorPokemon,
            stat: 'strength',
            delta: -1,
            isSelfInflicted: false,
            fieldContext: oppFieldCtx,
          });
          if (piped.reflectedToSource) {
            immune.push(refId);
            reflected.push(refId);
            nextArena = applyStatDeltaMapWithAbilities({
              arena: nextArena,
              targetSide: actorSide,
              targetPokemon: updatedActorPokemon,
              sourcePokemon: oppMon,
              changes: {
                [piped.reflectedToSource.stat]: piped.reflectedToSource.delta,
              },
              isSelfInflicted: false,
              logs: extraLogs,
              fieldContext: {
                opponents: oppMon ? [oppMon] : [],
                weather: nextWeather,
              },
              onTargetPokemonUpdated: (u) => {
                updatedActorPokemon = u;
              },
            });
            outcomeDetails.push(`${labelFor(refId)}: riflesso (Blindospecchio)`);
            continue;
          }
          if (piped.blocked || piped.effectiveDelta === 0) {
            immune.push(refId);
            outcomeDetails.push(
              `${labelFor(refId)}: bloccato${piped.reasonIt ? ` (${piped.reasonIt})` : ''}`,
            );
            continue;
          }
          if (piped.inverted || piped.effectiveDelta > 0) {
            affected.push(refId);
            inverted.push(refId);
            nextArena = applyStatDeltaMapWithAbilities({
              arena: nextArena,
              targetSide,
              targetPokemon: undefined,
              changes: { strength: piped.effectiveDelta },
              isSelfInflicted: false,
              logs: extraLogs,
            });
            outcomeDetails.push(
              `${labelFor(refId)}: +${piped.effectiveDelta} Forza (Inversione)`,
            );
            continue;
          }
          if (piped.reactiveStatBoost) {
            affected.push(refId);
            inverted.push(refId);
            nextArena = applyStatDeltaMapWithAbilities({
              arena: nextArena,
              targetSide,
              targetPokemon: undefined,
              changes: { strength: -1 },
              isSelfInflicted: false,
              logs: extraLogs,
            });
            nextArena = applyStatDeltaMapWithAbilities({
              arena: nextArena,
              targetSide,
              targetPokemon: undefined,
              changes: {
                [piped.reactiveStatBoost.stat]: piped.reactiveStatBoost.delta,
              },
              isSelfInflicted: true,
              logs: extraLogs,
            });
            if (oppMon) {
              (oppMon as AbilityTrackedPokemon)[
                piped.reactiveStatBoost.markFlag
              ] = true;
            }
            const boostLabel =
              piped.reactiveStatBoost.abilityId === 'agonismo'
                ? 'Agonismo (+2 Forza)'
                : 'Tenacia (+2 Speciale)';
            outcomeDetails.push(`${labelFor(refId)}: -1 Forza -> ${boostLabel}`);
            continue;
          }
        }
        affected.push(refId);
        outcomeDetails.push(`${labelFor(refId)}: -1 Forza`);
      }

      affectedTargetRefIds = affected;
      immuneTargetRefIds = immune;

      const standardAffected = affected.filter((id) => !inverted.includes(id));
      if (standardAffected.length > 0 && resolved.opponentStatChanges) {
        nextArena = applyStatDeltaMapWithAbilities({
          arena: nextArena,
          targetSide,
          targetPokemon: undefined,
          sourcePokemon: updatedActorPokemon,
          changes: resolved.opponentStatChanges,
          isSelfInflicted: false,
          logs: extraLogs,
        });
      }

      if (affected.length === 0 && reflected.length === 0) {
        logText = `🛡️ ${prompt.pokemonName} (${prompt.abilityNameIt}): tutti i bersagli sono immuni a Prepotenza (${immune.map(labelFor).join(', ')}).`;
      } else {
        const nextStr = nextArena[targetModKey]?.strength ?? 0;
        logText = `😠 ${prompt.pokemonName} (${prompt.abilityNameIt}): ${outcomeDetails.join(' • ')} (tot. lato ${nextStr}).`;
      }
    } else {
      const opponentAbilities =
        params.options?.defenderAbilityIds ??
        (updatedOpponentPokemon ? [getEffectiveAbilityId(updatedOpponentPokemon)] : []);
      const autoImmune =
        opponentAbilities.length > 0 &&
        opponentAbilities.every((id) => isImmuneToIntimidate(id));
      const isImmune = Boolean(params.options?.isTargetImmuneToIntimidate) || autoImmune;

      if (isImmune) {
        logText = `🛡️ ${prompt.pokemonName} (${prompt.abilityNameIt}): l'avversario è immune a Prepotenza.`;
      } else if (resolved.opponentStatChanges) {
        const evalTarget =
          updatedOpponentPokemon ??
          (opponentAbilities[0] ? { abilityId: opponentAbilities[0] } : undefined);
        const oppFieldCtx: AbilityFieldContext = {
          opponents: updatedActorPokemon ? [updatedActorPokemon] : [],
          weather: nextWeather,
        };
        const piped = evalTarget
          ? resolveStatChangeWithAbilities({
              target: evalTarget,
              source: updatedActorPokemon,
              stat: 'strength',
              delta: -1,
              isSelfInflicted: false,
              fieldContext: oppFieldCtx,
            })
          : null;

        nextArena = applyStatDeltaMapWithAbilities({
          arena: nextArena,
          targetSide,
          targetPokemon: updatedOpponentPokemon,
          sourcePokemon: updatedActorPokemon,
          changes: resolved.opponentStatChanges,
          isSelfInflicted: false,
          logs: extraLogs,
          fieldContext: oppFieldCtx,
          onTargetPokemonUpdated: (u) => {
            updatedOpponentPokemon = u;
          },
        });
        const nextStr = nextArena[targetModKey]?.strength ?? 0;
        const sideLabel = targetSide === 'attacker' ? 'Attaccante' : 'Difensore';
        if (piped?.reflectedToSource) {
          logText = `🛡️ ${prompt.pokemonName} (${prompt.abilityNameIt}): riduzione riflessa da Blindospecchio!`;
        } else if (piped?.blocked) {
          logText = `🛡️ ${prompt.pokemonName} (${prompt.abilityNameIt}): riduzione bloccata (${piped.reasonIt ?? 'abilità difensiva'}).`;
        } else if (piped?.inverted) {
          logText = `😠 ${prompt.pokemonName} (${prompt.abilityNameIt}): +${piped.effectiveDelta} Forza (Inversione) al lato ${sideLabel} (tot. ${nextStr}).`;
        } else {
          logText = `😠 ${prompt.pokemonName} (${prompt.abilityNameIt}): -1 Forza al lato ${sideLabel} (tot. ${nextStr}).`;
        }
      }
    }
  } else if (
    prompt.effectKind === 'download' ||
    prompt.effectKind === 'intrepid-sword' ||
    prompt.effectKind === 'dauntless-shield'
  ) {
    if (resolved.selfStatChanges) {
      nextArena = applyStatDeltaMapWithAbilities({
        arena: nextArena,
        targetSide: actorSide,
        targetPokemon: updatedActorPokemon,
        changes: resolved.selfStatChanges,
        isSelfInflicted: true,
        logs: extraLogs,
      });
    }
  } else if (prompt.effectKind === 'pressure') {
    if (updatedOpponentPokemon && (resolved.opponentWillLoss ?? 0) > 0) {
      const loss = resolved.opponentWillLoss ?? 0;
      updatedOpponentPokemon = {
        ...updatedOpponentPokemon,
        currentWill: Math.max(0, updatedOpponentPokemon.currentWill - loss),
      };
      logText = `👁️ ${prompt.pokemonName} (${prompt.abilityNameIt}): ${updatedOpponentPokemon.nickname} perde ${loss} Volontà.`;
    }
  } else if (prompt.effectKind === 'frisk') {
    if (resolved.stolenItemId) {
      if (resolved.updatedActor) {
        updatedActorPokemon = resolved.updatedActor;
      }
      if (resolved.updatedOpponent) {
        updatedOpponentPokemon = resolved.updatedOpponent;
      }
      logText = `🔍 ${resolved.logText}`;
    } else {
      const itemId = resolved.revealedItemId ?? updatedOpponentPokemon?.heldItem;
      logText = params.options?.stealItem
        ? `🔍 ${resolved.logText}`
        : itemId
          ? `🔍 ${prompt.pokemonName} (${prompt.abilityNameIt}): rivela lo strumento tenuto "${itemId}"!`
          : `🔍 ${prompt.pokemonName} (${prompt.abilityNameIt}): l'avversario non tiene alcuno strumento.`;
    }
  } else if (prompt.effectKind === 'trace') {
    if (updatedActorPokemon && resolved.setVolatileAbilityId) {
      updatedActorPokemon = {
        ...updatedActorPokemon,
        volatileAbilityId: resolved.setVolatileAbilityId,
      };
      logText = `🪞 ${prompt.pokemonName} (${prompt.abilityNameIt}): copia "${resolved.setVolatileAbilityId}" (abilità volatile).`;
    }
  } else if (prompt.effectKind === 'imposter') {
    const opp = updatedOpponentPokemon;
    const oppSpecies =
      params.options?.opponentSpecies ??
      (opp && params.options?.speciesMap
        ? params.options.speciesMap[opp.speciesId]
        : undefined);
    const copiedTargetChannels = cloneModifierChannels(arena[targetChanKey]);

    if (updatedActorPokemon && opp && oppSpecies) {
      const tr = applyTransformToPokemon({
        actor: updatedActorPokemon,
        target: opp,
        targetSpecies: oppSpecies,
        targetModifiers: arena[targetModKey],
      });
      if (tr.ok) {
        updatedActorPokemon = tr.updatedActor;
        nextArena = {
          ...nextArena,
          ...(tr.copiedModifiers
            ? { [actorModKey]: { ...tr.copiedModifiers } }
            : {}),
          [actorChanKey]: copiedTargetChannels,
        };
      }
      logText = `🧬 ${prompt.pokemonName} (${prompt.abilityNameIt}): ${tr.noteIt}`;
    } else if (updatedActorPokemon && opp && !updatedActorPokemon.transformedState) {
      if ((opp.substituteHp ?? 0) > 0) {
        logText = `🧬 ${prompt.pokemonName} (${prompt.abilityNameIt}): Trasformazione fallisce: ${opp.nickname} è protetto da un Sostituto.`;
      } else if (opp.transformedState) {
        logText = `🧬 ${prompt.pokemonName} (${prompt.abilityNameIt}): Trasformazione fallisce: ${opp.nickname} è già trasformato.`;
      } else {
        const copiedAbilityId = getEffectiveAbilityId(opp) || undefined;
        const fallbackSnapshot: PokemonTransformSnapshot = {
          copiedSpeciesId: opp.speciesId,
          copiedName: opp.nickname || opp.speciesId,
          copiedTypes: opp.teraType ? [opp.teraType] : [],
          ...(copiedAbilityId ? { copiedAbilityId } : {}),
          originalSpeciesId: updatedActorPokemon.speciesId,
          originalAbilityId: updatedActorPokemon.abilityId,
          originalMoves: [...updatedActorPokemon.knownMoveIds],
          originalAttributes: { ...updatedActorPokemon.attributes },
        };
        const snapshotAttrs =
          resolved.transformSnapshot?.attributes ?? opp.attributes;
        const snapshotMoves =
          resolved.transformSnapshot?.knownMoveIds ?? opp.knownMoveIds;
        const nextVolatileAbility =
          resolved.transformSnapshot?.volatileAbilityId ?? copiedAbilityId;
        updatedActorPokemon = {
          ...updatedActorPokemon,
          speciesId: opp.speciesId,
          attributes: {
            ...snapshotAttrs,
            vitality: updatedActorPokemon.attributes.vitality,
          },
          knownMoveIds: [...snapshotMoves],
          ...(nextVolatileAbility
            ? { volatileAbilityId: nextVolatileAbility }
            : {}),
          transformedState: fallbackSnapshot,
        };
        nextArena = {
          ...nextArena,
          [actorModKey]: {
            ...(resolved.transformSnapshot?.modifiers ?? arena[targetModKey] ?? {}),
          },
          [actorChanKey]: copiedTargetChannels,
        };
        logText = `🧬 ${prompt.pokemonName} (${prompt.abilityNameIt}): si trasforma in ${fallbackSnapshot.copiedName} copiando statistiche, mosse e modificatori dell'avversario!`;
      }
    }
  }

  if (extraLogs.length > 0) {
    logText = `${logText} (${extraLogs.join(' • ')})`;
  }

  const logEntry = makeLocalLogEntry(nextArena.round, 'status', logText, now);
  nextArena = {
    ...nextArena,
    combatLog: [logEntry, ...(nextArena.combatLog ?? [])].slice(0, 40),
  };

  return {
    applied: true,
    prompt,
    nextArena,
    nextWeather,
    updatedActorPokemon,
    updatedOpponentPokemon,
    ...(updatedTerrainPokemons !== undefined ? { updatedTerrainPokemons } : {}),
    ...(affectedTargetRefIds !== undefined ? { affectedTargetRefIds } : {}),
    ...(immuneTargetRefIds !== undefined ? { immuneTargetRefIds } : {}),
    logEntry,
  };
}

export function applyEnqueueEntryAbilityPromptsInRoomDoc(
  roomDoc: RoomDocument,
  incoming: PendingEntryAbilityPrompt | readonly PendingEntryAbilityPrompt[],
  now: number = Date.now(),
): {
  nextQueue: PendingEntryAbilityPrompt[];
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const nextQueue = enqueueEntryAbilityPrompts(
    normalizedDoc.arena.pendingEntryAbilities,
    incoming,
  );
  return {
    nextQueue,
    firestoreFields: stripUndefined({
      'arena.pendingEntryAbilities': nextQueue,
      updatedAt: now,
    }),
  };
}

export function applyDismissEntryAbilityPromptInRoomDoc(
  roomDoc: RoomDocument,
  promptId: string,
  now: number = Date.now(),
): {
  nextQueue: PendingEntryAbilityPrompt[];
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const nextQueue = dismissEntryAbilityPromptInList(
    normalizedDoc.arena.pendingEntryAbilities,
    promptId,
  );
  return {
    nextQueue,
    firestoreFields: stripUndefined({
      'arena.pendingEntryAbilities': nextQueue,
      updatedAt: now,
    }),
  };
}

export function applyEntryAbilityPromptInRoomDoc(
  roomDoc: RoomDocument,
  promptId: string,
  options?: ApplyEntryAbilityOptions,
  now: number = Date.now(),
): {
  applied: boolean;
  prompt: PendingEntryAbilityPrompt | null;
  nextArena: ArenaState;
  nextWeather: WeatherId;
  updatedActorPokemon?: PokemonInstance;
  updatedOpponentPokemon?: PokemonInstance;
  affectedTargetRefIds?: string[];
  immuneTargetRefIds?: string[];
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const prompt = (normalizedDoc.arena.pendingEntryAbilities ?? []).find(
    (p) => p.id === promptId,
  );

  let resolvedOptions: ApplyEntryAbilityOptions = { ...(options ?? {}) };
  if (prompt) {
    const sides = resolveBattleSides(normalizedDoc.arena);
    const isActorAttacker =
      prompt.combatantRefId === normalizedDoc.arena.attackerId ||
      sides.allySideIds.includes(prompt.combatantRefId)
        ? true
        : prompt.combatantRefId === normalizedDoc.arena.defenderId ||
            sides.foeSideIds.includes(prompt.combatantRefId)
          ? false
          : prompt.side === 'attacker' || prompt.side === 'player';
    const primaryActorRef = isActorAttacker
      ? normalizedDoc.arena.attackerId
      : normalizedDoc.arena.defenderId;
    const primaryTargetRef = isActorAttacker
      ? normalizedDoc.arena.defenderId
      : normalizedDoc.arena.attackerId;
    const multiTargets = normalizeStringIdArray(prompt.targetRefIds);
    const actorRef = prompt.combatantRefId || primaryActorRef;
    const targetRef = prompt.targetRefId || multiTargets[0] || primaryTargetRef;
    const combatants = buildRoomCombatants(normalizedDoc, '');
    if (!resolvedOptions.actorPokemon) {
      const actor =
        (actorRef ? resolveRoomCombatant(combatants, actorRef) : null) ??
        (primaryActorRef && primaryActorRef !== actorRef
          ? resolveRoomCombatant(combatants, primaryActorRef)
          : null);
      if (actor) resolvedOptions.actorPokemon = actor.pokemon;
    }
    if (!resolvedOptions.opponentPokemon) {
      const opp =
        (targetRef ? resolveRoomCombatant(combatants, targetRef) : null) ??
        (primaryTargetRef && primaryTargetRef !== targetRef
          ? resolveRoomCombatant(combatants, primaryTargetRef)
          : null);
      if (opp) resolvedOptions.opponentPokemon = opp.pokemon;
    }
    if (
      !resolvedOptions.opponentSpecies &&
      resolvedOptions.speciesMap &&
      resolvedOptions.opponentPokemon
    ) {
      resolvedOptions.opponentSpecies =
        resolvedOptions.speciesMap[resolvedOptions.opponentPokemon.speciesId];
    }
    if (
      prompt.effectKind === 'terrain' ||
      prompt.effectKind === 'hadron-engine'
    ) {
      const activePokemonsByRef: Record<string, PokemonInstance> = {
        ...(resolvedOptions.activePokemonsByRef ?? {}),
      };
      for (const refId of sides.allActiveIds) {
        if (!activePokemonsByRef[refId]) {
          const found = resolveRoomCombatant(combatants, refId);
          if (found) activePokemonsByRef[refId] = found.pokemon;
        }
      }
      resolvedOptions = {
        ...resolvedOptions,
        activePokemonsByRef,
      };
    }
    if (prompt.effectKind === 'intimidate' && multiTargets.length >= 2) {
      const opponentPokemonsByRef: Record<string, PokemonInstance> = {
        ...(resolvedOptions.opponentPokemonsByRef ?? {}),
      };
      const targetAbilityIdsByRef: Record<string, string[]> = {
        ...(resolvedOptions.targetAbilityIdsByRef ?? {}),
      };
      for (const refId of multiTargets) {
        if (!opponentPokemonsByRef[refId]) {
          const found = resolveRoomCombatant(combatants, refId);
          if (found) opponentPokemonsByRef[refId] = found.pokemon;
        }
        if (!targetAbilityIdsByRef[refId] && opponentPokemonsByRef[refId]) {
          targetAbilityIdsByRef[refId] = [
            getEffectiveAbilityId(opponentPokemonsByRef[refId]),
          ];
        }
      }
      resolvedOptions = {
        ...resolvedOptions,
        opponentPokemonsByRef,
        targetAbilityIdsByRef,
      };
    } else if (
      prompt.effectKind === 'intimidate' &&
      resolvedOptions.isTargetImmuneToIntimidate === undefined &&
      resolvedOptions.defenderAbilityIds === undefined &&
      resolvedOptions.opponentPokemon
    ) {
      resolvedOptions.defenderAbilityIds = [
        getEffectiveAbilityId(resolvedOptions.opponentPokemon),
      ];
    }
  }

  const res = applyEntryAbilityPromptInArena({
    arena: normalizedDoc.arena,
    weather: normalizedDoc.weather,
    promptId,
    options: resolvedOptions,
    now,
  });

  if (!res.applied) {
    return {
      applied: false,
      prompt: null,
      nextArena: res.nextArena,
      nextWeather: res.nextWeather,
      firestoreFields: {},
    };
  }

  const updatedEntries: ScopedPokemonSyncEntry[] = [];
  const seenScopedKeys = new Set<string>();
  const pushUpdated = (entry: ScopedPokemonSyncEntry | null) => {
    if (!entry) return;
    const key = getScopedSyncEntryKey(entry);
    if (seenScopedKeys.has(key)) return;
    seenScopedKeys.add(key);
    updatedEntries.push(entry);
  };
  const resolvedActorRef =
    prompt?.combatantRefId ||
    (prompt?.side === 'defender'
      ? normalizedDoc.arena.defenderId
      : normalizedDoc.arena.attackerId);
  const resolvedTargetRef =
    prompt?.targetRefId ||
    normalizeStringIdArray(prompt?.targetRefIds)[0] ||
    (prompt?.side === 'defender'
      ? normalizedDoc.arena.attackerId
      : normalizedDoc.arena.defenderId);
  const activeTerrainRefs = [
    resolvedActorRef,
    resolvedTargetRef,
    ...Object.keys(resolvedOptions.activePokemonsByRef ?? {}),
    ...Object.keys(resolvedOptions.opponentPokemonsByRef ?? {}),
  ];
  if (
    res.updatedActorPokemon &&
    res.updatedActorPokemon !== resolvedOptions.actorPokemon
  ) {
    pushUpdated(
      scopedSyncEntryFromRefId(resolvedActorRef, res.updatedActorPokemon) ??
        resolveScopedSyncEntryInRoomDoc(
          normalizedDoc,
          res.updatedActorPokemon,
          activeTerrainRefs,
          seenScopedKeys,
        ),
    );
  }
  if (
    res.updatedOpponentPokemon &&
    res.updatedOpponentPokemon !== resolvedOptions.opponentPokemon
  ) {
    pushUpdated(
      scopedSyncEntryFromRefId(resolvedTargetRef, res.updatedOpponentPokemon) ??
        resolveScopedSyncEntryInRoomDoc(
          normalizedDoc,
          res.updatedOpponentPokemon,
          activeTerrainRefs,
          seenScopedKeys,
        ),
    );
  }
  for (const mon of res.updatedTerrainPokemons ?? []) {
    pushUpdated(
      resolveScopedSyncEntryInRoomDoc(
        normalizedDoc,
        mon,
        activeTerrainRefs,
        seenScopedKeys,
      ),
    );
  }
  const syncRes =
    updatedEntries.length > 0
      ? syncPokemonsAcrossRoomDoc(
          normalizedDoc,
          updatedEntries,
          generatePatchId(),
          now,
        )
      : { firestoreFields: {} };

  return {
    applied: true,
    prompt: res.prompt,
    nextArena: res.nextArena,
    nextWeather: res.nextWeather,
    updatedActorPokemon: res.updatedActorPokemon,
    updatedOpponentPokemon: res.updatedOpponentPokemon,
    ...(res.affectedTargetRefIds !== undefined
      ? { affectedTargetRefIds: res.affectedTargetRefIds }
      : {}),
    ...(res.immuneTargetRefIds !== undefined
      ? { immuneTargetRefIds: res.immuneTargetRefIds }
      : {}),
    firestoreFields: stripUndefined({
      ...syncRes.firestoreFields,
      arena: res.nextArena,
      weather: res.nextWeather,
      updatedAt: now,
    }),
  };
}
