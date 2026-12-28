import { describe, expect, it } from 'vitest';
import {
  advanceIceFaceEndOfRound,
  canStealItemWithFrisk,
  checkStatusImmunityByAbility,
  detectEntryAbilityPrompt,
  getDefenderEffectiveAbilityForAttack,
  getEffectiveAbilityId,
  isAbilitySuppressedByNeutralizingGas,
  isComatoseAbilityActive,
  isImmuneToIndirectDamage,
  lockStanceForRound,
  resolveEntryAbilityApplication,
  resolveExtremeWeatherOnSwitchOut,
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
  calculateDamagePool,
  resolveDamageRollWithDice,
  resolvePostMoveEffects,
} from '../combat';
import { calculateDerivedStats } from '../ranks';
import { BASE_WEATHER_ROUNDS } from '../weather';
import { resolveCombatHitResolutionState } from '../../services/roomHelpers/combat';
import {
  applyEntryAbilityPromptInArena,
  applyStatDeltaMapWithAbilities,
  cleanPokemonOnSwitchOut,
} from '../../services/roomHelpers/combatAbilities';
import type { ArenaState, MoveData, PokemonInstance, PokemonSpecies } from '../../types';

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
});
