import { describe, expect, it } from 'vitest';
import {
  advanceIceFaceEndOfRound,
  canStealItemWithFrisk,
  canUseMoveAsPriorityReaction,
  checkStatusImmunityByAbility,
  createBattleResolutionContext,
  detectEntryAbilityPrompt,
  getDefenderEffectiveAbilityForAttack,
  getEffectiveAbilityId,
  isAbilitySuppressedByNeutralizingGas,
  isComatoseAbilityActive,
  isDamageImmunityBypassAbility,
  isFullEffectBypassAbility,
  isImmuneToIndirectDamage,
  isImmuneToPowderMove,
  lockStanceForRound,
  normalizeAbilityId,
  resolveEntryAbilityApplication,
  resolveExtremeWeatherOnSwitchOut,
  resolveIceFaceShieldDamage,
  resolvePostRollAbilityDamageModifiers,
  resolveStanceChangeBeforeMove,
  resolveStatChangeWithAbilities,
  shouldRestoreIceFace,
  type AbilityFieldContext,
  type AbilityTrackedPokemon,
  type ExtremeWeatherBattlefieldState,
} from '../abilities';
import {
  hasEffectiveSleepStatus,
  hasSleepActionPenalty,
  inflictStatus,
  processEndOfRoundStatuses,
  resolveContactStatusAbilities,
  rollStatusRecovery,
} from '../statuses';
import {
  applyDamageToPokemon,
  calculateDamagePool,
  resolveDamageRollWithDice,
  resolveEntryHazardsOnSwitch,
  resolveOneHpSurvival,
  resolvePostMoveEffects,
  resolveReaction,
} from '../combat';
import { getEnvChallengeEntryDamage } from '../environment';
import { doesMoveBypassSubstitute } from '../moveFormulas';
import { calculateDerivedStats } from '../ranks';
import { BASE_WEATHER_ROUNDS } from '../weather';
import { resolveCombatHitResolutionState } from '../../services/roomHelpers/combat';
import {
  applyEntryAbilityPromptInArena,
  applyStatDeltaMapWithAbilities,
  cleanPokemonOnSwitchOut,
} from '../../services/roomHelpers/combatAbilities';
import type {
  ArenaState,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../../types';

function mkMon(overrides: Partial<AbilityTrackedPokemon> = {}): AbilityTrackedPokemon {
  return {
    instanceId: 'mon-1',
    speciesId: 'test',
    nickname: 'TestMon',
    rank: 'standard',
    abilityId: 'nessuna',
    nature: 'Seria',
    attributes: { strength: 3, dexterity: 3, vitality: 3, special: 3, insight: 3 },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: { brawl: 2, channel: 2, clash: 1, evasion: 1, alert: 1 },
    currentHp: 8,
    currentWill: 4,
    trainingPoints: 0,
    happiness: 3,
    loyalty: 3,
    knownMoveIds: [],
    statuses: [],
    ...overrides,
  };
}

function mkSpecies(types: PokemonSpecies['types'] = ['Normal'], baseHp = 5): PokemonSpecies {
  return {
    id: 'test-species',
    dexNumber: 1,
    name: 'TestSpecies',
    types,
    baseHp,
    limits: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['nessuna'],
    learnset: [],
  } as unknown as PokemonSpecies;
}

function mkMove(overrides: Partial<MoveData> = {}): MoveData {
  return {
    id: 'azione',
    name: 'Tackle',
    nameIt: 'Azione',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    damageAttributes: ['strength'],
    target: 'single',
    effectIt: '',
    ...overrides,
  };
}

function mkArena(overrides: Partial<ArenaState> = {}): ArenaState {
  return {
    attackerId: 'p1:mon-1',
    defenderId: 'wild:mon-2',
    round: 1,
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: {},
    defenderModifiers: {},
    combatLog: [],
    ...overrides,
  };
}

describe('Corebook v3.0 Ability Field Context & Round Hooks', () => {
  describe('Requirement 1: Accendilotta (Stance Change) start-of-round forme lock', () => {
    it('locks forme at round start, warns on mismatched move categories without mid-round toggling, and honors Master override', () => {
      const aegislash = mkMon({
        nickname: 'Aegislash',
        abilityId: 'accendilotta',
        bladeFormeActive: false,
      });

      const lockedBlade = lockStanceForRound(aegislash, true, 1);
      expect(lockedBlade.updatedPokemon.bladeFormeActive).toBe(true);
      expect(lockedBlade.updatedPokemon.stanceLockedRound).toBe(1);
      expect(lockedBlade.logText).toContain('Forma Spada');

      // In Blade Forme: Physical & Special allowed, Support warns and does NOT toggle
      const physRes = resolveStanceChangeBeforeMove(
        lockedBlade.updatedPokemon,
        mkMove({ id: 'spadasolenne', nameIt: 'Spadasolenne', category: 'Physical' }),
        { currentRound: 1 },
      );
      expect(physRes.allowed).toBe(true);
      expect(physRes.changed).toBe(false);
      expect(physRes.mismatched).toBe(false);

      const specRes = resolveStanceChangeBeforeMove(
        lockedBlade.updatedPokemon,
        mkMove({ id: 'palla-ombra', nameIt: 'Palla Ombra', category: 'Special' }),
        { currentRound: 1 },
      );
      expect(specRes.allowed).toBe(true);
      expect(specRes.changed).toBe(false);

      const supportMismatch = resolveStanceChangeBeforeMove(
        lockedBlade.updatedPokemon,
        mkMove({ id: 'scudo-reale', nameIt: 'Scudo Reale', category: 'Support' }),
        { currentRound: 1 },
      );
      expect(supportMismatch.allowed).toBe(false);
      expect(supportMismatch.changed).toBe(false);
      expect(supportMismatch.nextBladeFormeActive).toBe(true);
      expect(supportMismatch.mismatched).toBe(true);
      expect(supportMismatch.warningIt).toContain('Forma Spada');

      // Master override allows mismatched move while preserving forme
      const overrideRes = resolveStanceChangeBeforeMove(
        lockedBlade.updatedPokemon,
        mkMove({ id: 'scudo-reale', nameIt: 'Scudo Reale', category: 'Support' }),
        { currentRound: 1, masterOverride: true },
      );
      expect(overrideRes.allowed).toBe(true);
      expect(overrideRes.overriddenByMaster).toBe(true);
      expect(overrideRes.changed).toBe(false);
      expect(overrideRes.nextBladeFormeActive).toBe(true);

      // In Shield Forme: Support allowed, Physical/Special warns and does NOT toggle
      const lockedShield = lockStanceForRound(aegislash, false, 2);
      const shieldSupport = resolveStanceChangeBeforeMove(
        lockedShield.updatedPokemon,
        mkMove({ id: 'scudo-reale', nameIt: 'Scudo Reale', category: 'Support' }),
        { currentRound: 2 },
      );
      expect(shieldSupport.allowed).toBe(true);
      expect(shieldSupport.changed).toBe(false);

      const shieldPhysMismatch = resolveStanceChangeBeforeMove(
        lockedShield.updatedPokemon,
        mkMove({ id: 'metaltestata', nameIt: 'Metaltestata', category: 'Physical' }),
        { currentRound: 2 },
      );
      expect(shieldPhysMismatch.allowed).toBe(false);
      expect(shieldPhysMismatch.changed).toBe(false);
      expect(shieldPhysMismatch.nextBladeFormeActive).toBe(false);
      expect(shieldPhysMismatch.warningIt).toContain('Forma Scudo');

      // Room helper preserves forme and logs soft warning
      const hitRes = resolveCombatHitResolutionState({
        arena: mkArena({ round: 2 }),
        weather: 'none',
        payload: {
          attackerPokemon: lockedShield.updatedPokemon,
          move: mkMove({ id: 'metaltestata', nameIt: 'Metaltestata', category: 'Physical' }),
        },
      });
      expect(hitRes.attackerPokemon?.bladeFormeActive).toBe(false);
      expect(hitRes.nextArena.combatLog.some((e) => e.text.includes('Forma Scudo'))).toBe(true);

      // Switch-out clears stanceLockedRound and bladeFormeActive
      const cleaned = cleanPokemonOnSwitchOut(
        lockedBlade.updatedPokemon,
      ) as AbilityTrackedPokemon;
      expect(cleaned.stanceLockedRound).toBeUndefined();
      expect(cleaned.bladeFormeActive).toBeUndefined();
    });
  });

  describe('Requirement 2: Gelofaccia (Ice Face) full-round Hail/Snow recovery', () => {
    it('does not restore immediately on weather activation or on 1-HP chip damage, and restores only at end of round when broken under hail/snow', () => {
      const brokenEiscue = mkMon({
        nickname: 'Eiscue',
        abilityId: 'gelofaccia',
        iceFaceBroken: true,
        iceFaceHp: 0,
      });
      const chippedEiscue = mkMon({
        nickname: 'Eiscue',
        abilityId: 'gelofaccia',
        iceFaceBroken: false,
        iceFaceHp: 1,
      });

      // Immediate check without full round completed -> false
      expect(shouldRestoreIceFace(brokenEiscue, 'hail')).toBe(false);
      expect(shouldRestoreIceFace(brokenEiscue, 'snow')).toBe(false);

      // Partial 1-HP chip damage -> never restores even after full round
      expect(
        shouldRestoreIceFace(chippedEiscue, 'hail', { completedFullRoundInWeather: true }),
      ).toBe(false);
      expect(
        shouldRestoreIceFace(
          { ...chippedEiscue, iceFaceHailRounds: 1 },
          'snow',
        ),
      ).toBe(false);

      // Full round completed under hail or snow -> true
      expect(
        shouldRestoreIceFace(brokenEiscue, 'hail', { completedFullRoundInWeather: true }),
      ).toBe(true);
      expect(
        shouldRestoreIceFace({ ...brokenEiscue, iceFaceHailRounds: 1 }, 'snow'),
      ).toBe(true);
      expect(
        shouldRestoreIceFace(brokenEiscue, 'sunny', { completedFullRoundInWeather: true }),
      ).toBe(false);

      // Immediate weather activation in resolveCombatHitResolutionState does NOT restore Ice Face
      const immediateHail = resolveCombatHitResolutionState({
        arena: mkArena(),
        weather: 'none',
        payload: { defenderPokemon: brokenEiscue, weather: 'hail' },
      });
      expect(immediateHail.defenderPokemon?.iceFaceBroken).toBe(true);
      expect(immediateHail.defenderPokemon?.iceFaceHp).toBe(0);

      // Immediate entry weather activation in applyEntryAbilityPromptInArena does NOT restore Ice Face
      const snowPrompt = detectEntryAbilityPrompt({
        combatantRefId: 'p1:abomasnow',
        pokemonId: 'abomasnow',
        pokemonName: 'Abomasnow',
        side: 'attacker',
        abilityId: 'scendineve',
        currentWeather: 'none',
      })!;
      const entryRes = applyEntryAbilityPromptInArena({
        arena: mkArena({ pendingEntryAbilities: [snowPrompt] }),
        weather: 'none',
        promptId: snowPrompt.id,
        options: { opponentPokemon: brokenEiscue },
      });
      expect(entryRes.nextWeather).toBe('hail');
      expect(entryRes.updatedOpponentPokemon?.iceFaceBroken).toBe(true);
      expect(entryRes.updatedOpponentPokemon?.iceFaceHp).toBe(0);

      // End-of-round on break round does NOT restore yet; completing one full round under hail or snow restores to 2 shield HP
      const eorHailBreakRound = processEndOfRoundStatuses(
        brokenEiscue,
        mkSpecies(['Ice']),
        'videogame',
        { weather: 'hail' },
      );
      expect(eorHailBreakRound.updatedPokemon.iceFaceBroken).toBe(true);
      expect(eorHailBreakRound.updatedPokemon.iceFaceHailRounds).toBe(1);

      const eorHail = processEndOfRoundStatuses(
        eorHailBreakRound.updatedPokemon,
        mkSpecies(['Ice']),
        'videogame',
        { weather: 'hail' },
      );
      expect(eorHail.updatedPokemon.iceFaceBroken).toBe(false);
      expect(eorHail.updatedPokemon.iceFaceHp).toBe(2);
      expect(eorHail.events.some((e) => e.includes('Gelofaccia ripristinata'))).toBe(true);

      const eorSnowTick1 = advanceIceFaceEndOfRound(brokenEiscue, 'snow');
      expect(eorSnowTick1.restored).toBe(false);
      const eorSnow = advanceIceFaceEndOfRound(eorSnowTick1.updatedPokemon, 'snow');
      expect(eorSnow.restored).toBe(true);
      expect(eorSnow.updatedPokemon.iceFaceBroken).toBe(false);
      expect(eorSnow.updatedPokemon.iceFaceHp).toBe(2);

      // End-of-round under hail does NOT heal 1-HP chipped Ice Face
      const eorChipped = processEndOfRoundStatuses(
        chippedEiscue,
        mkSpecies(['Ice']),
        'videogame',
        { weather: 'hail' },
      );
      expect(eorChipped.updatedPokemon.iceFaceHp).toBe(1);
      expect(eorChipped.updatedPokemon.iceFaceBroken).toBe(false);

      // End-of-round under sunny does NOT restore broken Eiscue
      const eorSunny = processEndOfRoundStatuses(
        brokenEiscue,
        mkSpecies(['Ice']),
        'videogame',
        { weather: 'sunny' },
      );
      expect(eorSunny.updatedPokemon.iceFaceBroken).toBe(true);
    });
  });

  describe('Requirement 3: Spettroguardia (Shadow Shield) full-HP -2 damage reduction & unignorable', () => {
    it('reduces Physical and Special damage by 2 at full HP and resists Mold Breaker, Teravolt, Turboblaze, and Gas Reagente', () => {
      const lunala = mkMon({ nickname: 'Lunala', abilityId: 'spettroguardia', currentHp: 10 });
      const lunalaEn = mkMon({ nickname: 'LunalaEN', abilityId: 'shadow-shield', currentHp: 10 });

      const physFull = resolvePostRollAbilityDamageModifiers({
        defender: lunala,
        moveCategory: 'Physical',
        effectiveMoveType: 'Dark',
        defenderCurrentHp: 10,
        defenderMaxHp: 10,
      });
      expect(physFull.delta).toBe(-2);
      expect(physFull.tags).toContain('(−2 Spettroguardia)');

      const specFull = resolvePostRollAbilityDamageModifiers({
        defender: lunalaEn,
        moveCategory: 'Special',
        effectiveMoveType: 'Ghost',
        defenderCurrentHp: 10,
        defenderMaxHp: 10,
      });
      expect(specFull.delta).toBe(-2);

      // Not at full HP -> no reduction
      const damaged = resolvePostRollAbilityDamageModifiers({
        defender: lunala,
        moveCategory: 'Special',
        effectiveMoveType: 'Ghost',
        defenderCurrentHp: 9,
        defenderMaxHp: 10,
      });
      expect(damaged.delta).toBe(0);

      // Unignorable by Rompiforma, Teravolt, Piroturbina (Mold Breaker family)
      for (const bypasser of ['rompiforma', 'teravolt', 'piroturbina']) {
        const res = resolvePostRollAbilityDamageModifiers({
          attacker: bypasser,
          defender: lunala,
          moveCategory: 'Physical',
          effectiveMoveType: 'Dark',
          defenderCurrentHp: 10,
          defenderMaxHp: 10,
          fieldContext: { opponents: [bypasser] },
        });
        expect(res.delta).toBe(-2);
      }

      // Suppressed by Gas Reagente (Neutralizing Gas suppresses all abilities except itself)
      const suppressedByGas = resolvePostRollAbilityDamageModifiers({
        attacker: 'gas-reagente',
        defender: lunala,
        moveCategory: 'Physical',
        effectiveMoveType: 'Dark',
        defenderCurrentHp: 10,
        defenderMaxHp: 10,
        fieldContext: { opponents: ['gas-reagente'] },
      });
      expect(suppressedByGas.delta).toBe(0);
    });
  });

  describe('Requirement 4: Six status-immunity abilities & ally-aura checks in 1v1 and 2v2', () => {
    const normalSpecies = mkSpecies(['Normal']);

    it('Fogliamanto blocks new statuses under Sunny/Harsh Sunlight while keeping preexisting statuses intact', () => {
      const leafeon = mkMon({
        nickname: 'Leafeon',
        abilityId: 'fogliamanto',
        statuses: [{ id: 'poison', roundsElapsed: 1, treatmentSuccesses: 0 }],
      });

      const blockedSun = inflictStatus(leafeon, normalSpecies, 'paralysis', {
        weather: 'sunny',
      });
      expect(blockedSun.applied).toBe(false);
      expect(blockedSun.updatedPokemon.statuses.some((s) => s.id === 'poison')).toBe(true);

      const blockedHarsh = inflictStatus(leafeon, normalSpecies, 'confusion', {
        fieldContext: { weather: 'harsh-sunlight' },
      });
      expect(blockedHarsh.applied).toBe(false);

      const allowedRain = inflictStatus(leafeon, normalSpecies, 'paralysis', {
        weather: 'rain',
      });
      expect(allowedRain.applied).toBe(true);
    });

    it('Termoscambio blocks burn1, burn2, and burn3', () => {
      const baxcalibur = mkMon({ nickname: 'Baxcalibur', abilityId: 'termoscambio' });
      for (const burn of ['burn1', 'burn2', 'burn3'] as const) {
        expect(checkStatusImmunityByAbility(baxcalibur, burn).immune).toBe(true);
        expect(inflictStatus(baxcalibur, normalSpecies, burn).applied).toBe(false);
      }
      expect(inflictStatus(baxcalibur, normalSpecies, 'paralysis').applied).toBe(true);
    });

    it('Indifferenza blocks infatuation', () => {
      const slowbro = mkMon({ nickname: 'Slowbro', abilityId: 'indifferenza' });
      expect(checkStatusImmunityByAbility(slowbro, 'infatuation').immune).toBe(true);
      expect(checkStatusImmunityByAbility(slowbro, 'attract').immune).toBe(true);
      expect(inflictStatus(slowbro, normalSpecies, 'infatuation').applied).toBe(false);
    });

    it('Aromavelo protects self and active allies from infatuation and mental lock effects', () => {
      const aromatisse = mkMon({ nickname: 'Aromatisse', abilityId: 'aromavelo' });
      const ally = mkMon({ nickname: 'Ally', abilityId: 'nessuna' });
      const ctx: AbilityFieldContext = { allies: [aromatisse] };

      const blockedEffects = [
        'infatuation',
        'disabled',
        'taunt',
        'torment',
        'spite',
        'attract',
        'disable',
        'encore',
        'heal-block',
      ] as const;

      for (const effect of blockedEffects) {
        expect(checkStatusImmunityByAbility(aromatisse, effect).immune).toBe(true);
        const allyRes = checkStatusImmunityByAbility(ally, effect, { fieldContext: ctx });
        expect(allyRes.immune).toBe(true);
        expect(allyRes.grantedByAlly).toBe(true);
      }

      // Via inflictStatus in 2v2
      expect(
        inflictStatus(ally, normalSpecies, 'infatuation', { fieldContext: ctx }).applied,
      ).toBe(false);
      expect(
        inflictStatus(ally, normalSpecies, 'disabled', { fieldContext: ctx }).applied,
      ).toBe(false);
    });

    it('Fiorvelo protects self and active allies from non-self-inflicted status problems and stat drops', () => {
      const florges = mkMon({ nickname: 'Florges', abilityId: 'fiorvelo' });
      const ally = mkMon({ nickname: 'Ally', abilityId: 'nessuna' });
      const ctx: AbilityFieldContext = { allies: [florges] };

      // Status immunity for self & ally when opponent-inflicted
      expect(inflictStatus(florges, normalSpecies, 'paralysis').applied).toBe(false);
      expect(
        inflictStatus(ally, normalSpecies, 'burn1', { fieldContext: ctx }).applied,
      ).toBe(false);

      // Self-inflicted status problem is NOT blocked
      expect(
        inflictStatus(ally, normalSpecies, 'burn1', {
          fieldContext: ctx,
          isSelfInflicted: true,
        }).applied,
      ).toBe(true);

      // Stat drops blocked for self & ally when opponent-inflicted
      expect(
        resolveStatChangeWithAbilities({
          target: florges,
          stat: 'defense',
          delta: -1,
          isSelfInflicted: false,
        }).blocked,
      ).toBe(true);

      expect(
        resolveStatChangeWithAbilities({
          target: ally,
          stat: 'strength',
          delta: -1,
          isSelfInflicted: false,
          fieldContext: ctx,
        }).blocked,
      ).toBe(true);

      // Self-inflicted stat drop is NOT blocked
      expect(
        resolveStatChangeWithAbilities({
          target: ally,
          stat: 'defense',
          delta: -1,
          isSelfInflicted: true,
          fieldContext: ctx,
        }).blocked,
      ).toBe(false);
    });

    it('Sonno Assoluto treats holder as always asleep without penalties and immune to all other statuses', () => {
      const komala = mkMon({ nickname: 'Komala', abilityId: 'sonno-assoluto' });
      expect(isComatoseAbilityActive(komala)).toBe(true);
      expect(hasEffectiveSleepStatus(komala)).toBe(true);
      expect(hasSleepActionPenalty(komala)).toBe(false);

      const wakeCheck = rollStatusRecovery(komala, 'sleep');
      expect(wakeCheck.actsNormallyThisRound).toBe(true);
      expect(wakeCheck.cured).toBe(false);

      for (const st of ['burn1', 'paralysis', 'poison', 'sleep', 'confusion', 'frozen', 'infatuation'] as const) {
        expect(inflictStatus(komala, normalSpecies, st).applied).toBe(false);
      }
    });

    it('Dolcevelo and Pastelvelo extend to active allies in 2v2 AbilityFieldContext', () => {
      const slurpuff = mkMon({ nickname: 'Slurpuff', abilityId: 'dolcevelo' });
      const ponytaG = mkMon({ nickname: 'Ponyta', abilityId: 'pastelvelo' });
      const ally = mkMon({ nickname: 'Ally', abilityId: 'nessuna' });

      // Without ally context -> vulnerable
      expect(inflictStatus(ally, normalSpecies, 'sleep').applied).toBe(true);
      expect(inflictStatus(ally, normalSpecies, 'poison').applied).toBe(true);

      // With Dolcevelo ally -> immune to Sleep
      const sleepRes = checkStatusImmunityByAbility(ally, 'sleep', {
        fieldContext: { allies: [slurpuff] },
      });
      expect(sleepRes.immune).toBe(true);
      expect(sleepRes.grantedByAlly).toBe(true);
      expect(
        inflictStatus(ally, normalSpecies, 'sleep', {
          fieldContext: { allies: [slurpuff] },
        }).applied,
      ).toBe(false);

      // With Pastelvelo ally -> immune to Poison & Badly Poisoned
      const poisonRes = checkStatusImmunityByAbility(ally, 'badlyPoisoned', {
        fieldContext: { allies: [ponytaG] },
      });
      expect(poisonRes.immune).toBe(true);
      expect(poisonRes.grantedByAlly).toBe(true);
      expect(
        inflictStatus(ally, normalSpecies, 'poison', {
          fieldContext: { allies: [ponytaG] },
        }).applied,
      ).toBe(false);
    });
  });

  describe('Requirement 5: Indagine (Frisk) optional item theft', () => {
    it('reveals and optionally steals opponent held item when empty-handed, respecting Antifurto and unstealable items', () => {
      const banette = mkMon({ nickname: 'Banette', abilityId: 'indagine' });
      const target = mkMon({
        instanceId: 'mon-2',
        nickname: 'Snorlax',
        abilityId: 'grassospesso',
        heldItem: 'avanzi',
      });

      const prompt = detectEntryAbilityPrompt({
        combatantRefId: 'p1:mon-1',
        pokemonId: banette.instanceId,
        pokemonName: banette.nickname,
        side: 'attacker',
        abilityId: 'indagine',
        opponentHeldItem: target.heldItem,
        opponentAbilityId: target.abilityId,
      })!;
      expect(prompt.revealedItemId).toBe('avanzi');
      expect(prompt.infoOnly).toBe(false);

      // Reveal-only by default (stealItem not enabled)
      const revealOnly = resolveEntryAbilityApplication(prompt, {
        actor: banette,
        opponent: target,
      });
      expect(revealOnly.revealedItemId).toBe('avanzi');
      expect(revealOnly.stolenItemId).toBeUndefined();

      // Optional steal succeeds when empty-handed
      const stolen = resolveEntryAbilityApplication(prompt, {
        actor: banette,
        opponent: target,
        stealItem: true,
      });
      expect(stolen.stolenItemId).toBe('avanzi');
      expect(stolen.updatedActor?.heldItem).toBe('avanzi');
      expect(stolen.updatedOpponent?.heldItem).toBeUndefined();

      // Blocked when actor already holds an item
      const holdingActor = { ...banette, heldItem: 'baccacedro' };
      const blockedFullHands = resolveEntryAbilityApplication(prompt, {
        actor: holdingActor,
        opponent: target,
        stealItem: true,
      });
      expect(blockedFullHands.stolenItemId).toBeUndefined();

      // Blocked by Antifurto (Sticky Hold)
      expect(canStealItemWithFrisk('avanzi', 'antifurto').canSteal).toBe(false);
      const stickyTarget = { ...target, abilityId: 'sticky-hold' };
      const blockedSticky = resolveEntryAbilityApplication(prompt, {
        actor: banette,
        opponent: stickyTarget,
        stealItem: true,
      });
      expect(blockedSticky.stolenItemId).toBeUndefined();

      // Blocked for unstealable Mega Stones / Z-Crystals
      expect(canStealItemWithFrisk('charizardite-megapietra').canSteal).toBe(false);
      expect(canStealItemWithFrisk('pirium-z').canSteal).toBe(false);

      // Arena integration with stealItem: true
      const arenaRes = applyEntryAbilityPromptInArena({
        arena: mkArena({ pendingEntryAbilities: [prompt] }),
        weather: 'none',
        promptId: prompt.id,
        options: {
          actorPokemon: banette,
          opponentPokemon: target,
          stealItem: true,
        },
      });
      expect(arenaRes.updatedActorPokemon?.heldItem).toBe('avanzi');
      expect(arenaRes.updatedOpponentPokemon?.heldItem).toBeUndefined();
    });
  });

  describe('Requirement 6: Pettinfuori, Agonismo, Tenacia, and Gas Reagente', () => {
    it('Pettinfuori blocks both opponent-inflicted and self-inflicted Defense drops', () => {
      const pidgeot = mkMon({ nickname: 'Pidgeot', abilityId: 'pettinfuori' });

      expect(
        resolveStatChangeWithAbilities({
          target: pidgeot,
          stat: 'defense',
          delta: -1,
          isSelfInflicted: false,
        }).blocked,
      ).toBe(true);

      expect(
        resolveStatChangeWithAbilities({
          target: pidgeot,
          stat: 'defense',
          delta: -1,
          isSelfInflicted: true,
        }).blocked,
      ).toBe(true);
    });

    it('Agonismo (+2 Strength) and Tenacia (+2 Special) trigger once per battle', () => {
      const bisharp = mkMon({ nickname: 'Bisharp', abilityId: 'agonismo' });
      const firstDefiant = resolveStatChangeWithAbilities({
        target: bisharp,
        stat: 'defense',
        delta: -1,
        isSelfInflicted: true,
      });
      expect(firstDefiant.blocked).toBe(false);
      expect(firstDefiant.reactiveStatBoost).toEqual({
        stat: 'strength',
        delta: 2,
        abilityId: 'agonismo',
        markFlag: 'defiantTriggered',
      });

      const secondDefiant = resolveStatChangeWithAbilities({
        target: { ...bisharp, defiantTriggered: true },
        stat: 'defense',
        delta: -1,
        isSelfInflicted: false,
      });
      expect(secondDefiant.reactiveStatBoost).toBeUndefined();

      const milotic = mkMon({ nickname: 'Milotic', abilityId: 'tenacia' });
      // Self-inflicted drop does NOT trigger Tenacia
      const selfDrop = resolveStatChangeWithAbilities({
        target: milotic,
        stat: 'special',
        delta: -1,
        isSelfInflicted: true,
      });
      expect(selfDrop.reactiveStatBoost).toBeUndefined();

      // First opponent drop triggers Tenacia (+2 Special)
      const firstComp = resolveStatChangeWithAbilities({
        target: milotic,
        stat: 'strength',
        delta: -1,
        isSelfInflicted: false,
      });
      expect(firstComp.reactiveStatBoost).toEqual({
        stat: 'special',
        delta: 2,
        abilityId: 'tenacia',
        markFlag: 'competitiveTriggered',
      });

      // Second opponent drop does NOT re-trigger
      const secondComp = resolveStatChangeWithAbilities({
        target: { ...milotic, competitiveTriggered: true },
        stat: 'defense',
        delta: -1,
        isSelfInflicted: false,
      });
      expect(secondComp.reactiveStatBoost).toBeUndefined();

      // applyStatDeltaMapWithAbilities applies reactive boost and marks once-per-battle flag
      const logs: string[] = [];
      const trackedBisharp = mkMon({ nickname: 'Bisharp', abilityId: 'agonismo' });
      const arenaAfter1 = applyStatDeltaMapWithAbilities({
        arena: mkArena(),
        targetSide: 'defender',
        targetPokemon: trackedBisharp,
        changes: { defense: -1 },
        isSelfInflicted: false,
        logs,
      });
      expect(arenaAfter1.defenderModifiers.defense).toBe(-1);
      expect(arenaAfter1.defenderModifiers.strength).toBe(2);
      expect(trackedBisharp.defiantTriggered).toBe(true);
    });

    it('Gas Reagente suppresses active opposing abilities including Mold-Breaker-unignorable ones', () => {
      const weezing = mkMon({ nickname: 'Weezing', abilityId: 'gas-reagente' });
      const furfrou = mkMon({ nickname: 'Furfrou', abilityId: 'foltopelo' });
      const lunala = mkMon({ nickname: 'Lunala', abilityId: 'spettroguardia' });
      const fieldWithGas: AbilityFieldContext = { opponents: [weezing] };

      expect(getEffectiveAbilityId(furfrou, fieldWithGas)).toBe('');
      expect(getEffectiveAbilityId(lunala, fieldWithGas)).toBe('');
      expect(getEffectiveAbilityId(weezing, fieldWithGas)).toBe('gas-reagente');

      expect(
        getDefenderEffectiveAbilityForAttack(weezing, furfrou, 'full-effect'),
      ).toBe('');
      expect(
        getDefenderEffectiveAbilityForAttack(weezing, lunala, 'full-effect'),
      ).toBe('');
      expect(
        resolvePostRollAbilityDamageModifiers({
          defender: furfrou,
          moveCategory: 'Physical',
          effectiveMoveType: 'Normal',
          fieldContext: fieldWithGas,
        }).delta,
      ).toBe(0);

      // Ally aura (Dolcevelo) is suppressed while opposing Gas Reagente is on field
      const slurpuff = mkMon({ nickname: 'Slurpuff', abilityId: 'dolcevelo' });
      const ally = mkMon({ nickname: 'Ally', abilityId: 'nessuna' });
      expect(
        checkStatusImmunityByAbility(ally, 'sleep', {
          fieldContext: { allies: [slurpuff], opponents: [weezing] },
        }).immune,
      ).toBe(false);
    });

    it('isAbilitySuppressedByNeutralizingGas handles standard abilities, self-exemption, Mold-Breaker-unignorable abilities, and empty opponents', () => {
      const weezing = mkMon({ nickname: 'Weezing', abilityId: 'gas-reagente' });
      const weezingEn = mkMon({
        nickname: 'WeezingEN',
        abilityId: 'neutralizing-gas',
      });
      const copiedGas = mkMon({
        nickname: 'Gardevoir',
        abilityId: 'traccia',
        volatileAbilityId: 'gas-reagente',
      });
      const nonGas = mkMon({ nickname: 'Pikachu', abilityId: 'statico' });

      // Standard abilities (including weather negation and indirect-damage immunities) are suppressed
      for (const ab of [
        'foltopelo',
        'riparo',
        'antimeteo',
        'levitate',
        'magic-guard',
        'copricapo',
      ]) {
        expect(
          isAbilitySuppressedByNeutralizingGas(ab, { opponents: [weezing] }),
        ).toBe(true);
        expect(
          isAbilitySuppressedByNeutralizingGas(ab, { opponents: [weezingEn] }),
        ).toBe(true);
        expect(
          isAbilitySuppressedByNeutralizingGas(ab, { opponents: [copiedGas] }),
        ).toBe(true);
      }

      // Self-exemption (including English alias and whitespace/case variants) and empty ability ID
      expect(
        isAbilitySuppressedByNeutralizingGas('gas-reagente', {
          opponents: [weezing],
        }),
      ).toBe(false);
      expect(
        isAbilitySuppressedByNeutralizingGas('neutralizing-gas', {
          opponents: [weezing],
        }),
      ).toBe(false);
      expect(
        isAbilitySuppressedByNeutralizingGas('  GAS-REAGENTE  ', {
          opponents: [weezing],
        }),
      ).toBe(false);
      expect(
        isAbilitySuppressedByNeutralizingGas('', { opponents: [weezing] }),
      ).toBe(false);

      // Mold-Breaker-unignorable abilities ARE suppressed by Neutralizing Gas (Corebook v3.0)
      const unignorableByMoldBreaker = [
        'metalprotezione',
        'fantasmanto',
        'gelofaccia',
        'accendilotta',
        'prism-armor',
        'scudoprisma',
        'spettroguardia',
      ];
      for (const ab of unignorableByMoldBreaker) {
        expect(
          isAbilitySuppressedByNeutralizingGas(ab, { opponents: [weezing] }),
        ).toBe(true);
      }

      // Missing fieldContext, empty opponent list, or opponents without Gas Reagente do not suppress
      expect(isAbilitySuppressedByNeutralizingGas('riparo')).toBe(false);
      expect(
        isAbilitySuppressedByNeutralizingGas('riparo', { opponents: [] }),
      ).toBe(false);
      expect(
        isAbilitySuppressedByNeutralizingGas('riparo', { opponents: [nonGas] }),
      ).toBe(false);
    });

    it('Gas Reagente in 1v1 and 3-active-Pokémon fields suppresses Prism Armor, Disguise, contact statuses, and weather/stat boosts', () => {
      const weezing = mkMon({
        instanceId: 'weezing-3rd',
        nickname: 'Weezing',
        abilityId: 'gas-reagente',
        currentHp: 6,
      });
      const attacker = mkMon({
        instanceId: 'atk-1',
        nickname: 'Attacker',
        abilityId: 'nessuna',
        attributes: { strength: 4, dexterity: 3, vitality: 3, special: 4, insight: 3 },
      });
      const fireSpecies = mkSpecies(['Fire']);
      const psychicSpecies = mkSpecies(['Psychic']);
      const grassSpecies = mkSpecies(['Grass']);
      const darkMove = mkMove({
        id: 'morso',
        name: 'Bite',
        nameIt: 'Morso',
        type: 'Dark',
        category: 'Physical',
        power: 3,
      });
      const typeChart = {
        Psychic: {
          nameIt: 'Psico',
          color: '#f85888',
          resistances: [],
          weaknesses: ['Dark'],
          immunities: [],
        },
      } as unknown as import('../../types').TypeChart;

      // Prism Armor suppressed by 3rd-slot Gas Reagente in resolveDamageRollWithDice
      const necrozma = mkMon({
        instanceId: 'necrozma-1',
        nickname: 'Necrozma',
        abilityId: 'scudoprisma',
        currentHp: 10,
      });
      const prismInputNormal = {
        attacker,
        attackerSpecies: fireSpecies,
        defender: necrozma,
        defenderSpecies: psychicSpecies,
        move: darkMove,
        defenseMode: 'tabletop' as const,
        activePokemon: [attacker, necrozma],
      };
      const prismInputGas = {
        ...prismInputNormal,
        activePokemon: [attacker, necrozma, weezing],
      };
      const prismPoolNormal = calculateDamagePool(prismInputNormal, typeChart);
      const prismPoolGas = calculateDamagePool(prismInputGas, typeChart);
      const preRolledDice = { dice: [6, 6, 6, 6, 6], successes: 5, diceCount: 5 };
      const rollNormal = resolveDamageRollWithDice(
        prismInputNormal,
        typeChart,
        prismPoolNormal,
        preRolledDice,
      );
      const rollWithGas = resolveDamageRollWithDice(
        prismInputGas,
        typeChart,
        prismPoolGas,
        preRolledDice,
      );
      expect(rollWithGas.finalDamage).toBeGreaterThan(rollNormal.finalDamage);

      // Disguise (Fantasmanto) suppressed by 3rd-slot Gas Reagente
      const mimikyu = mkMon({
        instanceId: 'mimikyu-1',
        nickname: 'Mimikyu',
        abilityId: 'fantasmanto',
        disguiseBroken: false,
        currentHp: 8,
      });
      const disguiseInputGas = {
        attacker,
        attackerSpecies: fireSpecies,
        defender: mimikyu,
        defenderSpecies: mkSpecies(['Ghost', 'Fairy']),
        move: darkMove,
        defenseMode: 'tabletop' as const,
        activePokemon: [attacker, mimikyu, weezing],
      };
      const disguisePool = calculateDamagePool(disguiseInputGas, typeChart);
      const disguiseRollGas = resolveDamageRollWithDice(
        disguiseInputGas,
        typeChart,
        disguisePool,
        preRolledDice,
      );
      expect(disguiseRollGas.finalDamage).toBeGreaterThan(0);

      // Contact status abilities (Corpodifuoco, Statico, Velentocco) suppressed by 3rd-slot Gas Reagente
      const magcargo = mkMon({
        instanceId: 'magcargo-1',
        nickname: 'Magcargo',
        abilityId: 'corpodifuoco',
      });
      const muk = mkMon({
        instanceId: 'muk-1',
        nickname: 'Muk',
        abilityId: 'velentocco',
      });
      const contactNoGas = resolveContactStatusAbilities({
        attacker: muk,
        defender: magcargo,
        attackerTypes: ['Poison'],
        defenderTypes: ['Fire'],
        move: darkMove,
        rng: () => 0.99,
        activePokemon: [muk, magcargo],
      });
      expect(contactNoGas.logs.length).toBeGreaterThan(0);
      const contactWithGas = resolveContactStatusAbilities({
        attacker: muk,
        defender: magcargo,
        attackerTypes: ['Poison'],
        defenderTypes: ['Fire'],
        move: darkMove,
        rng: () => 0.99,
        activePokemon: [muk, magcargo, weezing],
      });
      expect(contactWithGas.logs).toHaveLength(0);

      // Weather & stat-boost abilities (Clorofilla, Solarpotere, Ritmo d'Oricalco) suppressed by Gas Reagente
      const venusaur = mkMon({
        instanceId: 'venu-1',
        nickname: 'Venusaur',
        abilityId: 'clorofilla',
      });
      const derivedSun = calculateDerivedStats(
        venusaur,
        grassSpecies,
        'tabletop',
        undefined,
        { weather: 'sunny', activePokemon: [venusaur, attacker] },
      );
      const derivedSunGas = calculateDerivedStats(
        venusaur,
        grassSpecies,
        'tabletop',
        undefined,
        { weather: 'sunny', activePokemon: [venusaur, weezing] },
      );
      expect(derivedSun.baseInitiative).toBe(derivedSunGas.baseInitiative + 2);

      const charizard = mkMon({
        instanceId: 'zard-1',
        nickname: 'Charizard',
        abilityId: 'solarpotere',
        attributes: { strength: 3, dexterity: 3, vitality: 3, special: 4, insight: 3 },
      });
      const specialMove = mkMove({
        id: 'lanciafiamme',
        name: 'Flamethrower',
        nameIt: 'Lanciafiamme',
        type: 'Fire',
        category: 'Special',
        damageAttributes: ['special'],
        power: 3,
      });
      const solarNoGas = calculateDamagePool(
        {
          attacker: charizard,
          attackerSpecies: fireSpecies,
          defender: attacker,
          defenderSpecies: mkSpecies(['Normal']),
          move: specialMove,
          defenseMode: 'tabletop',
          weather: 'sunny',
          activePokemon: [charizard, attacker],
        },
        typeChart,
      );
      const solarWithGas = calculateDamagePool(
        {
          attacker: charizard,
          attackerSpecies: fireSpecies,
          defender: attacker,
          defenderSpecies: mkSpecies(['Normal']),
          move: specialMove,
          defenseMode: 'tabletop',
          weather: 'sunny',
          activePokemon: [charizard, attacker, weezing],
        },
        typeChart,
      );
      expect(solarNoGas.finalDicePool).toBe(solarWithGas.finalDicePool + 2);
    });

    it('Sputasabbia matches Corebook v3.0 parity across combat.ts and roomHelpers/combat.ts', () => {
      const attacker = mkMon({
        instanceId: 'atk-sand',
        nickname: 'Machop',
        abilityId: 'nessuna',
      });
      const sandaconda = mkMon({
        instanceId: 'def-sand',
        nickname: 'Sandaconda',
        abilityId: 'sputasabbia',
        currentHp: 10,
      });
      const weezing = mkMon({
        instanceId: 'weezing-sand',
        nickname: 'Weezing',
        abilityId: 'gas-reagente',
        currentHp: 8,
      });
      const rayquaza = mkMon({
        instanceId: 'ray-sand',
        nickname: 'Rayquaza',
        abilityId: 'riparo',
        currentHp: 10,
      });
      const meleePhysical = mkMove({
        id: 'colpo-karate',
        name: 'Karate Chop',
        nameIt: 'Colpokarate',
        type: 'Fight',
        category: 'Physical',
        isRanged: false,
        power: 2,
      });
      const rangedPhysical = mkMove({
        id: 'sassata',
        name: 'Rock Throw',
        nameIt: 'Sassata',
        type: 'Rock',
        category: 'Physical',
        isRanged: true,
        power: 2,
      });
      const specialMove = mkMove({
        id: 'pistolacqua',
        name: 'Water Gun',
        nameIt: 'Pistolacqua',
        type: 'Water',
        category: 'Special',
        power: 2,
      });
      // 1. Melee Physical triggers Sandstorm for BASE_WEATHER_ROUNDS (4) in both paths
      const engineMelee = resolvePostMoveEffects({
        move: meleePhysical,
        attacker,
        defender: sandaconda,
        attackerTypes: ['Fight'],
        defenderTypes: ['Ground'],
        attackerMaxHp: 10,
        damageDealt: 2,
        weather: 'none',
        activePokemon: [attacker, sandaconda],
      });
      expect(engineMelee.nextWeather).toBe('sandstorm');
      expect(engineMelee.weatherRounds).toBe(BASE_WEATHER_ROUNDS);

      const roomMelee = resolveCombatHitResolutionState({
        arena: mkArena(),
        weather: 'none',
        payload: {
          attackerPokemon: attacker,
          defenderPokemon: sandaconda,
          activePokemon: [attacker, sandaconda],
          move: meleePhysical,
          netDamage: 2,
          damageResult: { damagePoolRolled: 4 },
        },
        now: 1000,
      });
      expect(roomMelee.nextWeather).toBe('sandstorm');
      expect(roomMelee.nextArena.battlefield?.weatherRoundsLeft).toBe(
        BASE_WEATHER_ROUNDS,
      );

      // 2. Ranged Physical and Special hits do NOT trigger Sputasabbia in either path
      for (const nonMelee of [rangedPhysical, specialMove]) {
        const engRes = resolvePostMoveEffects({
          move: nonMelee,
          attacker,
          defender: sandaconda,
          attackerTypes: ['Fight'],
          defenderTypes: ['Ground'],
          attackerMaxHp: 10,
          damageDealt: 2,
          weather: 'none',
          activePokemon: [attacker, sandaconda],
        });
        expect(engRes.nextWeather).toBeNull();

        const roomRes = resolveCombatHitResolutionState({
          arena: mkArena(),
          weather: 'none',
          payload: {
            attackerPokemon: attacker,
            defenderPokemon: sandaconda,
            activePokemon: [attacker, sandaconda],
            move: nonMelee,
            netDamage: 2,
            damageResult: { damagePoolRolled: 4 },
          },
          now: 1001,
        });
        expect(roomRes.nextWeather).toBe('none');
      }

      // 3. Active Sandstorm is NOT reset when already active
      const engineAlreadySand = resolvePostMoveEffects({
        move: meleePhysical,
        attacker,
        defender: sandaconda,
        attackerTypes: ['Fight'],
        defenderTypes: ['Ground'],
        attackerMaxHp: 10,
        damageDealt: 2,
        weather: 'sandstorm',
        activePokemon: [attacker, sandaconda],
      });
      expect(engineAlreadySand.nextWeather).toBeNull();

      const roomAlreadySand = resolveCombatHitResolutionState({
        arena: mkArena({
          battlefield: { weatherRoundsLeft: 2 } as ArenaState['battlefield'],
        }),
        weather: 'sandstorm',
        payload: {
          attackerPokemon: attacker,
          defenderPokemon: sandaconda,
          activePokemon: [attacker, sandaconda],
          move: meleePhysical,
          netDamage: 2,
          damageResult: { damagePoolRolled: 4 },
        },
        now: 1002,
      });
      expect(roomAlreadySand.nextWeather).toBe('sandstorm');
      expect(roomAlreadySand.nextArena.battlefield?.weatherRoundsLeft).toBe(2);

      // 4. Gas Reagente suppresses Sputasabbia in both paths
      const engineGas = resolvePostMoveEffects({
        move: meleePhysical,
        attacker,
        defender: sandaconda,
        attackerTypes: ['Fight'],
        defenderTypes: ['Ground'],
        attackerMaxHp: 10,
        damageDealt: 2,
        weather: 'none',
        activePokemon: [attacker, sandaconda, weezing],
      });
      expect(engineGas.nextWeather).toBeNull();

      const roomGas = resolveCombatHitResolutionState({
        arena: mkArena(),
        weather: 'none',
        payload: {
          attackerPokemon: attacker,
          defenderPokemon: sandaconda,
          activePokemon: [attacker, sandaconda, weezing],
          move: meleePhysical,
          netDamage: 2,
          damageResult: { damagePoolRolled: 4 },
        },
        now: 1003,
      });
      expect(roomGas.nextWeather).toBe('none');

      // 5. Riparo / Extreme Weather emits soft warning and blocks overwrite
      const engineRiparo = resolvePostMoveEffects({
        move: meleePhysical,
        attacker,
        defender: sandaconda,
        attackerTypes: ['Fight'],
        defenderTypes: ['Ground'],
        attackerMaxHp: 10,
        damageDealt: 2,
        weather: 'none',
        activePokemon: [attacker, sandaconda, rayquaza],
      });
      expect(engineRiparo.nextWeather).toBeNull();
      expect(
        engineRiparo.eventsIt.some((ev) => ev.includes('Sputasabbia')),
      ).toBe(true);

      const roomRiparo = resolveCombatHitResolutionState({
        arena: mkArena(),
        weather: 'none',
        payload: {
          attackerPokemon: attacker,
          defenderPokemon: sandaconda,
          activePokemon: [attacker, sandaconda, rayquaza],
          move: meleePhysical,
          netDamage: 2,
          damageResult: { damagePoolRolled: 4 },
        },
        now: 1004,
      });
      expect(roomRiparo.nextWeather).toBe('none');
      expect(
        roomRiparo.nextArena.combatLog.some((l) =>
          l.text.includes('Sputasabbia'),
        ),
      ).toBe(true);
    });

    it('isImmuneToIndirectDamage honors AbilityFieldContext suppression by Gas Reagente', () => {
      const clefable = mkMon({ nickname: 'Clefable', abilityId: 'magicscudo' });
      const weezing = mkMon({ nickname: 'Weezing', abilityId: 'gas-reagente' });

      expect(isImmuneToIndirectDamage(clefable)).toBe(true);
      expect(isImmuneToIndirectDamage('magiscudo')).toBe(true);
      expect(isImmuneToIndirectDamage('magic-guard', { opponents: [] })).toBe(
        true,
      );
      expect(
        isImmuneToIndirectDamage(clefable, { opponents: [weezing] }),
      ).toBe(false);
    });
  });

  describe('Requirement 7: Extreme Weather entry and switch-out hooks', () => {
    it('activates Terra Estrema, Mare Primordiale, and Flusso Delta on entry and clears on switch-out', () => {
      const cases = [
        { abilityId: 'terra-estrema', expectedWeather: 'harsh-sunlight', name: 'Groudon' },
        { abilityId: 'mare-primordiale', expectedWeather: 'heavy-rain', name: 'Kyogre' },
        { abilityId: 'flusso-delta', expectedWeather: 'strong-winds', name: 'Rayquaza' },
      ] as const;

      for (const c of cases) {
        const mon = mkMon({
          instanceId: `id-${c.abilityId}`,
          nickname: c.name,
          abilityId: c.abilityId,
        });
        const prompt = detectEntryAbilityPrompt({
          combatantRefId: `p1:${mon.instanceId}`,
          pokemonId: mon.instanceId,
          pokemonName: c.name,
          side: 'attacker',
          abilityId: c.abilityId,
          currentWeather: 'none',
        })!;
        expect(prompt).not.toBeNull();
        expect(prompt.weather).toBe(c.expectedWeather);
        expect(prompt.weatherRounds).toBeUndefined();

        const applied = applyEntryAbilityPromptInArena({
          arena: mkArena({ pendingEntryAbilities: [prompt] }),
          weather: 'none',
          promptId: prompt.id,
        });
        expect(applied.nextWeather).toBe(c.expectedWeather);
        const bf = applied.nextArena.battlefield as ExtremeWeatherBattlefieldState;
        expect(bf.extremeWeatherOwnerId).toBe(`p1:${mon.instanceId}`);

        // Switch-out clears extreme weather
        const exitRes = resolveExtremeWeatherOnSwitchOut({
          leavingPokemon: mon,
          leavingCombatantRefId: `p1:${mon.instanceId}`,
          currentWeather: c.expectedWeather,
          extremeWeatherOwnerId: bf.extremeWeatherOwnerId,
          remainingActivePokemons: [mkMon({ instanceId: 'other', abilityId: 'nessuna' })],
        });
        expect(exitRes.shouldClearWeather).toBe(true);
        expect(exitRes.nextWeather).toBe('none');
        expect(exitRes.nextOwnerId).toBeNull();

        // Another active Pokémon with the same extreme weather keeps it active
        const twin = mkMon({
          instanceId: `twin-${c.abilityId}`,
          abilityId: c.abilityId,
        });
        const keepRes = resolveExtremeWeatherOnSwitchOut({
          leavingPokemon: mon,
          leavingCombatantRefId: `p1:${mon.instanceId}`,
          currentWeather: c.expectedWeather,
          extremeWeatherOwnerId: bf.extremeWeatherOwnerId,
          remainingActivePokemons: [twin],
        });
        expect(keepRes.shouldClearWeather).toBe(false);
        expect(keepRes.nextWeather).toBe(c.expectedWeather);
        expect(keepRes.nextOwnerId).toBe(twin.instanceId);

        // Master override preserves extreme weather on switch-out
        const overrideExit = resolveExtremeWeatherOnSwitchOut({
          leavingPokemon: mon,
          leavingCombatantRefId: `p1:${mon.instanceId}`,
          currentWeather: c.expectedWeather,
          extremeWeatherOwnerId: bf.extremeWeatherOwnerId,
          masterOverride: true,
        });
        expect(overrideExit.shouldClearWeather).toBe(false);
        expect(overrideExit.nextWeather).toBe(c.expectedWeather);
      }
    });
  });

  describe('Backwards compatibility with legacy saves (optional fields omitted)', () => {
    it('resolves legacy PokemonInstance without additive tracking fields safely', () => {
      const legacyMon: PokemonInstance = mkMon({
        abilityId: 'agonismo',
      });
      expect(
        resolveStatChangeWithAbilities({
          target: legacyMon,
          stat: 'strength',
          delta: -1,
          isSelfInflicted: false,
        }).reactiveStatBoost?.abilityId,
      ).toBe('agonismo');
    });
  });

  describe('Unified BattleResolutionContext carrier & Gas Reagente / Terrain / Hazard / Survival leaks', () => {
    const weezing = mkMon({
      instanceId: 'weezing-gas',
      nickname: 'Weezing',
      abilityId: 'gas-reagente',
      currentHp: 8,
    });
    const gasFieldCtx: AbilityFieldContext = { opponents: [weezing] };
    const testTypeChart: TypeChart = {
      Rock: { weaknesses: ['Fire', 'Flying', 'Ice', 'Bug'], resistances: ['Fight', 'Ground', 'Steel'], immunities: [] },
      Ground: { weaknesses: ['Water', 'Grass', 'Ice'], resistances: ['Poison', 'Rock'], immunities: ['Electric'] },
      Fire: { weaknesses: ['Water', 'Ground', 'Rock'], resistances: ['Fire', 'Grass', 'Ice', 'Bug', 'Steel', 'Fairy'], immunities: [] },
      Normal: { weaknesses: ['Fight'], resistances: [], immunities: ['Ghost'] },
      Flying: { weaknesses: ['Electric', 'Ice', 'Rock'], resistances: ['Grass', 'Fight', 'Bug'], immunities: ['Ground'] },
    } as unknown as TypeChart;
    const groundingItemsMap: Record<string, ItemData> = {
      palloncino: {
        id: 'palloncino',
        nameIt: 'Palloncino',
        category: 'held',
        effectIt: 'Rende il Pokémon immune alle mosse di tipo Terra finché non subisce danni.',
      } as ItemData,
      ferropalla: {
        id: 'ferropalla',
        nameIt: 'Ferropalla',
        category: 'held',
        effectIt: 'Riduce la Destrezza e fa toccare terra anche ai Pokémon Volanti o con Levitazione.',
      } as ItemData,
      focalnastro: {
        id: 'focalnastro',
        nameIt: 'Focalnastro',
        category: 'held',
        effectIt: 'Permette di resistere con 1 PS a un colpo letale (consumato).',
      } as ItemData,
      bandana: {
        id: 'bandana',
        nameIt: 'Bandana',
        category: 'held',
        effectIt: 'Tira 1 d6 su colpo letale: con un successo resiste con 1 PS.',
      } as ItemData,
    };

    it('builds an immutable BattleResolutionContext with strict per-subject perspective separation', () => {
      const attacker = mkMon({ instanceId: 'atk-1', nickname: 'Charizard', abilityId: 'aiutofuoco' });
      const defender = mkMon({ instanceId: 'def-1', nickname: 'Aggron', abilityId: 'vigore' });
      const ctx = createBattleResolutionContext({
        activePokemon: [attacker, defender, weezing],
        itemsMap: groundingItemsMap,
        weather: 'sunny',
        terrain: 'electric',
        envChallenge: 'minefield',
        masterOverride: false,
      });

      expect(Object.isFrozen(ctx)).toBe(true);
      expect(Object.isFrozen(ctx.activePokemon)).toBe(true);
      expect(ctx.activePokemon).toHaveLength(3);

      const atkCtx = ctx.forSubject(attacker);
      const defCtx = ctx.forSubject(defender);
      const gasCtx = ctx.forSubject(weezing);
      expect(atkCtx?.opponents).toContain(weezing);
      expect(atkCtx?.opponents).not.toContain(attacker);
      expect(defCtx?.opponents).toContain(weezing);
      expect(defCtx?.opponents).not.toContain(defender);
      expect(gasCtx?.opponents).not.toContain(weezing);
      expect(getEffectiveAbilityId(attacker, atkCtx)).toBe('');
      expect(getEffectiveAbilityId(defender, defCtx)).toBe('');
      expect(getEffectiveAbilityId(weezing, gasCtx)).toBe('gas-reagente');
    });

    it('suppresses pain-immunity ability in calculateDamagePool under Gas Reagente [p. 566]', () => {
      const injuredBlaze = mkMon({
        instanceId: 'blaze-1',
        nickname: 'Charmeleon',
        abilityId: 'aiutofuoco',
        currentHp: 1, // Pain penalty active
      });
      const target = mkMon({ instanceId: 'tgt-1', nickname: 'Snorlax', abilityId: 'nessuna' });
      const fireMove = mkMove({ id: 'lanciafiamme', nameIt: 'Lanciafiamme', type: 'Fire', category: 'Special', power: 3 });

      const normalPool = calculateDamagePool(
        {
          attacker: injuredBlaze,
          attackerSpecies: mkSpecies(['Fire'], 8),
          defender: target,
          defenderSpecies: mkSpecies(['Normal'], 8),
          move: fireMove,
          defenseMode: 'videogame',
          activePokemon: [injuredBlaze, target],
        },
        testTypeChart,
      );
      expect(normalPool.damagePainPenalty).toBe(0);

      const underGasPool = calculateDamagePool(
        {
          attacker: injuredBlaze,
          attackerSpecies: mkSpecies(['Fire'], 8),
          defender: target,
          defenderSpecies: mkSpecies(['Normal'], 8),
          move: fireMove,
          defenseMode: 'videogame',
          activePokemon: [injuredBlaze, target, weezing],
        },
        testTypeChart,
      );
      expect(underGasPool.damagePainPenalty).toBeGreaterThan(0);
    });

    it('suppresses Vigore under Gas Reagente in resolveOneHpSurvival and applyDamageToPokemon while preserving Focalnastro and Bandana', () => {
      const sturdyMon = mkMon({ instanceId: 'sturdy-1', nickname: 'Skarmory', abilityId: 'vigore', currentHp: 4 });
      const sashMon = mkMon({ instanceId: 'sash-1', nickname: 'Pikachu', abilityId: 'vigore', heldItem: 'focalnastro', currentHp: 4 });
      const bandMon = mkMon({ instanceId: 'band-1', nickname: 'Machop', abilityId: 'vigore', heldItem: 'bandana', currentHp: 4 });
      const attacker = mkMon({ instanceId: 'atk-norm', nickname: 'Tauros', abilityId: 'nessuna' });
      const sp = mkSpecies(['Steel'], 5);

      // Without Gas Reagente: Vigore saves at 1 HP
      expect(
        resolveOneHpSurvival(sturdyMon, sp, 10, 'videogame', { attacker }).sturdyTriggered,
      ).toBe(true);

      // Under Gas Reagente via fieldContext or activePokemon: Vigore is suppressed -> KO (0 HP)
      const gasSurvival = resolveOneHpSurvival(sturdyMon, sp, 10, 'videogame', {
        attacker,
        fieldContext: gasFieldCtx,
      });
      expect(gasSurvival.sturdyTriggered).toBe(false);
      expect(gasSurvival.resultingHp).toBe(0);

      const gasApply = applyDamageToPokemon(sturdyMon, sp, 10, 'videogame', {
        attacker,
        activePokemon: [attacker, sturdyMon, weezing],
      });
      expect(gasApply.sturdyTriggered).toBe(false);
      expect(gasApply.fainted).toBe(true);
      expect(gasApply.updatedPokemon.currentHp).toBe(0);

      // Focalnastro (Focus Sash) still saves at 1 HP under Gas Reagente
      const sashUnderGas = applyDamageToPokemon(sashMon, sp, 10, 'videogame', {
        attacker,
        itemsMap: groundingItemsMap,
        fieldContext: gasFieldCtx,
      });
      expect(sashUnderGas.sturdyTriggered).toBe(false);
      expect(sashUnderGas.focusSashTriggered).toBe(true);
      expect(sashUnderGas.updatedPokemon.currentHp).toBe(1);

      // Bandana (Focus Band) still saves at 1 HP on roll 6 under Gas Reagente
      const bandUnderGas = resolveOneHpSurvival(bandMon, sp, 10, 'videogame', {
        attacker,
        itemsMap: groundingItemsMap,
        fieldContext: gasFieldCtx,
        rng: () => 0.99,
      });
      expect(bandUnderGas.sturdyTriggered).toBe(false);
      expect(bandUnderGas.focusBandTriggered).toBe(true);
      expect(bandUnderGas.resultingHp).toBe(1);
    });

    it('suppresses Mold Breaker, Teravolt, Turboblaze, Burla, Aliraffica, Gelofaccia, Copricapo, and Intrapasso under Gas Reagente [p. 566]', () => {
      // Bypass abilities
      expect(isDamageImmunityBypassAbility('rompiforma')).toBe(true);
      expect(isDamageImmunityBypassAbility('rompiforma', gasFieldCtx)).toBe(false);
      expect(isDamageImmunityBypassAbility('teravolt', gasFieldCtx)).toBe(false);
      expect(isDamageImmunityBypassAbility('piroturbina', gasFieldCtx)).toBe(false);
      expect(isFullEffectBypassAbility('teravolt')).toBe(true);
      expect(isFullEffectBypassAbility('teravolt', gasFieldCtx)).toBe(false);
      expect(isFullEffectBypassAbility('piroturbina', gasFieldCtx)).toBe(false);

      // Priority reactions: Burla & Aliraffica suppressed; Stolascelta preserved
      const prankster = mkMon({ abilityId: 'burla' });
      const galeWings = mkMon({ abilityId: 'aliraffica' });
      const scarfMon = mkMon({
        abilityId: 'burla',
        heldItem: 'stolascelta',
        choiceLockedMoveId: 'azione',
      });
      const supportMove = mkMove({ id: 'tuononda', category: 'Support', type: 'Electric' });
      const flyingMove = mkMove({ id: 'baldeali', category: 'Physical', type: 'Flying' });
      const tackleMove = mkMove({ id: 'azione', category: 'Physical', type: 'Normal' });

      expect(canUseMoveAsPriorityReaction(prankster, supportMove).canReact).toBe(true);
      expect(canUseMoveAsPriorityReaction(prankster, supportMove, undefined, gasFieldCtx).canReact).toBe(false);
      expect(canUseMoveAsPriorityReaction(galeWings, flyingMove).canReact).toBe(true);
      expect(canUseMoveAsPriorityReaction(galeWings, flyingMove, undefined, gasFieldCtx).canReact).toBe(false);
      expect(canUseMoveAsPriorityReaction(scarfMon, tackleMove, undefined, gasFieldCtx).canReact).toBe(true);

      // Gelofaccia (Ice Face) suppressed by Gas Reagente
      const eiscue = mkMon({ nickname: 'Eiscue', abilityId: 'gelofaccia', iceFaceHp: 2, iceFaceBroken: false });
      expect(resolveIceFaceShieldDamage(eiscue, 2, 'Physical').triggered).toBe(true);
      const eiscueUnderGas = resolveIceFaceShieldDamage(eiscue, 2, 'Physical', undefined, gasFieldCtx);
      expect(eiscueUnderGas.triggered).toBe(false);
      expect(eiscueUnderGas.overflowDamage).toBe(2);

      // Copricapo (Overcoat) suppressed by Gas Reagente; Grass, Tera Grass, and Safety Goggles preserved
      const overcoatMon = mkMon({ abilityId: 'copricapo' });
      const gogglesMon = mkMon({ abilityId: 'nessuna', heldItem: 'visierafiltrante' });
      expect(isImmuneToPowderMove(overcoatMon, mkSpecies(['Normal']))).toBe(true);
      expect(isImmuneToPowderMove(overcoatMon, mkSpecies(['Normal']), { fieldContext: gasFieldCtx })).toBe(false);
      expect(isImmuneToPowderMove(overcoatMon, mkSpecies(['Grass']), { fieldContext: gasFieldCtx })).toBe(true);
      expect(
        isImmuneToPowderMove(overcoatMon, mkSpecies(['Normal']), {
          activeTransform: { kind: 'terastallize', teraType: 'Grass' },
          fieldContext: gasFieldCtx,
        }),
      ).toBe(true);
      expect(isImmuneToPowderMove(gogglesMon, mkSpecies(['Normal']), { fieldContext: gasFieldCtx })).toBe(true);

      // Intrapasso (Infiltrator) suppressed by Gas Reagente; Sound moves still bypass Substitute
      const infiltratorMon = mkMon({ abilityId: 'intrapasso' });
      const normalAttack = mkMove({ id: 'azione', isSound: false });
      const soundAttack = mkMove({ id: 'granvoce', isSound: true });
      expect(doesMoveBypassSubstitute(normalAttack, infiltratorMon)).toBe(true);
      expect(doesMoveBypassSubstitute(normalAttack, infiltratorMon, undefined, gasFieldCtx)).toBe(false);
      expect(doesMoveBypassSubstitute(soundAttack, infiltratorMon, undefined, gasFieldCtx)).toBe(true);
    });

    it('honors grounding items, Gas Reagente, and Master override on Campo Elettrico [p. 475] and Campo Psichico [p. 523]', () => {
      const normalSp = mkSpecies(['Normal'], 5);
      const flyingSp = mkSpecies(['Flying'], 5);

      // Campo Elettrico + Palloncino (airborne -> NOT immune to Sleep)
      const balloonMon = mkMon({ nickname: 'Snorlax', heldItem: 'palloncino' });
      const sleepBalloon = inflictStatus(balloonMon, normalSp, 'sleep', {
        terrain: 'electric',
        itemsMap: groundingItemsMap,
      });
      expect(sleepBalloon.applied).toBe(true);

      // Campo Elettrico + Ferropalla on Flying type (grounded -> immune to Sleep unless Master override)
      const ironBallBird = mkMon({ nickname: 'Pidgeot', heldItem: 'ferropalla' });
      const sleepIronBall = inflictStatus(ironBallBird, flyingSp, 'sleep', {
        terrain: 'electric',
        itemsMap: groundingItemsMap,
      });
      expect(sleepIronBall.applied).toBe(false);
      expect(sleepIronBall.blockedReason).toContain('Campo Elettrico');

      const sleepIronBallOverride = inflictStatus(ironBallBird, flyingSp, 'sleep', {
        terrain: 'electric',
        itemsMap: groundingItemsMap,
        masterOverride: true,
      });
      expect(sleepIronBallOverride.applied).toBe(true);

      // Campo Elettrico + Levitazione suppressed by Gas Reagente (grounded -> immune to Sleep)
      const levitateMon = mkMon({ nickname: 'Gengar', abilityId: 'levitate' });
      expect(
        inflictStatus(levitateMon, normalSp, 'sleep', { terrain: 'electric' }).applied,
      ).toBe(true);
      expect(
        inflictStatus(levitateMon, normalSp, 'sleep', {
          terrain: 'electric',
          fieldContext: gasFieldCtx,
        }).applied,
      ).toBe(false);

      // Campo Psichico + resolveReaction: Palloncino allows reaction move; Ferropalla / Gas+Levitate blocks it; Master override allows it
      const incomingMove = mkMove({ id: 'azione', nameIt: 'Azione', category: 'Physical' });
      const reactionClashMove = mkMove({ id: 'attacco-rapido', nameIt: 'Attacco Rapido', category: 'Physical', reaction: 1 });

      const balloonReaction = resolveReaction(
        'clash',
        balloonMon,
        normalSp,
        normalSp,
        1,
        incomingMove,
        'videogame',
        testTypeChart,
        {
          clashMove: reactionClashMove,
          terrain: 'psychic',
          itemsMap: groundingItemsMap,
          isReactionMove: true,
        },
        () => 0.99,
      );
      expect(balloonReaction.allowed).toBe(true);

      const ironBallReaction = resolveReaction(
        'clash',
        ironBallBird,
        flyingSp,
        normalSp,
        1,
        incomingMove,
        'videogame',
        testTypeChart,
        {
          clashMove: reactionClashMove,
          terrain: 'psychic',
          itemsMap: groundingItemsMap,
          isReactionMove: true,
        },
        () => 0.99,
      );
      expect(ironBallReaction.allowed).toBe(false);
      expect(ironBallReaction.blockedReason).toContain('Campo Psichico');

      const levitateGasReaction = resolveReaction(
        'clash',
        levitateMon,
        normalSp,
        normalSp,
        1,
        incomingMove,
        'videogame',
        testTypeChart,
        {
          clashMove: reactionClashMove,
          terrain: 'psychic',
          fieldContext: gasFieldCtx,
          isReactionMove: true,
        },
        () => 0.99,
      );
      expect(levitateGasReaction.allowed).toBe(false);

      const overrideReaction = resolveReaction(
        'clash',
        levitateMon,
        normalSp,
        normalSp,
        1,
        incomingMove,
        'videogame',
        testTypeChart,
        {
          clashMove: reactionClashMove,
          terrain: 'psychic',
          fieldContext: gasFieldCtx,
          isReactionMove: true,
          masterOverride: true,
        },
        () => 0.99,
      );
      expect(overrideReaction.allowed).toBe(true);
    });

    it('suppresses Magicscudo, Magidifesa, Levitazione, and Corpochiaro under Gas Reagente on Campo Minato [p. 95] and entry hazards [p. 471, 530, 536, 538]', () => {
      const normalSp = mkSpecies(['Normal'], 6);
      const magicGuardMon = mkMon({ nickname: 'Clefable', abilityId: 'magic-guard', currentHp: 8 });
      const wonderGuardMon = mkMon({ nickname: 'Shedinja', abilityId: 'magidifesa', currentHp: 4 });
      const levitateMon = mkMon({ nickname: 'Bronzong', abilityId: 'levitate', currentHp: 8 });
      const clearBodyMon = mkMon({ nickname: 'Metagross', abilityId: 'corpochiaro', currentHp: 8 });

      // Campo Minato direct helper: Magic Guard immune normally, takes 1 damage under Gas Reagente, 0 under Master override
      expect(getEnvChallengeEntryDamage('minefield', magicGuardMon, ['Normal']).damage).toBe(0);
      expect(
        getEnvChallengeEntryDamage('minefield', magicGuardMon, ['Normal'], {
          fieldContext: gasFieldCtx,
        }).damage,
      ).toBe(1);
      expect(
        getEnvChallengeEntryDamage('minefield', magicGuardMon, ['Normal'], {
          fieldContext: gasFieldCtx,
          masterOverride: true,
        }).damage,
      ).toBe(0);

      // Levitoroccia + Punte: Magicscudo and Magidifesa suppressed under Gas Reagente
      const mgHazards = resolveEntryHazardsOnSwitch(
        magicGuardMon,
        normalSp,
        ['stealth-rock', 'spikes'],
        testTypeChart,
        'videogame',
        { fieldContext: gasFieldCtx },
      );
      expect(mgHazards.totalDamage).toBe(2);

      const wgHazards = resolveEntryHazardsOnSwitch(
        wonderGuardMon,
        normalSp,
        ['stealth-rock', 'spikes'],
        testTypeChart,
        'videogame',
        { fieldContext: gasFieldCtx },
      );
      expect(wgHazards.totalDamage).toBe(2);

      // Levitazione suppressed under Gas Reagente -> grounded for Punte, Fielepunte, Rete Vischiosa, Campo Minato
      const levHazards = resolveEntryHazardsOnSwitch(
        levitateMon,
        normalSp,
        ['spikes', 'toxic-spikes', 'sticky-web'],
        testTypeChart,
        'videogame',
        {
          fieldContext: gasFieldCtx,
          envChallenge: 'minefield',
          rng: () => 0.1,
        },
      );
      expect(levHazards.totalDamage).toBe(4); // 1 from Spikes + 2 immediate Poison + 1 from Minefield
      expect(levHazards.updatedPokemon.statuses.some((s) => s.id === 'poison')).toBe(true);
      expect(levHazards.dexModifierDelta).toBe(-1);

      // Corpochiaro suppressed under Gas Reagente -> Rete Vischiosa lowers Dexterity
      const cbNoGas = resolveEntryHazardsOnSwitch(
        clearBodyMon,
        normalSp,
        ['sticky-web'],
        testTypeChart,
        'videogame',
      );
      expect(cbNoGas.dexModifierDelta).toBe(0);

      const cbUnderGas = resolveEntryHazardsOnSwitch(
        clearBodyMon,
        normalSp,
        ['sticky-web'],
        testTypeChart,
        'videogame',
        { fieldContext: gasFieldCtx },
      );
      expect(cbUnderGas.dexModifierDelta).toBe(-1);

      // Fielepunte + Master override bypasses Misty Terrain block
      const mistyOverrideHazards = resolveEntryHazardsOnSwitch(
        clearBodyMon,
        normalSp,
        ['toxic-spikes'],
        testTypeChart,
        'videogame',
        {
          terrain: 'misty',
          masterOverride: true,
          rng: () => 0.1,
        },
      );
      expect(
        mistyOverrideHazards.updatedPokemon.statuses.some((s) => s.id === 'poison'),
      ).toBe(true);
    });
  });

  describe('Legacy ability ID aliases', () => {
    it('normalizes legacy aura-guard to canonical ondascudo', () => {
      expect(normalizeAbilityId('aura-guard')).toBe('ondascudo');
      expect(normalizeAbilityId(' AURA-GUARD ')).toBe('ondascudo');
      expect(
        getEffectiveAbilityId(mkMon({ nickname: 'Mega-Lucario Z', abilityId: 'aura-guard' })),
      ).toBe('ondascudo');
    });
  });
});
