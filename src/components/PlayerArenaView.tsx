import { useCallback, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Backpack,
  BellRing,
  CheckCircle2,
  History,
  RefreshCw,
  SkipForward,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import {
  FREE_SWITCHES_PER_ROUND,
  POKEBALL_CONFIGS,
  RANK_CONFIGS,
  SCENE_ENVIRONMENT_LABELS_IT,
  SOFT_MAX_ACTIONS_PER_ROUND,
  STATUS_LABELS_IT,
  TIME_OF_DAY_LABELS_IT,
  advanceTurn,
  canUseMoveAsPriorityReaction,
  canUserAdvanceTurn,
  canUserRespondToPendingReaction,
  checkOutOfRangeIntangibility,
  detectMoveMultiHit,
  getAvailableTransformations,
  getEffectiveMoveType,
  getGigamaxFormsForSpecies,
  getInventoryCount,
  getMegaFormsForSpecies,
  getMoveEffectivenessPreview,
  getNextActionNumberForEntry,
  getZMoveMaxEffects,
  hasAbility,
  isOverRoundActionLimit,
  isOverRoundSwitchLimit,
  mapMoveToDynamaxMove,
  resolveArenaTurnBannerState,
  resolveDynamicMoveBonus,
  resolveSpecialDamageFormula,
  sortTurnEntries,
  stripWildNicknameSuffix,
  type AccuracyRollResult,
  type ArenaTurnBannerTone,
  type CaptureAttemptResult,
  type CombatDisobedienceInfo,
  type DamageRollResult,
  type EvaluateWildEscapeResult,
  type InitiativeRollResult,
  type ReactionResult,
  type calculateDerivedStats,
} from '../engine';
import {
  getHeldItemBattleMetadata,
  getHeldItemWarnings,
  isAirBalloonActive,
} from '../engine/heldItems';
import { hasTelepathyAbility } from '../engine/abilities';
import {
  doesMoveBypassSubstitute,
  getEffectiveMoveFlags,
} from '../engine/moveFormulas';
import type {
  MultiKoReplacementSlot,
  ResolveMoveTargetsResult,
  ResolvedBattleSides,
} from '../engine/multiBattle';
import type { GameData } from '../hooks/useGameData';
import type {
  RoomLiveBattleState,
  RoomThrowRollResult,
} from '../services/roomHelpers';
import type {
  ActiveTransformation,
  ArenaReactionKind,
  ArenaState,
  BattleSide,
  BattleVictorySummary,
  BattlefieldState,
  CombatLogEntry,
  ItemData,
  MasterArenaReactionRequest,
  MasterBattleOptions,
  MasterSwitchKind,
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
  StatusAilmentId,
  TargetRedirectionEffect,
  Trainer,
  WeatherId,
} from '../types';
import { DiceTray } from './DiceTray';
import {
  D6SuccessIcon,
  HpHeartIcon,
  MoveCategoryIcon,
  PokeballIcon,
  StatusIcon,
  WillShieldIcon,
} from './icons';
import { PokemonSprite } from './PokemonSprite';
import { RankBadge } from './RankBadge';
import { TypeBadge } from './TypeBadge';

type Derived = ReturnType<typeof calculateDerivedStats>;
type Side = 'attacker' | 'defender';
type Panel = 'fight' | 'bag' | 'capture' | 'team' | 'actions' | null;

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
  onUseBagItem: (item: ItemData, targetRefId: string) => string | null;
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

const BALL_IDS = Object.keys(POKEBALL_CONFIGS) as PokeBallId[];

const STATUS_SHORT: Record<StatusAilmentId, string> = {
  burn1: 'BRU',
  burn2: 'BRU 2',
  burn3: 'BRU 3',
  paralysis: 'PAR',
  poison: 'VEL',
  badlyPoisoned: 'TOS',
  sleep: 'SON',
  confusion: 'CON',
  frozen: 'GEL',
};

const MODIFIER_KEYS: Array<{ key: keyof StatModifiers; label: string }> = [
  { key: 'strength', label: 'For' },
  { key: 'special', label: 'Spe' },
  { key: 'dexterity', label: 'Des' },
  { key: 'defense', label: 'Dif' },
  { key: 'spDefense', label: 'D.Sp' },
  { key: 'accuracy', label: 'Prec' },
];

const CATEGORY_LABEL: Record<string, string> = {
  Physical: 'Fisica',
  Special: 'Speciale',
  Support: 'Supporto',
};

const ENEMY_HIDDEN_DYNAMIC_MOVE_IDS = new Set([
  'vortexpalla',
  'energisfera',
  'elettrobolla',
  'punizione',
  'privazione',
]);

function resolveEffectivePokemonTypes(
  pokemon: PokemonInstance | null | undefined,
  species: PokemonSpecies | undefined,
  allSpecies: PokemonSpecies[],
  speciesMap: Record<string, PokemonSpecies>,
  transform?: ActiveTransformation,
): readonly PokemonType[] | undefined {
  if (transform?.kind === 'terastallize' && transform.teraType) {
    return [transform.teraType];
  }
  if (
    pokemon?.transformedState?.copiedTypes &&
    pokemon.transformedState.copiedTypes.length > 0
  ) {
    return pokemon.transformedState.copiedTypes;
  }
  const baseSpecies =
    (pokemon?.transformedState
      ? speciesMap[pokemon.transformedState.copiedSpeciesId]
      : undefined) ?? species;
  if (!baseSpecies) return undefined;
  if (transform?.kind === 'mega') {
    return (
      getMegaFormsForSpecies(baseSpecies, allSpecies)[0]?.types ??
      baseSpecies.types
    );
  }
  if (transform?.kind === 'gigamax') {
    return (
      getGigamaxFormsForSpecies(baseSpecies, allSpecies)[0]?.types ??
      baseSpecies.types
    );
  }
  return baseSpecies.types;
}

function resolveEffectiveMaxHpForPokemon(
  pokemon: PokemonInstance,
  species: PokemonSpecies | undefined,
  knownBaseMaxHp: number | undefined,
  transform?: ActiveTransformation,
): number | undefined {
  const baseMaxHp =
    knownBaseMaxHp !== undefined
      ? knownBaseMaxHp
      : species
        ? species.baseHp +
          (pokemon.attributes?.vitality ?? 1) +
          (pokemon.isAlpha ? 2 : 0) +
          (pokemon.vitaminHpBonus ?? 0) +
          (RANK_CONFIGS[pokemon.rank] ?? RANK_CONFIGS.starter).flatStatBonus
        : undefined;
  if (baseMaxHp === undefined) return undefined;
  if (
    transform &&
    (transform.kind === 'dynamax' || transform.kind === 'gigamax')
  ) {
    return baseMaxHp + (transform.dynamaxHpBonus ?? baseMaxHp);
  }
  return baseMaxHp;
}

function formatEffectivenessMultiplier(eff: {
  tag: string;
  multiplier: number;
}): string {
  if (eff.tag === 'immune' || eff.multiplier === 0) return '×0';
  if (eff.multiplier >= 4) return '×4';
  if (eff.multiplier >= 2) return '×2';
  if (eff.multiplier <= 0.25) return '¼';
  if (eff.multiplier < 1) return '½';
  return '×1';
}

function toSpeciesTypes(
  types: readonly PokemonType[] | undefined,
  fallback: PokemonSpecies['types'],
): PokemonSpecies['types'] {
  if (!types || types.length === 0) return fallback;
  return types.length >= 2 ? [types[0], types[1]] : [types[0]];
}

function hpFillVar(ratio: number): string {
  if (ratio > 0.5) return 'var(--pr-hp-high)';
  if (ratio >= 0.2) return 'var(--pr-hp-mid)';
  return 'var(--pr-hp-low)';
}

function hpTextClass(ratio: number): string {
  if (ratio > 0.5) return 'text-[var(--pr-hp-high)]';
  if (ratio >= 0.2) return 'text-[var(--pr-hp-mid)]';
  return 'text-[var(--pr-hp-low)]';
}

type PlayerViewOwnerBadge = {
  kind: 'trainer' | 'npc' | 'wild';
  label: string;
};

function formatDisplayName(nickname: string): string {
  return stripWildNicknameSuffix(nickname);
}

function resolvePlayerViewOwnerBadge(
  refId: string | null,
  groups: PlayerCombatantGroup[],
): PlayerViewOwnerBadge {
  if (!refId) {
    return { kind: 'wild', label: 'Selvatico' };
  }
  const group = groups.find((g) => g.items.some((it) => it.refId === refId));
  if (!group) {
    return { kind: 'wild', label: 'Selvatico' };
  }
  if (group.key.startsWith('npc:')) {
    return { kind: 'npc', label: group.label.trim() || 'PNG' };
  }
  if (
    group.key === 'wild' ||
    group.label.trim().toLowerCase() === 'selvatico'
  ) {
    return { kind: 'wild', label: 'Selvatico' };
  }
  return { kind: 'trainer', label: group.label.trim() || 'Allenatore' };
}

function ownerBadgeIcon(kind: PlayerViewOwnerBadge['kind']): string {
  if (kind === 'trainer') return '👤';
  if (kind === 'npc') return '🎭';
  return '🌿';
}

function ownerBadgeClass(kind: PlayerViewOwnerBadge['kind']): string {
  if (kind === 'trainer') {
    return 'border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/14 text-[var(--pr-accent-sky)]';
  }
  if (kind === 'npc') {
    return 'border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/14 text-[var(--pr-accent-violet)]';
  }
  return 'border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/14 text-[var(--pr-accent-gold)]';
}

function turnBannerToneMeta(
  tone: ArenaTurnBannerTone,
  isResolveHit: boolean,
): { containerClass: string; badgeClass: string; badgeLabel: string } {
  switch (tone) {
    case 'reaction_you':
      return {
        containerClass:
          'border-2 border-[var(--pr-accent-crimson)]/75 bg-[var(--pr-accent-crimson)]/10',
        badgeClass: 'bg-[var(--pr-accent-crimson)] text-white',
        badgeLabel: '🛡️ TOCCA A TE REAGIRE!',
      };
    case 'action_you':
      return {
        containerClass:
          'border-2 border-[var(--pr-accent-emerald)]/75 bg-[var(--pr-accent-emerald)]/10',
        badgeClass: 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]',
        badgeLabel: isResolveHit ? '⚡ RISOLVI COLPO' : '🎯 TOCCA A TE!',
      };
    case 'round_end':
      return {
        containerClass:
          'border-2 border-[var(--pr-accent-teal)]/70 bg-[var(--pr-accent-teal)]/10',
        badgeClass: 'bg-[var(--pr-accent-teal)] text-white',
        badgeLabel: '🏁 FINE ROUND',
      };
    case 'warning':
      return {
        containerClass:
          'border-2 border-[var(--pr-accent-gold)]/75 bg-[var(--pr-accent-gold)]/12',
        badgeClass: 'bg-[var(--pr-accent-gold)] text-[#141923]',
        badgeLabel: '⚠️ STATO BLOCCANTE',
      };
    case 'paused':
      return {
        containerClass:
          'border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-accent-gold)]/10',
        badgeClass:
          'border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/16 text-[var(--pr-accent-gold)]',
        badgeLabel: '⏸️ PAUSA ROLEPLAY',
      };
    case 'waiting':
      return {
        containerClass:
          'border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)]',
        badgeClass:
          'border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]',
        badgeLabel: '⏳ IN ATTESA',
      };
    case 'idle':
    default:
      return {
        containerClass:
          'border border-[var(--pr-border)] bg-[var(--pr-surface-alt)]',
        badgeClass:
          'border border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]',
        badgeLabel: '🏟️ ARENA',
      };
  }
}

interface HudCardProps {
  ownerBadge: PlayerViewOwnerBadge;
  roleTag: string;
  emptyLabel: string;
  pokemon: PokemonInstance | null;
  species?: PokemonSpecies;
  allSpecies: PokemonSpecies[];
  derived: Derived | null;
  ignoredPain: number;
  transform?: ActiveTransformation;
  data: GameData;
  hideNumbers?: boolean;
  isActiveTurn?: boolean;
}

function HudCard({
  ownerBadge,
  roleTag,
  emptyLabel,
  pokemon,
  species,
  allSpecies,
  derived,
  ignoredPain,
  transform,
  data,
  hideNumbers = false,
  isActiveTurn = false,
}: HudCardProps) {
  if (!pokemon || !species || !derived) {
    return (
      <div className="pr-panel-inset border-dashed border-[var(--pr-border-strong)] p-4 text-sm text-[var(--pr-text-muted)]">
        {emptyLabel}: nessun Pokémon. Usa{' '}
        <strong className="text-[var(--pr-text)]">SQUADRA</strong> per sceglierne
        uno.
      </div>
    );
  }
  const cleanName = formatDisplayName(pokemon.nickname);
  const effectiveMaxHp =
    resolveEffectiveMaxHpForPokemon(
      pokemon,
      species,
      derived.maxHp,
      transform,
    ) ?? derived.maxHp;
  const ratio =
    effectiveMaxHp > 0
      ? Math.max(0, Math.min(1, pokemon.currentHp / effectiveMaxHp))
      : 0;
  const painActive = Math.max(0, derived.pain.penalty - ignoredPain) > 0;
  const isMega = transform?.kind === 'mega';
  const isGigamax = transform?.kind === 'gigamax';
  const isDynamax = transform?.kind === 'dynamax';
  const isTera = transform?.kind === 'terastallize' && Boolean(transform.teraType);

  const megaForm = isMega
    ? getMegaFormsForSpecies(species, allSpecies)[0]
    : undefined;
  const gmaxForm = isGigamax
    ? getGigamaxFormsForSpecies(species, allSpecies)[0]
    : undefined;
  const copiedSpecies = pokemon.transformedState
    ? data.speciesMap[pokemon.transformedState.copiedSpeciesId]
    : undefined;
  const displaySpecies = megaForm ?? gmaxForm ?? copiedSpecies ?? species;
  const effectiveTypes =
    pokemon.transformedState?.copiedTypes &&
    pokemon.transformedState.copiedTypes.length > 0
      ? pokemon.transformedState.copiedTypes
      : displaySpecies.types;
  const trappedRounds = pokemon.trappedRounds ?? 0;
  const substituteHp = pokemon.substituteHp ?? 0;
  const perishSongRounds = pokemon.perishSongRounds ?? 0;

  return (
    <div
      className={`pr-card p-3 transition-shadow ${
        isActiveTurn
          ? 'border-2 border-[var(--pr-accent-emerald)] ring-2 ring-[var(--pr-accent-emerald)]/25'
          : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {isActiveTurn && (
            <span className="inline-flex items-center gap-1 rounded-md bg-[var(--pr-accent-emerald)] px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-[var(--pr-on-emerald)]">
              ▶ DI TURNO
            </span>
          )}
          <span
            className={`inline-flex max-w-[180px] items-center gap-1 truncate rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${ownerBadgeClass(ownerBadge.kind)}`}
          >
            <span aria-hidden="true">{ownerBadgeIcon(ownerBadge.kind)}</span>
            <span className="truncate">{ownerBadge.label}</span>
          </span>
          <span className="rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--pr-text-muted)]">
            {roleTag}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {pokemon.transformedState && (
            <span className="rounded-md border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/15 px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--pr-accent-violet)]">
              🎭 Trasformato ({pokemon.transformedState.copiedName})
            </span>
          )}
          {isMega && (
            <span className="rounded-md border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/15 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[var(--pr-accent-violet)]">
              MEGA
            </span>
          )}
          {isGigamax && (
            <span className="rounded-md border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/15 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[var(--pr-accent-crimson)]">
              G-MAX
              {transform?.roundsRemaining ? ` • ${transform.roundsRemaining}R` : ''}
            </span>
          )}
          {isDynamax && (
            <span className="rounded-md border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/15 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[var(--pr-accent-crimson)]">
              DYNAMAX
              {transform?.roundsRemaining ? ` • ${transform.roundsRemaining}R` : ''}
            </span>
          )}
          {isTera && transform?.teraType && (
            <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/15 px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--pr-accent-sky)]">
              TERA {data.typeChart[transform.teraType]?.nameIt ?? transform.teraType}
            </span>
          )}
          <RankBadge rank={pokemon.rank} />
        </div>
      </div>
      <div className="mt-1.5 flex items-center gap-3">
        <PokemonSprite
          species={displaySpecies}
          speciesId={pokemon.transformedState?.copiedSpeciesId ?? displaySpecies.id}
          typeChart={data.typeChart}
          size="lg"
        />
        <div className="min-w-0 flex-1">
          <h2 className="font-display truncate text-lg font-bold text-[var(--pr-text)]">
            {cleanName}
          </h2>
          {megaForm && (
            <p className="truncate text-[11px] font-semibold text-[var(--pr-accent-violet)]">
              {megaForm.name}
            </p>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {isTera && transform?.teraType ? (
              <TypeBadge
                type={transform.teraType}
                typeChart={data.typeChart}
                size="sm"
              />
            ) : (
              effectiveTypes.map((t) => (
                <TypeBadge
                  key={t}
                  type={t}
                  typeChart={data.typeChart}
                  size="sm"
                />
              ))
            )}
          </div>
        </div>
      </div>

      <div className="mt-3">
        <div className="flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1 font-bold text-[var(--pr-text-muted)]">
            <HpHeartIcon
              size={13}
              className={`shrink-0 ${hideNumbers ? 'text-[var(--pr-text-subtle)]' : hpTextClass(ratio)}`}
            />
            PS
          </span>
          <span className="font-mono-num font-bold text-[var(--pr-text)]">
            {hideNumbers ? '???' : `${pokemon.currentHp}/${effectiveMaxHp}`}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={`PS di ${cleanName}`}
          aria-valuemin={hideNumbers ? undefined : 0}
          aria-valuemax={hideNumbers ? undefined : effectiveMaxHp}
          aria-valuenow={
            hideNumbers
              ? undefined
              : Math.max(0, Math.min(effectiveMaxHp, pokemon.currentHp))
          }
          aria-valuetext={
            hideNumbers
              ? pokemon.currentHp <= 0
                ? 'KO'
                : 'PS nascosti'
              : undefined
          }
          className="pr-hp-track mt-1 !h-3"
        >
          <div
            className="pr-hp-fill transition-[width] duration-500 motion-reduce:transition-none"
            style={{
              width: hideNumbers
                ? pokemon.currentHp <= 0
                  ? '0%'
                  : '100%'
                : `${ratio * 100}%`,
              backgroundColor: hideNumbers
                ? 'var(--pr-text-subtle)'
                : hpFillVar(ratio),
            }}
          />
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        {!hideNumbers && (
          <span
            className="inline-flex items-center gap-1"
            aria-label={`Forza di Volontà ${pokemon.currentWill} su ${derived.maxWill}`}
          >
            <WillShieldIcon
              size={14}
              className="shrink-0 text-[var(--pr-accent-violet)]"
            />
            <span className="flex gap-0.5" aria-hidden="true">
              {Array.from({ length: derived.maxWill }, (_, i) => (
                <span
                  key={i}
                  className="h-2.5 w-2.5 rounded-full border"
                  style={{
                    backgroundColor:
                      i < pokemon.currentWill
                        ? 'var(--pr-accent-violet)'
                        : 'var(--pr-dot-empty)',
                    borderColor:
                      i < pokemon.currentWill
                        ? 'var(--pr-accent-violet)'
                        : 'var(--pr-border-strong)',
                  }}
                />
              ))}
            </span>
          </span>
        )}
        {(pokemon.statuses ?? []).map((st) => {
          const statusLabel = STATUS_LABELS_IT[st.id] ?? st.id;
          return (
            <span
              key={st.id}
              title={statusLabel}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/15 px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold)]"
            >
              <StatusIcon status={st.id} size={12} className="shrink-0" />
              {STATUS_SHORT[st.id] ?? statusLabel}
            </span>
          );
        })}
        {pokemon.flinched && (
          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold)]">
            <StatusIcon status="flinch" size={12} className="shrink-0" />
            Tentennamento
          </span>
        )}
        {trappedRounds > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/15 px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-violet)]">
            <StatusIcon status="trapped" size={12} className="shrink-0" />
            Intrappolato ({trappedRounds}R)
          </span>
        )}
        {substituteHp > 0 && (
          <span
            title={
              hideNumbers
                ? 'Sostituto attivo'
                : `Sostituto attivo (${substituteHp} PS)`
            }
            className="rounded-md border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/15 px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-sky)]"
          >
            {hideNumbers ? '🪆 Sostituto' : `🪆 Sostituto ${substituteHp} PS`}
          </span>
        )}
        {perishSongRounds > 0 && (
          <span
            title="Cambia Pokémon prima della fine del round per azzerare!"
            className={`rounded-md border px-1.5 py-0.5 text-[11px] font-bold ${
              perishSongRounds <= 1
                ? 'animate-pulse border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-accent-crimson)]/18 text-[var(--pr-accent-crimson)]'
                : 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 text-[var(--pr-accent-gold)]'
            }`}
          >
            🎵 Ultimocanto: {perishSongRounds}
          </span>
        )}
        {pokemon.chargingMove && (
          <span className="rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold)]">
            ⚡ Carica: {pokemon.chargingMove.moveNameIt}
          </span>
        )}
        {pokemon.outOfRange && (
          <span className="rounded-md border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/15 px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-sky)]">
            🕳️ Fuori Tiro: {pokemon.outOfRange.moveNameIt}
          </span>
        )}
        {!hideNumbers && painActive && (
          <span className="rounded-md border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/15 px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-crimson)]">
            Dolore −{Math.max(0, derived.pain.penalty - ignoredPain)}
          </span>
        )}
        {pokemon.itemKnockedOff && (
          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/14 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson)]">
            <span>🚫 Strumento rimosso</span>
            {pokemon.heldItem && (
              <span className="line-through opacity-75">
                {data.itemsMap[pokemon.heldItem]?.nameIt ?? pokemon.heldItem}
              </span>
            )}
          </span>
        )}
        {isAirBalloonActive(pokemon, data.itemsMap) && (
          <span className="rounded-md border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/14 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky)]">
            🎈 Palloncino
          </span>
        )}
        {pokemon.isSeeded && (
          <span className="rounded-md border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/14 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald)]">
            🌱 Parassiseme
          </span>
        )}
        {pokemon.isCursed && (
          <span className="rounded-md border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/14 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet)]">
            👻 Maledizione
          </span>
        )}
        {hasAbility(pokemon, 'fantasmanto', 'disguise') && (
          <span
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
              pokemon.disguiseBroken
                ? 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]'
                : 'border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/14 text-[var(--pr-accent-violet)]'
            }`}
          >
            🎭 Fantasmanto: {pokemon.disguiseBroken ? 'Rotto' : 'Intatto'}
          </span>
        )}
        {hasAbility(pokemon, 'gelofaccia', 'ice-face') && (
          <span
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
              pokemon.iceFaceBroken
                ? 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]'
                : 'border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/14 text-[var(--pr-accent-sky)]'
            }`}
          >
            🧊 Gelofaccia: {pokemon.iceFaceBroken ? 'Rotta' : 'Intatta'}
          </span>
        )}
        {hasAbility(pokemon, 'accendilotta', 'stance-change') && (
          <span
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
              pokemon.bladeFormeActive
                ? 'border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/14 text-[var(--pr-accent-crimson)]'
                : 'border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/14 text-[var(--pr-accent-sky)]'
            }`}
          >
            {pokemon.bladeFormeActive ? '⚔️ Spada' : '🛡️ Scudo'}
          </span>
        )}
        {pokemon.volatileAbilityId && (
          <span className="rounded-md border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-accent-teal)]/14 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-teal)]">
            🧬 Traccia:{' '}
            {data.abilitiesMap?.[pokemon.volatileAbilityId]?.nameIt ??
              data.abilities.find(
                (a) =>
                  a.id === pokemon.volatileAbilityId ||
                  a.name.toLowerCase() ===
                    pokemon.volatileAbilityId?.toLowerCase(),
              )?.nameIt ??
              pokemon.volatileAbilityId}
          </span>
        )}
      </div>
    </div>
  );
}

const ARENA_REACTION_LABELS: Record<ArenaReactionKind, string> = {
  dodge: 'Schivata',
  clash: 'Contrasto',
  reaction: 'Reazione',
  arena_action: 'Azione in Arena',
};

const SWITCH_POKEMON_LABELS: Record<MasterSwitchKind, string> = {
  switch: 'Cambia Pokémon',
  deploy: 'Schiera Pokémon',
};

function getMoveMultiTargetBadge(
  mv: MoveData,
): { label: string; className: string } | null {
  const idSlug = mv.id.toLowerCase();
  const nameSlug = (mv.nameIt ?? mv.name ?? '').toLowerCase();
  if (
    idSlug === 'follow-me' ||
    idSlug === 'rage-powder' ||
    nameSlug.includes('sonoqui') ||
    nameSlug.includes('polverabbia')
  ) {
    return {
      label: '📣 Attira attacchi',
      className:
        'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 text-[var(--pr-accent-gold)]',
    };
  }
  if (
    idSlug === 'bodyguard' ||
    idSlug === 'wide-guard' ||
    idSlug === 'quick-guard' ||
    nameSlug.includes('fai da scudo')
  ) {
    return {
      label: '🛡️ Scudo Alleato',
      className:
        'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/15 text-[var(--pr-accent-sky)]',
    };
  }
  if (mv.target === 'allFoes') {
    return {
      label: '🎯 Tutti i nemici',
      className:
        'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/15 text-[var(--pr-accent-crimson)]',
    };
  }
  if (mv.target === 'area') {
    return {
      label: '💥 Ad Area',
      className:
        'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/15 text-[var(--pr-accent-gold)]',
    };
  }
  if (mv.target === 'ally' || mv.target === 'allies') {
    return {
      label: '🤝 Alleato',
      className:
        'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/15 text-[var(--pr-accent-emerald)]',
    };
  }
  return null;
}

function getRedirectionBadgesForSlot(
  refId: string,
  pokemon: PokemonInstance,
  redirections: TargetRedirectionEffect[],
): Array<{ label: string; className: string }> {
  const badges: Array<{ label: string; className: string }> = [];
  const seenKinds = new Set<TargetRedirectionEffect['kind']>();
  for (const r of redirections) {
    if (r.refId !== refId || seenKinds.has(r.kind)) continue;
    seenKinds.add(r.kind);
    if (r.kind === 'follow_me') {
      badges.push({
        label: '📣 Sonoqui',
        className:
          'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/15 text-[var(--pr-accent-gold)]',
      });
    } else if (r.kind === 'rage_powder') {
      badges.push({
        label: '🍄 Polverabbia',
        className:
          'border-[var(--pr-accent-emerald)]/55 bg-[var(--pr-accent-emerald)]/15 text-[var(--pr-accent-emerald)]',
      });
    } else if (r.kind === 'bodyguard') {
      badges.push({
        label: '🛡️ Fai da Scudo',
        className:
          'border-[var(--pr-accent-sky)]/55 bg-[var(--pr-accent-sky)]/15 text-[var(--pr-accent-sky)]',
      });
    }
  }
  if (hasAbility(pokemon, 'parafulmine') || hasAbility(pokemon, 'lightning-rod')) {
    badges.push({
      label: '⚡ Parafulmine',
      className:
        'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/15 text-[var(--pr-accent-gold)]',
    });
  }
  if (hasAbility(pokemon, 'acquascolo') || hasAbility(pokemon, 'storm-drain')) {
    badges.push({
      label: '💧 Acquascolo',
      className:
        'border-[var(--pr-accent-teal)]/55 bg-[var(--pr-accent-teal)]/15 text-[var(--pr-accent-teal)]',
    });
  }
  if (hasTelepathyAbility(pokemon)) {
    badges.push({
      label: '🧠 Telepatia',
      className:
        'border-[var(--pr-accent-violet)]/55 bg-[var(--pr-accent-violet)]/15 text-[var(--pr-accent-violet)]',
    });
  }
  return badges;
}

function getReactionChipMeta(prompt: PendingReactionPrompt): {
  text: string;
  className: string;
} {
  if (prompt.status === 'pending') {
    return {
      text: `⏳ ${prompt.defenderName}`,
      className:
        'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/14 text-[var(--pr-accent-gold)]',
    };
  }
  const choice = prompt.reactionChoice ?? prompt.resolvedChoice;
  if (choice === 'dodge') {
    return {
      text: `💨 ${prompt.defenderName}: Schiva`,
      className:
        'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/14 text-[var(--pr-accent-sky)]',
    };
  }
  if (choice === 'shield' || choice === 'reaction_move') {
    return {
      text: `🛡️ ${prompt.defenderName}: Scudo`,
      className:
        'border-[var(--pr-accent-teal)]/50 bg-[var(--pr-accent-teal)]/14 text-[var(--pr-accent-teal)]',
    };
  }
  if (choice === 'clash') {
    return {
      text: `⚔️ ${prompt.defenderName}: Contrasta`,
      className:
        'border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/14 text-[var(--pr-accent-violet)]',
    };
  }
  if (choice === 'auto_immune') {
    return {
      text: `✨ ${prompt.defenderName}: Immune`,
      className:
        'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/14 text-[var(--pr-accent-emerald)]',
    };
  }
  return {
    text: `💥 ${prompt.defenderName}: Incassa`,
    className:
      'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]',
  };
}

export function PlayerArenaView(p: PlayerArenaViewProps) {
  const [panel, setPanel] = useState<Panel>(null);
  const [teamSide, setTeamSide] = useState<Side>('attacker');
  const [bagTargetRefId, setBagTargetRefId] = useState<string>('');
  const [bagFeedbackState, setBagFeedbackState] = useState<{
    scopeKey: string;
    message: string;
  } | null>(null);
  const [multiHitSelection, setMultiHitSelection] = useState<{
    key: string;
    count: number;
  } | null>(null);
  const [lastHandledReqKey, setLastHandledReqKey] = useState<string | null>(
    null,
  );
  const [hitExceptionsOpenScope, setHitExceptionsOpenScope] = useState<
    string | null
  >(null);
  const [playerMultiKoSelectionState, setPlayerMultiKoSelectionState] =
    useState<{ scopeKey: string; selections: Record<string, string> }>({
      scopeKey: '',
      selections: {},
    });
  const [lastAutoTeamKey, setLastAutoTeamKey] = useState<string | null>(null);
  const [isAddingCaught, setIsAddingCaught] = useState(false);
  const addingCaughtRef = useRef(false);
  const [rolledMoveMeta, setRolledMoveMeta] = useState<{
    resultKey: string | null;
    moveLabel: string;
  }>({ resultKey: null, moveLabel: '' });
  const historyRef = useRef<HTMLDialogElement>(null);

  const handleAddCaughtClick = async () => {
    if (addingCaughtRef.current || isAddingCaught || Boolean(p.addedCaughtMsg)) {
      return;
    }
    addingCaughtRef.current = true;
    setIsAddingCaught(true);
    try {
      await Promise.resolve(p.onAddCaught());
    } finally {
      addingCaughtRef.current = false;
      setIsAddingCaught(false);
    }
  };

  const allSpecies = useMemo(
    () => Object.values(p.data.speciesMap),
    [p.data.speciesMap],
  );

  const isLiveNonMaster = Boolean(p.isLive && !p.isRoomMaster);
  const ownTeamRefIdSet = useMemo(
    () => new Set(p.ownTeam.map((it) => it.refId)),
    [p.ownTeam],
  );
  const isRefOwnedByLocalPlayer = useCallback(
    (refId: string | null | undefined): boolean =>
      Boolean(refId && ownTeamRefIdSet.has(refId)),
    [ownTeamRefIdSet],
  );
  const controlsAttacker = Boolean(
    !p.isLive || p.isRoomMaster || isRefOwnedByLocalPlayer(p.attackerRefId),
  );
  const isEnemyDetailsHiddenForRef = useCallback(
    (refId: string | null | undefined, pk?: PokemonInstance | null): boolean =>
      Boolean(
        p.hideEnemyDetails &&
          !p.isRoomMaster &&
          (pk || refId) &&
          !isRefOwnedByLocalPlayer(refId),
      ),
    [p.hideEnemyDetails, p.isRoomMaster, isRefOwnedByLocalPlayer],
  );
  const hideCombatBreakdownDetails = Boolean(
    !p.isRoomMaster &&
      (Boolean(p.hideEnemyDetails) ||
        Boolean(p.masterBattleOptions.hideMoveEffectiveness)),
  );

  const currentReqKey = p.pendingMasterRequest
    ? `${p.pendingMasterRequest.id}:${p.masterRequestFocusToken}`
    : null;
  if (p.pendingMasterRequest && currentReqKey !== lastHandledReqKey) {
    setLastHandledReqKey(currentReqKey);
    if (p.pendingMasterRequest.kind === 'switch_pokemon') {
      setTeamSide('attacker');
      setPanel('team');
    } else if (p.pendingMasterRequest.kind === 'arena_reaction') {
      setPanel(
        p.pendingMasterRequest.reaction === 'arena_action' ? 'fight' : 'actions',
      );
    }
  } else if (!currentReqKey && lastHandledReqKey !== null) {
    setLastHandledReqKey(null);
  }

  const isAttackerKo = Boolean(p.attacker && p.attacker.currentHp <= 0);
  const hasPivot = Boolean(p.pendingPivotSwitch);
  const ownsPivotSource = Boolean(
    hasPivot &&
      p.pendingPivotSwitch &&
      controlsAttacker &&
      isRefOwnedByLocalPlayer(p.pendingPivotSwitch.fromRefId),
  );
  const ownsKoAttacker = Boolean(
    isAttackerKo &&
      controlsAttacker &&
      isRefOwnedByLocalPlayer(p.attackerRefId),
  );

  const selectedMoveMaxHits = Math.max(
    1,
    p.selectedMove ? detectMoveMultiHit(p.selectedMove) : 1,
  );
  const multiHitKey = `${p.attackerRefId ?? ''}:${p.activeMoveId}`;
  const rawMultiHitCount =
    multiHitSelection?.key === multiHitKey
      ? multiHitSelection.count
      : selectedMoveMaxHits > 1
        ? selectedMoveMaxHits
        : 1;
  const multiHitCount = Math.max(
    1,
    Math.min(selectedMoveMaxHits, rawMultiHitCount),
  );
  const hitExceptionsScopeKey = `${p.arena.round}:${p.attackerRefId ?? ''}:${p.activeMoveId}:${
    p.accuracyResult
      ? `${p.accuracyResult.diceRoll.dice.join(',')}:${p.accuracyResult.netSuccesses}`
      : 'none'
  }`;
  const showHitExceptions = hitExceptionsOpenScope === hitExceptionsScopeKey;

  // Keep bag target pointing at a valid Pokémon in the player's own team
  const effectiveBagTargetRefId = useMemo(() => {
    if (
      bagTargetRefId &&
      p.ownTeam.some((it) => it.refId === bagTargetRefId)
    ) {
      return bagTargetRefId;
    }
    if (
      p.attackerRefId &&
      p.ownTeam.some((it) => it.refId === p.attackerRefId)
    ) {
      return p.attackerRefId;
    }
    return p.ownTeam[0]?.refId ?? '';
  }, [bagTargetRefId, p.ownTeam, p.attackerRefId]);
  const bagFeedbackScopeKey = `${p.arena.round}:${effectiveBagTargetRefId}`;
  const bagFeedback =
    effectiveBagTargetRefId &&
    bagFeedbackState?.scopeKey === bagFeedbackScopeKey
      ? bagFeedbackState.message
      : null;

  const togglePanel = (next: Exclude<Panel, null>) =>
    setPanel((cur) => (cur === next ? null : next));

  const hit = p.accuracyResult?.hit ?? false;
  const canApplyDamage =
    Boolean(p.damageResult) && hit && !p.damageApplied;
  const canApplyEffects =
    hit &&
    !p.effectsApplied &&
    (p.selectedMove?.category === 'Support' || p.damageApplied);
  const isSelectedMoveNeverMiss = Boolean(
    p.selectedMove?.neverMiss || p.arena.pendingReaction?.isNeverMiss,
  );
  const rawCanReact = Boolean(
    p.accuracyResult &&
      hit &&
      !p.damageApplied &&
      !p.reactionResult &&
      p.arena.pendingReaction?.status !== 'resolved',
  );

  const attackerTransform = p.battlefield.attackerTransform;
  const isAttackerDynamax =
    attackerTransform?.kind === 'dynamax' ||
    attackerTransform?.kind === 'gigamax';
  const isAttackerGigamax = attackerTransform?.kind === 'gigamax';

  const moves = useMemo(
    () => Array.from(new Set(p.attacker?.knownMoveIds ?? [])),
    [p.attacker?.knownMoveIds],
  );
  const knownMovesData = useMemo(
    () =>
      moves
        .map((id) => p.data.movesMap[id])
        .filter((m): m is MoveData => Boolean(m)),
    [moves, p.data.movesMap],
  );

  const availTransforms = useMemo(() => {
    if (p.isLive && !controlsAttacker) return null;
    if (!p.attacker || !p.attackerSpecies) return null;
    return getAvailableTransformations(
      p.trainer,
      p.attacker,
      p.attackerSpecies,
      knownMovesData,
      {
        currentTransform: attackerTransform,
        battlefield: p.battlefield,
        allowFreeTransformations: p.masterBattleOptions.allowFreeTransformations,
        dynamaxSpotActive: p.masterBattleOptions.dynamaxSpotActive,
        allSpecies,
        itemsMap: p.data.itemsMap,
      },
    );
  }, [
    p.isLive,
    controlsAttacker,
    p.trainer,
    p.attacker,
    p.attackerSpecies,
    knownMovesData,
    attackerTransform,
    p.battlefield,
    p.masterBattleOptions.allowFreeTransformations,
    p.masterBattleOptions.dynamaxSpotActive,
    allSpecies,
    p.data.itemsMap,
  ]);

  const usableBagItems = useMemo(
    () =>
      p.data.items.filter(
        (it) =>
          it.inBattleUsable &&
          it.category !== 'pokeball' &&
          getInventoryCount(p.trainer, it.id) > 0,
      ),
    [p.data.items, p.trainer],
  );

  const selectedMoveWarnings = useMemo(() => {
    if (!p.attacker || !p.selectedMove) return [];
    return getHeldItemWarnings(p.attacker, p.selectedMove, p.data.itemsMap);
  }, [p.attacker, p.selectedMove, p.data.itemsMap]);

  const reactionMoveEntries = useMemo(() => {
    const entries: Array<{
      side: Side;
      ownerName: string;
      move: MoveData;
      priorityTag?: 'Burla' | 'Aliraffica';
      targetImmune?: boolean;
      immuneReason?: string;
    }> = [];
    const seen = new Set<string>();
    const addSide = (
      side: Side,
      refId: string | null,
      pk: PokemonInstance | null,
    ) => {
      if (!pk) return;
      if (isLiveNonMaster && !isRefOwnedByLocalPlayer(refId)) return;
      const ownSpecies =
        side === 'defender' ? p.defenderSpecies : p.attackerSpecies;
      const ownDerivedMaxHp =
        side === 'defender'
          ? p.defenderDerived?.maxHp
          : p.attackerDerived?.maxHp;
      const ownTransform =
        side === 'defender'
          ? p.battlefield.defenderTransform
          : p.battlefield.attackerTransform;
      const maxHp = resolveEffectiveMaxHpForPokemon(
        pk,
        ownSpecies,
        ownDerivedMaxHp,
        ownTransform,
      );
      const targetPk = side === 'defender' ? p.attacker : p.defender;
      const targetTransform =
        side === 'defender'
          ? p.battlefield.attackerTransform
          : p.battlefield.defenderTransform;
      const targetSpecies =
        side === 'defender' ? p.attackerSpecies : p.defenderSpecies;
      const targetTypes = resolveEffectivePokemonTypes(
        targetPk,
        targetSpecies,
        allSpecies,
        p.data.speciesMap,
        targetTransform,
      );
      for (const id of Array.from(new Set(pk.knownMoveIds ?? []))) {
        const mv = p.data.movesMap[id];
        if (!mv) continue;
        const pr = canUseMoveAsPriorityReaction(
          { ...pk, maxHp },
          mv,
          targetTypes,
        );
        const isNativeReaction = Boolean(mv.reaction || mv.lateReaction);
        const isAbilityReaction =
          pr.canReact || (pr.abilityId === 'burla' && pr.targetImmune);
        if (!isNativeReaction && !isAbilityReaction) continue;
        const key = `${side}:${mv.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        entries.push({
          side,
          ownerName: pk.nickname,
          move: mv,
          priorityTag:
            pr.abilityId === 'burla'
              ? 'Burla'
              : pr.abilityId === 'aliraffica'
                ? 'Aliraffica'
                : undefined,
          targetImmune: pr.targetImmune,
          immuneReason: pr.targetImmune ? pr.reasonIt : undefined,
        });
      }
    };
    if (rawCanReact) {
      addSide('defender', p.defenderRefId, p.defender);
    }
    if (p.attacker && p.attackerRefId !== p.defenderRefId) {
      addSide('attacker', p.attackerRefId, p.attacker);
    }
    if (!rawCanReact && p.defender && p.defenderRefId !== p.attackerRefId) {
      addSide('defender', p.defenderRefId, p.defender);
    }
    return entries;
  }, [
    isLiveNonMaster,
    isRefOwnedByLocalPlayer,
    p.attacker,
    p.defender,
    p.attackerRefId,
    p.defenderRefId,
    p.attackerDerived?.maxHp,
    p.defenderDerived?.maxHp,
    p.attackerSpecies,
    p.defenderSpecies,
    p.battlefield.attackerTransform,
    p.battlefield.defenderTransform,
    p.data.movesMap,
    p.data.speciesMap,
    allSpecies,
    rawCanReact,
  ]);

  const selectedMoveFormulaPills = useMemo(() => {
    if (!p.selectedMove || !p.attacker || !p.defender) return [];
    const isDefenderHidden = isEnemyDetailsHiddenForRef(
      p.defenderRefId,
      p.defender,
    );
    const pills: Array<{ kind: 'formula' | 'dynamic'; text: string }> = [];
    const special = resolveSpecialDamageFormula({
      move: p.selectedMove,
      attacker: p.attacker,
      defender: p.defender,
    });
    if (special) {
      const hidesTargetHp =
        isDefenderHidden &&
        (special.kind === 'fractional' ||
          special.kind === 'endeavor' ||
          special.kind === 'ohko');
      pills.push({
        kind: 'formula',
        text: hidesTargetHp
          ? `${p.selectedMove.nameIt}: formula speciale sui PS del bersaglio`
          : special.labelIt,
      });
    }
    if (p.attackerDerived && p.defenderDerived) {
      const dynamic = resolveDynamicMoveBonus({
        move: p.selectedMove,
        attacker: p.attacker,
        defender: p.defender,
        attackerSpecies: p.attackerSpecies,
        defenderSpecies: p.defenderSpecies,
        attackerDexterity: p.attackerDerived.effectiveDexterity,
        defenderDexterity: p.defenderDerived.effectiveDexterity,
        attackerModifiers: p.arena.attackerModifiers,
        defenderModifiers: p.arena.defenderModifiers,
        weather: p.activeWeather,
        itemsMap: p.data.itemsMap,
      });
      const hidesDynamicInfo =
        isDefenderHidden &&
        (ENEMY_HIDDEN_DYNAMIC_MOVE_IDS.has(p.selectedMove.id.toLowerCase()) ||
          dynamic.knockOffDefenderItem);
      if (
        !hidesDynamicInfo &&
        (dynamic.bonusDice !== 0 ||
          dynamic.notes.length > 0 ||
          dynamic.knockOffDefenderItem)
      ) {
        const desc =
          dynamic.notes.length > 0
            ? dynamic.notes.join(' • ')
            : `${dynamic.bonusDice > 0 ? `+${dynamic.bonusDice}` : dynamic.bonusDice} d6`;
        pills.push({ kind: 'dynamic', text: desc });
      }
    }
    return pills;
  }, [
    p.selectedMove,
    p.attacker,
    p.defender,
    p.defenderRefId,
    isEnemyDetailsHiddenForRef,
    p.attackerSpecies,
    p.defenderSpecies,
    p.attackerDerived,
    p.defenderDerived,
    p.arena.attackerModifiers,
    p.arena.defenderModifiers,
    p.activeWeather,
    p.data.itemsMap,
  ]);

  const accuracyResultKey = p.accuracyResult
    ? `${p.accuracyResult.summaryText}|${p.accuracyResult.netSuccesses}|${p.accuracyResult.diceRoll.dice.join(',')}`
    : null;
  const pendingReactionMoveLabel =
    p.arena.pendingReaction?.moveName ??
    p.arena.pendingReactions?.[0]?.moveName ??
    null;
  const currentSelectedMoveLabel = p.selectedMove
    ? isAttackerDynamax
      ? mapMoveToDynamaxMove(p.selectedMove, isAttackerGigamax).dynamaxNameIt
      : p.selectedMove.nameIt
    : '';
  if (accuracyResultKey && rolledMoveMeta.resultKey !== accuracyResultKey) {
    setRolledMoveMeta({
      resultKey: accuracyResultKey,
      moveLabel: pendingReactionMoveLabel ?? currentSelectedMoveLabel,
    });
  } else if (!accuracyResultKey && rolledMoveMeta.resultKey !== null) {
    setRolledMoveMeta({ resultKey: null, moveLabel: '' });
  }

  const message = (() => {
    if (p.captureResult) return p.captureResult.summaryText;
    if (p.accuracyResult && p.attacker) {
      const moveLabel =
        pendingReactionMoveLabel ??
        (rolledMoveMeta.resultKey === accuracyResultKey
          ? rolledMoveMeta.moveLabel
          : currentSelectedMoveLabel);
      const base = moveLabel
        ? `${p.attacker.nickname} usa ${moveLabel}!`
        : `${p.attacker.nickname} attacca!`;
      if (!hit) return `${base} Mancato!`;
      const crit = p.accuracyResult.isCriticalHit ? ' Colpo critico!' : '';
      const succ = `${p.accuracyResult.netSuccesses} ${p.accuracyResult.netSuccesses === 1 ? 'successo' : 'successi'}`;
      const dmg = p.damageResult
        ? ` — ${p.damageResult.finalDamage} danni${p.damageApplied ? ' inflitti' : ''}`
        : '';
      const react = p.reactionResult
        ? ` ${p.reactionResult.summaryText}`
        : '';
      return `${base} ${succ}${dmg}!${crit}${react}`;
    }
    const last: CombatLogEntry | undefined = p.arena.combatLog[0];
    if (last) return last.text;
    return 'Scegli una mossa con LOTTA per iniziare lo scontro!';
  })();

  const pain =
    p.attackerDerived && p.attacker
      ? Math.max(0, p.attackerDerived.pain.penalty - p.attackerIgnoredPain)
      : 0;

  const actionBtn =
    'font-display inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-2 text-sm font-extrabold tracking-wide transition-all';
  const menuBtn = (id: Exclude<Panel, null>, activeClasses: string) =>
    `${actionBtn} ${
      panel === id
        ? `${activeClasses} shadow-sm`
        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
    }`;

  const masterReq = p.pendingMasterRequest ?? null;
  const masterReqLabel = masterReq
    ? masterReq.kind === 'arena_reaction'
      ? ARENA_REACTION_LABELS[masterReq.reaction]
      : SWITCH_POKEMON_LABELS[masterReq.action]
    : '';

  const turnTracker = p.arena.turnTracker;
  const trickRoomActive = Boolean(p.trickRoomActive);

  const combatantByRefId = useMemo(() => {
    const map = new Map<string, PokemonInstance>();
    for (const g of p.groups) {
      for (const it of g.items) {
        map.set(it.refId, it.pokemon);
      }
    }
    if (p.attackerRefId && p.attacker) map.set(p.attackerRefId, p.attacker);
    if (p.defenderRefId && p.defender) map.set(p.defenderRefId, p.defender);
    return map;
  }, [p.groups, p.attackerRefId, p.attacker, p.defenderRefId, p.defender]);

  const attackerOwnerBadge = useMemo(
    () => resolvePlayerViewOwnerBadge(p.attackerRefId, p.groups),
    [p.attackerRefId, p.groups],
  );
  const defenderOwnerBadge = useMemo(
    () => resolvePlayerViewOwnerBadge(p.defenderRefId, p.groups),
    [p.defenderRefId, p.groups],
  );
  const attackerShortName = p.attacker
    ? formatDisplayName(p.attacker.nickname)
    : null;
  const defenderShortName = p.defender
    ? formatDisplayName(p.defender.nickname)
    : null;
  const attackerSlotLabel = attackerShortName
    ? `In azione: ${attackerShortName} (${attackerOwnerBadge.label})`
    : 'In azione: nessuno';
  const defenderSlotLabel = defenderShortName
    ? `Bersaglio: ${defenderShortName} (${defenderOwnerBadge.label})`
    : 'Bersaglio: nessuno';

  const hpByRefId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const [refId, pk] of combatantByRefId.entries()) {
      map[refId] = pk.currentHp;
    }
    return map;
  }, [combatantByRefId]);

  const sortedTurnEntries = useMemo(
    () =>
      turnTracker?.active
        ? sortTurnEntries(turnTracker.entries, { trickRoomActive })
        : [],
    [turnTracker, trickRoomActive],
  );

  const activeTurnEntry = useMemo(
    () =>
      turnTracker?.active && turnTracker.activeTurnRefId
        ? (turnTracker.entries.find(
            (e) => e.refId === turnTracker.activeTurnRefId,
          ) ?? null)
        : null,
    [turnTracker],
  );

  const isLocalPlayersTurn = Boolean(
    turnTracker?.active &&
      activeTurnEntry &&
      (!p.isLive ||
        (Boolean(p.roomPlayerId) &&
          activeTurnEntry.ownerId === p.roomPlayerId)),
  );

  const canAdvanceTurn = Boolean(
    turnTracker?.active &&
      !turnTracker.freeplayPaused &&
      canUserAdvanceTurn({
        isLive: p.isLive,
        uiRole: 'player',
        isRoomMaster: Boolean(p.isRoomMaster),
        currentPlayerId: p.roomPlayerId ?? null,
        activeEntry: activeTurnEntry,
      }),
  );

  const nextTurnPreview = useMemo(() => {
    if (!turnTracker?.active) return null;
    return advanceTurn(turnTracker, hpByRefId, { trickRoomActive });
  }, [turnTracker, hpByRefId, trickRoomActive]);

  const nextTurnCombatantName = useMemo(() => {
    if (!nextTurnPreview?.nextActiveRefId) return null;
    return (
      sortedTurnEntries.find((e) => e.refId === nextTurnPreview.nextActiveRefId)
        ?.displayName ?? null
    );
  }, [nextTurnPreview, sortedTurnEntries]);

  const activeTurnPokemon = activeTurnEntry
    ? (combatantByRefId.get(activeTurnEntry.refId) ?? null)
    : null;
  const activeTurnIsFlinched = Boolean(activeTurnPokemon?.flinched);
  const activeTurnIsRecharging = Boolean(
    activeTurnEntry &&
      ((activeTurnEntry.refId === p.attackerRefId &&
        p.battlefield.attackerMustRecharge) ||
        (activeTurnEntry.refId === p.defenderRefId &&
          p.battlefield.defenderMustRecharge)),
  );
  const activeTurnBlockingLabel = [
    activeTurnIsFlinched ? 'Tentennato' : null,
    activeTurnIsRecharging ? 'In Ricarica' : null,
  ]
    .filter(Boolean)
    .join(' / ');

  const slotByRefId = useMemo(() => {
    const map = new Map<string, PlayerBattleSlotInfo>();
    for (const s of p.combatantSlots ?? []) map.set(s.refId, s);
    return map;
  }, [p.combatantSlots]);

  const pendingReaction =
    p.arena.pendingReaction?.status === 'pending'
      ? p.arena.pendingReaction
      : null;
  const pendingDefenderPokemon = pendingReaction
    ? (combatantByRefId.get(pendingReaction.defenderRefId) ?? null)
    : null;
  const pendingDefenderReactionMoves = useMemo(() => {
    if (!pendingReaction || !pendingDefenderPokemon) return [];
    const defRefId = pendingReaction.defenderRefId;
    const defSpecies = p.data.speciesMap[pendingDefenderPokemon.speciesId];
    const defKnownMaxHp =
      slotByRefId.get(defRefId)?.maxHp ??
      (defRefId === p.defenderRefId
        ? p.defenderDerived?.maxHp
        : defRefId === p.attackerRefId
          ? p.attackerDerived?.maxHp
          : undefined);
    const defTransform =
      defRefId === p.defenderRefId
        ? p.battlefield.defenderTransform
        : defRefId === p.attackerRefId
          ? p.battlefield.attackerTransform
          : undefined;
    const maxHp = resolveEffectiveMaxHpForPokemon(
      pendingDefenderPokemon,
      defSpecies,
      defKnownMaxHp,
      defTransform,
    );
    const atkRefId = pendingReaction.attackerRefId;
    const pendingAttackerPokemon = combatantByRefId.get(atkRefId) ?? null;
    const pendingAttackerSpecies = pendingAttackerPokemon
      ? p.data.speciesMap[pendingAttackerPokemon.speciesId]
      : undefined;
    const atkTransform =
      atkRefId === p.attackerRefId
        ? p.battlefield.attackerTransform
        : atkRefId === p.defenderRefId
          ? p.battlefield.defenderTransform
          : undefined;
    const targetTypes = resolveEffectivePokemonTypes(
      pendingAttackerPokemon,
      pendingAttackerSpecies,
      allSpecies,
      p.data.speciesMap,
      atkTransform,
    );
    const results: Array<{
      move: MoveData;
      priorityTag?: 'Burla' | 'Aliraffica';
      targetImmune?: boolean;
      immuneReason?: string;
    }> = [];
    for (const id of Array.from(
      new Set(pendingDefenderPokemon.knownMoveIds ?? []),
    )) {
      const m = p.data.movesMap[id];
      if (!m) continue;
      const pr = canUseMoveAsPriorityReaction(
        { ...pendingDefenderPokemon, maxHp },
        m,
        targetTypes,
      );
      const isNative = Boolean(m.reaction || m.lateReaction);
      const isAbility =
        pr.canReact || (pr.abilityId === 'burla' && pr.targetImmune);
      if (!isNative && !isAbility) continue;
      results.push({
        move: m,
        priorityTag:
          pr.abilityId === 'burla'
            ? 'Burla'
            : pr.abilityId === 'aliraffica'
              ? 'Aliraffica'
              : undefined,
        targetImmune: pr.targetImmune,
        immuneReason: pr.targetImmune ? pr.reasonIt : undefined,
      });
    }
    return results;
  }, [
    pendingDefenderPokemon,
    pendingReaction,
    combatantByRefId,
    slotByRefId,
    p.attackerRefId,
    p.defenderRefId,
    p.attackerDerived?.maxHp,
    p.defenderDerived?.maxHp,
    p.battlefield.attackerTransform,
    p.battlefield.defenderTransform,
    p.data.movesMap,
    p.data.speciesMap,
    allSpecies,
  ]);

  // Blocco 2.4-D: Derivazioni Lotte Multiple 2v2 & Orde
  const isMultiBattle = Boolean(
    p.battleSides &&
      (p.battleSides.format !== '1v1' ||
        p.battleSides.allySideIds.length > 1 ||
        p.battleSides.foeSideIds.length > 1),
  );
  const foeSlots = useMemo(
    () => (p.combatantSlots ?? []).filter((s) => s.side === 'foe'),
    [p.combatantSlots],
  );
  const allySlots = useMemo(
    () => (p.combatantSlots ?? []).filter((s) => s.side === 'ally'),
    [p.combatantSlots],
  );
  const activeTargetIds = useMemo(
    () =>
      p.selectedTargetIds ??
      p.moveTargetResolution?.targetRefIds ??
      (p.defenderRefId ? [p.defenderRefId] : []),
    [p.selectedTargetIds, p.moveTargetResolution?.targetRefIds, p.defenderRefId],
  );
  const activeTargetIdSet = useMemo(
    () => new Set(activeTargetIds),
    [activeTargetIds],
  );
  const manualTargetIdSet = useMemo(
    () => new Set(p.manualTargetIds ?? []),
    [p.manualTargetIds],
  );
  const activeRedirections = p.activeRedirections ?? [];

  const isPromptDefenderNpcOrWild = useCallback(
    (prompt: PendingReactionPrompt): boolean => {
      if (prompt.defenderRefId.startsWith('wild:')) return true;
      const normOwner = prompt.defenderOwnerId?.trim();
      if (normOwner === 'wild' || normOwner === 'npc') return true;
      const pk = combatantByRefId.get(prompt.defenderRefId);
      if (pk?.isWild) return true;
      const group = p.groups.find((g) =>
        g.items.some((it) => it.refId === prompt.defenderRefId),
      );
      if (group) {
        return (
          group.key.startsWith('npc:') ||
          group.key === 'wild' ||
          group.label.trim().toLowerCase() === 'selvatico'
        );
      }
      return !normOwner;
    },
    [combatantByRefId, p.groups],
  );

  const resolveOwnerLabelForBanner = useCallback(
    (ownerId?: string, refId?: string): string | null => {
      if (refId) {
        const group = p.groups.find((g) =>
          g.items.some((it) => it.refId === refId),
        );
        if (group) {
          return resolvePlayerViewOwnerBadge(refId, p.groups).label;
        }
        if (refId.startsWith('wild:')) return 'Selvatico';
      }
      const normOwner = ownerId?.trim();
      if (!normOwner) return null;
      if (normOwner === 'wild') return 'Selvatico';
      if (normOwner === 'npc') return 'Master';
      if (p.roomPlayerId && normOwner === p.roomPlayerId) {
        return p.trainer.name?.trim() || 'Tu';
      }
      const matchingSlot = (p.combatantSlots ?? []).find(
        (s) => s.ownerId === normOwner,
      );
      if (matchingSlot) {
        const group = p.groups.find((g) =>
          g.items.some((it) => it.refId === matchingSlot.refId),
        );
        if (group) {
          return resolvePlayerViewOwnerBadge(matchingSlot.refId, p.groups)
            .label;
        }
      }
      return null;
    },
    [p.groups, p.roomPlayerId, p.trainer.name, p.combatantSlots],
  );

  const allBatchReactions = useMemo<PendingReactionPrompt[]>(() => {
    if (p.pendingReactions && p.pendingReactions.length > 0) {
      return p.pendingReactions;
    }
    if (p.arena.pendingReactions && p.arena.pendingReactions.length > 0) {
      return p.arena.pendingReactions;
    }
    return pendingReaction ? [pendingReaction] : [];
  }, [p.pendingReactions, p.arena.pendingReactions, pendingReaction]);

  const evaluatedPendingReactions = useMemo(
    () =>
      allBatchReactions
        .filter((pr) => pr.status === 'pending')
        .map((prompt) => {
          const defenderOwnerName = resolveOwnerLabelForBanner(
            prompt.defenderOwnerId,
            prompt.defenderRefId,
          );
          const permission = canUserRespondToPendingReaction({
            prompt,
            isLive: p.isLive,
            isMaster: Boolean(p.isRoomMaster),
            localPlayerId: p.roomPlayerId,
            isDefenderNpcOrWild: isPromptDefenderNpcOrWild(prompt),
            defenderOwnerName,
          });
          return { prompt, permission };
        }),
    [
      allBatchReactions,
      p.isLive,
      p.isRoomMaster,
      p.roomPlayerId,
      isPromptDefenderNpcOrWild,
      resolveOwnerLabelForBanner,
    ],
  );

  const respondablePendingReactions = useMemo(
    () => evaluatedPendingReactions.filter((entry) => entry.permission.canRespond),
    [evaluatedPendingReactions],
  );

  const waitingPendingReactions = useMemo(
    () =>
      evaluatedPendingReactions.filter((entry) => !entry.permission.canRespond),
    [evaluatedPendingReactions],
  );

  const primaryWaitingReaction = waitingPendingReactions[0] ?? null;

  const controlsDefenderInLive = Boolean(
    !p.isLive ||
      p.isRoomMaster ||
      (p.defenderRefId &&
        p.ownTeam.some((it) => it.refId === p.defenderRefId)),
  );

  const canReact = Boolean(
    rawCanReact &&
      (evaluatedPendingReactions.length > 0
        ? respondablePendingReactions.length > 0
        : controlsDefenderInLive),
  );

  const hasParallelPendingReactionsToResolve = Boolean(
    p.onResolvePendingReactionById && evaluatedPendingReactions.length > 0,
  );
  const showGlobalReactionButtons =
    canReact && !hasParallelPendingReactionsToResolve;

  const hasParallelReactionSummary = useMemo(() => {
    if (allBatchReactions.length >= 2) return true;
    return false;
  }, [allBatchReactions]);

  const resolvedBatchReactionsCount = useMemo(
    () => allBatchReactions.filter((pr) => pr.status !== 'pending').length,
    [allBatchReactions],
  );

  const activeCombatantCount = useMemo(() => {
    if (p.combatantSlots && p.combatantSlots.length > 0) {
      return p.combatantSlots.length;
    }
    const refs = new Set<string>();
    if (p.attackerRefId) refs.add(p.attackerRefId);
    if (p.defenderRefId) refs.add(p.defenderRefId);
    if (turnTracker?.active) {
      for (const e of turnTracker.entries) refs.add(e.refId);
    }
    return refs.size;
  }, [p.combatantSlots, p.attackerRefId, p.defenderRefId, turnTracker]);

  const attackerOwnerIdForBanner = useMemo(() => {
    if (!p.attackerRefId) return null;
    const fromSlot = slotByRefId.get(p.attackerRefId)?.ownerId;
    if (fromSlot) return fromSlot;
    const fromTracker = turnTracker?.entries.find(
      (e) => e.refId === p.attackerRefId,
    )?.ownerId;
    if (fromTracker) return fromTracker;
    if (p.ownTeam.some((it) => it.refId === p.attackerRefId)) {
      return p.roomPlayerId ?? null;
    }
    if (p.attackerRefId.startsWith('wild:') || p.attacker?.isWild) {
      return 'wild';
    }
    return null;
  }, [
    p.attackerRefId,
    p.attacker?.isWild,
    p.ownTeam,
    p.roomPlayerId,
    slotByRefId,
    turnTracker,
  ]);

  const turnBanner = useMemo(
    () =>
      resolveArenaTurnBannerState({
        combatantCount: activeCombatantCount,
        turnTracker: turnTracker ?? {
          active: false,
          freeplayPaused: false,
          round: p.arena.round,
          activeTurnRefId: null,
          entries: [],
        },
        isLive: p.isLive,
        isMaster: Boolean(p.isRoomMaster),
        localPlayerId: p.roomPlayerId,
        pendingReaction: p.arena.pendingReaction,
        pendingReactions: allBatchReactions,
        resolveOwnerName: resolveOwnerLabelForBanner,
        isDefenderNpcOrWild: isPromptDefenderNpcOrWild,
        accuracyHit: hit && !(p.reactionResult?.succeeded ?? false),
        hitResolved: Boolean(p.hitResolved),
        attackerRefId: p.attackerRefId,
        attackerOwnerId: attackerOwnerIdForBanner,
        blockingStatusLabel: activeTurnBlockingLabel || null,
        shouldEndRound: Boolean(nextTurnPreview?.shouldEndRound),
        currentAttackerRefId: p.attackerRefId,
      }),
    [
      activeCombatantCount,
      turnTracker,
      p.arena.round,
      p.arena.pendingReaction,
      p.isLive,
      p.isRoomMaster,
      p.roomPlayerId,
      allBatchReactions,
      resolveOwnerLabelForBanner,
      isPromptDefenderNpcOrWild,
      hit,
      p.reactionResult?.succeeded,
      p.hitResolved,
      p.attackerRefId,
      attackerOwnerIdForBanner,
      activeTurnBlockingLabel,
      nextTurnPreview?.shouldEndRound,
    ],
  );

  const playerMultiKoSlots = useMemo<MultiKoReplacementSlot[]>(() => {
    if (!isMultiBattle) return [];
    const queue = p.multiKoQueue ?? [];
    if (p.isLive) {
      return queue.filter(
        (slot) =>
          slot.side === 'ally' &&
          p.ownTeam.some((it) => it.refId === slot.koRefId) &&
          slot.candidateRefIds.length > 0,
      );
    }
    return queue.filter(
      (slot) => slot.side === 'ally' && slot.candidateRefIds.length > 0,
    );
  }, [isMultiBattle, p.multiKoQueue, p.isLive, p.ownTeam]);

  const autoTeamKey =
    playerMultiKoSlots.length > 0
      ? null
      : ownsPivotSource
        ? `pivot:${p.pendingPivotSwitch!.fromRefId}:${p.pendingPivotSwitch!.moveNameIt}`
        : ownsKoAttacker && p.attackerRefId
          ? `ko:${p.attackerRefId}`
          : null;
  if (autoTeamKey && lastAutoTeamKey !== autoTeamKey) {
    setLastAutoTeamKey(autoTeamKey);
    setTeamSide('attacker');
    setPanel('team');
  } else if (!autoTeamKey && lastAutoTeamKey !== null) {
    setLastAutoTeamKey(null);
  }

  const playerMultiKoScopeKey = useMemo(
    () => playerMultiKoSlots.map((slot) => slot.koRefId).join('|'),
    [playerMultiKoSlots],
  );
  if (
    !playerMultiKoScopeKey &&
    (playerMultiKoSelectionState.scopeKey !== '' ||
      Object.keys(playerMultiKoSelectionState.selections).length > 0)
  ) {
    setPlayerMultiKoSelectionState({ scopeKey: '', selections: {} });
  }
  const playerMultiKoSelections = useMemo(
    () =>
      playerMultiKoScopeKey &&
      playerMultiKoSelectionState.scopeKey === playerMultiKoScopeKey
        ? playerMultiKoSelectionState.selections
        : {},
    [playerMultiKoScopeKey, playerMultiKoSelectionState],
  );

  const effectivePlayerMultiKoSelections = useMemo(() => {
    const result: Record<string, string> = {};
    const used = new Set<string>();
    // Pass 1: lock explicit valid user choices across all slots first
    for (const slot of playerMultiKoSlots) {
      const explicit = playerMultiKoSelections[slot.koRefId];
      if (explicit === '__none__') {
        result[slot.koRefId] = '__none__';
        continue;
      }
      if (
        explicit &&
        slot.candidateRefIds.includes(explicit) &&
        !used.has(explicit)
      ) {
        result[slot.koRefId] = explicit;
        used.add(explicit);
      }
    }
    // Pass 2: auto-assign remaining free candidates to undecided slots
    for (const slot of playerMultiKoSlots) {
      if (slot.koRefId in result) continue;
      const autoCand = slot.candidateRefIds.find((id) => !used.has(id));
      if (autoCand) {
        result[slot.koRefId] = autoCand;
        used.add(autoCand);
      } else {
        result[slot.koRefId] = '__none__';
      }
    }
    return result;
  }, [playerMultiKoSlots, playerMultiKoSelections]);

  const hasAnyPlayerMultiKoReplacement = playerMultiKoSlots.some((slot) => {
    const chosen = effectivePlayerMultiKoSelections[slot.koRefId];
    return Boolean(chosen && chosen !== '__none__');
  });

  const getDefenderReactionMovesForPrompt = (
    prompt: PendingReactionPrompt,
  ): Array<{
    move: MoveData;
    priorityTag?: 'Burla' | 'Aliraffica';
    targetImmune?: boolean;
    immuneReason?: string;
  }> => {
    const defMon = combatantByRefId.get(prompt.defenderRefId) ?? null;
    if (!defMon) return [];
    const defSpecies = p.data.speciesMap[defMon.speciesId];
    const defKnownMaxHp =
      slotByRefId.get(prompt.defenderRefId)?.maxHp ??
      (prompt.defenderRefId === p.defenderRefId
        ? p.defenderDerived?.maxHp
        : prompt.defenderRefId === p.attackerRefId
          ? p.attackerDerived?.maxHp
          : undefined);
    const defTransform =
      prompt.defenderRefId === p.defenderRefId
        ? p.battlefield.defenderTransform
        : prompt.defenderRefId === p.attackerRefId
          ? p.battlefield.attackerTransform
          : undefined;
    const maxHp = resolveEffectiveMaxHpForPokemon(
      defMon,
      defSpecies,
      defKnownMaxHp,
      defTransform,
    );
    const atkMon = combatantByRefId.get(prompt.attackerRefId) ?? null;
    const atkSp = atkMon ? p.data.speciesMap[atkMon.speciesId] : undefined;
    const atkTransform =
      prompt.attackerRefId === p.attackerRefId
        ? p.battlefield.attackerTransform
        : prompt.attackerRefId === p.defenderRefId
          ? p.battlefield.defenderTransform
          : undefined;
    const targetTypes = resolveEffectivePokemonTypes(
      atkMon,
      atkSp,
      allSpecies,
      p.data.speciesMap,
      atkTransform,
    );
    const results: Array<{
      move: MoveData;
      priorityTag?: 'Burla' | 'Aliraffica';
      targetImmune?: boolean;
      immuneReason?: string;
    }> = [];
    for (const id of Array.from(new Set(defMon.knownMoveIds ?? []))) {
      const m = p.data.movesMap[id];
      if (!m) continue;
      const pr = canUseMoveAsPriorityReaction(
        { ...defMon, maxHp },
        m,
        targetTypes,
      );
      const isNative = Boolean(m.reaction || m.lateReaction);
      const isAbility =
        pr.canReact || (pr.abilityId === 'burla' && pr.targetImmune);
      if (!isNative && !isAbility) continue;
      results.push({
        move: m,
        priorityTag:
          pr.abilityId === 'burla'
            ? 'Burla'
            : pr.abilityId === 'aliraffica'
              ? 'Aliraffica'
              : undefined,
        targetImmune: pr.targetImmune,
        immuneReason: pr.targetImmune ? pr.reasonIt : undefined,
      });
    }
    return results;
  };

  const isLocalEmergencyPivot = Boolean(
    p.pendingEmergencyPivot &&
      (!p.isLive ||
        p.ownTeam.some(
          (it) =>
            it.refId === p.pendingEmergencyPivot!.fromRefId ||
            it.pokemon.instanceId === p.pendingEmergencyPivot!.pokemonId,
        )),
  );
  const emergencyPivotCandidates = useMemo(() => {
    const pivot = p.pendingEmergencyPivot;
    if (!pivot || !isLocalEmergencyPivot) return [];
    const matchingGroup = !p.isLive
      ? p.groups.find((g) =>
          g.items.some(
            (it) =>
              it.refId === pivot.fromRefId ||
              it.pokemon.instanceId === pivot.pokemonId,
          ),
        )
      : undefined;
    const source = matchingGroup ? matchingGroup.items : p.ownTeam;
    return source.filter(
      (it) =>
        it.refId !== pivot.fromRefId &&
        it.pokemon.instanceId !== pivot.pokemonId &&
        it.pokemon.currentHp > 0,
    );
  }, [p.pendingEmergencyPivot, p.isLive, p.groups, p.ownTeam, isLocalEmergencyPivot]);

  const isSupportOrZeroPowerMove = Boolean(
    !p.selectedMove ||
      p.selectedMove.category === 'Support' ||
      p.selectedMove.power === 0,
  );
  const isLocalTrainerTurn = Boolean(
    isLocalPlayersTurn && activeTurnEntry?.entityKind === 'trainer',
  );
  const attackerPendingTwoTurn =
    controlsAttacker && p.attacker
      ? (p.attacker.chargingMove ?? p.attacker.outOfRange ?? null)
      : null;
  const attackerIsOutOfRange = Boolean(
    controlsAttacker && p.attacker?.outOfRange,
  );
  const pendingEntryAbilities = p.pendingEntryAbilities ?? [];
  const moveRequiresTarget = (mv?: MoveData): boolean =>
    Boolean(mv && mv.target !== 'self' && mv.target !== 'battlefield');
  const hasValidTarget = isMultiBattle
    ? activeTargetIds.some((id) => {
        const mon = combatantByRefId.get(id);
        return Boolean(mon && mon.currentHp > 0);
      })
    : Boolean(p.defender && p.defender.currentHp > 0);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {p.isLive && p.roomCode && (
        <p className="text-center text-xs font-semibold text-[var(--pr-accent-emerald)]">
          Stanza Live{' '}
          <span className="font-mono-num font-bold">{p.roomCode}</span>: tutti
          vedono lo scontro in tempo reale.
        </p>
      )}

      {/* Banner celebrativo Vittoria! Incontro concluso */}
      {p.victoryBanner && (
        <section
          role="region"
          aria-label="Vittoria incontro"
          className="pr-card-editorial border-2 border-[var(--pr-accent-emerald)]/65"
        >
          <div className="space-y-2.5 p-3.5 text-xs text-[var(--pr-text)]">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-display text-sm font-extrabold text-[var(--pr-accent-emerald)]">
                  🏆 Vittoria! Incontro concluso
                </p>
                <p className="mt-0.5 text-[var(--pr-text-muted)]">
                  {p.victoryBanner.reasonLabel}
                </p>
              </div>
              {!p.isLive && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono-num rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/14 px-2 py-0.5 text-[11px] font-extrabold text-[var(--pr-accent-gold)]">
                    +₽{p.victoryBanner.summary.suggestedMoney}
                  </span>
                  <span className="font-mono-num rounded-md border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/14 px-2 py-0.5 text-[11px] font-extrabold text-[var(--pr-accent-sky)]">
                    +{p.victoryBanner.summary.suggestedTrainingPoints} PA
                  </span>
                </div>
              )}
            </div>

            {p.isLive ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[var(--pr-text)]">
                  🏆 Vittoria! In attesa della chiusura lotta e ricompense del
                  Master...
                </p>
                {p.onDismissVictoryBanner && (
                  <button
                    type="button"
                    onClick={p.onDismissVictoryBanner}
                    className="pr-btn-secondary min-h-9 px-3 py-1.5 text-xs"
                  >
                    Nascondi
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {p.onClaimVictoryRewards && (
                  <button
                    type="button"
                    onClick={p.onClaimVictoryRewards}
                    className="min-h-10 flex-1 rounded-xl bg-[var(--pr-accent-emerald)] px-3.5 py-2 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90 sm:flex-none"
                  >
                    🏆 Riscuoti Ricompense &amp; Pulisci Arena
                  </button>
                )}
                {p.onDismissVictoryBanner && (
                  <button
                    type="button"
                    onClick={p.onDismissVictoryBanner}
                    className="pr-btn-secondary min-h-10 px-3 py-2 text-xs"
                  >
                    Continua Scena
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Toast 1-clic Abilità d'Ingresso */}
      {pendingEntryAbilities.length > 0 && (
        <section
          role="region"
          aria-label="Abilità d'ingresso in attesa"
          className="space-y-2"
        >
          {pendingEntryAbilities.map((prompt) => (
            <div
              key={prompt.id}
              className="pr-card-editorial border-2 border-[var(--pr-accent-teal)]/60"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-[var(--pr-text)]">
                <div className="min-w-0 flex-1">
                  <p className="font-display font-extrabold text-[var(--pr-accent-teal)]">
                    ✨ Abilità d&apos;Ingresso — {prompt.pokemonName} (
                    {prompt.abilityNameIt})
                  </p>
                  <p className="mt-0.5 text-[var(--pr-text-muted)]">
                    {prompt.summaryIt}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {p.onApplyEntryAbility && (
                    <button
                      type="button"
                      onClick={() => p.onApplyEntryAbility?.(prompt.id)}
                      className="min-h-9 rounded-lg bg-[var(--pr-accent-teal)] px-3 text-xs font-extrabold text-white transition-opacity hover:opacity-90"
                    >
                      Applica
                    </button>
                  )}
                  {p.onDismissEntryAbility && (
                    <button
                      type="button"
                      onClick={() => p.onDismissEntryAbility?.(prompt.id)}
                      className="pr-btn-secondary min-h-9 px-2.5 py-1 text-xs"
                    >
                      Ignora
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </section>
      )}

      {masterReq && (
        <section
          role="region"
          aria-label="Richiesta del Master in Arena"
          className="pr-card-editorial border-2 border-[var(--pr-accent-gold)]/65"
        >
          <div className="p-3.5 text-xs text-[var(--pr-text)]">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-2">
                <BellRing
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold text-[var(--pr-accent-gold)]">
                    Richiesta del Master — {masterReqLabel} (
                    {masterReq.subject === 'trainer' ? 'Allenatore' : 'Pokémon'})
                  </p>
                  {masterReq.reason.trim() && (
                    <p className="mt-0.5 text-[var(--pr-text)]">
                      {masterReq.reason.trim()}
                    </p>
                  )}
                </div>
              </div>
              {p.onDismissMasterRequest && (
                <button
                  type="button"
                  onClick={() => {
                    setPanel(null);
                    p.onDismissMasterRequest?.();
                  }}
                  aria-label="Chiudi richiesta del Master"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {masterReq.kind === 'arena_reaction' && (
                <>
                  {masterReq.reaction === 'dodge' && showGlobalReactionButtons && (
                    <button
                      type="button"
                      disabled={isSelectedMoveNeverMiss}
                      onClick={() => p.onReaction('evasion')}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-sky)] px-3.5 text-xs font-extrabold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <D6SuccessIcon size={14} className="shrink-0" />
                      Schiva ora
                    </button>
                  )}
                  {masterReq.reaction === 'clash' &&
                    showGlobalReactionButtons &&
                    p.hasClashMove && (
                      <button
                        type="button"
                        disabled={isSelectedMoveNeverMiss}
                        onClick={() => p.onReaction('clash')}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-violet)] px-3.5 text-xs font-extrabold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <D6SuccessIcon size={14} className="shrink-0" />
                        Contrasta ora
                      </button>
                    )}
                  {masterReq.reaction === 'arena_action' &&
                    panel !== 'fight' && (
                      <button
                        type="button"
                        onClick={() => setPanel('fight')}
                        className="pr-btn-primary min-h-10 px-3.5 py-1.5 text-xs"
                      >
                        Apri LOTTA
                      </button>
                    )}
                  {p.onCompleteMasterRequest &&
                    (() => {
                      const actorName =
                        masterReq.subject === 'trainer'
                          ? p.trainer.name.trim() || 'Allenatore'
                          : masterReq.reaction === 'dodge' ||
                              masterReq.reaction === 'clash'
                            ? p.defender
                              ? formatDisplayName(p.defender.nickname)
                              : p.attacker
                                ? formatDisplayName(p.attacker.nickname)
                                : null
                            : p.attacker
                              ? formatDisplayName(p.attacker.nickname)
                              : null;
                      const isConfirmDisabled =
                        masterReq.reaction === 'arena_action' &&
                        masterReq.subject !== 'trainer' &&
                        (!controlsAttacker || isAttackerKo);
                      return (
                        <button
                          type="button"
                          disabled={isConfirmDisabled}
                          title={
                            isConfirmDisabled
                              ? isAttackerKo
                                ? 'Il Pokémon attivo è KO'
                                : 'Non controlli il Pokémon attivo'
                              : undefined
                          }
                          onClick={() =>
                            p.onCompleteMasterRequest?.(
                              `${masterReqLabel} eseguita${actorName ? ` (${actorName})` : ''}`,
                            )
                          }
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <CheckCircle2
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          Conferma {masterReqLabel}
                        </button>
                      );
                    })()}
                </>
              )}

              {masterReq.kind === 'switch_pokemon' && (
                <>
                  {panel !== 'team' && (
                    <button
                      type="button"
                      onClick={() => {
                        setTeamSide('attacker');
                        setPanel('team');
                      }}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
                    >
                      <PokeballIcon size={14} className="shrink-0" />
                      Apri SQUADRA
                    </button>
                  )}
                  <span className="text-[11px] text-[var(--pr-text-muted)]">
                    Scegli un Pokémon in SQUADRA per completare automaticamente.
                  </span>
                  {p.attacker &&
                    p.onCompleteMasterRequest &&
                    (() => {
                      const isSwitchConfirmDisabled =
                        !controlsAttacker || isAttackerKo;
                      const attackerDisplay = formatDisplayName(
                        p.attacker.nickname,
                      );
                      return (
                        <button
                          type="button"
                          disabled={isSwitchConfirmDisabled}
                          title={
                            isSwitchConfirmDisabled
                              ? isAttackerKo
                                ? 'Il Pokémon selezionato è KO'
                                : 'Non controlli il Pokémon attivo'
                              : undefined
                          }
                          onClick={() =>
                            p.onCompleteMasterRequest?.(
                              `${masterReqLabel}: ${attackerDisplay}`,
                            )
                          }
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/55 bg-[var(--pr-accent-emerald)]/14 px-3 text-xs font-bold text-[var(--pr-accent-emerald)] hover:bg-[var(--pr-accent-emerald)]/22 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <CheckCircle2
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          Conferma {attackerDisplay}
                        </button>
                      );
                    })()}
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Barra Regia Turno — A chi tocca adesso? */}
      {(() => {
        const bannerMeta = turnBannerToneMeta(
          turnBanner.tone,
          turnBanner.phase === 'resolve_hit',
        );
        const currentRoundNumber = turnTracker?.round ?? p.arena.round;
        const clampedActionsUsed = Math.min(
          turnBanner.actionsUsed,
          turnBanner.maxActions,
        );
        return (
          <section
            role="region"
            aria-label="Regia Turno — A chi tocca adesso?"
            className={`pr-card space-y-2 p-3 transition-colors ${bannerMeta.containerClass}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wide ${bannerMeta.badgeClass}`}
                >
                  {bannerMeta.badgeLabel}
                </span>
                {turnTracker?.active && (
                  <span className="inline-flex flex-wrap items-center gap-1.5 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-text)]">
                    <span className="font-mono-num text-[var(--pr-accent-sky)]">
                      Round {currentRoundNumber}
                    </span>
                    {turnBanner.actorName && (
                      <>
                        <span
                          aria-hidden="true"
                          className="text-[var(--pr-text-subtle)]"
                        >
                          ·
                        </span>
                        <span className="max-w-[140px] truncate">
                          {formatDisplayName(turnBanner.actorName)}
                          {turnBanner.ownerLabel
                            ? ` (${turnBanner.ownerLabel})`
                            : ''}
                        </span>
                      </>
                    )}
                    <span
                      aria-hidden="true"
                      className="text-[var(--pr-text-subtle)]"
                    >
                      ·
                    </span>
                    <span
                      className="inline-flex items-center gap-1 font-mono-num"
                      title={`Azioni usate nel round: ${turnBanner.actionsUsed}/${turnBanner.maxActions}`}
                    >
                      <span
                        aria-hidden="true"
                        className="inline-flex items-center gap-0.5"
                      >
                        {Array.from({ length: turnBanner.maxActions }).map(
                          (_, idx) => (
                            <span
                              key={`turn-dot-${idx}`}
                              className={`h-1.5 w-1.5 rounded-full ${
                                idx < clampedActionsUsed
                                  ? 'bg-[var(--pr-accent-emerald)]'
                                  : 'bg-[var(--pr-border-strong)]'
                              }`}
                            />
                          ),
                        )}
                      </span>
                      <span>
                        {turnBanner.actionsUsed}/{turnBanner.maxActions}
                      </span>
                    </span>
                    {turnBanner.actionPenaltyDice > 0 && (
                      <span className="font-mono-num rounded bg-[var(--pr-accent-gold)]/16 px-1 text-[var(--pr-accent-gold)]">
                        −{turnBanner.actionPenaltyDice}d6
                      </span>
                    )}
                  </span>
                )}
              </div>

              {turnBanner.actionRequiredByMe && (
                <div className="flex shrink-0 items-center">
                  {turnBanner.phase === 'initiative_needed' &&
                    !isLiveNonMaster &&
                    p.onStartBattleTurnTracker && (
                      <button
                        type="button"
                        onClick={p.onStartBattleTurnTracker}
                        className="pr-btn-primary min-h-9 px-3 py-1.5 text-xs"
                      >
                        🎲 Avvia Turni (Iniziativa)
                      </button>
                    )}

                  {turnBanner.phase === 'resolve_hit' &&
                    p.onResolveHitOneTap &&
                    !(p.reactionResult?.succeeded ?? false) && (
                      <button
                        type="button"
                        onClick={p.onResolveHitOneTap}
                        className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold shadow-sm transition-opacity hover:opacity-90 ${
                          isSupportOrZeroPowerMove
                            ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                            : 'bg-[var(--pr-accent-crimson)] text-white'
                        }`}
                      >
                        {isSupportOrZeroPowerMove
                          ? '✨ Risolvi Mossa'
                          : '⚡ Risolvi Colpo'}
                      </button>
                    )}

                  {turnBanner.phase === 'blocking_status' &&
                    p.onConsumeBlockingStatusAndAdvance && (
                      <button
                        type="button"
                        onClick={p.onConsumeBlockingStatusAndAdvance}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-crimson)] px-3 py-1.5 text-xs font-extrabold text-white transition-opacity hover:opacity-90"
                      >
                        ⚡ Consuma stato e passa turno
                      </button>
                    )}

                  {turnBanner.phase === 'end_round' && canAdvanceTurn && (
                    <button
                      type="button"
                      onClick={p.onEndRound}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-teal)] px-3 py-1.5 text-xs font-extrabold text-white transition-opacity hover:opacity-90"
                    >
                      🏁 Chiudi Round → Round {currentRoundNumber + 1}
                    </button>
                  )}

                  {turnBanner.phase === 'active_turn' &&
                    (turnBanner.needsAttackerSync &&
                    turnBanner.actorRefId &&
                    turnBanner.isMyControlledActor ? (
                      <button
                        type="button"
                        onClick={() =>
                          p.onSelectCombatant(
                            'attacker',
                            turnBanner.actorRefId!,
                          )
                        }
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3 py-1.5 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
                      >
                        🎯 Metti in azione{' '}
                        {turnBanner.actorName
                          ? formatDisplayName(turnBanner.actorName)
                          : 'Attivo'}
                      </button>
                    ) : (
                      canAdvanceTurn &&
                      p.onCompleteTurn &&
                      !(Boolean(nextTurnPreview?.shouldEndRound) && isLiveNonMaster) && (
                        <button
                          type="button"
                          onClick={p.onCompleteTurn}
                          className="pr-btn-secondary min-h-9 px-3 py-1.5 text-xs font-bold"
                        >
                          Concludi Turno →
                        </button>
                      )
                    ))}
                </div>
              )}
            </div>

            <div className="space-y-0.5">
              <p className="font-display text-sm font-extrabold leading-snug text-[var(--pr-text)] sm:text-[15px]">
                {turnBanner.headlineIt}
              </p>
              <p className="text-xs leading-snug text-[var(--pr-text-muted)]">
                {turnBanner.subtextIt}
              </p>
            </div>
          </section>
        );
      })()}

      {/* Striscia Turni Compatta (Battle HUD) sopra il Campo */}
      {turnTracker?.active && sortedTurnEntries.length > 0 ? (
        <section
          aria-label="Striscia Turni"
          className="pr-card space-y-2 p-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono-num rounded-md border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/14 px-2 py-0.5 text-[11px] font-extrabold text-[var(--pr-accent-sky)]">
                Round {turnTracker.round}
              </span>
              {trickRoomActive && (
                <span className="rounded-md border border-[var(--pr-accent-violet)]/55 bg-[var(--pr-accent-violet)]/15 px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-violet)]">
                  Distortozona ⇅
                </span>
              )}
              {turnTracker.freeplayPaused && (
                <span className="rounded-md border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/15 px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold)]">
                  Pausa Roleplay
                </span>
              )}
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {sortedTurnEntries.map((entry) => {
              const isTrainerEntry = entry.entityKind === 'trainer';
              const pkmn = isTrainerEntry
                ? undefined
                : combatantByRefId.get(entry.refId);
              const sp = pkmn ? p.data.speciesMap[pkmn.speciesId] : undefined;
              const currentHp = isTrainerEntry
                ? 1
                : (hpByRefId[entry.refId] ?? pkmn?.currentHp ?? 1);
              const isKo = !isTrainerEntry && currentHp <= 0;
              const isCurrent =
                entry.refId === turnTracker.activeTurnRefId && !isKo;
              const overLimit = isOverRoundActionLimit(entry);
              const statusLabel = isKo
                ? 'KO'
                : isCurrent
                  ? 'DI TURNO'
                  : entry.turnCompleted
                    ? 'Ha agito'
                    : entry.delayed
                      ? 'Ritardato'
                      : null;
              const entryDisplayName = isTrainerEntry
                ? entry.displayName
                : formatDisplayName(entry.displayName);
              const entryOwnerBadge = isTrainerEntry
                ? null
                : resolvePlayerViewOwnerBadge(entry.refId, p.groups);

              return (
                <div
                  key={entry.refId}
                  className={`flex min-w-[148px] shrink-0 items-center gap-2 rounded-xl border px-2 py-1.5 text-xs transition-colors ${
                    isCurrent
                      ? 'border-2 border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)]/12'
                      : isKo
                        ? 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] opacity-55'
                        : entry.turnCompleted
                          ? 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] opacity-75'
                          : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)]'
                  }`}
                >
                  {isTrainerEntry ? (
                    <span
                      aria-hidden="true"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/14 text-base"
                    >
                      🧑
                    </span>
                  ) : (
                    <PokemonSprite
                      species={sp}
                      speciesId={pkmn?.speciesId}
                      name={sp?.name ?? entryDisplayName}
                      typeChart={p.data.typeChart}
                      size="xs"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span className="font-display truncate text-xs font-bold text-[var(--pr-text)]">
                        {entryDisplayName}
                      </span>
                    </div>
                    {entryOwnerBadge && (
                      <div className="mt-0.5">
                        <span
                          className={`inline-flex max-w-full items-center gap-0.5 truncate rounded border px-1 py-0.5 text-[9px] font-bold leading-none ${ownerBadgeClass(entryOwnerBadge.kind)}`}
                        >
                          <span aria-hidden="true">
                            {ownerBadgeIcon(entryOwnerBadge.kind)}
                          </span>
                          <span className="truncate">
                            {entryOwnerBadge.label}
                          </span>
                        </span>
                      </div>
                    )}
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <span
                        title={`Azioni nel Round: ${entry.actionsUsed}/${SOFT_MAX_ACTIONS_PER_ROUND}`}
                        className={`text-[10px] leading-none tracking-tight ${
                          overLimit
                            ? 'text-[var(--pr-accent-gold)]'
                            : 'text-[var(--pr-accent-teal)]'
                        }`}
                        aria-hidden="true"
                      >
                        {Array.from({ length: SOFT_MAX_ACTIONS_PER_ROUND })
                          .map((_, idx) =>
                            idx < entry.actionsUsed ? '●' : '○',
                          )
                          .join('')}
                      </span>
                      <span
                        className={`font-mono-num text-[10px] font-bold ${
                          overLimit
                            ? 'text-[var(--pr-accent-gold)]'
                            : 'text-[var(--pr-text-muted)]'
                        }`}
                      >
                        {entry.actionsUsed}/{SOFT_MAX_ACTIONS_PER_ROUND}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {statusLabel && (
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide ${
                            isKo
                              ? 'bg-[var(--pr-accent-crimson)] text-white'
                              : isCurrent
                                ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                                : entry.turnCompleted
                                  ? 'border border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                                  : 'border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/15 text-[var(--pr-accent-gold)]'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      )}
                      {pkmn?.chargingMove && (
                        <span className="inline-block max-w-[110px] truncate rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-gold)]">
                          ⚡ Carica: {pkmn.chargingMove.moveNameIt}
                        </span>
                      )}
                      {pkmn?.outOfRange && (
                        <span className="inline-block max-w-[110px] truncate rounded border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/15 px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-sky)]">
                          🕳️ Fuori Tiro: {pkmn.outOfRange.moveNameIt}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {isLocalTrainerTurn && activeTurnEntry && (
            <div
              role="region"
              aria-label="Azioni rapide turno Allenatore"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-accent-emerald)]/12 px-3 py-2 text-xs text-[var(--pr-text)]"
            >
              <span className="font-display font-extrabold text-[var(--pr-accent-emerald)]">
                🎯 È IL TURNO DEL TUO ALLENATORE! ({activeTurnEntry.displayName})
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setBagFeedbackState(null);
                    setPanel('bag');
                  }}
                  className="min-h-8 rounded-lg border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/14 px-2.5 text-[11px] font-extrabold text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/22"
                >
                  BORSA
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('capture')}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-accent-sky)]/55 bg-[var(--pr-accent-sky)]/14 px-2.5 text-[11px] font-extrabold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/22"
                >
                  <PokeballIcon size={12} className="shrink-0" />
                  CATTURA
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('actions')}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-accent-teal)]/55 bg-[var(--pr-accent-teal)]/14 px-2.5 text-[11px] font-extrabold text-[var(--pr-accent-teal)] hover:bg-[var(--pr-accent-teal)]/22"
                >
                  <D6SuccessIcon size={12} className="shrink-0" />
                  AZIONI
                </button>
                {canAdvanceTurn &&
                  p.onCompleteTurn &&
                  !(Boolean(nextTurnPreview?.shouldEndRound) && isLiveNonMaster) && (
                    <button
                    type="button"
                    onClick={p.onCompleteTurn}
                    className="min-h-8 rounded-lg bg-[var(--pr-accent-emerald)] px-2.5 text-[11px] font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
                  >
                    Concludi Turno →
                  </button>
                )}
              </div>
            </div>
          )}

          {activeTurnEntry && isOverRoundActionLimit(activeTurnEntry) && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 px-2.5 py-1.5 text-[11px] text-[var(--pr-text)]"
            >
              <AlertTriangle
                className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-gold)]"
                aria-hidden="true"
              />
              <span>
                <strong>{activeTurnEntry.displayName}</strong> ha già raggiunto{' '}
                <span className="font-mono-num font-bold">
                  {activeTurnEntry.actionsUsed}/{SOFT_MAX_ACTIONS_PER_ROUND}
                </span>{' '}
                azioni in questo Round (limite morbido — puoi comunque
                proseguire).
              </span>
            </div>
          )}

          {activeTurnEntry && isOverRoundSwitchLimit(activeTurnEntry) && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 px-2.5 py-1.5 text-[11px] text-[var(--pr-text)]"
            >
              <AlertTriangle
                className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-gold)]"
                aria-hidden="true"
              />
              <span>
                <strong>{activeTurnEntry.displayName}</strong> ha superato i{' '}
                <span className="font-mono-num font-bold">
                  {FREE_SWITCHES_PER_ROUND}
                </span>{' '}
                cambi gratuiti nel Round (
                <span className="font-mono-num font-bold">
                  {activeTurnEntry.switchesUsedThisRound}
                </span>{' '}
                cambi — avviso morbido).
              </span>
            </div>
          )}
        </section>
      ) : null}

      {/* Fascia alta: il Campo */}
      {((p.battlefield.attackerTailwindRounds ?? 0) > 0 ||
        (p.battlefield.defenderTailwindRounds ?? 0) > 0) && (
        <div
          aria-label="Effetti di campo attivi"
          className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[var(--pr-accent-teal)]/40 bg-[var(--pr-accent-teal)]/12 px-3 py-1.5 text-[11px] font-bold text-[var(--pr-accent-teal)]"
        >
          {(p.battlefield.attackerTailwindRounds ?? 0) > 0 && (
            <span className="rounded-md border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-surface)] px-2 py-0.5">
              🍃 Ventoincoda Att. (
              <span className="font-mono-num">
                {p.battlefield.attackerTailwindRounds}
              </span>{' '}
              Rnd)
            </span>
          )}
          {(p.battlefield.defenderTailwindRounds ?? 0) > 0 && (
            <span className="rounded-md border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-surface)] px-2 py-0.5">
              🍃 Ventoincoda Dif. (
              <span className="font-mono-num">
                {p.battlefield.defenderTailwindRounds}
              </span>{' '}
              Rnd)
            </span>
          )}
        </div>
      )}
      {isMultiBattle ? (
        <section
          aria-label="Il Campo"
          className="pr-card-editorial bg-[var(--pr-bg-elevated)]"
        >
          <div className="space-y-3 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-display font-extrabold uppercase tracking-wider text-[var(--pr-text)]">
                {p.battleSides?.format === 'horde'
                  ? '⚔️ Campo Orda'
                  : '⚔️ Campo 2v2'}
              </span>
              <span className="text-[var(--pr-text-muted)]">
                Tocca un Pokémon per aggiungerlo/rimuoverlo come bersaglio
              </span>
            </div>

            {/* Fila superiore — Avversari / Orda */}
            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-accent-crimson)]">
                Avversari ({foeSlots.length})
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {foeSlots.map((slot) => {
                  const isKo = slot.pokemon.currentHp <= 0;
                  const isTarget = activeTargetIdSet.has(slot.refId);
                  const isActiveTurn = Boolean(
                    turnTracker?.active &&
                      turnTracker.activeTurnRefId === slot.refId &&
                      !isKo,
                  );
                  const hideHp = isEnemyDetailsHiddenForRef(
                    slot.refId,
                    slot.pokemon,
                  );
                  const hpRatio =
                    slot.maxHp > 0
                      ? Math.max(0, Math.min(1, slot.pokemon.currentHp / slot.maxHp))
                      : 0;
                  const hpPct = hpRatio * 100;
                  const badges = getRedirectionBadgesForSlot(
                    slot.refId,
                    slot.pokemon,
                    activeRedirections,
                  );
                  const slotStatuses = slot.pokemon.statuses ?? [];
                  const isManualTarget = manualTargetIdSet.has(slot.refId);
                  const slotCopiedSpecies = slot.pokemon.transformedState
                    ? p.data.speciesMap[
                        slot.pokemon.transformedState.copiedSpeciesId
                      ]
                    : undefined;
                  const slotSubstituteHp = slot.pokemon.substituteHp ?? 0;
                  const slotPerishRounds = slot.pokemon.perishSongRounds ?? 0;
                  const slotDisplayName = formatDisplayName(slot.displayName);
                  const slotOwnerBadge = resolvePlayerViewOwnerBadge(
                    slot.refId,
                    p.groups,
                  );
                  return (
                    <button
                      key={`foe-slot-${slot.refId}`}
                      type="button"
                      disabled={isKo}
                      aria-pressed={isTarget}
                      onClick={() => p.onToggleTargetRef?.(slot.refId)}
                      className={`flex flex-col gap-1.5 rounded-xl border-2 p-2 text-left transition-all disabled:cursor-not-allowed ${
                        isTarget
                          ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)]/14 ring-2 ring-[var(--pr-accent-crimson)]/35'
                          : isActiveTurn
                            ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)]/10 ring-2 ring-[var(--pr-accent-emerald)]/30'
                            : isKo
                              ? 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] opacity-60'
                              : 'border-[var(--pr-border)] bg-[var(--pr-surface)] hover:border-[var(--pr-accent-crimson)]/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <PokemonSprite
                          species={slotCopiedSpecies ?? slot.species}
                          speciesId={
                            slot.pokemon.transformedState?.copiedSpeciesId ??
                            slot.pokemon.speciesId
                          }
                          name={slotDisplayName}
                          typeChart={p.data.typeChart}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-display truncate text-xs font-extrabold text-[var(--pr-text)]">
                            {slotDisplayName}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1">
                            {isActiveTurn && (
                              <span className="rounded bg-[var(--pr-accent-emerald)] px-1.5 py-0.5 text-[9px] font-black text-[var(--pr-on-emerald)]">
                                ▶ DI TURNO
                              </span>
                            )}
                            <span
                              className={`inline-flex max-w-full items-center gap-0.5 truncate rounded border px-1 py-0.5 text-[9px] font-bold ${ownerBadgeClass(slotOwnerBadge.kind)}`}
                            >
                              <span aria-hidden="true">
                                {ownerBadgeIcon(slotOwnerBadge.kind)}
                              </span>
                              <span className="truncate">
                                {slotOwnerBadge.label}
                              </span>
                            </span>
                            {isTarget && (
                              <span
                                title={
                                  isManualTarget
                                    ? 'Bersaglio selezionato manualmente'
                                    : 'Bersaglio automatico'
                                }
                                className="rounded bg-[var(--pr-accent-crimson)] px-1.5 py-0.5 text-[9px] font-black text-white"
                              >
                                ⊕ Bersaglio{isManualTarget ? ' · Manuale' : ''}
                              </span>
                            )}
                            {isKo && (
                              <span className="rounded bg-[var(--pr-accent-crimson)]/15 px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-crimson)]">
                                💀 KO
                              </span>
                            )}
                            {!isKo && slotStatuses.length > 0 && (
                              <>
                                {slotStatuses.slice(0, 2).map((st) => {
                                  const fullLabel =
                                    STATUS_LABELS_IT[st.id] ?? st.id;
                                  return (
                                    <span
                                      key={st.id}
                                      title={fullLabel}
                                      className="inline-flex items-center gap-0.5 rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/15 px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-gold)]"
                                    >
                                      <StatusIcon
                                        status={st.id}
                                        size={10}
                                        className="shrink-0"
                                      />
                                      {STATUS_SHORT[st.id] ?? fullLabel}
                                    </span>
                                  );
                                })}
                                {slotStatuses.length > 2 && (
                                  <span
                                    title={slotStatuses
                                      .map((s) => STATUS_LABELS_IT[s.id] ?? s.id)
                                      .join(', ')}
                                    className="rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/15 px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-gold)]"
                                  >
                                    +{slotStatuses.length - 2}
                                  </span>
                                )}
                              </>
                            )}
                            {slot.pokemon.transformedState && !isKo && (
                              <span
                                title={`Trasformato (${slot.pokemon.transformedState.copiedName})`}
                                className="rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/15 px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet)]"
                              >
                                🎭 {slot.pokemon.transformedState.copiedName}
                              </span>
                            )}
                            {slotSubstituteHp > 0 && !isKo && (
                              <span className="rounded border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/15 px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-sky)]">
                                {hideHp
                                  ? '🪆 Sostituto'
                                  : `🪆 Sostituto ${slotSubstituteHp} PS`}
                              </span>
                            )}
                            {slotPerishRounds > 0 && !isKo && (
                              <span
                                title="Cambia Pokémon prima della fine del round per azzerare!"
                                className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                                  slotPerishRounds <= 1
                                    ? 'animate-pulse border-[var(--pr-accent-crimson)]/65 bg-[var(--pr-accent-crimson)]/18 text-[var(--pr-accent-crimson)]'
                                    : 'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/15 text-[var(--pr-accent-gold)]'
                                }`}
                              >
                                🎵 Ultimocanto: {slotPerishRounds}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="space-y-0.5">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="inline-flex items-center gap-0.5 font-bold text-[var(--pr-text-muted)]">
                            <HpHeartIcon
                              size={10}
                              className={`shrink-0 ${hideHp ? 'text-[var(--pr-text-subtle)]' : hpTextClass(hpRatio)}`}
                            />
                            PS
                          </span>
                          <span className="font-mono-num font-bold text-[var(--pr-text)]">
                            {hideHp ? '???' : `${slot.pokemon.currentHp}/${slot.maxHp}`}
                          </span>
                        </div>
                        <div className="pr-hp-track !h-1.5">
                          <div
                            className="pr-hp-fill"
                            style={{
                              width: hideHp
                                ? isKo
                                  ? '0%'
                                  : '100%'
                                : `${hpPct}%`,
                              backgroundColor: hideHp
                                ? 'var(--pr-text-subtle)'
                                : hpFillVar(hpRatio),
                            }}
                          />
                        </div>
                      </div>
                      {badges.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {badges.map((b) => (
                            <span
                              key={`${slot.refId}-${b.label}`}
                              className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${b.className}`}
                            >
                              {b.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Fila inferiore — Alleati */}
            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-accent-sky)]">
                Alleati ({allySlots.length})
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {allySlots.map((slot) => {
                  const isKo = slot.pokemon.currentHp <= 0;
                  const isAttacker = slot.refId === p.attackerRefId;
                  const isTarget = activeTargetIdSet.has(slot.refId);
                  const isActiveTurn = Boolean(
                    turnTracker?.active &&
                      turnTracker.activeTurnRefId === slot.refId &&
                      !isKo,
                  );
                  const isMine =
                    !p.isLive ||
                    (Boolean(p.roomPlayerId) && slot.ownerId === p.roomPlayerId) ||
                    p.ownTeam.some((it) => it.refId === slot.refId);
                  const hpRatio =
                    slot.maxHp > 0
                      ? Math.max(0, Math.min(1, slot.pokemon.currentHp / slot.maxHp))
                      : 0;
                  const hpPct = hpRatio * 100;
                  const badges = getRedirectionBadgesForSlot(
                    slot.refId,
                    slot.pokemon,
                    activeRedirections,
                  );
                  const slotStatuses = slot.pokemon.statuses ?? [];
                  const isManualTarget = manualTargetIdSet.has(slot.refId);
                  const slotCopiedSpecies = slot.pokemon.transformedState
                    ? p.data.speciesMap[
                        slot.pokemon.transformedState.copiedSpeciesId
                      ]
                    : undefined;
                  const slotSubstituteHp = slot.pokemon.substituteHp ?? 0;
                  const slotPerishRounds = slot.pokemon.perishSongRounds ?? 0;
                  const slotDisplayName = formatDisplayName(slot.displayName);
                  const slotOwnerBadge = resolvePlayerViewOwnerBadge(
                    slot.refId,
                    p.groups,
                  );
                  return (
                    <div
                      key={`ally-slot-${slot.refId}`}
                      className={`flex flex-col gap-1.5 rounded-xl border-2 p-2 text-left transition-all ${
                        isActiveTurn
                          ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)]/12 ring-2 ring-[var(--pr-accent-emerald)]/35'
                          : isAttacker
                            ? 'border-[var(--pr-accent-sky)] bg-[var(--pr-accent-sky)]/12 ring-2 ring-[var(--pr-accent-sky)]/35'
                            : isTarget
                              ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)]/12 ring-2 ring-[var(--pr-accent-emerald)]/35'
                              : isKo
                                ? 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] opacity-65'
                                : 'border-[var(--pr-border)] bg-[var(--pr-surface)]'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={isKo}
                        aria-pressed={isTarget}
                        onClick={() => p.onToggleTargetRef?.(slot.refId)}
                        className="flex w-full items-center gap-2 text-left disabled:cursor-not-allowed"
                      >
                        <PokemonSprite
                          species={slotCopiedSpecies ?? slot.species}
                          speciesId={
                            slot.pokemon.transformedState?.copiedSpeciesId ??
                            slot.pokemon.speciesId
                          }
                          name={slotDisplayName}
                          typeChart={p.data.typeChart}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-display truncate text-xs font-extrabold text-[var(--pr-text)]">
                            {slotDisplayName}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1">
                            {isActiveTurn && (
                              <span className="rounded bg-[var(--pr-accent-emerald)] px-1.5 py-0.5 text-[9px] font-black text-[var(--pr-on-emerald)]">
                                ▶ DI TURNO
                              </span>
                            )}
                            <span
                              className={`inline-flex max-w-full items-center gap-0.5 truncate rounded border px-1 py-0.5 text-[9px] font-bold ${ownerBadgeClass(slotOwnerBadge.kind)}`}
                            >
                              <span aria-hidden="true">
                                {ownerBadgeIcon(slotOwnerBadge.kind)}
                              </span>
                              <span className="truncate">
                                {slotOwnerBadge.label}
                              </span>
                            </span>
                            {isMine && (
                              <span className="rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/15 px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-gold)]">
                                ⭐ Tuo
                              </span>
                            )}
                            {isAttacker && (
                              <span className="rounded bg-[var(--pr-accent-sky)] px-1.5 py-0.5 text-[9px] font-black text-white">
                                🎯 In azione
                              </span>
                            )}
                            {isTarget && (
                              <span
                                title={
                                  isManualTarget
                                    ? 'Bersaglio selezionato manualmente'
                                    : 'Bersaglio automatico'
                                }
                                className="rounded bg-[var(--pr-accent-emerald)] px-1.5 py-0.5 text-[9px] font-black text-[var(--pr-on-emerald)]"
                              >
                                ⊕ Bersaglio{isManualTarget ? ' · Manuale' : ''}
                              </span>
                            )}
                            {isKo && (
                              <span className="rounded bg-[var(--pr-accent-crimson)]/15 px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-crimson)]">
                                💀 KO
                              </span>
                            )}
                            {!isKo && slotStatuses.length > 0 && (
                              <>
                                {slotStatuses.slice(0, 2).map((st) => {
                                  const fullLabel =
                                    STATUS_LABELS_IT[st.id] ?? st.id;
                                  return (
                                    <span
                                      key={st.id}
                                      title={fullLabel}
                                      className="inline-flex items-center gap-0.5 rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/15 px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-gold)]"
                                    >
                                      <StatusIcon
                                        status={st.id}
                                        size={10}
                                        className="shrink-0"
                                      />
                                      {STATUS_SHORT[st.id] ?? fullLabel}
                                    </span>
                                  );
                                })}
                                {slotStatuses.length > 2 && (
                                  <span
                                    title={slotStatuses
                                      .map((s) => STATUS_LABELS_IT[s.id] ?? s.id)
                                      .join(', ')}
                                    className="rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/15 px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-gold)]"
                                  >
                                    +{slotStatuses.length - 2}
                                  </span>
                                )}
                              </>
                            )}
                            {slot.pokemon.transformedState && !isKo && (
                              <span
                                title={`Trasformato (${slot.pokemon.transformedState.copiedName})`}
                                className="rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/15 px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet)]"
                              >
                                🎭 {slot.pokemon.transformedState.copiedName}
                              </span>
                            )}
                            {slotSubstituteHp > 0 && !isKo && (
                              <span className="rounded border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/15 px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-sky)]">
                                🪆 Sostituto {slotSubstituteHp} PS
                              </span>
                            )}
                            {slotPerishRounds > 0 && !isKo && (
                              <span
                                title="Cambia Pokémon prima della fine del round per azzerare!"
                                className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                                  slotPerishRounds <= 1
                                    ? 'animate-pulse border-[var(--pr-accent-crimson)]/65 bg-[var(--pr-accent-crimson)]/18 text-[var(--pr-accent-crimson)]'
                                    : 'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/15 text-[var(--pr-accent-gold)]'
                                }`}
                              >
                                🎵 Ultimocanto: {slotPerishRounds}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                      <div className="space-y-0.5">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="inline-flex items-center gap-0.5 font-bold text-[var(--pr-text-muted)]">
                            <HpHeartIcon
                              size={10}
                              className={`shrink-0 ${hpTextClass(hpRatio)}`}
                            />
                            PS
                          </span>
                          <span className="font-mono-num font-bold text-[var(--pr-text)]">
                            {slot.pokemon.currentHp}/{slot.maxHp}
                          </span>
                        </div>
                        <div className="pr-hp-track !h-1.5">
                          <div
                            className="pr-hp-fill"
                            style={{
                              width: `${hpPct}%`,
                              backgroundColor: hpFillVar(hpRatio),
                            }}
                          />
                        </div>
                      </div>
                      {badges.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {badges.map((b) => (
                            <span
                              key={`${slot.refId}-${b.label}`}
                              className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${b.className}`}
                            >
                              {b.label}
                            </span>
                          ))}
                        </div>
                      )}
                      {isMine && !isAttacker && !isKo && p.onSelectAttackerRef && (
                        <button
                          type="button"
                          onClick={() => p.onSelectAttackerRef?.(slot.refId)}
                          className="mt-0.5 min-h-8 w-full rounded-lg border border-[var(--pr-accent-sky)]/55 bg-[var(--pr-accent-sky)]/14 px-2 py-1 text-[11px] font-bold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/22"
                        >
                          ⚔️ Agisci
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section
          aria-label="Il Campo"
          className="pr-panel-inset grid gap-3 p-2.5 sm:grid-cols-2 sm:p-3"
        >
          <HudCard
            ownerBadge={defenderOwnerBadge}
            roleTag="⊕ Bersaglio"
            emptyLabel="Bersaglio"
            pokemon={p.defender}
            species={p.defenderSpecies}
            allSpecies={allSpecies}
            derived={p.defenderDerived}
            ignoredPain={p.defenderIgnoredPain}
            transform={p.battlefield.defenderTransform}
            data={p.data}
            hideNumbers={isEnemyDetailsHiddenForRef(p.defenderRefId, p.defender)}
            isActiveTurn={Boolean(
              turnTracker?.active &&
                p.defenderRefId &&
                turnTracker.activeTurnRefId === p.defenderRefId &&
                (p.defender?.currentHp ?? 0) > 0,
            )}
          />
          <HudCard
            ownerBadge={attackerOwnerBadge}
            roleTag="🎯 In azione"
            emptyLabel="In azione"
            pokemon={p.attacker}
            species={p.attackerSpecies}
            allSpecies={allSpecies}
            derived={p.attackerDerived}
            ignoredPain={p.attackerIgnoredPain}
            transform={p.battlefield.attackerTransform}
            data={p.data}
            hideNumbers={isEnemyDetailsHiddenForRef(p.attackerRefId, p.attacker)}
            isActiveTurn={Boolean(
              turnTracker?.active &&
                p.attackerRefId &&
                turnTracker.activeTurnRefId === p.attackerRefId &&
                (p.attacker?.currentHp ?? 0) > 0,
            )}
          />
        </section>
      )}

      {/* Subentro Rapido Multi-KO lato Giocatore (2v2 / Orda) */}
      {isMultiBattle &&
        playerMultiKoSlots.length > 0 &&
        p.onDeployMultiKoReplacements && (
          <section
            role="region"
            aria-label="Subentro rapido Multi-KO"
            className="pr-card-editorial border-2 border-[var(--pr-accent-crimson)]/65"
          >
            <div className="space-y-2.5 px-3.5 py-3 text-xs text-[var(--pr-text)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-display text-sm font-extrabold text-[var(--pr-accent-crimson)]">
                  🔄 Scegli i sostituti ({playerMultiKoSlots.length} Pokémon KO)
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {playerMultiKoSlots.map((slot) => {
                  const chosen =
                    effectivePlayerMultiKoSelections[slot.koRefId] ?? '__none__';
                  return (
                    <label
                      key={`p-mko-${slot.koRefId}`}
                      className="pr-panel-inset flex flex-col gap-1 p-2"
                    >
                      <span className="text-[11px] font-bold text-[var(--pr-accent-crimson)]">
                        Sostituisci {slot.koName} (KO)
                      </span>
                      <select
                        value={chosen}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPlayerMultiKoSelectionState((prev) => ({
                            scopeKey: playerMultiKoScopeKey,
                            selections: {
                              ...(prev.scopeKey === playerMultiKoScopeKey
                                ? prev.selections
                                : {}),
                              [slot.koRefId]: val,
                            },
                          }));
                        }}
                        className="pr-input min-h-9 text-xs font-semibold"
                      >
                        {slot.candidateRefIds.map((candId) => {
                          const mon = combatantByRefId.get(candId);
                          return (
                            <option key={candId} value={candId}>
                              {mon
                                ? `${mon.nickname} (${mon.currentHp} PS)`
                                : candId}
                            </option>
                          );
                        })}
                        <option value="__none__">Lascia vuoto</option>
                      </select>
                    </label>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={!hasAnyPlayerMultiKoReplacement}
                onClick={() => {
                  const confirmed: PlayerMultiKoConfirmedEntry[] = [];
                  for (const slot of playerMultiKoSlots) {
                    const chosen =
                      effectivePlayerMultiKoSelections[slot.koRefId];
                    if (!chosen || chosen === '__none__') continue;
                    confirmed.push({
                      side: slot.side,
                      koRefId: slot.koRefId,
                      koName: slot.koName,
                      replacementRefId: chosen,
                    });
                  }
                  if (confirmed.length === 0) return;
                  setPlayerMultiKoSelectionState({
                    scopeKey: '',
                    selections: {},
                  });
                  p.onDeployMultiKoReplacements?.(confirmed);
                }}
                className="pr-btn-primary min-h-10 w-full px-3.5 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto"
              >
                <PokeballIcon size={14} className="shrink-0" />
                Manda in campo i sostituti
              </button>
            </div>
          </section>
        )}

      {/* Banner Pivot d'Emergenza (Fuggifuggi / Passoindietro) */}
      {isLocalEmergencyPivot && p.pendingEmergencyPivot && (
        <section
          role="region"
          aria-label="Uscita d'Emergenza"
          className="pr-card-editorial border-2 border-[var(--pr-accent-gold)]/65"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 text-xs text-[var(--pr-text)]">
            <div className="space-y-0.5">
              <p className="font-display text-sm font-extrabold text-[var(--pr-accent-gold)]">
                🏃 Uscita d&apos;Emergenza! {p.pendingEmergencyPivot.fromNickname}{' '}
                è sceso ≤ 50% PS: scegli un sostituto gratuito (Pivot)
              </p>
              {emergencyPivotCandidates.length === 0 && (
                <p className="text-[11px] text-[var(--pr-text-muted)]">
                  Nessun compagno vivo disponibile per il cambio.
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {p.onCompleteEmergencyPivot &&
                emergencyPivotCandidates.map((cand) => (
                  <button
                    key={`player-emerg-pivot-${cand.refId}`}
                    type="button"
                    onClick={() => p.onCompleteEmergencyPivot?.(cand.refId)}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3 py-1.5 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
                  >
                    <PokeballIcon size={13} className="shrink-0" />
                    Manda {cand.pokemon.nickname} ({cand.pokemon.currentHp} PS)
                  </button>
                ))}
              {p.onDismissEmergencyPivot && (
                <button
                  type="button"
                  onClick={p.onDismissEmergencyPivot}
                  className="pr-btn-secondary min-h-9 px-2.5 py-1.5 text-xs"
                >
                  Resta in campo
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Banner rapido KO / Pivot se il pannello SQUADRA è chiuso */}
      {(ownsPivotSource || ownsKoAttacker) &&
        playerMultiKoSlots.length === 0 &&
        panel !== 'team' && (
          <div
            className={`pr-card-editorial border-2 ${
              ownsPivotSource && p.pendingPivotSwitch?.isBatonPass
                ? 'border-[var(--pr-accent-violet)]/65'
                : 'border-[var(--pr-accent-sky)]/65'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-[var(--pr-text)]">
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2 font-bold">
                  <RefreshCw
                    className={`h-4 w-4 shrink-0 ${
                      ownsPivotSource && p.pendingPivotSwitch?.isBatonPass
                        ? 'text-[var(--pr-accent-violet)]'
                        : 'text-[var(--pr-accent-sky)]'
                    }`}
                    aria-hidden="true"
                  />
                  {ownsPivotSource && p.pendingPivotSwitch?.isBatonPass ? (
                    <>
                      <span className="rounded border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/14 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[var(--pr-accent-violet)]">
                        🔄 Staffetta pronta!
                      </span>
                      <span>Chi mandi in campo?</span>
                    </>
                  ) : (
                    <span>
                      {ownsPivotSource && p.pendingPivotSwitch
                        ? `Cambio Pivot (${p.pendingPivotSwitch.moveNameIt}) — Chi mandi in campo?`
                        : `${p.attacker?.nickname ?? 'Il tuo Pokémon'} è KO (0 PS) — Chi mandi in campo?`}
                    </span>
                  )}
                </div>
                {ownsPivotSource && p.pendingPivotSwitch?.isBatonPass && (
                <p className="text-[11px] text-[var(--pr-text-muted)]">
                  {p.pendingPivotSwitch.batonPassSummaryNotes &&
                  p.pendingPivotSwitch.batonPassSummaryNotes.length > 0
                    ? `Trasferisce: ${p.pendingPivotSwitch.batonPassSummaryNotes.join(' • ')}`
                    : 'Trasferisce modificatori e stati compatibili al subentrante.'}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setTeamSide('attacker');
                setPanel('team');
              }}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
            >
              <PokeballIcon size={14} className="shrink-0" />
              Scegli sostituto
            </button>
          </div>
        </div>
      )}

      {/* Fascia centrale: box di dialogo */}
      <section
        aria-label="Dialogo"
        className="pr-card-editorial border-2 border-[var(--pr-border-strong)]"
      >
        <div className="p-4">
          <p
            aria-live="polite"
            className="min-h-[3rem] text-base font-medium leading-snug text-[var(--pr-text)]"
          >
            {message}
          </p>
          {p.ballFetchMsg &&
            p.captureResult &&
            !p.captureResult.caughtPokemon && (
              <div
                role="status"
                className="mt-2 rounded-xl border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/14 px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-gold)]"
              >
                🎾 {p.ballFetchMsg.replace(/^[🐾🎾]\s*/u, '')}
              </div>
            )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {showGlobalReactionButtons && (
              <>
                <button
                  type="button"
                  disabled={isSelectedMoveNeverMiss}
                  onClick={() => p.onReaction('evasion')}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-sky)]/55 bg-[var(--pr-accent-sky)]/14 px-3 text-xs font-bold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/22 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <D6SuccessIcon size={14} className="shrink-0" />
                  Schiva
                </button>
                {p.hasClashMove && (
                  <button
                    type="button"
                    disabled={isSelectedMoveNeverMiss}
                    onClick={() => p.onReaction('clash')}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-violet)]/55 bg-[var(--pr-accent-violet)]/14 px-3 text-xs font-bold text-[var(--pr-accent-violet)] hover:bg-[var(--pr-accent-violet)]/22 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <D6SuccessIcon size={14} className="shrink-0" />
                    Contrasta
                  </button>
                )}
              </>
            )}
            {hasParallelReactionSummary ? (
              <div
                role="status"
                aria-label="Riepilogo reazioni difensori"
                className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-text)]"
              >
                <span className="font-extrabold text-[var(--pr-accent-gold)]">
                  🛡️ Reazioni difensori:{' '}
                  <span className="font-mono-num">
                    {resolvedBatchReactionsCount}/{allBatchReactions.length}
                  </span>{' '}
                  risolte
                </span>
                {allBatchReactions.map((pr) => {
                  const chip = getReactionChipMeta(pr);
                  return (
                    <span
                      key={`chip-${pr.id}`}
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${chip.className}`}
                    >
                      {chip.text}
                    </span>
                  );
                })}
              </div>
            ) : (
              primaryWaitingReaction && (
                <span
                  role="status"
                  className="inline-flex min-h-10 items-center rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/14 px-3 text-xs font-semibold text-[var(--pr-accent-gold)]"
                >
                  ⏳ In attesa della reazione di{' '}
                  {primaryWaitingReaction.permission.waitingForLabel ||
                    'Difensore'}{' '}
                  per {primaryWaitingReaction.prompt.defenderName}...
                </span>
              )
            )}
            {hit &&
              controlsAttacker &&
              (p.onResolveHitOneTap ? (
              <>
                {p.hitResolved ? (
                  <div className="inline-flex flex-wrap items-center gap-2">
                    <span className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/55 bg-[var(--pr-accent-emerald)]/14 px-3 text-xs font-extrabold text-[var(--pr-accent-emerald)]">
                      ✅ Colpo risolto
                    </span>
                    {p.onUnlockHitResolved && (
                      <button
                        type="button"
                        onClick={p.onUnlockHitResolved}
                        className="min-h-9 px-1.5 text-xs font-semibold text-[var(--pr-text-muted)] underline hover:text-[var(--pr-text)]"
                      >
                        Riapplica / Sblocca
                      </button>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={p.reactionResult?.succeeded ?? false}
                    onClick={p.onResolveHitOneTap}
                    className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3.5 text-xs font-extrabold shadow-sm transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 ${
                      isSupportOrZeroPowerMove
                        ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                        : 'bg-[var(--pr-accent-crimson)] text-white'
                    }`}
                  >
                    <D6SuccessIcon size={14} className="shrink-0" />
                    {p.reactionResult?.succeeded
                      ? 'Attacco evitato dalla Reazione'
                      : isSupportOrZeroPowerMove
                        ? '✨ Risolvi Mossa'
                        : '⚡ Risolvi Colpo'}
                  </button>
                )}
                {p.hitChecklist && p.onChangeHitChecklist && (
                  <button
                    type="button"
                    onClick={() =>
                      setHitExceptionsOpenScope((prev) =>
                        prev === hitExceptionsScopeKey
                          ? null
                          : hitExceptionsScopeKey,
                      )
                    }
                    aria-expanded={showHitExceptions}
                    className="pr-btn-secondary min-h-10 px-2.5 py-1.5 text-xs"
                  >
                    ⚙️ Eccezioni {showHitExceptions ? '▴' : '▾'}
                  </button>
                )}
              </>
            ) : (
              <>
                {canApplyDamage && p.damageResult && (
                  <button
                    type="button"
                    onClick={p.onApplyDamage}
                    className="pr-btn-primary min-h-10 px-3 py-1.5 text-xs"
                  >
                    Applica{' '}
                    <span className="font-mono-num">
                      {p.damageResult.finalDamage}
                    </span>{' '}
                    danni
                  </button>
                )}
                {canApplyEffects && (
                  <button
                    type="button"
                    onClick={p.onApplyEffects}
                    className="min-h-10 rounded-lg border-2 border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/18 px-3 text-xs font-extrabold text-[var(--pr-text)] hover:bg-[var(--pr-accent-gold)]/28"
                  >
                    Applica effetti
                  </button>
                )}
              </>
            ))}
            {p.captureResult?.caughtPokemon && (
              <button
                type="button"
                disabled={isAddingCaught || Boolean(p.addedCaughtMsg)}
                onClick={() => void handleAddCaughtClick()}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <PokeballIcon size={14} className="shrink-0" />
                {p.addedCaughtMsg
                  ? 'Aggiunto alla squadra'
                  : isAddingCaught
                    ? 'Aggiunta in corso...'
                    : 'Aggiungi alla squadra'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (historyRef.current && !historyRef.current.open) {
                  historyRef.current.showModal();
                }
              }}
              className="pr-btn-secondary ml-auto min-h-10 px-3 py-1.5 text-xs"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              Cronologia &amp; Dadi
            </button>
          </div>

          {/* Mini-Checklist Eccezioni (chiusa di default) */}
          {hit &&
            controlsAttacker &&
            showHitExceptions &&
            p.hitChecklist &&
            p.onChangeHitChecklist && (
              <div className="pr-panel-inset mt-2.5 space-y-1.5 p-3 text-xs text-[var(--pr-text)]">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={p.hitChecklist.applyDamageAndRecoil}
                    onChange={(e) =>
                      p.onChangeHitChecklist?.({
                        applyDamageAndRecoil: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                  />
                  <span>
                    Danno netto (Vigore/Focalnastro), contraccolpo &amp;
                    Assorbisfera
                  </span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={p.hitChecklist.applyMoveEffectsAndChance}
                    onChange={(e) =>
                      p.onChangeHitChecklist?.({
                        applyMoveEffectsAndChance: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                  />
                  <span>
                    Stato garantito, Dadi Opp., Tentennamento/Intrappolato/Ricarica,
                    cure &amp; stat
                  </span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={p.hitChecklist.applyFieldDrainAndPivot}
                    onChange={(e) =>
                      p.onChangeHitChecklist?.({
                        applyFieldDrainAndPivot: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                  />
                  <span>
                    Meteo, Campo, Schermi, Trappole, Drain/Conchinella &amp;
                    cambio Pivot
                  </span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={p.hitChecklist.spendWillPoint}
                    onChange={(e) =>
                      p.onChangeHitChecklist?.({
                        spendWillPoint: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                  />
                  <span>Spesa −1 PV per mosse con costo PV</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={p.hitChecklist.applyContactAndBerries}
                    onChange={(e) =>
                      p.onChangeHitChecklist?.({
                        applyContactAndBerries: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                  />
                  <span>
                    Contatto reale (Bitorzolelmo, Cartavetro, Corpodifuoco,
                    Statico…), Arroganza &amp; Bacche
                  </span>
                </label>
              </div>
            )}

          {/* Azioni manuali singole residue in dettaglio secondario */}
          {hit &&
            controlsAttacker &&
            p.onResolveHitOneTap &&
            (canApplyDamage || canApplyEffects) && (
              <details className="pr-panel-inset mt-2 px-3 py-1.5 text-xs text-[var(--pr-text-muted)]">
                <summary className="cursor-pointer font-semibold text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]">
                  Azioni manuali singole
                </summary>
                <div className="mt-2 flex flex-wrap items-center gap-2 pb-1">
                  {canApplyDamage && p.damageResult && (
                    <button
                      type="button"
                      onClick={p.onApplyDamage}
                      className="pr-btn-primary min-h-9 px-3 py-1 text-xs"
                    >
                      Applica solo {p.damageResult.finalDamage} danni
                    </button>
                  )}
                  {canApplyEffects && (
                    <button
                      type="button"
                      onClick={p.onApplyEffects}
                      className="min-h-9 rounded-lg border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-accent-gold)]/16 px-3 text-xs font-bold text-[var(--pr-text)] hover:bg-[var(--pr-accent-gold)]/24"
                    >
                      Applica solo effetti
                    </button>
                  )}
                </div>
              </details>
            )}
          {p.addedCaughtMsg && (
            <div
              role="status"
              className={`mt-2.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
                p.addedCaughtMsg.includes('Box PC')
                  ? 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/14 text-[var(--pr-accent-sky)]'
                  : 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/14 text-[var(--pr-accent-emerald)]'
              }`}
            >
              {p.addedCaughtMsg}
            </div>
          )}
        </div>
      </section>

      {/* Banner 1-tocco Tentennamento / Ricarica e pulsante assistito Concludi Turno */}
      {canAdvanceTurn && activeTurnEntry && (
        <div className="space-y-2">
          {activeTurnBlockingLabel && p.onConsumeBlockingStatusAndAdvance && (
            <button
              type="button"
              onClick={p.onConsumeBlockingStatusAndAdvance}
              className="pr-card-editorial flex min-h-12 w-full items-center justify-between gap-2 border-2 border-[var(--pr-accent-crimson)]/70 px-4 py-2.5 text-left text-xs font-extrabold text-[var(--pr-accent-crimson)] transition-colors hover:bg-[var(--pr-surface-hover)]"
            >
              <span>
                ⚡ {activeTurnEntry.displayName} non può agire (
                {activeTurnBlockingLabel}) → Consuma stato e passa turno
              </span>
              <SkipForward className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          )}

          {p.onCompleteTurn &&
            !(Boolean(nextTurnPreview?.shouldEndRound) && isLiveNonMaster) && (
              <button
              type="button"
              onClick={p.onCompleteTurn}
              className={`font-display flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-extrabold transition-opacity hover:opacity-90 ${
                p.hitResolved || nextTurnPreview?.shouldEndRound
                  ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)] ring-2 ring-[var(--pr-accent-emerald)]/40 shadow-sm'
                  : 'bg-[var(--pr-accent-sky)] text-white'
              }`}
            >
              <SkipForward className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {nextTurnPreview?.shouldEndRound
                  ? `Chiudi Round ${turnTracker?.round ?? p.arena.round} → Round ${(turnTracker?.round ?? p.arena.round) + 1}`
                  : `Concludi Turno → ${nextTurnCombatantName ?? 'Prossimo Combattente'}`}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Finestra di Reazione Automatica Live 1-tocco (parallela, non bloccante) */}
      {evaluatedPendingReactions.length > 0 && (
        <div className="space-y-2.5">
          {evaluatedPendingReactions.map(({ prompt, permission }) => {
            const succText = prompt.isNeverMiss
              ? 'colpo sicuro'
              : `${prompt.accuracySuccesses} ${
                  prompt.accuracySuccesses === 1 ? 'successo' : 'successi'
                }`;
            const succShortText = prompt.isNeverMiss
              ? 'colpo sicuro'
              : `${prompt.accuracySuccesses} succ.`;

            if (!permission.canRespond) {
              return (
                <div
                  key={`pending-react-wait-${prompt.id}`}
                  role="status"
                  aria-label={`In attesa della reazione per ${prompt.defenderName}`}
                  className="pr-card flex items-start gap-2 border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3.5 py-2.5 text-xs text-[var(--pr-text-muted)]"
                >
                  <span aria-hidden="true" className="shrink-0">
                    ⏳
                  </span>
                  <p className="leading-snug">
                    <strong className="font-semibold text-[var(--pr-text)]">
                      Attacco dichiarato ({prompt.moveName} · {succShortText})
                    </strong>{' '}
                    — In attesa della reazione di{' '}
                    <strong className="font-semibold text-[var(--pr-text)]">
                      {permission.waitingForLabel || 'Difensore'}
                    </strong>{' '}
                    per{' '}
                    <strong className="font-semibold text-[var(--pr-text)]">
                      {prompt.defenderName}
                    </strong>
                    ...
                  </p>
                </div>
              );
            }

            const defTurnEntry = turnTracker?.active
              ? (turnTracker.entries.find(
                  (e) => e.refId === prompt.defenderRefId,
                ) ?? null)
              : null;
            const defActionsUsed = defTurnEntry?.actionsUsed ?? 0;
            const nextDefAction = defTurnEntry
              ? getNextActionNumberForEntry(defTurnEntry)
              : prompt.defenderRefId === p.defenderRefId
                ? p.arena.defenderActionNumber
                : 1;
            const defPenalty = Math.max(0, nextDefAction - 1);
            const promptMove = p.data.movesMap[prompt.moveId] ?? p.selectedMove;
            const promptDefender =
              combatantByRefId.get(prompt.defenderRefId) ?? null;
            const defenderHasOffensiveMove = promptDefender
              ? promptDefender.knownMoveIds.some((moveId) => {
                  const mv = p.data.movesMap[moveId];
                  return Boolean(mv && mv.category !== 'Support');
                })
              : false;
            const canClashPending =
              defenderHasOffensiveMove &&
              promptMove?.category !== 'Support' &&
              !prompt.isNeverMiss;
            const reactionMoves = p.onResolvePendingReactionById
              ? getDefenderReactionMovesForPrompt(prompt)
              : pendingDefenderReactionMoves;
            const redirectedFromName = prompt.redirectedFromRefId
              ? (combatantByRefId.get(prompt.redirectedFromRefId)?.nickname ??
                prompt.redirectedFromRefId)
              : null;
            const useById = Boolean(p.onResolvePendingReactionById);

            return (
              <section
                key={`pending-react-card-${prompt.id}`}
                role="region"
                aria-label={`Finestra di Reazione Live per ${prompt.defenderName}`}
                className="pr-card-editorial border-2 border-[var(--pr-accent-crimson)]/75"
              >
                <div className="space-y-3 p-3.5 text-[var(--pr-text)]">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-md bg-[var(--pr-accent-crimson)] px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-white">
                        🛡️ TOCCA A TE REAGIRE!
                      </span>
                      {permission.isMasterOverride && (
                        <span className="rounded-md border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]">
                          Override Master ({permission.waitingForLabel})
                        </span>
                      )}
                    </div>
                    <p className="font-display text-sm font-extrabold leading-snug text-[var(--pr-text)]">
                      {prompt.defenderName} sotto attacco da{' '}
                      {prompt.attackerName} con {prompt.moveName} · {succText}
                    </p>
                    {redirectedFromName && (
                      <p className="text-[11px] font-bold text-[var(--pr-accent-gold)]">
                        🔀 Rediretto da {redirectedFromName}
                      </p>
                    )}
                    <p className="font-mono-num text-[11px] font-semibold text-[var(--pr-text-muted)]">
                      Azioni nel Round: {defActionsUsed}/
                      {SOFT_MAX_ACTIONS_PER_ROUND}
                      {defPenalty > 0
                        ? ` • Penalità reazione: −${defPenalty}d6`
                        : ' • Nessuna penalità dadi'}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                    <button
                      type="button"
                      disabled={Boolean(prompt.isNeverMiss)}
                      onClick={() =>
                        useById
                          ? p.onResolvePendingReactionById?.(prompt, 'dodge')
                          : p.onReaction('evasion')
                      }
                      className="flex min-h-12 flex-col items-center justify-center rounded-xl bg-[var(--pr-accent-sky)] px-4 py-2 text-sm font-extrabold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <D6SuccessIcon size={15} className="shrink-0" />
                        Schiva
                      </span>
                      {prompt.isNeverMiss && (
                        <span className="text-[10px] font-bold opacity-90">
                          Infallibile
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={!canClashPending}
                      onClick={() =>
                        useById
                          ? p.onResolvePendingReactionById?.(prompt, 'clash')
                          : p.onReaction('clash')
                      }
                      className="flex min-h-12 flex-col items-center justify-center rounded-xl border-2 border-[var(--pr-accent-violet)]/70 bg-[var(--pr-accent-violet)]/16 px-4 py-2 text-sm font-extrabold text-[var(--pr-accent-violet)] transition-colors hover:bg-[var(--pr-accent-violet)]/24 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <D6SuccessIcon size={15} className="shrink-0" />
                        Contrasta
                      </span>
                    </button>

                    {reactionMoves.map((entry) => (
                      <button
                        key={`live-react-${prompt.id}-${entry.move.id}`}
                        type="button"
                        disabled={Boolean(entry.targetImmune)}
                        title={entry.immuneReason}
                        onClick={() =>
                          useById
                            ? p.onResolvePendingReactionById?.(
                                prompt,
                                'reaction_move',
                                entry.move,
                              )
                            : p.onUseReactionMove('defender', entry.move)
                        }
                        className={`flex min-h-12 flex-col items-center justify-center rounded-xl border-2 px-3.5 py-2 text-xs font-extrabold transition-colors ${
                          entry.targetImmune
                            ? 'cursor-not-allowed border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] opacity-65'
                            : 'border-[var(--pr-accent-teal)]/70 bg-[var(--pr-accent-teal)]/14 text-[var(--pr-accent-teal)] hover:bg-[var(--pr-accent-teal)]/22'
                        }`}
                      >
                        <span className="flex flex-wrap items-center justify-center gap-1">
                          <MoveCategoryIcon
                            category={entry.move.category}
                            size={13}
                            className="shrink-0"
                          />
                          <span>{entry.move.nameIt}</span>
                          {entry.priorityTag && (
                            <span className="rounded border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/14 px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet)]">
                              [{entry.priorityTag}]
                            </span>
                          )}
                        </span>
                        <span className="text-[10px] font-semibold text-[var(--pr-text-muted)]">
                          {entry.targetImmune
                            ? 'Buio immune a Burla'
                            : entry.move.reaction
                              ? `Reazione ${entry.move.reaction}`
                              : entry.move.lateReaction
                                ? `Tardiva ${entry.move.lateReaction}`
                                : 'Reazione 1'}
                        </span>
                      </button>
                    ))}

                    {(useById || p.onResolvePendingReactionTakeHit) && (
                      <button
                        type="button"
                        onClick={() =>
                          useById
                            ? p.onResolvePendingReactionById?.(
                                prompt,
                                'take_hit',
                              )
                            : p.onResolvePendingReactionTakeHit?.()
                        }
                        className="flex min-h-12 flex-col items-center justify-center rounded-xl border-2 border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-4 py-2 text-sm font-bold text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
                      >
                        <span>💥 Incassa</span>
                        <span className="text-[10px] font-normal text-[var(--pr-text-muted)]">
                          0 azioni
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Mini-card riepilogativa post-colpo multi-bersaglio */}
      {p.lastMultiTargetSummary &&
        (p.lastMultiTargetSummary.rows.length > 0 ||
          p.lastMultiTargetSummary.redirectionNote) && (
          <section
            role="status"
            aria-label="Riepilogo colpo multi-bersaglio"
            className="pr-card-editorial border border-[var(--pr-accent-emerald)]/55"
          >
            <div className="space-y-2 p-3 text-xs text-[var(--pr-text)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-display font-extrabold text-[var(--pr-accent-emerald)]">
                  📊 Esito {p.lastMultiTargetSummary.moveName}
                </p>
                {p.lastMultiTargetSummary.moxieGain > 0 && (
                  <span className="rounded-md border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/15 px-2 py-0.5 text-[10px] font-black text-[var(--pr-accent-gold)]">
                    🔥 Arroganza +{p.lastMultiTargetSummary.moxieGain} Forza!
                  </span>
                )}
              </div>
              {p.lastMultiTargetSummary.redirectionNote && (
                <p className="text-[11px] font-semibold text-[var(--pr-accent-gold)]">
                  {p.lastMultiTargetSummary.redirectionNote}
                </p>
              )}
              {p.lastMultiTargetSummary.rows.length > 0 && (
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {p.lastMultiTargetSummary.rows.map((row) => (
                    <div
                      key={`p-mts-${row.targetRefId}`}
                      className={`flex flex-wrap items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                        row.isKo
                          ? 'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/12'
                          : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate font-bold text-[var(--pr-text)]">
                          {row.targetName}
                        </span>
                        {row.effectivenessLabel && !hideCombatBreakdownDetails && (
                          <span
                            className={`rounded px-1 py-0.5 text-[9px] font-bold ${
                              row.effectivenessClass ??
                              'border border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                            }`}
                          >
                            {row.effectivenessLabel}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="font-mono-num font-semibold text-[var(--pr-text)]">
                          {row.outcomeText}
                        </span>
                        {row.badgeText && (
                          <span className="rounded border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-accent-teal)]/14 px-1.5 py-0.5 text-[9px] font-bold text-[var(--pr-accent-teal)]">
                            {row.badgeText}
                          </span>
                        )}
                        {row.isKo && (
                          <span className="rounded bg-[var(--pr-accent-crimson)] px-1.5 py-0.5 text-[9px] font-black text-white">
                            💀 KO!
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

      {/* Banner 1-tocco Mossa a 2 Turni pronta (Turno 2/2) */}
      {attackerPendingTwoTurn && p.attacker && (
        <section
          role="region"
          aria-label="Mossa a 2 turni pronta"
          className={`pr-card-editorial border-2 ${
            attackerIsOutOfRange
              ? 'border-[var(--pr-accent-sky)]/70'
              : 'border-[var(--pr-accent-gold)]/70'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-[var(--pr-text)]">
            <div
              className={`font-display text-sm font-extrabold ${
                attackerIsOutOfRange
                  ? 'text-[var(--pr-accent-sky)]'
                  : 'text-[var(--pr-accent-gold)]'
              }`}
            >
              {attackerIsOutOfRange ? '🕳️' : '⚡'} {p.attacker.nickname} è
              pronto:{' '}
              <span className="underline">
                {attackerPendingTwoTurn.moveNameIt}
              </span>{' '}
              (Turno 2/2)
            </div>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              {p.onReleaseTwoTurnMove &&
                (() => {
                  const pendingTwoTurnMove =
                    p.data.movesMap[attackerPendingTwoTurn.moveId];
                  const twoTurnNeedsTarget = pendingTwoTurnMove
                    ? moveRequiresTarget(pendingTwoTurnMove)
                    : true;
                  const canReleaseTwoTurn = Boolean(
                    !isAttackerKo && (!twoTurnNeedsTarget || hasValidTarget),
                  );
                  return (
                    <button
                      type="button"
                      disabled={!canReleaseTwoTurn}
                      title={
                        !canReleaseTwoTurn
                          ? isAttackerKo
                            ? 'Il Pokémon è KO'
                            : 'Seleziona un bersaglio valido'
                          : undefined
                      }
                      onClick={() => {
                        setRolledMoveMeta({ resultKey: null, moveLabel: '' });
                        p.onReleaseTwoTurnMove?.();
                        setPanel(null);
                      }}
                      className="pr-btn-primary min-h-11 flex-1 px-3.5 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-45 sm:flex-none"
                    >
                      <D6SuccessIcon size={14} className="shrink-0" />
                      Rilascia {attackerPendingTwoTurn.moveNameIt}!
                    </button>
                  );
                })()}
              {p.onCancelTwoTurnMove && (
                <button
                  type="button"
                  onClick={p.onCancelTwoTurnMove}
                  className="pr-btn-secondary min-h-11 px-3 py-2 text-xs"
                >
                  Annulla carica
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Fascia bassa: menu azioni */}
      <section aria-label="Menu azioni" className="space-y-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <button
            type="button"
            aria-expanded={panel === 'fight'}
            onClick={() => togglePanel('fight')}
            className={`col-span-2 sm:col-span-1 ${menuBtn(
              'fight',
              'border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)] text-white',
            )}`}
          >
            <Swords
              className={`h-4 w-4 shrink-0 ${panel === 'fight' ? 'text-white' : 'text-[var(--pr-accent-crimson)]'}`}
              aria-hidden="true"
            />
            LOTTA
          </button>
          <button
            type="button"
            aria-expanded={panel === 'bag'}
            onClick={() => {
              setBagFeedbackState(null);
              togglePanel('bag');
            }}
            className={menuBtn(
              'bag',
              'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/20 text-[var(--pr-text)] ring-2 ring-[var(--pr-accent-gold)]/40',
            )}
          >
            <Backpack
              className="h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
              aria-hidden="true"
            />
            BORSA
          </button>
          <button
            type="button"
            aria-expanded={panel === 'capture'}
            onClick={() => togglePanel('capture')}
            className={menuBtn(
              'capture',
              'border-[var(--pr-accent-sky)] bg-[var(--pr-accent-sky)] text-white',
            )}
          >
            <PokeballIcon
              size={16}
              className={`shrink-0 ${panel === 'capture' ? 'text-white' : 'text-[var(--pr-accent-sky)]'}`}
            />
            CATTURA
          </button>
          <button
            type="button"
            aria-expanded={panel === 'team'}
            onClick={() => togglePanel('team')}
            className={`${menuBtn(
              'team',
              'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]',
            )} ${
              (ownsPivotSource || ownsKoAttacker) &&
              playerMultiKoSlots.length === 0 &&
              panel !== 'team'
                ? 'ring-2 ring-[var(--pr-accent-emerald)]/75'
                : ''
            }`}
          >
            <PokeballIcon
              size={16}
              className={`shrink-0 ${panel === 'team' ? 'text-[var(--pr-on-emerald)]' : 'text-[var(--pr-accent-emerald)]'}`}
            />
            SQUADRA
            {ownsPivotSource && playerMultiKoSlots.length === 0 && (
              <span className="rounded bg-[var(--pr-accent-sky)] px-1 py-0.5 text-[9px] font-black text-white">
                PIVOT
              </span>
            )}
            {!ownsPivotSource &&
              ownsKoAttacker &&
              playerMultiKoSlots.length === 0 && (
                <span className="rounded bg-[var(--pr-accent-crimson)] px-1 py-0.5 text-[9px] font-black text-white">
                  KO
                </span>
              )}
          </button>
          <button
            type="button"
            aria-expanded={panel === 'actions'}
            onClick={() => togglePanel('actions')}
            className={menuBtn(
              'actions',
              'border-[var(--pr-accent-teal)] bg-[var(--pr-accent-teal)] text-white',
            )}
          >
            <D6SuccessIcon
              size={16}
              className={`shrink-0 ${panel === 'actions' ? 'text-white' : 'text-[var(--pr-accent-teal)]'}`}
            />
            AZIONI
          </button>
        </div>

        {panel === 'fight' && (
          <div className="pr-card space-y-3 p-3">
            {p.isLive && !controlsAttacker ? (
              <p className="text-sm text-[var(--pr-text-muted)]">
                In attesa: non controlli il Pokémon attualmente in azione.
              </p>
            ) : !p.attacker ? (
              <p className="text-sm text-[var(--pr-text-muted)]">
                Scegli un Pokémon in campo con SQUADRA.
              </p>
            ) : moves.length === 0 ? (
              <p className="text-sm text-[var(--pr-text-muted)]">
                Questo Pokémon non conosce nessuna mossa.
              </p>
            ) : (
              <>
                {/* Barra Trasformazioni Contestuali (solo disponibili o attive) */}
                {availTransforms &&
                  (() => {
                    const isMegaActive = attackerTransform?.kind === 'mega';
                    const isTeraActive =
                      attackerTransform?.kind === 'terastallize';
                    const showMega = isMegaActive || availTransforms.mega.available;
                    const showZ = availTransforms.zMove.available;
                    const showDyna =
                      isAttackerDynamax || availTransforms.dynamax.available;
                    const showTera =
                      isTeraActive || availTransforms.terastallize.available;
                    const showMorpho = availTransforms.morphosynchro.unlocked;

                    if (
                      !showMega &&
                      !showZ &&
                      !showDyna &&
                      !showTera &&
                      !showMorpho
                    ) {
                      return null;
                    }

                    const freeTransform = Boolean(
                      p.masterBattleOptions.allowFreeTransformations,
                    );
                    const teraType = availTransforms.terastallize.teraType;
                    const teraLabel =
                      p.data.typeChart[teraType]?.nameIt ?? teraType;
                    const activeTeraLabel = attackerTransform?.teraType
                      ? (p.data.typeChart[attackerTransform.teraType]?.nameIt ??
                        attackerTransform.teraType)
                      : teraLabel;

                    return (
                      <div
                        aria-label="Trasformazioni disponibili"
                        className="pr-panel-inset flex flex-wrap items-center gap-1.5 border-[var(--pr-accent-violet)]/40 p-2"
                      >
                        {showMega &&
                          (isMegaActive ? (
                            <>
                              <span className="rounded-lg border border-[var(--pr-accent-violet)]/60 bg-[var(--pr-accent-violet)]/16 px-2 py-1 text-[11px] font-extrabold text-[var(--pr-accent-violet)]">
                                Mega Attiva
                              </span>
                              <button
                                type="button"
                                onClick={p.onMaintainMega}
                                className="min-h-8 rounded-lg border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/12 px-2 text-[11px] font-bold text-[var(--pr-accent-violet)] hover:bg-[var(--pr-accent-violet)]/22"
                              >
                                Mantieni (−1)
                              </button>
                              <button
                                type="button"
                                onClick={p.onEndTransform}
                                className="pr-btn-secondary min-h-8 px-2 py-1 text-[11px]"
                              >
                                Termina
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={p.onActivateMega}
                              className="min-h-9 rounded-lg border border-[var(--pr-accent-violet)]/60 bg-[var(--pr-accent-violet)]/15 px-2.5 text-xs font-extrabold text-[var(--pr-accent-violet)] hover:bg-[var(--pr-accent-violet)]/24"
                            >
                              Megaevolvi
                              {!freeTransform && (
                                <span className="ml-1 font-mono-num text-[10px] opacity-85">
                                  ({availTransforms.mega.chargesRemaining})
                                </span>
                              )}
                            </button>
                          ))}

                        {showZ && (
                          <button
                            type="button"
                            aria-pressed={p.useZMoveNext}
                            onClick={() => {
                              const next = !p.useZMoveNext;
                              p.onToggleZMove(next);
                              if (
                                next &&
                                availTransforms.zMove.compatibleZMoveIds
                                  .length > 0 &&
                                !availTransforms.zMove.compatibleZMoveIds.includes(
                                  p.activeMoveId,
                                )
                              ) {
                                p.onSelectMove(
                                  availTransforms.zMove.compatibleZMoveIds[0],
                                );
                              }
                            }}
                            className={`min-h-9 rounded-lg border-2 px-2.5 text-xs font-extrabold transition-colors ${
                              p.useZMoveNext
                                ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/22 text-[var(--pr-text)] ring-2 ring-[var(--pr-accent-gold)]/45'
                                : 'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/12 text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/20'
                            }`}
                          >
                            Mossa Z{' '}
                            {p.useZMoveNext
                              ? 'ATTIVA'
                              : `(+3d • max ${getZMoveMaxEffects(p.attacker.rank)} eff.)`}
                          </button>
                        )}

                        {showDyna &&
                          (isAttackerDynamax ? (
                            <span className="rounded-lg border border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-accent-crimson)]/16 px-2.5 py-1 text-[11px] font-extrabold text-[var(--pr-accent-crimson)]">
                              {isAttackerGigamax ? 'GIGAMAX' : 'DYNAMAX'}
                              {attackerTransform?.roundsRemaining
                                ? ` • ${attackerTransform.roundsRemaining}R`
                                : ''}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                p.onActivateDynamax(
                                  availTransforms.dynamax.isGigamax,
                                )
                              }
                              className="min-h-9 rounded-lg border border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-accent-crimson)]/14 px-2.5 text-xs font-extrabold text-[var(--pr-accent-crimson)] hover:bg-[var(--pr-accent-crimson)]/22"
                            >
                              {availTransforms.dynamax.isGigamax
                                ? 'Gigamax (3R)'
                                : 'Dynamax (3R)'}
                            </button>
                          ))}

                        {showTera &&
                          (isTeraActive ? (
                            <span className="rounded-lg border border-[var(--pr-accent-sky)]/60 bg-[var(--pr-accent-sky)]/16 px-2.5 py-1 text-[11px] font-extrabold text-[var(--pr-accent-sky)]">
                              Tera {activeTeraLabel}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => p.onActivateTera(teraType)}
                              className="min-h-9 rounded-lg border border-[var(--pr-accent-sky)]/60 bg-[var(--pr-accent-sky)]/14 px-2.5 text-xs font-extrabold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/22"
                            >
                              Teracristal ({teraLabel})
                            </button>
                          ))}

                        {showMorpho && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/14 px-2 py-1 text-[11px] font-bold text-[var(--pr-accent-emerald)]">
                              Morfosintonia Lv.
                              <span className="font-mono-num">
                                {availTransforms.morphosynchro.level}
                              </span>
                            </span>
                            {availTransforms.morphosynchro.level >= 2 &&
                              p.attacker.statuses.length > 0 && (
                                <button
                                  type="button"
                                  onClick={p.onMorphosynchroCure}
                                  className="min-h-8 rounded-lg bg-[var(--pr-accent-emerald)] px-2 text-[11px] font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
                                >
                                  Rimuovi Stato
                                </button>
                              )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                <ul className="grid max-h-80 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {moves.map((id) => {
                    const mv = p.data.movesMap[id];
                    if (!mv) return null;
                    const effectiveMoveType = getEffectiveMoveType(
                      mv,
                      p.activeWeather,
                    );
                    const color =
                      p.data.typeChart[effectiveMoveType]?.color ?? '#94a3b8';
                    const selected = id === p.activeMoveId;

                    const dynaMap = isAttackerDynamax
                      ? mapMoveToDynamaxMove(mv, isAttackerGigamax)
                      : null;
                    const moveTitle = dynaMap ? dynaMap.dynamaxNameIt : mv.nameIt;

                    const isZCompatible = Boolean(
                      p.useZMoveNext &&
                        availTransforms?.zMove.available &&
                        availTransforms.zMove.compatibleZMoveIds.includes(id),
                    );
                    const isZDimmed = Boolean(
                      p.useZMoveNext &&
                        availTransforms?.zMove.available &&
                        !isZCompatible,
                    );

                    const effMoveFlags = getEffectiveMoveFlags(mv);
                    const effDefenderTypes =
                      p.defender && p.defenderSpecies
                        ? resolveEffectivePokemonTypes(
                            p.defender,
                            p.defenderSpecies,
                            allSpecies,
                            p.data.speciesMap,
                            p.battlefield.defenderTransform,
                          )
                        : undefined;
                    const eff =
                      p.defender &&
                      p.defenderSpecies &&
                      !p.masterBattleOptions.hideMoveEffectiveness
                        ? getMoveEffectivenessPreview(
                            {
                              ...mv,
                              isSound: effMoveFlags.isSound,
                              isWind: effMoveFlags.isWind,
                            },
                            p.defender,
                            {
                              types: toSpeciesTypes(
                                effDefenderTypes,
                                p.defenderSpecies.types,
                              ),
                            },
                            p.data.typeChart,
                            {
                              defenderTransform: p.battlefield.defenderTransform,
                              attackerAbilityId:
                                p.attacker?.volatileAbilityId ??
                                p.attacker?.abilityId,
                              weather: p.activeWeather,
                            },
                          )
                        : null;

                    const moveWarnings = p.attacker
                      ? getHeldItemWarnings(p.attacker, mv, p.data.itemsMap)
                      : [];
                    const isChoiceOther = Boolean(
                      p.attacker?.choiceLockedMoveId &&
                        p.attacker.choiceLockedMoveId !== mv.id,
                    );
                    const isAssaultVestBlocked =
                      mv.category === 'Support' &&
                      moveWarnings.some((w) => w.includes('Corpetto Assalto'));
                    const oorCheck =
                      p.defender?.outOfRange && mv.category !== 'Support'
                        ? checkOutOfRangeIntangibility(p.defender, mv, {
                            attacker: p.attacker ?? undefined,
                            attackerAbilityId:
                              p.attacker?.volatileAbilityId ??
                              p.attacker?.abilityId,
                          })
                        : null;

                    return (
                      <li key={id}>
                        <button
                          type="button"
                          aria-pressed={selected}
                          onClick={() => {
                            if (p.useZMoveNext && !isZCompatible) {
                              p.onToggleZMove(false);
                            }
                            p.onSelectMove(id);
                          }}
                          style={{
                            borderColor: isZCompatible
                              ? 'var(--pr-accent-gold)'
                              : selected
                                ? color
                                : `color-mix(in oklab, ${color} 55%, var(--pr-border))`,
                            backgroundColor: selected
                              ? `color-mix(in oklab, ${color} 22%, var(--pr-surface))`
                              : `color-mix(in oklab, ${color} 8%, var(--pr-surface))`,
                          }}
                          className={`flex min-h-16 w-full flex-col items-start justify-center gap-1 rounded-xl border-2 px-2.5 py-2 text-left transition-all ${
                            isZCompatible
                              ? 'ring-2 ring-[var(--pr-accent-gold)]/55'
                              : selected
                                ? 'shadow-sm'
                                : ''
                          } ${isZDimmed ? 'opacity-50' : ''}`}
                        >
                          <div className="flex w-full items-center justify-between gap-1.5">
                            <span className="font-display inline-flex min-w-0 items-center gap-1.5 truncate text-sm font-bold text-[var(--pr-text)]">
                              <MoveCategoryIcon
                                category={mv.category}
                                size={15}
                                className="shrink-0 text-[var(--pr-text-muted)]"
                                title={CATEGORY_LABEL[mv.category] ?? mv.category}
                              />
                              <span className="truncate">{moveTitle}</span>
                            </span>
                            <div className="flex shrink-0 items-center gap-1">
                              {mv.costsWillPoint && (
                                <span
                                  title="Costa 1 Punto Volontà"
                                  className="inline-flex items-center gap-0.5 rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/14 px-1 py-0.5 font-mono-num text-[9px] font-extrabold text-[var(--pr-accent-violet)]"
                                >
                                  <WillShieldIcon size={10} className="shrink-0" />
                                  −1
                                </span>
                              )}
                              {isZCompatible && (
                                <span className="rounded bg-[var(--pr-accent-gold)] px-1 py-0.5 text-[9px] font-black text-[#141923]">
                                  Z
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex w-full flex-wrap items-center gap-1.5 text-[11px] text-[var(--pr-text-muted)]">
                            <TypeBadge
                              type={effectiveMoveType}
                              typeChart={p.data.typeChart}
                              size="sm"
                            />
                            <span className="font-mono-num font-semibold text-[var(--pr-text)]">
                              {dynaMap
                                ? dynaMap.isBarrier
                                  ? `Barriera (${mv.nameIt})`
                                  : `Pot ${mv.power}+2d`
                                : mv.category === 'Support'
                                  ? CATEGORY_LABEL[mv.category] ?? mv.category
                                  : `Pot ${mv.power}`}
                            </span>
                            {mv.neverMiss ? (
                              <span className="font-mono-num text-[10px] font-semibold text-[var(--pr-accent-sky)]">
                                • Infallibile
                              </span>
                            ) : mv.lowAccuracy ? (
                              <span className="font-mono-num text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                                • Prec −{mv.lowAccuracy}
                              </span>
                            ) : null}
                          </div>
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            {eff && eff.tag === 'super' && (
                              <span className="rounded border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald)]">
                                {eff.multiplier >= 4
                                  ? 'Superefficace ×4'
                                  : 'Superefficace ×2'}
                              </span>
                            )}
                            {eff && eff.tag === 'not_very' && (
                              <span className="rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]">
                                {eff.multiplier <= 0.25
                                  ? 'Non molto efficace ¼'
                                  : 'Non molto efficace ½'}
                              </span>
                            )}
                            {eff && eff.tag === 'immune' && (
                              <span
                                title={eff.labelIt}
                                className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text-muted)]"
                              >
                                {eff.labelIt.startsWith('Immune (')
                                  ? `${eff.labelIt} ×0`
                                  : 'Inefficace ×0'}
                              </span>
                            )}
                            {oorCheck && !oorCheck.canHit && (
                              <span className="rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]">
                                🕳️ Fuori Tiro
                              </span>
                            )}
                            {oorCheck && oorCheck.canHit && (
                              <span className="rounded border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald)]">
                                ✅ Colpisce Fuori Tiro
                              </span>
                            )}
                            {isChoiceOther && (
                              <span
                                title={moveWarnings.join(' ')}
                                className="rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/14 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)]"
                              >
                                Strumento Scelta
                              </span>
                            )}
                            {isAssaultVestBlocked && (
                              <span
                                title={moveWarnings.join(' ')}
                                className="rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/14 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)]"
                              >
                                Corpetto Assalto
                              </span>
                            )}
                            {(() => {
                              const mtBadge = getMoveMultiTargetBadge(mv);
                              if (!mtBadge) return null;
                              if (
                                !isMultiBattle &&
                                mv.target !== 'allFoes' &&
                                mv.target !== 'area' &&
                                mv.target !== 'ally' &&
                                mv.target !== 'allies'
                              ) {
                                return null;
                              }
                              return (
                                <span
                                  className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${mtBadge.className}`}
                                >
                                  {mtBadge.label}
                                </span>
                              );
                            })()}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>

                {selectedMoveWarnings.length > 0 && (
                  <div className="flex items-start gap-2 rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 px-2.5 py-2 text-[11px] text-[var(--pr-text)]">
                    <AlertTriangle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-gold)]"
                      aria-hidden="true"
                    />
                    <div className="space-y-0.5">
                      {selectedMoveWarnings.map((w, idx) => (
                        <p key={idx}>{w}</p>
                      ))}
                    </div>
                  </div>
                )}

                {p.defender?.outOfRange &&
                  p.selectedMove &&
                  (() => {
                    const selectedOorCheck = checkOutOfRangeIntangibility(
                      p.defender,
                      p.selectedMove,
                      {
                        attacker: p.attacker ?? undefined,
                        attackerAbilityId:
                          p.attacker?.volatileAbilityId ??
                          p.attacker?.abilityId,
                      },
                    );
                    return selectedOorCheck.canHit ? (
                      <div
                        role="status"
                        className="rounded-xl border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/14 px-3 py-2 text-xs font-bold text-[var(--pr-accent-emerald)]"
                      >
                        ✅ Colpisce anche Fuori Tiro! ({p.defender.nickname} —{' '}
                        {p.defender.outOfRange.moveNameIt})
                      </div>
                    ) : (
                      <div
                        role="status"
                        className="rounded-xl border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/14 px-3 py-2 text-xs font-bold text-[var(--pr-accent-gold)]"
                      >
                        🕳️ {p.defender.nickname} è Fuori Tiro (
                        {p.defender.outOfRange.moveNameIt}): andrà a vuoto
                      </div>
                    );
                  })()}

                {p.selectedMove && selectedMoveMaxHits > 1 && (
                  <div className="pr-panel-inset flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                    <span className="font-semibold text-[var(--pr-text-muted)]">
                      Ripetizioni Multi-Colpo:
                    </span>
                    <div
                      role="group"
                      aria-label="Numero di colpi multi-colpo"
                      className="flex items-center gap-1"
                    >
                      {Array.from(
                        { length: selectedMoveMaxHits },
                        (_, idx) => idx + 1,
                      ).map((n) => (
                        <button
                          key={n}
                          type="button"
                          aria-pressed={multiHitCount === n}
                          onClick={() =>
                            setMultiHitSelection({
                              key: multiHitKey,
                              count: n,
                            })
                          }
                          className={`font-mono-num min-h-8 min-w-8 rounded-md border text-xs font-bold transition-colors ${
                            multiHitCount === n
                              ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)] text-white'
                              : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                          }`}
                        >
                          ×{n}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {controlsAttacker && p.disobedienceInfo?.requiresCheck && (
                  <div
                    role="region"
                    aria-label="Avviso rischio disobbedienza"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/14 px-3 py-2 text-xs text-[var(--pr-text)]"
                  >
                    <span className="font-bold text-[var(--pr-accent-gold)]">
                      ⚠️ Rischio Disobbedienza (
                      {p.disobedienceInfo.reasonIt ?? 'Rango o Lealtà'})
                    </span>
                    {p.onRollDisobedienceCheck && (
                      <button
                        type="button"
                        onClick={p.onRollDisobedienceCheck}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/20 px-3 text-xs font-extrabold text-[var(--pr-text)] hover:bg-[var(--pr-accent-gold)]/30"
                      >
                        <D6SuccessIcon size={14} className="shrink-0" />
                        Tira Obbedienza
                      </button>
                    )}
                  </div>
                )}

                {p.selectedMove &&
                  (() => {
                    const effectiveSelectedType = getEffectiveMoveType(
                      p.selectedMove,
                      p.activeWeather,
                    );
                    const showDynamicType =
                      effectiveSelectedType !== p.selectedMove.type;
                    if (!showDynamicType && selectedMoveFormulaPills.length === 0) {
                      return null;
                    }
                    return (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {showDynamicType && (
                          <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-1 text-[11px] font-bold text-[var(--pr-text)]">
                            Tipo effettivo:
                            <TypeBadge
                              type={effectiveSelectedType}
                              typeChart={p.data.typeChart}
                              size="sm"
                            />
                          </span>
                        )}
                        {selectedMoveFormulaPills.map((pill) => (
                          <span
                            key={`${pill.kind}-${pill.text}`}
                            className="rounded-md border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/12 px-2.5 py-1 text-[11px] font-medium text-[var(--pr-accent-violet)]"
                          >
                            {pill.kind === 'formula'
                              ? '📐 Formula Speciale: '
                              : '⚡ Bonus Dinamico: '}
                            {pill.text}
                          </span>
                        ))}
                      </div>
                    );
                  })()}

                {p.selectedMove &&
                  (isMultiBattle ||
                    activeTargetIds.length >= 2 ||
                    Boolean(p.moveTargetResolution?.redirection?.redirected)) && (
                    <div
                      aria-label="Bersagli attivi"
                      className="pr-panel-inset space-y-1.5 p-2.5 text-[11px]"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                          🎯 Bersagli (
                          <span className="font-mono-num">
                            {activeTargetIds.length}
                          </span>
                          ):
                        </span>
                        {activeTargetIds.length === 0 && (
                          <span className="font-semibold text-[var(--pr-accent-gold)]">
                            Nessun bersaglio selezionato — tocca una card sul
                            campo.
                          </span>
                        )}
                        {activeTargetIds.map((tId) => {
                          const tMon = combatantByRefId.get(tId);
                          const tSp = tMon
                            ? p.data.speciesMap[tMon.speciesId]
                            : undefined;
                          const tTransform =
                            tId === p.defenderRefId
                              ? p.battlefield.defenderTransform
                              : tId === p.attackerRefId
                                ? p.battlefield.attackerTransform
                                : undefined;
                          const tEffectiveTypes =
                            tMon && tSp
                              ? resolveEffectivePokemonTypes(
                                  tMon,
                                  tSp,
                                  allSpecies,
                                  p.data.speciesMap,
                                  tTransform,
                                )
                              : undefined;
                          const selectedMoveFlags = p.selectedMove
                            ? getEffectiveMoveFlags(p.selectedMove)
                            : null;
                          const eff =
                            tMon &&
                            tSp &&
                            p.selectedMove &&
                            !p.masterBattleOptions.hideMoveEffectiveness &&
                            p.selectedMove.category !== 'Support'
                              ? getMoveEffectivenessPreview(
                                  {
                                    ...p.selectedMove,
                                    isSound:
                                      selectedMoveFlags?.isSound ??
                                      p.selectedMove.isSound,
                                    isWind:
                                      selectedMoveFlags?.isWind ??
                                      p.selectedMove.isWind,
                                  },
                                  tMon,
                                  {
                                    types: toSpeciesTypes(
                                      tEffectiveTypes,
                                      tSp.types,
                                    ),
                                  },
                                  p.data.typeChart,
                                  {
                                    defenderTransform: tTransform,
                                    attackerAbilityId:
                                      p.attacker?.volatileAbilityId ??
                                      p.attacker?.abilityId,
                                    weather: p.activeWeather,
                                  },
                                )
                              : null;
                          return (
                            <button
                              key={`target-chip-${tId}`}
                              type="button"
                              onClick={() => p.onToggleTargetRef?.(tId)}
                              className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/14 px-2 py-0.5 font-bold text-[var(--pr-accent-crimson)] hover:bg-[var(--pr-accent-crimson)]/22"
                              title="Tocca per deselezionare"
                            >
                              <span>{tMon?.nickname ?? tId}</span>
                              {eff && (
                                <span
                                  className={`font-mono-num rounded px-1 text-[9px] font-black ${
                                    eff.tag === 'super'
                                      ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                                      : eff.tag === 'not_very'
                                        ? 'border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/20 text-[var(--pr-accent-gold)]'
                                        : 'border border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                                  }`}
                                >
                                  {formatEffectivenessMultiplier(eff)}
                                </span>
                              )}
                              <span className="opacity-80">×</span>
                            </button>
                          );
                        })}
                      </div>

                      {p.moveTargetResolution?.redirection?.redirected && (
                        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/14 px-2 py-1 font-bold text-[var(--pr-accent-gold)]">
                          <span>
                            🔀 Rediretto su{' '}
                            {combatantByRefId.get(
                              p.moveTargetResolution.redirection.effectiveTargetId,
                            )?.nickname ??
                              p.moveTargetResolution.redirection.effectiveTargetId}
                            :{' '}
                            {p.moveTargetResolution.redirection.sourceLabel ??
                              p.moveTargetResolution.redirection.reason}
                          </span>
                          {p.moveTargetResolution.redirection
                            .absorbsMoveForSpecialBoost && (
                            <span className="rounded border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-accent-teal)]/16 px-1.5 py-0.5 text-[10px] font-black text-[var(--pr-accent-teal)]">
                              ✨ Assorbe: 0 danni, +1 Spe
                            </span>
                          )}
                        </div>
                      )}

                      {(p.moveTargetResolution?.immuneAllyIds.length ?? 0) > 0 && (
                        <p className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/14 px-2 py-0.5 font-semibold text-[var(--pr-accent-violet)]">
                          🧠 Telepatia: alleati protetti
                        </p>
                      )}

                      {p.moveTargetResolution?.exceedsRankLimit && (
                        <p className="rounded-md border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 px-2 py-0.5 font-semibold text-[var(--pr-accent-gold)]">
                          ⚠️{' '}
                          {p.moveTargetResolution.softWarning ??
                            'Limite bersagli per rango superato (avviso morbido).'}
                        </p>
                      )}
                    </div>
                  )}

                {p.selectedMove &&
                  (() => {
                    const selectedDisplayName = isAttackerDynamax
                      ? mapMoveToDynamaxMove(p.selectedMove, isAttackerGigamax)
                          .dynamaxNameIt
                      : p.selectedMove.nameIt;
                    const isSelectedZActive = Boolean(
                      p.useZMoveNext &&
                        availTransforms?.zMove.available &&
                        availTransforms.zMove.compatibleZMoveIds.includes(
                          p.selectedMove.id,
                        ),
                    );
                    const useMulti =
                      selectedMoveMaxHits > 1 && multiHitCount > 1;
                    const defenderSubHp = p.defender?.substituteHp ?? 0;
                    const hideDefenderSubHp = isEnemyDetailsHiddenForRef(
                      p.defenderRefId,
                      p.defender,
                    );
                    const effectiveAttackerAbilityId =
                      p.attacker?.volatileAbilityId ?? p.attacker?.abilityId;
                    const bypassesSubstitute =
                      defenderSubHp > 0
                        ? doesMoveBypassSubstitute(
                            p.selectedMove,
                            p.attacker ?? undefined,
                            effectiveAttackerAbilityId,
                          )
                        : false;
                    const selectedNeedsTarget = moveRequiresTarget(
                      p.selectedMove,
                    );
                    const blockedByPendingTwoTurn = Boolean(
                      attackerPendingTwoTurn &&
                        attackerPendingTwoTurn.moveId !== p.selectedMove.id,
                    );
                    const canUseSelectedMove = Boolean(
                      !isAttackerKo &&
                        (!selectedNeedsTarget || hasValidTarget) &&
                        !blockedByPendingTwoTurn,
                    );
                    const useMoveDisabledTitle = isAttackerKo
                      ? 'Il Pokémon è KO'
                      : blockedByPendingTwoTurn
                        ? `Carica attiva: rilascia o annulla ${attackerPendingTwoTurn!.moveNameIt}`
                        : selectedNeedsTarget && !hasValidTarget
                          ? 'Seleziona un bersaglio valido'
                          : undefined;
                    return (
                      <div className="space-y-1.5">
                        {defenderSubHp > 0 && (
                          <div className="flex items-center justify-end">
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                                bypassesSubstitute
                                  ? 'border-[var(--pr-accent-teal)]/50 bg-[var(--pr-accent-teal)]/14 text-[var(--pr-accent-teal)]'
                                  : 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/14 text-[var(--pr-accent-sky)]'
                              }`}
                            >
                              {bypassesSubstitute
                                ? '🔊 Bypassa Sostituto'
                                : hideDefenderSubHp
                                  ? '🪆 Colpisce Sostituto'
                                  : `🪆 Colpisce Sostituto (${defenderSubHp} PS)`}
                            </span>
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={!canUseSelectedMove}
                          title={useMoveDisabledTitle}
                          onClick={() => {
                            setRolledMoveMeta({
                              resultKey: null,
                              moveLabel: '',
                            });
                            if (useMulti) {
                              p.onUseMultiHit(multiHitCount);
                            } else {
                              p.onUseMove();
                            }
                            setPanel(null);
                          }}
                          className={`font-display inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 ${
                            isSelectedZActive
                              ? 'border-2 border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/22 text-[var(--pr-text)]'
                              : 'bg-[var(--pr-accent-crimson)] text-white'
                          }`}
                        >
                          <D6SuccessIcon size={16} className="shrink-0" />
                          {useMulti
                            ? `Usa ${selectedDisplayName} (×${multiHitCount} colpi)`
                            : isSelectedZActive
                              ? `Usa Mossa Z: ${selectedDisplayName}!`
                              : `Usa ${selectedDisplayName}`}
                        </button>
                      </div>
                    );
                  })()}
              </>
            )}
          </div>
        )}

        {panel === 'bag' && (
          <div className="pr-card space-y-3 p-3">
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Scegli bersaglio nella tua squadra
              </p>
              {p.ownTeam.length === 0 ? (
                <p className="text-xs text-[var(--pr-text-muted)]">
                  Nessun Pokémon nella tua squadra.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {p.ownTeam.map((it) => {
                    const selected = it.refId === effectiveBagTargetRefId;
                    const isKo = it.pokemon.currentHp <= 0;
                    return (
                      <button
                        key={it.refId}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setBagTargetRefId(it.refId)}
                        className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border-2 px-2.5 py-1 text-xs font-bold transition-colors ${
                          selected
                            ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/16 text-[var(--pr-text)]'
                            : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                        }`}
                      >
                        <HpHeartIcon
                          size={12}
                          className={`shrink-0 ${
                            isKo
                              ? 'text-[var(--pr-hp-low)]'
                              : 'text-[var(--pr-hp-high)]'
                          }`}
                        />
                        <span>{it.pokemon.nickname}</span>
                        <span
                          className={`font-mono-num text-[11px] ${
                            isKo
                              ? 'text-[var(--pr-accent-crimson)]'
                              : 'text-[var(--pr-text-muted)]'
                          }`}
                        >
                          ({isKo ? 'KO' : `${it.pokemon.currentHp} PS`})
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {bagFeedback &&
              (() => {
                const isBagFeedbackError =
                  !/^usat[oaie]\b/i.test(bagFeedback.trim()) &&
                  /(non |nessun|svenuto|limite|errore|impossibile|insufficient|rifiut|non valid)/i.test(
                    bagFeedback,
                  );
                return (
                  <p
                    role="status"
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                      isBagFeedbackError
                        ? 'border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 text-[var(--pr-accent-crimson)]'
                        : 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/14 text-[var(--pr-accent-emerald)]'
                    }`}
                  >
                    {bagFeedback}
                  </p>
                );
              })()}

            {usableBagItems.length === 0 ? (
              <p className="text-sm text-[var(--pr-text-muted)]">
                Nessun oggetto utilizzabile in lotta disponibile nello Zaino
                (Pozioni, Cure Stato, Revitalizzanti, Bacche).
              </p>
            ) : (
              <ul className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {usableBagItems.map((item) => {
                  const qty = getInventoryCount(p.trainer, item.id);
                  const effectLower = (item.effectIt ?? '').toLowerCase();
                  const statusMatch = effectLower.includes('bruci')
                    ? 'burn1'
                    : effectLower.includes('paral')
                      ? 'paralysis'
                      : effectLower.includes('velen')
                        ? 'poison'
                        : effectLower.includes('sonno')
                          ? 'sleep'
                          : effectLower.includes('congel')
                            ? 'frozen'
                            : effectLower.includes('stato')
                              ? 'confusion'
                              : null;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        disabled={!effectiveBagTargetRefId}
                        onClick={() => {
                          if (!effectiveBagTargetRefId) return;
                          const msg = p.onUseBagItem(
                            item,
                            effectiveBagTargetRefId,
                          );
                          if (msg) {
                            setBagFeedbackState({
                              scopeKey: bagFeedbackScopeKey,
                              message: msg,
                            });
                          }
                        }}
                        className="flex min-h-14 w-full items-center justify-between gap-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2 text-left transition-colors hover:border-[var(--pr-accent-gold)]/60 hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          {statusMatch ? (
                            <StatusIcon
                              status={statusMatch}
                              size={16}
                              className="shrink-0 text-[var(--pr-accent-gold)]"
                            />
                          ) : (
                            <HpHeartIcon
                              size={16}
                              className="shrink-0 text-[var(--pr-accent-emerald)]"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                              {item.nameIt}
                            </p>
                            <p className="truncate text-[11px] text-[var(--pr-text-muted)]">
                              {item.effectIt}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono-num shrink-0 rounded-md border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/14 px-2 py-0.5 text-xs font-extrabold text-[var(--pr-accent-gold)]">
                          ×{qty}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {panel === 'capture' &&
          (() => {
            const freeBalls = Boolean(p.masterBattleOptions.freePokeballs);
            const selectedOwned = getInventoryCount(p.trainer, p.ballId);
            const canThrowSelected = freeBalls || selectedOwned > 0;
            return (
              <div className="pr-card space-y-3 p-3">
                {p.sceneClock && (
                  <div className="pr-panel-inset flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 text-xs text-[var(--pr-text-muted)]">
                    <span>
                      Scena:{' '}
                      <strong className="text-[var(--pr-text)]">
                        <span className="font-mono-num">
                          G{p.sceneClock.day}
                        </span>{' '}
                        • {TIME_OF_DAY_LABELS_IT[p.sceneClock.timeOfDay]} •{' '}
                        {SCENE_ENVIRONMENT_LABELS_IT[p.sceneClock.environment]}
                      </strong>
                    </span>
                    {p.hasCaptureEnvOverride && p.onResetCaptureFlags && (
                      <button
                        type="button"
                        onClick={p.onResetCaptureFlags}
                        className="rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/14 px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/22"
                      >
                        Ripristina da Scena
                      </button>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {BALL_IDS.map((id) => {
                    const owned = getInventoryCount(p.trainer, id);
                    const disabled = !freeBalls && owned <= 0;
                    const isSelectedBall = p.ballId === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={isSelectedBall}
                        disabled={disabled}
                        onClick={() => p.onSelectBall(id)}
                        className={`flex min-h-11 items-center justify-between gap-1.5 rounded-lg border-2 px-2.5 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                          isSelectedBall
                            ? 'border-[var(--pr-accent-sky)] bg-[var(--pr-accent-sky)]/14 text-[var(--pr-text)]'
                            : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                        }`}
                      >
                        <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                          <PokeballIcon
                            size={14}
                            className={`shrink-0 ${
                              isSelectedBall
                                ? 'text-[var(--pr-accent-sky)]'
                                : 'text-[var(--pr-text-subtle)]'
                            }`}
                          />
                          <span className="truncate">
                            {POKEBALL_CONFIGS[id]?.nameIt ?? id}
                          </span>
                        </span>
                        <span
                          className={`font-mono-num shrink-0 rounded px-1 py-0.5 text-[10px] font-bold ${
                            isSelectedBall
                              ? 'bg-[var(--pr-accent-sky)]/20 text-[var(--pr-accent-sky)]'
                              : 'text-[var(--pr-text-muted)]'
                          }`}
                        >
                          {freeBalls ? '∞' : `×${owned}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {p.onSetCaptureFlag &&
                  (p.ballId === 'dusk-ball' || p.ballId === 'dive-ball') && (
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--pr-text)]">
                      {p.ballId === 'dusk-ball' && (
                        <>
                          <label className="inline-flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={Boolean(p.inCave)}
                              onChange={(e) =>
                                p.onSetCaptureFlag?.('inCave', e.target.checked)
                              }
                              className="h-4 w-4 rounded accent-[var(--pr-accent-sky)]"
                            />
                            <span>
                              Caverna (
                              <span className="font-mono-num">+4</span>)
                            </span>
                          </label>
                          <label className="inline-flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={Boolean(p.isNight)}
                              onChange={(e) =>
                                p.onSetCaptureFlag?.('isNight', e.target.checked)
                              }
                              className="h-4 w-4 rounded accent-[var(--pr-accent-sky)]"
                            />
                            <span>
                              Notte (
                              <span className="font-mono-num">+5</span>)
                            </span>
                          </label>
                        </>
                      )}
                      {p.ballId === 'dive-ball' && (
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={Boolean(p.inWater)}
                            onChange={(e) =>
                              p.onSetCaptureFlag?.('inWater', e.target.checked)
                            }
                            className="h-4 w-4 rounded accent-[var(--pr-accent-sky)]"
                          />
                          <span>
                            In Acqua (
                            <span className="font-mono-num">+4</span> dadi)
                          </span>
                        </label>
                      )}
                    </div>
                  )}
                {(() => {
                  const isWildCatchTarget =
                    !p.isNpcBattle && Boolean(p.defender?.isWild);
                  const catchDisabledReason = p.isNpcBattle
                    ? 'Non puoi catturare il Pokémon di un Allenatore PNG.'
                    : !p.defender
                      ? 'Seleziona un Pokémon selvatico come bersaglio per lanciare una Poké Ball.'
                      : !p.defender.isWild
                        ? 'Puoi lanciare una Poké Ball solo contro un Pokémon selvatico.'
                        : null;
                  const selectedBallLabel =
                    POKEBALL_CONFIGS[p.ballId]?.nameIt ?? p.ballId;
                  return (
                    <>
                      {catchDisabledReason && (
                        <div
                          role="status"
                          className="rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-crimson)]"
                        >
                          🚫 {catchDisabledReason}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={p.onRollThrow}
                          disabled={!isWildCatchTarget}
                          className="pr-btn-secondary min-h-11 flex-1 px-3 text-sm disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <D6SuccessIcon size={16} className="shrink-0" />
                          Tira il lancio
                        </button>
                        <button
                          type="button"
                          onClick={p.onAttemptCapture}
                          disabled={!isWildCatchTarget || !canThrowSelected}
                          className="font-display inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--pr-accent-sky)] px-3 text-sm font-extrabold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <PokeballIcon size={16} className="shrink-0" />
                          Lancia {selectedBallLabel}!
                        </button>
                      </div>
                      {isWildCatchTarget && !canThrowSelected && (
                        <p className="text-[11px] font-semibold text-[var(--pr-accent-gold)]">
                          Nessuna {selectedBallLabel} nello Zaino. Seleziona
                          un&apos;altra Ball disponibile.
                        </p>
                      )}
                    </>
                  );
                })()}
                {p.throwResult && (
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    Lancio di{' '}
                    <strong className="text-[var(--pr-text)]">
                      {p.throwResult.throwerName}
                    </strong>
                    :{' '}
                    <span className="font-mono-num font-bold text-[var(--pr-text)]">
                      {p.throwResult.pool} d6 → {p.throwResult.successes}
                    </span>{' '}
                    successi
                  </p>
                )}
                {p.ballFetchMsg && (
                  <div
                    role="status"
                    className="rounded-xl border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/14 px-3 py-2 text-xs font-semibold text-[var(--pr-accent-gold)]"
                  >
                    🎾 {p.ballFetchMsg.replace(/^[🐾🎾]\s*/u, '')}
                  </div>
                )}
                {p.addedCaughtMsg && (
                  <div
                    role="status"
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                      p.addedCaughtMsg.includes('Box PC')
                        ? 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/14 text-[var(--pr-accent-sky)]'
                        : 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/14 text-[var(--pr-accent-emerald)]'
                    }`}
                  >
                    {p.addedCaughtMsg}
                  </div>
                )}
              </div>
            );
          })()}

        {panel === 'team' && (
          <div className="pr-card space-y-3 p-3">
            {hasPivot && p.pendingPivotSwitch && (
              <div
                role="region"
                aria-label={
                  p.pendingPivotSwitch.isBatonPass
                    ? 'Staffetta pronta'
                    : 'Cambio Pivot'
                }
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 text-xs text-[var(--pr-text)] ${
                  p.pendingPivotSwitch.isBatonPass
                    ? 'border-[var(--pr-accent-violet)]/60 bg-[var(--pr-accent-violet)]/12'
                    : 'border-[var(--pr-accent-sky)]/60 bg-[var(--pr-accent-sky)]/12'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  {p.pendingPivotSwitch.isBatonPass ? (
                    <>
                      <p className="flex flex-wrap items-center gap-1.5 font-extrabold text-[var(--pr-accent-violet)]">
                        <span className="rounded border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/16 px-1.5 py-0.5 text-[10px] uppercase tracking-wide">
                          🔄 Staffetta pronta!
                        </span>
                        <span className="text-[var(--pr-text)]">
                          Chi mandi in campo?
                        </span>
                      </p>
                      <p className="text-[11px] text-[var(--pr-text-muted)]">
                        Mantiene Iniziativa e Azione #
                        <span className="font-mono-num">
                          {p.pendingPivotSwitch.savedActionNumber}
                        </span>
                        {p.pendingPivotSwitch.batonPassSummaryNotes &&
                        p.pendingPivotSwitch.batonPassSummaryNotes.length > 0
                          ? ` — Trasferisce: ${p.pendingPivotSwitch.batonPassSummaryNotes.join(' • ')}`
                          : ' e trasferisce modificatori e stati compatibili!'}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-extrabold text-[var(--pr-accent-sky)]">
                        Cambio Pivot ({p.pendingPivotSwitch.moveNameIt}) — Chi
                        mandi in campo?
                      </p>
                      <p className="text-[11px] text-[var(--pr-text-muted)]">
                        Mantiene Iniziativa e Azione #
                        <span className="font-mono-num">
                          {p.pendingPivotSwitch.savedActionNumber}
                        </span>
                        {p.pendingPivotSwitch.passesStatBoosts
                          ? ' e trasferisce i Modificatori!'
                          : '.'}
                      </p>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={p.onSkipPivotSwitch}
                  className="pr-btn-secondary min-h-8 px-2.5 py-1 text-[11px]"
                >
                  Salta
                </button>
              </div>
            )}
            {!hasPivot && isAttackerKo && p.attacker && (
              <div
                role="region"
                aria-label="Cambio su KO"
                className="rounded-xl border-2 border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-accent-crimson)]/12 px-3 py-2 text-xs text-[var(--pr-text)]"
              >
                <p className="font-display font-extrabold text-[var(--pr-accent-crimson)]">
                  Chi mandi in campo?
                </p>
                <p className="text-[11px] text-[var(--pr-text-muted)]">
                  {formatDisplayName(p.attacker.nickname)} è sceso a 0 PS (KO).
                  Tocca un sostituto per schierarlo subito.
                </p>
              </div>
            )}

            {(() => {
              const effectiveTeamSide: Side = isLiveNonMaster
                ? 'attacker'
                : teamSide;
              const visibleTeamGroups: PlayerCombatantGroup[] = isLiveNonMaster
                ? p.ownTeam.length > 0
                  ? [
                      {
                        key: 'own-team',
                        label: p.trainer.name?.trim() || 'La tua squadra',
                        items: p.ownTeam,
                      },
                    ]
                  : []
                : p.groups;

              return (
                <>
                  {!isLiveNonMaster && (
                    <div
                      role="group"
                      aria-label="Slot da cambiare"
                      className="pr-panel-inset grid grid-cols-2 gap-1 p-1"
                    >
                      {(['attacker', 'defender'] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          aria-pressed={teamSide === s}
                          onClick={() => setTeamSide(s)}
                          className={`min-h-10 truncate rounded-md px-2 text-xs font-bold transition-colors ${
                            teamSide === s
                              ? 'bg-[var(--pr-surface)] text-[var(--pr-text)] shadow-sm ring-1 ring-[var(--pr-border-strong)]'
                              : 'text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                          }`}
                        >
                          {s === 'attacker'
                            ? attackerSlotLabel
                            : defenderSlotLabel}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
                    {visibleTeamGroups.length === 0 && (
                      <p className="text-sm text-[var(--pr-text-muted)]">
                        Nessun Pokémon disponibile.
                      </p>
                    )}
                    {(() => {
                      const isForcedAttackerSwitch = Boolean(
                        effectiveTeamSide === 'attacker' &&
                          (hasPivot || isAttackerKo),
                      );
                      const forcedSwitchSourceRefId = hasPivot
                        ? (p.pendingPivotSwitch?.fromRefId ?? null)
                        : isAttackerKo
                          ? p.attackerRefId
                          : null;
                      const forcedSwitchOwnerGroupKey =
                        isForcedAttackerSwitch && forcedSwitchSourceRefId
                          ? (visibleTeamGroups.find((grp) =>
                              grp.items.some(
                                (item) =>
                                  item.refId === forcedSwitchSourceRefId,
                              ),
                            )?.key ?? null)
                          : null;
                      return visibleTeamGroups.map((g) => {
                        const isForeignGroupBlocked = Boolean(
                          isForcedAttackerSwitch &&
                            ((forcedSwitchOwnerGroupKey &&
                              g.key !== forcedSwitchOwnerGroupKey) ||
                              (!forcedSwitchOwnerGroupKey &&
                                !g.items.some((item) =>
                                  isRefOwnedByLocalPlayer(item.refId),
                                ))),
                        );
                        return (
                          <div key={g.key}>
                            <h3 className="mb-1 text-[11px] font-bold uppercase tracking-wide text-[var(--pr-text-muted)]">
                              {g.label}
                            </h3>
                            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {g.items.map((it) => {
                                const current =
                                  effectiveTeamSide === 'attacker'
                                    ? p.attackerRefId
                                    : p.defenderRefId;
                                const sp =
                                  p.data.speciesMap[it.pokemon.speciesId];
                                const cleanNickname = formatDisplayName(
                                  it.pokemon.nickname,
                                );
                                const isKo = it.pokemon.currentHp <= 0;
                                const hideItemHp = isEnemyDetailsHiddenForRef(
                                  it.refId,
                                  it.pokemon,
                                );
                                const knownBaseMaxHp =
                                  it.refId === p.attackerRefId
                                    ? p.attackerDerived?.maxHp
                                    : it.refId === p.defenderRefId
                                      ? p.defenderDerived?.maxHp
                                      : undefined;
                                const activeTransform =
                                  it.refId === p.attackerRefId
                                    ? p.battlefield.attackerTransform
                                    : it.refId === p.defenderRefId
                                      ? p.battlefield.defenderTransform
                                      : undefined;
                                const resolvedMaxHp =
                                  resolveEffectiveMaxHpForPokemon(
                                    it.pokemon,
                                    sp,
                                    knownBaseMaxHp,
                                    activeTransform,
                                  );
                                const estMaxHp = Math.max(
                                  1,
                                  it.pokemon.currentHp,
                                  resolvedMaxHp ?? 0,
                                );
                                const hpRatio = Math.max(
                                  0,
                                  Math.min(1, it.pokemon.currentHp / estMaxHp),
                                );
                                const itemStatuses = it.pokemon.statuses ?? [];
                                const isPivotSelf = Boolean(
                                  hasPivot &&
                                    effectiveTeamSide === 'attacker' &&
                                    p.pendingPivotSwitch?.fromRefId ===
                                      it.refId,
                                );
                                const isKoBlocked = Boolean(
                                  isForcedAttackerSwitch && isKo,
                                );
                                const isDisabledForSwitch =
                                  isPivotSelf ||
                                  isKoBlocked ||
                                  isForeignGroupBlocked;
                                const disabledSwitchTitle = isPivotSelf
                                  ? 'Già in campo'
                                  : isKoBlocked
                                    ? 'Pokémon KO non selezionabile'
                                    : isForeignGroupBlocked
                                      ? 'Gruppo altrui non selezionabile durante il cambio forzato'
                                      : undefined;
                                return (
                                  <li key={it.refId}>
                                    <button
                                      type="button"
                                      aria-pressed={current === it.refId}
                                      disabled={isDisabledForSwitch}
                                      title={disabledSwitchTitle}
                                      onClick={() => {
                                        if (isDisabledForSwitch) return;
                                        if (
                                          hasPivot &&
                                          effectiveTeamSide === 'attacker'
                                        ) {
                                          p.onCompletePivotSwitch(it.refId);
                                          setPanel(null);
                                        } else {
                                          p.onSelectCombatant(
                                            effectiveTeamSide,
                                            it.refId,
                                          );
                                          if (
                                            isAttackerKo &&
                                            effectiveTeamSide === 'attacker'
                                          ) {
                                            setPanel(null);
                                          }
                                        }
                                      }}
                                      className={`flex min-h-14 w-full items-center gap-2 rounded-xl border-2 px-2.5 py-1.5 text-left text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                                        current === it.refId
                                          ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)]/12 text-[var(--pr-text)]'
                                          : 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:border-[var(--pr-border-strong)] hover:bg-[var(--pr-surface-hover)]'
                                      }`}
                                    >
                                      <PokemonSprite
                                        species={sp}
                                        speciesId={it.pokemon.speciesId}
                                        name={sp?.name ?? cleanNickname}
                                        typeChart={p.data.typeChart}
                                        size="xs"
                                      />
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="font-display truncate text-xs font-bold text-[var(--pr-text)]">
                                            {cleanNickname}
                                          </span>
                                          <span className="flex shrink-0 items-center gap-1">
                                            {!isKo &&
                                              itemStatuses.length > 0 && (
                                                <>
                                                  {itemStatuses
                                                    .slice(0, 2)
                                                    .map((st) => (
                                                      <StatusIcon
                                                        key={st.id}
                                                        status={st.id}
                                                        size={12}
                                                        className="text-[var(--pr-accent-gold)]"
                                                        title={
                                                          STATUS_LABELS_IT[
                                                            st.id
                                                          ] ?? st.id
                                                        }
                                                      />
                                                    ))}
                                                  {itemStatuses.length > 2 && (
                                                    <span
                                                      title={itemStatuses
                                                        .map(
                                                          (s) =>
                                                            STATUS_LABELS_IT[
                                                              s.id
                                                            ] ?? s.id,
                                                        )
                                                        .join(', ')}
                                                      className="rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/15 px-1 text-[9px] font-bold text-[var(--pr-accent-gold)]"
                                                    >
                                                      +{itemStatuses.length - 2}
                                                    </span>
                                                  )}
                                                </>
                                              )}
                                            <span className="inline-flex items-center gap-0.5 font-mono-num text-[10px] font-bold">
                                              <HpHeartIcon
                                                size={10}
                                                className={`shrink-0 ${
                                                  hideItemHp
                                                    ? 'text-[var(--pr-text-subtle)]'
                                                    : hpTextClass(hpRatio)
                                                }`}
                                              />
                                              <span
                                                className={
                                                  isKo
                                                    ? 'text-[var(--pr-accent-crimson)]'
                                                    : 'text-[var(--pr-text-muted)]'
                                                }
                                              >
                                                {isKo
                                                  ? 'KO'
                                                  : hideItemHp
                                                    ? '???'
                                                    : `${it.pokemon.currentHp} PS`}
                                              </span>
                                            </span>
                                          </span>
                                        </div>
                                        <div className="mt-1 flex items-center gap-2">
                                          <div className="pr-hp-track !h-1.5 flex-1">
                                            <div
                                              className="pr-hp-fill"
                                              style={{
                                                width: hideItemHp
                                                  ? isKo
                                                    ? '0%'
                                                    : '100%'
                                                  : `${hpRatio * 100}%`,
                                                backgroundColor: hideItemHp
                                                  ? 'var(--pr-text-subtle)'
                                                  : hpFillVar(hpRatio),
                                              }}
                                            />
                                          </div>
                                          <span className="shrink-0 text-[9px] font-semibold text-[var(--pr-text-muted)]">
                                            {(
                                              RANK_CONFIGS[it.pokemon.rank] ??
                                              RANK_CONFIGS.starter
                                            ).nameIt}
                                          </span>
                                        </div>
                                      </div>
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        );
                      });
                    })()}
                  </div>
                  {!isLiveNonMaster && (
                    <button
                      type="button"
                      onClick={p.onSwap}
                      className="pr-btn-secondary min-h-10 w-full truncate px-2 text-sm"
                    >
                      {attackerShortName && defenderShortName
                        ? `Scambia ${attackerShortName} ↔ ${defenderShortName}`
                        : 'Scambia slot in campo'}
                    </button>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {panel === 'actions' && (
          <div className="pr-card space-y-2.5 p-3">
            <div className="grid grid-cols-2 gap-2">
              {!hasParallelPendingReactionsToResolve && (
                <>
                  <button
                    type="button"
                    disabled={!canReact || isSelectedMoveNeverMiss}
                    onClick={() => p.onReaction('evasion')}
                    className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 border-[var(--pr-accent-sky)]/55 bg-[var(--pr-accent-sky)]/12 px-2 text-sm font-bold text-[var(--pr-accent-sky)] transition-colors hover:bg-[var(--pr-accent-sky)]/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <D6SuccessIcon size={15} className="shrink-0" />
                    Schiva
                  </button>
                  <button
                    type="button"
                    disabled={
                      !canReact || !p.hasClashMove || isSelectedMoveNeverMiss
                    }
                    onClick={() => p.onReaction('clash')}
                    className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 border-[var(--pr-accent-violet)]/55 bg-[var(--pr-accent-violet)]/12 px-2 text-sm font-bold text-[var(--pr-accent-violet)] transition-colors hover:bg-[var(--pr-accent-violet)]/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <D6SuccessIcon size={15} className="shrink-0" />
                    Contrasta
                  </button>
                </>
              )}
              {reactionMoveEntries.map((entry) => (
                <button
                  key={`${entry.side}:${entry.move.id}`}
                  type="button"
                  disabled={Boolean(entry.targetImmune)}
                  title={entry.immuneReason}
                  onClick={() => p.onUseReactionMove(entry.side, entry.move)}
                  className={`min-h-12 rounded-xl border-2 px-2 text-xs font-bold transition-colors ${
                    entry.targetImmune
                      ? 'cursor-not-allowed border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] opacity-65'
                      : 'border-[var(--pr-accent-teal)]/55 bg-[var(--pr-accent-teal)]/12 text-[var(--pr-accent-teal)] hover:bg-[var(--pr-accent-teal)]/20'
                  }`}
                >
                  <span className="inline-flex flex-wrap items-center justify-center gap-1">
                    <MoveCategoryIcon
                      category={entry.move.category}
                      size={13}
                      className="shrink-0"
                    />
                    <span>Reazione: {entry.move.nameIt}</span>
                    {entry.priorityTag && (
                      <span className="rounded border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/14 px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet)]">
                        [{entry.priorityTag}]
                      </span>
                    )}
                  </span>
                  {entry.targetImmune ? (
                    <span className="block truncate text-[10px] font-normal text-[var(--pr-accent-gold)]">
                      Buio immune a Burla
                    </span>
                  ) : (
                    p.attacker &&
                    p.defender &&
                    p.attackerRefId !== p.defenderRefId && (
                      <span className="block truncate text-[10px] font-normal text-[var(--pr-text-muted)]">
                        {entry.ownerName}
                      </span>
                    )
                  )}
                </button>
              ))}
              <button
                type="button"
                disabled={
                  !controlsAttacker ||
                  pain === 0 ||
                  !p.attacker ||
                  p.attacker.currentWill <= 0
                }
                onClick={p.onSpendWill}
                className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 border-[var(--pr-accent-violet)]/55 bg-[var(--pr-accent-violet)]/12 px-2 text-sm font-bold text-[var(--pr-accent-violet)] transition-colors hover:bg-[var(--pr-accent-violet)]/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <WillShieldIcon size={15} className="shrink-0" />
                Resisti al Dolore (PV)
              </button>
              <button
                type="button"
                disabled={!controlsAttacker || !p.attacker}
                onClick={() => p.onRollInitiative('attacker')}
                className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/12 px-2 text-sm font-bold text-[var(--pr-accent-gold)] transition-colors hover:bg-[var(--pr-accent-gold)]/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <D6SuccessIcon size={15} className="shrink-0" />
                Tira Iniziativa
                {p.attackerInit ? (
                  <span className="font-mono-num">
                    ({p.attackerInit.total})
                  </span>
                ) : (
                  ''
                )}
              </button>
              {!isLiveNonMaster && (
                <button
                  type="button"
                  onClick={p.onEndRound}
                  className="pr-btn-secondary font-display col-span-2 min-h-12 text-sm font-extrabold"
                >
                  Fine Round{' '}
                  <span className="font-mono-num">{p.arena.round}</span>
                </button>
              )}
            </div>

            {p.onAttemptWildEscape &&
              (() => {
                const hasRunAway = Boolean(
                  p.attacker &&
                    hasAbility(p.attacker, 'run-away', 'fugafacile'),
                );
                const hasSmokeBall = Boolean(
                  p.attacker &&
                    !p.attacker.itemKnockedOff &&
                    getHeldItemBattleMetadata(
                      p.attacker.heldItem,
                      p.data.itemsMap,
                    ).smokeBallGuaranteedEscape,
                );
                const trappedRounds = p.attacker?.trappedRounds ?? 0;
                const isTrappedBlocked = trappedRounds > 0 && !hasRunAway;

                return (
                  <div className="pr-panel-inset space-y-2 p-3 text-xs">
                    {p.isNpcBattle ? (
                      <div className="rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-crimson)]">
                        🚫 Fuga non disponibile nelle sfide contro un Allenatore
                      </div>
                    ) : (
                      <>
                        {(hasRunAway || (hasSmokeBall && !isTrappedBlocked)) && (
                          <div className="rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/14 px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-emerald)]">
                            ✨ Fuga automatica attiva (
                            {hasRunAway ? 'Fugafacile' : 'Palla Fumo'})
                          </div>
                        )}
                        {trappedRounds > 0 && (
                          <div className="rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/14 px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-gold)]">
                            ⚠️ {p.attacker?.nickname ?? 'Il Pokémon'} è
                            Intrappolato ({trappedRounds}R)
                            {hasRunAway
                              ? ' — Fugafacile ignora l’intrappolamento.'
                              : ': la fuga fallirà senza Fugafacile.'}
                          </div>
                        )}
                      </>
                    )}

                    <button
                      type="button"
                      disabled={
                        !controlsAttacker ||
                        Boolean(p.isNpcBattle) ||
                        !p.attacker ||
                        !p.defender ||
                        isTrappedBlocked
                      }
                      onClick={p.onAttemptWildEscape}
                      className="pr-btn-secondary min-h-11 w-full px-3 text-sm font-bold"
                    >
                      <D6SuccessIcon size={15} className="shrink-0" />
                      🏃 Tenta Fuga
                    </button>

                    {p.lastWildEscapeResult && !p.isNpcBattle && (
                      <div
                        role="region"
                        aria-label="Esito tentativo di fuga"
                        className={`space-y-2 rounded-lg border px-2.5 py-2 text-[11px] font-semibold ${
                          p.lastWildEscapeResult.escaped
                            ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/14 text-[var(--pr-accent-emerald)]'
                            : 'border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 text-[var(--pr-accent-crimson)]'
                        }`}
                      >
                        <p>{p.lastWildEscapeResult.summaryText}</p>
                        {!p.isLive &&
                          p.lastWildEscapeResult.escaped &&
                          p.onCleanArenaAfterEscape && (
                            <button
                              type="button"
                              onClick={p.onCleanArenaAfterEscape}
                              className="min-h-9 w-full rounded-lg bg-[var(--pr-accent-emerald)] px-3 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
                            >
                              🧹 Pulisci Arena dopo Fuga
                            </button>
                          )}
                      </div>
                    )}
                  </div>
                );
              })()}
          </div>
        )}

        {/* Modificatori & Opzioni Avanzate: chiuso di default */}
        <details className="advanced-disclosure pr-card">
          <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 text-sm font-semibold text-[var(--pr-text)]">
            <Sparkles
              className="h-4 w-4 text-[var(--pr-accent-gold)]"
              aria-hidden="true"
            />
            Modificatori &amp; Opzioni Avanzate
          </summary>
          <div className="space-y-4 border-t border-[var(--pr-border)] p-4 text-xs">
            {!isLiveNonMaster && (
              <>
                <label className="flex items-center justify-between gap-3 text-[var(--pr-text-muted)]">
                  <span className="font-semibold text-[var(--pr-text)]">
                    Meteo
                  </span>
                  <select
                    value={p.activeWeather}
                    onChange={(e) => p.onWeather(e.target.value as WeatherId)}
                    className="pr-input min-h-10 !w-auto min-w-[140px]"
                  >
                    <option value="none">Normale</option>
                    <option value="sunny">Sole</option>
                    <option value="rain">Pioggia</option>
                    <option value="sandstorm">Terrempesta</option>
                    <option value="hail">Grandine</option>
                  </select>
                </label>

                <div className="flex flex-wrap items-center gap-4 text-[var(--pr-text)]">
                  <label className="flex min-h-10 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={p.holdBackHalf}
                      onChange={(e) =>
                        p.onPatchBattle({ holdBackHalf: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                    />
                    Trattieni i colpi
                  </label>
                  <label className="flex min-h-10 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={p.shieldActive}
                      onChange={(e) =>
                        p.onPatchBattle({ shieldActive: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-[var(--pr-accent-crimson)]"
                    />
                    Protezione attiva
                  </label>
                  <label className="flex items-center gap-2">
                    Dadi extra
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={p.extraDice}
                      onChange={(e) => {
                        const parsed = Number(e.target.value);
                        const clamped = Number.isFinite(parsed)
                          ? Math.max(0, Math.min(10, Math.trunc(parsed)))
                          : 0;
                        p.onPatchBattle({ extraDice: clamped });
                      }}
                      className="pr-input font-mono-num min-h-10 !w-16"
                    />
                  </label>
                </div>
              </>
            )}

            {(() => {
              const editableSides = (['attacker', 'defender'] as const).filter(
                (side) =>
                  !isLiveNonMaster ||
                  (side === 'attacker'
                    ? isRefOwnedByLocalPlayer(p.attackerRefId)
                    : isRefOwnedByLocalPlayer(p.defenderRefId)),
              );
              if (editableSides.length === 0) {
                return (
                  <p className="text-[var(--pr-text-muted)]">
                    Nessun modificatore modificabile per i tuoi Pokémon
                    attualmente in campo.
                  </p>
                );
              }
              return editableSides.map((side) => {
                const mods =
                  side === 'attacker'
                    ? p.arena.attackerModifiers
                    : p.arena.defenderModifiers;
                const actionNumber =
                  side === 'attacker'
                    ? p.arena.attackerActionNumber
                    : p.arena.defenderActionNumber;
                const sideLabel =
                  side === 'attacker' ? attackerSlotLabel : defenderSlotLabel;
                return (
                  <div key={side} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display font-bold text-[var(--pr-text)]">
                        {sideLabel}
                      </h3>
                      <button
                        type="button"
                        onClick={() => p.onResetModifiers(side)}
                        className="min-h-8 px-2 text-[var(--pr-text-muted)] underline hover:text-[var(--pr-text)]"
                      >
                        Azzera
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="mr-1 text-[var(--pr-text-muted)]">
                        Azione:
                      </span>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          aria-pressed={actionNumber === n}
                          onClick={() => p.onActionNumber(side, n)}
                          className={`font-mono-num min-h-9 min-w-9 rounded-md border text-xs font-semibold transition-colors ${
                            actionNumber === n
                              ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)] text-white'
                              : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                          }`}
                        >
                          {n}ª
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {MODIFIER_KEYS.map(({ key, label }) => {
                        const val = mods[key] ?? 0;
                        return (
                          <div
                            key={key}
                            className="pr-panel-inset flex flex-col items-center py-1"
                          >
                            <span className="text-[10px] font-semibold text-[var(--pr-text-muted)]">
                              {label}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={val <= -6}
                                aria-label={`Riduci ${label} di ${sideLabel}`}
                                onClick={() =>
                                  p.onModifier(
                                    side,
                                    key,
                                    Math.max(-6, Math.min(6, val - 1)),
                                  )
                                }
                                className="h-8 w-8 rounded border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                −
                              </button>
                              <span className="font-mono-num w-6 text-center font-bold text-[var(--pr-text)]">
                                {val > 0 ? `+${val}` : val}
                              </span>
                              <button
                                type="button"
                                disabled={val >= 6}
                                aria-label={`Aumenta ${label} di ${sideLabel}`}
                                onClick={() =>
                                  p.onModifier(
                                    side,
                                    key,
                                    Math.max(-6, Math.min(6, val + 1)),
                                  )
                                }
                                className="h-8 w-8 rounded border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </details>
      </section>

      {/* Cronologia & Dadi */}
      <dialog
        ref={historyRef}
        aria-label="Cronologia e Dadi"
        className="pr-dialog w-[min(92vw,40rem)] p-0"
        onClick={(e) => {
          if (e.target === historyRef.current) historyRef.current?.close();
        }}
      >
        <div className="pr-sheet-header">
          <h2 className="font-display text-lg font-bold">
            Cronologia &amp; Dadi
          </h2>
          <button
            type="button"
            onClick={() => historyRef.current?.close()}
            className="pr-btn-secondary min-h-9 px-3 py-1 text-xs"
          >
            Chiudi
          </button>
        </div>
        <div className="max-h-[75dvh] space-y-4 overflow-y-auto p-4">
          {p.attackerInit && (
            <div className="space-y-1">
              <DiceTray
                dice={[p.attackerInit.die]}
                label={`Iniziativa — ${attackerSlotLabel}`}
              />
              <p className="text-xs text-[var(--pr-text-muted)]">
                Base {p.attackerInit.base} + 1d6 ({p.attackerInit.die}) ={' '}
                {p.attackerInit.total}
              </p>
            </div>
          )}
          {p.defenderInit &&
            !isEnemyDetailsHiddenForRef(p.defenderRefId, p.defender) && (
              <div className="space-y-1">
                <DiceTray
                  dice={[p.defenderInit.die]}
                  label={`Iniziativa — ${defenderSlotLabel}`}
                />
                <p className="text-xs text-[var(--pr-text-muted)]">
                  Base {p.defenderInit.base} + 1d6 ({p.defenderInit.die}) ={' '}
                  {p.defenderInit.total}
                </p>
              </div>
            )}
          {p.accuracyResult && (
            <div className="space-y-1">
              <DiceTray
                dice={p.accuracyResult.diceRoll.dice}
                label="Precisione"
              />
              <p className="text-xs text-[var(--pr-text-muted)]">
                {p.accuracyResult.summaryText}
              </p>
            </div>
          )}
          {p.reactionResult && (
            <div className="space-y-1">
              <DiceTray
                dice={p.reactionResult.diceRoll.dice}
                label={
                  p.reactionResult.reactionType === 'evasion'
                    ? 'Schivata'
                    : 'Contrasto'
                }
              />
              <p className="text-xs text-[var(--pr-text-muted)]">
                {p.reactionResult.summaryText}
              </p>
            </div>
          )}
          {p.damageResult && (
            <div className="space-y-1">
              <DiceTray dice={p.damageResult.diceRoll.dice} label="Danno" />
              {!hideCombatBreakdownDetails && (
                <p className="text-xs text-[var(--pr-text-muted)]">
                  {p.damageResult.formulaSummaryText}
                </p>
              )}
            </div>
          )}
          {p.captureResult && (
            <div className="space-y-1">
              <DiceTray dice={p.captureResult.roll.dice} label="Cattura" />
              <p className="text-xs text-[var(--pr-text-muted)]">
                {p.captureResult.summaryText}
              </p>
            </div>
          )}

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[var(--pr-text)]">
                Registro completo
              </h3>
              {!isLiveNonMaster && (
                <button
                  type="button"
                  onClick={p.onClearLog}
                  className="min-h-8 px-2 text-xs text-[var(--pr-text-muted)] underline hover:text-[var(--pr-text)]"
                >
                  Pulisci
                </button>
              )}
            </div>
            {p.arena.combatLog.length === 0 ? (
              <p className="text-xs text-[var(--pr-text-muted)]">
                Nessuna azione registrata.
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {p.arena.combatLog.map((entry) => (
                  <li
                    key={entry.id}
                    className="pr-panel-inset px-3 py-1.5 text-[var(--pr-text)]"
                  >
                    <span className="font-mono-num mr-2 font-bold text-[var(--pr-text-muted)]">
                      [R{entry.round}]
                    </span>
                    {entry.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </dialog>
    </div>
  );
}
