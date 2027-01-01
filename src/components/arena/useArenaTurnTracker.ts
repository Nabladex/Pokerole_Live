import { useMemo, useState } from 'react';
import {
  adjustCombatantActions,
  advanceTurn,
  createTrainerTurnEntry,
  delayActiveTurn,
  getNextActionNumberForEntry,
  jumpToCombatantTurn,
  normalizeTrainer,
  recordCombatantAction,
  removeCombatantFromTracker,
  rollTurnTrackerInitiatives,
  sortTurnEntries,
  upsertCombatantInTracker,
  type TurnTrackerCombatantInput,
} from '../../engine';
import {
  detectMultiEntryAbilities,
  resolveBattleSides,
  syncBattlefieldSides,
} from '../../engine/multiBattle';
import type { GameData } from '../../hooks/useGameData';
import { useI18n } from '../../i18n';
import {
  type RoomCombatant,
  type RoomLiveBattleState,
} from '../../services/roomHelpers';
import type {
  ArenaState,
  BattlefieldState,
  CombatLogEntry,
  CombatantTurnEntry,
  CombatantTurnSide,
  DefenseRuleMode,
  NpcTrainer,
  PendingEntryAbilityPrompt,
  PokemonInstance,
  Trainer,
  TurnTrackerState,
  WeatherId,
} from '../../types';
import { formatLocalizedTurnTrackerLog } from './arenaTurnTrackerI18n';
import {
  buildHpByRefIdPure,
  buildTurnCombatantInputPure,
} from './helpers';
import type {
  RoomCombatantGroup,
  SyncTurnTrackerUpdateParams,
} from './types';

export interface UseArenaTurnTrackerParams {
  data: GameData;
  isLive: boolean;
  roomPlayerId: string | null;
  roomPlayers?: Record<string, { trainerName: string }>;
  roomCombatants: RoomCombatant[];
  groupedRoomCombatants: RoomCombatantGroup[];
  allLocalCombatants: PokemonInstance[];
  team: PokemonInstance[];
  wildRoster: PokemonInstance[];
  trainer: Trainer;
  activeNpcRoster: NpcTrainer[];
  activeNpcTrainer: NpcTrainer | null;
  activeArena: ArenaState;
  activeWeather: WeatherId;
  activeBattlefield: BattlefieldState;
  activeDefenseMode: DefenseRuleMode;
  activeTurnTracker: TurnTrackerState;
  activeTurnEntry: CombatantTurnEntry | null;
  isTrackerAutoCounting: boolean;
  attackerRefId: string | null;
  defenderRefId: string | null;
  attackerCombatant: RoomCombatant | null;
  defenderCombatant: RoomCombatant | null;
  localAttacker: PokemonInstance | null;
  localDefender: PokemonInstance | null;
  combatantsById: Record<string, PokemonInstance | undefined>;
  battleSides: ReturnType<typeof resolveBattleSides>;
  trickRoomActive: boolean;
  patchBattlefield: (patch: Partial<BattlefieldState>) => void;
  resolveCombatantByRef: (refId: string | null) => PokemonInstance | null;
  patchLiveBattle: (patch: Partial<RoomLiveBattleState>) => void;
  logCombatEvent: (kind: CombatLogEntry['kind'], text: string) => void;
  onResetForNewBattle: () => void;
  onResetForTurnJump: () => void;
  setRoomTurnTracker: (payload: {
    tracker: TurnTrackerState;
    round?: number;
    attackerId?: string | null;
    defenderId?: string | null;
    attackerActionNumber?: number;
    defenderActionNumber?: number;
    pendingReaction?: null;
    logEntry?: { kind: CombatLogEntry['kind']; text: string };
  }) => Promise<unknown> | void;
  applyTurnSelectionToArena: (payload: {
    tracker: TurnTrackerState;
    round?: number;
    attackerId?: string | null;
    defenderId?: string | null;
    attackerActionNumber?: number;
    defenderActionNumber?: number;
    clearPendingReaction?: boolean;
  }) => void;
  appendCombatLog: (kind: CombatLogEntry['kind'], text: string) => void;
  adjustRoomCombatantActions: (
    refId: string,
    opts: { count?: number; delta?: number },
  ) => Promise<unknown> | void;
  setArenaTurnTracker: (tracker: TurnTrackerState) => void;
  setArenaActionNumber: (side: 'attacker' | 'defender', num: number) => void;
  toggleArenaFreeplayPause: (paused: boolean) => void;
  enqueueRoomEntryAbilityPrompts: (
    prompts: PendingEntryAbilityPrompt[],
  ) => Promise<unknown> | void;
  enqueueEntryAbilityPrompts: (prompts: PendingEntryAbilityPrompt[]) => void;
  enableMasterPreviews?: boolean;
}

export function useArenaTurnTracker(params: UseArenaTurnTrackerParams) {
  const { t } = useI18n();
  const {
    data,
    isLive,
    roomPlayerId,
    roomPlayers,
    roomCombatants,
    groupedRoomCombatants,
    allLocalCombatants,
    team,
    wildRoster,
    trainer,
    activeNpcRoster,
    activeNpcTrainer,
    activeArena,
    activeWeather,
    activeBattlefield,
    activeDefenseMode,
    activeTurnTracker,
    activeTurnEntry,
    isTrackerAutoCounting,
    attackerRefId,
    defenderRefId,
    attackerCombatant,
    defenderCombatant,
    localAttacker,
    localDefender,
    combatantsById,
    battleSides,
    trickRoomActive,
    patchBattlefield,
    resolveCombatantByRef,
    patchLiveBattle,
    logCombatEvent,
    onResetForNewBattle,
    onResetForTurnJump,
    setRoomTurnTracker,
    applyTurnSelectionToArena,
    appendCombatLog,
    adjustRoomCombatantActions,
    setArenaTurnTracker,
    setArenaActionNumber,
    toggleArenaFreeplayPause,
    enqueueRoomEntryAbilityPrompts,
    enqueueEntryAbilityPrompts,
    enableMasterPreviews = true,
  } = params;

  const [addCombatantRefId, setAddCombatantRefId] = useState<string>('');
  const [switchLimitWarning, setSwitchLimitWarning] = useState<string | null>(
    null,
  );

  const buildHpByRefId = (
    overrides?: Record<string, number>,
  ): Record<string, number> =>
    buildHpByRefIdPure({
      isLive,
      roomCombatants,
      allLocalCombatants,
      turnEntries: activeTurnTracker.entries,
      roomPlayerId,
      trainer,
      overrides,
    });

  const hpByRefId = useMemo(
    () =>
      enableMasterPreviews
        ? buildHpByRefIdPure({
            isLive,
            roomCombatants,
            allLocalCombatants,
            turnEntries: activeTurnTracker.entries,
            roomPlayerId,
            trainer,
          })
        : {},
    [
      enableMasterPreviews,
      isLive,
      roomCombatants,
      allLocalCombatants,
      activeTurnTracker.entries,
      trainer,
      roomPlayerId,
    ],
  );

  const nextTurnPreview = useMemo(() => {
    if (!enableMasterPreviews || !activeTurnTracker.active) return null;
    return advanceTurn(activeTurnTracker, hpByRefId, { trickRoomActive });
  }, [enableMasterPreviews, activeTurnTracker, hpByRefId, trickRoomActive]);

  const buildTurnCombatantInput = (
    refId: string,
  ): TurnTrackerCombatantInput | null =>
    buildTurnCombatantInputPure({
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
      speciesMap: data.speciesMap,
    });

  const syncTurnTrackerUpdate = (updateParams: SyncTurnTrackerUpdateParams) => {
    if (isLive) {
      void setRoomTurnTracker({
        tracker: updateParams.tracker,
        ...(updateParams.round !== undefined ? { round: updateParams.round } : {}),
        ...(updateParams.attackerId !== undefined
          ? { attackerId: updateParams.attackerId }
          : {}),
        ...(updateParams.defenderId !== undefined
          ? { defenderId: updateParams.defenderId }
          : {}),
        ...(updateParams.attackerActionNumber !== undefined
          ? { attackerActionNumber: updateParams.attackerActionNumber }
          : {}),
        ...(updateParams.defenderActionNumber !== undefined
          ? { defenderActionNumber: updateParams.defenderActionNumber }
          : {}),
        ...(updateParams.clearPendingReaction ? { pendingReaction: null } : {}),
        ...(updateParams.logEntry ? { logEntry: updateParams.logEntry } : {}),
      });
    } else {
      applyTurnSelectionToArena({
        tracker: updateParams.tracker,
        ...(updateParams.round !== undefined ? { round: updateParams.round } : {}),
        ...(updateParams.attackerId !== undefined
          ? { attackerId: updateParams.attackerId }
          : {}),
        ...(updateParams.defenderId !== undefined
          ? { defenderId: updateParams.defenderId }
          : {}),
        ...(updateParams.attackerActionNumber !== undefined
          ? { attackerActionNumber: updateParams.attackerActionNumber }
          : {}),
        ...(updateParams.defenderActionNumber !== undefined
          ? { defenderActionNumber: updateParams.defenderActionNumber }
          : {}),
        ...(updateParams.clearPendingReaction
          ? { clearPendingReaction: true }
          : {}),
      });
      if (updateParams.logEntry) {
        appendCombatLog(updateParams.logEntry.kind, updateParams.logEntry.text);
      }
    }
  };

  const incrementCombatantActions = (
    refId: string | null,
    side: 'attacker' | 'defender' | null,
    count = 1,
  ) => {
    if (!refId || !isTrackerAutoCounting || count <= 0) return;
    if (!activeTurnTracker.entries.some((e) => e.refId === refId)) return;
    if (isLive) {
      void adjustRoomCombatantActions(refId, { count });
    } else {
      const nextTracker = recordCombatantAction(activeTurnTracker, refId, count);
      const updatedEntry = nextTracker.entries.find((e) => e.refId === refId);
      applyTurnSelectionToArena({
        tracker: nextTracker,
        ...(side === 'attacker' && updatedEntry
          ? { attackerActionNumber: getNextActionNumberForEntry(updatedEntry) }
          : {}),
        ...(side === 'defender' && updatedEntry
          ? { defenderActionNumber: getNextActionNumberForEntry(updatedEntry) }
          : {}),
      });
    }
  };

  const handleStartBattleRollInitiatives = () => {
    const collected = new Map<string, TurnTrackerCombatantInput>();
    const addByRef = (refId: string | null | undefined) => {
      if (!refId || collected.has(refId)) return;
      const input = buildTurnCombatantInput(refId);
      if (input) collected.set(refId, input);
    };

    for (const refId of battleSides.allActiveIds) {
      const m = resolveCombatantByRef(refId);
      if (m && m.currentHp > 0) addByRef(refId);
    }

    if (isLive) {
      if (attackerCombatant && attackerCombatant.pokemon.currentHp > 0) {
        addByRef(attackerCombatant.refId);
      }
      if (defenderCombatant && defenderCombatant.pokemon.currentHp > 0) {
        addByRef(defenderCombatant.refId);
      }
      for (const group of groupedRoomCombatants) {
        if (group.key === 'wild') {
          for (const c of group.items) {
            if (c.pokemon.currentHp > 0 && c.pokemon.isWild) {
              addByRef(c.refId);
            }
          }
        } else if (group.key.startsWith('npc:')) {
          const npcId = group.key.slice(4);
          if (activeNpcTrainer && npcId === activeNpcTrainer.id) {
            const activeNpcIds = new Set(
              activeNpcTrainer.team.map((p) => p.instanceId),
            );
            const alreadyHasNpcMember = group.items.some(
              (c) =>
                activeNpcIds.has(c.pokemon.instanceId) &&
                collected.has(c.refId),
            );
            if (!alreadyHasNpcMember) {
              const firstAliveNpc = group.items.find(
                (c) =>
                  activeNpcIds.has(c.pokemon.instanceId) &&
                  c.pokemon.currentHp > 0,
              );
              if (firstAliveNpc) addByRef(firstAliveNpc.refId);
            }
          }
        } else {
          const alreadyHasOwner = group.items.some((c) =>
            collected.has(c.refId),
          );
          if (!alreadyHasOwner) {
            const firstAlive = group.items.find((c) => c.pokemon.currentHp > 0);
            if (firstAlive) addByRef(firstAlive.refId);
          }
        }
      }
      if (collected.size === 0) {
        addByRef(attackerCombatant?.refId);
        addByRef(defenderCombatant?.refId);
      }
    } else {
      if (localAttacker && localAttacker.currentHp > 0) {
        addByRef(localAttacker.instanceId);
      } else {
        const firstTeamAlive = team.find((p) => p.currentHp > 0);
        if (firstTeamAlive) addByRef(firstTeamAlive.instanceId);
      }
      if (localDefender && localDefender.currentHp > 0) {
        addByRef(localDefender.instanceId);
      }
      for (const w of wildRoster) {
        if (w.currentHp > 0) addByRef(w.instanceId);
      }
      if (collected.size === 0) {
        addByRef(localAttacker?.instanceId);
        addByRef(localDefender?.instanceId);
      }
    }

    const inputs = Array.from(collected.values());
    if (inputs.length === 0) return false;

    const nextTracker = rollTurnTrackerInitiatives(inputs, {
      round: activeArena.round,
      trickRoomActive,
    });
    const firstAliveRefId = nextTracker.activeTurnRefId;
    const firstAliveEntry = nextTracker.entries.find(
      (e) => e.refId === firstAliveRefId,
    );

    let suggestedDefenderId: string | undefined;
    if (firstAliveEntry) {
      const currentHpByRefId = buildHpByRefId();
      const otherSide: CombatantTurnSide =
        firstAliveEntry.side === 'players' ? 'foes' : 'players';
      const aliveOpponents = nextTracker.entries.filter(
        (e) =>
          e.entityKind !== 'trainer' &&
          e.side === otherSide &&
          (currentHpByRefId[e.refId] ?? 1) > 0,
      );
      if (aliveOpponents.length === 1 && aliveOpponents[0]) {
        suggestedDefenderId = aliveOpponents[0].refId;
      }
    }

    setSwitchLimitWarning(null);
    onResetForNewBattle();
    patchLiveBattle({
      accuracyResult: null,
      reactionResult: null,
      damageResult: null,
      damageApplied: false,
      effectsApplied: false,
      hitResolved: false,
    });

    syncTurnTrackerUpdate({
      tracker: nextTracker,
      ...(firstAliveRefId && firstAliveEntry?.entityKind !== 'trainer'
        ? { attackerId: firstAliveRefId }
        : {}),
      ...(suggestedDefenderId ? { defenderId: suggestedDefenderId } : {}),
      attackerActionNumber: 1,
      defenderActionNumber: 1,
      clearPendingReaction: true,
      logEntry: {
        kind: 'info',
        text: formatLocalizedTurnTrackerLog(
          {
            event: 'roll',
            round: nextTracker.round,
            actorName: firstAliveEntry?.displayName,
          },
          t,
        ),
      },
    });

    // Detect & enqueue entry ability prompts for all combatants entering battle (2v2/Horde multi-target aware)
    const startAllyIds = inputs
      .filter((i) => i.side === 'players')
      .map((i) => i.refId);
    const startFoeIds = inputs
      .filter((i) => i.side === 'foes')
      .map((i) => i.refId);
    const startSides = resolveBattleSides({
      attackerId: startAllyIds[0] ?? firstAliveRefId ?? null,
      defenderId: startFoeIds[0] ?? suggestedDefenderId ?? null,
      battlefield: syncBattlefieldSides(
        activeBattlefield,
        startAllyIds.length > 0 ? startAllyIds : battleSides.allySideIds,
        startFoeIds.length > 0 ? startFoeIds : battleSides.foeSideIds,
        battleSides.format,
      ),
    });

    const enteringCombatants: Array<{
      refId: string;
      pokemon: PokemonInstance;
      side: 'attacker' | 'defender' | 'player' | 'foe';
    }> = [];
    for (const inp of inputs) {
      const pkmn = resolveCombatantByRef(inp.refId);
      if (!pkmn || pkmn.currentHp <= 0) continue;
      const side: 'attacker' | 'defender' | 'player' | 'foe' =
        inp.refId === firstAliveRefId
          ? 'attacker'
          : inp.refId === suggestedDefenderId
            ? 'defender'
            : inp.side === 'players'
              ? 'player'
              : 'foe';
      enteringCombatants.push({ refId: inp.refId, pokemon: pkmn, side });
    }

    const multiEntryPrompts = detectMultiEntryAbilities({
      enteringCombatants,
      sides: startSides,
      combatantsById,
      speciesById: data.speciesMap,
      activeBattlefield: {
        terrain: activeBattlefield.terrain,
        weather: activeWeather,
      },
      itemsById: data.itemsMap,
    });
    if (multiEntryPrompts.length > 0) {
      if (isLive) {
        void enqueueRoomEntryAbilityPrompts(multiEntryPrompts);
      } else {
        enqueueEntryAbilityPrompts(multiEntryPrompts);
      }
    }
    return true;
  };

  const handleAddCombatantToTracker = (refId: string) => {
    if (!refId) return;
    if (refId.startsWith('trainer:')) {
      let trainerEntry: CombatantTurnEntry | null = null;
      if (refId === 'trainer:local') {
        const normT = normalizeTrainer(trainer);
        trainerEntry = createTrainerTurnEntry(normT, {
          refId: 'trainer:local',
          trainerId: 'local',
          side: 'players',
          displayName: normT.name.trim() || t('arena.helpers.trainerFallback'),
        });
      } else if (refId.startsWith('trainer:player:')) {
        const pid = refId.slice('trainer:player:'.length);
        const p = roomPlayers?.[pid];
        if (p) {
          const isSelf = pid === roomPlayerId;
          const tSource = isSelf
            ? normalizeTrainer(trainer)
            : {
                name: p.trainerName,
                dexterity: 2,
                skills: { athletic: 1, alert: 1 },
              };
          trainerEntry = createTrainerTurnEntry(tSource, {
            refId,
            ownerId: pid,
            trainerId: pid,
            side: 'players',
            displayName: p.trainerName,
          });
        }
      } else if (refId.startsWith('trainer:npc:')) {
        const npcId = refId.slice('trainer:npc:'.length);
        const npc = activeNpcRoster.find((n) => n.id === npcId);
        if (npc) {
          trainerEntry = createTrainerTurnEntry(
            {
              name: npc.name,
              dexterity: 2,
              skills: { athletic: 1, alert: 1 },
            },
            {
              refId,
              trainerId: npc.id,
              side: 'foes',
              displayName: `${npc.name} (${t('arena.idle.npc')})`,
            },
          );
        }
      }
      if (!trainerEntry) return;
      const baseTracker = activeTurnTracker.active
        ? activeTurnTracker
        : { ...activeTurnTracker, active: true };
      const filtered = baseTracker.entries.filter(
        (e) => e.refId !== trainerEntry.refId,
      );
      const nextEntries = sortTurnEntries([...filtered, trainerEntry], {
        trickRoomActive,
      });
      const nextTracker: TurnTrackerState = {
        ...baseTracker,
        active: true,
        entries: nextEntries,
        activeTurnRefId: baseTracker.activeTurnRefId ?? trainerEntry.refId,
      };
      setAddCombatantRefId('');
      syncTurnTrackerUpdate({
        tracker: nextTracker,
        logEntry: {
          kind: 'info',
          text: t('arena.turnTracker.trainerEnteredLog', {
            name: trainerEntry.displayName,
            init: trainerEntry.initiativeTotal,
          }),
        },
      });
      return;
    }

    const input = buildTurnCombatantInput(refId);
    if (!input) return;
    const baseTracker = activeTurnTracker.active
      ? activeTurnTracker
      : { ...activeTurnTracker, active: true };
    const nextTracker = upsertCombatantInTracker(baseTracker, input, {
      trickRoomActive,
    });
    const addedEntry = nextTracker.entries.find((e) => e.refId === refId);
    setAddCombatantRefId('');
    syncTurnTrackerUpdate({
      tracker: nextTracker,
      logEntry: {
        kind: 'info',
        text: t('arena.turnTracker.combatantEnteredLog', {
          name: input.displayName,
          init: addedEntry?.initiativeTotal ?? input.baseInitiative,
        }),
      },
    });
  };

  const handleRemoveCombatantFromTracker = (refId: string) => {
    const removed = activeTurnTracker.entries.find((e) => e.refId === refId);
    const nextTracker = removeCombatantFromTracker(
      activeTurnTracker,
      refId,
      buildHpByRefId(),
      { trickRoomActive },
    );
    const nextActiveEntry = nextTracker.entries.find(
      (e) => e.refId === nextTracker.activeTurnRefId,
    );
    syncTurnTrackerUpdate({
      tracker: nextTracker,
      ...(activeTurnTracker.activeTurnRefId === refId &&
      nextActiveEntry &&
      nextActiveEntry.entityKind !== 'trainer'
        ? {
            attackerId: nextActiveEntry.refId,
            attackerActionNumber: getNextActionNumberForEntry(nextActiveEntry),
          }
        : {}),
      logEntry: removed
        ? {
            kind: 'info',
            text: t('arena.turnTracker.removedLog', {
              name: removed.displayName,
            }),
          }
        : undefined,
    });
  };

  const handleJumpToTurn = (refId: string) => {
    const nextTracker = jumpToCombatantTurn(activeTurnTracker, refId);
    const targetEntry = nextTracker.entries.find((e) => e.refId === refId);
    if (!targetEntry) return;
    onResetForTurnJump();
    patchLiveBattle({
      accuracyResult: null,
      reactionResult: null,
      damageResult: null,
      damageApplied: false,
      effectsApplied: false,
      hitResolved: false,
    });
    syncTurnTrackerUpdate({
      tracker: nextTracker,
      ...(targetEntry.entityKind !== 'trainer'
        ? {
            attackerId: refId,
            attackerActionNumber: getNextActionNumberForEntry(targetEntry),
          }
        : {}),
      clearPendingReaction: true,
      logEntry: {
        kind: 'info',
        text: formatLocalizedTurnTrackerLog(
          {
            event: 'jump',
            actorName: targetEntry.displayName,
          },
          t,
        ),
      },
    });
  };

  const handleAdjustTrackerActions = (refId: string, delta: number) => {
    if (delta === 0) return;
    if (isLive) {
      void adjustRoomCombatantActions(refId, { delta });
    } else {
      const nextTracker = adjustCombatantActions(activeTurnTracker, refId, delta);
      const entry = nextTracker.entries.find((e) => e.refId === refId);
      setArenaTurnTracker(nextTracker);
      if (entry) {
        const nextNum = getNextActionNumberForEntry(entry);
        if (refId === attackerRefId) setArenaActionNumber('attacker', nextNum);
        if (refId === defenderRefId) setArenaActionNumber('defender', nextNum);
      }
    }
  };

  const handleDelayActiveTurn = () => {
    if (!activeTurnTracker.active || !activeTurnTracker.activeTurnRefId) return;
    const delayedName = activeTurnEntry?.displayName;
    const nextTracker = delayActiveTurn(
      activeTurnTracker,
      activeTurnTracker.activeTurnRefId,
      buildHpByRefId(),
      trickRoomActive,
    );
    const nextActiveEntry = nextTracker.entries.find(
      (e) => e.refId === nextTracker.activeTurnRefId,
    );
    syncTurnTrackerUpdate({
      tracker: nextTracker,
      ...(nextActiveEntry && nextActiveEntry.entityKind !== 'trainer'
        ? {
            attackerId: nextActiveEntry.refId,
            attackerActionNumber: getNextActionNumberForEntry(nextActiveEntry),
          }
        : {}),
      clearPendingReaction: true,
      logEntry: {
        kind: 'info',
        text: formatLocalizedTurnTrackerLog(
          {
            event: 'delay',
            actorName: delayedName,
          },
          t,
        ),
      },
    });
  };

  const handleToggleFreeplayPause = () => {
    const nextPaused = !activeTurnTracker.freeplayPaused;
    const logText = formatLocalizedTurnTrackerLog(
      {
        event: 'freeplay',
        paused: nextPaused,
      },
      t,
    );
    if (isLive) {
      void setRoomTurnTracker({
        tracker: {
          ...activeTurnTracker,
          freeplayPaused: nextPaused,
        },
        logEntry: { kind: 'info', text: logText },
      });
    } else {
      toggleArenaFreeplayPause(nextPaused);
      appendCombatLog('info', logText);
    }
  };

  const handleToggleTrickRoom = () => {
    const nextTrickRoom = !trickRoomActive;
    patchBattlefield({ trickRoomActive: nextTrickRoom });
    if (activeTurnTracker.active && activeTurnTracker.entries.length > 0) {
      const reordered: TurnTrackerState = {
        ...activeTurnTracker,
        entries: sortTurnEntries(activeTurnTracker.entries, {
          trickRoomActive: nextTrickRoom,
        }),
      };
      syncTurnTrackerUpdate({
        tracker: reordered,
        logEntry: {
          kind: 'info',
          text: nextTrickRoom
            ? t('arena.turnTracker.trickRoomActiveReordered')
            : t('arena.turnTracker.trickRoomEndedReordered'),
        },
      });
    } else {
      logCombatEvent(
        'info',
        nextTrickRoom
          ? t('arena.turnTracker.trickRoomActivated')
          : t('arena.turnTracker.trickRoomDeactivated'),
      );
    }
  };

  const handleUpdateCombatantInitiative = (
    refId: string,
    update: { initiativeDie?: number; initiativeTotal?: number },
  ) => {
    const existing = activeTurnTracker.entries.find((e) => e.refId === refId);
    if (!existing) return;

    if (
      update.initiativeDie !== undefined &&
      !Number.isFinite(update.initiativeDie)
    ) {
      return;
    }
    if (
      update.initiativeTotal !== undefined &&
      !Number.isFinite(update.initiativeTotal)
    ) {
      return;
    }

    const nextDie =
      update.initiativeDie !== undefined
        ? Math.trunc(update.initiativeDie)
        : existing.initiativeDie;
    const nextTotal =
      update.initiativeTotal !== undefined
        ? Math.trunc(update.initiativeTotal)
        : update.initiativeDie !== undefined
          ? existing.baseInitiative + nextDie
          : existing.initiativeTotal;

    if (
      nextDie === existing.initiativeDie &&
      nextTotal === existing.initiativeTotal
    ) {
      return;
    }

    const nextTracker = upsertCombatantInTracker(
      activeTurnTracker,
      {
        refId: existing.refId,
        ...(existing.ownerId !== undefined
          ? { ownerId: existing.ownerId }
          : {}),
        displayName: existing.displayName,
        side: existing.side,
        baseInitiative: existing.baseInitiative,
        initiativeDie: nextDie,
        initiativeTotal: nextTotal,
        ...(existing.entityKind !== undefined
          ? { entityKind: existing.entityKind }
          : {}),
        ...(existing.trainerId !== undefined
          ? { trainerId: existing.trainerId }
          : {}),
      },
      {
        trickRoomActive,
        hpByRefId: buildHpByRefId(),
      },
    );

    const isStandardFormula = nextTotal === existing.baseInitiative + nextDie;
    const logText = isStandardFormula
      ? t('masterArena.turnTracker.manualInitiativeDieLog', {
          name: existing.displayName,
          total: nextTotal,
          base: existing.baseInitiative,
          die: nextDie,
        })
      : t('masterArena.turnTracker.manualInitiativeTotalLog', {
          name: existing.displayName,
          total: nextTotal,
        });

    syncTurnTrackerUpdate({
      tracker: nextTracker,
      logEntry: {
        kind: 'info',
        text: logText,
      },
    });
  };

  return {
    addCombatantRefId,
    setAddCombatantRefId,
    switchLimitWarning,
    setSwitchLimitWarning,
    buildHpByRefId,
    hpByRefId,
    nextTurnPreview,
    buildTurnCombatantInput,
    syncTurnTrackerUpdate,
    incrementCombatantActions,
    handleStartBattleRollInitiatives,
    handleAddCombatantToTracker,
    handleRemoveCombatantFromTracker,
    handleJumpToTurn,
    handleAdjustTrackerActions,
    handleUpdateCombatantInitiative,
    handleDelayActiveTurn,
    handleToggleFreeplayPause,
    handleToggleTrickRoom,
  };
}
