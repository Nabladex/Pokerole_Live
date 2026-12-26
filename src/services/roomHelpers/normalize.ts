import { RANK_CONFIGS } from '../../engine/rankConfigs';
import {
  TRAINER_AGE_CONFIGS,
  TRAINER_SKILL_LABELS_IT,
  normalizePokedexTracker,
  sanitizeOpenPotionUnits,
} from '../../engine/trainerNormalize';
import { normalizeSceneClock } from '../../engine/sceneClock';
import { createDefaultTurnTracker } from '../../engine/turnTrackerDefaults';
import {
  MAX_AVATAR_DATA_URL_BYTES,
  sanitizeImageUrl,
} from '../../utils/mapImage';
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
  PokemonEgg,
  PokemonInstance,
  RankId,
  ScreenId,
  SocialAttributeKey,
  TargetRedirectionEffect,
  TargetRedirectionKind,
  TerrainId,
  TrainerAgeGroup,
  TrainerBadge,
  TrainerExtraSkill,
  TrainerMilestone,
  TrainerSkillKey,
  TurnTrackerState,
  WeatherId,
} from '../../types';
import { normalizeRoomMapState } from './map';
import {
  DEFAULT_MASTER_BATTLE_OPTIONS,
  MASTER_REQUEST_KIND_LABEL,
  VALID_BATTLE_FORMATS,
  VALID_EXTENDED_REACTION_CHOICES,
  VALID_OUT_OF_RANGE_ZONES,
  VALID_REACTION_CHOICES,
  VALID_REDIRECTION_KINDS,
  VALID_SCREEN_IDS,
  VALID_TERRAIN_IDS,
  VALID_WEATHER_IDS,
  createEmptyLiveBattle,
  generatePatchId,
  isPlainObject,
  parseCombatantRef,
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

  const safeWildRoster = Array.isArray(roomDoc.wildRoster)
    ? roomDoc.wildRoster
    : [];

  const parsed = parseCombatantRef(refId);
  if (parsed && parsed.ownerId !== 'wild') {
    const entry = roomDoc.players?.[parsed.ownerId];
    if (!entry) return null;
    const team = Array.isArray(entry.team) ? entry.team : [];
    let updatedPokemon: PokemonInstance | null = null;
    const nextTeam = team.map((p) => {
      if (p.instanceId !== parsed.instanceId) return p;
      updatedPokemon = updater(p);
      return updatedPokemon;
    });
    if (!updatedPokemon) return null;
    return buildPlayerPatchResult(entry, nextTeam, updatedPokemon);
  }

  if (parsed && parsed.ownerId === 'wild') {
    let updatedPokemon: PokemonInstance | null = null;
    const nextWild = safeWildRoster.map((w) => {
      if (w.instanceId !== parsed.instanceId) return w;
      updatedPokemon = updater(w);
      return updatedPokemon;
    });
    if (!updatedPokemon) {
      for (const npc of Array.isArray(roomDoc.npcRoster) ? roomDoc.npcRoster : []) {
        const npcTeam = Array.isArray(npc.team) ? npc.team : [];
        const npcMatch = npcTeam.find(
          (m) => m.instanceId === parsed.instanceId,
        );
        if (npcMatch) {
          const patched = updater(npcMatch);
          return buildWildPatchResult([...safeWildRoster, patched], patched);
        }
      }
      return null;
    }
    return buildWildPatchResult(nextWild, updatedPokemon);
  }

  // Fallback bare instanceId lookup if needed
  for (const entry of Object.values(roomDoc.players ?? {})) {
    const team = Array.isArray(entry.team) ? entry.team : [];
    const match = team.find((p) => p.instanceId === refId);
    if (match) {
      let updatedPokemon: PokemonInstance | null = null;
      const nextTeam = team.map((p) => {
        if (p.instanceId !== refId) return p;
        updatedPokemon = updater(p);
        return updatedPokemon;
      });
      if (!updatedPokemon) return null;
      return buildPlayerPatchResult(entry, nextTeam, updatedPokemon);
    }
  }

  const wildMatch = safeWildRoster.find((w) => w.instanceId === refId);
  if (wildMatch) {
    let updatedPokemon: PokemonInstance | null = null;
    const nextWild = safeWildRoster.map((w) => {
      if (w.instanceId !== refId) return w;
      updatedPokemon = updater(w);
      return updatedPokemon;
    });
    if (!updatedPokemon) return null;
    return buildWildPatchResult(nextWild, updatedPokemon);
  }

  // Fallback NPC roster lookup for legacy rooms where a deployed NPC Pokémon is missing from wildRoster
  const npcTargetId = parsed?.instanceId ?? refId;
  for (const npc of Array.isArray(roomDoc.npcRoster) ? roomDoc.npcRoster : []) {
    const npcTeam = Array.isArray(npc.team) ? npc.team : [];
    const npcMatch = npcTeam.find((m) => m.instanceId === npcTargetId);
    if (npcMatch) {
      const updatedPokemon = updater(npcMatch);
      return buildWildPatchResult(
        [...safeWildRoster, updatedPokemon],
        updatedPokemon,
      );
    }
  }

  return null;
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

function sanitizeNonNegativeFiniteInt(value: unknown, fallback = 0): number {
  const safeFallback =
    typeof fallback === 'number' && Number.isFinite(fallback)
      ? Math.max(0, Math.trunc(fallback))
      : 0;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return safeFallback;
  }
  return Math.max(0, Math.trunc(value));
}

const OPTIONAL_NON_NEGATIVE_POKEMON_INT_KEYS = [
  'lethalDamage',
  'substituteHp',
  'iceFaceHp',
  'trappedRounds',
  'tauntedRounds',
  'encoreRounds',
  'perishSongRounds',
  'leftoversHealedTotal',
  'battleHpHealedThisRound',
  'dynamaxExtraHp',
  'rareCandyUsedCount',
] as const;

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
        startedRound: Math.max(1, Math.floor(cm.startedRound)),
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
        startedRound: Math.max(1, Math.floor(oor.startedRound)),
      };
    }
  }

  const sanitizedOptionalCounters: Partial<PokemonInstance> = {};
  for (const key of OPTIONAL_NON_NEGATIVE_POKEMON_INT_KEYS) {
    if (safeRaw[key] !== undefined) {
      sanitizedOptionalCounters[key] = sanitizeNonNegativeFiniteInt(
        safeRaw[key],
        0,
      );
    }
  }

  return {
    ...safeRaw,
    currentHp: sanitizeNonNegativeFiniteInt(safeRaw.currentHp, 0),
    currentWill: sanitizeNonNegativeFiniteInt(safeRaw.currentWill, 0),
    trainingPoints: sanitizeNonNegativeFiniteInt(safeRaw.trainingPoints, 0),
    happiness: sanitizeNonNegativeFiniteInt(safeRaw.happiness, 0),
    loyalty: sanitizeNonNegativeFiniteInt(safeRaw.loyalty, 0),
    ...sanitizedOptionalCounters,
    chargingMove,
    outOfRange,
  };
}

export type PokemonWithOptionalCachedMaxVitals = PokemonInstance & {
  maxHp?: number;
  maxWill?: number;
};

const MAX_SPECIES_BASE_HP = 12;

export function resolvePokemonMaxHpBound(
  prev: PokemonWithOptionalCachedMaxVitals,
  next: PokemonWithOptionalCachedMaxVitals,
): number {
  if (typeof next.maxHp === 'number' && Number.isFinite(next.maxHp)) {
    return Math.max(0, Math.trunc(next.maxHp));
  }
  if (typeof prev.maxHp === 'number' && Number.isFinite(prev.maxHp)) {
    return Math.max(0, Math.trunc(prev.maxHp));
  }
  const rankCfg = RANK_CONFIGS[next.rank] ?? RANK_CONFIGS[prev.rank];
  const flatBonus = rankCfg?.flatStatBonus ?? 0;
  const rawVitality =
    next.transformedState?.originalAttributes?.vitality ??
    next.attributes?.vitality ??
    prev.attributes?.vitality ??
    0;
  const vitality =
    typeof rawVitality === 'number' && Number.isFinite(rawVitality)
      ? Math.max(0, Math.trunc(rawVitality))
      : 0;
  const alphaHpBonus = next.isAlpha ? 2 : 0;
  const vitaminHpBonus =
    typeof next.vitaminHpBonus === 'number' && Number.isFinite(next.vitaminHpBonus)
      ? Math.trunc(next.vitaminHpBonus)
      : 0;
  const dynamaxExtraHp =
    typeof next.dynamaxExtraHp === 'number' && Number.isFinite(next.dynamaxExtraHp)
      ? Math.max(0, Math.trunc(next.dynamaxExtraHp))
      : 0;
  const derivedUpperBound = Math.max(
    0,
    MAX_SPECIES_BASE_HP +
      vitality +
      alphaHpBonus +
      vitaminHpBonus +
      flatBonus +
      dynamaxExtraHp,
  );
  const prevHp =
    typeof prev.currentHp === 'number' && Number.isFinite(prev.currentHp)
      ? Math.max(0, Math.trunc(prev.currentHp))
      : 0;
  return Math.max(derivedUpperBound, prevHp);
}

export function resolvePokemonMaxWillBound(
  prev: PokemonWithOptionalCachedMaxVitals,
  next: PokemonWithOptionalCachedMaxVitals,
): number {
  if (typeof next.maxWill === 'number' && Number.isFinite(next.maxWill)) {
    return Math.max(0, Math.trunc(next.maxWill));
  }
  if (typeof prev.maxWill === 'number' && Number.isFinite(prev.maxWill)) {
    return Math.max(0, Math.trunc(prev.maxWill));
  }
  const rankCfg = RANK_CONFIGS[next.rank] ?? RANK_CONFIGS[prev.rank];
  const flatBonus = rankCfg?.flatStatBonus ?? 0;
  const rawInsight = next.attributes?.insight ?? prev.attributes?.insight ?? 0;
  const insight =
    typeof rawInsight === 'number' && Number.isFinite(rawInsight)
      ? Math.max(0, Math.trunc(rawInsight))
      : 0;
  const vitaminWillBonus =
    typeof next.vitaminWillBonus === 'number' &&
    Number.isFinite(next.vitaminWillBonus)
      ? Math.trunc(next.vitaminWillBonus)
      : 0;
  const abilityId = (next.volatileAbilityId ?? next.abilityId ?? '').toLowerCase();
  const innerFocusWillBonus =
    abilityId === 'forza-interiore' ||
    abilityId === 'inner-focus' ||
    abilityId === 'fuocodentro'
      ? 1
      : 0;
  return Math.max(
    0,
    insight + 3 + flatBonus + vitaminWillBonus + innerFocusWillBonus,
  );
}

export function clampPokemonCombatVitals(
  prev: PokemonInstance,
  next: PokemonInstance,
): PokemonInstance {
  const maxHp = resolvePokemonMaxHpBound(
    prev as PokemonWithOptionalCachedMaxVitals,
    next as PokemonWithOptionalCachedMaxVitals,
  );
  const maxWill = resolvePokemonMaxWillBound(
    prev as PokemonWithOptionalCachedMaxVitals,
    next as PokemonWithOptionalCachedMaxVitals,
  );

  const rawHp =
    typeof next.currentHp === 'number' && Number.isFinite(next.currentHp)
      ? Math.trunc(next.currentHp)
      : typeof prev.currentHp === 'number' && Number.isFinite(prev.currentHp)
        ? Math.trunc(prev.currentHp)
        : 0;
  const clampedHp = Math.min(maxHp, Math.max(0, rawHp));

  const rawWill =
    typeof next.currentWill === 'number' && Number.isFinite(next.currentWill)
      ? Math.trunc(next.currentWill)
      : typeof prev.currentWill === 'number' && Number.isFinite(prev.currentWill)
        ? Math.trunc(prev.currentWill)
        : 0;
  const clampedWill = Math.min(maxWill, Math.max(0, rawWill));

  return normalizePokemonInstance({
    ...next,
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
  const statBoost =
    p.statBoost && typeof p.statBoost === 'object' ? p.statBoost : undefined;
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
  const initiativeTieBreaker =
    typeof e.initiativeTieBreaker === 'number' &&
    Number.isFinite(e.initiativeTieBreaker)
      ? e.initiativeTieBreaker
      : undefined;
  return {
    refId: e.refId,
    ...(ownerId !== undefined ? { ownerId } : {}),
    displayName:
      typeof e.displayName === 'string' && e.displayName.length > 0
        ? e.displayName
        : e.refId,
    side: e.side === 'foes' ? 'foes' : 'players',
    baseInitiative:
      typeof e.baseInitiative === 'number' && Number.isFinite(e.baseInitiative)
        ? e.baseInitiative
        : 0,
    initiativeDie:
      typeof e.initiativeDie === 'number' && Number.isFinite(e.initiativeDie)
        ? e.initiativeDie
        : 1,
    initiativeTotal:
      typeof e.initiativeTotal === 'number' && Number.isFinite(e.initiativeTotal)
        ? e.initiativeTotal
        : 1,
    actionsUsed:
      typeof e.actionsUsed === 'number' && Number.isFinite(e.actionsUsed)
        ? Math.max(0, Math.floor(e.actionsUsed))
        : 0,
    switchesUsedThisRound:
      typeof e.switchesUsedThisRound === 'number' &&
      Number.isFinite(e.switchesUsedThisRound)
        ? Math.max(0, Math.floor(e.switchesUsedThisRound))
        : 0,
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
  const base = createDefaultTurnTracker(fallbackRound);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<TurnTrackerState>;
  const entries = Array.isArray(r.entries)
    ? r.entries
        .map(normalizeTurnEntry)
        .filter((e): e is CombatantTurnEntry => e !== null)
    : [];
  const round =
    typeof r.round === 'number' && Number.isFinite(r.round) && r.round >= 1
      ? Math.floor(r.round)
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
      typeof e.round !== 'number' ||
      !Number.isFinite(e.round)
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
  if (
    typeof raw.weatherRoundsLeft === 'number' &&
    Number.isFinite(raw.weatherRoundsLeft) &&
    raw.weatherRoundsLeft >= 0
  ) {
    normalized.weatherRoundsLeft = Math.floor(raw.weatherRoundsLeft);
  } else {
    delete normalized.weatherRoundsLeft;
  }
  if (
    typeof raw.terrainRoundsLeft === 'number' &&
    Number.isFinite(raw.terrainRoundsLeft) &&
    raw.terrainRoundsLeft >= 0
  ) {
    normalized.terrainRoundsLeft = Math.floor(raw.terrainRoundsLeft);
  } else {
    delete normalized.terrainRoundsLeft;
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
          typeof val === 'number' &&
          Number.isFinite(val) &&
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
  return normalized;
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
  const reactionDamageReduction =
    typeof r.reactionDamageReduction === 'number' &&
    Number.isFinite(r.reactionDamageReduction)
      ? Math.max(0, r.reactionDamageReduction)
      : undefined;
  const clashDamageToAttacker =
    typeof r.clashDamageToAttacker === 'number' &&
    Number.isFinite(r.clashDamageToAttacker)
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
    accuracySuccesses:
      typeof r.accuracySuccesses === 'number' &&
      Number.isFinite(r.accuracySuccesses)
        ? Math.max(0, Math.floor(r.accuracySuccesses))
        : 0,
    isNeverMiss: Boolean(r.isNeverMiss),
    status:
      r.status === 'resolved' || r.status === 'dismissed'
        ? r.status
        : 'pending',
    ...(resolvedChoice !== undefined ? { resolvedChoice } : {}),
    ...(resolvedSummary !== undefined ? { resolvedSummary } : {}),
    createdAt:
      typeof r.createdAt === 'number' && Number.isFinite(r.createdAt)
        ? r.createdAt
        : 0,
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
  const round = sanitizePositiveInt(raw.round, 1);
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
    attackerActionNumber: sanitizePositiveInt(raw.attackerActionNumber, 1),
    defenderActionNumber: sanitizePositiveInt(raw.defenderActionNumber, 1),
    attackerModifiers: raw.attackerModifiers ?? {},
    defenderModifiers: raw.defenderModifiers ?? {},
    attackerModifierChannels: raw.attackerModifierChannels ?? {},
    defenderModifierChannels: raw.defenderModifierChannels ?? {},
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
        .map(normalizePokemonInstance)
    : [];
}

export function normalizeNpcRoster(raw: unknown): NpcTrainer[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((npc): npc is NpcTrainer => isPlainObject(npc))
    .map((npc) => {
      const { avatarUrl: rawAvatarUrl, ...rest } = npc;
      const sanitizedAvatarUrl = sanitizeImageUrl(rawAvatarUrl, {
        allowExternalHttps: false,
        maxDataUrlBytes: MAX_AVATAR_DATA_URL_BYTES,
      });
      return {
        ...rest,
        ...(sanitizedAvatarUrl ? { avatarUrl: sanitizedAvatarUrl } : {}),
        team: Array.isArray(npc.team)
          ? npc.team
              .filter((member): member is PokemonInstance => isPlainObject(member))
              .map(normalizePokemonInstance)
          : [],
      };
    });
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
  if (typeof raw.ageGroup === 'string' && raw.ageGroup in TRAINER_AGE_CONFIGS) {
    sheet.ageGroup = raw.ageGroup as TrainerAgeGroup;
  }
  if (typeof raw.nature === 'string') {
    sheet.nature = raw.nature;
  }
  if (typeof raw.currentHp === 'number' && Number.isFinite(raw.currentHp)) {
    sheet.currentHp = Math.max(0, Math.floor(raw.currentHp));
  }
  if (typeof raw.currentWill === 'number' && Number.isFinite(raw.currentWill)) {
    sheet.currentWill = Math.max(0, Math.floor(raw.currentWill));
  }
  if (Array.isArray(raw.statuses)) {
    sheet.statuses = raw.statuses
      .filter((s): s is ActiveStatus => isPlainObject(s) && typeof s.id === 'string')
      .map((s) => ({
        id: s.id,
        roundsElapsed:
          typeof s.roundsElapsed === 'number' && Number.isFinite(s.roundsElapsed)
            ? Math.max(0, Math.floor(s.roundsElapsed))
            : 0,
        treatmentSuccesses:
          typeof s.treatmentSuccesses === 'number' &&
          Number.isFinite(s.treatmentSuccesses)
            ? Math.max(0, Math.floor(s.treatmentSuccesses))
            : 0,
        ...(typeof s.iceBlockHp === 'number' && Number.isFinite(s.iceBlockHp)
          ? { iceBlockHp: Math.max(0, Math.floor(s.iceBlockHp)) }
          : {}),
        ...(typeof s.disabledMoveId === 'string' && s.disabledMoveId.length > 0
          ? { disabledMoveId: s.disabledMoveId }
          : {}),
      }));
  }
  if (typeof raw.strength === 'number' && Number.isFinite(raw.strength)) {
    sheet.strength = Math.max(1, Math.floor(raw.strength));
  }
  if (typeof raw.dexterity === 'number' && Number.isFinite(raw.dexterity)) {
    sheet.dexterity = Math.max(1, Math.floor(raw.dexterity));
  }
  if (typeof raw.vitality === 'number' && Number.isFinite(raw.vitality)) {
    sheet.vitality = Math.max(1, Math.floor(raw.vitality));
  }
  if (typeof raw.insight === 'number' && Number.isFinite(raw.insight)) {
    sheet.insight = Math.max(1, Math.floor(raw.insight));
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
      const v = social[key];
      if (typeof v === 'number' && Number.isFinite(v)) {
        normalizedSocial[key] = Math.max(1, Math.floor(v));
      }
    }
    sheet.socialAttributes = normalizedSocial;
  }
  if (isPlainObject(raw.skills)) {
    const rawSkills = raw.skills as Record<string, unknown>;
    const normalizedSkills: Partial<Record<TrainerSkillKey, number>> = {};
    for (const [k, v] of Object.entries(rawSkills)) {
      if (
        k in TRAINER_SKILL_LABELS_IT &&
        typeof v === 'number' &&
        Number.isFinite(v)
      ) {
        normalizedSkills[k as TrainerSkillKey] = Math.min(
          5,
          Math.max(0, Math.floor(v)),
        );
      }
    }
    sheet.skills = normalizedSkills;
  }
  if (typeof raw.throwSkill === 'number' && Number.isFinite(raw.throwSkill)) {
    sheet.throwSkill = Math.min(5, Math.max(0, Math.floor(raw.throwSkill)));
  }
  if (Array.isArray(raw.extraSkills)) {
    sheet.extraSkills = raw.extraSkills
      .filter(
        (es): es is TrainerExtraSkill =>
          isPlainObject(es) &&
          typeof es.id === 'string' &&
          typeof es.name === 'string' &&
          typeof es.value === 'number' &&
          Number.isFinite(es.value),
      )
      .map((es) => ({
        id: es.id,
        name: es.name,
        value: Math.min(5, Math.max(0, Math.floor(es.value))),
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

  return sheet;
}

const DANGEROUS_INVENTORY_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function normalizePlayerInventory(raw: unknown): Record<string, number> | undefined {
  if (!isPlainObject(raw)) return undefined;
  const result: Record<string, number> = {};
  for (const [itemId, qty] of Object.entries(raw)) {
    if (DANGEROUS_INVENTORY_KEYS.has(itemId) || itemId.trim().length === 0) continue;
    if (typeof qty === 'number' && Number.isFinite(qty)) {
      result[itemId] = Math.max(0, Math.floor(qty));
    }
  }
  return result;
}

export function normalizeRoomPlayerEntry(entry: Partial<RoomPlayerEntry>): RoomPlayerEntry {
  const safeEntry: Partial<RoomPlayerEntry> = isPlainObject(entry) ? entry : {};
  const pokedex = normalizePokedexTracker(safeEntry.pokedex);
  const eggs = Array.isArray(safeEntry.eggs)
    ? safeEntry.eggs.filter((egg): egg is PokemonEgg => isPlainObject(egg))
    : [];
  const ribbons = Array.isArray(safeEntry.ribbons)
    ? safeEntry.ribbons.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
    : [];
  const badgeList = Array.isArray(safeEntry.badgeList)
    ? safeEntry.badgeList.filter(
        (b): b is TrainerBadge =>
          isPlainObject(b) && typeof b.name === 'string' && b.name.trim().length > 0,
      )
    : [];
  const badges = Math.max(
    typeof safeEntry.badges === 'number' && Number.isFinite(safeEntry.badges)
      ? Math.max(0, Math.floor(safeEntry.badges))
      : 0,
    badgeList.length,
  );
  const money =
    typeof safeEntry.money === 'number' && Number.isFinite(safeEntry.money)
      ? Math.max(0, Math.floor(safeEntry.money))
      : undefined;
  const inventory = normalizePlayerInventory(safeEntry.inventory);
  const openPotionUnits = sanitizeOpenPotionUnits(safeEntry.openPotionUnits);
  const megaCharges =
    typeof safeEntry.megaCharges === 'number' && Number.isFinite(safeEntry.megaCharges)
      ? Math.max(0, Math.floor(safeEntry.megaCharges))
      : undefined;
  const trainerSheet = normalizeRoomPlayerTrainerSheet(safeEntry.trainerSheet);
  const role: RoomRole = safeEntry.role === 'master' ? 'master' : 'player';
  return {
    playerId: typeof safeEntry.playerId === 'string' ? safeEntry.playerId : '',
    ...(typeof safeEntry.authUid === 'string' && safeEntry.authUid.length > 0
      ? { authUid: safeEntry.authUid }
      : {}),
    trainerName: typeof safeEntry.trainerName === 'string' ? safeEntry.trainerName : '',
    trainerRank:
      typeof safeEntry.trainerRank === 'string'
        ? (safeEntry.trainerRank as RankId)
        : 'starter',
    role,
    team: Array.isArray(safeEntry.team)
      ? safeEntry.team
          .filter((member): member is PokemonInstance => isPlainObject(member))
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
    joinedAt:
      typeof safeEntry.joinedAt === 'number' && Number.isFinite(safeEntry.joinedAt)
        ? safeEntry.joinedAt
        : 0,
    updatedAt:
      typeof safeEntry.updatedAt === 'number' && Number.isFinite(safeEntry.updatedAt)
        ? safeEntry.updatedAt
        : 0,
    lastPatchId: typeof safeEntry.lastPatchId === 'string' ? safeEntry.lastPatchId : '',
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
    timestamp:
      typeof raw.timestamp === 'number' && Number.isFinite(raw.timestamp)
        ? raw.timestamp
        : 0,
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
    ...(typeof ec.maxRounds === 'number' && Number.isFinite(ec.maxRounds)
      ? { maxRounds: Math.max(1, Math.floor(ec.maxRounds)) }
      : {}),
    currentRound: normalizeFiniteInt(ec.currentRound, 1, 1),
    status,
    contributions,
    createdAt:
      typeof ec.createdAt === 'number' && Number.isFinite(ec.createdAt)
        ? ec.createdAt
        : 0,
    ...(typeof ec.closedAt === 'number' && Number.isFinite(ec.closedAt)
      ? { closedAt: ec.closedAt }
      : {}),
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
    tough: normalizeFiniteInt(rawSocial.tough, 1, 1),
    cool: normalizeFiniteInt(rawSocial.cool, 1, 1),
    beauty: normalizeFiniteInt(rawSocial.beauty, 1, 1),
    cute: normalizeFiniteInt(rawSocial.cute, 1, 1),
    clever: normalizeFiniteInt(rawSocial.clever, 1, 1),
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
    performSkill: normalizeFiniteInt(raw.performSkill, 0, 0),
    introScore:
      typeof raw.introScore === 'number' && Number.isFinite(raw.introScore)
        ? raw.introScore
        : 0,
    ...(typeof raw.introCompleted === 'boolean'
      ? { introCompleted: raw.introCompleted }
      : {}),
    appealScore:
      typeof raw.appealScore === 'number' && Number.isFinite(raw.appealScore)
        ? raw.appealScore
        : 0,
    totalScore:
      typeof raw.totalScore === 'number' && Number.isFinite(raw.totalScore)
        ? raw.totalScore
        : 0,
    ...(typeof raw.lastMoveId === 'string' ? { lastMoveId: raw.lastMoveId } : {}),
    ...(typeof raw.isJammed === 'boolean' ? { isJammed: raw.isJammed } : {}),
  };
}

function normalizeContestAppeal(
  raw: Record<string, unknown>,
  fallbackCategory: ContestCategory,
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
    round: normalizeFiniteInt(raw.round, 1, 1),
    participantId:
      typeof raw.participantId === 'string' ? raw.participantId : '',
    moveId: typeof raw.moveId === 'string' ? raw.moveId : '',
    moveName: typeof raw.moveName === 'string' ? raw.moveName : '',
    moveCategory,
    dicePool: normalizeFiniteInt(raw.dicePool, 0, 0),
    successes: normalizeFiniteInt(raw.successes, 0, 0),
    jamApplied: normalizeFiniteInt(raw.jamApplied, 0, 0),
    hypeBefore:
      typeof raw.hypeBefore === 'number' && Number.isFinite(raw.hypeBefore)
        ? raw.hypeBefore
        : 0,
    hypeAfter:
      typeof raw.hypeAfter === 'number' && Number.isFinite(raw.hypeAfter)
        ? raw.hypeAfter
        : 0,
    crowdBonus:
      typeof raw.crowdBonus === 'number' && Number.isFinite(raw.crowdBonus)
        ? raw.crowdBonus
        : 0,
    repeatPenalty: Boolean(raw.repeatPenalty),
    totalPoints:
      typeof raw.totalPoints === 'number' && Number.isFinite(raw.totalPoints)
        ? raw.totalPoints
        : 0,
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
  const participants: ContestParticipant[] = Array.isArray(c.participants)
    ? c.participants
        .filter((p): p is Record<string, unknown> => isPlainObject(p))
        .map((p, idx) => normalizeContestParticipant(p, idx))
    : [];
  const appeals: ContestAppealEntry[] = Array.isArray(c.appeals)
    ? c.appeals
        .filter((a): a is Record<string, unknown> => isPlainObject(a))
        .map((a, idx) => normalizeContestAppeal(a, category, idx))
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
    currentRound: normalizeFiniteInt(c.currentRound, 1, 1),
    maxRounds: normalizeFiniteInt(c.maxRounds, 3, 1),
    crowdHype:
      typeof c.crowdHype === 'number' && Number.isFinite(c.crowdHype)
        ? c.crowdHype
        : 0,
    participants,
    activeTurnIndex: normalizeFiniteInt(c.activeTurnIndex, 0, 0),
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
    updatedAt:
      typeof c.updatedAt === 'number' && Number.isFinite(c.updatedAt)
        ? c.updatedAt
        : 0,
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
    const normalizedCapture = {
      ...(rawCapture as unknown as NonNullable<RoomLiveBattleState['captureResult']>),
    };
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
  const extraDice =
    typeof rawRecord.extraDice === 'number' && Number.isFinite(rawRecord.extraDice)
      ? Math.trunc(rawRecord.extraDice)
      : 0;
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
    shieldActive:
      typeof rawRecord.shieldActive === 'boolean'
        ? rawRecord.shieldActive
        : false,
    extraDice,
    sceneIgnoredPain: normalizeNumberMap(rawRecord.sceneIgnoredPain),
    attackerInit: isPlainObject(rawRecord.attackerInit)
      ? (rawRecord.attackerInit as unknown as NonNullable<
          RoomLiveBattleState['attackerInit']
        >)
      : null,
    defenderInit: isPlainObject(rawRecord.defenderInit)
      ? (rawRecord.defenderInit as unknown as NonNullable<
          RoomLiveBattleState['defenderInit']
        >)
      : null,
    accuracyResult: isPlainObject(rawRecord.accuracyResult)
      ? (rawRecord.accuracyResult as unknown as NonNullable<
          RoomLiveBattleState['accuracyResult']
        >)
      : null,
    reactionResult: isPlainObject(rawRecord.reactionResult)
      ? (rawRecord.reactionResult as unknown as NonNullable<
          RoomLiveBattleState['reactionResult']
        >)
      : null,
    damageResult: isPlainObject(rawRecord.damageResult)
      ? (rawRecord.damageResult as unknown as NonNullable<
          RoomLiveBattleState['damageResult']
        >)
      : null,
    damageApplied,
    effectsApplied,
    hitResolved,
    throwRollResult: isPlainObject(rawRecord.throwRollResult)
      ? (rawRecord.throwRollResult as unknown as NonNullable<
          RoomLiveBattleState['throwRollResult']
        >)
      : null,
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

export function normalizeRoomDocument(doc: RoomDocument): RoomDocument {
  const safeDoc: RoomDocument = isPlainObject(doc) ? doc : ({} as RoomDocument);
  const normalizedPlayers: Record<string, RoomPlayerEntry> = {};
  if (isPlainObject(safeDoc.players)) {
    for (const [pid, entry] of Object.entries(safeDoc.players)) {
      if (!isPlainObject(entry)) continue;
      const norm = normalizeRoomPlayerEntry(entry as unknown as RoomPlayerEntry);
      normalizedPlayers[pid] = {
        ...norm,
        playerId: norm.playerId || pid,
      };
    }
  }
  return {
    ...safeDoc,
    ...(typeof safeDoc.masterUid === 'string' && safeDoc.masterUid.length > 0
      ? { masterUid: safeDoc.masterUid }
      : {}),
    arena: normalizeArenaState(safeDoc.arena),
    liveBattle: normalizeLiveBattleState(safeDoc.liveBattle),
    wildRoster: Array.isArray(safeDoc.wildRoster)
      ? safeDoc.wildRoster
          .filter((item): item is PokemonInstance => isPlainObject(item))
          .map(normalizePokemonInstance)
      : [],
    ...(safeDoc.npcRoster !== undefined
      ? { npcRoster: normalizeNpcRoster(safeDoc.npcRoster) }
      : {}),
    ...(safeDoc.masterRequest !== undefined
      ? { masterRequest: normalizeMasterRequest(safeDoc.masterRequest) }
      : {}),
    players: normalizedPlayers,
    extendedCheck: normalizeExtendedCheckState(safeDoc.extendedCheck),
    campaignJournal: normalizeCampaignJournalState(safeDoc.campaignJournal),
    activeContest: normalizeContestState(safeDoc.activeContest),
    lastNewDayReport: (() => {
      const normalizedReport = normalizeManualNewDayReport(
        safeDoc.lastNewDayReport,
      );
      if (!normalizedReport) return null;
      const rawReport = safeDoc.lastNewDayReport as unknown as Record<
        string,
        unknown
      >;
      if (isPlainObject(rawReport.trainerOutcomesByPlayer)) {
        const trainerOutcomesByPlayer: Record<
          string,
          ManualNewDayTrainerOutcome
        > = {};
        for (const [pid, outcome] of Object.entries(
          rawReport.trainerOutcomesByPlayer,
        )) {
          if (isPlainObject(outcome)) {
            trainerOutcomesByPlayer[pid] =
              normalizeManualNewDayTrainerOutcome(outcome);
          }
        }
        return {
          ...normalizedReport,
          trainerOutcomesByPlayer,
        } as RoomManualNewDayReport;
      }
      return normalizedReport as RoomManualNewDayReport;
    })(),
    ...(safeDoc.sceneClock !== undefined
      ? { sceneClock: normalizeSceneClock(safeDoc.sceneClock) }
      : {}),
    ...(safeDoc.mapState !== undefined
      ? { mapState: normalizeRoomMapState(safeDoc.mapState) }
      : {}),
  };
}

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

/**
 * Aggiorna uno o più PokemonInstance ovunque compaiano in RoomDocument:
 * `players[pid].team`, `wildRoster` e `npcRoster[].team`, mantenendo coerenti
 * eventuali copie omonime per `instanceId` tra `npcRoster` e `wildRoster`.
 */
export function syncPokemonsAcrossRoomDoc(
  roomDoc: RoomDocument,
  updatedPokemons: readonly PokemonInstance[],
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
  const byId = new Map<string, PokemonInstance>();
  for (const p of updatedPokemons) {
    if (p && typeof p.instanceId === 'string' && p.instanceId.length > 0) {
      byId.set(p.instanceId, p);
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

  if (byId.size === 0) {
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

  for (const [pid, entry] of Object.entries(players)) {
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

  wildRoster = wildRoster.map((w) => {
    const replacement = byId.get(w.instanceId);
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
      const replacement = byId.get(member.instanceId);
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
