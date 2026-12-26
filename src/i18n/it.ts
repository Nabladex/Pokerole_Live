export const itMessages = {
  'lang.switchLabel': 'Cambia lingua tra italiano e inglese',
  'lang.switchToEn': 'Lingua attiva: Italiano (clicca per passare a English)',
  'lang.switchToIt': 'Lingua attiva: English (clicca per passare a Italiano)',
  'lang.italian': 'Italiano',
  'lang.english': 'English',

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
} as const;

export type TranslationKey = keyof typeof itMessages;
