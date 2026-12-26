import type {
  ArenaState,
  BattleFormat,
  BattleSide,
  BattlefieldState,
  MoveData,
  PendingEntryAbilityPrompt,
  PendingReactionPrompt,
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  RankId,
  TargetRedirectionEffect,
  TargetRedirectionKind,
  TypeChart,
  WeatherId,
} from '../types';
import {
  detectEntryAbilityPrompt,
  getEffectiveAbilityId,
  getTypeRedirectAbility,
  hasAbility,
  hasTelepathyAbility,
  isImmuneToIntimidate,
  isImmuneToPowderMove,
  isDamageImmunityBypassAbility,
} from './abilities';
import {
  calculateDamagePool,
  resolveDamageRollWithDice,
  type DamageInput,
  type DamageRollResult,
} from './combat';
import { rollDicePool, type DiceRollResult } from './dice';
import { isHeldItemActive } from './heldItems';
import { getEffectiveMoveFlags } from './moveFormulas';
import { RANK_CONFIGS, calculateDerivedStats } from './ranks';

export interface ResolvedBattleSides {
  allySideIds: string[];
  foeSideIds: string[];
  format: BattleFormat;
  allActiveIds: string[];
}

export interface TargetRedirectionResolution {
  redirected: boolean;
  originalTargetId: string;
  effectiveTargetId: string;
  reason?:
    | 'bodyguard'
    | 'follow_me'
    | 'rage_powder'
    | 'lightning-rod'
    | 'storm-drain';
  sourceLabel?: string;
  absorbsMoveForSpecialBoost?: boolean;
  absorptionAbility?: 'lightning-rod' | 'storm-drain';
  absorbedByAbility?: string;
  noteIt?: string;
}

export interface ResolveMoveTargetsInput {
  move: Pick<MoveData, 'id' | 'name' | 'nameIt' | 'type' | 'target' | 'category'> &
    Partial<Pick<MoveData, 'isWind' | 'isSound' | 'isPunch' | 'isBullet'>>;
  attackerRefId: string;
  attackerRank: RankId;
  primaryTargetId?: string | null;
  manualTargetIds?: string[];
  sides: ResolvedBattleSides;
  combatantsById: Record<string, PokemonInstance | undefined>;
  speciesById?: Record<string, PokemonSpecies | undefined>;
  activeRedirections?: TargetRedirectionEffect[];
}

export interface ResolveMoveTargetsResult {
  targetRefIds: string[];
  suggestedTargetRefIds: string[];
  immuneAllyIds: string[];
  redirection: TargetRedirectionResolution | null;
  maxTargetsForRank: number;
  exceedsRankLimit: boolean;
  softWarning?: string;
  notesIt: string[];
}

export interface MultiTargetBatchEntry {
  targetRefId: string;
  targetName?: string;
  effectiveDefense?: number;
}

export interface MultiTargetBatchPlanItem {
  targetRefId: string;
  targetName: string;
  effectiveDefense?: number;
  status: 'active' | 'reaction_negated' | 'ability_absorbed';
  reactionChoice?: PendingReactionPrompt['reactionChoice'];
  reactionDamageReduction: number;
  absorbsMoveForSpecialBoost: boolean;
  absorptionAbility?: 'lightning-rod' | 'storm-drain';
  chargeWillPointOnce: boolean;
  isFirstActiveTarget: boolean;
  noteIt?: string;
}

export interface MultiTargetBatchPlan {
  items: MultiTargetBatchPlanItem[];
  activeTargetIds: string[];
  negatedTargetIds: string[];
  absorbedTargetIds: string[];
}

export interface PerTargetOutcomeInput {
  targetRefId: string;
  targetName: string;
  status: 'active' | 'reaction_negated' | 'ability_absorbed';
  damageDealt: number;
  hpAfter: number;
  drainHeal?: number;
  recoilDamage?: number;
  clashDamageToAttacker?: number;
  absorptionAbility?: 'lightning-rod' | 'storm-drain';
  noteIt?: string;
}

export interface MultiTargetAggregatedOutcome {
  koTargetRefIds: string[];
  moxieStacks: number;
  moxieStrengthGain: number;
  totalDamageDealt: number;
  totalDrainHeal: number;
  totalRecoilDamage: number;
  cappedClashDamageToAttacker: number;
  absorbedBoostTargets: Array<{
    targetRefId: string;
    targetName: string;
    ability: 'lightning-rod' | 'storm-drain';
  }>;
  negatedTargetRefIds: string[];
  logLines: string[];
}

export interface ProgressiveDamageTargetInput {
  targetRefId: string;
  effectiveDefense?: number;
  damageInput: DamageInput;
}

export interface ProgressiveDamageTargetResult {
  targetRefId: string;
  effectiveDefense: number;
  damagePool: number;
  additionalDiceRolled: number;
  damageRoll: DamageRollResult;
}

export interface ProgressiveMultiTargetDamageResult {
  sharedDice: number[];
  results: ProgressiveDamageTargetResult[];
  resultsByTargetRefId: Record<string, DamageRollResult>;
}

export interface MultiClashAttackerDamageDeltaResult {
  delta: number;
  maxPreviousClashDamage: number;
  effectiveMaxClashDamage: number;
}

export interface MultiEntryCombatantInput {
  refId: string;
  pokemon: PokemonInstance;
  side: 'attacker' | 'defender' | 'player' | 'foe';
  promptId?: string;
}

export interface MultiKoReplacementSlot {
  side: BattleSide;
  koRefId: string;
  koName: string;
  candidateRefIds: string[];
}

function dedupeIds(ids: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of ids) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

function normalizeTextSlug(value?: string): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function isCombatantAlive(
  refId: string,
  combatantsById: Record<string, PokemonInstance | undefined>,
): boolean {
  const mon = combatantsById[refId];
  return Boolean(mon && mon.currentHp > 0);
}

/**
 * Resolves the active ally and foe sides from ArenaState, falling back to
 * legacy attackerId/defenderId + extraAttackerIds/extraDefenderIds.
 */
export function resolveBattleSides(
  arena: Pick<ArenaState, 'attackerId' | 'defenderId' | 'battlefield'>,
): ResolvedBattleSides {
  const bf = arena.battlefield;

  const allySideIds =
    bf?.allySideIds && bf.allySideIds.length > 0
      ? dedupeIds(bf.allySideIds)
      : dedupeIds([arena.attackerId, ...(bf?.extraAttackerIds ?? [])]);

  const foeSideIds =
    bf?.foeSideIds && bf.foeSideIds.length > 0
      ? dedupeIds(bf.foeSideIds)
      : dedupeIds([arena.defenderId, ...(bf?.extraDefenderIds ?? [])]);

  const maxSide = Math.max(allySideIds.length, foeSideIds.length);
  const inferredFormat: BattleFormat =
    maxSide >= 3 ? 'horde' : maxSide === 2 ? '2v2' : '1v1';

  let format: BattleFormat = inferredFormat;
  if (bf?.battleFormat) {
    if (bf.battleFormat === 'horde' || bf.battleFormat === '2v2' || bf.battleFormat === '1v1') {
      format = bf.battleFormat;
    }
  }

  return {
    allySideIds,
    foeSideIds,
    format,
    allActiveIds: dedupeIds([...allySideIds, ...foeSideIds]),
  };
}

/**
 * Builds a BattlefieldState patch keeping allySideIds/foeSideIds and legacy
 * extraAttackerIds/extraDefenderIds synchronized.
 */
export function syncBattlefieldSides(
  battlefield: BattlefieldState,
  allySideIds: string[],
  foeSideIds: string[],
  explicitFormat?: BattleFormat,
): BattlefieldState {
  const nextAllies = dedupeIds(allySideIds);
  const nextFoes = dedupeIds(foeSideIds);
  const maxSide = Math.max(nextAllies.length, nextFoes.length);
  const nextFormat: BattleFormat =
    explicitFormat ?? (maxSide >= 3 ? 'horde' : maxSide === 2 ? '2v2' : '1v1');

  return {
    ...battlefield,
    battleFormat: nextFormat,
    allySideIds: nextAllies,
    foeSideIds: nextFoes,
    extraAttackerIds: nextAllies.slice(1),
    extraDefenderIds: nextFoes.slice(1),
  };
}

export function getCombatantSide(
  refId: string,
  sides: ResolvedBattleSides,
): BattleSide | null {
  if (sides.allySideIds.includes(refId)) return 'ally';
  if (sides.foeSideIds.includes(refId)) return 'foe';
  return null;
}

export function getAlliesOf(
  refId: string,
  sides: ResolvedBattleSides,
  includeSelf = false,
): string[] {
  const side = getCombatantSide(refId, sides);
  if (!side) return [];
  const members = side === 'ally' ? sides.allySideIds : sides.foeSideIds;
  return includeSelf ? [...members] : members.filter((id) => id !== refId);
}

export function getFoesOf(
  refId: string,
  sides: ResolvedBattleSides,
): string[] {
  const side = getCombatantSide(refId, sides);
  if (!side) return [];
  return side === 'ally' ? [...sides.foeSideIds] : [...sides.allySideIds];
}

/**
 * Returns the soft maxTargets guideline for a given Pokérole Rank.
 */
function getRankMaxTargets(rank: RankId): number {
  const cfg = RANK_CONFIGS[rank];
  return cfg ? cfg.maxTargets : 1;
}

const FOLLOW_ME_SLUGS = new Set(['sonoqui', 'follow-me']);
const RAGE_POWDER_SLUGS = new Set(['polverabbia', 'rage-powder']);
const BODYGUARD_SLUGS = new Set(['fai-da-scudo']);

/**
 * Detects if a move creates a round-long target redirection effect
 * (Sonoqui / Follow Me, Polverabbia / Rage Powder, Fai da Scudo / Bodyguard).
 */
export function detectRedirectionMoveEffect(
  move: Pick<MoveData, 'id' | 'name' | 'nameIt'>,
  actorRefId: string,
  actorSide: BattleSide,
  round: number,
  protectedRefId?: string,
): TargetRedirectionEffect | null {
  const slugs = [
    normalizeTextSlug(move.id),
    normalizeTextSlug(move.name),
    normalizeTextSlug(move.nameIt),
  ];

  let kind: TargetRedirectionKind | null = null;
  let sourceLabel = move.nameIt || move.name || move.id;

  if (slugs.some((s) => FOLLOW_ME_SLUGS.has(s))) {
    kind = 'follow_me';
    sourceLabel = move.nameIt || 'Sonoqui';
  } else if (slugs.some((s) => RAGE_POWDER_SLUGS.has(s))) {
    kind = 'rage_powder';
    sourceLabel = move.nameIt || 'Polverabbia';
  } else if (slugs.some((s) => BODYGUARD_SLUGS.has(s))) {
    kind = 'bodyguard';
    sourceLabel = move.nameIt || 'Fai da Scudo';
  }

  if (!kind) return null;

  return {
    refId: actorRefId,
    side: actorSide,
    kind,
    sourceLabel,
    ...(protectedRefId ? { protectedRefId } : {}),
    round,
  };
}

/**
 * Keeps only redirection effects belonging to the current round.
 */
export function pruneExpiredRedirections(
  redirections: TargetRedirectionEffect[] | undefined,
  currentRound: number,
): TargetRedirectionEffect[] {
  if (!redirections || redirections.length === 0) return [];
  return redirections.filter((effect) => effect.round === currentRound);
}

export interface ResolveTargetRedirectionInput {
  moveType: PokemonType;
  moveCategory?: MoveData['category'];
  isWindMove?: boolean;
  attackerRefId: string;
  originalTargetId: string;
  sides: ResolvedBattleSides;
  combatantsById: Record<string, PokemonInstance | undefined>;
  speciesById?: Record<string, PokemonSpecies | undefined>;
  activeRedirections?: TargetRedirectionEffect[];
}

function detectTargetAbsorbingAbility(
  target: PokemonInstance | undefined,
  moveType: PokemonType,
  isWindMove?: boolean,
): {
  abilityId: string;
  labelIt: string;
  specialBoostAbility?: 'lightning-rod' | 'storm-drain';
} | null {
  if (!target) return null;
  const typeRedirect = getTypeRedirectAbility(target, moveType);
  if (typeRedirect) {
    return {
      abilityId: typeRedirect,
      labelIt: typeRedirect === 'lightning-rod' ? 'Parafulmine' : 'Acquascolo',
      specialBoostAbility: typeRedirect,
    };
  }
  const ab = getEffectiveAbilityId(target);
  if (moveType === 'Electric' && ab === 'volt-absorb') {
    return { abilityId: ab, labelIt: 'Assorbivolt' };
  }
  if (moveType === 'Electric' && ab === 'motor-drive') {
    return { abilityId: ab, labelIt: 'Elettrorapid' };
  }
  if (moveType === 'Water' && ab === 'water-absorb') {
    return { abilityId: ab, labelIt: 'Assorbacqua' };
  }
  if (moveType === 'Water' && ab === 'dry-skin') {
    return { abilityId: ab, labelIt: 'Pellearsa' };
  }
  if (moveType === 'Grass' && ab === 'sap-sipper') {
    return { abilityId: ab, labelIt: 'Mangiaerba' };
  }
  if (moveType === 'Fire' && ab === 'flash-fire') {
    return { abilityId: ab, labelIt: 'Fuocardore' };
  }
  if (isWindMove && ab === 'vento-propizio') {
    return { abilityId: ab, labelIt: 'Vento Propizio' };
  }
  return null;
}

/**
 * Resolves single-foe target redirection in priority order:
 * 1. Fai da Scudo (bodyguard) protecting the target or its side
 * 2. Sonoqui (follow_me) / Polverabbia (rage_powder: Physical/Special only, skipped if attacker is powder-immune)
 * 3. Parafulmine (lightning-rod) / Acquascolo (storm-drain), skipped if Mold Breaker
 * Also checks absorbing abilities on the final redirected target (P2-M03).
 */
export function resolveTargetRedirection(
  input: ResolveTargetRedirectionInput,
): TargetRedirectionResolution {
  const {
    moveType,
    moveCategory,
    isWindMove,
    attackerRefId,
    originalTargetId,
    sides,
    combatantsById,
    speciesById,
    activeRedirections = [],
  } = input;

  const defenderSide = getCombatantSide(originalTargetId, sides);
  const attacker = combatantsById[attackerRefId];
  const attackerSpecies =
    attacker && speciesById ? speciesById[attacker.speciesId] : undefined;

  let redirectedOutcome: TargetRedirectionResolution | null = null;

  if (defenderSide) {
    // 1. Fai da Scudo (bodyguard)
    const bodyguard = activeRedirections.find(
      (effect) =>
        effect.kind === 'bodyguard' &&
        effect.side === defenderSide &&
        effect.refId !== originalTargetId &&
        isCombatantAlive(effect.refId, combatantsById) &&
        (!effect.protectedRefId || effect.protectedRefId === originalTargetId),
    );
    if (bodyguard) {
      const guardianName =
        combatantsById[bodyguard.refId]?.nickname ?? bodyguard.refId;
      redirectedOutcome = {
        redirected: true,
        originalTargetId,
        effectiveTargetId: bodyguard.refId,
        reason: 'bodyguard',
        sourceLabel: bodyguard.sourceLabel,
        noteIt: `${bodyguard.sourceLabel}: l'attacco viene intercettato da ${guardianName}.`,
      };
    }

    // 2. Follow Me / Rage Powder (P2-D06: Polverabbia redirige solo mosse Fisiche/Speciali, non Supporto)
    if (!redirectedOutcome) {
      const attackerPowderImmune = isImmuneToPowderMove(
        attacker,
        attackerSpecies,
      );
      const lure = activeRedirections.find((effect) => {
        if (effect.side !== defenderSide) return false;
        if (effect.kind !== 'follow_me' && effect.kind !== 'rage_powder') {
          return false;
        }
        if (!isCombatantAlive(effect.refId, combatantsById)) return false;
        if (
          effect.kind === 'rage_powder' &&
          (attackerPowderImmune || moveCategory === 'Support')
        ) {
          return false;
        }
        return true;
      });
      if (lure) {
        const lureName = combatantsById[lure.refId]?.nickname ?? lure.refId;
        redirectedOutcome = {
          redirected: lure.refId !== originalTargetId,
          originalTargetId,
          effectiveTargetId: lure.refId,
          reason: lure.kind,
          sourceLabel: lure.sourceLabel,
          noteIt: `${lure.sourceLabel}: il bersaglio viene attirato su ${lureName}.`,
        };
      }
    }
  }

  // P2-M03: Anche dopo Fai da Scudo / Sonoqui / Polverabbia, controlla sempre le abilità di assorbimento sul bersaglio finale
  if (redirectedOutcome) {
    if (!isDamageImmunityBypassAbility(attacker)) {
      const finalTarget = combatantsById[redirectedOutcome.effectiveTargetId];
      const absorbed = detectTargetAbsorbingAbility(
        finalTarget,
        moveType,
        isWindMove,
      );
      if (absorbed) {
        const targetName =
          finalTarget?.nickname ?? redirectedOutcome.effectiveTargetId;
        const absorbNote = absorbed.specialBoostAbility
          ? `${absorbed.labelIt}: ${targetName} assorbe la mossa (${moveType}) e ottiene +1 Speciale.`
          : `${absorbed.labelIt}: ${targetName} assorbe la mossa (${moveType}).`;
        return {
          ...redirectedOutcome,
          ...(absorbed.specialBoostAbility
            ? {
                absorbsMoveForSpecialBoost: true,
                absorptionAbility: absorbed.specialBoostAbility,
              }
            : {}),
          absorbedByAbility: absorbed.abilityId,
          noteIt: redirectedOutcome.noteIt
            ? `${redirectedOutcome.noteIt} ${absorbNote}`
            : absorbNote,
        };
      }
    }
    return redirectedOutcome;
  }

  // 3. Parafulmine (Lightning Rod) / Acquascolo (Storm Drain)
  if (
    (moveType === 'Electric' || moveType === 'Water') &&
    !isDamageImmunityBypassAbility(attacker)
  ) {
    const candidateIds = sides.allActiveIds.filter(
      (id) => id !== attackerRefId && isCombatantAlive(id, combatantsById),
    );
    // Prioritize original target if it itself has the absorbing ability
    const orderedIds = [
      ...(candidateIds.includes(originalTargetId) ? [originalTargetId] : []),
      ...candidateIds.filter((id) => id !== originalTargetId),
    ];

    for (const candidateId of orderedIds) {
      const candidate = combatantsById[candidateId];
      const ability = getTypeRedirectAbility(candidate, moveType);
      if (ability) {
        const abilityLabel =
          ability === 'lightning-rod' ? 'Parafulmine' : 'Acquascolo';
        const candidateName = candidate?.nickname ?? candidateId;
        return {
          redirected: candidateId !== originalTargetId,
          originalTargetId,
          effectiveTargetId: candidateId,
          reason: ability,
          sourceLabel: abilityLabel,
          absorbsMoveForSpecialBoost: true,
          absorptionAbility: ability,
          absorbedByAbility: ability,
          noteIt: `${abilityLabel}: ${candidateName} assorbe la mossa (${moveType}) e ottiene +1 Speciale.`,
        };
      }
    }
  }

  return {
    redirected: false,
    originalTargetId,
    effectiveTargetId: originalTargetId,
  };
}

/**
 * Resolves suggested and final target lists for a move in 1v1, 2v2, or Horde.
 * Respects manual overrides (soft warnings only, never hard blocks).
 */
export function resolveMoveTargetsForBattle(
  input: ResolveMoveTargetsInput,
): ResolveMoveTargetsResult {
  const {
    move,
    attackerRefId,
    attackerRank,
    primaryTargetId,
    manualTargetIds,
    sides,
    combatantsById,
    speciesById,
    activeRedirections,
  } = input;

  const maxTargetsForRank = getRankMaxTargets(attackerRank);
  const notesIt: string[] = [];
  const immuneAllyIds: string[] = [];
  let redirection: TargetRedirectionResolution | null = null;
  let suggestedTargetRefIds: string[] = [];

  const livingFoes = getFoesOf(attackerRefId, sides).filter((id) =>
    isCombatantAlive(id, combatantsById),
  );
  const livingAllies = getAlliesOf(attackerRefId, sides, false).filter((id) =>
    isCombatantAlive(id, combatantsById),
  );

  switch (move.target) {
    case 'single': {
      // P2-M04: Escludi attackerRefId come bersaglio singolo di default
      const baseTarget =
        primaryTargetId &&
        primaryTargetId !== attackerRefId &&
        isCombatantAlive(primaryTargetId, combatantsById)
          ? primaryTargetId
          : livingFoes[0];
      if (baseTarget) {
        redirection = resolveTargetRedirection({
          moveType: move.type,
          moveCategory: move.category,
          isWindMove: getEffectiveMoveFlags(move).isWind,
          attackerRefId,
          originalTargetId: baseTarget,
          sides,
          combatantsById,
          speciesById,
          activeRedirections,
        });
        if (redirection.noteIt) {
          notesIt.push(redirection.noteIt);
        }
        suggestedTargetRefIds = [redirection.effectiveTargetId];
      }
      break;
    }
    case 'allFoes': {
      suggestedTargetRefIds = livingFoes;
      break;
    }
    case 'area': {
      const keptAllies: string[] = [];
      for (const allyId of livingAllies) {
        const ally = combatantsById[allyId];
        if (hasTelepathyAbility(ally)) {
          immuneAllyIds.push(allyId);
          notesIt.push(
            `Telepatia: ${ally?.nickname ?? allyId} è immune ai danni della mossa ad area dell'alleato.`,
          );
        } else {
          keptAllies.push(allyId);
        }
      }
      // Corebook ITA v3.0 [p. 73]: Area moves fill up to maxTargetsForRank from
      // living foes first and spill over to non-Telepathy allies only for remaining slots.
      const remainingAllySlots = Math.max(0, maxTargetsForRank - livingFoes.length);
      suggestedTargetRefIds = dedupeIds([
        ...livingFoes,
        ...keptAllies.slice(0, remainingAllySlots),
      ]);
      break;
    }
    case 'ally': {
      const chosenAlly =
        primaryTargetId && livingAllies.includes(primaryTargetId)
          ? primaryTargetId
          : livingAllies[0];
      suggestedTargetRefIds = chosenAlly ? [chosenAlly] : [];
      break;
    }
    case 'allies': {
      // Corebook ITA v3.0 [p. 72]: Ally-range moves include the living user alongside living allies.
      const livingAlliesWithSelf = getAlliesOf(attackerRefId, sides, true).filter(
        (id) => isCombatantAlive(id, combatantsById),
      );
      suggestedTargetRefIds = livingAlliesWithSelf;
      break;
    }
    case 'self':
    case 'battlefield': {
      suggestedTargetRefIds = [];
      break;
    }
  }

  const targetRefIds =
    manualTargetIds !== undefined
      ? dedupeIds(manualTargetIds)
      : suggestedTargetRefIds;

  // P2-M04: Se l'override manuale cambia i bersagli rispetto al suggerito, pulisci i metadati redirection obsoleti
  const manualOverridesSuggested =
    manualTargetIds !== undefined &&
    (targetRefIds.length !== suggestedTargetRefIds.length ||
      targetRefIds.some((id, idx) => id !== suggestedTargetRefIds[idx]));
  if (manualOverridesSuggested && redirection) {
    if (redirection.noteIt) {
      const noteIdx = notesIt.indexOf(redirection.noteIt);
      if (noteIdx !== -1) {
        notesIt.splice(noteIdx, 1);
      }
    }
    redirection = null;
  }

  const exceedsRankLimit = targetRefIds.length > maxTargetsForRank;
  const softWarning = exceedsRankLimit
    ? `Attenzione: selezionati ${targetRefIds.length} bersagli, ma il Rango attuale suggerisce max ${maxTargetsForRank} bersaglio/i.`
    : undefined;

  return {
    targetRefIds,
    suggestedTargetRefIds,
    immuneAllyIds,
    redirection,
    maxTargetsForRank,
    exceedsRankLimit,
    ...(softWarning ? { softWarning } : {}),
    notesIt,
  };
}

export interface EvaluateMultiTargetBatchPlanInput {
  move: Pick<MoveData, 'id' | 'name' | 'nameIt' | 'type' | 'target'> &
    Partial<Pick<MoveData, 'costsWillPoint'>>;
  attacker: Pick<PokemonInstance, 'instanceId' | 'nickname' | 'abilityId'>;
  targetEntries: MultiTargetBatchEntry[];
  pendingReactionsByTargetRefId?: Record<string, PendingReactionPrompt | undefined>;
  redirection?: TargetRedirectionResolution | null;
}

/**
 * Evaluates a parallel multi-target batch, marking negated reactions,
 * ability absorptions, damage reduction, and guaranteeing Will Point /
 * one-shot move costs are charged once on index 0 when the move costs WP (P2-C06).
 */
export function evaluateMultiTargetBatchPlan(
  input: EvaluateMultiTargetBatchPlanInput,
): MultiTargetBatchPlan {
  const {
    move,
    targetEntries,
    pendingReactionsByTargetRefId = {},
    redirection,
  } = input;

  const rawItems: MultiTargetBatchPlanItem[] = [];
  const negatedTargetIds: string[] = [];
  const absorbedTargetIds: string[] = [];
  const shouldChargeWill = move.costsWillPoint !== false;
  const redirectAbsorbAbility =
    redirection?.absorptionAbility ??
    (redirection?.reason === 'lightning-rod' ||
    redirection?.reason === 'storm-drain'
      ? redirection.reason
      : undefined);

  for (let index = 0; index < targetEntries.length; index += 1) {
    const entry = targetEntries[index];
    const targetName = entry.targetName ?? entry.targetRefId;
    const reaction = pendingReactionsByTargetRefId[entry.targetRefId];

    if (reaction?.reactionNegatedHit) {
      negatedTargetIds.push(entry.targetRefId);
      rawItems.push({
        targetRefId: entry.targetRefId,
        targetName,
        ...(entry.effectiveDefense !== undefined
          ? { effectiveDefense: entry.effectiveDefense }
          : {}),
        status: 'reaction_negated',
        reactionChoice: reaction.reactionChoice,
        reactionDamageReduction: reaction.reactionDamageReduction ?? 0,
        absorbsMoveForSpecialBoost: false,
        chargeWillPointOnce: false,
        isFirstActiveTarget: false,
        noteIt:
          reaction.reactionSummary ??
          `${targetName} ha annullato il colpo con una reazione.`,
      });
      continue;
    }

    if (
      redirection &&
      redirection.effectiveTargetId === entry.targetRefId &&
      (Boolean(redirectAbsorbAbility) || Boolean(redirection.absorbedByAbility))
    ) {
      absorbedTargetIds.push(entry.targetRefId);
      rawItems.push({
        targetRefId: entry.targetRefId,
        targetName,
        ...(entry.effectiveDefense !== undefined
          ? { effectiveDefense: entry.effectiveDefense }
          : {}),
        status: 'ability_absorbed',
        reactionChoice: 'auto_immune',
        reactionDamageReduction: 0,
        absorbsMoveForSpecialBoost: Boolean(
          redirection.absorbsMoveForSpecialBoost,
        ),
        ...(redirectAbsorbAbility
          ? { absorptionAbility: redirectAbsorbAbility }
          : {}),
        chargeWillPointOnce: false,
        isFirstActiveTarget: false,
        noteIt: redirection.noteIt,
      });
      continue;
    }

    rawItems.push({
      targetRefId: entry.targetRefId,
      targetName,
      ...(entry.effectiveDefense !== undefined
        ? { effectiveDefense: entry.effectiveDefense }
        : {}),
      status: 'active',
      reactionChoice: reaction?.reactionChoice,
      reactionDamageReduction: reaction?.reactionDamageReduction ?? 0,
      absorbsMoveForSpecialBoost: false,
      chargeWillPointOnce: false,
      isFirstActiveTarget: false,
      noteIt: reaction?.reactionSummary,
    });
  }

  // Corebook ITA v3.0 [p. 73]: Sort active targets from highest effectiveDefense to lowest
  // for progressive shared-pool damage resolution (stable when equal or omitted).
  const sortedActive = rawItems
    .filter((item) => item.status === 'active')
    .sort((a, b) => {
      const aDef = a.effectiveDefense ?? -Infinity;
      const bDef = b.effectiveDefense ?? -Infinity;
      if (aDef === bDef) return 0;
      return bDef - aDef;
    });

  let activeCursor = 0;
  const items: MultiTargetBatchPlanItem[] = rawItems.map((item, idx) => {
    const resolvedItem =
      item.status === 'active' ? sortedActive[activeCursor++] : item;
    return {
      ...resolvedItem,
      chargeWillPointOnce: shouldChargeWill && idx === 0,
      isFirstActiveTarget:
        resolvedItem.status === 'active' &&
        resolvedItem === sortedActive[0],
    };
  });

  const activeTargetIds = sortedActive.map((item) => item.targetRefId);

  return {
    items,
    activeTargetIds,
    negatedTargetIds,
    absorbedTargetIds,
  };
}

/**
 * Corebook ITA v3.0 [p. 73]: Rolls multi-target damage progressively from
 * highest Defense/Sp. Defense down to lowest using one shared dice pool.
 * Each target rolls only `Math.max(0, targetPool - sharedDice.length)` new dice,
 * then applies its own type effectiveness, screen, shield, and ability modifiers.
 */
export function rollProgressiveMultiTargetDamage(params: {
  targets: readonly ProgressiveDamageTargetInput[];
  typeChart: TypeChart;
  rng?: () => number;
}): ProgressiveMultiTargetDamageResult {
  const { targets, typeChart, rng = Math.random } = params;

  const prepared = targets.map((target, index) => {
    const breakdown = calculateDamagePool(target.damageInput, typeChart);
    const effectiveDefense =
      target.effectiveDefense !== undefined &&
      Number.isFinite(target.effectiveDefense)
        ? target.effectiveDefense
        : breakdown.targetDefenseValue;
    return {
      target,
      index,
      breakdown,
      effectiveDefense,
    };
  });

  prepared.sort((a, b) => {
    if (b.effectiveDefense !== a.effectiveDefense) {
      return b.effectiveDefense - a.effectiveDefense;
    }
    return a.index - b.index;
  });

  const sharedDice: number[] = [];
  const results: ProgressiveDamageTargetResult[] = [];
  const resultsByTargetRefId: Record<string, DamageRollResult> = {};

  for (const entry of prepared) {
    const { target, breakdown, effectiveDefense } = entry;
    let additionalDiceRolled = 0;
    let damageRoll: DamageRollResult;

    if (
      breakdown.isSupport ||
      breakdown.immune ||
      breakdown.fixedDamage !== undefined
    ) {
      damageRoll = resolveDamageRollWithDice(
        target.damageInput,
        typeChart,
        breakdown,
        { dice: [], successes: 0, diceCount: 0 },
        rng,
      );
    } else {
      const targetPool = Math.max(0, Math.floor(breakdown.finalDicePool));
      additionalDiceRolled = Math.max(0, targetPool - sharedDice.length);
      if (additionalDiceRolled > 0) {
        const extraRoll = rollDicePool(additionalDiceRolled, rng);
        sharedDice.push(...extraRoll.dice);
      }
      const prefixDice = sharedDice.slice(0, targetPool);
      let prefixSuccesses = 0;
      for (const die of prefixDice) {
        if (die >= 4) prefixSuccesses += 1;
      }
      const sharedDiceRoll: DiceRollResult = {
        dice: prefixDice,
        successes: prefixSuccesses,
        diceCount: targetPool,
      };
      damageRoll = resolveDamageRollWithDice(
        target.damageInput,
        typeChart,
        breakdown,
        sharedDiceRoll,
        rng,
      );
    }

    results.push({
      targetRefId: target.targetRefId,
      effectiveDefense,
      damagePool: breakdown.finalDicePool,
      additionalDiceRolled,
      damageRoll,
    });
    resultsByTargetRefId[target.targetRefId] = damageRoll;
  }

  return {
    sharedDice,
    results,
    resultsByTargetRefId,
  };
}

/**
 * Corebook ITA v3.0 [p. 75]: When multiple defenders Clash the same move
 * (sharing a `batchId`), only the single highest Clash damage applies to the
 * attacker. Returns the incremental damage delta to apply now.
 */
export function computeMultiClashAttackerDamageDelta(params: {
  incomingClashDamage: number;
  batchId?: string;
  existingPrompts: readonly PendingReactionPrompt[];
  excludePromptId?: string;
}): MultiClashAttackerDamageDeltaResult {
  const safeIncoming =
    Number.isFinite(params.incomingClashDamage)
      ? Math.max(0, params.incomingClashDamage)
      : 0;

  let maxPreviousClashDamage = 0;
  if (params.batchId) {
    for (const prompt of params.existingPrompts) {
      if (prompt.id === params.excludePromptId) continue;
      if (prompt.batchId !== params.batchId) continue;
      if (prompt.status !== 'resolved') continue;
      const isClash =
        prompt.reactionChoice === 'clash' || prompt.resolvedChoice === 'clash';
      if (!isClash) continue;
      if (
        typeof prompt.clashDamageToAttacker === 'number' &&
        Number.isFinite(prompt.clashDamageToAttacker) &&
        prompt.clashDamageToAttacker > maxPreviousClashDamage
      ) {
        maxPreviousClashDamage = prompt.clashDamageToAttacker;
      }
    }
  }

  const delta = Math.max(0, safeIncoming - maxPreviousClashDamage);
  const effectiveMaxClashDamage = Math.max(maxPreviousClashDamage, safeIncoming);
  return {
    delta,
    maxPreviousClashDamage,
    effectiveMaxClashDamage,
  };
}

export interface AggregateMultiTargetOutcomeInput {
  attacker: Pick<PokemonInstance, 'nickname' | 'abilityId' | 'volatileAbilityId'> &
    Partial<Pick<PokemonInstance, 'currentHp' | 'battleHpHealedThisRound'>>;
  perTargetResults: PerTargetOutcomeInput[];
  attackerMaxHp?: number;
  batchReactions?: readonly PendingReactionPrompt[];
  masterOverride?: boolean;
}

/**
 * Aggregates damage, KOs, Moxie (Arroganza) stacks (+1 Strength per KO in the batch),
 * drain healing, recoil, capped multi-Clash damage, and Italian log lines across
 * a resolved multi-target batch.
 */
export function aggregateMultiTargetOutcome(
  input: AggregateMultiTargetOutcomeInput,
): MultiTargetAggregatedOutcome {
  const {
    attacker,
    perTargetResults,
    attackerMaxHp,
    batchReactions,
    masterOverride,
  } = input;
  const attackerHasMoxie = hasAbility(attacker, 'arroganza', 'moxie');

  const koTargetRefIds: string[] = [];
  const negatedTargetRefIds: string[] = [];
  const absorbedBoostTargets: MultiTargetAggregatedOutcome['absorbedBoostTargets'] = [];
  const logLines: string[] = [];

  let totalDamageDealt = 0;
  let totalDrainHeal = 0;
  let totalRecoilDamage = 0;
  let cappedClashDamageToAttacker = 0;

  if (batchReactions) {
    for (const pr of batchReactions) {
      if (
        pr.status === 'resolved' &&
        (pr.reactionChoice === 'clash' || pr.resolvedChoice === 'clash') &&
        typeof pr.clashDamageToAttacker === 'number' &&
        Number.isFinite(pr.clashDamageToAttacker) &&
        pr.clashDamageToAttacker > cappedClashDamageToAttacker
      ) {
        cappedClashDamageToAttacker = pr.clashDamageToAttacker;
      }
    }
  }

  for (const res of perTargetResults) {
    if (
      typeof res.clashDamageToAttacker === 'number' &&
      Number.isFinite(res.clashDamageToAttacker) &&
      res.clashDamageToAttacker > cappedClashDamageToAttacker
    ) {
      cappedClashDamageToAttacker = res.clashDamageToAttacker;
    }

    if (res.status === 'reaction_negated') {
      negatedTargetRefIds.push(res.targetRefId);
      logLines.push(
        res.noteIt ?? `${res.targetName}: colpo evitato (0 danni).`,
      );
      continue;
    }

    if (res.status === 'ability_absorbed') {
      if (res.absorptionAbility) {
        absorbedBoostTargets.push({
          targetRefId: res.targetRefId,
          targetName: res.targetName,
          ability: res.absorptionAbility,
        });
      }
      const label =
        res.absorptionAbility === 'lightning-rod'
          ? 'Parafulmine'
          : res.absorptionAbility === 'storm-drain'
            ? 'Acquascolo'
            : 'Abilità';
      logLines.push(
        res.noteIt ??
          `${res.targetName} (${label}): mossa assorbita (0 danni${
            res.absorptionAbility ? ', +1 Speciale' : ''
          }).`,
      );
      continue;
    }

    const dmg = Math.max(0, res.damageDealt);
    totalDamageDealt += dmg;
    totalDrainHeal += Math.max(0, res.drainHeal ?? 0);
    totalRecoilDamage += Math.max(0, res.recoilDamage ?? 0);

    if (res.hpAfter <= 0) {
      koTargetRefIds.push(res.targetRefId);
      logLines.push(`${res.targetName}: subisce ${dmg} danni ed è K.O.!`);
    } else {
      logLines.push(
        `${res.targetName}: subisce ${dmg} danni (${res.hpAfter} PS rimasti).`,
      );
    }
  }

  // Corebook v3.0 ITA [p. 77, 82]: clamp drain healing to missing HP and 3 HP/Round cap (unless Master override).
  const MAX_BATTLE_HEAL_PER_ROUND = 3;
  if (attackerMaxHp !== undefined) {
    const safeMaxHp = Math.max(0, Math.floor(attackerMaxHp));
    const missingHp =
      typeof attacker.currentHp === 'number' &&
      Number.isFinite(attacker.currentHp)
        ? Math.max(0, safeMaxHp - Math.floor(attacker.currentHp))
        : safeMaxHp;
    if (totalDrainHeal > missingHp) {
      totalDrainHeal = missingHp;
    }
  }

  const alreadyHealedThisRound = Math.max(
    0,
    Math.floor(attacker.battleHpHealedThisRound ?? 0),
  );
  const remainingRoundBudget = Math.max(
    0,
    MAX_BATTLE_HEAL_PER_ROUND - alreadyHealedThisRound,
  );
  if (totalDrainHeal > remainingRoundBudget) {
    if (masterOverride) {
      logLines.push(
        `⚠️ Override Master: ${attacker.nickname} supera il limite di cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round; già curati ${alreadyHealedThisRound} PS, assorbimento applicato +${totalDrainHeal} PS).`,
      );
    } else {
      const rawDrainHeal = totalDrainHeal;
      totalDrainHeal = remainingRoundBudget;
      logLines.push(
        `⚠️ Limite cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round): assorbimento PS di ${attacker.nickname} ridotto da ${rawDrainHeal} a ${totalDrainHeal} PS in questo Round (Override Master disponibile).`,
      );
    }
  }

  const moxieStacks = attackerHasMoxie ? koTargetRefIds.length : 0;
  const moxieStrengthGain = moxieStacks;

  if (moxieStacks > 0) {
    logLines.push(
      `Arroganza (${attacker.nickname}): ${moxieStacks} K.O. nel batch → +${moxieStrengthGain} Forza!`,
    );
  }

  if (cappedClashDamageToAttacker > 0) {
    logLines.push(
      `Contrasto: danno massimo applicato a ${attacker.nickname} (${cappedClashDamageToAttacker} PS).`,
    );
  }

  return {
    koTargetRefIds,
    moxieStacks,
    moxieStrengthGain,
    totalDamageDealt,
    totalDrainHeal,
    totalRecoilDamage,
    cappedClashDamageToAttacker,
    absorbedBoostTargets,
    negatedTargetRefIds,
    logLines,
  };
}

export interface DetectMultiEntryAbilitiesInput {
  enteringCombatants: MultiEntryCombatantInput[];
  sides: ResolvedBattleSides;
  combatantsById: Record<string, PokemonInstance | undefined>;
  speciesById?: Record<string, PokemonSpecies | undefined>;
  activeBattlefield?: Pick<BattlefieldState, 'terrain'> & { weather?: WeatherId };
  itemsById?: Record<string, unknown>;
}

/**
 * Runs detectEntryAbilityPrompt for each entering combatant.
 * For Intimidate (Prepotenza), populates targetRefIds with all non-immune living
 * opponents on the opposite side (and targetRefId with the first for backwards compatibility).
 */
export function detectMultiEntryAbilities(
  input: DetectMultiEntryAbilitiesInput,
): PendingEntryAbilityPrompt[] {
  const {
    enteringCombatants,
    sides,
    combatantsById,
    speciesById,
    activeBattlefield,
  } = input;
  const prompts: PendingEntryAbilityPrompt[] = [];

  for (const entry of enteringCombatants) {
    const livingFoes = getFoesOf(entry.refId, sides).filter((id) =>
      isCombatantAlive(id, combatantsById),
    );
    // P2-C03: Usa getEffectiveAbilityId (rispetta volatileAbilityId) e passa tutti i dati reali dell'avversario
    const opponentAbilities = livingFoes
      .map((id) => getEffectiveAbilityId(combatantsById[id]))
      .filter((ab): ab is string => Boolean(ab));

    const primaryFoeId = livingFoes[0];
    const primaryFoe = primaryFoeId ? combatantsById[primaryFoeId] : undefined;
    const primaryFoeSpecies =
      primaryFoe && speciesById ? speciesById[primaryFoe.speciesId] : undefined;
    const foeDerived =
      primaryFoe && primaryFoeSpecies
        ? calculateDerivedStats(
            primaryFoe,
            primaryFoeSpecies,
            'videogame',
            undefined,
            {
              weather: activeBattlefield?.weather,
              terrain: activeBattlefield?.terrain,
            },
          )
        : undefined;

    const actorHeldItemId =
      isHeldItemActive(entry.pokemon) && !entry.pokemon.itemConsumedInBattle
        ? entry.pokemon.heldItem
        : undefined;

    const prompt = detectEntryAbilityPrompt({
      combatantRefId: entry.refId,
      pokemonId: entry.pokemon.instanceId,
      pokemonName: entry.pokemon.nickname,
      side: entry.side,
      abilityId: entry.pokemon.abilityId,
      volatileAbilityId: entry.pokemon.volatileAbilityId,
      heldItemId: actorHeldItemId,
      currentWeather: activeBattlefield?.weather,
      currentTerrain: activeBattlefield?.terrain,
      opponentAbilityIds: opponentAbilities,
      opponentEffectiveDefense:
        foeDerived?.effectiveDefense ?? primaryFoe?.attributes.vitality,
      opponentEffectiveSpDefense:
        foeDerived?.effectiveSpDefense ?? primaryFoe?.attributes.insight,
      opponentHeldItem: primaryFoe?.heldItem,
      opponentItemKnockedOff: Boolean(
        primaryFoe?.itemKnockedOff || primaryFoe?.itemConsumedInBattle,
      ),
      opponentCurrentWill: primaryFoe?.currentWill,
      opponentRefId: primaryFoeId,
      opponentHasSubstitute: (primaryFoe?.substituteHp ?? 0) > 0,
      opponentIsTransformed: Boolean(primaryFoe?.transformedState),
      promptId: entry.promptId,
    });

    if (!prompt) continue;

    if (prompt.effectKind === 'intimidate') {
      const affectedFoes = livingFoes.filter((foeId) => {
        const foe = combatantsById[foeId];
        return foe ? !isImmuneToIntimidate(foe) : false;
      });
      const immuneCount = livingFoes.length - affectedFoes.length;

      prompts.push({
        ...prompt,
        targetRefId: affectedFoes[0],
        targetRefIds: affectedFoes,
        summaryIt:
          affectedFoes.length === 0
            ? `${entry.pokemon.nickname} (${prompt.abilityNameIt}): tutti gli avversari attivi sono immuni a Prepotenza.`
            : immuneCount > 0
              ? `${entry.pokemon.nickname} (${prompt.abilityNameIt}): applica −1 Forza a ${affectedFoes.length} avversario/i (${immuneCount} immune/i).`
              : `${entry.pokemon.nickname} (${prompt.abilityNameIt}): applica −1 Forza a ${affectedFoes.length} avversario/i.`,
      });
    } else {
      prompts.push(prompt);
    }
  }

  return prompts;
}

export interface BuildMultiKoReplacementQueueInput {
  sides: ResolvedBattleSides;
  combatantsById: Record<string, PokemonInstance | undefined>;
  availableBenchBySide: Record<BattleSide, string[]>;
}

/**
 * Finds all deployed combatants (ally & foe) at 0 HP and lists living bench
 * candidates not currently on the field for one-click multi-replacement.
 */
export function buildMultiKoReplacementQueue(
  input: BuildMultiKoReplacementQueueInput,
): MultiKoReplacementSlot[] {
  const { sides, combatantsById, availableBenchBySide } = input;
  const activeSet = new Set(sides.allActiveIds);
  const queue: MultiKoReplacementSlot[] = [];

  const checkSide = (side: BattleSide, slotIds: string[]) => {
    const benchCandidates = dedupeIds(availableBenchBySide[side]).filter(
      (id) => !activeSet.has(id) && isCombatantAlive(id, combatantsById),
    );
    for (const refId of slotIds) {
      const mon = combatantsById[refId];
      if (!mon || mon.currentHp > 0) continue;
      queue.push({
        side,
        koRefId: refId,
        koName: mon.nickname,
        candidateRefIds: [...benchCandidates],
      });
    }
  };

  checkSide('ally', sides.allySideIds);
  checkSide('foe', sides.foeSideIds);

  return queue;
}
