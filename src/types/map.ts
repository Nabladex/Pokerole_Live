import type { ItemCategory } from './data';

export type MapMode = 'exploration' | 'tactical';

export type MapBackgroundKind = 'preset' | 'image';

export type MapPresetId =
  | 'emerald-clearing'
  | 'summer-resort-town'
  | 'battlefield-village'
  | 'blank-grid';

export type TerrainTileKind = 'tree' | 'rock' | 'water' | 'tall-grass' | 'wall';

export type MapTokenAffiliation = 'ally' | 'wild' | 'enemy' | 'npc';

export type MapTokenKind = 'pokemon' | 'trainer' | 'npc' | 'marker';

export type MapHotspotActionKind =
  | 'shop'
  | 'map_link'
  | 'arena'
  | 'pokecenter'
  | 'skill_check'
  | 'info'
  | 'npc';

export interface MapToken {
  id: string;
  kind: MapTokenKind;
  name: string;
  affiliation: MapTokenAffiliation;
  ownerPlayerId?: string;
  ownerName?: string;
  linkedPokemonRefId?: string;
  linkedTrainerPlayerId?: string;
  linkedNpcId?: string;
  customImageUrl?: string;
  speciesId?: string;
  typePrimary?: string;
  avatarText?: string;
  color?: string;
  /** Coordinata X in percentuale (0..100) sulla mappa */
  x: number;
  /** Coordinata Y in percentuale (0..100) sulla mappa */
  y: number;
  /** Moltiplicatore dimensione token (default 1) */
  size: number;
  currentHp: number;
  maxHp: number;
  currentWill?: number;
  maxWill?: number;
  movementCells: number;
  initiative: number;
  statuses: string[];
  auraRadiusCells?: number;
  auraColor?: string;
  hiddenFromPlayers?: boolean;
  notes?: string;
}

export interface MapHotspot {
  id: string;
  label: string;
  kind: MapHotspotActionKind;
  /** Coordinata X in percentuale (0..100) sulla mappa */
  x: number;
  /** Coordinata Y in percentuale (0..100) sulla mappa */
  y: number;
  description?: string;
  gmNotes?: string;
  targetMapId?: string;
  shopTitle?: string;
  shopCategory?: ItemCategory | 'all';
  skillAttribute?: string;
  skillName?: string;
  npcId?: string;
  hiddenFromPlayers?: boolean;
}

export interface MapPing {
  id: string;
  mapId: string;
  x: number;
  y: number;
  senderName: string;
  color: string;
  createdAt: number;
}

export interface RoomMapScene {
  id: string;
  name: string;
  mode: MapMode;
  backgroundKind: MapBackgroundKind;
  presetId?: MapPresetId;
  imageUrl?: string;
  imageAssetId?: string;
  aspectRatio: number;
  showGrid: boolean;
  snapToGrid: boolean;
  gridCols: number;
  gridRows: number;
  metersPerCell: number;
  /** Chiave nel formato `${col}_${row}` (0-based) */
  terrain: Record<string, TerrainTileKind>;
  fogEnabled: boolean;
  /** Elenco celle coperte da nebbia nel formato `${col}_${row}` (0-based) */
  fogCells: string[];
  tokens: MapToken[];
  hotspots: MapHotspot[];
  updatedAt: number;
}

export interface RoomMapAssetDocument {
  assetId: string;
  sceneId: string;
  dataUrl: string;
  contentType: string;
  byteSize: number;
  updatedAt: number;
}

export interface RoomMapState {
  activeMapId: string;
  maps: RoomMapScene[];
  activeTurnTokenId?: string | null;
  round: number;
  ping?: MapPing | null;
  updatedAt: number;
}

export interface RoomMapSceneSecrets {
  /** Token nascosti ai giocatori (`hiddenFromPlayers: true`) o coperti da nebbia attiva, indicizzati per ID */
  hiddenTokens?: Record<string, MapToken>;
  /** Hotspot nascosti ai giocatori (`hiddenFromPlayers: true`) o coperti da nebbia attiva, indicizzati per ID */
  hiddenHotspots?: Record<string, MapHotspot>;
  /** Note private del Master (`gmNotes`) per hotspot visibili pubblicamente, indicizzate per ID */
  hotspotGmNotes?: Record<string, string>;
}

export interface RoomMapSecretsDocument {
  version: 1;
  scenes: Record<string, RoomMapSceneSecrets>;
  updatedAt: number;
}
