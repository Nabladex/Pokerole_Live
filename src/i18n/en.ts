import type { TranslationKey } from './it';

export const enMessages: Record<TranslationKey, string> = {
  // Language
  'lang.switchLabel': 'Switch language between Italian and English',
  'lang.switchToEn': 'Active language: Italian (click to switch to English)',
  'lang.switchToIt': 'Active language: English (click to switch to Italian)',
  'lang.italian': 'Italian',
  'lang.english': 'English',

  // Common
  'common.close': 'Close',
  'common.cancel': 'Cancel',
  'common.save': 'Save',
  'common.confirm': 'Confirm',
  'common.reset': 'Reset',
  'common.loading': 'Loading…',
  'common.search': 'Search',
  'common.none': 'None',
  'common.yes': 'Yes',
  'common.no': 'No',
  'common.back': 'Back',
  'common.next': 'Next',

  // Badges
  'badges.rankLabel': 'Rank {rank}',

  // Campaign Journal
  'journal.title': 'Campaign Journal & Board',
  'journal.subtitleLive': 'Live Room {roomCode} • Read-only',
  'journal.subtitleLocal': 'Local Session • Read-only',
  'journal.closeAriaLabel': 'Close campaign journal',
  'journal.emptyTitle': 'The journal is still empty',
  'journal.emptyDescription':
    'When the Game Master pins the current location, adds objectives, or publishes recaps and notes from the Master Panel, you will find them here in real time.',
  'journal.pinnedAriaLabel': 'Board and current location',
  'journal.pinnedTitle': 'Board / Current Location',
  'journal.objectivesAriaLabel': 'Campaign objectives',
  'journal.objectivesTitle': 'Objectives',
  'journal.objectivesActiveOne': '{count} active',
  'journal.objectivesActiveMany': '{count} active',
  'journal.objectivesCompletedOne': '{count} completed',
  'journal.objectivesCompletedMany': '{count} completed',
  'journal.entriesAriaLabel': 'Journal entries',
  'journal.entriesTitle': 'Journal Entries ({count})',
  'journal.category.note': 'Note',
  'journal.category.recap': 'Recap',
  'journal.category.npc': 'NPC',
  'journal.category.location': 'Location',
  'journal.category.quest': 'Quest',
  'journal.footerHint':
    'The Game Master updates the board, objectives, and entries from the Master Panel.',
};
