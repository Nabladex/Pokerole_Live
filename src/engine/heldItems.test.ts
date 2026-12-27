import { describe, expect, it } from 'vitest';
import { normalizeTrainer } from './trainer';
import {
  HELD_ITEM_EFFECTS,
  advanceMetronomeStreak,
  getHeldItemAccuracyModifier,
  getMetronomeBonusDamageDice,
  getSpeciesSpecificHeldItemBonuses,
  getTrainingWeightsStatBonus,
  rollQuickClawPriority,
  syncPokemonHeldItem,
  tryTriggerReactiveSwitchItem,
} from './heldItems';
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

describe('Corebook v3.0 [p. 131-133] held item formulas', () => {
  it('Elettropalla grants +1 Strength and +1 Special to Pikachu only', () => {
    const pikachu = makePokemon({ speciesId: 'pikachu', heldItem: 'elettropalla' });
    const raichu = makePokemon({ speciesId: 'raichu', heldItem: 'elettropalla' });

    expect(getSpeciesSpecificHeldItemBonuses(pikachu)).toEqual({
      applies: true,
      bonusStrength: 1,
      bonusSpecial: 1,
      highCritical: false,
    });
    expect(getSpeciesSpecificHeldItemBonuses(raichu)).toEqual({
      applies: false,
      bonusStrength: 0,
      bonusSpecial: 0,
      highCritical: false,
    });
  });

  it('Fortunpugno grants +2 Strength to Chansey and Physical-only highCritical', () => {
    const chansey = makePokemon({ speciesId: 'chansey', heldItem: 'fortunpugno' });
    const blissey = makePokemon({ speciesId: 'blissey', heldItem: 'fortunpugno' });

    expect(getSpeciesSpecificHeldItemBonuses(chansey, undefined, 'Physical')).toEqual({
      applies: true,
      bonusStrength: 2,
      bonusSpecial: 0,
      highCritical: true,
    });
    expect(getSpeciesSpecificHeldItemBonuses(chansey, undefined, 'Special')).toEqual({
      applies: true,
      bonusStrength: 2,
      bonusSpecial: 0,
      highCritical: false,
    });
    expect(getSpeciesSpecificHeldItemBonuses(blissey, undefined, 'Physical').applies).toBe(
      false,
    );
  });

  it('Zoomlente unconditionally reduces lowAccuracy by up to 2 (floor at 0)', () => {
    const attacker = makePokemon({ heldItem: 'zoomlente' });
    const defender = makePokemon({ heldItem: 'luminpolvere' });

    expect(
      getHeldItemAccuracyModifier({
        attacker,
        defender,
        lowAccuracy: 3,
        actedAfterTarget: false,
      }),
    ).toEqual({
      lowAccuracyReduction: 2,
      foeAccuracyPenalty: 1,
      bonusAccuracyDice: 0,
    });

    expect(
      getHeldItemAccuracyModifier({
        attacker,
        lowAccuracy: 1,
      }).lowAccuracyReduction,
    ).toBe(1);

    expect(
      getHeldItemAccuracyModifier({
        attacker,
        lowAccuracy: 0,
      }).lowAccuracyReduction,
    ).toBe(0);
  });

  it('Metronomo grants +1 damage die on actionNumber >= 2 only (no streak escalation)', () => {
    const metMon = makePokemon({ heldItem: 'metronomo' });

    expect(getMetronomeBonusDamageDice(metMon, 1)).toBe(0);
    expect(getMetronomeBonusDamageDice(metMon, 2)).toBe(1);
    expect(getMetronomeBonusDamageDice(metMon, 3)).toBe(1);

    const a1 = advanceMetronomeStreak(metMon, 'furia', undefined, 1);
    expect(a1.bonusDamageDice).toBe(0);
    const a2 = advanceMetronomeStreak(a1.updatedPokemon, 'furia', undefined, 2);
    expect(a2.bonusDamageDice).toBe(1);
    const a3 = advanceMetronomeStreak(a2.updatedPokemon, 'furia', undefined, 3);
    expect(a3.bonusDamageDice).toBe(1);
  });

  it('Rapidartiglio grants +2 Initiative passively and deprecates rollQuickClawPriority', () => {
    expect(HELD_ITEM_EFFECTS.rapidartiglio?.bonusInitiative).toBe(2);
    const clawMon = makePokemon({ heldItem: 'rapidartiglio' });
    expect(rollQuickClawPriority(clawMon, () => 0.99)).toEqual({
      triggered: false,
      logText: null,
    });
  });

  it('Dado Truccato grants +2 Chance Dice and Abilcintura grants flat +1 super-effective damage', () => {
    expect(HELD_ITEM_EFFECTS['dado-truccato']?.loadedDice).toBe(true);
    expect(HELD_ITEM_EFFECTS['dado-truccato']?.bonusChanceDice).toBe(2);
    expect(HELD_ITEM_EFFECTS.abilcintura?.expertBelt).toBe(true);
    expect(HELD_ITEM_EFFECTS.abilcintura?.superEffectiveFlatBonusDamage).toBe(1);
  });

  it('Pesi da Allenamento reduces Dexterity by 1 and grants +2 to chosen non-Dexterity stat', () => {
    expect(HELD_ITEM_EFFECTS['pesi-da-allenamento']?.bonusDexterity).toBe(-1);
    const weighted = makePokemon({
      heldItem: 'pesi-da-allenamento',
      trainingWeightsBonusStat: 'strength',
    });
    expect(getTrainingWeightsStatBonus(weighted, 'strength')).toBe(2);
    expect(getTrainingWeightsStatBonus(weighted, 'vitality')).toBe(0);
    expect(getTrainingWeightsStatBonus(weighted, 'dexterity')).toBe(0);

    const invalidDex = makePokemon({
      heldItem: 'pesi-da-allenamento',
      trainingWeightsBonusStat: 'dexterity',
    });
    expect(getTrainingWeightsStatBonus(invalidDex, 'dexterity')).toBe(0);
  });

  it('Cartelrosso and Pulsantefuga trigger once per round without consuming heldItem', () => {
    expect(HELD_ITEM_EFFECTS.cartelrosso?.singleUse).toBeUndefined();
    expect(HELD_ITEM_EFFECTS.pulsantefuga?.singleUse).toBeUndefined();

    const redCardMon = makePokemon({ heldItem: 'cartelrosso' });
    const rc1 = tryTriggerReactiveSwitchItem(redCardMon, 2, { round: 1 });
    expect(rc1.triggered).toBe(true);
    expect(rc1.switchTarget).toBe('attacker');
    expect(rc1.consumedItemId).toBeNull();
    expect(rc1.updatedDefender.heldItem).toBe('cartelrosso');
    expect(rc1.updatedDefender.itemConsumedInBattle).toBeUndefined();

    const rc1Again = tryTriggerReactiveSwitchItem(rc1.updatedDefender, 2, { round: 1 });
    expect(rc1Again.triggered).toBe(false);

    const rc2 = tryTriggerReactiveSwitchItem(rc1.updatedDefender, 2, { round: 2 });
    expect(rc2.triggered).toBe(true);
    expect(rc2.updatedDefender.heldItem).toBe('cartelrosso');

    const ejectMon = makePokemon({ heldItem: 'pulsantefuga' });
    const ej1 = tryTriggerReactiveSwitchItem(ejectMon, 2, { round: 1 });
    expect(ej1.triggered).toBe(true);
    expect(ej1.switchTarget).toBe('defender');
    expect(ej1.consumedItemId).toBeNull();
    expect(ej1.updatedDefender.heldItem).toBe('pulsantefuga');

    const ej1Again = tryTriggerReactiveSwitchItem(ej1.updatedDefender, 2, { round: 1 });
    expect(ej1Again.triggered).toBe(false);

    const ej2 = tryTriggerReactiveSwitchItem(ej1.updatedDefender, 2, { round: 2 });
    expect(ej2.triggered).toBe(true);
  });
});
