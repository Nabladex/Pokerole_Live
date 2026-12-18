import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Backpack,
  BellRing,
  CheckCircle2,
  Heart,
  Loader2,
  Moon,
  X,
} from 'lucide-react';
import {
  applyItemToPokemon,
  getInventoryCount,
  normalizeTrainer,
} from './engine';
import { ArenaTab } from './components/ArenaTab';
import { MasterTab } from './components/MasterTab';
import { Navbar } from './components/Navbar';
import { SkillCheckDialog } from './components/SkillCheckDialog';
import { TeamTab } from './components/TeamTab';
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

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open || !request) return;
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
  }, [open, request?.id]);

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
      className="max-h-[90dvh] w-[min(95vw,32rem)] overflow-y-auto"
    >
      <div className="flex items-center justify-between border-b border-[#283142] bg-[#1c222e] px-4 py-3">
        <div className="flex items-center gap-2">
          {isRest ? (
            <Moon className="h-5 w-5 text-indigo-300" aria-hidden="true" />
          ) : request?.action === 'heal' ? (
            <Heart className="h-5 w-5 text-emerald-400" aria-hidden="true" />
          ) : (
            <Backpack className="h-5 w-5 text-amber-400" aria-hidden="true" />
          )}
          <h2 id={titleId} className="text-base font-bold text-slate-100">
            {headingLabel}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Chiudi richiesta oggetto o riposo"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#303a4f] bg-[#151922] text-slate-300 hover:bg-[#262f40] hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-4 p-4 text-xs">
        {request?.reason.trim() && (
          <div className="rounded-xl border border-amber-400/45 bg-amber-500/10 px-3 py-2 text-amber-100">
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
                className={`min-h-11 rounded-xl border px-3 py-2 font-bold transition-colors ${
                  restMode === 'camp'
                    ? 'border-indigo-400 bg-indigo-500/20 text-indigo-100'
                    : 'border-[#303a4f] bg-[#10141c] text-slate-300'
                }`}
              >
                Riposo al Campo
              </button>
              <button
                type="button"
                aria-pressed={restMode === 'pokecenter'}
                onClick={() => setRestMode('pokecenter')}
                className={`min-h-11 rounded-xl border px-3 py-2 font-bold transition-colors ${
                  restMode === 'pokecenter'
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                    : 'border-[#303a4f] bg-[#10141c] text-slate-300'
                }`}
              >
                Centro Pokémon
              </button>
            </div>

            {restMode === 'camp' && (
              <label className="flex items-center gap-2 rounded-lg border border-[#283142] bg-[#10141c] px-3 py-2 text-slate-200">
                <input
                  type="checkbox"
                  checked={consumeFood}
                  onChange={(e) => setConsumeFood(e.target.checked)}
                  className="h-4 w-4 rounded accent-indigo-400"
                />
                <span>Consuma razioni dallo Zaino (se disponibili)</span>
              </label>
            )}

            <button
              type="button"
              onClick={handleApplyRest}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-extrabold text-slate-950 hover:bg-emerald-400"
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
                    className="mb-1 block font-semibold text-slate-300"
                  >
                    Pokémon bersaglio
                  </label>
                  <select
                    id="mreq-item-pkmn"
                    value={targetPokemon?.instanceId ?? ''}
                    onChange={(e) => setTargetPokemonId(e.target.value)}
                    className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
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
                    className="mb-1 block font-semibold text-slate-300"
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
                    className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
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
                    <p className="mt-1 text-[11px] text-slate-400">
                      {selectedItem.effectIt}
                    </p>
                  )}
                </div>

                {ownedQty > 0 && (
                  <label className="flex items-center gap-2 rounded-lg border border-[#283142] bg-[#10141c] px-3 py-2 text-slate-200">
                    <input
                      type="checkbox"
                      checked={consumeFromBag}
                      onChange={(e) => setConsumeFromBag(e.target.checked)}
                      className="h-4 w-4 rounded accent-amber-400"
                    />
                    <span>Scala 1 unità dallo Zaino (disponibili: {ownedQty})</span>
                  </label>
                )}

                {feedbackMsg && (
                  <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-amber-200">
                    {feedbackMsg}
                  </p>
                )}

                <button
                  type="button"
                  disabled={!selectedItem || !targetPokemon}
                  onClick={handleApplyItem}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Usa {selectedItem?.nameIt ?? 'Oggetto'} su {targetPokemon?.nickname ?? 'Pokémon'}
                </button>
              </>
            ) : (
              <p className="text-slate-400">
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
              className="min-h-10 w-full rounded-lg border border-[#303a4f] bg-[#151922] px-3 text-xs font-semibold text-slate-200 hover:bg-[#1c222e]"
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
  const activeTab = uiRole === 'player' && storedTab === 'master' ? 'team' : storedTab;
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const activeMasterRequest = useGameStore((s) => s.activeMasterRequest);
  const completeMasterRequest = useGameStore((s) => s.completeMasterRequest);
  const trainerName = useGameStore((s) => s.trainer.name);

  const roomCode = useRoomStore((s) => s.roomCode);
  const roomStatus = useRoomStore((s) => s.status);
  const roomRole = useRoomStore((s) => s.role);
  const roomDoc = useRoomStore((s) => s.roomDoc);
  const playerId = useRoomStore((s) => s.playerId);
  const completeRoomMasterRequest = useRoomStore(
    (s) => s.completeRoomMasterRequest,
  );

  const { data, loading, error } = useGameData();

  const isLive = Boolean(
    roomCode &&
      roomDoc &&
      (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const isLocalMaster = uiRole === 'master' || (isLive && roomRole === 'master');
  const isLocalPlayer = uiRole !== null && !isLocalMaster;
  const isRequestPending =
    isLocalPlayer && isMasterRequestPendingFor(activeMasterRequest, playerId);

  const [dismissedRequestId, setDismissedRequestId] = useState<string | null>(
    null,
  );
  const [locallyCompletedRequestId, setLocallyCompletedRequestId] = useState<
    string | null
  >(null);
  const [skillRequestOpen, setSkillRequestOpen] = useState(false);
  const [skillRequestSnapshot, setSkillRequestSnapshot] =
    useState<MasterSkillCheckRequest | null>(null);
  const [itemRestOpen, setItemRestOpen] = useState(false);
  const [arenaFocusToken, setArenaFocusToken] = useState(0);
  const lastHandledRequestIdRef = useRef<string | null>(null);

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

  useEffect(() => {
    if (!activeMasterRequest) {
      lastHandledRequestIdRef.current = null;
      setDismissedRequestId(null);
      setLocallyCompletedRequestId(null);
      setItemRestOpen(false);
      return;
    }
    if (!isEffectivePending) return;
    if (dismissedRequestId === activeMasterRequest.id) return;
    if (lastHandledRequestIdRef.current === activeMasterRequest.id) return;

    lastHandledRequestIdRef.current = activeMasterRequest.id;
    openRequestUi(activeMasterRequest);
  }, [activeMasterRequest, isEffectivePending, dismissedRequestId]);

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
    <div className="min-h-dvh overflow-x-clip bg-[#0d1015] text-slate-100 flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-amber-400 focus:px-3 focus:py-2 focus:text-sm focus:font-bold focus:text-slate-950"
      >
        Vai al contenuto principale
      </a>

      <Navbar data={data} />

      {showReopenBanner && activeMasterRequest && (
        <div
          role="status"
          aria-live="polite"
          className="border-b border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs text-amber-100"
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <BellRing
                className="h-4 w-4 shrink-0 text-amber-300"
                aria-hidden="true"
              />
              <span className="truncate font-bold">
                Richiesta Master: {describeMasterRequest(activeMasterRequest)}
              </span>
              {activeMasterRequest.reason.trim() && (
                <span className="hidden truncate text-amber-100/85 sm:inline">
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
              className="min-h-8 shrink-0 rounded-lg bg-amber-400 px-3 py-1 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
            >
              Riapri
            </button>
          </div>
        </div>
      )}

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-7xl flex-1 px-4 py-6"
      >
        {loading && (
          <div className="flex min-h-[40dvh] flex-col items-center justify-center gap-3 text-slate-300">
            <Loader2 className="h-7 w-7 animate-spin text-[#e5484d]" aria-hidden="true" />
            <p className="text-sm font-medium">
              Caricamento dati ufficiali Pokérole 3.0...
            </p>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mx-auto max-w-xl rounded-xl border border-red-500/40 bg-red-500/10 p-5 text-sm text-red-200"
          >
            <div className="flex items-center gap-2 font-bold">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
              <span>Errore nel caricamento del database Pokérole</span>
            </div>
            <p className="mt-2 text-xs text-red-200/90">{error}</p>
          </div>
        )}

        {data && uiRole === null && <WelcomeRoleScreen />}

        {data && uiRole !== null && (
          <div role="tabpanel" aria-labelledby={`tab-${activeTab}`}>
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
            {activeTab === 'master' && <MasterTab data={data} />}
          </div>
        )}
      </main>

      <SkillCheckDialog
        open={skillRequestOpen}
        onClose={() => {
          setSkillRequestOpen(false);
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
        masterRequest={skillRequestSnapshot}
        masterRequestPending={Boolean(
          skillRequestSnapshot &&
            activeMasterRequest?.id === skillRequestSnapshot.id &&
            isEffectivePending,
        )}
        onCompleteMasterRequest={handleCompleteMasterRequest}
      />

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

      <footer className="border-t border-[#283142] bg-[#151922] px-4 py-3 text-center text-xs text-slate-400">
        Pokérole 3.0 Companion GdR (alpha-2.1.S) • Salvataggio automatico su localStorage •{' '}
        {roomCode && (roomStatus === 'connected' || roomStatus === 'reconnecting')
          ? `Stanza Live ${roomCode} (${roomStatus === 'connected' ? 'Connesso' : 'Riconnessione...'})`
          : 'Formule conformi al Corebook v3'}
      </footer>
    </div>
  );
}

export default App;
