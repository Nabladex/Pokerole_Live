import { useMemo, useRef, useState } from 'react';
import {
  POKEBALL_CONFIGS,
  calculateCaptureParameters,
  deriveCaptureFlagsFromSceneClock,
  evaluateWildEscape,
  getInventoryCount,
  normalizeTrainer,
  removeCombatantFromTracker,
  resolveCaptureWorkflow,
  rollCombatDisobedienceCheck,
  rollTrainerCaptureThrow,
  type CaptureAttemptResult,
  type EvaluateWildEscapeResult,
} from '../../engine';
import type { resolveBattleSides } from '../../engine/multiBattle';
import {
  isPokemonOwnedByPlayerInRoomDoc,
  type AttemptWildCaptureInput,
  type ClaimCapturedWildOptions,
  type RoomLiveBattleState,
} from '../../services/roomHelpers';
import { useRoomStore } from '../../store/useRoomStore';
import type {
  ArenaState,
  BattlefieldState,
  CombatLogEntry,
  DefenseRuleMode,
  MasterBattleOptions,
  NpcTrainer,
  PokeBallId,
  PokemonInstance,
  PokemonSpecies,
  SceneClock,
  Trainer,
  TurnTrackerState,
} from '../../types';
import type {
  LastCapturedWildInfo,
  SyncTurnTrackerUpdateParams,
} from './types';

export interface UseArenaCaptureAndEscapeParams {
  isLive: boolean;
  uiRole: 'master' | 'player' | null;
  trainer: Trainer;
  team: PokemonInstance[];
  activeSceneClock: SceneClock;
  activeArena: ArenaState;
  activeBattlefield: BattlefieldState;
  activeDefenseMode: DefenseRuleMode;
  activeTurnTracker: TurnTrackerState;
  isTrackerAutoCounting: boolean;
  activeNpcTrainer: NpcTrainer | null;
  masterBattleOptions: MasterBattleOptions;
  attacker: PokemonInstance | null;
  defender: PokemonInstance | null;
  attackerRefId: string | null;
  defenderRefId: string | null;
  defenderSpecies: PokemonSpecies | undefined;
  attackerOwnerTrainer: Pick<
    Trainer,
    'rank' | 'insight' | 'socialAttributes'
  > | null;
  combatantsById: Record<string, PokemonInstance | undefined>;
  battleSides: ReturnType<typeof resolveBattleSides>;
  effectiveBallId: PokeBallId;
  effectiveCaptureResult: CaptureAttemptResult | null;
  setLastCapturedWildInfo: (info: LastCapturedWildInfo | null) => void;
  updateTrainer: (patch: Partial<Trainer>) => void;
  incrementCombatantActions: (
    refId: string | null,
    side: 'attacker' | 'defender' | null,
    count?: number,
  ) => void;
  recordRoomBallFetch: (allyRefId: string) => Promise<unknown> | void;
  recordLocalBallFetch: (allyRefId: string) => void;
  addRoomCaughtPokemon: (
    caught: PokemonInstance,
  ) => Promise<{
    ok: boolean;
    reason?: string;
    destination?: 'added_to_team' | 'sent_to_pc';
  }>;
  attemptRoomWildCapture?: (
    input: AttemptWildCaptureInput,
  ) => Promise<{
    ok: boolean;
    reason?: string;
  }>;
  claimRoomCapturedWild?: (
    options?: ClaimCapturedWildOptions & { targetPlayerId?: string },
  ) => Promise<{
    ok: boolean;
    reason?: string;
    destination?: 'added_to_team' | 'sent_to_pc';
    claimedPokemon?: PokemonInstance;
    removedWildInstanceId?: string | null;
    removedWildRefId?: string | null;
  }>;
  removeRoomWild: (instanceId: string) => Promise<unknown> | void;
  addCaughtOrObtainedPokemon: (caught: PokemonInstance) => {
    destination: 'added_to_team' | 'sent_to_pc';
  };
  removeWildPokemon: (instanceId: string) => void;
  updateRoomBattlefield: (
    patch: Partial<BattlefieldState>,
  ) => Promise<unknown> | void;
  updateArenaBattlefield: (patch: Partial<BattlefieldState>) => void;
  syncTurnTrackerUpdate: (params: SyncTurnTrackerUpdateParams) => void;
  patchLiveBattle: (patch: Partial<RoomLiveBattleState>) => void;
  logCombatEvent: (kind: CombatLogEntry['kind'], text: string) => void;
  enableMasterPreviews?: boolean;
}

export interface ExecuteLocalCaptureClaimParams {
  captureResult: CaptureAttemptResult;
  defender: PokemonInstance | null;
  defenderRefId: string | null;
  activeBattlefield: BattlefieldState;
  activeTurnTracker: TurnTrackerState;
  addCaughtOrObtainedPokemon: (caught: PokemonInstance) => {
    destination: 'added_to_team' | 'sent_to_pc';
  };
  removeWildPokemon: (instanceId: string) => void;
  updateArenaBattlefield: (patch: Partial<BattlefieldState>) => void;
  syncTurnTrackerUpdate: (params: SyncTurnTrackerUpdateParams) => void;
  patchLiveBattle: (patch: Partial<RoomLiveBattleState>) => void;
}

export function executeLocalCaptureClaim(
  params: ExecuteLocalCaptureClaimParams,
): { destination: 'added_to_team' | 'sent_to_pc'; removedWildInstanceId: string | null } | null {
  const caught = params.captureResult.caughtPokemon;
  if (!caught) return null;

  const hasBoundWildId = Boolean(
    params.captureResult.capturedWildInstanceId ||
      params.captureResult.capturedWildRefId,
  );
  const fallbackWildInstanceId =
    !hasBoundWildId && params.defender?.isWild
      ? params.defender.instanceId
      : null;
  const fallbackWildRefId =
    !hasBoundWildId && params.defender?.isWild ? params.defenderRefId : null;

  const res = params.addCaughtOrObtainedPokemon(caught);

  const targetWildInstanceId =
    params.captureResult.capturedWildInstanceId ??
    (params.captureResult.capturedWildRefId?.startsWith('wild:')
      ? params.captureResult.capturedWildRefId.slice('wild:'.length)
      : null) ??
    fallbackWildInstanceId;
  const targetWildRefId =
    params.captureResult.capturedWildRefId ??
    fallbackWildRefId ??
    targetWildInstanceId;

  if (targetWildInstanceId) {
    params.removeWildPokemon(targetWildInstanceId);
  }

  const matchesTargetWild = (id: string): boolean =>
    Boolean(
      (targetWildRefId && id === targetWildRefId) ||
        (targetWildInstanceId &&
          (id === targetWildInstanceId ||
            id === `wild:${targetWildInstanceId}`)),
    );

  if (targetWildRefId || targetWildInstanceId) {
    const nextFoes = (params.activeBattlefield.foeSideIds ?? []).filter(
      (id) => !matchesTargetWild(id),
    );
    if (nextFoes.length !== (params.activeBattlefield.foeSideIds?.length ?? 0)) {
      params.updateArenaBattlefield({ foeSideIds: nextFoes });
    }
    if (
      params.activeTurnTracker.active &&
      params.activeTurnTracker.entries.some((e) => matchesTargetWild(e.refId))
    ) {
      let nextTracker = params.activeTurnTracker;
      if (targetWildRefId) {
        nextTracker = removeCombatantFromTracker(nextTracker, targetWildRefId);
      }
      if (targetWildInstanceId) {
        nextTracker = removeCombatantFromTracker(
          nextTracker,
          targetWildInstanceId,
        );
        nextTracker = removeCombatantFromTracker(
          nextTracker,
          `wild:${targetWildInstanceId}`,
        );
      }
      params.syncTurnTrackerUpdate({ tracker: nextTracker });
    }
  }

  params.patchLiveBattle({ captureResult: null });
  return {
    destination: res.destination,
    removedWildInstanceId: targetWildInstanceId,
  };
}

export function useArenaCaptureAndEscape(
  params: UseArenaCaptureAndEscapeParams,
) {
  const {
    isLive,
    uiRole,
    trainer,
    team,
    enableMasterPreviews = true,
    activeSceneClock,
    activeArena,
    activeBattlefield,
    activeDefenseMode,
    activeTurnTracker,
    isTrackerAutoCounting,
    activeNpcTrainer,
    masterBattleOptions,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    defenderSpecies,
    attackerOwnerTrainer,
    combatantsById,
    battleSides,
    effectiveBallId,
    effectiveCaptureResult,
    setLastCapturedWildInfo,
    updateTrainer,
    incrementCombatantActions,
    recordRoomBallFetch,
    recordLocalBallFetch,
    attemptRoomWildCapture,
    claimRoomCapturedWild,
    addCaughtOrObtainedPokemon,
    removeWildPokemon,
    updateArenaBattlefield,
    syncTurnTrackerUpdate,
    patchLiveBattle,
    logCombatEvent,
  } = params;

  const [escapeMasterOverride, setEscapeMasterOverride] = useState(false);
  const [lastWildEscapeResult, setLastWildEscapeResult] =
    useState<EvaluateWildEscapeResult | null>(null);
  const [ballFetchMsg, setBallFetchMsg] = useState<string | null>(null);
  const [inCaveOverride, setInCaveOverride] = useState<boolean | null>(null);
  const [isNightOverride, setIsNightOverride] = useState<boolean | null>(null);
  const [inWaterOverride, setInWaterOverride] = useState<boolean | null>(null);
  const [consumeBallFromBag, setConsumeBallFromBag] = useState(true);
  const [addedCaughtMsg, setAddedCaughtMsg] = useState<string | null>(null);
  const [addedCaughtDestination, setAddedCaughtDestination] = useState<
    'added_to_team' | 'sent_to_pc' | null
  >(null);
  const [addCaughtBusy, setAddCaughtBusy] = useState(false);
  const addingCaughtRef = useRef(false);
  const attemptingCaptureRef = useRef(false);

  const {
    inCave,
    isNight,
    inWater,
    hasOverride: hasCaptureEnvOverride,
  } = deriveCaptureFlagsFromSceneClock(activeSceneClock, {
    inCave: inCaveOverride,
    isNight: isNightOverride,
    inWater: inWaterOverride,
  });

  const captureParams = useMemo(() => {
    if (!enableMasterPreviews || !defender || !defenderSpecies) return null;
    return calculateCaptureParameters(defender, defenderSpecies, effectiveBallId, {
      inCave,
      isNight,
      inWater,
      round: activeArena.round,
      defenseMode: activeDefenseMode,
    });
  }, [
    enableMasterPreviews,
    defender,
    defenderSpecies,
    effectiveBallId,
    inCave,
    isNight,
    inWater,
    activeArena.round,
    activeDefenseMode,
  ]);

  const handleAttemptWildEscape = (masterOverride = escapeMasterOverride) => {
    if (!attacker || !defender) return;
    const res = evaluateWildEscape(attacker, defender, { masterOverride });
    if (res.canAttempt && isTrackerAutoCounting) {
      const targetRef = activeTurnTracker.activeTurnRefId ?? attackerRefId;
      const targetSide =
        targetRef === attackerRefId
          ? 'attacker'
          : targetRef === defenderRefId
            ? 'defender'
            : null;
      incrementCombatantActions(targetRef, targetSide, 1);
    }
    logCombatEvent('info', res.summaryText);
    setLastWildEscapeResult(res);
  };

  const handleRollCombatDisobedience = () => {
    if (!attacker || !attackerOwnerTrainer) return;
    const res = rollCombatDisobedienceCheck(attacker, attackerOwnerTrainer);
    logCombatEvent('status', res.summaryIt);
  };

  const handleRollTrainerThrow = () => {
    const throwRes = rollTrainerCaptureThrow(trainer);
    patchLiveBattle({
      throwRollResult: throwRes.throwRoll,
    });
    logCombatEvent('capture', throwRes.summaryText);
  };

  const handleAttemptCapture = async () => {
    if (!defender || !defenderSpecies) return;
    if (!defender.isWild || activeNpcTrainer) {
      setAddedCaughtDestination(null);
      setAddedCaughtMsg(
        'Puoi lanciare Poké Ball solo contro Pokémon selvatici!',
      );
      return;
    }
    if (
      effectiveCaptureResult &&
      (Boolean(effectiveCaptureResult.caughtPokemon) ||
        effectiveCaptureResult.outcome === 'caught')
    ) {
      setAddedCaughtDestination(null);
      setAddedCaughtMsg(
        "C'è già un Pokémon selvatico catturato in attesa di essere riscattato.",
      );
      return;
    }
    if (
      isLive &&
      uiRole !== 'master' &&
      activeTurnTracker.active &&
      !activeTurnTracker.freeplayPaused
    ) {
      const roomState = useRoomStore.getState();
      const localPlayerId = roomState.playerId;
      const targetTurnRef = activeTurnTracker.activeTurnRefId ?? attackerRefId;
      const activeTurnEntry = targetTurnRef
        ? (activeTurnTracker.entries.find((e) => e.refId === targetTurnRef) ??
          null)
        : null;
      const isOwnTrainerTurn = Boolean(
        localPlayerId &&
          activeTurnEntry?.entityKind === 'trainer' &&
          activeTurnEntry.ownerId === localPlayerId,
      );
      const isOwnPokemonTurn = Boolean(
        targetTurnRef &&
          (roomState.roomDoc
            ? isPokemonOwnedByPlayerInRoomDoc(
                roomState.roomDoc,
                localPlayerId,
                targetTurnRef,
              )
            : localPlayerId &&
              (targetTurnRef.startsWith(`${localPlayerId}:`)
                ? team.some(
                    (m) =>
                      m.instanceId ===
                      targetTurnRef.slice(localPlayerId.length + 1),
                  )
                : !targetTurnRef.includes(':') &&
                  team.some((m) => m.instanceId === targetTurnRef))),
      );
      if (!targetTurnRef || (!isOwnPokemonTurn && !isOwnTrainerTurn)) {
        setAddedCaughtDestination(null);
        setAddedCaughtMsg(
          'Puoi lanciare una Poké Ball solo durante il tuo turno!',
        );
        return;
      }
    }
    const normTrainer = normalizeTrainer(trainer);
    const owned = getInventoryCount(normTrainer, effectiveBallId);
    const isFreeBalls = Boolean(masterBattleOptions.freePokeballs);
    const shouldConsumeBall =
      !isFreeBalls && (uiRole === 'player' || consumeBallFromBag);

    if (shouldConsumeBall && owned <= 0) {
      setAddedCaughtDestination(null);
      setAddedCaughtMsg(
        `Nessuna ${POKEBALL_CONFIGS[effectiveBallId]?.nameIt ?? effectiveBallId} disponibile nello Zaino! Acquista dal Pokémarket oppure chiedi al Master di attivare "Poké Ball illimitate".`,
      );
      return;
    }

    if (isLive && uiRole !== 'master') {
      if (attemptingCaptureRef.current) return;
      attemptingCaptureRef.current = true;
      try {
        const attemptAction =
          attemptRoomWildCapture ??
          useRoomStore.getState().attemptRoomWildCapture;
        const targetDefenderRefId =
          defenderRefId ?? `wild:${defender.instanceId}`;
        const res = await attemptAction({
          ballId: effectiveBallId,
          defenderRefId: targetDefenderRefId,
          options: {
            inCave,
            isNight,
            inWater,
          },
        });
        if (!res.ok) {
          setAddedCaughtDestination(null);
          setAddedCaughtMsg(
            res.reason ?? 'Impossibile completare il tentativo di cattura.',
          );
          return;
        }
        setAddedCaughtDestination(null);
        setAddedCaughtMsg(null);
        setBallFetchMsg(null);
      } finally {
        attemptingCaptureRef.current = false;
      }
      return;
    }

    const alreadyOwnedSpecies =
      team.some((p) => p.speciesId === defender.speciesId) ||
      (normTrainer.pcBox ?? []).some((p) => p.speciesId === defender.speciesId) ||
      (normTrainer.pokedex?.caughtSpeciesIds ?? []).includes(defender.speciesId);
    const isTargetDynamax =
      activeBattlefield.defenderTransform?.kind === 'dynamax' ||
      activeBattlefield.defenderTransform?.kind === 'gigamax';

    const activeAllies: Array<{ refId: string; pokemon: PokemonInstance }> = [];
    const seenAllyRefs = new Set<string>();
    for (const refId of battleSides.allySideIds) {
      const mon = combatantsById[refId];
      if (mon && !seenAllyRefs.has(refId)) {
        seenAllyRefs.add(refId);
        activeAllies.push({ refId, pokemon: mon });
      }
    }
    if (activeAllies.length === 0) {
      if (
        attacker &&
        attackerRefId &&
        !attacker.isWild &&
        !seenAllyRefs.has(attackerRefId)
      ) {
        seenAllyRefs.add(attackerRefId);
        activeAllies.push({ refId: attackerRefId, pokemon: attacker });
      }
      if (
        defender &&
        defenderRefId &&
        !defender.isWild &&
        !seenAllyRefs.has(defenderRefId)
      ) {
        seenAllyRefs.add(defenderRefId);
        activeAllies.push({ refId: defenderRefId, pokemon: defender });
      }
    }

    const workflow = resolveCaptureWorkflow({
      trainer: normTrainer,
      wildPokemon: defender,
      species: defenderSpecies,
      ballId: effectiveBallId,
      options: {
        inCave,
        isNight,
        inWater,
        round: activeArena.round,
        defenseMode: activeDefenseMode,
        alreadyOwnedSpecies,
        isTargetDynamax,
      },
      shouldConsumeBall,
      activeAllies,
      alreadyTriggeredBallFetchRefIds: activeBattlefield.ballFetchTriggeredByRefIds,
    });

    if (workflow.inventoryChanged) {
      updateTrainer({ inventory: workflow.updatedTrainer.inventory });
    }

    if (isTrackerAutoCounting) {
      const targetRef = activeTurnTracker.activeTurnRefId ?? attackerRefId;
      const targetSide =
        targetRef === attackerRefId
          ? 'attacker'
          : targetRef === defenderRefId
            ? 'defender'
            : null;
      incrementCombatantActions(targetRef, targetSide, 1);
    }

    const rawRes = workflow.captureResult;
    const res: CaptureAttemptResult =
      rawRes.caughtPokemon !== null
        ? {
            ...rawRes,
            capturedWildInstanceId:
              rawRes.capturedWildInstanceId ?? defender.instanceId,
            capturedWildRefId:
              defenderRefId ??
              rawRes.capturedWildRefId ??
              `wild:${defender.instanceId}`,
          }
        : rawRes;
    const ballFetchNote = workflow.ballFetchNote;
    if (res.caughtPokemon !== null) {
      setLastCapturedWildInfo({
        pokemonId: defender.instanceId,
        name: defender.nickname,
        isBossOrAlpha: Boolean(
          defender.isAlpha || defender.specialWildTag === 'boss',
        ),
        round: activeArena.round,
      });
    } else if (workflow.ballFetch.triggered && workflow.ballFetch.allyRefId) {
      if (isLive) {
        void recordRoomBallFetch(workflow.ballFetch.allyRefId);
      } else {
        recordLocalBallFetch(workflow.ballFetch.allyRefId);
      }
    }

    setAddedCaughtDestination(null);
    setAddedCaughtMsg(null);
    setBallFetchMsg(ballFetchNote);
    patchLiveBattle({ captureResult: res });
    logCombatEvent('capture', res.summaryText);
    if (ballFetchNote) {
      logCombatEvent('capture', ballFetchNote);
    }
  };

  const handleAddCaughtToTeam = async () => {
    if (addingCaughtRef.current) return;
    if (!effectiveCaptureResult?.caughtPokemon) return;
    addingCaughtRef.current = true;
    setAddCaughtBusy(true);
    try {
      const caught = effectiveCaptureResult.caughtPokemon;
      let destination: 'added_to_team' | 'sent_to_pc' = 'added_to_team';
      let claimedNickname = caught.nickname;

      const hasBoundWildId = Boolean(
        effectiveCaptureResult.capturedWildInstanceId ||
          effectiveCaptureResult.capturedWildRefId,
      );
      const fallbackWildInstanceId =
        !hasBoundWildId &&
        defender?.isWild &&
        typeof defender.instanceId === 'string' &&
        defender.instanceId.trim().length > 0
          ? defender.instanceId
          : undefined;
      const fallbackWildRefId =
        !hasBoundWildId &&
        defender?.isWild &&
        typeof defenderRefId === 'string' &&
        defenderRefId.trim().length > 0
          ? defenderRefId
          : undefined;

      if (isLive) {
        const claimAction =
          claimRoomCapturedWild ?? useRoomStore.getState().claimRoomCapturedWild;
        const claimOptions: ClaimCapturedWildOptions = {};
        if (fallbackWildInstanceId) {
          claimOptions.fallbackWildInstanceId = fallbackWildInstanceId;
        }
        if (fallbackWildRefId) {
          claimOptions.fallbackWildRefId = fallbackWildRefId;
        }
        const res = await claimAction(claimOptions);
        if (!res.ok) {
          setAddedCaughtDestination(null);
          setAddedCaughtMsg(
            res.reason ?? 'Impossibile salvare il Pokémon catturato.',
          );
          return;
        }
        destination = res.destination ?? 'added_to_team';
        if (res.claimedPokemon?.nickname) {
          claimedNickname = res.claimedPokemon.nickname;
        }
      } else {
        const localRes = executeLocalCaptureClaim({
          captureResult: effectiveCaptureResult,
          defender,
          defenderRefId,
          activeBattlefield,
          activeTurnTracker,
          addCaughtOrObtainedPokemon,
          removeWildPokemon,
          updateArenaBattlefield,
          syncTurnTrackerUpdate,
          patchLiveBattle,
        });
        if (!localRes) return;
        destination = localRes.destination;
      }

      const msg =
        destination === 'sent_to_pc'
          ? `Squadra piena (6/6): ${claimedNickname} è stato inviato al Box PC!`
          : `${claimedNickname} aggiunto alla tua squadra!`;
      setAddedCaughtDestination(destination);
      setAddedCaughtMsg(msg);
      logCombatEvent('capture', msg);
    } finally {
      addingCaughtRef.current = false;
      setAddCaughtBusy(false);
    }
  };

  return {
    escapeMasterOverride,
    setEscapeMasterOverride,
    lastWildEscapeResult,
    setLastWildEscapeResult,
    ballFetchMsg,
    setBallFetchMsg,
    inCaveOverride,
    setInCaveOverride,
    isNightOverride,
    setIsNightOverride,
    inWaterOverride,
    setInWaterOverride,
    inCave,
    isNight,
    inWater,
    hasCaptureEnvOverride,
    consumeBallFromBag,
    setConsumeBallFromBag,
    addedCaughtMsg,
    setAddedCaughtMsg,
    addedCaughtDestination,
    setAddedCaughtDestination,
    addCaughtBusy,
    captureParams,
    handleAttemptWildEscape,
    handleRollCombatDisobedience,
    handleRollTrainerThrow,
    handleAttemptCapture,
    handleAddCaughtToTeam,
  };
}
