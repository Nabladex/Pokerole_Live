import { describe, expect, it } from 'vitest';
import type {
  ActiveTransformation,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
} from '../types';
import { checkPowderMoveImmunity, isImmuneToPowderMove } from './abilities';
import { calculateAccuracyPool, type ChanceEffectRoll } from './combat';
import { resolveTargetSecondaryEffects } from './combatEffects';
import { resolvePostHitHeldItemPipeline } from './combatItemStancePipeline';

function makeSpecies(
  id: string,
  types: PokemonSpecies['types'],
): PokemonSpecies {
  return {
    id,
    dexNumber: 1,
    name: id,
    nameIt: id,
    types,
    baseHp: 5,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['pressure'],
    recommendedRank: 'starter',
    moves: [],
  } as unknown as PokemonSpecies;
}

function makePokemon(
  instanceId: string,
  nickname: string,
  overrides?: Partial<PokemonInstance>,
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'test',
    nickname,
    rank: 'starter',
    abilityId: 'pressure',
    nature: 'Docile',
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 3,
      special: 3,
      insight: 3,
    },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: { brawl: 2, channel: 2, evasion: 2, clash: 2 },
    currentHp: 10,
    currentWill: 4,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: [],
    statuses: [],
    ...overrides,
  };
}

function makeMove(overrides: Partial<MoveData>): MoveData {
  return {
    id: 'test-move',
    name: 'Test Move',
    nameIt: 'Mossa Test',
    type: 'Grass',
    category: 'Support',
    power: 0,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    damageAttributes: [],
    target: 'foe',
    effectIt: '',
    ...overrides,
  } as MoveData;
}

describe('Powder immunity unification (Corebook v3.0 ITA p. 85, 133, 559)', () => {
  const normalSpecies = makeSpecies('eevee', ['Normal']);
  const grassSpecies = makeSpecies('bulbasaur', ['Grass', 'Poison']);
  const teraGrass: ActiveTransformation = {
    kind: 'terastallize',
    teraType: 'Grass',
  };
  const customGogglesItemsMap: Record<string, ItemData> = {
    'custom-goggles': {
      id: 'custom-goggles',
      nameIt: 'Occhiali Protettivi Custom',
      category: 'held',
      price: 0,
      effectIt: 'Blocca le mosse Polvere.',
      heldEffect: { safetyGoggles: true },
    },
  };

  it('checkPowderMoveImmunity identifies Grass, active Tera Grass, Copricapo, Visierantisabbia, and itemsMap safetyGoggles', () => {
    const plainMon = makePokemon('def', 'Eevee');
    expect(checkPowderMoveImmunity(plainMon, normalSpecies).immune).toBe(false);

    const grassRes = checkPowderMoveImmunity(plainMon, grassSpecies);
    expect(grassRes).toMatchObject({
      immune: true,
      blocked: true,
      overriddenByMaster: false,
      source: 'grass',
    });
    expect(grassRes.reasonIt).toContain('Tipo Erba');

    const teraRes = checkPowderMoveImmunity(plainMon, normalSpecies, {
      activeTransform: teraGrass,
    });
    expect(teraRes).toMatchObject({
      immune: true,
      blocked: true,
      source: 'tera-grass',
    });
    expect(teraRes.reasonIt).toContain('Tera Erba');

    const overcoatMon = makePokemon('def', 'Forretress', {
      abilityId: 'copricapo',
    });
    const overcoatRes = checkPowderMoveImmunity(overcoatMon, normalSpecies);
    expect(overcoatRes).toMatchObject({
      immune: true,
      blocked: true,
      source: 'overcoat',
    });
    expect(overcoatRes.reasonIt).toContain('Copricapo');

    const gogglesMon = makePokemon('def', 'Eevee', {
      heldItem: 'visierantisabbia',
    });
    const gogglesRes = checkPowderMoveImmunity(gogglesMon, normalSpecies);
    expect(gogglesRes).toMatchObject({
      immune: true,
      blocked: true,
      source: 'safety-goggles',
    });
    expect(gogglesRes.reasonIt).toContain('Visierantisabbia');

    const customGogglesMon = makePokemon('def', 'Eevee', {
      heldItem: 'custom-goggles',
    });
    expect(
      isImmuneToPowderMove(customGogglesMon, normalSpecies, {
        itemsMap: customGogglesItemsMap,
      }),
    ).toBe(true);

    const overrideRes = checkPowderMoveImmunity(gogglesMon, normalSpecies, {
      masterOverride: true,
    });
    expect(overrideRes).toMatchObject({
      immune: true,
      blocked: false,
      overriddenByMaster: true,
      source: 'safety-goggles',
    });
    expect(overrideRes.warningIt).toContain('Override Master');
  });

  it.each([
    {
      label: 'Grass type',
      target: () => makePokemon('def', 'Bulbasaur'),
      species: grassSpecies,
      transform: null as ActiveTransformation | null,
      itemsMap: undefined as Record<string, ItemData> | undefined,
    },
    {
      label: 'active Tera Grass',
      target: () => makePokemon('def', 'Eevee'),
      species: normalSpecies,
      transform: teraGrass,
      itemsMap: undefined as Record<string, ItemData> | undefined,
    },
    {
      label: 'Copricapo ability',
      target: () =>
        makePokemon('def', 'Forretress', { abilityId: 'copricapo' }),
      species: normalSpecies,
      transform: null as ActiveTransformation | null,
      itemsMap: undefined as Record<string, ItemData> | undefined,
    },
    {
      label: 'Visierantisabbia held item',
      target: () =>
        makePokemon('def', 'Eevee', { heldItem: 'visierantisabbia' }),
      species: normalSpecies,
      transform: null as ActiveTransformation | null,
      itemsMap: undefined as Record<string, ItemData> | undefined,
    },
    {
      label: 'custom itemsMap safetyGoggles',
      target: () =>
        makePokemon('def', 'Eevee', { heldItem: 'custom-goggles' }),
      species: normalSpecies,
      transform: null as ActiveTransformation | null,
      itemsMap: customGogglesItemsMap,
    },
  ])(
    'blocks target statChanges, guaranteedStatus, and chanceResults on Powder move for $label while keeping self statChanges active',
    ({ target, species, transform, itemsMap }) => {
      const attacker = makePokemon('atk', 'Butterfree');
      const powderMove = makeMove({
        id: 'polvere-test',
        nameIt: 'Polvere Test',
        isPowder: true,
        guaranteedStatus: 'sleep',
        statChanges: [
          { target: 'foe', stat: 'dexterity', delta: -2 },
          { target: 'self', stat: 'special', delta: 1 },
        ],
      });
      const chanceResults: ChanceEffectRoll[] = [
        {
          descriptionIt: 'Paralisi e calo Difesa',
          status: 'paralysis',
          statChange: { target: 'foe', stat: 'defense', delta: -1 },
          roll: { dice: [6], triggered: true },
        },
        {
          descriptionIt: 'Tentennamento e boost Forza',
          status: 'flinch',
          statChange: { target: 'self', stat: 'strength', delta: 1 },
          roll: { dice: [6], triggered: true },
        },
      ];

      const res = resolveTargetSecondaryEffects({
        move: powderMove,
        attacker,
        target: target(),
        targetSpecies: species,
        targetTransform: transform,
        itemsMap,
        attackerModifiers: {},
        targetModifiers: {},
        chanceResults,
      });

      expect(res.targetModifiers).toEqual({});
      expect(res.updatedTarget.statuses).toHaveLength(0);
      expect(res.updatedTarget.flinched).toBeFalsy();
      expect(res.attackerModifiers).toEqual({ special: 1, strength: 1 });
      expect(res.compactTargetNotes).toContain('Immune a Polvere');
      expect(res.notes.some((n) => n.includes('immune alle mosse Polvere'))).toBe(
        true,
      );
    },
  );

  it('allows Powder secondary effects with masterOverride: true and emits an Italian soft warning', () => {
    const attacker = makePokemon('atk', 'Butterfree');
    const target = makePokemon('def', 'Eevee', {
      heldItem: 'visierantisabbia',
    });
    const cottonSpore = makeMove({
      id: 'cottonspora',
      nameIt: 'Cottonspora',
      isPowder: true,
      guaranteedStatus: 'sleep',
      statChanges: [{ target: 'foe', stat: 'dexterity', delta: -2 }],
    });

    const res = resolveTargetSecondaryEffects({
      move: cottonSpore,
      attacker,
      target,
      targetSpecies: normalSpecies,
      attackerModifiers: {},
      targetModifiers: {},
      masterOverride: true,
    });

    expect(res.targetModifiers.dexterity).toBe(-2);
    expect(res.updatedTarget.statuses.some((s) => s.id === 'sleep')).toBe(true);
    expect(res.notes.some((n) => n.includes('Override Master'))).toBe(true);
  });
});

describe('Destincomune reflection in resolveTargetSecondaryEffects (Corebook v3.0 ITA p. 132)', () => {
  const normalSpecies = makeSpecies('eevee', ['Normal']);
  const customKnotItemsMap: Record<string, ItemData> = {
    'nodo-custom': {
      id: 'nodo-custom',
      nameIt: 'Destincomune Custom',
      category: 'held',
      price: 0,
      effectIt: 'Riflette Infatuazione.',
      heldEffect: { destinyKnot: true },
    },
  };

  it('reflects guaranteed Infatuation to attacker using itemsMap and does not double-trigger in resolvePostHitHeldItemPipeline', () => {
    const attacker = makePokemon('atk', 'Pikachu');
    const target = makePokemon('def', 'Clefairy', {
      heldItem: 'nodo-custom',
    });
    const attract = makeMove({
      id: 'attrazione',
      nameIt: 'Attrazione',
      type: 'Normal',
      guaranteedStatus: 'infatuation',
    });

    const secRes = resolveTargetSecondaryEffects({
      move: attract,
      attacker,
      attackerSpecies: normalSpecies,
      target,
      targetSpecies: normalSpecies,
      attackerModifiers: {},
      targetModifiers: {},
      itemsMap: customKnotItemsMap,
    });

    expect(
      secRes.updatedTarget.statuses.some((s) => s.id === 'infatuation'),
    ).toBe(true);
    expect(
      secRes.updatedAttacker.statuses.some((s) => s.id === 'infatuation'),
    ).toBe(true);
    expect(secRes.destinyKnotReflected).toBe(true);
    expect(secRes.notes.filter((n) => n.includes('Destincomune'))).toHaveLength(
      1,
    );

    const postHitRes = resolvePostHitHeldItemPipeline({
      attacker: secRes.updatedAttacker,
      defender: secRes.updatedTarget,
      attackerSpecies: normalSpecies,
      currentRound: 1,
      defenderWasInfatuatedBefore: false,
      itemsMap: customKnotItemsMap,
      runDestinyKnot: true,
      runThroatSpray: false,
      runReactiveSwitch: false,
      runAttackerHerbs: false,
      runDefenderHerbs: false,
    });

    expect(postHitRes.destinyKnotReflected).toBe(false);
    expect(postHitRes.notes).toHaveLength(0);
  });

  it('reflects chance-dice Infatuation and respects attacker immunity (Indifferenza / Oblivious)', () => {
    const immuneAttacker = makePokemon('atk', 'Slowpoke', {
      abilityId: 'oblivious',
    });
    const target = makePokemon('def', 'Clefairy', {
      heldItem: 'destincomune',
    });
    const move = makeMove({
      id: 'colpo-charm',
      nameIt: 'Colpo Fascino',
      type: 'Fairy',
      category: 'Special',
    });
    const chanceResults: ChanceEffectRoll[] = [
      {
        descriptionIt: 'Infatuazione',
        status: 'infatuation',
        roll: { dice: [6], triggered: true },
      },
    ];

    const res = resolveTargetSecondaryEffects({
      move,
      attacker: immuneAttacker,
      attackerSpecies: normalSpecies,
      target,
      targetSpecies: normalSpecies,
      attackerModifiers: {},
      targetModifiers: {},
      chanceResults,
    });

    expect(
      res.updatedTarget.statuses.some((s) => s.id === 'infatuation'),
    ).toBe(true);
    expect(
      res.updatedAttacker.statuses.some((s) => s.id === 'infatuation'),
    ).toBe(false);
    expect(res.destinyKnotReflected).toBeUndefined();
    expect(res.notes.some((n) => n.includes('Destincomune'))).toBe(true);
  });

  it('prevents reflection loops when the attacker is already infatuated', () => {
    const alreadyInfatuatedAttacker = makePokemon('atk', 'Pikachu', {
      statuses: [
        { id: 'infatuation', roundsElapsed: 0, treatmentSuccesses: 0 },
      ],
    });
    const target = makePokemon('def', 'Clefairy', {
      heldItem: 'destincomune',
    });
    const attract = makeMove({
      id: 'attrazione',
      nameIt: 'Attrazione',
      type: 'Normal',
      guaranteedStatus: 'infatuation',
    });

    const res = resolveTargetSecondaryEffects({
      move: attract,
      attacker: alreadyInfatuatedAttacker,
      attackerSpecies: normalSpecies,
      target,
      targetSpecies: normalSpecies,
      attackerModifiers: {},
      targetModifiers: {},
    });

    expect(res.destinyKnotReflected).toBeUndefined();
    expect(res.notes.some((n) => n.includes('Destincomune'))).toBe(false);
    expect(
      res.updatedAttacker.statuses.filter((s) => s.id === 'infatuation'),
    ).toHaveLength(1);
  });
});

describe('Luminpolvere + Zoomlente low-accuracy pooling & Keen Eye (Corebook v3.0 ITA p. 133)', () => {
  const normalSpecies = makeSpecies('eevee', ['Normal']);

  it('reduces Luminpolvere (+1) with Zoomlente (-2 max) across move lowAccuracy 0, 1, 2, and 3', () => {
    const attacker = makePokemon('atk', 'Pidgeot', { heldItem: 'zoomlente' });
    const defender = makePokemon('def', 'Butterfree', {
      heldItem: 'luminpolvere',
    });

    // Move Low Accuracy 0 + Luminpolvere 1 -> 0 with Zoomlente (-1 reduction)
    const res0 = calculateAccuracyPool({
      attacker,
      attackerSpecies: normalSpecies,
      defender,
      move: makeMove({ lowAccuracy: 0 }),
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    expect(res0.zoomLensReduction).toBe(1);
    expect(res0.lowAccuracyPenalty).toBe(0);
    expect(res0.brightPowderPenalty).toBeUndefined();
    expect(res0.removedSuccesses).toBe(0);
    expect(res0.formulaText).toContain('Zoomlente: −1 Bassa Prec.');

    // Move Low Accuracy 1 + Luminpolvere 1 -> 0 with Zoomlente (-2 reduction)
    const res1 = calculateAccuracyPool({
      attacker,
      attackerSpecies: normalSpecies,
      defender,
      move: makeMove({ lowAccuracy: 1 }),
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    expect(res1.zoomLensReduction).toBe(2);
    expect(res1.lowAccuracyPenalty).toBe(0);
    expect(res1.brightPowderPenalty).toBeUndefined();
    expect(res1.removedSuccesses).toBe(0);

    // Move Low Accuracy 2 + Luminpolvere 1 -> 1 with Zoomlente (-2 reduction)
    const res2 = calculateAccuracyPool({
      attacker,
      attackerSpecies: normalSpecies,
      defender,
      move: makeMove({ lowAccuracy: 2 }),
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    expect(res2.zoomLensReduction).toBe(2);
    expect(res2.lowAccuracyPenalty).toBe(0);
    expect(res2.brightPowderPenalty).toBe(1);
    expect(res2.removedSuccesses).toBe(1);

    // Move Low Accuracy 3 + Luminpolvere 1 -> 2 with Zoomlente (-2 reduction)
    const res3 = calculateAccuracyPool({
      attacker,
      attackerSpecies: normalSpecies,
      defender,
      move: makeMove({ lowAccuracy: 3 }),
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    expect(res3.zoomLensReduction).toBe(2);
    expect(res3.lowAccuracyPenalty).toBe(1);
    expect(res3.brightPowderPenalty).toBe(1);
    expect(res3.removedSuccesses).toBe(2);
  });

  it('preserves Keen Eye bypass for both move lowAccuracy and Luminpolvere', () => {
    const keenEyeAttacker = makePokemon('atk', 'Pidgeot', {
      abilityId: 'keen-eye',
      heldItem: 'zoomlente',
    });
    const defender = makePokemon('def', 'Butterfree', {
      heldItem: 'luminpolvere',
    });

    const res = calculateAccuracyPool({
      attacker: keenEyeAttacker,
      attackerSpecies: normalSpecies,
      defender,
      move: makeMove({ lowAccuracy: 2 }),
      actionNumber: 1,
      defenseMode: 'videogame',
    });

    expect(res.lowAccuracyPenalty).toBe(0);
    expect(res.brightPowderPenalty).toBeUndefined();
    expect(res.zoomLensReduction).toBeUndefined();
    expect(res.removedSuccesses).toBe(0);
  });
});
