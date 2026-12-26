import { beforeEach, describe, expect, it } from 'vitest';
import itemsData from '../../public/data/items.json';
import movesData from '../../public/data/moves.json';
import pokedexData from '../../public/data/pokedex.json';
import {
  createPokemonFromSpecies,
  normalizeTrainer,
  runTrainingSession,
} from '../engine';
import { applyItemToPokemon } from '../engine/items';
import type {
  ItemData,
  MoveData,
  NpcTrainer,
  PokemonInstance,
  PokemonSpecies,
} from '../types';
import { applyTrainerItemToPokemon, useGameStore } from './useGameStore';

const speciesMap = Object.fromEntries(
  (pokedexData as PokemonSpecies[]).map((s) => [s.id, s]),
);
const movesMap = Object.fromEntries(
  (movesData as MoveData[]).map((m) => [m.id, m]),
);
const itemsMap = Object.fromEntries(
  (itemsData as ItemData[]).map((i) => [i.id, i]),
);

function hasUndefinedProperty(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some((item) => hasUndefinedProperty(item));
  }
  if (value !== null && typeof value === 'object') {
    for (const v of Object.values(value as Record<string, unknown>)) {
      if (v === undefined || hasUndefinedProperty(v)) {
        return true;
      }
    }
  }
  return false;
}

describe('useGameStore.replacePokemon and food bonus reconciliation', () => {
  beforeEach(() => {
    useGameStore.setState({
      liveBackup: null,
      trainer: normalizeTrainer({
        name: 'Test',
        inventory: {
          'cibo-pokemon': 2,
          'cibo-high-performance': 2,
          'cibo-gourmet': 5,
        },
      }),
      team: [],
      box: [],
      wildRoster: [],
      npcRoster: [],
      selectedTeamId: null,
    });
  });

  it('replaces matched Pokemon across team, box/pcBox, wildRoster, and npcRoster and strips undefined keys', () => {
    const sp = speciesMap.pikachu ?? Object.values(speciesMap)[0];
    const teamMon: PokemonInstance = {
      ...createPokemonFromSpecies(sp, 'starter', movesMap),
      trainingFoodBonusDice: 2,
      gourmetMealsStreak: 2,
      gourmetFedToday: true,
    };
    const untouchedTeamMon = createPokemonFromSpecies(sp, 'starter', movesMap);
    const boxMon: PokemonInstance = {
      ...createPokemonFromSpecies(sp, 'starter', movesMap),
      trainingFoodBonusDice: 2,
    };
    const wildMon: PokemonInstance = {
      ...createPokemonFromSpecies(sp, 'starter', movesMap),
      gourmetMealsStreak: 1,
    };
    const npcMon: PokemonInstance = {
      ...createPokemonFromSpecies(sp, 'starter', movesMap),
      trainingFoodBonusDice: 2,
    };
    const npc: NpcTrainer = {
      id: 'npc-1',
      name: 'Rival',
      title: 'Rivale',
      rank: 'starter',
      team: [npcMon],
    };

    useGameStore.setState((state) => ({
      team: [teamMon, untouchedTeamMon],
      box: [boxMon],
      trainer: { ...state.trainer, pcBox: [boxMon] },
      wildRoster: [wildMon],
      npcRoster: [npc],
    }));

    // Replace with explicit undefined values on optional keys -> must be omitted completely
    const replacedTeam: PokemonInstance = {
      ...teamMon,
      trainingFoodBonusDice: undefined,
      gourmetMealsStreak: undefined,
      gourmetFedToday: undefined,
    };
    useGameStore.getState().replacePokemon(teamMon.instanceId, replacedTeam);

    const replacedBox: PokemonInstance = { ...boxMon };
    delete replacedBox.trainingFoodBonusDice;
    useGameStore.getState().replacePokemon(boxMon.instanceId, replacedBox);

    const replacedWild: PokemonInstance = { ...wildMon };
    delete replacedWild.gourmetMealsStreak;
    useGameStore.getState().replacePokemon(wildMon.instanceId, replacedWild);

    const replacedNpc: PokemonInstance = { ...npcMon };
    delete replacedNpc.trainingFoodBonusDice;
    useGameStore.getState().replacePokemon(npcMon.instanceId, replacedNpc);

    const next = useGameStore.getState();
    const storedTeamMon = next.team.find((p) => p.instanceId === teamMon.instanceId)!;
    expect(Object.prototype.hasOwnProperty.call(storedTeamMon, 'trainingFoodBonusDice')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(storedTeamMon, 'gourmetMealsStreak')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(storedTeamMon, 'gourmetFedToday')).toBe(false);
    expect(hasUndefinedProperty(storedTeamMon)).toBe(false);

    // Unrelated Pokemon keeps reference identity
    expect(next.team[1]).toBe(untouchedTeamMon);

    // Box, trainer.pcBox, wildRoster, and npcRoster are all updated cleanly
    expect('trainingFoodBonusDice' in next.box[0]!).toBe(false);
    expect('trainingFoodBonusDice' in next.trainer.pcBox![0]!).toBe(false);
    expect('gourmetMealsStreak' in next.wildRoster[0]!).toBe(false);
    expect('trainingFoodBonusDice' in next.npcRoster[0]!.team[0]!).toBe(false);
  });

  it('clears trainingFoodBonusDice after one training session so the second session gets no bonus', () => {
    const sp = speciesMap.pikachu ?? Object.values(speciesMap)[0];
    const baseMon = createPokemonFromSpecies(sp, 'starter', movesMap);

    useGameStore.setState({
      team: [baseMon],
      selectedTeamId: baseMon.instanceId,
    });

    // Feed cibo-high-performance through applyTrainerItemToPokemon
    const feedRes = applyTrainerItemToPokemon({
      applyItem: applyItemToPokemon,
      pokemon: baseMon,
      species: sp,
      item: itemsMap['cibo-high-performance'],
      defenseMode: 'videogame',
      inBattle: false,
      consumeFromBag: true,
      commitPokemon: true,
    });
    expect(feedRes.ok).toBe(true);
    const fedMon = useGameStore.getState().team[0]!;
    expect(fedMon.trainingFoodBonusDice).toBe(2);

    // First training session consumes +2 bonus dice and removes trainingFoodBonusDice via replacePokemon
    const session1 = runTrainingSession(
      fedMon,
      'strength',
      'brawl',
      2,
      () => 0.9,
      { species: sp, defenseMode: 'videogame' },
    );
    expect(session1.summaryText).toContain('+2 dadi Cibo High-Performance');
    useGameStore.getState().replacePokemon(fedMon.instanceId, session1.updatedPokemon);

    const afterSession1 = useGameStore.getState().team[0]!;
    expect(Object.prototype.hasOwnProperty.call(afterSession1, 'trainingFoodBonusDice')).toBe(false);
    expect(hasUndefinedProperty(afterSession1)).toBe(false);

    // Second training session must not receive the spent +2 bonus
    const session2 = runTrainingSession(
      afterSession1,
      'strength',
      'brawl',
      2,
      () => 0.9,
      { species: sp, defenseMode: 'videogame' },
    );
    expect(session2.dicePool).toBe(session1.dicePool - 2);
    expect(session2.summaryText).not.toContain('Cibo High-Performance');
  });

  it('clears gourmetMealsStreak on 3/3 Gourmet meal via applyTrainerItemToPokemon so meal 4 starts a fresh 1/3 streak', () => {
    const sp = speciesMap.pikachu ?? Object.values(speciesMap)[0];
    const baseMon: PokemonInstance = {
      ...createPokemonFromSpecies(sp, 'starter', movesMap),
      happiness: 2,
    };

    useGameStore.setState({
      team: [baseMon],
      selectedTeamId: baseMon.instanceId,
    });

    // Meals 1, 2, 3 (using Master Override to simulate separate days / Master override flow)
    const m1 = applyTrainerItemToPokemon({
      applyItem: applyItemToPokemon,
      pokemon: useGameStore.getState().team[0]!,
      species: sp,
      item: itemsMap['cibo-gourmet'],
      defenseMode: 'videogame',
      inBattle: false,
      consumeFromBag: true,
      allowMasterOverride: true,
      commitPokemon: true,
    });
    expect(m1.ok).toBe(true);
    expect(useGameStore.getState().team[0]!.gourmetMealsStreak).toBe(1);

    const m2 = applyTrainerItemToPokemon({
      applyItem: applyItemToPokemon,
      pokemon: useGameStore.getState().team[0]!,
      species: sp,
      item: itemsMap['cibo-gourmet'],
      defenseMode: 'videogame',
      inBattle: false,
      consumeFromBag: true,
      allowMasterOverride: true,
      commitPokemon: true,
    });
    expect(m2.ok).toBe(true);
    expect(useGameStore.getState().team[0]!.gourmetMealsStreak).toBe(2);

    const m3 = applyTrainerItemToPokemon({
      applyItem: applyItemToPokemon,
      pokemon: useGameStore.getState().team[0]!,
      species: sp,
      item: itemsMap['cibo-gourmet'],
      defenseMode: 'videogame',
      inBattle: false,
      consumeFromBag: true,
      allowMasterOverride: true,
      commitPokemon: true,
    });
    expect(m3.ok).toBe(true);
    const afterMeal3 = useGameStore.getState().team[0]!;
    expect(afterMeal3.happiness).toBe(3);
    expect(Object.prototype.hasOwnProperty.call(afterMeal3, 'gourmetMealsStreak')).toBe(false);
    expect(hasUndefinedProperty(afterMeal3)).toBe(false);

    // Meal 4 must start a fresh 1/3 streak instead of triggering 3/3 again
    const m4 = applyTrainerItemToPokemon({
      applyItem: applyItemToPokemon,
      pokemon: useGameStore.getState().team[0]!,
      species: sp,
      item: itemsMap['cibo-gourmet'],
      defenseMode: 'videogame',
      inBattle: false,
      consumeFromBag: true,
      allowMasterOverride: true,
      commitPokemon: true,
    });
    expect(m4.ok).toBe(true);
    const afterMeal4 = useGameStore.getState().team[0]!;
    expect(afterMeal4.happiness).toBe(3);
    expect(afterMeal4.gourmetMealsStreak).toBe(1);
  });

  it('preserves partial-patch behavior in updatePokemon for callers passing small patches like heldItem', () => {
    const sp = speciesMap.pikachu ?? Object.values(speciesMap)[0];
    const baseMon: PokemonInstance = {
      ...createPokemonFromSpecies(sp, 'starter', movesMap),
      happiness: 4,
    };

    useGameStore.setState({
      team: [baseMon],
      selectedTeamId: baseMon.instanceId,
    });

    useGameStore.getState().updatePokemon(baseMon.instanceId, {
      heldItem: 'avanzi',
    });

    const updated = useGameStore.getState().team[0]!;
    expect(updated.heldItem).toBe('avanzi');
    expect(updated.happiness).toBe(4);
    expect(updated.nickname).toBe(baseMon.nickname);
  });
});
