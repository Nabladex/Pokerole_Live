import { describe, expect, it } from 'vitest';
import { enMessages } from '../i18n/en';
import { itMessages } from '../i18n/it';
import type { AppLanguage, TranslationKey, TranslationParams } from '../i18n';
import type { ContestAppealEntry } from '../types';
import {
  formatAppealFeedback,
  formatContestOrdinal,
  formatLocalizedAppealNote,
  formatLocalizedContestRibbonName,
  localizeContestErrorMessage,
  matchesContestMoveSearch,
} from './contestI18nHelpers';

function makeTranslator(lang: AppLanguage) {
  const dict = lang === 'en' ? enMessages : itMessages;
  return (key: TranslationKey, params?: TranslationParams): string => {
    const template = dict[key];
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (match, token: string) => {
      const value = params[token];
      return value === undefined ? match : String(value);
    });
  };
}

function makeAppealEntry(overrides?: Partial<ContestAppealEntry>): ContestAppealEntry {
  return {
    id: 'appeal-1',
    round: 1,
    participantId: 'p1',
    moveId: 'thunderbolt',
    moveName: 'Thunderbolt',
    moveCategory: 'cool',
    dicePool: 5,
    successes: 3,
    crowdBonus: 0,
    totalPoints: 3,
    hypeBefore: 0,
    hypeAfter: 1,
    jamApplied: 0,
    repeatPenalty: false,
    noteIt: 'Mossa in categoria (+1 dado)',
    ...overrides,
  };
}

describe('contestI18nHelpers', () => {
  const tIt = makeTranslator('it');
  const tEn = makeTranslator('en');

  describe('formatLocalizedContestRibbonName', () => {
    it('formats default ribbon names in Italian and English', () => {
      expect(
        formatLocalizedContestRibbonName('Gara di Cuoripoli', 'beauty', 'starter', 'it', tIt),
      ).toBe('Fiocco Bellezza — Gara di Cuoripoli (Iniziale)');
      expect(
        formatLocalizedContestRibbonName('Hearthome Contest', 'beauty', 'starter', 'en', tEn),
      ).toBe('Beauty Ribbon — Hearthome Contest (Starter)');
    });

    it('localizes an auto-generated Italian persisted ribbon name when viewed in English', () => {
      const persisted = 'Fiocco Classe — Gara di Cuoripoli (Asso)';
      expect(
        formatLocalizedContestRibbonName(
          'Gara di Cuoripoli',
          'cool',
          'ace',
          'en',
          tEn,
          persisted,
        ),
      ).toBe('Cool Ribbon — Gara di Cuoripoli (Ace)');
    });

    it('preserves a custom user-edited persisted ribbon name in both languages', () => {
      expect(
        formatLocalizedContestRibbonName(
          'Gara di Cuoripoli',
          'cute',
          'master',
          'en',
          tEn,
          'Custom Star Ribbon',
        ),
      ).toBe('Custom Star Ribbon');
    });
  });

  describe('formatLocalizedAppealNote', () => {
    it('returns original noteIt in Italian', () => {
      const entry = makeAppealEntry({
        noteIt: 'Mossa in categoria (+1 dado) · Applauso del pubblico (+1)!',
      });
      expect(formatLocalizedAppealNote(entry, { category: 'cool' }, 'it', tIt)).toBe(
        'Mossa in categoria (+1 dado) · Applauso del pubblico (+1)!',
      );
    });

    it('reconstructs localized English notes from structured fields and jam target', () => {
      const entry = makeAppealEntry({
        moveCategory: 'cool',
        repeatPenalty: true,
        crowdBonus: 2,
        jamApplied: 1,
        noteIt:
          'Mossa in categoria (+1 dado) · Mossa ripetuta (-1 dado) · Intralciato (-1 dado) · Applauso del pubblico (+2)! · Intralcia Milotic!',
      });
      expect(formatLocalizedAppealNote(entry, { category: 'cool' }, 'en', tEn)).toBe(
        'In category (+1 die, +1 Excitement) · Repeated move (-2 dice) · Jammed (-1 die) · Crowd applause! (+2 points, Excitement reset) · Jams Milotic!',
      );
    });

    it('uses English rival fallback when jam target is generic Italian', () => {
      const entry = makeAppealEntry({
        moveCategory: 'beauty',
        jamApplied: 1,
        noteIt: 'Intralcia il rivale!',
      });
      expect(formatLocalizedAppealNote(entry, { category: 'cool' }, 'en', tEn)).toBe(
        'Jams the rival!',
      );
    });

    it('falls back to regular performance note in English when no modifiers apply', () => {
      const entry = makeAppealEntry({
        moveCategory: 'beauty',
        noteIt: 'Esibizione regolare',
      });
      expect(formatLocalizedAppealNote(entry, { category: 'cool' }, 'en', tEn)).toBe(
        'Standard appeal.',
      );
    });
  });

  describe('formatAppealFeedback', () => {
    it('formats finished appeal summary with applause in English', () => {
      const entry = makeAppealEntry({
        successes: 4,
        crowdBonus: 1,
        totalPoints: 5,
      });
      expect(
        formatAppealFeedback(
          'Pikachu',
          entry,
          { category: 'cool', phase: 'results' },
          'Thunderbolt',
          'en',
          tEn,
        ),
      ).toBe(
        'Contest finished! Pikachu uses Thunderbolt: 4 succ. + 1 Applause! (5 total pts). In category (+1 die, +1 Excitement) · Crowd applause! (+1 points, Excitement reset)',
      );
    });
  });

  describe('localizeContestErrorMessage', () => {
    it('maps known Italian room/engine error messages in English', () => {
      expect(
        localizeContestErrorMessage(
          'Nessuna Gara attiva nella stanza.',
          'contest.feedback.appealError',
          'en',
          tEn,
        ),
      ).toBe('No active Contest in the room.');
      expect(
        localizeContestErrorMessage(
          'Pikachu ha già completato l’Introduzione.',
          'contest.feedback.introError',
          'en',
          tEn,
        ),
      ).toBe('This participant has already completed the Introduction.');
    });

    it('returns original Italian message in Italian and fallback for unknown English errors', () => {
      expect(
        localizeContestErrorMessage(
          'Errore personalizzato',
          'contest.feedback.appealError',
          'it',
          tIt,
        ),
      ).toBe('Errore personalizzato');
      expect(
        localizeContestErrorMessage(
          'Errore imprevisto non mappato',
          'contest.feedback.appealError',
          'en',
          tEn,
        ),
      ).toBe('Error during the appeal.');
    });
  });

  describe('matchesContestMoveSearch', () => {
    it('matches English name, Italian name, and canonical id', () => {
      const move = { id: 'ice_beam', name: 'Ice Beam', nameIt: 'Geloraggio' };
      expect(matchesContestMoveSearch(move, 'ice', 'en')).toBe(true);
      expect(matchesContestMoveSearch(move, 'gelo', 'en')).toBe(true);
      expect(matchesContestMoveSearch(move, 'ice_beam', 'it')).toBe(true);
      expect(matchesContestMoveSearch(move, 'flamethrower', 'en')).toBe(false);
    });
  });

  describe('formatContestOrdinal', () => {
    it('formats ordinals in Italian and English including 11th/12th/13th', () => {
      expect(formatContestOrdinal(1, 'it')).toBe('1°');
      expect(formatContestOrdinal(1, 'en')).toBe('1st');
      expect(formatContestOrdinal(2, 'en')).toBe('2nd');
      expect(formatContestOrdinal(3, 'en')).toBe('3rd');
      expect(formatContestOrdinal(4, 'en')).toBe('4th');
      expect(formatContestOrdinal(11, 'en')).toBe('11th');
      expect(formatContestOrdinal(12, 'en')).toBe('12th');
      expect(formatContestOrdinal(13, 'en')).toBe('13th');
      expect(formatContestOrdinal(21, 'en')).toBe('21st');
    });
  });
});
