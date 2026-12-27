import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tryTriggerHeldBerry, tryTriggerMentalHerb } from '../../engine/heldItems';
import { runCampRest } from '../../engine/outOfCombat';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import type { ItemData, PokemonInstance, PokemonSpecies } from '../../types';
import { sanitizeTwoTurnState } from './helpers';
import { replaceCombatantPokemonByMode } from './useArenaDerivedState';

const TEST_SPECIES: PokemonSpecies = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  types: ['Electric'],
  baseHp: 4,
  attributes: {
    strength: { min: 2, max: 5 },
    dexterity: { min: 2, max: 6 },
    vitality: { min: 2, max: 4 },
    special: { min: 2, max: 5 },
    insight: { min: 2, max: 5 },
  },
  abilities: ['statico'],
  suggestedRank: 'starter',
  evolutiveStage: 'First',
  evolutionInfoIt: '',
  heightM: 0.4,
  weightKg: 6.0,
  descriptionIt: 'Test species',
  learnset: [],
};

function makePokemon(
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'pikachu',
    nickname: 'Pikachu',
    rank: 'starter',
    nature: 'timida',
    abilityId: 'statico',
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    skills: {
      brawl: 1,
      channel: 1,
      clash: 0,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 0,
      stealth: 1,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    currentHp: 3,
    currentWill: 3,
    happiness: 2,
    loyalty: 2,
    statuses: [],
    knownMoveIds: [],
    trainingPoints: 0,
    ...overrides,
  };
}

function hasUndefinedValue(obj: object): boolean {
  return Object.values(obj as Record<string, unknown>).some(
    (v) => v === undefined,
  );
}

describe('replaceCombatantPokemon and offline Camp Rest replacement semantics', () => {
  const originalUpdateRoomPokemon = useRoomStore.getState().updateRoomPokemon;

  beforeEach(() => {
    useGameStore.getState().resetLocalSession();
    useRoomStore.setState({
      updateRoomPokemon: originalUpdateRoomPokemon,
    });
  });

  afterEach(() => {
    useRoomStore.setState({
      updateRoomPokemon: originalUpdateRoomPokemon,
    });
    vi.restoreAllMocks();
  });

  it('keeps a consumed Sitrus Berry (baccacedro) deleted in offline mode and prevents a second trigger', () => {
    const initial = makePokemon({
      instanceId: 'pkmn-sitrus',
      currentHp: 3,
      heldItem: 'baccacedro',
    });
    useGameStore.setState({ team: [initial] });

    const firstTrigger = tryTriggerHeldBerry(
      initial,
      TEST_SPECIES,
      'tabletop',
    );
    expect(firstTrigger.triggered).toBe(true);
    expect(firstTrigger.consumedItemId).toBe('baccacedro');
    expect('heldItem' in firstTrigger.updatedPokemon).toBe(false);

    replaceCombatantPokemonByMode(
      false,
      initial.instanceId,
      firstTrigger.updatedPokemon,
    );

    const saved = useGameStore
      .getState()
      .team.find((p) => p.instanceId === initial.instanceId);
    expect(saved).toBeDefined();
    expect('heldItem' in saved!).toBe(false);
    expect(saved!.heldItem).toBeUndefined();
    expect(saved!.itemConsumedInBattle).toBe(true);
    expect(hasUndefinedValue(saved!)).toBe(false);

    // Simulate a subsequent hit dropping HP below 50% again: the berry must NOT trigger a second time
    const damagedAgain: PokemonInstance = {
      ...saved!,
      currentHp: 2,
    };
    const secondTrigger = tryTriggerHeldBerry(
      damagedAgain,
      TEST_SPECIES,
      'tabletop',
    );
    expect(secondTrigger.triggered).toBe(false);
    expect(secondTrigger.consumedItemId).toBeNull();
    expect(secondTrigger.updatedPokemon.currentHp).toBe(2);
  });

  it('keeps a consumed reactive held item (Mental Herb) deleted in offline mode and prevents a second trigger', () => {
    const mentalHerbItem: ItemData = {
      id: 'mentalerba',
      nameIt: 'Mentalerba',
      category: 'held',
      descriptionIt: 'Cura Infatuazione, Provocazione e Ripeti una volta.',
      effectIt: 'Cura Infatuazione, Provocazione e Ripeti una volta.',
      price: 500,
      heldEffect: { mentalHerb: true },
    };
    const itemsMap: Record<string, ItemData> = {
      mentalerba: mentalHerbItem,
    };
    const initial = makePokemon({
      instanceId: 'pkmn-herb',
      currentHp: 6,
      heldItem: 'mentalerba',
      tauntedRounds: 2,
    });
    useGameStore.setState({ team: [initial] });

    const firstTrigger = tryTriggerMentalHerb(initial, itemsMap);
    expect(firstTrigger.triggered).toBe(true);
    expect('heldItem' in firstTrigger.updatedPokemon).toBe(false);

    replaceCombatantPokemonByMode(
      false,
      initial.instanceId,
      firstTrigger.updatedPokemon,
    );

    const saved = useGameStore
      .getState()
      .team.find((p) => p.instanceId === initial.instanceId);
    expect(saved).toBeDefined();
    expect('heldItem' in saved!).toBe(false);
    expect(saved!.tauntedRounds).toBe(0);
    expect(hasUndefinedValue(saved!)).toBe(false);

    const tauntedAgain: PokemonInstance = { ...saved!, tauntedRounds: 2 };
    const secondTrigger = tryTriggerMentalHerb(tauntedAgain, itemsMap);
    expect(secondTrigger.triggered).toBe(false);
    expect(secondTrigger.updatedPokemon.tauntedRounds).toBe(2);
  });

  it('runs sanitizeTwoTurnState before persisting and clears two-turn flags when interrupted', () => {
    const initial = makePokemon({
      instanceId: 'pkmn-twoturn',
      currentHp: 6,
      chargingMove: {
        moveId: 'fossa',
        moveNameIt: 'Fossa',
        startedRound: 1,
      },
      outOfRange: {
        moveId: 'fossa',
        moveNameIt: 'Fossa',
        zone: 'underground',
        startedRound: 1,
      },
    });
    useGameStore.setState({ team: [initial] });

    const koInterrupted: PokemonInstance = {
      ...initial,
      currentHp: 0,
    };
    replaceCombatantPokemonByMode(false, initial.instanceId, koInterrupted);

    const saved = useGameStore
      .getState()
      .team.find((p) => p.instanceId === initial.instanceId);
    expect(saved).toBeDefined();
    expect(saved!.currentHp).toBe(0);
    expect(saved!.chargingMove).toBeNull();
    expect(saved!.outOfRange).toBeNull();
    expect(hasUndefinedValue(saved!)).toBe(false);
  });

  it('delegates to updateRoomPokemon with a replacement function updater in Live Room mode without resurrecting heldItem', () => {
    const prevWithBerry = makePokemon({
      instanceId: 'pkmn-live',
      currentHp: 3,
      heldItem: 'baccacedro',
    });
    const berryTrigger = tryTriggerHeldBerry(
      prevWithBerry,
      TEST_SPECIES,
      'tabletop',
    );
    expect(berryTrigger.triggered).toBe(true);

    const capturedUpdaters: Array<
      (prev: PokemonInstance) => PokemonInstance
    > = [];
    const updateRoomPokemonMock = vi.fn(
      async (
        _refId: string,
        updater:
          | Partial<PokemonInstance>
          | ((prev: PokemonInstance) => PokemonInstance),
      ) => {
        if (typeof updater === 'function') {
          capturedUpdaters.push(updater);
        }
        return true;
      },
    );
    useRoomStore.setState({ updateRoomPokemon: updateRoomPokemonMock });

    const nextInterrupted: PokemonInstance = {
      ...berryTrigger.updatedPokemon,
      flinched: true,
      chargingMove: {
        moveId: 'volo',
        moveNameIt: 'Volo',
        startedRound: 1,
      },
      outOfRange: {
        moveId: 'volo',
        moveNameIt: 'Volo',
        zone: 'sky',
        startedRound: 1,
      },
    };
    replaceCombatantPokemonByMode(true, 'plr1:pkmn-live', nextInterrupted);

    expect(updateRoomPokemonMock).toHaveBeenCalledTimes(1);
    expect(updateRoomPokemonMock).toHaveBeenCalledWith(
      'plr1:pkmn-live',
      expect.any(Function),
    );
    expect(capturedUpdaters).toHaveLength(1);

    const replaced = capturedUpdaters[0]!(prevWithBerry);
    expect('heldItem' in replaced).toBe(false);
    expect(replaced.heldItem).toBeUndefined();
    expect(replaced.chargingMove).toBeNull();
    expect(replaced.outOfRange).toBeNull();
    expect(hasUndefinedValue(replaced)).toBe(false);

    // Must not trigger a second time in Live Room either
    const secondTrigger = tryTriggerHeldBerry(
      { ...replaced, currentHp: 2 },
      TEST_SPECIES,
      'tabletop',
    );
    expect(secondTrigger.triggered).toBe(false);
  });

  it('preserves untouched optional fields (such as heldItem) for partial-patch Full Heal updates', () => {
    const initial = makePokemon({
      instanceId: 'pkmn-heal',
      currentHp: 1,
      currentWill: 0,
      statuses: [{ id: 'burn1', roundsElapsed: 1, treatmentSuccesses: 0 }],
      flinched: true,
      heldItem: 'baccacedro',
    });
    useGameStore.setState({ team: [initial] });

    // Mirrors mutateCombatantPokemon partial-patch path kept for Full Heal in
    // CombatantQuickEditSheet.tsx and CombatantCard.tsx
    const fullHealPatch: Partial<PokemonInstance> = {
      currentHp: 6,
      currentWill: 5,
      statuses: [],
      flinched: false,
    };
    useGameStore
      .getState()
      .updatePokemon(initial.instanceId, (prev) =>
        sanitizeTwoTurnState({ ...prev, ...fullHealPatch }),
      );

    const saved = useGameStore
      .getState()
      .team.find((p) => p.instanceId === initial.instanceId);
    expect(saved).toBeDefined();
    expect(saved!.currentHp).toBe(6);
    expect(saved!.currentWill).toBe(5);
    expect(saved!.statuses).toEqual([]);
    expect(saved!.flinched).toBe(false);
    expect(saved!.heldItem).toBe('baccacedro');
  });

  it('clears healLockedUntilNextDay and gourmetFedToday after a 24-hour offline Camp Rest persisted via replacePokemon', () => {
    const lockedMon = makePokemon({
      instanceId: 'pkmn-camp',
      currentHp: 2,
      healLockedUntilNextDay: true,
      gourmetFedToday: true,
    });
    useGameStore.setState({ team: [lockedMon] });
    const { trainer, team, replacePokemon } = useGameStore.getState();

    const res = runCampRest(
      trainer,
      team,
      { pikachu: TEST_SPECIES },
      'tabletop',
      false,
      { hours: 24 },
    );

    for (const p of res.updatedTeam) {
      replacePokemon(p.instanceId, p);
    }

    const saved = useGameStore
      .getState()
      .team.find((p) => p.instanceId === lockedMon.instanceId);
    expect(saved).toBeDefined();
    expect('healLockedUntilNextDay' in saved!).toBe(false);
    expect('gourmetFedToday' in saved!).toBe(false);
    expect(saved!.healLockedUntilNextDay).toBeUndefined();
    expect(saved!.gourmetFedToday).toBeUndefined();
    expect(hasUndefinedValue(saved!)).toBe(false);
  });
});
