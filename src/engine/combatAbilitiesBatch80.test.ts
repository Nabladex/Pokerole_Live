import { describe, expect, it } from 'vitest';
import {
  advanceIceFaceEndOfRound,
  checkStatusImmunityByAbility,
} from './abilities';
import {
  calculateAccuracyPool,
  calculateDamagePool,
  resolveDamageRollWithDice,
  resolveMultiHitAttack,
} from './combat';
import { isHeldItemActive } from './heldItems';
import { inflictStatus, rollStatusRecovery } from './statuses';
import { cleanPokemonAfterBattle } from '../services/roomHelpers/combatAbilities';
import type {
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../types';

const EMPTY_TYPE_CHART = {} as TypeChart;

function makeSpecies(
  id: string,
  types: PokemonSpecies['types'] = ['Normal'],
): PokemonSpecies {
  return {
    id,
    dexNumber: 1,
    name: id,
    types,
    baseHp: 4,
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 1,
    weightKg: 20,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: [],
    descriptionIt: '',
    learnset: [],
  };
}

function makeMon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: overrides.instanceId ?? 'mon-1',
    speciesId: overrides.speciesId ?? 'testmon',
    nickname: overrides.nickname ?? 'TestMon',
    rank: overrides.rank ?? 'starter',
    nature: overrides.nature ?? 'Ardita',
    abilityId: overrides.abilityId ?? '',
    currentHp: overrides.currentHp ?? 6,
    currentWill: overrides.currentWill ?? 4,
    lethalDamage: overrides.lethalDamage ?? 0,
    statuses: overrides.statuses ?? [],
    attributes: overrides.attributes ?? {
      strength: 3,
      dexterity: 3,
      vitality: 3,
      special: 3,
      insight: 3,
    },
    socialAttributes: overrides.socialAttributes ?? {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: overrides.skills ?? {
      brawl: 2,
      channel: 2,
      clash: 2,
      evasion: 2,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
      etiquette: 1,
      intimidate: 1,
      perform: 1,
    },
    knownMoveIds: overrides.knownMoveIds ?? [],
    happiness: 2,
    loyalty: 2,
    trainingPoints: 0,
    ...overrides,
  };
}

function makeMove(overrides: Partial<MoveData> = {}): MoveData {
  return {
    id: overrides.id ?? 'test-move',
    name: overrides.name ?? 'Test Move',
    nameIt: overrides.nameIt ?? 'Mossa Test',
    type: overrides.type ?? 'Normal',
    category: overrides.category ?? 'Physical',
    power: overrides.power ?? 2,
    accuracyAttributes: overrides.accuracyAttributes ?? ['dexterity'],
    accuracySkills: overrides.accuracySkills ?? ['brawl'],
    target: overrides.target ?? 'single',
    effectIt: overrides.effectIt ?? 'Bersaglio Singolo.',
    ...overrides,
  };
}

describe('Batch 80 — Seven Combat Abilities Corebook v3.0 ITA fixes', () => {
  describe('1. Sguardofermo (Keen Eye) [p. 586]', () => {
    it('zeroes accuracy debuff, Bright Powder, Tangled Feet, Hustle, and move Low Accuracy while preserving pain, confusion, curse, and environmental penalties', () => {
      const keenEyeAttacker = makeMon({
        abilityId: 'sguardofermo',
        currentHp: 1, // causes pain penalty
        isCursed: true,
        statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }],
      });
      const normalAttacker = makeMon({
        abilityId: '',
        currentHp: 1,
        isCursed: true,
        statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }],
      });
      const defender = makeMon({
        instanceId: 'def-1',
        abilityId: 'intricopiedi', // Tangled Feet (+2 penalty when confused)
        heldItem: 'luminpolvere', // Bright Powder (+1 penalty)
        statuses: [{ id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 }],
      });
      const lowAccMove = makeMove({
        id: 'pietrataglio',
        nameIt: 'Pietrataglio',
        category: 'Physical',
        lowAccuracy: 2,
      });
      const sp = makeSpecies('testmon');

      const keenAcc = calculateAccuracyPool({
        attacker: keenEyeAttacker,
        attackerSpecies: sp,
        defender,
        move: lowAccMove,
        actionNumber: 1,
        defenseMode: 'videogame',
        attackerModifiers: { accuracy: -2 },
        envChallenge: 'fog-darkness', // environmental low accuracy penalty
      });
      const normalAcc = calculateAccuracyPool({
        attacker: normalAttacker,
        attackerSpecies: sp,
        defender,
        move: lowAccMove,
        actionNumber: 1,
        defenseMode: 'videogame',
        attackerModifiers: { accuracy: -2 },
        envChallenge: 'fog-darkness',
      });

      // Normal attacker suffers: lowAcc(2) + brightPowder(1) + tangledFeet(2) + accDebuff(2) = 7 more removed successes
      expect(normalAcc.removedSuccesses - keenAcc.removedSuccesses).toBe(7);
      // Keen Eye still suffers pain + confusion + curse + envLowAccuracy (> 0)
      expect(keenAcc.removedSuccesses).toBeGreaterThan(0);
      // Specifically: without pain/confusion/curse/env, Keen Eye has 0 removed successes
      const cleanKeen = calculateAccuracyPool({
        attacker: makeMon({ abilityId: 'sguardofermo', currentHp: 6 }),
        attackerSpecies: sp,
        defender,
        move: lowAccMove,
        actionNumber: 1,
        defenseMode: 'videogame',
        attackerModifiers: { accuracy: -3 },
      });
      expect(cleanKeen.removedSuccesses).toBe(0);
    });
  });

  describe('2. Gelofaccia (Ice Face) [p. 566]', () => {
    it('does not restore on the break round, restores after one full round under hail or snow, and resets progress when weather changes', () => {
      const brokenEiscue = makeMon({
        abilityId: 'gelofaccia',
        iceFaceBroken: true,
        iceFaceHp: 0,
        iceFaceHailRounds: 0,
      });

      // End of break round under hail -> increments to 1, does NOT restore
      const round1 = advanceIceFaceEndOfRound(brokenEiscue, 'hail');
      expect(round1.restored).toBe(false);
      expect(round1.updatedPokemon.iceFaceBroken).toBe(true);
      expect(round1.updatedPokemon.iceFaceHailRounds).toBe(1);

      // Weather leaves hail/snow -> resets progress
      const interrupted = advanceIceFaceEndOfRound(round1.updatedPokemon, 'sunny');
      expect(interrupted.restored).toBe(false);
      expect(interrupted.updatedPokemon.iceFaceHailRounds).toBeUndefined();

      // Re-entering snow requires a full round again
      const snowRound1 = advanceIceFaceEndOfRound(interrupted.updatedPokemon, 'snow');
      expect(snowRound1.restored).toBe(false);
      expect(snowRound1.updatedPokemon.iceFaceHailRounds).toBe(1);

      const snowRound2 = advanceIceFaceEndOfRound(snowRound1.updatedPokemon, 'snow');
      expect(snowRound2.restored).toBe(true);
      expect(snowRound2.updatedPokemon.iceFaceBroken).toBe(false);
      expect(snowRound2.updatedPokemon.iceFaceHp).toBe(2);
      expect(snowRound2.updatedPokemon.iceFaceHailRounds).toBeUndefined();
    });
  });

  describe('3. Forzabruta (Sheer Force) [p. 565]', () => {
    const sp = makeSpecies('nidoking', ['Poison', 'Ground']);
    const def = makeMon({ instanceId: 'def-1' });
    const defSp = makeSpecies('target', ['Normal']);

    it('adds +2 non-stacking damage dice for eligible move or held-item added effects and suppresses secondary rolls only when active', () => {
      const sheerAttacker = makeMon({
        abilityId: 'forzabruta',
        heldItem: 'roccia-di-re',
      });
      const flamethrower = makeMove({
        id: 'lanciafiamme',
        nameIt: 'Lanciafiamme',
        type: 'Fire',
        category: 'Special',
        power: 3,
        chanceEffects: [
          { dice: 1, descriptionIt: 'Bruciatura 1° Grado', status: 'burn1' },
        ],
      });
      const plainSpecial = makeMove({
        id: 'colpo-semplice',
        nameIt: 'Colpo Semplice',
        type: 'Normal',
        category: 'Special',
        power: 3,
        lowAccuracy: 1,
        effectIt: 'Bersaglio Singolo. Bassa Precisione 1.',
      });

      // Enabled (default): move + King's Rock -> +2 ONCE (non-stacking)
      const enabledBreakdown = calculateDamagePool(
        {
          attacker: sheerAttacker,
          attackerSpecies: sp,
          defender: def,
          defenderSpecies: defSp,
          move: flamethrower,
          defenseMode: 'videogame',
        },
        EMPTY_TYPE_CHART,
      );
      expect(enabledBreakdown.abilityBonus).toBe(2);

      // Suppresses both move chanceEffects and King's Rock flinch roll
      const enabledRoll = resolveDamageRollWithDice(
        {
          attacker: sheerAttacker,
          attackerSpecies: sp,
          defender: def,
          defenderSpecies: defSp,
          move: flamethrower,
          defenseMode: 'videogame',
        },
        EMPTY_TYPE_CHART,
        enabledBreakdown,
        undefined,
        () => 0.99,
      );
      expect(enabledRoll.chanceResults).toHaveLength(0);

      // Opt-out (useSheerForce: false): 0 ability bonus, rolls move + item chance effects normally
      const disabledBreakdown = calculateDamagePool(
        {
          attacker: sheerAttacker,
          attackerSpecies: sp,
          defender: def,
          defenderSpecies: defSp,
          move: flamethrower,
          defenseMode: 'videogame',
          useSheerForce: false,
        },
        EMPTY_TYPE_CHART,
      );
      expect(disabledBreakdown.abilityBonus).toBe(0);

      const disabledRoll = resolveDamageRollWithDice(
        {
          attacker: sheerAttacker,
          attackerSpecies: sp,
          defender: def,
          defenderSpecies: defSp,
          move: flamethrower,
          defenseMode: 'videogame',
          useSheerForce: false,
        },
        EMPTY_TYPE_CHART,
        disabledBreakdown,
        undefined,
        () => 0.99,
      );
      expect(disabledRoll.chanceResults.length).toBeGreaterThanOrEqual(2);

      // Plain Special move WITH King's Rock -> eligible via held item (+2), suppresses item roll
      const itemOnlyBreakdown = calculateDamagePool(
        {
          attacker: sheerAttacker,
          attackerSpecies: sp,
          defender: def,
          defenderSpecies: defSp,
          move: plainSpecial,
          defenseMode: 'videogame',
        },
        EMPTY_TYPE_CHART,
      );
      expect(itemOnlyBreakdown.abilityBonus).toBe(2);

      // Plain Special move WITHOUT held item (only target + low accuracy) -> NOT eligible (+0)
      const noItemAttacker = makeMon({ abilityId: 'forzabruta' });
      const noEffectBreakdown = calculateDamagePool(
        {
          attacker: noItemAttacker,
          attackerSpecies: sp,
          defender: def,
          defenderSpecies: defSp,
          move: plainSpecial,
          defenseMode: 'videogame',
        },
        EMPTY_TYPE_CHART,
      );
      expect(noEffectBreakdown.abilityBonus).toBe(0);
    });
  });

  describe('4. Imprudenza (Unaware) [p. 568]', () => {
    it('strips attackerModifiers from attackerDex and resolveDynamicMoveBonus when defender has Imprudenza', () => {
      const attacker = makeMon({
        attributes: {
          strength: 3,
          dexterity: 3,
          vitality: 3,
          special: 3,
          insight: 3,
        },
      });
      const unawareDefender = makeMon({
        instanceId: 'def-unaware',
        abilityId: 'imprudenza',
        attributes: {
          strength: 3,
          dexterity: 3,
          vitality: 3,
          special: 3,
          insight: 3,
        },
      });
      const normalDefender = makeMon({
        instanceId: 'def-normal',
        abilityId: '',
        attributes: {
          strength: 3,
          dexterity: 3,
          vitality: 3,
          special: 3,
          insight: 3,
        },
      });
      const sp = makeSpecies('testmon', ['Psychic']);

      // Boost-based move: Veicolaforza (Stored Power) scales with attacker positive stat boosts
      const storedPower = makeMove({
        id: 'veicolaforza',
        nameIt: 'Veicolaforza',
        type: 'Psychic',
        category: 'Special',
        power: 1,
        effectIt: 'Aumenta il Danno in base ai bonus alle Statistiche dell\'utilizzatore.',
      });

      const vsNormal = calculateDamagePool(
        {
          attacker,
          attackerSpecies: sp,
          defender: normalDefender,
          defenderSpecies: sp,
          move: storedPower,
          defenseMode: 'videogame',
          attackerModifiers: { special: 2, dexterity: 2 },
        },
        EMPTY_TYPE_CHART,
      );
      const vsUnaware = calculateDamagePool(
        {
          attacker,
          attackerSpecies: sp,
          defender: unawareDefender,
          defenderSpecies: sp,
          move: storedPower,
          defenseMode: 'videogame',
          attackerModifiers: { special: 2, dexterity: 2 },
        },
        EMPTY_TYPE_CHART,
      );
      expect(vsNormal.dynamicBonusDice ?? 0).toBeGreaterThan(0);
      expect(vsUnaware.dynamicBonusDice ?? 0).toBe(0);

      // Speed-based move: Energisfera (Electro Ball) scales with attackerDex > defenderDex
      const electroBall = makeMove({
        id: 'energisfera',
        nameIt: 'Energisfera',
        type: 'Electric',
        category: 'Special',
        power: 1,
        effectIt: 'Aggiunge dadi se l\'utilizzatore è più veloce del bersaglio.',
      });
      const speedVsNormal = calculateDamagePool(
        {
          attacker,
          attackerSpecies: sp,
          defender: normalDefender,
          defenderSpecies: sp,
          move: electroBall,
          defenseMode: 'videogame',
          attackerModifiers: { dexterity: 3 },
        },
        EMPTY_TYPE_CHART,
      );
      const speedVsUnaware = calculateDamagePool(
        {
          attacker,
          attackerSpecies: sp,
          defender: unawareDefender,
          defenderSpecies: sp,
          move: electroBall,
          defenseMode: 'videogame',
          attackerModifiers: { dexterity: 3 },
        },
        EMPTY_TYPE_CHART,
      );
      expect(speedVsNormal.dynamicBonusDice ?? 0).toBeGreaterThan(
        speedVsUnaware.dynamicBonusDice ?? 0,
      );
    });
  });

  describe('5. Impaccio (Klutz) [p. 568]', () => {
    it('returns false for normal held items on Impaccio Pokémon and true for Mega Stones, Z-Crystals, Dynamax/Gigamax, and Type-changing items', () => {
      const itemsMap: Record<string, ItemData> = {
        megapietra: {
          id: 'megapietra',
          nameIt: 'Megapietra',
          category: 'held',
          price: 0,
          descriptionIt: '',
          effectIt: '',
          isMegaStone: true,
        },
        'pirium-z': {
          id: 'pirium-z',
          nameIt: 'Pirium Z',
          category: 'held',
          price: 0,
          descriptionIt: '',
          effectIt: '',
          zCrystalType: 'Fire',
        },
        'polsino-dynamax': {
          id: 'polsino-dynamax',
          nameIt: 'Polsino Dynamax',
          category: 'held',
          price: 0,
          descriptionIt: '',
          effectIt: '',
          unlocksTransformation: 'dynamax',
        },
        teracristallo: {
          id: 'teracristallo',
          nameIt: 'Teracristallo',
          category: 'held',
          price: 0,
          descriptionIt: '',
          effectIt: '',
          isTeraCrystal: true,
        },
      };

      // Normal held items negated by Impaccio / Klutz
      expect(
        isHeldItemActive({ heldItem: 'assorbisfera', abilityId: 'impaccio' }),
      ).toBe(false);
      expect(
        isHeldItemActive({ heldItem: 'avanzi', abilityId: 'klutz' }),
      ).toBe(false);

      // Exempt items remain active
      expect(
        isHeldItemActive(
          { heldItem: 'megapietra', abilityId: 'impaccio' },
          itemsMap,
        ),
      ).toBe(true);
      expect(
        isHeldItemActive(
          { heldItem: 'pirium-z', abilityId: 'impaccio' },
          itemsMap,
        ),
      ).toBe(true);
      expect(
        isHeldItemActive(
          { heldItem: 'polsino-dynamax', abilityId: 'impaccio' },
          itemsMap,
        ),
      ).toBe(true);
      expect(
        isHeldItemActive(
          { heldItem: 'teracristallo', abilityId: 'impaccio' },
          itemsMap,
        ),
      ).toBe(true);
      expect(
        isHeldItemActive({ heldItem: 'lastra-rogo', abilityId: 'impaccio' }),
      ).toBe(true);
      expect(
        isHeldItemActive({ heldItem: 'rom-fuoco', abilityId: 'impaccio' }),
      ).toBe(true);
      expect(
        isHeldItemActive({ heldItem: 'modulo-piros', abilityId: 'impaccio' }),
      ).toBe(true);

      // Backward compatibility: callers omitting ability fields still work
      expect(isHeldItemActive({ heldItem: 'assorbisfera' })).toBe(true);
      expect(
        isHeldItemActive({ heldItem: 'assorbisfera', itemKnockedOff: true }),
      ).toBe(false);
    });
  });

  describe('6. Sveglialampo (Early Bird) [p. 591]', () => {
    it('wakes at 2 Insight successes outside Riposo, requires 5 when fromRest is true, and preserves legacy sleep statuses', () => {
      const sp = makeSpecies('dodrio', ['Normal', 'Flying']);
      const earlyBirdMon = makeMon({
        abilityId: 'sveglialampo',
        attributes: {
          strength: 3,
          dexterity: 3,
          vitality: 3,
          special: 3,
          insight: 2,
        },
        statuses: [{ id: 'sleep', roundsElapsed: 0, treatmentSuccesses: 0 }],
      });

      // Always roll 6 (success) -> 2 successes from 2 Insight dice
      const wakeNormal = rollStatusRecovery(earlyBirdMon, 'sleep', () => 0.99);
      expect(wakeNormal.cured).toBe(true);
      expect(wakeNormal.messageIt).toContain('2/2');

      // Sleep applied via Riposo sets fromRest: true -> requires 5 successes even with Sveglialampo
      const restInflicted = inflictStatus(
        makeMon({
          abilityId: 'sveglialampo',
          attributes: {
            strength: 3,
            dexterity: 3,
            vitality: 3,
            special: 3,
            insight: 2,
          },
        }),
        sp,
        'sleep',
        { fromRest: true },
      );
      expect(restInflicted.applied).toBe(true);
      expect(restInflicted.updatedPokemon.statuses[0]?.fromRest).toBe(true);

      const wakeFromRest = rollStatusRecovery(
        restInflicted.updatedPokemon,
        'sleep',
        () => 0.99,
      );
      expect(wakeFromRest.cured).toBe(false);
      expect(wakeFromRest.messageIt).toContain('2/5');
    });
  });

  describe('7. Termoscambio (Thermal Exchange) [p. 592]', () => {
    const atkSp = makeSpecies('charizard', ['Fire', 'Flying']);
    const defSp = makeSpecies('baxcalibur', ['Dragon', 'Ice']);
    const fireMove = makeMove({
      id: 'braciere',
      nameIt: 'Braciere',
      type: 'Fire',
      category: 'Special',
      power: 2,
    });

    it('keeps Burn immunity, grants +1 Strength once on first Fire hit without preventing damage, does not re-trigger on repeat/multi-hit, and cleans on cleanPokemonAfterBattle', () => {
      const bax = makeMon({
        instanceId: 'bax-1',
        nickname: 'Baxcalibur',
        abilityId: 'termoscambio',
        currentHp: 8,
      });

      // Burn immunity remains intact
      const burnCheck = checkStatusImmunityByAbility(bax, 'burn1');
      expect(burnCheck.immune).toBe(true);

      const attacker = makeMon({ instanceId: 'atk-1' });
      const breakdown = calculateDamagePool(
        {
          attacker,
          attackerSpecies: atkSp,
          defender: bax,
          defenderSpecies: defSp,
          move: fireMove,
          defenseMode: 'videogame',
        },
        EMPTY_TYPE_CHART,
      );
      const firstHit = resolveDamageRollWithDice(
        {
          attacker,
          attackerSpecies: atkSp,
          defender: bax,
          defenderSpecies: defSp,
          move: fireMove,
          defenseMode: 'videogame',
        },
        EMPTY_TYPE_CHART,
        breakdown,
        undefined,
        () => 0.99,
      );
      expect(firstHit.finalDamage).toBeGreaterThan(0);
      expect(firstHit.defenderStatBoosts?.strength).toBe(1);
      expect(firstHit.setThermalExchangeTriggered).toBe(true);
      expect(firstHit.contactAbilityNote).toContain('Termoscambio');

      // Repeat Fire hit when thermalExchangeTriggered is already true does NOT re-trigger
      const secondHit = resolveDamageRollWithDice(
        {
          attacker,
          attackerSpecies: atkSp,
          defender: { ...bax, thermalExchangeTriggered: true },
          defenderSpecies: defSp,
          move: fireMove,
          defenseMode: 'videogame',
        },
        EMPTY_TYPE_CHART,
        breakdown,
        undefined,
        () => 0.99,
      );
      expect(secondHit.defenderStatBoosts?.strength).toBeUndefined();
      expect(secondHit.setThermalExchangeTriggered).toBeUndefined();

      // Multi-hit Fire attack only triggers Termoscambio once across hits
      const multiRes = resolveMultiHitAttack(
        {
          attacker,
          attackerSpecies: atkSp,
          defender: bax,
          move: fireMove,
          actionNumber: 1,
          defenseMode: 'videogame',
        },
        {
          attacker,
          attackerSpecies: atkSp,
          defender: bax,
          defenderSpecies: defSp,
          move: fireMove,
          defenseMode: 'videogame',
        },
        3,
        EMPTY_TYPE_CHART,
        () => 0.99,
      );
      expect(multiRes.hitsLanded).toBeGreaterThanOrEqual(2);
      expect(multiRes.defenderStatBoosts?.strength).toBe(1);
      expect(multiRes.updatedDefender?.thermalExchangeTriggered).toBe(true);

      // cleanPokemonAfterBattle removes thermalExchangeTriggered
      const cleaned = cleanPokemonAfterBattle({
        ...bax,
        thermalExchangeTriggered: true,
      });
      expect(cleaned.thermalExchangeTriggered).toBeUndefined();
      expect('thermalExchangeTriggered' in cleaned).toBe(false);
    });
  });
});
