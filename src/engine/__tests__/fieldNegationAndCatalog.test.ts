import { describe, expect, it } from 'vitest';
import {
  ENV_CHALLENGE_CONFIGS,
  checkEnvChallengeItemUseBlock,
  checkEnvChallengeReactionBlock,
  checkEnvChallengeSwitchBlock,
  doesEnvChallengeGrantRunAway,
  getEnvChallengeDamagePoolBonus,
  getEnvChallengeDexterityPenalty,
  getEnvChallengeEntryDamage,
  getEnvChallengeLowAccuracyPenalty,
  getEnvChallengeSkillBonus,
  resolveHealingZoneAction,
  resolveShatteredWorldRandomTarget,
  rollEnvChallengeEndOfRound,
  type ExtendedEnvChallengeId,
  type PokemonWithUnderwaterState,
} from '../environment';
import {
  HELD_ITEM_EFFECTS,
  advanceMetronomeStreak,
  checkClearAmuletStatDropBlock,
  checkDestinyKnotReflection,
  getHeldItemAccuracyModifier,
  getHeldItemBattleMetadata,
  getHeldItemEffect,
  getHeldItemWarnings,
  getSpeciesSpecificHeldItemBonuses,
  isBerrySuppressedByUnnerve,
  rollQuickClawPriority,
  tryTriggerHeldBerry,
  tryTriggerReactiveSwitchItem,
  tryTriggerThroatSpray,
  type PokemonWithMetronomeState,
} from '../heldItems';
import {
  processEndOfRoundStatuses,
  resolveContactStatusAbilities,
} from '../statuses';
import {
  FREEZE_ICE_BLOCK_DEFENSE,
  FREEZE_ICE_BLOCK_MAX_HP,
  SNOW_FREEZE_ICE_BLOCK_DEFENSE,
  SNOW_FREEZE_ICE_BLOCK_MAX_HP,
  canOverwriteWeather,
  checkExtremeWeatherMoveBlock,
  checkWeatherStatusImmunity,
  doesWeatherRemoveFlyingWeaknesses,
  getEffectiveWeatherForPokemon,
  getFreezeIceBlockStats,
  getWeatherDamagePoolBonus,
  getWeatherEndOfRoundDamage,
  getWeatherFinalDamageReduction,
  getWeatherFreezeChanceBonus,
  rollExtremeWeatherStartOfRoundHazard,
} from '../weather';
import type { PokemonInstance, PokemonSpecies } from '../../types';

function makePokemon(
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId: 'mon-1',
    speciesId: 'eevee',
    nickname: 'Eevee',
    rank: 'standard',
    abilityId: 'adattabilita',
    nature: 'Ardita',
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 3,
      special: 3,
      insight: 3,
    },
    socialAttributes: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: { athletic: 1, intimidate: 1 },
    currentHp: 8,
    currentWill: 4,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: [],
    statuses: [],
    ...overrides,
  };
}

function makeSpecies(
  types: PokemonSpecies['types'] = ['Normal'],
  baseHp = 6,
): PokemonSpecies {
  return {
    id: 'eevee',
    dexNumber: 133,
    name: 'Eevee',
    types,
    baseHp,
    suggestedRank: 'standard',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 0.3,
    weightKg: 6.5,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['adattabilita'],
    descriptionIt: '',
    learnset: [],
  };
}

function makeSeqRng(rolls: number[]): () => number {
  let idx = 0;
  return () => {
    const val = rolls[idx] ?? 1;
    idx += 1;
    return (val - 0.5) / 6;
  };
}

describe('Weather Negation (Antimeteo, Riparo, Ombrello)', () => {
  const golduck = makePokemon({
    instanceId: 'golduck',
    nickname: 'Golduck',
    abilityId: 'antimeteo',
  });
  const rayquaza = makePokemon({
    instanceId: 'rayquaza',
    nickname: 'Rayquaza',
    abilityId: 'riparo',
  });
  const umbrellaMon = makePokemon({
    instanceId: 'umbrella-mon',
    nickname: 'Blissey',
    heldItem: 'ombrello',
  });
  const normalMon = makePokemon({
    instanceId: 'normal-mon',
    nickname: 'Pikachu',
    abilityId: 'statico',
  });

  it('Antimeteo negates weather for the holder only, not other Pokémon', () => {
    expect(
      getEffectiveWeatherForPokemon('sunny', { subject: golduck }),
    ).toBe('none');
    expect(
      getEffectiveWeatherForPokemon('sunny', {
        subject: normalMon,
        activePokemon: [golduck, normalMon],
      }),
    ).toBe('sunny');
    expect(
      getWeatherDamagePoolBonus('sunny', 'Fire', { subject: golduck }),
    ).toBe(0);
    expect(
      getWeatherFinalDamageReduction('sunny', 'Water', { subject: golduck }),
    ).toBe(0);
    expect(
      checkExtremeWeatherMoveBlock('harsh-sunlight', 'Water', {
        subject: golduck,
      }).blocked,
    ).toBe(false);
    expect(
      getWeatherEndOfRoundDamage('sandstorm', golduck, ['Water'], {
        hasSpecies: true,
      }).damage,
    ).toBe(0);
  });

  it('Riparo negates all field weather effects and blocks new weather activation from none', () => {
    expect(
      getWeatherDamagePoolBonus('rain', 'Water', {
        subject: normalMon,
        activePokemon: [rayquaza, normalMon],
      }),
    ).toBe(0);
    expect(
      doesWeatherRemoveFlyingWeaknesses('strong-winds', {
        activePokemon: [rayquaza],
      }),
    ).toBe(false);
    expect(
      getWeatherFreezeChanceBonus('snow', { activePokemon: [rayquaza] }),
    ).toBe(0);
    expect(
      getFreezeIceBlockStats('snow', { activePokemon: [rayquaza] }),
    ).toEqual({
      maxHp: FREEZE_ICE_BLOCK_MAX_HP,
      defense: FREEZE_ICE_BLOCK_DEFENSE,
    });
    expect(
      getFreezeIceBlockStats('snow'),
    ).toEqual({
      maxHp: SNOW_FREEZE_ICE_BLOCK_MAX_HP,
      defense: SNOW_FREEZE_ICE_BLOCK_DEFENSE,
    });
    expect(
      checkWeatherStatusImmunity('sunny', 'frozen', {
        activePokemon: [rayquaza],
      }).blocked,
    ).toBe(false);

    const blocked = canOverwriteWeather('none', 'rain', {
      activePokemon: [rayquaza],
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.reasonIt).toContain('Riparo');

    const overridden = canOverwriteWeather('none', 'rain', {
      activePokemon: [rayquaza],
      masterOverride: true,
    });
    expect(overridden.allowed).toBe(true);

    // KO'd Riparo Pokémon does not suppress weather
    const koRayquaza = { ...rayquaza, currentHp: 0 };
    expect(
      canOverwriteWeather('none', 'rain', { activePokemon: [koRayquaza] })
        .allowed,
    ).toBe(true);
    expect(
      getWeatherDamagePoolBonus('rain', 'Water', {
        subject: normalMon,
        activePokemon: [koRayquaza, normalMon],
      }),
    ).toBe(1);
  });

  it('Ombrello ignores Sunny, Rain, and Hail but NOT Sandstorm or Strong Winds', () => {
    expect(
      getEffectiveWeatherForPokemon('sunny', { subject: umbrellaMon }),
    ).toBe('none');
    expect(
      getEffectiveWeatherForPokemon('harsh-sunlight', { subject: umbrellaMon }),
    ).toBe('none');
    expect(
      getEffectiveWeatherForPokemon('rain', { subject: umbrellaMon }),
    ).toBe('none');
    expect(
      getEffectiveWeatherForPokemon('heavy-rain', { subject: umbrellaMon }),
    ).toBe('none');
    expect(
      getEffectiveWeatherForPokemon('hail', { subject: umbrellaMon }),
    ).toBe('none');
    expect(
      getEffectiveWeatherForPokemon('sandstorm', { subject: umbrellaMon }),
    ).toBe('sandstorm');
    expect(
      getEffectiveWeatherForPokemon('strong-winds', { subject: umbrellaMon }),
    ).toBe('strong-winds');

    // End-of-round hail damage skipped by Ombrello, sandstorm damage still applies
    expect(
      getWeatherEndOfRoundDamage('hail', umbrellaMon, ['Normal'], {
        hasSpecies: true,
      }).damage,
    ).toBe(0);
    expect(
      getWeatherEndOfRoundDamage('sandstorm', umbrellaMon, ['Normal'], {
        hasSpecies: true,
      }).damage,
    ).toBe(1);

    // Start-of-round extreme weather hazard: harsh-sunlight skipped by Ombrello, strong-winds still triggers
    expect(
      rollExtremeWeatherStartOfRoundHazard(
        'harsh-sunlight',
        umbrellaMon,
        ['Normal'],
        makeSeqRng([1, 1, 1]),
      ).checked,
    ).toBe(false);
    expect(
      rollExtremeWeatherStartOfRoundHazard(
        'strong-winds',
        umbrellaMon,
        ['Normal'],
        makeSeqRng([1, 1, 1]),
      ).triggered,
    ).toBe(true);
  });
});

describe('End-of-Round & Contact Status Hooks (Muta, Sogniamari, Vischiopunta, Incantevole, Smorzaurti)', () => {
  const normalSpecies = makeSpecies(['Normal'], 6);

  it('Muta (Shed Skin) rolls 3 chance dice to cure a status (random one when multiple)', () => {
    const arbok = makePokemon({
      nickname: 'Arbok',
      abilityId: 'muta',
      statuses: [
        { id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 },
        { id: 'sleep', roundsElapsed: 0, treatmentSuccesses: 0 },
      ],
    });

    // Misses when no 6 rolled
    const miss = processEndOfRoundStatuses(arbok, normalSpecies, 'videogame', {
      rng: makeSeqRng([1, 2, 3]),
    });
    expect(miss.shedSkinCuredStatus).toBeUndefined();
    expect(miss.updatedPokemon.statuses).toHaveLength(2);

    // Hits on 6, then picks index 1 (sleep) with 0.75
    let step = 0;
    const hitRng = () => {
      const seq = [0.99, 0.1, 0.1, 0.75];
      return seq[step++] ?? 0.1;
    };
    const hit = processEndOfRoundStatuses(arbok, normalSpecies, 'videogame', {
      rng: hitRng,
    });
    expect(hit.shedSkinCuredStatus).toBe('sleep');
    expect(hit.updatedPokemon.statuses.map((s) => s.id)).toEqual(['paralysis']);
    expect(hit.events.some((e) => e.includes('Muta'))).toBe(true);
  });

  it('Sogniamari (Bad Dreams) deals 1 Neutral damage to sleeping Pokémon unless Magic Guard', () => {
    const sleeper = makePokemon({
      instanceId: 'sleeper',
      nickname: 'Snorlax',
      currentHp: 10,
      statuses: [{ id: 'sleep', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const darkrai = makePokemon({
      instanceId: 'darkrai',
      nickname: 'Darkrai',
      abilityId: 'sogniamari',
      currentHp: 8,
    });

    const res = processEndOfRoundStatuses(sleeper, normalSpecies, 'videogame', {
      opposingPokemon: [darkrai],
    });
    expect(res.totalDamage).toBe(1);
    expect(res.updatedPokemon.currentHp).toBe(9);
    expect(res.events.some((e) => e.includes('Sogniamari'))).toBe(true);

    // Magic Guard ignores Bad Dreams damage
    const magicSleeper = { ...sleeper, abilityId: 'magicscudo' };
    const mgRes = processEndOfRoundStatuses(
      magicSleeper,
      normalSpecies,
      'videogame',
      { opposingPokemon: [darkrai] },
    );
    expect(mgRes.totalDamage).toBe(0);
    expect(mgRes.events.some((e) => e.includes('Magicscudo'))).toBe(true);
  });

  it('Vischiopunta (Sticky Barb) deals 1 EOR damage and transfers on melee contact to empty-handed attacker', () => {
    const defender = makePokemon({
      instanceId: 'def',
      nickname: 'Ferrothorn',
      currentHp: 8,
      heldItem: 'vischiopunta',
    });
    const eor = processEndOfRoundStatuses(defender, normalSpecies, 'videogame');
    expect(eor.totalDamage).toBe(1);
    expect(eor.updatedPokemon.currentHp).toBe(7);
    expect(eor.events.some((e) => e.includes('Vischiopunta'))).toBe(true);

    // Transfers to empty-handed melee attacker
    const emptyAttacker = makePokemon({
      instanceId: 'atk',
      nickname: 'Machamp',
    });
    const contact = resolveContactStatusAbilities({
      attacker: emptyAttacker,
      defender,
      move: { category: 'Physical', isRanged: false },
      rng: makeSeqRng([1, 1, 1]),
    });
    expect(contact.stickyBarbTransferred).toBe(true);
    expect(contact.stickyBarbItemId).toBe('vischiopunta');
    expect(contact.updatedAttacker?.heldItem).toBe('vischiopunta');
    expect(contact.updatedDefender?.heldItem).toBeUndefined();

    // Does NOT transfer if attacker already holds an item
    const armedAttacker = makePokemon({
      instanceId: 'atk-2',
      nickname: 'Scizor',
      heldItem: 'avanzi',
    });
    const noTransfer = resolveContactStatusAbilities({
      attacker: armedAttacker,
      defender,
      move: { category: 'Physical', isRanged: false },
      rng: makeSeqRng([1, 1, 1]),
    });
    expect(noTransfer.stickyBarbTransferred).toBeUndefined();
  });

  it('Incantevole (Cute Charm) triggers on melee contact and Smorzaurti (Protective Pads) suppresses defender contact triggers', () => {
    const clefable = makePokemon({
      instanceId: 'clefable',
      nickname: 'Clefable',
      abilityId: 'incantevole',
    });
    const attacker = makePokemon({
      instanceId: 'atk',
      nickname: 'Lucario',
      abilityId: 'velentocco',
    });

    const hit = resolveContactStatusAbilities({
      attacker,
      defender: clefable,
      move: { category: 'Physical', isRanged: false },
      rng: makeSeqRng([6, 1, 1, 1, 1]),
    });
    expect(hit.attackerStatus).toBe('infatuation');
    expect(hit.defenderAbilityTriggered).toBe('Incantevole');

    // Smorzaurti bypasses defender contact triggers (Incantevole & Corpodifuoco & Vischiopunta)
    // while attacker's own Velentocco can still trigger
    const paddedAttacker = { ...attacker, heldItem: 'smorzaurti' };
    const paddedRes = resolveContactStatusAbilities({
      attacker: paddedAttacker,
      defender: { ...clefable, heldItem: 'vischiopunta' },
      move: { category: 'Physical', isRanged: false },
      rng: makeSeqRng([6, 1]),
    });
    expect(paddedRes.contactSuppressedByProtectivePads).toBe(true);
    expect(paddedRes.attackerStatus).toBeNull();
    expect(paddedRes.defenderAbilityTriggered).toBeUndefined();
    expect(paddedRes.stickyBarbTransferred).toBeUndefined();
    expect(paddedRes.defenderStatus).toBe('poison');
    expect(paddedRes.attackerAbilityTriggered).toBe('Velentocco');
  });

  it('Ombrello suppresses weather EOR abilities inside processEndOfRoundStatuses', () => {
    const sunflora = makePokemon({
      nickname: 'Sunflora',
      abilityId: 'solarpotere',
      heldItem: 'ombrello',
      currentHp: 8,
    });
    const res = processEndOfRoundStatuses(sunflora, normalSpecies, 'videogame', {
      weather: 'sunny',
    });
    expect(res.totalDamage).toBe(0);
    expect(res.updatedPokemon.currentHp).toBe(8);
  });
});

describe('Opposing Agitazione (Unnerve) Berry Suppression & 21 Held Items Catalog', () => {
  const normalSpecies = makeSpecies(['Normal'], 6);

  it('suppresses auto-consumed held berries when opposing Agitazione is active, with Master override', () => {
    const hurtMon = makePokemon({
      nickname: 'Snorlax',
      currentHp: 2,
      heldItem: 'baccacedro',
    });
    const tyranitar = makePokemon({
      instanceId: 'ttar',
      nickname: 'Tyranitar',
      abilityId: 'agitazione',
      currentHp: 10,
    });

    expect(isBerrySuppressedByUnnerve([tyranitar]).suppressed).toBe(true);

    const suppressed = tryTriggerHeldBerry(
      hurtMon,
      normalSpecies,
      'videogame',
      undefined,
      { opposingPokemon: [tyranitar] },
    );
    expect(suppressed.triggered).toBe(false);
    expect(suppressed.suppressedByAbility).toBe('Agitazione');
    expect(suppressed.updatedPokemon.heldItem).toBe('baccacedro');
    expect(suppressed.logText).toContain('Agitazione');

    // Master override allows consumption
    const overridden = tryTriggerHeldBerry(
      hurtMon,
      normalSpecies,
      'videogame',
      undefined,
      { opposingPokemon: [tyranitar], masterOverride: true },
    );
    expect(overridden.triggered).toBe(true);
    expect(overridden.consumedItemId).toBe('baccacedro');

    // KO'd opposing Agitazione does not suppress
    const koRes = tryTriggerHeldBerry(
      hurtMon,
      normalSpecies,
      'videogame',
      undefined,
      { opposingPokemon: [{ ...tyranitar, currentHp: 0 }] },
    );
    expect(koRes.triggered).toBe(true);
  });

  it('registers all 21 official Corebook v3.0 held items in HELD_ITEM_EFFECTS', () => {
    const required21 = [
      'abilcintura',
      'affilartiglio',
      'affilodente',
      'cartelrosso',
      'ciondolochiaro',
      'dado-truccato',
      'destincomune',
      'elettropalla',
      'fortunpugno',
      'gambo',
      'luminpolvere',
      'metronomo',
      'ombrello',
      'ossospesso',
      'pesi-da-allenamento',
      'pulsantefuga',
      'rapidartiglio',
      'smorzaurti',
      'spray-gola',
      'vischiopunta',
      'zoomlente',
    ];
    for (const id of required21) {
      expect(HELD_ITEM_EFFECTS[id], `missing ${id}`).toBeDefined();
      expect(getHeldItemEffect(id), `getHeldItemEffect(${id})`).toBeDefined();
    }
    expect(getHeldItemBattleMetadata('abilcintura').expertBelt).toBe(true);
    expect(getHeldItemBattleMetadata('ciondolochiaro').clearAmulet).toBe(true);
    expect(getHeldItemBattleMetadata('dado-truccato').loadedDice).toBe(true);
    expect(getHeldItemBattleMetadata('affilodente').flinchChanceDice).toBe(1);
    expect(getHeldItemBattleMetadata('affilartiglio').highCritical).toBe(true);
  });

  it('resolves Clear Amulet, species items, Metronome, Throat Spray, Quick Claw, Destiny Knot, Red Card/Eject Button, and Accuracy items', () => {
    // Ciondolochiaro
    const amuletHolder = makePokemon({ heldItem: 'ciondolochiaro' });
    expect(checkClearAmuletStatDropBlock(amuletHolder).blocked).toBe(true);
    expect(
      checkClearAmuletStatDropBlock(amuletHolder, { isSelfInflicted: true })
        .blocked,
    ).toBe(false);
    expect(
      checkClearAmuletStatDropBlock(amuletHolder, { masterOverride: true })
        .blocked,
    ).toBe(false);

    // Species-specific items (Corebook v3.0: Elettropalla +1/+1 for Pikachu)
    const pikachu = makePokemon({
      speciesId: 'pikachu',
      heldItem: 'elettropalla',
    });
    expect(getSpeciesSpecificHeldItemBonuses(pikachu)).toEqual({
      applies: true,
      bonusStrength: 1,
      bonusSpecial: 1,
      highCritical: false,
    });
    const wrongSpecies = makePokemon({
      speciesId: 'raichu',
      heldItem: 'elettropalla',
    });
    expect(getSpeciesSpecificHeldItemBonuses(wrongSpecies).applies).toBe(false);
    expect(getHeldItemWarnings(wrongSpecies).length).toBeGreaterThan(0);

    const marowak = makePokemon({
      speciesId: 'marowak',
      heldItem: 'ossospesso',
    });
    expect(getSpeciesSpecificHeldItemBonuses(marowak).bonusStrength).toBe(2);

    const farfetchd = makePokemon({
      speciesId: 'farfetchd',
      heldItem: 'porro',
    });
    expect(getSpeciesSpecificHeldItemBonuses(farfetchd).highCritical).toBe(
      true,
    );

    // Metronome (Corebook v3.0 [p. 86, 133]: +1 damage die on every hit of multi-hit moves only)
    let metMon: PokemonWithMetronomeState = makePokemon({
      heldItem: 'metronomo',
    });
    const furiaMove = { id: 'furia', effectIt: 'Azioni Successive (fino a 5 volte).' };
    const azioneMove = { id: 'azione', effectIt: '' };
    const m1 = advanceMetronomeStreak(metMon, furiaMove, undefined, 1);
    expect(m1.bonusDamageDice).toBe(1);
    metMon = m1.updatedPokemon;
    const m2 = advanceMetronomeStreak(metMon, furiaMove, undefined, 2);
    expect(m2.bonusDamageDice).toBe(1);
    metMon = m2.updatedPokemon;
    const m3 = advanceMetronomeStreak(metMon, furiaMove, undefined, 3);
    expect(m3.bonusDamageDice).toBe(1);
    const mSingle2 = advanceMetronomeStreak(m3.updatedPokemon, azioneMove, undefined, 2);
    expect(mSingle2.bonusDamageDice).toBe(0);
    const mReset = advanceMetronomeStreak(mSingle2.updatedPokemon, azioneMove, undefined, 1);
    expect(mReset.bonusDamageDice).toBe(0);
    expect(mReset.streak).toBe(1);

    // Spray Gola
    const singer = makePokemon({ heldItem: 'spray-gola' });
    const sprayRes = tryTriggerThroatSpray(
      singer,
      { isSound: true, nameIt: 'Granvoce' },
      { special: 0 },
    );
    expect(sprayRes.triggered).toBe(true);
    expect(sprayRes.updatedModifiers.special).toBe(1);
    expect(sprayRes.updatedPokemon.heldItem).toBeUndefined();
    expect(sprayRes.updatedPokemon.itemConsumedInBattle).toBe(true);

    // Rapidartiglio (Corebook v3.0: passive +2 Initiative; rollQuickClawPriority deprecated)
    const clawMon = makePokemon({ heldItem: 'rapidartiglio' });
    expect(HELD_ITEM_EFFECTS.rapidartiglio?.bonusInitiative).toBe(2);
    expect(rollQuickClawPriority(clawMon, makeSeqRng([6, 1])).triggered).toBe(
      false,
    );

    // Destincomune
    const knotMon = makePokemon({ heldItem: 'destincomune' });
    expect(checkDestinyKnotReflection(knotMon, pikachu).reflected).toBe(true);

    // Cartelrosso & Pulsantefuga (Corebook v3.0: once per round, not consumed)
    const redCardMon = makePokemon({ heldItem: 'cartelrosso' });
    const rcRes = tryTriggerReactiveSwitchItem(redCardMon, 2, { round: 1 });
    expect(rcRes.triggered).toBe(true);
    expect(rcRes.switchTarget).toBe('attacker');
    expect(rcRes.updatedDefender.heldItem).toBe('cartelrosso');

    const ejectMon = makePokemon({ heldItem: 'pulsantefuga' });
    const ejRes = tryTriggerReactiveSwitchItem(ejectMon, 2, { round: 1 });
    expect(ejRes.triggered).toBe(true);
    expect(ejRes.switchTarget).toBe('defender');
    expect(ejRes.updatedDefender.heldItem).toBe('pulsantefuga');

    // Luminpolvere & Zoomlente (Corebook v3.0: Zoomlente reduces lowAccuracy by up to 2)
    const accMod = getHeldItemAccuracyModifier({
      attacker: makePokemon({ heldItem: 'zoomlente' }),
      defender: makePokemon({ heldItem: 'luminpolvere' }),
      lowAccuracy: 3,
    });
    expect(accMod).toEqual({
      lowAccuracyReduction: 2,
      foeAccuracyPenalty: 1,
      bonusAccuracyDice: 0,
    });
  });
});

describe('15 Official Environmental Challenges (environment.ts)', () => {
  const normalSpecies = makeSpecies(['Normal'], 6);
  const waterSpecies = makeSpecies(['Water'], 6);
  const fireSpecies = makeSpecies(['Fire'], 6);

  it('exposes all 15 official Environmental Challenges plus none (16 entries)', () => {
    const allIds: ExtendedEnvChallengeId[] = [
      'none',
      'enchanted-flowers',
      'sewer',
      'dense-jungle',
      'elevated-platforms',
      'sprinklers',
      'fog-darkness',
      'mud',
      'underwater',
      'on-fire',
      'electric-discharges',
      'pokemon-graveyard',
      'minefield',
      'healing-zones',
      'shattered-world',
      'final-destination',
    ];
    expect(Object.keys(ENV_CHALLENGE_CONFIGS)).toHaveLength(16);
    for (const id of allIds) {
      expect(ENV_CHALLENGE_CONFIGS[id]).toBeDefined();
    }
  });

  it('resolves Nebbia/Oscurità, Scariche Elettriche, Cimitero Pokémon, and Fango', () => {
    expect(getEnvChallengeLowAccuracyPenalty('fog-darkness')).toBe(1);
    expect(
      getEnvChallengeLowAccuracyPenalty('fog-darkness', {
        masterOverride: true,
      }),
    ).toBe(0);

    expect(
      getEnvChallengeDamagePoolBonus('electric-discharges', 'Electric'),
    ).toBe(1);
    expect(getEnvChallengeDamagePoolBonus('electric-discharges', 'Fire')).toBe(
      0,
    );

    expect(getEnvChallengeSkillBonus('pokemon-graveyard', 'intimidate')).toBe(
      2,
    );
    expect(doesEnvChallengeGrantRunAway('pokemon-graveyard', ['Normal'])).toBe(
      true,
    );
    expect(doesEnvChallengeGrantRunAway('pokemon-graveyard', ['Ghost'])).toBe(
      false,
    );

    expect(getEnvChallengeDexterityPenalty('mud', ['Normal'])).toBe(1);
    expect(getEnvChallengeDexterityPenalty('mud', ['Flying'])).toBe(0);
    expect(
      getEnvChallengeDexterityPenalty('mud', ['Normal'], {
        pokemon: makePokemon({ abilityId: 'levitazione' }),
      }),
    ).toBe(0);
    expect(checkEnvChallengeSwitchBlock('mud', ['Normal']).blocked).toBe(true);
    expect(
      checkEnvChallengeSwitchBlock('mud', ['Normal'], { masterOverride: true })
        .blocked,
    ).toBe(false);
  });

  it('resolves Sottacqua, Al Fuoco!, Campo Minato, Zone di Cura, Mondo Infranto, and Destinazione Finale', () => {
    // Sott'acqua
    const swimmer: PokemonWithUnderwaterState = makePokemon({
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 2,
        special: 2,
        insight: 2,
      },
    });
    const drownFail = rollEnvChallengeEndOfRound(
      swimmer,
      normalSpecies,
      'underwater',
      makeSeqRng([1, 2]),
    );
    expect(drownFail.triggered).toBe(true);
    expect(drownFail.damageToApply).toBe(2);
    expect(drownFail.nextUnderwaterRounds).toBe(1);

    const waterExempt = rollEnvChallengeEndOfRound(
      swimmer,
      waterSpecies,
      'underwater',
      makeSeqRng([1, 1]),
    );
    expect(waterExempt.triggered).toBe(false);

    // Al Fuoco!
    const burnHit = rollEnvChallengeEndOfRound(
      makePokemon(),
      normalSpecies,
      'on-fire',
      makeSeqRng([6, 1, 1]),
    );
    expect(burnHit.triggered).toBe(true);
    expect(burnHit.statusToApply).toBe('burn2');
    expect(burnHit.summaryIt).toContain('Al Fuoco!');

    const fireExempt = rollEnvChallengeEndOfRound(
      makePokemon(),
      fireSpecies,
      'on-fire',
      makeSeqRng([6, 6, 6]),
    );
    expect(fireExempt.triggered).toBe(false);

    // Campo Minato
    expect(
      getEnvChallengeEntryDamage('minefield', makePokemon(), ['Normal']).damage,
    ).toBe(1);
    expect(
      getEnvChallengeEntryDamage('minefield', makePokemon(), ['Flying']).damage,
    ).toBe(0);
    expect(
      getEnvChallengeEntryDamage('minefield', makePokemon(), ['Normal'], {
        masterOverride: true,
      }).damage,
    ).toBe(0);

    // Zone di Cura
    const injured = makePokemon({
      currentHp: 4,
      statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const healRes = resolveHealingZoneAction(
      'healing-zones',
      injured,
      normalSpecies,
      'heal_hp',
    );
    expect(healRes.ok).toBe(true);
    expect(healRes.healedHp).toBe(2);
    expect(healRes.updatedPokemon.currentHp).toBe(6);

    const cureRes = resolveHealingZoneAction(
      'healing-zones',
      injured,
      normalSpecies,
      'cure_status',
    );
    expect(cureRes.ok).toBe(true);
    expect(cureRes.curedStatusId).toBe('poison');
    expect(cureRes.updatedPokemon.statuses).toHaveLength(0);

    // Mondo Infranto
    const randRes = resolveShatteredWorldRandomTarget(
      'shattered-world',
      ['p1', 'p2', 'p3'],
      () => 0.7,
    );
    expect(randRes.randomized).toBe(true);
    expect(randRes.target).toBe('p3');

    const manualRes = resolveShatteredWorldRandomTarget(
      'shattered-world',
      ['p1', 'p2', 'p3'],
      () => 0.7,
      { masterOverride: true, manualTarget: 'p1' },
    );
    expect(manualRes.randomized).toBe(false);
    expect(manualRes.target).toBe('p1');

    // Destinazione Finale
    expect(
      checkEnvChallengeReactionBlock('final-destination', 'evasion').blocked,
    ).toBe(true);
    expect(
      checkEnvChallengeReactionBlock('final-destination', 'clash').blocked,
    ).toBe(true);
    expect(
      checkEnvChallengeReactionBlock('final-destination', 'clash', {
        masterOverride: true,
      }).blocked,
    ).toBe(false);
    expect(checkEnvChallengeItemUseBlock('final-destination').blocked).toBe(
      true,
    );
    expect(
      checkEnvChallengeItemUseBlock('final-destination', {
        masterOverride: true,
      }).blocked,
    ).toBe(false);
  });
});
