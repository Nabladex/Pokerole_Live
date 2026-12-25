import {
  onSnapshot,
  runTransaction,
  updateDoc,
} from 'firebase/firestore';
import {
  DEFAULT_SCENE_CLOCK,
  adjustCombatantActions,
  applyNonStackingStatChange,
  getNextActionNumberForEntry,
  normalizeSceneClock,
  recordCombatantAction,
  type BatonPassPayload,
  type ContestAppealInput,
  type CreateExtendedCheckInput,
  type GroupRewardPayload,
} from '../engine';
import type {
  ArenaState,
  BattlefieldState,
  CampaignJournalState,
  CombatLogEntry,
  ContestState,
  DefenseRuleMode,
  ExtendedCheckContribution,
  ExtendedCheckState,
  GroupRestMode,
  ItemData,
  ManualNewDayOptions,
  ManualNewDayReport,
  MasterActionRequest,
  MasterBattleOptions,
  MoveData,
  NpcTrainer,
  PendingEntryAbilityPrompt,
  PendingReactionChoice,
  PendingReactionPrompt,
  PokemonEgg,
  PokemonInstance,
  PokemonSpecies,
  RankId,
  RoomMapState,
  SceneClock,
  StatModifiers,
  TurnTrackerState,
  WeatherId,
} from '../types';
import { db, ensureFirebaseAuth, getCurrentAuthUid, getRoomDocRef } from './firebase';
import {
  MAX_ROOM_DOCUMENT_BYTES,
  estimateSerializedDocumentBytes,
  formatRoomDocumentLimitError,
} from '../utils/mapImage';
import {
  DEFAULT_ROOM_PLAYER_MONEY,
  applyAddEggInRoomDoc,
  applyAdjustEggDaysInRoomDoc,
  applyAdvanceExtendedCheckRoundInRoomDoc,
  applyAwardBadgeInRoomDoc,
  applyAwardContestRibbonInRoomDoc,
  applyAwardRibbonInRoomDoc,
  applyBagItemInRoomDoc,
  applyBatonPassSwitchInArena,
  applyBattleFormationInRoomDoc,
  applyCampaignJournalInRoomDoc,
  applyCaughtPokemonInRoomDoc,
  applyClaimCapturedWildInRoomDoc,
  applyClearPendingReactionBatchInRoomDoc,
  applyCloseExtendedCheckInRoomDoc,
  applyCombatHitResolutionInRoomDoc,
  applyContestAppealInRoomDoc,
  applyContestIntroInRoomDoc,
  applyContestStateInRoomDoc,
  applyDepositPokemonInRoomDoc,
  applyDismissEntryAbilityPromptInRoomDoc,
  applyEnqueueEntryAbilityPromptsInRoomDoc,
  applyEntryAbilityPromptInRoomDoc,
  applyEvolutionInRoomDoc,
  applyExtendedCheckContributionInRoomDoc,
  applyGroupRestInRoomDoc,
  applyGroupRewardInRoomDoc,
  applyHatchEggInRoomDoc,
  applyItemTransferInRoomDoc,
  applyManualNewDayTickInRoomDoc,
  applyMedicineTreatmentInRoomDoc,
  applyMoneyTransferInRoomDoc,
  applyMultiTargetCombatHitInRoomDoc,
  applyPokedexMarkInRoomDoc,
  applyPokemonCenterHealInRoomDoc,
  applyPokemonPatchInRoomDoc,
  applyPokemonTradeInRoomDoc,
  applyRemoveEggInRoomDoc,
  applyRemovePcBoxPokemonInRoomDoc,
  applyGiftPokemonInRoomDoc,
  applyMasterMovePlayerPokemonInRoomDoc,
  applyMasterUpdatePlayerPokemonInRoomDoc,
  applyMasterUpdatePlayerTrainerInRoomDoc,
  applyResolvePendingReactionByIdInRoomDoc,
  applySetPendingReactionsInRoomDoc,
  applyStartExtendedCheckInRoomDoc,
  applySwapTeamPcBoxInRoomDoc,
  applyUpdatePcBoxPokemonInRoomDoc,
  applyVitaminInRoomDoc,
  applyWithdrawPokemonInRoomDoc,
  completeBattleWithRewardsInRoomDoc,
  completeMasterActionRequest,
  createDefaultRoomMapState,
  createEmptyArenaState,
  createEmptyCampaignJournal,
  createEmptyLiveBattle,
  normalizeRoomMapState,
  deployMultiKoReplacementsInRoomDoc,
  deployNpcReplacementInRoomDoc,
  findRoomNameConflict,
  formatMasterRequestClosedLog,
  formatMasterRequestCompletionLog,
  formatMasterRequestLog,
  generatePatchId,
  generateRoomCode,
  isValidRoomCode,
  makeCombatantRef,
  mergeSnapshotIntoRoomDoc,
  mergeWildRosterBatch,
  normalizeBattlefieldState,
  normalizeMasterRequest,
  normalizeNpcRoster,
  normalizePcBox,
  normalizePendingReaction,
  normalizeRoomCode,
  normalizeRoomDocument,
  normalizeTurnTracker,
  recordBallFetchInArena,
  resolvePendingReactionPrompt,
  stripUndefined,
  syncPokemonsAcrossRoomDoc,
  type ApplyEntryAbilityOptions,
  type BattleFormationPayload,
  type CaughtPokemonDestination,
  type ClaimCapturedWildOptions,
  type CombatHitResolutionPayload,
  type CompleteBattleWithRewardsPayload,
  type DeployNpcReplacementPayload,
  type GiftPokemonDestination,
  type LiveRoomCampaignSnapshot,
  type MasterMovePlayerPokemonOptions,
  type MasterPlayerPokemonLocation,
  type MasterPlayerPokemonPatch,
  type MasterPlayerTrainerPatch,
  type MultiKoReplacementsPayload,
  type MultiTargetCombatHitPayload,
  type ResolvePendingReactionByIdInput,
  type RoomBagItemPayload,
  type RoomDocument,
  type RoomEvolutionPayload,
  type RoomMedicineTreatmentPayload,
  type RoomNameConflict,
  type RoomPlayerEntry,
  type RoomRole,
  type RoomVitaminPayload,
} from './roomHelpers';

export interface RoomSnapshotEvent {
  exists: boolean;
  data: RoomDocument | null;
  fromCache: boolean;
  hasPendingWrites: boolean;
}

export function formatFirestoreError(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code);
    switch (code) {
      case 'permission-denied':
        return 'Permessi Firestore insufficienti: verifica le regole di sicurezza per la collezione "rooms".';
      case 'unavailable':
        return 'Connessione a Firebase non disponibile al momento. Puoi continuare in locale e riprovare.';
      case 'not-found':
        return 'Stanza non trovata o non più esistente.';
      case 'deadline-exceeded':
        return 'Timeout nella connessione al server Firebase. Verifica la rete.';
      case 'already-exists':
        return 'Codice stanza già occupato. Riprova.';
      default:
        break;
    }
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'Errore imprevisto durante la sincronizzazione con Firebase.';
}

export const ANONYMOUS_AUTH_UNAVAILABLE_ERROR =
  'Autenticazione anonima Firebase non disponibile. Verifica la connessione (o che l\'accesso anonimo sia abilitato su Firebase Console) e riprova.';

export const HOST_AUTH_MISMATCH_WARNING =
  'Sessione Master diversa da quella originale della stanza (probabile cambio browser/dispositivo o pulizia dati): potresti non riuscire a eseguire modifiche riservate al Master. Per preservare la campagna, esporta uno Snapshot JSON dal Pannello Master → Strumenti → Backup Campagna, poi crea una nuova Stanza Live e importa lo snapshot.';

export class RoomDocumentSizeLimitError extends Error {
  readonly code = 'room-document-too-large';
  readonly projectedBytes: number;
  readonly maxBytes: number;

  constructor(
    projectedBytes: number,
    maxBytes: number = MAX_ROOM_DOCUMENT_BYTES,
  ) {
    super(formatRoomDocumentLimitError(projectedBytes, maxBytes));
    this.name = 'RoomDocumentSizeLimitError';
    this.projectedBytes = projectedBytes;
    this.maxBytes = maxBytes;
  }
}

export function assertRoomDocumentWithinLimit(
  projectedDoc: unknown,
  maxBytes: number = MAX_ROOM_DOCUMENT_BYTES,
): number {
  const projectedBytes = estimateSerializedDocumentBytes(
    stripUndefined(projectedDoc),
  );
  if (projectedBytes > maxBytes) {
    throw new RoomDocumentSizeLimitError(projectedBytes, maxBytes);
  }
  return projectedBytes;
}

export function deriveAuthoritativeRoomRole(
  roomDoc: Pick<RoomDocument, 'hostId'>,
  playerId: string,
): RoomRole {
  return roomDoc.hostId === playerId ? 'master' : 'player';
}

export function hasHostAuthUidMismatch(
  roomDoc: Pick<RoomDocument, 'hostId' | 'masterUid'> | null | undefined,
  playerId: string,
  currentAuthUid: string | null | undefined,
): boolean {
  if (!roomDoc) return false;
  if (roomDoc.hostId !== playerId) return false;
  if (typeof roomDoc.masterUid !== 'string' || !roomDoc.masterUid.trim()) {
    return false;
  }
  if (typeof currentAuthUid !== 'string' || !currentAuthUid.trim()) {
    return false;
  }
  return roomDoc.masterUid !== currentAuthUid;
}

/**
 * Crea una Stanza Live sempre PULITA: nessun dato locale (squadra, selvatici,
 * Arena, log) viene copiato nel documento Firestore.
 */
export async function createLiveRoom(params: {
  hostId: string;
  trainerName: string;
  trainerRank: RankId;
  defenseMode: DefenseRuleMode;
}): Promise<{ roomCode: string; roomDoc: RoomDocument }> {
  const cleanName = params.trainerName.trim() || 'Master';
  const authUid = getCurrentAuthUid() ?? (await ensureFirebaseAuth());
  if (!authUid) {
    throw new Error(ANONYMOUS_AUTH_UNAVAILABLE_ERROR);
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const candidate = generateRoomCode();
    const ref = getRoomDocRef(candidate);
    const created = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists()) {
        return null;
      }
      const now = Date.now();
      const patchId = generatePatchId();
      const freshDoc = buildFreshRoomDocument({
        roomCode: candidate,
        hostId: params.hostId,
        ...(authUid ? { masterUid: authUid } : {}),
        trainerName: cleanName,
        trainerRank: params.trainerRank,
        defenseMode: params.defenseMode,
        patchId,
        now,
      });
      tx.set(ref, stripUndefined(freshDoc));
      return { roomCode: candidate, roomDoc: freshDoc };
    });
    if (created) {
      return created;
    }
  }

  throw new Error('Impossibile generare un codice stanza univoco. Riprova.');
}

/** Costruisce il documento di una stanza appena creata (funzione pura, testabile). */
export function buildFreshRoomDocument(params: {
  roomCode: string;
  hostId: string;
  masterUid?: string;
  trainerName: string;
  trainerRank: RankId;
  defenseMode: DefenseRuleMode;
  patchId: string;
  now: number;
}): RoomDocument {
  const hostEntry: RoomPlayerEntry = {
    playerId: params.hostId,
    ...(params.masterUid ? { authUid: params.masterUid } : {}),
    trainerName: params.trainerName,
    trainerRank: params.trainerRank,
    role: 'master',
    team: [],
    pcBox: [],
    money: DEFAULT_ROOM_PLAYER_MONEY,
    inventory: {},
    megaCharges: 10,
    pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
    eggs: [],
    ribbons: [],
    badges: 0,
    badgeList: [],
    joinedAt: params.now,
    updatedAt: params.now,
    lastPatchId: params.patchId,
  };
  const weather: WeatherId = 'none';
  return {
    roomCode: params.roomCode,
    hostId: params.hostId,
    ...(params.masterUid ? { masterUid: params.masterUid } : {}),
    createdAt: params.now,
    updatedAt: params.now,
    defenseMode: params.defenseMode,
    weather,
    sceneClock: { ...DEFAULT_SCENE_CLOCK },
    arena: createEmptyArenaState(),
    wildRoster: [],
    players: { [params.hostId]: hostEntry },
    liveBattle: createEmptyLiveBattle(params.now),
    extendedCheck: null,
    campaignJournal: createEmptyCampaignJournal(0),
    activeContest: null,
    lastNewDayReport: null,
    mapState: createDefaultRoomMapState(params.now),
  };
}

export const MASTER_NAME_RESERVED_ERROR =
  'Questo nome appartiene al Master della stanza: scegli un altro nome allenatore.';

export const MASTER_AUTH_MISMATCH_ERROR =
  'Accesso negato: questo profilo Master è associato a un altro dispositivo o sessione. Se sei il Master originale e hai cambiato dispositivo, usa uno Snapshot JSON per ricreare la stanza.';

export const PLAYER_AUTH_MISMATCH_ERROR =
  'Accesso negato: questo profilo allenatore è già associato a un altro dispositivo. Scegli un altro nome oppure chiedi al Master di liberare il posto del giocatore dalla finestra Stanza Live.';

function normalizeAuthUid(uid: string | null | undefined): string | null {
  if (typeof uid !== 'string') return null;
  const trimmed = uid.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function getExpectedMasterAuthUid(
  doc: Pick<RoomDocument, 'hostId' | 'masterUid' | 'players'>,
  hostEntry?: RoomPlayerEntry | null,
): string | null {
  const fromDoc = normalizeAuthUid(doc.masterUid);
  if (fromDoc) return fromDoc;
  const entry = hostEntry ?? doc.players?.[doc.hostId] ?? null;
  return normalizeAuthUid(entry?.authUid);
}

function isMasterParticipant(
  doc: RoomDocument,
  entry: RoomPlayerEntry,
): boolean {
  return entry.playerId === doc.hostId || entry.role === 'master';
}

/**
 * Trova la voce giocatore da riutilizzare: prima per playerId, poi (se
 * consentito) per stesso nome allenatore ignorando maiuscole/spazi,
 * ESCLUDENDO SEMPRE l'host e qualsiasi partecipante con ruolo Master.
 * Il reclaim per nome è consentito solo se la voce appartiene allo stesso
 * `authUid` oppure è stata liberata dal Master (nessun `authUid` associato).
 */
export function findExistingPlayerEntry(
  doc: RoomDocument,
  playerId: string,
  trainerName: string,
  options?: {
    allowNameReclaim?: boolean;
    preferNameReclaim?: boolean;
    authUid?: string | null;
  },
): RoomPlayerEntry | null {
  const players = doc.players ?? {};
  const directEntry = players[playerId] ?? null;
  const callerAuthUid = normalizeAuthUid(options?.authUid);
  const enforceCallerUid = options !== undefined && 'authUid' in options;

  const isDirectEntryAuthorized = (entry: RoomPlayerEntry): boolean => {
    if (!enforceCallerUid) return true;
    const isHost = doc.hostId === entry.playerId;
    if (isHost) {
      const expectedMasterUid = getExpectedMasterAuthUid(doc, entry);
      if (expectedMasterUid && expectedMasterUid !== callerAuthUid) {
        return false;
      }
    }
    const entryUid = normalizeAuthUid(entry.authUid);
    if (entryUid && entryUid !== callerAuthUid) {
      return false;
    }
    return true;
  };

  const isHostOrMaster =
    doc.hostId === playerId ||
    (directEntry !== null && isMasterParticipant(doc, directEntry));
  if (isHostOrMaster && directEntry) {
    return isDirectEntryAuthorized(directEntry) ? directEntry : null;
  }

  const wanted = trainerName.trim().toLowerCase();
  const allowNameReclaim = options?.allowNameReclaim ?? true;

  const isEntryReclaimableByName = (entry: RoomPlayerEntry): boolean => {
    const entryUid = normalizeAuthUid(entry.authUid);
    // Unbound (legacy or Master-released seat)
    if (!entryUid) return true;
    // Owned by the same signed-in device
    return Boolean(callerAuthUid && entryUid === callerAuthUid);
  };

  const findNonMasterByName = (): RoomPlayerEntry | null => {
    if (!allowNameReclaim || !wanted) return null;
    return (
      Object.values(players).find(
        (e) =>
          e.playerId !== playerId &&
          !isMasterParticipant(doc, e) &&
          e.trainerName.trim().toLowerCase() === wanted &&
          isEntryReclaimableByName(e),
      ) ?? null
    );
  };

  if (options?.preferNameReclaim && !isHostOrMaster) {
    const reclaimed = findNonMasterByName();
    if (reclaimed) return reclaimed;
  }

  if (directEntry) {
    return isDirectEntryAuthorized(directEntry) ? directEntry : null;
  }
  if (isHostOrMaster) return null;
  return findNonMasterByName();
}

/**
 * Entra in una stanza esistente SENZA sovrascrivere i dati salvati: la squadra
 * del giocatore è quella già presente su Firestore (vuota per i nuovi arrivati).
 * Se il giocatore rientra con lo stesso nome di un altro Giocatore non-Master,
 * il reclaim è consentito solo con conferma esplicita; il profilo Master non è
 * mai reclamabile per nome.
 */
export type JoinLiveRoomResult =
  | {
      ok: true;
      roomCode: string;
      role: RoomRole;
      roomDoc: RoomDocument;
      playerId: string;
    }
  | {
      ok: false;
      nameConflict: RoomNameConflict;
    };

export async function joinLiveRoom(params: {
  roomCode: string;
  playerId: string;
  trainerName: string;
  trainerRank: RankId;
  requireReclaimConfirmation?: boolean;
  confirmReclaimExistingName?: boolean;
}): Promise<JoinLiveRoomResult> {
  const code = normalizeRoomCode(params.roomCode);
  if (!isValidRoomCode(code)) {
    throw new Error(
      'Codice stanza non valido. Inserisci un codice come PIKA-7K9M-2X4Q-8N3V.',
    );
  }

  const ref = getRoomDocRef(code);
  const cleanName = params.trainerName.trim() || 'Allenatore';
  const wanted = cleanName.toLowerCase();
  const confirmReclaim = params.confirmReclaimExistingName === true;
  const authUid = normalizeAuthUid(
    getCurrentAuthUid() ?? (await ensureFirebaseAuth()),
  );
  if (!authUid) {
    throw new Error(ANONYMOUS_AUTH_UNAVAILABLE_ERROR);
  }

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      throw new Error('Stanza non trovata. Controlla il codice inserito.');
    }

    const existingDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const directEntry = existingDoc.players?.[params.playerId] ?? null;
    const isDirectHostId = existingDoc.hostId === params.playerId;
    const isDirectHost =
      isDirectHostId ||
      (directEntry !== null && isMasterParticipant(existingDoc, directEntry));

    // Verifica proprietà Master/host prima di consentire qualsiasi accesso come host
    if (isDirectHostId) {
      const expectedMasterUid = getExpectedMasterAuthUid(
        existingDoc,
        directEntry,
      );
      if (expectedMasterUid && expectedMasterUid !== authUid) {
        throw new Error(MASTER_AUTH_MISMATCH_ERROR);
      }
    }

    // Verifica proprietà authUid sulla voce diretta (se già associata a un altro dispositivo)
    if (directEntry) {
      const directAuthUid = normalizeAuthUid(directEntry.authUid);
      if (directAuthUid && directAuthUid !== authUid) {
        throw new Error(
          isDirectHostId ? MASTER_AUTH_MISMATCH_ERROR : PLAYER_AUTH_MISMATCH_ERROR,
        );
      }
    }

    const shouldCheckNameConflicts =
      !isDirectHost && (!directEntry || confirmReclaim);

    if (shouldCheckNameConflicts) {
      const playersList = Object.values(existingDoc.players ?? {});

      // Blocca SEMPRE il nome del Master/host per qualsiasi altro playerId
      const masterNameMatch = playersList.find(
        (e) =>
          e.playerId !== params.playerId &&
          isMasterParticipant(existingDoc, e) &&
          e.trainerName.trim().toLowerCase() === wanted,
      );
      if (masterNameMatch) {
        throw new Error(MASTER_NAME_RESERVED_ERROR);
      }

      const conflict = findRoomNameConflict(
        existingDoc,
        cleanName,
        params.playerId,
      );
      if (conflict) {
        const conflictEntry = existingDoc.players?.[conflict.existingPlayerId];
        if (
          conflict.existingPlayerId === existingDoc.hostId ||
          conflict.role === 'master' ||
          (conflictEntry && isMasterParticipant(existingDoc, conflictEntry))
        ) {
          throw new Error(MASTER_NAME_RESERVED_ERROR);
        }
        const conflictAuthUid = normalizeAuthUid(conflictEntry?.authUid);
        if (conflictAuthUid && conflictAuthUid !== authUid) {
          throw new Error(PLAYER_AUTH_MISMATCH_ERROR);
        }
        if (!confirmReclaim) {
          return { ok: false, nameConflict: conflict };
        }
      }
    }

    const allowReclaim = confirmReclaim && !isDirectHost;
    const existingEntry = findExistingPlayerEntry(
      existingDoc,
      params.playerId,
      cleanName,
      {
        allowNameReclaim: allowReclaim,
        preferNameReclaim: allowReclaim,
        authUid,
      },
    );

    const reclaimedDifferentPlayer = Boolean(
      existingEntry && existingEntry.playerId !== params.playerId,
    );
    if (
      reclaimedDifferentPlayer &&
      existingEntry &&
      isMasterParticipant(existingDoc, existingEntry)
    ) {
      throw new Error(MASTER_NAME_RESERVED_ERROR);
    }

    const effectiveId = existingEntry?.playerId ?? params.playerId;
    const isHostEntry = effectiveId === existingDoc.hostId;
    if (isHostEntry) {
      const expectedMasterUid = getExpectedMasterAuthUid(
        existingDoc,
        existingEntry,
      );
      if (expectedMasterUid && expectedMasterUid !== authUid) {
        throw new Error(MASTER_AUTH_MISMATCH_ERROR);
      }
    }

    if (existingEntry) {
      const existingAuthUid = normalizeAuthUid(existingEntry.authUid);
      if (existingAuthUid && existingAuthUid !== authUid) {
        throw new Error(
          isHostEntry ? MASTER_AUTH_MISMATCH_ERROR : PLAYER_AUTH_MISMATCH_ERROR,
        );
      }
    }

    const role: RoomRole =
      !reclaimedDifferentPlayer && isHostEntry ? 'master' : 'player';

    const now = Date.now();
    const patchId = generatePatchId();

    if (existingEntry) {
      // Voce già salvata: si aggiornano solo i metadati, mai la squadra o il ruolo.
      const bindAuthUid =
        authUid &&
        !normalizeAuthUid(existingEntry.authUid) &&
        (!isHostEntry || existingDoc.masterUid === authUid)
          ? authUid
          : undefined;
      tx.update(
        ref,
        stripUndefined({
          [`players.${effectiveId}.updatedAt`]: now,
          [`players.${effectiveId}.lastPatchId`]: patchId,
          ...(bindAuthUid ? { [`players.${effectiveId}.authUid`]: bindAuthUid } : {}),
          updatedAt: now,
        }),
      );
      const merged: RoomPlayerEntry = {
        ...existingEntry,
        ...(bindAuthUid ? { authUid: bindAuthUid } : {}),
        role,
        pcBox: normalizePcBox(existingEntry.pcBox),
        updatedAt: now,
        lastPatchId: patchId,
      };
      return {
        ok: true,
        roomCode: code,
        role,
        playerId: effectiveId,
        roomDoc: {
          ...existingDoc,
          updatedAt: now,
          players: { ...(existingDoc.players ?? {}), [effectiveId]: merged },
        },
      };
    }

    const entry: RoomPlayerEntry = {
      playerId: effectiveId,
      ...(authUid ? { authUid } : {}),
      trainerName: cleanName,
      trainerRank: params.trainerRank,
      role,
      team: [],
      pcBox: [],
      money: DEFAULT_ROOM_PLAYER_MONEY,
      inventory: {},
      megaCharges: 10,
      pokedex: { seenSpeciesIds: [], caughtSpeciesIds: [] },
      eggs: [],
      ribbons: [],
      badges: 0,
      badgeList: [],
      joinedAt: now,
      updatedAt: now,
      lastPatchId: patchId,
    };

    // Aggiornamento parziale di players.{playerId}: non tocca gli altri partecipanti
    tx.update(
      ref,
      stripUndefined({
        [`players.${effectiveId}`]: entry,
        updatedAt: now,
      }),
    );

    return {
      ok: true,
      roomCode: code,
      role,
      playerId: effectiveId,
      roomDoc: {
        ...existingDoc,
        updatedAt: now,
        players: { ...(existingDoc.players ?? {}), [effectiveId]: entry },
      },
    };
  });
}

/**
 * Uscire da una stanza disconnette solo il client: i dati su Firestore
 * (squadre, selvatici, Arena, log) restano intatti per i prossimi accessi.
 */
export async function leaveLiveRoom(
  _roomCode: string,
  _playerId: string,
): Promise<void> {
  void _roomCode;
  void _playerId;
}

export function subscribeToRoom(
  roomCode: string,
  onData: (event: RoomSnapshotEvent) => void,
  onError: (err: unknown) => void,
): () => void {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return onSnapshot(
    ref,
    { includeMetadataChanges: true },
    (snap) => {
      onData({
        exists: snap.exists(),
        data: snap.exists()
          ? normalizeRoomDocument(snap.data() as RoomDocument)
          : null,
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      });
    },
    onError,
  );
}

export const PLAYER_SYNC_DATA_FIELDS = [
  'trainerName',
  'trainerRank',
  'team',
  'pcBox',
  'money',
  'inventory',
  'megaCharges',
  'pokedex',
  'eggs',
  'ribbons',
  'badges',
  'badgeList',
  'trainerSheet',
] as const;

export type PlayerSyncDataField = (typeof PLAYER_SYNC_DATA_FIELDS)[number];

export function areSyncValuesEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a == null || b == null) return false;
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) return false;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!areSyncValuesEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const objA = a as Record<string, unknown>;
    const objB = b as Record<string, unknown>;
    const keysA = Object.keys(objA).filter((k) => objA[k] !== undefined);
    const keysB = Object.keys(objB).filter((k) => objB[k] !== undefined);
    if (keysA.length !== keysB.length) return false;
    for (const k of keysA) {
      if (!Object.prototype.hasOwnProperty.call(objB, k)) return false;
      if (!areSyncValuesEqual(objA[k], objB[k])) return false;
    }
    return true;
  }
  return false;
}

export function buildPlayerSyncFirestoreFields(
  entry: RoomPlayerEntry,
  now = Date.now(),
  previousSnapshot?: Partial<RoomPlayerEntry> | null,
): Record<string, unknown> {
  const prefix = `players.${entry.playerId}`;
  const fields: Record<string, unknown> = {};
  let changedDataFields = 0;

  for (const field of PLAYER_SYNC_DATA_FIELDS) {
    const nextValue = entry[field];
    if (nextValue === undefined) continue;
    if (
      previousSnapshot != null &&
      areSyncValuesEqual(nextValue, previousSnapshot[field])
    ) {
      continue;
    }
    fields[`${prefix}.${field}`] = nextValue;
    changedDataFields += 1;
  }

  if (previousSnapshot != null && changedDataFields === 0) {
    return {};
  }

  fields[`${prefix}.updatedAt`] = entry.updatedAt;
  fields[`${prefix}.lastPatchId`] = entry.lastPatchId;
  fields.updatedAt = now;

  return stripUndefined(fields);
}

export async function syncPlayerEntry(
  roomCode: string,
  entry: RoomPlayerEntry,
  previousSnapshot?: Partial<RoomPlayerEntry> | null,
  currentRoomDoc?: RoomDocument | null,
): Promise<void> {
  const now = Date.now();
  const fields = buildPlayerSyncFirestoreFields(
    entry,
    now,
    previousSnapshot,
  );
  if (Object.keys(fields).length === 0) {
    return;
  }
  if (currentRoomDoc) {
    const projectedDoc: RoomDocument = {
      ...currentRoomDoc,
      players: {
        ...currentRoomDoc.players,
        [entry.playerId]: entry,
      },
      updatedAt: now,
    };
    assertRoomDocumentWithinLimit(projectedDoc);
  } else {
    assertRoomDocumentWithinLimit(fields);
  }
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  await updateDoc(ref, fields);
}

export async function updateRoomFields(
  roomCode: string,
  fields: Record<string, unknown>,
): Promise<void> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  await updateDoc(
    ref,
    stripUndefined({
      ...fields,
      updatedAt: Date.now(),
    }),
  );
}

export async function updateRoomFieldsTransaction(
  roomCode: string,
  fields: Record<string, unknown>,
): Promise<void> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    tx.update(
      ref,
      stripUndefined({
        ...fields,
        updatedAt: Date.now(),
      }),
    );
  });
}

export async function patchRoomPokemonTransaction(
  roomCode: string,
  refId: string,
  updater: (p: PokemonInstance) => PokemonInstance,
  nextPatchId: string,
): Promise<void> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const now = Date.now();
    const res = applyPokemonPatchInRoomDoc(
      roomDoc,
      refId,
      updater,
      nextPatchId,
      now,
    );
    if (!res) return;

    const syncRes = syncPokemonsAcrossRoomDoc(
      roomDoc,
      [res.updatedPokemon],
      nextPatchId,
      now,
    );

    tx.update(
      ref,
      stripUndefined({
        ...syncRes.firestoreFields,
        ...res.firestoreFields,
        ...(res.target === 'wild' ? { wildRoster: res.updatedWildRoster } : {}),
        updatedAt: now,
      }),
    );
  });
}

export async function applyRoomMoveStatChangeTransaction(
  roomCode: string,
  side: 'attacker' | 'defender',
  key: keyof StatModifiers,
  delta: number,
): Promise<{
  changed: boolean;
  netValue: number;
  buff: number;
  debuff: number;
}> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { changed: false, netValue: 0, buff: 0, debuff: 0 };
    }
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const modKey =
      side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
    const chanKey =
      side === 'attacker'
        ? 'attackerModifierChannels'
        : 'defenderModifierChannels';
    const fallbackNet = roomDoc.arena[modKey]?.[key] ?? 0;
    const result = applyNonStackingStatChange(
      roomDoc.arena[chanKey],
      key,
      delta,
      fallbackNet,
    );

    tx.update(
      ref,
      stripUndefined({
        [`arena.${modKey}.${key}`]: result.netValue,
        [`arena.${chanKey}`]: result.next,
        updatedAt: Date.now(),
      }),
    );

    return {
      changed: result.changed,
      netValue: result.netValue,
      buff: result.buff,
      debuff: result.debuff,
    };
  });
}

export async function appendRoomCombatLogTransaction(
  roomCode: string,
  kind: CombatLogEntry['kind'],
  text: string,
): Promise<void> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const roomDoc = snap.data() as RoomDocument;
    const entry: CombatLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toLocaleTimeString('it-IT', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      round: roomDoc.arena?.round ?? 1,
      kind,
      text,
    };
    const nextLog = [entry, ...(roomDoc.arena?.combatLog ?? [])].slice(0, 40);
    tx.update(
      ref,
      stripUndefined({
        'arena.combatLog': nextLog,
        updatedAt: Date.now(),
      }),
    );
  });
}

function buildLogEntry(
  roomDoc: RoomDocument,
  kind: CombatLogEntry['kind'],
  text: string,
): CombatLogEntry {
  return {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    round: roomDoc.arena?.round ?? 1,
    kind,
    text,
  };
}

/** Pubblica una richiesta del Master sostituendo quella attiva e loggandola. */
export async function sendRoomMasterRequestTransaction(
  roomCode: string,
  request: MasterActionRequest,
): Promise<boolean> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const roomDoc = snap.data() as RoomDocument;
    const entry = buildLogEntry(roomDoc, 'info', formatMasterRequestLog(request));
    const activatesArena =
      request.kind === 'arena_reaction' || request.kind === 'switch_pokemon';
    tx.update(
      ref,
      stripUndefined({
        masterRequest: request,
        ...(activatesArena ? { 'arena.battleStatus': 'active' } : {}),
        'arena.combatLog': [entry, ...(roomDoc.arena?.combatLog ?? [])].slice(0, 40),
        updatedAt: Date.now(),
      }),
    );
    return true;
  });
}

/** Segna la richiesta (se l'id coincide) come completata dal giocatore e logga l'esito. */
export async function completeRoomMasterRequestTransaction(
  roomCode: string,
  requestId: string,
  playerId: string,
  playerName: string,
  outcome?: string,
): Promise<void> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const roomDoc = snap.data() as RoomDocument;
    const current = normalizeMasterRequest(roomDoc.masterRequest);
    if (!current || current.id !== requestId) return;
    if (current.completedBy.includes(playerId)) return;
    const next = completeMasterActionRequest(current, playerId);
    const entry = buildLogEntry(
      roomDoc,
      'check',
      formatMasterRequestCompletionLog(current, playerName, outcome),
    );
    tx.update(
      ref,
      stripUndefined({
        masterRequest: next,
        'arena.combatLog': [entry, ...(roomDoc.arena?.combatLog ?? [])].slice(0, 40),
        updatedAt: Date.now(),
      }),
    );
  });
}

/** Chiude/cancella la richiesta attiva (Master). */
export async function clearRoomMasterRequestTransaction(
  roomCode: string,
): Promise<boolean> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const roomDoc = snap.data() as RoomDocument;
    const current = normalizeMasterRequest(roomDoc.masterRequest);
    if (!current) return true;
    const entry = buildLogEntry(roomDoc, 'info', formatMasterRequestClosedLog(current));
    tx.update(
      ref,
      stripUndefined({
        masterRequest: null,
        'arena.combatLog': [entry, ...(roomDoc.arena?.combatLog ?? [])].slice(0, 40),
        updatedAt: Date.now(),
      }),
    );
    return true;
  });
}

export async function mutateRoomWildRosterTransaction(
  roomCode: string,
  mutator: (
    prevWild: PokemonInstance[],
    prevArena: ArenaState,
  ) => { nextWild: PokemonInstance[]; arenaPatch?: Record<string, unknown> },
): Promise<boolean> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const { nextWild, arenaPatch } = mutator(
      roomDoc.wildRoster ?? [],
      roomDoc.arena,
    );
    const updatePayload: Record<string, unknown> = {
      wildRoster: nextWild,
      updatedAt: Date.now(),
      ...(arenaPatch ?? {}),
    };
    tx.update(ref, stripUndefined(updatePayload));
    return true;
  });
}

export async function saveWildBatchToRoomTransaction(
  roomCode: string,
  pokemons: readonly PokemonInstance[],
): Promise<boolean> {
  if (pokemons.length === 0) return true;
  return mutateRoomWildRosterTransaction(roomCode, (prevWild) => ({
    nextWild: mergeWildRosterBatch(prevWild, pokemons),
  }));
}

export async function sendWildToRoomArenaTransaction(
  roomCode: string,
  pokemon: PokemonInstance,
  actorName: string,
): Promise<boolean> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const roomDoc = snap.data() as RoomDocument;
    const existing = roomDoc.wildRoster ?? [];
    const nextWild = mergeWildRosterBatch(existing, [pokemon]);

    const now = Date.now();
    const freshBattle = {
      ...createEmptyLiveBattle(now),
      lastActorName: actorName,
    };

    tx.update(
      ref,
      stripUndefined({
        wildRoster: nextWild,
        'arena.battleStatus': 'active',
        'arena.defenderId': makeCombatantRef('wild', pokemon.instanceId),
        'arena.defenderModifiers': {},
        'arena.defenderModifierChannels': {},
        'arena.defenderActionNumber': 1,
        'arena.round': 1,
        liveBattle: freshBattle,
        updatedAt: now,
      }),
    );
    return true;
  });
}

export async function grantRoomGroupRewardTransaction(
  roomCode: string,
  targetPlayerIds: string[],
  reward: GroupRewardPayload,
): Promise<{ affectedCount: number; affectedNames: string[] }> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { affectedCount: 0, affectedNames: [] };
    }
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const now = Date.now();
    const res = applyGroupRewardInRoomDoc(
      roomDoc,
      targetPlayerIds,
      reward,
      generatePatchId,
      now,
    );
    if (res.affectedCount === 0) {
      return { affectedCount: 0, affectedNames: [] };
    }
    tx.update(
      ref,
      stripUndefined({
        ...res.firestoreFields,
        updatedAt: now,
      }),
    );
    return {
      affectedCount: res.affectedCount,
      affectedNames: res.affectedNames,
    };
  });
}

export async function transferRoomMoneyTransaction(
  roomCode: string,
  fromPlayerId: string,
  toPlayerId: string,
  amount: number,
): Promise<{ ok: boolean; errorIt?: string; amount: number }> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, errorIt: 'Stanza non trovata.', amount: 0 };
    }
    const roomDoc = snap.data() as RoomDocument;
    const now = Date.now();
    const res = applyMoneyTransferInRoomDoc(
      roomDoc,
      fromPlayerId,
      toPlayerId,
      amount,
      generatePatchId(),
      now,
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, errorIt: res.errorIt, amount: 0 };
    }
    tx.update(
      ref,
      stripUndefined({
        ...res.firestoreFields,
        updatedAt: now,
      }),
    );
    return { ok: true, amount: res.amount };
  });
}

export async function transferRoomItemTransaction(
  roomCode: string,
  fromPlayerId: string,
  toPlayerId: string,
  itemId: string,
  qty: number,
): Promise<{ ok: boolean; errorIt?: string; qty: number }> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, errorIt: 'Stanza non trovata.', qty: 0 };
    }
    const roomDoc = snap.data() as RoomDocument;
    const now = Date.now();
    const res = applyItemTransferInRoomDoc(
      roomDoc,
      fromPlayerId,
      toPlayerId,
      itemId,
      qty,
      generatePatchId(),
      now,
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, errorIt: res.errorIt, qty: 0 };
    }
    tx.update(
      ref,
      stripUndefined({
        ...res.firestoreFields,
        updatedAt: now,
      }),
    );
    return { ok: true, qty: res.qty };
  });
}

export async function tradeRoomPokemonTransaction(
  roomCode: string,
  playerAId: string,
  pokemonAId: string,
  playerBId: string,
  pokemonBId: string,
  speciesMap: Record<string, PokemonSpecies>,
): Promise<{
  ok: boolean;
  errorIt?: string;
  tradeEvoNames?: string[];
}> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, errorIt: 'Stanza non trovata.' };
    }
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const now = Date.now();
    const res = applyPokemonTradeInRoomDoc(
      roomDoc,
      playerAId,
      pokemonAId,
      playerBId,
      pokemonBId,
      speciesMap,
      generatePatchId,
      now,
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, errorIt: res.errorIt };
    }
    tx.update(
      ref,
      stripUndefined({
        ...res.firestoreFields,
        updatedAt: now,
      }),
    );
    return { ok: true, tradeEvoNames: res.tradeEvoNames };
  });
}

export async function runRoomGroupRestTransaction(
  roomCode: string,
  targetPlayerIds: string[],
  speciesMap: Record<string, PokemonSpecies>,
  defenseMode: DefenseRuleMode,
  options: { mode?: GroupRestMode; consumeFood?: boolean } = {},
): Promise<{
  affectedCount: number;
  affectedNames: string[];
  totalFoodConsumed: number;
}> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { affectedCount: 0, affectedNames: [], totalFoodConsumed: 0 };
    }
    const roomDoc = snap.data() as RoomDocument;
    const now = Date.now();
    const res = applyGroupRestInRoomDoc(
      roomDoc,
      targetPlayerIds,
      speciesMap,
      defenseMode,
      options,
      generatePatchId,
      now,
    );
    if (res.affectedCount === 0) {
      return { affectedCount: 0, affectedNames: [], totalFoodConsumed: 0 };
    }
    tx.update(
      ref,
      stripUndefined({
        ...res.firestoreFields,
        updatedAt: now,
      }),
    );
    return {
      affectedCount: res.affectedCount,
      affectedNames: res.affectedNames,
      totalFoodConsumed: res.totalFoodConsumed,
    };
  });
}

export function buildMasterBattleOptionsFirestoreFields(
  patch: Partial<MasterBattleOptions>,
): Record<string, boolean> {
  const fields: Record<string, boolean> = {};
  if (patch.allowFreeTransformations !== undefined) {
    fields['arena.allowFreeTransformations'] = Boolean(
      patch.allowFreeTransformations,
    );
  }
  if (patch.dynamaxSpotActive !== undefined) {
    fields['arena.dynamaxSpotActive'] = Boolean(patch.dynamaxSpotActive);
  }
  if (patch.hideMoveEffectiveness !== undefined) {
    fields['arena.hideMoveEffectiveness'] = Boolean(patch.hideMoveEffectiveness);
  }
  if (patch.freePokeballs !== undefined) {
    fields['arena.freePokeballs'] = Boolean(patch.freePokeballs);
  }
  if (patch.lockManualPokedexAdd !== undefined) {
    fields['arena.lockManualPokedexAdd'] = Boolean(patch.lockManualPokedexAdd);
  }
  return stripUndefined(fields);
}

export async function patchRoomMasterBattleOptions(
  roomCode: string,
  patch: Partial<MasterBattleOptions>,
): Promise<void> {
  const fields = buildMasterBattleOptionsFirestoreFields(patch);
  if (Object.keys(fields).length === 0) return;
  await updateRoomFields(roomCode, fields);
}

export async function addRoomCaughtPokemonTransaction(
  roomCode: string,
  playerId: string,
  pokemon: PokemonInstance,
): Promise<{
  ok: boolean;
  destination?: CaughtPokemonDestination;
  reason?: string;
}> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, reason: 'Stanza non trovata.' };
    }
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const now = Date.now();
    const res = applyCaughtPokemonInRoomDoc(
      roomDoc,
      playerId,
      pokemon,
      generatePatchId(),
      now,
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, reason: res.reason };
    }
    tx.update(
      ref,
      stripUndefined({
        ...res.firestoreFields,
        updatedAt: now,
      }),
    );
    return { ok: true, destination: res.destination };
  });
}

export async function claimRoomCapturedWildTransaction(
  roomCode: string,
  playerId: string,
  options: ClaimCapturedWildOptions = {},
): Promise<{
  ok: boolean;
  destination?: CaughtPokemonDestination;
  claimedPokemon?: PokemonInstance;
  removedWildInstanceId?: string | null;
  removedWildRefId?: string | null;
  reason?: string;
}> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, reason: 'Stanza non trovata.' };
    }
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const now = Date.now();
    const res = applyClaimCapturedWildInRoomDoc(
      roomDoc,
      playerId,
      options,
      generatePatchId(),
      now,
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, reason: res.reason };
    }
    tx.update(
      ref,
      stripUndefined({
        ...res.firestoreFields,
        updatedAt: now,
      }),
    );
    return {
      ok: true,
      destination: res.destination,
      claimedPokemon: res.claimedPokemon,
      removedWildInstanceId: res.removedWildInstanceId,
      removedWildRefId: res.removedWildRefId,
    };
  });
}

export async function depositRoomPokemonToPcBoxTransaction(
  roomCode: string,
  playerId: string,
  instanceId: string,
): Promise<{ ok: boolean; reason?: string }> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, reason: 'Stanza non trovata.' };
    }
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const now = Date.now();
    const res = applyDepositPokemonInRoomDoc(
      roomDoc,
      playerId,
      instanceId,
      generatePatchId(),
      now,
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, reason: res.reason };
    }
    tx.update(
      ref,
      stripUndefined({
        ...res.firestoreFields,
        updatedAt: now,
      }),
    );
    return { ok: true };
  });
}

export async function withdrawRoomPokemonFromPcBoxTransaction(
  roomCode: string,
  playerId: string,
  instanceId: string,
): Promise<{ ok: boolean; reason?: string }> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, reason: 'Stanza non trovata.' };
    }
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const now = Date.now();
    const res = applyWithdrawPokemonInRoomDoc(
      roomDoc,
      playerId,
      instanceId,
      generatePatchId(),
      now,
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, reason: res.reason };
    }
    tx.update(
      ref,
      stripUndefined({
        ...res.firestoreFields,
        updatedAt: now,
      }),
    );
    return { ok: true };
  });
}

export async function swapRoomTeamWithPcBoxTransaction(
  roomCode: string,
  playerId: string,
  teamInstanceId: string,
  pcBoxInstanceId: string,
): Promise<{ ok: boolean; reason?: string }> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, reason: 'Stanza non trovata.' };
    }
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const now = Date.now();
    const res = applySwapTeamPcBoxInRoomDoc(
      roomDoc,
      playerId,
      teamInstanceId,
      pcBoxInstanceId,
      generatePatchId(),
      now,
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, reason: res.reason };
    }
    tx.update(
      ref,
      stripUndefined({
        ...res.firestoreFields,
        updatedAt: now,
      }),
    );
    return { ok: true };
  });
}

export async function removeRoomPcBoxPokemonTransaction(
  roomCode: string,
  playerId: string,
  instanceId: string,
): Promise<{ ok: boolean; reason?: string }> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, reason: 'Stanza non trovata.' };
    }
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const now = Date.now();
    const res = applyRemovePcBoxPokemonInRoomDoc(
      roomDoc,
      playerId,
      instanceId,
      generatePatchId(),
      now,
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, reason: res.reason };
    }
    tx.update(
      ref,
      stripUndefined({
        ...res.firestoreFields,
        updatedAt: now,
      }),
    );
    return { ok: true };
  });
}

export async function updateRoomPcBoxPokemonTransaction(
  roomCode: string,
  playerId: string,
  instanceId: string,
  updater:
    | Partial<PokemonInstance>
    | ((prev: PokemonInstance) => PokemonInstance),
): Promise<{ ok: boolean; reason?: string }> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, reason: 'Stanza non trovata.' };
    }
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const now = Date.now();
    const res = applyUpdatePcBoxPokemonInRoomDoc(
      roomDoc,
      playerId,
      instanceId,
      updater,
      generatePatchId(),
      now,
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, reason: res.reason };
    }
    tx.update(
      ref,
      stripUndefined({
        ...res.firestoreFields,
        updatedAt: now,
      }),
    );
    return { ok: true };
  });
}

export interface UpdateRoomTurnTrackerParams {
  tracker: TurnTrackerState;
  round?: number;
  attackerId?: string | null;
  defenderId?: string | null;
  attackerActionNumber?: number;
  defenderActionNumber?: number;
  pendingReaction?: PendingReactionPrompt | null;
  logEntry?: { kind: CombatLogEntry['kind']; text: string };
}

export async function updateRoomTurnTrackerTransaction(
  roomCode: string,
  params: UpdateRoomTurnTrackerParams,
): Promise<void> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const nextRound =
      params.round !== undefined
        ? Math.max(1, Math.floor(params.round))
        : roomDoc.arena.round;
    const normalizedTracker = normalizeTurnTracker(params.tracker, nextRound);
    const now = Date.now();

    const fields: Record<string, unknown> = {
      'arena.turnTracker': normalizedTracker,
      ...(normalizedTracker.active ? { 'arena.battleStatus': 'active' } : {}),
      updatedAt: now,
    };

    if (params.round !== undefined) {
      fields['arena.round'] = nextRound;
    }
    if (params.attackerId !== undefined) {
      fields['arena.attackerId'] = params.attackerId;
    }
    if (params.defenderId !== undefined) {
      fields['arena.defenderId'] = params.defenderId;
    }
    if (params.attackerActionNumber !== undefined) {
      fields['arena.attackerActionNumber'] = Math.max(
        1,
        Math.floor(params.attackerActionNumber),
      );
    }
    if (params.defenderActionNumber !== undefined) {
      fields['arena.defenderActionNumber'] = Math.max(
        1,
        Math.floor(params.defenderActionNumber),
      );
    }
    if (params.pendingReaction !== undefined) {
      fields['arena.pendingReaction'] = normalizePendingReaction(
        params.pendingReaction,
      );
      if (params.pendingReaction === null) {
        fields['arena.pendingReactions'] = [];
      }
    }
    if (params.logEntry) {
      const entry = buildLogEntry(
        { ...roomDoc, arena: { ...roomDoc.arena, round: nextRound } },
        params.logEntry.kind,
        params.logEntry.text,
      );
      fields['arena.combatLog'] = [
        entry,
        ...(roomDoc.arena?.combatLog ?? []),
      ].slice(0, 40);
    }

    tx.update(ref, stripUndefined(fields));
  });
}

export async function adjustRoomCombatantActionCountTransaction(
  roomCode: string,
  refId: string,
  options: { delta?: number; count?: number },
): Promise<TurnTrackerState | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const currentTracker = normalizeTurnTracker(
      roomDoc.arena.turnTracker,
      roomDoc.arena.round,
    );

    const nextTracker =
      options.delta !== undefined
        ? adjustCombatantActions(currentTracker, refId, options.delta)
        : recordCombatantAction(currentTracker, refId, options.count ?? 1);

    const updatedEntry = nextTracker.entries.find((e) => e.refId === refId);
    const now = Date.now();
    const fields: Record<string, unknown> = {
      'arena.turnTracker': nextTracker,
      updatedAt: now,
    };

    if (updatedEntry) {
      const nextActionNumber = getNextActionNumberForEntry(updatedEntry);
      if (roomDoc.arena.attackerId === refId) {
        fields['arena.attackerActionNumber'] = nextActionNumber;
      }
      if (roomDoc.arena.defenderId === refId) {
        fields['arena.defenderActionNumber'] = nextActionNumber;
      }
    }

    tx.update(ref, stripUndefined(fields));
    return nextTracker;
  });
}

export async function setRoomPendingReactionTransaction(
  roomCode: string,
  prompt: PendingReactionPrompt | null,
  logEntry?: { kind: CombatLogEntry['kind']; text: string },
): Promise<void> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const now = Date.now();
    const fields: Record<string, unknown> = {
      'arena.pendingReaction': normalizePendingReaction(prompt),
      updatedAt: now,
    };
    if (logEntry) {
      const entry = buildLogEntry(roomDoc, logEntry.kind, logEntry.text);
      fields['arena.combatLog'] = [
        entry,
        ...(roomDoc.arena?.combatLog ?? []),
      ].slice(0, 40);
    }
    tx.update(ref, stripUndefined(fields));
  });
}

export async function resolveRoomPendingReactionTransaction(
  roomCode: string,
  reactionId: string,
  resolution: {
    status?: 'resolved' | 'dismissed';
    choice?: PendingReactionChoice;
    summary?: string;
    clearAfterResolve?: boolean;
    logEntry?: { kind: CombatLogEntry['kind']; text: string };
  },
): Promise<PendingReactionPrompt | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const current = normalizePendingReaction(roomDoc.arena.pendingReaction);
    if (!current || current.id !== reactionId || current.status !== 'pending') {
      return current;
    }

    const resolved = resolvePendingReactionPrompt(current, {
      status: resolution.status,
      choice: resolution.choice,
      summary: resolution.summary,
    });
    const currentPendingReactions = Array.isArray(roomDoc.arena.pendingReactions)
      ? roomDoc.arena.pendingReactions
      : [];
    const nextPendingReactions = resolution.clearAfterResolve
      ? currentPendingReactions.filter((item) => item.id !== reactionId)
      : currentPendingReactions.map((item) =>
          item.id === reactionId ? resolved : item,
        );
    const now = Date.now();
    const fields: Record<string, unknown> = {
      'arena.pendingReaction': resolution.clearAfterResolve ? null : resolved,
      'arena.pendingReactions': nextPendingReactions,
      updatedAt: now,
    };
    if (resolution.logEntry) {
      const entry = buildLogEntry(
        roomDoc,
        resolution.logEntry.kind,
        resolution.logEntry.text,
      );
      fields['arena.combatLog'] = [
        entry,
        ...(roomDoc.arena?.combatLog ?? []),
      ].slice(0, 40);
    }

    tx.update(ref, stripUndefined(fields));
    return resolved;
  });
}

// ---------------------------------------------------------------------------
// Blocco 2.2-B: Transazioni Atomiche Risoluzione Colpo, Abilità d'ingresso,
// Subentro PNG e Chiusura Lotta & Ricompense.
// ---------------------------------------------------------------------------

export async function commitRoomCombatHitResolutionTransaction(
  roomCode: string,
  payload: CombatHitResolutionPayload,
  nextPatchId: string = generatePatchId(),
): Promise<{
  nextArena: ArenaState;
  nextWeather: WeatherId;
  defenderEmergencyPivotPokemonId?: string;
} | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const roomDoc = snap.data() as RoomDocument;
    const res = applyCombatHitResolutionInRoomDoc(
      roomDoc,
      payload,
      nextPatchId,
      Date.now(),
    );
    tx.update(ref, stripUndefined(res.firestoreFields));
    return {
      nextArena: res.nextArena,
      nextWeather: res.nextWeather,
      ...(res.defenderEmergencyPivotPokemonId
        ? { defenderEmergencyPivotPokemonId: res.defenderEmergencyPivotPokemonId }
        : {}),
    };
  });
}

export async function enqueueRoomEntryAbilityPromptsTransaction(
  roomCode: string,
  incoming: PendingEntryAbilityPrompt | readonly PendingEntryAbilityPrompt[],
): Promise<PendingEntryAbilityPrompt[]> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return [];
    const roomDoc = snap.data() as RoomDocument;
    const res = applyEnqueueEntryAbilityPromptsInRoomDoc(
      roomDoc,
      incoming,
      Date.now(),
    );
    tx.update(ref, stripUndefined(res.firestoreFields));
    return res.nextQueue;
  });
}

export async function dismissRoomEntryAbilityPromptTransaction(
  roomCode: string,
  promptId: string,
): Promise<PendingEntryAbilityPrompt[]> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return [];
    const roomDoc = snap.data() as RoomDocument;
    const res = applyDismissEntryAbilityPromptInRoomDoc(
      roomDoc,
      promptId,
      Date.now(),
    );
    tx.update(ref, stripUndefined(res.firestoreFields));
    return res.nextQueue;
  });
}

export async function applyRoomEntryAbilityPromptTransaction(
  roomCode: string,
  promptId: string,
  options?: ApplyEntryAbilityOptions,
): Promise<{
  applied: boolean;
  prompt: PendingEntryAbilityPrompt | null;
  nextArena: ArenaState;
  nextWeather: WeatherId;
  updatedActorPokemon?: PokemonInstance;
  updatedOpponentPokemon?: PokemonInstance;
} | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const roomDoc = snap.data() as RoomDocument;
    const res = applyEntryAbilityPromptInRoomDoc(
      roomDoc,
      promptId,
      options,
      Date.now(),
    );
    if (!res.applied) {
      return {
        applied: false,
        prompt: null,
        nextArena: res.nextArena,
        nextWeather: res.nextWeather,
      };
    }
    tx.update(ref, stripUndefined(res.firestoreFields));
    return {
      applied: true,
      prompt: res.prompt,
      nextArena: res.nextArena,
      nextWeather: res.nextWeather,
      updatedActorPokemon: res.updatedActorPokemon,
      updatedOpponentPokemon: res.updatedOpponentPokemon,
    };
  });
}

export async function deployRoomNpcReplacementTransaction(
  roomCode: string,
  payload: DeployNpcReplacementPayload,
  nextPatchId: string = generatePatchId(),
): Promise<{
  ok: boolean;
  reason?: string;
  nextArena?: ArenaState;
  nextPokemon?: PokemonInstance;
}> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, reason: 'Stanza non trovata.' };
    }
    const roomDoc = snap.data() as RoomDocument;
    const res = deployNpcReplacementInRoomDoc(
      roomDoc,
      payload,
      nextPatchId,
      Date.now(),
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, reason: res.reason };
    }
    tx.update(ref, stripUndefined(res.firestoreFields));
    return {
      ok: true,
      nextArena: res.nextArena,
      nextPokemon: res.nextPokemon,
    };
  });
}

export async function completeRoomBattleWithRewardsTransaction(
  roomCode: string,
  payload: CompleteBattleWithRewardsPayload,
): Promise<{
  nextArena: ArenaState;
  nextWeather: WeatherId;
  affectedPlayerIds: string[];
  updatedPokemonCount: number;
} | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const roomDoc = snap.data() as RoomDocument;
    const res = completeBattleWithRewardsInRoomDoc(
      roomDoc,
      payload,
      generatePatchId,
      Date.now(),
    );
    tx.update(ref, stripUndefined(res.firestoreFields));
    return {
      nextArena: res.nextArena,
      nextWeather: res.nextWeather,
      affectedPlayerIds: res.affectedPlayerIds,
      updatedPokemonCount: res.updatedPokemonCount,
    };
  });
}

// ---------------------------------------------------------------------------
// alpha-2.3.S Blocco D: Vitamine 1-Clic & Evoluzioni con Consumo Strumento
// ---------------------------------------------------------------------------

export async function applyRoomVitaminTransaction(
  roomCode: string,
  payload: RoomVitaminPayload,
  nextPatchId: string = generatePatchId(),
): Promise<{
  ok: boolean;
  messageIt: string;
  updatedPokemon?: PokemonInstance;
  updatedInventory?: Record<string, number>;
}> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, messageIt: 'Stanza non trovata.' };
    }
    const roomDoc = snap.data() as RoomDocument;
    const res = applyVitaminInRoomDoc(
      roomDoc,
      payload,
      nextPatchId,
      Date.now(),
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, messageIt: res.messageIt };
    }
    tx.update(ref, stripUndefined(res.firestoreFields));
    return {
      ok: true,
      messageIt: res.messageIt,
      updatedPokemon: res.updatedPokemon,
      updatedInventory: res.updatedInventory,
    };
  });
}

export async function applyRoomMedicineTransaction(
  roomCode: string,
  payload: RoomMedicineTreatmentPayload,
  nextPatchId: string = generatePatchId(),
): Promise<{
  ok: boolean;
  summaryIt: string;
  updatedPokemon?: PokemonInstance;
  updatedInventory?: Record<string, number>;
}> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, summaryIt: 'Stanza non trovata.' };
    }
    const roomDoc = snap.data() as RoomDocument;
    const res = applyMedicineTreatmentInRoomDoc(
      roomDoc,
      payload,
      nextPatchId,
      Date.now(),
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, summaryIt: res.summaryIt };
    }
    tx.update(ref, stripUndefined(res.firestoreFields));
    return {
      ok: true,
      summaryIt: res.summaryIt,
      ...(res.updatedPokemon ? { updatedPokemon: res.updatedPokemon } : {}),
      ...(res.updatedInventory
        ? { updatedInventory: res.updatedInventory }
        : {}),
    };
  });
}

export async function applyBagItemInRoomTransaction(
  roomCode: string,
  payload: RoomBagItemPayload,
  nextPatchId: string = generatePatchId(),
): Promise<{
  ok: boolean;
  messageIt: string;
  updatedPokemon?: PokemonInstance;
  updatedInventory?: Record<string, number>;
}> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, messageIt: 'Stanza non trovata.' };
    }
    const roomDoc = snap.data() as RoomDocument;
    const res = applyBagItemInRoomDoc(
      roomDoc,
      payload,
      nextPatchId,
      Date.now(),
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, messageIt: res.messageIt };
    }
    tx.update(ref, stripUndefined(res.firestoreFields));
    return {
      ok: true,
      messageIt: res.messageIt,
      ...(res.updatedPokemon ? { updatedPokemon: res.updatedPokemon } : {}),
      ...(res.updatedInventory
        ? { updatedInventory: res.updatedInventory }
        : {}),
    };
  });
}

export async function evolveRoomPokemonTransaction(
  roomCode: string,
  payload: RoomEvolutionPayload,
  nextPatchId: string = generatePatchId(),
): Promise<{
  ok: boolean;
  messageIt: string;
  updatedPokemon?: PokemonInstance;
  updatedInventory?: Record<string, number>;
}> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, messageIt: 'Stanza non trovata.' };
    }
    const roomDoc = snap.data() as RoomDocument;
    const res = applyEvolutionInRoomDoc(
      roomDoc,
      payload,
      nextPatchId,
      Date.now(),
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, messageIt: res.messageIt };
    }
    tx.update(ref, stripUndefined(res.firestoreFields));
    return {
      ok: true,
      messageIt: res.messageIt,
      updatedPokemon: res.updatedPokemon,
      updatedInventory: res.updatedInventory,
    };
  });
}

// ---------------------------------------------------------------------------
// Blocco 2.4-B: Transazioni Atomiche 2v2/Orde, Coda pendingReactions[]
// parallela, Risoluzione Multi-Bersaglio e Subentro Coordinato Multi-KO.
// ---------------------------------------------------------------------------

export async function setRoomPendingReactionsTransaction(
  roomCode: string,
  prompts: readonly PendingReactionPrompt[],
  logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
): Promise<ArenaState | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const roomDoc = snap.data() as RoomDocument;
    const res = applySetPendingReactionsInRoomDoc(
      roomDoc,
      prompts,
      logEntry,
      Date.now(),
    );
    tx.update(ref, stripUndefined(res.firestoreFields));
    return res.nextArena;
  });
}

export async function resolveRoomPendingReactionByIdTransaction(
  roomCode: string,
  resolution: ResolvePendingReactionByIdInput,
): Promise<{
  updated: boolean;
  prompt: PendingReactionPrompt | null;
  actionIncremented: boolean;
} | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const roomDoc = snap.data() as RoomDocument;
    const res = applyResolvePendingReactionByIdInRoomDoc(
      roomDoc,
      resolution,
      Date.now(),
    );
    if (res.updated) {
      tx.update(ref, stripUndefined(res.firestoreFields));
    }
    return {
      updated: res.updated,
      prompt: res.prompt,
      actionIncremented: res.actionIncremented,
    };
  });
}

export async function clearRoomPendingReactionsTransaction(
  roomCode: string,
  batchId?: string,
  logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
): Promise<ArenaState | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const roomDoc = snap.data() as RoomDocument;
    const res = applyClearPendingReactionBatchInRoomDoc(
      roomDoc,
      batchId,
      logEntry,
      Date.now(),
    );
    tx.update(ref, stripUndefined(res.firestoreFields));
    return res.nextArena;
  });
}

export async function setRoomBattleFormationTransaction(
  roomCode: string,
  payload: BattleFormationPayload,
): Promise<ArenaState | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const roomDoc = snap.data() as RoomDocument;
    const res = applyBattleFormationInRoomDoc(roomDoc, payload, Date.now());
    tx.update(ref, stripUndefined(res.firestoreFields));
    return res.nextArena;
  });
}

export async function commitRoomMultiTargetCombatHitTransaction(
  roomCode: string,
  payload: MultiTargetCombatHitPayload,
  nextPatchId: string = generatePatchId(),
): Promise<{
  nextArena: ArenaState;
  updatedAttacker?: PokemonInstance;
  updatedTargets: PokemonInstance[];
} | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const roomDoc = snap.data() as RoomDocument;
    const res = applyMultiTargetCombatHitInRoomDoc(
      roomDoc,
      payload,
      nextPatchId,
      Date.now(),
    );
    tx.update(ref, stripUndefined(res.firestoreFields));
    return {
      nextArena: res.nextArena,
      ...(res.updatedAttacker ? { updatedAttacker: res.updatedAttacker } : {}),
      updatedTargets: res.updatedTargets,
    };
  });
}

export async function deployRoomMultiKoReplacementsTransaction(
  roomCode: string,
  payload: MultiKoReplacementsPayload,
  nextPatchId: string = generatePatchId(),
): Promise<{
  nextArena: ArenaState;
  updatedPokemons: PokemonInstance[];
} | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const roomDoc = snap.data() as RoomDocument;
    const res = deployMultiKoReplacementsInRoomDoc(
      roomDoc,
      payload,
      nextPatchId,
      Date.now(),
    );
    tx.update(ref, stripUndefined(res.firestoreFields));
    return {
      nextArena: res.nextArena,
      updatedPokemons: res.updatedPokemons,
    };
  });
}

// ---------------------------------------------------------------------------
// v3.0.0 Blocco 3.0-C: Transazioni Live (Staffetta, Raccattapalle, Campagna, Gare, Snapshot)
// ---------------------------------------------------------------------------

export async function applyRoomBatonPassSwitchTransaction(
  roomCode: string,
  payload: {
    side: 'attacker' | 'defender';
    outgoingPokemonId: string;
    incomingPokemonId: string;
    incomingRefId: string;
    batonPassPayload?: BatonPassPayload;
  },
  nextPatchId: string = generatePatchId(),
): Promise<{
  nextArena: ArenaState;
  updatedOutgoing: PokemonInstance;
  updatedIncoming: PokemonInstance;
} | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const findPoke = (id: string): PokemonInstance | undefined => {
      for (const p of Object.values(doc.players)) {
        const hit = p.team.find((x) => x.instanceId === id);
        if (hit) return hit;
      }
      const w = doc.wildRoster.find((x) => x.instanceId === id);
      if (w) return w;
      for (const npc of doc.npcRoster ?? []) {
        const hit = npc.team.find((x) => x.instanceId === id);
        if (hit) return hit;
      }
      return undefined;
    };
    const outgoing = findPoke(payload.outgoingPokemonId);
    const incoming = findPoke(payload.incomingPokemonId);
    if (!outgoing || !incoming) return null;

    const now = Date.now();
    const res = applyBatonPassSwitchInArena({
      arena: doc.arena,
      side: payload.side,
      outgoingPokemon: outgoing,
      incomingPokemon: incoming,
      incomingRefId: payload.incomingRefId,
      batonPassPayload: payload.batonPassPayload,
      now,
    });
    const syncRes = syncPokemonsAcrossRoomDoc(
      doc,
      [res.updatedOutgoing, res.updatedIncoming],
      nextPatchId,
      now,
    );
    tx.update(
      ref,
      stripUndefined({
        ...syncRes.firestoreFields,
        arena: res.nextArena,
        updatedAt: now,
      }),
    );
    return {
      nextArena: res.nextArena,
      updatedOutgoing: res.updatedOutgoing,
      updatedIncoming: res.updatedIncoming,
    };
  });
}

export async function recordRoomBallFetchTransaction(
  roomCode: string,
  refId: string,
): Promise<ArenaState | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const nextArena = recordBallFetchInArena(doc.arena, refId);
    tx.update(
      ref,
      stripUndefined({
        arena: nextArena,
        updatedAt: Date.now(),
      }),
    );
    return nextArena;
  });
}

export async function markRoomPokedexTransaction(
  roomCode: string,
  targetPlayerId: string | 'all',
  marks: { seenSpeciesIds?: readonly string[]; caughtSpeciesIds?: readonly string[] },
  nextPatchId: string = generatePatchId(),
): Promise<{ updatedPlayerIds: string[] } | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyPokedexMarkInRoomDoc(doc, targetPlayerId, marks, nextPatchId, Date.now());
    if (res.updatedPlayerIds.length > 0) {
      tx.update(ref, stripUndefined(res.firestoreFields));
    }
    return { updatedPlayerIds: res.updatedPlayerIds };
  });
}

export async function awardRoomPlayerBadgeTransaction(
  roomCode: string,
  targetPlayerId: string,
  badgeName: string,
  nextPatchId: string = generatePatchId(),
): Promise<{ ok: boolean; added: boolean; totalBadges: number } | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyAwardBadgeInRoomDoc(doc, targetPlayerId, badgeName, nextPatchId, Date.now());
    if (res.ok && res.firestoreFields) {
      tx.update(ref, stripUndefined(res.firestoreFields));
    }
    return { ok: res.ok, added: res.added, totalBadges: res.totalBadges };
  });
}

export async function awardRoomPlayerRibbonTransaction(
  roomCode: string,
  targetPlayerId: string,
  ribbonName: string,
  nextPatchId: string = generatePatchId(),
): Promise<{ ok: boolean; added: boolean; totalRibbons: number } | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyAwardRibbonInRoomDoc(doc, targetPlayerId, ribbonName, nextPatchId, Date.now());
    if (res.ok && res.firestoreFields) {
      tx.update(ref, stripUndefined(res.firestoreFields));
    }
    return { ok: res.ok, added: res.added, totalRibbons: res.totalRibbons };
  });
}

export async function startRoomExtendedCheckTransaction(
  roomCode: string,
  input: CreateExtendedCheckInput,
): Promise<ExtendedCheckState | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyStartExtendedCheckInRoomDoc(doc, input, Date.now());
    tx.update(ref, stripUndefined(res.firestoreFields));
    return res.extendedCheck;
  });
}

export async function submitRoomExtendedCheckContributionTransaction(
  roomCode: string,
  contribution: Omit<ExtendedCheckContribution, 'id' | 'round' | 'timestamp'> & {
    id?: string;
    round?: number;
    timestamp?: number;
  },
): Promise<ExtendedCheckState | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyExtendedCheckContributionInRoomDoc(doc, contribution, Date.now());
    if (!res.ok || !res.firestoreFields) return null;
    tx.update(ref, stripUndefined(res.firestoreFields));
    return res.extendedCheck;
  });
}

export async function advanceRoomExtendedCheckRoundTransaction(
  roomCode: string,
): Promise<ExtendedCheckState | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyAdvanceExtendedCheckRoundInRoomDoc(doc, Date.now());
    if (!res.ok || !res.firestoreFields) return null;
    tx.update(ref, stripUndefined(res.firestoreFields));
    return res.extendedCheck;
  });
}

export async function closeRoomExtendedCheckTransaction(
  roomCode: string,
  forcedStatus?: 'succeeded' | 'failed',
): Promise<ExtendedCheckState | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyCloseExtendedCheckInRoomDoc(doc, forcedStatus, Date.now());
    if (!res.ok || !res.firestoreFields) return null;
    tx.update(ref, stripUndefined(res.firestoreFields));
    return res.extendedCheck;
  });
}

export async function clearRoomExtendedCheckTransaction(
  roomCode: string,
): Promise<void> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    tx.update(
      ref,
      stripUndefined({
        extendedCheck: null,
        updatedAt: Date.now(),
      }),
    );
  });
}

export async function runRoomManualNewDayTickTransaction(
  roomCode: string,
  payload: {
    targetPlayerIds: readonly string[];
    options: ManualNewDayOptions;
    speciesMap: Record<string, PokemonSpecies>;
    itemsMap?: Record<string, ItemData>;
    daycareIdsByPlayer?: Record<string, string[]>;
  },
  nextPatchId: string = generatePatchId(),
): Promise<ManualNewDayReport | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyManualNewDayTickInRoomDoc(doc, payload, nextPatchId, Date.now());
    tx.update(ref, stripUndefined(res.firestoreFields));
    return res.report;
  });
}

export async function applyRoomPokemonCenterHealTransaction(
  roomCode: string,
  targetPlayerIds: readonly string[],
  options: {
    speciesMap: Record<string, PokemonSpecies>;
    includePcBox?: boolean;
    rechargeKeyStone?: boolean;
  },
  nextPatchId: string = generatePatchId(),
): Promise<{ healedPlayerIds: string[]; totalHealedCount: number } | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyPokemonCenterHealInRoomDoc(
      doc,
      targetPlayerIds,
      options,
      nextPatchId,
      Date.now(),
    );
    tx.update(ref, stripUndefined(res.firestoreFields));
    return {
      healedPlayerIds: res.healedPlayerIds,
      totalHealedCount: res.totalHealedCount,
    };
  });
}

export async function addRoomEggTransaction(
  roomCode: string,
  targetPlayerId: string,
  input: { speciesId?: string; label: string; totalDays?: number; notes?: string },
  nextPatchId: string = generatePatchId(),
  actorRole: RoomRole = 'master',
): Promise<PokemonEgg | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyAddEggInRoomDoc(
      doc,
      targetPlayerId,
      input,
      nextPatchId,
      Date.now(),
      actorRole,
    );
    if (!res.ok || !res.firestoreFields || !res.egg) return null;
    tx.update(ref, stripUndefined(res.firestoreFields));
    return res.egg;
  });
}

export async function removeRoomEggTransaction(
  roomCode: string,
  targetPlayerId: string,
  eggId: string,
  nextPatchId: string = generatePatchId(),
): Promise<boolean> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyRemoveEggInRoomDoc(doc, targetPlayerId, eggId, nextPatchId, Date.now());
    if (!res.ok || !res.firestoreFields) return false;
    tx.update(ref, stripUndefined(res.firestoreFields));
    return true;
  });
}

export async function adjustRoomEggDaysTransaction(
  roomCode: string,
  targetPlayerId: string,
  eggId: string,
  delta: number,
  nextPatchId: string = generatePatchId(),
  actorRole: RoomRole = 'master',
): Promise<{ ok: boolean; egg?: PokemonEgg; reason?: string }> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return { ok: false, reason: 'Stanza non trovata.' };
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyAdjustEggDaysInRoomDoc(
      doc,
      targetPlayerId,
      eggId,
      delta,
      nextPatchId,
      Date.now(),
      actorRole,
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, reason: res.reason };
    }
    tx.update(ref, stripUndefined(res.firestoreFields));
    return { ok: true, egg: res.egg };
  });
}

export async function hatchRoomEggTransaction(
  roomCode: string,
  targetPlayerId: string,
  eggId: string,
  species: PokemonSpecies,
  movesMap?: Record<string, MoveData>,
  nextPatchId: string = generatePatchId(),
  actorRole: RoomRole = 'master',
): Promise<{
  ok: boolean;
  reason?: string;
  destination?: CaughtPokemonDestination;
  hatchedPokemon?: PokemonInstance;
}> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return { ok: false, reason: 'Stanza non trovata.' };
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyHatchEggInRoomDoc(
      doc,
      targetPlayerId,
      eggId,
      species,
      movesMap,
      nextPatchId,
      Date.now(),
      actorRole,
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, reason: res.reason };
    }
    tx.update(ref, stripUndefined(res.firestoreFields));
    return {
      ok: true,
      destination: res.destination,
      hatchedPokemon: res.hatchedPokemon,
    };
  });
}

export async function saveRoomCampaignJournalTransaction(
  roomCode: string,
  journal: CampaignJournalState,
): Promise<CampaignJournalState | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyCampaignJournalInRoomDoc(doc, journal, Date.now());
    tx.update(ref, stripUndefined(res.firestoreFields));
    return res.campaignJournal;
  });
}

export async function mutateRoomMapStateTransaction(
  roomCode: string,
  mutator: (prev: RoomMapState, doc: RoomDocument) => RoomMapState,
): Promise<RoomMapState | null> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return null;
    const rawData = snap.data() as RoomDocument;
    const rawMapState =
      rawData && typeof rawData === 'object' ? rawData.mapState : undefined;
    const rawHasActiveTurnTokenId =
      !!rawMapState &&
      typeof rawMapState === 'object' &&
      !Array.isArray(rawMapState) &&
      Object.prototype.hasOwnProperty.call(rawMapState, 'activeTurnTokenId') &&
      rawMapState.activeTurnTokenId !== undefined;
    const doc = normalizeRoomDocument(rawData);
    const now = Date.now();
    const prev = doc.mapState
      ? normalizeRoomMapState(doc.mapState)
      : createDefaultRoomMapState(now);
    const normalizedNext = normalizeRoomMapState({
      ...mutator(prev, doc),
      updatedAt: now,
    });
    let next: RoomMapState = normalizedNext;
    if (
      rawMapState !== undefined &&
      !rawHasActiveTurnTokenId &&
      normalizedNext.activeTurnTokenId == null &&
      'activeTurnTokenId' in normalizedNext
    ) {
      next = { ...normalizedNext };
      delete next.activeTurnTokenId;
    }
    const projectedDoc: RoomDocument = {
      ...doc,
      mapState: next,
      updatedAt: now,
    };
    assertRoomDocumentWithinLimit(projectedDoc);
    tx.update(
      ref,
      stripUndefined({
        mapState: next,
        updatedAt: now,
      }),
    );
    return next;
  });
}

export async function setRoomActiveContestTransaction(
  roomCode: string,
  contest: ContestState | null,
): Promise<{ ok: boolean; activeContest: ContestState | null; errorIt?: string }> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, activeContest: null, errorIt: 'Stanza non trovata.' };
    }
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyContestStateInRoomDoc(doc, contest, Date.now());
    if (!res.ok || !res.firestoreFields) {
      return {
        ok: false,
        activeContest: doc.activeContest ?? null,
        errorIt: res.reason ?? 'Impossibile aggiornare lo stato della Gara.',
      };
    }
    tx.update(ref, stripUndefined(res.firestoreFields));
    return { ok: true, activeContest: res.activeContest };
  });
}

export async function rollRoomContestIntroTransaction(
  roomCode: string,
  participantId: string,
  options: { bonusDice?: number; advancePhaseWhenAllDone?: boolean } = {},
): Promise<{ ok: boolean; activeContest: ContestState | null; errorIt?: string }> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, activeContest: null, errorIt: 'Stanza non trovata.' };
    }
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyContestIntroInRoomDoc(doc, participantId, options, Date.now());
    if (!res.ok || !res.firestoreFields) {
      return {
        ok: false,
        activeContest: res.activeContest,
        errorIt: res.reason ?? 'Errore nel tiro di Introduzione.',
      };
    }
    tx.update(ref, stripUndefined(res.firestoreFields));
    return { ok: true, activeContest: res.activeContest };
  });
}

export async function rollRoomContestAppealTransaction(
  roomCode: string,
  input: ContestAppealInput,
): Promise<{ ok: boolean; activeContest: ContestState | null; errorIt?: string }> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, activeContest: null, errorIt: 'Stanza non trovata.' };
    }
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyContestAppealInRoomDoc(doc, input, Date.now());
    if (!res.ok || !res.firestoreFields) {
      return {
        ok: false,
        activeContest: res.activeContest,
        errorIt: res.reason ?? 'Errore durante l’esibizione.',
      };
    }
    tx.update(ref, stripUndefined(res.firestoreFields));
    return { ok: true, activeContest: res.activeContest };
  });
}

export async function awardRoomContestRibbonTransaction(
  roomCode: string,
  targetPlayerId?: string,
  nextPatchId: string = generatePatchId(),
): Promise<{ ok: boolean; ribbonName?: string; errorIt?: string }> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return { ok: false, errorIt: 'Stanza non trovata.' };
    const doc = normalizeRoomDocument(snap.data() as RoomDocument);
    const res = applyAwardContestRibbonInRoomDoc(doc, targetPlayerId, nextPatchId, Date.now());
    if (!res.ok || !res.firestoreFields) {
      return {
        ok: false,
        errorIt: res.reason ?? 'Impossibile consegnare il Fiocco al momento.',
      };
    }
    tx.update(ref, stripUndefined(res.firestoreFields));
    return { ok: true, ribbonName: res.ribbonName };
  });
}

export async function restoreRoomFromSnapshotTransaction(
  roomCode: string,
  snapshot: LiveRoomCampaignSnapshot,
): Promise<{ ok: boolean; playersRestoredCount: number; error?: string }> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, playersRestoredCount: 0, error: 'Stanza non trovata.' };
    }
    const current = normalizeRoomDocument(snap.data() as RoomDocument);
    const merged = mergeSnapshotIntoRoomDoc(current, snapshot, Date.now());
    assertRoomDocumentWithinLimit(merged);
    tx.set(ref, stripUndefined(merged));
    return {
      ok: true,
      playersRestoredCount: Object.keys(merged.players).length,
    };
  });
}

// ---------------------------------------------------------------------------
// Blocco 3.1-A: Transazioni Master (Regalo Pokémon & Modifica Giocatori)
// ---------------------------------------------------------------------------

export async function giftRoomPokemonToPlayerTransaction(
  roomCode: string,
  targetPlayerId: string,
  pokemon: PokemonInstance,
  options?: { sourceLabel?: string; giftedByLabel?: string },
): Promise<{
  ok: boolean;
  destination?: GiftPokemonDestination;
  reason?: string;
}> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, reason: 'Stanza non trovata.' };
    }
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const now = Date.now();
    const res = applyGiftPokemonInRoomDoc(
      roomDoc,
      targetPlayerId,
      pokemon,
      options,
      generatePatchId(),
      now,
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, reason: res.reason };
    }
    tx.update(
      ref,
      stripUndefined({
        ...res.firestoreFields,
        updatedAt: now,
      }),
    );
    return { ok: true, destination: res.destination };
  });
}

export async function masterUpdateRoomPlayerPokemonTransaction(
  roomCode: string,
  targetPlayerId: string,
  pokemonId: string,
  patch: MasterPlayerPokemonPatch,
  location: MasterPlayerPokemonLocation,
): Promise<{
  ok: boolean;
  updatedPokemon?: PokemonInstance;
  reason?: string;
}> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, reason: 'Stanza non trovata.' };
    }
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const now = Date.now();
    const res = applyMasterUpdatePlayerPokemonInRoomDoc(
      roomDoc,
      targetPlayerId,
      pokemonId,
      patch,
      location,
      generatePatchId(),
      now,
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, reason: res.reason };
    }
    tx.update(
      ref,
      stripUndefined({
        ...res.firestoreFields,
        updatedAt: now,
      }),
    );
    return { ok: true, updatedPokemon: res.updatedPokemon };
  });
}

export async function masterMoveRoomPlayerPokemonTransaction(
  roomCode: string,
  targetPlayerId: string,
  pokemonId: string,
  direction: 'to_pc' | 'to_team',
  options?: MasterMovePlayerPokemonOptions,
): Promise<{
  ok: boolean;
  reason?: string;
}> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, reason: 'Stanza non trovata.' };
    }
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const now = Date.now();
    const res = applyMasterMovePlayerPokemonInRoomDoc(
      roomDoc,
      targetPlayerId,
      pokemonId,
      direction,
      generatePatchId(),
      now,
      options,
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, reason: res.reason };
    }
    tx.update(
      ref,
      stripUndefined({
        ...res.firestoreFields,
        updatedAt: now,
      }),
    );
    return { ok: true };
  });
}

export async function releaseRoomPlayerSeatTransaction(
  roomCode: string,
  targetPlayerId: string,
): Promise<{
  ok: boolean;
  reason?: string;
}> {
  const authUid = normalizeAuthUid(
    getCurrentAuthUid() ?? (await ensureFirebaseAuth()),
  );
  if (!authUid) {
    return { ok: false, reason: ANONYMOUS_AUTH_UNAVAILABLE_ERROR };
  }

  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, reason: 'Stanza non trovata.' };
    }
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const expectedMasterUid = getExpectedMasterAuthUid(roomDoc);
    if (expectedMasterUid && expectedMasterUid !== authUid) {
      return {
        ok: false,
        reason: 'Azione consentita solo al Master della stanza.',
      };
    }

    const target = roomDoc.players?.[targetPlayerId];
    if (!target) {
      return { ok: false, reason: 'Giocatore non trovato nella stanza.' };
    }
    if (isMasterParticipant(roomDoc, target)) {
      return { ok: false, reason: 'Non puoi liberare il posto del Master.' };
    }

    const now = Date.now();
    const patchId = generatePatchId();
    tx.update(ref, {
      [`players.${targetPlayerId}.authUid`]: null,
      [`players.${targetPlayerId}.updatedAt`]: now,
      [`players.${targetPlayerId}.lastPatchId`]: patchId,
      updatedAt: now,
    });
    return { ok: true };
  });
}

export async function masterUpdateRoomPlayerTrainerTransaction(
  roomCode: string,
  targetPlayerId: string,
  trainerPatch: MasterPlayerTrainerPatch,
): Promise<{
  ok: boolean;
  reason?: string;
}> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) {
      return { ok: false, reason: 'Stanza non trovata.' };
    }
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const now = Date.now();
    const res = applyMasterUpdatePlayerTrainerInRoomDoc(
      roomDoc,
      targetPlayerId,
      trainerPatch,
      generatePatchId(),
      now,
    );
    if (!res.ok || !res.firestoreFields) {
      return { ok: false, reason: res.reason };
    }
    const projectedDoc: RoomDocument = {
      ...roomDoc,
      players: {
        ...roomDoc.players,
        ...(res.updatedEntry ? { [targetPlayerId]: res.updatedEntry } : {}),
      },
      ...(res.logEntry
        ? {
            arena: {
              ...roomDoc.arena,
              combatLog: [res.logEntry, ...roomDoc.arena.combatLog].slice(0, 60),
            },
          }
        : {}),
      updatedAt: now,
    };
    const projectedBytes = estimateSerializedDocumentBytes(
      stripUndefined(projectedDoc),
    );
    if (projectedBytes > MAX_ROOM_DOCUMENT_BYTES) {
      return {
        ok: false,
        reason: formatRoomDocumentLimitError(projectedBytes),
      };
    }
    tx.update(
      ref,
      stripUndefined({
        ...res.firestoreFields,
        updatedAt: now,
      }),
    );
    return { ok: true };
  });
}

export async function swapRoomCombatantsTransaction(
  roomCode: string,
): Promise<void> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const arena = roomDoc.arena;
    const bf = arena.battlefield;
    const nextBf: BattlefieldState | undefined = bf
      ? {
          ...bf,
          attackerScreens: [...(bf.defenderScreens ?? [])],
          defenderScreens: [...(bf.attackerScreens ?? [])],
          attackerHazards: [...(bf.defenderHazards ?? [])],
          defenderHazards: [...(bf.attackerHazards ?? [])],
          attackerTransform: bf.defenderTransform,
          defenderTransform: bf.attackerTransform,
          attackerMustRecharge: Boolean(bf.defenderMustRecharge),
          defenderMustRecharge: Boolean(bf.attackerMustRecharge),
          attackerTailwindRounds: bf.defenderTailwindRounds ?? 0,
          defenderTailwindRounds: bf.attackerTailwindRounds ?? 0,
          attackerCover: bf.defenderCover ?? 'none',
          defenderCover: bf.attackerCover ?? 'none',
          attackerChargingMoveId: bf.defenderChargingMoveId ?? null,
          defenderChargingMoveId: bf.attackerChargingMoveId ?? null,
        }
      : undefined;
    tx.update(
      ref,
      stripUndefined({
        'arena.attackerId': arena.defenderId,
        'arena.defenderId': arena.attackerId,
        'arena.attackerModifiers': arena.defenderModifiers ?? {},
        'arena.defenderModifiers': arena.attackerModifiers ?? {},
        'arena.attackerModifierChannels': arena.defenderModifierChannels ?? {},
        'arena.defenderModifierChannels': arena.attackerModifierChannels ?? {},
        'arena.attackerActionNumber': arena.defenderActionNumber ?? 1,
        'arena.defenderActionNumber': arena.attackerActionNumber ?? 1,
        ...(nextBf ? { 'arena.battlefield': nextBf } : {}),
        'liveBattle.selectedMoveId': '',
        'liveBattle.accuracyResult': null,
        'liveBattle.reactionResult': null,
        'liveBattle.damageResult': null,
        'liveBattle.damageApplied': false,
        'liveBattle.effectsApplied': false,
        'liveBattle.hitResolved': false,
        'liveBattle.captureResult': null,
        updatedAt: Date.now(),
      }),
    );
  });
}

export async function advanceRoomRoundTransaction(
  roomCode: string,
): Promise<void> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const nextRound = (roomDoc.arena.round ?? 1) + 1;
    const normalizedTracker = normalizeTurnTracker(
      roomDoc.arena.turnTracker,
      nextRound,
    );
    const nextTracker: TurnTrackerState = {
      ...normalizedTracker,
      round: nextRound,
    };
    tx.update(
      ref,
      stripUndefined({
        'arena.round': nextRound,
        'arena.attackerActionNumber': 1,
        'arena.defenderActionNumber': 1,
        'arena.turnTracker': nextTracker,
        updatedAt: Date.now(),
      }),
    );
  });
}

export async function setRoomSceneClockTransaction(
  roomCode: string,
  patch: Partial<SceneClock>,
): Promise<boolean> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const cur = normalizeSceneClock(roomDoc.sceneClock);
    const nextClock = normalizeSceneClock({ ...cur, ...patch });
    tx.update(
      ref,
      stripUndefined({
        sceneClock: nextClock,
        updatedAt: Date.now(),
      }),
    );
    return true;
  });
}

export async function updateRoomBattlefieldTransaction(
  roomCode: string,
  patch: Partial<BattlefieldState>,
): Promise<void> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const prev: BattlefieldState = normalizeBattlefieldState(
      roomDoc.arena.battlefield,
    ) ?? {
      terrain: 'none',
      attackerHazards: [],
      defenderHazards: [],
      attackerScreens: [],
      defenderScreens: [],
    };
    const nextBattlefield =
      normalizeBattlefieldState({ ...prev, ...patch }) ?? {
        ...prev,
        ...patch,
      };
    tx.update(
      ref,
      stripUndefined({
        'arena.battlefield': nextBattlefield,
        updatedAt: Date.now(),
      }),
    );
  });
}

export async function saveRoomNpcTrainerTransaction(
  roomCode: string,
  npc: NpcTrainer,
): Promise<boolean> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const prev = normalizeNpcRoster(roomDoc.npcRoster);
    const exists = prev.some((n) => n.id === npc.id);
    const next = exists
      ? prev.map((n) => (n.id === npc.id ? npc : n))
      : [npc, ...prev];
    const now = Date.now();
    const projectedDoc: RoomDocument = {
      ...roomDoc,
      npcRoster: next,
      updatedAt: now,
    };
    assertRoomDocumentWithinLimit(projectedDoc);
    tx.update(
      ref,
      stripUndefined({
        npcRoster: next,
        updatedAt: now,
      }),
    );
    return true;
  });
}

export async function removeRoomNpcTrainerTransaction(
  roomCode: string,
  npcId: string,
): Promise<boolean> {
  const ref = getRoomDocRef(normalizeRoomCode(roomCode));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const roomDoc = normalizeRoomDocument(snap.data() as RoomDocument);
    const prev = normalizeNpcRoster(roomDoc.npcRoster);
    const next = prev.filter((n) => n.id !== npcId);
    tx.update(
      ref,
      stripUndefined({
        npcRoster: next,
        ...(roomDoc.arena.activeNpcTrainerId === npcId
          ? { 'arena.activeNpcTrainerId': null }
          : {}),
        updatedAt: Date.now(),
      }),
    );
    return true;
  });
}


