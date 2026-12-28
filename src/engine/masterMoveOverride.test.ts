import { describe, expect, it } from 'vitest';
import {
  applyTmItemToPokemon,
  learnMoveOvercomeLimits,
  normalizeTrainer,
  teachMoveViaTutor,
} from './index';
import type { ItemData, PokemonInstance, PokemonSpecies } from '../types';

function makeSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'charmander',
    dexNumber: 4,
    name: 'Charmander',
    types: ['Fire'],
    evolutiveStage: 'First',
    baseHp: 3,
    attributes: {
      strength: { min: 2, max: 4 },
      dexterity: { min: 2, max: 4 },
      vitality: { min: 1, max: 3 },
      special: { min: 2, max: 4 },
      insight: { min: 1, max: 3 },
    },
    abilities: ['blaze'],
    hiddenAbility: 'solar-power',
    learnset: [
      { moveId: 'graffio', rank: 'starter' },
      { moveId: 'braciere', rank: 'starter' },
      { moveId: 'muro-di-fumo', rank: 'starter' },
      { moveId: 'dragospiro', rank: 'starter' },
      { moveId: 'rogodenti', rank: 'starter' },
      { moveId: 'lanciafiamme', rank: 'rookie' },
    ],
    heightM: 0.6,
    weightKg: 8.5,
    evolutionInfoIt: 'Evolve in Charmeleon',
    ...overrides,
  } as unknown as PokemonSpecies;
}

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'charmander',
    nickname: 'Pyro',
    rank: 'starter',
    abilityId: 'blaze',
    nature: 'Audace',
    attributes: {
      strength: 2,
      dexterity: 2,
      vitality: 2,
      special: 2,
      insight: 1, // maxKnownMoves = 1 + 3 = 4
    },
    socialAttributes: {
      tough: 2,
      cool: 2,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: {
      brawl: 1,
      evasion: 1,
    },
    currentHp: 4,
    currentWill: 3,
    happiness: 2,
    loyalty: 2,
    trainingPoints: 1,
    statuses: [],
    knownMoveIds: ['graffio', 'braciere', 'muro-di-fumo', 'dragospiro'],
    ...overrides,
  } as unknown as PokemonInstance;
}

describe('Master override across move and TM engine helpers', () => {
  describe('teachMoveViaTutor', () => {
    it('rejects move-cap and PA violations by default', () => {
      const atCap = makePokemon({ trainingPoints: 5 });
      const capRes = teachMoveViaTutor(atCap, 'fulmine', 3);
      expect(capRes.ok).toBe(false);
      expect(capRes.errorIt).toContain('Limite mosse raggiunto');

      const lowTp = makePokemon({
        knownMoveIds: ['graffio', 'braciere'],
        trainingPoints: 1,
      });
      const tpRes = teachMoveViaTutor(lowTp, 'fulmine', 3);
      expect(tpRes.ok).toBe(false);
      expect(tpRes.errorIt).toContain('PA insufficienti');
    });

    it('bypasses cap and PA limits with masterOverride (both 3-arg and 4-arg forms), clamps PA at 0, and emits warningsIt', () => {
      const pokemon = makePokemon({
        trainingPoints: 1,
        knownMoveIds: ['graffio', 'braciere', 'muro-di-fumo', 'dragospiro'],
      });

      const res4Arg = teachMoveViaTutor(pokemon, 'fulmine', 3, {
        masterOverride: true,
      });
      expect(res4Arg.ok).toBe(true);
      expect(res4Arg.updatedPokemon.knownMoveIds).toContain('fulmine');
      expect(res4Arg.updatedPokemon.knownMoveIds).toHaveLength(5);
      expect(res4Arg.updatedPokemon.trainingPoints).toBe(0);
      expect(res4Arg.warningsIt).toHaveLength(2);
      expect(res4Arg.warningsIt?.some((w) => w.includes('limite di 4 mosse'))).toBe(
        true,
      );
      expect(res4Arg.warningsIt?.some((w) => w.includes('PA insufficienti'))).toBe(
        true,
      );

      const res3Arg = teachMoveViaTutor(
        makePokemon({ trainingPoints: 0 }),
        'tuono',
        { tpCost: 3, masterOverride: true },
      );
      expect(res3Arg.ok).toBe(true);
      expect(res3Arg.updatedPokemon.trainingPoints).toBe(0);
      expect(res3Arg.updatedPokemon.knownMoveIds).toContain('tuono');
      expect(res3Arg.warningsIt).toHaveLength(2);
    });

    it('still blocks already-known moves even with masterOverride', () => {
      const pokemon = makePokemon({ trainingPoints: 0 });
      const res = teachMoveViaTutor(pokemon, 'graffio', 3, {
        masterOverride: true,
      });
      expect(res.ok).toBe(false);
      expect(res.errorIt).toContain('conosce già');
    });
  });

  describe('learnMoveOvercomeLimits', () => {
    const species = makeSpecies();

    it('rejects low bond, low PA, and move cap by default', () => {
      const lowBond = makePokemon({
        knownMoveIds: ['graffio'],
        happiness: 2,
        loyalty: 2,
        trainingPoints: 10,
      });
      const bondRes = learnMoveOvercomeLimits(
        lowBond,
        species,
        'lanciafiamme',
        'rookie',
      );
      expect(bondRes.ok).toBe(false);
      if (!bondRes.ok) {
        expect(bondRes.reasonIt).toContain('Felicità + Lealtà');
      }

      const lowTp = makePokemon({
        knownMoveIds: ['graffio'],
        happiness: 4,
        loyalty: 4,
        trainingPoints: 1,
      });
      const tpRes = learnMoveOvercomeLimits(
        lowTp,
        species,
        'lanciafiamme',
        'rookie',
      );
      expect(tpRes.ok).toBe(false);
      if (!tpRes.ok) {
        expect(tpRes.reasonIt).toContain('PA per Superare i Limiti');
      }

      const atCap = makePokemon({
        knownMoveIds: ['graffio', 'braciere', 'muro-di-fumo', 'dragospiro'],
        happiness: 4,
        loyalty: 4,
        trainingPoints: 10,
      });
      const capRes = learnMoveOvercomeLimits(
        atCap,
        species,
        'lanciafiamme',
        'rookie',
      );
      expect(capRes.ok).toBe(false);
      if (!capRes.ok) {
        expect(capRes.reasonIt).toContain('Limite di 4 mosse raggiunto');
      }
    });

    it('bypasses bond, PA, and move cap with masterOverride: true, clamps PA at 0, and emits warningsIt', () => {
      const pokemon = makePokemon({
        knownMoveIds: ['graffio', 'braciere', 'muro-di-fumo', 'dragospiro'],
        happiness: 2,
        loyalty: 2,
        trainingPoints: 2,
      });

      const res = learnMoveOvercomeLimits(
        pokemon,
        species,
        'lanciafiamme',
        'rookie',
        { spendTp: true, masterOverride: true },
      );

      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.tpSpent).toBe(2);
        expect(res.updatedPokemon.trainingPoints).toBe(0);
        expect(res.updatedPokemon.knownMoveIds).toContain('lanciafiamme');
        expect(res.updatedPokemon.knownMoveIds).toHaveLength(5);
        expect(res.updatedPokemon.overcomeLimitMoveId).toBe('lanciafiamme');
        expect(res.warningsIt).toHaveLength(3);
        expect(
          res.warningsIt?.some((w) => w.includes('legame insufficiente')),
        ).toBe(true);
        expect(
          res.warningsIt?.some((w) => w.includes('PA insufficienti')),
        ).toBe(true);
        expect(
          res.warningsIt?.some((w) => w.includes('limite di 4 mosse')),
        ).toBe(true);
      }
    });

    it('still blocks already-known moves and moves already unlocked at current rank even with masterOverride: true', () => {
      const pokemon = makePokemon({
        knownMoveIds: ['graffio'],
        happiness: 1,
        loyalty: 1,
        trainingPoints: 0,
      });

      const knownRes = learnMoveOvercomeLimits(
        pokemon,
        species,
        'graffio',
        'rookie',
        { masterOverride: true },
      );
      expect(knownRes.ok).toBe(false);
      if (!knownRes.ok) {
        expect(knownRes.reasonIt).toContain('conosce già');
      }

      const unlockedRes = learnMoveOvercomeLimits(
        pokemon,
        species,
        'braciere',
        'starter',
        { masterOverride: true },
      );
      expect(unlockedRes.ok).toBe(false);
      if (!unlockedRes.ok) {
        expect(unlockedRes.reasonIt).toContain('già accessibile');
      }
    });
  });

  describe('applyTmItemToPokemon', () => {
    const tmItem: ItemData = {
      id: 'mt-fulmine',
      nameIt: 'MT Fulmine',
      category: 'tm',
      price: 3000,
      effectIt: 'Insegna Fulmine.',
      teachMoveId: 'fulmine',
      isSingleUse: false,
    };

    it('rejects move-cap and PA violations by default, and succeeds with warningsIt when masterOverride is true', () => {
      const trainer = normalizeTrainer({
        inventory: { 'mt-fulmine': 1 },
      });
      const pokemon = makePokemon({
        trainingPoints: 1,
        knownMoveIds: ['graffio', 'braciere', 'muro-di-fumo', 'dragospiro'],
      });

      const blocked = applyTmItemToPokemon(trainer, pokemon, tmItem);
      expect(blocked.ok).toBe(false);

      const overridden = applyTmItemToPokemon(trainer, pokemon, tmItem, {
        masterOverride: true,
      });
      expect(overridden.ok).toBe(true);
      expect(overridden.updatedPokemon.knownMoveIds).toContain('fulmine');
      expect(overridden.warningsIt?.length).toBeGreaterThanOrEqual(2);
    });
  });
});
