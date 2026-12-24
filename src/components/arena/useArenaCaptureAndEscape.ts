import { useMemo, useRef, useState } from 'react';
import {
  POKEBALL_CONFIGS,
  adjustInventory,
  attemptCapture,
  calculateCaptureParameters,
  deriveCaptureFlagsFromSceneClock,
  evaluateWildEscape,
  getInventoryCount,
  normalizeTrainer,
  removeCombatantFromTracker,
  resolveBallFetchRecovery,
  rollCombatDisobedienceCheck,
  rollDicePool,
  type CaptureAttemptResult,
  type EvaluateWildEscapeResult,
} from '../../engine';
import type { resolveBattleSides } from '../../engine/multiBattle';
import type { RoomLiveBattleState } from '../../services/roomHelpers';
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
}

export function useArenaCaptureAndEscape(
  params: UseArenaCaptureAndEscapeParams,
) {
  const {
    isLive,
    uiRole,
    trainer,
    team,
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
    addRoomCaughtPokemon,
    removeRoomWild,
    addCaughtOrObtainedPokemon,
    removeWildPokemon,
    updateRoomBattlefield,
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
  const [addCaughtBusy, setAddCaughtBusy] = useState(false);
  const addingCaughtRef = useRef(false);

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
    if (!defender || !defenderSpecies) return null;
    return calculateCaptureParameters(defender, defenderSpecies, effectiveBallId, {
      inCave,
      isNight,
      inWater,
      round: activeArena.round,
      defenseMode: activeDefenseMode,
    });
  }, [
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
    const pool = Math.max(trainer.dexterity, trainer.strength) + trainer.throwSkill;
    const roll = rollDicePool(pool);
    patchLiveBattle({
      throwRollResult: {
        pool,
        dice: roll.dice,
        successes: roll.successes,
        throwerName: trainer.name,
      },
    });
    logCombatEvent(
      'capture',
      `${trainer.name} lancia la Poké Ball (${pool} d6): ${roll.successes} successi.`,
    );
  };

  const handleAttemptCapture = () => {
    if (!defender || !defenderSpecies) return;
    if (!defender.isWild || activeNpcTrainer) {
      setAddedCaughtMsg(
        'Puoi lanciare Poké Ball solo contro Pokémon selvatici!',
      );
      return;
    }
    const normTrainer = normalizeTrainer(trainer);
    const owned = getInventoryCount(normTrainer, effectiveBallId);
    const isFreeBalls = Boolean(masterBattleOptions.freePokeballs);
    const shouldConsumeBall =
      !isFreeBalls && (uiRole === 'player' || consumeBallFromBag);

    if (shouldConsumeBall && owned <= 0) {
      setAddedCaughtMsg(
        `Nessuna ${POKEBALL_CONFIGS[effectiveBallId]?.nameIt ?? effectiveBallId} disponibile nello Zaino! Acquista dal Pokémarket oppure chiedi al Master di attivare "Poké Ball illimitate".`,
      );
      return;
    }

    const alreadyOwnedSpecies =
      team.some((p) => p.speciesId === defender.speciesId) ||
      (normTrainer.pcBox ?? []).some((p) => p.speciesId === defender.speciesId) ||
      (normTrainer.pokedex?.caughtSpeciesIds ?? []).includes(defender.speciesId);
    const isTargetDynamax =
      activeBattlefield.defenderTransform?.kind === 'dynamax' ||
      activeBattlefield.defenderTransform?.kind === 'gigamax';

    const res = attemptCapture(defender, defenderSpecies, effectiveBallId, {
      inCave,
      isNight,
      inWater,
      round: activeArena.round,
      defenseMode: activeDefenseMode,
      alreadyOwnedSpecies,
      isTargetDynamax,
    });

    let nextTrainerAfterBall = normTrainer;
    if (shouldConsumeBall) {
      nextTrainerAfterBall = adjustInventory(normTrainer, effectiveBallId, -1);
      updateTrainer({ inventory: nextTrainerAfterBall.inventory });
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

    let ballFetchNote: string | null = null;
    if (res.caughtPokemon !== null) {
      setLastCapturedWildInfo({
        pokemonId: defender.instanceId,
        name: defender.nickname,
        isBossOrAlpha: Boolean(
          defender.isAlpha || defender.specialWildTag === 'boss',
        ),
        round: activeArena.round,
      });
    } else if (shouldConsumeBall) {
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

      const ballFetchRes = resolveBallFetchRecovery({
        captureSucceeded: false,
        thrownBallId: effectiveBallId,
        activeAllies,
        alreadyTriggeredRefIds: activeBattlefield.ballFetchTriggeredByRefIds,
      });
      if (ballFetchRes.triggered && ballFetchRes.allyRefId) {
        const refundedTrainer = adjustInventory(
          nextTrainerAfterBall,
          effectiveBallId,
          1,
        );
        updateTrainer({ inventory: refundedTrainer.inventory });
        if (isLive) {
          void recordRoomBallFetch(ballFetchRes.allyRefId);
        } else {
          recordLocalBallFetch(ballFetchRes.allyRefId);
        }
        ballFetchNote =
          ballFetchRes.noteIt ??
          `🐾 Raccattapalle: recuperata 1× ${POKEBALL_CONFIGS[effectiveBallId].nameIt}!`;
      }
    }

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
    if (!effectiveCaptureResult?.caughtPokemon || !defender) return;
    addingCaughtRef.current = true;
    setAddCaughtBusy(true);
    try {
      const caught = effectiveCaptureResult.caughtPokemon;
      let destination: 'added_to_team' | 'sent_to_pc' = 'added_to_team';

      if (isLive) {
        const res = await addRoomCaughtPokemon(caught);
        if (!res.ok) {
          setAddedCaughtMsg(
            res.reason ?? 'Impossibile salvare il Pokémon catturato.',
          );
          return;
        }
        destination = res.destination ?? 'added_to_team';
        if (defender.isWild) {
          void removeRoomWild(defender.instanceId);
        }
      } else {
        const res = addCaughtOrObtainedPokemon(caught);
        destination = res.destination;
        if (defender.isWild) {
          removeWildPokemon(defender.instanceId);
        }
      }

      // Remove caught wild combatant from Turn Tracker and foeSideIds
      if (defenderRefId) {
        const nextFoes = (activeBattlefield.foeSideIds ?? []).filter(
          (id) => id !== defenderRefId,
        );
        if (nextFoes.length !== (activeBattlefield.foeSideIds?.length ?? 0)) {
          if (isLive) {
            void updateRoomBattlefield({ foeSideIds: nextFoes });
          } else {
            updateArenaBattlefield({ foeSideIds: nextFoes });
          }
        }
        if (
          activeTurnTracker.active &&
          activeTurnTracker.entries.some((e) => e.refId === defenderRefId)
        ) {
          const nextTracker = removeCombatantFromTracker(
            activeTurnTracker,
            defenderRefId,
          );
          syncTurnTrackerUpdate({ tracker: nextTracker });
        }
      }

      const msg =
        destination === 'sent_to_pc'
          ? `Squadra piena (6/6): ${caught.nickname} è stato inviato al Box PC!`
          : `${caught.nickname} aggiunto alla tua squadra!`;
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
    addCaughtBusy,
    captureParams,
    handleAttemptWildEscape,
    handleRollCombatDisobedience,
    handleRollTrainerThrow,
    handleAttemptCapture,
    handleAddCaughtToTeam,
  };
}
