import type { PrivacyTranslationKey } from '../it/privacy';

export const privacyEnMessages: Record<PrivacyTranslationKey, string> = {
  "privacy.title": "Privacy & Transparency",
  "privacy.closeAria": "Close privacy notice",
  "privacy.localTitle": "Local Mode",
  "privacy.localBodyBefore": "All team, Trainer, Pokédex, and Journal data stays exclusively in your browser’s",
  "privacy.localBodyAfter": ". No account is required, and there are no ads or tracking cookies.",
  "privacy.liveTitle": "Live Rooms (Firebase Firestore)",
  "privacy.liveBody": "When joining or creating a Live Room, only the room’s game data (Trainer names, teams, Arena, Journal, Contests, and Snapshots) is synced to Google Firebase Firestore under the chosen room code. Avoid entering sensitive personal information in notes or the Journal.",
  "privacy.controlTitle": "Data Control",
  "privacy.controlBodyBefore": "You can export a full JSON backup at any time or clear all data saved on this device via the",
  "privacy.controlMenuPath": "Data → Reset Session",
  "privacy.controlBodyAfter": "menu in the top bar.",
  "privacy.fanMadeTitle": "Fan-Made Notice",
  "privacy.fanMadeBody": "Pokérole Live is a free fan-made project and is not affiliated with Nintendo, Creatures, GAME FREAK, The Pokémon Company, or the official Pokérole authors.",
};
