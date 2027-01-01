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
import { appPersistedStorage } from './persistedStorage';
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

describe('useGameStore structural sharing for updatePokemon and replacePokemon', () => {
  const sp = speciesMap.pikachu ?? Object.values(speciesMap)[0]!;

  function seedAllRosters() {
    const teamMon1: PokemonInstance = {
      ...createPokemonFromSpecies(sp, 'starter', movesMap),
      instanceId: 'team-1',
      currentHp: 5,
      heldItem: 'avanzi',
    };
    const teamMon2: PokemonInstance = {
      ...createPokemonFromSpecies(sp, 'starter', movesMap),
      instanceId: 'team-2',
      currentHp: 5,
    };
    const boxMon1: PokemonInstance = {
      ...createPokemonFromSpecies(sp, 'starter', movesMap),
      instanceId: 'box-1',
      currentHp: 5,
    };
    const boxMon2: PokemonInstance = {
      ...createPokemonFromSpecies(sp, 'starter', movesMap),
      instanceId: 'box-2',
      currentHp: 5,
    };
    const wildMon1: PokemonInstance = {
      ...createPokemonFromSpecies(sp, 'starter', movesMap),
      instanceId: 'wild-1',
      currentHp: 5,
    };
    const wildMon2: PokemonInstance = {
      ...createPokemonFromSpecies(sp, 'starter', movesMap),
      instanceId: 'wild-2',
      currentHp: 5,
    };
    const npc1Mon1: PokemonInstance = {
      ...createPokemonFromSpecies(sp, 'starter', movesMap),
      instanceId: 'npc-1-mon-1',
      currentHp: 5,
    };
    const npc1Mon2: PokemonInstance = {
      ...createPokemonFromSpecies(sp, 'starter', movesMap),
      instanceId: 'npc-1-mon-2',
      currentHp: 5,
    };
    const npc2Mon1: PokemonInstance = {
      ...createPokemonFromSpecies(sp, 'starter', movesMap),
      instanceId: 'npc-2-mon-1',
      currentHp: 5,
    };
    const npc1: NpcTrainer = {
      id: 'npc-1',
      name: 'Rival 1',
      title: 'Rivale',
      rank: 'starter',
      team: [npc1Mon1, npc1Mon2],
    };
    const npc2: NpcTrainer = {
      id: 'npc-2',
      name: 'Rival 2',
      title: 'Capopalestra',
      rank: 'starter',
      team: [npc2Mon1],
    };
    const box = [boxMon1, boxMon2];
    const trainer = {
      ...normalizeTrainer({ name: 'Ash' }),
      pcBox: box,
    };

    useGameStore.setState({
      liveBackup: null,
      trainer,
      team: [teamMon1, teamMon2],
      box,
      wildRoster: [wildMon1, wildMon2],
      npcRoster: [npc1, npc2],
      selectedTeamId: teamMon1.instanceId,
    });

    appPersistedStorage.flush();
    return {
      teamMon1,
      teamMon2,
      boxMon1,
      boxMon2,
      wildMon1,
      wildMon2,
      npc1Mon1,
      npc1Mon2,
      npc2Mon1,
      npc1,
      npc2,
    };
  }

  it('preserves box, trainer, wildRoster, and npcRoster references when editing a team Pokemon', () => {
    const { teamMon1, teamMon2 } = seedAllRosters();
    const before = useGameStore.getState();

    before.updatePokemon(teamMon1.instanceId, { currentHp: 3 });
    const afterUpdate = useGameStore.getState();

    expect(afterUpdate.team).not.toBe(before.team);
    expect(afterUpdate.team[0]!.currentHp).toBe(3);
    expect(afterUpdate.team[1]).toBe(teamMon2);
    expect(afterUpdate.box).toBe(before.box);
    expect(afterUpdate.trainer).toBe(before.trainer);
    expect(afterUpdate.wildRoster).toBe(before.wildRoster);
    expect(afterUpdate.npcRoster).toBe(before.npcRoster);

    afterUpdate.replacePokemon(teamMon1.instanceId, {
      ...afterUpdate.team[0]!,
      currentHp: 2,
      trainingFoodBonusDice: undefined,
    });
    const afterReplace = useGameStore.getState();

    expect(afterReplace.team).not.toBe(afterUpdate.team);
    expect(afterReplace.team[0]!.currentHp).toBe(2);
    expect(Object.prototype.hasOwnProperty.call(afterReplace.team[0]!, 'trainingFoodBonusDice')).toBe(false);
    expect(afterReplace.team[1]).toBe(teamMon2);
    expect(afterReplace.box).toBe(afterUpdate.box);
    expect(afterReplace.trainer).toBe(afterUpdate.trainer);
    expect(afterReplace.wildRoster).toBe(afterUpdate.wildRoster);
    expect(afterReplace.npcRoster).toBe(afterUpdate.npcRoster);
  });

  it('updates box and trainer.pcBox while preserving team, wildRoster, and npcRoster when editing a box Pokemon', () => {
    const { boxMon1, boxMon2 } = seedAllRosters();
    const before = useGameStore.getState();

    before.updatePokemon(boxMon1.instanceId, (prev) => ({
      ...prev,
      currentHp: 4,
    }));
    const afterUpdate = useGameStore.getState();

    expect(afterUpdate.box).not.toBe(before.box);
    expect(afterUpdate.box[0]!.currentHp).toBe(4);
    expect(afterUpdate.box[1]).toBe(boxMon2);
    expect(afterUpdate.trainer).not.toBe(before.trainer);
    expect(afterUpdate.trainer.pcBox).toBe(afterUpdate.box);
    expect(afterUpdate.team).toBe(before.team);
    expect(afterUpdate.wildRoster).toBe(before.wildRoster);
    expect(afterUpdate.npcRoster).toBe(before.npcRoster);

    afterUpdate.replacePokemon(boxMon1.instanceId, {
      ...afterUpdate.box[0]!,
      currentHp: 1,
    });
    const afterReplace = useGameStore.getState();

    expect(afterReplace.box).not.toBe(afterUpdate.box);
    expect(afterReplace.box[0]!.currentHp).toBe(1);
    expect(afterReplace.box[1]).toBe(boxMon2);
    expect(afterReplace.trainer).not.toBe(afterUpdate.trainer);
    expect(afterReplace.trainer.pcBox).toBe(afterReplace.box);
    expect(afterReplace.team).toBe(afterUpdate.team);
    expect(afterReplace.wildRoster).toBe(afterUpdate.wildRoster);
    expect(afterReplace.npcRoster).toBe(afterUpdate.npcRoster);
  });

  it('preserves team, box, trainer, and npcRoster references when editing a wildRoster Pokemon', () => {
    const { wildMon1, wildMon2 } = seedAllRosters();
    const before = useGameStore.getState();

    before.updatePokemon(wildMon1.instanceId, { currentHp: 2 });
    const afterUpdate = useGameStore.getState();

    expect(afterUpdate.wildRoster).not.toBe(before.wildRoster);
    expect(afterUpdate.wildRoster[0]!.currentHp).toBe(2);
    expect(afterUpdate.wildRoster[1]).toBe(wildMon2);
    expect(afterUpdate.team).toBe(before.team);
    expect(afterUpdate.box).toBe(before.box);
    expect(afterUpdate.trainer).toBe(before.trainer);
    expect(afterUpdate.npcRoster).toBe(before.npcRoster);

    afterUpdate.replacePokemon(wildMon1.instanceId, {
      ...afterUpdate.wildRoster[0]!,
      currentHp: 1,
    });
    const afterReplace = useGameStore.getState();

    expect(afterReplace.wildRoster).not.toBe(afterUpdate.wildRoster);
    expect(afterReplace.wildRoster[0]!.currentHp).toBe(1);
    expect(afterReplace.wildRoster[1]).toBe(wildMon2);
    expect(afterReplace.team).toBe(afterUpdate.team);
    expect(afterReplace.box).toBe(afterUpdate.box);
    expect(afterReplace.trainer).toBe(afterUpdate.trainer);
    expect(afterReplace.npcRoster).toBe(afterUpdate.npcRoster);
  });

  it('preserves unrelated slices and untouched NpcTrainer entries when editing one NPC Pokemon', () => {
    const { npc1Mon1, npc1Mon2, npc2 } = seedAllRosters();
    const before = useGameStore.getState();

    before.updatePokemon(npc1Mon1.instanceId, { currentHp: 3 });
    const afterUpdate = useGameStore.getState();

    expect(afterUpdate.npcRoster).not.toBe(before.npcRoster);
    expect(afterUpdate.npcRoster[0]).not.toBe(before.npcRoster[0]);
    expect(afterUpdate.npcRoster[0]!.team).not.toBe(before.npcRoster[0]!.team);
    expect(afterUpdate.npcRoster[0]!.team[0]!.currentHp).toBe(3);
    expect(afterUpdate.npcRoster[0]!.team[1]).toBe(npc1Mon2);
    expect(afterUpdate.npcRoster[1]).toBe(npc2);
    expect(afterUpdate.npcRoster[1]!.team).toBe(npc2.team);
    expect(afterUpdate.team).toBe(before.team);
    expect(afterUpdate.box).toBe(before.box);
    expect(afterUpdate.trainer).toBe(before.trainer);
    expect(afterUpdate.wildRoster).toBe(before.wildRoster);

    afterUpdate.replacePokemon(npc1Mon1.instanceId, {
      ...afterUpdate.npcRoster[0]!.team[0]!,
      currentHp: 2,
    });
    const afterReplace = useGameStore.getState();

    expect(afterReplace.npcRoster).not.toBe(afterUpdate.npcRoster);
    expect(afterReplace.npcRoster[0]).not.toBe(afterUpdate.npcRoster[0]);
    expect(afterReplace.npcRoster[0]!.team[0]!.currentHp).toBe(2);
    expect(afterReplace.npcRoster[0]!.team[1]).toBe(npc1Mon2);
    expect(afterReplace.npcRoster[1]).toBe(npc2);
    expect(afterReplace.npcRoster[1]!.team).toBe(npc2.team);
    expect(afterReplace.team).toBe(afterUpdate.team);
    expect(afterReplace.box).toBe(afterUpdate.box);
    expect(afterReplace.trainer).toBe(afterUpdate.trainer);
    expect(afterReplace.wildRoster).toBe(afterUpdate.wildRoster);
  });

  it('returns identical state and triggers zero subscriber notifications or persistedStorage writes on no-op or unknown ID calls', () => {
    const { teamMon1 } = seedAllRosters();
    const before = useGameStore.getState();

    let notifications = 0;
    const unsubscribe = useGameStore.subscribe(() => {
      notifications += 1;
    });

    try {
      // Unknown instanceId for updatePokemon (patch and function) and replacePokemon
      before.updatePokemon('non-existent-id', { currentHp: 1 });
      before.updatePokemon('non-existent-id', (prev) => ({ ...prev, currentHp: 1 }));
      before.replacePokemon('non-existent-id', { ...teamMon1, currentHp: 1 });

      // No-op partial patch with identical field values and empty patch
      before.updatePokemon(teamMon1.instanceId, {
        currentHp: teamMon1.currentHp,
        heldItem: teamMon1.heldItem,
      });
      before.updatePokemon(teamMon1.instanceId, {});

      // No-op updater function returning the same reference
      before.updatePokemon(teamMon1.instanceId, (prev) => prev);

      // No-op replacePokemon with the exact same clean Pokemon reference
      before.replacePokemon(teamMon1.instanceId, teamMon1);

      const after = useGameStore.getState();
      expect(after).toBe(before);
      expect(after.team).toBe(before.team);
      expect(after.box).toBe(before.box);
      expect(after.trainer).toBe(before.trainer);
      expect(after.wildRoster).toBe(before.wildRoster);
      expect(after.npcRoster).toBe(before.npcRoster);
      expect(notifications).toBe(0);
      expect(appPersistedStorage.hasPending()).toBe(false);
    } finally {
      unsubscribe();
    }
  });
});
