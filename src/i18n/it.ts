export const itMessages = {
  // Language
  'lang.switchLabel': 'Cambia lingua tra italiano e inglese',
  'lang.switchToEn': 'Lingua attiva: Italiano (clicca per passare a English)',
  'lang.switchToIt': 'Lingua attiva: English (clicca per passare a Italiano)',
  'lang.italian': 'Italiano',
  'lang.english': 'English',

  // Common
  'common.close': 'Chiudi',
  'common.cancel': 'Annulla',
  'common.save': 'Salva',
  'common.confirm': 'Conferma',
  'common.reset': 'Ripristina',
  'common.loading': 'Caricamento…',
  'common.search': 'Cerca',
  'common.none': 'Nessuno',
  'common.yes': 'Sì',
  'common.no': 'No',
  'common.back': 'Indietro',
  'common.next': 'Avanti',

  // Badges
  'badges.rankLabel': 'Rango {rank}',

  // Campaign Journal
  'journal.title': 'Diario & Bacheca di Campagna',
  'journal.subtitleLive': 'Stanza Live {roomCode} • Sola lettura',
  'journal.subtitleLocal': 'Sessione Locale • Sola lettura',
  'journal.closeAriaLabel': 'Chiudi diario di campagna',
  'journal.emptyTitle': 'Il Diario è ancora vuoto',
  'journal.emptyDescription':
    'Quando il Master fisserà il luogo attuale, aggiungerà obiettivi o pubblicherà recap e note dal Pannello Master, li troverai qui in tempo reale.',
  'journal.pinnedAriaLabel': 'Bacheca e luogo attuale',
  'journal.pinnedTitle': 'Bacheca / Luogo Attuale',
  'journal.objectivesAriaLabel': 'Obiettivi di campagna',
  'journal.objectivesTitle': 'Obiettivi',
  'journal.objectivesActiveOne': '{count} attivo',
  'journal.objectivesActiveMany': '{count} attivi',
  'journal.objectivesCompletedOne': '{count} completato',
  'journal.objectivesCompletedMany': '{count} completati',
  'journal.entriesAriaLabel': 'Voci del diario',
  'journal.entriesTitle': 'Voci del Diario ({count})',
  'journal.category.note': 'Nota',
  'journal.category.recap': 'Recap',
  'journal.category.npc': 'PNG',
  'journal.category.location': 'Luogo',
  'journal.category.quest': 'Quest',
  'journal.footerHint':
    'Il Master aggiorna bacheca, obiettivi e voci dal Pannello Master.',
} as const;

export type TranslationKey = keyof typeof itMessages;
