import { beforeEach, describe, expect, it } from 'vitest';
import itemsData from '../../public/data/items.json';
import movesData from '../../public/data/moves.json';
import pokedexData from '../../public/data/pokedex.json';
import {
  calculateDerivedStats,
  createPokemonFromSpecies,
  getInventoryCount,
  normalizeTrainer,
} from '../engine';
import {
  applyItemToPokemon,
  getOpenPotionUnits,
  hasUsableItemStock,
} from '../engine/items';
import type { ItemData, MoveData, PokemonSpecies } from '../types';
import { applyTrainerItemToPokemon, useGameStore } from './useGameStore';
import { applyRemotePlayerSnapshotToGameStore } from './useRoomStore';

const speciesMap = Object.fromEntries(
  (pokedexData as PokemonSpecies[]).map((s) => [s.id, s]),
);
const movesMap = Object.fromEntries(
  (movesData as MoveData[]).map((m) => [m.id, m]),
);
const itemsMap = Object.fromEntries(
  (itemsData as ItemData[]).map((i) => [i.id, i]),
);

describe('useGameStore and useRoomStore openPotionUnits persistence', () => {
  beforeEach(() => {
    useGameStore.setState({
      liveBackup: null,
      trainer: normalizeTrainer({
        name: 'Test',
        inventory: { superpozione: 1, iperpozione: 1 },
      }),
      team: [],
      box: [],
      selectedTeamId: null,
    });
  });

  it('rations Superpozione via applyTrainerItemToPokemon, preserves openPotionUnits across unrelated updates, and clears when spent', () => {
    const sp = speciesMap.snorlax ?? speciesMap.pikachu ?? Object.values(speciesMap)[0];
    const baseMon = createPokemonFromSpecies(sp, 'ace', movesMap);
    const derived = calculateDerivedStats(baseMon, sp, 'videogame');
    const wounded = { ...baseMon, currentHp: derived.maxHp - 2 };

    useGameStore.setState({
      team: [wounded],
      selectedTeamId: wounded.instanceId,
    });

    // 1st use: 1 closed Superpozione -> 0 closed + 2 open units
    const firstRes = applyTrainerItemToPokemon({
      applyItem: applyItemToPokemon,
      pokemon: wounded,
      species: sp,
      item: itemsMap.superpozione,
      defenseMode: 'videogame',
      inBattle: false,
      consumeFromBag: true,
      commitPokemon: true,
    });
    expect(firstRes.ok).toBe(true);
    let state = useGameStore.getState();
    expect(getInventoryCount(state.trainer, 'superpozione')).toBe(0);
    expect(getOpenPotionUnits(state.trainer, 'superpozione')).toBe(2);
    expect(hasUsableItemStock(state.trainer, 'superpozione')).toBe(true);
    expect(state.team[0]?.currentHp).toBe(derived.maxHp);

    // Unrelated updateTrainer call must preserve openPotionUnits
    useGameStore.getState().updateTrainer({ money: 9999 });
    state = useGameStore.getState();
    expect(state.trainer.money).toBe(9999);
    expect(state.trainer.openPotionUnits).toEqual({ superpozione: 2 });

    // Damage again and consume remaining 2 open units -> clears openPotionUnits
    const woundedAgain = { ...state.team[0]!, currentHp: derived.maxHp - 2 };
    useGameStore.setState({ team: [woundedAgain] });

    const secondRes = applyTrainerItemToPokemon({
      applyItem: applyItemToPokemon,
      pokemon: woundedAgain,
      species: sp,
      item: itemsMap.superpozione,
      defenseMode: 'videogame',
      inBattle: false,
      consumeFromBag: true,
      commitPokemon: true,
    });
    expect(secondRes.ok).toBe(true);
    state = useGameStore.getState();
    expect(getInventoryCount(state.trainer, 'superpozione')).toBe(0);
    expect(getOpenPotionUnits(state.trainer, 'superpozione')).toBe(0);
    expect(hasUsableItemStock(state.trainer, 'superpozione')).toBe(false);
    expect(state.trainer.openPotionUnits).toBeUndefined();
  });

  it('hydrates openPotionUnits in enterLiveSession and syncs/clears via applyRemotePlayerSnapshotToGameStore', () => {
    useGameStore.getState().enterLiveSession({
      team: [],
      trainerName: 'LivePlayer',
      trainerRank: 'standard',
      inventory: { iperpozione: 0 },
      openPotionUnits: { iperpozione: 11 },
    });

    expect(useGameStore.getState().trainer.openPotionUnits).toEqual({
      iperpozione: 11,
    });

    // Remote snapshot updates openPotionUnits
    applyRemotePlayerSnapshotToGameStore({
      inventory: { iperpozione: 0 },
      openPotionUnits: { iperpozione: 8 },
    });
    expect(useGameStore.getState().trainer.openPotionUnits).toEqual({
      iperpozione: 8,
    });

    // Partial remote snapshot without inventory/openPotionUnits does not clobber openPotionUnits
    applyRemotePlayerSnapshotToGameStore({ money: 1500 });
    expect(useGameStore.getState().trainer.money).toBe(1500);
    expect(useGameStore.getState().trainer.openPotionUnits).toEqual({
      iperpozione: 8,
    });

    // Remote snapshot with inventory and empty/absent openPotionUnits clears local openPotionUnits
    applyRemotePlayerSnapshotToGameStore({
      inventory: { iperpozione: 0 },
    });
    expect(useGameStore.getState().trainer.openPotionUnits).toBeUndefined();
  });
});
