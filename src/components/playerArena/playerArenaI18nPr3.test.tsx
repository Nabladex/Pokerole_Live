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
  FREE_SWITCHES_PER_ROUND,
  calculateDerivedStats,
  createEmptyBattlefield,
  normalizeTrainer,
  type ArenaTurnBannerState,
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
  AbilityData,
  ArenaState,
  ItemData,
  MoveData,
  PendingEntryAbilityPrompt,
  PendingReactionPrompt,
  PokemonInstance,
  PokemonSpecies,
  StatModifiers,
  TypeChart,
} from '../../types';
import turnBannerAndAlertsSource from './TurnBannerAndAlerts.tsx?raw';
import {
  KoPivotAlertsSection,
  ReactionAndTurnAlertsSection,
  TurnBannerTopSection,
} from './TurnBannerAndAlerts';
import {
  resolvePlayerArenaEntryAbilityCopy,
  resolvePlayerArenaTurnBannerCopy,
} from './helpers';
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
    abilities: ['prepotenza'],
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
    abilityId: 'prepotenza',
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
    knownMoveIds: ['protezione', 'fulmine'],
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
    reaction: 1,
    effectIt: 'Protegge il Pokémon.',
    tags: [],
  } as unknown as MoveData;

  const thunderbolt = {
    id: 'fulmine',
    name: 'Thunderbolt',
    nameIt: 'Fulmine',
    type: 'Electric',
    category: 'Special',
    power: 3,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    damageAttribute: 'special',
    target: 'single',
    priority: 0,
    effectIt: 'Colpisce con una scarica.',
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

  const solarBeam = {
    id: 'solarraggio',
    name: 'Solar Beam',
    nameIt: 'Solarraggio',
    type: 'Grass',
    category: 'Special',
    power: 5,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    damageAttribute: 'special',
    target: 'single',
    priority: 0,
    effectIt: 'Carica e rilascia.',
    tags: [],
  } as unknown as MoveData;

  const dig = {
    id: 'fossa',
    name: 'Dig',
    nameIt: 'Fossa',
    type: 'Ground',
    category: 'Physical',
    power: 3,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    damageAttribute: 'strength',
    target: 'single',
    priority: 0,
    effectIt: 'Scava sottoterra.',
    tags: [],
  } as unknown as MoveData;

  const intimidate = {
    id: 'prepotenza',
    name: 'Intimidate',
    nameIt: 'Prepotenza',
    effectIt: 'Riduce la Forza.',
  } as unknown as AbilityData;

  const drought = {
    id: 'siccita',
    name: 'Drought',
    nameIt: 'Siccità',
    effectIt: 'Attiva il Sole.',
  } as unknown as AbilityData;

  const staticAb = {
    id: 'statico',
    name: 'Static',
    nameIt: 'Statico',
    effectIt: 'Paralizza al contatto.',
  } as unknown as AbilityData;

  const leftovers = {
    id: 'avanzi',
    name: 'Leftovers',
    nameIt: 'Avanzi',
    category: 'held',
    effectIt: 'Cura 1 PS.',
  } as unknown as ItemData;

  return {
    pokedex: [pikachu, zubat, oddish],
    speciesMap: { pikachu, zubat, oddish },
    moves: [protect, thunderbolt, uTurn, solarBeam, dig],
    movesMap: {
      protezione: protect,
      fulmine: thunderbolt,
      retromarcia: uTurn,
      solarraggio: solarBeam,
      fossa: dig,
    },
    abilities: [intimidate, drought, staticAb],
    abilitiesMap: {
      prepotenza: intimidate,
      siccita: drought,
      statico: staticAb,
    },
    items: [leftovers],
    itemsMap: { avanzi: leftovers },
    typeChart: {} as TypeChart,
  };
}

function makeTurnBanner(
  overrides: Partial<ArenaTurnBannerState> = {},
): ArenaTurnBannerState {
  return {
    phase: 'active_turn',
    tone: 'action_you',
    actionRequiredByMe: true,
    masterCanOverride: false,
    headlineIt: '🎯 È il turno di Sparky (Round 3)',
    subtextIt: 'Azioni usate: 1/5 · Diff. azione 2 successi',
    actorRefId: 'ally-1',
    actorName: 'Sparky',
    ownerLabel: 'Red',
    actionsUsed: 1,
    maxActions: 5,
    actionPenaltyDice: 1,
    nextActionRequiredSuccesses: 2,
    needsAttackerSync: false,
    isMyControlledActor: true,
    primaryReactionPromptId: null,
    ...overrides,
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
      currentHp: 4,
      chargingMove: {
        moveId: 'solarraggio',
        moveNameIt: 'Solarraggio',
        startedRound: 2,
      },
    });
  const benchMon = makePokemon('ally-2', 'oddish', 'Sprout', {
    currentHp: 5,
  });
  const wildFoe =
    pOverrides.defender ??
    makePokemon('wild-1', 'zubat', 'Zubat', {
      isWild: true,
      currentHp: 3,
      outOfRange: {
        moveId: 'fossa',
        moveNameIt: 'Fossa',
        zone: 'underground',
        startedRound: 2,
      },
    });

  const battlefield = pOverrides.battlefield ?? createEmptyBattlefield();
  const arena: ArenaState = {
    battleStatus: 'active',
    round: 3,
    attackerId: attacker.instanceId,
    defenderId: 'wild:wild-1',
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: makeEmptyModifiers(),
    defenderModifiers: makeEmptyModifiers(),
    battlefield,
    combatLog: [],
    ...pOverrides.arena,
  };

  const trainer = normalizeTrainer({ name: 'Red', inventory: {} });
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
    activeWeather: 'none',
    inCave: false,
    isNight: false,
    inWater: false,
    activeMoveId: 'fulmine',
    accuracyResult: null,
    reactionResult: null,
    damageResult: null,
    damageApplied: false,
    effectsApplied: false,
    attackerInit: null,
    defenderInit: null,
    ballId: 'poke-ball',
    throwResult: null,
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

  const combatantByRefId = new Map<string, PokemonInstance>([
    ['ally-1', attacker],
    ['ally-2', benchMon],
    ['wild:wild-1', wildFoe],
  ]);

  const ctx = {
    panel: null,
    setPanel: noop,
    setTeamSide: noop,
    setBagFeedbackState: noop,
    setPlayerMultiKoSelectionState: noop,
    setRolledMoveMeta: noop,
    isLiveNonMaster: false,
    controlsAttacker: true,
    isAttackerKo: false,
    isSelectedMoveNeverMiss: false,
    hideCombatBreakdownDetails: false,
    masterReq: null,
    masterReqLabel: '',
    turnTracker: undefined,
    trickRoomActive: false,
    combatantByRefId,
    hpByRefId: { 'ally-1': attacker.currentHp, 'wild:wild-1': wildFoe.currentHp },
    sortedTurnEntries: [],
    activeTurnEntry: null,
    canAdvanceTurn: true,
    nextTurnPreview: null,
    activeTurnBlockingLabel: '',
    allBatchReactions: [],
    showGlobalReactionButtons: true,
    turnBanner: makeTurnBanner(),
    isSupportOrZeroPowerMove: false,
    isLocalTrainerTurn: false,
    pendingEntryAbilities: [],
    ownsPivotSource: false,
    ownsKoAttacker: false,
    isMultiBattle: false,
    playerMultiKoSlots: [],
    playerMultiKoScopeKey: 'scope',
    effectivePlayerMultiKoSelections: {},
    hasAnyPlayerMultiKoReplacement: false,
    isLocalEmergencyPivot: false,
    emergencyPivotCandidates: [],
    pendingDefenderReactionMoves: [],
    evaluatedPendingReactions: [],
    getDefenderReactionMovesForPrompt: () => [],
    attackerPendingTwoTurn: null,
    attackerIsOutOfRange: false,
    moveRequiresTarget: () => true,
    hasValidTarget: true,
    ...ctxOverrides,
  } as unknown as PlayerArenaCtx;

  return { p, ctx };
}

describe('Player Arena PR 3 i18n (TurnBannerAndAlerts)', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    setEnMessagesForTests(enMessages);
    setEnDataOverlayForTests({
      species: {},
      moves: {
        protezione: { name: 'Protect' },
        fulmine: { name: 'Thunderbolt' },
        retromarcia: { name: 'U-turn' },
        solarraggio: { name: 'Solar Beam' },
        fossa: { name: 'Dig' },
      },
      abilities: {
        prepotenza: { name: 'Intimidate' },
        siccita: { name: 'Drought' },
        statico: { name: 'Static' },
      },
      items: {
        avanzi: { name: 'Leftovers' },
      },
    });
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    vi.restoreAllMocks();
  });

  it('removes all useItalianFallbackLangProps calls and direct .*It bindings from TurnBannerAndAlerts.tsx', () => {
    expect(turnBannerAndAlertsSource).not.toMatch(/\buseItalianFallbackLangProps\b/);
    expect(turnBannerAndAlertsSource).not.toMatch(/\bitalianFallbackLangProps\b/);
    expect(turnBannerAndAlertsSource).not.toMatch(
      /\.(nameIt|moveNameIt|abilityNameIt|summaryIt|headlineIt|subtextIt)\b/,
    );
  });

  it('localizes TurnBannerTopSection across victory, entry abilities, master request, turn director, and turn strip in IT and EN', () => {
    const entryPrompt: PendingEntryAbilityPrompt = {
      id: 'ea-1',
      combatantRefId: 'ally-1',
      pokemonId: 'ally-1',
      pokemonName: 'Sparky',
      side: 'attacker',
      abilityId: 'prepotenza',
      abilityNameIt: 'Prepotenza',
      effectKind: 'intimidate',
      summaryIt:
        'Sparky (Prepotenza): applica −1 Forza (non cumulabile) agli avversari attivi.',
    };

    const activeEntry = {
      refId: 'ally-1',
      displayName: 'Sparky',
      entityKind: 'pokemon' as const,
      side: 'players' as const,
      ownerId: 'player-1',
      baseInitiative: 8,
      initiativeDie: 4,
      initiativeTotal: 12,
      actionsUsed: 5,
      switchesUsedThisRound: FREE_SWITCHES_PER_ROUND + 1,
      turnCompleted: false,
      delayed: false,
    };

    const wildEntry = {
      refId: 'wild:wild-1',
      displayName: 'Zubat',
      entityKind: 'pokemon' as const,
      side: 'foes' as const,
      ownerId: 'wild',
      baseInitiative: 6,
      initiativeDie: 3,
      initiativeTotal: 9,
      actionsUsed: 1,
      switchesUsedThisRound: 0,
      turnCompleted: true,
      delayed: false,
    };

    const { p, ctx } = makePropsAndCtx(
      {
        victoryBanner: {
          reasonLabel: 'All foes defeated',
          summary: { suggestedMoney: 500, suggestedTrainingPoints: 2 },
        } as unknown as PlayerArenaViewProps['victoryBanner'],
        onClaimVictoryRewards: () => {},
        onDismissVictoryBanner: () => {},
        onApplyEntryAbility: () => {},
        onDismissEntryAbility: () => {},
        onDismissMasterRequest: () => {},
        onCompleteMasterRequest: () => {},
        onCompleteTurn: () => {},
      },
      {
        pendingEntryAbilities: [entryPrompt],
        masterReq: {
          id: 'mr-1',
          kind: 'arena_reaction',
          reaction: 'dodge',
          subject: 'pokemon',
          reason: 'Avoid incoming beam',
          createdAt: 1,
        } as unknown as PlayerArenaCtx['masterReq'],
        masterReqLabel: 'Dodge',
        turnTracker: {
          active: true,
          freeplayPaused: true,
          round: 3,
          activeTurnRefId: 'ally-1',
          entries: [activeEntry, wildEntry],
        },
        trickRoomActive: true,
        sortedTurnEntries: [activeEntry, wildEntry],
        activeTurnEntry: activeEntry,
        isLocalTrainerTurn: true,
        nextTurnPreview: {
          nextActiveRefId: 'wild:wild-1',
          shouldEndRound: false,
        } as unknown as PlayerArenaCtx['nextTurnPreview'],
        turnBanner: makeTurnBanner({
          actionsUsed: 2,
          nextActionRequiredSuccesses: 3,
        }),
      },
    );

    setLanguage('it');
    const htmlIt = renderToStaticMarkup(
      createElement(TurnBannerTopSection, { p, ctx }),
    );
    expect(htmlIt).toContain('Vittoria! Incontro concluso');
    expect(htmlIt).toContain('+2 PA');
    expect(htmlIt).toContain('Riscuoti Ricompense &amp; Pulisci Arena');
    expect(htmlIt).toContain('Continua Scena');
    expect(htmlIt).toContain('Abilità d&#x27;Ingresso — Sparky (Prepotenza)');
    expect(htmlIt).toContain('Applica');
    expect(htmlIt).toContain('Ignora');
    expect(htmlIt).toContain('Richiesta del Master');
    expect(htmlIt).toContain('Schiva ora');
    expect(htmlIt).toContain('aria-label="Regia Turno — A chi tocca adesso?"');
    expect(htmlIt).toContain('TOCCA A TE!');
    expect(htmlIt).toContain('Passa a Zubat →');
    expect(htmlIt).toContain('Dopo:');
    expect(htmlIt).toContain('Tracker Turni');
    expect(htmlIt).toContain('Distortozona ⇅');
    expect(htmlIt).toContain('Pausa Roleplay');
    expect(htmlIt).toContain('DI TURNO');
    expect(htmlIt).toContain('Ha agito');
    expect(htmlIt).toContain('Selvatico');
    expect(htmlIt).toContain('Carica: Solarraggio');
    expect(htmlIt).toContain('Fuori Tiro: Fossa');
    expect(htmlIt).toContain('È IL TURNO DEL TUO ALLENATORE! (Sparky)');
    expect(htmlIt).toContain('ha già raggiunto');
    expect(htmlIt).toContain('ha superato i');

    setLanguage('en');
    const htmlEn = renderToStaticMarkup(
      createElement(TurnBannerTopSection, { p, ctx }),
    );
    expect(htmlEn).toContain('Victory! Encounter ended');
    expect(htmlEn).toContain('+2 TP');
    expect(htmlEn).toContain('Claim Rewards &amp; Clear Arena');
    expect(htmlEn).toContain('Continue Scene');
    expect(htmlEn).toContain('Entry Ability — Sparky (Intimidate)');
    expect(htmlEn).toContain(
      'applies −1 Strength (non-stacking) to active foes.',
    );
    expect(htmlEn).toContain('Apply');
    expect(htmlEn).toContain('Dismiss');
    expect(htmlEn).toContain('GM Request — Dodge (Pokémon)');
    expect(htmlEn).toContain('Dodge now');
    expect(htmlEn).toContain(
      'aria-label="Turn Director — Whose turn is it now?"',
    );
    expect(htmlEn).toContain('YOUR TURN!');
    expect(htmlEn).toContain('It&#x27;s Sparky&#x27;s turn (Round 3)');
    expect(htmlEn).toContain('Actions used: 2/5 · Action diff. 3 successes');
    expect(htmlEn).toContain('Pass to Zubat →');
    expect(htmlEn).toContain('Next:');
    expect(htmlEn).toContain('Turn Tracker');
    expect(htmlEn).toContain('Trick Room ⇅');
    expect(htmlEn).toContain('Roleplay Pause');
    expect(htmlEn).toContain('ACTIVE TURN');
    expect(htmlEn).toContain('Acted');
    expect(htmlEn).toContain('Wild');
    expect(htmlEn).toContain('Charging: Solar Beam');
    expect(htmlEn).toContain('Out of Range: Dig');
    expect(htmlEn).toContain('IT&#x27;S YOUR TRAINER&#x27;S TURN! (Sparky)');
    expect(htmlEn).toContain('has already reached');
    expect(htmlEn).toContain('has exceeded the');

    expect(htmlEn).not.toContain('Vittoria! Incontro concluso');
    expect(htmlEn).not.toContain('Abilità d&#x27;Ingresso');
    expect(htmlEn).not.toContain('Prepotenza');
    expect(htmlEn).not.toContain('Richiesta del Master');
    expect(htmlEn).not.toContain('Regia Turno');
    expect(htmlEn).not.toContain('Tracker Turni');
    expect(htmlEn).not.toContain('Distortozona');
    expect(htmlEn).not.toContain('Selvatico');
    expect(htmlEn).not.toContain('Solarraggio');
    expect(htmlEn).not.toContain('Fuori Tiro: Fossa');
    expect(htmlEn).not.toContain('lang="it"');
  });

  it('localizes KoPivotAlertsSection across Multi-KO, Emergency Pivot, and Quick KO/Pivot banners in IT and EN', () => {
    const { p, ctx } = makePropsAndCtx(
      {
        onDeployMultiKoReplacements: () => {},
        onCompleteEmergencyPivot: () => {},
        onDismissEmergencyPivot: () => {},
        pendingEmergencyPivot: {
          fromRefId: 'ally-1',
          fromNickname: 'Sparky',
          abilityId: 'fuggifuggi',
        } as unknown as PlayerArenaViewProps['pendingEmergencyPivot'],
        pendingPivotSwitch: {
          fromRefId: 'ally-1',
          fromNickname: 'Sparky',
          moveNameIt: 'Retromarcia',
          savedActionNumber: 1,
          passesStatBoosts: false,
        },
      },
      {
        isMultiBattle: true,
        playerMultiKoSlots: [
          {
            side: 'ally',
            koRefId: 'ally-1',
            koName: 'Sparky',
            candidateRefIds: ['ally-2'],
          },
        ],
        effectivePlayerMultiKoSelections: { 'ally-1': 'ally-2' },
        hasAnyPlayerMultiKoReplacement: true,
        isLocalEmergencyPivot: true,
        emergencyPivotCandidates: [
          {
            refId: 'ally-2',
            pokemon: makePokemon('ally-2', 'oddish', 'Sprout', { currentHp: 5 }),
          },
        ],
      },
    );

    setLanguage('it');
    const htmlIt = renderToStaticMarkup(
      createElement(KoPivotAlertsSection, { p, ctx }),
    );
    expect(htmlIt).toContain('Scegli i sostituti (1 Pokémon KO)');
    expect(htmlIt).toContain('Sostituisci Sparky (KO)');
    expect(htmlIt).toContain('Sprout (5 PS)');
    expect(htmlIt).toContain('Lascia vuoto');
    expect(htmlIt).toContain('Manda in campo i sostituti');
    expect(htmlIt).toContain('Uscita d&#x27;Emergenza! Sparky');
    expect(htmlIt).toContain('Manda Sprout (5 PS)');
    expect(htmlIt).toContain('Resta in campo');

    setLanguage('en');
    const htmlEn = renderToStaticMarkup(
      createElement(KoPivotAlertsSection, { p, ctx }),
    );
    expect(htmlEn).toContain('Choose replacements (1 KO Pokémon)');
    expect(htmlEn).toContain('Replace Sparky (KO)');
    expect(htmlEn).toContain('Sprout (5 HP)');
    expect(htmlEn).toContain('Leave empty');
    expect(htmlEn).toContain('Send out replacements');
    expect(htmlEn).toContain('Emergency Exit! Sparky dropped ≤ 50% HP');
    expect(htmlEn).toContain('Send Sprout (5 HP)');
    expect(htmlEn).toContain('Stay on field');
    expect(htmlEn).not.toContain('Scegli i sostituti');
    expect(htmlEn).not.toContain('Uscita d&#x27;Emergenza');
    expect(htmlEn).not.toContain('Resta in campo');

    // Quick Pivot banner (when playerMultiKoSlots is empty)
    const pivotCase = makePropsAndCtx(
      {
        pendingPivotSwitch: {
          fromRefId: 'ally-1',
          fromNickname: 'Sparky',
          moveNameIt: 'Retromarcia',
          savedActionNumber: 1,
          passesStatBoosts: false,
        },
      },
      {
        ownsPivotSource: true,
        playerMultiKoSlots: [],
        panel: null,
      },
    );
    const htmlPivotEn = renderToStaticMarkup(
      createElement(KoPivotAlertsSection, { p: pivotCase.p, ctx: pivotCase.ctx }),
    );
    expect(htmlPivotEn).toContain('Pivot Switch (U-turn) — Who will you send out?');
    expect(htmlPivotEn).toContain('Choose replacement');
    expect(htmlPivotEn).not.toContain('Retromarcia');
    expect(htmlPivotEn).not.toContain('Cambio Pivot');
  });

  it('localizes ReactionAndTurnAlertsSection across Live Reaction Window, Multi-Target Summary, and Two-Turn Ready Banner in IT and EN', () => {
    const reactPrompt: PendingReactionPrompt = {
      id: 'rp-1',
      status: 'pending',
      attackerRefId: 'wild:wild-1',
      attackerName: 'Zubat',
      defenderRefId: 'ally-1',
      defenderName: 'Sparky',
      moveId: 'fulmine',
      moveName: 'Fulmine',
      accuracySuccesses: 2,
      isNeverMiss: false,
      redirectedFromRefId: 'ally-2',
      createdAt: 1,
    };

    const waitPrompt: PendingReactionPrompt = {
      id: 'rp-2',
      status: 'pending',
      attackerRefId: 'ally-1',
      attackerName: 'Sparky',
      defenderRefId: 'wild:wild-1',
      defenderName: 'Zubat',
      moveId: 'fulmine',
      moveName: 'Fulmine',
      accuracySuccesses: 1,
      isNeverMiss: true,
      createdAt: 2,
    };

    const { p, ctx } = makePropsAndCtx(
      {
        onResolvePendingReactionById: () => {},
        onReleaseTwoTurnMove: () => {},
        onCancelTwoTurnMove: () => {},
        lastMultiTargetSummary: {
          moveName: 'Thunderbolt',
          moxieGain: 1,
          rows: [
            {
              targetRefId: 'wild:wild-1',
              targetName: 'Zubat',
              outcomeText: '-4 HP',
              isKo: true,
            },
          ],
        } as unknown as PlayerArenaViewProps['lastMultiTargetSummary'],
      },
      {
        evaluatedPendingReactions: [
          {
            prompt: reactPrompt,
            permission: {
              canRespond: true,
              isPrimaryResponder: true,
              isMasterOverride: true,
              waitingForLabel: 'Red',
            },
          },
          {
            prompt: waitPrompt,
            permission: {
              canRespond: false,
              isPrimaryResponder: false,
              isMasterOverride: false,
              waitingForLabel: 'GM',
            },
          },
        ],
        getDefenderReactionMovesForPrompt: () => [
          {
            move: makeGameData().movesMap.protezione!,
            priorityTag: 'Prankster',
            targetImmune: false,
          },
        ],
        attackerPendingTwoTurn: {
          moveId: 'solarraggio',
          moveNameIt: 'Solarraggio',
          startedRound: 2,
        },
        attackerIsOutOfRange: false,
      },
    );

    setLanguage('it');
    const htmlIt = renderToStaticMarkup(
      createElement(ReactionAndTurnAlertsSection, { p, ctx }),
    );
    expect(htmlIt).toContain('TOCCA A TE REAGIRE!');
    expect(htmlIt).toContain('Override Master (Red)');
    expect(htmlIt).toContain('Sparky sotto attacco da Zubat con Fulmine · 2 successi');
    expect(htmlIt).toContain('Rediretto da Sprout');
    expect(htmlIt).toContain('Protezione');
    expect(htmlIt).toContain('Incassa');
    expect(htmlIt).toContain('Attacco dichiarato (Fulmine · colpo sicuro)');
    expect(htmlIt).toContain('Esito Thunderbolt');
    expect(htmlIt).toContain('Arroganza +1 Forza!');
    expect(htmlIt).toContain('Sparky è pronto:');
    expect(htmlIt).toContain('Solarraggio');
    expect(htmlIt).toContain('(Turno 2/2)');
    expect(htmlIt).toContain('Rilascia Solarraggio!');
    expect(htmlIt).toContain('Annulla carica');

    setLanguage('en');
    const htmlEn = renderToStaticMarkup(
      createElement(ReactionAndTurnAlertsSection, { p, ctx }),
    );
    expect(htmlEn).toContain('YOUR TURN TO REACT!');
    expect(htmlEn).toContain('GM Override (Red)');
    expect(htmlEn).toContain(
      'Sparky under attack by Zubat with Thunderbolt · 2 successes',
    );
    expect(htmlEn).toContain('Redirected from Sprout');
    expect(htmlEn).toContain('Dodge');
    expect(htmlEn).toContain('Clash');
    expect(htmlEn).toContain('Protect');
    expect(htmlEn).toContain('Reaction 1');
    expect(htmlEn).toContain('Take Hit');
    expect(htmlEn).toContain('0 actions');
    expect(htmlEn).toContain('Attack declared (Thunderbolt · never-miss)');
    expect(htmlEn).toContain('Waiting for reaction from');
    expect(htmlEn).toContain('Outcome: Thunderbolt');
    expect(htmlEn).toContain('Moxie +1 Strength!');
    expect(htmlEn).toContain('Sparky is ready:');
    expect(htmlEn).toContain('Solar Beam');
    expect(htmlEn).toContain('(Turn 2/2)');
    expect(htmlEn).toContain('Release Solar Beam!');
    expect(htmlEn).toContain('Cancel charge');

    expect(htmlEn).not.toContain('TOCCA A TE REAGIRE');
    expect(htmlEn).not.toContain('sotto attacco da');
    expect(htmlEn).not.toContain('Rediretto da');
    expect(htmlEn).not.toContain('Protezione');
    expect(htmlEn).not.toContain('Incassa');
    expect(htmlEn).not.toContain('Arroganza');
    expect(htmlEn).not.toContain('Solarraggio');
    expect(htmlEn).not.toContain('Annulla carica');
    expect(htmlEn).not.toContain('lang="it"');
  });

  it('formats all ArenaTurnBannerPhase values in IT and EN via resolvePlayerArenaTurnBannerCopy', () => {
    const data = makeGameData();
    const phases: ArenaTurnBannerState['phase'][] = [
      'no_combatants',
      'initiative_needed',
      'paused',
      'reaction_pending',
      'resolve_hit',
      'blocking_status',
      'end_round',
      'active_turn',
    ];
    const prompt: PendingReactionPrompt = {
      id: 'p1',
      status: 'pending',
      attackerRefId: 'wild:wild-1',
      attackerName: 'Zubat',
      defenderRefId: 'ally-1',
      defenderName: 'Sparky',
      moveId: 'fulmine',
      moveName: 'Fulmine',
      accuracySuccesses: 2,
      createdAt: 1,
    };

    for (const phase of phases) {
      const banner = makeTurnBanner({
        phase,
        primaryReactionPromptId: phase === 'reaction_pending' ? 'p1' : null,
      });
      const itCopy = resolvePlayerArenaTurnBannerCopy({
        turnBanner: banner,
        round: 2,
        isLive: false,
        isMaster: false,
        primaryReactionPrompt: phase === 'reaction_pending' ? prompt : null,
        blockingStatusLabel: phase === 'blocking_status' ? 'Tentennato' : null,
        data,
        lang: 'it',
      });
      const enCopy = resolvePlayerArenaTurnBannerCopy({
        turnBanner: banner,
        round: 2,
        isLive: false,
        isMaster: false,
        primaryReactionPrompt: phase === 'reaction_pending' ? prompt : null,
        blockingStatusLabel: phase === 'blocking_status' ? 'Flinched' : null,
        data,
        lang: 'en',
      });

      expect(itCopy.headline.length).toBeGreaterThan(0);
      expect(itCopy.subtext.length).toBeGreaterThan(0);
      expect(enCopy.headline.length).toBeGreaterThan(0);
      expect(enCopy.subtext.length).toBeGreaterThan(0);
      expect(enCopy.headline).not.toBe(itCopy.headline);
    }
  });

  it('formats all PendingEntryAbilityPrompt effectKind variants in EN via resolvePlayerArenaEntryAbilityCopy', () => {
    const data = makeGameData();
    const cases: PendingEntryAbilityPrompt[] = [
      {
        id: '1',
        combatantRefId: 'a1',
        pokemonId: 'a1',
        pokemonName: 'Vulpix',
        side: 'attacker',
        abilityId: 'siccita',
        abilityNameIt: 'Siccità',
        effectKind: 'weather',
        weather: 'sunny',
        weatherRounds: 5,
        summaryIt: 'Vulpix (Siccità): attiva Sole Cocente per 5 round.',
      },
      {
        id: '2',
        combatantRefId: 'a1',
        pokemonId: 'a1',
        pokemonName: 'Tapu',
        side: 'attacker',
        abilityId: 'elettrogenesi',
        abilityNameIt: 'Elettrogenesi',
        effectKind: 'terrain',
        terrain: 'electric',
        terrainRounds: 5,
        summaryIt: 'Tapu: attiva Campo Elettrico per 5 round.',
      },
      {
        id: '3',
        combatantRefId: 'a1',
        pokemonId: 'a1',
        pokemonName: 'Growlithe',
        side: 'attacker',
        abilityId: 'prepotenza',
        abilityNameIt: 'Prepotenza',
        effectKind: 'intimidate',
        targetRefIds: [],
        summaryIt: 'Immune.',
      },
      {
        id: '4',
        combatantRefId: 'a1',
        pokemonId: 'a1',
        pokemonName: 'Porygon',
        side: 'attacker',
        abilityId: 'download',
        abilityNameIt: 'Download',
        effectKind: 'download',
        statBoost: { strength: 1 },
        summaryIt: '+1 Forza.',
      },
      {
        id: '5',
        combatantRefId: 'a1',
        pokemonId: 'a1',
        pokemonName: 'Zacian',
        side: 'attacker',
        abilityId: 'spada-indomita',
        abilityNameIt: 'Spada Indomita',
        effectKind: 'intrepid-sword',
        summaryIt: '+2 Forza.',
      },
      {
        id: '6',
        combatantRefId: 'a1',
        pokemonId: 'a1',
        pokemonName: 'Zamazenta',
        side: 'attacker',
        abilityId: 'scudo-saldo',
        abilityNameIt: 'Scudo Saldo',
        effectKind: 'dauntless-shield',
        summaryIt: '+2 Difesa.',
      },
      {
        id: '7',
        combatantRefId: 'a1',
        pokemonId: 'a1',
        pokemonName: 'Mewtwo',
        side: 'attacker',
        abilityId: 'pressione',
        abilityNameIt: 'Pressione',
        effectKind: 'pressure',
        summaryIt: 'Spende PV.',
      },
      {
        id: '8',
        combatantRefId: 'a1',
        pokemonId: 'a1',
        pokemonName: 'Banette',
        side: 'attacker',
        abilityId: 'indagine',
        abilityNameIt: 'Indagine',
        effectKind: 'frisk',
        revealedItemId: 'avanzi',
        summaryIt: 'Rivela avanzi.',
      },
      {
        id: '9',
        combatantRefId: 'a1',
        pokemonId: 'a1',
        pokemonName: 'Ralts',
        side: 'attacker',
        abilityId: 'traccia',
        abilityNameIt: 'Traccia',
        effectKind: 'trace',
        copiedAbilityId: 'statico',
        summaryIt: 'Copia statico.',
      },
      {
        id: '10',
        combatantRefId: 'a1',
        pokemonId: 'a1',
        pokemonName: 'Ditto',
        side: 'attacker',
        abilityId: 'sosia',
        abilityNameIt: 'Sosia',
        effectKind: 'imposter',
        summaryIt: 'Si trasforma.',
      },
      {
        id: '11',
        combatantRefId: 'a1',
        pokemonId: 'a1',
        pokemonName: 'Koraidon',
        side: 'attacker',
        abilityId: 'ritmo-doricalco',
        abilityNameIt: 'Ritmo d’Oricalco',
        effectKind: 'orichalcum-pulse',
        summaryIt: 'Sole.',
      },
      {
        id: '12',
        combatantRefId: 'a1',
        pokemonId: 'a1',
        pokemonName: 'Miraidon',
        side: 'attacker',
        abilityId: 'motore-adronico',
        abilityNameIt: 'Motore Adronico',
        effectKind: 'hadron-engine',
        summaryIt: 'Campo Elettrico.',
      },
    ];

    const results = cases.map((c) =>
      resolvePlayerArenaEntryAbilityCopy(c, data, 'en'),
    );
    expect(results[0]?.abilityName).toBe('Drought');
    expect(results[0]?.summary).toContain('Sunny');
    expect(results[0]?.summary).toContain('5 rounds');
    expect(results[1]?.summary).toContain('Electric Terrain');
    expect(results[2]?.summary).toContain('immune to Intimidate');
    expect(results[3]?.summary).toContain('+1 Strength');
    expect(results[4]?.summary).toContain('+2 Strength');
    expect(results[5]?.summary).toContain('+2 Defense');
    expect(results[6]?.summary).toContain('Will');
    expect(results[7]?.summary).toContain('Leftovers');
    expect(results[8]?.summary).toContain('Static');
    expect(results[9]?.summary).toContain('transforms');
    expect(results[10]?.summary).toContain('Sunny weather');
    expect(results[11]?.summary).toContain('Electric Terrain');
  });
});
