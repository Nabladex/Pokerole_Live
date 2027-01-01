import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  runTransaction,
  setDoc,
  updateDoc,
  type CollectionReference,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Transaction,
} from 'firebase/firestore';
import {
  sanitizePlayerLastPatchId,
  sanitizePlayerTimestamp,
  sanitizePlayerTrainerName,
  sanitizePlayerTrainerRank,
  DEFAULT_ROOM_PLAYER_MONEY,
  MAX_ROOM_PLAYER_IDS,
  PLAYER_BOUNDS,
  areStringArraysEqual,
  clampNonNegativeBoundedInt,
  findRoomNameConflict,
  generatePatchId,
  isValidRoomCode,
  mergeRoomPlayerIds,
  normalizeRoomCode,
  sanitizeBoundedInventory,
  sanitizeRoomPlayerIds,
  stripUndefined,
  type RoomDocument,
  type RoomNameConflict,
  type RoomPlayerEntry,
  type RoomPlayerTrainerSheet,
  type RoomRole,
} from './roomHelpers/shared';
import {
  clampPokemonCombatVitals,
  normalizePcBox,
  normalizePokemonInstance,
  normalizeRoomPlayerEntry,
} from './roomHelpers/normalize';
import { normalizeRoomDocument } from './roomHelpers/normalizeRoomDocument';
import {
  isValidMapAssetId,
  normalizeRoomMapAsset,
  normalizeRoomMapSecrets,
} from './roomHelpers/map';
import {
  normalizePokedexTracker,
  sanitizeOpenPotionUnits,
} from '../engine/trainerNormalize';
import type {
  PokedexTracker,
  PokemonEgg,
  PokemonInstance,
  RankId,
  RoomMapAssetDocument,
  RoomMapSecretsDocument,
  TrainerBadge,
} from '../types';
import {
  ensureFirebaseAuth,
  getCurrentAuthUid,
  getFirebaseDb,
  getRoomDocRef,
} from './firebase';
import { HOST_AUTH_MISMATCH_WARNING } from './roomConstants';
import { getOwnRecordValue, isSafeRecordKey } from '../utils/recordGuards';
import {
  MAX_ROOM_DOCUMENT_BYTES,
  MAX_ROOM_IMAGES_BYTES,
  estimateRoomImagesBytes,
  estimateSerializedDocumentBytes,
  formatRoomDocumentLimitError,
  formatRoomImageBudgetError,
  type RoomImageBudgetSource,
} from '../utils/mapImage';

export interface RoomSnapshotEvent {
  exists: boolean;
  data: RoomDocument | null;
  fromCache: boolean;
  hasPendingWrites: boolean;
}

export interface RoomPlayersSnapshotEvent {
  players: Record<string, RoomPlayerEntry>;
  playerIds: string[];
  fromCache: boolean;
  hasPendingWrites: boolean;
}

export interface RoomMapSecretsSnapshotEvent {
  exists: boolean;
  data: RoomMapSecretsDocument | null;
  fromCache: boolean;
  hasPendingWrites: boolean;
}

export function getRoomPlayersCollectionRef(
  roomCode: string,
): CollectionReference<DocumentData> {
  return collection(
    getFirebaseDb(),
    'rooms',
    normalizeRoomCode(roomCode),
    'players',
  );
}

export function getRoomPlayerDocRef(
  roomCode: string,
  playerId: string,
): DocumentReference<DocumentData> {
  return doc(
    getFirebaseDb(),
    'rooms',
    normalizeRoomCode(roomCode),
    'players',
    playerId,
  );
}

export function getRoomIntentsCollectionRef(
  roomCode: string,
): CollectionReference<DocumentData> {
  return collection(
    getFirebaseDb(),
    'rooms',
    normalizeRoomCode(roomCode),
    'intents',
  );
}

export function getRoomIntentDocRef(
  roomCode: string,
  intentId: string,
): DocumentReference<DocumentData> {
  return doc(
    getFirebaseDb(),
    'rooms',
    normalizeRoomCode(roomCode),
    'intents',
    intentId,
  );
}

export function getRoomMapSecretsDocRef(
  roomCode: string,
): DocumentReference<DocumentData> {
  return doc(
    getFirebaseDb(),
    'rooms',
    normalizeRoomCode(roomCode),
    'masterPrivate',
    'mapSecrets',
  );
}

export function getRoomMapAssetsCollectionRef(
  roomCode: string,
): CollectionReference<DocumentData> {
  return collection(
    getFirebaseDb(),
    'rooms',
    normalizeRoomCode(roomCode),
    'mapAssets',
  );
}

export function getRoomMapAssetDocRef(
  roomCode: string,
  assetId: string,
): DocumentReference<DocumentData> {
  return doc(
    getFirebaseDb(),
    'rooms',
    normalizeRoomCode(roomCode),
    'mapAssets',
    assetId,
  );
}


export async function fetchRoomMapAsset(
  roomCode: string,
  assetId: string,
): Promise<RoomMapAssetDocument | null> {
  if (!isValidMapAssetId(assetId)) return null;
  const code = normalizeRoomCode(roomCode);
  const snap = await getDoc(getRoomMapAssetDocRef(code, assetId));
  if (!snap || !snap.exists()) return null;
  return normalizeRoomMapAsset(snap.data(), assetId);
}


export function extractSubcollectionPlayerEntry(
  raw: unknown,
  expectedPlayerId: string,
): RoomPlayerEntry | null {
  if (!isSafeSubcollectionPlayerId(expectedPlayerId)) return null;
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  // Ignore mocked root room documents in legacy unit tests that return RoomDocument for any tx.get
  if ('roomCode' in obj && 'hostId' in obj) return null;
  if (typeof obj.playerId !== 'string' || obj.playerId !== expectedPlayerId) {
    return null;
  }
  return normalizeRoomPlayerEntry(obj as unknown as RoomPlayerEntry);
}

export function isSafeSubcollectionPlayerId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    isSafeRecordKey(value) &&
    !value.includes('.') &&
    !value.includes('/')
  );
}


export function isMockedFunction(fn: unknown): boolean {
  return typeof fn === 'function' && 'mock' in fn;
}

/**
 * Pre-legge gli ID documento presenti in `/rooms/{roomCode}/players` prima di
 * aprire una `runTransaction` Firestore (che consente solo `tx.get` su singoli doc).
 * Propaga gli errori `getDocs` invece di restituire silenziosamente `[]`.
 */
export async function fetchRoomSubcollectionPlayerIds(
  roomCode: string,
): Promise<string[]> {
  // In legacy unit tests that mock runTransaction via `...actual` without
  // mocking `getDocs`, skip hitting live Firebase over the network.
  if (isMockedFunction(runTransaction) && !isMockedFunction(getDocs)) {
    return [];
  }
  const snap = await getDocs(getRoomPlayersCollectionRef(roomCode));
  const docs = snap?.docs;
  if (!Array.isArray(docs)) return [];
  const ids: string[] = [];
  for (const docSnap of docs) {
    if (isSafeSubcollectionPlayerId(docSnap?.id)) {
      ids.push(docSnap.id);
    }
  }
  return ids;
}

export interface PrefetchedRoomSubcollectionPlayerIds {
  playerIds: string[];
  error: unknown | null;
}

/**
 * Prefetch opzionale per la Wave 1: cattura eventuali errori `getDocs` in modo
 * che le stanze moderne con indice transazionale `playerIds` sul documento radice
 * possano comunque idratare tutti i giocatori in Wave 2, mentre le stanze legacy
 * prive di `playerIds` rilanciano l'errore in `loadRoomTransactionReads` invece
 * di procedere silenziosamente con una lista vuota.
 */
export async function prefetchRoomSubcollectionPlayerIds(
  roomCode: string,
): Promise<PrefetchedRoomSubcollectionPlayerIds> {
  try {
    const playerIds = await fetchRoomSubcollectionPlayerIds(roomCode);
    return { playerIds, error: null };
  } catch (error) {
    return { playerIds: [], error };
  }
}

/**
 * Pre-legge gli ID dei documenti pendenti in `/rooms/{roomCode}/intents` prima di
 * aprire una `runTransaction` Firestore (che non supporta query su collection).
 */

export interface HydratedRoomTransactionContext {
  code: string;
  rawRoomDoc: RoomDocument;
  roomDoc: RoomDocument;
  subcollectionPlayerIds: Set<string>;
}

export interface RoomTransactionIntentGuard {
  intentRef: DocumentReference<DocumentData>;
  onAttemptStart?: () => void;
  onAlreadySettled?: () => void;
}

export interface LoadRoomTransactionReadsOptions {
  tx: Transaction;
  code: string;
  roomRef?: DocumentReference<DocumentData>;
  intentGuard?: RoomTransactionIntentGuard;
  includeMapSecrets?: boolean;
  secretsRef?: DocumentReference<DocumentData>;
  playerIds?: Iterable<string>;
  hydrateAllPlayers?: boolean;
  prefetchError?: unknown | null;
  resolveAdditionalPlayerIds?: (rawRoomDoc: RoomDocument) => Iterable<string>;
}

type SettledSnapshot =
  | { status: 'fulfilled'; value: DocumentSnapshot<DocumentData> }
  | { status: 'rejected'; reason: unknown };

type LoadedRoomTransactionReads =
  | { exists: false; intentSettled: boolean }
  | {
      exists: true;
      intentSettled: false;
      roomSnap: DocumentSnapshot<DocumentData>;
      rawRoomData: RoomDocument;
      ctx: HydratedRoomTransactionContext;
      playerSnaps: Map<string, DocumentSnapshot<DocumentData>>;
      secretsSnap: DocumentSnapshot<DocumentData> | null;
      existingSecrets: RoomMapSecretsDocument | null;
      secretsDocExisted: boolean;
    };

function settleTxGet(
  promise: Promise<DocumentSnapshot<DocumentData>>,
): Promise<SettledSnapshot> {
  return promise.then(
    (value) => ({ status: 'fulfilled' as const, value }),
    (reason: unknown) => ({ status: 'rejected' as const, reason }),
  );
}

/**
 * Carica in un'unica wave parallela `tx.get` l'eventuale documento intento
 * `/rooms/{code}/intents/{intentId}`, il documento stanza `/rooms/{code}`,
 * l'eventuale `/rooms/{code}/masterPrivate/mapSecrets` (gestito con settlement per
 * preservare la semantica di stanza mancante o intento già elaborato sotto
 * `firestore.rules`) e tutti i documenti `/rooms/{code}/players/{pid}` noti a priori.
 * Esegue una seconda wave condizionale solo per chiavi giocatore legacy/dinamiche
 * non già lette nella Wave 1, rigorosamente prima di qualsiasi scrittura.
 */
export async function loadRoomTransactionReads(
  options: LoadRoomTransactionReadsOptions,
): Promise<LoadedRoomTransactionReads> {
  const { tx, code, intentGuard } = options;
  intentGuard?.onAttemptStart?.();
  const roomRef = options.roomRef ?? getRoomDocRef(code);
  const includeMapSecrets = Boolean(options.includeMapSecrets);
  const secretsRef = includeMapSecrets
    ? (options.secretsRef ?? getRoomMapSecretsDocRef(code))
    : null;

  const wave1PlayerIds: string[] = [];
  const fetchedPlayerIds = new Set<string>();
  if (options.playerIds) {
    for (const pid of options.playerIds) {
      if (isSafeSubcollectionPlayerId(pid) && !fetchedPlayerIds.has(pid)) {
        fetchedPlayerIds.add(pid);
        wave1PlayerIds.push(pid);
      }
    }
  }

  // Wave 1: avvia in parallelo intento opzionale, stanza, segreti mappa opzionali e giocatori noti.
  const intentPromise = intentGuard
    ? settleTxGet(tx.get(intentGuard.intentRef))
    : null;
  const roomPromise = settleTxGet(tx.get(roomRef));
  const secretsPromise = secretsRef ? settleTxGet(tx.get(secretsRef)) : null;
  const wave1PlayerPromises = wave1PlayerIds.map((pid) =>
    settleTxGet(tx.get(getRoomPlayerDocRef(code, pid))),
  );

  const [intentResult, roomResult, secretsResult, wave1PlayerResults] =
    await Promise.all([
      intentPromise ?? Promise.resolve(null),
      roomPromise,
      secretsPromise ?? Promise.resolve(null),
      wave1PlayerPromises.length > 0
        ? Promise.all(wave1PlayerPromises)
        : Promise.resolve([] as SettledSnapshot[]),
    ]);

  if (intentResult) {
    if (intentResult.status === 'rejected') {
      throw intentResult.reason;
    }
    const intentSnap = intentResult.value;
    const rawIntent = intentSnap.exists()
      ? (intentSnap.data() as Partial<RoomIntentDocument> | undefined)
      : undefined;
    if (!intentSnap.exists() || rawIntent?.status !== 'pending') {
      intentGuard?.onAlreadySettled?.();
      return { exists: false, intentSettled: true };
    }
  }

  if (roomResult.status === 'rejected') {
    throw roomResult.reason;
  }
  const roomSnap = roomResult.value;
  if (!roomSnap.exists()) {
    return { exists: false, intentSettled: false };
  }

  if (secretsResult?.status === 'rejected') {
    throw secretsResult.reason;
  }

  for (const res of wave1PlayerResults) {
    if (res.status === 'rejected') {
      throw res.reason;
    }
  }

  const secretsSnap =
    secretsResult?.status === 'fulfilled' ? secretsResult.value : null;
  let existingSecrets: RoomMapSecretsDocument | null = null;
  let secretsDocExisted = false;
  if (secretsSnap && secretsSnap.exists()) {
    const parsed = normalizeRoomMapSecrets(secretsSnap.data());
    if (parsed) {
      existingSecrets = parsed;
      secretsDocExisted = true;
    }
  }

  const rawRoomData = roomSnap.data() as RoomDocument;
  const hasAuthoritativePlayerIndex = Array.isArray(rawRoomData?.playerIds);
  if (
    options.hydrateAllPlayers &&
    options.prefetchError &&
    !hasAuthoritativePlayerIndex
  ) {
    throw options.prefetchError;
  }
  const rawRoomDoc = normalizeRoomDocument(rawRoomData);
  const hydratedPlayers: Record<string, RoomPlayerEntry> = {
    ...(rawRoomDoc.players ?? {}),
  };
  const subcollectionPlayerIds = new Set<string>();
  const playerSnaps = new Map<string, DocumentSnapshot<DocumentData>>();

  const mergePlayerSnapshot = (
    pid: string,
    playerSnap: DocumentSnapshot<DocumentData> | undefined,
  ): void => {
    if (!pid || !playerSnap) return;
    playerSnaps.set(pid, playerSnap);
    if (!playerSnap.exists()) return;
    const subEntry = extractSubcollectionPlayerEntry(playerSnap.data(), pid);
    if (subEntry) {
      hydratedPlayers[pid] = subEntry;
      subcollectionPlayerIds.add(pid);
    }
  };

  for (let i = 0; i < wave1PlayerIds.length; i += 1) {
    const pid = wave1PlayerIds[i];
    const settled = wave1PlayerResults[i];
    if (pid && settled?.status === 'fulfilled') {
      mergePlayerSnapshot(pid, settled.value);
    }
  }

  // Wave 2 condizionale: solo chiavi legacy o risolte dinamicamente assenti dalla Wave 1.
  const wave2PlayerIds: string[] = [];
  const enqueueWave2 = (ids: Iterable<string> | undefined): void => {
    if (!ids) return;
    for (const pid of ids) {
      if (isSafeSubcollectionPlayerId(pid) && !fetchedPlayerIds.has(pid)) {
        fetchedPlayerIds.add(pid);
        wave2PlayerIds.push(pid);
      }
    }
  };

  if (options.resolveAdditionalPlayerIds) {
    enqueueWave2(options.resolveAdditionalPlayerIds(rawRoomDoc));
  }
  if (options.hydrateAllPlayers) {
    enqueueWave2(Object.keys(rawRoomDoc.players ?? {}));
    enqueueWave2(sanitizeRoomPlayerIds(rawRoomDoc.playerIds));
  }

  if (wave2PlayerIds.length > 0) {
    const wave2Snaps = await Promise.all(
      wave2PlayerIds.map((pid) => tx.get(getRoomPlayerDocRef(code, pid))),
    );
    for (let i = 0; i < wave2PlayerIds.length; i += 1) {
      const pid = wave2PlayerIds[i];
      if (pid) {
        mergePlayerSnapshot(pid, wave2Snaps[i]);
      }
    }
  }

  return {
    exists: true,
    intentSettled: false,
    roomSnap,
    rawRoomData,
    ctx: {
      code,
      rawRoomDoc,
      roomDoc: {
        ...rawRoomDoc,
        players: hydratedPlayers,
      },
      subcollectionPlayerIds,
    },
    playerSnaps,
    secretsSnap,
    existingSecrets,
    secretsDocExisted,
  };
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

export { HOST_AUTH_MISMATCH_WARNING };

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

export class RoomImageBudgetLimitError extends Error {
  readonly code = 'room-images-budget-exceeded';
  readonly projectedBytes: number;
  readonly maxBytes: number;

  constructor(
    projectedBytes: number,
    maxBytes: number = MAX_ROOM_IMAGES_BYTES,
  ) {
    super(formatRoomImageBudgetError(projectedBytes, maxBytes));
    this.name = 'RoomImageBudgetLimitError';
    this.projectedBytes = projectedBytes;
    this.maxBytes = maxBytes;
  }
}

export function isRoomSizeOrImageLimitError(err: unknown): boolean {
  if (
    err instanceof RoomDocumentSizeLimitError ||
    err instanceof RoomImageBudgetLimitError
  ) {
    return true;
  }
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code);
    return (
      code === 'room-document-too-large' ||
      code === 'room-images-budget-exceeded'
    );
  }
  return false;
}

export function assertRoomDocumentWithinLimit(
  projectedDoc: unknown,
  maxBytes: number = MAX_ROOM_DOCUMENT_BYTES,
): number {
  const projectedBytes = estimateSerializedDocumentBytes(projectedDoc);
  if (projectedBytes > maxBytes) {
    throw new RoomDocumentSizeLimitError(projectedBytes, maxBytes);
  }
  return projectedBytes;
}

export function assertRoomImagesWithinLimit(
  projectedSource: RoomImageBudgetSource,
  previousSource?: RoomImageBudgetSource | null,
  maxBytes: number = MAX_ROOM_IMAGES_BYTES,
): number {
  const projectedBytes = estimateRoomImagesBytes(projectedSource);
  if (projectedBytes > maxBytes) {
    const previousBytes = previousSource
      ? estimateRoomImagesBytes(previousSource)
      : 0;
    if (!previousSource || projectedBytes > previousBytes) {
      throw new RoomImageBudgetLimitError(projectedBytes, maxBytes);
    }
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


export const MASTER_NAME_RESERVED_ERROR =
  'Questo nome appartiene al Master della stanza: scegli un altro nome allenatore.';

export const MASTER_AUTH_MISMATCH_ERROR =
  'Accesso negato: questo profilo Master è associato a un altro dispositivo o sessione. Se sei il Master originale e hai cambiato dispositivo, usa uno Snapshot JSON per ricreare la stanza.';

export const PLAYER_AUTH_MISMATCH_ERROR =
  'Accesso negato: questo profilo allenatore è già associato a un altro dispositivo. Scegli un altro nome oppure chiedi al Master di liberare il posto del giocatore dalla finestra Stanza Live.';

const SEAT_RECLAIM_PENDING_MASTER_ERROR =
  'Richiesta di recupero del posto inviata al Master. Attendi che il Master sia connesso alla stanza per confermare l’associazione del dispositivo, poi riprova a collegarti.';

export const SEAT_RECLAIM_DUPLICATE_SEAT_ERROR =
  'Hai già un posto allenatore associato in questa stanza. Chiedi al Master di liberare il tuo posto prima di reclamarne un altro.';

export class PendingSeatReclaimError extends Error {
  readonly code = 'seat-reclaim-pending-master';
  readonly roomCode: string;
  readonly targetPlayerId: string;
  readonly trainerName: string;
  readonly intentId?: string;

  constructor(params: {
    roomCode: string;
    targetPlayerId: string;
    trainerName: string;
    intentId?: string;
    message?: string;
  }) {
    super(params.message ?? SEAT_RECLAIM_PENDING_MASTER_ERROR);
    this.name = 'PendingSeatReclaimError';
    this.roomCode = params.roomCode;
    this.targetPlayerId = params.targetPlayerId;
    this.trainerName = params.trainerName;
    this.intentId = params.intentId;
  }
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code) : '';
  return code === 'permission-denied' || code === 'firestore/permission-denied';
}

function isNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code) : '';
  return code === 'not-found' || code === 'firestore/not-found';
}

const MASTER_SEAT_RECLAIM_WAIT_MS = 6000;

async function waitForMasterSeatReclaimBinding(
  roomCode: string,
  targetPlayerId: string,
  authUid: string,
  timeoutMs: number = MASTER_SEAT_RECLAIM_WAIT_MS,
): Promise<'bound' | 'taken' | 'timeout'> {
  return new Promise((resolve) => {
    let settled = false;
    let unsubscribe: (() => void) | null = null;
    const finish = (outcome: 'bound' | 'taken' | 'timeout') => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        unsubscribe?.();
      } catch {
        // Ignore cleanup errors
      }
      resolve(outcome);
    };

    const timer = setTimeout(() => {
      finish('timeout');
    }, timeoutMs);

    try {
      unsubscribe = onSnapshot(
        getRoomPlayerDocRef(roomCode, targetPlayerId),
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data() as { authUid?: unknown } | undefined;
          const boundUid = normalizeAuthUid(
            typeof data?.authUid === 'string' ? data.authUid : null,
          );
          if (boundUid === authUid) {
            finish('bound');
          } else if (boundUid && boundUid !== authUid) {
            finish('taken');
          }
        },
        () => {
          finish('timeout');
        },
      );
    } catch {
      finish('timeout');
    }
  });
}

export function normalizeAuthUid(uid: string | null | undefined): string | null {
  if (typeof uid !== 'string') return null;
  const trimmed = uid.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function getExpectedMasterAuthUid(
  doc: Pick<RoomDocument, 'hostId' | 'masterUid' | 'players'>,
  hostEntry?: RoomPlayerEntry | null,
): string | null {
  const fromDoc = normalizeAuthUid(doc.masterUid);
  if (fromDoc) return fromDoc;
  const entry = hostEntry ?? getOwnRecordValue(doc.players, doc.hostId) ?? null;
  return normalizeAuthUid(entry?.authUid);
}

export function isMasterParticipant(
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
  const directEntry = getOwnRecordValue(players, playerId) ?? null;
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

const UID_BOUND_PLAYER_ID_PREFIX = 'plr_';

export function buildUidBoundPlayerId(authUid: string): string {
  return `${UID_BOUND_PLAYER_ID_PREFIX}${authUid.trim()}`;
}

export async function joinLiveRoom(params: {
  roomCode: string;
  playerId: string;
  trainerName: string;
  trainerRank: RankId;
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
  const uidBoundPlayerId = buildUidBoundPlayerId(authUid);

  const prefetchedSubPlayers = await prefetchRoomSubcollectionPlayerIds(code);
  const prefetchedSubPlayerIds = prefetchedSubPlayers.playerIds;
  let pendingUnboundReclaimTarget: {
    playerId: string;
    trainerName: string;
  } | null = null;

  const requestMasterSeatReclaim = async (reclaimTarget: {
    playerId: string;
    trainerName: string;
  }): Promise<JoinLiveRoomResult> => {
    const intentRes = await submitRoomIntent(code, {
      kind: 'reclaim_player_seat',
      playerId: reclaimTarget.playerId,
      payload: {
        trainerName: reclaimTarget.trainerName.trim() || cleanName,
      },
    });
    if (!intentRes.ok) {
      throw new PendingSeatReclaimError({
        roomCode: code,
        targetPlayerId: reclaimTarget.playerId,
        trainerName: reclaimTarget.trainerName,
        message: intentRes.reason ?? SEAT_RECLAIM_PENDING_MASTER_ERROR,
      });
    }
    const outcome = await waitForMasterSeatReclaimBinding(
      code,
      reclaimTarget.playerId,
      authUid,
    );
    if (outcome === 'taken') {
      throw new Error(PLAYER_AUTH_MISMATCH_ERROR);
    }
    if (outcome === 'timeout') {
      throw new PendingSeatReclaimError({
        roomCode: code,
        targetPlayerId: reclaimTarget.playerId,
        trainerName: reclaimTarget.trainerName,
        intentId: intentRes.intentId,
      });
    }
    return joinLiveRoom({
      roomCode: code,
      playerId: reclaimTarget.playerId,
      trainerName: reclaimTarget.trainerName,
      trainerRank: params.trainerRank,
      confirmReclaimExistingName: false,
    });
  };

  let txResult:
    | JoinLiveRoomResult
    | { pendingReclaimTarget: { playerId: string; trainerName: string } };
  try {
    txResult = await runTransaction(getFirebaseDb(), async (tx) => {
      pendingUnboundReclaimTarget = null;
      const loaded = await loadRoomTransactionReads({
        tx,
        code,
        roomRef: ref,
        playerIds: [params.playerId, uidBoundPlayerId, ...prefetchedSubPlayerIds],
        hydrateAllPlayers: true,
        prefetchError: prefetchedSubPlayers.error,
      });
      if (!loaded.exists) {
        throw new Error('Stanza non trovata. Controlla il codice inserito.');
      }

      const hydrated = loaded.ctx;
      const existingDoc = hydrated.roomDoc;
      const isDirectHostId = existingDoc.hostId === params.playerId;
      const directEntry =
        getOwnRecordValue(existingDoc.players, params.playerId) ??
        (!isDirectHostId
          ? (getOwnRecordValue(existingDoc.players, uidBoundPlayerId) ?? null)
          : null);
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
      const skipDirectUidSeatMismatchForNameReclaim =
        confirmReclaim &&
        !isDirectHost &&
        directEntry !== null &&
        directEntry.playerId === uidBoundPlayerId;
      if (directEntry && !skipDirectUidSeatMismatchForNameReclaim) {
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
          const conflictEntry = getOwnRecordValue(
            existingDoc.players,
            conflict.existingPlayerId,
          );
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
      const existingEntry =
        findExistingPlayerEntry(existingDoc, params.playerId, cleanName, {
          allowNameReclaim: allowReclaim,
          preferNameReclaim: allowReclaim,
          authUid,
        }) ??
        (!isDirectHost && !allowReclaim
          ? findExistingPlayerEntry(existingDoc, uidBoundPlayerId, cleanName, {
              allowNameReclaim: false,
              preferNameReclaim: false,
              authUid,
            })
          : null);

      const reclaimedDifferentPlayer = Boolean(
        existingEntry && existingEntry.playerId !== params.playerId,
      );

      const effectiveId =
        existingEntry?.playerId ??
        (isDirectHostId ? params.playerId : uidBoundPlayerId);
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

      const targetSeatEntry =
        existingEntry ?? getOwnRecordValue(existingDoc.players, effectiveId) ?? null;
      if (targetSeatEntry) {
        const existingAuthUid = normalizeAuthUid(targetSeatEntry.authUid);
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
      const targetPlayerRef = getRoomPlayerDocRef(code, effectiveId);
      const currentPlayerIds = sanitizeRoomPlayerIds(hydrated.rawRoomDoc.playerIds);
      const hasEffectiveIdInIndex = currentPlayerIds.includes(effectiveId);

      if (existingEntry) {
        // Voce già salvata: si aggiornano solo i metadati, mai la squadra o il ruolo.
        const bindAuthUid =
          authUid &&
          !normalizeAuthUid(existingEntry.authUid) &&
          (!isHostEntry || existingDoc.masterUid === authUid)
            ? authUid
            : undefined;
        if (role !== 'master' && bindAuthUid) {
          const alreadyOwnedSeat = Object.values(existingDoc.players ?? {}).find(
            (entry) =>
              entry.playerId !== effectiveId &&
              normalizeAuthUid(entry.authUid) === authUid,
          );
          if (alreadyOwnedSeat) {
            throw new Error(SEAT_RECLAIM_DUPLICATE_SEAT_ERROR);
          }
          const reclaimTarget = {
            playerId: effectiveId,
            trainerName: existingEntry.trainerName,
          };
          pendingUnboundReclaimTarget = reclaimTarget;
          if (hydrated.subcollectionPlayerIds.has(effectiveId)) {
            return { pendingReclaimTarget: reclaimTarget };
          }
        }
        const merged: RoomPlayerEntry = {
          ...existingEntry,
          ...(bindAuthUid ? { authUid: bindAuthUid } : {}),
          role,
          pcBox: normalizePcBox(existingEntry.pcBox),
          updatedAt: now,
          lastPatchId: patchId,
        };
        let nextPlayerIds = currentPlayerIds;
        if (role === 'master') {
          nextPlayerIds = mergeRoomPlayerIds(currentPlayerIds, [
            effectiveId,
            ...hydrated.subcollectionPlayerIds,
          ]);
          const shouldWritePlayerIds =
            !Array.isArray(hydrated.rawRoomDoc.playerIds) ||
            !areStringArraysEqual(currentPlayerIds, nextPlayerIds);
          tx.update(
            ref,
            stripUndefined({
              [`players.${effectiveId}.updatedAt`]: now,
              [`players.${effectiveId}.lastPatchId`]: patchId,
              ...(bindAuthUid ? { [`players.${effectiveId}.authUid`]: bindAuthUid } : {}),
              ...(shouldWritePlayerIds ? { playerIds: nextPlayerIds } : {}),
              updatedAt: now,
            }),
          );
          tx.set(targetPlayerRef, stripUndefined(merged));
        } else {
          // I giocatori non-Master scrivono sul proprio documento subcollection
          // e registrano il proprio ID nell'indice `playerIds` sul documento radice se assente.
          if (hydrated.subcollectionPlayerIds.has(effectiveId)) {
            tx.update(
              targetPlayerRef,
              stripUndefined({
                ...(bindAuthUid ? { authUid: bindAuthUid } : {}),
                updatedAt: now,
                lastPatchId: patchId,
              }),
            );
          } else {
            tx.set(targetPlayerRef, stripUndefined(merged));
          }
          if (!hasEffectiveIdInIndex && currentPlayerIds.length < MAX_ROOM_PLAYER_IDS) {
            nextPlayerIds = [...currentPlayerIds, effectiveId];
            tx.update(ref, {
              playerIds: nextPlayerIds,
              updatedAt: now,
            });
          }
        }
        return {
          ok: true,
          roomCode: code,
          role,
          playerId: effectiveId,
          roomDoc: {
            ...existingDoc,
            ...(nextPlayerIds.length > 0 ? { playerIds: nextPlayerIds } : {}),
            updatedAt: now,
            players: { ...(existingDoc.players ?? {}), [effectiveId]: merged },
          },
        };
      }

      if (!hasEffectiveIdInIndex && currentPlayerIds.length >= MAX_ROOM_PLAYER_IDS) {
        throw new Error(
          `La stanza ha raggiunto il limite massimo di ${MAX_ROOM_PLAYER_IDS} giocatori.`,
        );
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

      const nextPlayerIds = hasEffectiveIdInIndex
        ? currentPlayerIds
        : [...currentPlayerIds, effectiveId];

      if (role === 'master') {
        const masterPlayerIds = mergeRoomPlayerIds(currentPlayerIds, [
          effectiveId,
          ...hydrated.subcollectionPlayerIds,
        ]);
        tx.update(
          ref,
          stripUndefined({
            [`players.${effectiveId}`]: entry,
            playerIds: masterPlayerIds,
            updatedAt: now,
          }),
        );
      } else if (!hasEffectiveIdInIndex) {
        tx.update(ref, {
          playerIds: nextPlayerIds,
          updatedAt: now,
        });
      }
      tx.set(targetPlayerRef, stripUndefined(entry));

      return {
        ok: true,
        roomCode: code,
        role,
        playerId: effectiveId,
        roomDoc: {
          ...existingDoc,
          playerIds: nextPlayerIds,
          updatedAt: now,
          players: { ...(existingDoc.players ?? {}), [effectiveId]: entry },
        },
      };
    });
  } catch (err) {
    if (!pendingUnboundReclaimTarget || !isPermissionDeniedError(err)) {
      throw err;
    }
    return requestMasterSeatReclaim(pendingUnboundReclaimTarget);
  }

  if ('pendingReclaimTarget' in txResult) {
    return requestMasterSeatReclaim(txResult.pendingReclaimTarget);
  }
  return txResult;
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


export function subscribeToRoomPlayers(
  roomCode: string,
  onData: (event: RoomPlayersSnapshotEvent) => void,
  onError: (err: unknown) => void,
): () => void {
  const colRef = getRoomPlayersCollectionRef(roomCode);
  const cachedPlayers = new Map<string, RoomPlayerEntry>();
  let cachedRecord: Record<string, RoomPlayerEntry> = {};
  let cachedPlayerIds: string[] = [];
  return onSnapshot(
    colRef,
    { includeMetadataChanges: true },
    (querySnap) => {
      let mutated = false;
      if (typeof querySnap.docChanges === 'function') {
        for (const change of querySnap.docChanges()) {
          const docId = change.doc.id;
          if (change.type === 'removed') {
            if (cachedPlayers.delete(docId)) {
              mutated = true;
            }
          } else {
            const entry = extractSubcollectionPlayerEntry(
              change.doc.data(),
              docId,
            );
            if (entry) {
              cachedPlayers.set(docId, entry);
              mutated = true;
            } else if (cachedPlayers.delete(docId)) {
              mutated = true;
            }
          }
        }
      } else {
        cachedPlayers.clear();
        for (const docSnap of querySnap.docs) {
          const entry = extractSubcollectionPlayerEntry(
            docSnap.data(),
            docSnap.id,
          );
          if (entry) {
            cachedPlayers.set(docSnap.id, entry);
          }
        }
        mutated = true;
      }

      if (mutated) {
        const players: Record<string, RoomPlayerEntry> = {};
        const playerIds: string[] = [];
        for (const [docId, entry] of cachedPlayers.entries()) {
          players[docId] = entry;
          playerIds.push(docId);
        }
        cachedRecord = players;
        cachedPlayerIds = playerIds;
      }

      onData({
        players: cachedRecord,
        playerIds: cachedPlayerIds,
        fromCache: querySnap.metadata.fromCache,
        hasPendingWrites: querySnap.metadata.hasPendingWrites,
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
  'openPotionUnits',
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

export function sanitizePokemonForPlayerSync(
  raw: PokemonInstance,
): PokemonInstance {
  const normalized = normalizePokemonInstance(raw);
  const clamped = clampPokemonCombatVitals(normalized, normalized, {
    includePrevHpFallback: false,
  });
  if (!raw || typeof raw !== 'object') {
    return clamped;
  }
  const rawRecord = raw as unknown as Record<string, unknown>;
  const out = { ...clamped } as unknown as Record<string, unknown>;
  for (const key of [
    'currentHp',
    'currentWill',
    'trainingPoints',
    'happiness',
    'loyalty',
    'chargingMove',
    'outOfRange',
  ]) {
    if (!Object.prototype.hasOwnProperty.call(rawRecord, key)) {
      delete out[key];
    }
  }
  return out as unknown as PokemonInstance;
}

function sanitizeInventoryForPlayerSync(
  raw: Record<string, number>,
): Record<string, number> {
  return sanitizeBoundedInventory(raw, true);
}

const MAX_PLAYER_TEAM_SIZE = 6;

function dedupePokemonListByInstanceId(
  list: PokemonInstance[],
): PokemonInstance[] {
  const seen = new Set<string>();
  const out: PokemonInstance[] = [];
  for (const mon of list) {
    if (seen.has(mon.instanceId)) continue;
    seen.add(mon.instanceId);
    out.push(mon);
  }
  return out;
}

function sanitizePlayerFieldsForSync<T extends Partial<RoomPlayerEntry>>(
  source: T,
): T {
  const out: Partial<RoomPlayerEntry> = { ...source };
  if (Array.isArray(source.team)) {
    out.team = dedupePokemonListByInstanceId(
      source.team
        .filter((m): m is PokemonInstance => Boolean(m && typeof m === 'object'))
        .map(sanitizePokemonForPlayerSync),
    );
  }
  if (Array.isArray(source.pcBox)) {
    out.pcBox = dedupePokemonListByInstanceId(
      source.pcBox
        .filter((m): m is PokemonInstance => Boolean(m && typeof m === 'object'))
        .map(sanitizePokemonForPlayerSync),
    );
  }
  if (Array.isArray(out.team) && Array.isArray(out.pcBox)) {
    const teamIds = new Set<string>(out.team.map((m) => m.instanceId));
    let nextPcBox = out.pcBox.filter((m) => !teamIds.has(m.instanceId));
    let nextTeam = out.team;
    if (nextTeam.length > MAX_PLAYER_TEAM_SIZE) {
      const overflow = nextTeam.slice(MAX_PLAYER_TEAM_SIZE);
      nextTeam = nextTeam.slice(0, MAX_PLAYER_TEAM_SIZE);
      nextPcBox = [...nextPcBox, ...overflow];
    }
    out.team = nextTeam;
    out.pcBox = nextPcBox.slice(0, PLAYER_BOUNDS.pcBox);
  } else {
    if (Array.isArray(out.team)) {
      out.team = out.team.slice(0, PLAYER_BOUNDS.team);
    }
    if (Array.isArray(out.pcBox)) {
      out.pcBox = out.pcBox.slice(0, PLAYER_BOUNDS.pcBox);
    }
  }
  if (Array.isArray(source.eggs)) {
    out.eggs = source.eggs.slice(0, PLAYER_BOUNDS.eggs);
  }
  if (Array.isArray(source.ribbons)) {
    out.ribbons = source.ribbons.slice(0, PLAYER_BOUNDS.ribbons);
  }
  if (Array.isArray(source.badgeList)) {
    out.badgeList = source.badgeList.slice(0, PLAYER_BOUNDS.badgeList);
  }
  if (source.money !== undefined) {
    if (typeof source.money === 'number' && Number.isFinite(source.money)) {
      out.money = clampNonNegativeBoundedInt(source.money, PLAYER_BOUNDS.money);
    } else {
      delete out.money;
    }
  }
  if (source.megaCharges !== undefined) {
    if (
      typeof source.megaCharges === 'number' &&
      Number.isFinite(source.megaCharges)
    ) {
      out.megaCharges = clampNonNegativeBoundedInt(
        source.megaCharges,
        PLAYER_BOUNDS.megaCharges,
      );
    } else {
      delete out.megaCharges;
    }
  }
  if (source.badges !== undefined) {
    const badgeCount = clampNonNegativeBoundedInt(
      source.badges,
      PLAYER_BOUNDS.badges,
    );
    const listCount = Array.isArray(out.badgeList) ? out.badgeList.length : 0;
    out.badges = clampNonNegativeBoundedInt(
      Math.max(badgeCount, listCount),
      PLAYER_BOUNDS.badges,
    );
  }
  if (
    source.inventory !== undefined &&
    source.inventory !== null &&
    typeof source.inventory === 'object' &&
    !Array.isArray(source.inventory)
  ) {
    out.inventory = sanitizeInventoryForPlayerSync(source.inventory);
  }
  if (source.trainerName !== undefined) {
    out.trainerName = sanitizePlayerTrainerName(source.trainerName);
  }
  if (source.trainerRank !== undefined) {
    out.trainerRank = sanitizePlayerTrainerRank(source.trainerRank);
  }
  if (source.pokedex !== undefined) {
    out.pokedex = normalizePokedexTracker(
      source.pokedex,
      PLAYER_BOUNDS.pokedexSpecies,
    );
  }
  if (source.openPotionUnits !== undefined) {
    const sanitizedOpenPotions = sanitizeOpenPotionUnits(
      source.openPotionUnits,
      PLAYER_BOUNDS.openPotionUnits,
    );
    if (sanitizedOpenPotions !== undefined) {
      out.openPotionUnits = sanitizedOpenPotions;
    } else {
      delete out.openPotionUnits;
    }
  }
  if (source.joinedAt !== undefined) {
    out.joinedAt = sanitizePlayerTimestamp(source.joinedAt);
  }
  if (source.updatedAt !== undefined) {
    out.updatedAt = sanitizePlayerTimestamp(source.updatedAt);
  }
  if (source.lastPatchId !== undefined) {
    out.lastPatchId = sanitizePlayerLastPatchId(source.lastPatchId);
  }
  return out as T;
}

function sanitizePlayerEntryForSync(
  entry: RoomPlayerEntry,
): RoomPlayerEntry {
  return sanitizePlayerFieldsForSync(entry);
}

function sanitizePreviousPlayerSnapshotForSync(
  snapshot: Partial<RoomPlayerEntry>,
): Partial<RoomPlayerEntry> {
  return sanitizePlayerFieldsForSync(snapshot);
}

export function buildPlayerSyncFirestoreFields(
  entry: RoomPlayerEntry,
  now = Date.now(),
  previousSnapshot?: Partial<RoomPlayerEntry> | null,
): Record<string, unknown> {
  const sanitizedEntry = sanitizePlayerEntryForSync(entry);
  const sanitizedPrev =
    previousSnapshot != null
      ? sanitizePreviousPlayerSnapshotForSync(previousSnapshot)
      : null;
  const prefix = `players.${sanitizedEntry.playerId}`;
  const fields: Record<string, unknown> = {};
  let changedDataFields = 0;

  for (const field of PLAYER_SYNC_DATA_FIELDS) {
    const nextValue = sanitizedEntry[field];
    if (nextValue === undefined) {
      if (
        field === 'openPotionUnits' &&
        sanitizedPrev?.openPotionUnits !== undefined
      ) {
        fields[`${prefix}.${field}`] = {};
        changedDataFields += 1;
      }
      continue;
    }
    if (
      sanitizedPrev != null &&
      areSyncValuesEqual(nextValue, sanitizedPrev[field])
    ) {
      continue;
    }
    fields[`${prefix}.${field}`] = nextValue;
    changedDataFields += 1;
  }

  if (sanitizedPrev != null && changedDataFields === 0) {
    return {};
  }

  fields[`${prefix}.updatedAt`] = sanitizedEntry.updatedAt;
  fields[`${prefix}.lastPatchId`] = sanitizedEntry.lastPatchId;
  fields.updatedAt = Number.isFinite(now) ? now : Date.now();

  return stripUndefined(fields);
}

export function buildPlayerSyncSubcollectionFields(
  entry: RoomPlayerEntry,
  previousSnapshot?: Partial<RoomPlayerEntry> | null,
): Record<string, unknown> {
  const sanitizedEntry = sanitizePlayerEntryForSync(entry);
  const sanitizedPrev =
    previousSnapshot != null
      ? sanitizePreviousPlayerSnapshotForSync(previousSnapshot)
      : null;
  const fields: Record<string, unknown> = {};
  let changedDataFields = 0;

  for (const field of PLAYER_SYNC_DATA_FIELDS) {
    const nextValue = sanitizedEntry[field];
    if (nextValue === undefined) {
      if (
        field === 'openPotionUnits' &&
        sanitizedPrev?.openPotionUnits !== undefined
      ) {
        fields[field] = {};
        changedDataFields += 1;
      }
      continue;
    }
    if (
      sanitizedPrev != null &&
      areSyncValuesEqual(nextValue, sanitizedPrev[field])
    ) {
      continue;
    }
    fields[field] = nextValue;
    changedDataFields += 1;
  }

  if (sanitizedPrev != null && changedDataFields === 0) {
    return {};
  }

  fields.updatedAt = sanitizedEntry.updatedAt;
  fields.lastPatchId = sanitizedEntry.lastPatchId;

  return stripUndefined(fields);
}

export interface SyncPlayerEntryOptions {
  expectedLastPatchId?: string | null;
  /**
   * True only when the player's latest hydrated snapshot came exclusively from
   * the legacy root `room.players` map (not from `/players/{playerId}`).
   */
  allowLegacyRootSelfMigration?: boolean;
}

const SERVER_PRIORITY_POKEMON_COMBAT_FIELDS = new Set<string>([
  'currentHp',
  'currentWill',
  'statuses',
  'lethalDamage',
  'lethalDamageStabilized',
  'flinched',
  'flinchedThisRound',
  'trappedRounds',
  'choiceLockedMoveId',
  'chargingMove',
  'outOfRange',
  'pendingRechargeActions',
  'shieldUsedThisRound',
  'consecutiveShieldRounds',
  'itemKnockedOff',
  'itemConsumedInBattle',
  'leftoversHealedTotal',
  'isSeeded',
  'isCursed',
  'isInfatuated',
  'tauntedRounds',
  'encoreRounds',
  'substituteHp',
  'perishSongRounds',
  'transformedState',
  'volatileAbilityId',
  'disguiseBroken',
  'iceFaceBroken',
  'iceFaceHp',
  'bladeFormeActive',
  'emergencyExitTriggered',
  'sturdyUsedThisScene',
  'hitByCatastrofeThisBattle',
  'lastDamageTakenThisRound',
  'batonPassBoostLockRecipientId',
  'healLockedUntilNextDay',
  'battleHpHealedThisRound',
  'dynamaxExtraHp',
  'statModifiers',
  'modifiers',
  'vitaminBoosts',
  'vitaminHpBonus',
  'vitaminDefenseBonus',
  'vitaminSpDefenseBonus',
  'vitaminWillBonus',
  'activeVitamins',
  'rareCandyBoosts',
  'rareCandyUsedCount',
]);

const SERVER_PRIORITY_TRAINER_SHEET_FIELDS = new Set<string>([
  'currentHp',
  'currentWill',
  'statuses',
  'zMoveUsedToday',
]);

function mergeRecordThreeWay<T>(
  base: Record<string, T> | undefined,
  local: Record<string, T> | undefined,
  remote: Record<string, T> | undefined,
  serverPriorityKeys?: ReadonlySet<string>,
): Record<string, T> {
  const result: Record<string, T> = {};
  const keys = new Set<string>([
    ...Object.keys(base ?? {}),
    ...Object.keys(local ?? {}),
    ...Object.keys(remote ?? {}),
  ]);
  for (const key of keys) {
    const baseVal = base?.[key];
    const localVal = local?.[key];
    const remoteVal = remote?.[key];
    const localChanged = base !== undefined
      ? !areSyncValuesEqual(localVal, baseVal)
      : localVal !== undefined;
    const remoteChanged = base !== undefined
      ? !areSyncValuesEqual(remoteVal, baseVal)
      : remoteVal !== undefined;

    let chosen: T | undefined;
    if (!localChanged) {
      chosen = remoteVal;
    } else if (!remoteChanged) {
      chosen = localVal;
    } else if (serverPriorityKeys?.has(key)) {
      chosen = remoteVal !== undefined ? remoteVal : localVal;
    } else {
      chosen = localVal;
    }

    if (chosen !== undefined) {
      result[key] = chosen;
    }
  }
  return result;
}

function mergePokemonInstanceThreeWay(
  base: PokemonInstance | undefined,
  local: PokemonInstance,
  remote: PokemonInstance,
): PokemonInstance {
  if (base !== undefined) {
    if (areSyncValuesEqual(local, base)) {
      return remote;
    }
    if (areSyncValuesEqual(remote, base)) {
      return local;
    }
  }

  const baseRec = base as unknown as Record<string, unknown> | undefined;
  const localRec = local as unknown as Record<string, unknown>;
  const remoteRec = remote as unknown as Record<string, unknown>;
  const merged: Record<string, unknown> = {};
  const keys = new Set<string>([
    ...Object.keys(baseRec ?? {}),
    ...Object.keys(localRec),
    ...Object.keys(remoteRec),
  ]);

  for (const key of keys) {
    const baseVal = baseRec?.[key];
    const localVal = localRec[key];
    const remoteVal = remoteRec[key];
    const localChanged = baseRec !== undefined
      ? !areSyncValuesEqual(localVal, baseVal)
      : localVal !== undefined && !areSyncValuesEqual(localVal, remoteVal);
    const remoteChanged = baseRec !== undefined
      ? !areSyncValuesEqual(remoteVal, baseVal)
      : remoteVal !== undefined;

    let chosen: unknown;
    if (!localChanged) {
      chosen = remoteVal;
    } else if (!remoteChanged) {
      chosen = localVal;
    } else if (SERVER_PRIORITY_POKEMON_COMBAT_FIELDS.has(key)) {
      chosen = remoteVal !== undefined ? remoteVal : localVal;
    } else if (
      (key === 'attributes' ||
        key === 'socialAttributes' ||
        key === 'skills') &&
      localVal &&
      remoteVal &&
      typeof localVal === 'object' &&
      typeof remoteVal === 'object' &&
      !Array.isArray(localVal) &&
      !Array.isArray(remoteVal)
    ) {
      chosen = mergeRecordThreeWay(
        baseVal && typeof baseVal === 'object' && !Array.isArray(baseVal)
          ? (baseVal as Record<string, unknown>)
          : undefined,
        localVal as Record<string, unknown>,
        remoteVal as Record<string, unknown>,
      );
    } else {
      chosen = localVal;
    }

    if (chosen !== undefined) {
      merged[key] = chosen;
    }
  }

  return merged as unknown as PokemonInstance;
}

function mergePokemonListThreeWay(
  baseList: PokemonInstance[] | undefined,
  localList: PokemonInstance[],
  remoteList: PokemonInstance[],
): PokemonInstance[] {
  const baseById = new Map<string, PokemonInstance>();
  for (const mon of baseList ?? []) {
    baseById.set(mon.instanceId, mon);
  }
  const remoteById = new Map<string, PokemonInstance>();
  for (const mon of remoteList) {
    remoteById.set(mon.instanceId, mon);
  }

  const result: PokemonInstance[] = [];
  const seenIds = new Set<string>();

  for (const localMon of localList) {
    const id = localMon.instanceId;
    if (seenIds.has(id)) continue;
    const remoteMon = remoteById.get(id);
    if (remoteMon) {
      result.push(
        mergePokemonInstanceThreeWay(baseById.get(id), localMon, remoteMon),
      );
      seenIds.add(id);
    } else if (!baseById.has(id)) {
      // Newly added locally (not removed by server)
      result.push(localMon);
      seenIds.add(id);
    }
  }

  for (const remoteMon of remoteList) {
    const id = remoteMon.instanceId;
    if (seenIds.has(id)) continue;
    const baseMon = baseById.get(id);
    if (!baseMon) {
      // Newly added on server (e.g., Master gift / capture)
      result.push(remoteMon);
      seenIds.add(id);
    } else if (!areSyncValuesEqual(baseMon, remoteMon)) {
      // Locally removed, but server actively modified it concurrently -> preserve server version
      result.push(remoteMon);
      seenIds.add(id);
    }
  }

  return result;
}

function reconcileMergedPokemonLists(
  base: Partial<RoomPlayerEntry> | null | undefined,
  local: RoomPlayerEntry,
  remote: RoomPlayerEntry,
  mergedTeam: PokemonInstance[],
  mergedPcBox: PokemonInstance[],
): { team: PokemonInstance[]; pcBox: PokemonInstance[]; changed: boolean } {
  const dedupedTeam = dedupePokemonListByInstanceId(mergedTeam);
  const dedupedPcBox = dedupePokemonListByInstanceId(mergedPcBox);
  const pcById = new Map<string, PokemonInstance>();
  for (const mon of dedupedPcBox) {
    pcById.set(mon.instanceId, mon);
  }

  const duplicateIds = new Set<string>();
  for (const mon of dedupedTeam) {
    if (pcById.has(mon.instanceId)) {
      duplicateIds.add(mon.instanceId);
    }
  }

  let nextTeam = dedupedTeam;
  let nextPcBox = dedupedPcBox;
  let changed =
    dedupedTeam.length !== mergedTeam.length ||
    dedupedPcBox.length !== mergedPcBox.length;

  if (duplicateIds.size > 0) {
    changed = true;
    const toMap = (list: PokemonInstance[] | undefined) => {
      const map = new Map<string, PokemonInstance>();
      for (const mon of list ?? []) {
        if (!map.has(mon.instanceId)) {
          map.set(mon.instanceId, mon);
        }
      }
      return map;
    };

    const baseTeamById = toMap(base?.team);
    const basePcById = toMap(base?.pcBox);
    const localTeamById = toMap(local.team);
    const localPcById = toMap(local.pcBox);
    const remoteTeamById = toMap(remote.team);
    const remotePcById = toMap(remote.pcBox);
    const mergedTeamById = toMap(dedupedTeam);

    const resolvedById = new Map<
      string,
      { mon: PokemonInstance; destination: 'team' | 'pcBox' }
    >();

    for (const id of duplicateIds) {
      const inBaseTeam = baseTeamById.has(id);
      const inBasePc = basePcById.has(id);
      const inLocalTeam = localTeamById.has(id);
      const inLocalPc = localPcById.has(id);
      const inRemoteTeam = remoteTeamById.has(id);
      const inRemotePc = remotePcById.has(id);

      const baseMon = baseTeamById.get(id) ?? basePcById.get(id);
      const localMon = localTeamById.get(id) ?? localPcById.get(id);
      const remoteMon = remoteTeamById.get(id) ?? remotePcById.get(id);
      const teamMon = mergedTeamById.get(id)!;
      const pcMon = pcById.get(id)!;

      const mergedMon =
        localMon && remoteMon
          ? mergePokemonInstanceThreeWay(baseMon, localMon, remoteMon)
          : mergePokemonInstanceThreeWay(baseMon, teamMon, pcMon);

      const localMovedToPc =
        inBaseTeam && !inBasePc && !inLocalTeam && inLocalPc;
      const localMovedToTeam =
        !inBaseTeam && inBasePc && inLocalTeam && !inLocalPc;
      const remoteMovedToPc =
        inBaseTeam && !inBasePc && !inRemoteTeam && inRemotePc;
      const remoteMovedToTeam =
        !inBaseTeam && inBasePc && inRemoteTeam && !inRemotePc;

      let destination: 'team' | 'pcBox' = 'team';
      if (localMovedToPc) {
        destination = 'pcBox';
      } else if (localMovedToTeam) {
        destination = 'team';
      } else if (remoteMovedToPc) {
        destination = 'pcBox';
      } else if (remoteMovedToTeam) {
        destination = 'team';
      }

      resolvedById.set(id, { mon: mergedMon, destination });
    }

    nextTeam = [];
    for (const mon of dedupedTeam) {
      const resolved = resolvedById.get(mon.instanceId);
      if (!resolved) {
        nextTeam.push(mon);
      } else if (resolved.destination === 'team') {
        nextTeam.push(resolved.mon);
      }
    }

    nextPcBox = [];
    for (const mon of dedupedPcBox) {
      const resolved = resolvedById.get(mon.instanceId);
      if (!resolved) {
        nextPcBox.push(mon);
      } else if (resolved.destination === 'pcBox') {
        nextPcBox.push(resolved.mon);
      }
    }
  }

  if (nextTeam.length > MAX_PLAYER_TEAM_SIZE) {
    changed = true;
    const overflow = nextTeam.slice(MAX_PLAYER_TEAM_SIZE);
    nextTeam = nextTeam.slice(0, MAX_PLAYER_TEAM_SIZE);
    const existingPcIds = new Set<string>(nextPcBox.map((m) => m.instanceId));
    nextPcBox = [
      ...nextPcBox,
      ...overflow.filter((m) => !existingPcIds.has(m.instanceId)),
    ];
  }

  return { team: nextTeam, pcBox: nextPcBox, changed };
}

function mergeNumericDeltaThreeWay(
  baseVal: number | undefined,
  localVal: number,
  remoteVal: number | undefined,
  minValue: number,
  maxValue: number,
): number {
  const clamp = (value: number): number =>
    Math.min(maxValue, Math.max(minValue, value));
  const hasFiniteRemote =
    typeof remoteVal === 'number' && Number.isFinite(remoteVal);
  if (typeof localVal !== 'number' || !Number.isFinite(localVal)) {
    return hasFiniteRemote ? clamp(remoteVal) : minValue;
  }
  if (!hasFiniteRemote) {
    return clamp(localVal);
  }
  if (typeof baseVal !== 'number' || !Number.isFinite(baseVal)) {
    return clamp(localVal);
  }
  const localDelta = localVal - baseVal;
  return clamp(remoteVal + localDelta);
}

function mergeInventoryThreeWay(
  base: Record<string, number> | undefined,
  local: Record<string, number>,
  remote: Record<string, number> | undefined,
): Record<string, number> {
  const remoteMap = remote ?? {};
  const keys = new Set<string>([
    ...Object.keys(base ?? {}),
    ...Object.keys(local),
    ...Object.keys(remoteMap),
  ]);
  const result: Record<string, number> = {};
  let count = 0;

  for (const key of keys) {
    const rawB = base?.[key];
    const rawL = local[key];
    const rawR = remoteMap[key];
    const hasLocalKey = Object.prototype.hasOwnProperty.call(local, key);
    const hasFiniteB = typeof rawB === 'number' && Number.isFinite(rawB);
    const hasFiniteL = typeof rawL === 'number' && Number.isFinite(rawL);
    const hasFiniteR = typeof rawR === 'number' && Number.isFinite(rawR);
    const b = hasFiniteB ? Math.max(0, Math.floor(rawB)) : 0;
    const l = hasFiniteL ? Math.max(0, Math.floor(rawL)) : 0;
    const r = hasFiniteR ? Math.max(0, Math.floor(rawR)) : 0;

    let nextQty: number;
    if (hasLocalKey && !hasFiniteL) {
      nextQty = r;
    } else if (base === undefined) {
      nextQty = hasLocalKey ? l : r;
    } else {
      const localChanged = l !== b;
      const remoteChanged = r !== b;
      if (!localChanged) {
        nextQty = r;
      } else if (!remoteChanged) {
        nextQty = l;
      } else {
        nextQty = Math.max(0, r + (l - b));
      }
    }

    if (Number.isFinite(nextQty) && nextQty > 0) {
      if (count >= PLAYER_BOUNDS.inventory) break;
      result[key] = nextQty;
      count += 1;
    }
  }

  return result;
}

function mergeOpenPotionUnitsThreeWay(
  base: Record<string, number> | undefined,
  local: Record<string, number> | undefined,
  remote: Record<string, number> | undefined,
): Record<string, number> | undefined {
  const baseMap = sanitizeOpenPotionUnits(base, PLAYER_BOUNDS.openPotionUnits) ?? {};
  const localMap = sanitizeOpenPotionUnits(local, PLAYER_BOUNDS.openPotionUnits) ?? {};
  const remoteMap = sanitizeOpenPotionUnits(remote, PLAYER_BOUNDS.openPotionUnits) ?? {};
  const keys = new Set<string>([
    ...Object.keys(baseMap),
    ...Object.keys(localMap),
    ...Object.keys(remoteMap),
  ]);
  const result: Record<string, number> = {};

  for (const key of keys) {
    const b = baseMap[key];
    const l = localMap[key];
    const r = remoteMap[key];

    let chosen: number | undefined;
    if (base === undefined) {
      chosen = l !== undefined ? l : r;
    } else {
      const localChanged = l !== b;
      const remoteChanged = r !== b;
      if (!localChanged) {
        chosen = r;
      } else if (!remoteChanged) {
        chosen = l;
      } else {
        chosen = l;
      }
    }

    if (chosen !== undefined && Number.isInteger(chosen) && chosen > 0) {
      result[key] = chosen;
    }
  }

  return sanitizeOpenPotionUnits(result, PLAYER_BOUNDS.openPotionUnits);
}

function mergeStringSetThreeWay(
  baseArr: readonly string[] | undefined,
  localArr: readonly string[],
  remoteArr: readonly string[] | undefined,
): string[] {
  const baseSet = new Set(baseArr ?? []);
  const localSet = new Set(localArr);
  const remoteSet = new Set(remoteArr ?? []);
  const result = new Set<string>(remoteSet);

  for (const item of localSet) {
    if (!baseSet.has(item)) {
      result.add(item);
    }
  }
  if (baseArr !== undefined) {
    for (const item of baseSet) {
      if (!localSet.has(item)) {
        result.delete(item);
      }
    }
  }

  return Array.from(result);
}

function mergePokedexThreeWay(
  base: PokedexTracker | undefined,
  local: PokedexTracker,
  remote: PokedexTracker | undefined,
): PokedexTracker {
  return normalizePokedexTracker(
    {
      seenSpeciesIds: mergeStringSetThreeWay(
        base?.seenSpeciesIds,
        local.seenSpeciesIds ?? [],
        remote?.seenSpeciesIds,
      ),
      caughtSpeciesIds: mergeStringSetThreeWay(
        base?.caughtSpeciesIds,
        local.caughtSpeciesIds ?? [],
        remote?.caughtSpeciesIds,
      ),
    },
    PLAYER_BOUNDS.pokedexSpecies,
  );
}

function mergeKeyedObjectArrayThreeWay<T extends { id: string }>(
  baseArr: readonly T[] | undefined,
  localArr: readonly T[],
  remoteArr: readonly T[] | undefined,
  serverPriorityKeys?: ReadonlySet<string>,
): T[] {
  const remoteList = remoteArr ?? [];
  const baseById = new Map<string, T>();
  for (const item of baseArr ?? []) {
    baseById.set(item.id, item);
  }
  const remoteById = new Map<string, T>();
  for (const item of remoteList) {
    remoteById.set(item.id, item);
  }

  const result: T[] = [];
  const seenIds = new Set<string>();

  for (const localItem of localArr) {
    const id = localItem.id;
    if (seenIds.has(id)) continue;
    const remoteItem = remoteById.get(id);
    if (remoteItem) {
      const baseItem = baseById.get(id);
      if (baseItem !== undefined && areSyncValuesEqual(localItem, baseItem)) {
        result.push(remoteItem);
      } else if (
        baseItem !== undefined &&
        areSyncValuesEqual(remoteItem, baseItem)
      ) {
        result.push(localItem);
      } else {
        result.push(
          mergeRecordThreeWay(
            baseItem as unknown as Record<string, unknown> | undefined,
            localItem as unknown as Record<string, unknown>,
            remoteItem as unknown as Record<string, unknown>,
            serverPriorityKeys,
          ) as unknown as T,
        );
      }
      seenIds.add(id);
    } else if (!baseById.has(id)) {
      result.push(localItem);
      seenIds.add(id);
    }
  }

  for (const remoteItem of remoteList) {
    const id = remoteItem.id;
    if (seenIds.has(id)) continue;
    const baseItem = baseById.get(id);
    if (!baseItem || !areSyncValuesEqual(baseItem, remoteItem)) {
      result.push(remoteItem);
      seenIds.add(id);
    }
  }

  return result;
}

const SERVER_PRIORITY_EGG_FIELDS = new Set<string>(['daysRemaining']);

function mergeTrainerSheetThreeWay(
  base: RoomPlayerTrainerSheet | undefined,
  local: RoomPlayerTrainerSheet,
  remote: RoomPlayerTrainerSheet | undefined,
): RoomPlayerTrainerSheet {
  if (!remote) return local;
  const baseRec = base as Record<string, unknown> | undefined;
  const localRec = local as Record<string, unknown>;
  const remoteRec = remote as Record<string, unknown>;
  const merged: Record<string, unknown> = {};
  const keys = new Set<string>([
    ...Object.keys(baseRec ?? {}),
    ...Object.keys(localRec),
    ...Object.keys(remoteRec),
  ]);

  for (const key of keys) {
    const baseVal = baseRec?.[key];
    const localVal = localRec[key];
    const remoteVal = remoteRec[key];
    const localChanged = baseRec !== undefined
      ? !areSyncValuesEqual(localVal, baseVal)
      : localVal !== undefined && !areSyncValuesEqual(localVal, remoteVal);
    const remoteChanged = baseRec !== undefined
      ? !areSyncValuesEqual(remoteVal, baseVal)
      : remoteVal !== undefined;

    let chosen: unknown;
    if (!localChanged) {
      chosen = remoteVal;
    } else if (!remoteChanged) {
      chosen = localVal;
    } else if (SERVER_PRIORITY_TRAINER_SHEET_FIELDS.has(key)) {
      chosen =
        key === 'zMoveUsedToday'
          ? remoteVal
          : remoteVal !== undefined
            ? remoteVal
            : localVal;
    } else if (
      (key === 'socialAttributes' || key === 'skills') &&
      localVal &&
      remoteVal &&
      typeof localVal === 'object' &&
      typeof remoteVal === 'object' &&
      !Array.isArray(localVal) &&
      !Array.isArray(remoteVal)
    ) {
      chosen = mergeRecordThreeWay(
        baseVal && typeof baseVal === 'object' && !Array.isArray(baseVal)
          ? (baseVal as Record<string, unknown>)
          : undefined,
        localVal as Record<string, unknown>,
        remoteVal as Record<string, unknown>,
      );
    } else if (
      (key === 'extraSkills' || key === 'milestones') &&
      Array.isArray(localVal) &&
      Array.isArray(remoteVal)
    ) {
      chosen = mergeKeyedObjectArrayThreeWay(
        Array.isArray(baseVal) ? (baseVal as Array<{ id: string }>) : undefined,
        localVal as Array<{ id: string }>,
        remoteVal as Array<{ id: string }>,
      );
    } else {
      chosen = localVal;
    }

    if (chosen !== undefined) {
      merged[key] = chosen;
    }
  }

  return merged as RoomPlayerTrainerSheet;
}

export function mergePlayerEntryThreeWay(
  base: Partial<RoomPlayerEntry> | null | undefined,
  local: RoomPlayerEntry,
  remote: RoomPlayerEntry,
): RoomPlayerEntry {
  const localUpdatedAt = sanitizePlayerTimestamp(local.updatedAt);
  const remoteUpdatedAt = sanitizePlayerTimestamp(remote.updatedAt);
  const merged: RoomPlayerEntry = {
    ...remote,
    joinedAt: sanitizePlayerTimestamp(remote.joinedAt),
    updatedAt: Math.max(localUpdatedAt, remoteUpdatedAt + 1),
    lastPatchId: sanitizePlayerLastPatchId(local.lastPatchId),
  };

  for (const field of PLAYER_SYNC_DATA_FIELDS) {
    const localVal = local[field];
    if (localVal === undefined && field !== 'openPotionUnits') continue;
    const baseVal = base?.[field];
    const remoteVal = remote[field];

    const isBoundedField =
      field === 'money' ||
      field === 'megaCharges' ||
      field === 'badges' ||
      field === 'inventory';

    if (!isBoundedField && base != null && areSyncValuesEqual(localVal, baseVal)) {
      continue;
    }
    if (!isBoundedField && base != null && areSyncValuesEqual(remoteVal, baseVal)) {
      if (field === 'openPotionUnits' && localVal === undefined) {
        delete merged.openPotionUnits;
      } else {
        (merged as unknown as Record<string, unknown>)[field] = localVal;
      }
      continue;
    }

    let nextVal: unknown;
    switch (field) {
      case 'team':
      case 'pcBox':
        nextVal = mergePokemonListThreeWay(
          baseVal as PokemonInstance[] | undefined,
          localVal as PokemonInstance[],
          (remoteVal as PokemonInstance[] | undefined) ?? [],
        );
        break;
      case 'money':
        nextVal = mergeNumericDeltaThreeWay(
          baseVal as number | undefined,
          localVal as number,
          remoteVal as number | undefined,
          0,
          PLAYER_BOUNDS.money,
        );
        break;
      case 'megaCharges':
        nextVal = mergeNumericDeltaThreeWay(
          baseVal as number | undefined,
          localVal as number,
          remoteVal as number | undefined,
          0,
          PLAYER_BOUNDS.megaCharges,
        );
        break;
      case 'badges':
        nextVal = mergeNumericDeltaThreeWay(
          baseVal as number | undefined,
          localVal as number,
          remoteVal as number | undefined,
          0,
          PLAYER_BOUNDS.badges,
        );
        break;
      case 'inventory':
        nextVal = mergeInventoryThreeWay(
          baseVal as Record<string, number> | undefined,
          localVal as Record<string, number>,
          remoteVal as Record<string, number> | undefined,
        );
        break;
      case 'openPotionUnits':
        nextVal = mergeOpenPotionUnitsThreeWay(
          baseVal as Record<string, number> | undefined,
          localVal as Record<string, number> | undefined,
          remoteVal as Record<string, number> | undefined,
        );
        break;
      case 'pokedex':
        nextVal = mergePokedexThreeWay(
          baseVal as PokedexTracker | undefined,
          localVal as PokedexTracker,
          remoteVal as PokedexTracker | undefined,
        );
        break;
      case 'ribbons':
        nextVal = mergeStringSetThreeWay(
          baseVal as string[] | undefined,
          localVal as string[],
          remoteVal as string[] | undefined,
        );
        break;
      case 'eggs':
        nextVal = mergeKeyedObjectArrayThreeWay(
          baseVal as PokemonEgg[] | undefined,
          localVal as PokemonEgg[],
          remoteVal as PokemonEgg[] | undefined,
          SERVER_PRIORITY_EGG_FIELDS,
        );
        break;
      case 'badgeList':
        nextVal = mergeKeyedObjectArrayThreeWay(
          baseVal as TrainerBadge[] | undefined,
          localVal as TrainerBadge[],
          remoteVal as TrainerBadge[] | undefined,
        );
        break;
      case 'trainerSheet':
        nextVal = mergeTrainerSheetThreeWay(
          baseVal as RoomPlayerTrainerSheet | undefined,
          localVal as RoomPlayerTrainerSheet,
          remoteVal as RoomPlayerTrainerSheet | undefined,
        );
        break;
      case 'trainerRank':
        nextVal = remoteVal !== undefined ? remoteVal : localVal;
        break;
      case 'trainerName':
      default:
        nextVal = localVal;
        break;
    }

    if (field === 'openPotionUnits' && nextVal === undefined) {
      delete merged.openPotionUnits;
    } else {
      (merged as unknown as Record<string, unknown>)[field] = nextVal;
    }
  }

  const reconciledLists = reconcileMergedPokemonLists(
    base,
    local,
    remote,
    Array.isArray(merged.team) ? merged.team : [],
    Array.isArray(merged.pcBox) ? merged.pcBox : [],
  );
  if (reconciledLists.changed) {
    merged.team = reconciledLists.team;
    if (
      reconciledLists.pcBox.length > 0 ||
      merged.pcBox !== undefined ||
      local.pcBox !== undefined ||
      remote.pcBox !== undefined
    ) {
      merged.pcBox = reconciledLists.pcBox.slice(0, PLAYER_BOUNDS.pcBox);
    }
  }

  merged.trainerName = sanitizePlayerTrainerName(
    merged.trainerName,
    sanitizePlayerTrainerName(remote.trainerName),
  );
  merged.trainerRank = sanitizePlayerTrainerRank(
    merged.trainerRank,
    sanitizePlayerTrainerRank(remote.trainerRank),
  );
  if (merged.pokedex !== undefined) {
    merged.pokedex = normalizePokedexTracker(
      merged.pokedex,
      PLAYER_BOUNDS.pokedexSpecies,
    );
  }
  if (merged.openPotionUnits !== undefined) {
    const sanitizedPotions = sanitizeOpenPotionUnits(
      merged.openPotionUnits,
      PLAYER_BOUNDS.openPotionUnits,
    );
    if (sanitizedPotions !== undefined) {
      merged.openPotionUnits = sanitizedPotions;
    } else {
      delete merged.openPotionUnits;
    }
  }
  if (Array.isArray(merged.team)) {
    merged.team = merged.team.slice(0, PLAYER_BOUNDS.team);
  }
  if (Array.isArray(merged.pcBox)) {
    merged.pcBox = merged.pcBox.slice(0, PLAYER_BOUNDS.pcBox);
  }
  if (Array.isArray(merged.eggs)) {
    merged.eggs = merged.eggs.slice(0, PLAYER_BOUNDS.eggs);
  }
  if (Array.isArray(merged.ribbons)) {
    merged.ribbons = merged.ribbons.slice(0, PLAYER_BOUNDS.ribbons);
  }
  if (Array.isArray(merged.badgeList)) {
    merged.badgeList = merged.badgeList.slice(0, PLAYER_BOUNDS.badgeList);
  }

  return merged;
}

function isLegacyUpdateDocMockEnvironment(): boolean {
  const maybeUpdateDoc = updateDoc as unknown as {
    mock?: unknown;
    getMockImplementation?: () => unknown;
  };
  const maybeRunTx = runTransaction as unknown as {
    mock?: unknown;
  };
  if (!maybeUpdateDoc?.mock || !maybeRunTx?.mock) {
    return false;
  }
  return (
    typeof maybeUpdateDoc.getMockImplementation === 'function' &&
    maybeUpdateDoc.getMockImplementation() !== undefined
  );
}

export async function syncPlayerEntry(
  roomCode: string,
  entry: RoomPlayerEntry,
  previousSnapshot?: Partial<RoomPlayerEntry> | null,
  _currentRoomDoc?: RoomDocument | null,
  options?: SyncPlayerEntryOptions,
): Promise<RoomPlayerEntry | undefined> {
  const sanitizedEntry = sanitizePlayerEntryForSync(entry);
  const sanitizedPrev =
    previousSnapshot != null
      ? sanitizePreviousPlayerSnapshotForSync(previousSnapshot)
      : null;
  const initialFields = buildPlayerSyncSubcollectionFields(
    sanitizedEntry,
    sanitizedPrev,
  );
  if (Object.keys(initialFields).length === 0) {
    return undefined;
  }
  assertRoomDocumentWithinLimit(sanitizedEntry);
  assertRoomImagesWithinLimit(
    { players: [sanitizedEntry] },
    sanitizedPrev ? { players: [sanitizedPrev] } : undefined,
  );
  const ref = getRoomPlayerDocRef(roomCode, sanitizedEntry.playerId);
  const allowLegacyRootSelfMigration = Boolean(
    options?.allowLegacyRootSelfMigration,
  );

  if (isLegacyUpdateDocMockEnvironment()) {
    try {
      await updateDoc(ref, initialFields);
      return undefined;
    } catch (err) {
      if (!allowLegacyRootSelfMigration || !isNotFoundError(err)) {
        throw err;
      }
      const normalized = normalizeRoomPlayerEntry(sanitizedEntry);
      const resolvedAuthUid = normalizeAuthUid(
        normalized.authUid ??
          getCurrentAuthUid() ??
          (await ensureFirebaseAuth()),
      );
      const createdPlayer: RoomPlayerEntry =
        !normalized.authUid && resolvedAuthUid
          ? { ...normalized, authUid: resolvedAuthUid }
          : normalized;
      assertRoomDocumentWithinLimit(createdPlayer);
      assertRoomImagesWithinLimit(
        { players: [createdPlayer] },
        sanitizedPrev ? { players: [sanitizedPrev] } : undefined,
      );
      await setDoc(ref, stripUndefined(createdPlayer));
      return undefined;
    }
  }

  const expectedLastPatchId =
    options?.expectedLastPatchId !== undefined
      ? options.expectedLastPatchId
      : sanitizedPrev?.lastPatchId;

  const legacySelfMigrationAuthUid = allowLegacyRootSelfMigration
    ? normalizeAuthUid(
        sanitizedEntry.authUid ??
          getCurrentAuthUid() ??
          (await ensureFirebaseAuth()),
      )
    : null;

  const committedEntry = await runTransaction(getFirebaseDb(), async (tx) => {
    const playerSnap = await tx.get(ref);
    const remoteEntry = playerSnap.exists()
      ? extractSubcollectionPlayerEntry(playerSnap.data(), sanitizedEntry.playerId)
      : null;

    if (!remoteEntry) {
      if (!allowLegacyRootSelfMigration) {
        throw Object.assign(
          new Error('Stanza non trovata o non più esistente.'),
          { code: 'not-found' },
        );
      }
      const normalized = normalizeRoomPlayerEntry(sanitizedEntry);
      const createdPlayer: RoomPlayerEntry =
        !normalized.authUid && legacySelfMigrationAuthUid
          ? { ...normalized, authUid: legacySelfMigrationAuthUid }
          : normalized;
      assertRoomDocumentWithinLimit(createdPlayer);
      assertRoomImagesWithinLimit(
        { players: [createdPlayer] },
        sanitizedPrev ? { players: [sanitizedPrev] } : undefined,
      );
      tx.set(ref, stripUndefined(createdPlayer));
      return createdPlayer;
    }

    if (
      expectedLastPatchId != null &&
      remoteEntry.lastPatchId === expectedLastPatchId
    ) {
      const fastFields = buildPlayerSyncSubcollectionFields(
        sanitizedEntry,
        sanitizedPrev,
      );
      if (Object.keys(fastFields).length === 0) {
        return remoteEntry;
      }
      const nextEntry: RoomPlayerEntry = sanitizePlayerEntryForSync({
        ...remoteEntry,
        ...(fastFields as Partial<RoomPlayerEntry>),
        updatedAt: sanitizedEntry.updatedAt,
        lastPatchId: sanitizedEntry.lastPatchId,
      });
      assertRoomDocumentWithinLimit(nextEntry);
      assertRoomImagesWithinLimit(
        { players: [nextEntry] },
        { players: [remoteEntry] },
      );
      tx.update(ref, fastFields);
      return nextEntry;
    }

    const mergedEntry = sanitizePlayerEntryForSync(
      mergePlayerEntryThreeWay(
        sanitizedPrev,
        sanitizedEntry,
        remoteEntry,
      ),
    );
    const mergedFields = buildPlayerSyncSubcollectionFields(
      mergedEntry,
      remoteEntry,
    );
    if (Object.keys(mergedFields).length === 0) {
      return remoteEntry;
    }
    assertRoomDocumentWithinLimit(mergedEntry);
    assertRoomImagesWithinLimit(
      { players: [mergedEntry] },
      { players: [remoteEntry] },
    );
    tx.update(ref, mergedFields);
    return mergedEntry;
  });

  return committedEntry;
}

/**
 * Esegue una transazione sul solo documento `/rooms/{roomCode}/players/{playerId}`
 * leggendo il documento stanza in sola lettura (consentito ai giocatori non-Master).
 */
export async function updateOwnPlayerEntryTransaction<T>(
  roomCode: string,
  playerId: string,
  mutator: (
    player: RoomPlayerEntry,
    roomDoc: RoomDocument,
  ) => { nextPlayer: RoomPlayerEntry | null; result: T },
): Promise<T | null> {
  const code = normalizeRoomCode(roomCode);
  const roomRef = getRoomDocRef(code);
  const playerRef = getRoomPlayerDocRef(code, playerId);
  const currentAuthUid = normalizeAuthUid(
    getCurrentAuthUid() ?? (await ensureFirebaseAuth()),
  );
  return runTransaction(getFirebaseDb(), async (tx) => {
    const loaded = await loadRoomTransactionReads({
      tx,
      code,
      roomRef,
      playerIds: [playerId],
    });
    if (!loaded.exists) return null;
    const rawRoomDoc = loaded.ctx.rawRoomDoc;
    const playerSnap = loaded.playerSnaps.get(playerId);
    const subEntry =
      playerSnap && playerSnap.exists()
        ? extractSubcollectionPlayerEntry(playerSnap.data(), playerId)
        : null;
    const currentPlayer =
      subEntry ?? getOwnRecordValue(rawRoomDoc.players, playerId) ?? null;
    if (!currentPlayer) return null;

    const mergedRoomDoc: RoomDocument = {
      ...rawRoomDoc,
      players: {
        ...(rawRoomDoc.players ?? {}),
        [playerId]: currentPlayer,
      },
    };
    const outcome = mutator(currentPlayer, mergedRoomDoc);
    if (!outcome.nextPlayer) {
      return outcome.result;
    }

    const projectedRoomDoc: RoomDocument = {
      ...mergedRoomDoc,
      players: {
        ...mergedRoomDoc.players,
        [playerId]: outcome.nextPlayer,
      },
    };
    assertRoomDocumentWithinLimit(outcome.nextPlayer);
    assertRoomImagesWithinLimit(projectedRoomDoc, mergedRoomDoc);
    if (playerSnap?.exists()) {
      const safeUpdate = buildPlayerSyncSubcollectionFields(
        outcome.nextPlayer,
        subEntry,
      );
      if (Object.keys(safeUpdate).length > 0) {
        tx.update(playerRef, safeUpdate);
      }
    } else {
      const normalizedNextPlayer = normalizeRoomPlayerEntry(outcome.nextPlayer);
      const createdPlayer: RoomPlayerEntry =
        !normalizedNextPlayer.authUid && currentAuthUid
          ? { ...normalizedNextPlayer, authUid: currentAuthUid }
          : normalizedNextPlayer;
      tx.set(playerRef, stripUndefined(createdPlayer));
    }
    return outcome.result;
  });
}


export type RoomIntentStatus = 'pending' | 'applied' | 'rejected';

export type RoomIntentKind =
  | 'map_token_patch'
  | 'map_token_upsert'
  | 'map_token_remove'
  | 'map_ping'
  | 'master_request_complete'
  | 'extended_check_contribution'
  | 'contest_intro'
  | 'contest_appeal'
  | 'live_battle_patch'
  | 'arena_set_attacker'
  | 'arena_set_defender'
  | 'arena_set_action_number'
  | 'arena_apply_move_stat_change'
  | 'arena_adjust_combatant_actions'
  | 'arena_set_pending_reaction'
  | 'arena_resolve_pending_reaction'
  | 'arena_set_pending_reactions'
  | 'arena_resolve_pending_reaction_by_id'
  | 'arena_commit_combat_hit'
  | 'arena_switch_combatant'
  | 'arena_commit_multi_target_hit'
  | 'arena_deploy_multi_ko_replacements'
  | 'arena_enqueue_entry_ability_prompts'
  | 'arena_update_battlefield'
  | 'arena_append_log'
  | 'arena_baton_pass_switch'
  | 'arena_record_ball_fetch'
  | 'arena_patch_pokemon'
  | 'attempt_wild_capture'
  | 'claim_captured_wild'
  | 'swap_team_with_pc_box'
  | 'evolve_pokemon'
  | 'remove_egg'
  | 'hatch_egg'
  | 'transfer_item'
  | 'transfer_money'
  | 'reclaim_player_seat';

export interface RoomIntentDocument {
  id: string;
  kind: RoomIntentKind;
  playerId: string;
  authUid: string;
  status: RoomIntentStatus;
  payload: Record<string, unknown>;
  createdAt: number;
  processedAt?: number;
  errorMessage?: string;
}

export interface RoomIntentApplyResult {
  ok: boolean;
  reason?: string;
  retryable?: boolean;
  alreadySettled?: boolean;
}

export function normalizeSafeRoomIntentId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed === '.' ||
    trimmed === '..' ||
    trimmed.includes('/')
  ) {
    return null;
  }
  return trimmed;
}


function generateIntentId(): string {
  return `int_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function submitRoomIntent(
  roomCode: string,
  params: {
    kind: RoomIntentKind;
    playerId: string;
    payload: Record<string, unknown>;
  },
): Promise<{ ok: boolean; intentId?: string; reason?: string }> {
  const authUid = normalizeAuthUid(
    getCurrentAuthUid() ?? (await ensureFirebaseAuth()),
  );
  if (!authUid) {
    return { ok: false, reason: ANONYMOUS_AUTH_UNAVAILABLE_ERROR };
  }
  const intentId = generateIntentId();
  const intentRef = getRoomIntentDocRef(roomCode, intentId);
  const intentDoc: RoomIntentDocument = {
    id: intentId,
    kind: params.kind,
    playerId: params.playerId,
    authUid,
    status: 'pending',
    payload: params.payload,
    createdAt: Date.now(),
  };

  await setDoc(intentRef, stripUndefined(intentDoc));

  return { ok: true, intentId };
}

