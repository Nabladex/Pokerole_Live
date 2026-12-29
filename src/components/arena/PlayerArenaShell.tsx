import { memo, useMemo, useRef, useState, type ComponentProps } from 'react';
import {
  activateDynamax,
  activateMegaEvolution,
  activateTerastallize,
  applyDamageToPokemon,
  applyTerrainActivationToCombatants,
  calculateDerivedStats,
  canUseMoveAsPriorityReaction,
  checkPsychicTerrainMoveBlock,
  createEmptyTransformation,
  getDefenderShieldReduction,
  getEffectiveTypesWithEnvironment,
  getFreezeIceBlockStats,
  getHeldItemBattleMetadata,
  maintainMegaEvolution,
  markTeraFirstMoveUsed,
  resolveMultiHitAttack,
  resolvePostMoveEffects,
  revertMegaEvolution,
  rollInitiative,
  rollMorphosynchroStatusCure,
  shouldConsumeTeraFirstMove,
} from '../../engine';
import { checkDisabledMoveRestriction } from '../../engine/arenaActionRules';
import { resolveTargetSecondaryEffects } from '../../engine/combatEffects';
import type {
  PokemonInstance,
  PokemonType,
  StatModifiers,
} from '../../types';
import { applyItemToPokemon } from '../../engine/items';
import {
  getLocalizedItemName,
  getLocalizedMoveName,
  useI18n,
} from '../../i18n';
import { applyTrainerItemToPokemon } from '../../store/useGameStore';
import {
  PlayerArenaView,
  type PlayerCombatantGroup,
} from '../PlayerArenaView';
import {
  applyPostMoveHealing,
  buildBattleContext,
  resolveEffectiveMoveTypeWithContext,
} from './battleContextHelpers';
import {
  buildAccuracyInput,
  buildCombatantTransformPatch,
  buildDamageApplicationOptions,
  clampDynamaxHpForMega,
} from './helpers';
import type { ArenaTabProps } from './types';
import { useArenaActionControllers } from './useArenaActionControllers';
import { useArenaDerivedState } from './useArenaDerivedState';

const MemoPlayerArenaView = memo(PlayerArenaView);
const EMPTY_TARGET_IDS: string[] = [];

type PlayerArenaViewProps = ComponentProps<typeof PlayerArenaView>;

export function PlayerArenaShell({
  data,
  pendingArenaRequest = null,
  arenaFocusToken = 0,
  onCompleteMasterRequest,
  onDismissMasterRequest,
}: ArenaTabProps) {
  const { lang, t } = useI18n();
  const derived = useArenaDerivedState(data);
  const {
    team,
    normalizedTrainer,
    swapArenaCombatants,
    setArenaActionNumber,
    setArenaModifier,
    applyArenaMoveStatChange,
    resetArenaModifiers,
    clearCombatLog,
    updateTrainer,
    roomCode,
    roomHideEnemyDetails,
    roomPlayerId,
    swapRoomCombatants,
    setRoomActionNumber,
    setRoomModifier,
    applyRoomMoveStatChange,
    resetRoomModifiers,
    clearRoomLog,
    applyRoomBagItem,
    isLive,
    isRoomMaster,
    activeDefenseMode,
    activeWeather,
    activeSceneClock,
    activeArena,
    masterBattleOptions,
    activeBattlefield,
    patchBattlefield,
    roomCombatants,
    groupedRoomCombatants,
    groupedLocalCombatants,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    trickRoomActive,
    activeTurnTracker,
    isTrackerAutoCounting,
    pendingEntryAbilities,
    dismissedVictoryKey,
    setDismissedVictoryKey,
    activeNpcTrainer,
    victoryCandidate,
    combatDisobedienceInfo,
    effectiveAttackerActionNumber,
    hitChecklist,
    setHitChecklist,
    setHitResolved,
    setWillSpentForRoll,
    setOverrideOutOfRange,
    pendingPivotSwitch,
    setPendingPivotSwitch,
    pendingEmergencyPivot,
    setPendingEmergencyPivot,
    useZMoveNext,
    setUseZMoveNext,
    effectiveHoldBackHalf,
    effectiveShieldActive,
    effectiveExtraDice,
    effectiveAttackerInit,
    effectiveDefenderInit,
    effectiveAccuracyResult,
    effectiveReactionResult,
    effectiveDamageResult,
    effectiveDamageApplied,
    effectiveEffectsApplied,
    effectiveHitResolved,
    effectiveBallId,
    effectiveThrowRollResult,
    effectiveCaptureResult,
    attackerIgnoredPain,
    defenderIgnoredPain,
    activeMoveId,
    selectedMove,
    clashMove,
    manualTargetIds,
    lastMultiHitSummary,
    combatantsById,
    combatantOwnerById,
    battleSides,
    activeBattlefieldPokemon,
    activeRedirections,
    resolvedMoveTargets,
    activePendingReactions,
    multiKoQueue,
    attackerDerived,
    defenderDerived,
    mutateCombatantPokemon,
    replaceCombatantPokemon,
    logCombatEvent,
    applyWeatherChangeUnified,
    patchLiveBattle,
    applyHeldBerryCheck,
    resolveActivePendingReaction,
  } = derived;

  const {
    turnTracker: { incrementCombatantActions },
    endRound: {
      handleEndRound,
      handleCompleteTurn,
      handleConsumeBlockingStatusAndAdvance,
    },
    captureAndEscape: {
      lastWildEscapeResult,
      ballFetchMsg,
      setInCaveOverride,
      setIsNightOverride,
      setInWaterOverride,
      inCave,
      isNight,
      inWater,
      hasCaptureEnvOverride,
      addedCaughtMsg,
      addedCaughtDestination,
      captureTargetRefId,
      setCaptureTargetRefId,
      handleAttemptWildEscape,
      handleRollCombatDisobedience,
      handleRollTrainerThrow,
      handleAttemptCapture,
      handleAddCaughtToTeam,
    },
    fieldAndSession: {
      handleStartBattleRollInitiatives,
      handleApplyPendingEntryAbility,
      handleDismissPendingEntryAbility,
      handleCompleteBattleWithRewards,
      handleSelectSlotAsAttacker: rawHandleSelectSlotAsAttacker,
      handleToggleManualTarget,
      handleSpendWillForPain,
    },
    reactionsAndSwitch: {
      handlePlayerResolvePendingReactionById,
      handleDeployConfirmedMultiKoReplacements,
      handleSwitchCombatant,
      handleCompleteEmergencyPivot,
      handleReaction,
      handleUseDefenderReactionMove,
    },
    combatResolution: {
      resolveHitError,
      clearResolveHitError,
      handleResolveHitOneTap,
      handleRollAccuracy,
      handleApplyDamage,
      handleApplyMoveEffects,
      handleAttackFreezeIceBlock,
    },
  } = useArenaActionControllers({
    derived,
    enableMasterPreviews: false,
  });

  const [overrideDisabledMove, setOverrideDisabledMove] = useState(false);

  const normPlayerTrainer = normalizedTrainer;
  const playerOwnTeam = useMemo<
    Array<{ refId: string; pokemon: PokemonInstance }>
  >(
    () =>
      isLive
        ? roomCombatants
            .filter((c) => c.isLocalOwner)
            .map((c) => ({ refId: c.refId, pokemon: c.pokemon }))
        : team.map((pk) => ({ refId: pk.instanceId, pokemon: pk })),
    [isLive, roomCombatants, team],
  );

  const playerGroups = useMemo<PlayerCombatantGroup[]>(
    () =>
      isLive
        ? groupedRoomCombatants.map((g) => ({
            key: g.key,
            label: g.label,
            items: g.items.map((c) => ({ refId: c.refId, pokemon: c.pokemon })),
          }))
        : groupedLocalCombatants.map((g) => ({
            key: g.key,
            label: g.label,
            items: g.items.map((pk) => ({ refId: pk.instanceId, pokemon: pk })),
          })),
    [isLive, groupedRoomCombatants, groupedLocalCombatants],
  );

  const playerPendingPivotSwitch = useMemo(
    () =>
      pendingPivotSwitch
        ? {
            fromRefId: pendingPivotSwitch.fromRefId,
            fromNickname: pendingPivotSwitch.fromNickname,
            moveNameIt: pendingPivotSwitch.moveNameIt,
            passesStatBoosts: pendingPivotSwitch.passesStatBoosts,
            savedActionNumber: pendingPivotSwitch.savedActionNumber,
            isBatonPass: pendingPivotSwitch.isBatonPass,
            batonPassSummaryNotes:
              pendingPivotSwitch.batonPassPayload?.summaryNotesIt,
          }
        : null,
    [pendingPivotSwitch],
  );

  const playerPendingEntryAbilities = useMemo(
    () =>
      isLive
        ? pendingEntryAbilities.filter((prompt) =>
            playerOwnTeam.some(
              (it) =>
                it.refId === prompt.combatantRefId ||
                it.pokemon.instanceId === prompt.pokemonId,
            ),
          )
        : pendingEntryAbilities,
    [isLive, pendingEntryAbilities, playerOwnTeam],
  );

  const playerVictoryBanner = useMemo(
    () =>
      victoryCandidate && dismissedVictoryKey !== victoryCandidate.key
        ? victoryCandidate
        : null,
    [victoryCandidate, dismissedVictoryKey],
  );

  const playerCombatantSlots = useMemo(
    () =>
      [
        ...battleSides.allySideIds.map((refId) => {
          const pokemon = combatantsById[refId];
          if (!pokemon) return null;
          const species = data.speciesMap[pokemon.speciesId];
          const maxHp = species
            ? calculateDerivedStats(
                pokemon,
                species,
                activeDefenseMode,
              ).maxHp
            : Math.max(1, pokemon.currentHp);
          return {
            refId,
            pokemon,
            species,
            ownerId: combatantOwnerById[refId],
            displayName: pokemon.nickname,
            side: 'ally' as const,
            maxHp,
          };
        }),
        ...battleSides.foeSideIds.map((refId) => {
          const pokemon = combatantsById[refId];
          if (!pokemon) return null;
          const species = data.speciesMap[pokemon.speciesId];
          const maxHp = species
            ? calculateDerivedStats(
                pokemon,
                species,
                activeDefenseMode,
              ).maxHp
            : Math.max(1, pokemon.currentHp);
          return {
            refId,
            pokemon,
            species,
            ownerId: combatantOwnerById[refId],
            displayName: pokemon.nickname,
            side: 'foe' as const,
            maxHp,
          };
        }),
      ].filter((s): s is NonNullable<typeof s> => s !== null),
    [
      battleSides,
      combatantsById,
      combatantOwnerById,
      data.speciesMap,
      activeDefenseMode,
    ],
  );

  const playerSelectedTargetIds = useMemo(
    () =>
      manualTargetIds ??
      resolvedMoveTargets?.targetRefIds ??
      (defenderRefId ? [defenderRefId] : EMPTY_TARGET_IDS),
    [manualTargetIds, resolvedMoveTargets, defenderRefId],
  );

  const currentCallbacks = {
    onCompleteEmergencyPivot: handleCompleteEmergencyPivot,
    onDismissEmergencyPivot: () => setPendingEmergencyPivot(null),
    onSelectMove: (id: string) => {
      setOverrideDisabledMove(false);
      patchLiveBattle({ selectedMoveId: id });
    },
    onUseMove: () => {
      const disabledCheck = checkDisabledMoveRestriction({
        pokemon: attacker,
        move: selectedMove,
        masterOverride: overrideDisabledMove,
      });
      if (!disabledCheck.allowed) {
        logCombatEvent(
          'status',
          (lang === 'it' ? disabledCheck.softWarningIt : undefined) ??
            (attacker && selectedMove
              ? t('playerArena.shell.disabledMoveNamedFallback', {
                  pokemon: attacker.nickname,
                  move: getLocalizedMoveName(selectedMove, lang),
                })
              : t('playerArena.shell.disabledMoveBlockedFallback')),
        );
        return;
      }
      if (attacker && attackerSpecies && selectedMove) {
        const psychicMoveBlock = checkPsychicTerrainMoveBlock(
          activeBattlefield.terrain,
          attacker,
          attackerSpecies,
          selectedMove,
          {
            activeTransform: activeBattlefield.attackerTransform,
            itemsMap: data.itemsMap,
            fieldContext: defender ? { opponents: [defender] } : undefined,
            masterOverride: overrideDisabledMove,
          },
        );
        if (psychicMoveBlock.blocked) {
          logCombatEvent(
            'status',
            `⚠️ ${
              (lang === 'it' ? psychicMoveBlock.blockedReason : undefined) ??
              t('playerArena.shell.psychicTerrainMoveBlockedFallback', {
                pokemon: attacker.nickname,
                move: getLocalizedMoveName(selectedMove, lang),
              })
            }`,
          );
          return;
        }
      }
      void handleRollAccuracy(true, { overrideDisabledMove });
      if (
        pendingArenaRequest?.kind === 'arena_reaction' &&
        (pendingArenaRequest.reaction === 'arena_action' ||
          pendingArenaRequest.reaction === 'reaction')
      ) {
        onCompleteMasterRequest?.(
          t('playerArena.shell.moveUsed', {
            move: selectedMove
              ? getLocalizedMoveName(selectedMove, lang)
              : t('playerArena.shell.attackFallback'),
          }),
        );
      }
    },
    onUseMultiHit: (hits: number) => {
      if (
        !selectedMove ||
        !attacker ||
        !attackerSpecies ||
        !defender ||
        !defenderSpecies ||
        !defenderRefId
      ) {
        return;
      }
      const disabledMultiCheck = checkDisabledMoveRestriction({
        pokemon: attacker,
        move: selectedMove,
        masterOverride: overrideDisabledMove,
      });
      if (!disabledMultiCheck.allowed) {
        logCombatEvent(
          'status',
          (lang === 'it' ? disabledMultiCheck.softWarningIt : undefined) ??
            t('playerArena.shell.disabledMoveNamedFallback', {
              pokemon: attacker.nickname,
              move: getLocalizedMoveName(selectedMove, lang),
            }),
        );
        return;
      }
      if (
        disabledMultiCheck.overriddenByMaster &&
        disabledMultiCheck.softWarningIt
      ) {
        logCombatEvent('status', disabledMultiCheck.softWarningIt);
      }
      const psychicMultiBlock = checkPsychicTerrainMoveBlock(
        activeBattlefield.terrain,
        attacker,
        attackerSpecies,
        selectedMove,
        {
          activeTransform: activeBattlefield.attackerTransform,
          itemsMap: data.itemsMap,
          fieldContext: { opponents: [defender] },
          masterOverride: overrideDisabledMove,
        },
      );
      if (psychicMultiBlock.blocked) {
        logCombatEvent(
          'status',
          `⚠️ ${
            (lang === 'it' ? psychicMultiBlock.blockedReason : undefined) ??
            t('playerArena.shell.psychicTerrainMoveBlockedFallback', {
              pokemon: attacker.nickname,
              move: getLocalizedMoveName(selectedMove, lang),
            })
          }`,
        );
        return;
      }
      const clampedHits = Math.max(1, Math.min(5, Math.floor(hits)));
      const res = resolveMultiHitAttack(
        {
          ...buildAccuracyInput({
            attacker,
            attackerSpecies,
            move: selectedMove,
            defender,
            actionNumber: effectiveAttackerActionNumber,
            defenseMode: activeDefenseMode,
            battlefield: activeBattlefield,
            weather: activeWeather,
            attackerRefId,
            defenderRefId,
            attackerModifiers: activeArena.attackerModifiers,
            ignoredPainSuccesses: attackerIgnoredPain,
            extraDice: effectiveExtraDice,
          }),
          activePokemon: activeBattlefieldPokemon,
          itemsMap: data.itemsMap,
        },
        {
          attacker,
          attackerSpecies,
          defender,
          defenderSpecies,
          move: selectedMove,
          defenseMode: activeDefenseMode,
          attackerModifiers: activeArena.attackerModifiers,
          defenderModifiers: activeArena.defenderModifiers,
          ignoredPainSuccesses: attackerIgnoredPain,
          holdBackHalf: effectiveHoldBackHalf,
          shieldReduction: effectiveShieldActive
            ? getDefenderShieldReduction(defender, data.movesMap)
            : 0,
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
          defenderScreens: activeBattlefield.defenderScreens,
          attackerTransform: activeBattlefield.attackerTransform,
          defenderTransform: activeBattlefield.defenderTransform,
          defenderCover: activeBattlefield.defenderCover,
          envChallenge: activeBattlefield.envChallenge,
          itemsMap: data.itemsMap,
          activePokemon: activeBattlefieldPokemon,
        },
        clampedHits,
        data.typeChart,
      );
      if (res.blockedByOutOfRange) {
        logCombatEvent(
          'attack',
          `🕳️ ${
            res.outOfRangeReasonIt ??
            `${defender.nickname} è Fuori Tiro: Multi-Colpo ${selectedMove.nameIt} manca il bersaglio!`
          }`,
        );
        incrementCombatantActions(attackerRefId, 'attacker', res.hitsAttempted);
        return;
      }
      if (res.isVulnerableHit && defender.outOfRange) {
        logCombatEvent(
          'attack',
          `⚠️ Vulnerabilità! ${defender.nickname} (${defender.outOfRange.moveNameIt}) è vulnerabile a ${selectedMove.nameIt}: nessuna Reazione, ignora Scudi, Ripari e Schermi, +2 Danni Extra [p. 87].`,
        );
      }
      if (
        res.hitsLanded > 0 &&
        shouldConsumeTeraFirstMove({
          attackerTransform: activeBattlefield.attackerTransform,
          attackerSpecies,
          effectiveAttackerTypes: getEffectiveTypesWithEnvironment(
            attackerSpecies.types,
            activeBattlefield.envChallenge,
          ),
          move: selectedMove,
          effectiveMoveType: resolveEffectiveMoveTypeWithContext(
            selectedMove,
            buildBattleContext({
              weather: activeWeather,
              terrain: activeBattlefield.terrain,
            }),
          ),
        })
      ) {
        const nextTransform = markTeraFirstMoveUsed(
          activeBattlefield.attackerTransform,
        );
        patchBattlefield({
          attackerTransform: nextTransform,
          ...(attackerRefId
            ? {
                transformsByRefId: {
                  ...(activeBattlefield.transformsByRefId ?? {}),
                  [attackerRefId]: nextTransform,
                },
              }
            : {}),
        });
      }
      incrementCombatantActions(attackerRefId, 'attacker', res.hitsAttempted);
      const extraNotes: string[] = [];
      let nextAttacker: PokemonInstance = res.updatedAttacker
        ? { ...res.updatedAttacker }
        : { ...attacker };
      let nextDefender: PokemonInstance = res.updatedDefender
        ? { ...res.updatedDefender }
        : { ...defender };
      let attackerChanged = Boolean(res.updatedAttacker);
      let defenderChanged = Boolean(res.hitsLanded > 0 && res.updatedDefender);

      if (selectedMove.costsWillPoint) {
        const localizedMoveName = getLocalizedMoveName(selectedMove, lang);
        if (res.willSpent) {
          attackerChanged = true;
          setWillSpentForRoll(true);
          extraNotes.push(
            t('playerArena.shell.moveWillSpentNote', {
              pokemon: nextAttacker.nickname,
              move: localizedMoveName,
            }),
          );
        } else if (res.willWarningIt) {
          extraNotes.push(
            t('playerArena.shell.moveNoWillNote', {
              pokemon: nextAttacker.nickname,
              move: localizedMoveName,
            }),
          );
        } else if (res.willNoteIt) {
          extraNotes.push(res.willNoteIt);
        }
      }

      const atkHeldMeta = getHeldItemBattleMetadata(
        nextAttacker.heldItem,
        data.itemsMap,
      );
      if (atkHeldMeta.isChoiceItem && !nextAttacker.choiceLockedMoveId) {
        nextAttacker = {
          ...nextAttacker,
          choiceLockedMoveId: selectedMove.id,
        };
        attackerChanged = true;
      }

      if (!(res.hitsLanded > 0 && res.updatedDefender) && res.totalDamage > 0) {
        const applied = applyDamageToPokemon(
          nextDefender,
          defenderSpecies,
          res.totalDamage,
          activeDefenseMode,
          buildDamageApplicationOptions({
            attacker: nextAttacker,
            move: selectedMove,
            itemsMap: data.itemsMap,
          }),
        );
        if (applied.survivalNoteIt) {
          extraNotes.push(applied.survivalNoteIt);
        }
        nextDefender = applied.updatedPokemon;
        defenderChanged = true;
      }

      if (res.hitsLanded > 0) {
        const atkMaxHp =
          attackerDerived?.maxHp ??
          calculateDerivedStats(
            nextAttacker,
            attackerSpecies,
            activeDefenseMode,
          ).maxHp;
        const postRes = resolvePostMoveEffects({
          move: selectedMove,
          attacker: nextAttacker,
          defender: nextDefender,
          attackerTypes: attackerSpecies.types,
          defenderTypes: defenderSpecies.types,
          attackerMaxHp: atkMaxHp,
          attackerTransform: activeBattlefield.attackerTransform,
          defenderTransform: activeBattlefield.defenderTransform,
          damageDealt: res.totalDamage,
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
          chanceResults: res.chanceResults,
          itemsMap: data.itemsMap,
          activePokemon: activeBattlefieldPokemon,
        });

        const secondaryRes = resolveTargetSecondaryEffects({
          move: selectedMove,
          attacker: nextAttacker,
          target: nextDefender,
          targetSpecies: defenderSpecies,
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
          attackDodged: false,
          applySelfEffects: true,
          attackerModifiers: activeArena.attackerModifiers,
          attackerChannels: activeArena.attackerModifierChannels,
          targetModifiers: activeArena.defenderModifiers,
          targetChannels: activeArena.defenderModifierChannels,
          chanceResults: res.chanceResults,
          postMoveFlinch: postRes.applyFlinchToDefender,
          postMoveTrappedRounds: postRes.applyTrappedRoundsToDefender,
          targetTransform: activeBattlefield.defenderTransform,
          itemsMap: data.itemsMap,
        });
        if (secondaryRes.updatedAttacker !== nextAttacker) {
          nextAttacker = secondaryRes.updatedAttacker;
          attackerChanged = true;
        }
        if (secondaryRes.updatedTarget !== nextDefender) {
          nextDefender = secondaryRes.updatedTarget;
          defenderChanged = true;
        }
        for (const [k, delta] of Object.entries(
          secondaryRes.attackerStatDeltas,
        ) as Array<[keyof StatModifiers, number | undefined]>) {
          if (!delta) continue;
          if (isLive) void applyRoomMoveStatChange('attacker', k, delta);
          else applyArenaMoveStatChange('attacker', k, delta);
        }
        for (const [k, delta] of Object.entries(
          secondaryRes.targetStatDeltas,
        ) as Array<[keyof StatModifiers, number | undefined]>) {
          if (!delta) continue;
          if (isLive) void applyRoomMoveStatChange('defender', k, delta);
          else applyArenaMoveStatChange('defender', k, delta);
        }
        for (const secNote of secondaryRes.notes) {
          if (!extraNotes.includes(secNote)) {
            extraNotes.push(secNote);
          }
        }

        if (postRes.attackerHealHp > 0 && nextAttacker.currentHp > 0) {
          const healRes = applyPostMoveHealing({
            pokemon: nextAttacker,
            maxHp: atkMaxHp,
            requestedHealHp: postRes.attackerHealHp,
            context: buildBattleContext({
              weather: activeWeather,
              terrain: activeBattlefield.terrain,
            }),
            sourceLabelIt: 'Assorbimento / Conchinella',
          });
          nextAttacker = healRes.updatedPokemon;
          attackerChanged = true;
          if (healRes.softWarningIt) {
            extraNotes.push(healRes.softWarningIt);
          }
        }
        if (postRes.nextWeather) {
          applyWeatherChangeUnified(postRes.nextWeather);
        }
        const bfPatch: Partial<typeof activeBattlefield> = {};
        if (postRes.clearTerrain) {
          bfPatch.terrain = 'none';
          bfPatch.terrainRoundsLeft = 0;
          bfPatch.grassyTerrainOwnerSide = undefined;
        }
        if (postRes.nextTerrain) {
          bfPatch.terrain = postRes.nextTerrain;
          bfPatch.terrainRoundsLeft = postRes.terrainRounds;
          bfPatch.grassyTerrainOwnerSide =
            postRes.nextTerrain === 'grassy' ? 'attacker' : undefined;
          const terrainAct = applyTerrainActivationToCombatants(
            postRes.nextTerrain,
            [
              ...(attackerRefId
                ? [
                    {
                      refId: attackerRefId,
                      pokemon: nextAttacker,
                      species: attackerSpecies,
                      activeTransform: activeBattlefield.attackerTransform,
                      fieldContext: { opponents: [nextDefender] },
                    },
                  ]
                : []),
              ...(defenderRefId && defenderRefId !== attackerRefId
                ? [
                    {
                      refId: defenderRefId,
                      pokemon: nextDefender,
                      species: defenderSpecies,
                      activeTransform: activeBattlefield.defenderTransform,
                      fieldContext: { opponents: [nextAttacker] },
                    },
                  ]
                : []),
            ],
            { itemsMap: data.itemsMap },
          );
          if (attackerRefId && terrainAct.updatedByRefId[attackerRefId]) {
            nextAttacker = terrainAct.updatedByRefId[attackerRefId];
            attackerChanged = true;
          }
          if (defenderRefId && terrainAct.updatedByRefId[defenderRefId]) {
            nextDefender = terrainAct.updatedByRefId[defenderRefId];
          }
          if (terrainAct.summariesIt.length > 0) {
            extraNotes.push(...terrainAct.summariesIt);
          }
        }
        if (postRes.clearAllScreens) {
          bfPatch.attackerScreens = [];
          bfPatch.defenderScreens = [];
          bfPatch.screenRoundsLeft = { attacker: {}, defender: {} };
        } else if (postRes.clearDefenderScreens) {
          bfPatch.defenderScreens = [];
          bfPatch.screenRoundsLeft = {
            attacker: {
              ...(activeBattlefield.screenRoundsLeft?.attacker ?? {}),
            },
            defender: {},
          };
        }
        if (postRes.clearAllSubstitutes) {
          if ((nextAttacker.substituteHp ?? 0) > 0) {
            const clearedAtk: PokemonInstance = { ...nextAttacker };
            delete clearedAtk.substituteHp;
            nextAttacker = clearedAtk;
            attackerChanged = true;
          }
          if ((nextDefender.substituteHp ?? 0) > 0) {
            const clearedDef: PokemonInstance = { ...nextDefender };
            delete clearedDef.substituteHp;
            nextDefender = clearedDef;
            defenderChanged = true;
          }
        }
        if (postRes.clearDefenderShield) {
          patchLiveBattle({ shieldActive: false });
        }
        if (
          postRes.addAttackerScreen &&
          !activeBattlefield.attackerScreens.includes(postRes.addAttackerScreen)
        ) {
          bfPatch.attackerScreens = [
            ...activeBattlefield.attackerScreens,
            postRes.addAttackerScreen,
          ];
        }
        if (
          postRes.addDefenderHazard &&
          !activeBattlefield.defenderHazards.includes(postRes.addDefenderHazard)
        ) {
          bfPatch.defenderHazards = [
            ...activeBattlefield.defenderHazards,
            postRes.addDefenderHazard,
          ];
        }
        if (Object.keys(bfPatch).length > 0) {
          patchBattlefield(bfPatch);
        }
        if (postRes.attackerStatChanges) {
          for (const [k, delta] of Object.entries(
            postRes.attackerStatChanges,
          ) as Array<[keyof StatModifiers, number | undefined]>) {
            if (!delta) continue;
            if (isLive) void applyRoomMoveStatChange('attacker', k, delta);
            else applyArenaMoveStatChange('attacker', k, delta);
          }
        }
        if (postRes.defenderStatBoosts) {
          for (const [k, delta] of Object.entries(
            postRes.defenderStatBoosts,
          ) as Array<[keyof StatModifiers, number | undefined]>) {
            if (!delta) continue;
            if (isLive) void applyRoomMoveStatChange('defender', k, delta);
            else applyArenaMoveStatChange('defender', k, delta);
          }
        }
        for (const ev of postRes.eventsIt) {
          if (!extraNotes.includes(ev)) {
            extraNotes.push(ev);
          }
        }
      }

      const defBerry = applyHeldBerryCheck(nextDefender, defenderSpecies);
      if (defBerry.logText) {
        extraNotes.push(defBerry.logText);
      }
      if (defBerry.pokemon !== nextDefender) {
        nextDefender = defBerry.pokemon;
        defenderChanged = true;
      }
      if (nextAttacker.currentHp > 0) {
        const atkBerry = applyHeldBerryCheck(nextAttacker, attackerSpecies);
        if (atkBerry.logText) {
          extraNotes.push(atkBerry.logText);
        }
        if (atkBerry.pokemon !== nextAttacker) {
          nextAttacker = atkBerry.pokemon;
          attackerChanged = true;
        }
      }

      if (defenderChanged) {
        replaceCombatantPokemon(defenderRefId, nextDefender);
      }
      if (attackerChanged && attackerRefId) {
        replaceCombatantPokemon(attackerRefId, nextAttacker);
      }
      if (res.defenderStatBoosts) {
        for (const [k, delta] of Object.entries(
          res.defenderStatBoosts,
        ) as Array<[keyof StatModifiers, number | undefined]>) {
          if (!delta) continue;
          if (isLive) void applyRoomMoveStatChange('defender', k, delta);
          else applyArenaMoveStatChange('defender', k, delta);
        }
      }
      const localizedMoveName = getLocalizedMoveName(selectedMove, lang);
      const detailsText = `${res.perHitLogs.join(' | ')}${
        extraNotes.length > 0 ? ` • ${extraNotes.join(' • ')}` : ''
      }`;
      logCombatEvent(
        'attack',
        t('playerArena.shell.multiHitLog', {
          move: localizedMoveName,
          attempted: res.hitsAttempted,
          landed: res.hitsLanded,
          damage: res.totalDamage,
          details: detailsText,
        }),
      );
      if (
        pendingArenaRequest?.kind === 'arena_reaction' &&
        (pendingArenaRequest.reaction === 'arena_action' ||
          pendingArenaRequest.reaction === 'reaction')
      ) {
        onCompleteMasterRequest?.(
          t('playerArena.shell.multiHitSummary', {
            move: localizedMoveName,
            attempted: res.hitsAttempted,
            damage: res.totalDamage,
          }),
        );
      }
    },
    onToggleZMove: (active: boolean) => setUseZMoveNext(active),
    onActivateMega: () => {
      const allowFree = Boolean(masterBattleOptions.allowFreeTransformations);
      const prevTr = activeBattlefield.attackerTransform;
      const basePokemon = clampDynamaxHpForMega(
        attacker,
        attackerDerived?.maxHp,
        prevTr,
      );
      const res = activateMegaEvolution(normPlayerTrainer, prevTr, {
        allowFree,
        ...(basePokemon ? { pokemon: basePokemon } : {}),
        ...(attackerSpecies ? { species: attackerSpecies } : {}),
        defenseMode: activeDefenseMode,
      });
      if (res.ok) {
        if (!allowFree) {
          updateTrainer({
            megaCharges: res.updatedTrainer.megaCharges,
            ...(typeof res.updatedTrainer.currentWill === 'number'
              ? { currentWill: res.updatedTrainer.currentWill }
              : {}),
          });
        }
        if (attackerRefId && res.updatedPokemon) {
          replaceCombatantPokemon(attackerRefId, res.updatedPokemon);
        }
        patchBattlefield({
          attackerTransform: res.transform,
          ...(attackerRefId
            ? {
                transformsByRefId: {
                  ...(activeBattlefield.transformsByRefId ?? {}),
                  [attackerRefId]: res.transform,
                },
              }
            : {}),
        });
      }
      logCombatEvent('info', res.messageIt);
    },
    onMaintainMega: () => {
      if (masterBattleOptions.allowFreeTransformations) {
        logCombatEvent(
          'info',
          t('playerArena.shell.megaMaintainFree', {
            pokemon: attacker?.nickname ?? 'Pokémon',
          }),
        );
        return;
      }
      const res = maintainMegaEvolution(
        normPlayerTrainer,
        activeBattlefield.attackerTransform,
        attacker ?? undefined,
      );
      updateTrainer({ megaCharges: res.updatedTrainer.megaCharges });
      if (attackerRefId && res.updatedPokemon && !res.maintained) {
        replaceCombatantPokemon(attackerRefId, res.updatedPokemon);
      }
      patchBattlefield({
        attackerTransform: res.transform,
        ...(attackerRefId
          ? {
              transformsByRefId: {
                ...(activeBattlefield.transformsByRefId ?? {}),
                [attackerRefId]: res.transform,
              },
            }
          : {}),
      });
      logCombatEvent('info', res.messageIt);
    },
    onEndTransform: () => {
      const prevTransform = activeBattlefield.attackerTransform;
      if (prevTransform?.kind === 'mega') {
        const rev = revertMegaEvolution(attacker ?? undefined, prevTransform);
        if (attackerRefId && rev.updatedPokemon && rev.restoredFromSnapshot) {
          replaceCombatantPokemon(attackerRefId, rev.updatedPokemon);
        }
        patchBattlefield({
          attackerTransform: rev.transform,
          ...(attackerRefId
            ? {
                transformsByRefId: {
                  ...(activeBattlefield.transformsByRefId ?? {}),
                  [attackerRefId]: rev.transform,
                },
              }
            : {}),
        });
        logCombatEvent('info', rev.messageIt);
        return;
      }
      if (
        attacker &&
        attackerRefId &&
        (prevTransform?.kind === 'dynamax' || prevTransform?.kind === 'gigamax')
      ) {
        const maxHp = attackerDerived?.maxHp;
        const needsClamp =
          typeof maxHp === 'number' && attacker.currentHp > maxHp;
        const hasExtraHp = typeof attacker.dynamaxExtraHp === 'number';
        if (needsClamp || hasExtraHp) {
          mutateCombatantPokemon(attackerRefId, (p) => {
            const next: PokemonInstance = {
              ...p,
              ...(typeof maxHp === 'number' && p.currentHp > maxHp
                ? { currentHp: maxHp }
                : {}),
            };
            delete next.dynamaxExtraHp;
            return next;
          });
        }
      }
      const cleared = createEmptyTransformation();
      patchBattlefield({
        attackerTransform: cleared,
        ...(attackerRefId
          ? {
              transformsByRefId: {
                ...(activeBattlefield.transformsByRefId ?? {}),
                [attackerRefId]: cleared,
              },
            }
          : {}),
      });
      logCombatEvent(
        'info',
        t('playerArena.shell.transformEnded', {
          pokemon: attacker?.nickname ?? 'Pokémon',
        }),
      );
    },
    onActivateDynamax: (isGigamax: boolean) => {
      if (!attacker || !attackerSpecies || !attackerRefId) return;
      const allowFree = Boolean(masterBattleOptions.allowFreeTransformations);
      const trainerId = (isLive ? roomPlayerId : undefined) ?? 'local-player';
      const res = activateDynamax(
        attacker,
        attackerSpecies,
        activeDefenseMode,
        isGigamax,
        activeBattlefield.attackerTransform,
        {
          battlefield: activeBattlefield,
          trainerId,
          allowFree,
        },
      );
      if (res.ok) {
        replaceCombatantPokemon(attackerRefId, res.updatedPokemon);
        patchBattlefield(
          buildCombatantTransformPatch({
            battlefield: activeBattlefield,
            slot: 'attacker',
            refId: attackerRefId,
            transform: res.transform,
            trainerId,
          }),
        );
      }
      logCombatEvent('info', res.messageIt);
    },
    onActivateTera: (teraType: PokemonType) => {
      const allowFree = Boolean(masterBattleOptions.allowFreeTransformations);
      const trainerId = (isLive ? roomPlayerId : undefined) ?? 'local-player';
      const res = activateTerastallize(
        teraType,
        activeBattlefield.attackerTransform,
        {
          ...(attacker ? { pokemon: attacker } : {}),
          trainer: normPlayerTrainer,
          battlefield: activeBattlefield,
          trainerId,
          allowFree,
        },
      );
      if (res.ok) {
        if (
          attackerRefId &&
          res.updatedPokemon &&
          res.updatedPokemon !== attacker
        ) {
          replaceCombatantPokemon(attackerRefId, res.updatedPokemon);
        }
        if (
          res.updatedTrainer &&
          res.updatedTrainer !== normPlayerTrainer &&
          typeof res.updatedTrainer.currentWill === 'number'
        ) {
          updateTrainer({ currentWill: res.updatedTrainer.currentWill });
        }
        patchBattlefield(
          buildCombatantTransformPatch({
            battlefield: activeBattlefield,
            slot: 'attacker',
            refId: attackerRefId,
            transform: res.transform,
            trainerId,
          }),
        );
      }
      logCombatEvent('info', res.messageIt);
    },
    onMorphosynchroCure: () => {
      if (!attacker || !attackerRefId) return;
      const res = rollMorphosynchroStatusCure(attacker);
      if (res.cured) {
        replaceCombatantPokemon(attackerRefId, res.updatedPokemon);
      }
      logCombatEvent('status', res.summaryText);
    },
    onUseBagItem: ((item, targetRefId) => {
      const entry = playerOwnTeam.find((it) => it.refId === targetRefId);
      if (!entry) return null;
      const targetSp = data.speciesMap[entry.pokemon.speciesId];
      if (!targetSp) return null;
      if (isLive && roomPlayerId) {
        void applyRoomBagItem({
          actorPlayerId: roomPlayerId,
          targetRefId,
          item,
          targetSpecies: targetSp,
          defenseMode: activeDefenseMode,
          inBattle: true,
          consumeFromBag: true,
          allowMasterOverride: false,
        }).then((txRes) => {
          if (!txRes.ok) {
            logCombatEvent('info', txRes.messageIt);
            return;
          }
          if (isTrackerAutoCounting) {
            const actRef = activeTurnTracker.activeTurnRefId ?? targetRefId;
            const actSide =
              actRef === attackerRefId
                ? 'attacker'
                : actRef === defenderRefId
                  ? 'defender'
                  : null;
            incrementCombatantActions(actRef, actSide, 1);
          }
        });
        return {
          kind: 'info',
          message: t('playerArena.shell.usingBagItem', {
            item: getLocalizedItemName(item, lang),
            pokemon: entry.pokemon.nickname,
          }),
        };
      }
      const res = applyTrainerItemToPokemon({
        applyItem: applyItemToPokemon,
        pokemon: entry.pokemon,
        species: targetSp,
        item,
        defenseMode: activeDefenseMode,
        inBattle: true,
        consumeFromBag: true,
        allowMasterOverride: false,
      });
      if (res.ok) {
        replaceCombatantPokemon(targetRefId, res.updatedPokemon);
        if (isTrackerAutoCounting) {
          const actRef = activeTurnTracker.activeTurnRefId ?? targetRefId;
          const actSide =
            actRef === attackerRefId
              ? 'attacker'
              : actRef === defenderRefId
                ? 'defender'
                : null;
          incrementCombatantActions(actRef, actSide, 1);
        }
      }
      const displayMessage =
        res.ok && res.warningIt && !res.messageIt.includes(res.warningIt)
          ? `${res.messageIt} • ${res.warningIt}`
          : res.messageIt;
      logCombatEvent('info', displayMessage);
      return {
        kind: res.ok ? 'success' : 'error',
        message: displayMessage,
      };
    }) as PlayerArenaViewProps['onUseBagItem'],
    onReaction: ((kind) => {
      const reaction = handleReaction(kind);
      if (pendingArenaRequest?.kind === 'arena_reaction') {
        onCompleteMasterRequest?.(
          reaction
            ? `${defender?.nickname ?? t('playerArena.shell.defenderFallback')}: ${reaction.summaryText}`
            : kind === 'evasion'
              ? t('playerArena.shell.dodgeDone')
              : t('playerArena.shell.clashDone'),
        );
      }
    }) as PlayerArenaViewProps['onReaction'],
    onUseReactionMove: ((side, rm) => {
      if (side === 'defender') {
        const text = handleUseDefenderReactionMove(rm);
        if (text && pendingArenaRequest?.kind === 'arena_reaction') {
          onCompleteMasterRequest?.(text);
        }
        return;
      }
      if (!attacker) return;
      if (rm.isShield) {
        patchLiveBattle({ shieldActive: true });
      }
      const defEffectiveTypes: PokemonType[] =
        activeBattlefield.defenderTransform?.kind === 'terastallize' &&
        activeBattlefield.defenderTransform.teraType
          ? [activeBattlefield.defenderTransform.teraType]
          : defender?.transformedState?.copiedTypes?.length
            ? defender.transformedState.copiedTypes
            : (defenderSpecies?.types ?? []);
      const prCheck = canUseMoveAsPriorityReaction(
        { ...attacker, maxHp: attackerDerived?.maxHp },
        rm,
        defEffectiveTypes,
      );
      const reactionLabel = rm.reaction
        ? t('playerArena.shell.reactionPriority', { priority: rm.reaction })
        : rm.lateReaction
          ? t('playerArena.shell.lateReactionPriority', {
              priority: rm.lateReaction,
            })
          : prCheck.abilityId === 'burla'
            ? t('playerArena.shell.reactionAbilityPriority', {
                ability: t('playerArena.ability.prankster'),
              })
            : prCheck.abilityId === 'aliraffica'
              ? t('playerArena.shell.reactionAbilityPriority', {
                  ability: t('playerArena.ability.galeWings'),
                })
              : t('playerArena.shell.reactionGeneric');
      const immuneNote = prCheck.targetImmune
        ? t('playerArena.shell.darkImmuneNote')
        : '';
      const shieldNote = rm.isShield
        ? t('playerArena.shell.shieldActiveNote', {
            reduction: rm.shieldReduction ?? 3,
          })
        : '';
      const text = t('playerArena.shell.reactionMoveLog', {
        pokemon: attacker.nickname,
        move: getLocalizedMoveName(rm, lang),
        label: reactionLabel,
        shield: shieldNote,
        immune: immuneNote,
      });
      logCombatEvent('reaction', text);
      incrementCombatantActions(attackerRefId, 'attacker', 1);
      if (pendingArenaRequest?.kind === 'arena_reaction') {
        onCompleteMasterRequest?.(text);
      }
    }) as PlayerArenaViewProps['onUseReactionMove'],
    onCompletePivotSwitch: (nextRefId: string) => {
      if (!pendingPivotSwitch) return;
      handleSwitchCombatant('attacker', nextRefId, {
        isPivot: true,
        passesStatBoosts: pendingPivotSwitch.passesStatBoosts,
        savedActionNumber: pendingPivotSwitch.savedActionNumber,
        savedModifiers: pendingPivotSwitch.savedModifiers,
        savedInit: pendingPivotSwitch.savedInit,
        pivotMoveNameIt: pendingPivotSwitch.moveNameIt,
        isBatonPass: pendingPivotSwitch.isBatonPass,
        batonPassPayload: pendingPivotSwitch.batonPassPayload,
        outgoingPokemonId: pendingPivotSwitch.outgoingPokemonId,
      });
    },
    onSkipPivotSwitch: () => setPendingPivotSwitch(null),
    onApplyDamage: handleApplyDamage,
    onApplyEffects: () => void handleApplyMoveEffects(),
    onEndRound: handleEndRound,
    onSpendWill: () => {
      handleSpendWillForPain();
      if (pendingArenaRequest?.kind === 'arena_reaction') {
        onCompleteMasterRequest?.(
          `${t('playerArena.shell.spendWillOutcome')}${attacker ? ` — ${attacker.nickname}` : ''}`,
        );
      }
    },
    onRollInitiative: ((side) => {
      const pk = side === 'attacker' ? attacker : defender;
      const dv = side === 'attacker' ? attackerDerived : defenderDerived;
      if (!pk || !dv) return;
      const res = rollInitiative(dv.baseInitiative);
      patchLiveBattle(
        side === 'attacker' ? { attackerInit: res } : { defenderInit: res },
      );
      logCombatEvent(
        'info',
        t('playerArena.shell.initiativeLog', {
          pokemon: pk.nickname,
          base: res.base,
          die: res.die,
          total: res.total,
        }),
      );
      if (
        pendingArenaRequest?.kind === 'arena_reaction' &&
        pendingArenaRequest.reaction === 'arena_action'
      ) {
        onCompleteMasterRequest?.(
          t('playerArena.shell.initiativeOutcome', {
            pokemon: pk.nickname,
            total: res.total,
          }),
        );
      }
    }) as PlayerArenaViewProps['onRollInitiative'],
    onSelectCombatant: ((side, id) => {
      handleSwitchCombatant(side, id);
      if (pendingArenaRequest?.kind === 'switch_pokemon') {
        const chosen = playerGroups
          .flatMap((g) => g.items)
          .find((it) => it.refId === id)?.pokemon;
        const verb =
          pendingArenaRequest.action === 'deploy'
            ? t('playerArena.shell.deployedVerb')
            : t('playerArena.shell.switchedVerb');
        onCompleteMasterRequest?.(`${verb} ${chosen?.nickname ?? 'Pokémon'}`);
      }
    }) as PlayerArenaViewProps['onSelectCombatant'],
    onSwap: () => {
      setHitResolved(false);
      setWillSpentForRoll(false);
      setOverrideOutOfRange(false);
      if (isLive) void swapRoomCombatants();
      else swapArenaCombatants();
      if (pendingArenaRequest?.kind === 'switch_pokemon') {
        onCompleteMasterRequest?.(t('playerArena.shell.swappedOutcome'));
      }
    },
    onSelectBall: ((b) =>
      patchLiveBattle({ ballId: b })) as PlayerArenaViewProps['onSelectBall'],
    onSelectCaptureTarget: setCaptureTargetRefId,
    onSetCaptureFlag: ((flag, value) => {
      if (flag === 'inCave') setInCaveOverride(value);
      else if (flag === 'isNight') setIsNightOverride(value);
      else setInWaterOverride(value);
    }) as PlayerArenaViewProps['onSetCaptureFlag'],
    onResetCaptureFlags: () => {
      setInCaveOverride(null);
      setIsNightOverride(null);
      setInWaterOverride(null);
    },
    onRollThrow: handleRollTrainerThrow,
    onAttemptCapture: handleAttemptCapture,
    onAddCaught: () => void handleAddCaughtToTeam(),
    onPatchBattle: patchLiveBattle,
    onWeather: applyWeatherChangeUnified,
    onActionNumber: ((side, n) => {
      if (isLive) void setRoomActionNumber(side, n);
      else setArenaActionNumber(side, n);
    }) as PlayerArenaViewProps['onActionNumber'],
    onModifier: ((side, key, val) => {
      if (isLive) void setRoomModifier(side, key, val);
      else setArenaModifier(side, key, val);
    }) as PlayerArenaViewProps['onModifier'],
    onResetModifiers: ((side) => {
      if (isLive) void resetRoomModifiers(side);
      else resetArenaModifiers(side);
    }) as PlayerArenaViewProps['onResetModifiers'],
    onClearLog: () => {
      if (isLive) void clearRoomLog();
      else clearCombatLog();
    },
    onStartBattleTurnTracker: handleStartBattleRollInitiatives,
    onCompleteTurn: handleCompleteTurn,
    onConsumeBlockingStatusAndAdvance: handleConsumeBlockingStatusAndAdvance,
    onResolvePendingReactionTakeHit: () =>
      resolveActivePendingReaction({
        status: 'resolved',
        choice: 'take_hit',
        summary: t('playerArena.shell.takeHitSummary'),
      }),
    onChangeHitChecklist: ((patch) =>
      setHitChecklist((prev) => ({
        ...prev,
        ...patch,
      }))) as PlayerArenaViewProps['onChangeHitChecklist'],
    onUnlockHitResolved: () => {
      setHitResolved(false);
      void patchLiveBattle({
        hitResolved: false,
        damageApplied: false,
        effectsApplied: false,
      });
    },
    onResolveHitOneTap: () => {
      void handleResolveHitOneTap();
    },
    onDismissResolveHitError: clearResolveHitError,
    onReleaseTwoTurnMove: () => {
      if (!attacker) return;
      const pendingTwoTurn = attacker.chargingMove ?? attacker.outOfRange;
      if (!pendingTwoTurn) return;
      const chargedMove =
        data.movesMap[pendingTwoTurn.moveId] ?? selectedMove;
      const clearedAttacker: PokemonInstance = {
        ...attacker,
        chargingMove: null,
        outOfRange: null,
      };
      if (attackerRefId) {
        replaceCombatantPokemon(attackerRefId, clearedAttacker);
      }
      patchLiveBattle({
        selectedMoveId: pendingTwoTurn.moveId,
      });
      if (chargedMove) {
        handleRollAccuracy(true, {
          forceReleaseTwoTurn: true,
          moveOverride: chargedMove,
          attackerOverride: clearedAttacker,
        });
      }
    },
    onCancelTwoTurnMove: () => {
      if (!attacker) return;
      const pendingTwoTurn = attacker.chargingMove ?? attacker.outOfRange;
      if (!pendingTwoTurn) return;
      if (attackerRefId) {
        mutateCombatantPokemon(attackerRefId, (p) => ({
          ...p,
          chargingMove: null,
          outOfRange: null,
        }));
      }
      const pendingMove = data.movesMap[pendingTwoTurn.moveId];
      logCombatEvent(
        'info',
        t('playerArena.shell.cancelTwoTurnLog', {
          pokemon: attacker.nickname,
          move: pendingMove
            ? getLocalizedMoveName(pendingMove, lang)
            : pendingTwoTurn.moveNameIt,
        }),
      );
    },
    onAttemptWildEscape: () => handleAttemptWildEscape(false),
    onCleanArenaAfterEscape: () => {
      void handleCompleteBattleWithRewards({
        grantRewards: false,
        cleanArena: true,
        logMessage: t('playerArena.shell.escapeCleanLog'),
      });
    },
    onRollDisobedienceCheck: handleRollCombatDisobedience,
    onApplyEntryAbility: (promptId: string) => {
      void handleApplyPendingEntryAbility(promptId);
    },
    onDismissEntryAbility: handleDismissPendingEntryAbility,
    onClaimVictoryRewards: () => {
      if (!victoryCandidate || isLive) return;
      const { summary, reasonLabel, key } = victoryCandidate;
      void handleCompleteBattleWithRewards(
        {
          grantRewards: true,
          moneyDelta: summary.suggestedMoney,
          trainingPointsDelta: summary.suggestedTrainingPoints,
          grantVictory: summary.grantVictory,
          participantPokemonIds: summary.participantPokemonIds,
          cleanArena: true,
          logMessage: t('playerArena.shell.victoryLog', {
            reason: reasonLabel,
            money: summary.suggestedMoney,
            tp: summary.suggestedTrainingPoints,
          }),
        },
        key,
      );
    },
    onDismissVictoryBanner: () => {
      if (victoryCandidate) {
        setDismissedVictoryKey(victoryCandidate.key);
      }
    },
    onToggleTargetRef: handleToggleManualTarget,
    onSelectAttackerRef: rawHandleSelectSlotAsAttacker,
    onResolvePendingReactionById: handlePlayerResolvePendingReactionById,
    onDeployMultiKoReplacements: ((confirmed) => {
      void handleDeployConfirmedMultiKoReplacements(confirmed);
    }) as PlayerArenaViewProps['onDeployMultiKoReplacements'],
  };
  const latestCallbacksRef = useRef(currentCallbacks);
  latestCallbacksRef.current = currentCallbacks;

  const stableCallbacks = useMemo(
    () => ({
      onCompleteEmergencyPivot: ((...args) =>
        latestCallbacksRef.current.onCompleteEmergencyPivot(
          ...args,
        )) as PlayerArenaViewProps['onCompleteEmergencyPivot'],
      onDismissEmergencyPivot: () =>
        latestCallbacksRef.current.onDismissEmergencyPivot(),
      onSelectMove: (id: string) =>
        latestCallbacksRef.current.onSelectMove(id),
      onUseMove: () => latestCallbacksRef.current.onUseMove(),
      onUseMultiHit: (hits: number) =>
        latestCallbacksRef.current.onUseMultiHit(hits),
      onToggleZMove: (active: boolean) =>
        latestCallbacksRef.current.onToggleZMove(active),
      onActivateMega: () => latestCallbacksRef.current.onActivateMega(),
      onMaintainMega: () => latestCallbacksRef.current.onMaintainMega(),
      onEndTransform: () => latestCallbacksRef.current.onEndTransform(),
      onActivateDynamax: (isGigamax: boolean) =>
        latestCallbacksRef.current.onActivateDynamax(isGigamax),
      onActivateTera: (teraType: PokemonType) =>
        latestCallbacksRef.current.onActivateTera(teraType),
      onMorphosynchroCure: () =>
        latestCallbacksRef.current.onMorphosynchroCure(),
      onUseBagItem: ((item, targetRefId) =>
        latestCallbacksRef.current.onUseBagItem?.(
          item,
          targetRefId,
        )) as PlayerArenaViewProps['onUseBagItem'],
      onReaction: ((kind) =>
        latestCallbacksRef.current.onReaction(
          kind,
        )) as PlayerArenaViewProps['onReaction'],
      onUseReactionMove: ((side, rm) =>
        latestCallbacksRef.current.onUseReactionMove(
          side,
          rm,
        )) as PlayerArenaViewProps['onUseReactionMove'],
      onCompletePivotSwitch: (nextRefId: string) =>
        latestCallbacksRef.current.onCompletePivotSwitch(nextRefId),
      onSkipPivotSwitch: () => latestCallbacksRef.current.onSkipPivotSwitch(),
      onApplyDamage: () => latestCallbacksRef.current.onApplyDamage(),
      onApplyEffects: () => latestCallbacksRef.current.onApplyEffects(),
      onEndRound: () => latestCallbacksRef.current.onEndRound(),
      onSpendWill: () => latestCallbacksRef.current.onSpendWill(),
      onRollInitiative: ((side) =>
        latestCallbacksRef.current.onRollInitiative(
          side,
        )) as PlayerArenaViewProps['onRollInitiative'],
      onSelectCombatant: ((side, id) =>
        latestCallbacksRef.current.onSelectCombatant(
          side,
          id,
        )) as PlayerArenaViewProps['onSelectCombatant'],
      onSwap: () => latestCallbacksRef.current.onSwap(),
      onSelectBall: ((b) =>
        latestCallbacksRef.current.onSelectBall(
          b,
        )) as PlayerArenaViewProps['onSelectBall'],
      onSelectCaptureTarget: (refId: string) =>
        latestCallbacksRef.current.onSelectCaptureTarget(refId),
      onSetCaptureFlag: ((flag, value) =>
        latestCallbacksRef.current.onSetCaptureFlag?.(
          flag,
          value,
        )) as PlayerArenaViewProps['onSetCaptureFlag'],
      onResetCaptureFlags: () =>
        latestCallbacksRef.current.onResetCaptureFlags(),
      onRollThrow: () => latestCallbacksRef.current.onRollThrow(),
      onAttemptCapture: () => latestCallbacksRef.current.onAttemptCapture(),
      onAddCaught: () => latestCallbacksRef.current.onAddCaught(),
      onPatchBattle: ((patch) =>
        latestCallbacksRef.current.onPatchBattle(
          patch,
        )) as PlayerArenaViewProps['onPatchBattle'],
      onWeather: ((weather) =>
        latestCallbacksRef.current.onWeather(
          weather,
        )) as PlayerArenaViewProps['onWeather'],
      onActionNumber: ((side, n) =>
        latestCallbacksRef.current.onActionNumber(
          side,
          n,
        )) as PlayerArenaViewProps['onActionNumber'],
      onModifier: ((side, key, val) =>
        latestCallbacksRef.current.onModifier(
          side,
          key,
          val,
        )) as PlayerArenaViewProps['onModifier'],
      onResetModifiers: ((side) =>
        latestCallbacksRef.current.onResetModifiers(
          side,
        )) as PlayerArenaViewProps['onResetModifiers'],
      onClearLog: () => latestCallbacksRef.current.onClearLog(),
      onStartBattleTurnTracker: () =>
        latestCallbacksRef.current.onStartBattleTurnTracker(),
      onCompleteTurn: () => latestCallbacksRef.current.onCompleteTurn(),
      onConsumeBlockingStatusAndAdvance: () =>
        latestCallbacksRef.current.onConsumeBlockingStatusAndAdvance(),
      onResolvePendingReactionTakeHit: () =>
        latestCallbacksRef.current.onResolvePendingReactionTakeHit(),
      onChangeHitChecklist: ((patch) =>
        latestCallbacksRef.current.onChangeHitChecklist?.(
          patch,
        )) as PlayerArenaViewProps['onChangeHitChecklist'],
      onUnlockHitResolved: () =>
        latestCallbacksRef.current.onUnlockHitResolved(),
      onResolveHitOneTap: () =>
        latestCallbacksRef.current.onResolveHitOneTap(),
      onDismissResolveHitError: () =>
        latestCallbacksRef.current.onDismissResolveHitError(),
      onReleaseTwoTurnMove: () =>
        latestCallbacksRef.current.onReleaseTwoTurnMove(),
      onCancelTwoTurnMove: () =>
        latestCallbacksRef.current.onCancelTwoTurnMove(),
      onAttemptWildEscape: () =>
        latestCallbacksRef.current.onAttemptWildEscape(),
      onCleanArenaAfterEscape: () =>
        latestCallbacksRef.current.onCleanArenaAfterEscape(),
      onRollDisobedienceCheck: () =>
        latestCallbacksRef.current.onRollDisobedienceCheck(),
      onApplyEntryAbility: (promptId: string) =>
        latestCallbacksRef.current.onApplyEntryAbility(promptId),
      onDismissEntryAbility: (promptId: string) =>
        latestCallbacksRef.current.onDismissEntryAbility(promptId),
      onClaimVictoryRewards: () =>
        latestCallbacksRef.current.onClaimVictoryRewards(),
      onDismissVictoryBanner: () =>
        latestCallbacksRef.current.onDismissVictoryBanner(),
      onToggleTargetRef: (refId: string) =>
        latestCallbacksRef.current.onToggleTargetRef(refId),
      onSelectAttackerRef: (refId: string) =>
        latestCallbacksRef.current.onSelectAttackerRef(refId),
      onResolvePendingReactionById: ((...args) =>
        latestCallbacksRef.current.onResolvePendingReactionById(
          ...args,
        )) as PlayerArenaViewProps['onResolvePendingReactionById'],
      onDeployMultiKoReplacements: ((confirmed) =>
        latestCallbacksRef.current.onDeployMultiKoReplacements?.(
          confirmed,
        )) as PlayerArenaViewProps['onDeployMultiKoReplacements'],
    }),
    [],
  );
  const handleSelectSlotAsAttacker = stableCallbacks.onSelectAttackerRef;

  const selectedDisabledMoveInfo = useMemo(
    () =>
      checkDisabledMoveRestriction({
        pokemon: attacker,
        move: selectedMove,
        masterOverride: overrideDisabledMove,
      }),
    [attacker, selectedMove, overrideDisabledMove],
  );

  const playerFrozenIceTargets = useMemo(() => {
    const candidateIds = Array.from(
      new Set(
        [
          attackerRefId,
          ...battleSides.allySideIds,
          ...battleSides.foeSideIds,
        ].filter((id): id is string => Boolean(id)),
      ),
    );
    return candidateIds
      .map((refId) => {
        const mon = combatantsById[refId];
        const frozenStatus = mon?.statuses.find((s) => s.id === 'frozen');
        if (!mon || !frozenStatus) return null;
        const iceStats = getFreezeIceBlockStats(activeWeather, {
          subject: mon,
          activePokemon: activeBattlefieldPokemon,
        });
        return {
          refId,
          mon,
          currentIceHp: Math.max(1, frozenStatus.iceBlockHp ?? iceStats.maxHp),
          maxIceHp: iceStats.maxHp,
          defense: iceStats.defense,
        };
      })
      .filter(
        (
          entry,
        ): entry is {
          refId: string;
          mon: PokemonInstance;
          currentIceHp: number;
          maxIceHp: number;
          defense: number;
        } => Boolean(entry),
      );
  }, [
    attackerRefId,
    battleSides.allySideIds,
    battleSides.foeSideIds,
    combatantsById,
    activeWeather,
    activeBattlefieldPokemon,
  ]);

  return (
    <>
      {selectedDisabledMoveInfo.isDisabled && (
        <div
          role="alert"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-chip-crimson-bg)] px-3.5 py-2 text-xs text-[var(--pr-accent-crimson-text)]"
        >
          <span>🚫 {selectedDisabledMoveInfo.softWarningIt}</span>
          {(!isLive || isRoomMaster) && (
            <label className="inline-flex min-h-7 cursor-pointer items-center gap-1.5 font-semibold text-[var(--pr-accent-gold-text)]">
              <input
                type="checkbox"
                checked={overrideDisabledMove}
                onChange={(e) => setOverrideDisabledMove(e.target.checked)}
                className="accent-[var(--pr-accent-gold)]"
              />
              <span>Override Master: usa comunque</span>
            </label>
          )}
        </div>
      )}
      {playerFrozenIceTargets.length > 0 && attacker && (
        <section
          aria-label="Blocco di Ghiaccio"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] px-3.5 py-2 text-xs text-[var(--pr-accent-sky-text)]"
        >
          <span className="font-semibold">
            🧊 Blocco di Ghiaccio attivo [p. 89, p. 90]
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {playerFrozenIceTargets.map((ft) => (
              <button
                key={`player-ice-block-${ft.refId}`}
                type="button"
                disabled={!selectedMove}
                onClick={() =>
                  handleAttackFreezeIceBlock(ft.refId, {
                    overrideDisabledMove,
                  })
                }
                className="inline-flex min-h-7 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-sky)]/60 bg-[var(--pr-surface)] px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-50"
              >
                <span>
                  ❄️ Attacca ghiaccio di {ft.mon.nickname} ({ft.currentIceHp}/
                  {ft.maxIceHp} PS, Dif {ft.defense})
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      <MemoPlayerArenaView
      data={data}
      isLive={isLive}
      roomCode={roomCode}
      roomPlayerId={roomPlayerId}
      isRoomMaster={isRoomMaster}
      trickRoomActive={trickRoomActive}
      trainer={normPlayerTrainer}
      ownTeam={playerOwnTeam}
      attacker={attacker}
      defender={defender}
      attackerSpecies={attackerSpecies}
      defenderSpecies={defenderSpecies}
      attackerDerived={attackerDerived}
      defenderDerived={defenderDerived}
      attackerRefId={attackerRefId}
      defenderRefId={defenderRefId}
      attackerIgnoredPain={attackerIgnoredPain}
      defenderIgnoredPain={defenderIgnoredPain}
      arena={activeArena}
      battlefield={activeBattlefield}
      masterBattleOptions={masterBattleOptions}
      groups={playerGroups}
      activeWeather={activeWeather}
      sceneClock={activeSceneClock}
      inCave={inCave}
      isNight={isNight}
      inWater={inWater}
      hasCaptureEnvOverride={hasCaptureEnvOverride}
      selectedMove={selectedMove}
      activeMoveId={activeMoveId}
      accuracyResult={effectiveAccuracyResult}
      reactionResult={effectiveReactionResult}
      damageResult={effectiveDamageResult}
      damageApplied={effectiveDamageApplied}
      effectsApplied={effectiveEffectsApplied}
      attackerInit={effectiveAttackerInit}
      defenderInit={effectiveDefenderInit}
      ballId={effectiveBallId}
      throwResult={effectiveThrowRollResult}
      captureResult={effectiveCaptureResult}
      addedCaughtMsg={addedCaughtMsg}
      addedCaughtDestination={addedCaughtDestination}
      ballFetchMsg={ballFetchMsg}
      holdBackHalf={effectiveHoldBackHalf}
      shieldActive={effectiveShieldActive}
      extraDice={effectiveExtraDice}
      hasClashMove={Boolean(clashMove)}
      hideEnemyDetails={Boolean(isLive && roomHideEnemyDetails)}
      useZMoveNext={useZMoveNext}
      pendingPivotSwitch={playerPendingPivotSwitch}
      pendingEmergencyPivot={pendingEmergencyPivot}
      onCompleteEmergencyPivot={stableCallbacks.onCompleteEmergencyPivot}
      onDismissEmergencyPivot={stableCallbacks.onDismissEmergencyPivot}
      pendingMasterRequest={pendingArenaRequest}
      masterRequestFocusToken={arenaFocusToken}
      onCompleteMasterRequest={onCompleteMasterRequest}
      onDismissMasterRequest={onDismissMasterRequest}
      onSelectMove={stableCallbacks.onSelectMove}
      onUseMove={stableCallbacks.onUseMove}
      onUseMultiHit={stableCallbacks.onUseMultiHit}
      onToggleZMove={stableCallbacks.onToggleZMove}
      onActivateMega={stableCallbacks.onActivateMega}
      onMaintainMega={stableCallbacks.onMaintainMega}
      onEndTransform={stableCallbacks.onEndTransform}
      onActivateDynamax={stableCallbacks.onActivateDynamax}
      onActivateTera={stableCallbacks.onActivateTera}
      onMorphosynchroCure={stableCallbacks.onMorphosynchroCure}
      onUseBagItem={stableCallbacks.onUseBagItem}
      onReaction={stableCallbacks.onReaction}
      onUseReactionMove={stableCallbacks.onUseReactionMove}
      onCompletePivotSwitch={stableCallbacks.onCompletePivotSwitch}
      onSkipPivotSwitch={stableCallbacks.onSkipPivotSwitch}
      onApplyDamage={stableCallbacks.onApplyDamage}
      onApplyEffects={stableCallbacks.onApplyEffects}
      onEndRound={stableCallbacks.onEndRound}
      onSpendWill={stableCallbacks.onSpendWill}
      onRollInitiative={stableCallbacks.onRollInitiative}
      onSelectCombatant={stableCallbacks.onSelectCombatant}
      onSwap={stableCallbacks.onSwap}
      onSelectBall={stableCallbacks.onSelectBall}
      captureTargetRefId={captureTargetRefId}
      onSelectCaptureTarget={stableCallbacks.onSelectCaptureTarget}
      onSetCaptureFlag={stableCallbacks.onSetCaptureFlag}
      onResetCaptureFlags={stableCallbacks.onResetCaptureFlags}
      onRollThrow={stableCallbacks.onRollThrow}
      onAttemptCapture={stableCallbacks.onAttemptCapture}
      onAddCaught={stableCallbacks.onAddCaught}
      onPatchBattle={stableCallbacks.onPatchBattle}
      onWeather={stableCallbacks.onWeather}
      onActionNumber={stableCallbacks.onActionNumber}
      onModifier={stableCallbacks.onModifier}
      onResetModifiers={stableCallbacks.onResetModifiers}
      onClearLog={stableCallbacks.onClearLog}
      onStartBattleTurnTracker={stableCallbacks.onStartBattleTurnTracker}
      onCompleteTurn={stableCallbacks.onCompleteTurn}
      onConsumeBlockingStatusAndAdvance={
        stableCallbacks.onConsumeBlockingStatusAndAdvance
      }
      onResolvePendingReactionTakeHit={
        stableCallbacks.onResolvePendingReactionTakeHit
      }
      hitChecklist={hitChecklist}
      onChangeHitChecklist={stableCallbacks.onChangeHitChecklist}
      hitResolved={effectiveHitResolved}
      onUnlockHitResolved={
        !isLive || isRoomMaster
          ? stableCallbacks.onUnlockHitResolved
          : undefined
      }
      onResolveHitOneTap={stableCallbacks.onResolveHitOneTap}
      resolveHitError={resolveHitError}
      onDismissResolveHitError={stableCallbacks.onDismissResolveHitError}
      onReleaseTwoTurnMove={stableCallbacks.onReleaseTwoTurnMove}
      onCancelTwoTurnMove={stableCallbacks.onCancelTwoTurnMove}
      isNpcBattle={Boolean(activeNpcTrainer)}
      lastWildEscapeResult={lastWildEscapeResult}
      onAttemptWildEscape={stableCallbacks.onAttemptWildEscape}
      onCleanArenaAfterEscape={stableCallbacks.onCleanArenaAfterEscape}
      disobedienceInfo={combatDisobedienceInfo}
      onRollDisobedienceCheck={stableCallbacks.onRollDisobedienceCheck}
      pendingEntryAbilities={playerPendingEntryAbilities}
      onApplyEntryAbility={stableCallbacks.onApplyEntryAbility}
      onDismissEntryAbility={stableCallbacks.onDismissEntryAbility}
      victoryBanner={playerVictoryBanner}
      onClaimVictoryRewards={stableCallbacks.onClaimVictoryRewards}
      onDismissVictoryBanner={stableCallbacks.onDismissVictoryBanner}
      battleSides={battleSides}
      combatantSlots={playerCombatantSlots}
      activeRedirections={activeRedirections}
      moveTargetResolution={resolvedMoveTargets}
      manualTargetIds={manualTargetIds}
      selectedTargetIds={playerSelectedTargetIds}
      pendingReactions={activePendingReactions}
      lastMultiTargetSummary={lastMultiHitSummary}
      multiKoQueue={multiKoQueue}
      onToggleTargetRef={stableCallbacks.onToggleTargetRef}
      onSelectAttackerRef={handleSelectSlotAsAttacker}
      onResolvePendingReactionById={stableCallbacks.onResolvePendingReactionById}
      onDeployMultiKoReplacements={stableCallbacks.onDeployMultiKoReplacements}
    />
    </>
  );
}

export default PlayerArenaShell;
