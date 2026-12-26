import { describe, expect, it } from 'vitest';
import { normalizeTrainer } from './trainer';
import { syncPokemonHeldItem } from './heldItems';
import type { ItemData, PokemonInstance } from '../types';

function createDefaultTrainer() {
  return normalizeTrainer({});
}

function makePokemon(overrides?: Partial<PokemonInstance>): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'pikachu',
    nickname: 'Pikachu',
    rank: 'starter',
    currentHp: 4,
    currentWill: 3,
    lethalDamage: 0,
    statuses: [],
    happiness: 2,
    loyalty: 2,
    trainingPoints: 0,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    socialAttributes: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: {
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 0,
      stealth: 1,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    abilityId: 'static',
    nature: 'hardy',
    knownMoveIds: ['thundershock'],
    ...overrides,
  };
}

const ITEMS_MAP: Record<string, ItemData> = {
  avanzi: {
    id: 'avanzi',
    nameIt: 'Avanzi',
    category: 'held',
    price: 4000,
    effectIt: 'Recupera 1 PS a fine round.',
    isHeldUsable: true,
  },
  calamita: {
    id: 'calamita',
    nameIt: 'Calamita',
    category: 'held',
    price: 2000,
    effectIt: '+1 dado danno alle mosse Elettro.',
    isHeldUsable: true,
  },
};

describe('syncPokemonHeldItem', () => {
  it('equips an owned item from inventory and decrements bag count by 1', () => {
    const trainer = {
      ...createDefaultTrainer(),
      inventory: { avanzi: 2 },
    };
    const pokemon = makePokemon();

    const res = syncPokemonHeldItem(trainer, pokemon, 'avanzi', {
      itemsMap: ITEMS_MAP,
    });

    expect(res.ok).toBe(true);
    expect(res.inventoryChanged).toBe(true);
    expect(res.nextHeldItem).toBe('avanzi');
    expect(res.updatedPokemon.heldItem).toBe('avanzi');
    expect(res.updatedTrainer.inventory?.avanzi).toBe(1);
    expect(res.messageIt).toContain('Avanzi');
  });

  it('swaps an existing held item, deducting the new item and returning the old item to inventory', () => {
    const trainer = {
      ...createDefaultTrainer(),
      inventory: { calamita: 1 },
    };
    const pokemon = makePokemon({ heldItem: 'avanzi' });

    const res = syncPokemonHeldItem(trainer, pokemon, 'calamita', {
      itemsMap: ITEMS_MAP,
    });

    expect(res.ok).toBe(true);
    expect(res.inventoryChanged).toBe(true);
    expect(res.previousHeldItem).toBe('avanzi');
    expect(res.nextHeldItem).toBe('calamita');
    expect(res.updatedPokemon.heldItem).toBe('calamita');
    expect(res.updatedTrainer.inventory?.calamita).toBeUndefined();
    expect(res.updatedTrainer.inventory?.avanzi).toBe(1);
    expect(res.messageIt).toContain('Calamita');
    expect(res.messageIt).toContain('Avanzi');
  });

  it('unequips a held item and increments its count in inventory by 1', () => {
    const trainer = {
      ...createDefaultTrainer(),
      inventory: { avanzi: 1 },
    };
    const pokemon = makePokemon({ heldItem: 'avanzi' });

    const res = syncPokemonHeldItem(trainer, pokemon, undefined, {
      itemsMap: ITEMS_MAP,
    });

    expect(res.ok).toBe(true);
    expect(res.inventoryChanged).toBe(true);
    expect(res.nextHeldItem).toBeUndefined();
    expect('heldItem' in res.updatedPokemon).toBe(false);
    expect(res.updatedTrainer.inventory?.avanzi).toBe(2);
  });

  it('rejects equipping an item not present in inventory when Master override is disabled', () => {
    const trainer = {
      ...createDefaultTrainer(),
      inventory: {},
    };
    const pokemon = makePokemon({ heldItem: 'avanzi' });

    const res = syncPokemonHeldItem(trainer, pokemon, 'calamita', {
      itemsMap: ITEMS_MAP,
    });

    expect(res.ok).toBe(false);
    expect(res.inventoryChanged).toBe(false);
    expect(res.updatedPokemon.heldItem).toBe('avanzi');
    expect(res.updatedTrainer.inventory).toEqual({});
    expect(res.messageIt).toContain('non è disponibile');
  });

  it('allows equipping, swapping, and removing without touching inventory when Master override is enabled', () => {
    const trainer = {
      ...createDefaultTrainer(),
      inventory: { avanzi: 1 },
    };
    const pokemon = makePokemon({ heldItem: 'avanzi' });

    const equipRes = syncPokemonHeldItem(trainer, pokemon, 'calamita', {
      allowMasterOverride: true,
      itemsMap: ITEMS_MAP,
    });

    expect(equipRes.ok).toBe(true);
    expect(equipRes.inventoryChanged).toBe(false);
    expect(equipRes.updatedPokemon.heldItem).toBe('calamita');
    expect(equipRes.updatedTrainer.inventory).toEqual({ avanzi: 1 });

    const unequipRes = syncPokemonHeldItem(
      equipRes.updatedTrainer,
      equipRes.updatedPokemon,
      undefined,
      { allowMasterOverride: true, itemsMap: ITEMS_MAP },
    );

    expect(unequipRes.ok).toBe(true);
    expect(unequipRes.inventoryChanged).toBe(false);
    expect(unequipRes.updatedPokemon.heldItem).toBeUndefined();
    expect(unequipRes.updatedTrainer.inventory).toEqual({ avanzi: 1 });
  });

  it('handles legacy or non-catalog heldItem IDs cleanly on unequip and swap', () => {
    const trainer = {
      ...createDefaultTrainer(),
      inventory: { avanzi: 1 },
    };
    const pokemon = makePokemon({ heldItem: 'legacy-mystic-amulet' });

    const unequipRes = syncPokemonHeldItem(trainer, pokemon, undefined, {
      itemsMap: ITEMS_MAP,
    });

    expect(unequipRes.ok).toBe(true);
    expect(unequipRes.inventoryChanged).toBe(true);
    expect(unequipRes.updatedPokemon.heldItem).toBeUndefined();
    expect(unequipRes.updatedTrainer.inventory?.['legacy-mystic-amulet']).toBe(1);
    expect(unequipRes.messageIt).toContain('legacy-mystic-amulet');

    const swapRes = syncPokemonHeldItem(trainer, pokemon, 'avanzi', {
      itemsMap: ITEMS_MAP,
    });

    expect(swapRes.ok).toBe(true);
    expect(swapRes.updatedPokemon.heldItem).toBe('avanzi');
    expect(swapRes.updatedTrainer.inventory?.avanzi).toBeUndefined();
    expect(swapRes.updatedTrainer.inventory?.['legacy-mystic-amulet']).toBe(1);
  });

  it('is a no-op when equipping the already-equipped held item', () => {
    const trainer = {
      ...createDefaultTrainer(),
      inventory: { avanzi: 1 },
    };
    const pokemon = makePokemon({ heldItem: 'avanzi' });

    const res = syncPokemonHeldItem(trainer, pokemon, 'avanzi', {
      itemsMap: ITEMS_MAP,
    });

    expect(res.ok).toBe(true);
    expect(res.inventoryChanged).toBe(false);
    expect(res.updatedTrainer.inventory?.avanzi).toBe(1);
  });
});
