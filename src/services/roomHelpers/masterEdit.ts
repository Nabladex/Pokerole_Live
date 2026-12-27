import {
  normalizePokedexTracker,
} from '../../engine';
import { normalizePokemonEggs } from '../../engine/trainerNormalize';
import {
  MAX_AVATAR_DATA_URL_BYTES,
  sanitizeImageUrl,
} from '../../utils/mapImage';
import type {
  ActiveStatus,
  ArenaState,
  CombatLogEntry,
  PokemonInstance,
  StatusAilmentId,
  TrainerBadge,
} from '../../types';
import {
  cleanPokemonOnSwitchOut,
} from './combatAbilities';
import {
  normalizePcBox,
  normalizePokemonInstance,
  normalizeRoomDocument,
  normalizeRoomPlayerTrainerSheet,
} from './normalize';
import {
  applyWithdrawPokemonInRoomDoc,
  depositPokemonToPcBox,
  isPokemonDeployedInArena,
  realignArenaAfterSwitchOut,
} from './players';
import {
  ARENA_DEPLOYED_GUARD_ERROR,
  DEFAULT_ROOM_PLAYER_MONEY,
  MAX_ROOM_PLAYER_MEGA_CHARGES,
  MAX_ROOM_PLAYER_MONEY,
  generatePatchId,
  isPlainObject,
  makeLocalLogEntry,
  sanitizeFiniteInt,
  stripUndefined,
  type RoomDocument,
  type RoomPlayerEntry,
  type RoomPlayerTrainerSheet,
} from './shared';

export type MasterPlayerPokemonLocation = 'team' | 'pcBox';

export interface MasterPlayerPokemonAtomicOps {
  toggleStatusId?: StatusAilmentId;
  clearStatuses?: boolean;
  hpDelta?: number;
  maxHp?: number;
  willDelta?: number;
  maxWill?: number;
  tpDelta?: number;
  clearHeldItem?: boolean;
  clearNotes?: boolean;
}

export type MasterPlayerPokemonPatch = Partial<PokemonInstance> & {
  atomicOps?: MasterPlayerPokemonAtomicOps;
};

export interface MasterMovePlayerPokemonOptions {
  blockIfDeployedInArena?: boolean;
}

export interface ApplyMasterPlayerEditResult {
  ok: boolean;
  reason?: string;
  updatedEntry?: RoomPlayerEntry;
  updatedPokemon?: PokemonInstance;
  logEntry?: CombatLogEntry;
  firestoreFields?: Record<string, unknown>;
}

/**
 * Permette al Master di aggiornare un Pokémon nella squadra o nel Box PC di un giocatore.
 */
export function applyMasterUpdatePlayerPokemonInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  pokemonId: string,
  patch: MasterPlayerPokemonPatch,
  location: MasterPlayerPokemonLocation,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): ApplyMasterPlayerEditResult {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const entry = normalizedDoc.players[targetPlayerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }

  const list =
    location === 'team'
      ? Array.isArray(entry.team)
        ? entry.team
        : []
      : normalizePcBox(entry.pcBox);

  const atomicOps =
    isPlainObject(patch) && isPlainObject(patch.atomicOps)
      ? (patch.atomicOps as MasterPlayerPokemonAtomicOps)
      : undefined;

  const cleanedPatch: Record<string, unknown> = {};
  if (isPlainObject(patch)) {
    for (const [k, v] of Object.entries(patch as Record<string, unknown>)) {
      if (k === 'atomicOps') continue;
      if (v !== undefined) {
        cleanedPatch[k] = v;
      }
    }
  }
  const shouldClearHeldItem =
    Boolean(atomicOps?.clearHeldItem) ||
    ('heldItem' in cleanedPatch &&
      (cleanedPatch.heldItem === '' || cleanedPatch.heldItem === null));
  if (shouldClearHeldItem) {
    delete cleanedPatch.heldItem;
  }
  const shouldClearNotes =
    Boolean(atomicOps?.clearNotes) ||
    ('notes' in cleanedPatch &&
      (cleanedPatch.notes === '' || cleanedPatch.notes === null));
  if (shouldClearNotes) {
    delete cleanedPatch.notes;
  }

  let updatedPokemon: PokemonInstance | null = null;
  const nextList = list.map((member) => {
    if (member.instanceId !== pokemonId) return member;
    const merged: PokemonInstance = {
      ...member,
      ...(cleanedPatch as Partial<PokemonInstance>),
      instanceId: member.instanceId,
    };

    // Preserve previous valid vitals if a direct patch supplies NaN/Infinity/non-number;
    // finite non-negative overrides (including boss values above derived max) remain intact.
    for (const key of [
      'currentHp',
      'currentWill',
      'trainingPoints',
      'happiness',
      'loyalty',
    ] as const) {
      if (key in cleanedPatch) {
        const candidateVal = cleanedPatch[key];
        if (typeof candidateVal !== 'number' || !Number.isFinite(candidateVal)) {
          merged[key] = member[key];
        }
      }
    }

    if (atomicOps) {
      if (atomicOps.clearStatuses) {
        merged.statuses = [];
      } else if (typeof atomicOps.toggleStatusId === 'string') {
        const prevStatuses: ActiveStatus[] = Array.isArray(merged.statuses)
          ? merged.statuses
          : [];
        const statusId = atomicOps.toggleStatusId;
        const exists = prevStatuses.some((s) => s.id === statusId);
        merged.statuses = exists
          ? prevStatuses.filter((s) => s.id !== statusId)
          : [
              ...prevStatuses,
              { id: statusId, roundsElapsed: 0, treatmentSuccesses: 0 },
            ];
      }

      if (typeof atomicOps.hpDelta === 'number' && Number.isFinite(atomicOps.hpDelta)) {
        const prevHp = sanitizeFiniteInt(merged.currentHp);
        const rawHp = prevHp + Math.trunc(atomicOps.hpDelta);
        const maxHpCap =
          typeof atomicOps.maxHp === 'number' && Number.isFinite(atomicOps.maxHp)
            ? Math.max(0, Math.trunc(atomicOps.maxHp))
            : undefined;
        merged.currentHp =
          maxHpCap !== undefined
            ? Math.min(maxHpCap, Math.max(0, rawHp))
            : Math.max(0, rawHp);
      }

      if (typeof atomicOps.willDelta === 'number' && Number.isFinite(atomicOps.willDelta)) {
        const prevWill = sanitizeFiniteInt(merged.currentWill);
        const rawWill = prevWill + Math.trunc(atomicOps.willDelta);
        const maxWillCap =
          typeof atomicOps.maxWill === 'number' && Number.isFinite(atomicOps.maxWill)
            ? Math.max(0, Math.trunc(atomicOps.maxWill))
            : undefined;
        merged.currentWill =
          maxWillCap !== undefined
            ? Math.min(maxWillCap, Math.max(0, rawWill))
            : Math.max(0, rawWill);
      }

      if (typeof atomicOps.tpDelta === 'number' && Number.isFinite(atomicOps.tpDelta)) {
        const prevTp = Math.max(0, sanitizeFiniteInt(merged.trainingPoints));
        merged.trainingPoints = Math.max(0, prevTp + Math.trunc(atomicOps.tpDelta));
      }
    }

    if (shouldClearHeldItem) {
      delete merged.heldItem;
      delete merged.leftoversHealedTotal;
    } else if (
      'heldItem' in cleanedPatch &&
      cleanedPatch.heldItem !== member.heldItem
    ) {
      delete merged.leftoversHealedTotal;
    }
    if (shouldClearNotes) {
      delete merged.notes;
    }
    updatedPokemon = normalizePokemonInstance(merged);
    return updatedPokemon;
  });

  if (!updatedPokemon) {
    return {
      ok: false,
      reason:
        location === 'team'
          ? 'Pokémon non trovato nella squadra del giocatore.'
          : 'Pokémon non trovato nel Box PC del giocatore.',
    };
  }

  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    ...(location === 'team' ? { team: nextList } : { pcBox: nextList }),
    updatedAt: now,
    lastPatchId: patchId,
  };

  const whereLabel = location === 'team' ? 'Squadra' : 'Box PC';
  const pkmnName = (updatedPokemon as PokemonInstance).nickname;
  const logEntry = makeLocalLogEntry(
    normalizedDoc.arena.round,
    'info',
    `🛠️ Il Master ha aggiornato ${pkmnName} di ${entry.trainerName} (${whereLabel}).`,
    now,
  );
  const nextCombatLog = [logEntry, ...(normalizedDoc.arena.combatLog ?? [])].slice(0, 40);

  return {
    ok: true,
    updatedEntry,
    updatedPokemon,
    logEntry,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.${location}`]: nextList,
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      'arena.combatLog': nextCombatLog,
      updatedAt: now,
    }),
  };
}

/**
 * Permette al Master di spostare un Pokémon di un giocatore tra Squadra e Box PC
 * rispettando le guardie canoniche (min. 1 in squadra, max 6 in squadra).
 * Se `options.blockIfDeployedInArena` è attivo, rifiuta lo spostamento `to_pc`
 * di un Pokémon schierato in Arena con messaggio esplicito; altrimenti mantiene
 * il riallineamento atomico dell'Arena per retrocompatibilità.
 */
export function applyMasterMovePlayerPokemonInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  pokemonId: string,
  direction: 'to_pc' | 'to_team',
  patchId: string = generatePatchId(),
  now: number = Date.now(),
  options?: MasterMovePlayerPokemonOptions,
): ApplyMasterPlayerEditResult {
  const normalizedDoc = normalizeRoomDocument(roomDoc);

  if (direction === 'to_team') {
    const res = applyWithdrawPokemonInRoomDoc(
      normalizedDoc,
      targetPlayerId,
      pokemonId,
      patchId,
      now,
    );
    if (!res.ok || !res.updatedEntry || !res.firestoreFields) {
      return { ok: false, reason: res.reason };
    }
    const movedPokemon = res.updatedEntry.team.find(
      (p) => p.instanceId === pokemonId,
    );
    const logEntry = makeLocalLogEntry(
      normalizedDoc.arena.round,
      'info',
      `🛠️ Il Master ha spostato ${movedPokemon?.nickname ?? 'un Pokémon'} di ${res.updatedEntry.trainerName} in Squadra.`,
      now,
    );
    const nextCombatLog = [logEntry, ...(normalizedDoc.arena.combatLog ?? [])].slice(0, 40);
    return {
      ok: true,
      updatedEntry: res.updatedEntry,
      updatedPokemon: movedPokemon,
      logEntry,
      firestoreFields: stripUndefined({
        ...res.firestoreFields,
        'arena.combatLog': nextCombatLog,
        updatedAt: now,
      }),
    };
  }

  const entry = normalizedDoc.players[targetPlayerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }
  const wasDeployedInArena = isPokemonDeployedInArena(
    normalizedDoc.arena,
    targetPlayerId,
    pokemonId,
  );
  if (wasDeployedInArena && options?.blockIfDeployedInArena) {
    return { ok: false, reason: ARENA_DEPLOYED_GUARD_ERROR };
  }

  const team = Array.isArray(entry.team) ? entry.team : [];
  const pcBox = normalizePcBox(entry.pcBox);
  const depositRes = depositPokemonToPcBox(team, pcBox, pokemonId);
  if (!depositRes.ok) {
    return { ok: false, reason: depositRes.reason };
  }

  const nextPcBox = wasDeployedInArena
    ? depositRes.pcBox.map((p) =>
        p.instanceId === pokemonId ? cleanPokemonOnSwitchOut(p) : p,
      )
    : depositRes.pcBox;
  const movedPokemon = nextPcBox.find((p) => p.instanceId === pokemonId);

  const updatedEntry: RoomPlayerEntry = {
    ...entry,
    team: depositRes.team,
    pcBox: nextPcBox,
    updatedAt: now,
    lastPatchId: patchId,
  };

  const logEntry = makeLocalLogEntry(
    normalizedDoc.arena.round,
    'info',
    `🛠️ Il Master ha spostato ${movedPokemon?.nickname ?? 'un Pokémon'} di ${updatedEntry.trainerName} nel Box PC.`,
    now,
  );

  if (wasDeployedInArena) {
    const realigned = realignArenaAfterSwitchOut({
      arena: normalizedDoc.arena,
      playerId: targetPlayerId,
      outgoingInstanceId: pokemonId,
    });
    const nextArena: ArenaState = {
      ...realigned,
      combatLog: [logEntry, ...(realigned.combatLog ?? [])].slice(0, 40),
    };
    return {
      ok: true,
      updatedEntry,
      updatedPokemon: movedPokemon,
      logEntry,
      firestoreFields: stripUndefined({
        [`players.${targetPlayerId}.team`]: depositRes.team,
        [`players.${targetPlayerId}.pcBox`]: nextPcBox,
        [`players.${targetPlayerId}.updatedAt`]: now,
        [`players.${targetPlayerId}.lastPatchId`]: patchId,
        arena: nextArena,
        updatedAt: now,
      }),
    };
  }

  const nextCombatLog = [logEntry, ...(normalizedDoc.arena.combatLog ?? [])].slice(0, 40);
  return {
    ok: true,
    updatedEntry,
    updatedPokemon: movedPokemon,
    logEntry,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.team`]: depositRes.team,
      [`players.${targetPlayerId}.pcBox`]: nextPcBox,
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      'arena.combatLog': nextCombatLog,
      updatedAt: now,
    }),
  };
}

export type MasterPlayerTrainerPatch = Partial<
  Pick<
    RoomPlayerEntry,
    | 'trainerName'
    | 'trainerRank'
    | 'money'
    | 'inventory'
    | 'megaCharges'
    | 'pokedex'
    | 'eggs'
    | 'ribbons'
    | 'badges'
    | 'badgeList'
  >
> & {
  moneyDelta?: number;
  megaChargesDelta?: number;
  inventoryDeltas?: Record<string, number>;
  removeInventoryItemIds?: string[];
  addBadge?: TrainerBadge;
  removeBadgeId?: string;
  addRibbon?: string;
  removeRibbon?: { name: string; index?: number };
  removeEggId?: string;
  trainerSheetPatch?: Partial<
    Pick<RoomPlayerTrainerSheet, 'avatarUrl' | 'currentHp' | 'currentWill' | 'statuses'>
  > & {
    clearAvatarUrl?: boolean;
  };
};

/**
 * Permette al Master di aggiornare i campi della scheda Allenatore di un giocatore.
 * Supporta sia patch espliciti (retrocompatibili) sia operazioni atomiche su collezioni
 * e contatori per preservare le modifiche concorrenti del Giocatore.
 */
export function applyMasterUpdatePlayerTrainerInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  trainerPatch: MasterPlayerTrainerPatch,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  updatedEntry?: RoomPlayerEntry;
  logEntry?: CombatLogEntry;
  firestoreFields?: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const entry = normalizedDoc.players[targetPlayerId];
  if (!entry) {
    return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  }

  const allowedFields: Record<string, unknown> = {};
  const nextEntry: RoomPlayerEntry = { ...entry };
  let badgeTouched = false;

  const assign = <K extends keyof Pick<
    RoomPlayerEntry,
    | 'trainerName'
    | 'trainerRank'
    | 'money'
    | 'inventory'
    | 'megaCharges'
    | 'pokedex'
    | 'eggs'
    | 'ribbons'
    | 'badges'
    | 'badgeList'
  >>(
    key: K,
    value: RoomPlayerEntry[K],
  ) => {
    if (value === undefined) return;
    (nextEntry as unknown as Record<string, unknown>)[key] = value;
    allowedFields[`players.${targetPlayerId}.${String(key)}`] = value;
  };

  if (typeof trainerPatch.trainerName === 'string') {
    const trimmedName = trainerPatch.trainerName.trim();
    if (trimmedName.length > 0) {
      assign('trainerName', trimmedName);
    }
  }
  if (
    typeof trainerPatch.trainerRank === 'string' &&
    trainerPatch.trainerRank.trim().length > 0
  ) {
    assign('trainerRank', trainerPatch.trainerRank);
  }
  if (trainerPatch.money !== undefined) {
    assign(
      'money',
      Math.min(MAX_ROOM_PLAYER_MONEY, Math.max(0, sanitizeFiniteInt(trainerPatch.money))),
    );
  } else if (
    typeof trainerPatch.moneyDelta === 'number' &&
    Number.isFinite(trainerPatch.moneyDelta) &&
    Math.trunc(trainerPatch.moneyDelta) !== 0
  ) {
    const baseMoney = Math.min(
      MAX_ROOM_PLAYER_MONEY,
      Math.max(
        0,
        sanitizeFiniteInt(entry.money ?? DEFAULT_ROOM_PLAYER_MONEY),
      ),
    );
    const nextMoney = Math.min(
      MAX_ROOM_PLAYER_MONEY,
      Math.max(0, baseMoney + Math.trunc(trainerPatch.moneyDelta)),
    );
    assign('money', nextMoney);
  }

  if (isPlainObject(trainerPatch.inventory)) {
    const cleanInv: Record<string, number> = {};
    for (const [itemId, qty] of Object.entries(trainerPatch.inventory)) {
      const safeQty = sanitizeFiniteInt(qty);
      if (itemId.trim().length > 0 && safeQty > 0) {
        cleanInv[itemId] = safeQty;
      }
    }
    assign('inventory', cleanInv);
  } else if (
    isPlainObject(trainerPatch.inventoryDeltas) ||
    (Array.isArray(trainerPatch.removeInventoryItemIds) &&
      trainerPatch.removeInventoryItemIds.length > 0)
  ) {
    const cleanInv: Record<string, number> = {};
    if (isPlainObject(entry.inventory)) {
      for (const [itemId, qty] of Object.entries(entry.inventory)) {
        const safeQty = sanitizeFiniteInt(qty);
        if (itemId.trim().length > 0 && safeQty > 0) {
          cleanInv[itemId] = safeQty;
        }
      }
    }
    let invChanged = false;
    if (isPlainObject(trainerPatch.inventoryDeltas)) {
      for (const [itemId, rawDelta] of Object.entries(trainerPatch.inventoryDeltas)) {
        const cleanId = itemId.trim();
        if (!cleanId || typeof rawDelta !== 'number' || !Number.isFinite(rawDelta)) {
          continue;
        }
        const delta = Math.trunc(rawDelta);
        if (delta === 0) continue;
        const prevQty = cleanInv[cleanId] ?? 0;
        const nextQty = prevQty + delta;
        if (nextQty <= 0) {
          if (cleanId in cleanInv) {
            delete cleanInv[cleanId];
            invChanged = true;
          }
        } else {
          cleanInv[cleanId] = nextQty;
          invChanged = true;
        }
      }
    }
    if (Array.isArray(trainerPatch.removeInventoryItemIds)) {
      for (const rawId of trainerPatch.removeInventoryItemIds) {
        if (typeof rawId !== 'string') continue;
        const cleanId = rawId.trim();
        if (cleanId && cleanId in cleanInv) {
          delete cleanInv[cleanId];
          invChanged = true;
        }
      }
    }
    if (invChanged) {
      assign('inventory', cleanInv);
    }
  }

  if (trainerPatch.megaCharges !== undefined) {
    assign(
      'megaCharges',
      Math.min(
        MAX_ROOM_PLAYER_MEGA_CHARGES,
        Math.max(0, sanitizeFiniteInt(trainerPatch.megaCharges)),
      ),
    );
  } else if (
    typeof trainerPatch.megaChargesDelta === 'number' &&
    Number.isFinite(trainerPatch.megaChargesDelta) &&
    Math.trunc(trainerPatch.megaChargesDelta) !== 0
  ) {
    const baseCharges = Math.min(
      MAX_ROOM_PLAYER_MEGA_CHARGES,
      Math.max(
        0,
        sanitizeFiniteInt(entry.megaCharges ?? MAX_ROOM_PLAYER_MEGA_CHARGES),
      ),
    );
    const nextCharges = Math.min(
      MAX_ROOM_PLAYER_MEGA_CHARGES,
      Math.max(0, baseCharges + Math.trunc(trainerPatch.megaChargesDelta)),
    );
    assign('megaCharges', nextCharges);
  }

  if (isPlainObject(trainerPatch.pokedex)) {
    assign('pokedex', normalizePokedexTracker(trainerPatch.pokedex));
  }

  if (Array.isArray(trainerPatch.eggs)) {
    assign('eggs', normalizePokemonEggs(trainerPatch.eggs));
  } else if (
    typeof trainerPatch.removeEggId === 'string' &&
    trainerPatch.removeEggId.trim().length > 0
  ) {
    const prevEggs = Array.isArray(entry.eggs) ? entry.eggs : [];
    const nextEggs = prevEggs.filter((e) => e.id !== trainerPatch.removeEggId);
    if (nextEggs.length !== prevEggs.length) {
      assign('eggs', nextEggs);
    }
  }

  if (Array.isArray(trainerPatch.ribbons)) {
    assign(
      'ribbons',
      trainerPatch.ribbons
        .filter((r): r is string => typeof r === 'string')
        .map((r) => r.trim())
        .filter((r) => r.length > 0),
    );
  } else if (
    typeof trainerPatch.addRibbon === 'string' &&
    trainerPatch.addRibbon.trim().length > 0
  ) {
    const prevRibbons = Array.isArray(entry.ribbons) ? entry.ribbons : [];
    assign('ribbons', [...prevRibbons, trainerPatch.addRibbon.trim()]);
  } else if (
    isPlainObject(trainerPatch.removeRibbon) &&
    typeof trainerPatch.removeRibbon.name === 'string'
  ) {
    const prevRibbons = Array.isArray(entry.ribbons) ? entry.ribbons : [];
    const targetName = trainerPatch.removeRibbon.name;
    const targetIdx = trainerPatch.removeRibbon.index;
    let removeAt = -1;
    if (
      typeof targetIdx === 'number' &&
      Number.isInteger(targetIdx) &&
      targetIdx >= 0 &&
      targetIdx < prevRibbons.length &&
      prevRibbons[targetIdx] === targetName
    ) {
      removeAt = targetIdx;
    } else {
      removeAt = prevRibbons.indexOf(targetName);
    }
    if (removeAt >= 0) {
      assign(
        'ribbons',
        prevRibbons.filter((_, i) => i !== removeAt),
      );
    }
  }

  if (Array.isArray(trainerPatch.badgeList)) {
    assign(
      'badgeList',
      trainerPatch.badgeList.filter(isPlainObject) as unknown as TrainerBadge[],
    );
    badgeTouched = true;
  } else if (
    isPlainObject(trainerPatch.addBadge) &&
    typeof trainerPatch.addBadge.name === 'string' &&
    trainerPatch.addBadge.name.trim().length > 0
  ) {
    const prevList = Array.isArray(entry.badgeList) ? entry.badgeList : [];
    const prevCount = Math.max(
      sanitizeFiniteInt(entry.badges ?? 0),
      prevList.length,
    );
    const badgeId =
      typeof trainerPatch.addBadge.id === 'string' &&
      trainerPatch.addBadge.id.trim().length > 0
        ? trainerPatch.addBadge.id.trim()
        : `badge-${now}-${Math.random().toString(36).slice(2, 5)}`;
    const cleanGym =
      typeof trainerPatch.addBadge.gym === 'string' &&
      trainerPatch.addBadge.gym.trim().length > 0
        ? trainerPatch.addBadge.gym.trim()
        : undefined;
    const nextBadge: TrainerBadge = {
      id: badgeId,
      name: trainerPatch.addBadge.name.trim(),
      ...(cleanGym !== undefined ? { gym: cleanGym } : {}),
    };
    const nextList = [...prevList, nextBadge];
    assign('badgeList', nextList);
    assign('badges', Math.max(prevCount + 1, nextList.length));
    badgeTouched = true;
  } else if (
    typeof trainerPatch.removeBadgeId === 'string' &&
    trainerPatch.removeBadgeId.trim().length > 0
  ) {
    const prevList = Array.isArray(entry.badgeList) ? entry.badgeList : [];
    const prevCount = Math.max(
      sanitizeFiniteInt(entry.badges ?? 0),
      prevList.length,
    );
    const nextList = prevList.filter((b) => b.id !== trainerPatch.removeBadgeId);
    if (nextList.length !== prevList.length) {
      assign('badgeList', nextList);
      assign('badges', Math.max(nextList.length, prevCount - 1));
      badgeTouched = true;
    }
  }

  if (trainerPatch.badges !== undefined) {
    assign('badges', Math.max(0, sanitizeFiniteInt(trainerPatch.badges)));
    badgeTouched = true;
  }

  const effectiveBadgeListLen = Array.isArray(nextEntry.badgeList)
    ? nextEntry.badgeList.length
    : 0;
  const currentBadges = Math.max(0, sanitizeFiniteInt(nextEntry.badges ?? 0));
  if (badgeTouched && currentBadges < effectiveBadgeListLen) {
    assign('badges', effectiveBadgeListLen);
  }

  if (isPlainObject(trainerPatch.trainerSheetPatch)) {
    const sp = trainerPatch.trainerSheetPatch;
    const prevSheet = normalizeRoomPlayerTrainerSheet(entry.trainerSheet) ?? {};
    const mergedRaw: Record<string, unknown> = { ...prevSheet };
    let sheetTouched = false;

    if (sp.clearAvatarUrl === true) {
      delete mergedRaw.avatarUrl;
      sheetTouched = true;
    } else if (typeof sp.avatarUrl === 'string' && sp.avatarUrl.trim().length > 0) {
      const sanitizedAvatarUrl = sanitizeImageUrl(sp.avatarUrl, {
        allowExternalHttps: false,
        maxDataUrlBytes: MAX_AVATAR_DATA_URL_BYTES,
      });
      if (sanitizedAvatarUrl) {
        mergedRaw.avatarUrl = sanitizedAvatarUrl;
        sheetTouched = true;
      }
    }
    if (typeof sp.currentHp === 'number' && Number.isFinite(sp.currentHp)) {
      mergedRaw.currentHp = Math.max(0, Math.floor(sp.currentHp));
      sheetTouched = true;
    }
    if (typeof sp.currentWill === 'number' && Number.isFinite(sp.currentWill)) {
      mergedRaw.currentWill = Math.max(0, Math.floor(sp.currentWill));
      sheetTouched = true;
    }
    if (Array.isArray(sp.statuses)) {
      mergedRaw.statuses = sp.statuses;
      sheetTouched = true;
    }

    if (sheetTouched) {
      const normalizedSheet = normalizeRoomPlayerTrainerSheet(mergedRaw) ?? {};
      nextEntry.trainerSheet = normalizedSheet;
      allowedFields[`players.${targetPlayerId}.trainerSheet`] = normalizedSheet;
    }
  }

  if (Object.keys(allowedFields).length === 0) {
    return { ok: false, reason: 'Nessuna modifica da applicare.' };
  }

  nextEntry.updatedAt = now;
  nextEntry.lastPatchId = patchId;

  const logEntry = makeLocalLogEntry(
    normalizedDoc.arena.round,
    'info',
    `🛠️ Il Master ha aggiornato la scheda Allenatore di ${nextEntry.trainerName}.`,
    now,
  );
  const nextCombatLog = [logEntry, ...(normalizedDoc.arena.combatLog ?? [])].slice(0, 40);

  return {
    ok: true,
    updatedEntry: nextEntry,
    logEntry,
    firestoreFields: stripUndefined({
      ...allowedFields,
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      'arena.combatLog': nextCombatLog,
      updatedAt: now,
    }),
  };
}
