import { useMemo } from 'react';
import {
  calculateAccuracyPool,
  calculateDamagePool,
  getDefenderEffectiveAbilityForAttack,
  getDefenderShieldReduction,
  getEffectiveAbilityId,
  getEffectiveMoveFlags,
  getMoveEffectivenessPreview,
} from '../../engine';
import { getHeldItemWarnings } from '../../engine/heldItems';
import {
  computeKoNpcPrompt,
  computeSelectedMoveFormulaPills,
} from './combatHelpers';
import { buildAccuracyInput } from './helpers';
import {
  EMPTY_BATTLEFIELD,
  type ArenaDerivedState,
} from './useArenaDerivedState';

export function useMasterArenaDerivedState(derived: ArenaDerivedState) {
  const {
    data,
    isLive,
    activeDefenseMode,
    activeWeather,
    activeArena,
    activeBattlefield: rawActiveBattlefield,
    activeNpcRoster,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    roomPlayersList,
    effectiveAttackerActionNumber,
    effectiveHoldBackHalf,
    effectiveShieldActive,
    effectiveExtraDice,
    effectiveAccuracyResult,
    attackerIgnoredPain,
    selectedMove,
    useZMoveNext,
    multiKoQueue,
    multiKoSelections,
    activeBattlefieldPokemon,
    attackerDerived,
    defenderDerived,
  } = derived;
  const activeBattlefield = rawActiveBattlefield ?? EMPTY_BATTLEFIELD;

  const koNpcPrompt = useMemo(
    () =>
      computeKoNpcPrompt({
        activeNpcRoster,
        activeNpcTrainerId: activeArena.activeNpcTrainerId,
        attacker,
        attackerRefId,
        defender,
        defenderRefId,
      }),
    [
      activeNpcRoster,
      activeArena.activeNpcTrainerId,
      attacker,
      attackerRefId,
      defender,
      defenderRefId,
    ],
  );

  const defaultVictoryPlayerIds = useMemo(() => {
    if (!isLive || roomPlayersList.length === 0) return [];
    const nonMasters = roomPlayersList.filter((p) => p.role !== 'master');
    return (nonMasters.length > 0 ? nonMasters : roomPlayersList).map(
      (p) => p.playerId,
    );
  }, [isLive, roomPlayersList]);

  const effectiveMultiKoSelections = useMemo(() => {
    const result: Record<string, string> = {};
    const used = new Set<string>();
    for (const slot of multiKoQueue) {
      const explicit = multiKoSelections[slot.koRefId];
      if (explicit === '__none__') {
        result[slot.koRefId] = '__none__';
        continue;
      }
      if (
        explicit &&
        slot.candidateRefIds.includes(explicit) &&
        !used.has(explicit)
      ) {
        result[slot.koRefId] = explicit;
        used.add(explicit);
        continue;
      }
      const firstFree = slot.candidateRefIds.find((id) => !used.has(id));
      if (firstFree) {
        result[slot.koRefId] = firstFree;
        used.add(firstFree);
      } else {
        result[slot.koRefId] = '__none__';
      }
    }
    return result;
  }, [multiKoQueue, multiKoSelections]);

  const moveEffectivenessPreview = useMemo(() => {
    if (!selectedMove || !defender || !defenderSpecies) return null;
    const flags = getEffectiveMoveFlags(selectedMove);
    const eff = getMoveEffectivenessPreview(
      { ...selectedMove, isSound: flags.isSound },
      defender,
      defenderSpecies,
      data.typeChart,
      {
        defenderTransform: activeBattlefield.defenderTransform,
        attackerAbilityId: attacker ? getEffectiveAbilityId(attacker) : undefined,
        weather: activeWeather,
      },
    );
    const effectiveDefAb = getDefenderEffectiveAbilityForAttack(
      attacker ?? undefined,
      defender,
    );
    const bulletproofReduced =
      selectedMove.category !== 'Support' &&
      flags.isBullet &&
      effectiveDefAb === 'antiproiettile' &&
      !eff.immune;
    return { ...eff, bulletproofReduced };
  }, [
    selectedMove,
    attacker,
    defender,
    defenderSpecies,
    data.typeChart,
    activeBattlefield.defenderTransform,
    activeWeather,
  ]);

  const selectedMoveFormulaPills = useMemo(
    () =>
      computeSelectedMoveFormulaPills({
        selectedMove,
        attacker,
        defender,
        attackerSpecies,
        defenderSpecies,
        attackerEffectiveDexterity: attackerDerived?.effectiveDexterity,
        defenderEffectiveDexterity: defenderDerived?.effectiveDexterity,
        attackerMaxHp: attackerDerived?.maxHp,
        attackerModifiers: activeArena.attackerModifiers,
        defenderModifiers: activeArena.defenderModifiers,
        weather: activeWeather,
        attackerTransform: activeBattlefield.attackerTransform,
        defenderTransform: activeBattlefield.defenderTransform,
        itemsMap: data.itemsMap,
      }),
    [
      selectedMove,
      attacker,
      defender,
      attackerSpecies,
      defenderSpecies,
      attackerDerived,
      defenderDerived,
      activeArena.attackerModifiers,
      activeArena.defenderModifiers,
      activeWeather,
      activeBattlefield.attackerTransform,
      activeBattlefield.defenderTransform,
      data.itemsMap,
    ],
  );

  const accuracyPreview = useMemo(() => {
    if (!attacker || !attackerSpecies || !selectedMove) return null;
    return calculateAccuracyPool({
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
    });
  }, [
    attacker,
    attackerSpecies,
    selectedMove,
    defender,
    effectiveAttackerActionNumber,
    activeDefenseMode,
    activeBattlefield,
    activeWeather,
    attackerRefId,
    defenderRefId,
    activeArena.attackerModifiers,
    attackerIgnoredPain,
    effectiveExtraDice,
    activeBattlefieldPokemon,
    data.itemsMap,
  ]);

  const damagePreview = useMemo(() => {
    if (
      !attacker ||
      !attackerSpecies ||
      !defender ||
      !defenderSpecies ||
      !selectedMove
    ) {
      return null;
    }
    return calculateDamagePool(
      {
        attacker,
        attackerSpecies,
        defender,
        defenderSpecies,
        move: selectedMove,
        defenseMode: activeDefenseMode,
        isCriticalHit: effectiveAccuracyResult?.isCriticalHit ?? false,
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
        useZMove: useZMoveNext && !activeBattlefield.attackerTransform?.zMoveUsed,
        defenderCover: activeBattlefield.defenderCover,
        envChallenge: activeBattlefield.envChallenge,
        itemsMap: data.itemsMap,
        activePokemon: activeBattlefieldPokemon,
      },
      data.typeChart,
    );
  }, [
    attacker,
    attackerSpecies,
    defender,
    defenderSpecies,
    selectedMove,
    activeDefenseMode,
    effectiveAccuracyResult?.isCriticalHit,
    activeArena.attackerModifiers,
    activeArena.defenderModifiers,
    attackerIgnoredPain,
    effectiveHoldBackHalf,
    effectiveShieldActive,
    activeWeather,
    activeBattlefield.terrain,
    activeBattlefield.defenderScreens,
    activeBattlefield.attackerTransform,
    activeBattlefield.defenderTransform,
    activeBattlefield.defenderCover,
    activeBattlefield.envChallenge,
    useZMoveNext,
    activeBattlefieldPokemon,
    data.itemsMap,
    data.movesMap,
    data.typeChart,
  ]);

  const attackerHeldWarnings = useMemo(() => {
    if (!attacker || !selectedMove) return [];
    return getHeldItemWarnings(attacker, selectedMove, data.itemsMap);
  }, [attacker, selectedMove, data.itemsMap]);

  return {
    koNpcPrompt,
    defaultVictoryPlayerIds,
    effectiveMultiKoSelections,
    moveEffectivenessPreview,
    selectedMoveFormulaPills,
    accuracyPreview,
    damagePreview,
    attackerHeldWarnings,
  };
}

export type MasterArenaDerivedState = ReturnType<
  typeof useMasterArenaDerivedState
>;
