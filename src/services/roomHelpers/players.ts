import {
  POKEBALL_CONFIGS,
  resolveCaptureWorkflow,
  type CaptureAttemptResult,
} from '../../engine/capture';
import { executePokemonSwap } from '../../engine/encounters';
import { getInventoryCount, type GroupRewardPayload } from '../../engine/items';
import {
  markSpeciesCaught,
  normalizePokedexTracker,
  normalizeTrainer,
} from '../../engine/trainer';
import {
  getNextActionNumberForEntry,
  recordCombatantAction,
  removeCombatantFromTracker,
} from '../../engine/turnTracker';
import {
  resolveBattleSides,
  syncBattlefieldSides,
} from '../../engine/multiBattle';
import {
  deriveCaptureFlagsFromSceneClock,
  runPartyRest,
} from '../../engine/outOfCombat';
import type {
  ArenaState,
  CombatLogEntry,
  DefenseRuleMode,
  GroupRestMode,
  PokeBallId,
  PokemonInstance,
  PokemonSpecies,
} from '../../types';
import { recordBallFetchInArena } from './combat';
import {
  cleanPokemonOnSwitchOut,
} from './combatAbilities';
import {
  isActiveArenaCombatantRefInRoomDoc,
  isBattleActiveInRoomDoc,
  isPlayerActiveBattleParticipantInRoomDoc,
  isPokemonOwnedByPlayerInRoomDoc,
} from './combatValidation';
import {
  normalizeArenaState,
  normalizeBattlefieldState,
  normalizePcBox,
  normalizePokemonInstance,
  normalizeRoomDocument,
  normalizeTurnTracker,
} from './normalize';
import {
  ARENA_DEPLOYED_GUARD_ERROR,
  DEFAULT_ROOM_PLAYER_MONEY,
  MAX_ACTIVE_TEAM_SIZE,
  PLAYER_BOUNDS,
  buildRoomCombatants,
  buildSyntheticTrainerFromRoomPlayer,
  buildUniquePokemonInstanceId,
  clampNonNegativeBoundedInt,
  extractTrainerSheetFromTrainer,
  generatePatchId,
  isSafeRecordKey,
  makeCombatantRef,
  makeLocalLogEntry,
  parseCombatantRef,
  sanitizeFiniteInt,
  stripUndefined,
  type RoomDocument,
  type RoomPlayerEntry,
} from './shared';

export type CaughtPokemonDestination = 'added_to_team' | 'sent_to_pc';

export function addCaughtOrObtainedPokemonToLists(
  team: PokemonInstance[],
  pcBox: PokemonInstance[],
  pokemon: PokemonInstance,
): {
  ok: boolean;
  reason?: string;
  destination: CaughtPokemonDestination;
  team: PokemonInstance[];
  pcBox: PokemonInstance[];
} {
  if (team.length < MAX_ACTIVE_TEAM_SIZE) {
    return {
      ok: true,
      destination: 'added_to_team',
      team: [...team, pokemon],
      pcBox,
    };
  }
  if (pcBox.length >= PLAYER_BOUNDS.pcBox) {
    return {
      ok: false,
      reason: `Box PC pieno (limite: ${PLAYER_BOUNDS.pcBox} Pokémon).`,
      destination: 'sent_to_pc',
      team,
      pcBox,
    };
  }
  return {
    ok: true,
    destination: 'sent_to_pc',
    team,
    pcBox: [pokemon, ...pcBox],
  };
}

export function depositPokemonToPcBox(
  team: PokemonInstance[],
  pcBox: PokemonInstance[],
  instanceId: string,
): {
  ok: boolean;
  reason?: string;
  team: PokemonInstance[];
  pcBox: PokemonInstance[];
} {
  if (team.length <= 1) {
    return {
      ok: false,
      reason:
        'Non puoi depositare l’ultimo Pokémon della squadra (almeno 1 deve restare attivo).',
      team,
      pcBox,
    };
  }
  if (pcBox.length >= PLAYER_BOUNDS.pcBox) {
    return {
      ok: false,
      reason: `Box PC pieno (limite: ${PLAYER_BOUNDS.pcBox} Pokémon).`,
      team,
      pcBox,
    };
  }
  const found = team.find((p) => p.instanceId === instanceId);
  if (!found) {
    return {
      ok: false,
      reason: 'Pokémon non trovato in squadra.',
      team,
      pcBox,
    };
  }
  return {
    ok: true,
    team: team.filter((p) => p.instanceId !== instanceId),
    pcBox: [found, ...pcBox],
  };
}

export function withdrawPokemonFromPcBox(
  team: PokemonInstance[],
  pcBox: PokemonInstance[],
  instanceId: string,
): {
  ok: boolean;
  reason?: string;
  team: PokemonInstance[];
  pcBox: PokemonInstance[];
} {
  if (team.length >= MAX_ACTIVE_TEAM_SIZE) {
    return {
      ok: false,
      reason:
        'Squadra al completo (max 6 Pokémon): deposita prima qualcuno nel Box.',
      team,
      pcBox,
    };
  }
  const found = pcBox.find((p) => p.instanceId === instanceId);
  if (!found) {
    return {
      ok: false,
      reason: 'Pokémon non trovato nel Box PC.',
      team,
      pcBox,
    };
  }
  return {
    ok: true,
    team: [...team, found],
    pcBox: pcBox.filter((p) => p.instanceId !== instanceId),
  };
}

export function swapTeamAndPcBoxPokemon(
  team: PokemonInstance[],
  pcBox: PokemonInstance[],
  teamInstanceId: string,
  pcBoxInstanceId: string,
): {
  ok: boolean;
  reason?: string;
  team: PokemonInstance[];
  pcBox: PokemonInstance[];
} {
  const teamIdx = team.findIndex((p) => p.instanceId === teamInstanceId);
  const pcIdx = pcBox.findIndex((p) => p.instanceId === pcBoxInstanceId);
  const fromTeam = teamIdx >= 0 ? team[teamIdx] : undefined;
  const fromPc = pcIdx >= 0 ? pcBox[pcIdx] : undefined;
  if (!fromTeam || !fromPc) {
    return {
      ok: false,
      reason: 'Seleziona un Pokémon dalla squadra e uno dal Box PC.',
      team,
      pcBox,
    };
  }
  const nextTeam = [...team];
  const nextPcBox = [...pcBox];
  nextTeam[teamIdx] = fromPc;
  nextPcBox[pcIdx] = fromTeam;
  return {
    ok: true,
    team: nextTeam,
    pcBox: nextPcBox,
  };
}

export function removePokemonFromPcBox(
  pcBox: PokemonInstance[],
  instanceId: string,
): PokemonInstance[] {
  return pcBox.filter((p) => p.instanceId !== instanceId);
}

export function updatePokemonInPcBox(
  pcBox: PokemonInstance[],
  instanceId: string,
  updater:
    | Partial<PokemonInstance>
    | ((prev: PokemonInstance) => PokemonInstance),
): PokemonInstance[] {
  return pcBox.map((p) => {
    if (p.instanceId !== instanceId) return p;
    const updated =
      typeof updater === 'function' ? updater(p) : { ...p, ...updater };
    return normalizePokemonInstance(updated);
  });
}

export function isPokemonDeployedInArena(
  arena: ArenaState | undefined,
  playerId: string,
  instanceId: string,
): boolean {
  if (!arena || !instanceId) return false;
  const fullRef = makeCombatantRef(playerId, instanceId);
  const matches = (ref: string | null | undefined): boolean =>
    ref === fullRef || ref === instanceId;

  if (matches(arena.attackerId) || matches(arena.defenderId)) {
    return true;
  }
  const bf = arena.battlefield;
  if (bf) {
    if (
      (Array.isArray(bf.allySideIds) && bf.allySideIds.some(matches)) ||
      (Array.isArray(bf.foeSideIds) && bf.foeSideIds.some(matches)) ||
      (Array.isArray(bf.extraAttackerIds) && bf.extraAttackerIds.some(matches)) ||
      (Array.isArray(bf.extraDefenderIds) && bf.extraDefenderIds.some(matches))
    ) {
      return true;
    }
  }
  if (
    arena.turnTracker &&
    Array.isArray(arena.turnTracker.entries) &&
    arena.turnTracker.entries.some((e) => matches(e.refId))
  ) {
    return true;
  }
  return false;
}

export function realignArenaAfterSwitchOut(params: {
  arena: ArenaState;
  playerId: string;
  outgoingInstanceId: string;
  replacement?: PokemonInstance;
}): ArenaState {
  const arena = normalizeArenaState(params.arena);
  const fullOutRef = makeCombatantRef(params.playerId, params.outgoingInstanceId);
  const matchesOut = (ref: string | null | undefined): boolean =>
    ref === fullOutRef || ref === params.outgoingInstanceId;

  const replacementRef = params.replacement
    ? makeCombatantRef(params.playerId, params.replacement.instanceId)
    : null;

  const replaceOrRemoveList = (list: string[] | undefined): string[] => {
    if (!Array.isArray(list)) return [];
    const mapped = replacementRef
      ? list.map((id) => (matchesOut(id) ? replacementRef : id))
      : list.filter((id) => !matchesOut(id));
    return Array.from(new Set(mapped));
  };

  let nextAttackerId = arena.attackerId;
  let nextDefenderId = arena.defenderId;
  let resetAttackerPrimary = false;
  let resetDefenderPrimary = false;

  if (matchesOut(nextAttackerId)) {
    nextAttackerId = replacementRef;
    resetAttackerPrimary = true;
  }
  if (matchesOut(nextDefenderId)) {
    nextDefenderId = replacementRef;
    resetDefenderPrimary = true;
  }

  let nextBattlefield = arena.battlefield;
  if (nextBattlefield) {
    const prevSides = resolveBattleSides(arena);
    const nextAllies = replaceOrRemoveList(prevSides.allySideIds);
    const nextFoes = replaceOrRemoveList(prevSides.foeSideIds);
    const nextExtraAtk = replaceOrRemoveList(nextBattlefield.extraAttackerIds);
    const nextExtraDef = replaceOrRemoveList(nextBattlefield.extraDefenderIds);
    const nextSelected = replaceOrRemoveList(nextBattlefield.selectedTargetIds);
    const nextRedirections = (nextBattlefield.activeRedirections ?? []).filter(
      (r) => !matchesOut(r.refId),
    );
    const synced = syncBattlefieldSides(
      {
        ...nextBattlefield,
        extraAttackerIds: nextExtraAtk,
        extraDefenderIds: nextExtraDef,
        selectedTargetIds: nextSelected,
        activeRedirections: nextRedirections,
      },
      nextAllies,
      nextFoes,
      prevSides.format,
    );
    nextBattlefield = normalizeBattlefieldState(synced);
    if (!nextAttackerId && nextAllies.length > 0 && resetAttackerPrimary) {
      nextAttackerId = nextAllies[0] ?? null;
    }
    if (!nextDefenderId && nextFoes.length > 0 && resetDefenderPrimary) {
      nextDefenderId = nextFoes[0] ?? null;
    }
  }

  let nextTracker = arena.turnTracker;
  if (nextTracker) {
    const entries = Array.isArray(nextTracker.entries) ? nextTracker.entries : [];
    if (entries.some((e) => matchesOut(e.refId))) {
      if (replacementRef && params.replacement) {
        const replacementNickname = params.replacement.nickname;
        const nextEntries = entries.map((e) =>
          matchesOut(e.refId)
            ? {
                ...e,
                refId: replacementRef,
                displayName: replacementNickname,
              }
            : e,
        );
        nextTracker = {
          ...nextTracker,
          entries: nextEntries,
          activeTurnRefId: matchesOut(nextTracker.activeTurnRefId)
            ? replacementRef
            : nextTracker.activeTurnRefId,
        };
      } else {
        const nextEntries = entries.filter((e) => !matchesOut(e.refId));
        nextTracker = {
          ...nextTracker,
          entries: nextEntries,
          activeTurnRefId: matchesOut(nextTracker.activeTurnRefId)
            ? nextEntries[0]?.refId ?? null
            : nextTracker.activeTurnRefId,
        };
      }
    }
  }

  return normalizeArenaState({
    ...arena,
    attackerId: nextAttackerId,
    defenderId: nextDefenderId,
    ...(resetAttackerPrimary
      ? {
          attackerModifiers: {},
          attackerModifierChannels: {},
          attackerActionNumber: 1,
        }
      : {}),
    ...(resetDefenderPrimary
      ? {
          defenderModifiers: {},
          defenderModifierChannels: {},
          defenderActionNumber: 1,
        }
      : {}),
    ...(nextBattlefield ? { battlefield: nextBattlefield } : {}),
    ...(nextTracker ? { turnTracker: nextTracker } : {}),
  });
}

export function applyCaughtPokemonInRoomDoc(
  roomDoc: RoomDocument,
  playerId: string,
  pokemon: PokemonInstance,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  destination?: CaughtPokemonDestination;
  updatedEntry?: RoomPlayerEntry;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[playerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }
  const team = Array.isArray(entry.team) ? entry.team : [];
  const pcBox = normalizePcBox(entry.pcBox);
  const existingIds = new Set<string>([
    ...team.map((p) => p.instanceId),
    ...pcBox.map((p) => p.instanceId),
  ]);
  const uniqueInstanceId = buildUniquePokemonInstanceId(
    pokemon.instanceId,
    existingIds,
    now,
  );
  const normalizedPokemon = normalizePokemonInstance({
    ...pokemon,
    instanceId: uniqueInstanceId,
    isWild: false,
  });
  const res = addCaughtOrObtainedPokemonToLists(team, pcBox, normalizedPokemon);
  if (!res.ok) {
    return { ok: false, reason: res.reason };
  }
  const nextPokedex = markSpeciesCaught(entry.pokedex, normalizedPokemon.speciesId);
  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    team: res.team,
    pcBox: res.pcBox,
    pokedex: nextPokedex,
    updatedAt: now,
    lastPatchId: patchId,
  };
  return {
    ok: true,
    destination: res.destination,
    updatedEntry,
    firestoreFields: stripUndefined({
      [`players.${playerId}.team`]: res.team,
      [`players.${playerId}.pcBox`]: res.pcBox,
      [`players.${playerId}.pokedex`]: nextPokedex,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

export interface ClaimCapturedWildOptions {
  fallbackWildInstanceId?: string | null;
  fallbackWildRefId?: string | null;
  allowMasterOverride?: boolean;
}

export interface ApplyClaimCapturedWildResult {
  ok: boolean;
  reason?: string;
  destination?: CaughtPokemonDestination;
  claimedPokemon?: PokemonInstance;
  removedWildInstanceId?: string | null;
  removedWildRefId?: string | null;
  updatedEntry?: RoomPlayerEntry;
  nextWildRoster?: PokemonInstance[];
  nextArena?: ArenaState;
  firestoreFields?: Record<string, unknown>;
}

function buildClaimedPokemonFromAuthoritativeWild(
  wildPokemon: PokemonInstance,
  captureResult: NonNullable<RoomDocument['liveBattle']['captureResult']>,
  uniqueInstanceId: string,
): PokemonInstance {
  const snap = wildPokemon.transformedState;
  const cleaned: PokemonInstance = {
    ...wildPokemon,
    ...(snap
      ? {
          speciesId: snap.originalSpeciesId,
          abilityId: snap.originalAbilityId,
          knownMoveIds: [...snap.originalMoves],
          attributes: { ...snap.originalAttributes },
        }
      : {}),
    specialWildTag: 'none',
  };
  delete cleaned.flinched;
  delete cleaned.trappedRounds;
  delete cleaned.choiceLockedMoveId;
  delete cleaned.chargingMove;
  delete cleaned.outOfRange;
  delete cleaned.itemKnockedOff;
  delete cleaned.itemConsumedInBattle;
  delete cleaned.isSeeded;
  delete cleaned.isCursed;
  delete cleaned.isInfatuated;
  delete cleaned.tauntedRounds;
  delete cleaned.encoreRounds;
  delete cleaned.substituteHp;
  delete cleaned.perishSongRounds;
  delete cleaned.transformedState;
  delete cleaned.volatileAbilityId;
  delete cleaned.disguiseBroken;
  delete cleaned.iceFaceBroken;
  delete cleaned.iceFaceHp;
  delete cleaned.bladeFormeActive;
  delete cleaned.emergencyExitTriggered;
  delete cleaned.sturdyUsedThisScene;
  delete cleaned.hitByCatastrofeThisBattle;
  delete cleaned.lastDamageTakenThisRound;
  delete cleaned.batonPassBoostLockRecipientId;
  delete cleaned.battleHpHealedThisRound;

  const faintedPenalty = Boolean(captureResult.parameters?.faintedPenalty);
  const ballId = captureResult.parameters?.ball?.id;
  const baseHappiness = faintedPenalty
    ? 0
    : 2 + (ballId === 'luxury-ball' ? 1 : 0);
  const baseLoyalty = faintedPenalty ? 0 : 1;

  return normalizePokemonInstance({
    ...cleaned,
    instanceId: uniqueInstanceId,
    isWild: false,
    happiness: baseHappiness,
    loyalty: baseLoyalty,
    ...(ballId === 'heal-ball' ? { statuses: [] } : {}),
  });
}

export function applyClaimCapturedWildInRoomDoc(
  roomDoc: RoomDocument,
  playerId: string,
  options: ClaimCapturedWildOptions = {},
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): ApplyClaimCapturedWildResult {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[playerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }

  const captureResult = normalized.liveBattle.captureResult;
  const caughtPokemon = captureResult?.caughtPokemon ?? null;
  if (!captureResult || captureResult.outcome !== 'caught' || !caughtPokemon) {
    return {
      ok: false,
      reason:
        'Nessun Pokémon catturato da riscattare (già aggiunto da un altro giocatore o non disponibile).',
    };
  }

  const allowMasterOverride = Boolean(options.allowMasterOverride);
  const catcherPlayerId =
    typeof captureResult.catcherPlayerId === 'string' &&
    captureResult.catcherPlayerId.trim().length > 0
      ? captureResult.catcherPlayerId.trim()
      : null;
  if (!allowMasterOverride) {
    if (catcherPlayerId && catcherPlayerId !== playerId) {
      return {
        ok: false,
        reason:
          'Solo il giocatore che ha catturato questo Pokémon può riscattarlo.',
      };
    }
    if (!catcherPlayerId && isBattleActiveInRoomDoc(normalized)) {
      const isParticipant =
        isPlayerActiveBattleParticipantInRoomDoc(normalized, playerId) ||
        [
          normalized.arena.attackerId,
          normalized.arena.defenderId,
          ...(normalized.arena.battlefield?.allySideIds ?? []),
          ...(normalized.arena.battlefield?.foeSideIds ?? []),
        ].some((refId) => {
          if (typeof refId !== 'string') return false;
          const parsed = parseCombatantRef(refId);
          return parsed?.ownerId === playerId;
        });
      if (!isParticipant) {
        return {
          ok: false,
          reason:
            'Solo i partecipanti attivi alla battaglia possono riscattare questo Pokémon.',
        };
      }
    }
  }

  const boundRefParsed =
    typeof captureResult.capturedWildRefId === 'string'
      ? parseCombatantRef(captureResult.capturedWildRefId)
      : null;
  if (boundRefParsed && boundRefParsed.ownerId !== 'wild') {
    return {
      ok: false,
      reason: 'Riferimento Pokémon selvatico non valido.',
    };
  }
  const boundInstanceId =
    typeof captureResult.capturedWildInstanceId === 'string' &&
    captureResult.capturedWildInstanceId.trim().length > 0
      ? captureResult.capturedWildInstanceId.trim()
      : null;
  if (
    boundInstanceId &&
    boundRefParsed?.ownerId === 'wild' &&
    boundRefParsed.instanceId !== boundInstanceId
  ) {
    return {
      ok: false,
      reason: 'Riferimento cattura incoerente con il Pokémon selvatico.',
    };
  }

  const fallbackRefParsed =
    typeof options.fallbackWildRefId === 'string'
      ? parseCombatantRef(options.fallbackWildRefId)
      : null;

  const targetWildInstanceId: string | null =
    boundInstanceId ??
    (boundRefParsed?.ownerId === 'wild' ? boundRefParsed.instanceId : null) ??
    (typeof options.fallbackWildInstanceId === 'string' &&
    options.fallbackWildInstanceId.trim().length > 0
      ? options.fallbackWildInstanceId.trim()
      : null) ??
    (fallbackRefParsed?.ownerId === 'wild'
      ? fallbackRefParsed.instanceId
      : null);

  const prevWildRoster = Array.isArray(normalized.wildRoster)
    ? normalized.wildRoster
    : [];
  const authoritativeWild = targetWildInstanceId
    ? prevWildRoster.find((w) => w.instanceId === targetWildInstanceId) ?? null
    : null;
  if (!authoritativeWild) {
    return {
      ok: false,
      reason:
        'Pokémon selvatico non trovato nel roster della stanza (già reclamato o non valido).',
    };
  }
  if (authoritativeWild.specialWildTag === 'uncatchable') {
    return {
      ok: false,
      reason:
        'Questo Pokémon selvatico non è catturabile (flag del Master).',
    };
  }

  const targetWildRefId: string = makeCombatantRef(
    'wild',
    authoritativeWild.instanceId,
  );

  const team = Array.isArray(entry.team) ? entry.team : [];
  const pcBox = normalizePcBox(entry.pcBox);
  const existingIds = new Set<string>([
    ...team.map((p) => p.instanceId),
    ...pcBox.map((p) => p.instanceId),
  ]);
  const uniqueInstanceId = buildUniquePokemonInstanceId(
    authoritativeWild.instanceId,
    existingIds,
    now,
  );
  const normalizedPokemon = buildClaimedPokemonFromAuthoritativeWild(
    authoritativeWild,
    captureResult,
    uniqueInstanceId,
  );
  const listRes = addCaughtOrObtainedPokemonToLists(
    team,
    pcBox,
    normalizedPokemon,
  );
  if (!listRes.ok) {
    return { ok: false, reason: listRes.reason };
  }
  const nextPokedex = markSpeciesCaught(
    entry.pokedex,
    normalizedPokemon.speciesId,
  );
  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    team: listRes.team,
    pcBox: listRes.pcBox,
    pokedex: nextPokedex,
    updatedAt: now,
    lastPatchId: patchId,
  };

  const nextWildRoster = prevWildRoster.filter(
    (w) => w.instanceId !== authoritativeWild.instanceId,
  );
  const wildRosterChanged = nextWildRoster.length !== prevWildRoster.length;

  const matchesCapturedWild = (ref: string | null | undefined): boolean => {
    if (!ref) return false;
    if (targetWildRefId && ref === targetWildRefId) return true;
    if (
      targetWildInstanceId &&
      (ref === targetWildInstanceId ||
        ref === makeCombatantRef('wild', targetWildInstanceId))
    ) {
      return true;
    }
    return false;
  };

  const arena = normalized.arena;
  let arenaChanged = false;
  let nextAttackerId = arena.attackerId;
  let nextDefenderId = arena.defenderId;
  let resetAttackerPrimary = false;
  let resetDefenderPrimary = false;
  let nextBattlefield = arena.battlefield;
  let nextTracker = arena.turnTracker;

  if (targetWildRefId || targetWildInstanceId) {
    let remainingFoeSideIds: string[] = [];
    if (nextBattlefield) {
      const prevSides = resolveBattleSides(arena);
      const hasBattlefieldMatch =
        prevSides.allySideIds.some(matchesCapturedWild) ||
        prevSides.foeSideIds.some(matchesCapturedWild) ||
        (nextBattlefield.extraAttackerIds ?? []).some(matchesCapturedWild) ||
        (nextBattlefield.extraDefenderIds ?? []).some(matchesCapturedWild) ||
        (nextBattlefield.selectedTargetIds ?? []).some(matchesCapturedWild) ||
        (nextBattlefield.activeRedirections ?? []).some((r) =>
          matchesCapturedWild(r.refId),
        );
      remainingFoeSideIds = prevSides.foeSideIds.filter(
        (id) => !matchesCapturedWild(id),
      );
      if (hasBattlefieldMatch) {
        const nextAllies = prevSides.allySideIds.filter(
          (id) => !matchesCapturedWild(id),
        );
        const nextExtraAtk = (nextBattlefield.extraAttackerIds ?? []).filter(
          (id) => !matchesCapturedWild(id),
        );
        const nextExtraDef = (nextBattlefield.extraDefenderIds ?? []).filter(
          (id) => !matchesCapturedWild(id),
        );
        const nextSelected = (nextBattlefield.selectedTargetIds ?? []).filter(
          (id) => !matchesCapturedWild(id),
        );
        const nextRedirections = (
          nextBattlefield.activeRedirections ?? []
        ).filter((r) => !matchesCapturedWild(r.refId));
        const synced = syncBattlefieldSides(
          {
            ...nextBattlefield,
            extraAttackerIds: nextExtraAtk,
            extraDefenderIds: nextExtraDef,
            selectedTargetIds: nextSelected,
            activeRedirections: nextRedirections,
          },
          nextAllies,
          remainingFoeSideIds,
          prevSides.format,
        );
        nextBattlefield = normalizeBattlefieldState(synced);
        arenaChanged = true;
      }
    }

    if (matchesCapturedWild(nextDefenderId)) {
      const fallbackWildRef =
        remainingFoeSideIds[0] ??
        (nextWildRoster[0]
          ? makeCombatantRef('wild', nextWildRoster[0].instanceId)
          : null);
      nextDefenderId = fallbackWildRef;
      resetDefenderPrimary = true;
      arenaChanged = true;
    }

    if (matchesCapturedWild(nextAttackerId)) {
      nextAttackerId = null;
      resetAttackerPrimary = true;
      arenaChanged = true;
    }

    if (nextTracker) {
      const entries = Array.isArray(nextTracker.entries)
        ? nextTracker.entries
        : [];
      const hasTrackerMatch =
        entries.some((e) => matchesCapturedWild(e.refId)) ||
        matchesCapturedWild(nextTracker.activeTurnRefId);
      if (hasTrackerMatch) {
        let updatedTracker = nextTracker;
        if (targetWildRefId) {
          updatedTracker = removeCombatantFromTracker(
            updatedTracker,
            targetWildRefId,
          );
        }
        if (targetWildInstanceId) {
          updatedTracker = removeCombatantFromTracker(
            updatedTracker,
            targetWildInstanceId,
          );
        }
        if (matchesCapturedWild(updatedTracker.activeTurnRefId)) {
          updatedTracker = {
            ...updatedTracker,
            activeTurnRefId: updatedTracker.entries[0]?.refId ?? null,
          };
        }
        nextTracker = updatedTracker;
        arenaChanged = true;
      }
    }
  }

  const nextArena = arenaChanged
    ? normalizeArenaState({
        ...arena,
        attackerId: nextAttackerId,
        defenderId: nextDefenderId,
        ...(resetAttackerPrimary
          ? {
              attackerModifiers: {},
              attackerModifierChannels: {},
              attackerActionNumber: 1,
            }
          : {}),
        ...(resetDefenderPrimary
          ? {
              defenderModifiers: {},
              defenderModifierChannels: {},
              defenderActionNumber: 1,
            }
          : {}),
        ...(nextBattlefield ? { battlefield: nextBattlefield } : {}),
        ...(nextTracker ? { turnTracker: nextTracker } : {}),
      })
    : arena;

  const firestoreFields: Record<string, unknown> = {
    [`players.${playerId}.team`]: listRes.team,
    [`players.${playerId}.pcBox`]: listRes.pcBox,
    [`players.${playerId}.pokedex`]: nextPokedex,
    [`players.${playerId}.updatedAt`]: now,
    [`players.${playerId}.lastPatchId`]: patchId,
    'liveBattle.captureResult': null,
    'liveBattle.updatedAt': now,
    ...(wildRosterChanged ? { wildRoster: nextWildRoster } : {}),
    ...(arenaChanged ? { arena: nextArena } : {}),
    updatedAt: now,
  };

  return {
    ok: true,
    destination: listRes.destination,
    claimedPokemon: normalizedPokemon,
    removedWildInstanceId: targetWildInstanceId,
    removedWildRefId: targetWildRefId,
    updatedEntry,
    nextWildRoster,
    nextArena,
    firestoreFields: stripUndefined(firestoreFields),
  };
}

export interface AttemptWildCaptureOptions {
  inCave?: boolean;
  isNight?: boolean;
  inWater?: boolean;
}

export interface AttemptWildCaptureInput {
  ballId: PokeBallId;
  defenderRefId: string;
  options?: AttemptWildCaptureOptions;
}

export interface ApplyAttemptWildCaptureResult {
  ok: boolean;
  reason?: string;
  captureResult?: CaptureAttemptResult;
  ballFetchNote?: string | null;
  ballFetchTriggeredRefId?: string | null;
  inventoryChanged?: boolean;
  updatedInventory?: Record<string, number>;
  firestoreFields?: Record<string, unknown>;
}

export function applyAttemptWildCaptureInRoomDoc(
  roomDoc: RoomDocument,
  playerId: string,
  input: AttemptWildCaptureInput,
  speciesMap: Record<string, PokemonSpecies>,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
  rng: () => number = Math.random,
): ApplyAttemptWildCaptureResult {
  const normalized = normalizeRoomDocument(roomDoc);
  if (!isBattleActiveInRoomDoc(normalized)) {
    return {
      ok: false,
      reason: 'Nessuna battaglia attiva per tentare una cattura.',
    };
  }

  const entry = normalized.players[playerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }

  if (!isPlayerActiveBattleParticipantInRoomDoc(normalized, playerId)) {
    return {
      ok: false,
      reason:
        'Solo i partecipanti attivi alla battaglia possono tentare una cattura.',
    };
  }

  if (normalized.arena.activeNpcTrainerId) {
    return {
      ok: false,
      reason: 'Puoi lanciare Poké Ball solo contro Pokémon selvatici!',
    };
  }

  const existingCaptureResult = normalized.liveBattle.captureResult;
  if (
    existingCaptureResult &&
    (Boolean(existingCaptureResult.caughtPokemon) ||
      existingCaptureResult.outcome === 'caught')
  ) {
    return {
      ok: false,
      reason:
        "C'è già un Pokémon selvatico catturato in attesa di essere riscattato.",
    };
  }

  const currentTracker = normalizeTurnTracker(
    normalized.arena.turnTracker,
    normalized.arena.round,
  );
  const activeTurnTargetRef =
    currentTracker.active && !currentTracker.freeplayPaused
      ? (currentTracker.activeTurnRefId ?? normalized.arena.attackerId)
      : null;
  if (currentTracker.active && !currentTracker.freeplayPaused) {
    const activeTurnEntry = activeTurnTargetRef
      ? (currentTracker.entries.find((e) => e.refId === activeTurnTargetRef) ??
        null)
      : null;
    const isOwnTrainerTurn = Boolean(
      activeTurnEntry?.entityKind === 'trainer' &&
        activeTurnEntry.ownerId === playerId,
    );
    const isOwnPokemonTurn = isPokemonOwnedByPlayerInRoomDoc(
      normalized,
      playerId,
      activeTurnTargetRef,
    );
    if (!activeTurnTargetRef || (!isOwnPokemonTurn && !isOwnTrainerTurn)) {
      return {
        ok: false,
        reason: 'Puoi lanciare una Poké Ball solo durante il tuo turno!',
      };
    }
  }

  if (
    typeof input.ballId !== 'string' ||
    !Object.prototype.hasOwnProperty.call(POKEBALL_CONFIGS, input.ballId)
  ) {
    return { ok: false, reason: 'Poké Ball non valida.' };
  }
  const ballId = input.ballId;

  const rawDefenderRefId =
    typeof input.defenderRefId === 'string' ? input.defenderRefId.trim() : '';
  if (!rawDefenderRefId) {
    return { ok: false, reason: 'Bersaglio selvatico non valido.' };
  }

  const parsedRef = parseCombatantRef(rawDefenderRefId);
  if (parsedRef && parsedRef.ownerId !== 'wild') {
    return {
      ok: false,
      reason: 'Puoi lanciare Poké Ball solo contro Pokémon selvatici!',
    };
  }
  const targetWildInstanceId =
    parsedRef?.ownerId === 'wild' ? parsedRef.instanceId : rawDefenderRefId;
  const canonicalWildRefId = makeCombatantRef('wild', targetWildInstanceId);

  const wildRoster = Array.isArray(normalized.wildRoster)
    ? normalized.wildRoster
    : [];
  const wildPokemon =
    wildRoster.find((w) => w.instanceId === targetWildInstanceId) ?? null;
  if (!wildPokemon || !wildPokemon.isWild) {
    return {
      ok: false,
      reason: 'Pokémon selvatico bersaglio non trovato nel roster della stanza.',
    };
  }

  const isTargetActiveInBattle =
    isActiveArenaCombatantRefInRoomDoc(normalized, rawDefenderRefId) ||
    isActiveArenaCombatantRefInRoomDoc(normalized, canonicalWildRefId) ||
    isActiveArenaCombatantRefInRoomDoc(normalized, wildPokemon.instanceId);
  if (!isTargetActiveInBattle) {
    return {
      ok: false,
      reason: 'Il Pokémon selvatico selezionato non è attivo in battaglia.',
    };
  }

  if (wildPokemon.specialWildTag === 'uncatchable') {
    return {
      ok: false,
      reason:
        'Questo Pokémon selvatico non è catturabile (flag del Master).',
    };
  }

  const species = speciesMap[wildPokemon.speciesId];
  if (!species) {
    return {
      ok: false,
      reason: 'Dati specie non disponibili per il Pokémon selvatico.',
    };
  }

  const normTrainer = normalizeTrainer({
    name: entry.trainerName,
    rank: entry.trainerRank,
    inventory: entry.inventory ?? {},
    pcBox: entry.pcBox ?? [],
    pokedex: entry.pokedex,
  });
  const isFreeBalls = Boolean(normalized.arena.freePokeballs);
  const shouldConsumeBall = !isFreeBalls;
  const owned = getInventoryCount(normTrainer, ballId);

  if (shouldConsumeBall && owned <= 0) {
    return {
      ok: false,
      reason: `Nessuna ${POKEBALL_CONFIGS[ballId]?.nameIt ?? ballId} disponibile nello Zaino! Acquista dal Pokémarket oppure chiedi al Master di attivare "Poké Ball illimitate".`,
    };
  }

  const { inCave, isNight, inWater } = deriveCaptureFlagsFromSceneClock(
    normalized.sceneClock,
    {
      inCave:
        typeof input.options?.inCave === 'boolean' ? input.options.inCave : null,
      isNight:
        typeof input.options?.isNight === 'boolean'
          ? input.options.isNight
          : null,
      inWater:
        typeof input.options?.inWater === 'boolean'
          ? input.options.inWater
          : null,
    },
  );

  const alreadyOwnedSpecies =
    (entry.team ?? []).some((p) => p.speciesId === wildPokemon.speciesId) ||
    (entry.pcBox ?? []).some((p) => p.speciesId === wildPokemon.speciesId) ||
    (entry.pokedex?.caughtSpeciesIds ?? []).includes(wildPokemon.speciesId);

  const bf = normalized.arena.battlefield;
  const targetTransform =
    bf?.transformsByRefId?.[canonicalWildRefId] ??
    bf?.transformsByRefId?.[wildPokemon.instanceId] ??
    (normalized.arena.defenderId === canonicalWildRefId ||
    normalized.arena.defenderId === wildPokemon.instanceId ||
    normalized.arena.defenderId === rawDefenderRefId
      ? bf?.defenderTransform
      : undefined);
  const isTargetDynamax =
    targetTransform?.kind === 'dynamax' || targetTransform?.kind === 'gigamax';

  const combatantsList = buildRoomCombatants(normalized, playerId);
  const combatantsById = new Map<string, PokemonInstance>();
  for (const c of combatantsList) {
    combatantsById.set(c.refId, c.pokemon);
  }
  const battleSides = resolveBattleSides(normalized.arena);
  const activeAllies: Array<{ refId: string; pokemon: PokemonInstance }> = [];
  const seenAllyRefs = new Set<string>();
  for (const refId of battleSides.allySideIds) {
    const mon = combatantsById.get(refId);
    if (mon && !seenAllyRefs.has(refId)) {
      seenAllyRefs.add(refId);
      activeAllies.push({ refId, pokemon: mon });
    }
  }
  if (activeAllies.length === 0) {
    const atkRef = normalized.arena.attackerId;
    const atkMon = atkRef ? combatantsById.get(atkRef) : undefined;
    if (atkMon && atkRef && !atkMon.isWild && !seenAllyRefs.has(atkRef)) {
      seenAllyRefs.add(atkRef);
      activeAllies.push({ refId: atkRef, pokemon: atkMon });
    }
    const defRef = normalized.arena.defenderId;
    const defMon = defRef ? combatantsById.get(defRef) : undefined;
    if (defMon && defRef && !defMon.isWild && !seenAllyRefs.has(defRef)) {
      seenAllyRefs.add(defRef);
      activeAllies.push({ refId: defRef, pokemon: defMon });
    }
  }

  const workflow = resolveCaptureWorkflow(
    {
      trainer: normTrainer,
      wildPokemon,
      species,
      ballId,
      options: {
        inCave,
        isNight,
        inWater,
        round: normalized.arena.round,
        defenseMode: normalized.defenseMode,
        alreadyOwnedSpecies,
        isTargetDynamax,
      },
      shouldConsumeBall,
      activeAllies,
      alreadyTriggeredBallFetchRefIds: bf?.ballFetchTriggeredByRefIds,
    },
    rng,
  );

  const rawRes = workflow.captureResult;
  const captureResult: CaptureAttemptResult =
    rawRes.caughtPokemon !== null
      ? {
          ...rawRes,
          capturedWildInstanceId:
            rawRes.capturedWildInstanceId ?? wildPokemon.instanceId,
          capturedWildRefId: canonicalWildRefId,
          catcherPlayerId: playerId,
        }
      : rawRes;

  const firestoreFields: Record<string, unknown> = {
    'liveBattle.ballId': ballId,
    'liveBattle.captureResult': captureResult,
    'liveBattle.lastActorName': entry.trainerName?.trim() || 'Allenatore',
    'liveBattle.updatedAt': now,
    updatedAt: now,
  };

  if (workflow.inventoryChanged) {
    firestoreFields[`players.${playerId}.inventory`] =
      workflow.updatedTrainer.inventory ?? {};
    firestoreFields[`players.${playerId}.updatedAt`] = now;
    firestoreFields[`players.${playerId}.lastPatchId`] = patchId;
  }

  let ballFetchTriggeredRefId: string | null = null;
  if (
    captureResult.caughtPokemon === null &&
    workflow.ballFetch.triggered &&
    workflow.ballFetch.allyRefId
  ) {
    ballFetchTriggeredRefId = workflow.ballFetch.allyRefId;
    const arenaWithBallFetch = recordBallFetchInArena(
      normalized.arena,
      workflow.ballFetch.allyRefId,
    );
    firestoreFields['arena.battlefield'] = arenaWithBallFetch.battlefield;
  }

  if (
    currentTracker.active &&
    !currentTracker.freeplayPaused &&
    activeTurnTargetRef
  ) {
    const nextTracker = recordCombatantAction(
      currentTracker,
      activeTurnTargetRef,
      1,
    );
    firestoreFields['arena.turnTracker'] = nextTracker;
    const updatedTurnEntry = nextTracker.entries.find(
      (e) => e.refId === activeTurnTargetRef,
    );
    if (updatedTurnEntry) {
      const nextActionNumber = getNextActionNumberForEntry(updatedTurnEntry);
      if (normalized.arena.attackerId === activeTurnTargetRef) {
        firestoreFields['arena.attackerActionNumber'] = nextActionNumber;
      }
      if (normalized.arena.defenderId === activeTurnTargetRef) {
        firestoreFields['arena.defenderActionNumber'] = nextActionNumber;
      }
    }
  }

  const newLogs: CombatLogEntry[] = [];
  if (workflow.ballFetchNote) {
    newLogs.push(
      makeLocalLogEntry(
        normalized.arena.round,
        'capture',
        workflow.ballFetchNote,
        now + 1,
      ),
    );
  }
  newLogs.push(
    makeLocalLogEntry(
      normalized.arena.round,
      'capture',
      captureResult.summaryText,
      now,
    ),
  );
  firestoreFields['arena.combatLog'] = [
    ...newLogs,
    ...(normalized.arena.combatLog ?? []),
  ].slice(0, 40);

  return {
    ok: true,
    captureResult,
    ballFetchNote: workflow.ballFetchNote,
    ballFetchTriggeredRefId,
    inventoryChanged: workflow.inventoryChanged,
    updatedInventory: workflow.updatedTrainer.inventory ?? {},
    firestoreFields: stripUndefined(firestoreFields),
  };
}

export function applyDepositPokemonInRoomDoc(
  roomDoc: RoomDocument,
  playerId: string,
  instanceId: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  updatedEntry?: RoomPlayerEntry;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[playerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }
  if (isPokemonDeployedInArena(normalized.arena, playerId, instanceId)) {
    return { ok: false, reason: ARENA_DEPLOYED_GUARD_ERROR };
  }
  const res = depositPokemonToPcBox(
    Array.isArray(entry.team) ? entry.team : [],
    normalizePcBox(entry.pcBox),
    instanceId,
  );
  if (!res.ok) {
    return { ok: false, reason: res.reason };
  }
  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    team: res.team,
    pcBox: res.pcBox,
    updatedAt: now,
    lastPatchId: patchId,
  };
  return {
    ok: true,
    updatedEntry,
    firestoreFields: stripUndefined({
      [`players.${playerId}.team`]: res.team,
      [`players.${playerId}.pcBox`]: res.pcBox,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

export function applyWithdrawPokemonInRoomDoc(
  roomDoc: RoomDocument,
  playerId: string,
  instanceId: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  updatedEntry?: RoomPlayerEntry;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[playerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }
  const res = withdrawPokemonFromPcBox(
    Array.isArray(entry.team) ? entry.team : [],
    normalizePcBox(entry.pcBox),
    instanceId,
  );
  if (!res.ok) {
    return { ok: false, reason: res.reason };
  }
  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    team: res.team,
    pcBox: res.pcBox,
    updatedAt: now,
    lastPatchId: patchId,
  };
  return {
    ok: true,
    updatedEntry,
    firestoreFields: stripUndefined({
      [`players.${playerId}.team`]: res.team,
      [`players.${playerId}.pcBox`]: res.pcBox,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

export function applySwapTeamPcBoxInRoomDoc(
  roomDoc: RoomDocument,
  playerId: string,
  teamInstanceId: string,
  pcBoxInstanceId: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  updatedEntry?: RoomPlayerEntry;
  nextArena?: ArenaState;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[playerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }
  const res = swapTeamAndPcBoxPokemon(
    Array.isArray(entry.team) ? entry.team : [],
    normalizePcBox(entry.pcBox),
    teamInstanceId,
    pcBoxInstanceId,
  );
  if (!res.ok) {
    return { ok: false, reason: res.reason };
  }

  const wasInArena = isPokemonDeployedInArena(
    normalized.arena,
    playerId,
    teamInstanceId,
  );
  const nextPcBox = wasInArena
    ? res.pcBox.map((p) =>
        p.instanceId === teamInstanceId ? cleanPokemonOnSwitchOut(p) : p,
      )
    : res.pcBox;
  const incomingMon = res.team.find((p) => p.instanceId === pcBoxInstanceId);
  const nextArena = wasInArena
    ? realignArenaAfterSwitchOut({
        arena: normalized.arena,
        playerId,
        outgoingInstanceId: teamInstanceId,
        replacement: incomingMon,
      })
    : undefined;

  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    team: res.team,
    pcBox: nextPcBox,
    updatedAt: now,
    lastPatchId: patchId,
  };
  return {
    ok: true,
    updatedEntry,
    ...(nextArena ? { nextArena } : {}),
    firestoreFields: stripUndefined({
      [`players.${playerId}.team`]: res.team,
      [`players.${playerId}.pcBox`]: nextPcBox,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
      ...(nextArena ? { arena: nextArena } : {}),
      updatedAt: now,
    }),
  };
}

export function applyRemovePcBoxPokemonInRoomDoc(
  roomDoc: RoomDocument,
  playerId: string,
  instanceId: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  updatedEntry?: RoomPlayerEntry;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[playerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }
  const pcBox = normalizePcBox(entry.pcBox);
  const nextPcBox = removePokemonFromPcBox(pcBox, instanceId);
  if (nextPcBox.length === pcBox.length) {
    return { ok: false, reason: 'Pokémon non trovato nel Box PC.' };
  }
  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    pcBox: nextPcBox,
    updatedAt: now,
    lastPatchId: patchId,
  };
  return {
    ok: true,
    updatedEntry,
    firestoreFields: stripUndefined({
      [`players.${playerId}.pcBox`]: nextPcBox,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

export function applyUpdatePcBoxPokemonInRoomDoc(
  roomDoc: RoomDocument,
  playerId: string,
  instanceId: string,
  updater:
    | Partial<PokemonInstance>
    | ((prev: PokemonInstance) => PokemonInstance),
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  updatedEntry?: RoomPlayerEntry;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[playerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }
  const pcBox = normalizePcBox(entry.pcBox);
  if (!pcBox.some((p) => p.instanceId === instanceId)) {
    return { ok: false, reason: 'Pokémon non trovato nel Box PC.' };
  }
  const nextPcBox = updatePokemonInPcBox(pcBox, instanceId, updater);
  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    pcBox: nextPcBox,
    updatedAt: now,
    lastPatchId: patchId,
  };
  return {
    ok: true,
    updatedEntry,
    firestoreFields: stripUndefined({
      [`players.${playerId}.pcBox`]: nextPcBox,
      [`players.${playerId}.updatedAt`]: now,
      [`players.${playerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

/**
 * Pure helper computing Firestore partial field updates for a Master batch
 * reward/expense (₽, +PA to active team, N× item) across 1..M room participants.
 */
export function applyGroupRewardInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerIds: string[],
  reward: GroupRewardPayload,
  patchIdFactory: () => string = generatePatchId,
  now: number = Date.now(),
): {
  affectedCount: number;
  affectedNames: string[];
  updatedEntries: Record<string, RoomPlayerEntry>;
  firestoreFields: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const moneyDelta = sanitizeFiniteInt(reward.moneyDelta);
  const tpDelta = sanitizeFiniteInt(reward.tpDelta);
  const itemQty = sanitizeFiniteInt(reward.itemQty);
  const hasMoney = moneyDelta !== 0;
  const hasTp = tpDelta !== 0;
  const cleanItemId = typeof reward.itemId === 'string' ? reward.itemId.trim() : '';
  const hasItem = Boolean(cleanItemId && isSafeRecordKey(cleanItemId) && itemQty !== 0);

  const uniqueIds = Array.from(new Set(targetPlayerIds));
  const updatedEntries: Record<string, RoomPlayerEntry> = {};
  const firestoreFields: Record<string, unknown> = {};
  const affectedNames: string[] = [];

  if (!hasMoney && !hasTp && !hasItem) {
    return {
      affectedCount: 0,
      affectedNames,
      updatedEntries,
      firestoreFields,
    };
  }

  for (const pid of uniqueIds) {
    const entry = normalized.players[pid];
    if (!entry) continue;

    const patchId = patchIdFactory();
    const curMoney = clampNonNegativeBoundedInt(
      entry.money ?? DEFAULT_ROOM_PLAYER_MONEY,
      PLAYER_BOUNDS.money,
      DEFAULT_ROOM_PLAYER_MONEY,
    );
    const nextMoney = hasMoney
      ? clampNonNegativeBoundedInt(curMoney + moneyDelta, PLAYER_BOUNDS.money)
      : entry.money;

    let nextInventory = entry.inventory;
    if (hasItem) {
      const inv = { ...(entry.inventory ?? {}) };
      const hasExistingKey = Object.prototype.hasOwnProperty.call(inv, cleanItemId);
      const rawCurQty = hasExistingKey ? inv[cleanItemId] : 0;
      const curItemQty = sanitizeFiniteInt(rawCurQty);
      const nextQty = Math.max(0, curItemQty + itemQty);
      if (nextQty <= 0) {
        delete inv[cleanItemId];
      } else if (hasExistingKey || Object.keys(inv).length < PLAYER_BOUNDS.inventory) {
        inv[cleanItemId] = nextQty;
      }
      nextInventory = inv;
    }

    const nextTeam = hasTp
      ? (entry.team ?? []).map((p) => ({
          ...p,
          trainingPoints: Math.max(0, sanitizeFiniteInt(p.trainingPoints ?? 0) + tpDelta),
        }))
      : entry.team;

    const updated: RoomPlayerEntry = {
      ...entry,
      ...(nextMoney !== undefined ? { money: nextMoney } : {}),
      ...(nextInventory !== undefined ? { inventory: nextInventory } : {}),
      team: nextTeam,
      updatedAt: now,
      lastPatchId: patchId,
    };

    updatedEntries[pid] = updated;
    affectedNames.push(entry.trainerName);

    if (hasMoney) {
      firestoreFields[`players.${pid}.money`] = nextMoney;
    }
    if (hasItem) {
      firestoreFields[`players.${pid}.inventory`] = nextInventory ?? {};
    }
    if (hasTp) {
      firestoreFields[`players.${pid}.team`] = nextTeam;
    }
    firestoreFields[`players.${pid}.updatedAt`] = now;
    firestoreFields[`players.${pid}.lastPatchId`] = patchId;
  }

  if (affectedNames.length > 0) {
    firestoreFields.updatedAt = now;
  }

  return {
    affectedCount: affectedNames.length,
    affectedNames,
    updatedEntries,
    firestoreFields: stripUndefined(firestoreFields),
  };
}

/**
 * Pure helper computing Firestore partial field updates for a Pokédollar transfer
 * between two participants in a Live Room.
 */
export function applyMoneyTransferInRoomDoc(
  roomDoc: RoomDocument,
  fromPlayerId: string,
  toPlayerId: string,
  amount: number,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  errorIt?: string;
  amount: number;
  fromNextMoney?: number;
  toNextMoney?: number;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const fromP = normalized.players[fromPlayerId];
  const toP = normalized.players[toPlayerId];
  if (!fromP || !toP || fromPlayerId === toPlayerId) {
    return {
      ok: false,
      errorIt: 'Seleziona due partecipanti diversi.',
      amount: 0,
    };
  }
  const safeAmount = Math.floor(amount);
  if (!Number.isFinite(safeAmount) || safeAmount <= 0) {
    return {
      ok: false,
      errorIt: 'Inserisci un importo valido maggiore di ₽0.',
      amount: 0,
    };
  }
  const fromCur =
    typeof fromP.money === 'number' && Number.isFinite(fromP.money)
      ? Math.max(0, Math.floor(fromP.money))
      : DEFAULT_ROOM_PLAYER_MONEY;
  const toCur =
    typeof toP.money === 'number' && Number.isFinite(toP.money)
      ? Math.max(0, Math.floor(toP.money))
      : DEFAULT_ROOM_PLAYER_MONEY;
  if (fromCur < safeAmount) {
    return {
      ok: false,
      errorIt: `${fromP.trainerName} non ha abbastanza Pokédollari (disp.: ₽${fromCur}).`,
      amount: 0,
    };
  }
  if (toCur + safeAmount > PLAYER_BOUNDS.money) {
    return {
      ok: false,
      errorIt: `${toP.trainerName} supererebbe il limite massimo di Pokédollari (₽${PLAYER_BOUNDS.money}).`,
      amount: 0,
    };
  }

  const fromNextMoney = fromCur - safeAmount;
  const toNextMoney = toCur + safeAmount;

  return {
    ok: true,
    amount: safeAmount,
    fromNextMoney,
    toNextMoney,
    firestoreFields: stripUndefined({
      [`players.${fromPlayerId}.money`]: fromNextMoney,
      [`players.${fromPlayerId}.updatedAt`]: now,
      [`players.${fromPlayerId}.lastPatchId`]: patchId,
      [`players.${toPlayerId}.money`]: toNextMoney,
      [`players.${toPlayerId}.updatedAt`]: now,
      [`players.${toPlayerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

/**
 * Pure helper computing Firestore partial field updates for an item quantity transfer
 * between two participants in a Live Room.
 */
export function applyItemTransferInRoomDoc(
  roomDoc: RoomDocument,
  fromPlayerId: string,
  toPlayerId: string,
  itemId: string,
  qty: number,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  errorIt?: string;
  qty: number;
  fromNextInv?: Record<string, number>;
  toNextInv?: Record<string, number>;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const fromP = normalized.players[fromPlayerId];
  const toP = normalized.players[toPlayerId];
  if (!fromP || !toP || fromPlayerId === toPlayerId) {
    return {
      ok: false,
      errorIt: 'Seleziona due partecipanti diversi.',
      qty: 0,
    };
  }
  const safeQty = Math.floor(qty);
  if (!Number.isFinite(safeQty) || safeQty <= 0) {
    return {
      ok: false,
      errorIt: 'Inserisci una quantità valida (almeno 1).',
      qty: 0,
    };
  }
  const cleanItemId = typeof itemId === 'string' ? itemId.trim() : '';
  if (!isSafeRecordKey(cleanItemId)) {
    return {
      ok: false,
      errorIt: 'ID oggetto non valido.',
      qty: 0,
    };
  }
  const fromInv = { ...(fromP.inventory ?? {}) };
  const rawOwned = Object.prototype.hasOwnProperty.call(fromInv, cleanItemId)
    ? fromInv[cleanItemId]
    : 0;
  const owned =
    typeof rawOwned === 'number' && Number.isFinite(rawOwned) ? rawOwned : 0;
  if (owned < safeQty) {
    return {
      ok: false,
      errorIt: `${fromP.trainerName} non possiede abbastanza unità (disp.: ${owned}).`,
      qty: 0,
    };
  }

  const toInv = { ...(toP.inventory ?? {}) };
  const toHasKey = Object.prototype.hasOwnProperty.call(toInv, cleanItemId);
  if (!toHasKey && Object.keys(toInv).length >= PLAYER_BOUNDS.inventory) {
    return {
      ok: false,
      errorIt: `Lo zaino di ${toP.trainerName} è pieno (limite: ${PLAYER_BOUNDS.inventory} tipi di oggetti).`,
      qty: 0,
    };
  }

  fromInv[cleanItemId] = owned - safeQty;
  if (fromInv[cleanItemId] <= 0) {
    delete fromInv[cleanItemId];
  }
  const rawToOwned = toHasKey ? toInv[cleanItemId] : 0;
  const toOwned =
    typeof rawToOwned === 'number' && Number.isFinite(rawToOwned) ? rawToOwned : 0;
  toInv[cleanItemId] = toOwned + safeQty;

  return {
    ok: true,
    qty: safeQty,
    fromNextInv: fromInv,
    toNextInv: toInv,
    firestoreFields: stripUndefined({
      [`players.${fromPlayerId}.inventory`]: fromInv,
      [`players.${fromPlayerId}.updatedAt`]: now,
      [`players.${fromPlayerId}.lastPatchId`]: patchId,
      [`players.${toPlayerId}.inventory`]: toInv,
      [`players.${toPlayerId}.updatedAt`]: now,
      [`players.${toPlayerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

/**
 * Pure helper computing Firestore partial field updates for an atomic Pokémon trade
 * between two participants in a Live Room, updating both teams, Pokédex entries
 * and generating fresh lastPatchId tokens for each participant.
 */
export function applyPokemonTradeInRoomDoc(
  roomDoc: RoomDocument,
  playerAId: string,
  pokemonAId: string,
  playerBId: string,
  pokemonBId: string,
  speciesMap: Record<string, PokemonSpecies>,
  patchIdFactory: () => string = generatePatchId,
  now: number = Date.now(),
): {
  ok: boolean;
  errorIt?: string;
  reason?: string;
  tradeEvoNames?: string[];
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const pA = normalized.players?.[playerAId];
  const pB = normalized.players?.[playerBId];
  if (!pA || !pB || playerAId === playerBId) {
    return {
      ok: false,
      errorIt: 'Seleziona due giocatori diversi.',
      reason: 'Seleziona due giocatori diversi.',
    };
  }
  if (
    isPokemonDeployedInArena(normalized.arena, playerAId, pokemonAId) ||
    isPokemonDeployedInArena(normalized.arena, playerBId, pokemonBId)
  ) {
    return {
      ok: false,
      errorIt: ARENA_DEPLOYED_GUARD_ERROR,
      reason: ARENA_DEPLOYED_GUARD_ERROR,
    };
  }
  const pkmnA = pA.team.find((p) => p.instanceId === pokemonAId);
  const pkmnB = pB.team.find((p) => p.instanceId === pokemonBId);
  const swap = executePokemonSwap(
    pA.team,
    pokemonAId,
    pB.team,
    pokemonBId,
    speciesMap,
  );
  if (!swap.ok) {
    return { ok: false, errorIt: swap.errorIt };
  }

  const nextPokedexA = pkmnB
    ? markSpeciesCaught(pA.pokedex, pkmnB.speciesId)
    : normalizePokedexTracker(pA.pokedex);
  const nextPokedexB = pkmnA
    ? markSpeciesCaught(pB.pokedex, pkmnA.speciesId)
    : normalizePokedexTracker(pB.pokedex);

  const patchIdA = patchIdFactory();
  let patchIdB = patchIdFactory();
  if (patchIdB === patchIdA) {
    patchIdB = `${patchIdB}_b`;
  }

  return {
    ok: true,
    tradeEvoNames: swap.tradeEvolutionTriggers.map(
      (t) => `${t.pokemon.nickname} (${t.speciesName})`,
    ),
    firestoreFields: stripUndefined({
      [`players.${playerAId}.team`]: swap.updatedTeamA,
      [`players.${playerAId}.pokedex`]: nextPokedexA,
      [`players.${playerAId}.updatedAt`]: now,
      [`players.${playerAId}.lastPatchId`]: patchIdA,
      [`players.${playerBId}.team`]: swap.updatedTeamB,
      [`players.${playerBId}.pokedex`]: nextPokedexB,
      [`players.${playerBId}.updatedAt`]: now,
      [`players.${playerBId}.lastPatchId`]: patchIdB,
      updatedAt: now,
    }),
  };
}

/**
 * Pure helper computing Firestore partial updates for a Master Group Rest
 * (Camp Rest with optional ration consumption OR Pokémon Center full medical heal).
 */
export function applyGroupRestInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerIds: string[],
  speciesMap: Record<string, PokemonSpecies>,
  defenseMode: DefenseRuleMode,
  options: {
    mode?: GroupRestMode;
    consumeFood?: boolean;
    hours?: number;
    days?: number;
    masterFullRecovery?: boolean;
    allowMasterOverride?: boolean;
    nextDay?: boolean;
  } = {},
  patchIdFactory: () => string = generatePatchId,
  now: number = Date.now(),
): {
  affectedCount: number;
  affectedNames: string[];
  totalFoodConsumed: number;
  updatedEntries: Record<string, RoomPlayerEntry>;
  firestoreFields: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const uniqueIds = Array.from(new Set(targetPlayerIds));
  const updatedEntries: Record<string, RoomPlayerEntry> = {};
  const firestoreFields: Record<string, unknown> = {};
  const affectedNames: string[] = [];
  let totalFoodConsumed = 0;

  for (const pid of uniqueIds) {
    const entry = normalized.players[pid];
    if (!entry) continue;

    const rawZMoveUsedToday = Boolean(
      roomDoc.players?.[pid]?.trainerSheet?.zMoveUsedToday,
    );
    const entryWithZMove: RoomPlayerEntry = rawZMoveUsedToday
      ? {
          ...entry,
          trainerSheet: {
            ...(entry.trainerSheet ?? {}),
            zMoveUsedToday: true,
          },
        }
      : entry;
    const tempTrainer = buildSyntheticTrainerFromRoomPlayer(entryWithZMove);

    const restRes = runPartyRest(
      tempTrainer,
      entry.team ?? [],
      speciesMap,
      defenseMode,
      options,
    );

    totalFoodConsumed += restRes.foodConsumed;
    const patchId = patchIdFactory();
    const nextInv = restRes.updatedTrainer.inventory ?? {};
    const hasCustomInv = entry.inventory !== undefined || restRes.foodConsumed > 0;
    const trainerStateChanged =
      restRes.updatedTrainer.currentHp !== tempTrainer.currentHp ||
      restRes.updatedTrainer.currentWill !== tempTrainer.currentWill ||
      Boolean(restRes.updatedTrainer.zMoveUsedToday) !==
        Boolean(tempTrainer.zMoveUsedToday) ||
      JSON.stringify(restRes.updatedTrainer.statuses ?? []) !==
        JSON.stringify(tempTrainer.statuses ?? []);
    const nextTrainerSheet =
      entry.trainerSheet !== undefined || trainerStateChanged
        ? stripUndefined(extractTrainerSheetFromTrainer(restRes.updatedTrainer))
        : undefined;

    const updated: RoomPlayerEntry = {
      ...entry,
      team: restRes.updatedTeam,
      megaCharges: restRes.updatedTrainer.megaCharges,
      ...(hasCustomInv ? { inventory: nextInv } : {}),
      ...(nextTrainerSheet ? { trainerSheet: nextTrainerSheet } : {}),
      updatedAt: now,
      lastPatchId: patchId,
    };

    updatedEntries[pid] = updated;
    affectedNames.push(entry.trainerName);

    firestoreFields[`players.${pid}.team`] = restRes.updatedTeam;
    firestoreFields[`players.${pid}.megaCharges`] =
      restRes.updatedTrainer.megaCharges;
    if (hasCustomInv) {
      firestoreFields[`players.${pid}.inventory`] = nextInv;
    }
    if (nextTrainerSheet) {
      firestoreFields[`players.${pid}.trainerSheet`] = nextTrainerSheet;
    }
    firestoreFields[`players.${pid}.updatedAt`] = now;
    firestoreFields[`players.${pid}.lastPatchId`] = patchId;
  }

  if (affectedNames.length > 0) {
    firestoreFields.updatedAt = now;
  }

  return {
    affectedCount: affectedNames.length,
    affectedNames,
    totalFoodConsumed,
    updatedEntries,
    firestoreFields: stripUndefined(firestoreFields),
  };
}

export type GiftPokemonDestination = 'added_to_team' | 'sent_to_pc';

export interface ApplyGiftPokemonResult {
  ok: boolean;
  reason?: string;
  destination?: GiftPokemonDestination;
  updatedEntry?: RoomPlayerEntry;
  logEntry?: CombatLogEntry;
  firestoreFields?: Record<string, unknown>;
}

/**
 * Consegna un Pokémon dal Master a un giocatore in stanza:
 * - se team.length < 6 -> inserito in `team` (`added_to_team`)
 * - altrimenti -> inserito in `pcBox` (`sent_to_pc`)
 * Segna la specie come catturata nel Pokédex del destinatario e aggiunge log.
 */
export function applyGiftPokemonInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  pokemon: PokemonInstance,
  options?: { sourceLabel?: string; giftedByLabel?: string },
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): ApplyGiftPokemonResult {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const entry = normalizedDoc.players[targetPlayerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore destinatario non trovato nella stanza.' };
  }

  const team = Array.isArray(entry.team) ? entry.team : [];
  const pcBox = normalizePcBox(entry.pcBox);
  const existingIds = new Set<string>([
    ...team.map((p) => p.instanceId),
    ...pcBox.map((p) => p.instanceId),
  ]);
  const normalizedPkmn = normalizePokemonInstance({
    ...pokemon,
    instanceId: buildUniquePokemonInstanceId(pokemon.instanceId, existingIds, now),
    isWild: false,
  });
  const res = addCaughtOrObtainedPokemonToLists(team, pcBox, normalizedPkmn);
  if (!res.ok) {
    return { ok: false, reason: res.reason };
  }
  const destination: GiftPokemonDestination = res.destination;
  const nextPokedex = markSpeciesCaught(entry.pokedex, normalizedPkmn.speciesId);

  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    team: res.team,
    pcBox: res.pcBox,
    pokedex: nextPokedex,
    updatedAt: now,
    lastPatchId: patchId,
  };

  const destLabel = destination === 'added_to_team' ? 'in Squadra' : 'nel Box PC';
  const sender = options?.giftedByLabel?.trim() || 'Il Master';
  const sourceSuffix = options?.sourceLabel?.trim()
    ? ` (${options.sourceLabel.trim()})`
    : '';
  const logEntry = makeLocalLogEntry(
    normalizedDoc.arena.round,
    'info',
    `🎁 ${sender} ha consegnato ${normalizedPkmn.nickname} a ${entry.trainerName} (${destLabel})${sourceSuffix}.`,
    now,
  );
  const nextCombatLog = [logEntry, ...(normalizedDoc.arena.combatLog ?? [])].slice(0, 40);

  return {
    ok: true,
    destination,
    updatedEntry,
    logEntry,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.team`]: res.team,
      [`players.${targetPlayerId}.pcBox`]: res.pcBox,
      [`players.${targetPlayerId}.pokedex`]: nextPokedex,
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      'arena.combatLog': nextCombatLog,
      updatedAt: now,
    }),
  };
}
