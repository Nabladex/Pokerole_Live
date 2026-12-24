import type { GameData } from '../../hooks/useGameData';

export type MasterAccordionId = 'scene' | 'wild' | 'npc' | 'toolkit' | 'players';
export type SceneSubTab = 'clock' | 'extended' | 'journal';
export type WildSubTab = 'manual' | 'habitat' | 'saved';
export type NpcSubTab = 'roster' | 'editor';
export type ToolkitSubTab = 'requests' | 'generators' | 'backup';
export type PlayersSubTab = 'roster' | 'gift' | 'rewards';

export interface MasterTabProps {
  data: GameData;
}
