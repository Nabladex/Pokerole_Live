import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  calculateDerivedStats,
  clearSwitchResetVolatiles,
  detectEntryAbilityPrompt,
  getEffectiveAbilityId,
  removeCombatantFromTracker,
  revertMegaEvolution,
  upsertCombatantInTracker,
} from '../../engine';
import { isHeldItemActive } from '../../engine/heldItems';
import {
  detectMultiEntryAbilities,
  getFoesOf,
  resolveBattleSides,
  syncBattlefieldSides,
} from '../../engine/multiBattle';
import {
  type BattleFormationPayload,
  type CompleteBattleWithRewardsPayload,
} from '../../services/roomHelpers';
import {
  type BattleFormat,
  type BattleSide,
  type ActiveTransformation,
  type DetailedStatModifiers,
  type PendingEntryAbilityPrompt,
  type PokemonInstance,
  type StatModifiers,
  type TurnTrackerState,
} from '../../types';
import { useI18n } from '../../i18n';
import type { ArenaDerivedState } from './useArenaDerivedState';
import type { useArenaCaptureAndEscape } from './useArenaCaptureAndEscape';
import type { useArenaTurnTracker } from './useArenaTurnTracker';

export interface ArenaAutoSeenSyncParams {
  battleStatus: string | undefined;
  activeArenaSpeciesIds: readonly string[];
  isLive: boolean;
  isRoomMaster: boolean;
  roomCode: string | null | undefined;
  roomPlayers:
    | Record<string, { pokedex?: { seenSpeciesIds?: readonly string[] } } | undefined>
    | null
    | undefined;
  localSeenSpeciesIds: readonly string[] | undefined;
  seenPokedexSession: Set<string>;
  markRoomPokedexSeen: (
    speciesIds: readonly string[],
    targetPlayerId?: string | 'all',
  ) => unknown;
  markLocalPokedexSeen: (speciesIds: readonly string[]) => void;
}

export function syncArenaAutoSeenPokedex({
  battleStatus,
  activeArenaSpeciesIds,
  isLive,
  isRoomMaster,
  roomCode,
  roomPlayers,
  localSeenSpeciesIds,
  seenPokedexSession,
  markRoomPokedexSeen,
  markLocalPokedexSeen,
}: ArenaAutoSeenSyncParams): string[] {
  if (battleStatus !== 'active' || activeArenaSpeciesIds.length === 0) {
    return [];
  }

  if (isLive) {
    if (!isRoomMaster) return [];
    const players = roomPlayers ?? {};
    const playerIds = Object.keys(players);
    if (playerIds.length === 0) return [];

    const scopeKey = `live:${roomCode ?? ''}`;
    const playerSeenSets = new Map<string, Set<string>>();
    for (const pid of playerIds) {
      playerSeenSets.set(
        pid,
        new Set<string>(players[pid]?.pokedex?.seenSpeciesIds ?? []),
      );
    }

    const toMark: string[] = [];
    for (const speciesId of activeArenaSpeciesIds) {
      let needsMark = false;
      for (const pid of playerIds) {
        const refKey = `${scopeKey}:${pid}:${speciesId}`;
        if (seenPokedexSession.has(refKey)) continue;
        seenPokedexSession.add(refKey);
        if (!playerSeenSets.get(pid)?.has(speciesId)) {
          needsMark = true;
        }
      }
      if (needsMark) {
        toMark.push(speciesId);
      }
    }

    if (toMark.length > 0) {
      void markRoomPokedexSeen(toMark, 'all');
    }
    return toMark;
  }

  const knownLocalSeen = new Set<string>(localSeenSpeciesIds ?? []);
  const toMark: string[] = [];
  for (const speciesId of activeArenaSpeciesIds) {
    const refKey = `local:${speciesId}`;
    if (seenPokedexSession.has(refKey)) continue;
    if (knownLocalSeen.has(speciesId)) {
      seenPokedexSession.add(refKey);
      continue;
    }
    seenPokedexSession.add(refKey);
    toMark.push(speciesId);
  }

  if (toMark.length > 0) {
    markLocalPokedexSeen(toMark);
  }
  return toMark;
}

export interface UseArenaFieldAndSessionParams {
  derived: ArenaDerivedState;
  startBattleRollInitiatives: ReturnType<typeof useArenaTurnTracker>['handleStartBattleRollInitiatives'];
  buildTurnCombatantInput: ReturnType<typeof useArenaTurnTracker>['buildTurnCombatantInput'];
  buildHpByRefId?: ReturnType<typeof useArenaTurnTracker>['buildHpByRefId'];
  syncTurnTrackerUpdate: ReturnType<typeof useArenaTurnTracker>['syncTurnTrackerUpdate'];
  setLastWildEscapeResult: ReturnType<typeof useArenaCaptureAndEscape>['setLastWildEscapeResult'];
  setBallFetchMsg: ReturnType<typeof useArenaCaptureAndEscape>['setBallFetchMsg'];
  setAddedCaughtMsg: ReturnType<typeof useArenaCaptureAndEscape>['setAddedCaughtMsg'];
}

export function useArenaFieldAndSession({
  derived,
  startBattleRollInitiatives,
  buildTurnCombatantInput,
  buildHpByRefId,
  setLastWildEscapeResult,
  setBallFetchMsg,
  setAddedCaughtMsg,
}: UseArenaFieldAndSessionParams) {
  const { t } = useI18n();
  const {
    data,
    trainer,
    activeDefenseMode,
    switchArenaActiveSlots,
    swapArenaCombatants,
    updateArenaBattlefield,
    resetArenaEncounter,
    setArenaBattleFormation,
    enqueueEntryAbilityPrompts,
    applyEntryAbilityPrompt,
    dismissEntryAbilityPrompt,
    completeBattleWithRewards,
    markLocalPokedexSeen,
    roomCode,
    roomPlayers,
    switchRoomArenaSlots,
    swapRoomCombatants,
    resetRoomEncounter,
    setRoomBattleFormation,
    enqueueRoomEntryAbilityPrompts,
    applyRoomEntryAbilityPrompt,
    dismissRoomEntryAbilityPrompt,
    completeRoomBattleWithRewards,
    updateRoomBattlefield,
    markRoomPokedexSeen,
    isLive,
    isRoomMaster,
    activeWeather,
    activeArena,
    activeBattlefield,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    trickRoomActive,
    activeTurnTracker,
    isTrackerAutoCounting,
    pendingEntryAbilities,
    setDismissedVictoryKey,
    setVictoryFormOverrides,
    setLastCapturedWildInfo,
    setSceneIgnoredPain,
    setAccuracyResult,
    setReactionResult,
    setDamageResult,
    setDamageAppliedForRoll,
    setEffectsAppliedForRoll,
    setPostMoveAppliedForRoll,
    setHitResolved,
    setWillSpentForRoll,
    setSkipTwoTurnCharge,
    setOverrideOutOfRange,
    setPendingPivotSwitch,
    setPendingEmergencyPivot,
    setUseZMoveNext,
    setThrowRollResult,
    setCaptureResult,
    effectiveSceneIgnoredPain,
    attackerIgnoredPain,
    manualTargetIds,
    setManualTargetIds,
    setAddAllyRefId,
    setAddFoeRefId,
    setMultiKoSelections,
    setActionIncrementedForRoll,
    setLastMultiHitSummary,
    combatantsById,
    battleSides,
    clashAppliedRef,
    setClashDamageApplied,
    resolvedMoveTargets,
    attackerDerived,
    mutateCombatantPokemon,
    logCombatEvent,
    restoreIceFaceOnHail,
    patchLiveBattle,
    resolveCombatantByRef,
  } = derived;

  const seenPokedexSessionRef = useRef<Set<string>>(new Set());
  const victoryInFlightRef = useRef(false);
  const entryAbilityInFlightRef = useRef(false);
  const [victoryBusy, setVictoryBusy] = useState(false);
  const [entryAbilityBusyId, setEntryAbilityBusyId] = useState<string | null>(null);
  const activeArenaSpeciesIds = useMemo(() => {
    const ids = new Set<string>();
    const addMonSpecies = (mon: PokemonInstance | null | undefined) => {
      if (!mon) return;
      if (mon.speciesId) ids.add(mon.speciesId);
      if (mon.transformedState?.originalSpeciesId) {
        ids.add(mon.transformedState.originalSpeciesId);
      }
    };
    addMonSpecies(attacker);
    addMonSpecies(defender);
    for (const refId of battleSides.allActiveIds) {
      addMonSpecies(combatantsById[refId]);
    }
    return Array.from(ids).sort();
  }, [attacker, defender, battleSides.allActiveIds, combatantsById]);

  const activeArenaSpeciesKey = activeArenaSpeciesIds.join('|');
  const masterRoomPlayers = isLive && isRoomMaster ? roomPlayers : undefined;

  useEffect(() => {
    syncArenaAutoSeenPokedex({
      battleStatus: activeArena.battleStatus,
      activeArenaSpeciesIds,
      isLive,
      isRoomMaster,
      roomCode,
      roomPlayers: masterRoomPlayers,
      localSeenSpeciesIds: trainer.pokedex?.seenSpeciesIds,
      seenPokedexSession: seenPokedexSessionRef.current,
      markRoomPokedexSeen,
      markLocalPokedexSeen,
    });
  }, [
    activeArena.battleStatus,
    activeArenaSpeciesKey,
    activeArenaSpeciesIds,
    isLive,
    isRoomMaster,
    roomCode,
    masterRoomPlayers,
    trainer.pokedex?.seenSpeciesIds,
    markLocalPokedexSeen,
    markRoomPokedexSeen,
  ]);


  const handleStartBattleRollInitiatives = () => {
    if (startBattleRollInitiatives()) {
      setLastWildEscapeResult(null);
    }
  };

  const enqueueDetectedEntryAbilities = (
    candidates: Array<{
      refId: string;
      pokemon: PokemonInstance;
      side: 'attacker' | 'defender' | 'player' | 'foe';
      opponentAbilityIds?: string[];
      opponentRefId?: string;
      opponentPokemon?: PokemonInstance | null;
      opponentDerived?: {
        effectiveDefense: number;
        effectiveSpDefense: number;
      } | null;
    }>,
  ) => {
    const prompts: PendingEntryAbilityPrompt[] = [];
    for (const c of candidates) {
      const oppIds =
        c.opponentAbilityIds ??
        (c.opponentPokemon
          ? [getEffectiveAbilityId(c.opponentPokemon)].filter(Boolean)
          : undefined);
      const prompt = detectEntryAbilityPrompt({
        combatantRefId: c.refId,
        pokemonId: c.pokemon.instanceId,
        pokemonName: c.pokemon.nickname,
        side: c.side,
        abilityId: c.pokemon.abilityId,
        volatileAbilityId: c.pokemon.volatileAbilityId,
        heldItemId: isHeldItemActive(c.pokemon) ? c.pokemon.heldItem : undefined,
        currentWeather: activeWeather,
        currentTerrain: activeBattlefield.terrain,
        opponentAbilityIds: oppIds,
        opponentEffectiveDefense: c.opponentDerived?.effectiveDefense,
        opponentEffectiveSpDefense: c.opponentDerived?.effectiveSpDefense,
        opponentHeldItem: c.opponentPokemon?.heldItem,
        opponentItemKnockedOff: c.opponentPokemon?.itemKnockedOff,
        opponentCurrentWill: c.opponentPokemon?.currentWill,
        opponentRefId: c.opponentRefId,
        opponentHasSubstitute: Boolean(
          c.opponentPokemon?.substituteHp && c.opponentPokemon.substituteHp > 0,
        ),
        opponentIsTransformed: Boolean(c.opponentPokemon?.transformedState),
      });
      if (prompt) prompts.push(prompt);
    }
    if (prompts.length === 0) return;
    if (isLive) {
      void enqueueRoomEntryAbilityPrompts(prompts);
    } else {
      enqueueEntryAbilityPrompts(prompts);
    }
  };

  const handleApplyPendingEntryAbility = async (promptId: string) => {
    if (entryAbilityInFlightRef.current) return;
    entryAbilityInFlightRef.current = true;
    setEntryAbilityBusyId(promptId);
    try {
      const prompt = pendingEntryAbilities.find((p) => p.id === promptId);
      const actorMon = prompt ? resolveCombatantByRef(prompt.combatantRefId) : null;
      const oppRef =
        prompt?.targetRefId ??
        (prompt?.side === 'attacker' || prompt?.side === 'player'
          ? defenderRefId
          : attackerRefId);
      const oppMon = oppRef ? resolveCombatantByRef(oppRef) : null;
      const oppSp = oppMon ? data.speciesMap[oppMon.speciesId] : undefined;
      const applyOptions = {
        ...(actorMon ? { actorPokemon: actorMon } : {}),
        ...(oppMon ? { opponentPokemon: oppMon } : {}),
        ...(oppSp ? { opponentSpecies: oppSp } : {}),
      };
      let wasApplied = false;
      if (isLive) {
        const res = await applyRoomEntryAbilityPrompt(promptId, applyOptions);
        wasApplied = Boolean(res?.applied);
      } else {
        wasApplied = Boolean(applyEntryAbilityPrompt(promptId, applyOptions));
      }
      if (!wasApplied) return;
      if (prompt?.weather === 'hail') {
        restoreIceFaceOnHail();
      }
    } finally {
      entryAbilityInFlightRef.current = false;
      setEntryAbilityBusyId(null);
    }
  };

  const handleDismissPendingEntryAbility = (promptId: string) => {
    if (isLive) {
      void dismissRoomEntryAbilityPrompt(promptId);
    } else {
      dismissEntryAbilityPrompt(promptId);
    }
  };


  const handleCompleteBattleWithRewards = async (
    payload: CompleteBattleWithRewardsPayload,
    victoryKeyToDismiss?: string | null,
  ) => {
    if (victoryInFlightRef.current) return;
    victoryInFlightRef.current = true;
    setVictoryBusy(true);
    try {
      if (isLive) {
        await completeRoomBattleWithRewards(payload);
      } else {
        completeBattleWithRewards(payload);
      }
      resetAllArenaTransientState();
      if (victoryKeyToDismiss) {
        setDismissedVictoryKey(victoryKeyToDismiss);
      }
    } finally {
      victoryInFlightRef.current = false;
      setVictoryBusy(false);
    }
  };

  // --- Blocco 2.4-C: Handlers Schieramenti 2v2/Orda, Reazioni Parallele & Subentro Multi-KO ---
  const commitBattleFormation = (payload: BattleFormationPayload) => {
    if (isLive) {
      void setRoomBattleFormation(payload);
    } else {
      setArenaBattleFormation(payload);
    }
  };

  const handleChangeBattleFormat = (nextFormat: BattleFormat) => {
    const nextAllies =
      battleSides.allySideIds.length > 0
        ? battleSides.allySideIds
        : attackerRefId
          ? [attackerRefId]
          : [];
    const nextFoes =
      battleSides.foeSideIds.length > 0
        ? battleSides.foeSideIds
        : defenderRefId
          ? [defenderRefId]
          : [];
    const formatLabel =
      nextFormat === '1v1'
        ? '1v1'
        : nextFormat === '2v2'
          ? '2v2'
          : t('arena.field.formatHorde');
    setManualTargetIds(undefined);
    commitBattleFormation({
      allySideIds: nextAllies,
      foeSideIds: nextFoes,
      battleFormat: nextFormat,
      attackerId: attackerRefId,
      defenderId: defenderRefId,
      logEntry: {
        kind: 'info',
        text: t('arena.field.formatChangedLog', { format: formatLabel }),
      },
    });
  };

  const handleAddSlotToSide = (side: BattleSide, refId: string) => {
    if (!refId) return;
    const pkmn = resolveCombatantByRef(refId);
    if (!pkmn) return;
    const maxSlots = side === 'ally' ? 4 : 5;
    const currentSideIds =
      side === 'ally' ? battleSides.allySideIds : battleSides.foeSideIds;
    if (currentSideIds.includes(refId) || currentSideIds.length >= maxSlots) {
      return;
    }

    const nextAllies =
      side === 'ally'
        ? [...battleSides.allySideIds, refId]
        : [...battleSides.allySideIds];
    const nextFoes =
      side === 'foe'
        ? [...battleSides.foeSideIds, refId]
        : [...battleSides.foeSideIds];
    const maxSideLen = Math.max(nextAllies.length, nextFoes.length);
    const nextFormat: BattleFormat =
      maxSideLen >= 3
        ? 'horde'
        : maxSideLen === 2
          ? battleSides.format === 'horde'
            ? 'horde'
            : '2v2'
          : battleSides.format;

    let nextTracker: TurnTrackerState | undefined;
    if (activeTurnTracker.active) {
      const input = buildTurnCombatantInput(refId);
      if (input) {
        nextTracker = upsertCombatantInTracker(activeTurnTracker, input, {
          trickRoomActive,
        });
      }
    }

    const nextSides = resolveBattleSides({
      attackerId: attackerRefId ?? nextAllies[0] ?? null,
      defenderId: defenderRefId ?? nextFoes[0] ?? null,
      battlefield: syncBattlefieldSides(
        activeBattlefield,
        nextAllies,
        nextFoes,
        nextFormat,
      ),
    });

    const newEntryPrompts = detectMultiEntryAbilities({
      enteringCombatants: [
        {
          refId,
          pokemon: pkmn,
          side: side === 'ally' ? 'player' : 'foe',
        },
      ],
      sides: nextSides,
      combatantsById: { ...combatantsById, [refId]: pkmn },
      speciesById: data.speciesMap,
      activeBattlefield: {
        terrain: activeBattlefield.terrain,
        weather: activeWeather,
      },
      itemsById: data.itemsMap,
    });

    const mergedEntryPrompts =
      newEntryPrompts.length > 0
        ? [
            ...pendingEntryAbilities,
            ...newEntryPrompts.filter(
              (p) => !pendingEntryAbilities.some((e) => e.id === p.id),
            ),
          ]
        : undefined;

    if (side === 'ally') setAddAllyRefId('');
    else setAddFoeRefId('');
    setManualTargetIds(undefined);

    commitBattleFormation({
      allySideIds: nextAllies,
      foeSideIds: nextFoes,
      battleFormat: nextFormat,
      attackerId: attackerRefId ?? nextAllies[0] ?? null,
      defenderId: defenderRefId ?? nextFoes[0] ?? null,
      ...(nextTracker ? { turnTracker: nextTracker } : {}),
      ...(mergedEntryPrompts
        ? { pendingEntryAbilities: mergedEntryPrompts }
        : {}),
      logEntry: {
        kind: 'info',
        text: t('arena.field.slotAddedLog', {
          name: pkmn.nickname,
          side:
            side === 'ally'
              ? t('arena.field.sideAllies')
              : t('arena.field.sideFoes'),
        }),
      },
    });
  };

  const handleRemoveSlotFromSide = (side: BattleSide, refId: string) => {
    const pkmn = resolveCombatantByRef(refId);
    const nextAllies =
      side === 'ally'
        ? battleSides.allySideIds.filter((id) => id !== refId)
        : [...battleSides.allySideIds];
    const nextFoes =
      side === 'foe'
        ? battleSides.foeSideIds.filter((id) => id !== refId)
        : [...battleSides.foeSideIds];
    const nextAttackerId =
      attackerRefId === refId ? (nextAllies[0] ?? null) : attackerRefId;
    const nextDefenderId =
      defenderRefId === refId ? (nextFoes[0] ?? null) : defenderRefId;

    let nextTracker: TurnTrackerState | undefined;
    if (
      activeTurnTracker.active &&
      activeTurnTracker.entries.some((entry) => entry.refId === refId)
    ) {
      nextTracker = removeCombatantFromTracker(
        activeTurnTracker,
        refId,
        buildHpByRefId?.(),
        { trickRoomActive },
      );
    }

    const nextPendingEntryAbilities = pendingEntryAbilities.some(
      (prompt) => prompt.combatantRefId === refId,
    )
      ? pendingEntryAbilities.filter((prompt) => prompt.combatantRefId !== refId)
      : undefined;

    setManualTargetIds(undefined);
    commitBattleFormation({
      allySideIds: nextAllies,
      foeSideIds: nextFoes,
      battleFormat: battleSides.format,
      attackerId: nextAttackerId,
      defenderId: nextDefenderId,
      ...(nextTracker ? { turnTracker: nextTracker } : {}),
      ...(nextPendingEntryAbilities !== undefined
        ? { pendingEntryAbilities: nextPendingEntryAbilities }
        : {}),
      logEntry: {
        kind: 'info',
        text: t('arena.field.slotRemovedLog', {
          name: pkmn?.nickname ?? refId,
        }),
      },
    });
  };

  const handleSelectSlotAsAttacker = (refId: string) => {
    if (!refId || refId === attackerRefId) return;
    setHitResolved(false);
    setWillSpentForRoll(false);
    setOverrideOutOfRange(false);
    setManualTargetIds(undefined);
    setLastMultiHitSummary(null);
    if (battleSides.format === '1v1' && refId === defenderRefId) {
      if (isLive) void swapRoomCombatants();
      else swapArenaCombatants();
      return;
    }
    const newFoes = getFoesOf(refId, battleSides).filter((id) => {
      const m = combatantsById[id];
      return Boolean(m && m.currentHp > 0);
    });
    const nextDefId =
      defenderRefId && defenderRefId !== refId && newFoes.includes(defenderRefId)
        ? defenderRefId
        : (newFoes[0] ?? (defenderRefId === refId ? attackerRefId : defenderRefId));
    // P5A-C01: Preserve outgoing combatant's modifiers/transform/mustRecharge and restore incoming slot's saved state
    const prevAtkId = attackerRefId;
    const prevDefId = defenderRefId;
    const nextModsMap: Record<string, StatModifiers> = {
      ...(activeArena.modifiersByRefId ?? {}),
      ...(prevAtkId ? { [prevAtkId]: { ...(activeArena.attackerModifiers ?? {}) } } : {}),
      ...(prevDefId ? { [prevDefId]: { ...(activeArena.defenderModifiers ?? {}) } } : {}),
    };
    const nextChMap: Record<string, DetailedStatModifiers> = {
      ...(activeArena.modifierChannelsByRefId ?? {}),
      ...(prevAtkId ? { [prevAtkId]: { ...(activeArena.attackerModifierChannels ?? {}) } } : {}),
      ...(prevDefId ? { [prevDefId]: { ...(activeArena.defenderModifierChannels ?? {}) } } : {}),
    };
    const nextTransformsMap: Record<string, ActiveTransformation | null> = {
      ...(activeBattlefield.transformsByRefId ?? {}),
      ...(prevAtkId ? { [prevAtkId]: activeBattlefield.attackerTransform ?? null } : {}),
      ...(prevDefId ? { [prevDefId]: activeBattlefield.defenderTransform ?? null } : {}),
    };
    const nextRechargeMap: Record<string, boolean> = {
      ...(activeBattlefield.mustRechargeByRefId ?? {}),
      ...(prevAtkId ? { [prevAtkId]: Boolean(activeBattlefield.attackerMustRecharge) } : {}),
      ...(prevDefId ? { [prevDefId]: Boolean(activeBattlefield.defenderMustRecharge) } : {}),
    };
    const restoredAtkMods = nextModsMap[refId] ?? {};
    const restoredAtkCh = nextChMap[refId] ?? {};
    const restoredAtkTransform = nextTransformsMap[refId] ?? undefined;
    const restoredAtkRecharge = Boolean(nextRechargeMap[refId]);
    const restoredDefMods = nextDefId ? (nextModsMap[nextDefId] ?? {}) : {};
    const restoredDefCh = nextDefId ? (nextChMap[nextDefId] ?? {}) : {};
    const restoredDefTransform = nextDefId ? (nextTransformsMap[nextDefId] ?? undefined) : undefined;
    const restoredDefRecharge = nextDefId ? Boolean(nextRechargeMap[nextDefId]) : false;

    const defenderChanged = Boolean(nextDefId && nextDefId !== defenderRefId);
    const shouldIncludeTurnTracker = Boolean(
      isTrackerAutoCounting && activeTurnTracker.active,
    );

    if (isLive) {
      if (isRoomMaster) {
        void updateRoomBattlefield({
          transformsByRefId: nextTransformsMap,
          mustRechargeByRefId: nextRechargeMap,
          attackerTransform: restoredAtkTransform,
          defenderTransform: restoredDefTransform,
          attackerMustRecharge: restoredAtkRecharge,
          defenderMustRecharge: restoredDefRecharge,
        });
      }
      const includeDefenderUpdate = defenderChanged && isRoomMaster;
      void switchRoomArenaSlots({
        attackerId: refId,
        attackerModifiers: restoredAtkMods,
        attackerModifierChannels: restoredAtkCh,
        ...(includeDefenderUpdate
          ? {
              defenderId: nextDefId,
              defenderModifiers: restoredDefMods,
              defenderModifierChannels: restoredDefCh,
            }
          : {}),
        modifiersByRefId: nextModsMap,
        modifierChannelsByRefId: nextChMap,
        ...(shouldIncludeTurnTracker
          ? { turnTracker: activeTurnTracker }
          : {}),
      });
    } else {
      updateArenaBattlefield({
        transformsByRefId: nextTransformsMap,
        mustRechargeByRefId: nextRechargeMap,
        attackerTransform: restoredAtkTransform,
        defenderTransform: restoredDefTransform,
        attackerMustRecharge: restoredAtkRecharge,
        defenderMustRecharge: restoredDefRecharge,
      });
      switchArenaActiveSlots({
        attackerId: refId,
        attackerModifiers: restoredAtkMods,
        attackerModifierChannels: restoredAtkCh,
        ...(defenderChanged
          ? {
              defenderId: nextDefId,
              defenderModifiers: restoredDefMods,
              defenderModifierChannels: restoredDefCh,
            }
          : {}),
        modifiersByRefId: nextModsMap,
        modifierChannelsByRefId: nextChMap,
      });
    }
  };

  const handleToggleManualTarget = (refId: string) => {
    if (!refId) return;
    const currentTargets =
      manualTargetIds !== undefined
        ? manualTargetIds
        : (resolvedMoveTargets?.targetRefIds ?? []);
    const exists = currentTargets.includes(refId);
    const nextTargets = exists
      ? currentTargets.filter((id) => id !== refId)
      : [...currentTargets, refId];
    setManualTargetIds(nextTargets);
  };


  const resetAllArenaTransientState = () => {
    setPendingPivotSwitch(null);
    setPendingEmergencyPivot(null);
    setPostMoveAppliedForRoll(false);
    setHitResolved(false);
    setWillSpentForRoll(false);
    setSkipTwoTurnCharge(false);
    setOverrideOutOfRange(false);
    setManualTargetIds(undefined);
    setLastMultiHitSummary(null);
    setMultiKoSelections({});
    setActionIncrementedForRoll(false);
    setUseZMoveNext(false);
    setLastCapturedWildInfo(null);
    setLastWildEscapeResult(null);
    setAddedCaughtMsg(null);
    setBallFetchMsg(null);
    setDismissedVictoryKey(null);
    setVictoryFormOverrides(null);
    setAccuracyResult(null);
    setReactionResult(null);
    setDamageResult(null);
    setDamageAppliedForRoll(false);
    setEffectsAppliedForRoll(false);
    setCaptureResult(null);
    setThrowRollResult(null);
    setSceneIgnoredPain({});
    setClashDamageApplied(false);
    clashAppliedRef.current = false;
  };

  const handleResetEncounterUnified = () => {
    const slotIds = new Set<string>();
    if (attackerRefId) slotIds.add(attackerRefId);
    if (defenderRefId) slotIds.add(defenderRefId);
    for (const id of activeBattlefield.allySideIds ?? []) {
      if (id) slotIds.add(id);
    }
    for (const id of activeBattlefield.foeSideIds ?? []) {
      if (id) slotIds.add(id);
    }
    for (const id of Object.keys(activeBattlefield.transformsByRefId ?? {})) {
      if (id) slotIds.add(id);
    }
    for (const slotId of slotIds) {
      const mon = combatantsById[slotId];
      if (!mon) continue;
      const slotTransform: ActiveTransformation | undefined =
        slotId === attackerRefId
          ? (activeBattlefield.attackerTransform ??
            activeBattlefield.transformsByRefId?.[slotId] ??
            undefined)
          : slotId === defenderRefId
            ? (activeBattlefield.defenderTransform ??
              activeBattlefield.transformsByRefId?.[slotId] ??
              undefined)
            : (activeBattlefield.transformsByRefId?.[slotId] ?? undefined);
      const needsMegaRevert = slotTransform?.kind === 'mega';
      const needsMaxCleanup =
        slotTransform?.kind === 'dynamax' ||
        slotTransform?.kind === 'gigamax' ||
        typeof mon.dynamaxExtraHp === 'number';
      const hasVolatilesToClear = Boolean(
        mon.choiceLockedMoveId ||
          mon.flinched ||
          (mon.trappedRounds ?? 0) > 0 ||
          mon.chargingMove ||
          mon.outOfRange ||
          mon.transformedState ||
          (mon.substituteHp ?? 0) > 0 ||
          (mon.perishSongRounds ?? 0) > 0 ||
          mon.volatileAbilityId ||
          mon.isSeeded ||
          mon.isCursed ||
          mon.bladeFormeActive,
      );
      if (needsMegaRevert || needsMaxCleanup || hasVolatilesToClear) {
        mutateCombatantPokemon(slotId, (p) => {
          let next = p;
          if (needsMegaRevert) {
            const rev = revertMegaEvolution(next, slotTransform);
            if (rev.updatedPokemon && rev.restoredFromSnapshot) {
              next = rev.updatedPokemon;
            }
          }
          if (needsMaxCleanup) {
            const sp = data.speciesMap[next.speciesId];
            const derivedMaxHp = sp
              ? calculateDerivedStats(next, sp, activeDefenseMode ?? 'videogame')
                  .maxHp
              : undefined;
            next = {
              ...next,
              ...(typeof derivedMaxHp === 'number' &&
              next.currentHp > derivedMaxHp
                ? { currentHp: derivedMaxHp }
                : {}),
            };
            delete next.dynamaxExtraHp;
          }
          if (
            next.choiceLockedMoveId ||
            next.flinched ||
            (next.trappedRounds ?? 0) > 0 ||
            next.chargingMove ||
            next.outOfRange ||
            next.transformedState ||
            (next.substituteHp ?? 0) > 0 ||
            (next.perishSongRounds ?? 0) > 0 ||
            next.volatileAbilityId ||
            next.isSeeded ||
            next.isCursed ||
            next.bladeFormeActive
          ) {
            next = {
              ...clearSwitchResetVolatiles(next),
              choiceLockedMoveId: null,
              flinched: false,
              trappedRounds: 0,
              chargingMove: null,
              outOfRange: null,
            };
          }
          return next;
        });
      }
    }
    resetAllArenaTransientState();
    if (isLive) {
      void resetRoomEncounter();
    } else {
      resetArenaEncounter();
    }
  };

  const handleSpendWillForPain = () => {
    if (!attacker || !attackerRefId || !attackerDerived || attacker.currentWill <= 0)
      return;
    const penalty = attackerDerived.pain.penalty;
    if (penalty <= attackerIgnoredPain || attackerIgnoredPain >= 3) return;
    const nextIgnored = Math.min(3, attackerIgnoredPain + 1);
    mutateCombatantPokemon(attackerRefId, (p) => ({
      ...p,
      currentWill: Math.max(0, p.currentWill - 1),
    }));
    patchLiveBattle({
      sceneIgnoredPain: {
        ...effectiveSceneIgnoredPain,
        [attacker.instanceId]: nextIgnored,
      },
    });
    logCombatEvent(
      'status',
      t('arena.field.spendWillForPainLog', {
        name: attacker.nickname,
        ignored: nextIgnored,
        penalty,
      }),
    );
  };


  return {
    victoryBusy,
    entryAbilityBusyId,
    handleStartBattleRollInitiatives,
    enqueueDetectedEntryAbilities,
    handleApplyPendingEntryAbility,
    handleDismissPendingEntryAbility,
    handleCompleteBattleWithRewards,
    commitBattleFormation,
    handleChangeBattleFormat,
    handleAddSlotToSide,
    handleRemoveSlotFromSide,
    handleSelectSlotAsAttacker,
    handleToggleManualTarget,
    resetAllArenaTransientState,
    handleResetEncounterUnified,
    handleSpendWillForPain,
  };
}
