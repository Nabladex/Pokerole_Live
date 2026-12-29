import { describe, expect, it, vi } from 'vitest';
import typeChartData from '../../public/data/typeChart.json';
import masterFightTabRaw from '../components/arena/MasterFightTab.tsx?raw';
import {
  buildBattleContext,
  resolveEffectiveMoveTypeWithContext,
} from '../components/arena/battleContextHelpers';
import useArenaDerivedStateRaw from '../components/arena/useArenaDerivedState.ts?raw';
import {
  executeArenaEndRound,
  type UseArenaEndRoundParams,
} from '../components/arena/useArenaEndRound';
import usePlayerArenaControllerRaw from '../components/playerArena/usePlayerArenaController.ts?raw';
import type { GameData } from '../hooks/useGameData';
import {
  createEmptyArenaState,
  createClearedBattlefield,
  type EndRoundCommitPayload,
} from '../services/roomHelpers';
import type {
  ActiveTransformation,
  BattlefieldState,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../types';
import {
  getMoveEffectivenessPreview,
  resolvePostMoveEffects,
  resolveReaction,
  rollDamage,
} from './combat';
import { getEffectiveMoveType } from './moveFormulas';
import { resolveBattleSides } from './multiBattle';
import {
  DYNABARRIERA_EFFECT,
  DYNABARRIERA_REACTION_PRIORITY,
  MAX_MOVE_EFFECT_REGISTRY,
  TERA_BLAST_MOVE_ID,
  checkMaxMoveRoundLimit,
  clearMaxMoveUsedThisRound,
  getEffectiveAvailableMoveIds,
  getMaxMoveEffectSpec,
  mapMoveToDynamaxMove,
  markMaxMoveUsedThisRound,
  tickTransformationEndOfRound,
} from './transformations';
import { createDefaultTurnTracker } from './turnTracker';

const TYPE_CHART = typeChartData as TypeChart;

function makeSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'pikachu',
    dexNumber: 25,
    name: 'Pikachu',
    types: ['Electric'],
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['static'],
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 0.4,
    weightKg: 6,
    descriptionIt: '',
    learnset: [],
    ...overrides,
  };
}

function makePokemon(
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'pikachu',
    nickname: 'Pikachu',
    rank: 'starter',
    abilityId: 'static',
    nature: 'Audace',
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 3,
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
    currentHp: 7,
    currentWill: 5,
    statuses: [],
    knownMoveIds: ['azione'],
    happiness: 2,
    loyalty: 2,
    trainingPoints: 0,
    ...overrides,
  };
}

function makeMove(overrides: Partial<MoveData> = {}): MoveData {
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

describe('Max Move Clash immunity against incoming Max Moves [p. 617]', () => {
  it('blocks defender Clash against incoming Dynamax/Gigamax Max Moves by default, allows Evasion, and permits Clash with Master override warning', () => {
    const attackerSpecies = makeSpecies({ id: 'charizard', types: ['Fire', 'Flying'] });
    const defenderSpecies = makeSpecies({ id: 'blastoise', types: ['Water'] });
    const attacker = makePokemon({ instanceId: 'atk', speciesId: 'charizard', nickname: 'Charizard' });
    const defender = makePokemon({ instanceId: 'def', speciesId: 'blastoise', nickname: 'Blastoise' });
    const fireMove = makeMove({ id: 'lanciafiamme', nameIt: 'Lanciafiamme', type: 'Fire', category: 'Special', power: 3 });
    const clashMove = makeMove({ id: 'idropompa', nameIt: 'Idropompa', type: 'Water', category: 'Special', power: 4 });
    const dynamaxTransform: ActiveTransformation = { kind: 'dynamax', roundsRemaining: 3 };
    const gigamaxTransform: ActiveTransformation = { kind: 'gigamax', roundsRemaining: 3 };

    const blockedDynamax = resolveReaction(
      'clash',
      defender,
      defenderSpecies,
      attackerSpecies,
      2,
      fireMove,
      'videogame',
      TYPE_CHART,
      {
        attacker,
        clashMove,
        attackerTransform: dynamaxTransform,
      },
      () => 0.99,
    );
    expect(blockedDynamax.allowed).toBe(false);
    expect(blockedDynamax.blockedReason).toContain('Dynafiammata');
    expect(blockedDynamax.blockedReason).toContain('[p. 617]');

    const blockedGigamax = resolveReaction(
      'clash',
      defender,
      defenderSpecies,
      attackerSpecies,
      2,
      fireMove,
      'videogame',
      TYPE_CHART,
      {
        attacker,
        clashMove,
        attackerTransform: gigamaxTransform,
      },
      () => 0.99,
    );
    expect(blockedGigamax.allowed).toBe(false);

    // Evasion against incoming Max Move remains allowed for non-Max defender
    const evasionAllowed = resolveReaction(
      'evasion',
      defender,
      defenderSpecies,
      attackerSpecies,
      2,
      fireMove,
      'videogame',
      TYPE_CHART,
      {
        attacker,
        attackerTransform: dynamaxTransform,
      },
      () => 0.99,
    );
    expect(evasionAllowed.allowed).toBe(true);

    // Master override permits Clash with soft warning
    const overrideClash = resolveReaction(
      'clash',
      defender,
      defenderSpecies,
      attackerSpecies,
      2,
      fireMove,
      'videogame',
      TYPE_CHART,
      {
        attacker,
        clashMove,
        attackerTransform: dynamaxTransform,
        masterOverride: true,
      },
      () => 0.99,
    );
    expect(overrideClash.allowed).toBe(true);
    expect(overrideClash.warningIt).toContain('Override Master');
    expect(overrideClash.warningIt).toContain('Dynafiammata');
    expect(overrideClash.warningIt).toContain('[p. 617]');
  });
});

describe('Max Move effect registry, base-effect replacement, Dynabarriera & Dynatenebre [p. 616-619]', () => {
  it('exposes complete declarative Max Move registry and Dynabarriera Shield/Reaction 5 metadata', () => {
    expect(Object.keys(MAX_MOVE_EFFECT_REGISTRY)).toHaveLength(18);
    expect(DYNABARRIERA_EFFECT.isBarrier).toBe(true);
    expect(DYNABARRIERA_EFFECT.isShield).toBe(true);
    expect(DYNABARRIERA_EFFECT.reactionPriority).toBe(DYNABARRIERA_REACTION_PRIORITY);
    expect(DYNABARRIERA_REACTION_PRIORITY).toBe(5);

    const supportMapping = mapMoveToDynamaxMove(
      makeMove({ id: 'riflesso', nameIt: 'Riflesso', type: 'Psychic', category: 'Support', power: 0 }),
      false,
    );
    expect(supportMapping.dynamaxNameIt).toBe('Dynabarriera');
    expect(supportMapping.isBarrier).toBe(true);
    expect(supportMapping.isShield).toBe(true);
    expect(supportMapping.reactionPriority).toBe(5);
    expect(supportMapping.bonusAccuracyDice).toBe(0);
    expect(supportMapping.bonusDamageDice).toBe(0);

    expect(getMaxMoveEffectSpec('Fire', 'Special').weather).toBe('sunny');
    expect(getMaxMoveEffectSpec('Water', 'Special').weather).toBe('rain');
    expect(getMaxMoveEffectSpec('Ice', 'Special').weather).toBe('hail');
    expect(getMaxMoveEffectSpec('Rock', 'Physical').weather).toBe('sandstorm');
    expect(getMaxMoveEffectSpec('Grass', 'Special').terrain).toBe('grassy');
    expect(getMaxMoveEffectSpec('Electric', 'Special').terrain).toBe('electric');
    expect(getMaxMoveEffectSpec('Psychic', 'Special').terrain).toBe('psychic');
    expect(getMaxMoveEffectSpec('Fairy', 'Special').terrain).toBe('misty');
    expect(getMaxMoveEffectSpec('Fight', 'Physical').allyStatChanges).toEqual({ strength: 1 });
    expect(getMaxMoveEffectSpec('Poison', 'Special').allyStatChanges).toEqual({ special: 1 });
    expect(getMaxMoveEffectSpec('Ground', 'Physical').allyStatChanges).toEqual({ spDefense: 1 });
    expect(getMaxMoveEffectSpec('Flying', 'Physical').allyStatChanges).toEqual({ dexterity: 1 });
    expect(getMaxMoveEffectSpec('Steel', 'Physical').allyStatChanges).toEqual({ defense: 1 });
    expect(getMaxMoveEffectSpec('Normal', 'Physical').targetStatChanges).toEqual({ dexterity: -1 });
    expect(getMaxMoveEffectSpec('Bug', 'Special').targetStatChanges).toEqual({ special: -1 });
    expect(getMaxMoveEffectSpec('Ghost', 'Special').targetStatChanges).toEqual({ defense: -1 });
    expect(getMaxMoveEffectSpec('Dragon', 'Physical').targetStatChanges).toEqual({ strength: -1 });

    // Dynatenebre [p. 619] intentionally has no automated stat drop
    const darkSpec = getMaxMoveEffectSpec('Dark', 'Physical');
    expect(darkSpec.requiresMasterRuling).toBe(true);
    expect(darkSpec.targetStatChanges).toBeUndefined();
    expect(darkSpec.masterRulingPromptIt).toContain('Speciale -1');
    expect(darkSpec.masterRulingPromptIt).toContain('Dif. Sp. -1');
  });

  it('replaces base move effects (drain, pivot, flinch) with registered Max Move effect while preserving Conchinella held-item heal', () => {
    const attacker = makePokemon({
      instanceId: 'atk',
      nickname: 'Venusaur',
      heldItem: 'conchinella',
    });
    const defender = makePokemon({ instanceId: 'def', nickname: 'Blastoise' });
    const gigaDrain = makeMove({
      id: 'gigassorbimento',
      nameIt: 'Gigassorbimento',
      type: 'Grass',
      category: 'Special',
      power: 3,
      effectIt: 'Assorbe metà del danno inflitto.',
    });

    const post = resolvePostMoveEffects({
      move: gigaDrain,
      damageDealt: 6,
      attacker,
      defender,
      attackerTransform: { kind: 'dynamax', roundsRemaining: 3 },
      chanceResults: [
        {
          descriptionIt: 'Tentennamento',
          status: 'flinch',
          roll: { dice: [6, 6], triggered: true },
        },
      ],
    });

    expect(post.isMaxMove).toBe(true);
    expect(post.maxMoveNameIt).toBe('Dynaflora');
    // Base drain & flinch are suppressed
    expect(post.drainHealHp).toBe(0);
    expect(post.applyFlinchToDefender).toBe(false);
    // Held-item Conchinella heal is preserved
    expect(post.shellBellHealHp).toBe(1);
    expect(post.attackerHealHp).toBe(1);
    // Max Move effect (Grassy Terrain) executes instead
    expect(post.nextTerrain).toBe('grassy');
    expect(post.terrainRounds).toBe(4);
  });

  it('applies Weather Rock bonus rounds and respects Extreme Weather hierarchy on weather Max Moves', () => {
    const attacker = makePokemon({
      instanceId: 'atk',
      nickname: 'Charizard',
      heldItem: 'rocciacalda',
    });
    const defender = makePokemon({ instanceId: 'def', nickname: 'Kyogre', abilityId: 'mare-primordiale' });
    const fireMove = makeMove({
      id: 'fuocobomba',
      nameIt: 'Fuocobomba',
      type: 'Fire',
      category: 'Special',
      power: 4,
    });

    const sunnyPost = resolvePostMoveEffects({
      move: fireMove,
      damageDealt: 4,
      attacker,
      defender: makePokemon({ instanceId: 'def-2', nickname: 'Snorlax' }),
      weather: 'none',
      attackerTransform: { kind: 'gigamax', roundsRemaining: 3 },
    });
    expect(sunnyPost.nextWeather).toBe('sunny');
    expect(sunnyPost.weatherRockBonusRounds).toBeGreaterThan(0);
    expect(sunnyPost.weatherRounds).toBe(4 + sunnyPost.weatherRockBonusRounds);

    // Extreme weather blocks Dynafiammata unless Master override is enabled
    const blockedByExtreme = resolvePostMoveEffects({
      move: fireMove,
      damageDealt: 4,
      attacker,
      defender,
      weather: 'heavy-rain',
      attackerTransform: { kind: 'dynamax', roundsRemaining: 3 },
    });
    expect(blockedByExtreme.nextWeather).toBeNull();
    expect(blockedByExtreme.eventsIt.some((e) => e.includes('Dynafiammata'))).toBe(true);

    const overrideExtreme = resolvePostMoveEffects({
      move: fireMove,
      damageDealt: 4,
      attacker,
      defender,
      weather: 'heavy-rain',
      attackerTransform: { kind: 'dynamax', roundsRemaining: 3 },
      masterOverride: true,
    });
    expect(overrideExtreme.nextWeather).toBe('sunny');
  });

  it('applies Dynabarriera Shield/Reaction 5 on Support moves and suppresses base screen/hazard effects', () => {
    const attacker = makePokemon({ instanceId: 'atk', nickname: 'Corviknight' });
    const defender = makePokemon({ instanceId: 'def', nickname: 'Rillaboom' });
    const reflectMove = makeMove({
      id: 'riflesso',
      nameIt: 'Riflesso',
      type: 'Psychic',
      category: 'Support',
      power: 0,
      target: 'battlefield',
    });

    const post = resolvePostMoveEffects({
      move: reflectMove,
      damageDealt: 0,
      attacker,
      defender,
      attackerTransform: { kind: 'dynamax', roundsRemaining: 2 },
    });

    expect(post.isMaxMove).toBe(true);
    expect(post.isDynabarriera).toBe(true);
    expect(post.dynabarrieraReactionPriority).toBe(5);
    expect(post.maxMoveNameIt).toBe('Dynabarriera');
    expect(post.addAttackerScreen).toBeNull();
    expect(post.eventsIt.some((e) => e.includes('Dynabarriera') && e.includes('Reazione 5'))).toBe(true);
  });

  it('applies ally stat boosts and target stat drops for unambiguous Max Moves', () => {
    const attacker = makePokemon({ instanceId: 'atk', nickname: 'Machamp' });
    const defender = makePokemon({ instanceId: 'def', nickname: 'Gengar' });

    const fightPost = resolvePostMoveEffects({
      move: makeMove({ id: 'zuffa', nameIt: 'Zuffa', type: 'Fight', category: 'Physical', power: 4 }),
      damageDealt: 5,
      attacker,
      defender,
      attackerTransform: { kind: 'dynamax', roundsRemaining: 3 },
    });
    expect(fightPost.attackerStatChanges).toEqual({ strength: 1 });
    expect(fightPost.defenderStatBoosts).toBeUndefined();

    const ghostPost = resolvePostMoveEffects({
      move: makeMove({ id: 'palla-ombra', nameIt: 'Palla Ombra', type: 'Ghost', category: 'Special', power: 3 }),
      damageDealt: 4,
      attacker,
      defender,
      attackerTransform: { kind: 'dynamax', roundsRemaining: 3 },
    });
    expect(ghostPost.defenderStatBoosts).toEqual({ defense: -1 });
    expect(ghostPost.attackerStatChanges).toBeUndefined();
  });

  it('excludes Dynatenebre [p. 619] from automated stat drops and emits a Master ruling prompt', () => {
    const attacker = makePokemon({ instanceId: 'atk', nickname: 'Umbreon' });
    const defender = makePokemon({ instanceId: 'def', nickname: 'Alakazam' });
    const darkMove = makeMove({
      id: 'neropulsar',
      nameIt: 'Neropulsar',
      type: 'Dark',
      category: 'Special',
      power: 3,
    });

    const post = resolvePostMoveEffects({
      move: darkMove,
      damageDealt: 4,
      attacker,
      defender,
      attackerTransform: { kind: 'dynamax', roundsRemaining: 3 },
    });

    expect(post.isMaxMove).toBe(true);
    expect(post.maxMoveNameIt).toBe('Dynatenebre');
    expect(post.defenderStatBoosts).toBeUndefined();
    expect(post.attackerStatChanges).toBeUndefined();
    expect(post.maxMoveRequiresMasterRuling).toBe(true);
    expect(post.maxMoveMasterRulingPromptIt).toContain('[p. 619]');
    expect(post.warningIt).toContain('Dynatenebre');
    expect(post.eventsIt.some((e) => e.includes('Dynatenebre') && e.includes('[p. 619]'))).toBe(true);
  });
});

describe('Per-round Max Move limit & end-of-round reset [p. 617]', () => {
  it('emits soft warning on second Max Move in the same round, supports Master override, and resets on end of round', async () => {
    const species = makeSpecies({ id: 'pikachu', types: ['Electric'] });
    const pokemon = makePokemon({ instanceId: 'pk-1', nickname: 'Pikachu' });

    // Legacy transform without maxMoveUsedThisRound defaults to unused
    const freshTransform: ActiveTransformation = { kind: 'dynamax', roundsRemaining: 3 };
    const firstCheck = checkMaxMoveRoundLimit(freshTransform, { pokemonName: 'Pikachu', moveName: 'Dynasaetta' });
    expect(firstCheck.alreadyUsedThisRound).toBe(false);
    expect(firstCheck.warningIt).toBeUndefined();

    const usedTransform = markMaxMoveUsedThisRound(freshTransform);
    expect(usedTransform.maxMoveUsedThisRound).toBe(true);

    const secondCheck = checkMaxMoveRoundLimit(usedTransform, { pokemonName: 'Pikachu', moveName: 'Dynasaetta' });
    expect(secondCheck.alreadyUsedThisRound).toBe(true);
    expect(secondCheck.overriddenByMaster).toBe(false);
    expect(secondCheck.warningIt).toContain('[p. 617]');

    const overrideCheck = checkMaxMoveRoundLimit(usedTransform, {
      pokemonName: 'Pikachu',
      moveName: 'Dynasaetta',
      masterOverride: true,
    });
    expect(overrideCheck.alreadyUsedThisRound).toBe(true);
    expect(overrideCheck.overriddenByMaster).toBe(true);
    expect(overrideCheck.warningIt).toContain('Override Master');

    expect(clearMaxMoveUsedThisRound(usedTransform).maxMoveUsedThisRound).toBeUndefined();

    // tickTransformationEndOfRound clears maxMoveUsedThisRound when continuing and when expiring
    const tickedContinue = tickTransformationEndOfRound(pokemon, species, 'videogame', usedTransform);
    expect(tickedContinue.transform.kind).toBe('dynamax');
    expect(tickedContinue.transform.roundsRemaining).toBe(2);
    expect(tickedContinue.transform.maxMoveUsedThisRound).toBeUndefined();

    const tickedExpire = tickTransformationEndOfRound(
      pokemon,
      species,
      'videogame',
      { kind: 'dynamax', roundsRemaining: 1, maxMoveUsedThisRound: true },
    );
    expect(tickedExpire.transform.kind).toBe('none');
    expect(tickedExpire.transform.maxMoveUsedThisRound).toBeUndefined();

    // executeArenaEndRound clears maxMoveUsedThisRound on active battlefield transforms
    let committedPayload: EndRoundCommitPayload | null = null;
    const bf: BattlefieldState = {
      ...createClearedBattlefield(),
      attackerTransform: usedTransform,
      transformsByRefId: { 'pk-1': usedTransform },
    };
    const arena = createEmptyArenaState();
    const turnTracker = createDefaultTurnTracker();
    const params: UseArenaEndRoundParams = {
      data: {
        speciesMap: { pikachu: species },
        movesMap: {},
        itemsMap: {},
        abilitiesMap: {},
        typeChart: TYPE_CHART,
      } as unknown as GameData,
      activeArena: arena,
      activeWeather: 'none',
      activeBattlefield: bf,
      activeDefenseMode: 'videogame',
      activeTurnTracker: turnTracker,
      activeTurnEntry: null,
      canAdvanceCurrentTurn: false,
      trickRoomActive: false,
      attacker: pokemon,
      defender: null,
      attackerRefId: 'pk-1',
      defenderRefId: null,
      attackerSpecies: species,
      defenderSpecies: undefined,
      attackerMaxHp: 7,
      defenderMaxHp: undefined,
      combatantsById: { 'pk-1': pokemon },
      battleSides: resolveBattleSides({
        battlefield: bf,
        attackerId: 'pk-1',
        defenderId: null,
      }),
      applyHeldBerryCheck: (p) => ({ pokemon: p, logText: null }),
      commitEndRoundUnified: vi.fn(async (payload: EndRoundCommitPayload) => {
        committedPayload = payload;
        return { ok: true };
      }),
      mutateCombatantPokemon: vi.fn(),
      patchBattlefield: vi.fn(),
      patchLiveBattle: vi.fn(),
      buildHpByRefId: () => ({ 'pk-1': pokemon.currentHp }),
      syncTurnTrackerUpdate: vi.fn(),
      resolveCombatantByRef: (refId) => (refId === 'pk-1' ? pokemon : null),
      logCombatEvent: vi.fn(),
      onResetForNewRound: vi.fn(),
      onResetForTurnAdvance: vi.fn(),
    };

    await executeArenaEndRound(params);
    expect(committedPayload).not.toBeNull();
    expect(committedPayload!.battlefieldPatch?.attackerTransform?.maxMoveUsedThisRound).toBeUndefined();
    expect(committedPayload!.battlefieldPatch?.transformsByRefId?.['pk-1']?.maxMoveUsedThisRound).toBeUndefined();
  });
});

describe('Temporary Terascoppio selector wiring & Tera type conversion for Terascoppio/Teracluster [p. 520, 624]', () => {
  it('grants temporary Terascoppio only while Terastallized without mutating knownMoveIds and wires all Arena selectors', () => {
    const mon = makePokemon({ knownMoveIds: ['azione', 'fulmine'] });
    const tera: ActiveTransformation = { kind: 'terastallize', teraType: 'Fire' };

    expect(getEffectiveAvailableMoveIds(mon, undefined)).toEqual(['azione', 'fulmine']);
    expect(getEffectiveAvailableMoveIds(mon, tera)).toEqual([
      'azione',
      'fulmine',
      TERA_BLAST_MOVE_ID,
    ]);
    // Permanent knownMoveIds is never mutated
    expect(mon.knownMoveIds).toEqual(['azione', 'fulmine']);
    // Removed automatically when Terastallization ends
    expect(getEffectiveAvailableMoveIds(mon, { kind: 'none' })).toEqual(['azione', 'fulmine']);

    // Verify Player & Master Arena controllers wire getEffectiveAvailableMoveIds
    expect(usePlayerArenaControllerRaw).toContain('getEffectiveAvailableMoveIds(');
    expect(masterFightTabRaw).toContain('getEffectiveAvailableMoveIds(');
    expect(useArenaDerivedStateRaw).toContain('getEffectiveAvailableMoveIds(');
  });

  it('converts terascoppio and teracluster to active Tera type in getEffectiveMoveType, battleContextHelpers, preview, Clash, and rollDamage (STAB, Effectiveness, +5 First-Move)', () => {
    const terascoppio = makeMove({
      id: 'terascoppio',
      name: 'Tera Blast',
      nameIt: 'Terascoppio',
      type: 'Normal',
      category: 'Special',
      power: 3,
      damageAttributes: ['special'],
    });
    const teracluster = makeMove({
      id: 'teracluster',
      name: 'Tera Starstorm',
      nameIt: 'Teracluster',
      type: 'Normal',
      category: 'Special',
      power: 5,
      damageAttributes: ['special'],
    });
    const teraFire: ActiveTransformation = {
      kind: 'terastallize',
      teraType: 'Fire',
      teraFirstMoveUsed: false,
    };

    // 3-arg backward compatibility stays Normal
    expect(getEffectiveMoveType(terascoppio, 'none', 'none')).toBe('Normal');
    expect(getEffectiveMoveType(teracluster, 'none', 'none')).toBe('Normal');

    // 4-arg with Terastallization converts to active Tera type
    expect(getEffectiveMoveType(terascoppio, 'none', 'none', teraFire)).toBe('Fire');
    expect(getEffectiveMoveType(teracluster, 'none', 'none', teraFire)).toBe('Fire');

    // battleContextHelpers propagates activeTransform
    expect(
      resolveEffectiveMoveTypeWithContext(
        terascoppio,
        buildBattleContext({ weather: 'none', terrain: 'none', activeTransform: teraFire }),
      ),
    ).toBe('Fire');

    // Effectiveness preview reflects Fire type against Grass (Super Effective) and Ghost (no longer Immune!)
    const grassSpecies = makeSpecies({ id: 'bulbasaur', types: ['Grass'] });
    const ghostSpecies = makeSpecies({ id: 'gengar', types: ['Ghost'] });
    const defender = makePokemon({ instanceId: 'def', speciesId: 'bulbasaur' });

    const previewGrass = getMoveEffectivenessPreview(
      terascoppio,
      defender,
      grassSpecies,
      TYPE_CHART,
      { attackerTransform: teraFire },
    );
    expect(previewGrass.modifier).toBe(1);
    expect(previewGrass.immune).toBe(false);

    const previewGhostNormal = getMoveEffectivenessPreview(
      teracluster,
      defender,
      ghostSpecies,
      TYPE_CHART,
    );
    expect(previewGhostNormal.immune).toBe(true);

    const previewGhostTeraFire = getMoveEffectivenessPreview(
      teracluster,
      defender,
      ghostSpecies,
      TYPE_CHART,
      { attackerTransform: teraFire },
    );
    expect(previewGhostTeraFire.immune).toBe(false);

    // rollDamage applies Fire STAB, Super Effective (+1), and +5 First-Move matching Tera Type bonus
    const fireAttackerSpecies = makeSpecies({ id: 'charizard', types: ['Fire', 'Flying'] });
    const fireAttacker = makePokemon({ instanceId: 'atk', speciesId: 'charizard', nickname: 'Charizard' });

    const dmgRoll = rollDamage(
      {
        attacker: fireAttacker,
        attackerSpecies: fireAttackerSpecies,
        defender,
        defenderSpecies: grassSpecies,
        move: terascoppio,
        defenseMode: 'videogame',
        attackerTransform: teraFire,
      },
      TYPE_CHART,
      () => 0.99,
    );
    expect(dmgRoll.breakdown.stab).toBe(1);
    expect(dmgRoll.typeModifierApplied).toBe(1);
    // Base special (3) + power (3) + STAB (1) + Tera First-Move matching type (+5) - defender insight (2) = 10 raw dice
    expect(dmgRoll.breakdown.targetDefenseValue).toBe(2);
    expect(dmgRoll.breakdown.rawPool).toBe(10);
    expect(dmgRoll.formulaSummaryText).toContain('1 STAB');
    expect(dmgRoll.formulaSummaryText).toContain('+5');
    expect(dmgRoll.formulaSummaryText).toContain('Super Efficace');
  });
});
