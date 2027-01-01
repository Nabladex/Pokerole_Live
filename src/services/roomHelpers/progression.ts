import {
  MAX_EGG_INCUBATION_DAYS,
  MAX_EXTENDED_CHECK_DICE,
  MAX_MANUAL_NEW_DAY_DAYS,
  MIN_EGG_TOTAL_DAYS,
  addExtendedCheckContribution,
  advanceExtendedCheckRound,
  applyItemToPokemon,
  applyMedicineTreatment,
  applyPokemonCenterHeal,
  applyVitaminToPokemon,
  awardTrainerBadge,
  awardTrainerRibbon,
  buildHatchedPokemonFromEgg,
  checkEnvChallengeItemUseBlock,
  closeExtendedCheck,
  createExtendedCheck,
  createPokemonEgg,
  evolvePokemon,
  executeManualNewDayTick,
  getEvolutionReadiness,
  markSpeciesCaught,
  markSpeciesSeen,
  normalizePokedexTracker,
  normalizePokemonEgg,
  normalizeTrainer,
  type CreateExtendedCheckInput,
  type RareCandyTargetAttribute,
} from '../../engine';
import { normalizeSceneClock } from '../../engine/sceneClock';
import type {
  ArenaState,
  CampaignJournalState,
  DefenseRuleMode,
  ExtendedCheckContribution,
  ExtendedCheckState,
  ItemData,
  ManualNewDayOptions,
  ManualNewDayReport,
  MoveData,
  PokemonEgg,
  PokemonInstance,
  PokemonSpecies,
  SceneClock,
  Trainer,
} from '../../types';
import {
  normalizeCampaignJournalState,
  normalizeRoomDocument,
} from './normalize';
import {
  addCaughtOrObtainedPokemonToLists,
  type CaughtPokemonDestination,
} from './pcBoxLists';
import {
  DEFAULT_ROOM_PLAYER_MONEY,
  PLAYER_BOUNDS,
  buildSyntheticTrainerFromRoomPlayer,
  clampNonNegativeBoundedInt,
  extractTrainerSheetFromTrainer,
  generatePatchId,
  makeLocalLogEntry,
  sanitizeBoundedInventory,
  sanitizeFiniteInt,
  stripUndefined,
  type RoomDocument,
  type RoomManualNewDayReport,
  type RoomRole,
} from './shared';

export const ROOM_NEW_DAY_REPORT_BOUNDS = {
  maxSummaryLines: 40,
  maxSummaryLineLength: 320,
  maxWarnings: 40,
  maxWarningLength: 320,
  maxPickupFinds: 60,
  maxReadyEggs: 60,
  maxOutcomePickupFinds: 30,
  maxOutcomeWarnings: 20,
  maxOutcomeReadyEggs: 30,
  maxOutcomeExpiredVitamins: 30,
  maxCombatLogTextLength: 500,
} as const;

function truncateReportText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  if (maxLength <= 1) return text.slice(0, Math.max(0, maxLength));
  return `${text.slice(0, maxLength - 1)}…`;
}

function compactReportStringArray(
  lines: readonly string[],
  maxItems: number,
  maxLineLength: number,
  overflowLabel: (omitted: number) => string,
): string[] {
  if (lines.length <= maxItems) {
    return lines.map((line) => truncateReportText(line, maxLineLength));
  }
  const keptCount = Math.max(1, maxItems - 1);
  const omitted = lines.length - keptCount;
  return [
    ...lines.slice(0, keptCount).map((line) => truncateReportText(line, maxLineLength)),
    truncateReportText(overflowLabel(omitted), maxLineLength),
  ];
}

function compactTrainerOutcomeForRoomReport(
  outcome: ManualNewDayReport['trainerOutcome'],
): ManualNewDayReport['trainerOutcome'] {
  return {
    ...outcome,
    pickupFinds: outcome.pickupFinds.slice(
      0,
      ROOM_NEW_DAY_REPORT_BOUNDS.maxOutcomePickupFinds,
    ),
    readyToHatchEggIds: outcome.readyToHatchEggIds.slice(
      0,
      ROOM_NEW_DAY_REPORT_BOUNDS.maxOutcomeReadyEggs,
    ),
    ...(outcome.expiredVitamins
      ? {
          expiredVitamins: outcome.expiredVitamins.slice(
            0,
            ROOM_NEW_DAY_REPORT_BOUNDS.maxOutcomeExpiredVitamins,
          ),
        }
      : {}),
    warningsIt: compactReportStringArray(
      outcome.warningsIt,
      ROOM_NEW_DAY_REPORT_BOUNDS.maxOutcomeWarnings,
      ROOM_NEW_DAY_REPORT_BOUNDS.maxWarningLength,
      (omitted) => `… (+${omitted} altri avvisi)`,
    ),
  };
}

export interface RoomVitaminPayload {
  targetPlayerId: string;
  pokemonId: string;
  item: ItemData;
  species: PokemonSpecies;
  defenseMode: DefenseRuleMode;
  allowMasterOverride?: boolean;
  consumeFromBag?: boolean;
  targetAttribute?: RareCandyTargetAttribute;
}

export function applyVitaminInRoomDoc(
  roomDoc: RoomDocument,
  payload: RoomVitaminPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  messageIt: string;
  updatedPokemon?: PokemonInstance;
  updatedInventory?: Record<string, number>;
  firestoreFields?: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const player = normalizedDoc.players[payload.targetPlayerId];
  if (!player) {
    return { ok: false, messageIt: 'Giocatore non trovato nella Stanza.' };
  }
  const pokemon = player.team.find((p) => p.instanceId === payload.pokemonId);
  if (!pokemon) {
    return { ok: false, messageIt: 'Pokémon non trovato nella squadra del giocatore.' };
  }

  const trainerView: Trainer = normalizeTrainer({
    name: player.trainerName,
    rank: player.trainerRank,
    money: player.money ?? DEFAULT_ROOM_PLAYER_MONEY,
    inventory: { ...(player.inventory ?? {}) },
  });

  const res = applyVitaminToPokemon(
    trainerView,
    pokemon,
    payload.species,
    payload.item,
    payload.defenseMode,
    {
      consumeFromBag: payload.consumeFromBag ?? true,
      allowMasterOverride: payload.allowMasterOverride ?? false,
      targetAttribute: payload.targetAttribute,
    },
  );
  if (!res.ok) {
    return { ok: false, messageIt: res.messageIt };
  }

  const nextTeam = player.team.map((p) =>
    p.instanceId === payload.pokemonId ? res.updatedPokemon : p,
  );
  const nextInventory = { ...(res.updatedTrainer.inventory ?? {}) };
  const logEntry = makeLocalLogEntry(
    normalizedDoc.arena.round,
    'info',
    `💊 ${res.messageIt}`,
    now,
  );
  const nextArena: ArenaState = {
    ...normalizedDoc.arena,
    combatLog: [logEntry, ...(normalizedDoc.arena.combatLog ?? [])].slice(0, 40),
  };

  return {
    ok: true,
    messageIt: res.messageIt,
    updatedPokemon: res.updatedPokemon,
    updatedInventory: nextInventory,
    firestoreFields: stripUndefined({
      [`players.${payload.targetPlayerId}.team`]: nextTeam,
      [`players.${payload.targetPlayerId}.inventory`]: nextInventory,
      [`players.${payload.targetPlayerId}.updatedAt`]: now,
      [`players.${payload.targetPlayerId}.lastPatchId`]: patchId,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export interface RoomMedicineTreatmentPayload {
  actorPlayerId: string;
  targetPlayerId: string;
  pokemonId: string;
  targetMaxHp: number;
  successes: number;
  mode: 'lethal' | 'status' | 'hp';
  consumedItemId?: string;
  allowMasterOverride?: boolean;
  isReviveItem?: boolean;
}

export function applyMedicineTreatmentInRoomDoc(
  roomDoc: RoomDocument,
  payload: RoomMedicineTreatmentPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  summaryIt: string;
  updatedPokemon?: PokemonInstance;
  updatedInventory?: Record<string, number>;
  firestoreFields?: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const targetPlayer = normalizedDoc.players[payload.targetPlayerId];
  const actorPlayer = normalizedDoc.players[payload.actorPlayerId];
  if (!targetPlayer || !actorPlayer) {
    return { ok: false, summaryIt: 'Giocatore non trovato nella Stanza.' };
  }
  const pokemon = targetPlayer.team.find((p) => p.instanceId === payload.pokemonId);
  if (!pokemon) {
    return {
      ok: false,
      summaryIt: 'Pokémon non trovato nella squadra del giocatore.',
    };
  }

  const actorInventory: Record<string, number> = {
    ...(actorPlayer.inventory ?? {}),
  };

  if (
    normalizedDoc.arena.battleStatus === 'active' &&
    Boolean(payload.consumedItemId)
  ) {
    const itemBlock = checkEnvChallengeItemUseBlock(
      normalizedDoc.arena.battlefield?.envChallenge,
      { masterOverride: Boolean(payload.allowMasterOverride) },
    );
    if (itemBlock.blocked) {
      return {
        ok: false,
        summaryIt:
          itemBlock.blockedReason ??
          "Destinazione Finale: l'uso di Strumenti non è consentito in questo ambiente (usa Override Master per aggirare).",
      };
    }
  }

  const res = applyMedicineTreatment({
    targetPokemon: pokemon,
    targetMaxHp: payload.targetMaxHp,
    successes: payload.successes,
    mode: payload.mode,
    ...(payload.consumedItemId ? { consumedItemId: payload.consumedItemId } : {}),
    trainerInventory: actorInventory,
    allowMasterOverride: Boolean(payload.allowMasterOverride),
    ...(payload.isReviveItem !== undefined
      ? { isReviveItem: payload.isReviveItem }
      : {}),
  });

  if (!res.ok) {
    return { ok: false, summaryIt: res.summaryIt };
  }

  const nextTeam = targetPlayer.team.map((p) =>
    p.instanceId === payload.pokemonId ? res.updatedPokemon : p,
  );
  const nextInventory = res.updatedInventory
    ? { ...res.updatedInventory }
    : actorInventory;
  const logEntry = makeLocalLogEntry(
    normalizedDoc.arena.round,
    payload.mode === 'status' ? 'status' : 'info',
    res.summaryIt,
    now,
  );
  const nextArena: ArenaState = {
    ...normalizedDoc.arena,
    combatLog: [logEntry, ...(normalizedDoc.arena.combatLog ?? [])].slice(0, 40),
  };

  const fields: Record<string, unknown> = {
    [`players.${payload.targetPlayerId}.team`]: nextTeam,
    [`players.${payload.targetPlayerId}.updatedAt`]: now,
    [`players.${payload.targetPlayerId}.lastPatchId`]: patchId,
    arena: nextArena,
    updatedAt: now,
  };

  if (payload.consumedItemId) {
    fields[`players.${payload.actorPlayerId}.inventory`] = nextInventory;
    if (payload.actorPlayerId !== payload.targetPlayerId) {
      fields[`players.${payload.actorPlayerId}.updatedAt`] = now;
      fields[`players.${payload.actorPlayerId}.lastPatchId`] = patchId;
    }
  }

  return {
    ok: true,
    summaryIt: res.summaryIt,
    updatedPokemon: res.updatedPokemon,
    ...(payload.consumedItemId ? { updatedInventory: nextInventory } : {}),
    firestoreFields: stripUndefined(fields),
  };
}

export interface RoomBagItemPayload {
  actorPlayerId: string;
  targetRefId: string;
  item: ItemData;
  targetSpecies: PokemonSpecies;
  defenseMode: DefenseRuleMode;
  inBattle?: boolean;
  consumeFromBag?: boolean;
  allowMasterOverride?: boolean;
  targetAttribute?: RareCandyTargetAttribute;
  /** When true (non-Master callers), restrict target lookup to actorPlayerId's own team. */
  restrictToActorTeam?: boolean;
}

export function applyBagItemInRoomDoc(
  roomDoc: RoomDocument,
  payload: RoomBagItemPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  messageIt: string;
  warningIt?: string;
  updatedPokemon?: PokemonInstance;
  updatedInventory?: Record<string, number>;
  firestoreFields?: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const actorPlayer = normalizedDoc.players[payload.actorPlayerId];
  if (!actorPlayer) {
    return { ok: false, messageIt: 'Giocatore non trovato nella Stanza.' };
  }

  let targetKind: 'player' | 'wild' | 'npc' | null = null;
  let targetPlayerId: string | null = null;
  let targetNpcId: string | null = null;
  let targetPokemon: PokemonInstance | undefined;

  if (payload.restrictToActorTeam) {
    const ownFound = actorPlayer.team.find(
      (p) => p.instanceId === payload.targetRefId,
    );
    if (ownFound) {
      targetKind = 'player';
      targetPlayerId = payload.actorPlayerId;
      targetPokemon = ownFound;
    }
  } else {
    for (const [pid, entry] of Object.entries(normalizedDoc.players)) {
      const found = entry.team.find((p) => p.instanceId === payload.targetRefId);
      if (found) {
        targetKind = 'player';
        targetPlayerId = pid;
        targetPokemon = found;
        break;
      }
    }
    if (!targetPokemon) {
      const wildFound = normalizedDoc.wildRoster.find(
        (p) => p.instanceId === payload.targetRefId,
      );
      if (wildFound) {
        targetKind = 'wild';
        targetPokemon = wildFound;
      }
    }
    if (!targetPokemon) {
      for (const npc of normalizedDoc.npcRoster ?? []) {
        const npcFound = npc.team.find((p) => p.instanceId === payload.targetRefId);
        if (npcFound) {
          targetKind = 'npc';
          targetNpcId = npc.id;
          targetPokemon = npcFound;
          break;
        }
      }
    }
  }

  if (!targetPokemon || !targetKind) {
    return {
      ok: false,
      messageIt: payload.restrictToActorTeam
        ? 'Puoi usare gli strumenti dello Zaino solo sui Pokémon della tua squadra.'
        : 'Pokémon bersaglio non trovato nella Stanza.',
    };
  }

  const activeEnvChallenge = normalizedDoc.arena.battlefield?.envChallenge;
  const isActiveBattleBagUse =
    normalizedDoc.arena.battleStatus === 'active' && payload.inBattle !== false;
  if (isActiveBattleBagUse) {
    const itemBlock = checkEnvChallengeItemUseBlock(activeEnvChallenge, {
      masterOverride: Boolean(payload.allowMasterOverride),
    });
    if (itemBlock.blocked) {
      const reason =
        itemBlock.blockedReason ??
        "Destinazione Finale: l'uso di Strumenti non è consentito in questo ambiente (usa Override Master per aggirare).";
      return {
        ok: false,
        messageIt: reason,
        warningIt: reason,
      };
    }
  }

  const fakeTrainer: Trainer = normalizeTrainer({
    name: actorPlayer.trainerName,
    ageGroup: 'adult',
    rank: actorPlayer.trainerRank,
    nature: '',
    concept: '',
    dexterity: 1,
    strength: 1,
    vitality: 1,
    insight: 1,
    throwSkill: 1,
    money: actorPlayer.money ?? 0,
    badges: actorPlayer.badges ?? 0,
    inventory: { ...(actorPlayer.inventory ?? {}) },
    ...(actorPlayer.openPotionUnits !== undefined
      ? { openPotionUnits: { ...actorPlayer.openPotionUnits } }
      : {}),
  });

  const res = applyItemToPokemon(
    fakeTrainer,
    targetPokemon,
    payload.targetSpecies,
    payload.item,
    payload.defenseMode,
    {
      inBattle: payload.inBattle ?? true,
      consumeFromBag: payload.consumeFromBag ?? true,
      allowMasterOverride: Boolean(payload.allowMasterOverride),
      targetAttribute: payload.targetAttribute,
    },
  );
  if (!res.ok) {
    return {
      ok: false,
      messageIt: res.messageIt,
      ...(res.warningIt ? { warningIt: res.warningIt } : {}),
    };
  }

  const envOverrideWarning =
    isActiveBattleBagUse &&
    activeEnvChallenge === 'final-destination' &&
    Boolean(payload.allowMasterOverride)
      ? '⚠️ Override Master (Destinazione Finale): strumento usato nonostante il divieto ambientale [p. 95].'
      : undefined;
  const combinedWarningIt =
    [res.warningIt, envOverrideWarning].filter(Boolean).join(' • ') || undefined;

  const nextInventory: Record<string, number> = {
    ...(res.updatedTrainer.inventory ?? {}),
  };
  const nextOpenPotionUnits = res.updatedTrainer.openPotionUnits;
  const hadOpenPotionUnits =
    actorPlayer.openPotionUnits !== undefined &&
    Object.keys(actorPlayer.openPotionUnits).length > 0;
  const hasNextOpenPotionUnits =
    nextOpenPotionUnits !== undefined &&
    Object.keys(nextOpenPotionUnits).length > 0;
  const logMessage =
    combinedWarningIt && !res.messageIt.includes(combinedWarningIt)
      ? `${res.messageIt} • ${combinedWarningIt}`
      : res.messageIt;
  const logEntry = makeLocalLogEntry(
    normalizedDoc.arena.round,
    'info',
    logMessage,
    now,
  );
  const nextCombatLog = [
    logEntry,
    ...(normalizedDoc.arena.combatLog ?? []),
  ].slice(0, 40);

  const fields: Record<string, unknown> = {
    [`players.${payload.actorPlayerId}.inventory`]: nextInventory,
    ...(hasNextOpenPotionUnits
      ? {
          [`players.${payload.actorPlayerId}.openPotionUnits`]: {
            ...nextOpenPotionUnits,
          },
        }
      : hadOpenPotionUnits
        ? {
            [`players.${payload.actorPlayerId}.openPotionUnits`]: {},
          }
        : {}),
    [`players.${payload.actorPlayerId}.updatedAt`]: now,
    [`players.${payload.actorPlayerId}.lastPatchId`]: patchId,
    'arena.combatLog': nextCombatLog,
    updatedAt: now,
  };

  if (targetKind === 'player' && targetPlayerId) {
    const owner = normalizedDoc.players[targetPlayerId];
    if (owner) {
      fields[`players.${targetPlayerId}.team`] = owner.team.map((p) =>
        p.instanceId === payload.targetRefId ? res.updatedPokemon : p,
      );
      fields[`players.${targetPlayerId}.updatedAt`] = now;
      fields[`players.${targetPlayerId}.lastPatchId`] = patchId;
    }
  } else if (targetKind === 'wild') {
    fields.wildRoster = normalizedDoc.wildRoster.map((p) =>
      p.instanceId === payload.targetRefId ? res.updatedPokemon : p,
    );
  } else if (targetKind === 'npc' && targetNpcId) {
    fields.npcRoster = (normalizedDoc.npcRoster ?? []).map((npc) =>
      npc.id === targetNpcId
        ? {
            ...npc,
            team: npc.team.map((p) =>
              p.instanceId === payload.targetRefId ? res.updatedPokemon : p,
            ),
          }
        : npc,
    );
  }

  return {
    ok: true,
    messageIt: res.messageIt,
    ...(combinedWarningIt ? { warningIt: combinedWarningIt } : {}),
    updatedPokemon: res.updatedPokemon,
    updatedInventory: nextInventory,
    firestoreFields: stripUndefined(fields),
  };
}

export interface RoomEvolutionPayload {
  targetPlayerId: string;
  pokemonId: string;
  oldSpecies: PokemonSpecies;
  newSpecies: PokemonSpecies;
  defenseMode: DefenseRuleMode;
  tpCost?: number;
  freeRetrain?: boolean;
  keepNickname?: boolean;
  consumeHeldItem?: boolean;
  consumeInventoryItemId?: string | null;
  masterOverride?: boolean;
  pokedex?: PokemonSpecies[];
  allowedTargetSpeciesIds?: readonly string[];
}

export function applyEvolutionInRoomDoc(
  roomDoc: RoomDocument,
  payload: RoomEvolutionPayload,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  messageIt: string;
  updatedPokemon?: PokemonInstance;
  updatedInventory?: Record<string, number>;
  firestoreFields?: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const player = normalizedDoc.players[payload.targetPlayerId];
  if (!player) {
    return { ok: false, messageIt: 'Giocatore non trovato nella Stanza.' };
  }
  const pokemon = player.team.find((p) => p.instanceId === payload.pokemonId);
  if (!pokemon) {
    return { ok: false, messageIt: 'Pokémon non trovato nella squadra del giocatore.' };
  }

  if (!payload.masterOverride) {
    if (payload.oldSpecies.id === payload.newSpecies.id) {
      return {
        ok: false,
        messageIt: 'La specie evolutiva deve essere diversa dalla specie attuale.',
      };
    }
    if (
      payload.oldSpecies.evolutiveStage === 'Final' ||
      payload.oldSpecies.evolutiveStage === 'Unknown'
    ) {
      return {
        ok: false,
        messageIt:
          payload.oldSpecies.evolutiveStage === 'Unknown'
            ? `${payload.oldSpecies.name} ha stadio evolutivo sconosciuto e non può evolversi.`
            : `${payload.oldSpecies.name} è già allo stadio evolutivo finale.`,
      };
    }
    if (payload.allowedTargetSpeciesIds !== undefined) {
      if (!payload.allowedTargetSpeciesIds.includes(payload.newSpecies.id)) {
        return {
          ok: false,
          messageIt: `${payload.newSpecies.name} non è un'evoluzione valida per ${payload.oldSpecies.name}.`,
        };
      }
    } else if (payload.pokedex && payload.pokedex.length > 0) {
      const candidateReadiness = getEvolutionReadiness(
        pokemon,
        payload.oldSpecies,
        payload.pokedex,
        undefined,
        { masterOverride: true },
      );
      const isValidCandidate = candidateReadiness.allOptions.some(
        (opt) => opt.targetSpecies.id === payload.newSpecies.id,
      );
      if (!isValidCandidate) {
        return {
          ok: false,
          messageIt: `${payload.newSpecies.name} non è un'evoluzione valida per ${payload.oldSpecies.name}.`,
        };
      }
    }
  }

  if (payload.consumeInventoryItemId) {
    const curCount = player.inventory?.[payload.consumeInventoryItemId] ?? 0;
    if (curCount <= 0) {
      return {
        ok: false,
        messageIt: `Strumento evolutivo mancante nello Zaino (${payload.consumeInventoryItemId}).`,
      };
    }
  }

  const evo = evolvePokemon(
    pokemon,
    payload.oldSpecies,
    payload.newSpecies,
    payload.defenseMode,
    {
      tpCost: payload.tpCost,
      freeRetrain: payload.freeRetrain,
      keepNickname: payload.keepNickname,
    },
  );
  if (!evo.ok) {
    return {
      ok: false,
      messageIt: evo.errorIt ?? 'Evoluzione non valida.',
    };
  }

  const nextInventory = { ...(player.inventory ?? {}) };
  if (payload.consumeInventoryItemId) {
    const curCount = nextInventory[payload.consumeInventoryItemId] ?? 0;
    if (curCount > 1) {
      nextInventory[payload.consumeInventoryItemId] = curCount - 1;
    } else {
      delete nextInventory[payload.consumeInventoryItemId];
    }
  }

  const nextPokemon: PokemonInstance = { ...evo.updatedPokemon };
  const heldItemConsumed = Boolean(payload.consumeHeldItem && nextPokemon.heldItem);
  if (heldItemConsumed) {
    delete nextPokemon.heldItem;
  }

  const nextTeam = player.team.map((p) =>
    p.instanceId === payload.pokemonId ? nextPokemon : p,
  );
  const nextPokedex = markSpeciesCaught(player.pokedex, payload.newSpecies.id);
  const consumedParts: string[] = [];
  if (heldItemConsumed) {
    consumedParts.push('strumento tenuto consumato');
  }
  if (payload.consumeInventoryItemId) {
    consumedParts.push(`consumato ${payload.consumeInventoryItemId} dallo Zaino`);
  }
  const consumedNote =
    consumedParts.length > 0 ? ` (${consumedParts.join(', ')})` : '';
  const messageIt = `${pokemon.nickname} si è evoluto in ${payload.newSpecies.name}!${consumedNote}`;
  const logEntry = makeLocalLogEntry(
    normalizedDoc.arena.round,
    'info',
    `✨ ${messageIt}`,
    now,
  );
  const nextArena: ArenaState = {
    ...normalizedDoc.arena,
    combatLog: [logEntry, ...(normalizedDoc.arena.combatLog ?? [])].slice(0, 40),
  };

  return {
    ok: true,
    messageIt,
    updatedPokemon: nextPokemon,
    updatedInventory: nextInventory,
    firestoreFields: stripUndefined({
      [`players.${payload.targetPlayerId}.team`]: nextTeam,
      [`players.${payload.targetPlayerId}.pokedex`]: nextPokedex,
      ...(payload.consumeInventoryItemId
        ? { [`players.${payload.targetPlayerId}.inventory`]: nextInventory }
        : {}),
      [`players.${payload.targetPlayerId}.updatedAt`]: now,
      [`players.${payload.targetPlayerId}.lastPatchId`]: patchId,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

// ---------------------------------------------------------------------------
// Blocco 2.4-B: Coda pendingReactions[] parallela, Schieramenti 2v2/Orde,
// Risoluzione Atomica Multi-Bersaglio & Subentro Coordinato Multi-KO.
// ---------------------------------------------------------------------------

export function applyPokedexMarkInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string | 'all',
  marks: { seenSpeciesIds?: readonly string[]; caughtSpeciesIds?: readonly string[] },
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  updatedPlayerIds: string[];
  firestoreFields: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const playerIds =
    targetPlayerId === 'all'
      ? Object.keys(normalized.players)
      : normalized.players[targetPlayerId]
        ? [targetPlayerId]
        : [];

  const firestoreFields: Record<string, unknown> = {};
  const updatedPlayerIds: string[] = [];
  const seen = marks.seenSpeciesIds ?? [];
  const caught = marks.caughtSpeciesIds ?? [];

  for (const pid of playerIds) {
    const entry = normalized.players[pid];
    if (!entry) continue;
    const currentDex = normalizePokedexTracker(entry.pokedex);
    let nextDex = currentDex;
    if (seen.length > 0) {
      nextDex = markSpeciesSeen(nextDex, seen);
    }
    if (caught.length > 0) {
      nextDex = markSpeciesCaught(nextDex, caught);
    }
    const changed =
      nextDex.seenSpeciesIds.length !== currentDex.seenSpeciesIds.length ||
      nextDex.caughtSpeciesIds.length !== currentDex.caughtSpeciesIds.length;
    if (!changed) continue;
    updatedPlayerIds.push(pid);
    firestoreFields[`players.${pid}.pokedex`] = nextDex;
    firestoreFields[`players.${pid}.updatedAt`] = now;
    firestoreFields[`players.${pid}.lastPatchId`] = patchId;
  }

  if (updatedPlayerIds.length > 0) {
    firestoreFields.updatedAt = now;
  }

  return {
    updatedPlayerIds,
    firestoreFields: stripUndefined(firestoreFields),
  };
}

export function applyAwardBadgeInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  badgeName: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  added: boolean;
  totalBadges: number;
  reason?: string;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[targetPlayerId];
  if (!entry) return { ok: false, added: false, totalBadges: 0 };

  const res = awardTrainerBadge(
    buildSyntheticTrainerFromRoomPlayer(entry),
    badgeName,
    PLAYER_BOUNDS.badges,
    PLAYER_BOUNDS.badgeList,
  );
  if (res.capped) {
    return {
      ok: false,
      added: false,
      totalBadges: res.totalBadges,
      reason: `Limite massimo di medaglie raggiunto (${PLAYER_BOUNDS.badges}).`,
    };
  }
  if (!res.added) {
    return {
      ok: true,
      added: false,
      totalBadges: res.totalBadges,
    };
  }
  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🏅 ${entry.trainerName} ottiene la Medaglia: ${badgeName.trim()}!`,
    now,
  );
  const nextArena = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };

  return {
    ok: true,
    added: true,
    totalBadges: res.totalBadges,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.badges`]: res.totalBadges,
      [`players.${targetPlayerId}.badgeList`]: res.trainer.badgeList ?? [],
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export function applyAwardBadgeToPlayersInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerIds: readonly string[],
  badgeName: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  updatedPlayerIds: string[];
  addedPlayerIds: string[];
  missingPlayerIds: string[];
  firestoreFields: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const uniqueTargetPlayerIds = Array.from(new Set(targetPlayerIds));
  const updatedPlayerIds: string[] = [];
  const addedPlayerIds: string[] = [];
  const missingPlayerIds: string[] = [];
  const firestoreFields: Record<string, unknown> = {};
  const logEntries = [];
  const trimmedBadgeName = badgeName.trim();

  for (const pid of uniqueTargetPlayerIds) {
    const entry = normalized.players[pid];
    if (!entry) {
      missingPlayerIds.push(pid);
      continue;
    }
    updatedPlayerIds.push(pid);
    const res = awardTrainerBadge(
      buildSyntheticTrainerFromRoomPlayer(entry),
      badgeName,
      PLAYER_BOUNDS.badges,
      PLAYER_BOUNDS.badgeList,
    );
    if (!res.added) continue;

    addedPlayerIds.push(pid);
    const playerPatchId =
      patchId && patchId !== entry.lastPatchId ? patchId : generatePatchId();
    firestoreFields[`players.${pid}.badges`] = res.totalBadges;
    firestoreFields[`players.${pid}.badgeList`] = res.trainer.badgeList ?? [];
    firestoreFields[`players.${pid}.updatedAt`] = now;
    firestoreFields[`players.${pid}.lastPatchId`] = playerPatchId;
    logEntries.push(
      makeLocalLogEntry(
        normalized.arena.round,
        'info',
        `🏅 ${entry.trainerName} ottiene la Medaglia: ${trimmedBadgeName}!`,
        now,
      ),
    );
  }

  if (addedPlayerIds.length > 0) {
    firestoreFields.arena = {
      ...normalized.arena,
      combatLog: [...logEntries, ...(normalized.arena.combatLog ?? [])].slice(
        0,
        40,
      ),
    };
    firestoreFields.updatedAt = now;
  }

  return {
    ok: updatedPlayerIds.length > 0,
    updatedPlayerIds,
    addedPlayerIds,
    missingPlayerIds,
    firestoreFields: stripUndefined(firestoreFields),
  };
}

export function applyAwardRibbonInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  ribbonName: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  added: boolean;
  totalRibbons: number;
  reason?: string;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[targetPlayerId];
  if (!entry) return { ok: false, added: false, totalRibbons: 0 };

  const res = awardTrainerRibbon(
    buildSyntheticTrainerFromRoomPlayer(entry),
    ribbonName,
    PLAYER_BOUNDS.ribbons,
  );
  if (res.capped) {
    return {
      ok: false,
      added: false,
      totalRibbons: res.totalRibbons,
      reason: `Limite massimo di fiocchi raggiunto (${PLAYER_BOUNDS.ribbons}).`,
    };
  }
  if (!res.added) {
    return {
      ok: true,
      added: false,
      totalRibbons: res.totalRibbons,
    };
  }
  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🎀 ${entry.trainerName} conquista il Fiocco: ${ribbonName.trim()}!`,
    now,
  );
  const nextArena = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };

  return {
    ok: true,
    added: true,
    totalRibbons: res.totalRibbons,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.ribbons`]: res.trainer.ribbons ?? [],
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export function applyAwardRibbonToPlayersInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerIds: readonly string[],
  ribbonName: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  updatedPlayerIds: string[];
  addedPlayerIds: string[];
  missingPlayerIds: string[];
  firestoreFields: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const uniqueTargetPlayerIds = Array.from(new Set(targetPlayerIds));
  const updatedPlayerIds: string[] = [];
  const addedPlayerIds: string[] = [];
  const missingPlayerIds: string[] = [];
  const firestoreFields: Record<string, unknown> = {};
  const logEntries = [];
  const trimmedRibbonName = ribbonName.trim();

  for (const pid of uniqueTargetPlayerIds) {
    const entry = normalized.players[pid];
    if (!entry) {
      missingPlayerIds.push(pid);
      continue;
    }
    updatedPlayerIds.push(pid);
    const res = awardTrainerRibbon(
      buildSyntheticTrainerFromRoomPlayer(entry),
      ribbonName,
      PLAYER_BOUNDS.ribbons,
    );
    if (!res.added) continue;

    addedPlayerIds.push(pid);
    const playerPatchId =
      patchId && patchId !== entry.lastPatchId ? patchId : generatePatchId();
    firestoreFields[`players.${pid}.ribbons`] = res.trainer.ribbons ?? [];
    firestoreFields[`players.${pid}.updatedAt`] = now;
    firestoreFields[`players.${pid}.lastPatchId`] = playerPatchId;
    logEntries.push(
      makeLocalLogEntry(
        normalized.arena.round,
        'info',
        `🎀 ${entry.trainerName} conquista il Fiocco: ${trimmedRibbonName}!`,
        now,
      ),
    );
  }

  if (addedPlayerIds.length > 0) {
    firestoreFields.arena = {
      ...normalized.arena,
      combatLog: [...logEntries, ...(normalized.arena.combatLog ?? [])].slice(
        0,
        40,
      ),
    };
    firestoreFields.updatedAt = now;
  }

  return {
    ok: updatedPlayerIds.length > 0,
    updatedPlayerIds,
    addedPlayerIds,
    missingPlayerIds,
    firestoreFields: stripUndefined(firestoreFields),
  };
}

export function applyStartExtendedCheckInRoomDoc(
  roomDoc: RoomDocument,
  input: CreateExtendedCheckInput,
  now: number = Date.now(),
): {
  extendedCheck: ExtendedCheckState;
  firestoreFields: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const extendedCheck = createExtendedCheck({ ...input, now });
  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🧭 Nuova Prova Estesa: "${extendedCheck.title}" (0/${extendedCheck.targetSuccesses} successi).`,
    now,
  );
  const nextArena: ArenaState = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };
  return {
    extendedCheck,
    firestoreFields: stripUndefined({
      extendedCheck,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export function applyExtendedCheckContributionInRoomDoc(
  roomDoc: RoomDocument,
  contribution: Omit<ExtendedCheckContribution, 'id' | 'round' | 'timestamp'> & {
    id?: string;
    round?: number;
    timestamp?: number;
  },
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  extendedCheck: ExtendedCheckState | null;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  if (!normalized.extendedCheck) {
    return { ok: false, extendedCheck: null };
  }
  if (normalized.extendedCheck.status !== 'active') {
    return {
      ok: false,
      reason: 'La Prova Estesa è già conclusa.',
      extendedCheck: normalized.extendedCheck,
    };
  }
  const safeDiceRolled = Math.min(
    MAX_EXTENDED_CHECK_DICE,
    Math.max(0, sanitizeFiniteInt(contribution.diceRolled)),
  );
  const maxAllowedSuccesses =
    safeDiceRolled === 0 ? MAX_EXTENDED_CHECK_DICE : safeDiceRolled;
  const safeSuccesses = Math.min(
    maxAllowedSuccesses,
    Math.max(0, sanitizeFiniteInt(contribution.successes)),
  );
  const safeActorName =
    typeof contribution.actorName === 'string' && contribution.actorName.trim()
      ? contribution.actorName.trim()
      : typeof contribution.playerName === 'string' && contribution.playerName.trim()
        ? contribution.playerName.trim()
        : 'Allenatore';
  const safeRound =
    contribution.round !== undefined
      ? Math.max(1, sanitizeFiniteInt(contribution.round))
      : undefined;
  const extendedCheck = addExtendedCheckContribution(normalized.extendedCheck, {
    ...contribution,
    actorName: safeActorName,
    successes: safeSuccesses,
    diceRolled: safeDiceRolled,
    ...(safeRound !== undefined ? { round: safeRound } : {}),
    timestamp: contribution.timestamp ?? now,
  });
  const outcomeNote =
    extendedCheck.status === 'succeeded' && normalized.extendedCheck.status === 'active'
      ? ' ✅ Obiettivo raggiunto!'
      : '';
  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🧭 ${safeActorName} contribuisce +${safeSuccesses} successi a "${extendedCheck.title}" (${extendedCheck.currentSuccesses}/${extendedCheck.targetSuccesses}).${outcomeNote}`,
    now,
  );
  const nextArena: ArenaState = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };
  return {
    ok: true,
    extendedCheck,
    firestoreFields: stripUndefined({
      extendedCheck,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export function applyAdvanceExtendedCheckRoundInRoomDoc(
  roomDoc: RoomDocument,
  now: number = Date.now(),
): {
  ok: boolean;
  extendedCheck: ExtendedCheckState | null;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  if (!normalized.extendedCheck) {
    return { ok: false, extendedCheck: null };
  }
  const extendedCheck = advanceExtendedCheckRound(normalized.extendedCheck, now);
  const failNote =
    extendedCheck.status === 'failed' && normalized.extendedCheck.status === 'active'
      ? ' ❌ Tempo scaduto!'
      : '';
  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🧭 Prova Estesa "${extendedCheck.title}": Round ${extendedCheck.currentRound}.${failNote}`,
    now,
  );
  const nextArena: ArenaState = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };
  return {
    ok: true,
    extendedCheck,
    firestoreFields: stripUndefined({
      extendedCheck,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export function applyCloseExtendedCheckInRoomDoc(
  roomDoc: RoomDocument,
  forcedStatus?: 'succeeded' | 'failed',
  now: number = Date.now(),
): {
  ok: boolean;
  extendedCheck: ExtendedCheckState | null;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  if (!normalized.extendedCheck) {
    return { ok: false, extendedCheck: null };
  }
  const extendedCheck = closeExtendedCheck(normalized.extendedCheck, forcedStatus, now);
  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🧭 Prova Estesa "${extendedCheck.title}" chiusa: ${extendedCheck.status === 'succeeded' ? 'Successo' : 'Fallimento'}.`,
    now,
  );
  const nextArena: ArenaState = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };
  return {
    ok: true,
    extendedCheck,
    firestoreFields: stripUndefined({
      extendedCheck,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export function applyManualNewDayTickInRoomDoc(
  roomDoc: RoomDocument,
  payload: {
    targetPlayerIds: readonly string[];
    options: ManualNewDayOptions;
    speciesMap: Record<string, PokemonSpecies>;
    itemsMap?: Record<string, ItemData>;
    daycareIdsByPlayer?: Record<string, string[]>;
    rng?: () => number;
  },
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  applied: boolean;
  report: RoomManualNewDayReport;
  updatedPlayerIds: string[];
  nextSceneClock: SceneClock;
  firestoreFields: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const opts = payload.options;
  const safeDays = Math.min(
    MAX_MANUAL_NEW_DAY_DAYS,
    sanitizeFiniteInt(opts.days),
  );
  const prevClock: SceneClock = normalizeSceneClock(normalized.sceneClock);
  const emptyOutcome: ManualNewDayReport['trainerOutcome'] = {
    trainerName: '',
    restApplied: false,
    keyStoneRecharged: false,
    rationsConsumed: 0,
    lethalHealedCount: 0,
    honeyGatherPokedollars: 0,
    pickupFinds: [],
    daycarePaByPokemonId: {},
    readyToHatchEggIds: [],
    regeneratorHealedByPokemonId: {},
    warningsIt: [],
  };

  if (safeDays <= 0) {
    return {
      applied: false,
      report: {
        daysAdvanced: 0,
        summaryLinesIt: ['Nessun giorno avanzato (days <= 0).'],
        readyToHatchEggIds: [],
        pickupFinds: [],
        honeyGatherPokedollars: 0,
        daycarePaByPokemonId: {},
        rationsConsumed: 0,
        warningsIt: [],
        trainerOutcome: emptyOutcome,
        trainerOutcomesByPlayer: {},
      },
      updatedPlayerIds: [],
      nextSceneClock: prevClock,
      firestoreFields: {},
    };
  }

  const nextSceneClock: SceneClock = normalizeSceneClock({
    ...prevClock,
    day: prevClock.day + safeDays,
  });

  const firestoreFields: Record<string, unknown> = {
    sceneClock: nextSceneClock,
    updatedAt: now,
  };
  const summaryLinesIt: string[] = [];
  const warningsIt: string[] = [];
  const readyToHatchEggIds: string[] = [];
  const pickupFinds: ManualNewDayReport['pickupFinds'] = [];
  const daycarePaByPokemonId: Record<string, number> = {};
  const trainerOutcomesByPlayer: Record<
    string,
    ManualNewDayReport['trainerOutcome']
  > = {};
  let honeyGatherPokedollars = 0;
  let rationsConsumed = 0;
  let lastOutcome: ManualNewDayReport['trainerOutcome'] = emptyOutcome;

  const uniqueTargetPlayerIds = Array.from(new Set(payload.targetPlayerIds));
  const updatedPlayerIds: string[] = [];
  for (const pid of uniqueTargetPlayerIds) {
    const entry = normalized.players[pid];
    if (!entry) continue;
    const rawZMoveUsedToday = Boolean(
      roomDoc.players?.[pid]?.trainerSheet?.zMoveUsedToday,
    );
    const entryWithZMove = rawZMoveUsedToday
      ? {
          ...entry,
          trainerSheet: {
            ...(entry.trainerSheet ?? {}),
            zMoveUsedToday: true,
          },
        }
      : entry;
    const prevTrainer = buildSyntheticTrainerFromRoomPlayer(entryWithZMove);
    const tick = executeManualNewDayTick({
      trainer: prevTrainer,
      team: entry.team,
      pcBox: entry.pcBox ?? [],
      daycareIds: payload.daycareIdsByPlayer?.[pid] ?? [],
      speciesMap: payload.speciesMap,
      itemsMap: payload.itemsMap,
      defenseMode: normalized.defenseMode,
      options: { ...opts, days: safeDays },
      rng: payload.rng,
    });
    const trainerStateChanged =
      tick.trainer.currentHp !== prevTrainer.currentHp ||
      tick.trainer.currentWill !== prevTrainer.currentWill ||
      Boolean(tick.trainer.zMoveUsedToday) !==
        Boolean(prevTrainer.zMoveUsedToday) ||
      JSON.stringify(tick.trainer.statuses ?? []) !==
        JSON.stringify(prevTrainer.statuses ?? []);
    const boundedMoney = clampNonNegativeBoundedInt(
      tick.trainer.money,
      PLAYER_BOUNDS.money,
      DEFAULT_ROOM_PLAYER_MONEY,
    );
    const boundedInventory = sanitizeBoundedInventory(
      tick.trainer.inventory ?? {},
    );
    const boundedMegaCharges = clampNonNegativeBoundedInt(
      tick.trainer.megaCharges ?? PLAYER_BOUNDS.megaCharges,
      PLAYER_BOUNDS.megaCharges,
      PLAYER_BOUNDS.megaCharges,
    );
    updatedPlayerIds.push(pid);
    firestoreFields[`players.${pid}.team`] = tick.team;
    firestoreFields[`players.${pid}.pcBox`] = tick.pcBox;
    firestoreFields[`players.${pid}.money`] = boundedMoney;
    firestoreFields[`players.${pid}.inventory`] = boundedInventory;
    firestoreFields[`players.${pid}.megaCharges`] = boundedMegaCharges;
    firestoreFields[`players.${pid}.eggs`] = tick.trainer.eggs ?? [];
    if (entry.trainerSheet !== undefined || trainerStateChanged) {
      firestoreFields[`players.${pid}.trainerSheet`] =
        extractTrainerSheetFromTrainer(tick.trainer);
    }
    firestoreFields[`players.${pid}.updatedAt`] = now;
    firestoreFields[`players.${pid}.lastPatchId`] = patchId;

    honeyGatherPokedollars += tick.report.honeyGatherPokedollars;
    rationsConsumed += tick.report.rationsConsumed;
    readyToHatchEggIds.push(...tick.report.readyToHatchEggIds);
    pickupFinds.push(...tick.report.pickupFinds);
    Object.assign(daycarePaByPokemonId, tick.report.daycarePaByPokemonId);
    warningsIt.push(...tick.report.warningsIt.map((w) => `[${entry.trainerName}] ${w}`));
    summaryLinesIt.push(
      `${entry.trainerName}: ${tick.report.summaryLinesIt.join(' • ')}`,
    );
    const compactOutcome = compactTrainerOutcomeForRoomReport(
      tick.report.trainerOutcome,
    );
    trainerOutcomesByPlayer[pid] = compactOutcome;
    lastOutcome = compactOutcome;
  }

  const rawSummaryLines =
    summaryLinesIt.length > 0
      ? summaryLinesIt
      : [`Avanzato di ${safeDays} giorn${safeDays === 1 ? 'o' : 'i'}.`];

  const report: RoomManualNewDayReport = {
    daysAdvanced: safeDays,
    summaryLinesIt: compactReportStringArray(
      rawSummaryLines,
      ROOM_NEW_DAY_REPORT_BOUNDS.maxSummaryLines,
      ROOM_NEW_DAY_REPORT_BOUNDS.maxSummaryLineLength,
      (omitted) => `… (+${omitted} altre voci)`,
    ),
    readyToHatchEggIds: readyToHatchEggIds.slice(
      0,
      ROOM_NEW_DAY_REPORT_BOUNDS.maxReadyEggs,
    ),
    pickupFinds: pickupFinds.slice(0, ROOM_NEW_DAY_REPORT_BOUNDS.maxPickupFinds),
    honeyGatherPokedollars,
    daycarePaByPokemonId,
    rationsConsumed,
    warningsIt: compactReportStringArray(
      warningsIt,
      ROOM_NEW_DAY_REPORT_BOUNDS.maxWarnings,
      ROOM_NEW_DAY_REPORT_BOUNDS.maxWarningLength,
      (omitted) => `… (+${omitted} altri avvisi)`,
    ),
    trainerOutcome: lastOutcome,
    trainerOutcomesByPlayer,
  };

  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    truncateReportText(
      `🌅 Giorno ${nextSceneClock.day}: ${report.summaryLinesIt.join(' | ')}`,
      ROOM_NEW_DAY_REPORT_BOUNDS.maxCombatLogTextLength,
    ),
    now,
  );
  const nextArena: ArenaState = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };

  firestoreFields.lastNewDayReport = report;
  firestoreFields.arena = nextArena;

  return {
    applied: true,
    report,
    updatedPlayerIds,
    nextSceneClock,
    firestoreFields: stripUndefined(firestoreFields),
  };
}

export function applyAddEggInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  input: { speciesId?: string; label: string; totalDays?: number; notes?: string },
  patchId: string = generatePatchId(),
  now: number = Date.now(),
  actorRole: RoomRole = 'master',
): {
  ok: boolean;
  egg?: PokemonEgg;
  reason?: string;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  if (actorRole !== 'master' && normalized.arena.lockManualPokedexAdd) {
    return {
      ok: false,
      reason:
        'Aggiunta manuale di uova bloccata dal Master in questa Stanza Live.',
    };
  }
  const entry = normalized.players[targetPlayerId];
  if (!entry) return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  const currentEggs = entry.eggs ?? [];
  if (currentEggs.length >= PLAYER_BOUNDS.eggs) {
    return {
      ok: false,
      reason: `Limite massimo di uova raggiunto (${PLAYER_BOUNDS.eggs}).`,
    };
  }
  const egg = createPokemonEgg({ ...input, now });
  const nextEggs = [...currentEggs, egg];
  return {
    ok: true,
    egg,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.eggs`]: nextEggs,
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

export function applyAddEggToPlayersInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerIds: readonly string[],
  input: { speciesId?: string; label: string; totalDays?: number; notes?: string },
  patchId: string = generatePatchId(),
  now: number = Date.now(),
  actorRole: RoomRole = 'master',
): {
  ok: boolean;
  addedEggsByPlayerId: Record<string, PokemonEgg>;
  addedPlayerIds: string[];
  missingPlayerIds: string[];
  cappedPlayerIds?: string[];
  reason?: string;
  firestoreFields: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  if (actorRole !== 'master' && normalized.arena.lockManualPokedexAdd) {
    return {
      ok: false,
      addedEggsByPlayerId: {},
      addedPlayerIds: [],
      missingPlayerIds: [],
      reason:
        'Aggiunta manuale di uova bloccata dal Master in questa Stanza Live.',
      firestoreFields: {},
    };
  }

  const uniqueTargetPlayerIds = Array.from(new Set(targetPlayerIds));
  const addedEggsByPlayerId: Record<string, PokemonEgg> = {};
  const addedPlayerIds: string[] = [];
  const missingPlayerIds: string[] = [];
  const cappedPlayerIds: string[] = [];
  const firestoreFields: Record<string, unknown> = {};

  for (const pid of uniqueTargetPlayerIds) {
    const entry = normalized.players[pid];
    if (!entry) {
      missingPlayerIds.push(pid);
      continue;
    }
    const currentEggs = entry.eggs ?? [];
    if (currentEggs.length >= PLAYER_BOUNDS.eggs) {
      cappedPlayerIds.push(pid);
      continue;
    }
    const egg = createPokemonEgg({
      ...input,
      id: `egg-${now}-${addedPlayerIds.length + 1}-${generatePatchId()}`,
      now,
    });
    addedEggsByPlayerId[pid] = egg;
    addedPlayerIds.push(pid);
    const nextEggs = [...currentEggs, egg];
    const playerPatchId =
      patchId && patchId !== entry.lastPatchId ? patchId : generatePatchId();
    firestoreFields[`players.${pid}.eggs`] = nextEggs;
    firestoreFields[`players.${pid}.updatedAt`] = now;
    firestoreFields[`players.${pid}.lastPatchId`] = playerPatchId;
  }

  if (addedPlayerIds.length === 0) {
    return {
      ok: false,
      addedEggsByPlayerId: {},
      addedPlayerIds: [],
      missingPlayerIds,
      ...(cappedPlayerIds.length > 0 ? { cappedPlayerIds } : {}),
      reason:
        cappedPlayerIds.length > 0
          ? `Limite massimo di uova raggiunto (${PLAYER_BOUNDS.eggs}) per i giocatori selezionati.`
          : 'Giocatore non trovato nella stanza.',
      firestoreFields: {},
    };
  }

  const firstAddedPlayerId = addedPlayerIds[0];
  const sampleEgg = firstAddedPlayerId
    ? addedEggsByPlayerId[firstAddedPlayerId]
    : undefined;
  const eggLabel = sampleEgg?.label ?? 'Uovo';
  const eggTotalDays = sampleEgg?.totalDays ?? 0;
  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🥚 [Master] "${eggLabel}" (${eggTotalDays}g alla schiusa) consegnato a ${addedPlayerIds.length} giocator${addedPlayerIds.length === 1 ? 'e' : 'i'}${missingPlayerIds.length > 0 ? ` (${missingPlayerIds.length} non riusciti)` : ''}.`,
    now,
  );
  firestoreFields.arena = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };
  firestoreFields.updatedAt = now;

  return {
    ok: true,
    addedEggsByPlayerId,
    addedPlayerIds,
    missingPlayerIds,
    ...(cappedPlayerIds.length > 0 ? { cappedPlayerIds } : {}),
    firestoreFields: stripUndefined(firestoreFields),
  };
}

export function applyRemoveEggInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  eggId: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[targetPlayerId];
  if (!entry) return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  const prevEggs = entry.eggs ?? [];
  const nextEggs = prevEggs.filter((e) => e.id !== eggId);
  if (nextEggs.length === prevEggs.length) {
    return { ok: false, reason: 'Uovo non trovato.' };
  }
  return {
    ok: true,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.eggs`]: nextEggs,
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

export function applyAdjustEggDaysInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  eggId: string,
  delta: number,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
  actorRole: RoomRole = 'master',
): {
  ok: boolean;
  egg?: PokemonEgg;
  reason?: string;
  firestoreFields?: Record<string, unknown>;
} {
  if (actorRole !== 'master') {
    return {
      ok: false,
      reason:
        'Solo il Master può modificare manualmente i giorni di incubazione.',
    };
  }
  if (!Number.isFinite(delta)) {
    return { ok: false, reason: 'Variazione giorni non valida.' };
  }
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[targetPlayerId];
  if (!entry) return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  const prevEggs = entry.eggs ?? [];
  let updatedEgg: PokemonEgg | undefined;
  const safeDelta = Math.trunc(delta);
  const nextEggs = prevEggs.map((egg) => {
    if (egg.id !== eggId) return egg;
    const safeEgg = normalizePokemonEgg(egg) ?? egg;
    const nextDays = Math.min(
      MAX_EGG_INCUBATION_DAYS,
      Math.max(0, safeEgg.daysRemaining + safeDelta),
    );
    const nextTotal = Math.min(
      MAX_EGG_INCUBATION_DAYS,
      Math.max(safeEgg.totalDays, nextDays, MIN_EGG_TOTAL_DAYS),
    );
    updatedEgg = {
      ...safeEgg,
      daysRemaining: nextDays,
      totalDays: nextTotal,
    };
    return updatedEgg;
  });
  if (!updatedEgg) {
    return { ok: false, reason: 'Uovo non trovato.' };
  }
  return {
    ok: true,
    egg: updatedEgg,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.eggs`]: nextEggs,
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      updatedAt: now,
    }),
  };
}

export function applyHatchEggInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId: string,
  eggId: string,
  species: PokemonSpecies,
  movesMap?: Record<string, MoveData>,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
  actorRole: RoomRole = 'master',
): {
  ok: boolean;
  reason?: string;
  destination?: CaughtPokemonDestination;
  hatchedPokemon?: PokemonInstance;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const entry = normalized.players[targetPlayerId];
  if (!entry) return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
  const egg = (entry.eggs ?? []).find((e) => e.id === eggId);
  if (!egg) return { ok: false, reason: 'Uovo non trovato.' };

  if (actorRole !== 'master') {
    if (egg.daysRemaining > 0) {
      return {
        ok: false,
        reason:
          'L’uovo non è ancora pronto alla schiusa (attendi 0 giorni rimanenti).',
      };
    }
    if (!egg.speciesId && normalized.arena.lockManualPokedexAdd) {
      return {
        ok: false,
        reason:
          'Specie dell’uovo bloccata dal Master: impossibile scegliere liberamente la specie alla schiusa.',
      };
    }
    if (egg.speciesId && egg.speciesId !== species.id) {
      return {
        ok: false,
        reason:
          'La specie scelta non corrisponde alla specie assegnata all’uovo.',
      };
    }
  }

  const hatched = buildHatchedPokemonFromEgg(egg, species, {
    defenseMode: normalized.defenseMode,
    movesMap,
  });
  const listRes = addCaughtOrObtainedPokemonToLists(
    entry.team,
    entry.pcBox ?? [],
    hatched,
  );
  if (!listRes.ok) {
    return { ok: false, reason: listRes.reason };
  }
  const nextEggs = (entry.eggs ?? []).filter((e) => e.id !== eggId);
  const nextPokedex = markSpeciesCaught(entry.pokedex, species.id);
  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🥚 L'uovo di ${entry.trainerName} si è schiuso: è nato ${hatched.nickname} (${species.name})!`,
    now,
  );
  const nextArena: ArenaState = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };

  return {
    ok: true,
    destination: listRes.destination,
    hatchedPokemon: hatched,
    firestoreFields: stripUndefined({
      [`players.${targetPlayerId}.eggs`]: nextEggs,
      [`players.${targetPlayerId}.team`]: listRes.team,
      [`players.${targetPlayerId}.pcBox`]: listRes.pcBox,
      [`players.${targetPlayerId}.pokedex`]: nextPokedex,
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export function applyPokemonCenterHealInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerIds: readonly string[],
  options: {
    speciesMap: Record<string, PokemonSpecies>;
    includePcBox?: boolean;
    rechargeKeyStone?: boolean;
    allowMasterOverride?: boolean;
  },
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  healedPlayerIds: string[];
  totalHealedCount: number;
  warningsIt: string[];
  firestoreFields: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const firestoreFields: Record<string, unknown> = { updatedAt: now };
  const healedPlayerIds: string[] = [];
  const warningsIt: string[] = [];
  let totalHealedCount = 0;

  const uniqueTargetPlayerIds = Array.from(new Set(targetPlayerIds));
  for (const pid of uniqueTargetPlayerIds) {
    const entry = normalized.players[pid];
    if (!entry) continue;
    const rawZMoveUsedToday = Boolean(
      roomDoc.players?.[pid]?.trainerSheet?.zMoveUsedToday,
    );
    const entryWithZMove = rawZMoveUsedToday
      ? {
          ...entry,
          trainerSheet: {
            ...(entry.trainerSheet ?? {}),
            zMoveUsedToday: true,
          },
        }
      : entry;
    const res = applyPokemonCenterHeal({
      trainer: buildSyntheticTrainerFromRoomPlayer(entryWithZMove),
      team: entry.team,
      pcBox: entry.pcBox ?? [],
      speciesMap: options.speciesMap,
      defenseMode: normalized.defenseMode,
      includePcBox: options.includePcBox,
      rechargeKeyStone: options.rechargeKeyStone,
      allowMasterOverride: options.allowMasterOverride,
    });
    healedPlayerIds.push(pid);
    totalHealedCount += res.healedCount;
    if (res.warningsIt && res.warningsIt.length > 0) {
      warningsIt.push(...res.warningsIt);
    }
    const playerPatchId =
      patchId && patchId !== entry.lastPatchId ? patchId : generatePatchId();
    firestoreFields[`players.${pid}.team`] = res.team;
    firestoreFields[`players.${pid}.pcBox`] = res.pcBox;
    firestoreFields[`players.${pid}.megaCharges`] = res.trainer.megaCharges ?? 10;
    firestoreFields[`players.${pid}.trainerSheet`] = stripUndefined(
      extractTrainerSheetFromTrainer(res.trainer),
    );
    firestoreFields[`players.${pid}.updatedAt`] = now;
    firestoreFields[`players.${pid}.lastPatchId`] = playerPatchId;
  }

  const warningsSuffix =
    warningsIt.length > 0 ? ` • ${warningsIt.join(' • ')}` : '';
  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🏥 Centro Pokémon: curati ${totalHealedCount} Pokémon per ${healedPlayerIds.length} allenator${healedPlayerIds.length === 1 ? 'e' : 'i'}.${warningsSuffix}`,
    now,
  );
  firestoreFields.arena = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };

  return {
    healedPlayerIds,
    totalHealedCount,
    warningsIt,
    firestoreFields: stripUndefined(firestoreFields),
  };
}

export function applyCampaignJournalInRoomDoc(
  _roomDoc: RoomDocument,
  journal: CampaignJournalState,
  now: number = Date.now(),
): {
  campaignJournal: CampaignJournalState;
  firestoreFields: Record<string, unknown>;
} {
  const campaignJournal: CampaignJournalState = {
    ...normalizeCampaignJournalState(journal),
    updatedAt: now,
  };
  return {
    campaignJournal,
    firestoreFields: stripUndefined({
      campaignJournal,
      updatedAt: now,
    }),
  };
}
