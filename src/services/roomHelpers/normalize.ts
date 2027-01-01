import { RANK_CONFIGS, findRankConfig } from '../../engine/rankConfigs';
import {
  isTrainerAgeGroup,
  isTrainerSkillKey,
  normalizePokedexTracker,
  normalizePokemonEggs,
  sanitizeOpenPotionUnits,
} from '../../engine/trainerNormalize';
import { createDefaultTurnTracker } from '../../engine/turnTrackerDefaults';
import {
  MAX_AVATAR_DATA_URL_BYTES,
  sanitizeImageUrl,
} from '../../utils/imageUrlSanitize';
import type {
  ActiveStatus,
  ArenaBattleStatus,
  ArenaState,
  BattleFormat,
  BattlefieldState,
  CampaignJournalState,
  CombatantTurnEntry,
  ContestAppealEntry,
  ContestCategory,
  ContestParticipant,
  ContestPhase,
  ContestState,
  ExpiredVitaminSummary,
  ExtendedCheckContribution,
  ExtendedCheckState,
  ManualNewDayReport,
  ManualNewDayTrainerOutcome,
  MasterActionRequest,
  MasterBattleOptions,
  MoveTarget,
  NpcTrainer,
  OutOfRangeZone,
  PendingEntryAbilityPrompt,
  PendingReactionChoice,
  PendingReactionPrompt,
  PokemonInstance,
  RankId,
  ScreenId,
  SocialAttributeKey,
  TargetRedirectionEffect,
  TargetRedirectionKind,
  TerrainId,
  TrainerBadge,
  TrainerExtraSkill,
  TrainerMilestone,
  TrainerSkillKey,
  TurnTrackerState,
  WeatherId,
} from '../../types';
import {
  MAX_COMBAT_ACTIONS,
  MAX_COMBAT_DAMAGE,
  MAX_COMBAT_ROUND,
  MAX_CONTEST_APPEAL_DICE_POOL,
  MAX_CONTEST_CROWD_BONUS,
  MAX_CONTEST_CROWD_HYPE,
  MAX_CONTEST_JAM_APPLIED,
  MAX_CONTEST_PERFORM_SKILL,
  MAX_CONTEST_ROUNDS,
  MAX_CONTEST_SCORE,
  MAX_CONTEST_SOCIAL_STAT,
  MAX_ICE_FACE_HP,
  MAX_INITIATIVE_VALUE,
  MAX_LIVE_BATTLE_EXTRA_DICE,
  MAX_POKEMON_ATTRIBUTE,
  MAX_POKEMON_DAYCARE_STAY_DAYS,
  MAX_POKEMON_DYNAMAX_EXTRA_HP,
  MAX_POKEMON_HP,
  MAX_POKEMON_RARE_CANDY_USED,
  MAX_POKEMON_SKILL,
  MAX_POKEMON_SOCIAL_ATTRIBUTE,
  MAX_POKEMON_SPECIES_BASE_HP,
  MAX_POKEMON_TRAINING_POINTS,
  MAX_POKEMON_VITAMIN_BONUS,
  MAX_POKEMON_WILL,
  MAX_TAILWIND_ROUNDS,
  MIN_CONTEST_CROWD_BONUS,
  MIN_CONTEST_CROWD_HYPE,
  MIN_CONTEST_PERFORM_SKILL,
  MIN_CONTEST_ROUNDS,
  MIN_CONTEST_SCORE,
  MIN_CONTEST_SOCIAL_STAT,
  MIN_INITIATIVE_VALUE,
  MIN_LIVE_BATTLE_EXTRA_DICE,
  clampFiniteInt,
  clampNonNegativeInt,
  isFiniteNumber,
  sanitizeDetailedStatModifiers,
  sanitizeModifierChannelsByRefId,
  sanitizeModifiersByRefId,
  sanitizeRollResultObject,
  sanitizeSceneIgnoredPainMap,
  sanitizeStatModifiers,
} from './numericGuards';
import {
  DEFAULT_MASTER_BATTLE_OPTIONS,
  FORBIDDEN_RECORD_KEYS as DANGEROUS_INVENTORY_KEYS,
  MASTER_REQUEST_KIND_LABEL,
  NPC_ROSTER_BOUNDS,
  PLAYER_BOUNDS,
  VALID_BATTLE_FORMATS,
  VALID_EXTENDED_REACTION_CHOICES,
  VALID_OUT_OF_RANGE_ZONES,
  VALID_REACTION_CHOICES,
  VALID_REDIRECTION_KINDS,
  VALID_SCREEN_IDS,
  VALID_TERRAIN_IDS,
  VALID_WEATHER_IDS,
  clampNonNegativeBoundedInt,
  createEmptyLiveBattle,
  generatePatchId,
  isPlainObject,
  isSafeRecordKey,
  parseCombatantRef,
  sanitizeBoundedInventory,
  sanitizePlayerLastPatchId,
  sanitizePlayerTimestamp,
  sanitizePlayerTrainerName,
  sanitizePlayerTrainerRank,
  sanitizePositiveInt,
  stripUndefined,
  type PendingReactionExtendedChoice,
  type RoomDocument,
  type RoomLiveBattleState,
  type RoomManualNewDayReport,
  type RoomPlayerEntry,
  type RoomPlayerTrainerSheet,
  type RoomRole,
} from './shared';

export function applyPokemonPatchInRoomDoc(
  roomDoc: RoomDocument,
  refId: string,
  updater: (p: PokemonInstance) => PokemonInstance,
  nextPatchId: string,
  now: number = Date.now(),
):
  | {
      target: 'player';
      playerId: string;
      updatedEntry: RoomPlayerEntry;
      updatedPokemon: PokemonInstance;
      firestoreFields?: Record<string, unknown>;
    }
  | {
      target: 'wild';
      updatedWildRoster: PokemonInstance[];
      updatedNpcRoster?: NpcTrainer[];
      updatedPokemon: PokemonInstance;
      firestoreFields?: Record<string, unknown>;
    }
  | null {
  const syncNpcRosterForPokemon = (
    patched: PokemonInstance,
  ): { updatedNpcRoster?: NpcTrainer[]; npcDirty: boolean } => {
    if (!Array.isArray(roomDoc.npcRoster)) {
      return { npcDirty: false };
    }
    let npcDirty = false;
    const updatedNpcRoster = roomDoc.npcRoster.map((npc) => {
      const npcTeam = Array.isArray(npc.team) ? npc.team : [];
      let changed = false;
      const nextNpcTeam = npcTeam.map((member) => {
        if (member.instanceId !== patched.instanceId) return member;
        changed = true;
        return patched;
      });
      if (changed) {
        npcDirty = true;
        return { ...npc, team: nextNpcTeam };
      }
      return npc;
    });
    return npcDirty ? { updatedNpcRoster, npcDirty: true } : { npcDirty: false };
  };

  const buildWildPatchResult = (
    nextWild: PokemonInstance[],
    patched: PokemonInstance,
  ) => {
    const npcSync = syncNpcRosterForPokemon(patched);
    return {
      target: 'wild' as const,
      updatedWildRoster: nextWild,
      ...(npcSync.npcDirty && npcSync.updatedNpcRoster
        ? { updatedNpcRoster: npcSync.updatedNpcRoster }
        : {}),
      updatedPokemon: patched,
      firestoreFields: stripUndefined({
        wildRoster: nextWild,
        ...(npcSync.npcDirty && npcSync.updatedNpcRoster
          ? { npcRoster: npcSync.updatedNpcRoster }
          : {}),
        updatedAt: now,
      }),
    };
  };

  const buildPlayerPatchResult = (
    entry: RoomPlayerEntry,
    nextTeam: PokemonInstance[],
    patched: PokemonInstance,
  ) => {
    const updatedEntry: RoomPlayerEntry = {
      ...entry,
      team: nextTeam,
      ...(entry.pcBox !== undefined
        ? { pcBox: Array.isArray(entry.pcBox) ? entry.pcBox : [] }
        : {}),
      updatedAt: now,
      lastPatchId: nextPatchId,
    };
    return {
      target: 'player' as const,
      playerId: entry.playerId,
      updatedPokemon: patched,
      updatedEntry,
      firestoreFields: stripUndefined({
        [`players.${entry.playerId}.team`]: nextTeam,
        [`players.${entry.playerId}.updatedAt`]: now,
        [`players.${entry.playerId}.lastPatchId`]: nextPatchId,
        updatedAt: now,
      }),
    };
  };

  const pin = (prev: PokemonInstance): PokemonInstance => ({
    ...updater(prev),
    instanceId: prev.instanceId,
  });

  const patchList = (
    list: PokemonInstance[],
    targetId: string,
  ): { next: PokemonInstance[]; updated: PokemonInstance } | null => {
    let updated: PokemonInstance | null = null;
    const next = list.map((p) => {
      if (p.instanceId !== targetId) return p;
      updated = pin(p);
      return updated;
    });
    return updated ? { next, updated } : null;
  };

  const safeWildRoster = Array.isArray(roomDoc.wildRoster)
    ? roomDoc.wildRoster
    : [];
  const safeNpcRoster = Array.isArray(roomDoc.npcRoster)
    ? roomDoc.npcRoster
    : [];

  const patchNpcFallback = (targetId: string) => {
    for (const npc of safeNpcRoster) {
      const npcMatch = (Array.isArray(npc.team) ? npc.team : []).find(
        (m) => m.instanceId === targetId,
      );
      if (npcMatch) {
        const patched = pin(npcMatch);
        return buildWildPatchResult([...safeWildRoster, patched], patched);
      }
    }
    return null;
  };

  const parsed = parseCombatantRef(refId);
  if (parsed && parsed.ownerId !== 'wild') {
    const entry = roomDoc.players?.[parsed.ownerId];
    if (!entry) return null;
    const team = Array.isArray(entry.team) ? entry.team : [];
    const hit = patchList(team, parsed.instanceId);
    return hit ? buildPlayerPatchResult(entry, hit.next, hit.updated) : null;
  }

  if (parsed && parsed.ownerId === 'wild') {
    const hit = patchList(safeWildRoster, parsed.instanceId);
    return hit
      ? buildWildPatchResult(hit.next, hit.updated)
      : patchNpcFallback(parsed.instanceId);
  }

  // Fallback bare instanceId lookup if needed
  for (const entry of Object.values(roomDoc.players ?? {})) {
    const team = Array.isArray(entry.team) ? entry.team : [];
    const hit = patchList(team, refId);
    if (hit) {
      return buildPlayerPatchResult(entry, hit.next, hit.updated);
    }
  }

  const wildHit = patchList(safeWildRoster, refId);
  if (wildHit) {
    return buildWildPatchResult(wildHit.next, wildHit.updated);
  }

  // Fallback NPC roster lookup for legacy rooms where a deployed NPC Pokémon is missing from wildRoster
  return patchNpcFallback(parsed?.instanceId ?? refId);
}

export function normalizeMasterBattleOptions(
  raw?: Partial<MasterBattleOptions> | null,
): Required<MasterBattleOptions> {
  return {
    allowFreeTransformations: Boolean(raw?.allowFreeTransformations),
    dynamaxSpotActive: Boolean(raw?.dynamaxSpotActive),
    hideMoveEffectiveness: Boolean(raw?.hideMoveEffectiveness),
    freePokeballs: Boolean(raw?.freePokeballs),
    lockManualPokedexAdd: Boolean(raw?.lockManualPokedexAdd),
  };
}

const OPTIONAL_NON_NEGATIVE_POKEMON_INT_CAPS = {
  lethalDamage: MAX_COMBAT_DAMAGE,
  substituteHp: MAX_COMBAT_DAMAGE,
  iceFaceHp: MAX_ICE_FACE_HP,
  iceFaceHailRounds: MAX_COMBAT_ROUND,
  trappedRounds: MAX_COMBAT_ROUND,
  tauntedRounds: MAX_COMBAT_ROUND,
  encoreRounds: MAX_COMBAT_ROUND,
  perishSongRounds: MAX_COMBAT_ROUND,
  leftoversHealedTotal: MAX_COMBAT_DAMAGE,
  battleHpHealedThisRound: MAX_COMBAT_DAMAGE,
  dynamaxExtraHp: MAX_POKEMON_DYNAMAX_EXTRA_HP,
  rareCandyUsedCount: MAX_POKEMON_RARE_CANDY_USED,
  vitaminHpBonus: MAX_POKEMON_VITAMIN_BONUS,
  vitaminDefenseBonus: MAX_POKEMON_VITAMIN_BONUS,
  vitaminSpDefenseBonus: MAX_POKEMON_VITAMIN_BONUS,
  vitaminWillBonus: MAX_POKEMON_VITAMIN_BONUS,
  daycareStayDays: MAX_POKEMON_DAYCARE_STAY_DAYS,
} as const;

const OPTIONAL_NON_NEGATIVE_POKEMON_INT_KEYS = Object.keys(
  OPTIONAL_NON_NEGATIVE_POKEMON_INT_CAPS,
) as ReadonlyArray<keyof typeof OPTIONAL_NON_NEGATIVE_POKEMON_INT_CAPS>;

function sanitizeFiniteStatRecord<T extends Record<string, number>>(
  raw: unknown,
  fallback: number,
  max: number,
): T | undefined {
  if (!isPlainObject(raw)) return undefined;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!isSafeRecordKey(k)) continue;
    out[k] = clampNonNegativeBoundedInt(v, max, fallback);
  }
  return out as T;
}

function omitNullFields<T extends object>(obj: T, keepSuffix: string): T {
  const rec = obj as Record<string, unknown>;
  for (const k in rec) {
    if (rec[k] === null && !k.endsWith(keepSuffix)) delete rec[k];
  }
  return obj;
}

export function sanitizeStatuses(raw: unknown): ActiveStatus[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (s): s is ActiveStatus =>
        isPlainObject(s) && typeof s.id === 'string' && s.id.trim().length > 0,
    )
    .map((s) => ({
      id: s.id,
      roundsElapsed: clampNonNegativeBoundedInt(
        s.roundsElapsed,
        MAX_COMBAT_ROUND,
        0,
      ),
      treatmentSuccesses: clampNonNegativeBoundedInt(
        s.treatmentSuccesses,
        MAX_COMBAT_ROUND,
        0,
      ),
      ...(isFiniteNumber(s.iceBlockHp)
        ? {
            iceBlockHp: clampNonNegativeBoundedInt(
              s.iceBlockHp,
              MAX_COMBAT_DAMAGE,
              0,
            ),
          }
        : {}),
      ...(typeof s.disabledMoveId === 'string' && s.disabledMoveId.length > 0
        ? { disabledMoveId: s.disabledMoveId }
        : {}),
      ...(s.fromRest === true ? { fromRest: true } : {}),
    }));
}

function sanitizeLastDamageTakenThisRound(
  raw: unknown,
): PokemonInstance['lastDamageTakenThisRound'] {
  if (!isPlainObject(raw)) return undefined;
  const category = raw.category;
  if (category !== 'physical' && category !== 'special') return undefined;
  const out: NonNullable<PokemonInstance['lastDamageTakenThisRound']> = {
    amount: clampNonNegativeBoundedInt(raw.amount, MAX_COMBAT_DAMAGE, 0),
    category,
  };
  if (raw.damagePoolRolled != null) {
    out.damagePoolRolled = clampNonNegativeBoundedInt(
      raw.damagePoolRolled,
      MAX_COMBAT_DAMAGE,
      0,
    );
  }
  if (typeof raw.attackerId === 'string') {
    const trimmed = raw.attackerId.trim().slice(0, 128);
    if (trimmed.length > 0) {
      out.attackerId = trimmed;
    }
  }
  return out;
}

function sanitizeTransformedState(
  raw: unknown,
): PokemonInstance['transformedState'] {
  if (!isPlainObject(raw)) return undefined;
  const sanitized = { ...raw } as Record<string, unknown>;
  const sanitizedOriginalAttrs = sanitizeFiniteStatRecord<
    PokemonInstance['attributes']
  >(raw.originalAttributes, 1, MAX_POKEMON_ATTRIBUTE);
  sanitized.originalAttributes = sanitizedOriginalAttrs ?? {
    strength: 1,
    dexterity: 1,
    vitality: 1,
    special: 1,
    insight: 1,
  };
  if (raw.originalBaseHp !== undefined) {
    if (raw.originalBaseHp === null) {
      delete sanitized.originalBaseHp;
    } else {
      sanitized.originalBaseHp = clampNonNegativeBoundedInt(
        raw.originalBaseHp,
        MAX_SPECIES_BASE_HP,
        0,
      );
    }
  }
  return sanitized as unknown as PokemonInstance['transformedState'];
}

export function normalizePokemonInstance(raw: PokemonInstance): PokemonInstance {
  const safeRaw: PokemonInstance = isPlainObject(raw)
    ? raw
    : ({} as PokemonInstance);

  let chargingMove: PokemonInstance['chargingMove'] = null;
  if (isPlainObject(safeRaw.chargingMove)) {
    const cm = safeRaw.chargingMove as {
      moveId?: unknown;
      moveNameIt?: unknown;
      startedRound?: unknown;
    };
    if (
      typeof cm.moveId === 'string' &&
      cm.moveId.trim().length > 0 &&
      typeof cm.moveNameIt === 'string' &&
      typeof cm.startedRound === 'number' &&
      Number.isFinite(cm.startedRound)
    ) {
      chargingMove = {
        moveId: cm.moveId,
        moveNameIt: cm.moveNameIt,
        startedRound: Math.min(
          MAX_COMBAT_ROUND,
          Math.max(1, Math.floor(cm.startedRound)),
        ),
      };
    }
  }

  let outOfRange: PokemonInstance['outOfRange'] = null;
  if (isPlainObject(safeRaw.outOfRange)) {
    const oor = safeRaw.outOfRange as {
      moveId?: unknown;
      moveNameIt?: unknown;
      zone?: unknown;
      startedRound?: unknown;
    };
    if (
      typeof oor.moveId === 'string' &&
      oor.moveId.trim().length > 0 &&
      typeof oor.moveNameIt === 'string' &&
      typeof oor.zone === 'string' &&
      VALID_OUT_OF_RANGE_ZONES.has(oor.zone as OutOfRangeZone) &&
      typeof oor.startedRound === 'number' &&
      Number.isFinite(oor.startedRound)
    ) {
      outOfRange = {
        moveId: oor.moveId,
        moveNameIt: oor.moveNameIt,
        zone: oor.zone as OutOfRangeZone,
        startedRound: Math.min(
          MAX_COMBAT_ROUND,
          Math.max(1, Math.floor(oor.startedRound)),
        ),
      };
    }
  }

  const sanitizedOptionalCounters: Partial<PokemonInstance> = {};
  for (const key of OPTIONAL_NON_NEGATIVE_POKEMON_INT_KEYS) {
    if (safeRaw[key] != null) {
      sanitizedOptionalCounters[key] = clampNonNegativeBoundedInt(
        safeRaw[key],
        OPTIONAL_NON_NEGATIVE_POKEMON_INT_CAPS[key],
        0,
      );
    }
  }

  const normalized: PokemonInstance = {
    ...safeRaw,
    currentHp: clampNonNegativeBoundedInt(safeRaw.currentHp, MAX_POKEMON_HP, 0),
    currentWill: clampNonNegativeBoundedInt(
      safeRaw.currentWill,
      MAX_POKEMON_WILL,
      0,
    ),
    trainingPoints: clampNonNegativeBoundedInt(
      safeRaw.trainingPoints,
      MAX_POKEMON_TRAINING_POINTS,
      0,
    ),
    happiness: clampNonNegativeBoundedInt(safeRaw.happiness, PLAYER_BOUNDS.bond),
    loyalty: clampNonNegativeBoundedInt(safeRaw.loyalty, PLAYER_BOUNDS.bond),
    ...sanitizedOptionalCounters,
  };
  delete (normalized as unknown as Record<string, unknown>).maxHp;
  delete (normalized as unknown as Record<string, unknown>).maxWill;
  for (const [k, fb, max] of [
    ['attributes', 1, MAX_POKEMON_ATTRIBUTE],
    ['socialAttributes', 1, MAX_POKEMON_SOCIAL_ATTRIBUTE],
    ['skills', 0, MAX_POKEMON_SKILL],
  ] as const) {
    const rec = sanitizeFiniteStatRecord(safeRaw[k], fb, max);
    if (rec) (normalized as unknown as Record<string, unknown>)[k] = rec;
  }
  if (safeRaw.lastDamageTakenThisRound != null) {
    const sanitizedLastDamage = sanitizeLastDamageTakenThisRound(
      safeRaw.lastDamageTakenThisRound,
    );
    if (sanitizedLastDamage) {
      normalized.lastDamageTakenThisRound = sanitizedLastDamage;
    } else {
      delete normalized.lastDamageTakenThisRound;
    }
  }
  if (safeRaw.transformedState != null) {
    const sanitizedTransform = sanitizeTransformedState(
      safeRaw.transformedState,
    );
    if (sanitizedTransform) {
      normalized.transformedState = sanitizedTransform;
    } else {
      delete normalized.transformedState;
    }
  }
  omitNullFields(normalized, 'LockedMoveId');
  normalized.statuses = sanitizeStatuses(safeRaw.statuses);
  normalized.chargingMove = chargingMove;
  normalized.outOfRange = outOfRange;
  return normalized;
}

export type PokemonWithOptionalCachedMaxVitals = PokemonInstance & {
  maxHp?: number;
  maxWill?: number;
};

const MAX_SPECIES_BASE_HP = MAX_POKEMON_SPECIES_BASE_HP;

export function resolvePokemonMaxHpBound(
  prev: PokemonWithOptionalCachedMaxVitals,
  next: PokemonWithOptionalCachedMaxVitals,
  options?: { includePrevHpFallback?: boolean },
): number {
  const rankCfg = findRankConfig(next.rank) ?? findRankConfig(prev.rank);
  const flatBonus = rankCfg?.flatStatBonus ?? 0;
  const rawVitality =
    next.transformedState?.originalAttributes?.vitality ??
    next.attributes?.vitality ??
    prev.attributes?.vitality ??
    0;
  const vitality = clampNonNegativeBoundedInt(
    rawVitality,
    MAX_POKEMON_ATTRIBUTE,
    0,
  );
  const alphaHpBonus = next.isAlpha ? 2 : 0;
  const vitaminHpBonus = clampNonNegativeBoundedInt(
    next.vitaminHpBonus,
    MAX_POKEMON_VITAMIN_BONUS,
    0,
  );
  const dynamaxExtraHp = clampNonNegativeBoundedInt(
    next.dynamaxExtraHp,
    MAX_POKEMON_DYNAMAX_EXTRA_HP,
    0,
  );
  const derivedUpperBound = Math.min(
    MAX_POKEMON_HP,
    Math.max(
      0,
      MAX_SPECIES_BASE_HP +
        vitality +
        alphaHpBonus +
        vitaminHpBonus +
        flatBonus +
        dynamaxExtraHp,
    ),
  );
  if (options?.includePrevHpFallback === false) {
    return derivedUpperBound;
  }
  const prevHpFallback = clampNonNegativeBoundedInt(
    prev.currentHp,
    MAX_POKEMON_HP,
    0,
  );
  return Math.max(derivedUpperBound, prevHpFallback);
}

export const INNER_FOCUS_CANONICAL_ABILITY_IDS: ReadonlySet<string> = new Set([
  'forza-interiore',
]);

/**
 * Legacy and English aliases for Inner Focus (Forza Interiore) preserved for
 * backward compatibility with older saved rooms and unit tests. Canonical
 * dataset IDs live in `INNER_FOCUS_CANONICAL_ABILITY_IDS`.
 * Kept local to `normalize.ts` so the eager bundle does not pull in
 * `src/engine/abilities.ts` (`ABILITY_ID_ALIASES`); parity with
 * `normalizeAbilityId` is enforced by `src/engine/datasetIntegrity.test.ts`.
 */
export const INNER_FOCUS_LEGACY_ALIASES: ReadonlySet<string> = new Set([
  'forzainteriore',
  'inner-focus',
  'fuocodentro',
]);

export const INNER_FOCUS_ABILITY_IDS: ReadonlySet<string> = new Set([
  ...INNER_FOCUS_CANONICAL_ABILITY_IDS,
  ...INNER_FOCUS_LEGACY_ALIASES,
]);

export function resolvePokemonMaxWillBound(
  prev: PokemonWithOptionalCachedMaxVitals,
  next: PokemonWithOptionalCachedMaxVitals,
): number {
  const rankCfg = findRankConfig(next.rank) ?? findRankConfig(prev.rank);
  const flatBonus = rankCfg?.flatStatBonus ?? 0;
  const insight = clampNonNegativeBoundedInt(
    next.attributes?.insight ?? prev.attributes?.insight ?? 0,
    MAX_POKEMON_ATTRIBUTE,
    0,
  );
  const vitaminWillBonus = clampNonNegativeBoundedInt(
    next.vitaminWillBonus,
    MAX_POKEMON_VITAMIN_BONUS,
    0,
  );
  const abilityId = (next.volatileAbilityId || next.abilityId || '')
    .trim()
    .toLowerCase();
  const innerFocusWillBonus = INNER_FOCUS_ABILITY_IDS.has(abilityId) ? 1 : 0;
  return Math.min(
    MAX_POKEMON_WILL,
    Math.max(
      0,
      insight + 3 + flatBonus + vitaminWillBonus + innerFocusWillBonus,
    ),
  );
}

export function clampPokemonCombatVitals(
  prev: PokemonInstance,
  next: PokemonInstance,
  options?: { includePrevHpFallback?: boolean },
): PokemonInstance {
  const maxHp = resolvePokemonMaxHpBound(
    prev as PokemonWithOptionalCachedMaxVitals,
    next as PokemonWithOptionalCachedMaxVitals,
    options,
  );
  const maxWill = resolvePokemonMaxWillBound(
    prev as PokemonWithOptionalCachedMaxVitals,
    next as PokemonWithOptionalCachedMaxVitals,
  );

  const rawHp = isFiniteNumber(next.currentHp)
    ? Math.trunc(next.currentHp)
    : isFiniteNumber(prev.currentHp)
      ? Math.trunc(prev.currentHp)
      : 0;
  const clampedHp = Math.min(maxHp, Math.max(0, rawHp));

  const rawWill = isFiniteNumber(next.currentWill)
    ? Math.trunc(next.currentWill)
    : isFiniteNumber(prev.currentWill)
      ? Math.trunc(prev.currentWill)
      : 0;
  const clampedWill = Math.min(maxWill, Math.max(0, rawWill));

  return normalizePokemonInstance({
    ...next,
    instanceId: prev.instanceId,
    currentHp: clampedHp,
    currentWill: clampedWill,
  });
}

export function normalizePendingEntryAbility(
  raw: unknown,
): PendingEntryAbilityPrompt | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Partial<PendingEntryAbilityPrompt>;
  if (
    typeof p.id !== 'string' ||
    !p.id.trim() ||
    typeof p.combatantRefId !== 'string' ||
    !p.combatantRefId.trim() ||
    typeof p.pokemonId !== 'string' ||
    !p.pokemonId.trim() ||
    typeof p.abilityId !== 'string' ||
    !p.abilityId.trim()
  ) {
    return null;
  }
  const validEffectKinds = new Set<PendingEntryAbilityPrompt['effectKind']>([
    'weather',
    'terrain',
    'intimidate',
    'download',
    'intrepid-sword',
    'dauntless-shield',
    'pressure',
    'frisk',
    'trace',
    'imposter',
    'orichalcum-pulse',
    'hadron-engine',
  ]);
  const effectKind =
    typeof p.effectKind === 'string' &&
    validEffectKinds.has(p.effectKind as PendingEntryAbilityPrompt['effectKind'])
      ? (p.effectKind as PendingEntryAbilityPrompt['effectKind'])
      : null;
  if (!effectKind) return null;
  const side =
    p.side === 'attacker' ||
    p.side === 'defender' ||
    p.side === 'player' ||
    p.side === 'foe'
      ? p.side
      : 'defender';
  const weather =
    typeof p.weather === 'string' && VALID_WEATHER_IDS.has(p.weather as WeatherId)
      ? (p.weather as WeatherId)
      : undefined;
  const terrain =
    typeof p.terrain === 'string' && VALID_TERRAIN_IDS.has(p.terrain as TerrainId)
      ? (p.terrain as TerrainId)
      : undefined;
  const weatherRounds =
    typeof p.weatherRounds === 'number' && Number.isFinite(p.weatherRounds)
      ? Math.max(1, Math.floor(p.weatherRounds))
      : undefined;
  const terrainRounds =
    typeof p.terrainRounds === 'number' && Number.isFinite(p.terrainRounds)
      ? Math.max(1, Math.floor(p.terrainRounds))
      : undefined;
  const sanitizedStatBoost = sanitizeStatModifiers(p.statBoost);
  const statBoost =
    Object.keys(sanitizedStatBoost).length > 0 ? sanitizedStatBoost : undefined;
  const copiedAbilityId =
    typeof p.copiedAbilityId === 'string' && p.copiedAbilityId.trim()
      ? p.copiedAbilityId
      : undefined;
  const revealedItemId =
    typeof p.revealedItemId === 'string' && p.revealedItemId.trim()
      ? p.revealedItemId
      : undefined;
  const targetRefId =
    typeof p.targetRefId === 'string' && p.targetRefId.trim()
      ? p.targetRefId.trim()
      : undefined;
  const targetRefIds = Array.isArray(p.targetRefIds)
    ? Array.from(
        new Set(
          p.targetRefIds
            .filter((id): id is string => typeof id === 'string')
            .map((id) => id.trim())
            .filter((id) => id.length > 0),
        ),
      )
    : [];

  return {
    id: p.id,
    combatantRefId: p.combatantRefId,
    pokemonId: p.pokemonId,
    pokemonName: typeof p.pokemonName === 'string' ? p.pokemonName : p.pokemonId,
    side,
    abilityId: p.abilityId,
    abilityNameIt:
      typeof p.abilityNameIt === 'string' ? p.abilityNameIt : p.abilityId,
    effectKind,
    summaryIt: typeof p.summaryIt === 'string' ? p.summaryIt : '',
    ...(weather !== undefined ? { weather } : {}),
    ...(weatherRounds !== undefined ? { weatherRounds } : {}),
    ...(terrain !== undefined ? { terrain } : {}),
    ...(terrainRounds !== undefined ? { terrainRounds } : {}),
    ...(statBoost !== undefined ? { statBoost } : {}),
    ...(copiedAbilityId !== undefined ? { copiedAbilityId } : {}),
    ...(revealedItemId !== undefined ? { revealedItemId } : {}),
    ...(typeof p.infoOnly === 'boolean' ? { infoOnly: p.infoOnly } : {}),
    ...(targetRefId !== undefined ? { targetRefId } : {}),
    ...(targetRefIds.length > 0 ? { targetRefIds } : {}),
  };
}

export function normalizePendingEntryAbilities(
  raw: unknown,
): PendingEntryAbilityPrompt[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: PendingEntryAbilityPrompt[] = [];
  for (const item of raw) {
    const norm = normalizePendingEntryAbility(item);
    if (!norm) continue;
    const dedupeKey = `${norm.combatantRefId}::${norm.abilityId}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push(norm);
  }
  return out;
}

export function normalizeTurnEntry(raw: unknown): CombatantTurnEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const e = raw as Partial<CombatantTurnEntry>;
  if (typeof e.refId !== 'string' || !e.refId.trim()) return null;
  const ownerId =
    typeof e.ownerId === 'string' && e.ownerId.trim().length > 0
      ? e.ownerId
      : undefined;
  const trainerId =
    typeof e.trainerId === 'string' && e.trainerId.trim().length > 0
      ? e.trainerId
      : undefined;
  const entityKind: 'pokemon' | 'trainer' =
    e.entityKind === 'trainer' ? 'trainer' : 'pokemon';
  const awaitingNextRoundInitiative =
    typeof e.awaitingNextRoundInitiative === 'boolean'
      ? e.awaitingNextRoundInitiative
      : undefined;
  const initiativeTieBreaker = isFiniteNumber(e.initiativeTieBreaker)
    ? clampFiniteInt(
        e.initiativeTieBreaker,
        MIN_INITIATIVE_VALUE,
        MAX_INITIATIVE_VALUE,
        0,
      )
    : undefined;
  return {
    refId: e.refId,
    ...(ownerId !== undefined ? { ownerId } : {}),
    displayName:
      typeof e.displayName === 'string' && e.displayName.length > 0
        ? e.displayName
        : e.refId,
    side: e.side === 'foes' ? 'foes' : 'players',
    baseInitiative: clampFiniteInt(
      e.baseInitiative,
      MIN_INITIATIVE_VALUE,
      MAX_INITIATIVE_VALUE,
      0,
    ),
    initiativeDie: clampFiniteInt(e.initiativeDie, 0, MAX_INITIATIVE_VALUE, 1),
    initiativeTotal: clampFiniteInt(
      e.initiativeTotal,
      MIN_INITIATIVE_VALUE,
      MAX_INITIATIVE_VALUE,
      1,
    ),
    actionsUsed: clampNonNegativeInt(e.actionsUsed, MAX_COMBAT_ACTIONS, 0),
    switchesUsedThisRound: clampNonNegativeInt(
      e.switchesUsedThisRound,
      MAX_COMBAT_ACTIONS,
      0,
    ),
    turnCompleted: Boolean(e.turnCompleted),
    delayed: Boolean(e.delayed),
    ...(awaitingNextRoundInitiative !== undefined
      ? { awaitingNextRoundInitiative }
      : {}),
    ...(initiativeTieBreaker !== undefined ? { initiativeTieBreaker } : {}),
    entityKind,
    ...(trainerId !== undefined ? { trainerId } : {}),
  };
}

export function normalizeTurnTracker(
  raw: unknown,
  fallbackRound = 1,
): TurnTrackerState {
  const safeFallbackRound = sanitizePositiveInt(
    fallbackRound,
    1,
    MAX_COMBAT_ROUND,
  );
  const base = createDefaultTurnTracker(safeFallbackRound);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<TurnTrackerState>;
  const entries = Array.isArray(r.entries)
    ? r.entries
        .map(normalizeTurnEntry)
        .filter((e): e is CombatantTurnEntry => e !== null)
    : [];
  const round =
    isFiniteNumber(r.round) && r.round >= 1
      ? Math.min(MAX_COMBAT_ROUND, Math.floor(r.round))
      : base.round;
  const activeTurnRefId =
    typeof r.activeTurnRefId === 'string' && r.activeTurnRefId.trim().length > 0
      ? r.activeTurnRefId
      : null;

  return {
    active: Boolean(r.active),
    freeplayPaused: Boolean(r.freeplayPaused),
    round,
    activeTurnRefId,
    entries,
  };
}

export function normalizeStringIdArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .filter((id): id is string => typeof id === 'string')
        .map((id) => id.trim())
        .filter((id) => id.length > 0),
    ),
  );
}

function normalizeActiveRedirections(raw: unknown): TargetRedirectionEffect[] {
  if (!Array.isArray(raw)) return [];
  const result: TargetRedirectionEffect[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<TargetRedirectionEffect>;
    if (
      typeof e.refId !== 'string' ||
      !e.refId.trim() ||
      (e.side !== 'ally' && e.side !== 'foe') ||
      typeof e.kind !== 'string' ||
      !VALID_REDIRECTION_KINDS.has(e.kind as TargetRedirectionKind) ||
      typeof e.sourceLabel !== 'string' ||
      !e.sourceLabel.trim() ||
      !isFiniteNumber(e.round)
    ) {
      continue;
    }
    const protectedRefId =
      typeof e.protectedRefId === 'string' && e.protectedRefId.trim().length > 0
        ? e.protectedRefId.trim()
        : undefined;
    result.push({
      refId: e.refId.trim(),
      side: e.side,
      kind: e.kind as TargetRedirectionKind,
      sourceLabel: e.sourceLabel.trim(),
      round: Math.max(1, Math.floor(e.round)),
      ...(protectedRefId !== undefined ? { protectedRefId } : {}),
    });
  }
  return result;
}

export function normalizeBattlefieldState(
  raw?: Partial<BattlefieldState> | null,
): BattlefieldState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const allySideIds = normalizeStringIdArray(raw.allySideIds);
  const foeSideIds = normalizeStringIdArray(raw.foeSideIds);
  const selectedTargetIds = normalizeStringIdArray(raw.selectedTargetIds);
  const activeRedirections = normalizeActiveRedirections(raw.activeRedirections);
  const maxSide = Math.max(allySideIds.length, foeSideIds.length);
  const battleFormat: BattleFormat =
    typeof raw.battleFormat === 'string' &&
    VALID_BATTLE_FORMATS.has(raw.battleFormat as BattleFormat)
      ? (raw.battleFormat as BattleFormat)
      : maxSide >= 3
        ? 'horde'
        : maxSide === 2
          ? '2v2'
          : '1v1';

  const normalized: BattlefieldState = {
    ...raw,
    terrain:
      typeof raw.terrain === 'string' && VALID_TERRAIN_IDS.has(raw.terrain as TerrainId)
        ? (raw.terrain as TerrainId)
        : 'none',
    attackerHazards: Array.isArray(raw.attackerHazards) ? raw.attackerHazards : [],
    defenderHazards: Array.isArray(raw.defenderHazards) ? raw.defenderHazards : [],
    attackerScreens: Array.isArray(raw.attackerScreens) ? raw.attackerScreens : [],
    defenderScreens: Array.isArray(raw.defenderScreens) ? raw.defenderScreens : [],
    battleFormat,
    allySideIds,
    foeSideIds,
    selectedTargetIds,
    activeRedirections,
    ballFetchTriggeredByRefIds: normalizeStringIdArray(raw.ballFetchTriggeredByRefIds),
  };
  if (typeof raw.trickRoomActive === 'boolean') {
    normalized.trickRoomActive = raw.trickRoomActive;
  } else {
    delete normalized.trickRoomActive;
  }
  for (const rKey of ['weatherRoundsLeft', 'terrainRoundsLeft'] as const) {
    const rawR = raw[rKey];
    if (isFiniteNumber(rawR) && rawR >= 0) {
      normalized[rKey] = Math.floor(rawR);
    } else {
      delete normalized[rKey];
    }
  }
  if (
    normalized.terrain === 'grassy' &&
    (raw.grassyTerrainOwnerSide === 'attacker' ||
      raw.grassyTerrainOwnerSide === 'defender')
  ) {
    normalized.grassyTerrainOwnerSide = raw.grassyTerrainOwnerSide;
  } else {
    delete normalized.grassyTerrainOwnerSide;
  }
  if (isPlainObject(raw.screenRoundsLeft)) {
    const sanitizeSideScreens = (
      sideRaw: unknown,
    ): Partial<Record<ScreenId, number>> => {
      const out: Partial<Record<ScreenId, number>> = {};
      if (!isPlainObject(sideRaw)) return out;
      for (const [key, val] of Object.entries(sideRaw)) {
        if (
          VALID_SCREEN_IDS.has(key as ScreenId) &&
          isFiniteNumber(val) &&
          val > 0
        ) {
          out[key as ScreenId] = Math.floor(val);
        }
      }
      return out;
    };
    normalized.screenRoundsLeft = {
      attacker: sanitizeSideScreens(raw.screenRoundsLeft.attacker),
      defender: sanitizeSideScreens(raw.screenRoundsLeft.defender),
    };
  } else {
    delete normalized.screenRoundsLeft;
  }
  for (const twKey of [
    'attackerTailwindRounds',
    'defenderTailwindRounds',
  ] as const) {
    const rawTw = raw[twKey];
    if (isFiniteNumber(rawTw) && rawTw >= 0) {
      normalized[twKey] = clampNonNegativeInt(rawTw, MAX_TAILWIND_ROUNDS, 0);
    } else {
      delete normalized[twKey];
    }
  }
  return omitNullFields(normalized, 'ChargingMoveId');
}

export function normalizePendingReaction(
  raw: unknown,
): PendingReactionPrompt | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<PendingReactionPrompt>;
  if (
    typeof r.id !== 'string' ||
    !r.id.trim() ||
    typeof r.attackerRefId !== 'string' ||
    !r.attackerRefId.trim() ||
    typeof r.defenderRefId !== 'string' ||
    !r.defenderRefId.trim()
  ) {
    return null;
  }

  const defenderOwnerId =
    typeof r.defenderOwnerId === 'string' && r.defenderOwnerId.trim().length > 0
      ? r.defenderOwnerId
      : undefined;
  const resolvedChoice =
    typeof r.resolvedChoice === 'string' &&
    VALID_REACTION_CHOICES.has(r.resolvedChoice as PendingReactionChoice)
      ? (r.resolvedChoice as PendingReactionChoice)
      : undefined;
  const resolvedSummary =
    typeof r.resolvedSummary === 'string' && r.resolvedSummary.trim().length > 0
      ? r.resolvedSummary.trim()
      : undefined;
  const batchId =
    typeof r.batchId === 'string' && r.batchId.trim().length > 0
      ? r.batchId.trim()
      : undefined;
  const moveTarget =
    typeof r.moveTarget === 'string' && r.moveTarget.trim().length > 0
      ? (r.moveTarget.trim() as MoveTarget)
      : undefined;
  const targetIndex =
    typeof r.targetIndex === 'number' && Number.isFinite(r.targetIndex)
      ? Math.max(0, Math.floor(r.targetIndex))
      : undefined;
  const reactionChoice =
    typeof r.reactionChoice === 'string' &&
    VALID_EXTENDED_REACTION_CHOICES.has(
      r.reactionChoice as PendingReactionExtendedChoice,
    )
      ? (r.reactionChoice as PendingReactionExtendedChoice)
      : undefined;
  const reactionSuccesses =
    typeof r.reactionSuccesses === 'number' &&
    Number.isFinite(r.reactionSuccesses)
      ? Math.max(0, Math.floor(r.reactionSuccesses))
      : undefined;
  const reactionNegatedHit =
    typeof r.reactionNegatedHit === 'boolean' ? r.reactionNegatedHit : undefined;
  const reactionDamageReduction = isFiniteNumber(r.reactionDamageReduction)
    ? Math.max(0, r.reactionDamageReduction)
    : undefined;
  const clashDamageToAttacker = isFiniteNumber(r.clashDamageToAttacker)
    ? Math.max(0, r.clashDamageToAttacker)
    : undefined;
  const reactionSummary =
    typeof r.reactionSummary === 'string' && r.reactionSummary.trim().length > 0
      ? r.reactionSummary.trim()
      : undefined;
  const redirectedFromRefId =
    typeof r.redirectedFromRefId === 'string' &&
    r.redirectedFromRefId.trim().length > 0
      ? r.redirectedFromRefId.trim()
      : undefined;

  return {
    id: r.id,
    attackerRefId: r.attackerRefId,
    attackerName: typeof r.attackerName === 'string' ? r.attackerName : '',
    defenderRefId: r.defenderRefId,
    ...(defenderOwnerId !== undefined ? { defenderOwnerId } : {}),
    defenderName: typeof r.defenderName === 'string' ? r.defenderName : '',
    moveId: typeof r.moveId === 'string' ? r.moveId : '',
    moveName: typeof r.moveName === 'string' ? r.moveName : '',
    accuracySuccesses: clampNonNegativeBoundedInt(
      r.accuracySuccesses,
      MAX_COMBAT_DAMAGE,
      0,
    ),
    isNeverMiss: Boolean(r.isNeverMiss),
    ...(typeof r.isZMove === 'boolean' ? { isZMove: r.isZMove } : {}),
    status:
      r.status === 'resolved' || r.status === 'dismissed'
        ? r.status
        : 'pending',
    ...(resolvedChoice !== undefined ? { resolvedChoice } : {}),
    ...(resolvedSummary !== undefined ? { resolvedSummary } : {}),
    createdAt: isFiniteNumber(r.createdAt) ? r.createdAt : 0,
    ...(batchId !== undefined ? { batchId } : {}),
    ...(moveTarget !== undefined ? { moveTarget } : {}),
    ...(targetIndex !== undefined ? { targetIndex } : {}),
    ...(reactionChoice !== undefined ? { reactionChoice } : {}),
    ...(reactionSuccesses !== undefined ? { reactionSuccesses } : {}),
    ...(reactionNegatedHit !== undefined ? { reactionNegatedHit } : {}),
    ...(reactionDamageReduction !== undefined
      ? { reactionDamageReduction }
      : {}),
    ...(clashDamageToAttacker !== undefined
      ? { clashDamageToAttacker }
      : {}),
    ...(reactionSummary !== undefined ? { reactionSummary } : {}),
    ...(redirectedFromRefId !== undefined ? { redirectedFromRefId } : {}),
  };
}

export function normalizePendingReactions(
  rawReactions: unknown,
  legacySingleReaction?: unknown,
): PendingReactionPrompt[] {
  const normalizedList = Array.isArray(rawReactions)
    ? rawReactions
        .map((item) => normalizePendingReaction(item))
        .filter((item): item is PendingReactionPrompt => item !== null)
    : [];
  const single = normalizePendingReaction(legacySingleReaction);
  if (normalizedList.length > 0) {
    if (single && !normalizedList.some((item) => item.id === single.id)) {
      return [...normalizedList, single];
    }
    return normalizedList;
  }
  return single ? [single] : [];
}

/** Arena vuota: nessun combattente attivo, log vuoto, modificatori azzerati. */
export function createEmptyArenaState(): ArenaState {
  return {
    battleStatus: 'idle',
    attackerId: null,
    defenderId: null,
    round: 1,
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: {},
    defenderModifiers: {},
    attackerModifierChannels: {},
    defenderModifierChannels: {},
    combatLog: [],
    turnTracker: createDefaultTurnTracker(1),
    pendingReaction: null,
    pendingReactions: [],
    activeNpcTrainerId: null,
    pendingEntryAbilities: [],
    ...DEFAULT_MASTER_BATTLE_OPTIONS,
  };
}

function inferArenaBattleStatus(params: {
  rawStatus: unknown;
  turnTracker: TurnTrackerState;
  pendingReaction: PendingReactionPrompt | null;
  pendingReactions: PendingReactionPrompt[];
  attackerId: string | null;
  defenderId: string | null;
}): ArenaBattleStatus {
  if (params.rawStatus === 'idle' || params.rawStatus === 'active') {
    return params.rawStatus;
  }
  if (params.turnTracker.active) return 'active';
  if (params.pendingReaction?.status === 'pending') return 'active';
  if (params.pendingReactions.some((p) => p.status === 'pending')) return 'active';
  if (params.attackerId && params.defenderId) return 'active';
  return 'idle';
}

export function normalizeArenaState(
  raw?: Partial<ArenaState> | null,
): ArenaState {
  const base = createEmptyArenaState();
  if (!raw || typeof raw !== 'object') return base;
  const round = sanitizePositiveInt(raw.round, 1, MAX_COMBAT_ROUND);
  const activeNpcTrainerId =
    typeof raw.activeNpcTrainerId === 'string' &&
    raw.activeNpcTrainerId.trim().length > 0
      ? raw.activeNpcTrainerId
      : null;
  const attackerId = raw.attackerId ?? null;
  const defenderId = raw.defenderId ?? null;
  const turnTracker = normalizeTurnTracker(raw.turnTracker, round);
  const pendingReaction = normalizePendingReaction(raw.pendingReaction);
  const pendingReactions = normalizePendingReactions(
    raw.pendingReactions,
    pendingReaction,
  );
  const battlefield = normalizeBattlefieldState(raw.battlefield);
  const battleStatus = inferArenaBattleStatus({
    rawStatus: raw.battleStatus,
    turnTracker,
    pendingReaction,
    pendingReactions,
    attackerId,
    defenderId,
  });
  return {
    ...base,
    ...raw,
    battleStatus,
    attackerId,
    defenderId,
    round,
    attackerActionNumber: sanitizePositiveInt(
      raw.attackerActionNumber,
      1,
      MAX_COMBAT_ACTIONS,
    ),
    defenderActionNumber: sanitizePositiveInt(
      raw.defenderActionNumber,
      1,
      MAX_COMBAT_ACTIONS,
    ),
    attackerModifiers: sanitizeStatModifiers(raw.attackerModifiers),
    defenderModifiers: sanitizeStatModifiers(raw.defenderModifiers),
    attackerModifierChannels: sanitizeDetailedStatModifiers(
      raw.attackerModifierChannels,
    ),
    defenderModifierChannels: sanitizeDetailedStatModifiers(
      raw.defenderModifierChannels,
    ),
    ...(raw.modifiersByRefId !== undefined
      ? { modifiersByRefId: sanitizeModifiersByRefId(raw.modifiersByRefId) }
      : {}),
    ...(raw.modifierChannelsByRefId !== undefined
      ? {
          modifierChannelsByRefId: sanitizeModifierChannelsByRefId(
            raw.modifierChannelsByRefId,
          ),
        }
      : {}),
    ...(battlefield !== undefined ? { battlefield } : {}),
    combatLog: Array.isArray(raw.combatLog) ? raw.combatLog : [],
    turnTracker,
    pendingReaction,
    pendingReactions,
    activeNpcTrainerId,
    pendingEntryAbilities: normalizePendingEntryAbilities(
      raw.pendingEntryAbilities,
    ),
    ...normalizeMasterBattleOptions(raw),
  };
}

export function normalizePcBox(raw: unknown): PokemonInstance[] {
  return Array.isArray(raw)
    ? raw
        .filter((item): item is PokemonInstance => isPlainObject(item))
        .slice(0, PLAYER_BOUNDS.pcBox)
        .map(normalizePokemonInstance)
    : [];
}

export const MAX_NPC_NOTES_LENGTH = 240;
const DEFAULT_NPC_NAME = 'PNG';
const DEFAULT_NPC_TITLE = 'Allenatore';

export function normalizeNpcTrainer(
  raw: unknown,
  existingNpc?: NpcTrainer | null,
): NpcTrainer | null {
  if (!isPlainObject(raw)) return null;

  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id) return null;

  const rawName = typeof raw.name === 'string' ? raw.name.trim() : '';
  const name = rawName || DEFAULT_NPC_NAME;

  const rawTitle = typeof raw.title === 'string' ? raw.title.trim() : '';
  const title = rawTitle || DEFAULT_NPC_TITLE;

  const rank: RankId =
    typeof raw.rank === 'string' &&
    Object.prototype.hasOwnProperty.call(RANK_CONFIGS, raw.rank)
      ? (raw.rank as RankId)
      : 'standard';

  const sanitizedAvatarUrl = sanitizeImageUrl(raw.avatarUrl, {
    allowExternalHttps: false,
    maxDataUrlBytes: MAX_AVATAR_DATA_URL_BYTES,
  });

  const normalizedNotes =
    typeof raw.notes === 'string'
      ? raw.notes.trim().slice(0, MAX_NPC_NOTES_LENGTH)
      : '';

  const existingTeamById = new Map<string, PokemonInstance>();
  if (Array.isArray(existingNpc?.team)) {
    for (const member of existingNpc.team) {
      if (isPlainObject(member) && typeof member.instanceId === 'string') {
        existingTeamById.set(member.instanceId, member);
      }
    }
  }

  const team = Array.isArray(raw.team)
    ? raw.team
        .filter((member): member is PokemonInstance => isPlainObject(member))
        .slice(0, NPC_ROSTER_BOUNDS.team)
        .map((member) => {
          const existingMember =
            typeof member.instanceId === 'string'
              ? existingTeamById.get(member.instanceId)
              : undefined;
          if (existingMember) {
            return clampPokemonCombatVitals(existingMember, member);
          }
          const normalizedMember = normalizePokemonInstance(member);
          return clampPokemonCombatVitals(
            { ...normalizedMember, currentHp: 0 },
            normalizedMember,
          );
        })
    : [];

  return {
    id,
    name,
    title,
    rank,
    team,
    ...(sanitizedAvatarUrl ? { avatarUrl: sanitizedAvatarUrl } : {}),
    ...(normalizedNotes ? { notes: normalizedNotes } : {}),
  };
}

export function normalizeNpcRoster(raw: unknown): NpcTrainer[] {
  if (!Array.isArray(raw)) return [];
  const normalized: NpcTrainer[] = [];
  for (const entry of raw) {
    if (normalized.length >= NPC_ROSTER_BOUNDS.roster) break;
    const npc = normalizeNpcTrainer(entry);
    if (npc) normalized.push(npc);
  }
  return normalized;
}

export function createEmptyCampaignJournal(now: number = 0): CampaignJournalState {
  return {
    pinnedSummary: '',
    objectives: [],
    entries: [],
    updatedAt: now,
  };
}

export function normalizeCampaignJournalState(
  raw?: Partial<CampaignJournalState> | null,
): CampaignJournalState {
  if (!isPlainObject(raw)) {
    return createEmptyCampaignJournal(0);
  }
  return {
    pinnedSummary: typeof raw.pinnedSummary === 'string' ? raw.pinnedSummary : '',
    objectives: Array.isArray(raw.objectives)
      ? raw.objectives.filter(
          (o) => isPlainObject(o) && typeof o.id === 'string' && typeof o.text === 'string',
        )
      : [],
    entries: Array.isArray(raw.entries)
      ? raw.entries.filter(
          (e) => isPlainObject(e) && typeof e.id === 'string' && typeof e.title === 'string',
        )
      : [],
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
  };
}

const SOCIAL_ATTRIBUTE_KEYS: readonly SocialAttributeKey[] = [
  'tough',
  'cool',
  'beauty',
  'cute',
  'clever',
];

export function normalizeRoomPlayerTrainerSheet(
  raw: unknown,
): RoomPlayerTrainerSheet | undefined {
  if (!isPlainObject(raw)) return undefined;
  const sheet: RoomPlayerTrainerSheet = {};

  if (typeof raw.concept === 'string') {
    sheet.concept = raw.concept;
  }
  if (isTrainerAgeGroup(raw.ageGroup)) {
    sheet.ageGroup = raw.ageGroup;
  }
  if (typeof raw.nature === 'string') {
    sheet.nature = raw.nature;
  }
  if (isFiniteNumber(raw.currentHp)) {
    sheet.currentHp = clampNonNegativeBoundedInt(
      raw.currentHp,
      MAX_POKEMON_HP,
      0,
    );
  }
  if (isFiniteNumber(raw.currentWill)) {
    sheet.currentWill = clampNonNegativeBoundedInt(
      raw.currentWill,
      MAX_POKEMON_WILL,
      0,
    );
  }
  if (Array.isArray(raw.statuses)) {
    sheet.statuses = sanitizeStatuses(raw.statuses);
  }
  for (const attr of ['strength', 'dexterity', 'vitality', 'insight'] as const) {
    if (isFiniteNumber(raw[attr])) sheet[attr] = sanitizePositiveInt(raw[attr], 1);
  }
  if (isPlainObject(raw.socialAttributes)) {
    const social = raw.socialAttributes as Record<string, unknown>;
    const normalizedSocial: Record<SocialAttributeKey, number> = {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    };
    for (const key of SOCIAL_ATTRIBUTE_KEYS) {
      if (isFiniteNumber(social[key])) normalizedSocial[key] = sanitizePositiveInt(social[key], 1);
    }
    sheet.socialAttributes = normalizedSocial;
  }
  if (isPlainObject(raw.skills)) {
    const rawSkills = raw.skills as Record<string, unknown>;
    const normalizedSkills: Partial<Record<TrainerSkillKey, number>> = {};
    for (const [k, v] of Object.entries(rawSkills)) {
      if (isTrainerSkillKey(k) && isFiniteNumber(v)) {
        normalizedSkills[k] = clampNonNegativeBoundedInt(v, 5);
      }
    }
    sheet.skills = normalizedSkills;
  }
  if (isFiniteNumber(raw.throwSkill)) sheet.throwSkill = clampNonNegativeBoundedInt(raw.throwSkill, 5);
  if (Array.isArray(raw.extraSkills)) {
    sheet.extraSkills = raw.extraSkills
      .filter(
        (es): es is TrainerExtraSkill =>
          isPlainObject(es) &&
          typeof es.id === 'string' &&
          typeof es.name === 'string' &&
          isFiniteNumber(es.value),
      )
      .map((es) => ({
        id: es.id,
        name: es.name,
        value: clampNonNegativeBoundedInt(es.value, 5),
      }));
  }
  if (Array.isArray(raw.milestones)) {
    sheet.milestones = raw.milestones
      .filter(
        (m): m is TrainerMilestone =>
          isPlainObject(m) &&
          typeof m.id === 'string' &&
          typeof m.label === 'string' &&
          typeof m.completed === 'boolean',
      )
      .map((m) => ({
        id: m.id,
        label: m.label,
        completed: m.completed,
      }));
  }
  const sanitizedAvatarUrl = sanitizeImageUrl(raw.avatarUrl, {
    allowExternalHttps: false,
    maxDataUrlBytes: MAX_AVATAR_DATA_URL_BYTES,
  });
  if (sanitizedAvatarUrl) {
    sheet.avatarUrl = sanitizedAvatarUrl;
  }
  if (typeof raw.zMoveUsedToday === 'boolean') {
    sheet.zMoveUsedToday = raw.zMoveUsedToday;
  }

  return sheet;
}

export function normalizeRoomPlayerEntry(entry: Partial<RoomPlayerEntry>): RoomPlayerEntry {
  const safeEntry: Partial<RoomPlayerEntry> = isPlainObject(entry) ? entry : {};
  const pokedex = normalizePokedexTracker(safeEntry.pokedex, PLAYER_BOUNDS.pokedexSpecies);
  const eggs = normalizePokemonEggs(safeEntry.eggs).slice(0, PLAYER_BOUNDS.eggs);
  const ribbons = Array.isArray(safeEntry.ribbons)
    ? safeEntry.ribbons
        .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
        .slice(0, PLAYER_BOUNDS.ribbons)
    : [];
  const badgeList = Array.isArray(safeEntry.badgeList)
    ? safeEntry.badgeList
        .filter(
          (b): b is TrainerBadge =>
            isPlainObject(b) && typeof b.name === 'string' && b.name.trim().length > 0,
        )
        .slice(0, PLAYER_BOUNDS.badgeList)
    : [];
  const badges = clampNonNegativeBoundedInt(
    Math.max(clampNonNegativeBoundedInt(safeEntry.badges, PLAYER_BOUNDS.badges), badgeList.length),
    PLAYER_BOUNDS.badges,
  );
  const money = isFiniteNumber(safeEntry.money)
    ? clampNonNegativeBoundedInt(safeEntry.money, PLAYER_BOUNDS.money)
    : undefined;
  const inventory = isPlainObject(safeEntry.inventory)
    ? sanitizeBoundedInventory(safeEntry.inventory, true)
    : undefined;
  const openPotionUnits = sanitizeOpenPotionUnits(
    safeEntry.openPotionUnits,
    PLAYER_BOUNDS.openPotionUnits,
  );
  const megaCharges = isFiniteNumber(safeEntry.megaCharges)
    ? clampNonNegativeBoundedInt(safeEntry.megaCharges, PLAYER_BOUNDS.megaCharges)
    : undefined;
  const trainerSheet = normalizeRoomPlayerTrainerSheet(safeEntry.trainerSheet);
  const role: RoomRole = safeEntry.role === 'master' ? 'master' : 'player';
  return {
    playerId: typeof safeEntry.playerId === 'string' ? safeEntry.playerId : '',
    ...(typeof safeEntry.authUid === 'string' && safeEntry.authUid.length > 0
      ? { authUid: safeEntry.authUid }
      : {}),
    trainerName: sanitizePlayerTrainerName(safeEntry.trainerName),
    trainerRank: sanitizePlayerTrainerRank(safeEntry.trainerRank),
    role,
    team: Array.isArray(safeEntry.team)
      ? safeEntry.team
          .filter((member): member is PokemonInstance => isPlainObject(member))
          .slice(0, PLAYER_BOUNDS.team)
          .map(normalizePokemonInstance)
      : [],
    pcBox: normalizePcBox(safeEntry.pcBox),
    ...(money !== undefined ? { money } : {}),
    ...(inventory !== undefined ? { inventory } : {}),
    ...(openPotionUnits !== undefined ? { openPotionUnits } : {}),
    ...(megaCharges !== undefined ? { megaCharges } : {}),
    pokedex,
    eggs,
    ribbons,
    badges,
    badgeList,
    ...(trainerSheet !== undefined ? { trainerSheet } : {}),
    joinedAt: sanitizePlayerTimestamp(safeEntry.joinedAt),
    updatedAt: sanitizePlayerTimestamp(safeEntry.updatedAt),
    lastPatchId: sanitizePlayerLastPatchId(safeEntry.lastPatchId),
  };
}

const VALID_EXTENDED_CHECK_STATUSES = new Set<ExtendedCheckState['status']>([
  'active',
  'succeeded',
  'failed',
]);

const VALID_CONTEST_CATEGORIES = new Set<ContestCategory>([
  'tough',
  'cool',
  'beauty',
  'cute',
  'clever',
]);

const VALID_CONTEST_PHASES = new Set<ContestPhase>([
  'setup',
  'introduction',
  'appeal',
  'results',
]);

function normalizeFiniteInt(
  value: unknown,
  fallback: number,
  min = 0,
): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.floor(value))
    : fallback;
}

function normalizeNumberMap(raw: unknown): Record<string, number> {
  if (!isPlainObject(raw)) return {};
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (DANGEROUS_INVENTORY_KEYS.has(k) || k.trim().length === 0) continue;
    if (typeof v === 'number' && Number.isFinite(v)) {
      result[k] = v;
    }
  }
  return result;
}

function normalizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string');
}

function normalizePickupFinds(
  raw: unknown,
): ManualNewDayReport['pickupFinds'] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => isPlainObject(item))
    .map((item) => ({
      pokemonId: typeof item.pokemonId === 'string' ? item.pokemonId : '',
      pokemonName: typeof item.pokemonName === 'string' ? item.pokemonName : '',
      itemId: typeof item.itemId === 'string' ? item.itemId : '',
      quantity: normalizeFiniteInt(item.quantity, 1, 0),
    }));
}

function normalizeExpiredVitamins(
  raw: unknown,
): ExpiredVitaminSummary[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .filter((item): item is Record<string, unknown> => isPlainObject(item))
    .map((item) => ({
      pokemonId: typeof item.pokemonId === 'string' ? item.pokemonId : '',
      pokemonName: typeof item.pokemonName === 'string' ? item.pokemonName : '',
      itemId: typeof item.itemId === 'string' ? item.itemId : '',
      target: typeof item.target === 'string' ? item.target : '',
    }));
}

function normalizeManualNewDayTrainerOutcome(
  raw: unknown,
): ManualNewDayTrainerOutcome {
  const o = isPlainObject(raw) ? raw : {};
  const expiredVitamins = normalizeExpiredVitamins(o.expiredVitamins);
  const healLocksClearedCount =
    typeof o.healLocksClearedCount === 'number' &&
    Number.isFinite(o.healLocksClearedCount)
      ? Math.max(0, Math.floor(o.healLocksClearedCount))
      : undefined;
  return {
    trainerName: typeof o.trainerName === 'string' ? o.trainerName : '',
    restApplied: Boolean(o.restApplied),
    keyStoneRecharged: Boolean(o.keyStoneRecharged),
    rationsConsumed: normalizeFiniteInt(o.rationsConsumed, 0, 0),
    lethalHealedCount: normalizeFiniteInt(o.lethalHealedCount, 0, 0),
    honeyGatherPokedollars: normalizeFiniteInt(o.honeyGatherPokedollars, 0, 0),
    pickupFinds: normalizePickupFinds(o.pickupFinds),
    daycarePaByPokemonId: normalizeNumberMap(o.daycarePaByPokemonId),
    readyToHatchEggIds: normalizeStringArray(o.readyToHatchEggIds),
    regeneratorHealedByPokemonId: normalizeNumberMap(
      o.regeneratorHealedByPokemonId,
    ),
    ...(expiredVitamins !== undefined ? { expiredVitamins } : {}),
    ...(healLocksClearedCount !== undefined ? { healLocksClearedCount } : {}),
    warningsIt: normalizeStringArray(o.warningsIt),
  };
}

export function normalizeManualNewDayReport(
  raw: unknown,
): ManualNewDayReport | null {
  if (!isPlainObject(raw)) return null;
  const expiredVitamins = normalizeExpiredVitamins(raw.expiredVitamins);
  const healLocksClearedCount =
    typeof raw.healLocksClearedCount === 'number' &&
    Number.isFinite(raw.healLocksClearedCount)
      ? Math.max(0, Math.floor(raw.healLocksClearedCount))
      : undefined;
  return {
    daysAdvanced: normalizeFiniteInt(raw.daysAdvanced, 0, 0),
    summaryLinesIt: normalizeStringArray(raw.summaryLinesIt),
    readyToHatchEggIds: normalizeStringArray(raw.readyToHatchEggIds),
    pickupFinds: normalizePickupFinds(raw.pickupFinds),
    honeyGatherPokedollars: normalizeFiniteInt(raw.honeyGatherPokedollars, 0, 0),
    daycarePaByPokemonId: normalizeNumberMap(raw.daycarePaByPokemonId),
    rationsConsumed: normalizeFiniteInt(raw.rationsConsumed, 0, 0),
    ...(expiredVitamins !== undefined ? { expiredVitamins } : {}),
    ...(healLocksClearedCount !== undefined ? { healLocksClearedCount } : {}),
    warningsIt: normalizeStringArray(raw.warningsIt),
    trainerOutcome: normalizeManualNewDayTrainerOutcome(raw.trainerOutcome),
  };
}

export function normalizeRoomManualNewDayReport(
  raw: unknown,
): RoomManualNewDayReport | null {
  const normalizedReport = normalizeManualNewDayReport(raw);
  if (!normalizedReport) return null;
  const rawReport = raw as Record<string, unknown>;
  if (isPlainObject(rawReport.trainerOutcomesByPlayer)) {
    const trainerOutcomesByPlayer: Record<string, ManualNewDayTrainerOutcome> =
      {};
    for (const [pid, outcome] of Object.entries(
      rawReport.trainerOutcomesByPlayer,
    )) {
      if (DANGEROUS_INVENTORY_KEYS.has(pid) || pid.trim().length === 0) {
        continue;
      }
      if (isPlainObject(outcome)) {
        trainerOutcomesByPlayer[pid] =
          normalizeManualNewDayTrainerOutcome(outcome);
      }
    }
    return {
      ...normalizedReport,
      trainerOutcomesByPlayer,
    };
  }
  return normalizedReport;
}

function normalizeExtendedCheckContribution(
  raw: Record<string, unknown>,
  index: number,
): ExtendedCheckContribution {
  return {
    id:
      typeof raw.id === 'string' && raw.id.trim().length > 0
        ? raw.id
        : `contrib-${index}`,
    playerId: typeof raw.playerId === 'string' ? raw.playerId : '',
    playerName: typeof raw.playerName === 'string' ? raw.playerName : '',
    actorName: typeof raw.actorName === 'string' ? raw.actorName : '',
    successes: normalizeFiniteInt(raw.successes, 0, 0),
    diceRolled: normalizeFiniteInt(raw.diceRolled, 0, 0),
    round: normalizeFiniteInt(raw.round, 1, 1),
    ...(typeof raw.note === 'string' ? { note: raw.note } : {}),
    timestamp: isFiniteNumber(raw.timestamp) ? raw.timestamp : 0,
  };
}

export function normalizeExtendedCheckState(raw: unknown): ExtendedCheckState | null {
  if (!isPlainObject(raw)) return null;
  const ec = raw as Record<string, unknown>;
  const status: ExtendedCheckState['status'] =
    typeof ec.status === 'string' &&
    VALID_EXTENDED_CHECK_STATUSES.has(ec.status as ExtendedCheckState['status'])
      ? (ec.status as ExtendedCheckState['status'])
      : 'active';
  const contributions: ExtendedCheckContribution[] = Array.isArray(ec.contributions)
    ? ec.contributions
        .filter((item): item is Record<string, unknown> => isPlainObject(item))
        .map((item, idx) => normalizeExtendedCheckContribution(item, idx))
    : [];
  return {
    id:
      typeof ec.id === 'string' && ec.id.trim().length > 0
        ? ec.id
        : 'extended-check',
    title:
      typeof ec.title === 'string' && ec.title.trim().length > 0
        ? ec.title
        : 'Prova Estesa',
    ...(typeof ec.description === 'string' ? { description: ec.description } : {}),
    ...(typeof ec.suggestedAttribute === 'string'
      ? { suggestedAttribute: ec.suggestedAttribute }
      : {}),
    ...(typeof ec.suggestedSkill === 'string'
      ? { suggestedSkill: ec.suggestedSkill }
      : {}),
    targetSuccesses: normalizeFiniteInt(ec.targetSuccesses, 1, 1),
    currentSuccesses: normalizeFiniteInt(ec.currentSuccesses, 0, 0),
    ...(isFiniteNumber(ec.maxRounds)
      ? { maxRounds: Math.max(1, Math.floor(ec.maxRounds)) }
      : {}),
    currentRound: normalizeFiniteInt(ec.currentRound, 1, 1),
    status,
    contributions,
    createdAt: isFiniteNumber(ec.createdAt) ? ec.createdAt : 0,
    ...(isFiniteNumber(ec.closedAt) ? { closedAt: ec.closedAt } : {}),
  };
}

function normalizeContestParticipant(
  raw: Record<string, unknown>,
  index: number,
): ContestParticipant {
  const rawSocial = isPlainObject(raw.socialStats)
    ? (raw.socialStats as Record<string, unknown>)
    : {};
  const socialStats: Record<ContestCategory, number> = {
    tough: clampFiniteInt(
      rawSocial.tough,
      MIN_CONTEST_SOCIAL_STAT,
      MAX_CONTEST_SOCIAL_STAT,
      1,
    ),
    cool: clampFiniteInt(
      rawSocial.cool,
      MIN_CONTEST_SOCIAL_STAT,
      MAX_CONTEST_SOCIAL_STAT,
      1,
    ),
    beauty: clampFiniteInt(
      rawSocial.beauty,
      MIN_CONTEST_SOCIAL_STAT,
      MAX_CONTEST_SOCIAL_STAT,
      1,
    ),
    cute: clampFiniteInt(
      rawSocial.cute,
      MIN_CONTEST_SOCIAL_STAT,
      MAX_CONTEST_SOCIAL_STAT,
      1,
    ),
    clever: clampFiniteInt(
      rawSocial.clever,
      MIN_CONTEST_SOCIAL_STAT,
      MAX_CONTEST_SOCIAL_STAT,
      1,
    ),
  };
  return {
    id:
      typeof raw.id === 'string' && raw.id.trim().length > 0
        ? raw.id
        : `participant-${index}`,
    refId: typeof raw.refId === 'string' ? raw.refId : '',
    name: typeof raw.name === 'string' ? raw.name : '',
    speciesId: typeof raw.speciesId === 'string' ? raw.speciesId : '',
    ...(typeof raw.ownerPlayerId === 'string'
      ? { ownerPlayerId: raw.ownerPlayerId }
      : {}),
    ownerName: typeof raw.ownerName === 'string' ? raw.ownerName : '',
    socialStats,
    performSkill: clampFiniteInt(
      raw.performSkill,
      MIN_CONTEST_PERFORM_SKILL,
      MAX_CONTEST_PERFORM_SKILL,
      0,
    ),
    introScore: clampFiniteInt(
      raw.introScore,
      MIN_CONTEST_SCORE,
      MAX_CONTEST_SCORE,
      0,
    ),
    ...(typeof raw.introCompleted === 'boolean'
      ? { introCompleted: raw.introCompleted }
      : {}),
    appealScore: clampFiniteInt(
      raw.appealScore,
      MIN_CONTEST_SCORE,
      MAX_CONTEST_SCORE,
      0,
    ),
    totalScore: clampFiniteInt(
      raw.totalScore,
      MIN_CONTEST_SCORE,
      MAX_CONTEST_SCORE,
      0,
    ),
    ...(typeof raw.lastMoveId === 'string' ? { lastMoveId: raw.lastMoveId } : {}),
    ...(typeof raw.isJammed === 'boolean' ? { isJammed: raw.isJammed } : {}),
  };
}

function normalizeContestAppeal(
  raw: Record<string, unknown>,
  fallbackCategory: ContestCategory,
  maxRounds: number,
  index: number,
): ContestAppealEntry {
  const moveCategory: ContestCategory =
    typeof raw.moveCategory === 'string' &&
    VALID_CONTEST_CATEGORIES.has(raw.moveCategory as ContestCategory)
      ? (raw.moveCategory as ContestCategory)
      : fallbackCategory;
  return {
    id:
      typeof raw.id === 'string' && raw.id.trim().length > 0
        ? raw.id
        : `appeal-${index}`,
    round: clampFiniteInt(raw.round, MIN_CONTEST_ROUNDS, maxRounds, 1),
    participantId:
      typeof raw.participantId === 'string' ? raw.participantId : '',
    moveId: typeof raw.moveId === 'string' ? raw.moveId : '',
    moveName: typeof raw.moveName === 'string' ? raw.moveName : '',
    moveCategory,
    dicePool: clampFiniteInt(raw.dicePool, 0, MAX_CONTEST_APPEAL_DICE_POOL, 0),
    successes: clampFiniteInt(raw.successes, 0, MAX_CONTEST_APPEAL_DICE_POOL, 0),
    jamApplied: clampFiniteInt(raw.jamApplied, 0, MAX_CONTEST_JAM_APPLIED, 0),
    hypeBefore: clampFiniteInt(
      raw.hypeBefore,
      MIN_CONTEST_CROWD_HYPE,
      MAX_CONTEST_CROWD_HYPE,
      0,
    ),
    hypeAfter: clampFiniteInt(
      raw.hypeAfter,
      MIN_CONTEST_CROWD_HYPE,
      MAX_CONTEST_CROWD_HYPE,
      0,
    ),
    crowdBonus: clampFiniteInt(
      raw.crowdBonus,
      MIN_CONTEST_CROWD_BONUS,
      MAX_CONTEST_CROWD_BONUS,
      0,
    ),
    repeatPenalty: Boolean(raw.repeatPenalty),
    totalPoints: clampFiniteInt(
      raw.totalPoints,
      MIN_CONTEST_SCORE,
      MAX_CONTEST_SCORE,
      0,
    ),
    noteIt: typeof raw.noteIt === 'string' ? raw.noteIt : '',
  };
}

export function normalizeContestState(raw: unknown): ContestState | null {
  if (!isPlainObject(raw)) return null;
  const c = raw as Record<string, unknown>;
  const category: ContestCategory =
    typeof c.category === 'string' &&
    VALID_CONTEST_CATEGORIES.has(c.category as ContestCategory)
      ? (c.category as ContestCategory)
      : 'cool';
  const phase: ContestPhase =
    typeof c.phase === 'string' &&
    VALID_CONTEST_PHASES.has(c.phase as ContestPhase)
      ? (c.phase as ContestPhase)
      : 'setup';
  const maxRounds = clampFiniteInt(
    c.maxRounds,
    MIN_CONTEST_ROUNDS,
    MAX_CONTEST_ROUNDS,
    3,
  );
  const currentRound = clampFiniteInt(
    c.currentRound,
    MIN_CONTEST_ROUNDS,
    maxRounds,
    1,
  );
  const participants: ContestParticipant[] = Array.isArray(c.participants)
    ? c.participants
        .filter((p): p is Record<string, unknown> => isPlainObject(p))
        .map((p, idx) => normalizeContestParticipant(p, idx))
    : [];
  const appeals: ContestAppealEntry[] = Array.isArray(c.appeals)
    ? c.appeals
        .filter((a): a is Record<string, unknown> => isPlainObject(a))
        .map((a, idx) => normalizeContestAppeal(a, category, maxRounds, idx))
    : [];
  return {
    id:
      typeof c.id === 'string' && c.id.trim().length > 0 ? c.id : 'contest',
    title:
      typeof c.title === 'string' && c.title.trim().length > 0
        ? c.title
        : 'Gara Pokémon',
    category,
    rank:
      typeof c.rank === 'string' && c.rank.trim().length > 0
        ? (c.rank as RankId)
        : 'starter',
    phase,
    currentRound,
    maxRounds,
    crowdHype: clampFiniteInt(
      c.crowdHype,
      MIN_CONTEST_CROWD_HYPE,
      MAX_CONTEST_CROWD_HYPE,
      0,
    ),
    participants,
    activeTurnIndex: Math.min(
      Math.max(0, participants.length - 1),
      normalizeFiniteInt(c.activeTurnIndex, 0, 0),
    ),
    appeals,
    ...(typeof c.winnerParticipantId === 'string'
      ? { winnerParticipantId: c.winnerParticipantId }
      : {}),
    ...(typeof c.awardedRibbonName === 'string'
      ? { awardedRibbonName: c.awardedRibbonName }
      : {}),
    ...(typeof c.ribbonAwarded === 'boolean'
      ? { ribbonAwarded: c.ribbonAwarded }
      : {}),
    updatedAt: isFiniteNumber(c.updatedAt) ? c.updatedAt : 0,
  };
}

export function normalizeLiveBattleState(
  raw?: Partial<RoomLiveBattleState> | null,
): RoomLiveBattleState {
  const base = createEmptyLiveBattle(0);
  if (!isPlainObject(raw)) return base;
  const rawRecord = raw as Record<string, unknown>;
  const damageApplied = Boolean(rawRecord.damageApplied);
  const effectsApplied = Boolean(rawRecord.effectsApplied);
  const hitResolved =
    typeof rawRecord.hitResolved === 'boolean'
      ? rawRecord.hitResolved
      : damageApplied && effectsApplied;
  let captureResult: RoomLiveBattleState['captureResult'] = null;
  if (isPlainObject(rawRecord.captureResult)) {
    const rawCapture = rawRecord.captureResult;
    const { caughtPokemon: rawCaughtPokemon, ...restCapture } = rawCapture;
    const normalizedCapture = sanitizeRollResultObject<
      NonNullable<RoomLiveBattleState['captureResult']>
    >(restCapture);
    if (normalizedCapture) {
      if (isPlainObject(rawCaughtPokemon)) {
        normalizedCapture.caughtPokemon = normalizePokemonInstance(
          rawCaughtPokemon as unknown as PokemonInstance,
        );
      } else if ('caughtPokemon' in rawCapture) {
        normalizedCapture.caughtPokemon = null;
      }
      if (
        typeof rawCapture.capturedWildInstanceId === 'string' &&
        rawCapture.capturedWildInstanceId.trim().length > 0
      ) {
        normalizedCapture.capturedWildInstanceId =
          rawCapture.capturedWildInstanceId;
      } else {
        delete normalizedCapture.capturedWildInstanceId;
      }
      if (
        typeof rawCapture.capturedWildRefId === 'string' &&
        rawCapture.capturedWildRefId.trim().length > 0
      ) {
        normalizedCapture.capturedWildRefId = rawCapture.capturedWildRefId;
      } else {
        delete normalizedCapture.capturedWildRefId;
      }
      captureResult = normalizedCapture;
    }
  }
  const extraDice = clampFiniteInt(
    rawRecord.extraDice,
    MIN_LIVE_BATTLE_EXTRA_DICE,
    MAX_LIVE_BATTLE_EXTRA_DICE,
    0,
  );
  return {
    selectedMoveId:
      typeof rawRecord.selectedMoveId === 'string'
        ? rawRecord.selectedMoveId
        : base.selectedMoveId,
    ballId:
      typeof rawRecord.ballId === 'string' && rawRecord.ballId.trim().length > 0
        ? (rawRecord.ballId as RoomLiveBattleState['ballId'])
        : base.ballId,
    holdBackHalf:
      typeof rawRecord.holdBackHalf === 'boolean'
        ? rawRecord.holdBackHalf
        : false,
    useSheerForce:
      typeof rawRecord.useSheerForce === 'boolean'
        ? rawRecord.useSheerForce
        : true,
    shieldActive:
      typeof rawRecord.shieldActive === 'boolean'
        ? rawRecord.shieldActive
        : false,
    extraDice,
    sceneIgnoredPain: sanitizeSceneIgnoredPainMap(rawRecord.sceneIgnoredPain),
    attackerInit: sanitizeRollResultObject<
      NonNullable<RoomLiveBattleState['attackerInit']>
    >(rawRecord.attackerInit),
    defenderInit: sanitizeRollResultObject<
      NonNullable<RoomLiveBattleState['defenderInit']>
    >(rawRecord.defenderInit),
    accuracyResult: sanitizeRollResultObject<
      NonNullable<RoomLiveBattleState['accuracyResult']>
    >(rawRecord.accuracyResult),
    reactionResult: sanitizeRollResultObject<
      NonNullable<RoomLiveBattleState['reactionResult']>
    >(rawRecord.reactionResult),
    damageResult: sanitizeRollResultObject<
      NonNullable<RoomLiveBattleState['damageResult']>
    >(rawRecord.damageResult),
    damageApplied,
    effectsApplied,
    hitResolved,
    throwRollResult: sanitizeRollResultObject<
      NonNullable<RoomLiveBattleState['throwRollResult']>
    >(rawRecord.throwRollResult),
    captureResult,
    ...(Array.isArray(rawRecord.manualTargetIds)
      ? { manualTargetIds: normalizeStringArray(rawRecord.manualTargetIds) }
      : {}),
    ...(typeof rawRecord.useZMoveNext === 'boolean'
      ? { useZMoveNext: rawRecord.useZMoveNext }
      : {}),
    lastActorName:
      typeof rawRecord.lastActorName === 'string'
        ? rawRecord.lastActorName
        : null,
    updatedAt:
      typeof rawRecord.updatedAt === 'number' &&
      Number.isFinite(rawRecord.updatedAt)
        ? rawRecord.updatedAt
        : 0,
  };
}

export { normalizeRoomDocument } from './normalizeRoomDocument';

/** Normalizza una richiesta letta da Firestore (retrocompatibile: null se assente/invalida). */
export function normalizeMasterRequest(raw: unknown): MasterActionRequest | null {
  if (!isPlainObject(raw)) return null;
  const r = raw as Partial<MasterActionRequest>;
  if (
    typeof r.id !== 'string' ||
    !r.id.trim() ||
    typeof r.kind !== 'string' ||
    !Object.prototype.hasOwnProperty.call(MASTER_REQUEST_KIND_LABEL, r.kind)
  ) {
    return null;
  }
  return {
    ...(r as MasterActionRequest),
    reason: typeof r.reason === 'string' ? r.reason : '',
    targetPlayerIds:
      r.targetPlayerIds === 'all'
        ? 'all'
        : Array.isArray(r.targetPlayerIds)
          ? r.targetPlayerIds.filter((id): id is string => typeof id === 'string')
          : 'all',
    completedBy: Array.isArray(r.completedBy)
      ? r.completedBy.filter((id): id is string => typeof id === 'string')
      : [],
  };
}

export type ScopedPokemonSyncEntry =
  | {
      ownerKind: 'player';
      playerId: string;
      pokemon: PokemonInstance;
    }
  | {
      ownerKind: 'wild_or_npc';
      pokemon: PokemonInstance;
    };

export function getScopedSyncEntryKey(entry: ScopedPokemonSyncEntry): string {
  return entry.ownerKind === 'player'
    ? `player:${entry.playerId}:${entry.pokemon.instanceId}`
    : `wild_or_npc:${entry.pokemon.instanceId}`;
}

export function scopedSyncEntryFromRefId(
  refId: string | null | undefined,
  pokemon: PokemonInstance,
): ScopedPokemonSyncEntry | null {
  if (!pokemon || typeof pokemon.instanceId !== 'string' || !pokemon.instanceId) {
    return null;
  }
  const parsed = parseCombatantRef(refId ?? null);
  if (!parsed) return null;
  if (parsed.ownerId === 'wild' || parsed.ownerId === 'npc') {
    return { ownerKind: 'wild_or_npc', pokemon };
  }
  if (parsed.ownerId === 'trainer') return null;
  return {
    ownerKind: 'player',
    playerId: parsed.ownerId,
    pokemon,
  };
}

export function resolveScopedSyncEntryInRoomDoc(
  roomDoc: RoomDocument,
  pokemon: PokemonInstance,
  preferredRefIds?: readonly (string | null | undefined)[],
  usedKeys?: ReadonlySet<string>,
): ScopedPokemonSyncEntry | null {
  if (!pokemon || typeof pokemon.instanceId !== 'string' || !pokemon.instanceId) {
    return null;
  }
  const targetId = pokemon.instanceId;

  const findStoredPokemonForEntry = (
    entry: ScopedPokemonSyncEntry,
  ): PokemonInstance | undefined => {
    if (entry.ownerKind === 'player') {
      const playerEntry = roomDoc.players?.[entry.playerId];
      if (!playerEntry || !Array.isArray(playerEntry.team)) return undefined;
      return playerEntry.team.find((m) => m.instanceId === targetId);
    }
    const wildMatch = (roomDoc.wildRoster ?? []).find(
      (w) => w.instanceId === targetId,
    );
    if (wildMatch) return wildMatch;
    for (const npc of roomDoc.npcRoster ?? []) {
      const npcMatch = (npc.team ?? []).find((m) => m.instanceId === targetId);
      if (npcMatch) return npcMatch;
    }
    return undefined;
  };

  if (preferredRefIds && preferredRefIds.length > 0) {
    const candidates: ScopedPokemonSyncEntry[] = [];
    const seenKeys = new Set<string>();
    for (const refId of preferredRefIds) {
      const parsed = parseCombatantRef(refId ?? null);
      if (!parsed || parsed.instanceId !== targetId) continue;
      const entry = scopedSyncEntryFromRefId(refId, pokemon);
      if (!entry) continue;
      const key = getScopedSyncEntryKey(entry);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      candidates.push(entry);
    }
    if (candidates.length === 1) {
      return candidates[0] ?? null;
    }
    if (candidates.length > 1) {
      const unused = usedKeys
        ? candidates.filter((c) => !usedKeys.has(getScopedSyncEntryKey(c)))
        : candidates;
      const pool = unused.length > 0 ? unused : candidates;
      const wantWild = Boolean(pokemon.isWild);
      const byWildFlag = pool.filter(
        (c) => (c.ownerKind === 'wild_or_npc') === wantWild,
      );
      const wildPool = byWildFlag.length > 0 ? byWildFlag : pool;
      if (wildPool.length === 1) return wildPool[0] ?? null;
      const bySpecies = wildPool.filter((c) => {
        const stored = findStoredPokemonForEntry(c);
        return stored && stored.speciesId === pokemon.speciesId;
      });
      if (bySpecies.length === 1) return bySpecies[0] ?? null;
      const byNickname = (bySpecies.length > 0 ? bySpecies : wildPool).find(
        (c) => {
          const stored = findStoredPokemonForEntry(c);
          return stored && stored.nickname === pokemon.nickname;
        },
      );
      return byNickname ?? bySpecies[0] ?? wildPool[0] ?? null;
    }
  }

  const checkWildOrNpc = (): ScopedPokemonSyncEntry | null => {
    const inWild = (roomDoc.wildRoster ?? []).some(
      (w) => w.instanceId === targetId,
    );
    const inNpc = (roomDoc.npcRoster ?? []).some((npc) =>
      (npc.team ?? []).some((m) => m.instanceId === targetId),
    );
    return inWild || inNpc ? { ownerKind: 'wild_or_npc', pokemon } : null;
  };

  const checkPlayers = (): ScopedPokemonSyncEntry | null => {
    const matchingPlayers: ScopedPokemonSyncEntry[] = [];
    for (const [pid, entry] of Object.entries(roomDoc.players ?? {})) {
      if ((entry.team ?? []).some((m) => m.instanceId === targetId)) {
        matchingPlayers.push({
          ownerKind: 'player',
          playerId: pid,
          pokemon,
        });
      }
    }
    if (matchingPlayers.length === 0) return null;
    if (matchingPlayers.length === 1) return matchingPlayers[0] ?? null;
    const unused = usedKeys
      ? matchingPlayers.filter((c) => !usedKeys.has(getScopedSyncEntryKey(c)))
      : matchingPlayers;
    const pool = unused.length > 0 ? unused : matchingPlayers;
    const bySpecies = pool.find((c) => {
      const stored = findStoredPokemonForEntry(c);
      return stored && stored.speciesId === pokemon.speciesId;
    });
    return bySpecies ?? pool[0] ?? null;
  };

  if (pokemon.isWild) {
    return checkWildOrNpc() ?? checkPlayers();
  }
  return checkPlayers() ?? checkWildOrNpc();
}

/**
 * Aggiorna uno o più PokemonInstance nel solo dominio proprietario dichiarato
 * (`players[pid].team` per entry `player`, oppure `wildRoster` + `npcRoster[].team`
 * per entry `wild_or_npc`), impedendo overwrite cross-owner su `instanceId` omonimi.
 */
export function syncPokemonsAcrossRoomDoc(
  roomDoc: RoomDocument,
  updatedEntries: readonly ScopedPokemonSyncEntry[],
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  players: Record<string, RoomPlayerEntry>;
  wildRoster: PokemonInstance[];
  npcRoster: NpcTrainer[];
  dirtyPlayerIds: string[];
  wildDirty: boolean;
  npcDirty: boolean;
  firestoreFields: Record<string, unknown>;
} {
  const playerUpdatesByPid = new Map<string, Map<string, PokemonInstance>>();
  const wildOrNpcById = new Map<string, PokemonInstance>();

  for (const entry of updatedEntries) {
    if (
      !entry ||
      !entry.pokemon ||
      typeof entry.pokemon.instanceId !== 'string' ||
      entry.pokemon.instanceId.length === 0
    ) {
      continue;
    }
    if (entry.ownerKind === 'player') {
      if (
        typeof entry.playerId !== 'string' ||
        entry.playerId.length === 0 ||
        entry.playerId === 'wild' ||
        entry.playerId === 'npc' ||
        entry.playerId === 'trainer'
      ) {
        continue;
      }
      let perPlayer = playerUpdatesByPid.get(entry.playerId);
      if (!perPlayer) {
        perPlayer = new Map<string, PokemonInstance>();
        playerUpdatesByPid.set(entry.playerId, perPlayer);
      }
      perPlayer.set(entry.pokemon.instanceId, entry.pokemon);
    } else if (entry.ownerKind === 'wild_or_npc') {
      wildOrNpcById.set(entry.pokemon.instanceId, entry.pokemon);
    }
  }

  const players: Record<string, RoomPlayerEntry> = { ...(roomDoc.players ?? {}) };
  let wildRoster: PokemonInstance[] = Array.isArray(roomDoc.wildRoster)
    ? [...roomDoc.wildRoster]
    : [];
  let npcRoster: NpcTrainer[] = Array.isArray(roomDoc.npcRoster)
    ? roomDoc.npcRoster.map((n) => ({ ...n, team: [...(n.team ?? [])] }))
    : [];

  const dirtyPlayerIds: string[] = [];
  let wildDirty = false;
  let npcDirty = false;
  const firestoreFields: Record<string, unknown> = {};

  if (playerUpdatesByPid.size === 0 && wildOrNpcById.size === 0) {
    return {
      players,
      wildRoster,
      npcRoster,
      dirtyPlayerIds,
      wildDirty,
      npcDirty,
      firestoreFields,
    };
  }

  for (const [pid, byId] of playerUpdatesByPid.entries()) {
    if (!Object.prototype.hasOwnProperty.call(players, pid)) continue;
    const entry = players[pid];
    if (!entry) continue;
    const team = Array.isArray(entry.team) ? entry.team : [];
    let changed = false;
    const nextTeam = team.map((member) => {
      const replacement = byId.get(member.instanceId);
      if (!replacement) return member;
      changed = true;
      return clampPokemonCombatVitals(member, replacement);
    });
    if (changed) {
      const nextEntry: RoomPlayerEntry = {
        ...entry,
        team: nextTeam,
        updatedAt: now,
        lastPatchId: patchId,
      };
      players[pid] = nextEntry;
      dirtyPlayerIds.push(pid);
      firestoreFields[`players.${pid}.team`] = nextTeam;
      firestoreFields[`players.${pid}.updatedAt`] = now;
      firestoreFields[`players.${pid}.lastPatchId`] = patchId;
    }
  }

  if (wildOrNpcById.size > 0) {
    wildRoster = wildRoster.map((w) => {
      const replacement = wildOrNpcById.get(w.instanceId);
      if (!replacement) return w;
      wildDirty = true;
      return clampPokemonCombatVitals(w, replacement);
    });
    if (wildDirty) {
      firestoreFields.wildRoster = wildRoster;
    }

    npcRoster = npcRoster.map((npc) => {
      let changed = false;
      const nextTeam = (npc.team ?? []).map((member) => {
        const replacement = wildOrNpcById.get(member.instanceId);
        if (!replacement) return member;
        changed = true;
        return clampPokemonCombatVitals(member, replacement);
      });
      if (changed) {
        npcDirty = true;
        return { ...npc, team: nextTeam };
      }
      return npc;
    });
    if (npcDirty) {
      firestoreFields.npcRoster = npcRoster;
    }
  }

  return {
    players,
    wildRoster,
    npcRoster,
    dirtyPlayerIds,
    wildDirty,
    npcDirty,
    firestoreFields,
  };
}
