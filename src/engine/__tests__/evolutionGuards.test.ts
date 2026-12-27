import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import pokedexData from '../../../public/data/pokedex.json';
import { evolveTeamPokemon } from '../../store/actions/progressionActions';
import { useGameStore } from '../../store/useGameStore';
import type { PokemonInstance, PokemonSpecies } from '../../types';

const allSpecies = pokedexData as unknown as PokemonSpecies[];
const bulbasaur = allSpecies.find((s) => s.id === 'bulbasaur')!;
const ivysaur = allSpecies.find((s) => s.id === 'ivysaur')!;

function setupLocalEvolutionState(overrides: Partial<PokemonInstance> = {}) {
  const state = useGameStore.getState();
  const basePokemon = state.team[0];
  const pokemon: PokemonInstance = {
    ...basePokemon,
    instanceId: 'evo-guard-bulba',
    speciesId: bulbasaur.id,
    nickname: 'Bulba',
    rank: 'rookie',
    trainingPoints: 1,
    heldItem: 'pietrasolare',
    ...overrides,
  };

  useGameStore.setState({
    team: [pokemon],
    trainer: {
      ...state.trainer,
      inventory: { 'leaf-stone': 2 },
      pokedex: {
        seenSpeciesIds: [bulbasaur.id],
        caughtSpeciesIds: [bulbasaur.id],
      },
    },
    arena: {
      ...state.arena,
      combatLog: [],
    },
  });

  return pokemon;
}

describe('evolveTeamPokemon evo.ok guards', () => {
  beforeEach(() => {
    useGameStore.getState().resetToDefaults();
  });

  afterEach(() => {
    useGameStore.getState().resetToDefaults();
  });

  it('rejects insufficient Training Points without mutating heldItem, inventory, pokedex, team, or combatLog', () => {
    setupLocalEvolutionState({ trainingPoints: 1, heldItem: 'everstone' });
    const beforeState = useGameStore.getState();
    const beforeTeam = structuredClone(beforeState.team);
    const beforePokedex = structuredClone(beforeState.trainer.pokedex);

    const res = evolveTeamPokemon({
      pokemonId: 'evo-guard-bulba',
      oldSpecies: bulbasaur,
      newSpecies: ivysaur,
      tpCost: 5,
      consumeHeldItem: true,
      consumeInventoryItemId: 'leaf-stone',
    });

    expect(res.ok).toBe(false);
    expect(res.messageIt).toContain('Punti Allenamento insufficienti');
    expect(res.updatedPokemon).toBeUndefined();

    const after = useGameStore.getState();
    expect(after.team).toEqual(beforeTeam);
    expect(after.team[0].speciesId).toBe(bulbasaur.id);
    expect(after.team[0].heldItem).toBe('everstone');
    expect(after.trainer.inventory).toEqual({ 'leaf-stone': 2 });
    expect(after.trainer.pokedex).toEqual(beforePokedex);
    expect(after.arena.combatLog).toEqual([]);
  });

  it('rejects negative and NaN tpCost without mutating heldItem, inventory, pokedex, team, or combatLog', () => {
    for (const badTpCost of [-2, Number.NaN]) {
      useGameStore.getState().resetToDefaults();
      setupLocalEvolutionState({ trainingPoints: 10, heldItem: 'metalcoperta' });
      const beforeState = useGameStore.getState();
      const beforeTeam = structuredClone(beforeState.team);
      const beforePokedex = structuredClone(beforeState.trainer.pokedex);

      const res = evolveTeamPokemon({
        pokemonId: 'evo-guard-bulba',
        oldSpecies: bulbasaur,
        newSpecies: ivysaur,
        tpCost: badTpCost,
        consumeHeldItem: true,
        consumeInventoryItemId: 'leaf-stone',
      });

      expect(res.ok).toBe(false);
      expect(res.messageIt).toContain('Costo in Punti Allenamento non valido');
      expect(res.updatedPokemon).toBeUndefined();

      const after = useGameStore.getState();
      expect(after.team).toEqual(beforeTeam);
      expect(after.team[0].heldItem).toBe('metalcoperta');
      expect(after.trainer.inventory).toEqual({ 'leaf-stone': 2 });
      expect(after.trainer.pokedex).toEqual(beforePokedex);
      expect(after.arena.combatLog).toEqual([]);
    }
  });

  it('evolves normally with sufficient TP, consuming configured stone, updating pokedex, and logging success', () => {
    setupLocalEvolutionState({ trainingPoints: 5, heldItem: undefined });

    const res = evolveTeamPokemon({
      pokemonId: 'evo-guard-bulba',
      oldSpecies: bulbasaur,
      newSpecies: ivysaur,
      tpCost: 3,
      consumeInventoryItemId: 'leaf-stone',
    });

    expect(res.ok).toBe(true);
    expect(res.updatedPokemon?.speciesId).toBe(ivysaur.id);
    expect(res.updatedPokemon?.trainingPoints).toBe(2);

    const after = useGameStore.getState();
    expect(after.team[0].speciesId).toBe(ivysaur.id);
    expect(after.team[0].trainingPoints).toBe(2);
    expect(after.trainer.inventory?.['leaf-stone']).toBe(1);
    expect(after.trainer.pokedex?.caughtSpeciesIds).toContain(ivysaur.id);
    expect(after.arena.combatLog).toHaveLength(1);
    expect(after.arena.combatLog[0].text).toContain(ivysaur.name);
  });

  it('preserves Master tpCost: 0 override even with 0 TP, consuming heldItem and logging success', () => {
    setupLocalEvolutionState({ trainingPoints: 0, heldItem: 'metalcoperta' });

    const res = evolveTeamPokemon({
      pokemonId: 'evo-guard-bulba',
      oldSpecies: bulbasaur,
      newSpecies: ivysaur,
      tpCost: 0,
      consumeHeldItem: true,
    });

    expect(res.ok).toBe(true);
    expect(res.updatedPokemon?.speciesId).toBe(ivysaur.id);
    expect(res.updatedPokemon?.heldItem).toBeUndefined();

    const after = useGameStore.getState();
    expect(after.team[0].speciesId).toBe(ivysaur.id);
    expect(after.team[0].heldItem).toBeUndefined();
    expect(after.trainer.pokedex?.caughtSpeciesIds).toContain(ivysaur.id);
    expect(after.arena.combatLog).toHaveLength(1);
    expect(after.arena.combatLog[0].text).toContain('strumento tenuto consumato');
  });

  it('rejects missing or zero-quantity consumeInventoryItemId without mutating team, heldItem, inventory, pokedex, or combatLog', () => {
    const cases: Array<{
      label: string;
      inventory: Record<string, number>;
      itemId: string;
    }> = [
      { label: 'missing item', inventory: {}, itemId: 'leaf-stone' },
      {
        label: 'zero quantity',
        inventory: { 'leaf-stone': 0 },
        itemId: 'leaf-stone',
      },
    ];

    for (const testCase of cases) {
      useGameStore.getState().resetToDefaults();
      setupLocalEvolutionState({ trainingPoints: 5, heldItem: 'pietrasolare' });
      useGameStore.setState((prev) => ({
        trainer: {
          ...prev.trainer,
          inventory: { ...testCase.inventory },
        },
      }));

      const beforeState = useGameStore.getState();
      const beforeTeam = structuredClone(beforeState.team);
      const beforeInventory = structuredClone(beforeState.trainer.inventory);
      const beforePokedex = structuredClone(beforeState.trainer.pokedex);

      const res = evolveTeamPokemon({
        pokemonId: 'evo-guard-bulba',
        oldSpecies: bulbasaur,
        newSpecies: ivysaur,
        tpCost: 2,
        consumeHeldItem: true,
        consumeInventoryItemId: testCase.itemId,
      });

      expect(res.ok, testCase.label).toBe(false);
      expect(res.messageIt, testCase.label).toBe(
        `Strumento evolutivo mancante nello Zaino (${testCase.itemId}).`,
      );
      expect(res.updatedPokemon, testCase.label).toBeUndefined();

      const after = useGameStore.getState();
      expect(after.team, testCase.label).toEqual(beforeTeam);
      expect(after.team[0].speciesId, testCase.label).toBe(bulbasaur.id);
      expect(after.team[0].heldItem, testCase.label).toBe('pietrasolare');
      expect(after.trainer.inventory, testCase.label).toEqual(beforeInventory);
      expect(after.trainer.pokedex, testCase.label).toEqual(beforePokedex);
      expect(after.arena.combatLog, testCase.label).toEqual([]);
    }
  });

  it('deletes the inventory key when consuming the last evolution item (curCount === 1)', () => {
    setupLocalEvolutionState({ trainingPoints: 5, heldItem: undefined });
    useGameStore.setState((prev) => ({
      trainer: {
        ...prev.trainer,
        inventory: { 'leaf-stone': 1 },
      },
    }));

    const res = evolveTeamPokemon({
      pokemonId: 'evo-guard-bulba',
      oldSpecies: bulbasaur,
      newSpecies: ivysaur,
      tpCost: 2,
      consumeInventoryItemId: 'leaf-stone',
    });

    expect(res.ok).toBe(true);
    const after = useGameStore.getState();
    expect(after.team[0].speciesId).toBe(ivysaur.id);
    expect(after.trainer.inventory).not.toHaveProperty('leaf-stone');
  });
});
