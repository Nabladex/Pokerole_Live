import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../i18n')>();
  return {
    ...actual,
    useI18n: () => {
      const lang = actual.getLanguage();
      return {
        lang,
        intlLocale: actual.getIntlLocale(lang),
        dataOverlayVersion: actual.getEnDataOverlayVersion(),
        setLanguage: actual.setLanguage,
        toggleLanguage: actual.toggleLanguage,
        t: (
          key: Parameters<typeof actual.translate>[0],
          params?: Parameters<typeof actual.translate>[1],
        ) => actual.translate(key, params, lang),
      };
    },
  };
});

import type { GameData } from '../../hooks/useGameData';
import {
  calculateDerivedStats,
  createEmptyBattlefield,
  normalizeTrainer,
} from '../../engine';
import { enMessages } from '../../i18n/en';
import {
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnDataOverlayForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import type {
  ArenaState,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  StatModifiers,
  TypeChart,
} from '../../types';
import actionsMenuPanelSource from './ActionsMenuPanel.tsx?raw';
import bagCaptureTeamPanelsSource from './BagCaptureTeamPanels.tsx?raw';
import {
  ActionsMenuPanel,
  AdvancedOptionsDisclosure,
} from './ActionsMenuPanel';
import {
  BagMenuPanel,
  CaptureMenuPanel,
  TeamMenuPanel,
} from './BagCaptureTeamPanels';
import type { PlayerArenaViewProps } from './types';
import type { PlayerArenaCtx } from './usePlayerArenaController';

function makeEmptyModifiers(): StatModifiers {
  return {
    strength: 0,
    special: 0,
    dexterity: 0,
    defense: 0,
    spDefense: 0,
    accuracy: 0,
  };
}

function makeSpecies(
  id: string,
  name: string,
  types: PokemonSpecies['types'] = ['Normal'],
): PokemonSpecies {
  return {
    id,
    dexNumber: 25,
    name,
    nameIt: name,
    types,
    recommendedRank: 'starter',
    baseHp: 5,
    attributes: {
      strength: { min: 1, max: 4 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 4 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 4 },
    },
    abilities: ['statico'],
    learnset: [],
  } as unknown as PokemonSpecies;
}

function makePokemon(
  instanceId: string,
  speciesId: string,
  nickname: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId,
    speciesId,
    nickname,
    rank: 'rookie',
    nature: 'Ardita',
    abilityId: 'statico',
    isWild: false,
    currentHp: 5,
    currentWill: 3,
    happiness: 2,
    loyalty: 2,
    trainingPoints: 0,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 2, clever: 1 },
    skills: {
      brawl: 1,
      channel: 2,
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
    knownMoveIds: ['protezione'],
    statuses: [],
    ...overrides,
  } as unknown as PokemonInstance;
}

function makeGameData(): GameData {
  const pikachu = makeSpecies('pikachu', 'Pikachu', ['Electric']);
  const zubat = makeSpecies('zubat', 'Zubat', ['Poison', 'Flying']);
  const oddish = makeSpecies('oddish', 'Oddish', ['Grass', 'Poison']);

  const protect = {
    id: 'protezione',
    name: 'Protect',
    nameIt: 'Protezione',
    type: 'Normal',
    category: 'Support',
    power: 0,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['evasion'],
    damageAttribute: 'none',
    target: 'self',
    priority: 4,
    effectIt: 'Protegge il Pokémon.',
    tags: [],
  } as unknown as MoveData;

  const uTurn = {
    id: 'retromarcia',
    name: 'U-turn',
    nameIt: 'Retromarcia',
    type: 'Bug',
    category: 'Physical',
    power: 3,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    damageAttribute: 'strength',
    target: 'single',
    priority: 0,
    effectIt: 'Attacca e cambia.',
    tags: [],
  } as unknown as MoveData;

  const potion = {
    id: 'pozione',
    name: 'Potion',
    nameIt: 'Pozione',
    category: 'healing',
    effectIt: 'Recupera 2 PS.',
    healHp: 2,
  } as unknown as ItemData;

  const duskBall = {
    id: 'dusk-ball',
    name: 'Dusk Ball',
    nameIt: 'Scuro Ball',
    category: 'pokeball',
    effectIt: '4 dadi (+4 in caverna, +5 di notte).',
  } as unknown as ItemData;

  return {
    pokedex: [pikachu, zubat, oddish],
    speciesMap: { pikachu, zubat, oddish },
    moves: [protect, uTurn],
    movesMap: { protezione: protect, retromarcia: uTurn },
    abilities: [],
    abilitiesMap: {},
    items: [potion, duskBall],
    itemsMap: { pozione: potion, 'dusk-ball': duskBall },
    typeChart: {} as TypeChart,
  };
}

function makePropsAndCtx(
  pOverrides: Partial<PlayerArenaViewProps> = {},
  ctxOverrides: Partial<PlayerArenaCtx> = {},
): { p: PlayerArenaViewProps; ctx: PlayerArenaCtx } {
  const data = pOverrides.data ?? makeGameData();
  const attacker =
    pOverrides.attacker ??
    makePokemon('ally-1', 'pikachu', 'Sparky', {
      rank: 'rookie',
      currentHp: 4,
      statuses: [
        { id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 },
        { id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 },
      ],
    });
  const benchMon = makePokemon('ally-2', 'oddish', 'Sprout', {
    rank: 'advanced',
    currentHp: 0,
  });
  const wildFoe =
    pOverrides.defender ??
    makePokemon('wild-1', 'zubat', 'Zubat', {
      isWild: true,
      rank: 'starter',
      currentHp: 3,
      statuses: [{ id: 'poison', roundsElapsed: 1, treatmentSuccesses: 0 }],
    });
  const uncatchableFoe = makePokemon('wild-2', 'oddish', 'BossOddish', {
    isWild: true,
    rank: 'expert',
    currentHp: 5,
    specialWildTag: 'uncatchable',
  });

  const battlefield = pOverrides.battlefield ?? createEmptyBattlefield();
  const arena: ArenaState = {
    battleStatus: 'active',
    round: 3,
    attackerId: attacker.instanceId,
    defenderId: 'wild:wild-1',
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: { ...makeEmptyModifiers(), strength: -6, special: 6 },
    defenderModifiers: makeEmptyModifiers(),
    battlefield,
    combatLog: [],
    ...pOverrides.arena,
  };

  const trainer = normalizeTrainer({
    name: 'Red',
    inventory: {
      pozione: 3,
      'poke-ball': 2,
      'dusk-ball': 1,
    },
  });

  const noop = () => {};

  const p: PlayerArenaViewProps = {
    data,
    isLive: false,
    roomCode: null,
    roomPlayerId: 'player-1',
    isRoomMaster: false,
    trainer,
    ownTeam: [
      { refId: 'ally-1', pokemon: attacker },
      { refId: 'ally-2', pokemon: benchMon },
    ],
    attacker,
    defender: wildFoe,
    attackerSpecies: data.speciesMap.pikachu,
    defenderSpecies: data.speciesMap.zubat,
    attackerDerived: calculateDerivedStats(
      attacker,
      data.speciesMap.pikachu,
      'videogame',
      arena.attackerModifiers,
    ),
    defenderDerived: calculateDerivedStats(
      wildFoe,
      data.speciesMap.zubat,
      'videogame',
      arena.defenderModifiers,
    ),
    attackerRefId: 'ally-1',
    defenderRefId: 'wild:wild-1',
    attackerIgnoredPain: 0,
    defenderIgnoredPain: 0,
    arena,
    battlefield,
    masterBattleOptions: {
      freePokeballs: false,
      allowFreeTransformations: false,
      dynamaxSpotActive: false,
      hideMoveEffectiveness: false,
    },
    groups: [
      {
        key: 'team',
        label: 'Red',
        items: [
          { refId: 'ally-1', pokemon: attacker },
          { refId: 'ally-2', pokemon: benchMon },
        ],
      },
      {
        key: 'wild',
        label: 'Wild',
        items: [{ refId: 'wild:wild-1', pokemon: wildFoe }],
      },
    ],
    activeWeather: 'rain',
    sceneClock: {
      day: 4,
      timeOfDay: 'night',
      environment: 'cave',
      sceneCount: 1,
    },
    hasCaptureEnvOverride: true,
    onResetCaptureFlags: noop,
    onSetCaptureFlag: noop,
    inCave: true,
    isNight: true,
    inWater: false,
    combatantSlots: [
      {
        refId: 'wild:wild-1',
        pokemon: wildFoe,
        species: data.speciesMap.zubat,
        displayName: 'Zubat',
        side: 'foe',
        maxHp: 5,
      },
      {
        refId: 'wild:wild-2',
        pokemon: uncatchableFoe,
        species: data.speciesMap.oddish,
        displayName: 'BossOddish',
        side: 'foe',
        maxHp: 6,
      },
    ],
    activeMoveId: 'protezione',
    accuracyResult: null,
    reactionResult: null,
    damageResult: null,
    damageApplied: false,
    effectsApplied: false,
    attackerInit: null,
    defenderInit: null,
    ballId: 'dusk-ball',
    throwResult: {
      throwerName: 'Red',
      pool: 4,
      successes: 3,
    } as unknown as PlayerArenaViewProps['throwResult'],
    captureResult: null,
    addedCaughtMsg: null,
    holdBackHalf: false,
    shieldActive: false,
    extraDice: 0,
    hasClashMove: true,
    hideEnemyDetails: false,
    useZMoveNext: false,
    onSelectMove: noop,
    onUseMove: noop,
    onUseMultiHit: noop,
    onToggleZMove: noop,
    onActivateMega: noop,
    onMaintainMega: noop,
    onEndTransform: noop,
    onActivateDynamax: noop,
    onActivateTera: noop,
    onMorphosynchroCure: noop,
    onUseBagItem: () => null,
    onReaction: noop,
    onUseReactionMove: noop,
    onCompletePivotSwitch: noop,
    onSkipPivotSwitch: noop,
    onApplyDamage: noop,
    onApplyEffects: noop,
    onEndRound: noop,
    onSpendWill: noop,
    onRollInitiative: noop,
    onSelectCombatant: noop,
    onSwap: noop,
    onSelectBall: noop,
    onRollThrow: noop,
    onAttemptCapture: noop,
    onAddCaught: noop,
    onPatchBattle: noop,
    onWeather: noop,
    onActionNumber: noop,
    onModifier: noop,
    onResetModifiers: noop,
    onClearLog: noop,
    ...pOverrides,
  };

  const ctx = {
    panel: 'bag',
    setPanel: noop,
    teamSide: 'attacker',
    setTeamSide: noop,
    setBagTargetRefId: noop,
    setBagFeedbackState: noop,
    effectiveBagTargetRefId: 'ally-1',
    bagFeedbackScopeKey: '3:ally-1',
    bagFeedback: null,
    usableBagItems: [data.itemsMap.pozione],
    isLiveNonMaster: false,
    controlsAttacker: true,
    isSelectedMoveNeverMiss: false,
    reactionMoveEntries: [
      {
        side: 'attacker',
        move: data.movesMap.protezione,
        ownerName: 'Sparky',
        targetImmune: false,
      },
    ],
    pain: 1,
    canReact: true,
    hasParallelPendingReactionsToResolve: false,
    isRefOwnedByLocalPlayer: (refId: string | null | undefined) =>
      refId === 'ally-1' || refId === 'ally-2',
    isEnemyDetailsHiddenForRef: () => false,
    isAttackerKo: false,
    hasPivot: false,
    attackerShortName: 'Sparky',
    defenderShortName: 'Zubat',
    attackerSlotLabel: 'Sparky',
    defenderSlotLabel: 'Zubat',
    turnTracker: undefined,
    activeTurnEntry: null,
    ...ctxOverrides,
  } as unknown as PlayerArenaCtx;

  return { p, ctx };
}

describe('Player Arena PR 2 i18n (BagCaptureTeamPanels & ActionsMenuPanel)', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    setEnMessagesForTests(enMessages);
    setEnDataOverlayForTests({
      species: {},
      moves: {
        protezione: { name: 'Protect' },
        retromarcia: { name: 'U-turn' },
      },
      abilities: {},
      items: {
        pozione: { name: 'Potion', effect: 'Restores 2 HP.' },
        'poke-ball': { name: 'Poké Ball' },
        'great-ball': { name: 'Great Ball' },
        'dusk-ball': { name: 'Dusk Ball' },
        'dive-ball': { name: 'Dive Ball' },
      },
    });
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    vi.restoreAllMocks();
  });

  it('removes all *_IT map imports from BagCaptureTeamPanels.tsx and ActionsMenuPanel.tsx', () => {
    expect(bagCaptureTeamPanelsSource).not.toMatch(
      /\b(TIME_OF_DAY_LABELS_IT|SCENE_ENVIRONMENT_LABELS_IT|STATUS_LABELS_IT|RANK_CONFIGS)\b/,
    );
    expect(actionsMenuPanelSource).not.toMatch(/\bSTATUS_LABELS_IT\b/);
  });

  it('localizes BagMenuPanel headers, HP labels, item names, item effects, and empty states in IT and EN', () => {
    const { p, ctx } = makePropsAndCtx();

    setLanguage('it');
    const htmlIt = renderToStaticMarkup(createElement(BagMenuPanel, { p, ctx }));
    expect(htmlIt).toContain('Scegli bersaglio nella tua squadra');
    expect(htmlIt).toContain('(4 PS)');
    expect(htmlIt).toContain('(KO)');
    expect(htmlIt).toContain('Pozione');
    expect(htmlIt).toContain('Recupera 2 PS.');

    setLanguage('en');
    const htmlEn = renderToStaticMarkup(createElement(BagMenuPanel, { p, ctx }));
    expect(htmlEn).toContain('Choose a target from your team');
    expect(htmlEn).toContain('(4 HP)');
    expect(htmlEn).toContain('(KO)');
    expect(htmlEn).toContain('Potion');
    expect(htmlEn).toContain('Restores 2 HP.');
    expect(htmlEn).not.toContain('Scegli bersaglio');
    expect(htmlEn).not.toContain('Pozione');
    expect(htmlEn).not.toContain('Recupera 2 PS');

    // Empty state
    const empty = makePropsAndCtx({ ownTeam: [] }, { usableBagItems: [] });
    const htmlEmptyEn = renderToStaticMarkup(
      createElement(BagMenuPanel, { p: empty.p, ctx: empty.ctx }),
    );
    expect(htmlEmptyEn).toContain('No Pokémon in your team.');
    expect(htmlEmptyEn).toContain('No battle-usable items available in your Bag');
    expect(htmlEmptyEn).not.toContain('Nessun oggetto');
  });

  it('localizes CaptureMenuPanel scene clock, targets, Poké Balls, flags, disabled reasons, and throw controls in IT and EN', () => {
    const { p, ctx } = makePropsAndCtx({}, { panel: 'capture' });

    setLanguage('it');
    const htmlIt = renderToStaticMarkup(
      createElement(CaptureMenuPanel, { p, ctx }),
    );
    expect(htmlIt).toContain('Scena:');
    expect(htmlIt).toContain('G4');
    expect(htmlIt).toContain('Notte');
    expect(htmlIt).toContain('Caverna');
    expect(htmlIt).toContain('Ripristina da Scena');
    expect(htmlIt).toContain('Bersaglio cattura');
    expect(htmlIt).toContain('Avvelenamento');
    expect(htmlIt).toContain('Non catturabile');
    expect(htmlIt).toContain('Scuro Ball');
    expect(htmlIt).toContain('Mega Ball');
    expect(htmlIt).toContain('Tira il lancio');
    expect(htmlIt).toContain('Lancia Scuro Ball!');
    expect(htmlIt).toContain('aria-label="Lancia Scuro Ball su Zubat"');
    expect(htmlIt).toContain('Lancio di');
    expect(htmlIt).toContain('successi');

    setLanguage('en');
    const htmlEn = renderToStaticMarkup(
      createElement(CaptureMenuPanel, { p, ctx }),
    );
    expect(htmlEn).toContain('Scene:');
    expect(htmlEn).toContain('D4');
    expect(htmlEn).toContain('Night');
    expect(htmlEn).toContain('Cave');
    expect(htmlEn).toContain('Reset from Scene');
    expect(htmlEn).toContain('Capture target');
    expect(htmlEn).toContain('(3/5 HP)');
    expect(htmlEn).toContain('Poison');
    expect(htmlEn).toContain('Uncatchable');
    expect(htmlEn).toContain('Dusk Ball');
    expect(htmlEn).toContain('Great Ball');
    expect(htmlEn).toContain('Roll throw');
    expect(htmlEn).toContain('Throw Dusk Ball!');
    expect(htmlEn).toContain('aria-label="Throw Dusk Ball at Zubat"');
    expect(htmlEn).toContain('Throw by');
    expect(htmlEn).toContain('successes');

    expect(htmlEn).not.toContain('Scena:');
    expect(htmlEn).not.toContain('Bersaglio cattura');
    expect(htmlEn).not.toContain('Avvelenamento');
    expect(htmlEn).not.toContain('Non catturabile');
    expect(htmlEn).not.toContain('Scuro Ball');
    expect(htmlEn).not.toContain('Mega Ball');
    expect(htmlEn).not.toContain('Tira il lancio');
    expect(htmlEn).not.toContain('Lancia ');

    // NPC disabled reason + Dive Ball flag in EN
    const npcCase = makePropsAndCtx(
      { isNpcBattle: true, ballId: 'dive-ball' },
      { panel: 'capture' },
    );
    const htmlNpcEn = renderToStaticMarkup(
      createElement(CaptureMenuPanel, { p: npcCase.p, ctx: npcCase.ctx }),
    );
    expect(htmlNpcEn).toContain(
      'You cannot catch an NPC Trainer&#x27;s Pokémon.',
    );
    expect(htmlNpcEn).toContain('In Water (');
    expect(htmlNpcEn).toContain(' dice)');
    expect(htmlNpcEn).not.toContain('Allenatore PNG');
    expect(htmlNpcEn).not.toContain('In Acqua');
  });

  it('localizes TeamMenuPanel pivot prompt, ranks, statuses, disabled tooltips, and swap button in IT and EN', () => {
    const { p, ctx } = makePropsAndCtx(
      {
        pendingPivotSwitch: {
          fromRefId: 'ally-1',
          fromNickname: 'Sparky',
          moveNameIt: 'Retromarcia',
          passesStatBoosts: true,
          savedActionNumber: 2,
        },
      },
      { panel: 'team', hasPivot: true },
    );

    setLanguage('it');
    const htmlIt = renderToStaticMarkup(
      createElement(TeamMenuPanel, { p, ctx }),
    );
    expect(htmlIt).toContain('Cambio Pivot (Retromarcia) — Chi mandi in campo?');
    expect(htmlIt).toContain('Mantiene Iniziativa e Azione #');
    expect(htmlIt).toContain('e trasferisce i Modificatori!');
    expect(htmlIt).toContain('Salta');
    expect(htmlIt).toContain('Già in campo');
    expect(htmlIt).toContain('Pokémon KO non selezionabile');
    expect(htmlIt).toContain('Principiante');
    expect(htmlIt).toContain('Avanzato');
    expect(htmlIt).toContain('Bruciatura 1°');
    expect(htmlIt).toContain('Scambia Sparky ↔ Zubat');

    setLanguage('en');
    const htmlEn = renderToStaticMarkup(
      createElement(TeamMenuPanel, { p, ctx }),
    );
    expect(htmlEn).toContain('Pivot Switch (U-turn) — Who will you send out?');
    expect(htmlEn).toContain('Keeps Initiative and Action #');
    expect(htmlEn).toContain('and transfers Stat Modifiers!');
    expect(htmlEn).toContain('Skip');
    expect(htmlEn).toContain('Already on the field');
    expect(htmlEn).toContain('KO Pokémon cannot be selected');
    expect(htmlEn).toContain('Rookie');
    expect(htmlEn).toContain('Advanced');
    expect(htmlEn).toContain('Burn 1');
    expect(htmlEn).toContain('4 HP');
    expect(htmlEn).toContain('Swap Sparky ↔ Zubat');

    expect(htmlEn).not.toContain('Cambio Pivot');
    expect(htmlEn).not.toContain('Retromarcia');
    expect(htmlEn).not.toContain('Già in campo');
    expect(htmlEn).not.toContain('Principiante');
    expect(htmlEn).not.toContain('Avanzato');
    expect(htmlEn).not.toContain('Bruciatura 1°');
    expect(htmlEn).not.toContain('Scambia ');
  });

  it('localizes ActionsMenuPanel battle buttons, reaction moves, Healing Zones, and wild escape notices in IT and EN', () => {
    const battlefield = {
      ...createEmptyBattlefield(),
      envChallenge: 'healing-zones' as const,
    };
    const { p, ctx } = makePropsAndCtx(
      {
        battlefield,
        arena: {
          battleStatus: 'active',
          round: 3,
          attackerId: 'ally-1',
          defenderId: 'wild:wild-1',
          attackerActionNumber: 1,
          defenderActionNumber: 1,
          attackerModifiers: makeEmptyModifiers(),
          defenderModifiers: makeEmptyModifiers(),
          battlefield,
          combatLog: [],
        },
        attacker: makePokemon('ally-1', 'pikachu', 'Sparky', {
          trappedRounds: 2,
          statuses: [
            { id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 },
            { id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 },
          ],
        }),
        onAttemptWildEscape: () => {},
        onCleanArenaAfterEscape: () => {},
        lastWildEscapeResult: {
          escaped: true,
          summaryText: 'Escaped safely.',
        } as unknown as PlayerArenaViewProps['lastWildEscapeResult'],
      },
      { panel: 'actions' },
    );

    setLanguage('it');
    const htmlIt = renderToStaticMarkup(
      createElement(ActionsMenuPanel, { p, ctx }),
    );
    expect(htmlIt).toContain('Schiva');
    expect(htmlIt).toContain('Contrasta');
    expect(htmlIt).toContain('Reazione: Protezione');
    expect(htmlIt).toContain('Resisti al Dolore (PV)');
    expect(htmlIt).toContain('Tira Iniziativa');
    expect(htmlIt).toContain('Fine Round');
    expect(htmlIt).toContain('Zone di Cura (1 Azione)');
    expect(htmlIt).toContain('Stato da curare');
    expect(htmlIt).toContain('Bruciatura 1°');
    expect(htmlIt).toContain('Tenta Fuga');
    expect(htmlIt).toContain('Pulisci Arena dopo Fuga');

    setLanguage('en');
    const htmlEn = renderToStaticMarkup(
      createElement(ActionsMenuPanel, { p, ctx }),
    );
    expect(htmlEn).toContain('Dodge');
    expect(htmlEn).toContain('Clash');
    expect(htmlEn).toContain('Reaction: Protect');
    expect(htmlEn).toContain('Endure Pain (Will)');
    expect(htmlEn).toContain('Roll Initiative');
    expect(htmlEn).toContain('End Round');
    expect(htmlEn).toContain('Healing Zones (1 Action)');
    expect(htmlEn).toContain('HP Override');
    expect(htmlEn).toContain('Status to cure');
    expect(htmlEn).toContain('Burn 1');
    expect(htmlEn).toContain('Paralysis');
    expect(htmlEn).toContain('Healing Zone (+HP)');
    expect(htmlEn).toContain('Cure Status');
    expect(htmlEn).toContain('Sparky is Trapped (2R): escape will fail without Run Away.');
    expect(htmlEn).toContain('Attempt Escape');
    expect(htmlEn).toContain('aria-label="Escape attempt result"');
    expect(htmlEn).toContain('Clear Arena after Escape');

    expect(htmlEn).not.toContain('Schiva');
    expect(htmlEn).not.toContain('Contrasta');
    expect(htmlEn).not.toContain('Reazione: Protezione');
    expect(htmlEn).not.toContain('Resisti al Dolore');
    expect(htmlEn).not.toContain('Tira Iniziativa');
    expect(htmlEn).not.toContain('Fine Round');
    expect(htmlEn).not.toContain('Zone di Cura');
    expect(htmlEn).not.toContain('Tenta Fuga');
  });

  it('localizes AdvancedOptionsDisclosure weather options, checkboxes, Sheer Force, action ordinals, and modifier aria-labels in IT and EN', () => {
    const { p, ctx } = makePropsAndCtx({
      attacker: makePokemon('ally-1', 'pikachu', 'Sparky', {
        abilityId: 'forzabruta',
      }),
    });

    setLanguage('it');
    const htmlIt = renderToStaticMarkup(
      createElement(AdvancedOptionsDisclosure, { p, ctx }),
    );
    expect(htmlIt).toContain('Modificatori &amp; Opzioni Avanzate');
    expect(htmlIt).toContain('Meteo');
    expect(htmlIt).toContain('Nessun Meteo');
    expect(htmlIt).toContain('Sole Cocente');
    expect(htmlIt).toContain('Pioggia');
    expect(htmlIt).toContain('Tempesta di Sabbia');
    expect(htmlIt).toContain('Bufera');
    expect(htmlIt).toContain('Trattieni i colpi');
    expect(htmlIt).toContain('Protezione attiva');
    expect(htmlIt).toContain('Dadi extra');
    expect(htmlIt).toContain('Forzabruta (+2 dadi, no effetti)');
    expect(htmlIt).toContain('Azzera');
    expect(htmlIt).toContain('Azione:');
    expect(htmlIt).toContain('1ª');
    expect(htmlIt).toContain('aria-label="Riduci For di Sparky"');
    expect(htmlIt).toContain('aria-label="Aumenta Spe di Sparky"');

    setLanguage('en');
    const htmlEn = renderToStaticMarkup(
      createElement(AdvancedOptionsDisclosure, { p, ctx }),
    );
    expect(htmlEn).toContain('Modifiers &amp; Advanced Options');
    expect(htmlEn).toContain('Weather');
    expect(htmlEn).toContain('Clear');
    expect(htmlEn).toContain('Sunny');
    expect(htmlEn).toContain('Rain');
    expect(htmlEn).toContain('Sandstorm');
    expect(htmlEn).toContain('Hail');
    expect(htmlEn).toContain('Hold back');
    expect(htmlEn).toContain('Protection active');
    expect(htmlEn).toContain('Extra dice');
    expect(htmlEn).toContain('Sheer Force (+2 dice, no effects)');
    expect(htmlEn).toContain('Reset');
    expect(htmlEn).toContain('Action:');
    expect(htmlEn).toContain('#1');
    expect(htmlEn).toContain('aria-label="Decrease Str of Sparky"');
    expect(htmlEn).toContain('aria-label="Increase Spe of Sparky"');

    expect(htmlEn).not.toContain('Modificatori &amp; Opzioni Avanzate');
    expect(htmlEn).not.toContain('Trattieni i colpi');
    expect(htmlEn).not.toContain('Protezione attiva');
    expect(htmlEn).not.toContain('Dadi extra');
    expect(htmlEn).not.toContain('Forzabruta');
    expect(htmlEn).not.toContain('Azzera');
    expect(htmlEn).not.toContain('Riduci For');
  });
});
