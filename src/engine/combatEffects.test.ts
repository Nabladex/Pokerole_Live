import { describe, expect, it } from 'vitest';
import type { MoveData, PokemonInstance, PokemonSpecies } from '../types';
import type { ChanceEffectRoll } from './combat';
import {
  normalizeChanceStatChanges,
  resolveTargetSecondaryEffects,
} from './combatEffects';

const fsSpecifier: string = 'node:fs';
const fsModule = (await import(/* @vite-ignore */ fsSpecifier)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};

const allMoves = JSON.parse(
  fsModule.readFileSync(
    new URL('../../public/data/moves.json', import.meta.url),
    'utf8',
  ),
) as MoveData[];
const movesById = new Map<string, MoveData>(allMoves.map((m) => [m.id, m]));

function getMove(id: string): MoveData {
  const m = movesById.get(id);
  if (!m) throw new Error(`Missing move in public/data/moves.json: ${id}`);
  return m;
}

function makeSpecies(id: string, types: PokemonSpecies['types']): PokemonSpecies {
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

function makeTriggeredChanceRolls(move: MoveData): ChanceEffectRoll[] {
  return (move.chanceEffects ?? []).map((effect) => ({
    descriptionIt: effect.descriptionIt,
    status: effect.status,
    statChange: effect.statChange,
    ...(effect.statChanges ? { statChanges: effect.statChanges } : {}),
    roll: {
      dice: Array.from({ length: effect.dice }, () => 6),
      successes: effect.dice,
      triggered: true,
    },
  }));
}

describe('normalizeChanceStatChanges', () => {
  it('merges singular statChange and plural statChanges in order without duplicates', () => {
    const normalized = normalizeChanceStatChanges({
      statChange: { target: 'self', stat: 'strength', delta: 1 },
      statChanges: [
        { target: 'self', stat: 'strength', delta: 1 },
        { target: 'self', stat: 'defense', delta: 1 },
        { target: 'foe', stat: 'defense', delta: -2 },
        { target: 'foe', stat: 'defense', delta: -2 },
      ],
    });
    expect(normalized).toEqual([
      { target: 'self', stat: 'strength', delta: 1 },
      { target: 'self', stat: 'defense', delta: 1 },
      { target: 'foe', stat: 'defense', delta: -2 },
    ]);
  });
});

describe('resolveTargetSecondaryEffects multi-stat chance moves & Substitute [p. 472, 488, 522, 529, 532]', () => {
  const targetSpecies = makeSpecies('target', ['Normal']);

  it.each(['forzantica', 'funestovento', 'ventargenteo'] as const)(
    'applies all 5 self-buffs for %s even when defender has an active Substitute',
    (moveId) => {
      const move = getMove(moveId);
      const attacker = makePokemon('atk', 'Attaccante');
      const target = makePokemon('def', 'Difensore', { substituteHp: 4 });

      const res = resolveTargetSecondaryEffects({
        move,
        attacker,
        target,
        targetSpecies,
        attackerModifiers: {},
        targetModifiers: {},
        chanceResults: makeTriggeredChanceRolls(move),
      });

      expect(res.attackerModifiers).toEqual({
        strength: 1,
        dexterity: 1,
        special: 1,
        defense: 1,
        spDefense: 1,
      });
      expect(res.targetModifiers).toEqual({});
      expect(res.blockedBySubstitute.chanceEffects).toBe(false);
    },
  );

  it('applies both defense and spDefense self-buffs for barrierassalto behind opponent Substitute', () => {
    const move = getMove('barrierassalto');
    const attacker = makePokemon('atk', 'Wyrdeer');
    const target = makePokemon('def', 'Difensore', { substituteHp: 4 });

    const res = resolveTargetSecondaryEffects({
      move,
      attacker,
      target,
      targetSpecies,
      attackerModifiers: {},
      targetModifiers: {},
      chanceResults: makeTriggeredChanceRolls(move),
    });

    expect(res.attackerModifiers).toEqual({
      defense: 1,
      spDefense: 1,
    });
    expect(res.blockedBySubstitute.chanceEffects).toBe(false);
  });

  it('applies self-buffs on tempesta-zefirea while blocking foe debuffs behind opponent Substitute', () => {
    const move = getMove('tempesta-zefirea');
    const attacker = makePokemon('atk', 'Enamorus');
    const targetWithSub = makePokemon('def-sub', 'Difensore Sub', {
      substituteHp: 4,
    });

    const subRes = resolveTargetSecondaryEffects({
      move,
      attacker,
      target: targetWithSub,
      targetSpecies,
      attackerModifiers: {},
      targetModifiers: {},
      chanceResults: makeTriggeredChanceRolls(move),
    });

    expect(subRes.attackerModifiers).toEqual({
      strength: 1,
      dexterity: 1,
      special: 1,
      defense: 1,
      spDefense: 1,
    });
    expect(subRes.targetModifiers).toEqual({});
    expect(subRes.blockedBySubstitute.chanceEffects).toBe(true);

    // Without Substitute, both self-buffs and foe debuffs apply
    const targetNoSub = makePokemon('def-plain', 'Difensore');
    const plainRes = resolveTargetSecondaryEffects({
      move,
      attacker,
      target: targetNoSub,
      targetSpecies,
      attackerModifiers: {},
      targetModifiers: {},
      chanceResults: makeTriggeredChanceRolls(move),
    });

    expect(plainRes.attackerModifiers).toEqual({
      strength: 1,
      dexterity: 1,
      special: 1,
      defense: 1,
      spDefense: 1,
    });
    expect(plainRes.targetModifiers).toEqual({
      defense: -2,
      spDefense: -2,
    });
    expect(plainRes.blockedBySubstitute.chanceEffects).toBe(false);
  });
});
