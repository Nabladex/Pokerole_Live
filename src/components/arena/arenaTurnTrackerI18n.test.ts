import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ArenaTurnBannerState } from '../../engine';
import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
  translate,
  type AppLanguage,
  type TranslationKey,
  type TranslationParams,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import { formatTurnTrackerLog } from '../../services/roomHelpers';
import type { MoveData, PendingReactionPrompt } from '../../types';
import {
  formatLocalizedTurnBanner,
  formatLocalizedTurnTrackerLog,
} from './arenaTurnTrackerI18n';

function makeT(lang: AppLanguage) {
  return (key: TranslationKey, params?: TranslationParams) =>
    translate(key, params, lang);
}

function makeBanner(
  overrides: Partial<ArenaTurnBannerState> = {},
): ArenaTurnBannerState {
  return {
    phase: 'active_turn',
    tone: 'action_you',
    actionRequiredByMe: true,
    masterCanOverride: false,
    headlineIt: 'RAW ITALIAN HEADLINE',
    subtextIt: 'RAW ITALIAN SUBTEXT',
    actorRefId: 'atk-1',
    actorName: 'Pikachu',
    ownerLabel: 'Ash',
    actionsUsed: 0,
    maxActions: 5,
    actionPenaltyDice: 0,
    nextActionRequiredSuccesses: 1,
    needsAttackerSync: false,
    isMyControlledActor: true,
    primaryReactionPromptId: null,
    ...overrides,
  };
}

describe('arenaTurnTrackerI18n', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    setEnMessagesForTests(enMessages);
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
  });

  describe('formatLocalizedTurnBanner', () => {
    const thunderbolt: MoveData = {
      id: 'thunderbolt',
      name: 'Thunderbolt',
      nameIt: 'Fulmine',
      type: 'Electric',
      category: 'Special',
      power: 3,
      accuracy1: 'Dexterity',
      accuracy2: 'Channel',
      damage1: 'Special',
      target: 'Foe',
      effect: '',
      effectIt: '',
      description: '',
      descriptionIt: '',
    } as unknown as MoveData;

    const reactionPrompt: PendingReactionPrompt = {
      id: 'pr-1',
      attackerRefId: 'atk-1',
      attackerName: 'Pikachu',
      defenderRefId: 'def-1',
      defenderName: 'Bulbasaur',
      moveId: 'thunderbolt',
      moveName: 'Fulmine',
      accuracySuccesses: 3,
      status: 'pending',
      createdAt: 1700000000000,
    };

    it('formats every ArenaTurnBannerState phase in English without reading headlineIt/subtextIt', () => {
      setLanguage('en');
      const t = makeT('en');

      const noCombatants = formatLocalizedTurnBanner({
        banner: makeBanner({ phase: 'no_combatants' }),
        round: 1,
        isLive: false,
        isMaster: true,
        lang: 'en',
        t,
      });
      expect(noCombatants.headline).toBe('No combatants in the Arena');
      expect(noCombatants.subtext).toContain('Deploy at least one Pokémon');
      expect(noCombatants.headline).not.toContain('RAW ITALIAN');

      const initNeeded = formatLocalizedTurnBanner({
        banner: makeBanner({
          phase: 'initiative_needed',
          actionRequiredByMe: true,
        }),
        round: 1,
        isLive: true,
        isMaster: true,
        lang: 'en',
        t,
      });
      expect(initNeeded.headline).toBe('Start turns by rolling Initiative');
      expect(initNeeded.subtext).toContain('ordered by Initiative');

      const initWaiting = formatLocalizedTurnBanner({
        banner: makeBanner({
          phase: 'initiative_needed',
          actionRequiredByMe: false,
        }),
        round: 1,
        isLive: true,
        isMaster: false,
        lang: 'en',
        t,
      });
      expect(initWaiting.headline).toBe('Waiting for the Master to start turns');

      const paused = formatLocalizedTurnBanner({
        banner: makeBanner({ phase: 'paused' }),
        round: 2,
        isLive: false,
        isMaster: true,
        lang: 'en',
        t,
      });
      expect(paused.headline).toBe('Roleplay Pause active');
      expect(paused.subtext).toContain('Turns are paused');

      const reactionYou = formatLocalizedTurnBanner({
        banner: makeBanner({
          phase: 'reaction_pending',
          actionRequiredByMe: true,
          actorName: 'Bulbasaur',
          primaryReactionPromptId: 'pr-1',
        }),
        round: 2,
        isLive: true,
        isMaster: true,
        pendingReactionPrompt: reactionPrompt,
        movesMap: { thunderbolt },
        lang: 'en',
        t,
      });
      expect(reactionYou.headline).toContain("React to Pikachu's Thunderbolt");
      expect(reactionYou.subtext).toContain('Bulbasaur must choose');

      const reactionOverride = formatLocalizedTurnBanner({
        banner: makeBanner({
          phase: 'reaction_pending',
          actionRequiredByMe: false,
          masterCanOverride: true,
          ownerLabel: 'Misty',
          actorName: 'Staryu',
        }),
        round: 2,
        isLive: true,
        isMaster: true,
        fallbackMove: thunderbolt,
        lang: 'en',
        t,
      });
      expect(reactionOverride.headline).toContain("Waiting for Misty's reaction");
      expect(reactionOverride.subtext).toContain('Master override available');

      const resolveReady = formatLocalizedTurnBanner({
        banner: makeBanner({ phase: 'resolve_hit', actionRequiredByMe: true }),
        round: 2,
        isLive: false,
        lang: 'en',
        t,
      });
      expect(resolveReady.headline).toContain('Hit ready');
      expect(resolveReady.subtext).toContain('reactions are closed');

      const blocking = formatLocalizedTurnBanner({
        banner: makeBanner({ phase: 'blocking_status', actorName: 'Pikachu' }),
        round: 2,
        isLive: false,
        blockingStatusLabel: 'Flinched',
        lang: 'en',
        t,
      });
      expect(blocking.headline).toContain('Pikachu cannot act');
      expect(blocking.subtext).toBe('Blocked by Flinched.');

      const endRound = formatLocalizedTurnBanner({
        banner: makeBanner({ phase: 'end_round', actionRequiredByMe: true }),
        round: 3,
        isLive: false,
        lang: 'en',
        t,
      });
      expect(endRound.headline).toContain('Everyone has acted in Round 3');

      const activeTurn = formatLocalizedTurnBanner({
        banner: makeBanner({
          phase: 'active_turn',
          actorName: 'Pikachu',
          actionsUsed: 2,
          maxActions: 5,
          nextActionRequiredSuccesses: 3,
          needsAttackerSync: true,
          isMyControlledActor: true,
        }),
        round: 2,
        isLive: false,
        lang: 'en',
        t,
      });
      expect(activeTurn.headline).toBe("🎯 It's Pikachu's turn (Round 2)");
      expect(activeTurn.subtext).toContain('Actions used: 2/5');
      expect(activeTurn.subtext).toContain('Action diff. 3 successes');
      expect(activeTurn.subtext).toContain('Attacker needs sync');
    });

    it('restores natural Italian copy in IT mode', () => {
      setLanguage('it');
      const t = makeT('it');

      const activeTurn = formatLocalizedTurnBanner({
        banner: makeBanner({
          phase: 'active_turn',
          actorName: 'Pikachu',
          actionsUsed: 1,
          maxActions: 5,
          nextActionRequiredSuccesses: 2,
          needsAttackerSync: true,
          isMyControlledActor: true,
        }),
        round: 2,
        isLive: false,
        lang: 'it',
        t,
      });
      expect(activeTurn.headline).toBe('🎯 È il turno di Pikachu (Round 2)');
      expect(activeTurn.subtext).toBe(
        'Azioni usate: 1/5 · Diff. azione 2 successi · Attaccante da riallineare',
      );
    });
  });

  describe('formatLocalizedTurnTrackerLog', () => {
    it('emits localized English logs for all six tracker events', () => {
      setLanguage('en');
      const t = makeT('en');

      expect(
        formatLocalizedTurnTrackerLog(
          { event: 'roll', round: 1, actorName: 'Pikachu' },
          t,
        ),
      ).toBe('🎲 Initiative Round 1 rolled — Pikachu goes first');
      expect(
        formatLocalizedTurnTrackerLog(
          { event: 'advance', actorName: 'Charmander', round: 1 },
          t,
        ),
      ).toBe('▶️ Active turn: Charmander');
      expect(
        formatLocalizedTurnTrackerLog({ event: 'advance', round: 2 }, t),
      ).toBe('🏁 End of Round 2');
      expect(
        formatLocalizedTurnTrackerLog(
          { event: 'next_round', round: 2, actorName: 'Bulbasaur' },
          t,
        ),
      ).toBe("🔄 Round 2 begins — Bulbasaur's turn");
      expect(
        formatLocalizedTurnTrackerLog({ event: 'freeplay', paused: true }, t),
      ).toBe('⏸️ Freeplay (Turn Tracker paused)');
      expect(
        formatLocalizedTurnTrackerLog({ event: 'freeplay', paused: false }, t),
      ).toBe('▶️ Turn Tracker resumed');
      expect(
        formatLocalizedTurnTrackerLog(
          { event: 'delay', actorName: 'Eevee' },
          t,
        ),
      ).toBe('⏳ Eevee delays their turn');
      expect(
        formatLocalizedTurnTrackerLog(
          { event: 'jump', actorName: 'Snorlax' },
          t,
        ),
      ).toBe('⏭️ Turn assigned to Snorlax');
    });

    it('matches legacy Italian formatTurnTrackerLog across all six events in IT mode', () => {
      setLanguage('it');
      const t = makeT('it');

      const cases = [
        { event: 'roll' as const, round: 1, actorName: 'Pikachu' },
        { event: 'roll' as const, round: 2 },
        { event: 'advance' as const, actorName: 'Charmander', round: 1 },
        { event: 'advance' as const, round: 2 },
        { event: 'next_round' as const, round: 3, actorName: 'Bulbasaur' },
        { event: 'next_round' as const, round: 3 },
        { event: 'freeplay' as const, paused: true },
        { event: 'freeplay' as const, paused: false },
        { event: 'delay' as const, actorName: 'Eevee' },
        { event: 'delay' as const },
        { event: 'jump' as const, actorName: 'Snorlax' },
        { event: 'jump' as const },
      ];

      for (const params of cases) {
        expect(formatLocalizedTurnTrackerLog(params, t)).toBe(
          formatTurnTrackerLog(params),
        );
      }
    });
  });
});
