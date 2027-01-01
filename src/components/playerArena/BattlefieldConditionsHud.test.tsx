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

vi.mock('../../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useGameStore')>();
  const wrapped = ((
    selector?: (s: ReturnType<typeof actual.useGameStore.getState>) => unknown,
  ) => {
    const state = actual.useGameStore.getState();
    return selector ? selector(state) : state;
  }) as typeof actual.useGameStore;
  Object.assign(wrapped, actual.useGameStore);
  return { ...actual, useGameStore: wrapped };
});

vi.mock('../../store/useRoomStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useRoomStore')>();
  const wrapped = ((
    selector?: (s: ReturnType<typeof actual.useRoomStore.getState>) => unknown,
  ) => {
    const state = actual.useRoomStore.getState();
    return selector ? selector(state) : state;
  }) as typeof actual.useRoomStore;
  Object.assign(wrapped, actual.useRoomStore);
  return { ...actual, useRoomStore: wrapped };
});

import type { GameData } from '../../hooks/useGameData';
import {
  calculateDerivedStats,
  createEmptyBattlefield,
  normalizeTrainer,
} from '../../engine';
import { enMessages } from '../../i18n/en';
import {
  getLocalizedEnvChallengeEffect,
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import type {
  ArenaState,
  BattlefieldState,
  MasterBattleOptions,
  PokemonInstance,
  PokemonSpecies,
  StatModifiers,
  TypeChart,
} from '../../types';
import { PlayerArenaView } from '../PlayerArenaView';
import {
  PlayerBattlefieldConditionBar,
  PlayerBattlefieldConditionsSheet,
  syncBattlefieldConditionsSheetCloseState,
} from './PlayerBattlefieldConditionsSheet';
import type { PlayerArenaViewProps } from './types';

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

function makeMasterOptions(): MasterBattleOptions {
  return {
    hideMoveEffectiveness: false,
    allowFreeTransformations: false,
    dynamaxSpotActive: false,
  };
}

function makeSpecies(
  id: string,
  nameIt: string,
  types: PokemonSpecies['types'],
): PokemonSpecies {
  return {
    id,
    dexNumber: id === 'bulbasaur' ? 1 : 16,
    name: nameIt,
    nameIt,
    types,
    recommendedRank: 'starter',
    baseHp: 6,
    attributes: {
      strength: { min: 1, max: 4 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 4 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 4 },
    },
    abilities: ['erbaiuto'],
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
    rank: 'starter',
    currentHp: 6,
    currentWill: 3,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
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
      allure: 1,
      etiquette: 1,
      intimidate: 1,
      perform: 1,
    },
    abilityId: 'erbaiuto',
    nature: 'Audace',
    knownMoveIds: [],
    moves: [],
    statuses: [],
    happiness: 3,
    loyalty: 3,
    battlesWon: 0,
    ...overrides,
  } as unknown as PokemonInstance;
}

function makeGameData(): GameData {
  const bulbasaur = makeSpecies('bulbasaur', 'Bulbasaur', ['Grass', 'Poison']);
  const pidgey = makeSpecies('pidgey', 'Pidgey', ['Normal', 'Flying']);
  const typeChart = {
    Normal: {},
    Grass: {},
    Poison: {},
    Flying: {},
  } as unknown as TypeChart;
  return {
    pokedex: [bulbasaur, pidgey],
    speciesMap: { bulbasaur, pidgey },
    moves: [],
    movesMap: {},
    abilities: [],
    abilitiesMap: {},
    items: [],
    itemsMap: {},
    typeChart,
  };
}

function makeProps(
  overrides: Partial<PlayerArenaViewProps> = {},
): PlayerArenaViewProps {
  const data = makeGameData();
  const trainer = normalizeTrainer({
    name: 'Ash',
    rank: 'starter',
  });
  const attacker = overrides.attacker ?? makePokemon('pk-atk', 'bulbasaur', 'Bulbasaur');
  const defender =
    overrides.defender ??
    makePokemon('pk-def', 'pidgey', 'Pidgey', { isWild: true });
  const attackerSpecies = data.speciesMap.bulbasaur!;
  const defenderSpecies = data.speciesMap.pidgey!;
  const battlefield = overrides.battlefield ?? createEmptyBattlefield();
  const arena: ArenaState = overrides.arena ?? {
    battleStatus: 'active',
    round: 1,
    attackerId: attacker.instanceId,
    defenderId: defender.instanceId,
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: makeEmptyModifiers(),
    defenderModifiers: makeEmptyModifiers(),
    battlefield,
    combatLog: [],
  };

  return {
    data,
    isLive: false,
    roomCode: null,
    trainer,
    ownTeam: [{ refId: attacker.instanceId, pokemon: attacker }],
    attacker,
    defender,
    attackerSpecies,
    defenderSpecies,
    attackerDerived: calculateDerivedStats(
      attacker,
      attackerSpecies,
      'videogame',
      arena.attackerModifiers,
    ),
    defenderDerived: calculateDerivedStats(
      defender,
      defenderSpecies,
      'videogame',
      arena.defenderModifiers,
    ),
    attackerRefId: attacker.instanceId,
    defenderRefId: defender.instanceId,
    attackerIgnoredPain: 0,
    defenderIgnoredPain: 0,
    arena,
    battlefield,
    masterBattleOptions: makeMasterOptions(),
    groups: [
      {
        key: 'own',
        label: 'Ash',
        items: [{ refId: attacker.instanceId, pokemon: attacker }],
      },
      {
        key: 'wild',
        label: 'Wild',
        items: [{ refId: defender.instanceId, pokemon: defender }],
      },
    ],
    activeWeather: 'none',
    activeMoveId: '',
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
    hasClashMove: false,
    useZMoveNext: false,
    onSelectMove: () => {},
    onUseMove: () => {},
    onUseMultiHit: () => {},
    onToggleZMove: () => {},
    onActivateMega: () => {},
    onMaintainMega: () => {},
    onEndTransform: () => {},
    onActivateDynamax: () => {},
    onActivateTera: () => {},
    onMorphosynchroCure: () => {},
    onUseBagItem: () => null,
    onReaction: () => {},
    onUseReactionMove: () => {},
    onCompletePivotSwitch: () => {},
    onSkipPivotSwitch: () => {},
    onApplyDamage: () => {},
    onApplyEffects: () => {},
    onEndRound: () => {},
    onSpendWill: () => {},
    onRollInitiative: () => {},
    onSelectCombatant: () => {},
    onSwap: () => {},
    onSelectBall: () => {},
    onRollThrow: () => {},
    onAttemptCapture: () => {},
    onAddCaught: () => {},
    onPatchBattle: () => {},
    onWeather: () => {},
    onActionNumber: () => {},
    onModifier: () => {},
    onResetModifiers: () => {},
    onClearLog: () => {},
    ...overrides,
  };
}

function makeRichBattlefield(): BattlefieldState {
  return {
    ...createEmptyBattlefield(),
    weatherRoundsLeft: 3,
    terrain: 'electric',
    terrainRoundsLeft: 2,
    trickRoomActive: true,
    attackerTailwindRounds: 2,
    defenderTailwindRounds: 1,
    attackerScreens: ['reflect'],
    defenderScreens: ['reflect', 'light-screen'],
    screenRoundsLeft: {
      attacker: { reflect: 2 },
      defender: { reflect: 4, 'light-screen': 3 },
    },
    attackerHazards: ['stealth-rock'],
    defenderHazards: ['spikes'],
    defenderCover: 'quarter',
    envChallenge: 'mud',
  };
}

describe('Unified Player Arena battlefield condition bar & read-only sheet', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    setEnMessagesForTests(enMessages);
    setLanguage('it');
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    vi.restoreAllMocks();
  });

  it('renders no condition bar or placeholder when all conditions are inactive across 1v1, 2v2, and Horde', () => {
    const emptyBf = createEmptyBattlefield();

    // 1v1
    const html1v1 = renderToStaticMarkup(
      <PlayerArenaView {...makeProps({ battlefield: emptyBf, activeWeather: 'none' })} />,
    );
    expect(html1v1).not.toContain('data-testid="player-battlefield-condition-bar"');

    // 2v2
    const ally1 = makePokemon('pk-atk', 'bulbasaur', 'Bulbasaur');
    const ally2 = makePokemon('pk-atk-2', 'bulbasaur', 'Ivysaur');
    const foe1 = makePokemon('pk-def', 'pidgey', 'Pidgey', { isWild: true });
    const foe2 = makePokemon('pk-def-2', 'pidgey', 'Pidgeotto', { isWild: true });
    const multiGroups = [
      {
        key: 'own',
        label: 'Ash',
        items: [
          { refId: 'pk-atk', pokemon: ally1 },
          { refId: 'pk-atk-2', pokemon: ally2 },
        ],
      },
      {
        key: 'wild',
        label: 'Wild',
        items: [
          { refId: 'pk-def', pokemon: foe1 },
          { refId: 'pk-def-2', pokemon: foe2 },
        ],
      },
    ];
    const props2v2 = makeProps({
      battlefield: emptyBf,
      activeWeather: 'none',
      groups: multiGroups,
      battleSides: {
        format: '2v2',
        allySideIds: ['pk-atk', 'pk-atk-2'],
        foeSideIds: ['pk-def', 'pk-def-2'],
        allActiveIds: ['pk-atk', 'pk-atk-2', 'pk-def', 'pk-def-2'],
      },
    });
    const html2v2 = renderToStaticMarkup(<PlayerArenaView {...props2v2} />);
    expect(html2v2).not.toContain('data-testid="player-battlefield-condition-bar"');

    // Horde
    const htmlHorde = renderToStaticMarkup(
      <PlayerArenaView
        {...props2v2}
        battleSides={{
          format: 'horde',
          allySideIds: ['pk-atk'],
          foeSideIds: ['pk-def', 'pk-def-2'],
          allActiveIds: ['pk-atk', 'pk-def', 'pk-def-2'],
        }}
      />,
    );
    expect(htmlHorde).not.toContain('data-testid="player-battlefield-condition-bar"');
  });

  it('displays all active battlefield conditions with rounds in 1v1, 2v2, and Horde in IT and EN', () => {
    const richBf = makeRichBattlefield();
    const ally2 = makePokemon('pk-atk-2', 'bulbasaur', 'Ivysaur');
    const foe2 = makePokemon('pk-def-2', 'pidgey', 'Pidgeotto', { isWild: true });

    const assertAllChips = (html: string, lang: 'it' | 'en') => {
      expect(html).toContain('data-testid="player-battlefield-condition-bar"');
      // 4-dot weather track: 3 active gold dots and 1 muted dot
      expect((html.match(/bg-\[#D99B26\]/g) ?? []).length).toBeGreaterThanOrEqual(3);
      if (lang === 'it') {
        expect(html).toContain('Meteo: Pioggia');
        expect(html).toContain('3 round rimanenti');
        expect(html).toContain('Campo: Campo Elettrico (2R)');
        expect(html).toContain('Distortozona');
        expect(html).toContain('Ventoincoda Att. (2R)');
        expect(html).toContain('Ventoincoda Dif. (1R)');
        expect(html).toContain('Barriere: 3');
        expect(html).toContain('Trappole: 2');
        expect(html).toContain('Riparo: Riparo 1/4 (+1 Dif)');
        expect(html).toContain('Sfida: Fango');
      } else {
        expect(html).toContain('Weather: Rain');
        expect(html).toContain('3 rounds remaining');
        expect(html).toContain('Terrain: Electric Terrain (2R)');
        expect(html).toContain('Trick Room');
        expect(html).toContain('Tailwind Atk (2R)');
        expect(html).toContain('Tailwind Def (1R)');
        expect(html).toContain('Screens: 3');
        expect(html).toContain('Hazards: 2');
        expect(html).toContain('Cover: 1/4 Cover (+1 Def)');
        expect(html).toContain('Challenge: Mud');
      }
      // Duplicate standalone tailwind banner is removed
      expect(html).not.toContain('🍃 Ventoincoda Att. (');
      expect(html).not.toContain('🍃 Attacker Tailwind (');
    };

    for (const lang of ['it', 'en'] as const) {
      setLanguage(lang);

      // 1v1
      const html1v1 = renderToStaticMarkup(
        <PlayerArenaView
          {...makeProps({ battlefield: richBf, activeWeather: 'rain' })}
        />,
      );
      assertAllChips(html1v1, lang);

      // 2v2
      const ally1 = makePokemon('pk-atk', 'bulbasaur', 'Bulbasaur');
      const foe1 = makePokemon('pk-def', 'pidgey', 'Pidgey', { isWild: true });
      const multiGroups = [
        {
          key: 'own',
          label: 'Ash',
          items: [
            { refId: 'pk-atk', pokemon: ally1 },
            { refId: 'pk-atk-2', pokemon: ally2 },
          ],
        },
        {
          key: 'wild',
          label: 'Wild',
          items: [
            { refId: 'pk-def', pokemon: foe1 },
            { refId: 'pk-def-2', pokemon: foe2 },
          ],
        },
      ];
      const html2v2 = renderToStaticMarkup(
        <PlayerArenaView
          {...makeProps({
            battlefield: richBf,
            activeWeather: 'rain',
            groups: multiGroups,
            battleSides: {
              format: '2v2',
              allySideIds: ['pk-atk', 'pk-atk-2'],
              foeSideIds: ['pk-def', 'pk-def-2'],
              allActiveIds: ['pk-atk', 'pk-atk-2', 'pk-def', 'pk-def-2'],
            },
          })}
        />,
      );
      assertAllChips(html2v2, lang);

      // Horde
      const htmlHorde = renderToStaticMarkup(
        <PlayerArenaView
          {...makeProps({
            battlefield: richBf,
            activeWeather: 'rain',
            groups: multiGroups,
            battleSides: {
              format: 'horde',
              allySideIds: ['pk-atk'],
              foeSideIds: ['pk-def', 'pk-def-2'],
              allActiveIds: ['pk-atk', 'pk-def', 'pk-def-2'],
            },
          })}
        />,
      );
      assertAllChips(htmlHorde, lang);
    }
  });

  it('renders read-only detail sheet with Global, Ally Side, and Foe Side sections, named screens/hazards/cover, and localized rule text', () => {
    const richBf = makeRichBattlefield();

    // Italian
    setLanguage('it');
    const sheetIt = renderToStaticMarkup(
      <PlayerBattlefieldConditionsSheet
        battlefield={richBf}
        activeWeather="rain"
        trickRoomActive={true}
        open={true}
        onClose={() => {}}
        allyOwnerLabel="Ash"
        foeOwnerLabel="Selvatico"
      />,
    );
    expect(sheetIt).toContain('Condizioni del Campo Attive');
    expect(sheetIt).toContain('Globale');
    expect(sheetIt).toContain('Pioggia');
    expect(sheetIt).toContain('3 round rimasti');
    expect(sheetIt).toContain('Campo Elettrico');
    expect(sheetIt).toContain('2 round rimasti');
    expect(sheetIt).toContain('Distortozona');
    expect(sheetIt).toContain('Fango');
    expect(sheetIt).toContain(getLocalizedEnvChallengeEffect('mud', 'it'));
    expect(sheetIt).toContain('Lato Alleato (Ash)');
    expect(sheetIt).toContain('Ventoincoda (2R)');
    expect(sheetIt).toContain('Riflesso (−1 Fis.) (2R)');
    expect(sheetIt).toContain('Levitoroccia');
    expect(sheetIt).toContain('Lato Avversario (Selvatico)');
    expect(sheetIt).toContain('Ventoincoda (1R)');
    expect(sheetIt).toContain('Riflesso (−1 Fis.) (4R)');
    expect(sheetIt).toContain('Schermoluce (−1 Spe.) (3R)');
    expect(sheetIt).toContain('Punte');
    expect(sheetIt).toContain('Riparo 1/4 (+1 Dif)');

    // Strictly read-only: only the single close button inside the sheet, no inputs/selects
    const buttonsInSheet = sheetIt.match(/<button\b/g) ?? [];
    expect(buttonsInSheet).toHaveLength(1);
    expect(sheetIt).not.toContain('<input');
    expect(sheetIt).not.toContain('<select');

    // English
    setLanguage('en');
    const sheetEn = renderToStaticMarkup(
      <PlayerBattlefieldConditionsSheet
        battlefield={richBf}
        activeWeather="rain"
        trickRoomActive={true}
        open={true}
        onClose={() => {}}
        allyOwnerLabel="Ash"
        foeOwnerLabel="Wild"
      />,
    );
    expect(sheetEn).toContain('Active Battlefield Conditions');
    expect(sheetEn).toContain('Global');
    expect(sheetEn).toContain('Rain');
    expect(sheetEn).toContain('3 rounds left');
    expect(sheetEn).toContain('Electric Terrain');
    expect(sheetEn).toContain('2 rounds left');
    expect(sheetEn).toContain('Trick Room');
    expect(sheetEn).toContain('Mud');
    expect(sheetEn).toContain(getLocalizedEnvChallengeEffect('mud', 'en'));
    expect(sheetEn).toContain('Ally Side (Ash)');
    expect(sheetEn).toContain('Reflect (−1 Phys.) (2R)');
    expect(sheetEn).toContain('Stealth Rock');
    expect(sheetEn).toContain('Foe Side (Wild)');
    expect(sheetEn).toContain('Reflect (−1 Phys.) (4R)');
    expect(sheetEn).toContain('Light Screen (−1 Spec.) (3R)');
    expect(sheetEn).toContain('Spikes');
    expect(sheetEn).toContain('1/4 Cover (+1 Def)');
  });

  it('supports per-side cover when both attackerCover and defenderCover are active and handles legacy snapshots without optional fields', () => {
    setLanguage('en');

    // Both covers active
    const dualCoverBf: BattlefieldState = {
      ...createEmptyBattlefield(),
      attackerCover: 'half',
      defenderCover: 'quarter',
    };
    const barHtml = renderToStaticMarkup(
      <PlayerBattlefieldConditionBar
        battlefield={dualCoverBf}
        activeWeather="none"
        trickRoomActive={false}
        onOpenSheet={() => {}}
      />,
    );
    expect(barHtml).toContain('Cover Atk: 1/2 Cover (+2 Def)');
    expect(barHtml).toContain('Cover Def: 1/4 Cover (+1 Def)');

    const sheetHtml = renderToStaticMarkup(
      <PlayerBattlefieldConditionsSheet
        battlefield={dualCoverBf}
        activeWeather="none"
        trickRoomActive={false}
        open={true}
        onClose={() => {}}
      />,
    );
    expect(sheetHtml).toContain('Ally Side');
    expect(sheetHtml).toContain('1/2 Cover (+2 Def)');
    expect(sheetHtml).toContain('Foe Side');
    expect(sheetHtml).toContain('1/4 Cover (+1 Def)');

    // Legacy BattlefieldState missing optional fields
    const legacyBf = {
      terrain: 'grassy',
      attackerHazards: [],
      defenderHazards: [],
      attackerScreens: ['aurora-veil'],
      defenderScreens: [],
    } as unknown as BattlefieldState;
    const legacyBarHtml = renderToStaticMarkup(
      <PlayerBattlefieldConditionBar
        battlefield={legacyBf}
        activeWeather="sunny"
        trickRoomActive={false}
        onOpenSheet={() => {}}
      />,
    );
    expect(legacyBarHtml).toContain('Weather: Sunny');
    expect(legacyBarHtml).toContain('Terrain: Grassy Terrain');
    expect(legacyBarHtml).toContain('Screens: 1');
  });

  it('syncs close state when active conditions clear so later conditions do not reopen the sheet', () => {
    setLanguage('en');
    const emptyBf = createEmptyBattlefield();
    let isOpen = true;
    const onClose = vi.fn(() => {
      isOpen = false;
    });

    // 1. Active weather with open=true renders the sheet and does not close it
    const activeHtml = renderToStaticMarkup(
      <PlayerBattlefieldConditionsSheet
        battlefield={emptyBf}
        activeWeather="rain"
        trickRoomActive={false}
        open={isOpen}
        onClose={onClose}
      />,
    );
    expect(activeHtml).toContain('Active Battlefield Conditions');
    expect(activeHtml).toContain('Rain');
    expect(syncBattlefieldConditionsSheetCloseState(isOpen, true, onClose)).toBe(
      false,
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(isOpen).toBe(true);

    // 2. Conditions clear while open=true -> notifies onClose and resets parent state
    expect(
      syncBattlefieldConditionsSheetCloseState(isOpen, false, onClose),
    ).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(isOpen).toBe(false);

    const clearedHtml = renderToStaticMarkup(
      <PlayerBattlefieldConditionsSheet
        battlefield={emptyBf}
        activeWeather="none"
        trickRoomActive={false}
        open={isOpen}
        onClose={onClose}
      />,
    );
    expect(clearedHtml).toBe('');

    // 3. A new condition arrives later -> sheet stays closed without user input
    expect(syncBattlefieldConditionsSheetCloseState(isOpen, true, onClose)).toBe(
      false,
    );
    expect(onClose).toHaveBeenCalledTimes(1);
    const nextConditionHtml = renderToStaticMarkup(
      <PlayerBattlefieldConditionsSheet
        battlefield={emptyBf}
        activeWeather="sandstorm"
        trickRoomActive={false}
        open={isOpen}
        onClose={onClose}
      />,
    );
    expect(nextConditionHtml).toBe('');
  });

  it('handles edge cases for manual close with active conditions and initial stale open with no conditions', () => {
    const manualClose = vi.fn();
    // Manual close while conditions remain active should not trigger duplicate onClose
    expect(
      syncBattlefieldConditionsSheetCloseState(false, true, manualClose),
    ).toBe(false);
    expect(manualClose).not.toHaveBeenCalled();

    // Mounting/rendering with open=true while no conditions exist clears stale state once
    const staleOpenClose = vi.fn();
    expect(
      syncBattlefieldConditionsSheetCloseState(true, false, staleOpenClose),
    ).toBe(true);
    expect(staleOpenClose).toHaveBeenCalledTimes(1);
  });
});
