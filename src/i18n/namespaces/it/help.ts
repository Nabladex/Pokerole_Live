export const helpItMessages = {
  "help.title": "Regole & Guida Rapida",
  "help.subtitle": "Cheat-sheet Pokérole 3.0 e scorciatoie verso tutte le sezioni",
  "help.closeAria": "Chiudi Regole e Guida",
  "help.tabsAria": "Sezioni guida",
  "help.tab.cheatsheet": "Cheat-Sheet Corebook",
  "help.tab.guide": "Dove trovo cosa",
  "help.searchLabel": "Filtra regole o funzioni",
  "help.searchPlaceholder.cheatsheet": "Cerca regola, stato, Ball...",
  "help.searchPlaceholder.guide": "Cerca funzione o pannello...",
  "help.cheatTabsAria": "Schede Cheat-Sheet",
  "help.emptyRules": "Nessuna regola trovata per “{query}”.",
  "help.emptyGuide": "Nessuna voce trovata per “{query}”.",
  "help.loading": "Caricamento guida...",
  "help.guideRolePrompt": "Visualizza percorso per:",
  "help.guideRoleAria": "Ruolo guida",
  "help.guideRole.master": "Guida Master",
  "help.guideRole.player": "Guida Giocatore",
  "help.go": "Vai",
} as const;

export type HelpTranslationKey = keyof typeof helpItMessages;
