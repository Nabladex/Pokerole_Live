import { describe, expect, it } from 'vitest';
import itemsData from '../../../public/data/items.json';
import movesData from '../../../public/data/moves.json';
import pokedexData from '../../../public/data/pokedex.json';
import { createPokemonFromSpecies } from '../leveling';
import { clearSwitchResetVolatiles } from '../moveFormulas';
import { executeManualNewDayTick, runCampRest } from '../outOfCombat';
import {
  calculateDerivedStats,
  getEffectivePhysicalAttribute,
} from '../ranks';
import { normalizeTrainer } from '../trainer';
import {
  TERA_BLAST_MOVE_ID,
  activateDynamax,
  activateMegaEvolution,
  activateTerastallize,
  activateZMove,
  getAvailableTransformations,
  getEffectiveAvailableMoveIds,
  getMorphosynchroInfo,
  getTrainerFallbackWill,
  resolveTransformationCombatModifiers,
  rollMorphosynchroStatusCure,
} from '../transformations';
import type {
  BattlefieldState,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  RankId,
  StatusAilmentId,
  Trainer,
} from '../../types';

const allSpecies = pokedexData as unknown as PokemonSpecies[];
const allMoves = movesData as unknown as MoveData[];
const allItems = itemsData as unknown as ItemData[];

const speciesMap: Record<string, PokemonSpecies> = Object.fromEntries(
  allSpecies.map((s) => [s.id, s]),
);
const movesMap: Record<string, MoveData> = Object.fromEntries(
  allMoves.map((m) => [m.id, m]),
);
const itemsMap: Record<string, ItemData> = Object.fromEntries(
  allItems.map((i) => [i.id, i]),
);

function createBaseBattlefield(): BattlefieldState {
  return {
    terrain: 'none',
    attackerHazards: [],
    defenderHazards: [],
    attackerScreens: [],
    defenderScreens: [],
    dynamaxSpotActive: true,
  };
}

function fixedRng(dieValue: number): () => number {
  return () => (dieValue - 1) / 6 + 0.01;
}

describe('Corebook v3.0 transformation limits, Gigamax non-stacking, Willpower, Terascoppio & Morphosynchro rules', () => {
  describe('Requirement 1: Battle-wide 1-per-Trainer limits for Dynamax, Gigamax, and Z-Moves [p. 616, 626]', () => {
    const trainer = normalizeTrainer({
      name: 'Ash',
      rank: 'standard',
      insight: 3,
      currentWill: 6,
      inventory: {
        'polsino-dynamax': 1,
        'dynamax-ball': 1,
        'cerchio-z': 1,
      },
    });

    const pikachuBase = createPokemonFromSpecies(
      speciesMap.pikachu,
      'standard',
      movesMap,
    );
    const charizardBase = createPokemonFromSpecies(
      speciesMap.charizard,
      'standard',
      movesMap,
    );

    const zPikachu: PokemonInstance = {
      ...pikachuBase,
      heldItem: 'electrium-z',
      knownMoveIds: ['thunderbolt'],
      canGigamax: true,
    };
    const zCharizard: PokemonInstance = {
      ...charizardBase,
      heldItem: 'pirium-z',
      knownMoveIds: ['flamethrower'],
      canGigamax: false,
    };

    it('blocks Dynamax/Gigamax reuse in the same battle across Pokémon unless Master override is enabled', () => {
      const bf = createBaseBattlefield();

      // Before use: available
      const before = getAvailableTransformations(
        trainer,
        zCharizard,
        speciesMap.charizard,
        [movesMap.flamethrower],
        { itemsMap, battlefield: bf },
      );
      expect(before.dynamax.available).toBe(true);
      expect(before.dynamax.alreadyUsed).toBe(false);

      // Direct context flag blocks a second Pokémon in the same battle
      const blockedByFlag = getAvailableTransformations(
        trainer,
        zCharizard,
        speciesMap.charizard,
        [movesMap.flamethrower],
        { itemsMap, battlefield: bf, dynamaxUsedInBattle: true },
      );
      expect(blockedByFlag.dynamax.available).toBe(false);
      expect(blockedByFlag.dynamax.alreadyUsed).toBe(true);
      expect(blockedByFlag.dynamax.reasonIt).toContain('già utilizzato');

      // Battlefield flag also blocks
      const blockedByBattlefield = getAvailableTransformations(
        trainer,
        zPikachu,
        speciesMap.pikachu,
        [movesMap.thunderbolt],
        {
          itemsMap,
          battlefield: { ...bf, dynamaxUsedInBattle: true },
        },
      );
      expect(blockedByBattlefield.dynamax.available).toBe(false);
      expect(blockedByBattlefield.dynamax.alreadyUsed).toBe(true);

      // Multi-trainer battlefield map isolates usage per Trainer
      const multiTrainerBf = {
        ...bf,
        dynamaxUsedByTrainerId: { 'trainer-1': true, 'trainer-2': false },
      };
      const t1Blocked = getAvailableTransformations(
        trainer,
        zCharizard,
        speciesMap.charizard,
        [movesMap.flamethrower],
        { itemsMap, battlefield: multiTrainerBf, trainerId: 'trainer-1' },
      );
      const t2Allowed = getAvailableTransformations(
        trainer,
        zCharizard,
        speciesMap.charizard,
        [movesMap.flamethrower],
        { itemsMap, battlefield: multiTrainerBf, trainerId: 'trainer-2' },
      );
      expect(t1Blocked.dynamax.available).toBe(false);
      expect(t1Blocked.dynamax.alreadyUsed).toBe(true);
      expect(t2Allowed.dynamax.available).toBe(true);
      expect(t2Allowed.dynamax.alreadyUsed).toBe(false);

      // Master override allows reuse with a soft warning
      const overridden = getAvailableTransformations(
        trainer,
        zCharizard,
        speciesMap.charizard,
        [movesMap.flamethrower],
        {
          itemsMap,
          battlefield: bf,
          dynamaxUsedInBattle: true,
          allowFreeTransformations: true,
        },
      );
      expect(overridden.dynamax.available).toBe(true);
      expect(overridden.dynamax.alreadyUsed).toBe(true);
      expect(overridden.dynamax.warningIt).toContain('Override Master');

      // activateDynamax itself also enforces battle-wide limit and honors allowFree
      const blockedActivate = activateDynamax(
        zCharizard,
        speciesMap.charizard,
        'videogame',
        false,
        undefined,
        { dynamaxUsedInBattle: true },
      );
      expect(blockedActivate.ok).toBe(false);
      expect(blockedActivate.hpBonus).toBe(0);
      expect(blockedActivate.warningIt).toContain('p. 616');

      const overrideActivate = activateDynamax(
        zCharizard,
        speciesMap.charizard,
        'videogame',
        true,
        undefined,
        { dynamaxUsedInBattle: true, allowFree: true },
      );
      expect(overrideActivate.ok).toBe(true);
      expect(overrideActivate.hpBonus).toBe(12);
      expect(overrideActivate.warningIt).toContain('Override Master');
    });

    it('blocks Z-Move reuse across Pokémon in the same battle unless Master override is enabled', () => {
      const bf = createBaseBattlefield();

      // Even when a second Pokémon has a fresh transform (zMoveUsed: false), battle-wide flag blocks it
      const blockedByFlag = getAvailableTransformations(
        trainer,
        zCharizard,
        speciesMap.charizard,
        [movesMap.flamethrower],
        {
          itemsMap,
          battlefield: bf,
          currentTransform: { kind: 'none', zMoveUsed: false },
          zMoveUsedInBattle: true,
        },
      );
      expect(blockedByFlag.zMove.available).toBe(false);
      expect(blockedByFlag.zMove.alreadyUsed).toBe(true);
      expect(blockedByFlag.zMove.reasonIt).toContain('1 Cristallo Z per lotta');

      // Multi-trainer battlefield map isolates Z-Move per Trainer
      const multiTrainerBf = {
        ...bf,
        zMoveUsedByTrainerId: { 'trainer-1': true, 'trainer-2': false },
      };
      const t1Blocked = getAvailableTransformations(
        trainer,
        zCharizard,
        speciesMap.charizard,
        [movesMap.flamethrower],
        { itemsMap, battlefield: multiTrainerBf, trainerId: 'trainer-1' },
      );
      const t2Allowed = getAvailableTransformations(
        trainer,
        zCharizard,
        speciesMap.charizard,
        [movesMap.flamethrower],
        { itemsMap, battlefield: multiTrainerBf, trainerId: 'trainer-2' },
      );
      expect(t1Blocked.zMove.available).toBe(false);
      expect(t2Allowed.zMove.available).toBe(true);

      // Master override allows reuse with a soft warning
      const overridden = getAvailableTransformations(
        trainer,
        zCharizard,
        speciesMap.charizard,
        [movesMap.flamethrower],
        {
          itemsMap,
          battlefield: bf,
          zMoveUsedInBattle: true,
          allowFreeTransformations: true,
        },
      );
      expect(overridden.zMove.available).toBe(true);
      expect(overridden.zMove.alreadyUsed).toBe(true);
      expect(overridden.zMove.warningIt).toContain('Override Master');

      // activateZMove enforces battle-wide zMoveUsedInBattle and battlefield map
      const blockedActivate = activateZMove(
        { kind: 'none', zMoveUsed: false },
        {
          trainer,
          pokemon: zCharizard,
          zMoveUsedInBattle: true,
        },
      );
      expect(blockedActivate.ok).toBe(false);
      expect(blockedActivate.warningIt).toContain('p. 626');

      const blockedByMap = activateZMove(
        { kind: 'none', zMoveUsed: false },
        {
          trainer,
          pokemon: zCharizard,
          battlefield: multiTrainerBf,
          trainerId: 'trainer-1',
        },
      );
      expect(blockedByMap.ok).toBe(false);

      const overrideActivate = activateZMove(
        { kind: 'none', zMoveUsed: false },
        {
          trainer,
          pokemon: zCharizard,
          zMoveUsedInBattle: true,
          allowFree: true,
        },
      );
      expect(overrideActivate.ok).toBe(true);
      expect(overrideActivate.warningIt).toContain('Override Master');
    });
  });

  describe('Requirement 2: Gigamax +2 stat bonuses follow non-stacking effect rules [p. 78-79, 616]', () => {
    const baseCharizard = createPokemonFromSpecies(
      speciesMap.charizard,
      'standard',
      movesMap,
    );
    const mon: PokemonInstance = {
      ...baseCharizard,
      attributes: {
        strength: 4,
        dexterity: 4,
        vitality: 4,
        special: 4,
        insight: 4,
      },
      heldItem: undefined,
    };
    const gmaxTransform = activateDynamax(
      mon,
      speciesMap.charizard,
      'videogame',
      true,
    ).transform;

    it('takes Math.max instead of stacking Gigamax +2 with move buffs on Strength, Special, Dexterity, Defense, and Sp.Def', () => {
      // Move +2 (e.g. Swords Dance) + Gigamax +2 -> +2 (not +4)
      expect(
        getEffectivePhysicalAttribute(
          mon,
          'strength',
          { strength: 2 },
          { activeTransform: gmaxTransform },
        ),
      ).toBe(6);

      // Move +3 + Gigamax +2 -> +3 (higher modifier wins)
      expect(
        getEffectivePhysicalAttribute(
          mon,
          'strength',
          { strength: 3 },
          { activeTransform: gmaxTransform },
        ),
      ).toBe(7);

      // Move +1 + Gigamax +2 -> +2 (Gigamax wins)
      expect(
        getEffectivePhysicalAttribute(
          mon,
          'special',
          { special: 1 },
          { activeTransform: gmaxTransform },
        ),
      ).toBe(6);

      // Dexterity: Move +2 + Tailwind (+2) + Gigamax +2 -> +2 (not +4 or +6)
      expect(
        getEffectivePhysicalAttribute(
          mon,
          'dexterity',
          { dexterity: 2 },
          { tailwindActive: true, activeTransform: gmaxTransform },
        ),
      ).toBe(6);

      // Defense & Sp.Def: Move +2 + Gigamax +2 -> +2 (not +4)
      const derived = calculateDerivedStats(
        mon,
        speciesMap.charizard,
        'videogame',
        { defense: 2, spDefense: 1 },
        { activeTransform: gmaxTransform },
      );
      expect(derived.effectiveDefense).toBe(derived.baseDefense + 2);
      expect(derived.effectiveSpDefense).toBe(derived.baseSpDefense + 2);

      // Move +3 Defense + Gigamax +2 -> +3
      const derivedHigher = calculateDerivedStats(
        mon,
        speciesMap.charizard,
        'videogame',
        { defense: 3, spDefense: 3 },
        { activeTransform: gmaxTransform },
      );
      expect(derivedHigher.effectiveDefense).toBe(
        derivedHigher.baseDefense + 3,
      );
      expect(derivedHigher.effectiveSpDefense).toBe(
        derivedHigher.baseSpDefense + 3,
      );
    });

    it('takes Math.max instead of stacking Gigamax +2 with held item bonuses (e.g. Eviolite / stat items)', () => {
      const charmander = createPokemonFromSpecies(
        speciesMap.charmander,
        'standard',
        movesMap,
      );
      const evioliteMon: PokemonInstance = {
        ...charmander,
        attributes: {
          strength: 3,
          dexterity: 3,
          vitality: 3,
          special: 3,
          insight: 3,
        },
        heldItem: 'evolcondensa', // Eviolite: +1 Defense & +1 Sp.Def
      };
      const gmax = activateDynamax(
        evioliteMon,
        speciesMap.charmander,
        'videogame',
        true,
      ).transform;

      const derived = calculateDerivedStats(
        evioliteMon,
        speciesMap.charmander,
        'videogame',
        undefined,
        { activeTransform: gmax },
      );
      // Max(+1 Eviolite, +2 Gigamax) = +2, NOT +3
      expect(derived.effectiveDefense).toBe(derived.baseDefense + 2);
      expect(derived.effectiveSpDefense).toBe(derived.baseSpDefense + 2);
    });

    it('still combines negative move debuffs with Gigamax +2 cleanly', () => {
      // +2 Gigamax and -1 move debuff -> net +1
      expect(
        getEffectivePhysicalAttribute(
          mon,
          'strength',
          { strength: -1 },
          { activeTransform: gmaxTransform },
        ),
      ).toBe(5);
    });
  });

  describe('Requirement 3: Trainer fallback Willpower uses insight + 3 + flatStatBonus [p. 28, 31, 42]', () => {
    function makeTrainerWithoutCurrentWill(
      rank: RankId,
      insight: number,
    ): Trainer {
      const base = normalizeTrainer({ name: 'Red', rank, insight });
      const copy: Trainer = { ...base };
      delete copy.currentWill;
      return copy;
    }

    it('returns insight + 3 for Starter through Ace and insight + 6 for Master and Champion', () => {
      const standardRanks: RankId[] = [
        'starter',
        'rookie',
        'standard',
        'advanced',
        'expert',
        'ace',
      ];
      for (const rank of standardRanks) {
        const t = makeTrainerWithoutCurrentWill(rank, 2);
        expect(getTrainerFallbackWill(t)).toBe(5);
      }

      const masterTrainer = makeTrainerWithoutCurrentWill('master', 2);
      const championTrainer = makeTrainerWithoutCurrentWill('champion', 2);
      expect(getTrainerFallbackWill(masterTrainer)).toBe(8);
      expect(getTrainerFallbackWill(championTrainer)).toBe(8);
    });

    it('uses the fixed fallback Willpower in activateMegaEvolution, activateTerastallize, and activateZMove', () => {
      // Expert trainer with insight 1 -> fallback Will = 4 (not 3)
      const expertTrainer = makeTrainerWithoutCurrentWill('expert', 1);
      const megaExpert = activateMegaEvolution(expertTrainer);
      expect(megaExpert.ok).toBe(true);
      expect(megaExpert.updatedTrainer.currentWill).toBe(3); // 4 - 1

      const teraExpert = activateTerastallize('Fire', undefined, {
        trainer: expertTrainer,
      });
      expect(teraExpert.ok).toBe(true);
      expect(teraExpert.updatedTrainer?.currentWill).toBe(3); // 4 - 1

      // Master trainer with insight 1 -> fallback Will = 7 (1 + 3 + 3)
      const masterTrainer = makeTrainerWithoutCurrentWill('master', 1);
      const megaMaster = activateMegaEvolution(masterTrainer);
      expect(megaMaster.ok).toBe(true);
      expect(megaMaster.updatedTrainer.currentWill).toBe(6); // 7 - 1

      const teraMaster = activateTerastallize('Water', undefined, {
        trainer: masterTrainer,
      });
      expect(teraMaster.ok).toBe(true);
      expect(teraMaster.updatedTrainer?.currentWill).toBe(6); // 7 - 1

      // Z-Move daily repeat costs 3 Will Points:
      // Starter trainer with insight 1 -> fallback Will = 4 -> 4 - 3 = 1 (old insight + 2 would leave 0)
      const starterInsightOne = makeTrainerWithoutCurrentWill('starter', 1);
      const zRepeatStarter = activateZMove(undefined, {
        trainer: starterInsightOne,
        zMoveUsedToday: true,
      });
      expect(zRepeatStarter.ok).toBe(true);
      expect(zRepeatStarter.trainerWillSpent).toBe(3);
      expect(zRepeatStarter.updatedTrainer?.currentWill).toBe(1);

      // Champion trainer with insight 2 -> fallback Will = 8 -> 8 - 3 = 5
      const championTrainer = makeTrainerWithoutCurrentWill('champion', 2);
      const zRepeatChamp = activateZMove(undefined, {
        trainer: championTrainer,
        zMoveUsedToday: true,
      });
      expect(zRepeatChamp.ok).toBe(true);
      expect(zRepeatChamp.updatedTrainer?.currentWill).toBe(5);
    });
  });

  describe('Requirement 4: Temporary Terascoppio access while Terastallized [p. 624]', () => {
    const pikachu = createPokemonFromSpecies(
      speciesMap.pikachu,
      'standard',
      movesMap,
    );
    const mon: PokemonInstance = {
      ...pikachu,
      currentWill: 4,
      knownMoveIds: ['thunderbolt', 'quick-attack'],
    };

    it('grants temporary terascoppio access while Terastallized without mutating knownMoveIds, and removes it when Tera ends', () => {
      const originalKnown = [...mon.knownMoveIds];

      // Before Terastallization: no terascoppio
      expect(getEffectiveAvailableMoveIds(mon, { kind: 'none' })).toEqual(
        originalKnown,
      );
      expect(
        resolveTransformationCombatModifiers({
          attacker: mon,
          attackerTransform: { kind: 'none' },
        }).temporaryMoveIds,
      ).toEqual([]);

      // Activate Terastallize
      const teraRes = activateTerastallize('Water', undefined, {
        pokemon: mon,
      });
      expect(teraRes.ok).toBe(true);
      expect(teraRes.temporaryMoveIds).toEqual([TERA_BLAST_MOVE_ID]);
      expect(teraRes.updatedPokemon?.knownMoveIds).toEqual(originalKnown);
      expect(mon.knownMoveIds).toEqual(originalKnown);

      // Effective available moves include terascoppio while Terastallized
      const effectiveWhileTera = getEffectiveAvailableMoveIds(
        mon,
        teraRes.transform,
      );
      expect(effectiveWhileTera).toContain(TERA_BLAST_MOVE_ID);
      expect(mon.knownMoveIds).toEqual(originalKnown);

      // Combat modifiers expose temporaryMoveIds: ['terascoppio']
      const combatMods = resolveTransformationCombatModifiers({
        attacker: mon,
        attackerSpecies: speciesMap.pikachu,
        attackerTransform: teraRes.transform,
      });
      expect(combatMods.temporaryMoveIds).toEqual([TERA_BLAST_MOVE_ID]);

      // Does not duplicate if Pokémon already knows terascoppio
      const alreadyKnows = {
        ...mon,
        knownMoveIds: ['thunderbolt', TERA_BLAST_MOVE_ID],
      };
      const deduped = getEffectiveAvailableMoveIds(
        alreadyKnows,
        teraRes.transform,
      );
      expect(deduped.filter((id) => id === TERA_BLAST_MOVE_ID)).toHaveLength(1);

      // When Terastallization ends, terascoppio disappears automatically
      expect(getEffectiveAvailableMoveIds(mon, { kind: 'none' })).toEqual(
        originalKnown,
      );
      expect(getEffectiveAvailableMoveIds(mon, undefined)).toEqual(
        originalKnown,
      );
    });
  });

  describe('Requirement 5: Morphosynchro disobedience & permanent-status cure filtering [p. 614-615]', () => {
    const pikachu = createPokemonFromSpecies(
      speciesMap.pikachu,
      'expert',
      movesMap,
    );
    const highRankBondedMon: PokemonInstance = {
      ...pikachu,
      rank: 'expert',
      happiness: 5,
      loyalty: 5,
    };

    it('blocks Morphosynchro for disobedient Pokémon (pokemon.rank > trainer.rank) unless Master override is enabled', () => {
      // Disobedient: Expert Pokémon with Rookie Trainer -> blocked
      const blocked = getMorphosynchroInfo(highRankBondedMon, {
        trainerRank: 'rookie',
      });
      expect(blocked.level).toBe(0);
      expect(blocked.unlockedLevels).toEqual([]);
      expect(blocked.isDisobedient).toBe(true);
      expect(blocked.blockedByDisobedience).toBe(true);
      expect(blocked.reasonIt).toContain('disobbedient');

      // Master override allows it with a soft warning
      const overridden = getMorphosynchroInfo(highRankBondedMon, {
        trainerRank: 'rookie',
        allowMasterOverride: true,
      });
      expect(overridden.level).toBe(4);
      expect(overridden.unlockedLevels).toHaveLength(4);
      expect(overridden.isDisobedient).toBe(true);
      expect(overridden.blockedByDisobedience).toBe(false);
      expect(overridden.warningIt).toContain('Override Master');

      // Obedient: Expert Pokémon with Expert or Master Trainer -> unlocked normally
      const obedient = getMorphosynchroInfo(highRankBondedMon, {
        trainerRank: 'expert',
      });
      expect(obedient.level).toBe(4);
      expect(obedient.blockedByDisobedience).toBeUndefined();
      expect(obedient.warningIt).toBeUndefined();

      // getAvailableTransformations wires trainer.rank and allowFreeTransformations
      const rookieTrainer = normalizeTrainer({
        name: 'Novizio',
        rank: 'rookie',
      });
      const availBlocked = getAvailableTransformations(
        rookieTrainer,
        highRankBondedMon,
        speciesMap.pikachu,
        [],
      );
      expect(availBlocked.morphosynchro.unlocked).toBe(false);
      expect(availBlocked.morphosynchro.level).toBe(0);
      expect(availBlocked.morphosynchro.reasonIt).toContain('disobbedient');

      const availOverridden = getAvailableTransformations(
        rookieTrainer,
        highRankBondedMon,
        speciesMap.pikachu,
        [],
        { allowFreeTransformations: true },
      );
      expect(availOverridden.morphosynchro.unlocked).toBe(true);
      expect(availOverridden.morphosynchro.level).toBe(4);
      expect(availOverridden.morphosynchro.warningIt).toContain(
        'Override Master',
      );
    });

    it('rollMorphosynchroStatusCure ignores volatile-only conditions and preserves volatile conditions when curing permanent Status Problems', () => {
      // Volatile-only conditions (confusion, infatuation, disabled, flinched flag): does not cure or clear
      const volatileOnlyMon: PokemonInstance = {
        ...highRankBondedMon,
        statuses: [
          { id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 },
          { id: 'infatuation', roundsElapsed: 0, treatmentSuccesses: 0 },
          { id: 'disabled', roundsElapsed: 0, treatmentSuccesses: 0 },
        ],
        flinched: true,
        isInfatuated: true,
      };
      const volatileRes = rollMorphosynchroStatusCure(
        volatileOnlyMon,
        fixedRng(6),
      );
      expect(volatileRes.cured).toBe(false);
      expect(volatileRes.roll.dice).toEqual([]);
      expect(volatileRes.updatedPokemon.statuses).toEqual(
        volatileOnlyMon.statuses,
      );
      expect(volatileRes.updatedPokemon.flinched).toBe(true);
      expect(volatileRes.updatedPokemon.isInfatuated).toBe(true);

      // Mixed permanent + volatile: cures every permanent Status Problem while preserving volatile conditions
      const allPermanentIds: StatusAilmentId[] = [
        'burn1',
        'burn2',
        'burn3',
        'frozen',
        'paralysis',
        'poison',
        'badlyPoisoned',
        'sleep',
      ];
      for (const permanentId of allPermanentIds) {
        const mixedMon: PokemonInstance = {
          ...highRankBondedMon,
          statuses: [
            { id: permanentId, roundsElapsed: 0, treatmentSuccesses: 0 },
            { id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 },
            { id: 'infatuation', roundsElapsed: 0, treatmentSuccesses: 0 },
            { id: 'disabled', roundsElapsed: 0, treatmentSuccesses: 0 },
          ],
          flinched: true,
        };
        const res = rollMorphosynchroStatusCure(mixedMon, fixedRng(6));
        expect(res.cured).toBe(true);
        expect(res.updatedPokemon.statuses.map((s) => s.id)).toEqual([
          'confusion',
          'infatuation',
          'disabled',
        ]);
        expect(res.updatedPokemon.flinched).toBe(true);
      }
    });
  });

  describe('Terastallization battle-wide limits, faint guard, and Master Override parity', () => {
    const pikachuSpecies = speciesMap.pikachu;
    const pikachu = createPokemonFromSpecies(
      pikachuSpecies,
      'starter',
      {},
    );
    const trainer = normalizeTrainer({
      name: 'Ash',
      rank: 'starter',
      currentWill: 5,
    });

    it('rejects fainted Pokémon and enforces teraUsedInBattle / teraUsedByTrainerId unless allowFree is true', () => {
      const fainted = { ...pikachu, currentHp: 0, currentWill: 3 };
      const faintedRes = activateTerastallize('Fire', undefined, {
        pokemon: fainted,
        trainer,
      });
      expect(faintedRes.ok).toBe(false);
      expect(faintedRes.willSpent).toBe(0);
      expect(faintedRes.messageIt).toContain('svenuto');

      const bfWithTrainerA = {
        terrain: 'none' as const,
        attackerHazards: [],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
        teraUsedInBattle: true,
        teraUsedByTrainerId: { 'trainer-a': true },
      };

      const blockedRes = activateTerastallize('Fire', undefined, {
        pokemon: { ...pikachu, currentHp: 6, currentWill: 3 },
        trainer,
        battlefield: bfWithTrainerA,
        trainerId: 'trainer-a',
      });
      expect(blockedRes.ok).toBe(false);
      expect(blockedRes.willSpent).toBe(0);
      expect(blockedRes.warningIt).toContain('Teracristallizzazione già utilizzata');

      // Different trainer is not blocked by trainer-a's map entry
      const otherTrainerRes = activateTerastallize('Fire', undefined, {
        pokemon: { ...pikachu, currentHp: 6, currentWill: 3 },
        trainer,
        battlefield: bfWithTrainerA,
        trainerId: 'trainer-b',
      });
      expect(otherTrainerRes.ok).toBe(true);
      expect(otherTrainerRes.willSpent).toBe(1);
      expect(otherTrainerRes.updatedPokemon?.currentWill).toBe(2);

      // Master override bypasses battle-wide limit with soft warning and 0 Will spent
      const overrideRes = activateTerastallize('Fire', undefined, {
        pokemon: { ...pikachu, currentHp: 6, currentWill: 0 },
        trainer,
        battlefield: bfWithTrainerA,
        trainerId: 'trainer-a',
        allowFree: true,
      });
      expect(overrideRes.ok).toBe(true);
      expect(overrideRes.willSpent).toBe(0);
      expect(overrideRes.warningIt).toContain('Override Master');
    });

    it('getAvailableTransformations blocks teraAlreadyUsed only when !allowFree', () => {
      const teraTrainer = normalizeTrainer({
        ...trainer,
        inventory: { terasfera: 1 },
      });
      const bf = {
        terrain: 'none' as const,
        attackerHazards: [],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
        teraUsedInBattle: true,
        teraUsedByTrainerId: { 'trainer-a': true },
      };

      const blocked = getAvailableTransformations(
        teraTrainer,
        pikachu,
        speciesMap.pikachu,
        [],
        { battlefield: bf, trainerId: 'trainer-a' },
      );
      expect(blocked.terastallize.available).toBe(false);

      const allowedOverride = getAvailableTransformations(
        teraTrainer,
        pikachu,
        speciesMap.pikachu,
        [],
        {
          battlefield: bf,
          trainerId: 'trainer-a',
          allowFreeTransformations: true,
        },
      );
      expect(allowedOverride.terastallize.available).toBe(true);
      expect(allowedOverride.terastallize.warningIt).toContain('Override Master');
    });

    it('clears zMoveUsedToday via delete on full-day rest and executeManualNewDayTick, and deletes dynamaxExtraHp in clearSwitchResetVolatiles', () => {
      const usedTrainer: Trainer = {
        ...trainer,
        zMoveUsedToday: true,
      };

      const shortRest = runCampRest(
        usedTrainer,
        [pikachu],
        speciesMap,
        'videogame',
        false,
        { hours: 8 },
      );
      expect(shortRest.updatedTrainer.zMoveUsedToday).toBe(true);

      const fullDayRest = runCampRest(
        usedTrainer,
        [pikachu],
        speciesMap,
        'videogame',
        false,
        { hours: 24 },
      );
      expect('zMoveUsedToday' in fullDayRest.updatedTrainer).toBe(false);

      const newDay = executeManualNewDayTick({
        trainer: usedTrainer,
        team: [pikachu],
        speciesMap,
        options: {
          days: 1,
          applyLongRest: false,
          rechargeKeyStone: false,
          healLethalDamage: false,
          consumeRations: false,
          advanceDaycare: false,
          advanceEggs: false,
          triggerHoneyGather: false,
          triggerRegenerator: false,
          triggerPickup: false,
        },
      });
      expect('zMoveUsedToday' in newDay.trainer).toBe(false);

      const maxMon: PokemonInstance = {
        ...pikachu,
        dynamaxExtraHp: 12,
      };
      const cleaned = clearSwitchResetVolatiles(maxMon);
      expect('dynamaxExtraHp' in cleaned).toBe(false);
    });
  });
});
