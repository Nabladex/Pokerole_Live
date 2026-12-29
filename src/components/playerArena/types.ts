import type {
  AccuracyRollResult,
  CaptureAttemptResult,
  CombatDisobedienceInfo,
  DamageRollResult,
  EvaluateWildEscapeResult,
  InitiativeRollResult,
  ReactionResult,
  calculateDerivedStats,
} from '../../engine';
import type {
  MultiKoReplacementSlot,
  ResolveMoveTargetsResult,
  ResolvedBattleSides,
} from '../../engine/multiBattle';
import type { GameData } from '../../hooks/useGameData';
import type {
  RoomLiveBattleState,
  RoomThrowRollResult,
} from '../../services/roomHelpers';
import type {
  ActiveTransformation,
  ArenaState,
  BattleSide,
  BattleVictorySummary,
  BattlefieldState,
  ItemData,
  MasterArenaReactionRequest,
  MasterBattleOptions,
  MasterSwitchPokemonRequest,
  MoveData,
  OneTapHitChecklist,
  PendingEntryAbilityPrompt,
  PendingReactionPrompt,
  PokeBallId,
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  SceneClock,
  StatModifiers,
  TargetRedirectionEffect,
  Trainer,
  WeatherId,
} from '../../types';

export type Derived = ReturnType<typeof calculateDerivedStats>;
export type Side = 'attacker' | 'defender';
export type Panel = 'fight' | 'bag' | 'capture' | 'team' | 'actions' | null;

export interface BagItemUseResult {
  kind: 'success' | 'error' | 'info';
  message: string;
}

export interface PlayerCombatantGroup {
  key: string;
  label: string;
  items: Array<{ refId: string; pokemon: PokemonInstance }>;
}

export interface PlayerPendingPivot {
  fromRefId: string;
  fromNickname: string;
  moveNameIt: string;
  passesStatBoosts: boolean;
  savedActionNumber: number;
  isBatonPass?: boolean;
  batonPassSummaryNotes?: string[];
}

export interface PlayerVictoryBannerInfo {
  key: string;
  reasonLabel: string;
  summary: BattleVictorySummary;
}

export interface PlayerBattleSlotInfo {
  refId: string;
  pokemon: PokemonInstance;
  species?: PokemonSpecies;
  ownerId?: string;
  displayName: string;
  side: BattleSide;
  maxHp: number;
}

export interface PlayerMultiTargetSummary {
  moveName: string;
  rows: Array<{
    targetRefId: string;
    targetName: string;
    effectivenessLabel?: string;
    effectivenessClass?: string;
    outcomeText: string;
    badgeText?: string;
    isKo: boolean;
  }>;
  moxieGain: number;
  redirectionNote?: string;
}

export interface PlayerMultiKoConfirmedEntry {
  side: BattleSide;
  koRefId: string;
  koName: string;
  replacementRefId: string;
}

export interface PlayerArenaViewProps {
  data: GameData;
  isLive: boolean;
  roomCode: string | null;
  roomPlayerId?: string | null;
  isRoomMaster?: boolean;
  trickRoomActive?: boolean;
  trainer: Trainer;
  ownTeam: Array<{ refId: string; pokemon: PokemonInstance }>;
  attacker: PokemonInstance | null;
  defender: PokemonInstance | null;
  attackerSpecies?: PokemonSpecies;
  defenderSpecies?: PokemonSpecies;
  attackerDerived: Derived | null;
  defenderDerived: Derived | null;
  attackerRefId: string | null;
  defenderRefId: string | null;
  attackerIgnoredPain: number;
  defenderIgnoredPain: number;
  arena: ArenaState;
  battlefield: BattlefieldState;
  masterBattleOptions: MasterBattleOptions;
  groups: PlayerCombatantGroup[];
  activeWeather: WeatherId;
  sceneClock?: SceneClock;
  inCave?: boolean;
  isNight?: boolean;
  inWater?: boolean;
  hasCaptureEnvOverride?: boolean;
  selectedMove?: MoveData;
  activeMoveId: string;
  accuracyResult: AccuracyRollResult | null;
  reactionResult: ReactionResult | null;
  damageResult: DamageRollResult | null;
  damageApplied: boolean;
  effectsApplied: boolean;
  attackerInit: InitiativeRollResult | null;
  defenderInit: InitiativeRollResult | null;
  ballId: PokeBallId;
  throwResult: RoomThrowRollResult | null;
  captureResult: CaptureAttemptResult | null;
  addedCaughtMsg: string | null;
  addedCaughtDestination?: 'added_to_team' | 'sent_to_pc' | null;
  ballFetchMsg?: string | null;
  holdBackHalf: boolean;
  shieldActive: boolean;
  extraDice: number;
  hasClashMove: boolean;
  hideEnemyDetails?: boolean;
  useZMoveNext: boolean;
  pendingPivotSwitch?: PlayerPendingPivot | null;
  pendingMasterRequest?:
    | MasterArenaReactionRequest
    | MasterSwitchPokemonRequest
    | null;
  masterRequestFocusToken?: number;
  onCompleteMasterRequest?: (outcome: string) => void;
  onDismissMasterRequest?: () => void;
  onSelectMove: (moveId: string) => void;
  onUseMove: () => void;
  onUseMultiHit: (hits: number) => void;
  onToggleZMove: (active: boolean) => void;
  onActivateMega: () => void;
  onMaintainMega: () => void;
  onEndTransform: () => void;
  onActivateDynamax: (isGigamax: boolean) => void;
  onActivateTera: (teraType: PokemonType) => void;
  onMorphosynchroCure: () => void;
  onUseBagItem: (
    item: ItemData,
    targetRefId: string,
  ) => BagItemUseResult | null;
  onReaction: (kind: 'evasion' | 'clash') => void;
  onUseReactionMove: (side: Side, move: MoveData) => void;
  onCompletePivotSwitch: (nextRefId: string) => void;
  onSkipPivotSwitch: () => void;
  onApplyDamage: () => void;
  onApplyEffects: () => void;
  onEndRound: () => void;
  onSpendWill: () => void;
  onRollInitiative: (side: Side) => void;
  onSelectCombatant: (side: Side, refId: string) => void;
  onSwap: () => void;
  onSelectBall: (ball: PokeBallId) => void;
  captureTargetRefId?: string | null;
  onSelectCaptureTarget?: (refId: string) => void;
  onSetCaptureFlag?: (
    flag: 'inCave' | 'isNight' | 'inWater',
    value: boolean,
  ) => void;
  onResetCaptureFlags?: () => void;
  onRollThrow: () => void;
  onAttemptCapture: () => void;
  onAddCaught: () => void;
  onPatchBattle: (patch: Partial<RoomLiveBattleState>) => void;
  onWeather: (w: WeatherId) => void;
  onActionNumber: (side: Side, n: number) => void;
  onModifier: (side: Side, key: keyof StatModifiers, value: number) => void;
  onResetModifiers: (side: Side) => void;
  onClearLog: () => void;
  onStartBattleTurnTracker?: () => void;
  onCompleteTurn?: () => void;
  onConsumeBlockingStatusAndAdvance?: () => void;
  onResolvePendingReactionTakeHit?: () => void;
  // Blocco 2.2-E: One-Tap Hit Resolution, Two-Turn Moves, Escape, Disobedience, Entry Abilities & Victory
  hitChecklist?: OneTapHitChecklist;
  onChangeHitChecklist?: (patch: Partial<OneTapHitChecklist>) => void;
  hitResolved?: boolean;
  onUnlockHitResolved?: () => void;
  onResolveHitOneTap?: () => void;
  onReleaseTwoTurnMove?: () => void;
  onCancelTwoTurnMove?: () => void;
  isNpcBattle?: boolean;
  lastWildEscapeResult?: EvaluateWildEscapeResult | null;
  onAttemptWildEscape?: () => void;
  onCleanArenaAfterEscape?: () => void;
  disobedienceInfo?: CombatDisobedienceInfo | null;
  onRollDisobedienceCheck?: () => void;
  pendingEntryAbilities?: PendingEntryAbilityPrompt[];
  onApplyEntryAbility?: (promptId: string) => void;
  onDismissEntryAbility?: (promptId: string) => void;
  victoryBanner?: PlayerVictoryBannerInfo | null;
  onClaimVictoryRewards?: () => void;
  onDismissVictoryBanner?: () => void;
  pendingEmergencyPivot?: PlayerPendingEmergencyPivot | null;
  onCompleteEmergencyPivot?: (nextRefId: string) => void;
  onDismissEmergencyPivot?: () => void;
  // Blocco 2.4-D: Lotte Multiple 2v2 & Orde
  battleSides?: ResolvedBattleSides;
  combatantSlots?: PlayerBattleSlotInfo[];
  activeRedirections?: TargetRedirectionEffect[];
  moveTargetResolution?: ResolveMoveTargetsResult | null;
  manualTargetIds?: string[];
  selectedTargetIds?: string[];
  pendingReactions?: PendingReactionPrompt[];
  lastMultiTargetSummary?: PlayerMultiTargetSummary | null;
  multiKoQueue?: MultiKoReplacementSlot[];
  onToggleTargetRef?: (refId: string) => void;
  onSelectAttackerRef?: (refId: string) => void;
  onResolvePendingReactionById?: (
    prompt: PendingReactionPrompt,
    choice: 'dodge' | 'clash' | 'reaction_move' | 'take_hit',
    reactionMove?: MoveData,
  ) => void;
  onDeployMultiKoReplacements?: (
    confirmed: PlayerMultiKoConfirmedEntry[],
  ) => void;
}

export interface PlayerPendingEmergencyPivot {
  side: 'attacker' | 'defender';
  fromRefId: string;
  pokemonId: string;
  fromNickname: string;
  savedActionNumber: number;
  savedInit: InitiativeRollResult | null;
}


export type PlayerViewOwnerBadge = {
  kind: 'trainer' | 'npc' | 'wild';
  label: string;
};

export interface HudCardProps {
  ownerBadge: PlayerViewOwnerBadge;
  roleTag: string;
  emptyLabel: string;
  pokemon: PokemonInstance | null;
  species?: PokemonSpecies;
  allSpecies: PokemonSpecies[];
  derived: Derived | null;
  ignoredPain: number;
  transform?: ActiveTransformation;
  modifiers?: StatModifiers;
  data: GameData;
  hideNumbers?: boolean;
  isActiveTurn?: boolean;
}
