import { describe, expect, it } from 'vitest';
import { buildDamageApplicationOptions } from '../../components/arena/helpers';
import type {
  ArenaState,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../../types';
import { applyDamageToPokemon } from '../combat';
import { rollProgressiveMultiTargetDamage } from '../multiBattle';
import { doesMoveBypassSubstitute } from '../moveFormulas';
import {
  applyStatChangeToChannels,
  isTargetProtectedBySubstitute,
  resolveClashContactEffects,
  resolveCombatantModifierChannels,
  resolveTargetSecondaryEffects,
} from '../combatEffects';

function makePokemon(
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'bulbasaur',
    nickname: 'Bulbasaur',
    rank: 'starter',
    nature: 'Docile',
    abilityId: 'erbaiuto',
    isWild: false,
    currentHp: 6,
    currentWill: 3,
    attributes: {
      strength: 2,
      dexterity: 2,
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
      nature: 1,
      stealth: 1,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: ['tackle'],
    statuses: [],
    ...overrides,
  };
}

function makeSpecies(
  overrides: Partial<PokemonSpecies> = {},
): PokemonSpecies {
  return {
    id: 'bulbasaur',
    dexNumber: 1,
    name: 'Bulbasaur',
    types: ['Grass'],
    baseHp: 4,
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 0.7,
    weightKg: 6.9,
    attributes: {
      strength: { min: 1, max: 4 },
      dexterity: { min: 1, max: 4 },
      vitality: { min: 1, max: 4 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 4 },
    },
    abilities: ['Erbaiuto'],
    descriptionIt: 'Specie di test.',
    learnset: [],
    ...overrides,
  };
}

function makeMove(overrides: Partial<MoveData> = {}): MoveData {
  return {
    id: 'test-aoe',
    name: 'Test AoE',
    nameIt: 'Onda Test',
    type: 'Normal',
    category: 'Special',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    damageAttributes: ['special'],
    target: 'allFoes',
    effectIt: 'Mossa di test ad area.',
    ...overrides,
  };
}

describe('Unified combatEffects pipeline (multi-target, single-target, Clash)', () => {
  describe('Non-stacking stat channels & modifierChannelsByRefId', () => {
    it('resolves channels from modifierChannelsByRefId with safe slot & empty defaults', () => {
      const arena: Pick<
        ArenaState,
        | 'attackerId'
        | 'defenderId'
        | 'attackerModifierChannels'
        | 'defenderModifierChannels'
        | 'modifierChannelsByRefId'
      > = {
        attackerId: 'ally-1',
        defenderId: 'foe-1',
        attackerModifierChannels: { strength: { buff: 2, debuff: 0 } },
        defenderModifierChannels: { defense: { buff: 0, debuff: 1 } },
        modifierChannelsByRefId: {
          'foe-2': { special: { buff: 1, debuff: 0 } },
        },
      };

      expect(
        resolveCombatantModifierChannels({ arena, refId: 'foe-2' }),
      ).toEqual({ special: { buff: 1, debuff: 0 } });
      expect(
        resolveCombatantModifierChannels({ arena, refId: 'ally-1' }),
      ).toEqual({ strength: { buff: 2, debuff: 0 } });
      expect(
        resolveCombatantModifierChannels({ arena, refId: 'foe-1' }),
      ).toEqual({ defense: { buff: 0, debuff: 1 } });
      expect(
        resolveCombatantModifierChannels({
          arena: { attackerId: null, defenderId: null },
          refId: 'foe-3',
        }),
      ).toEqual({});
    });

    it('enforces Corebook non-stacking channels on repeated AoE buffs/debuffs', () => {
      // First +1 Speciale
      const first = applyStatChangeToChannels({
        modifiers: {},
        channels: {},
        stat: 'special',
        delta: 1,
        sourceLabelIt: 'Acquascolo',
      });
      expect(first.changed).toBe(true);
      expect(first.capped).toBe(false);
      expect(first.modifiers.special).toBe(1);
      expect(first.channels.special).toEqual({ buff: 1, debuff: 0 });

      // Repeated +1 Speciale from Storm Drain / Lightning Rod must NOT stack to +2
      const second = applyStatChangeToChannels({
        modifiers: first.modifiers,
        channels: first.channels,
        stat: 'special',
        delta: 1,
        sourceLabelIt: 'Acquascolo',
      });
      expect(second.changed).toBe(false);
      expect(second.capped).toBe(true);
      expect(second.modifiers.special).toBe(1);
      expect(second.channels.special).toEqual({ buff: 1, debuff: 0 });
      expect(second.noteIt).toContain('nessun accumulo');

      // Higher +2 boost overrides +1 buff channel (max 2, not 1+2=3)
      const higher = applyStatChangeToChannels({
        modifiers: second.modifiers,
        channels: second.channels,
        stat: 'special',
        delta: 2,
        sourceLabelIt: 'Congiura',
      });
      expect(higher.changed).toBe(true);
      expect(higher.modifiers.special).toBe(2);
      expect(higher.channels.special).toEqual({ buff: 2, debuff: 0 });

      // Simultaneous -1 debuff reduces net to +1, repeated -1 debuff stays at net +1
      const debuff1 = applyStatChangeToChannels({
        modifiers: higher.modifiers,
        channels: higher.channels,
        stat: 'special',
        delta: -1,
        sourceLabelIt: 'Urlorabbia',
      });
      expect(debuff1.changed).toBe(true);
      expect(debuff1.modifiers.special).toBe(1);
      expect(debuff1.channels.special).toEqual({ buff: 2, debuff: 1 });

      const debuff2 = applyStatChangeToChannels({
        modifiers: debuff1.modifiers,
        channels: debuff1.channels,
        stat: 'special',
        delta: -1,
        sourceLabelIt: 'Urlorabbia',
      });
      expect(debuff2.changed).toBe(false);
      expect(debuff2.capped).toBe(true);
      expect(debuff2.modifiers.special).toBe(1);
      expect(debuff2.channels.special).toEqual({ buff: 2, debuff: 1 });
    });

    it('caps stacking Moxie gains at +3 instead of legacy +6', () => {
      const moxie1 = applyStatChangeToChannels({
        modifiers: { strength: 2 },
        channels: { strength: { buff: 2, debuff: 0 } },
        stat: 'strength',
        delta: 2, // e.g. 2 KOs in a Horde batch
        stacking: true,
        sourceLabelIt: 'Arroganza (Krookodile)',
      });
      expect(moxie1.changed).toBe(true);
      expect(moxie1.modifiers.strength).toBe(3);
      expect(moxie1.channels.strength).toEqual({ buff: 3, debuff: 0 });

      const moxieAtCap = applyStatChangeToChannels({
        modifiers: moxie1.modifiers,
        channels: moxie1.channels,
        stat: 'strength',
        delta: 1,
        stacking: true,
        sourceLabelIt: 'Arroganza (Krookodile)',
      });
      expect(moxieAtCap.changed).toBe(false);
      expect(moxieAtCap.capped).toBe(true);
      expect(moxieAtCap.modifiers.strength).toBe(3);
      expect(moxieAtCap.noteIt).toContain('limite massimo +3 Forza');
    });
  });

  describe('Substitute blocking in shared secondary-effect pipeline', () => {
    it('blocks AoE statChanges, guaranteedStatus, chanceResults, flinch, and trappedRounds behind Substitute while allowing self-buffs', () => {
      const attacker = makePokemon({
        instanceId: 'atk-1',
        nickname: 'Tyranitar',
        abilityId: 'sabbiafiume',
      });
      const target = makePokemon({
        instanceId: 'def-1',
        nickname: 'Gardevoir',
        substituteHp: 2,
      });
      const targetSpecies = makeSpecies({
        id: 'gardevoir',
        name: 'Gardevoir',
        types: ['Psychic', 'Fairy'],
      });
      const move = makeMove({
        id: 'rock-slide-plus',
        nameIt: 'Frana',
        statChanges: [
          { target: 'foe', stat: 'defense', delta: -1 },
          { target: 'self', stat: 'strength', delta: 1 },
        ],
        guaranteedStatus: 'paralysis',
      });

      const res = resolveTargetSecondaryEffects({
        move,
        attacker,
        target,
        targetSpecies,
        applySelfEffects: true,
        attackerModifiers: {},
        attackerChannels: {},
        targetModifiers: {},
        targetChannels: {},
        chanceResults: [
          {
            descriptionIt: 'Tentennamento',
            status: 'flinch',
            roll: { dice: [6, 2], triggered: true },
          },
          {
            descriptionIt: 'Scottatura',
            status: 'burn1',
            roll: { dice: [5, 1], triggered: true },
          },
          {
            descriptionIt: '-1 Destrezza',
            statChange: { target: 'foe', stat: 'dexterity', delta: -1 },
            roll: { dice: [4, 1], triggered: true },
          },
          {
            descriptionIt: '+1 Speciale',
            statChange: { target: 'self', stat: 'special', delta: 1 },
            roll: { dice: [5, 2], triggered: true },
          },
        ],
        postMoveFlinch: true,
        postMoveTrappedRounds: 3,
      });

      expect(res.targetProtectedBySubstitute).toBe(true);
      expect(res.blockedBySubstitute).toEqual({
        statChanges: true,
        status: true,
        chanceEffects: true,
        volatileBadges: true,
      });
      // Target is completely untouched by secondary effects
      expect(res.targetModifiers).toEqual({});
      expect(res.targetModifiersChanged).toBe(false);
      expect(res.updatedTarget.statuses).toEqual([]);
      expect(res.updatedTarget.flinched).toBeFalsy();
      expect(res.updatedTarget.trappedRounds).toBeUndefined();
      // Self stat changes still apply once
      expect(res.attackerModifiers).toEqual({ strength: 1, special: 1 });
      expect(res.attackerModifiersChanged).toBe(true);
      expect(res.notes.some((n) => n.includes('Sostituto'))).toBe(true);
    });

    it('allows Sound moves and Intrapasso (Infiltrator) to bypass Substitute for secondary effects', () => {
      const target = makePokemon({
        instanceId: 'def-sub',
        nickname: 'Alakazam',
        substituteHp: 2,
      });
      const targetSpecies = makeSpecies({
        id: 'alakazam',
        name: 'Alakazam',
        types: ['Psychic'],
      });

      // 1. Sound move bypasses Substitute
      const soundMove = makeMove({
        id: 'snarl',
        nameIt: 'Urlorabbia',
        isSound: true,
        statChanges: [{ target: 'foe', stat: 'special', delta: -1 }],
      });
      const soundRes = resolveTargetSecondaryEffects({
        move: soundMove,
        attacker: makePokemon({ nickname: 'Umbreon', abilityId: 'sincronismo' }),
        target,
        targetSpecies,
        attackerModifiers: {},
        targetModifiers: {},
        postMoveTrappedRounds: 2,
      });
      expect(soundRes.targetProtectedBySubstitute).toBe(false);
      expect(soundRes.targetModifiers.special).toBe(-1);
      expect(soundRes.updatedTarget.trappedRounds).toBe(2);

      // 2. Intrapasso (Infiltrator) bypasses Substitute even on non-Sound move
      const infiltratorAttacker = makePokemon({
        nickname: 'Dragapult',
        abilityId: 'intrapasso',
      });
      const normalMove = makeMove({
        id: 'glare',
        nameIt: 'Sguardo Feroce',
        guaranteedStatus: 'paralysis',
      });
      expect(
        isTargetProtectedBySubstitute({
          target,
          move: normalMove,
          attacker: infiltratorAttacker,
        }),
      ).toBe(false);
      const infilRes = resolveTargetSecondaryEffects({
        move: normalMove,
        attacker: infiltratorAttacker,
        target,
        targetSpecies,
        attackerModifiers: {},
        targetModifiers: {},
      });
      expect(infilRes.targetProtectedBySubstitute).toBe(false);
      expect(infilRes.updatedTarget.statuses.some((s) => s.id === 'paralysis')).toBe(
        true,
      );
    });

    it('applies non-stacking stat changes identically across repeated multi-target hits without stacking self-buffs past target 1', () => {
      const attacker = makePokemon({ nickname: 'Volcarona' });
      const target1 = makePokemon({ instanceId: 't1', nickname: 'Foe 1' });
      const target2 = makePokemon({ instanceId: 't2', nickname: 'Foe 2' });
      const sp = makeSpecies({ types: ['Normal'] });
      const move = makeMove({
        id: 'icy-wind',
        nameIt: 'Ventogelato',
        statChanges: [
          { target: 'foe', stat: 'dexterity', delta: -1 },
          { target: 'self', stat: 'special', delta: 1 },
        ],
      });

      const hit1 = resolveTargetSecondaryEffects({
        move,
        attacker,
        target: target1,
        targetSpecies: sp,
        applySelfEffects: true,
        attackerModifiers: {},
        attackerChannels: {},
        targetModifiers: { dexterity: -1 },
        targetChannels: { dexterity: { buff: 0, debuff: 1 } },
      });
      // Target 1 already had -1 Dexterity -> non-stacking keeps it at -1
      expect(hit1.targetModifiers.dexterity).toBe(-1);
      expect(hit1.targetModifiersChanged).toBe(false);
      expect(hit1.attackerModifiers.special).toBe(1);

      const hit2 = resolveTargetSecondaryEffects({
        move,
        attacker,
        target: target2,
        targetSpecies: sp,
        applySelfEffects: false,
        attackerModifiers: hit1.attackerModifiers,
        attackerChannels: hit1.attackerChannels,
        targetModifiers: {},
        targetChannels: {},
      });
      expect(hit2.targetModifiers.dexterity).toBe(-1);
      expect(hit2.targetModifiersChanged).toBe(true);
      expect(hit2.attackerModifiers.special).toBe(1);
    });
  });

  describe('Clash damage options & contact abilities', () => {
    it('passes attacker, move, and bypassSubstitute so Sound moves bypass Substitute on Clash while non-Sound moves hit Substitute', () => {
      const attacker = makePokemon({
        instanceId: 'atk-sound',
        nickname: 'Exploud',
        abilityId: 'antisuono',
      });
      const defender = makePokemon({
        instanceId: 'def-sub',
        nickname: 'Mimikyu',
        currentHp: 6,
        substituteHp: 2,
      });
      const defenderSpecies = makeSpecies({
        id: 'mimikyu',
        name: 'Mimikyu',
        types: ['Ghost', 'Fairy'],
      });

      const soundMove = makeMove({
        id: 'boomburst',
        nameIt: 'Ondaboato',
        isSound: true,
        category: 'Special',
      });
      const nonSoundMove = makeMove({
        id: 'tackle',
        nameIt: 'Azione',
        isSound: false,
        category: 'Physical',
      });

      const soundOpts = buildDamageApplicationOptions({
        attacker,
        move: soundMove,
        bypassSubstitute: doesMoveBypassSubstitute(
          soundMove,
          attacker,
          attacker.abilityId,
        ),
        itemsMap: {},
      });
      expect(soundOpts.bypassSubstitute).toBe(true);
      expect(soundOpts.attacker).toBe(attacker);

      const soundDmg = applyDamageToPokemon(
        defender,
        defenderSpecies,
        2,
        'tabletop',
        soundOpts,
      );
      expect(soundDmg.actualDamage).toBe(2);
      expect(soundDmg.updatedPokemon.currentHp).toBe(4);
      expect(soundDmg.updatedPokemon.substituteHp).toBe(2);

      const normalOpts = buildDamageApplicationOptions({
        attacker,
        move: nonSoundMove,
        bypassSubstitute: doesMoveBypassSubstitute(
          nonSoundMove,
          attacker,
          attacker.abilityId,
        ),
        itemsMap: {},
      });
      expect(normalOpts.bypassSubstitute).toBe(false);

      const normalDmg = applyDamageToPokemon(
        defender,
        defenderSpecies,
        2,
        'tabletop',
        normalOpts,
      );
      expect(normalDmg.absorbedBySubstitute).toBe(true);
      expect(normalDmg.actualDamage).toBe(0);
      expect(normalDmg.updatedPokemon.currentHp).toBe(6);
    });

    it('passes attacker ability (Mold Breaker / Rompiforma) so Sturdy does not block Clash KO', () => {
      const moldBreakerAttacker = makePokemon({
        instanceId: 'atk-mb',
        nickname: 'Haxorus',
        abilityId: 'rompiforma',
      });
      const sturdyDefender = makePokemon({
        instanceId: 'def-sturdy',
        nickname: 'Skarmory',
        abilityId: 'vigore',
        currentHp: 6,
        attributes: {
          strength: 2,
          dexterity: 2,
          vitality: 2,
          special: 2,
          insight: 2,
        },
      });
      const skarmorySpecies = makeSpecies({
        id: 'skarmory',
        name: 'Skarmory',
        types: ['Steel', 'Flying'],
        baseHp: 4,
      });
      const clashMove = makeMove({
        id: 'dragon-claw',
        nameIt: 'Dragartigli',
        category: 'Physical',
      });

      const res = applyDamageToPokemon(
        sturdyDefender,
        skarmorySpecies,
        10,
        'tabletop',
        buildDamageApplicationOptions({
          attacker: moldBreakerAttacker,
          move: clashMove,
          bypassSubstitute: false,
          itemsMap: {},
        }),
      );
      expect(res.sturdyTriggered).toBeFalsy();
      expect(res.updatedPokemon.currentHp).toBe(0);
      expect(res.fainted).toBe(true);
    });

    it('fires contact status abilities on Clash damage when actualDamage > 0 and skips when absorbed by Substitute', () => {
      const attacker = makePokemon({
        instanceId: 'atk-contact',
        nickname: 'Lucario',
        abilityId: 'cuordeciso',
      });
      const attackerSpecies = makeSpecies({
        id: 'lucario',
        name: 'Lucario',
        types: ['Fight', 'Steel'],
      });
      const staticDefender = makePokemon({
        instanceId: 'def-static',
        nickname: 'Pikachu',
        abilityId: 'statico',
      });
      const defenderSpecies = makeSpecies({
        id: 'pikachu',
        name: 'Pikachu',
        types: ['Electric'],
      });
      const contactMove = makeMove({
        id: 'quick-attack',
        nameIt: 'Attacco Rapido',
        category: 'Physical',
      });

      // Deterministic RNG producing 6 (success on 1d6 -> Static triggers)
      const triggered = resolveClashContactEffects({
        move: contactMove,
        attacker,
        attackerSpecies,
        defender: staticDefender,
        defenderSpecies,
        actualDamage: 2,
        rng: () => 0.99,
      });
      expect(
        triggered.updatedAttacker.statuses.some((s) => s.id === 'paralysis'),
      ).toBe(true);
      expect(triggered.logs.length).toBeGreaterThan(0);

      // Zero actual damage (e.g. absorbed by Substitute) -> contact ability does not fire
      const blocked = resolveClashContactEffects({
        move: contactMove,
        attacker,
        attackerSpecies,
        defender: staticDefender,
        defenderSpecies,
        actualDamage: 0,
        rng: () => 0.99,
      });
      expect(blocked.updatedAttacker.statuses).toEqual([]);
      expect(blocked.logs).toEqual([]);
    });

    it('resolves Tera types [p. 624], Smorzaurti [p. 133], Destincomune [p. 132], Vischiopunta transfer [p. 133], and Gas Reagente [p. 566] in resolveClashContactEffects', () => {
      const itemsMap: Record<string, ItemData> = {
        smorzaurti: {
          id: 'smorzaurti',
          nameIt: 'Smorzaurti',
          category: 'held',
          effectIt: 'Protegge dagli effetti da contatto.',
        } as ItemData,
        destincomune: {
          id: 'destincomune',
          nameIt: 'Destincomune',
          category: 'held',
          effectIt: 'Se chi lo tiene subisce Infatuazione, anche l avversario si infatua.',
        } as ItemData,
        vischiopunta: {
          id: 'vischiopunta',
          nameIt: 'Vischiopunta',
          category: 'held',
          effectIt: 'Si trasferisce a chi colpisce con una mossa da mischia se non tiene strumenti.',
        } as ItemData,
      };
      const contactMove = makeMove({
        id: 'tackle',
        nameIt: 'Azione',
        category: 'Physical',
      });

      // 1. Active Tera Fire on Grass/Poison attacker: immune to Corpodifuoco burn
      const grassPoisonSp = makeSpecies({
        id: 'bulbasaur',
        name: 'Bulbasaur',
        types: ['Grass', 'Poison'],
      });
      const flameBodyDefender = makePokemon({
        instanceId: 'def-flame',
        nickname: 'Magmar',
        abilityId: 'corpodifuoco',
      });
      const fireSp = makeSpecies({ id: 'magmar', name: 'Magmar', types: ['Fire'] });
      const teraFireAttacker = makePokemon({
        instanceId: 'atk-tera-fire',
        nickname: 'Venusaur',
        abilityId: 'erbaiuto',
      });
      const teraFireRes = resolveClashContactEffects({
        move: contactMove,
        attacker: teraFireAttacker,
        attackerSpecies: grassPoisonSp,
        defender: flameBodyDefender,
        defenderSpecies: fireSp,
        actualDamage: 2,
        attackerTransform: { kind: 'terastallize', teraType: 'Fire' },
        rng: () => 0.99,
      });
      expect(teraFireRes.updatedAttacker.statuses).toEqual([]);

      // 2. Active Tera Poison on Normal defender: immune to Velentocco (Poison Touch)
      const poisonTouchAttacker = makePokemon({
        instanceId: 'atk-pt',
        nickname: 'Muk',
        abilityId: 'velentocco',
      });
      const normalSp = makeSpecies({ id: 'snorlax', name: 'Snorlax', types: ['Normal'] });
      const teraPoisonDefender = makePokemon({
        instanceId: 'def-tera-poison',
        nickname: 'Snorlax',
        abilityId: 'nessuna',
      });
      const teraPoisonRes = resolveClashContactEffects({
        move: contactMove,
        attacker: poisonTouchAttacker,
        attackerSpecies: grassPoisonSp,
        defender: teraPoisonDefender,
        defenderSpecies: normalSp,
        actualDamage: 2,
        defenderTransform: { kind: 'terastallize', teraType: 'Poison' },
        rng: () => 0.99,
      });
      expect(teraPoisonRes.updatedDefender.statuses).toEqual([]);

      // 3. Smorzaurti suppresses defender contact triggers & Vischiopunta transfer
      const padsAttacker = makePokemon({
        instanceId: 'atk-pads',
        nickname: 'Hitmonchan',
        abilityId: 'nessuna',
        heldItem: 'smorzaurti',
      });
      const barbFlameDefender = makePokemon({
        instanceId: 'def-barb-flame',
        nickname: 'Slugma',
        abilityId: 'corpodifuoco',
        heldItem: 'vischiopunta',
      });
      const padsRes = resolveClashContactEffects({
        move: contactMove,
        attacker: padsAttacker,
        attackerSpecies: normalSp,
        defender: barbFlameDefender,
        defenderSpecies: fireSp,
        actualDamage: 2,
        itemsMap,
        rng: () => 0.99,
      });
      expect(padsRes.updatedAttacker.statuses).toEqual([]);
      expect(padsRes.updatedAttacker.heldItem).toBe('smorzaurti');
      expect(padsRes.updatedDefender.heldItem).toBe('vischiopunta');

      // 4. Vischiopunta transfers to empty-handed melee attacker AND is preserved when Corpodifuoco also applies burn2
      const emptyHandedAttacker = makePokemon({
        instanceId: 'atk-empty',
        nickname: 'Machop',
        abilityId: 'nessuna',
      });
      const barbRes = resolveClashContactEffects({
        move: contactMove,
        attacker: emptyHandedAttacker,
        attackerSpecies: normalSp,
        defender: barbFlameDefender,
        defenderSpecies: fireSp,
        actualDamage: 2,
        itemsMap,
        rng: () => 0.99,
      });
      expect(barbRes.updatedAttacker.heldItem).toBe('vischiopunta');
      expect(barbRes.updatedDefender.heldItem).toBeUndefined();
      expect(
        barbRes.updatedAttacker.statuses.some((s) => s.id === 'burn2'),
      ).toBe(true);

      // 5. Destincomune reflects Incantevole (Cute Charm) infatuation back to defender
      const knotAttacker = makePokemon({
        instanceId: 'atk-knot',
        nickname: 'Eevee',
        abilityId: 'nessuna',
        heldItem: 'destincomune',
      });
      const cuteCharmDefender = makePokemon({
        instanceId: 'def-cute',
        nickname: 'Clefairy',
        abilityId: 'incantevole',
      });
      const knotRes = resolveClashContactEffects({
        move: contactMove,
        attacker: knotAttacker,
        attackerSpecies: normalSp,
        defender: cuteCharmDefender,
        defenderSpecies: normalSp,
        actualDamage: 2,
        itemsMap,
        rng: () => 0.99,
      });
      expect(
        knotRes.updatedAttacker.statuses.some((s) => s.id === 'infatuation'),
      ).toBe(true);
      expect(
        knotRes.updatedDefender.statuses.some((s) => s.id === 'infatuation'),
      ).toBe(true);

      // 6. Gas Reagente suppresses contact ability during Clash while still transferring Vischiopunta
      const weezing = makePokemon({
        instanceId: 'weezing-clash',
        nickname: 'Weezing',
        abilityId: 'gas-reagente',
      });
      const gasClashRes = resolveClashContactEffects({
        move: contactMove,
        attacker: emptyHandedAttacker,
        attackerSpecies: normalSp,
        defender: barbFlameDefender,
        defenderSpecies: fireSp,
        actualDamage: 2,
        itemsMap,
        activePokemon: [emptyHandedAttacker, barbFlameDefender, weezing],
        rng: () => 0.99,
      });
      expect(gasClashRes.updatedAttacker.statuses).toEqual([]);
      expect(gasClashRes.updatedAttacker.heldItem).toBe('vischiopunta');
      expect(gasClashRes.updatedDefender.heldItem).toBeUndefined();
    });

    it('propagates activePokemon Gas Reagente through rollProgressiveMultiTargetDamage in 2v2 / horde spreads', () => {
      const typeChart: TypeChart = {
        Normal: {
          weaknesses: ['Fight'],
          resistances: [],
          immunities: ['Ghost'],
        },
        Ground: {
          weaknesses: ['Water', 'Grass', 'Ice'],
          resistances: ['Poison', 'Rock'],
          immunities: ['Electric'],
        },
      } as unknown as TypeChart;
      const earthquake = makeMove({
        id: 'terremoto',
        name: 'Earthquake',
        nameIt: 'Terremoto',
        type: 'Ground',
        category: 'Physical',
        power: 3,
        target: 'allFoes',
      });
      const attacker = makePokemon({
        instanceId: 'atk-eq',
        nickname: 'Garchomp',
        abilityId: 'nessuna',
        attributes: { strength: 4, dexterity: 3, vitality: 3, special: 2, insight: 2 },
      });
      const levitateFoe = makePokemon({
        instanceId: 'foe-lev',
        nickname: 'Bronzong',
        abilityId: 'levitate',
      });
      const weezingAlly = makePokemon({
        instanceId: 'ally-gas',
        nickname: 'Weezing',
        abilityId: 'gas-reagente',
      });
      const groundSp = makeSpecies({ id: 'garchomp', name: 'Garchomp', types: ['Ground'] });
      const normalSp = makeSpecies({ id: 'bronzong', name: 'Bronzong', types: ['Normal'] });

      // Without Gas Reagente in activePokemon -> Levitate grants Ground immunity
      const withoutGas = rollProgressiveMultiTargetDamage({
        targets: [
          {
            targetRefId: 'foe-lev',
            damageInput: {
              attacker,
              attackerSpecies: groundSp,
              defender: levitateFoe,
              defenderSpecies: normalSp,
              move: earthquake,
              defenseMode: 'videogame',
              activePokemon: [attacker, levitateFoe],
            },
          },
        ],
        typeChart,
        rng: () => 0.99,
      });
      expect(withoutGas.resultsByTargetRefId['foe-lev'].breakdown.immune).toBe(true);

      // With 3rd-party Weezing (Gas Reagente) in activePokemon -> Levitate suppressed, Ground hits
      const withGas = rollProgressiveMultiTargetDamage({
        targets: [
          {
            targetRefId: 'foe-lev',
            damageInput: {
              attacker,
              attackerSpecies: groundSp,
              defender: levitateFoe,
              defenderSpecies: normalSp,
              move: earthquake,
              defenseMode: 'videogame',
              activePokemon: [attacker, levitateFoe, weezingAlly],
            },
          },
        ],
        typeChart,
        rng: () => 0.99,
      });
      expect(withGas.resultsByTargetRefId['foe-lev'].breakdown.immune).toBe(false);
      expect(withGas.resultsByTargetRefId['foe-lev'].finalDamage).toBeGreaterThan(0);
    });
  });
});
