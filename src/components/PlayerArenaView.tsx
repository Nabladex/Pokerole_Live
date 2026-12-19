import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Backpack,
  BellRing,
  CheckCircle2,
  Dices,
  Flame,
  Heart,
  History,
  RefreshCw,
  Shield,
  SkipForward,
  Sparkles,
  Swords,
  Users,
  X,
  Zap,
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
  resolveDynamicMoveBonus,
  resolveSpecialDamageFormula,
  sortTurnEntries,
  stripWildNicknameSuffix,
  type AccuracyRollResult,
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
import { doesMoveBypassSubstitute } from '../engine/moveFormulas';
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

function hpColor(ratio: number): string {
  if (ratio > 0.5) return 'bg-emerald-500';
  if (ratio >= 0.2) return 'bg-amber-400';
  return 'bg-red-500';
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
    return 'border-sky-400/40 bg-sky-500/15 text-sky-200';
  }
  if (kind === 'npc') {
    return 'border-violet-400/45 bg-violet-500/15 text-violet-200';
  }
  return 'border-amber-400/45 bg-amber-500/15 text-amber-200';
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
}: HudCardProps) {
  if (!pokemon || !species || !derived) {
    return (
      <div className="rounded-2xl border border-dashed border-[#303a4f] bg-[#10141c] p-4 text-sm text-slate-400">
        {emptyLabel}: nessun Pokémon. Usa <strong>SQUADRA</strong> per sceglierne
        uno.
      </div>
    );
  }
  const cleanName = formatDisplayName(pokemon.nickname);
  const ratio =
    derived.maxHp > 0
      ? Math.max(0, Math.min(1, pokemon.currentHp / derived.maxHp))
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
    <div className="rounded-2xl border border-[#283142] bg-[#151922] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex max-w-[180px] items-center gap-1 truncate rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${ownerBadgeClass(ownerBadge.kind)}`}
          >
            <span aria-hidden="true">{ownerBadgeIcon(ownerBadge.kind)}</span>
            <span className="truncate">{ownerBadge.label}</span>
          </span>
          <span className="rounded-md bg-slate-800/80 px-1.5 py-0.5 text-[9px] font-semibold text-slate-300">
            {roleTag}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {pokemon.transformedState && (
            <span className="rounded-md border border-fuchsia-400/60 bg-fuchsia-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-fuchsia-100">
              🎭 Trasformato ({pokemon.transformedState.copiedName})
            </span>
          )}
          {isMega && (
            <span className="rounded-md border border-purple-400/60 bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-purple-200">
              MEGA
            </span>
          )}
          {isGigamax && (
            <span className="rounded-md border border-pink-400/60 bg-pink-500/25 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-pink-100">
              G-MAX
              {transform?.roundsRemaining ? ` • ${transform.roundsRemaining}R` : ''}
            </span>
          )}
          {isDynamax && (
            <span className="rounded-md border border-red-400/60 bg-red-500/20 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-red-100">
              DYNAMAX
              {transform?.roundsRemaining ? ` • ${transform.roundsRemaining}R` : ''}
            </span>
          )}
          {isTera && transform?.teraType && (
            <span className="inline-flex items-center gap-1 rounded-md border border-sky-400/60 bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-100">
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
          <h2 className="font-display truncate text-lg font-bold text-slate-100">
            {cleanName}
          </h2>
          {megaForm && (
            <p className="truncate text-[11px] font-semibold text-purple-300">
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
        <div className="flex items-baseline justify-between text-xs">
          <span className="font-bold text-slate-300">PS</span>
          <span className="font-mono-num text-slate-100">
            {hideNumbers ? '???' : `${pokemon.currentHp}/${derived.maxHp}`}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={`PS di ${cleanName}`}
          aria-valuemin={0}
          aria-valuemax={derived.maxHp}
          aria-valuenow={pokemon.currentHp}
          className="mt-1 h-3 overflow-hidden rounded-full bg-[#0d1015] ring-1 ring-[#303a4f]"
        >
          <div
            className={`h-full rounded-full transition-[width] duration-500 motion-reduce:transition-none ${hpColor(ratio)}`}
            style={{ width: `${ratio * 100}%` }}
          />
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
        {!hideNumbers && (
          <span
            className="flex items-center gap-1"
            aria-label={`Forza di Volontà ${pokemon.currentWill} su ${derived.maxWill}`}
          >
            <Heart className="h-3.5 w-3.5 text-pink-400" aria-hidden="true" />
            <span className="flex gap-0.5" aria-hidden="true">
              {Array.from({ length: derived.maxWill }, (_, i) => (
                <span
                  key={i}
                  className={`h-2.5 w-2.5 rounded-full ${i < pokemon.currentWill ? 'bg-pink-400' : 'bg-[#303a4f]'}`}
                />
              ))}
            </span>
          </span>
        )}
        {pokemon.statuses.map((st) => (
          <span
            key={st.id}
            title={STATUS_LABELS_IT[st.id]}
            className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold text-amber-200"
          >
            <Flame className="h-3 w-3" aria-hidden="true" />
            {STATUS_SHORT[st.id]}
          </span>
        ))}
        {pokemon.flinched && (
          <span className="rounded-md border border-orange-400/50 bg-orange-500/20 px-1.5 py-0.5 text-[11px] font-bold text-orange-200">
            Tentennamento
          </span>
        )}
        {trappedRounds > 0 && (
          <span className="rounded-md border border-fuchsia-400/50 bg-fuchsia-500/20 px-1.5 py-0.5 text-[11px] font-bold text-fuchsia-200">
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
            className="rounded-md border border-indigo-400/60 bg-indigo-500/20 px-1.5 py-0.5 text-[11px] font-bold text-indigo-100"
          >
            {hideNumbers ? '🪆 Sostituto' : `🪆 Sostituto ${substituteHp} PS`}
          </span>
        )}
        {perishSongRounds > 0 && (
          <span
            title="Cambia Pokémon prima della fine del round per azzerare!"
            className={`rounded-md border px-1.5 py-0.5 text-[11px] font-bold ${
              perishSongRounds <= 1
                ? 'animate-pulse border-red-400/70 bg-red-500/25 text-red-100'
                : 'border-amber-400/60 bg-amber-500/20 text-amber-100'
            }`}
          >
            🎵 Ultimocanto: {perishSongRounds}
          </span>
        )}
        {pokemon.chargingMove && (
          <span className="rounded-md border border-amber-400/60 bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-bold text-amber-100">
            ⚡ Carica: {pokemon.chargingMove.moveNameIt}
          </span>
        )}
        {pokemon.outOfRange && (
          <span className="rounded-md border border-sky-400/60 bg-sky-500/20 px-1.5 py-0.5 text-[11px] font-bold text-sky-100">
            🕳️ Fuori Tiro: {pokemon.outOfRange.moveNameIt}
          </span>
        )}
        {painActive && (
          <span className="rounded-md border border-red-500/40 bg-red-500/15 px-1.5 py-0.5 text-[11px] font-bold text-red-200">
            Dolore −{Math.max(0, derived.pain.penalty - ignoredPain)}
          </span>
        )}
        {pokemon.itemKnockedOff && (
          <span className="inline-flex items-center gap-1 rounded-md border border-rose-400/45 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
            <span>🚫 Strumento rimosso</span>
            {pokemon.heldItem && (
              <span className="line-through opacity-70">
                {data.itemsMap[pokemon.heldItem]?.nameIt ?? pokemon.heldItem}
              </span>
            )}
          </span>
        )}
        {isAirBalloonActive(pokemon, data.itemsMap) && (
          <span className="rounded-md border border-sky-400/50 bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-200">
            🎈 Palloncino
          </span>
        )}
        {pokemon.isSeeded && (
          <span className="rounded-md border border-emerald-400/50 bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
            🌱 Parassiseme
          </span>
        )}
        {pokemon.isCursed && (
          <span className="rounded-md border border-purple-400/50 bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold text-purple-200">
            👻 Maledizione
          </span>
        )}
        {hasAbility(pokemon, 'fantasmanto', 'disguise') && (
          <span
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
              pokemon.disguiseBroken
                ? 'border-slate-500/50 bg-slate-700/40 text-slate-300'
                : 'border-violet-400/50 bg-violet-500/20 text-violet-200'
            }`}
          >
            🎭 Fantasmanto: {pokemon.disguiseBroken ? 'Rotto' : 'Intatto'}
          </span>
        )}
        {hasAbility(pokemon, 'gelofaccia', 'ice-face') && (
          <span
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
              pokemon.iceFaceBroken
                ? 'border-slate-500/50 bg-slate-700/40 text-slate-300'
                : 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
            }`}
          >
            🧊 Gelofaccia: {pokemon.iceFaceBroken ? 'Rotta' : 'Intatta'}
          </span>
        )}
        {hasAbility(pokemon, 'accendilotta', 'stance-change') && (
          <span
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${
              pokemon.bladeFormeActive
                ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
                : 'border-sky-400/50 bg-sky-500/20 text-sky-200'
            }`}
          >
            {pokemon.bladeFormeActive ? '⚔️ Spada' : '🛡️ Scudo'}
          </span>
        )}
        {pokemon.volatileAbilityId && (
          <span className="rounded-md border border-teal-400/50 bg-teal-500/20 px-1.5 py-0.5 text-[10px] font-bold text-teal-200">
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
        'border-amber-400/50 bg-amber-500/20 text-amber-100',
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
      className: 'border-sky-400/50 bg-sky-500/20 text-sky-100',
    };
  }
  if (mv.target === 'allFoes') {
    return {
      label: '🎯 Tutti i nemici',
      className: 'border-rose-400/50 bg-rose-500/20 text-rose-100',
    };
  }
  if (mv.target === 'area') {
    return {
      label: '💥 Ad Area',
      className: 'border-orange-400/50 bg-orange-500/20 text-orange-100',
    };
  }
  if (mv.target === 'ally' || mv.target === 'allies') {
    return {
      label: '🤝 Alleato',
      className: 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100',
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
  for (const r of redirections) {
    if (r.refId !== refId) continue;
    if (r.kind === 'follow_me') {
      badges.push({
        label: '📣 Sonoqui',
        className: 'border-amber-400/60 bg-amber-500/20 text-amber-100',
      });
    } else if (r.kind === 'rage_powder') {
      badges.push({
        label: '🍄 Polverabbia',
        className: 'border-lime-400/60 bg-lime-500/20 text-lime-100',
      });
    } else if (r.kind === 'bodyguard') {
      badges.push({
        label: '🛡️ Fai da Scudo',
        className: 'border-sky-400/60 bg-sky-500/20 text-sky-100',
      });
    }
  }
  if (hasAbility(pokemon, 'parafulmine') || hasAbility(pokemon, 'lightning-rod')) {
    badges.push({
      label: '⚡ Parafulmine',
      className: 'border-yellow-400/60 bg-yellow-500/20 text-yellow-100',
    });
  }
  if (hasAbility(pokemon, 'acquascolo') || hasAbility(pokemon, 'storm-drain')) {
    badges.push({
      label: '💧 Acquascolo',
      className: 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100',
    });
  }
  if (hasTelepathyAbility(pokemon)) {
    badges.push({
      label: '🧠 Telepatia',
      className: 'border-violet-400/60 bg-violet-500/20 text-violet-100',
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
      className: 'border-amber-400/50 bg-amber-500/15 text-amber-100',
    };
  }
  const choice = prompt.reactionChoice ?? prompt.resolvedChoice;
  if (choice === 'dodge') {
    return {
      text: `💨 ${prompt.defenderName}: Schiva`,
      className: 'border-sky-400/50 bg-sky-500/15 text-sky-100',
    };
  }
  if (choice === 'shield' || choice === 'reaction_move') {
    return {
      text: `🛡️ ${prompt.defenderName}: Scudo`,
      className: 'border-cyan-400/50 bg-cyan-500/15 text-cyan-100',
    };
  }
  if (choice === 'clash') {
    return {
      text: `⚔️ ${prompt.defenderName}: Contrasta`,
      className: 'border-violet-400/50 bg-violet-500/15 text-violet-100',
    };
  }
  if (choice === 'auto_immune') {
    return {
      text: `✨ ${prompt.defenderName}: Immune`,
      className: 'border-emerald-400/50 bg-emerald-500/15 text-emerald-100',
    };
  }
  return {
    text: `💥 ${prompt.defenderName}: Incassa`,
    className: 'border-slate-400/50 bg-slate-600/25 text-slate-200',
  };
}

export function PlayerArenaView(p: PlayerArenaViewProps) {
  const [panel, setPanel] = useState<Panel>(null);
  const [teamSide, setTeamSide] = useState<Side>('attacker');
  const [bagTargetRefId, setBagTargetRefId] = useState<string>('');
  const [bagFeedback, setBagFeedback] = useState<string | null>(null);
  const [multiHitSelection, setMultiHitSelection] = useState<{
    moveId: string | null;
    count: number;
  } | null>(null);
  const [lastHandledReqKey, setLastHandledReqKey] = useState<string | null>(
    null,
  );
  const [showHitExceptions, setShowHitExceptions] = useState(false);
  const [playerMultiKoSelections, setPlayerMultiKoSelections] = useState<
    Record<string, string>
  >({});
  const historyRef = useRef<HTMLDialogElement>(null);
  const lastAutoTeamKeyRef = useRef<string | null>(null);

  const allSpecies = useMemo(
    () => Object.values(p.data.speciesMap),
    [p.data.speciesMap],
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
  const autoTeamKey = hasPivot
    ? `pivot:${p.pendingPivotSwitch!.fromRefId}:${p.pendingPivotSwitch!.moveNameIt}`
    : isAttackerKo && p.attackerRefId
      ? `ko:${p.attackerRefId}`
      : null;

  useEffect(() => {
    if (autoTeamKey && lastAutoTeamKeyRef.current !== autoTeamKey) {
      lastAutoTeamKeyRef.current = autoTeamKey;
      setTeamSide('attacker');
      setPanel('team');
    } else if (!autoTeamKey) {
      lastAutoTeamKeyRef.current = null;
    }
  }, [autoTeamKey]);

  const selectedMoveMaxHits = p.selectedMove
    ? detectMoveMultiHit(p.selectedMove)
    : 1;
  const multiHitCount =
    multiHitSelection?.moveId === p.activeMoveId
      ? multiHitSelection.count
      : selectedMoveMaxHits > 1
        ? selectedMoveMaxHits
        : 1;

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

  const togglePanel = (next: Exclude<Panel, null>) =>
    setPanel((cur) => (cur === next ? null : next));

  const hit = p.accuracyResult?.hit ?? false;
  const canApplyDamage =
    Boolean(p.damageResult) && hit && !p.damageApplied;
  const canApplyEffects =
    hit &&
    !p.effectsApplied &&
    (p.selectedMove?.category === 'Support' || p.damageApplied);
  const canReact = Boolean(p.accuracyResult) && hit && !p.damageApplied;

  const attackerTransform = p.battlefield.attackerTransform;
  const isAttackerDynamax =
    attackerTransform?.kind === 'dynamax' ||
    attackerTransform?.kind === 'gigamax';
  const isAttackerGigamax = attackerTransform?.kind === 'gigamax';

  const moves = useMemo(
    () => p.attacker?.knownMoveIds ?? [],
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
    const addSide = (side: Side, pk: PokemonInstance | null) => {
      if (!pk) return;
      const maxHp =
        side === 'defender'
          ? p.defenderDerived?.maxHp
          : p.attackerDerived?.maxHp;
      const targetTransform =
        side === 'defender'
          ? p.battlefield.attackerTransform
          : p.battlefield.defenderTransform;
      const targetSpecies =
        side === 'defender' ? p.attackerSpecies : p.defenderSpecies;
      const targetTypes =
        targetTransform?.kind === 'terastallize' && targetTransform.teraType
          ? ([targetTransform.teraType] as const)
          : targetSpecies?.types;
      for (const id of pk.knownMoveIds) {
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
    if (canReact) {
      addSide('defender', p.defender);
    }
    if (p.attacker && p.attackerRefId !== p.defenderRefId) {
      addSide('attacker', p.attacker);
    }
    if (!canReact && p.defender && p.defenderRefId !== p.attackerRefId) {
      addSide('defender', p.defender);
    }
    return entries;
  }, [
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
    canReact,
  ]);

  const selectedMoveFormulaPills = useMemo(() => {
    if (!p.selectedMove || !p.attacker || !p.defender) return [];
    const pills: Array<{ kind: 'formula' | 'dynamic'; text: string }> = [];
    const special = resolveSpecialDamageFormula({
      move: p.selectedMove,
      attacker: p.attacker,
      defender: p.defender,
    });
    if (special) {
      pills.push({ kind: 'formula', text: special.labelIt });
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
      if (
        dynamic.bonusDice !== 0 ||
        dynamic.notes.length > 0 ||
        dynamic.knockOffDefenderItem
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
    p.attackerSpecies,
    p.defenderSpecies,
    p.attackerDerived,
    p.defenderDerived,
    p.arena.attackerModifiers,
    p.arena.defenderModifiers,
    p.activeWeather,
    p.data.itemsMap,
  ]);

  const message = (() => {
    if (p.captureResult) return p.captureResult.summaryText;
    if (p.accuracyResult && p.attacker && p.selectedMove) {
      const moveLabel = isAttackerDynamax
        ? mapMoveToDynamaxMove(p.selectedMove, isAttackerGigamax).dynamaxNameIt
        : p.selectedMove.nameIt;
      const base = `${p.attacker.nickname} usa ${moveLabel}!`;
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
    'min-h-12 rounded-xl border-2 px-3 py-2 text-sm font-extrabold tracking-wide transition-colors';
  const menuBtn = (id: Exclude<Panel, null>, tone: string) =>
    `${actionBtn} ${panel === id ? `${tone} text-white` : 'border-[#303a4f] bg-[#151922] text-slate-100 hover:bg-[#1c222e]'}`;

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

  const activeTurnNextAction = activeTurnEntry
    ? getNextActionNumberForEntry(activeTurnEntry)
    : 1;
  const activeTurnPenalty = Math.max(0, activeTurnNextAction - 1);

  const pendingReaction =
    p.arena.pendingReaction?.status === 'pending'
      ? p.arena.pendingReaction
      : null;
  const isLocalDefenderReaction = Boolean(
    pendingReaction &&
      (!p.isLive ||
        (Boolean(p.roomPlayerId) &&
          pendingReaction.defenderOwnerId === p.roomPlayerId)),
  );
  const isWaitingForOtherDefenderReaction = Boolean(
    p.isLive &&
      pendingReaction &&
      !isLocalDefenderReaction &&
      p.ownTeam.some((it) => it.refId === pendingReaction.attackerRefId),
  );
  const pendingDefenderPokemon = pendingReaction
    ? (combatantByRefId.get(pendingReaction.defenderRefId) ?? p.defender)
    : null;
  const pendingDefenderReactionMoves = useMemo(() => {
    if (!pendingDefenderPokemon) return [];
    const maxHp =
      pendingDefenderPokemon === p.defender
        ? p.defenderDerived?.maxHp
        : undefined;
    const pendingAttackerPokemon = pendingReaction
      ? (combatantByRefId.get(pendingReaction.attackerRefId) ?? p.attacker)
      : p.attacker;
    const pendingAttackerSpecies = pendingAttackerPokemon
      ? p.data.speciesMap[pendingAttackerPokemon.speciesId]
      : p.attackerSpecies;
    const targetTypes =
      p.battlefield.attackerTransform?.kind === 'terastallize' &&
      p.battlefield.attackerTransform.teraType
        ? ([p.battlefield.attackerTransform.teraType] as const)
        : pendingAttackerSpecies?.types;
    const results: Array<{
      move: MoveData;
      priorityTag?: 'Burla' | 'Aliraffica';
      targetImmune?: boolean;
      immuneReason?: string;
    }> = [];
    for (const id of pendingDefenderPokemon.knownMoveIds) {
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
    p.attacker,
    p.attackerSpecies,
    p.defender,
    p.defenderDerived?.maxHp,
    p.battlefield.attackerTransform,
    p.data.movesMap,
    p.data.speciesMap,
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
  const slotByRefId = useMemo(() => {
    const map = new Map<string, PlayerBattleSlotInfo>();
    for (const s of p.combatantSlots ?? []) map.set(s.refId, s);
    return map;
  }, [p.combatantSlots]);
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
  const activeRedirections = p.activeRedirections ?? [];

  const allBatchReactions = useMemo<PendingReactionPrompt[]>(() => {
    if (p.pendingReactions && p.pendingReactions.length > 0) {
      return p.pendingReactions;
    }
    if (p.arena.pendingReactions && p.arena.pendingReactions.length > 0) {
      return p.arena.pendingReactions;
    }
    return pendingReaction ? [pendingReaction] : [];
  }, [p.pendingReactions, p.arena.pendingReactions, pendingReaction]);

  const playerPendingReactions = useMemo<PendingReactionPrompt[]>(() => {
    const pendings = allBatchReactions.filter((pr) => pr.status === 'pending');
    if (!p.isLive) return pendings;
    return pendings.filter(
      (pr) =>
        (Boolean(p.roomPlayerId) && pr.defenderOwnerId === p.roomPlayerId) ||
        p.ownTeam.some((it) => it.refId === pr.defenderRefId),
    );
  }, [allBatchReactions, p.isLive, p.roomPlayerId, p.ownTeam]);

  const hasParallelReactionSummary = useMemo(() => {
    if (allBatchReactions.length >= 2) return true;
    if (allBatchReactions.length === 1) {
      const only = allBatchReactions[0];
      return (
        p.isLive &&
        only.status === 'pending' &&
        !playerPendingReactions.some((pr) => pr.id === only.id) &&
        p.ownTeam.some((it) => it.refId === only.attackerRefId)
      );
    }
    return false;
  }, [allBatchReactions, p.isLive, playerPendingReactions, p.ownTeam]);

  const resolvedBatchReactionsCount = useMemo(
    () => allBatchReactions.filter((pr) => pr.status !== 'pending').length,
    [allBatchReactions],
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

  const effectivePlayerMultiKoSelections = useMemo(() => {
    const result: Record<string, string> = {};
    const used = new Set<string>();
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
        continue;
      }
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

  const getDefenderReactionMovesForPrompt = (
    prompt: PendingReactionPrompt,
  ): Array<{
    move: MoveData;
    priorityTag?: 'Burla' | 'Aliraffica';
    targetImmune?: boolean;
    immuneReason?: string;
  }> => {
    const defMon = combatantByRefId.get(prompt.defenderRefId) ?? p.defender;
    if (!defMon) return [];
    const maxHp =
      slotByRefId.get(prompt.defenderRefId)?.maxHp ??
      (defMon === p.defender ? p.defenderDerived?.maxHp : undefined);
    const atkMon = combatantByRefId.get(prompt.attackerRefId) ?? p.attacker;
    const atkSp = atkMon ? p.data.speciesMap[atkMon.speciesId] : p.attackerSpecies;
    const targetTypes =
      prompt.attackerRefId === p.attackerRefId &&
      p.battlefield.attackerTransform?.kind === 'terastallize' &&
      p.battlefield.attackerTransform.teraType
        ? ([p.battlefield.attackerTransform.teraType] as const)
        : atkSp?.types;
    const results: Array<{
      move: MoveData;
      priorityTag?: 'Burla' | 'Aliraffica';
      targetImmune?: boolean;
      immuneReason?: string;
    }> = [];
    for (const id of defMon.knownMoveIds) {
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

  const controlsAttacker = Boolean(
    !p.isLive ||
      (p.attackerRefId &&
        p.ownTeam.some((it) => it.refId === p.attackerRefId)),
  );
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

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {p.isLive && p.roomCode && (
        <p className="text-center text-xs text-emerald-300">
          Stanza Live {p.roomCode}: tutti vedono lo scontro in tempo reale.
        </p>
      )}

      {/* Banner celebrativo Vittoria! Incontro concluso */}
      {p.victoryBanner && (
        <section
          role="region"
          aria-label="Vittoria incontro"
          className="space-y-2.5 rounded-2xl border-2 border-emerald-400/75 bg-gradient-to-br from-emerald-500/20 via-amber-500/10 to-[#121722] p-3.5 text-xs text-emerald-50 shadow-md shadow-emerald-500/10"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-sm font-extrabold text-emerald-200">
                🏆 Vittoria! Incontro concluso
              </p>
              <p className="mt-0.5 text-slate-200">
                {p.victoryBanner.reasonLabel}
              </p>
            </div>
            {!p.isLive && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono-num rounded-md border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 text-[11px] font-extrabold text-amber-100">
                  +₽{p.victoryBanner.summary.suggestedMoney}
                </span>
                <span className="font-mono-num rounded-md border border-sky-400/50 bg-sky-500/20 px-2 py-0.5 text-[11px] font-extrabold text-sky-100">
                  +{p.victoryBanner.summary.suggestedTrainingPoints} PA
                </span>
              </div>
            )}
          </div>

          {p.isLive ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-emerald-100/95">
                🏆 Vittoria! In attesa della chiusura lotta e ricompense del
                Master...
              </p>
              {p.onDismissVictoryBanner && (
                <button
                  type="button"
                  onClick={p.onDismissVictoryBanner}
                  className="min-h-9 rounded-lg border border-emerald-400/40 bg-[#10141c]/80 px-3 text-xs font-bold text-emerald-100 hover:bg-[#1c222e]"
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
                  className="min-h-10 flex-1 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-extrabold text-slate-950 transition-colors hover:bg-emerald-400 sm:flex-none"
                >
                  🏆 Riscuoti Ricompense &amp; Pulisci Arena
                </button>
              )}
              {p.onDismissVictoryBanner && (
                <button
                  type="button"
                  onClick={p.onDismissVictoryBanner}
                  className="min-h-10 rounded-xl border border-slate-500/60 bg-[#10141c]/85 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-[#1c222e]"
                >
                  Continua Scena
                </button>
              )}
            </div>
          )}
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
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-cyan-400/60 bg-cyan-500/15 px-3.5 py-2.5 text-xs text-cyan-50"
            >
              <div className="min-w-0 flex-1">
                <p className="font-extrabold text-cyan-200">
                  ✨ Abilità d&apos;Ingresso — {prompt.pokemonName} (
                  {prompt.abilityNameIt})
                </p>
                <p className="mt-0.5 text-cyan-100/90">{prompt.summaryIt}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {p.onApplyEntryAbility && (
                  <button
                    type="button"
                    onClick={() => p.onApplyEntryAbility?.(prompt.id)}
                    className="min-h-9 rounded-lg bg-cyan-400 px-3 text-xs font-extrabold text-slate-950 hover:bg-cyan-300"
                  >
                    Applica
                  </button>
                )}
                {p.onDismissEntryAbility && (
                  <button
                    type="button"
                    onClick={() => p.onDismissEntryAbility?.(prompt.id)}
                    className="min-h-9 rounded-lg border border-cyan-400/40 bg-[#10141c]/80 px-2.5 text-xs font-bold text-cyan-100 hover:bg-[#1c222e]"
                  >
                    Ignora
                  </button>
                )}
              </div>
            </div>
          ))}
        </section>
      )}

      {masterReq && (
        <section
          role="region"
          aria-label="Richiesta del Master in Arena"
          className="rounded-2xl border-2 border-amber-400/60 bg-amber-500/10 p-3.5 text-xs text-amber-50"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-start gap-2">
              <BellRing
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="font-bold text-amber-200">
                  Richiesta del Master — {masterReqLabel} (
                  {masterReq.subject === 'trainer' ? 'Allenatore' : 'Pokémon'})
                </p>
                {masterReq.reason.trim() && (
                  <p className="mt-0.5 text-slate-100">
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
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-400/35 bg-[#151922] text-amber-200 hover:bg-[#262f40]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {masterReq.kind === 'arena_reaction' && (
              <>
                {masterReq.reaction === 'dodge' && canReact && (
                  <button
                    type="button"
                    onClick={() => p.onReaction('evasion')}
                    className="min-h-9 rounded-lg bg-sky-500 px-3 text-xs font-extrabold text-slate-950 hover:bg-sky-400"
                  >
                    Schiva ora
                  </button>
                )}
                {masterReq.reaction === 'clash' && canReact && p.hasClashMove && (
                  <button
                    type="button"
                    onClick={() => p.onReaction('clash')}
                    className="min-h-9 rounded-lg bg-violet-500 px-3 text-xs font-extrabold text-white hover:bg-violet-400"
                  >
                    Contrasta ora
                  </button>
                )}
                {masterReq.reaction === 'arena_action' && panel !== 'fight' && (
                  <button
                    type="button"
                    onClick={() => setPanel('fight')}
                    className="min-h-9 rounded-lg border border-[#e5484d] bg-[#e5484d]/20 px-3 text-xs font-bold text-red-100"
                  >
                    Apri LOTTA
                  </button>
                )}
                {p.onCompleteMasterRequest && (
                  <button
                    type="button"
                    onClick={() =>
                      p.onCompleteMasterRequest?.(
                        `${masterReqLabel} eseguita${p.attacker ? ` (${p.attacker.nickname})` : ''}`,
                      )
                    }
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Conferma {masterReqLabel}
                  </button>
                )}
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
                    className="min-h-9 rounded-lg bg-emerald-600 px-3 text-xs font-extrabold text-white hover:bg-emerald-500"
                  >
                    Apri SQUADRA
                  </button>
                )}
                <span className="text-[11px] text-amber-100/90">
                  Scegli un Pokémon in SQUADRA per completare automaticamente.
                </span>
                {p.attacker && p.onCompleteMasterRequest && (
                  <button
                    type="button"
                    onClick={() =>
                      p.onCompleteMasterRequest?.(
                        `${masterReqLabel}: ${p.attacker!.nickname}`,
                      )
                    }
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-3 text-xs font-bold text-emerald-100 hover:bg-emerald-500/25"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Conferma {p.attacker.nickname}
                  </button>
                )}
              </>
            )}
          </div>
        </section>
      )}

      {/* Striscia Turni Compatta (Battle HUD) sopra il Campo */}
      {turnTracker?.active && sortedTurnEntries.length > 0 ? (
        <section
          aria-label="Striscia Turni"
          className="space-y-2 rounded-2xl border border-[#283142] bg-[#121722] p-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono-num rounded-md border border-sky-400/45 bg-sky-500/15 px-2 py-0.5 text-[11px] font-extrabold text-sky-200">
                Round {turnTracker.round}
              </span>
              {trickRoomActive && (
                <span className="rounded-md border border-fuchsia-400/60 bg-fuchsia-500/20 px-2 py-0.5 text-[11px] font-bold text-fuchsia-100">
                  Distortozona ⇅
                </span>
              )}
              {turnTracker.freeplayPaused && (
                <span className="rounded-md border border-amber-400/60 bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-100">
                  Pausa Roleplay
                </span>
              )}
            </div>

            {isLocalPlayersTurn && activeTurnEntry && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-emerald-400/60 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-extrabold text-emerald-100">
                <span>
                  {isLocalTrainerTurn
                    ? '🎯 È IL TURNO DEL TUO ALLENATORE!'
                    : '🎯 È IL TUO TURNO!'}
                </span>
                <span className="font-mono-num font-bold text-emerald-200/90">
                  Azione {activeTurnNextAction}/{SOFT_MAX_ACTIONS_PER_ROUND}
                  {activeTurnPenalty > 0 ? ` • −${activeTurnPenalty}d6` : ''}
                </span>
              </div>
            )}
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
                      ? 'border-emerald-400 bg-emerald-500/15 shadow-sm shadow-emerald-500/10'
                      : isKo
                        ? 'border-slate-700/60 bg-[#0d1015] opacity-55'
                        : entry.turnCompleted
                          ? 'border-[#242d3e] bg-[#0f131b] opacity-75'
                          : 'border-[#2d374b] bg-[#151922]'
                  }`}
                >
                  {isTrainerEntry ? (
                    <span
                      aria-hidden="true"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sky-400/45 bg-sky-500/15 text-base"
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
                      <span className="truncate text-xs font-bold text-slate-100">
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
                          overLimit ? 'text-amber-300' : 'text-sky-300'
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
                          overLimit ? 'text-amber-300' : 'text-slate-300'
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
                              ? 'bg-rose-600/80 text-white'
                              : isCurrent
                                ? 'bg-emerald-500 text-slate-950'
                                : entry.turnCompleted
                                  ? 'bg-slate-700/80 text-slate-300'
                                  : 'bg-amber-500/25 text-amber-200'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      )}
                      {pkmn?.chargingMove && (
                        <span className="inline-block max-w-[110px] truncate rounded border border-amber-400/50 bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold text-amber-100">
                          ⚡ Carica: {pkmn.chargingMove.moveNameIt}
                        </span>
                      )}
                      {pkmn?.outOfRange && (
                        <span className="inline-block max-w-[110px] truncate rounded border border-sky-400/50 bg-sky-500/20 px-1 py-0.5 text-[9px] font-bold text-sky-100">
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
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-emerald-400/60 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-50"
            >
              <span className="font-extrabold text-emerald-100">
                🎯 È IL TURNO DEL TUO ALLENATORE! ({activeTurnEntry.displayName})
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setBagFeedback(null);
                    setPanel('bag');
                  }}
                  className="min-h-8 rounded-lg border border-teal-400/60 bg-teal-500/20 px-2.5 text-[11px] font-extrabold text-teal-100 hover:bg-teal-500/30"
                >
                  BORSA
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('capture')}
                  className="min-h-8 rounded-lg border border-amber-400/60 bg-amber-500/20 px-2.5 text-[11px] font-extrabold text-amber-100 hover:bg-amber-500/30"
                >
                  CATTURA
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('actions')}
                  className="min-h-8 rounded-lg border border-sky-400/60 bg-sky-500/20 px-2.5 text-[11px] font-extrabold text-sky-100 hover:bg-sky-500/30"
                >
                  AZIONI
                </button>
                {canAdvanceTurn && p.onCompleteTurn && (
                  <button
                    type="button"
                    onClick={p.onCompleteTurn}
                    className="min-h-8 rounded-lg bg-emerald-400 px-2.5 text-[11px] font-extrabold text-slate-950 hover:bg-emerald-300"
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
              className="flex items-center gap-2 rounded-xl border border-amber-400/45 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200"
            >
              <AlertTriangle
                className="h-3.5 w-3.5 shrink-0 text-amber-300"
                aria-hidden="true"
              />
              <span>
                <strong>{activeTurnEntry.displayName}</strong> ha già raggiunto{' '}
                {activeTurnEntry.actionsUsed}/{SOFT_MAX_ACTIONS_PER_ROUND} azioni
                in questo Round (limite morbido — puoi comunque proseguire).
              </span>
            </div>
          )}

          {activeTurnEntry && isOverRoundSwitchLimit(activeTurnEntry) && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-amber-400/45 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200"
            >
              <AlertTriangle
                className="h-3.5 w-3.5 shrink-0 text-amber-300"
                aria-hidden="true"
              />
              <span>
                <strong>{activeTurnEntry.displayName}</strong> ha superato i{' '}
                {FREE_SWITCHES_PER_ROUND} cambi gratuiti nel Round (
                {activeTurnEntry.switchesUsedThisRound} cambi — avviso morbido).
              </span>
            </div>
          )}
        </section>
      ) : (
        !p.isLive &&
        p.onStartBattleTurnTracker && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#283142] bg-[#121722] px-3 py-2 text-xs text-slate-300">
            <span>Turni automatici non avviati</span>
            <button
              type="button"
              onClick={p.onStartBattleTurnTracker}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-amber-400 px-3 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
            >
              <Dices className="h-3.5 w-3.5" aria-hidden="true" />
              Avvia Turni (Iniziativa)
            </button>
          </div>
        )
      )}

      {/* Fascia alta: il Campo */}
      {((p.battlefield.attackerTailwindRounds ?? 0) > 0 ||
        (p.battlefield.defenderTailwindRounds ?? 0) > 0) && (
        <div
          aria-label="Effetti di campo attivi"
          className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-teal-400/35 bg-teal-500/10 px-3 py-1.5 text-[11px] font-bold text-teal-200"
        >
          {(p.battlefield.attackerTailwindRounds ?? 0) > 0 && (
            <span className="rounded-md border border-teal-400/50 bg-teal-500/20 px-2 py-0.5">
              🍃 Ventoincoda Att. ({p.battlefield.attackerTailwindRounds} Rnd)
            </span>
          )}
          {(p.battlefield.defenderTailwindRounds ?? 0) > 0 && (
            <span className="rounded-md border border-teal-400/50 bg-teal-500/20 px-2 py-0.5">
              🍃 Ventoincoda Dif. ({p.battlefield.defenderTailwindRounds} Rnd)
            </span>
          )}
        </div>
      )}
      {isMultiBattle ? (
        <section
          aria-label="Il Campo"
          className="space-y-3 rounded-2xl border border-[#283142] bg-[#10141c]/90 p-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-extrabold uppercase tracking-wider text-slate-300">
              {p.battleSides?.format === 'horde'
                ? '⚔️ Campo Orda'
                : '⚔️ Campo 2v2'}
            </span>
            <span className="text-slate-400">
              Tocca un Pokémon per aggiungerlo/rimuoverlo come bersaglio
            </span>
          </div>

          {/* Fila superiore — Avversari / Orda */}
          <div className="space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-rose-300/90">
              Avversari ({foeSlots.length})
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {foeSlots.map((slot) => {
                const isKo = slot.pokemon.currentHp <= 0;
                const isTarget = activeTargetIdSet.has(slot.refId);
                const hideHp = Boolean(p.hideEnemyDetails && slot.pokemon.isWild);
                const hpPct =
                  slot.maxHp > 0
                    ? Math.max(0, Math.min(100, (slot.pokemon.currentHp / slot.maxHp) * 100))
                    : 0;
                const badges = getRedirectionBadgesForSlot(
                  slot.refId,
                  slot.pokemon,
                  activeRedirections,
                );
                const statusLabel = slot.pokemon.statuses[0]
                  ? (STATUS_SHORT[slot.pokemon.statuses[0].id] ??
                    STATUS_LABELS_IT[slot.pokemon.statuses[0].id])
                  : null;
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
                    aria-pressed={isTarget}
                    onClick={() => p.onToggleTargetRef?.(slot.refId)}
                    className={`flex flex-col gap-1.5 rounded-xl border-2 p-2 text-left transition-all ${
                      isTarget
                        ? 'border-rose-400 bg-rose-500/20 ring-2 ring-rose-400/50'
                        : isKo
                          ? 'border-slate-700/70 bg-slate-900/60 opacity-60'
                          : 'border-[#2c364b] bg-[#151922] hover:border-rose-400/60'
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
                        <p className="truncate text-xs font-extrabold text-slate-100">
                          {slotDisplayName}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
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
                            <span className="rounded bg-rose-500 px-1.5 py-0.5 text-[9px] font-black text-white">
                              ⊕ Bersaglio
                            </span>
                          )}
                          {isKo && (
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-red-300">
                              💀 KO
                            </span>
                          )}
                          {statusLabel && !isKo && (
                            <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                              {statusLabel}
                            </span>
                          )}
                          {slot.pokemon.transformedState && !isKo && (
                            <span
                              title={`Trasformato (${slot.pokemon.transformedState.copiedName})`}
                              className="rounded border border-fuchsia-400/50 bg-fuchsia-500/20 px-1.5 py-0.5 text-[9px] font-bold text-fuchsia-100"
                            >
                              🎭 {slot.pokemon.transformedState.copiedName}
                            </span>
                          )}
                          {slotSubstituteHp > 0 && !isKo && (
                            <span className="rounded border border-indigo-400/50 bg-indigo-500/20 px-1.5 py-0.5 text-[9px] font-bold text-indigo-100">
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
                                  ? 'animate-pulse border-red-400/70 bg-red-500/25 text-red-100'
                                  : 'border-amber-400/60 bg-amber-500/20 text-amber-100'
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
                        <span className="font-bold text-slate-400">PS</span>
                        <span className="font-mono-num text-slate-200">
                          {hideHp ? '???' : `${slot.pokemon.currentHp}/${slot.maxHp}`}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full transition-all ${
                            hpPct > 50
                              ? 'bg-emerald-400'
                              : hpPct > 25
                                ? 'bg-amber-400'
                                : 'bg-rose-500'
                          }`}
                          style={{ width: hideHp ? '100%' : `${hpPct}%` }}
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
            <p className="text-[10px] font-bold uppercase tracking-wider text-sky-300/90">
              Alleati ({allySlots.length})
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {allySlots.map((slot) => {
                const isKo = slot.pokemon.currentHp <= 0;
                const isAttacker = slot.refId === p.attackerRefId;
                const isTarget = activeTargetIdSet.has(slot.refId);
                const isMine =
                  !p.isLive ||
                  (Boolean(p.roomPlayerId) && slot.ownerId === p.roomPlayerId) ||
                  p.ownTeam.some((it) => it.refId === slot.refId);
                const hpPct =
                  slot.maxHp > 0
                    ? Math.max(0, Math.min(100, (slot.pokemon.currentHp / slot.maxHp) * 100))
                    : 0;
                const badges = getRedirectionBadgesForSlot(
                  slot.refId,
                  slot.pokemon,
                  activeRedirections,
                );
                const statusLabel = slot.pokemon.statuses[0]
                  ? (STATUS_SHORT[slot.pokemon.statuses[0].id] ??
                    STATUS_LABELS_IT[slot.pokemon.statuses[0].id])
                  : null;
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
                      isAttacker
                        ? 'border-sky-400 bg-sky-500/20 ring-2 ring-sky-400/40'
                        : isTarget
                          ? 'border-emerald-400 bg-emerald-500/15 ring-2 ring-emerald-400/40'
                          : isKo
                            ? 'border-slate-700/70 bg-slate-900/60 opacity-65'
                            : 'border-[#2c364b] bg-[#151922]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => p.onToggleTargetRef?.(slot.refId)}
                      className="flex w-full items-center gap-2 text-left"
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
                        <p className="truncate text-xs font-extrabold text-slate-100">
                          {slotDisplayName}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1">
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
                            <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                              ⭐ Tuo
                            </span>
                          )}
                          {isAttacker && (
                            <span className="rounded bg-sky-500 px-1.5 py-0.5 text-[9px] font-black text-slate-950">
                              🎯 In azione
                            </span>
                          )}
                          {isTarget && (
                            <span className="rounded bg-emerald-500 px-1.5 py-0.5 text-[9px] font-black text-slate-950">
                              ⊕ Bersaglio
                            </span>
                          )}
                          {isKo && (
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-red-300">
                              💀 KO
                            </span>
                          )}
                          {statusLabel && !isKo && (
                            <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                              {statusLabel}
                            </span>
                          )}
                          {slot.pokemon.transformedState && !isKo && (
                            <span
                              title={`Trasformato (${slot.pokemon.transformedState.copiedName})`}
                              className="rounded border border-fuchsia-400/50 bg-fuchsia-500/20 px-1.5 py-0.5 text-[9px] font-bold text-fuchsia-100"
                            >
                              🎭 {slot.pokemon.transformedState.copiedName}
                            </span>
                          )}
                          {slotSubstituteHp > 0 && !isKo && (
                            <span className="rounded border border-indigo-400/50 bg-indigo-500/20 px-1.5 py-0.5 text-[9px] font-bold text-indigo-100">
                              🪆 Sostituto {slotSubstituteHp} PS
                            </span>
                          )}
                          {slotPerishRounds > 0 && !isKo && (
                            <span
                              title="Cambia Pokémon prima della fine del round per azzerare!"
                              className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                                slotPerishRounds <= 1
                                  ? 'animate-pulse border-red-400/70 bg-red-500/25 text-red-100'
                                  : 'border-amber-400/60 bg-amber-500/20 text-amber-100'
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
                        <span className="font-bold text-slate-400">PS</span>
                        <span className="font-mono-num text-slate-100">
                          {slot.pokemon.currentHp}/{slot.maxHp}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full transition-all ${
                            hpPct > 50
                              ? 'bg-emerald-400'
                              : hpPct > 25
                                ? 'bg-amber-400'
                                : 'bg-rose-500'
                          }`}
                          style={{ width: `${hpPct}%` }}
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
                        className="mt-0.5 min-h-8 w-full rounded-lg border border-sky-400/50 bg-sky-500/15 px-2 py-1 text-[11px] font-bold text-sky-100 hover:bg-sky-500/25"
                      >
                        ⚔️ Agisci
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      ) : (
        <section aria-label="Il Campo" className="grid gap-3 sm:grid-cols-2">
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
            hideNumbers={Boolean(p.hideEnemyDetails && p.defender?.isWild)}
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
            className="space-y-2.5 rounded-2xl border-2 border-red-400/65 bg-red-500/15 px-3.5 py-3 text-xs text-red-50"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-extrabold text-red-200">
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
                    className="flex flex-col gap-1 rounded-xl border border-red-400/40 bg-[#10141c]/90 p-2"
                  >
                    <span className="text-[11px] font-bold text-red-200">
                      Sostituisci {slot.koName} (KO)
                    </span>
                    <select
                      value={chosen}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPlayerMultiKoSelections((prev) => ({
                          ...prev,
                          [slot.koRefId]: val,
                        }));
                      }}
                      className="min-h-9 rounded-lg border border-[#303a4f] bg-[#151922] px-2 text-xs font-semibold text-slate-100"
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
                setPlayerMultiKoSelections({});
                p.onDeployMultiKoReplacements?.(confirmed);
              }}
              className="min-h-10 w-full rounded-xl bg-red-500 px-3 py-2 text-xs font-extrabold text-white transition-colors hover:bg-red-400 sm:w-auto"
            >
              ⚡ Manda in campo i sostituti
            </button>
          </section>
        )}

      {/* Banner Pivot d'Emergenza (Fuggifuggi / Passoindietro) */}
      {isLocalEmergencyPivot && p.pendingEmergencyPivot && (
        <section
          role="status"
          aria-label="Uscita d'Emergenza"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border-2 border-amber-400/65 bg-amber-500/15 px-3.5 py-2.5 text-xs text-amber-100"
        >
          <div className="space-y-0.5">
            <p className="font-extrabold text-amber-200">
              🏃 Uscita d&apos;Emergenza! {p.pendingEmergencyPivot.fromNickname}{' '}
              è sceso ≤ 50% PS: scegli un sostituto gratuito (Pivot)
            </p>
            {emergencyPivotCandidates.length === 0 && (
              <p className="text-[11px] text-amber-100/80">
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
                  className="min-h-9 rounded-lg border border-amber-300/60 bg-amber-400 px-2.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
                >
                  Manda {cand.pokemon.nickname} ({cand.pokemon.currentHp} PS)
                </button>
              ))}
            {p.onDismissEmergencyPivot && (
              <button
                type="button"
                onClick={p.onDismissEmergencyPivot}
                className="min-h-9 rounded-lg border border-amber-400/45 bg-[#10141c] px-2.5 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-500/20"
              >
                Resta in campo
              </button>
            )}
          </div>
        </section>
      )}

      {/* Banner rapido KO / Pivot se il pannello SQUADRA è chiuso */}
      {(hasPivot || isAttackerKo) && panel !== 'team' && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 px-3.5 py-2.5 text-xs ${
            hasPivot && p.pendingPivotSwitch?.isBatonPass
              ? 'border-violet-400/70 bg-violet-500/15 text-violet-100'
              : 'border-sky-400/60 bg-sky-500/15 text-sky-100'
          }`}
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 font-bold">
              <RefreshCw
                className={`h-4 w-4 shrink-0 ${
                  hasPivot && p.pendingPivotSwitch?.isBatonPass
                    ? 'text-violet-300'
                    : 'text-sky-300'
                }`}
                aria-hidden="true"
              />
              {hasPivot && p.pendingPivotSwitch?.isBatonPass ? (
                <>
                  <span className="rounded bg-violet-500/30 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-violet-100">
                    🔄 Staffetta pronta!
                  </span>
                  <span>Chi mandi in campo?</span>
                </>
              ) : (
                <span>
                  {hasPivot && p.pendingPivotSwitch
                    ? `Cambio Pivot (${p.pendingPivotSwitch.moveNameIt}) — Chi mandi in campo?`
                    : `${p.attacker?.nickname ?? 'Il tuo Pokémon'} è KO (0 PS) — Chi mandi in campo?`}
                </span>
              )}
            </div>
            {hasPivot && p.pendingPivotSwitch?.isBatonPass && (
              <p className="text-[11px] text-violet-200/90">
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
            className="min-h-9 rounded-lg bg-emerald-500 px-3 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
          >
            Scegli sostituto
          </button>
        </div>
      )}

      {/* Fascia centrale: box di dialogo */}
      <section
        aria-label="Dialogo"
        className="rounded-2xl border-4 border-[#303a4f] bg-[#0d1015] p-4"
      >
        <p
          aria-live="polite"
          className="min-h-[3rem] text-base font-medium leading-snug text-slate-100"
        >
          {message}
        </p>
        {p.ballFetchMsg && p.captureResult && !p.captureResult.caughtPokemon && (
          <div
            role="status"
            className="mt-2 rounded-xl border border-amber-400/55 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-100"
          >
            🎾 {p.ballFetchMsg.replace(/^[🐾🎾]\s*/u, '')}
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {canReact && (
            <>
              <button
                type="button"
                onClick={() => p.onReaction('evasion')}
                className="min-h-10 rounded-lg border border-sky-400/50 bg-sky-500/10 px-3 text-xs font-bold text-sky-200"
              >
                Schiva
              </button>
              {p.hasClashMove && (
                <button
                  type="button"
                  onClick={() => p.onReaction('clash')}
                  className="min-h-10 rounded-lg border border-violet-400/50 bg-violet-500/10 px-3 text-xs font-bold text-violet-200"
                >
                  Contrasta
                </button>
              )}
            </>
          )}
          {hasParallelReactionSummary ? (
            <div
              role="status"
              aria-label="Riepilogo reazioni difensori"
              className="flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-100"
            >
              <span className="font-extrabold">
                🛡️ Reazioni difensori: {resolvedBatchReactionsCount}/
                {allBatchReactions.length} risolte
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
            isWaitingForOtherDefenderReaction &&
            pendingReaction && (
              <span
                role="status"
                className="inline-flex min-h-10 items-center rounded-lg border border-amber-400/45 bg-amber-500/15 px-3 text-xs font-semibold text-amber-100"
              >
                ⏳ In attesa della reazione di {pendingReaction.defenderName}...
              </span>
            )
          )}
          {hit && controlsAttacker && p.onResolveHitOneTap ? (
            <>
              {p.hitResolved ? (
                <div className="inline-flex flex-wrap items-center gap-2">
                  <span className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald-400/60 bg-emerald-500/20 px-3 text-xs font-extrabold text-emerald-100">
                    ✅ Colpo risolto
                  </span>
                  {p.onUnlockHitResolved && (
                    <button
                      type="button"
                      onClick={p.onUnlockHitResolved}
                      className="min-h-9 px-1.5 text-xs font-semibold text-slate-300 underline hover:text-white"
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
                  className={`min-h-10 rounded-lg px-3.5 text-xs font-extrabold text-white shadow-sm transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                    isSupportOrZeroPowerMove
                      ? 'bg-emerald-600 hover:bg-emerald-500'
                      : 'bg-[#e5484d] hover:bg-[#f2555a]'
                  }`}
                >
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
                  onClick={() => setShowHitExceptions((prev) => !prev)}
                  aria-expanded={showHitExceptions}
                  className="inline-flex min-h-10 items-center rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 text-xs font-semibold text-slate-300 hover:bg-[#1c222e] hover:text-white"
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
                  className="min-h-10 rounded-lg bg-[#e5484d] px-3 text-xs font-bold text-white"
                >
                  Applica {p.damageResult.finalDamage} danni
                </button>
              )}
              {canApplyEffects && (
                <button
                  type="button"
                  onClick={p.onApplyEffects}
                  className="min-h-10 rounded-lg bg-amber-400 px-3 text-xs font-bold text-slate-950"
                >
                  Applica effetti
                </button>
              )}
            </>
          )}
          {p.captureResult?.caughtPokemon && (
            <button
              type="button"
              onClick={p.onAddCaught}
              className="min-h-10 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-slate-950"
            >
              Aggiungi alla squadra
            </button>
          )}
          <button
            type="button"
            onClick={() => historyRef.current?.showModal()}
            className="ml-auto inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#303a4f] px-3 text-xs font-semibold text-slate-300 hover:bg-[#1c222e]"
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
            <div className="mt-2.5 space-y-1.5 rounded-xl border border-[#283142] bg-[#151922] p-3 text-xs text-slate-200">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={p.hitChecklist.applyDamageAndRecoil}
                  onChange={(e) =>
                    p.onChangeHitChecklist?.({
                      applyDamageAndRecoil: e.target.checked,
                    })
                  }
                  className="h-4 w-4 rounded accent-amber-400"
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
                  className="h-4 w-4 rounded accent-amber-400"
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
                  className="h-4 w-4 rounded accent-amber-400"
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
                  className="h-4 w-4 rounded accent-amber-400"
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
                  className="h-4 w-4 rounded accent-amber-400"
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
            <details className="mt-2 rounded-xl border border-[#283142] bg-[#151922]/75 px-3 py-1.5 text-xs text-slate-300">
              <summary className="cursor-pointer font-semibold text-slate-400 hover:text-slate-200">
                Azioni manuali singole
              </summary>
              <div className="mt-2 flex flex-wrap items-center gap-2 pb-1">
                {canApplyDamage && p.damageResult && (
                  <button
                    type="button"
                    onClick={p.onApplyDamage}
                    className="min-h-9 rounded-lg bg-[#e5484d]/85 px-3 text-xs font-bold text-white hover:bg-[#e5484d]"
                  >
                    Applica solo {p.damageResult.finalDamage} danni
                  </button>
                )}
                {canApplyEffects && (
                  <button
                    type="button"
                    onClick={p.onApplyEffects}
                    className="min-h-9 rounded-lg bg-amber-400/90 px-3 text-xs font-bold text-slate-950 hover:bg-amber-300"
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
                ? 'border-sky-400/50 bg-sky-500/15 text-sky-100'
                : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
            }`}
          >
            {p.addedCaughtMsg}
          </div>
        )}
      </section>

      {/* Banner 1-tocco Tentennamento / Ricarica e pulsante assistito Concludi Turno */}
      {canAdvanceTurn && activeTurnEntry && (
        <div className="space-y-2">
          {activeTurnBlockingLabel && p.onConsumeBlockingStatusAndAdvance && (
            <button
              type="button"
              onClick={p.onConsumeBlockingStatusAndAdvance}
              className="flex min-h-12 w-full items-center justify-between gap-2 rounded-2xl border-2 border-rose-400/70 bg-rose-500/20 px-4 py-2.5 text-left text-xs font-extrabold text-rose-100 transition-colors hover:bg-rose-500/30"
            >
              <span>
                ⚡ {activeTurnEntry.displayName} non può agire (
                {activeTurnBlockingLabel}) → Consuma stato e passa turno
              </span>
              <SkipForward className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          )}

          {p.onCompleteTurn && (
            <button
              type="button"
              onClick={p.onCompleteTurn}
              className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-extrabold transition-colors ${
                p.hitResolved || nextTurnPreview?.shouldEndRound
                  ? 'bg-emerald-500 text-slate-950 ring-2 ring-emerald-300/80 shadow-md shadow-emerald-500/25 hover:bg-emerald-400'
                  : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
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
      {playerPendingReactions.length > 0 && (
        <div className="space-y-2.5">
          {playerPendingReactions.map((prompt) => {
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
            const succText = prompt.isNeverMiss
              ? 'colpo sicuro'
              : `${prompt.accuracySuccesses} ${
                  prompt.accuracySuccesses === 1 ? 'successo' : 'successi'
                }`;
            const promptMove = p.data.movesMap[prompt.moveId] ?? p.selectedMove;
            const canClashPending =
              (Boolean(p.onResolvePendingReactionById) || p.hasClashMove) &&
              promptMove?.category !== 'Support';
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
                className="space-y-3 rounded-2xl border-2 border-sky-400/75 bg-sky-500/15 p-3.5 text-sky-50 shadow-sm"
              >
                <div className="space-y-1">
                  <p className="text-sm font-extrabold leading-snug text-sky-100">
                    🛡️ {prompt.defenderName} sotto attacco da{' '}
                    {prompt.attackerName} ({prompt.moveName} • {succText})
                  </p>
                  {redirectedFromName && (
                    <p className="text-[11px] font-bold text-amber-200">
                      🔀 Rediretto da {redirectedFromName}
                    </p>
                  )}
                  <p className="font-mono-num text-[11px] font-semibold text-sky-200/90">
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
                    className="flex min-h-12 flex-col items-center justify-center rounded-xl bg-sky-500 px-4 py-2 text-sm font-extrabold text-slate-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <span>💨 Schiva</span>
                    {prompt.isNeverMiss && (
                      <span className="text-[10px] font-bold">Infallibile</span>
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
                    className="flex min-h-12 flex-col items-center justify-center rounded-xl border-2 border-violet-400/70 bg-violet-500/25 px-4 py-2 text-sm font-extrabold text-violet-100 transition-colors hover:bg-violet-500/35 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <span>⚔️ Contrasta</span>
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
                          ? 'cursor-not-allowed border-slate-500/50 bg-slate-800/50 text-slate-300 opacity-70'
                          : 'border-cyan-400/70 bg-cyan-500/20 text-cyan-100 hover:bg-cyan-500/30'
                      }`}
                    >
                      <span className="flex flex-wrap items-center justify-center gap-1">
                        <span>⚡ {entry.move.nameIt}</span>
                        {entry.priorityTag && (
                          <span className="rounded bg-violet-500/30 px-1 py-0.5 text-[9px] font-bold text-violet-100">
                            [{entry.priorityTag}]
                          </span>
                        )}
                      </span>
                      <span className="text-[10px] font-semibold text-cyan-200/80">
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
                          ? p.onResolvePendingReactionById?.(prompt, 'take_hit')
                          : p.onResolvePendingReactionTakeHit?.()
                      }
                      className="flex min-h-12 flex-col items-center justify-center rounded-xl border-2 border-slate-500/70 bg-[#10141c] px-4 py-2 text-sm font-bold text-slate-200 transition-colors hover:bg-[#1c222e]"
                    >
                      <span>💥 Incassa</span>
                      <span className="text-[10px] font-normal text-slate-400">
                        0 azioni
                      </span>
                    </button>
                  )}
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
            className="space-y-2 rounded-2xl border border-emerald-400/45 bg-emerald-500/10 p-3 text-xs text-slate-100"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-extrabold text-emerald-200">
                📊 Esito {p.lastMultiTargetSummary.moveName}
              </p>
              {p.lastMultiTargetSummary.moxieGain > 0 && (
                <span className="rounded-md border border-orange-400/60 bg-orange-500/20 px-2 py-0.5 text-[10px] font-black text-orange-100">
                  🔥 Arroganza +{p.lastMultiTargetSummary.moxieGain} Forza!
                </span>
              )}
            </div>
            {p.lastMultiTargetSummary.redirectionNote && (
              <p className="text-[11px] font-semibold text-amber-200">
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
                        ? 'border-red-400/50 bg-red-500/15'
                        : 'border-[#303a4f] bg-[#10141c]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate font-bold text-slate-100">
                        {row.targetName}
                      </span>
                      {row.effectivenessLabel && (
                        <span
                          className={`rounded px-1 py-0.5 text-[9px] font-bold ${
                            row.effectivenessClass ?? 'bg-slate-700 text-slate-200'
                          }`}
                        >
                          {row.effectivenessLabel}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="font-mono-num font-semibold text-slate-200">
                        {row.outcomeText}
                      </span>
                      {row.badgeText && (
                        <span className="rounded bg-cyan-500/25 px-1.5 py-0.5 text-[9px] font-bold text-cyan-100">
                          {row.badgeText}
                        </span>
                      )}
                      {row.isKo && (
                        <span className="rounded bg-red-500/30 px-1.5 py-0.5 text-[9px] font-black text-red-100">
                          💀 KO!
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

      {/* Banner 1-tocco Mossa a 2 Turni pronta (Turno 2/2) */}
      {attackerPendingTwoTurn && p.attacker && (
        <section
          role="status"
          aria-label="Mossa a 2 turni pronta"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 px-3.5 py-2.5 text-xs ${
            attackerIsOutOfRange
              ? 'border-sky-400/70 bg-sky-500/15 text-sky-100'
              : 'border-amber-400/70 bg-amber-500/15 text-amber-100'
          }`}
        >
          <div className="font-extrabold">
            {attackerIsOutOfRange ? '🕳️' : '⚡'} {p.attacker.nickname} è pronto:{' '}
            <span className="underline">{attackerPendingTwoTurn.moveNameIt}</span>{' '}
            (Turno 2/2)
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {p.onReleaseTwoTurnMove && (
              <button
                type="button"
                onClick={() => {
                  p.onReleaseTwoTurnMove?.();
                  setPanel(null);
                }}
                className="min-h-11 flex-1 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-slate-950 shadow-sm hover:bg-amber-300 sm:flex-none"
              >
                ⚡ {p.attacker.nickname} è pronto: Rilascia{' '}
                {attackerPendingTwoTurn.moveNameIt}!
              </button>
            )}
            {p.onCancelTwoTurnMove && (
              <button
                type="button"
                onClick={p.onCancelTwoTurnMove}
                className="min-h-11 rounded-xl border border-slate-500/60 bg-[#10141c]/85 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-[#1c222e]"
              >
                Annulla carica
              </button>
            )}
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
            className={`col-span-2 sm:col-span-1 ${menuBtn('fight', 'border-[#e5484d] bg-[#e5484d]')}`}
          >
            <Swords className="mr-1 inline h-4 w-4" aria-hidden="true" />
            LOTTA
          </button>
          <button
            type="button"
            aria-expanded={panel === 'bag'}
            onClick={() => {
              setBagFeedback(null);
              togglePanel('bag');
            }}
            className={menuBtn('bag', 'border-teal-500 bg-teal-600')}
          >
            <Backpack className="mr-1 inline h-4 w-4" aria-hidden="true" />
            BORSA
          </button>
          <button
            type="button"
            aria-expanded={panel === 'capture'}
            onClick={() => togglePanel('capture')}
            className={menuBtn('capture', 'border-amber-500 bg-amber-500')}
          >
            <Dices className="mr-1 inline h-4 w-4" aria-hidden="true" />
            CATTURA
          </button>
          <button
            type="button"
            aria-expanded={panel === 'team'}
            onClick={() => togglePanel('team')}
            className={`${menuBtn('team', 'border-emerald-600 bg-emerald-600')} ${
              (hasPivot || isAttackerKo) && panel !== 'team'
                ? 'ring-2 ring-emerald-400/80'
                : ''
            }`}
          >
            <Users className="mr-1 inline h-4 w-4" aria-hidden="true" />
            SQUADRA
            {hasPivot && (
              <span className="ml-1 rounded bg-sky-500/30 px-1 py-0.5 text-[9px] font-black text-sky-100">
                PIVOT
              </span>
            )}
            {!hasPivot && isAttackerKo && (
              <span className="ml-1 rounded bg-red-500/30 px-1 py-0.5 text-[9px] font-black text-red-100">
                KO
              </span>
            )}
          </button>
          <button
            type="button"
            aria-expanded={panel === 'actions'}
            onClick={() => togglePanel('actions')}
            className={menuBtn('actions', 'border-sky-600 bg-sky-600')}
          >
            <Zap className="mr-1 inline h-4 w-4" aria-hidden="true" />
            AZIONI
          </button>
        </div>

        {panel === 'fight' && (
          <div className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-3">
            {!p.attacker ? (
              <p className="text-sm text-slate-400">
                Scegli un Pokémon in campo con SQUADRA.
              </p>
            ) : moves.length === 0 ? (
              <p className="text-sm text-slate-400">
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
                        className="flex flex-wrap items-center gap-1.5 rounded-xl border border-purple-500/30 bg-[#10141c] p-2"
                      >
                        {showMega &&
                          (isMegaActive ? (
                            <>
                              <span className="rounded-lg border border-purple-400/60 bg-purple-500/25 px-2 py-1 text-[11px] font-extrabold text-purple-100">
                                Mega Attiva
                              </span>
                              <button
                                type="button"
                                onClick={p.onMaintainMega}
                                className="min-h-8 rounded-lg border border-purple-400/40 bg-purple-500/15 px-2 text-[11px] font-bold text-purple-200 hover:bg-purple-500/25"
                              >
                                Mantieni (−1)
                              </button>
                              <button
                                type="button"
                                onClick={p.onEndTransform}
                                className="min-h-8 rounded-lg border border-[#303a4f] bg-[#151922] px-2 text-[11px] font-semibold text-slate-300 hover:bg-[#1c222e]"
                              >
                                Termina
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={p.onActivateMega}
                              className="min-h-9 rounded-lg border border-purple-400/60 bg-purple-500/20 px-2.5 text-xs font-extrabold text-purple-100 hover:bg-purple-500/30"
                            >
                              Megaevolvi
                              {!freeTransform && (
                                <span className="ml-1 font-mono-num text-[10px] text-purple-200/80">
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
                            className={`min-h-9 rounded-lg border px-2.5 text-xs font-extrabold transition-colors ${
                              p.useZMoveNext
                                ? 'border-amber-300 bg-amber-400 text-slate-950 shadow-sm shadow-amber-400/40'
                                : 'border-amber-400/60 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25'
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
                            <span className="rounded-lg border border-pink-400/60 bg-pink-500/25 px-2.5 py-1 text-[11px] font-extrabold text-pink-100">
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
                              className="min-h-9 rounded-lg border border-pink-400/60 bg-pink-500/20 px-2.5 text-xs font-extrabold text-pink-100 hover:bg-pink-500/30"
                            >
                              {availTransforms.dynamax.isGigamax
                                ? 'Gigamax (3R)'
                                : 'Dynamax (3R)'}
                            </button>
                          ))}

                        {showTera &&
                          (isTeraActive ? (
                            <span className="rounded-lg border border-sky-400/60 bg-sky-500/25 px-2.5 py-1 text-[11px] font-extrabold text-sky-100">
                              Tera {activeTeraLabel}
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => p.onActivateTera(teraType)}
                              className="min-h-9 rounded-lg border border-sky-400/60 bg-sky-500/20 px-2.5 text-xs font-extrabold text-sky-100 hover:bg-sky-500/30"
                            >
                              Teracristal ({teraLabel})
                            </button>
                          ))}

                        {showMorpho && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-bold text-emerald-200">
                              Morfosintonia Lv.{availTransforms.morphosynchro.level}
                            </span>
                            {availTransforms.morphosynchro.level >= 2 &&
                              p.attacker.statuses.length > 0 && (
                                <button
                                  type="button"
                                  onClick={p.onMorphosynchroCure}
                                  className="min-h-8 rounded-lg border border-emerald-400/60 bg-emerald-500/25 px-2 text-[11px] font-extrabold text-emerald-100 hover:bg-emerald-500/35"
                                >
                                  Rimuovi Stato
                                </button>
                              )}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                <ul className="grid max-h-80 grid-cols-2 gap-2 overflow-y-auto pr-1">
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

                    const eff =
                      p.defender &&
                      p.defenderSpecies &&
                      !p.masterBattleOptions.hideMoveEffectiveness
                        ? getMoveEffectivenessPreview(
                            mv,
                            p.defender,
                            p.defenderSpecies,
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
                            attackerAbilityId: p.attacker?.abilityId,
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
                            borderColor: isZCompatible ? '#fbbf24' : color,
                            backgroundColor: selected
                              ? `${color}55`
                              : `${color}1f`,
                          }}
                          className={`flex min-h-16 w-full flex-col items-start justify-center gap-0.5 rounded-xl border-2 px-2.5 py-1.5 text-left transition-opacity ${
                            isZCompatible
                              ? 'ring-2 ring-amber-400/70'
                              : isZDimmed
                                ? 'opacity-50'
                                : ''
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-1">
                            <span className="truncate text-sm font-bold text-slate-50">
                              {moveTitle}
                            </span>
                            {isZCompatible && (
                              <span className="shrink-0 rounded bg-amber-400 px-1 py-0.5 text-[9px] font-black text-slate-950">
                                Z
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-300">
                            {dynaMap
                              ? dynaMap.isBarrier
                                ? `Barriera • (${mv.nameIt})`
                                : `${CATEGORY_LABEL[mv.category] ?? mv.category} • Pot ${mv.power} +2d`
                              : `${CATEGORY_LABEL[mv.category] ?? mv.category} • ${
                                  mv.category === 'Support'
                                    ? '—'
                                    : `Pot ${mv.power}`
                                }`}
                          </span>
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            {effectiveMoveType !== mv.type && (
                              <span
                                style={{
                                  backgroundColor: `${color}33`,
                                  borderColor: `${color}99`,
                                }}
                                className="rounded border px-1.5 py-0.5 text-[10px] font-bold text-slate-100"
                              >
                                {p.data.typeChart[effectiveMoveType]?.nameIt ??
                                  effectiveMoveType}
                              </span>
                            )}
                            {eff && eff.tag === 'super' && (
                              <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                                Superefficace
                              </span>
                            )}
                            {eff && eff.tag === 'not_very' && (
                              <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                                Non molto efficace
                              </span>
                            )}
                            {eff && eff.tag === 'immune' && (
                              <span
                                title={eff.labelIt}
                                className="rounded bg-slate-700/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-300"
                              >
                                {eff.labelIt.startsWith('Immune (')
                                  ? eff.labelIt
                                  : 'Inefficace'}
                              </span>
                            )}
                            {oorCheck && !oorCheck.canHit && (
                              <span className="rounded border border-amber-400/50 bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-100">
                                🕳️ Fuori Tiro
                              </span>
                            )}
                            {oorCheck && oorCheck.canHit && (
                              <span className="rounded border border-emerald-400/50 bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-100">
                                ✅ Colpisce Fuori Tiro
                              </span>
                            )}
                            {isChoiceOther && (
                              <span
                                title={moveWarnings.join(' ')}
                                className="rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200"
                              >
                                Strumento Scelta
                              </span>
                            )}
                            {isAssaultVestBlocked && (
                              <span
                                title={moveWarnings.join(' ')}
                                className="rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200"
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
                  <div className="flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-100">
                    <AlertTriangle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300"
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
                      { attackerAbilityId: p.attacker?.abilityId },
                    );
                    return selectedOorCheck.canHit ? (
                      <div
                        role="status"
                        className="rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-100"
                      >
                        ✅ Colpisce anche Fuori Tiro! ({p.defender.nickname} —{' '}
                        {p.defender.outOfRange.moveNameIt})
                      </div>
                    ) : (
                      <div
                        role="status"
                        className="rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-100"
                      >
                        🕳️ {p.defender.nickname} è Fuori Tiro (
                        {p.defender.outOfRange.moveNameIt}): andrà a vuoto
                      </div>
                    );
                  })()}

                {p.selectedMove && selectedMoveMaxHits > 1 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#303a4f] bg-[#10141c] px-3 py-2 text-xs">
                    <span className="font-semibold text-slate-300">
                      Ripetizioni Multi-Colpo:
                    </span>
                    <div
                      role="group"
                      aria-label="Numero di colpi multi-colpo"
                      className="flex items-center gap-1"
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          aria-pressed={multiHitCount === n}
                          onClick={() =>
                            setMultiHitSelection({
                              moveId: p.activeMoveId,
                              count: n,
                            })
                          }
                          className={`font-mono-num min-h-8 min-w-8 rounded-md border text-xs font-bold ${
                            multiHitCount === n
                              ? 'border-[#e5484d] bg-[#e5484d] text-white'
                              : 'border-[#303a4f] bg-[#151922] text-slate-300 hover:bg-[#1c222e]'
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
                    role="status"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/55 bg-amber-500/15 px-3 py-2 text-xs text-amber-100"
                  >
                    <span className="font-bold">
                      ⚠️ Rischio Disobbedienza (
                      {p.disobedienceInfo.reasonIt ?? 'Rango o Lealtà'})
                    </span>
                    {p.onRollDisobedienceCheck && (
                      <button
                        type="button"
                        onClick={p.onRollDisobedienceCheck}
                        className="min-h-9 rounded-lg bg-amber-400 px-3 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
                      >
                        🎲 Tira Obbedienza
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
                    const selColor =
                      p.data.typeChart[effectiveSelectedType]?.color ??
                      '#94a3b8';
                    return (
                      <div className="flex flex-wrap gap-1.5">
                        {showDynamicType && (
                          <span
                            style={{
                              backgroundColor: `${selColor}26`,
                              borderColor: `${selColor}80`,
                            }}
                            className="rounded-md border px-2 py-1 text-[11px] font-bold text-slate-100"
                          >
                            Tipo:{' '}
                            {p.data.typeChart[effectiveSelectedType]?.nameIt ??
                              effectiveSelectedType}
                          </span>
                        )}
                        {selectedMoveFormulaPills.map((pill) => (
                          <span
                            key={`${pill.kind}-${pill.text}`}
                            className="rounded-md border border-violet-500/40 bg-violet-500/10 px-2.5 py-1 text-[11px] font-medium text-violet-100"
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
                      className="space-y-1.5 rounded-xl border border-[#303a4f] bg-[#10141c] p-2.5 text-[11px]"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold uppercase tracking-wider text-slate-400">
                          🎯 Bersagli ({activeTargetIds.length}):
                        </span>
                        {activeTargetIds.length === 0 && (
                          <span className="text-amber-200">
                            Nessun bersaglio selezionato — tocca una card sul campo.
                          </span>
                        )}
                        {activeTargetIds.map((tId) => {
                          const tMon = combatantByRefId.get(tId);
                          const tSp = tMon ? p.data.speciesMap[tMon.speciesId] : undefined;
                          const eff =
                            tMon &&
                            tSp &&
                            p.selectedMove &&
                            !p.masterBattleOptions.hideMoveEffectiveness &&
                            p.selectedMove.category !== 'Support'
                              ? getMoveEffectivenessPreview(
                                  p.selectedMove,
                                  tMon,
                                  tSp,
                                  p.data.typeChart,
                                  {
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
                              className="inline-flex items-center gap-1 rounded-md border border-rose-400/50 bg-rose-500/15 px-2 py-0.5 font-bold text-rose-100 hover:bg-rose-500/25"
                              title="Tocca per deselezionare"
                            >
                              <span>{tMon?.nickname ?? tId}</span>
                              {eff && (
                                <span
                                  className={`rounded px-1 text-[9px] font-black ${
                                    eff.tag === 'super'
                                      ? 'bg-emerald-500/30 text-emerald-100'
                                      : eff.tag === 'not_very'
                                        ? 'bg-amber-500/30 text-amber-100'
                                        : eff.tag === 'immune'
                                          ? 'bg-slate-700 text-slate-300'
                                          : 'bg-slate-800 text-slate-300'
                                  }`}
                                >
                                  {eff.tag === 'super'
                                    ? '×2'
                                    : eff.tag === 'not_very'
                                      ? '½'
                                      : eff.tag === 'immune'
                                        ? '×0'
                                        : '×1'}
                                </span>
                              )}
                              <span className="text-rose-300">×</span>
                            </button>
                          );
                        })}
                      </div>

                      {p.moveTargetResolution?.redirection?.redirected && (
                        <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-400/55 bg-amber-500/15 px-2 py-1 font-bold text-amber-100">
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
                            <span className="rounded bg-cyan-500/30 px-1.5 py-0.5 text-[10px] font-black text-cyan-100">
                              ✨ Assorbe: 0 danni, +1 Spe
                            </span>
                          )}
                        </div>
                      )}

                      {(p.moveTargetResolution?.immuneAllyIds.length ?? 0) > 0 && (
                        <p className="inline-flex items-center gap-1 rounded-md border border-violet-400/45 bg-violet-500/15 px-2 py-0.5 font-semibold text-violet-100">
                          🧠 Telepatia: alleati protetti
                        </p>
                      )}

                      {p.moveTargetResolution?.exceedsRankLimit && (
                        <p className="rounded-md border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-200">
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
                    const hideDefenderSubHp = Boolean(
                      p.hideEnemyDetails && p.defender?.isWild,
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
                    return (
                      <div className="space-y-1.5">
                        {defenderSubHp > 0 && (
                          <div className="flex items-center justify-end">
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                                bypassesSubstitute
                                  ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200'
                                  : 'border-indigo-400/50 bg-indigo-500/15 text-indigo-200'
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
                          onClick={() => {
                            if (useMulti) {
                              p.onUseMultiHit(multiHitCount);
                            } else {
                              p.onUseMove();
                            }
                            setPanel(null);
                          }}
                          className={`min-h-12 w-full rounded-xl px-4 text-sm font-extrabold transition-colors ${
                            isSelectedZActive
                              ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                              : 'bg-[#e5484d] text-white hover:bg-[#f0585d]'
                          }`}
                        >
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
          <div className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-3">
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Scegli bersaglio nella tua squadra
              </p>
              {p.ownTeam.length === 0 ? (
                <p className="text-xs text-slate-400">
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
                        className={`min-h-10 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                          selected
                            ? 'border-teal-400 bg-teal-500/20 text-teal-100'
                            : 'border-[#303a4f] bg-[#10141c] text-slate-300 hover:bg-[#1c222e]'
                        }`}
                      >
                        {it.pokemon.nickname}{' '}
                        <span
                          className={`font-mono-num text-[11px] ${
                            isKo ? 'text-red-300' : 'text-slate-400'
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

            {bagFeedback && (
              <p
                role="status"
                className="rounded-lg border border-teal-400/40 bg-teal-500/15 px-2.5 py-1.5 text-xs font-semibold text-teal-100"
              >
                {bagFeedback}
              </p>
            )}

            {usableBagItems.length === 0 ? (
              <p className="text-sm text-slate-400">
                Nessun oggetto utilizzabile in lotta disponibile nello Zaino
                (Pozioni, Cure Stato, Revitalizzanti, Bacche).
              </p>
            ) : (
              <ul className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {usableBagItems.map((item) => {
                  const qty = getInventoryCount(p.trainer, item.id);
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
                          if (msg) setBagFeedback(msg);
                        }}
                        className="flex min-h-14 w-full items-center justify-between gap-2 rounded-xl border border-[#303a4f] bg-[#10141c] px-3 py-2 text-left hover:border-teal-400/60 hover:bg-teal-500/10 disabled:opacity-40"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-100">
                            {item.nameIt}
                          </p>
                          <p className="truncate text-[11px] text-slate-400">
                            {item.effectIt}
                          </p>
                        </div>
                        <span className="font-mono-num shrink-0 rounded-md border border-teal-400/40 bg-teal-500/15 px-2 py-0.5 text-xs font-extrabold text-teal-200">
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
              <div className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-3">
                {p.sceneClock && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#283142] bg-[#10141c] px-2.5 py-1.5 text-xs text-slate-300">
                    <span>
                      Scena:{' '}
                      <strong className="text-slate-100">
                        G{p.sceneClock.day} •{' '}
                        {TIME_OF_DAY_LABELS_IT[p.sceneClock.timeOfDay]} •{' '}
                        {SCENE_ENVIRONMENT_LABELS_IT[p.sceneClock.environment]}
                      </strong>
                    </span>
                    {p.hasCaptureEnvOverride && p.onResetCaptureFlags && (
                      <button
                        type="button"
                        onClick={p.onResetCaptureFlags}
                        className="rounded border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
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
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={p.ballId === id}
                        disabled={disabled}
                        onClick={() => p.onSelectBall(id)}
                        className={`flex min-h-11 items-center justify-between gap-1 rounded-lg border px-2 text-[11px] font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${
                          p.ballId === id
                            ? 'border-amber-400 bg-amber-400/20 text-amber-100'
                            : 'border-[#303a4f] bg-[#10141c] text-slate-300'
                        }`}
                      >
                        <span className="truncate">
                          {POKEBALL_CONFIGS[id].nameIt}
                        </span>
                        <span className="font-mono-num shrink-0 text-[10px] font-bold">
                          {freeBalls ? '∞' : `×${owned}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {p.onSetCaptureFlag &&
                  (p.ballId === 'dusk-ball' || p.ballId === 'dive-ball') && (
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                      {p.ballId === 'dusk-ball' && (
                        <>
                          <label className="inline-flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={Boolean(p.inCave)}
                              onChange={(e) =>
                                p.onSetCaptureFlag?.('inCave', e.target.checked)
                              }
                              className="h-4 w-4 rounded accent-amber-400"
                            />
                            <span>Caverna (+4)</span>
                          </label>
                          <label className="inline-flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={Boolean(p.isNight)}
                              onChange={(e) =>
                                p.onSetCaptureFlag?.('isNight', e.target.checked)
                              }
                              className="h-4 w-4 rounded accent-amber-400"
                            />
                            <span>Notte (+5)</span>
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
                            className="h-4 w-4 rounded accent-sky-400"
                          />
                          <span>In Acqua (+4 dadi)</span>
                        </label>
                      )}
                    </div>
                  )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={p.onRollThrow}
                    className="min-h-11 flex-1 rounded-lg border border-[#303a4f] px-3 text-sm font-semibold text-slate-100 hover:bg-[#1c222e]"
                  >
                    <Dices className="mr-1 inline h-4 w-4" aria-hidden="true" />
                    Tira il lancio
                  </button>
                  <button
                    type="button"
                    onClick={p.onAttemptCapture}
                    disabled={!p.defender || !canThrowSelected}
                    className="min-h-11 flex-1 rounded-lg bg-amber-400 px-3 text-sm font-extrabold text-slate-950 disabled:opacity-50"
                  >
                    Lancia {POKEBALL_CONFIGS[p.ballId].nameIt}!
                  </button>
                </div>
                {!canThrowSelected && (
                  <p className="text-[11px] text-amber-200/90">
                    Nessuna {POKEBALL_CONFIGS[p.ballId].nameIt} nello Zaino.
                    Seleziona un&apos;altra Ball disponibile.
                  </p>
                )}
                {p.throwResult && (
                  <p className="text-xs text-slate-300">
                    Lancio di {p.throwResult.throwerName}: {p.throwResult.pool}{' '}
                    d6 → {p.throwResult.successes} successi
                  </p>
                )}
                {p.ballFetchMsg && (
                  <div
                    role="status"
                    className="rounded-xl border border-amber-400/55 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-100"
                  >
                    🎾 {p.ballFetchMsg.replace(/^[🐾🎾]\s*/u, '')}
                  </div>
                )}
                {p.addedCaughtMsg && (
                  <div
                    role="status"
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                      p.addedCaughtMsg.includes('Box PC')
                        ? 'border-sky-400/50 bg-sky-500/15 text-sky-100'
                        : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                    }`}
                  >
                    {p.addedCaughtMsg}
                  </div>
                )}
              </div>
            );
          })()}

        {panel === 'team' && (
          <div className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-3">
            {hasPivot && p.pendingPivotSwitch && (
              <div
                role="region"
                aria-label={
                  p.pendingPivotSwitch.isBatonPass
                    ? 'Staffetta pronta'
                    : 'Cambio Pivot'
                }
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                  p.pendingPivotSwitch.isBatonPass
                    ? 'border-violet-400/60 bg-violet-500/15 text-violet-100'
                    : 'border-sky-400/50 bg-sky-500/15 text-sky-100'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  {p.pendingPivotSwitch.isBatonPass ? (
                    <>
                      <p className="flex flex-wrap items-center gap-1.5 font-extrabold text-violet-100">
                        <span className="rounded bg-violet-500/30 px-1.5 py-0.5 text-[10px] uppercase tracking-wide">
                          🔄 Staffetta pronta!
                        </span>
                        <span>Chi mandi in campo?</span>
                      </p>
                      <p className="text-[11px] text-violet-200/90">
                        Mantiene Iniziativa e Azione #
                        {p.pendingPivotSwitch.savedActionNumber}
                        {p.pendingPivotSwitch.batonPassSummaryNotes &&
                        p.pendingPivotSwitch.batonPassSummaryNotes.length > 0
                          ? ` — Trasferisce: ${p.pendingPivotSwitch.batonPassSummaryNotes.join(' • ')}`
                          : ' e trasferisce modificatori e stati compatibili!'}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-extrabold text-sky-200">
                        Cambio Pivot ({p.pendingPivotSwitch.moveNameIt}) — Chi
                        mandi in campo?
                      </p>
                      <p className="text-[11px] text-sky-100/85">
                        Mantiene Iniziativa e Azione #
                        {p.pendingPivotSwitch.savedActionNumber}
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
                  className={`min-h-8 rounded-lg border bg-[#10141c] px-2.5 text-[11px] font-semibold ${
                    p.pendingPivotSwitch.isBatonPass
                      ? 'border-violet-400/45 text-violet-200 hover:bg-violet-500/20'
                      : 'border-sky-400/40 text-sky-200 hover:bg-sky-500/20'
                  }`}
                >
                  Salta
                </button>
              </div>
            )}
            {!hasPivot && isAttackerKo && p.attacker && (
              <div
                role="region"
                aria-label="Cambio su KO"
                className="rounded-xl border border-red-400/50 bg-red-500/15 px-3 py-2 text-xs text-red-100"
              >
                <p className="font-extrabold text-red-200">
                  Chi mandi in campo?
                </p>
                <p className="text-[11px] text-red-100/85">
                  {formatDisplayName(p.attacker.nickname)} è sceso a 0 PS (KO).
                  Tocca un sostituto per schierarlo subito.
                </p>
              </div>
            )}

            <div
              role="group"
              aria-label="Slot da cambiare"
              className="grid grid-cols-2 gap-1 rounded-lg bg-[#10141c] p-1"
            >
              {(['attacker', 'defender'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={teamSide === s}
                  onClick={() => setTeamSide(s)}
                  className={`min-h-10 truncate rounded-md px-2 text-xs font-semibold ${
                    teamSide === s
                      ? 'bg-[#303a4f] text-white'
                      : 'text-slate-400'
                  }`}
                >
                  {s === 'attacker' ? attackerSlotLabel : defenderSlotLabel}
                </button>
              ))}
            </div>
            <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
              {p.groups.length === 0 && (
                <p className="text-sm text-slate-400">
                  Nessun Pokémon disponibile.
                </p>
              )}
              {p.groups.map((g) => (
                <div key={g.key}>
                  <h3 className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    {g.label}
                  </h3>
                  <ul className="grid grid-cols-2 gap-2">
                    {g.items.map((it) => {
                      const current =
                        teamSide === 'attacker'
                          ? p.attackerRefId
                          : p.defenderRefId;
                      const sp = p.data.speciesMap[it.pokemon.speciesId];
                      const cleanNickname = formatDisplayName(
                        it.pokemon.nickname,
                      );
                      const isKo = it.pokemon.currentHp <= 0;
                      const isPivotSelf = Boolean(
                        hasPivot &&
                          teamSide === 'attacker' &&
                          p.pendingPivotSwitch?.fromRefId === it.refId,
                      );
                      return (
                        <li key={it.refId}>
                          <button
                            type="button"
                            aria-pressed={current === it.refId}
                            disabled={isPivotSelf}
                            onClick={() => {
                              if (hasPivot && teamSide === 'attacker') {
                                p.onCompletePivotSwitch(it.refId);
                                setPanel(null);
                              } else {
                                p.onSelectCombatant(teamSide, it.refId);
                                if (isAttackerKo && teamSide === 'attacker') {
                                  setPanel(null);
                                }
                              }
                            }}
                            className={`flex min-h-12 w-full items-center gap-2 rounded-lg border px-2 py-1 text-left text-sm font-semibold disabled:opacity-40 ${
                              current === it.refId
                                ? 'border-emerald-400 bg-emerald-500/15 text-emerald-100'
                                : 'border-[#303a4f] bg-[#10141c] text-slate-200 hover:bg-[#1c222e]'
                            }`}
                          >
                            <PokemonSprite
                              species={sp}
                              speciesId={it.pokemon.speciesId}
                              name={sp?.name ?? cleanNickname}
                              typeChart={p.data.typeChart}
                              size="xs"
                            />
                            <span className="min-w-0 flex-1 truncate">
                              {cleanNickname}
                              <span className="block truncate text-[10px] font-normal text-slate-400">
                                {RANK_CONFIGS[it.pokemon.rank].nameIt} •{' '}
                                <span
                                  className={
                                    isKo ? 'font-bold text-red-300' : ''
                                  }
                                >
                                  {isKo ? 'KO (0 PS)' : `${it.pokemon.currentHp} PS`}
                                </span>
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={p.onSwap}
              className="min-h-10 w-full truncate rounded-lg border border-[#303a4f] px-2 text-sm font-semibold text-slate-200 hover:bg-[#1c222e]"
            >
              {attackerShortName && defenderShortName
                ? `Scambia ${attackerShortName} ↔ ${defenderShortName}`
                : 'Scambia slot in campo'}
            </button>
          </div>
        )}

        {panel === 'actions' && (
          <div className="space-y-2 rounded-2xl border border-[#283142] bg-[#151922] p-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!p.accuracyResult || !hit}
                onClick={() => p.onReaction('evasion')}
                className="min-h-12 rounded-lg border border-sky-400/50 bg-sky-500/10 text-sm font-bold text-sky-200 disabled:opacity-40"
              >
                Schiva
              </button>
              <button
                type="button"
                disabled={!p.accuracyResult || !hit || !p.hasClashMove}
                onClick={() => p.onReaction('clash')}
                className="min-h-12 rounded-lg border border-violet-400/50 bg-violet-500/10 text-sm font-bold text-violet-200 disabled:opacity-40"
              >
                Contrasta
              </button>
              {reactionMoveEntries.map((entry) => (
                <button
                  key={`${entry.side}:${entry.move.id}`}
                  type="button"
                  disabled={Boolean(entry.targetImmune)}
                  title={entry.immuneReason}
                  onClick={() => p.onUseReactionMove(entry.side, entry.move)}
                  className={`min-h-12 rounded-lg border px-2 text-xs font-bold ${
                    entry.targetImmune
                      ? 'cursor-not-allowed border-slate-500/50 bg-slate-800/50 text-slate-300 opacity-70'
                      : 'border-cyan-400/50 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25'
                  }`}
                >
                  <span className="inline-flex flex-wrap items-center justify-center gap-1">
                    <span>Reazione: {entry.move.nameIt}</span>
                    {entry.priorityTag && (
                      <span className="rounded bg-violet-500/30 px-1 py-0.5 text-[9px] font-bold text-violet-100">
                        [{entry.priorityTag}]
                      </span>
                    )}
                  </span>
                  {entry.targetImmune ? (
                    <span className="block truncate text-[10px] font-normal text-amber-200/90">
                      Buio immune a Burla
                    </span>
                  ) : (
                    p.attacker &&
                    p.defender &&
                    p.attackerRefId !== p.defenderRefId && (
                      <span className="block truncate text-[10px] font-normal text-cyan-200/80">
                        {entry.ownerName}
                      </span>
                    )
                  )}
                </button>
              ))}
              <button
                type="button"
                disabled={pain === 0 || !p.attacker || p.attacker.currentWill <= 0}
                onClick={p.onSpendWill}
                className="min-h-12 rounded-lg border border-pink-400/50 bg-pink-500/10 text-sm font-bold text-pink-200 disabled:opacity-40"
              >
                <Shield className="mr-1 inline h-4 w-4" aria-hidden="true" />
                Resisti al Dolore (PV)
              </button>
              <button
                type="button"
                disabled={!p.attacker}
                onClick={() => p.onRollInitiative('attacker')}
                className="min-h-12 rounded-lg border border-amber-400/50 bg-amber-500/10 text-sm font-bold text-amber-200 disabled:opacity-40"
              >
                <Zap className="mr-1 inline h-4 w-4" aria-hidden="true" />
                Tira Iniziativa
                {p.attackerInit ? ` (${p.attackerInit.total})` : ''}
              </button>
              <button
                type="button"
                onClick={p.onEndRound}
                className="col-span-2 min-h-12 rounded-lg bg-[#303a4f] text-sm font-extrabold text-white hover:bg-[#3b4760]"
              >
                Fine Round {p.arena.round}
              </button>
            </div>

            {p.onAttemptWildEscape &&
              (() => {
                const hasRunAway = Boolean(
                  p.attacker &&
                    hasAbility(p.attacker.abilityId, 'run-away', 'fugafacile'),
                );
                const hasSmokeBall = Boolean(
                  p.attacker &&
                    getHeldItemBattleMetadata(
                      p.attacker.heldItem,
                      p.data.itemsMap,
                    ).smokeBallGuaranteedEscape,
                );
                const trappedRounds = p.attacker?.trappedRounds ?? 0;
                const isTrappedBlocked = trappedRounds > 0 && !hasRunAway;

                return (
                  <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
                    {p.isNpcBattle ? (
                      <div className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-200">
                        🚫 Fuga non disponibile nelle sfide contro un Allenatore
                      </div>
                    ) : (
                      <>
                        {(hasRunAway || hasSmokeBall) && (
                          <div className="rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-200">
                            ✨ Fuga automatica attiva (
                            {hasRunAway ? 'Fugafacile' : 'Palla Fumo'})
                          </div>
                        )}
                        {trappedRounds > 0 && (
                          <div className="rounded-lg border border-amber-400/45 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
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
                        Boolean(p.isNpcBattle) ||
                        !p.attacker ||
                        !p.defender ||
                        isTrappedBlocked
                      }
                      onClick={p.onAttemptWildEscape}
                      className="min-h-11 w-full rounded-lg border border-[#303a4f] bg-[#1c222e] px-3 text-sm font-bold text-slate-100 transition-colors hover:bg-[#262f40] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      🏃 Tenta Fuga
                    </button>

                    {p.lastWildEscapeResult && !p.isNpcBattle && (
                      <div
                        role="status"
                        className={`space-y-2 rounded-lg border px-2.5 py-2 text-[11px] font-semibold ${
                          p.lastWildEscapeResult.escaped
                            ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-100'
                            : 'border-rose-400/40 bg-rose-500/10 text-rose-200'
                        }`}
                      >
                        <p>{p.lastWildEscapeResult.summaryText}</p>
                        {!p.isLive &&
                          p.lastWildEscapeResult.escaped &&
                          p.onCleanArenaAfterEscape && (
                            <button
                              type="button"
                              onClick={p.onCleanArenaAfterEscape}
                              className="min-h-9 w-full rounded-lg bg-emerald-500 px-3 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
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
        <details className="advanced-disclosure rounded-2xl border border-[#283142] bg-[#151922]">
          <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 text-sm font-semibold text-slate-200">
            <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
            Modificatori &amp; Opzioni Avanzate
          </summary>
          <div className="space-y-4 border-t border-[#283142] p-4 text-xs">
            <label className="flex items-center justify-between gap-3 text-slate-300">
              Meteo
              <select
                value={p.activeWeather}
                onChange={(e) => p.onWeather(e.target.value as WeatherId)}
                className="min-h-10 rounded-lg border border-[#303a4f] bg-[#10141c] px-2 text-slate-100"
              >
                <option value="none">Normale</option>
                <option value="sunny">Sole</option>
                <option value="rain">Pioggia</option>
                <option value="sandstorm">Terrempesta</option>
                <option value="hail">Grandine</option>
              </select>
            </label>

            <div className="flex flex-wrap items-center gap-4 text-slate-300">
              <label className="flex min-h-10 items-center gap-2">
                <input
                  type="checkbox"
                  checked={p.holdBackHalf}
                  onChange={(e) =>
                    p.onPatchBattle({ holdBackHalf: e.target.checked })
                  }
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
                  onChange={(e) =>
                    p.onPatchBattle({
                      extraDice: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="font-mono-num min-h-10 w-16 rounded-lg border border-[#303a4f] bg-[#10141c] px-2 text-slate-100"
                />
              </label>
            </div>

            {(['attacker', 'defender'] as const).map((side) => {
              const mods =
                side === 'attacker'
                  ? p.arena.attackerModifiers
                  : p.arena.defenderModifiers;
              const actionNumber =
                side === 'attacker'
                  ? p.arena.attackerActionNumber
                  : p.arena.defenderActionNumber;
              return (
                <div key={side} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-slate-200">
                      {side === 'attacker'
                        ? attackerSlotLabel
                        : defenderSlotLabel}
                    </h3>
                    <button
                      type="button"
                      onClick={() => p.onResetModifiers(side)}
                      className="min-h-8 px-2 text-slate-400 underline"
                    >
                      Azzera
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="mr-1 text-slate-400">Azione:</span>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={actionNumber === n}
                        onClick={() => p.onActionNumber(side, n)}
                        className={`font-mono-num min-h-9 min-w-9 rounded-md border text-xs font-semibold ${
                          actionNumber === n
                            ? 'border-[#e5484d] bg-[#e5484d] text-white'
                            : 'border-[#303a4f] bg-[#10141c] text-slate-300'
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
                          className="flex flex-col items-center rounded-lg border border-[#283142] bg-[#10141c] py-1"
                        >
                          <span className="text-[10px] text-slate-400">
                            {label}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Riduci ${label}`}
                              onClick={() => p.onModifier(side, key, val - 1)}
                              className="h-8 w-8 rounded bg-[#1c222e] font-bold text-slate-200"
                            >
                              −
                            </button>
                            <span className="font-mono-num w-6 text-center font-bold text-slate-100">
                              {val > 0 ? `+${val}` : val}
                            </span>
                            <button
                              type="button"
                              aria-label={`Aumenta ${label}`}
                              onClick={() => p.onModifier(side, key, val + 1)}
                              className="h-8 w-8 rounded bg-[#1c222e] font-bold text-slate-200"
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
            })}
          </div>
        </details>
      </section>

      {/* Cronologia & Dadi */}
      <dialog
        ref={historyRef}
        aria-label="Cronologia e Dadi"
        className="w-[min(92vw,40rem)] rounded-2xl border border-[#303a4f] bg-[#151922] p-0 text-slate-100"
        onClick={(e) => {
          if (e.target === historyRef.current) historyRef.current?.close();
        }}
      >
        <div className="max-h-[80dvh] space-y-4 overflow-y-auto p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">Cronologia &amp; Dadi</h2>
            <button
              type="button"
              onClick={() => historyRef.current?.close()}
              className="min-h-10 rounded-lg border border-[#303a4f] px-3 text-sm"
            >
              Chiudi
            </button>
          </div>

          {p.accuracyResult && (
            <div className="space-y-1">
              <DiceTray
                dice={p.accuracyResult.diceRoll.dice}
                label="Precisione"
              />
              <p className="text-xs text-slate-300">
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
              <p className="text-xs text-slate-300">
                {p.reactionResult.summaryText}
              </p>
            </div>
          )}
          {p.damageResult && (
            <div className="space-y-1">
              <DiceTray dice={p.damageResult.diceRoll.dice} label="Danno" />
              <p className="text-xs text-slate-300">
                {p.damageResult.formulaSummaryText}
              </p>
            </div>
          )}
          {p.captureResult && (
            <div className="space-y-1">
              <DiceTray dice={p.captureResult.roll.dice} label="Cattura" />
              <p className="text-xs text-slate-300">
                {p.captureResult.summaryText}
              </p>
            </div>
          )}

          <div>
            <div className="mb-1 flex items-center justify-between">
              <h3 className="text-sm font-bold">Registro completo</h3>
              <button
                type="button"
                onClick={p.onClearLog}
                className="min-h-8 px-2 text-xs text-slate-400 underline"
              >
                Pulisci
              </button>
            </div>
            {p.arena.combatLog.length === 0 ? (
              <p className="text-xs text-slate-400">Nessuna azione registrata.</p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {p.arena.combatLog.map((entry) => (
                  <li
                    key={entry.id}
                    className="rounded-lg border border-[#202736] bg-[#10141c] px-3 py-1.5"
                  >
                    <span className="font-mono-num mr-2 text-slate-400">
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
