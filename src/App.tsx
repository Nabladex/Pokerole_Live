import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Backpack,
  BellRing,
  CheckCircle2,
  Dices,
  Heart,
  Moon,
  PlusCircle,
  ShieldCheck,
  Trash2,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import {
  applyItemToPokemon,
  getInventoryCount,
  normalizeTrainer,
} from './engine';
import { D6SuccessIcon, PokeballIcon } from './components/icons';
import { Navbar } from './components/Navbar';
import { PrivacyDialog } from './components/PrivacyDialog';
import { WelcomeRoleScreen } from './components/WelcomeRoleScreen';
import { useGameData, type GameData } from './hooks/useGameData';
import { isMasterRequestPendingFor } from './services/roomHelpers';
import { useGameStore } from './store/useGameStore';
import { useRoomStore } from './store/useRoomStore';
import type {
  GroupRestMode,
  MasterActionRequest,
  MasterItemOrRestRequest,
  MasterSkillCheckRequest,
} from './types';

const ArenaTab = lazy(() =>
  import('./components/ArenaTab').then((m) => ({ default: m.ArenaTab })),
);
const ContestView = lazy(() =>
  import('./components/ContestView').then((m) => ({ default: m.ContestView })),
);
const MasterTab = lazy(() =>
  import('./components/MasterTab').then((m) => ({ default: m.MasterTab })),
);
const TeamTab = lazy(() =>
  import('./components/TeamTab').then((m) => ({ default: m.TeamTab })),
);
const SkillCheckDialog = lazy(() =>
  import('./components/SkillCheckDialog').then((m) => ({
    default: m.SkillCheckDialog,
  })),
);

function ViewFallback() {
  return (
    <div className="pr-card flex min-h-[30dvh] flex-col items-center justify-center gap-2.5 py-10 text-[var(--pr-text-muted)]">
      <PokeballIcon
        size={28}
        className="animate-pulse text-[var(--pr-accent-crimson)]"
      />
      <span className="text-xs font-medium">Caricamento vista...</span>
    </div>
  );
}

function describeMasterRequest(req: MasterActionRequest): string {
  const subj = req.subject === 'trainer' ? 'Allenatore' : 'Pokémon';
  if (req.kind === 'skill_check') {
    return `Prova abilità (${subj})${req.opposed ? ' • Contrapposta' : ''}`;
  }
  if (req.kind === 'arena_reaction') {
    const map = {
      dodge: 'Schivata',
      clash: 'Contrasto',
      reaction: 'Reazione',
      arena_action: 'Azione in Arena',
    } as const;
    return `${map[req.reaction]} (${subj})`;
  }
  if (req.kind === 'item_or_rest') {
    const map = {
      item: 'Usa Oggetto',
      heal: 'Cura',
      rest: 'Riposo',
    } as const;
    return `${map[req.action]} (${subj})`;
  }
  return `${req.action === 'deploy' ? 'Schiera Pokémon' : 'Cambia Pokémon'} (${subj})`;
}

interface MasterItemRestDialogProps {
  open: boolean;
  request: MasterItemOrRestRequest | null;
  data: GameData | null;
  isLive: boolean;
  onClose: () => void;
  onComplete: (outcome: string) => void;
}

function MasterItemRestDialog({
  open,
  request,
  data,
  isLive,
  onClose,
  onComplete,
}: MasterItemRestDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const rawTrainer = useGameStore((s) => s.trainer);
  const team = useGameStore((s) => s.team);
  const selectedTeamId = useGameStore((s) => s.selectedTeamId);
  const defenseMode = useGameStore((s) => s.defenseMode);
  const updateTrainer = useGameStore((s) => s.updateTrainer);
  const updatePokemon = useGameStore((s) => s.updatePokemon);
  const applyLocalPartyRest = useGameStore((s) => s.applyLocalPartyRest);
  const appendCombatLog = useGameStore((s) => s.appendCombatLog);
  const roomDoc = useRoomStore((s) => s.roomDoc);
  const appendRoomLog = useRoomStore((s) => s.appendRoomLog);

  const activeDefenseMode =
    isLive && roomDoc ? roomDoc.defenseMode : defenseMode;
  const trainer = useMemo(() => normalizeTrainer(rawTrainer), [rawTrainer]);

  const requestItemId = request?.itemId;
  const usableItems = useMemo(() => {
    if (!data) return [];
    const list = data.items.filter(
      (it) =>
        it.category === 'healing' ||
        it.category === 'status' ||
        it.category === 'berry' ||
        (requestItemId && it.id === requestItemId),
    );
    return list.sort((a, b) => {
      if (requestItemId && a.id === requestItemId) return -1;
      if (requestItemId && b.id === requestItemId) return 1;
      const qtyA = getInventoryCount(trainer, a.id);
      const qtyB = getInventoryCount(trainer, b.id);
      if (qtyA > 0 && qtyB === 0) return -1;
      if (qtyB > 0 && qtyA === 0) return 1;
      return a.nameIt.localeCompare(b.nameIt, 'it');
    });
  }, [data, trainer, requestItemId]);

  const [targetPokemonId, setTargetPokemonId] = useState<string>('');
  const [selectedItemId, setSelectedItemId] = useState<string>('');
  const [consumeFromBag, setConsumeFromBag] = useState<boolean>(true);
  const [restMode, setRestMode] = useState<GroupRestMode>('camp');
  const [consumeFood, setConsumeFood] = useState<boolean>(true);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [lastInitReqId, setLastInitReqId] = useState<string | null>(null);

  const activeInitKey = open && request ? request.id : null;
  if (activeInitKey && request && lastInitReqId !== activeInitKey) {
    setLastInitReqId(activeInitKey);
    setFeedbackMsg(null);
    const defaultPkmn =
      team.find((p) => p.instanceId === selectedTeamId)?.instanceId ??
      team[0]?.instanceId ??
      '';
    setTargetPokemonId(defaultPkmn);

    if (request.itemId && data?.itemsMap[request.itemId]) {
      setSelectedItemId(request.itemId);
      setConsumeFromBag(getInventoryCount(trainer, request.itemId) > 0);
    } else {
      const firstOwned = usableItems.find(
        (it) => getInventoryCount(trainer, it.id) > 0,
      );
      const fallback = firstOwned ?? usableItems[0];
      setSelectedItemId(fallback?.id ?? '');
      setConsumeFromBag(Boolean(firstOwned));
    }
  } else if (!activeInitKey && lastInitReqId !== null) {
    setLastInitReqId(null);
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const selectedItem = selectedItemId ? data?.itemsMap[selectedItemId] : undefined;
  const ownedQty = selectedItem ? getInventoryCount(trainer, selectedItem.id) : 0;
  const targetPokemon =
    team.find((p) => p.instanceId === targetPokemonId) ?? team[0] ?? null;

  const logEvent = (text: string) => {
    if (isLive) {
      void appendRoomLog('info', text);
    } else {
      appendCombatLog('info', text);
    }
  };

  const handleApplyItem = () => {
    if (!data || !selectedItem || !targetPokemon) return;
    const sp = data.speciesMap[targetPokemon.speciesId];
    if (!sp) return;
    const shouldConsume = consumeFromBag && ownedQty > 0;
    const res = applyItemToPokemon(
      trainer,
      targetPokemon,
      sp,
      selectedItem,
      activeDefenseMode,
      { inBattle: false, consumeFromBag: shouldConsume },
    );
    if (!res.ok) {
      setFeedbackMsg(res.messageIt);
      return;
    }
    if (shouldConsume) {
      updateTrainer({ inventory: res.updatedTrainer.inventory });
    }
    updatePokemon(targetPokemon.instanceId, res.updatedPokemon);
    logEvent(res.messageIt);
    onComplete(res.messageIt);
  };

  const handleApplyRest = () => {
    if (!data) return;
    const res = applyLocalPartyRest(data.speciesMap, {
      mode: restMode,
      consumeFood: restMode === 'camp' ? consumeFood : false,
    });
    logEvent(res.summaryText);
    onComplete(res.summaryText);
  };

  const isRest = request?.action === 'rest';
  const headingLabel = isRest
    ? 'Riposo richiesto dal Master'
    : request?.action === 'heal'
      ? 'Cura richiesta dal Master'
      : 'Uso Oggetto richiesto dal Master';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      className="pr-dialog max-h-[90dvh] w-[min(95vw,32rem)] overflow-y-auto"
    >
      <div className="pr-sheet-header">
        <div className="flex items-center gap-2">
          {isRest ? (
            <Moon
              className="h-5 w-5 shrink-0 text-[var(--pr-accent-violet)]"
              aria-hidden="true"
            />
          ) : request?.action === 'heal' ? (
            <Heart
              className="h-5 w-5 shrink-0 text-[var(--pr-accent-emerald)]"
              aria-hidden="true"
            />
          ) : (
            <Backpack
              className="h-5 w-5 shrink-0 text-[var(--pr-accent-gold)]"
              aria-hidden="true"
            />
          )}
          <h2 id={titleId} className="font-display text-base font-bold text-[var(--pr-text)]">
            {headingLabel}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Chiudi richiesta oggetto o riposo"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-4 p-4 text-xs">
        {request?.reason.trim() && (
          <div
            className="rounded-xl border px-3 py-2 text-[var(--pr-text)]"
            style={{
              borderColor:
                'color-mix(in oklab, var(--pr-accent-gold) 48%, var(--pr-border))',
              backgroundColor:
                'color-mix(in oklab, var(--pr-accent-gold) 12%, var(--pr-surface-inset))',
            }}
          >
            <span className="font-bold">Nota del Master:</span>{' '}
            {request.reason.trim()}
          </div>
        )}

        {isRest ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={restMode === 'camp'}
                onClick={() => setRestMode('camp')}
                className="min-h-11 rounded-xl border px-3 py-2 font-bold text-[var(--pr-text)] transition-colors"
                style={
                  restMode === 'camp'
                    ? {
                        borderColor: 'var(--pr-accent-violet)',
                        backgroundColor:
                          'color-mix(in oklab, var(--pr-accent-violet) 16%, var(--pr-surface))',
                      }
                    : {
                        borderColor: 'var(--pr-border-strong)',
                        backgroundColor: 'var(--pr-surface-inset)',
                      }
                }
              >
                Riposo al Campo
              </button>
              <button
                type="button"
                aria-pressed={restMode === 'pokecenter'}
                onClick={() => setRestMode('pokecenter')}
                className="min-h-11 rounded-xl border px-3 py-2 font-bold text-[var(--pr-text)] transition-colors"
                style={
                  restMode === 'pokecenter'
                    ? {
                        borderColor: 'var(--pr-accent-emerald)',
                        backgroundColor:
                          'color-mix(in oklab, var(--pr-accent-emerald) 16%, var(--pr-surface))',
                      }
                    : {
                        borderColor: 'var(--pr-border-strong)',
                        backgroundColor: 'var(--pr-surface-inset)',
                      }
                }
              >
                Centro Pokémon
              </button>
            </div>

            {restMode === 'camp' && (
              <label className="flex items-center gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-2 text-[var(--pr-text)]">
                <input
                  type="checkbox"
                  checked={consumeFood}
                  onChange={(e) => setConsumeFood(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--pr-accent-violet)]"
                />
                <span>Consuma razioni dallo Zaino (se disponibili)</span>
              </label>
            )}

            <button
              type="button"
              onClick={handleApplyRest}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold text-white transition-opacity hover:opacity-95"
              style={{ backgroundColor: 'var(--pr-accent-emerald)' }}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Esegui {restMode === 'camp' ? 'Riposo al Campo' : 'Cura al Centro Pokémon'}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {team.length > 0 ? (
              <>
                <div>
                  <label
                    htmlFor="mreq-item-pkmn"
                    className="mb-1 block font-semibold text-[var(--pr-text-muted)]"
                  >
                    Pokémon bersaglio
                  </label>
                  <select
                    id="mreq-item-pkmn"
                    value={targetPokemon?.instanceId ?? ''}
                    onChange={(e) => setTargetPokemonId(e.target.value)}
                    className="pr-input"
                  >
                    {team.map((p) => (
                      <option key={p.instanceId} value={p.instanceId}>
                        {p.nickname} (PS {p.currentHp})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="mreq-item-select"
                    className="mb-1 block font-semibold text-[var(--pr-text-muted)]"
                  >
                    Oggetto / Cura
                  </label>
                  <select
                    id="mreq-item-select"
                    value={selectedItemId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedItemId(nextId);
                      setConsumeFromBag(getInventoryCount(trainer, nextId) > 0);
                      setFeedbackMsg(null);
                    }}
                    className="pr-input"
                  >
                    {usableItems.map((it) => {
                      const qty = getInventoryCount(trainer, it.id);
                      return (
                        <option key={it.id} value={it.id}>
                          {it.nameIt} {qty > 0 ? `(×${qty} nello Zaino)` : '(non in Zaino)'}
                        </option>
                      );
                    })}
                  </select>
                  {selectedItem && (
                    <p className="mt-1 text-[11px] text-[var(--pr-text-muted)]">
                      {selectedItem.effectIt}
                    </p>
                  )}
                </div>

                {ownedQty > 0 && (
                  <label className="flex items-center gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-2 text-[var(--pr-text)]">
                    <input
                      type="checkbox"
                      checked={consumeFromBag}
                      onChange={(e) => setConsumeFromBag(e.target.checked)}
                      className="h-4 w-4 rounded accent-[var(--pr-accent-gold)]"
                    />
                    <span>Scala 1 unità dallo Zaino (disponibili: {ownedQty})</span>
                  </label>
                )}

                {feedbackMsg && (
                  <p
                    className="rounded-lg border px-3 py-2 text-[var(--pr-text)]"
                    style={{
                      borderColor:
                        'color-mix(in oklab, var(--pr-accent-gold) 48%, var(--pr-border))',
                      backgroundColor:
                        'color-mix(in oklab, var(--pr-accent-gold) 12%, var(--pr-surface-inset))',
                    }}
                  >
                    {feedbackMsg}
                  </p>
                )}

                <button
                  type="button"
                  disabled={!selectedItem || !targetPokemon}
                  onClick={handleApplyItem}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold text-white transition-opacity hover:opacity-95 disabled:opacity-40"
                  style={{ backgroundColor: 'var(--pr-accent-emerald)' }}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Usa {selectedItem?.nameIt ?? 'Oggetto'} su {targetPokemon?.nickname ?? 'Pokémon'}
                </button>
              </>
            ) : (
              <p className="text-[var(--pr-text-muted)]">
                Nessun Pokémon in squadra su cui applicare un oggetto.
              </p>
            )}

            <button
              type="button"
              onClick={() => {
                onComplete(
                  `${request?.action === 'heal' ? 'Cura' : 'Oggetto'} confermata${selectedItem ? ` (${selectedItem.nameIt})` : ''}`,
                );
              }}
              className="min-h-10 w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
            >
              Conferma senza consumare oggetti
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}

export function App() {
  const storedTab = useGameStore((s) => s.activeTab);
  const uiRole = useGameStore((s) => s.uiRole);
  const setUiRole = useGameStore((s) => s.setUiRole);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const activeMasterRequest = useGameStore((s) => s.activeMasterRequest);
  const completeMasterRequest = useGameStore((s) => s.completeMasterRequest);
  const trainerName = useGameStore((s) => s.trainer.name);
  const localExtendedCheck = useGameStore((s) => s.extendedCheck);
  const advanceLocalExtendedCheckRound = useGameStore(
    (s) => s.advanceLocalExtendedCheckRound,
  );
  const closeLocalExtendedCheck = useGameStore(
    (s) => s.closeLocalExtendedCheck,
  );
  const clearLocalExtendedCheck = useGameStore(
    (s) => s.clearLocalExtendedCheck,
  );

  const roomCode = useRoomStore((s) => s.roomCode);
  const roomStatus = useRoomStore((s) => s.status);
  const roomRole = useRoomStore((s) => s.role);
  const roomDoc = useRoomStore((s) => s.roomDoc);
  const playerId = useRoomStore((s) => s.playerId);
  const completeRoomMasterRequest = useRoomStore(
    (s) => s.completeRoomMasterRequest,
  );
  const advanceRoomExtendedCheckRound = useRoomStore(
    (s) => s.advanceRoomExtendedCheckRound,
  );
  const closeRoomExtendedCheck = useRoomStore((s) => s.closeRoomExtendedCheck);
  const clearRoomExtendedCheck = useRoomStore((s) => s.clearRoomExtendedCheck);

  const { data, loading, error } = useGameData();

  const isRoleLockedLive = roomStatus === 'connected';
  const expectedLiveRole: 'player' | 'master' =
    roomRole === 'master' ? 'master' : 'player';
  const effectiveUiRole: 'player' | 'master' | null = isRoleLockedLive
    ? expectedLiveRole
    : uiRole;
  const activeTab =
    effectiveUiRole === 'player' && storedTab === 'master' ? 'team' : storedTab;

  const isLive = Boolean(
    roomCode &&
      roomDoc &&
      (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const isLocalMaster = isRoleLockedLive
    ? expectedLiveRole === 'master'
    : uiRole === 'master' || (isLive && roomRole === 'master');
  const isLocalPlayer = effectiveUiRole !== null && !isLocalMaster;
  const activeExtendedCheck = isLive
    ? (roomDoc?.extendedCheck ?? null)
    : localExtendedCheck;
  const canManageExtendedCheck = isLocalMaster || !isLive;
  const isRequestPending =
    isLocalPlayer && isMasterRequestPendingFor(activeMasterRequest, playerId);

  const [dismissedRequestId, setDismissedRequestId] = useState<string | null>(
    null,
  );
  const [locallyCompletedRequestId, setLocallyCompletedRequestId] = useState<
    string | null
  >(null);
  const [skillRequestOpen, setSkillRequestOpen] = useState(false);
  const [extendedDialogOpen, setExtendedDialogOpen] = useState(false);
  const [extendedDialogToken, setExtendedDialogToken] = useState(0);
  const [skillRequestSnapshot, setSkillRequestSnapshot] =
    useState<MasterSkillCheckRequest | null>(null);
  const [itemRestOpen, setItemRestOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [arenaFocusToken, setArenaFocusToken] = useState(0);
  const [lastHandledRequestId, setLastHandledRequestId] = useState<string | null>(
    null,
  );
  const [pendingArenaRedirectId, setPendingArenaRedirectId] = useState<
    string | null
  >(null);

  const isEffectivePending =
    isRequestPending &&
    activeMasterRequest !== null &&
    locallyCompletedRequestId !== activeMasterRequest.id;

  useEffect(() => {
    void useRoomStore.getState().reconnectSavedRoom();

    const handleOnline = () => {
      useRoomStore.getState().setOnlineStatus(true);
    };
    const handleOffline = () => {
      useRoomStore.getState().setOnlineStatus(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (pendingArenaRedirectId) {
      setActiveTab('arena');
    }
  }, [pendingArenaRedirectId, setActiveTab]);

  useEffect(() => {
    if (roomStatus !== 'connected') return;
    if (uiRole !== expectedLiveRole) {
      setUiRole(expectedLiveRole);
    }
    if (expectedLiveRole === 'player' && storedTab === 'master') {
      setActiveTab('team');
    }
  }, [roomStatus, expectedLiveRole, uiRole, storedTab, setUiRole, setActiveTab]);

  const openRequestUi = (req: MasterActionRequest) => {
    if (req.kind === 'skill_check') {
      setSkillRequestSnapshot(req);
      setSkillRequestOpen(true);
      return;
    }
    if (req.kind === 'item_or_rest') {
      setItemRestOpen(true);
      return;
    }
    setActiveTab('arena');
    setArenaFocusToken((t) => t + 1);
  };

  if (!activeMasterRequest) {
    if (
      lastHandledRequestId !== null ||
      dismissedRequestId !== null ||
      locallyCompletedRequestId !== null ||
      itemRestOpen ||
      pendingArenaRedirectId !== null
    ) {
      setLastHandledRequestId(null);
      setDismissedRequestId(null);
      setLocallyCompletedRequestId(null);
      setItemRestOpen(false);
      setPendingArenaRedirectId(null);
    }
  } else if (
    isEffectivePending &&
    dismissedRequestId !== activeMasterRequest.id &&
    lastHandledRequestId !== activeMasterRequest.id
  ) {
    setLastHandledRequestId(activeMasterRequest.id);
    if (activeMasterRequest.kind === 'skill_check') {
      setSkillRequestSnapshot(activeMasterRequest);
      setSkillRequestOpen(true);
    } else if (activeMasterRequest.kind === 'item_or_rest') {
      setItemRestOpen(true);
    } else {
      setPendingArenaRedirectId(activeMasterRequest.id);
      setArenaFocusToken((t) => t + 1);
    }
  }

  const handleCompleteMasterRequest = (outcome: string) => {
    if (
      !activeMasterRequest ||
      !isMasterRequestPendingFor(activeMasterRequest, playerId)
    ) {
      return;
    }
    const cleanOutcome = outcome.trim() || 'Completata';
    setLocallyCompletedRequestId(activeMasterRequest.id);
    setDismissedRequestId(null);
    if (activeMasterRequest.kind === 'item_or_rest') {
      setItemRestOpen(false);
    }
    if (isLive) {
      void completeRoomMasterRequest(cleanOutcome);
    } else {
      completeMasterRequest(
        playerId,
        trainerName.trim() || 'Allenatore',
        cleanOutcome,
      );
    }
  };

  const handleDismissCurrentRequest = () => {
    if (activeMasterRequest && isEffectivePending) {
      setDismissedRequestId(activeMasterRequest.id);
    }
  };

  const pendingArenaRequest =
    isEffectivePending &&
    activeMasterRequest &&
    dismissedRequestId !== activeMasterRequest.id &&
    (activeMasterRequest.kind === 'arena_reaction' ||
      activeMasterRequest.kind === 'switch_pokemon')
      ? activeMasterRequest
      : null;

  const showReopenBanner =
    isEffectivePending &&
    activeMasterRequest !== null &&
    (dismissedRequestId === activeMasterRequest.id ||
      (activeMasterRequest.kind === 'skill_check' && !skillRequestOpen) ||
      (activeMasterRequest.kind === 'item_or_rest' && !itemRestOpen) ||
      ((activeMasterRequest.kind === 'arena_reaction' ||
        activeMasterRequest.kind === 'switch_pokemon') &&
        activeTab !== 'arena'));

  return (
    <div className="pr-app-shell flex flex-col overflow-x-clip">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[var(--pr-accent-gold)] focus:px-3 focus:py-2 focus:text-sm focus:font-bold focus:text-slate-950"
      >
        Vai al contenuto principale
      </a>

      <Navbar data={data} />

      {showReopenBanner && activeMasterRequest && (
        <div
          role="status"
          aria-live="polite"
          className="border-b px-3 py-2 text-xs text-[var(--pr-text)]"
          style={{
            borderColor:
              'color-mix(in oklab, var(--pr-accent-gold) 48%, var(--pr-border))',
            backgroundColor:
              'color-mix(in oklab, var(--pr-accent-gold) 14%, var(--pr-surface))',
          }}
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <BellRing
                className="h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
                aria-hidden="true"
              />
              <span className="truncate font-bold">
                Richiesta Master: {describeMasterRequest(activeMasterRequest)}
              </span>
              {activeMasterRequest.reason.trim() && (
                <span className="hidden truncate text-[var(--pr-text-muted)] sm:inline">
                  — {activeMasterRequest.reason.trim()}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setDismissedRequestId(null);
                openRequestUi(activeMasterRequest);
              }}
              className="min-h-8 shrink-0 rounded-lg px-3 py-1 text-xs font-extrabold text-slate-950 transition-opacity hover:opacity-90"
              style={{ backgroundColor: 'var(--pr-accent-gold)' }}
            >
              Riapri
            </button>
          </div>
        </div>
      )}

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-7xl flex-1 px-3 py-5 sm:px-4 sm:py-6"
      >
        {loading && (
          <div className="flex min-h-[40dvh] flex-col items-center justify-center gap-3 text-[var(--pr-text-muted)]">
            <PokeballIcon
              size={34}
              className="animate-pulse text-[var(--pr-accent-crimson)]"
            />
            <p className="text-sm font-medium">
              Caricamento dati ufficiali Pokérole 3.0...
            </p>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mx-auto max-w-xl rounded-xl border p-5 text-sm text-[var(--pr-text)]"
            style={{
              borderColor:
                'color-mix(in oklab, var(--pr-accent-crimson) 48%, var(--pr-border))',
              backgroundColor:
                'color-mix(in oklab, var(--pr-accent-crimson) 12%, var(--pr-surface))',
            }}
          >
            <div className="flex items-center gap-2 font-bold text-[var(--pr-accent-crimson)]">
              <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Errore nel caricamento del database Pokérole</span>
            </div>
            <p className="mt-2 text-xs text-[var(--pr-text-muted)]">{error}</p>
          </div>
        )}

        {data && effectiveUiRole === null && <WelcomeRoleScreen />}

        {data && effectiveUiRole !== null && (
          <>
            {activeExtendedCheck && (
              <section
                aria-label="Prova Estesa di Gruppo"
                className="pr-card-editorial mb-4 text-xs"
                style={
                  activeExtendedCheck.status === 'succeeded'
                    ? {
                        borderColor:
                          'color-mix(in oklab, var(--pr-accent-emerald) 55%, var(--pr-border))',
                        backgroundColor:
                          'color-mix(in oklab, var(--pr-accent-emerald) 10%, var(--pr-surface))',
                      }
                    : activeExtendedCheck.status === 'failed'
                      ? {
                          borderColor:
                            'color-mix(in oklab, var(--pr-accent-crimson) 55%, var(--pr-border))',
                          backgroundColor:
                            'color-mix(in oklab, var(--pr-accent-crimson) 10%, var(--pr-surface))',
                        }
                      : {
                          borderColor:
                            'color-mix(in oklab, var(--pr-accent-gold) 48%, var(--pr-border))',
                        }
                }
              >
                {(() => {
                  const pct = Math.min(
                    100,
                    Math.round(
                      (activeExtendedCheck.currentSuccesses /
                        Math.max(1, activeExtendedCheck.targetSuccesses)) *
                        100,
                    ),
                  );
                  const orderedContribs = [...activeExtendedCheck.contributions].reverse();
                  const recentContribs = orderedContribs.slice(0, 3);
                  const olderContribs = orderedContribs.slice(3);
                  return (
                    <div className="space-y-2.5 p-3.5 sm:p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <D6SuccessIcon
                              size={18}
                              className="shrink-0 text-[var(--pr-accent-gold)]"
                            />
                            <span className="font-display text-sm font-extrabold text-[var(--pr-text)]">
                              {activeExtendedCheck.title}
                            </span>
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold"
                              style={
                                activeExtendedCheck.status === 'active'
                                  ? {
                                      backgroundColor:
                                        'color-mix(in oklab, var(--pr-accent-emerald) 18%, transparent)',
                                      color:
                                        'color-mix(in oklab, var(--pr-accent-emerald) 78%, var(--pr-text))',
                                    }
                                  : activeExtendedCheck.status === 'succeeded'
                                    ? {
                                        backgroundColor:
                                          'color-mix(in oklab, var(--pr-accent-gold) 22%, transparent)',
                                        color:
                                          'color-mix(in oklab, var(--pr-accent-gold) 78%, var(--pr-text))',
                                      }
                                    : {
                                        backgroundColor:
                                          'color-mix(in oklab, var(--pr-accent-crimson) 20%, transparent)',
                                        color: 'var(--pr-accent-crimson)',
                                      }
                              }
                            >
                              {activeExtendedCheck.status === 'active' ? (
                                <>
                                  <span
                                    aria-hidden="true"
                                    className="h-1.5 w-1.5 rounded-full bg-[var(--pr-accent-emerald)] animate-pulse"
                                  />
                                  In corso
                                </>
                              ) : activeExtendedCheck.status === 'succeeded' ? (
                                <>
                                  <Trophy className="h-3 w-3" aria-hidden="true" />
                                  Riuscita
                                </>
                              ) : (
                                <>
                                  <XCircle className="h-3 w-3" aria-hidden="true" />
                                  Fallita
                                </>
                              )}
                            </span>
                            <span className="font-mono-num rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-text-muted)]">
                              Round {activeExtendedCheck.currentRound}
                              {activeExtendedCheck.maxRounds
                                ? ` / ${activeExtendedCheck.maxRounds}`
                                : ''}
                            </span>
                            {(activeExtendedCheck.suggestedAttribute ||
                              activeExtendedCheck.suggestedSkill) && (
                              <span
                                className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                                style={{
                                  borderColor:
                                    'color-mix(in oklab, var(--pr-accent-sky) 42%, var(--pr-border))',
                                  backgroundColor:
                                    'color-mix(in oklab, var(--pr-accent-sky) 12%, transparent)',
                                  color:
                                    'color-mix(in oklab, var(--pr-accent-sky) 76%, var(--pr-text))',
                                }}
                              >
                                Suggerito:{' '}
                                {[
                                  activeExtendedCheck.suggestedAttribute,
                                  activeExtendedCheck.suggestedSkill,
                                ]
                                  .filter(Boolean)
                                  .join(' + ')}
                              </span>
                            )}
                          </div>
                          {activeExtendedCheck.description && (
                            <p className="text-[11px] text-[var(--pr-text-muted)]">
                              {activeExtendedCheck.description}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {activeExtendedCheck.status === 'active' && (
                            <button
                              type="button"
                              onClick={() => {
                                setExtendedDialogToken((t) => t + 1);
                                setExtendedDialogOpen(true);
                              }}
                              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-extrabold text-slate-950 transition-opacity hover:opacity-90"
                              style={{ backgroundColor: 'var(--pr-accent-gold)' }}
                            >
                              <Dices className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Contribuisci alla Prova</span>
                            </button>
                          )}

                          {canManageExtendedCheck &&
                            activeExtendedCheck.status === 'active' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isLive) {
                                      void advanceRoomExtendedCheckRound();
                                    } else {
                                      advanceLocalExtendedCheckRound();
                                    }
                                  }}
                                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                                >
                                  <PlusCircle
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>+1 Round</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isLive) {
                                      void closeRoomExtendedCheck();
                                    } else {
                                      closeLocalExtendedCheck();
                                    }
                                  }}
                                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-crimson)] transition-colors hover:bg-[var(--pr-surface-hover)]"
                                  style={{
                                    borderColor:
                                      'color-mix(in oklab, var(--pr-accent-crimson) 45%, var(--pr-border))',
                                    backgroundColor:
                                      'color-mix(in oklab, var(--pr-accent-crimson) 12%, transparent)',
                                  }}
                                >
                                  <span>Chiudi</span>
                                </button>
                              </>
                            )}

                          {canManageExtendedCheck && (
                            <button
                              type="button"
                              onClick={() => {
                                if (isLive) {
                                  void clearRoomExtendedCheck();
                                } else {
                                  clearLocalExtendedCheck();
                                }
                              }}
                              title="Rimuovi barra Prova Estesa"
                              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span className="hidden sm:inline">Rimuovi barra</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Animated progress bar */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-semibold">
                          <span className="text-[var(--pr-text-muted)]">
                            Progresso di gruppo
                          </span>
                          <span
                            className="font-mono-num font-bold"
                            style={{
                              color:
                                'color-mix(in oklab, var(--pr-accent-gold) 78%, var(--pr-text))',
                            }}
                          >
                            {activeExtendedCheck.currentSuccesses} /{' '}
                            {activeExtendedCheck.targetSuccesses} successi ({pct}%)
                          </span>
                        </div>
                        <div
                          className="h-2.5 w-full overflow-hidden rounded-full border border-[var(--pr-border)] bg-[var(--pr-surface-inset)]"
                          role="progressbar"
                          aria-valuenow={activeExtendedCheck.currentSuccesses}
                          aria-valuemin={0}
                          aria-valuemax={activeExtendedCheck.targetSuccesses}
                          aria-label={`Progresso prova estesa: ${activeExtendedCheck.currentSuccesses} su ${activeExtendedCheck.targetSuccesses} successi`}
                        >
                          <div
                            className="h-full rounded-full transition-all duration-500 ease-out"
                            style={{
                              width: `${pct}%`,
                              backgroundColor:
                                activeExtendedCheck.status === 'succeeded'
                                  ? 'var(--pr-accent-emerald)'
                                  : activeExtendedCheck.status === 'failed'
                                    ? 'var(--pr-accent-crimson)'
                                    : 'var(--pr-accent-gold)',
                            }}
                          />
                        </div>
                      </div>

                      {/* Contributions list */}
                      {orderedContribs.length > 0 && (
                        <div className="space-y-1.5 border-t border-[var(--pr-border)] pt-2">
                          <ul className="flex flex-wrap gap-1.5">
                            {recentContribs.map((c) => (
                              <li
                                key={c.id}
                                className="rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[11px] text-[var(--pr-text)]"
                              >
                                <span className="font-semibold">{c.playerName}</span>{' '}
                                <span className="text-[var(--pr-text-muted)]">
                                  ({c.actorName})
                                </span>
                                :{' '}
                                <span
                                  className="font-mono-num font-bold"
                                  style={{
                                    color:
                                      'color-mix(in oklab, var(--pr-accent-emerald) 78%, var(--pr-text))',
                                  }}
                                >
                                  +{c.successes}
                                </span>{' '}
                                successi{' '}
                                <span className="text-[var(--pr-text-subtle)]">
                                  [R{c.round}]
                                </span>
                              </li>
                            ))}
                          </ul>
                          {olderContribs.length > 0 && (
                            <details className="text-[11px] text-[var(--pr-text-muted)]">
                              <summary
                                className="cursor-pointer font-semibold hover:underline"
                                style={{
                                  color:
                                    'color-mix(in oklab, var(--pr-accent-gold) 78%, var(--pr-text))',
                                }}
                              >
                                Mostra tutti i contributi ({orderedContribs.length})
                              </summary>
                              <ul className="mt-1.5 flex flex-wrap gap-1.5">
                                {olderContribs.map((c) => (
                                  <li
                                    key={c.id}
                                    className="rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[11px] text-[var(--pr-text-muted)]"
                                  >
                                    <span className="font-semibold text-[var(--pr-text)]">
                                      {c.playerName}
                                    </span>{' '}
                                    <span>({c.actorName})</span>:{' '}
                                    <span
                                      className="font-mono-num font-bold"
                                      style={{
                                        color:
                                          'color-mix(in oklab, var(--pr-accent-emerald) 78%, var(--pr-text))',
                                      }}
                                    >
                                      +{c.successes}
                                    </span>{' '}
                                    successi{' '}
                                    <span className="text-[var(--pr-text-subtle)]">
                                      [R{c.round}]
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </details>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </section>
            )}

            <div role="tabpanel" aria-labelledby={`tab-${activeTab}`}>
              <Suspense fallback={<ViewFallback />}>
                {activeTab === 'team' && <TeamTab data={data} />}
                {activeTab === 'arena' && (
                  <ArenaTab
                    data={data}
                    pendingArenaRequest={pendingArenaRequest}
                    arenaFocusToken={arenaFocusToken}
                    onCompleteMasterRequest={handleCompleteMasterRequest}
                    onDismissMasterRequest={handleDismissCurrentRequest}
                  />
                )}
                {activeTab === 'contest' && <ContestView data={data} />}
                {activeTab === 'master' && <MasterTab data={data} />}
              </Suspense>
            </div>
          </>
        )}
      </main>

      {(skillRequestOpen || extendedDialogOpen) && (
        <Suspense fallback={null}>
          <SkillCheckDialog
            open={skillRequestOpen || extendedDialogOpen}
            onClose={() => {
              setSkillRequestOpen(false);
              setExtendedDialogOpen(false);
              if (
                activeMasterRequest &&
                skillRequestSnapshot &&
                activeMasterRequest.id === skillRequestSnapshot.id &&
                isEffectivePending
              ) {
                setDismissedRequestId(activeMasterRequest.id);
              }
            }}
            data={data}
            masterRequest={extendedDialogOpen ? null : skillRequestSnapshot}
            masterRequestPending={Boolean(
              !extendedDialogOpen &&
                skillRequestSnapshot &&
                activeMasterRequest?.id === skillRequestSnapshot.id &&
                isEffectivePending,
            )}
            onCompleteMasterRequest={handleCompleteMasterRequest}
            initialMode={extendedDialogOpen ? 'extended' : 'standard'}
            extendedPrefillToken={extendedDialogToken}
            prefillAttribute={
              extendedDialogOpen
                ? activeExtendedCheck?.suggestedAttribute
                : undefined
            }
            prefillSkill={
              extendedDialogOpen
                ? activeExtendedCheck?.suggestedSkill
                : undefined
            }
          />
        </Suspense>
      )}

      <MasterItemRestDialog
        open={itemRestOpen}
        request={
          activeMasterRequest?.kind === 'item_or_rest'
            ? activeMasterRequest
            : null
        }
        data={data}
        isLive={isLive}
        onClose={() => {
          setItemRestOpen(false);
          if (
            activeMasterRequest?.kind === 'item_or_rest' &&
            isEffectivePending
          ) {
            setDismissedRequestId(activeMasterRequest.id);
          }
        }}
        onComplete={handleCompleteMasterRequest}
      />

      <PrivacyDialog
        open={privacyOpen}
        onClose={() => setPrivacyOpen(false)}
      />

      <footer className="border-t border-[var(--pr-border)] bg-[var(--pr-bg-elevated)] px-4 py-3 text-center text-xs text-[var(--pr-text-muted)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span>
            Pokérole 3.0 Companion GdR (<strong className="font-semibold text-[var(--pr-text)]">alpha-4.1.S</strong>) • Salvataggio automatico su localStorage •{' '}
            {roomCode && (roomStatus === 'connected' || roomStatus === 'reconnecting')
              ? `Stanza Live ${roomCode} (${roomStatus === 'connected' ? 'Connesso' : 'Riconnessione...'})`
              : 'Formule conformi al Corebook v3'}
          </span>
          <span aria-hidden="true">•</span>
          <button
            type="button"
            onClick={() => setPrivacyOpen(true)}
            className="inline-flex items-center gap-1 font-semibold underline-offset-2 transition-opacity hover:opacity-80 hover:underline"
            style={{
              color:
                'color-mix(in oklab, var(--pr-accent-sky) 80%, var(--pr-text))',
            }}
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Privacy &amp; Info</span>
          </button>
        </div>
      </footer>
    </div>
  );
}

export default App;
