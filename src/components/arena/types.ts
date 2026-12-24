import type { ArenaTurnBannerTone } from '../../engine';
import type {
  BattleVictorySummary,
  CombatLogEntry,
  MasterArenaReactionRequest,
  MasterSwitchPokemonRequest,
  NpcTrainer,
  PokemonInstance,
  TurnTrackerState,
} from '../../types';
import type { GameData } from '../../hooks/useGameData';
import type { RoomCombatant } from '../../services/roomHelpers';

export interface ArenaTabProps {
  data: GameData;
  pendingArenaRequest?:
    | MasterArenaReactionRequest
    | MasterSwitchPokemonRequest
    | null;
  arenaFocusToken?: number;
  onCompleteMasterRequest?: (outcome: string) => void;
  onDismissMasterRequest?: () => void;
}

export type MasterArenaTabId = 'fight' | 'switch' | 'actions' | 'controls';

export interface CombatantOwnerBadge {
  kind: 'player' | 'npc' | 'wild';
  label: string;
}

export interface RoomCombatantGroup {
  key: string;
  label: string;
  items: RoomCombatant[];
}

export interface LocalCombatantGroup {
  key: string;
  label: string;
  items: PokemonInstance[];
}

export interface BenchCandidateItem {
  refId: string;
  pokemon: PokemonInstance;
  ownerId: string;
  label: string;
}

export interface KoNpcPromptState {
  side: 'attacker' | 'defender';
  koPokemon: PokemonInstance;
  koRefId: string;
  npcTrainer: NpcTrainer;
  aliveMembers: PokemonInstance[];
  totalCount: number;
}

export interface VictoryCandidateState {
  key: string;
  summary: BattleVictorySummary;
  reasonLabel: string;
}

export interface VictoryFormOverrides {
  key: string;
  money: number;
  tp: number;
  cleanArena: boolean;
  selectedPlayerIds: string[];
}

export interface LastCapturedWildInfo {
  pokemonId: string;
  name: string;
  isBossOrAlpha: boolean;
  round: number;
}

export interface MoveFormulaPill {
  kind: 'formula' | 'dynamic';
  text: string;
}

export interface MasterBannerToneStyle {
  container: string;
  dot: string;
  badge: string;
}

export type MasterBannerToneStylesMap = Record<
  ArenaTurnBannerTone,
  MasterBannerToneStyle
>;

export interface SyncTurnTrackerUpdateParams {
  tracker: TurnTrackerState;
  round?: number;
  attackerId?: string | null;
  defenderId?: string | null;
  attackerActionNumber?: number;
  defenderActionNumber?: number;
  clearPendingReaction?: boolean;
  logEntry?: { kind: CombatLogEntry['kind']; text: string };
}
