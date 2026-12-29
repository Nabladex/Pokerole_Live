export const privacyItMessages = {
  "privacy.title": "Privacy & Trasparenza",
  "privacy.closeAria": "Chiudi informativa privacy",
  "privacy.localTitle": "Modalità Locale",
  "privacy.localBodyBefore": "Tutti i dati di squadra, Allenatore, Pokédex e Diario restano esclusivamente nel",
  "privacy.localBodyAfter": "del tuo browser. Non è richiesto alcun account, non sono presenti pubblicità né cookie di tracciamento.",
  "privacy.liveTitle": "Stanze Live (Firebase Firestore)",
  "privacy.liveBody": "Entrando o creando una Stanza Live, solo i dati di gioco della stanza (nomi Allenatore, squadre, Arena, Diario, Gare e Snapshot) vengono sincronizzati su Google Firebase Firestore sotto il codice stanza scelto. Ti consigliamo di non inserire dati personali sensibili nelle note o nel Diario.",
  "privacy.controlTitle": "Controllo dei dati",
  "privacy.controlBodyBefore": "Puoi esportare in qualsiasi momento un backup completo in formato JSON oppure cancellare tutti i dati salvati sul dispositivo tramite il menu",
  "privacy.controlMenuPath": "Dati → Reset Sessione",
  "privacy.controlBodyAfter": "nella barra superiore.",
  "privacy.fanMadeTitle": "Nota Fan-Made",
  "privacy.fanMadeBody": "Pokérole Live è un progetto amatoriale gratuito e non affiliato a Nintendo, Creatures, GAME FREAK, The Pokémon Company o agli autori ufficiali di Pokérole.",
} as const;

export type PrivacyTranslationKey = keyof typeof privacyItMessages;
