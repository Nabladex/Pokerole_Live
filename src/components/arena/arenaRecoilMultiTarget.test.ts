import { describe, expect, it } from 'vitest';
import {
  applyDamageToPokemon,
  calculateDerivedStats,
  createEmptyTransformation,
  getMoveEffectivenessPreview,
  resolveMoveRecoilDamage,
  rollDamage,
} from '../../engine';
import {
  aggregateMultiTargetOutcome,
  rollProgressiveMultiTargetDamage,
} from '../../engine/multiBattle';
import {
  applyMultiTargetCombatHitInArena,
  applyMultiTargetCombatHitInRoomDoc,
  createClearedBattlefield,
  createEmptyArenaState,
  createEmptyLiveBattle,
  type RoomDocument,
} from '../../services/roomHelpers';
import type {
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  TypeChart,
  TypeChartEntry,
} from '../../types';
import { resolveTargetCombatContext } from './helpers';

function makeTypeEntry(
  nameIt: string,
  overrides: Partial<TypeChartEntry> = {},
): TypeChartEntry {
  return {
    nameIt,
    color: '#888888',
    resistances: [],
    weaknesses: [],
    immunities: [],
    ...overrides,
  };
}

const ALL_TYPES: PokemonType[] = [
  'Normal',
  'Fire',
  'Water',
  'Electric',
  'Grass',
  'Ice',
  'Fight',
  'Poison',
  'Ground',
  'Flying',
  'Psychic',
  'Bug',
  'Rock',
  'Ghost',
  'Dragon',
  'Dark',
  'Steel',
  'Fairy',
];

const TEST_TYPE_CHART: TypeChart = {
  ...(Object.fromEntries(
    ALL_TYPES.map((t) => [t, makeTypeEntry(t)]),
  ) as TypeChart),
  Normal: makeTypeEntry('Normale', {
    weaknesses: ['Fight'],
    immunities: ['Ghost'],
  }),
  Fire: makeTypeEntry('Fuoco', {
    resistances: ['Fire', 'Grass'],
    weaknesses: ['Water', 'Ground', 'Rock'],
  }),
  Rock: makeTypeEntry('Roccia', {
    resistances: ['Normal', 'Fire'],
    weaknesses: ['Water', 'Grass', 'Fight', 'Ground'],
  }),
  Ghost: makeTypeEntry('Spettro', {
    weaknesses: ['Ghost', 'Dark'],
    immunities: ['Normal', 'Fight'],
  }),
};

const TEST_ITEMS_MAP: Record<string, ItemData> = {
  bitorzolelmo: {
    id: 'bitorzolelmo',
    nameIt: 'Bitorzolelmo',
    category: 'held',
    effectIt: 'Infligge 1 danno a chi colpisce con una mossa da contatto.',
    price: 4000,
    inBattleUsable: false,
  },
  assorbisfera: {
    id: 'assorbisfera',
    nameIt: 'Assorbisfera',
    category: 'held',
    effectIt: 'Aumenta il danno ma infligge Contraccolpo.',
    price: 4000,
    inBattleUsable: false,
  },
};

function makeSpecies(
  id: string,
  name: string,
  types: PokemonSpecies['types'],
  overrides: Partial<PokemonSpecies> = {},
): PokemonSpecies {
  return {
    id,
    dexNumber: 1,
    name,
    types,
    baseHp: 4,
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    descriptionIt: '',
    heightM: 1,
    weightKg: 10,
    attributes: {
      strength: { min: 2, max: 6 },
      dexterity: { min: 2, max: 6 },
      vitality: { min: 2, max: 6 },
      special: { min: 2, max: 6 },
      insight: { min: 2, max: 6 },
    },
    abilities: [],
    learnset: [],
    ...overrides,
  };
}

function makeMon(
  instanceId: string,
  nickname: string,
  speciesId: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId,
    speciesId,
    nickname,
    rank: 'starter',
    abilityId: '',
    nature: 'Ardita',
    currentHp: 8,
    currentWill: 4,
    attributes: {
      strength: 3,
      dexterity: 3,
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
      brawl: 2,
      channel: 2,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 0,
      stealth: 0,
      intimidate: 0,
      perform: 0,
    },
    knownMoveIds: [],
    statuses: [],
    trainingPoints: 0,
    loyalty: 2,
    happiness: 2,
    ...overrides,
  };
}

function makeMove(
  id: string,
  nameIt: string,
  overrides: Partial<MoveData> = {},
): MoveData {
  return {
    id,
    name: nameIt,
    nameIt,
    type: 'Normal',
    category: 'Physical',
    power: 4,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    damageAttributes: ['strength'],
    target: 'single',
    effectIt: '',
    ...overrides,
  };
}

// Always rolls 6 (success on d6 >= 4)
const alwaysSuccessRng = () => 0.99;

describe('Centralized Contraccolpo recoil & multi-target combat context', () => {
  it('1. resolveMoveRecoilDamage rolls from raw rolledSuccesses (matching Life Orb parity) even when resistances, screens, shields, or low HP reduce actualDamage', () => {
    const attackerSpecies = makeSpecies('staraptor', 'Staraptor', ['Normal']);
    const defenderSpecies = makeSpecies('golem', 'Golem', ['Rock']);
    const attacker = makeMon('atk-1', 'Staraptor', 'staraptor', {
      attributes: {
        strength: 5,
        dexterity: 3,
        vitality: 2,
        special: 2,
        insight: 2,
      },
      heldItem: 'assorbisfera',
      currentHp: 10,
    });
    const defender = makeMon('def-1', 'Golem', 'golem', {
      attributes: {
        strength: 3,
        dexterity: 2,
        vitality: 3,
        special: 2,
        insight: 2,
      },
      currentHp: 1, // Low HP clamps actualDamage to 1
    });
    const recoilMove = makeMove('sdoppiatore', 'Sdoppiatore', {
      type: 'Normal',
      category: 'Physical',
      power: 4,
      effectIt: 'Contraccolpo.',
    });

    const dmgRoll = rollDamage(
      {
        attacker,
        attackerSpecies,
        defender,
        defenderSpecies,
        move: recoilMove,
        defenseMode: 'tabletop',
        defenderScreens: ['reflect'], // -1 screen
        shieldReduction: 3, // -3 shield
        itemsMap: TEST_ITEMS_MAP,
      },
      TEST_TYPE_CHART,
      alwaysSuccessRng,
    );

    const applied = applyDamageToPokemon(
      defender,
      defenderSpecies,
      dmgRoll.finalDamage,
      'tabletop',
    );

    // Resistance (-1), Reflect (-1), and Shield (-3) reduce finalDamage far below rolledSuccesses,
    // and defender HP=1 clamps actualDamage even further.
    expect(dmgRoll.rolledSuccesses).toBeGreaterThan(applied.actualDamage);
    expect(dmgRoll.rolledSuccesses).toBeGreaterThanOrEqual(4);

    // Resolve move recoil using shared helper — must roll `rolledSuccesses` dice, not `actualDamage`
    const recoilRes = resolveMoveRecoilDamage({
      move: recoilMove,
      damageResult: dmgRoll,
      attacker,
      rng: alwaysSuccessRng,
    });

    expect(recoilRes.triggered).toBe(true);
    expect(recoilRes.blockedByMagicGuard).toBe(false);
    expect(recoilRes.diceCount).toBe(dmgRoll.rolledSuccesses);
    expect(recoilRes.recoilDamage).toBe(dmgRoll.rolledSuccesses);
    // Matches Life Orb parity from rollDamage
    expect(recoilRes.recoilDamage).toBe(dmgRoll.lifeOrbRecoilToAttacker);
    expect(recoilRes.notes[0]).toContain(
      `Contraccolpo ${dmgRoll.rolledSuccesses} d6`,
    );

    // Magic Guard (Magicscudo) blocks Contraccolpo recoil with Italian note
    const magicGuardAttacker = makeMon('atk-mg', 'Clefable', 'staraptor', {
      abilityId: 'magicscudo',
    });
    const blockedRes = resolveMoveRecoilDamage({
      move: recoilMove,
      damageResult: dmgRoll,
      attacker: magicGuardAttacker,
      rng: alwaysSuccessRng,
    });
    expect(blockedRes.triggered).toBe(true);
    expect(blockedRes.blockedByMagicGuard).toBe(true);
    expect(blockedRes.recoilDamage).toBe(0);
    expect(blockedRes.notes[0]).toContain('Magicscudo');

    // Immune target (Normal move vs Ghost) does not trigger recoil
    const ghostSpecies = makeSpecies('gengar', 'Gengar', ['Ghost']);
    const ghostDefender = makeMon('def-ghost', 'Gengar', 'gengar');
    const immuneRoll = rollDamage(
      {
        attacker,
        attackerSpecies,
        defender: ghostDefender,
        defenderSpecies: ghostSpecies,
        move: recoilMove,
        defenseMode: 'tabletop',
      },
      TEST_TYPE_CHART,
      alwaysSuccessRng,
    );
    const immuneRecoil = resolveMoveRecoilDamage({
      move: recoilMove,
      damageResult: immuneRoll,
      attacker,
      rng: alwaysSuccessRng,
    });
    expect(immuneRecoil.triggered).toBe(false);
    expect(immuneRecoil.recoilDamage).toBe(0);
    expect(immuneRecoil.notes).toEqual([]);
  });

  it('2. resolveTargetCombatContext resolves modifiersByRefId (with primary fallback), transformsByRefId, and side-specific screens (including swapped sides)', () => {
    const foe2Tera = {
      ...createEmptyTransformation(),
      kind: 'terastallize' as const,
      teraType: 'Fire' as const,
    };
    const bf = {
      ...createClearedBattlefield(),
      battleFormat: '2v2' as const,
      allySideIds: ['ally-1', 'ally-2'],
      foeSideIds: ['foe-1', 'foe-2'],
      attackerScreens: ['reflect' as const],
      defenderScreens: ['light-screen' as const],
      transformsByRefId: {
        'foe-2': foe2Tera,
      },
    };
    const arena = {
      ...createEmptyArenaState(),
      attackerId: 'ally-1',
      defenderId: 'foe-1',
      attackerModifiers: { strength: 1 },
      defenderModifiers: { defense: 2 },
      modifiersByRefId: {
        'ally-2': { defense: 1 },
        'foe-2': { defense: 3, specialDefense: 2 },
      },
      battlefield: bf,
    };

    // Primary defender falls back to arena.defenderModifiers and gets defenderScreens
    const foe1Ctx = resolveTargetCombatContext({
      arena,
      battlefield: bf,
      targetRefId: 'foe-1',
    });
    expect(foe1Ctx.targetSide).toBe('foe');
    expect(foe1Ctx.modifiers).toEqual({ defense: 2 });
    expect(foe1Ctx.transform).toBeUndefined();
    expect(foe1Ctx.screens).toEqual(['light-screen']);

    // Secondary foe resolves modifiersByRefId, transformsByRefId, and defenderScreens
    const foe2Ctx = resolveTargetCombatContext({
      arena,
      battlefield: bf,
      targetRefId: 'foe-2',
    });
    expect(foe2Ctx.targetSide).toBe('foe');
    expect(foe2Ctx.modifiers).toEqual({ defense: 3, specialDefense: 2 });
    expect(foe2Ctx.transform).toEqual(foe2Tera);
    expect(foe2Ctx.screens).toEqual(['light-screen']);

    // Secondary ally on attacker's side resolves modifiersByRefId and attackerScreens
    const ally2Ctx = resolveTargetCombatContext({
      arena,
      battlefield: bf,
      targetRefId: 'ally-2',
    });
    expect(ally2Ctx.targetSide).toBe('ally');
    expect(ally2Ctx.modifiers).toEqual({ defense: 1 });
    expect(ally2Ctx.screens).toEqual(['reflect']);

    // Swapped sides (foe-1 attacking ally-1): foe-2 is attacker's ally (gets attackerScreens),
    // ally-2 is defender's ally (gets defenderScreens)
    const swappedFoe2Ctx = resolveTargetCombatContext({
      arena: { ...arena, attackerId: 'foe-1', defenderId: 'ally-1' },
      battlefield: bf,
      targetRefId: 'foe-2',
      attackerRefId: 'foe-1',
      defenderRefId: 'ally-1',
    });
    expect(swappedFoe2Ctx.screens).toEqual(['reflect']);

    const swappedAlly2Ctx = resolveTargetCombatContext({
      arena: { ...arena, attackerId: 'foe-1', defenderId: 'ally-1' },
      battlefield: bf,
      targetRefId: 'ally-2',
      attackerRefId: 'foe-1',
      defenderRefId: 'ally-1',
    });
    expect(swappedAlly2Ctx.screens).toEqual(['light-screen']);
  });

  it('3. multi-target progressive damage sorts by secondary target modifiers/transforms and applies attackerScreens to allies vs defenderScreens to foes', () => {
    const eqMove = makeMove('terremoto', 'Terremoto', {
      type: 'Ground',
      category: 'Physical',
      power: 4,
      target: 'area',
      isRanged: true,
    });
    const atkSpecies = makeSpecies('garchomp', 'Garchomp', ['Ground']);
    const targetSpecies = makeSpecies('pikachu', 'Pikachu', ['Normal']);
    const attacker = makeMon('ally-1', 'Garchomp', 'garchomp', {
      attributes: {
        strength: 5,
        dexterity: 3,
        vitality: 3,
        special: 2,
        insight: 2,
      },
    });
    const ally2 = makeMon('ally-2', 'AllyTwo', 'pikachu', {
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 2,
        special: 2,
        insight: 2,
      },
    });
    const foe1 = makeMon('foe-1', 'FoeOne', 'pikachu', {
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 2,
        special: 2,
        insight: 2,
      },
    });
    const foe2 = makeMon('foe-2', 'FoeTwo', 'pikachu', {
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 2,
        special: 2,
        insight: 2,
      },
    });

    // foe-2 has +3 defense in modifiersByRefId AND Terastallized to Fire (weak to Ground)
    const foe2Tera = {
      ...createEmptyTransformation(),
      kind: 'terastallize' as const,
      teraType: 'Fire' as const,
    };
    const bf = {
      ...createClearedBattlefield(),
      battleFormat: '2v2' as const,
      allySideIds: ['ally-1', 'ally-2'],
      foeSideIds: ['foe-1', 'foe-2'],
      attackerScreens: ['reflect' as const], // protects ally-2 from physical Earthquake
      defenderScreens: [], // no screen on foes
      transformsByRefId: {
        'foe-2': foe2Tera,
      },
    };
    const arena = {
      ...createEmptyArenaState(),
      attackerId: 'ally-1',
      defenderId: 'foe-1',
      defenderModifiers: {},
      modifiersByRefId: {
        'foe-2': { defense: 3 },
      },
      battlefield: bf,
    };

    const targets = [
      { refId: 'foe-1', mon: foe1 },
      { refId: 'ally-2', mon: ally2 },
      { refId: 'foe-2', mon: foe2 },
    ];

    const progressiveTargets = targets.map(({ refId, mon }) => {
      const ctx = resolveTargetCombatContext({
        arena,
        battlefield: bf,
        targetRefId: refId,
        attackerRefId: 'ally-1',
        defenderRefId: 'foe-1',
      });
      const derived = calculateDerivedStats(
        mon,
        targetSpecies,
        'tabletop',
        ctx.modifiers,
        { activeTransform: ctx.transform },
      );
      return {
        targetRefId: refId,
        effectiveDefense: derived.effectiveDefense,
        damageInput: {
          attacker,
          attackerSpecies: atkSpecies,
          defender: mon,
          defenderSpecies: targetSpecies,
          move: eqMove,
          defenseMode: 'tabletop' as const,
          defenderModifiers: ctx.modifiers,
          defenderScreens: ctx.screens,
          defenderTransform: ctx.transform,
        },
      };
    });

    const prog = rollProgressiveMultiTargetDamage({
      targets: progressiveTargets,
      typeChart: TEST_TYPE_CHART,
      rng: alwaysSuccessRng,
    });

    // foe-2 (+3 defense) must be sorted FIRST (highest effectiveDefense = 5 vs 2)
    expect(prog.results[0]?.targetRefId).toBe('foe-2');
    expect(prog.results[0]?.effectiveDefense).toBe(5);

    // ally-2 receives attackerScreens (Reflect -> -1 damage) while foe-1 has no screen
    const ally2Roll = prog.resultsByTargetRefId['ally-2']!;
    const foe1Roll = prog.resultsByTargetRefId['foe-1']!;
    expect(ally2Roll.finalDamage).toBe(foe1Roll.finalDamage - 1);

    // foe-2's Tera Fire makes Ground Super Effective (+1) in effectiveness preview and damage roll
    const foe2Ctx = resolveTargetCombatContext({
      arena,
      battlefield: bf,
      targetRefId: 'foe-2',
    });
    const effPreview = getMoveEffectivenessPreview(
      eqMove,
      foe2,
      targetSpecies,
      TEST_TYPE_CHART,
      { defenderTransform: foe2Ctx.transform },
    );
    expect(effPreview.modifier).toBe(1);
    expect(prog.resultsByTargetRefId['foe-2']?.typeModifierApplied).toBe(1);
  });

  it('4. multi-target physical contact move against Rough Skin / Iron Barbs / Rocky Helmet computes contactRecoilToAttacker and accumulates attacker recoil', () => {
    const contactSpreadMove = makeMove('vortexpalla', 'Vortexpalla', {
      type: 'Normal',
      category: 'Physical',
      power: 3,
      target: 'allFoes',
      isRanged: false,
    });
    const species = makeSpecies('mon', 'Mon', ['Normal']);
    const attacker = makeMon('atk-1', 'Attacker', 'mon', { currentHp: 10 });
    const roughSkinFoe = makeMon('foe-1', 'Garchomp', 'mon', {
      abilityId: 'rough-skin',
    });
    const rockyHelmetIronBarbsFoe = makeMon('foe-2', 'Ferrothorn', 'mon', {
      abilityId: 'iron-barbs',
      heldItem: 'bitorzolelmo',
    });

    const prog = rollProgressiveMultiTargetDamage({
      targets: [
        {
          targetRefId: 'foe-1',
          damageInput: {
            attacker,
            attackerSpecies: species,
            defender: roughSkinFoe,
            defenderSpecies: species,
            move: contactSpreadMove,
            defenseMode: 'tabletop',
            itemsMap: TEST_ITEMS_MAP,
          },
        },
        {
          targetRefId: 'foe-2',
          damageInput: {
            attacker,
            attackerSpecies: species,
            defender: rockyHelmetIronBarbsFoe,
            defenderSpecies: species,
            move: contactSpreadMove,
            defenseMode: 'tabletop',
            itemsMap: TEST_ITEMS_MAP,
          },
        },
      ],
      typeChart: TEST_TYPE_CHART,
      rng: alwaysSuccessRng,
    });

    const foe1Roll = prog.resultsByTargetRefId['foe-1']!;
    const foe2Roll = prog.resultsByTargetRefId['foe-2']!;

    // Rough Skin = 1, Iron Barbs + Rocky Helmet = 2 -> total 3 contact recoil
    expect(foe1Roll.contactRecoilToAttacker).toBe(1);
    expect(foe1Roll.contactAbilityNote).toContain('Cartavetro/Spineferrate');
    expect(foe2Roll.contactRecoilToAttacker).toBe(2);
    expect(foe2Roll.contactAbilityNote).toContain('Bitorzolelmo');

    const agg = aggregateMultiTargetOutcome({
      attacker,
      perTargetResults: [
        {
          targetRefId: 'foe-1',
          targetName: 'Garchomp',
          status: 'active',
          damageDealt: foe1Roll.finalDamage,
          hpAfter: 5,
          recoilDamage: foe1Roll.contactRecoilToAttacker ?? 0,
        },
        {
          targetRefId: 'foe-2',
          targetName: 'Ferrothorn',
          status: 'active',
          damageDealt: foe2Roll.finalDamage,
          hpAfter: 5,
          recoilDamage: foe2Roll.contactRecoilToAttacker ?? 0,
        },
      ],
    });
    expect(agg.totalRecoilDamage).toBe(3);
  });

  it('5. applyMultiTargetCombatHitInArena and applyMultiTargetCombatHitInRoomDoc persist secondary target statModifiers into modifiersByRefId while preserving primary slot sync', () => {
    const baseArena = {
      ...createEmptyArenaState(),
      attackerId: 'ally-1',
      defenderId: 'foe-1',
      battlefield: {
        ...createClearedBattlefield(),
        battleFormat: '2v2' as const,
        allySideIds: ['ally-1', 'ally-2'],
        foeSideIds: ['foe-1', 'foe-2'],
      },
    };

    const payload = {
      attackerRefId: 'ally-1',
      targetResolutions: [
        {
          targetRefId: 'foe-1',
          damageDealt: 3,
          koTriggered: false,
          statModifiers: { defense: -1 },
        },
        {
          targetRefId: 'foe-2',
          damageDealt: 2,
          koTriggered: false,
          statModifiers: { defense: -4, special: 2 }, // defense clamps to -3
        },
      ],
      logEntries: [],
    };

    // Offline Arena helper
    const offlineRes = applyMultiTargetCombatHitInArena({
      arena: baseArena,
      payload,
      now: 1000,
    });

    // Primary defender sync remains unchanged
    expect(offlineRes.nextArena.defenderModifiers).toEqual({ defense: -1 });
    expect(offlineRes.nextArena.defenderModifierChannels).toEqual({
      defense: { buff: 0, debuff: 1 },
    });

    // Secondary target statModifiers persist into modifiersByRefId & modifierChannelsByRefId
    expect(offlineRes.nextArena.modifiersByRefId?.['foe-2']).toEqual({
      defense: -3,
      special: 2,
    });
    expect(offlineRes.nextArena.modifierChannelsByRefId?.['foe-2']).toEqual({
      defense: { buff: 0, debuff: 3 },
      special: { buff: 2, debuff: 0 },
    });

    // Subsequent turn context lookup immediately sees persisted secondary target modifiers
    const nextTurnFoe2Ctx = resolveTargetCombatContext({
      arena: offlineRes.nextArena,
      targetRefId: 'foe-2',
    });
    expect(nextTurnFoe2Ctx.modifiers).toEqual({ defense: -3, special: 2 });

    // Live RoomDocument helper writes arena with modifiersByRefId & modifierChannelsByRefId to Firestore fields
    const roomDoc: RoomDocument = {
      roomCode: 'TEST01',
      hostId: 'plr-1',
      createdAt: 1,
      updatedAt: 1,
      weather: 'none',
      defenseMode: 'tabletop',
      players: {},
      wildRoster: [],
      arena: baseArena,
      liveBattle: createEmptyLiveBattle(1),
    };
    const liveRes = applyMultiTargetCombatHitInRoomDoc(
      roomDoc,
      payload,
      'patch-1',
      2000,
    );
    const firestoreArena = liveRes.firestoreFields.arena as typeof offlineRes.nextArena;
    expect(firestoreArena.defenderModifiers).toEqual({ defense: -1 });
    expect(firestoreArena.modifiersByRefId?.['foe-2']).toEqual({
      defense: -3,
      special: 2,
    });
    expect(firestoreArena.modifierChannelsByRefId?.['foe-2']).toEqual({
      defense: { buff: 0, debuff: 3 },
      special: { buff: 2, debuff: 0 },
    });
  });
});
