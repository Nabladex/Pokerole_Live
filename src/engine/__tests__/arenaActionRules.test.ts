import { describe, expect, it } from 'vitest';
import type { MoveData, PokemonSpecies } from '../../types/data';
import type { PokemonInstance } from '../../types/entities';
import {
  MAX_BATTLE_HEAL_PER_ROUND,
  SHIELD_CONSECUTIVE_LOW_ACCURACY_STEP,
  advanceShieldStreakAtEndOfRound,
  buildTurn2ReleaseAccuracyResult,
  checkDisabledMoveRestriction,
  consumeRechargeAction,
  doesReactionSummaryNegateAdditionalEffects,
  doesShieldMoveNegateAdditionalEffects,
  getDisabledMoveId,
  getPendingRechargeActions,
  isCrescitaMove,
  isSintesiMove,
  recordRechargeAction,
  resetRoundActionTrackers,
  resolveBattleHealWithCap,
  resolveCrescitaStatDelta,
  resolveMoveHealAmount,
  resolveShieldReaction,
  resolveTwoTurnTurn1Accuracy,
  resolveWillPointOnAccuracy,
} from '../arenaActionRules';

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'pikachu',
    nickname: 'Pikachu',
    rank: 'standard',
    abilityId: 'statico',
    nature: 'Audace',
    attributes: {
      strength: 3,
      dexterity: 4,
      vitality: 3,
      special: 4,
      insight: 3,
    },
    socialAttributes: {
      tough: 2,
      cool: 2,
      beauty: 2,
      cute: 2,
      clever: 2,
    },
    skills: {
      brawl: 3,
      channel: 3,
      clash: 2,
      evasion: 3,
      alert: 3,
      nature: 2,
    },
    currentHp: 10,
    currentWill: 4,
    trainingPoints: 0,
    happiness: 3,
    loyalty: 3,
    knownMoveIds: ['protect'],
    statuses: [],
    ...overrides,
  };
}

function makeSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'pikachu',
    dexNumber: 25,
    name: 'Pikachu',
    types: ['Electric'],
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 6 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 6 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['statico'],
    learnset: [],
    suggestedRank: 'standard',
    evolutiveStage: 'Second',
    evolutionInfoIt: '',
    heightM: 0.4,
    weightKg: 6.0,
    descriptionIt: '',
    ...overrides,
  };
}

function makeMove(overrides: Partial<MoveData> = {}): MoveData {
  return {
    id: 'test-move',
    name: 'Test Move',
    nameIt: 'Mossa Test',
    type: 'Normal',
    category: 'Special',
    power: 3,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    target: 'single',
    effectIt: '',
    flavorIt: '',
    ...overrides,
  };
}

// Deterministic RNG helpers for rollDicePool:
// rollDicePool counts 4, 5, 6 as successes -> Math.floor(rng() * 6) + 1
const ALWAYS_SUCCESS_RNG = () => 0.9; // rolls 6
const ALWAYS_FAIL_RNG = () => 0.1; // rolls 1

describe('arenaActionRules — 1. Will Point Gating (Corebook v3.0 p. 82)', () => {
  it('never deducts a Will Point when the Accuracy Roll fails', () => {
    const mon = makePokemon({ currentWill: 3 });
    const move = makeMove({ nameIt: 'Sintesi', costsWillPoint: true });

    const res = resolveWillPointOnAccuracy({
      pokemon: mon,
      move,
      accuracySucceeded: false,
    });

    expect(res.ok).toBe(true);
    expect(res.spent).toBe(false);
    expect(res.updatedPokemon.currentWill).toBe(3);
    expect(res.noteIt).toContain('non spende Punti Volontà');
  });

  it('deducts 1 Will Point when the Accuracy Roll succeeds', () => {
    const mon = makePokemon({ currentWill: 3 });
    const move = makeMove({ nameIt: 'Sintesi', costsWillPoint: true });

    const res = resolveWillPointOnAccuracy({
      pokemon: mon,
      move,
      accuracySucceeded: true,
    });

    expect(res.ok).toBe(true);
    expect(res.spent).toBe(true);
    expect(res.updatedPokemon.currentWill).toBe(2);
  });

  it('is idempotent when alreadySpent is true or move has no Will Point cost', () => {
    const mon = makePokemon({ currentWill: 3 });
    const costlyMove = makeMove({ nameIt: 'Sintesi', costsWillPoint: true });
    const freeMove = makeMove({ nameIt: 'Azione', costsWillPoint: false });

    const resAlready = resolveWillPointOnAccuracy({
      pokemon: mon,
      move: costlyMove,
      accuracySucceeded: true,
      alreadySpent: true,
    });
    expect(resAlready.spent).toBe(false);
    expect(resAlready.updatedPokemon.currentWill).toBe(3);

    const resFree = resolveWillPointOnAccuracy({
      pokemon: mon,
      move: freeMove,
      accuracySucceeded: true,
    });
    expect(resFree.spent).toBe(false);
    expect(resFree.updatedPokemon.currentWill).toBe(3);
  });

  it('surfaces an Italian soft warning at 0 PV and allows Master override', () => {
    const mon = makePokemon({ currentWill: 0 });
    const move = makeMove({ nameIt: 'Sintesi', costsWillPoint: true });

    const blocked = resolveWillPointOnAccuracy({
      pokemon: mon,
      move,
      accuracySucceeded: true,
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.spent).toBe(false);
    expect(blocked.softWarningIt).toContain('Override Master');

    const overridden = resolveWillPointOnAccuracy({
      pokemon: mon,
      move,
      accuracySucceeded: true,
      masterOverride: true,
    });
    expect(overridden.ok).toBe(true);
    expect(overridden.spent).toBe(false);
    expect(overridden.updatedPokemon.currentWill).toBe(0);
    expect(overridden.softWarningIt).toContain('Override Master');
  });
});

describe('arenaActionRules — 2. Turn 1 Charge & Out-of-Range Accuracy (Corebook v3.0 p. 80)', () => {
  const species = makeSpecies();
  const solarBeam = makeMove({
    id: 'solarraggio',
    nameIt: 'Solarraggio',
    type: 'Grass',
    category: 'Special',
    power: 5,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
  });
  const flyMove = makeMove({
    id: 'volo',
    nameIt: 'Volo',
    type: 'Flying',
    category: 'Physical',
    power: 4,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
  });

  it('aborts Turn 1 Charge without entering chargingMove when Accuracy Roll fails', () => {
    const mon = makePokemon();
    const res = resolveTwoTurnTurn1Accuracy({
      accuracyInput: {
        attacker: mon,
        attackerSpecies: species,
        move: solarBeam,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      twoTurnKind: 'charge',
      round: 2,
      rng: ALWAYS_FAIL_RNG,
    });

    expect(res.hit).toBe(false);
    expect(res.accuracyResult.hit).toBe(false);
    expect(res.chargingMove).toBeNull();
    expect(res.outOfRange).toBeNull();
    expect(res.logTextIt).toContain('fallisce la carica');
  });

  it('stores Turn 1 successes on chargingMove and carries them into Turn 2 release without re-rolling', () => {
    const mon = makePokemon();
    const res = resolveTwoTurnTurn1Accuracy({
      accuracyInput: {
        attacker: mon,
        attackerSpecies: species,
        move: solarBeam,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      twoTurnKind: 'charge',
      round: 2,
      rng: ALWAYS_SUCCESS_RNG,
    });

    expect(res.hit).toBe(true);
    expect(res.chargingMove).not.toBeNull();
    expect(res.chargingMove?.moveId).toBe('solarraggio');
    expect(res.chargingMove?.accuracySuccesses).toBe(res.accuracyResult.netSuccesses);
    expect(res.chargingMove?.accuracySuccesses).toBeGreaterThanOrEqual(4);
    expect(res.chargingMove?.isCriticalHit).toBe(res.accuracyResult.isCriticalHit);
    expect(res.outOfRange).toBeNull();

    const turn2Acc = buildTurn2ReleaseAccuracyResult(res.chargingMove, solarBeam);
    expect(turn2Acc).not.toBeNull();
    expect(turn2Acc?.hit).toBe(true);
    expect(turn2Acc?.netSuccesses).toBe(res.chargingMove?.accuracySuccesses);
    expect(turn2Acc?.isCriticalHit).toBe(res.chargingMove?.isCriticalHit);
  });

  it('rolls Accuracy on Turn 1 for Out-of-Range moves and stores zone + successes', () => {
    const mon = makePokemon();
    const res = resolveTwoTurnTurn1Accuracy({
      accuracyInput: {
        attacker: mon,
        attackerSpecies: species,
        move: flyMove,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      twoTurnKind: 'out_of_range',
      zone: 'sky',
      round: 3,
      rng: ALWAYS_SUCCESS_RNG,
    });

    expect(res.hit).toBe(true);
    expect(res.chargingMove).toBeNull();
    expect(res.outOfRange?.zone).toBe('sky');
    expect(res.outOfRange?.accuracySuccesses).toBe(res.accuracyResult.netSuccesses);

    const turn2Acc = buildTurn2ReleaseAccuracyResult(res.outOfRange, flyMove);
    expect(turn2Acc?.hit).toBe(true);
    expect(turn2Acc?.netSuccesses).toBe(res.outOfRange?.accuracySuccesses);
  });

  it('returns null from buildTurn2ReleaseAccuracyResult for legacy saves without stored accuracySuccesses', () => {
    const legacyStored = {
      moveId: 'solarraggio',
      moveNameIt: 'Solarraggio',
      startedRound: 1,
    };
    expect(buildTurn2ReleaseAccuracyResult(legacyStored, solarBeam)).toBeNull();
  });
});

describe('arenaActionRules — 3. 3 HP/Round Healing Cap & Italian Move IDs (Corebook v3.0 pp. 77, 82)', () => {
  it('recognizes both Italian and English IDs for Sintesi and Crescita', () => {
    expect(isSintesiMove('sintesi')).toBe(true);
    expect(isSintesiMove('synthesis')).toBe(true);
    expect(isSintesiMove('riposo')).toBe(false);

    expect(isCrescitaMove('crescita')).toBe(true);
    expect(isCrescitaMove('growth')).toBe(true);
    expect(isCrescitaMove('danzaspada')).toBe(false);

    expect(resolveMoveHealAmount({ id: 'sintesi', healHp: 3 }, 'sunny')).toBe(5);
    expect(resolveMoveHealAmount({ id: 'sintesi', healHp: 3 }, 'rain')).toBe(1);
    expect(resolveMoveHealAmount({ id: 'sintesi', healHp: 3 }, 'none')).toBe(3);
    expect(resolveMoveHealAmount({ id: 'synthesis', healHp: 3 }, 'sunny')).toBe(5);

    expect(resolveCrescitaStatDelta('crescita', 1, 'sunny')).toBe(2);
    expect(resolveCrescitaStatDelta('crescita', 1, 'none')).toBe(1);
    expect(resolveCrescitaStatDelta('growth', 1, 'sunny')).toBe(2);
  });

  it('caps combined move healing, drain, and Shell Bell at 3 HP per round and increments battleHpHealedThisRound', () => {
    let mon = makePokemon({ currentHp: 2 });
    const maxHp = 12;

    // 1. Move heal requests 2 HP -> heals 2 HP (2/3 used)
    const moveHeal = resolveBattleHealWithCap({
      pokemon: mon,
      maxHp,
      requestedHealHp: 2,
      sourceLabelIt: 'Ripresa',
    });
    expect(moveHeal.appliedHealHp).toBe(2);
    expect(moveHeal.wasCapped).toBe(false);
    expect(moveHeal.updatedPokemon.currentHp).toBe(4);
    expect(moveHeal.updatedPokemon.battleHpHealedThisRound).toBe(2);
    mon = moveHeal.updatedPokemon;

    // 2. Drain requests 2 HP -> capped to 1 HP (3/3 used) with soft warning
    const drainHeal = resolveBattleHealWithCap({
      pokemon: mon,
      maxHp,
      requestedHealHp: 2,
      sourceLabelIt: 'Gigassorbimento',
    });
    expect(drainHeal.appliedHealHp).toBe(1);
    expect(drainHeal.wasCapped).toBe(true);
    expect(drainHeal.updatedPokemon.currentHp).toBe(5);
    expect(drainHeal.updatedPokemon.battleHpHealedThisRound).toBe(MAX_BATTLE_HEAL_PER_ROUND);
    expect(drainHeal.softWarningIt).toContain('Override Master');
    mon = drainHeal.updatedPokemon;

    // 3. Shell Bell requests 1 HP -> capped to 0 HP (already at 3/3)
    const shellBellHeal = resolveBattleHealWithCap({
      pokemon: mon,
      maxHp,
      requestedHealHp: 1,
      sourceLabelIt: 'Conchinella',
    });
    expect(shellBellHeal.appliedHealHp).toBe(0);
    expect(shellBellHeal.wasCapped).toBe(true);
    expect(shellBellHeal.updatedPokemon.currentHp).toBe(5);
    expect(shellBellHeal.updatedPokemon.battleHpHealedThisRound).toBe(3);

    // 4. End of round resets battleHpHealedThisRound cleanly without undefined keys
    const afterEor = resetRoundActionTrackers(shellBellHeal.updatedPokemon);
    expect('battleHpHealedThisRound' in afterEor).toBe(false);
    const nextRoundHeal = resolveBattleHealWithCap({
      pokemon: afterEor,
      maxHp,
      requestedHealHp: 3,
      sourceLabelIt: 'Sintesi',
    });
    expect(nextRoundHeal.appliedHealHp).toBe(3);
    expect(nextRoundHeal.updatedPokemon.battleHpHealedThisRound).toBe(3);
  });

  it('allows bypassing the 3 HP/Round cap via Master override or official exceptions', () => {
    const mon = makePokemon({ currentHp: 2, battleHpHealedThisRound: 3 });

    const overrideRes = resolveBattleHealWithCap({
      pokemon: mon,
      maxHp: 12,
      requestedHealHp: 3,
      sourceLabelIt: 'Sintesi',
      masterOverride: true,
    });
    expect(overrideRes.appliedHealHp).toBe(3);
    expect(overrideRes.wasCapped).toBe(false);
    expect(overrideRes.updatedPokemon.currentHp).toBe(5);
    expect(overrideRes.updatedPokemon.battleHpHealedThisRound).toBe(6);
    expect(overrideRes.softWarningIt).toContain('Override Master');

    const officialRes = resolveBattleHealWithCap({
      pokemon: mon,
      maxHp: 12,
      requestedHealHp: 5,
      sourceLabelIt: 'Pozione Max',
      isOfficialException: true,
    });
    expect(officialRes.appliedHealHp).toBe(5);
    expect(officialRes.wasCapped).toBe(false);
    expect(officialRes.softWarningIt).toBeUndefined();
  });

  it('blocks healing when healLockedUntilNextDay is active unless Master override is enabled', () => {
    const lockedMon = makePokemon({
      currentHp: 3,
      healLockedUntilNextDay: true,
    });

    const blocked = resolveBattleHealWithCap({
      pokemon: lockedMon,
      maxHp: 12,
      requestedHealHp: 3,
      sourceLabelIt: 'Baccacedro',
    });
    expect(blocked.appliedHealHp).toBe(0);
    expect(blocked.wasCapped).toBe(true);
    expect(blocked.blockedByNextDayHealLock).toBe(true);
    expect(blocked.updatedPokemon.currentHp).toBe(3);
    expect(blocked.softWarningIt).toContain('Pozione Max o Ricarica Totale');
    expect(blocked.softWarningIt).toContain('Override Master');

    const overridden = resolveBattleHealWithCap({
      pokemon: lockedMon,
      maxHp: 12,
      requestedHealHp: 3,
      sourceLabelIt: 'Baccacedro',
      masterOverride: true,
    });
    expect(overridden.appliedHealHp).toBe(3);
    expect(overridden.wasCapped).toBe(false);
    expect(overridden.overriddenByMaster).toBe(true);
    expect(overridden.updatedPokemon.currentHp).toBe(6);
    expect(overridden.updatedPokemon.battleHpHealedThisRound).toBe(3);
    expect(overridden.softWarningIt).toContain('Override Master');
  });
});

describe('arenaActionRules — 4. Per-Pokémon Additive Recharge Counter (Corebook v3.0 p. 84)', () => {
  const hyperBeam = makeMove({
    id: 'iper-raggio',
    nameIt: 'Iper Raggio',
    category: 'Special',
    power: 6,
    effectIt: 'Ricarica.',
  });

  it('stacks pendingRechargeActions across multiple successful uses in the same round', () => {
    let mon = makePokemon();

    const first = recordRechargeAction({
      pokemon: mon,
      move: hyperBeam,
      accuracySucceeded: true,
    });
    expect(first.triggered).toBe(true);
    expect(first.pendingRechargeActions).toBe(1);
    mon = first.updatedPokemon;

    const second = recordRechargeAction({
      pokemon: mon,
      move: hyperBeam,
      accuracySucceeded: true,
    });
    expect(second.triggered).toBe(true);
    expect(second.pendingRechargeActions).toBe(2);
    mon = second.updatedPokemon;

    const third = recordRechargeAction({
      pokemon: mon,
      move: hyperBeam,
      accuracySucceeded: true,
    });
    expect(third.triggered).toBe(true);
    expect(third.pendingRechargeActions).toBe(3);
    expect(third.updatedPokemon.pendingRechargeActions).toBe(3);
  });

  it('does NOT increment Recharge when missed, dodged, clashed, or used to clash', () => {
    const mon = makePokemon();

    expect(
      recordRechargeAction({
        pokemon: mon,
        move: hyperBeam,
        accuracySucceeded: false,
      }).triggered,
    ).toBe(false);

    expect(
      recordRechargeAction({
        pokemon: mon,
        move: hyperBeam,
        accuracySucceeded: true,
        wasDodged: true,
      }).triggered,
    ).toBe(false);

    expect(
      recordRechargeAction({
        pokemon: mon,
        move: hyperBeam,
        accuracySucceeded: true,
        wasClashed: true,
      }).triggered,
    ).toBe(false);

    expect(
      recordRechargeAction({
        pokemon: mon,
        move: hyperBeam,
        accuracySucceeded: true,
        usedToClash: true,
      }).triggered,
    ).toBe(false);
  });

  it('persists on PokemonInstance across switches and decrements 1 action at a time', () => {
    const mon = makePokemon({ pendingRechargeActions: 2 });

    // Simulated switch keeps pendingRechargeActions intact on the PokemonInstance
    const switchedOut = { ...mon, chargingMove: null, outOfRange: null };
    expect(getPendingRechargeActions(switchedOut)).toBe(2);

    const c1 = consumeRechargeAction(switchedOut);
    expect(c1.consumed).toBe(true);
    expect(c1.remaining).toBe(1);
    expect(c1.updatedPokemon.pendingRechargeActions).toBe(1);

    const c2 = consumeRechargeAction(c1.updatedPokemon);
    expect(c2.consumed).toBe(true);
    expect(c2.remaining).toBe(0);
    expect('pendingRechargeActions' in c2.updatedPokemon).toBe(false);

    // Master override clears all remaining Recharge actions at once
    const overridden = consumeRechargeAction(mon, { masterOverride: true });
    expect(overridden.remaining).toBe(0);
    expect('pendingRechargeActions' in overridden.updatedPokemon).toBe(false);
    expect(overridden.noteIt).toContain('Override Master');

    // Backward compatibility with legacy battlefield boolean
    expect(getPendingRechargeActions(makePokemon(), true)).toBe(1);
  });
});

describe('arenaActionRules — 5. Shield Reaction Accuracy & Cumulative Bassa Precisione 2 (Corebook v3.0 p. 86)', () => {
  const species = makeSpecies();
  const protectMove = makeMove({
    id: 'protect',
    nameIt: 'Protezione',
    category: 'Support',
    power: 0,
    accuracyAttributes: ['will'],
    accuracySkills: ['alert'],
    target: 'self',
    isShield: true,
    shieldReduction: 3,
    costsWillPoint: true,
  });

  it('rolls Accuracy and does NOT activate Shield or spend Will Point on miss', () => {
    const defender = makePokemon({ currentWill: 3 });

    const res = resolveShieldReaction({
      defender,
      defenderSpecies: species,
      shieldMove: protectMove,
      actionNumber: 1,
      defenseMode: 'videogame',
      rng: ALWAYS_FAIL_RNG,
    });

    expect(res.allowed).toBe(true);
    expect(res.succeeded).toBe(false);
    expect(res.shieldActive).toBe(false);
    expect(res.damageReduction).toBe(0);
    expect(res.willSpent).toBe(false);
    expect(res.updatedDefender.currentWill).toBe(3);
    expect(res.updatedDefender.shieldUsedThisRound).toBe(true);
    expect(res.updatedDefender.consecutiveShieldRounds).toBe(1);
  });

  it('activates Shield, spends Will Point on hit, and warns on a second Shield in the same round unless Master override', () => {
    const defender = makePokemon({ currentWill: 3 });

    const r1 = resolveShieldReaction({
      defender,
      defenderSpecies: species,
      shieldMove: protectMove,
      actionNumber: 1,
      defenseMode: 'videogame',
      rng: ALWAYS_SUCCESS_RNG,
    });

    expect(r1.allowed).toBe(true);
    expect(r1.succeeded).toBe(true);
    expect(r1.shieldActive).toBe(true);
    expect(r1.damageReduction).toBe(3);
    expect(r1.consecutivePenalty).toBe(0);
    expect(r1.willSpent).toBe(true);
    expect(r1.updatedDefender.currentWill).toBe(2);
    expect(r1.updatedDefender.shieldUsedThisRound).toBe(true);
    expect(r1.updatedDefender.consecutiveShieldRounds).toBe(1);

    // Second Shield in the same round -> soft warning & blocked without Master override
    const duplicate = resolveShieldReaction({
      defender: r1.updatedDefender,
      defenderSpecies: species,
      shieldMove: protectMove,
      actionNumber: 2,
      defenseMode: 'videogame',
      rng: ALWAYS_SUCCESS_RNG,
    });
    expect(duplicate.allowed).toBe(false);
    expect(duplicate.shieldActive).toBe(false);
    expect(duplicate.softWarningIt).toContain('massimo 1 Mossa Scudo per Round');

    // Second Shield with Master override -> allowed with warning
    const overridden = resolveShieldReaction({
      defender: r1.updatedDefender,
      defenderSpecies: species,
      shieldMove: protectMove,
      actionNumber: 2,
      defenseMode: 'videogame',
      masterOverride: true,
      rng: ALWAYS_SUCCESS_RNG,
    });
    expect(overridden.allowed).toBe(true);
    expect(overridden.succeeded).toBe(true);
    expect(overridden.softWarningIt).toContain('Override Master');
  });

  it('applies cumulative Bassa Precisione 2 across consecutive rounds and resets when skipped for a round', () => {
    let defender = makePokemon({ currentWill: 5 });

    // Round 1: penalty 0
    const round1 = resolveShieldReaction({
      defender,
      defenderSpecies: species,
      shieldMove: protectMove,
      actionNumber: 1,
      defenseMode: 'videogame',
      rng: ALWAYS_SUCCESS_RNG,
    });
    expect(round1.consecutivePenalty).toBe(0);
    expect(round1.accuracyResult?.breakdown.lowAccuracyPenalty).toBe(0);

    // End of Round 1 -> shieldUsedThisRound cleared, streak kept at 1
    defender = advanceShieldStreakAtEndOfRound(round1.updatedDefender);
    expect('shieldUsedThisRound' in defender).toBe(false);
    expect(defender.consecutiveShieldRounds).toBe(1);

    // Round 2: Bassa Precisione 2
    const round2 = resolveShieldReaction({
      defender,
      defenderSpecies: species,
      shieldMove: protectMove,
      actionNumber: 1,
      defenseMode: 'videogame',
      rng: ALWAYS_SUCCESS_RNG,
    });
    expect(round2.consecutivePenalty).toBe(SHIELD_CONSECUTIVE_LOW_ACCURACY_STEP);
    expect(round2.accuracyResult?.breakdown.lowAccuracyPenalty).toBe(2);

    // End of Round 2 -> streak kept at 2
    defender = advanceShieldStreakAtEndOfRound(round2.updatedDefender);
    expect(defender.consecutiveShieldRounds).toBe(2);

    // Round 3: cumulative Bassa Precisione 4
    const round3 = resolveShieldReaction({
      defender,
      defenderSpecies: species,
      shieldMove: protectMove,
      actionNumber: 1,
      defenseMode: 'videogame',
      rng: ALWAYS_SUCCESS_RNG,
    });
    expect(round3.consecutivePenalty).toBe(4);
    expect(round3.accuracyResult?.breakdown.lowAccuracyPenalty).toBe(4);

    // End of Round 3 -> streak kept at 3
    defender = advanceShieldStreakAtEndOfRound(round3.updatedDefender);
    expect(defender.consecutiveShieldRounds).toBe(3);

    // Round 4: defender SKIPS Shield -> End of Round 4 resets streak to 0!
    defender = advanceShieldStreakAtEndOfRound(defender);
    expect('consecutiveShieldRounds' in defender).toBe(false);
    expect('shieldUsedThisRound' in defender).toBe(false);

    // Round 5: penalty is back to 0!
    const round5 = resolveShieldReaction({
      defender,
      defenderSpecies: species,
      shieldMove: protectMove,
      actionNumber: 1,
      defenseMode: 'videogame',
      rng: ALWAYS_SUCCESS_RNG,
    });
    expect(round5.consecutivePenalty).toBe(0);
    expect(round5.accuracyResult?.breakdown.lowAccuracyPenalty).toBe(0);
  });

  it('blocks Shield reaction when defender is flinched [p. 89, p. 91] unless masterOverride is enabled', () => {
    const flinchedDefender = makePokemon({ flinched: true, currentWill: 5 });

    const blocked = resolveShieldReaction({
      defender: flinchedDefender,
      defenderSpecies: species,
      shieldMove: protectMove,
      actionNumber: 1,
      defenseMode: 'videogame',
      rng: ALWAYS_SUCCESS_RNG,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.shieldActive).toBe(false);
    expect(blocked.negatesAdditionalEffects).toBe(false);
    expect(blocked.softWarningIt).toContain('[p. 89, p. 91]');

    const overridden = resolveShieldReaction({
      defender: flinchedDefender,
      defenderSpecies: species,
      shieldMove: protectMove,
      actionNumber: 1,
      defenseMode: 'videogame',
      masterOverride: true,
      rng: ALWAYS_SUCCESS_RNG,
    });
    expect(overridden.allowed).toBe(true);
    expect(overridden.succeeded).toBe(true);
    expect(overridden.negatesAdditionalEffects).toBe(true);
    expect(overridden.softWarningIt).toContain('Override Master');
  });

  it('negates additional effects for protect, individua, bodyguard, truccodifesa, and reaction-scoped anticipo', () => {
    const normalIncoming = makeMove({ id: 'fulmine', nameIt: 'Fulmine' });
    const reactionIncoming = makeMove({
      id: 'attacco-rapido',
      nameIt: 'Attacco Rapido',
      reaction: 1,
    });
    const delayedReactionIncoming = makeMove({
      id: 'contrattacco',
      nameIt: 'Contrattacco',
      lateReaction: 1,
    });

    expect(doesShieldMoveNegateAdditionalEffects('protect', normalIncoming)).toBe(true);
    expect(doesShieldMoveNegateAdditionalEffects('individua', normalIncoming)).toBe(true);
    expect(doesShieldMoveNegateAdditionalEffects('bodyguard', normalIncoming)).toBe(true);
    expect(doesShieldMoveNegateAdditionalEffects('truccodifesa', normalIncoming)).toBe(true);
    expect(doesShieldMoveNegateAdditionalEffects('anticipo', normalIncoming)).toBe(false);
    expect(doesShieldMoveNegateAdditionalEffects('anticipo', reactionIncoming)).toBe(true);
    expect(doesShieldMoveNegateAdditionalEffects('anticipo', delayedReactionIncoming)).toBe(true);
    expect(doesShieldMoveNegateAdditionalEffects('scudo-reale', normalIncoming)).toBe(false);

    const truccodifesaMove = makeMove({
      id: 'truccodifesa',
      name: 'Crafty Shield',
      nameIt: 'Truccodifesa',
      isShield: true,
      shieldReduction: undefined,
    });
    const truccoRes = resolveShieldReaction({
      defender: makePokemon(),
      defenderSpecies: species,
      shieldMove: truccodifesaMove,
      incomingMove: normalIncoming,
      actionNumber: 1,
      defenseMode: 'videogame',
      rng: ALWAYS_SUCCESS_RNG,
    });
    expect(truccoRes.succeeded).toBe(true);
    expect(truccoRes.damageReduction).toBe(0);
    expect(truccoRes.negatesAdditionalEffects).toBe(true);

    const anticipoMove = makeMove({
      id: 'anticipo',
      name: 'Quick Guard',
      nameIt: 'Anticipo',
      isShield: true,
      shieldReduction: 3,
    });
    const anticipoVsNormal = resolveShieldReaction({
      defender: makePokemon(),
      defenderSpecies: species,
      shieldMove: anticipoMove,
      incomingMove: normalIncoming,
      actionNumber: 1,
      defenseMode: 'videogame',
      rng: ALWAYS_SUCCESS_RNG,
    });
    expect(anticipoVsNormal.succeeded).toBe(true);
    expect(anticipoVsNormal.negatesAdditionalEffects).toBe(false);

    const anticipoVsReaction = resolveShieldReaction({
      defender: makePokemon(),
      defenderSpecies: species,
      shieldMove: anticipoMove,
      incomingMove: reactionIncoming,
      actionNumber: 1,
      defenseMode: 'videogame',
      rng: ALWAYS_SUCCESS_RNG,
    });
    expect(anticipoVsReaction.succeeded).toBe(true);
    expect(anticipoVsReaction.negatesAdditionalEffects).toBe(true);

    expect(
      doesReactionSummaryNegateAdditionalEffects('Bodyguard (−3 danni) • Nega effetti agg.'),
    ).toBe(true);
    expect(
      doesReactionSummaryNegateAdditionalEffects('Scudo Reale (−3 danni)'),
    ).toBe(false);
  });
});

describe('6. Disabled Move Check (Corebook v3.0 ITA [p. 89])', () => {
  const thunderbolt = makeMove({ id: 'fulmine', nameIt: 'Fulmine' });
  const quickAttack = makeMove({ id: 'attacco-rapido', nameIt: 'Attacco Rapido' });

  it('blocks a move matching disabledMoveId unless masterOverride is enabled, while keeping legacy disabled entries safe', () => {
    const disabledMon = makePokemon({
      statuses: [
        {
          id: 'disabled',
          roundsElapsed: 0,
          treatmentSuccesses: 0,
          disabledMoveId: 'fulmine',
        },
      ],
    });
    expect(getDisabledMoveId(disabledMon)).toBe('fulmine');

    const blocked = checkDisabledMoveRestriction({
      pokemon: disabledMon,
      move: thunderbolt,
    });
    expect(blocked.isDisabled).toBe(true);
    expect(blocked.allowed).toBe(false);
    expect(blocked.overriddenByMaster).toBe(false);
    expect(blocked.softWarningIt).toContain('[p. 89]');

    const otherMove = checkDisabledMoveRestriction({
      pokemon: disabledMon,
      move: quickAttack,
    });
    expect(otherMove.isDisabled).toBe(false);
    expect(otherMove.allowed).toBe(true);

    const overridden = checkDisabledMoveRestriction({
      pokemon: disabledMon,
      move: thunderbolt,
      masterOverride: true,
    });
    expect(overridden.isDisabled).toBe(true);
    expect(overridden.allowed).toBe(true);
    expect(overridden.overriddenByMaster).toBe(true);
    expect(overridden.softWarningIt).toContain('Override Master');

    // Backward compatibility: legacy disabled status without disabledMoveId does not lock moves
    const legacyDisabledMon = makePokemon({
      statuses: [{ id: 'disabled', roundsElapsed: 1, treatmentSuccesses: 0 }],
    });
    expect(getDisabledMoveId(legacyDisabledMon)).toBeNull();
    const legacyRes = checkDisabledMoveRestriction({
      pokemon: legacyDisabledMon,
      move: thunderbolt,
    });
    expect(legacyRes.isDisabled).toBe(false);
    expect(legacyRes.allowed).toBe(true);
  });
});
