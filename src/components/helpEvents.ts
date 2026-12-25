import type { AppTab } from '../store/useGameStore';

export type HelpMainTab = 'cheatsheet' | 'guide';
export type HelpGuideRole = 'player' | 'master';
export type HelpCheatSection =
  | 'checks'
  | 'statuses'
  | 'combat'
  | 'capture'
  | 'weather_ranks';

export type HelpNavTarget =
  | { kind: 'tab'; tab: AppTab; masterSection?: string }
  | {
      kind: 'dialog';
      dialog: 'trainer' | 'pokedex' | 'journal' | 'shop' | 'checks' | 'room';
    };

export const HELP_OPEN_EVENT = 'pokerole:open-help';
export interface HelpOpenEventDetail {
  tab?: HelpMainTab;
  cheatSection?: HelpCheatSection;
  guideRole?: HelpGuideRole;
}

export const MASTER_SECTION_EVENT = 'pokerole:master-section';
export interface MasterSectionEventDetail {
  section: string;
}
