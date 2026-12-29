import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useSyncExternalStore: <T,>(
      subscribe: (onStoreChange: () => void) => () => void,
      getSnapshot: () => T,
    ) => actual.useSyncExternalStore(subscribe, getSnapshot, getSnapshot),
  };
});

import {
  createEmptyBattlefield,
  normalizeTrainer,
} from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import { enMessages } from '../../i18n/en';
import {
  getLocalizedDynamaxMoveName,
  getLocalizedStatModifierShortLabel,
  getLocalizedStatusShortLabel,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import type {
  MoveData,
  PendingReactionPrompt,
  PokemonInstance,
  StatModifiers,
} from '../../types';
import { PlayerArenaView } from '../PlayerArenaView';
import {
  ENEMY_HIDDEN_DYNAMIC_MOVE_IDS,
  getArenaReactionLabel,
  getMoveMultiTargetBadge,
  getReactionChipMeta,
  getRedirectionBadgesForSlot,
  getSwitchPokemonLabel,
  resolveItemStatusIconId,
  resolvePlayerViewOwnerBadge,
  turnBannerToneMeta,
} from './helpers';
import type { PlayerArenaViewProps } from './types';

function makeMove(overrides: Partial<MoveData>): MoveData {
  return {
    id: 'tackle',
    name: 'Tackle',
    nameIt: 'Azione',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    accuracyAttributes: ['strength'],
    accuracySkills: ['brawl'],
    target: 'single',
    effectIt: '',
    ...overrides,
  };
}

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

function makeMinimalArenaViewProps(
  overrides: Partial<PlayerArenaViewProps> = {},
): PlayerArenaViewProps {
  const noop = () => {};
  const data: GameData = {
    pokedex: [],
    speciesMap: {},
    moves: [],
    movesMap: {},
    abilities: [],
    abilitiesMap: {},
    items: [],
    itemsMap: {},
    typeChart: {} as GameData['typeChart'],
  };
  return {
    data,
    isLive: true,
    roomCode: 'ARENA-42',
    roomPlayerId: 'player-1',
    isRoomMaster: false,
    trainer: normalizeTrainer({}),
    ownTeam: [],
    attacker: null,
    defender: null,
    attackerDerived: null,
    defenderDerived: null,
    attackerRefId: null,
    defenderRefId: null,
    attackerIgnoredPain: 0,
    defenderIgnoredPain: 0,
    arena: {
      battleStatus: 'active',
      round: 1,
      attackerId: null,
      defenderId: null,
      attackerActionNumber: 1,
      defenderActionNumber: 1,
      attackerModifiers: makeEmptyModifiers(),
      defenderModifiers: makeEmptyModifiers(),
      battlefield: createEmptyBattlefield(),
      combatLog: [],
    },
    battlefield: createEmptyBattlefield(),
    masterBattleOptions: {
      hideMoveEffectiveness: false,
      allowFreeTransformations: false,
      dynamaxSpotActive: false,
    },
    groups: [],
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
    ...overrides,
  };
}

describe('playerArena canonical helpers', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    setEnMessagesForTests(enMessages);
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
  });

  describe('resolveItemStatusIconId', () => {
    it('resolves canonical StatusAilmentId directly from curesStatuses without inspecting effectIt', () => {
      expect(resolveItemStatusIconId({ curesStatuses: ['burn1', 'burn2'] })).toBe(
        'burn1',
      );
      expect(resolveItemStatusIconId({ curesStatuses: ['paralysis'] })).toBe(
        'paralysis',
      );
      expect(resolveItemStatusIconId({ curesStatuses: ['poison'] })).toBe(
        'poison',
      );
      expect(resolveItemStatusIconId({ curesStatuses: 'all' })).toBe(
        'confusion',
      );
      expect(resolveItemStatusIconId({})).toBeNull();
      expect(resolveItemStatusIconId({ curesStatuses: [] })).toBeNull();
    });
  });

  describe('getMoveMultiTargetBadge', () => {
    it('classifies redirection and ally-shield moves by canonical move ID regardless of localized nameIt', () => {
      const followMe = getMoveMultiTargetBadge(
        makeMove({ id: 'follow-me', nameIt: 'Follow Me (EN)' }),
        'it',
      );
      expect(followMe?.label).toContain('Attira attacchi');

      const sonoqui = getMoveMultiTargetBadge(
        makeMove({ id: 'sonoqui', nameIt: 'Localized Name' }),
        'it',
      );
      expect(sonoqui?.label).toContain('Attira attacchi');

      const ragePowder = getMoveMultiTargetBadge(
        makeMove({ id: 'polverabbia', nameIt: 'Rage Powder (EN)' }),
        'it',
      );
      expect(ragePowder?.label).toContain('Attira attacchi');

      const bodyguard = getMoveMultiTargetBadge(
        makeMove({ id: 'bodyguard', nameIt: 'Bodyguard (EN)' }),
        'it',
      );
      expect(bodyguard?.label).toContain('Scudo Alleato');

      const anticipo = getMoveMultiTargetBadge(
        makeMove({ id: 'anticipo', nameIt: 'Anticipo' }),
        'it',
      );
      expect(anticipo?.label).toContain('Scudo Alleato');

      for (const legacyAlias of ['fai-da-scudo', 'wide-guard', 'quick-guard']) {
        expect(
          getMoveMultiTargetBadge(makeMove({ id: legacyAlias }), 'it')?.label,
          `legacy ally-shield alias ${legacyAlias}`,
        ).toContain('Scudo Alleato');
      }

      const fakeNamedMove = getMoveMultiTargetBadge(
        makeMove({ id: 'custom-move', nameIt: 'Sonoqui finto' }),
        'it',
      );
      expect(fakeNamedMove).toBeNull();
    });

    it('keeps ENEMY_HIDDEN_DYNAMIC_MOVE_IDS matching canonical energisfera and legacy elettrobolla', () => {
      expect(ENEMY_HIDDEN_DYNAMIC_MOVE_IDS.has('energisfera')).toBe(true);
      expect(ENEMY_HIDDEN_DYNAMIC_MOVE_IDS.has('elettrobolla')).toBe(true);
    });

    it('renders localized English badges when lang is en', () => {
      expect(
        getMoveMultiTargetBadge(makeMove({ id: 'follow-me' }), 'en')?.label,
      ).toContain('Draws attacks');
      expect(
        getMoveMultiTargetBadge(makeMove({ id: 'bodyguard' }), 'en')?.label,
      ).toContain('Ally Shield');
      expect(
        getMoveMultiTargetBadge(makeMove({ target: 'allFoes' }), 'en')?.label,
      ).toContain('All foes');
      expect(
        getMoveMultiTargetBadge(makeMove({ target: 'area' }), 'en')?.label,
      ).toContain('Area');
      expect(
        getMoveMultiTargetBadge(makeMove({ target: 'ally' }), 'en')?.label,
      ).toContain('Ally');
    });
  });

  describe('resolvePlayerViewOwnerBadge', () => {
    it('determines wild badge strictly from canonical group.key instead of Italian label text', () => {
      const dummyPokemon = {} as PokemonInstance;
      const wildGroup = {
        key: 'wild',
        label: 'Wild',
        items: [{ refId: 'wild:1', pokemon: dummyPokemon }],
      };
      const trainerNamedSelvatico = {
        key: 'player:p1',
        label: 'Selvatico',
        items: [{ refId: 'player:p1:1', pokemon: dummyPokemon }],
      };

      expect(resolvePlayerViewOwnerBadge('wild:1', [wildGroup]).kind).toBe(
        'wild',
      );
      expect(
        resolvePlayerViewOwnerBadge('player:p1:1', [trainerNamedSelvatico]).kind,
      ).toBe('trainer');
    });

    it('localizes fallback owner labels in Italian and English', () => {
      const dummyPokemon = {} as PokemonInstance;
      const emptyNpcGroup = {
        key: 'npc:1',
        label: '  ',
        items: [{ refId: 'npc:1:a', pokemon: dummyPokemon }],
      };
      const emptyTrainerGroup = {
        key: 'player:p1',
        label: '',
        items: [{ refId: 'player:p1:a', pokemon: dummyPokemon }],
      };

      expect(resolvePlayerViewOwnerBadge(null, [], 'it').label).toBe('Selvatico');
      expect(resolvePlayerViewOwnerBadge(null, [], 'en').label).toBe('Wild');
      expect(
        resolvePlayerViewOwnerBadge('npc:1:a', [emptyNpcGroup], 'it').label,
      ).toBe('PNG');
      expect(
        resolvePlayerViewOwnerBadge('npc:1:a', [emptyNpcGroup], 'en').label,
      ).toBe('NPC');
      expect(
        resolvePlayerViewOwnerBadge('player:p1:a', [emptyTrainerGroup], 'it')
          .label,
      ).toBe('Allenatore');
      expect(
        resolvePlayerViewOwnerBadge('player:p1:a', [emptyTrainerGroup], 'en')
          .label,
      ).toBe('Trainer');
    });
  });

  describe('bilingual battle helpers and rulesLabels', () => {
    it('localizes turnBannerToneMeta in both Italian and English', () => {
      expect(turnBannerToneMeta('reaction_you', false, 'it').badgeLabel).toContain(
        'TOCCA A TE REAGIRE!',
      );
      expect(turnBannerToneMeta('reaction_you', false, 'en').badgeLabel).toContain(
        'YOUR TURN TO REACT!',
      );
      expect(turnBannerToneMeta('action_you', true, 'it').badgeLabel).toContain(
        'RISOLVI COLPO',
      );
      expect(turnBannerToneMeta('action_you', true, 'en').badgeLabel).toContain(
        'RESOLVE HIT',
      );
      expect(turnBannerToneMeta('action_you', false, 'en').badgeLabel).toContain(
        'YOUR TURN!',
      );
      expect(turnBannerToneMeta('round_end', false, 'en').badgeLabel).toContain(
        'END OF ROUND',
      );
      expect(turnBannerToneMeta('warning', false, 'en').badgeLabel).toContain(
        'BLOCKING STATUS',
      );
      expect(turnBannerToneMeta('paused', false, 'en').badgeLabel).toContain(
        'ROLEPLAY PAUSE',
      );
      expect(turnBannerToneMeta('waiting', false, 'en').badgeLabel).toContain(
        'WAITING',
      );
    });

    it('localizes getRedirectionBadgesForSlot and getReactionChipMeta in Italian and English', () => {
      const lightningMon = {
        abilityId: 'lightning-rod',
      } as PokemonInstance;
      const redirections = [
        {
          refId: 'slot-1',
          side: 'ally' as const,
          kind: 'follow_me' as const,
          sourceLabel: 'Follow Me',
          round: 1,
        },
        {
          refId: 'slot-1',
          side: 'ally' as const,
          kind: 'rage_powder' as const,
          sourceLabel: 'Rage Powder',
          round: 1,
        },
        {
          refId: 'slot-1',
          side: 'ally' as const,
          kind: 'bodyguard' as const,
          sourceLabel: 'Bodyguard',
          round: 1,
        },
      ];
      const itBadges = getRedirectionBadgesForSlot(
        'slot-1',
        lightningMon,
        redirections,
        'it',
      ).map((b) => b.label);
      const enBadges = getRedirectionBadgesForSlot(
        'slot-1',
        lightningMon,
        redirections,
        'en',
      ).map((b) => b.label);

      expect(itBadges).toEqual([
        '📣 Sonoqui',
        '🍄 Polverabbia',
        '🛡️ Fai da Scudo',
        '⚡ Parafulmine',
      ]);
      expect(enBadges).toEqual([
        '📣 Follow Me',
        '🍄 Rage Powder',
        '🛡️ Bodyguard',
        '⚡ Lightning Rod',
      ]);

      const basePrompt: PendingReactionPrompt = {
        id: 'pr-1',
        attackerRefId: 'atk',
        attackerName: 'Eevee',
        defenderRefId: 'def',
        defenderName: 'Pikachu',
        moveId: 'tackle',
        moveName: 'Tackle',
        accuracySuccesses: 2,
        status: 'resolved',
        reactionChoice: 'dodge',
        createdAt: 1,
      };
      expect(getReactionChipMeta(basePrompt, 'it').text).toBe(
        '💨 Pikachu: Schiva',
      );
      expect(getReactionChipMeta(basePrompt, 'en').text).toBe(
        '💨 Pikachu: Dodge',
      );
      expect(
        getReactionChipMeta({ ...basePrompt, reactionChoice: 'clash' }, 'en')
          .text,
      ).toBe('⚔️ Pikachu: Clash');
      expect(
        getReactionChipMeta({ ...basePrompt, reactionChoice: 'take_hit' }, 'en')
          .text,
      ).toBe('💥 Pikachu: Take Hit');
    });

    it('localizes reaction/switch labels and short/dynamax rulesLabels', () => {
      expect(getArenaReactionLabel('dodge', 'it')).toBe('Schivata');
      expect(getArenaReactionLabel('dodge', 'en')).toBe('Dodge');
      expect(getSwitchPokemonLabel('deploy', 'it')).toBe('Schiera Pokémon');
      expect(getSwitchPokemonLabel('deploy', 'en')).toBe('Deploy Pokémon');

      expect(getLocalizedStatusShortLabel('burn1', 'it')).toBe('BRU');
      expect(getLocalizedStatusShortLabel('burn1', 'en')).toBe('BRN');
      expect(getLocalizedStatusShortLabel('frozen', 'en')).toBe('FRZ');
      expect(getLocalizedStatModifierShortLabel('strength', 'it')).toBe('For');
      expect(getLocalizedStatModifierShortLabel('strength', 'en')).toBe('Str');
      expect(getLocalizedStatModifierShortLabel('accuracy', 'en')).toBe('Acc');
      expect(getLocalizedDynamaxMoveName('Electric', 'Special', 'it')).toBe(
        'Dynasaetta',
      );
      expect(getLocalizedDynamaxMoveName('Electric', 'Special', 'en')).toBe(
        'Max Lightning',
      );
      expect(getLocalizedDynamaxMoveName('Normal', 'Support', 'it')).toBe(
        'Dynabarriera',
      );
      expect(getLocalizedDynamaxMoveName('Normal', 'Support', 'en')).toBe(
        'Max Guard',
      );
    });
  });

  describe('PlayerArenaView bilingual SSR rendering', () => {
    it('renders shell headings, live banner, menu buttons, and history dialog in Italian and English', () => {
      const props = makeMinimalArenaViewProps();

      setLanguage('it');
      const itHtml = renderToStaticMarkup(createElement(PlayerArenaView, props));
      expect(itHtml).toContain('Arena di Battaglia');
      expect(itHtml).toContain('Stanza Live');
      expect(itHtml).toContain('LOTTA');
      expect(itHtml).toContain('BORSA');
      expect(itHtml).toContain('CATTURA');
      expect(itHtml).toContain('SQUADRA');
      expect(itHtml).toContain('AZIONI');
      expect(itHtml).toContain('Cronologia &amp; Dadi');
      expect(itHtml).toContain('Nessuna azione registrata.');
      expect(itHtml).toContain(
        'Scegli una mossa con LOTTA per iniziare lo scontro!',
      );

      setLanguage('en');
      const enHtml = renderToStaticMarkup(createElement(PlayerArenaView, props));
      expect(enHtml).toContain('Battle Arena');
      expect(enHtml).toContain('Live Room');
      expect(enHtml).toContain('FIGHT');
      expect(enHtml).toContain('BAG');
      expect(enHtml).toContain('CAPTURE');
      expect(enHtml).toContain('TEAM');
      expect(enHtml).toContain('ACTIONS');
      expect(enHtml).toContain('History &amp; Dice');
      expect(enHtml).toContain('No actions recorded.');
      expect(enHtml).toContain('Pick a move in FIGHT to start the battle!');
      expect(enHtml).toContain('aria-label="Action menu"');
      expect(enHtml).toContain('aria-label="History and Dice"');
      expect(enHtml).toContain(
        '<h2 class="font-display text-lg font-bold">History &amp; Dice</h2>',
      );
      expect(enHtml).not.toContain('Arena di Battaglia');
      expect(enHtml).not.toContain(
        '<h2 class="font-display text-lg font-bold">Cronologia &amp; Dadi</h2>',
      );
    });
  });
});
