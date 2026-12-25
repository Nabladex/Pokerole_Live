import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Backpack,
  BellRing,
  CheckCircle2,
  Dices,
  Download,
  Heart,
  LogOut,
  Moon,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Trophy,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import {
  applyItemToPokemon,
  getInventoryCount,
  normalizeTrainer,
  runPartyRest,
} from './engine';
import { D6SuccessIcon, PokeballIcon } from './components/icons';
import { IconButton } from './components/ui/IconButton';
import { Navbar } from './components/Navbar';
import { WelcomeRoleScreen } from './components/WelcomeRoleScreen';
import { useGameData, type GameData } from './hooks/useGameData';
import { isMasterRequestPendingFor } from './services/roomHelpers/requests';
import { HOST_AUTH_MISMATCH_WARNING } from './services/roomConstants';
import { useGameStore } from './store/useGameStore';
import { useRoomStore } from './store/useRoomStore';
import {
  dismissStorageWarning,
  useStorageWarning,
} from './store/safeStorage';
import {
  downloadGameBackupJson,
  performSafeUiRecovery,
} from './store/recoveryHelpers';
import type {
  DefenseRuleMode,
  GroupRestMode,
  MasterActionRequest,
  MasterItemOrRestRequest,
  MasterSkillCheckRequest,
} from './types';

const ArenaTab = lazy(() =>
  import('./components/ArenaTab').then((m) => ({ default: m.ArenaTab })),
);
const MapTab = lazy(() =>
  import('./components/MapTab').then((m) => ({ default: m.MapTab })),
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
const PrivacyDialog = lazy(() =>
  import('./components/PrivacyDialog').then((m) => ({
    default: m.PrivacyDialog,
  })),
);

function ViewFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="pr-card flex min-h-[30dvh] flex-col items-center justify-center gap-2.5 py-10 text-[var(--pr-text-muted)]"
    >
      <PokeballIcon
        size={28}
        className="animate-pulse text-[var(--pr-accent-crimson-text)]"
      />
      <span className="text-xs font-medium">Caricamento vista...</span>
    </div>
  );
}

export interface AppErrorBoundaryProps {
  children: ReactNode;
  onSafeRecover: () => void;
  onExportBackup?: () => boolean;
  onResetDefaults?: () => void;
  scope?: 'root' | 'main';
}

export interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
  recoveryAttempted: boolean;
  crashCount: number;
  backupStatus: 'idle' | 'ok' | 'error';
}

export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: null,
      recoveryAttempted: false,
      crashCount: 0,
      backupStatus: 'idle',
    };
  }

  static getDerivedStateFromError(
    error: unknown,
  ): Pick<AppErrorBoundaryState, 'hasError' | 'errorMessage'> {
    return {
      hasError: true,
      errorMessage:
        error instanceof Error ? error.message : 'Errore runtime imprevisto.',
    };
  }

  componentDidCatch(): void {
    this.setState((prev) => ({ crashCount: prev.crashCount + 1 }));
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleSafeRecover = () => {
    this.props.onSafeRecover();
    this.setState({
      hasError: false,
      errorMessage: null,
      recoveryAttempted: true,
      backupStatus: 'idle',
    });
  };

  private handleExportBackup = () => {
    const ok = this.props.onExportBackup
      ? this.props.onExportBackup()
      : downloadGameBackupJson();
    this.setState({ backupStatus: ok ? 'ok' : 'error' });
  };

  private handleResetDefaults = () => {
    if (!this.props.onResetDefaults) return;
    this.props.onResetDefaults();
    this.setState({
      hasError: false,
      errorMessage: null,
      recoveryAttempted: false,
      crashCount: 0,
      backupStatus: 'idle',
    });
  };

  render() {
    if (this.state.hasError) {
      const isRoot = this.props.scope === 'root';
      const isRepeatedCrash =
        this.state.recoveryAttempted || this.state.crashCount > 1;
      return (
        <div
          className={
            isRoot
              ? 'pr-app-shell flex min-h-dvh items-center justify-center px-4 py-8'
              : ''
          }
        >
          <div
            role="alert"
            data-testid="app-error-boundary-fallback"
            className="pr-card mx-auto my-8 max-w-xl p-6 text-sm text-[var(--pr-text)]"
          >
            <div className="flex items-center gap-2 font-bold text-[var(--pr-accent-crimson-text)]">
              <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Si è verificato un errore imprevisto</span>
            </div>
            <p className="mt-2 text-xs text-[var(--pr-text-muted)]">
              La schermata corrente ha riscontrato un problema durante il
              rendering. I tuoi dati salvati non sono stati modificati.
            </p>
            {isRepeatedCrash && (
              <p
                className="mt-2 rounded-lg border px-3 py-2 text-xs font-medium text-[var(--pr-text)]"
                style={{
                  borderColor:
                    'color-mix(in oklab, var(--pr-accent-gold) 52%, var(--pr-border))',
                  backgroundColor:
                    'color-mix(in oklab, var(--pr-accent-gold) 12%, var(--pr-surface))',
                }}
              >
                L’errore si è ripresentato anche dopo il ripristino della vista
                sicura. Esporta un backup JSON dei tuoi dati prima di
                ripristinare i dati locali predefiniti.
              </p>
            )}
            {this.state.errorMessage && (
              <p className="font-mono-num mt-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-2 text-[11px] text-[var(--pr-text-muted)]">
                {this.state.errorMessage}
              </p>
            )}
            {this.state.backupStatus === 'ok' && (
              <p className="mt-2 text-xs font-semibold text-[var(--pr-accent-emerald)]">
                Backup JSON esportato con successo.
              </p>
            )}
            {this.state.backupStatus === 'error' && (
              <p className="mt-2 text-xs font-semibold text-[var(--pr-accent-crimson-text)]">
                Impossibile esportare il backup JSON automaticamente dal
                browser.
              </p>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={this.handleReload}
                className="pr-btn-primary text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ricarica</span>
              </button>
              <button
                type="button"
                onClick={this.handleSafeRecover}
                className="pr-btn-secondary text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ripristina vista sicura</span>
              </button>
              <button
                type="button"
                onClick={this.handleExportBackup}
                className="pr-btn-secondary text-xs"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Esporta backup JSON</span>
              </button>
              {this.props.onResetDefaults && (
                <button
                  type="button"
                  onClick={this.handleResetDefaults}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-crimson-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
                  style={{
                    borderColor:
                      'color-mix(in oklab, var(--pr-accent-crimson) 48%, var(--pr-border))',
                    backgroundColor: isRepeatedCrash
                      ? 'color-mix(in oklab, var(--pr-accent-crimson) 16%, transparent)'
                      : 'color-mix(in oklab, var(--pr-accent-crimson) 8%, transparent)',
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ripristina dati predefiniti</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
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
  isRoomMaster: boolean;
  activeDefenseMode: DefenseRuleMode;
  onClose: () => void;
  onComplete: (outcome: string) => void | Promise<void>;
}

function MasterItemRestDialog({
  open,
  request,
  data,
  isLive,
  isRoomMaster,
  activeDefenseMode,
  onClose,
  onComplete,
}: MasterItemRestDialogProps) {
  const isLiveNonMaster = isLive && !isRoomMaster;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const rawTrainer = useGameStore((s) => s.trainer);
  const team = useGameStore((s) => s.team);
  const selectedTeamId = useGameStore((s) => s.selectedTeamId);
  const updateTrainer = useGameStore((s) => s.updateTrainer);
  const updatePokemon = useGameStore((s) => s.updatePokemon);
  const appendCombatLog = useGameStore((s) => s.appendCombatLog);
  const appendRoomLog = useRoomStore((s) => s.appendRoomLog);
  const trainer = useMemo(() => normalizeTrainer(rawTrainer), [rawTrainer]);

  const requestItemId = request?.itemId;
  const usableItems = useMemo(() => {
    if (!data) return [];
    const list = data.items.filter((it) => {
      const matchesCategory =
        it.category === 'healing' ||
        it.category === 'status' ||
        it.category === 'berry' ||
        Boolean(requestItemId && it.id === requestItemId);
      if (!matchesCategory) return false;
      if (isLiveNonMaster) {
        return getInventoryCount(trainer, it.id) > 0;
      }
      return true;
    });
    return list.sort((a, b) => {
      if (requestItemId && a.id === requestItemId) return -1;
      if (requestItemId && b.id === requestItemId) return 1;
      const qtyA = getInventoryCount(trainer, a.id);
      const qtyB = getInventoryCount(trainer, b.id);
      if (qtyA > 0 && qtyB === 0) return -1;
      if (qtyB > 0 && qtyA === 0) return 1;
      return a.nameIt.localeCompare(b.nameIt, 'it');
    });
  }, [data, trainer, requestItemId, isLiveNonMaster]);

  const [targetPokemonId, setTargetPokemonId] = useState<string>('');
  const [selectedItemId, setSelectedItemId] = useState<string>('');
  const [consumeFromBag, setConsumeFromBag] = useState<boolean>(true);
  const [restMode, setRestMode] = useState<GroupRestMode>('camp');
  const [consumeFood, setConsumeFood] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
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

    if (
      request.itemId &&
      data?.itemsMap[request.itemId] &&
      (!isLiveNonMaster || getInventoryCount(trainer, request.itemId) > 0)
    ) {
      setSelectedItemId(request.itemId);
      setConsumeFromBag(
        isLiveNonMaster ? true : getInventoryCount(trainer, request.itemId) > 0,
      );
    } else {
      const firstOwned = usableItems.find(
        (it) => getInventoryCount(trainer, it.id) > 0,
      );
      const fallback = firstOwned ?? (isLiveNonMaster ? undefined : usableItems[0]);
      setSelectedItemId(fallback?.id ?? '');
      setConsumeFromBag(isLiveNonMaster ? true : Boolean(firstOwned));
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

  const effectiveSelectedItemId = usableItems.some(
    (it) => it.id === selectedItemId,
  )
    ? selectedItemId
    : (usableItems[0]?.id ?? '');
  const selectedItem = effectiveSelectedItemId
    ? data?.itemsMap[effectiveSelectedItemId]
    : undefined;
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

  const handleApplyItem = async () => {
    if (busy || !data || !selectedItem || !targetPokemon) return;
    if (isLiveNonMaster && ownedQty <= 0) {
      setFeedbackMsg(
        'Non possiedi questo oggetto nello Zaino: seleziona un oggetto disponibile oppure conferma senza consumare oggetti.',
      );
      return;
    }
    const sp = data.speciesMap[targetPokemon.speciesId];
    if (!sp) return;
    const shouldConsume = isLiveNonMaster
      ? true
      : consumeFromBag && ownedQty > 0;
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
    setBusy(true);
    setFeedbackMsg(null);
    try {
      if (shouldConsume) {
        updateTrainer({ inventory: res.updatedTrainer.inventory });
      }
      updatePokemon(targetPokemon.instanceId, res.updatedPokemon);
      if (isLive) {
        const flushRes = await useRoomStore.getState().flushPendingSync();
        if (!flushRes.ok) {
          setFeedbackMsg(
            flushRes.errorMessage ??
              'Errore di sincronizzazione con la Stanza Live. Riprova tra un istante.',
          );
          return;
        }
      }
      logEvent(res.messageIt);
      await onComplete(res.messageIt);
    } catch {
      setFeedbackMsg(
        'Errore di sincronizzazione con la Stanza Live. Riprova tra un istante.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleApplyRest = async () => {
    if (busy || !data) return;
    setBusy(true);
    setFeedbackMsg(null);
    try {
      const res = runPartyRest(
        trainer,
        team,
        data.speciesMap,
        activeDefenseMode,
        {
          mode: restMode,
          consumeFood: restMode === 'camp' ? consumeFood : false,
        },
      );
      useGameStore.setState((state) => ({
        trainer: {
          ...state.trainer,
          currentHp: res.updatedTrainer.currentHp,
          currentWill: res.updatedTrainer.currentWill,
          statuses: res.updatedTrainer.statuses,
          megaCharges: res.updatedTrainer.megaCharges,
          ...(res.foodConsumed > 0
            ? { inventory: res.updatedTrainer.inventory }
            : {}),
        },
        team: res.updatedTeam,
      }));
      if (isLive) {
        const flushRes = await useRoomStore.getState().flushPendingSync();
        if (!flushRes.ok) {
          setFeedbackMsg(
            flushRes.errorMessage ??
              'Errore di sincronizzazione con la Stanza Live. Riprova tra un istante.',
          );
          return;
        }
      }
      logEvent(res.summaryText);
      await onComplete(res.summaryText);
    } catch {
      setFeedbackMsg(
        'Errore di sincronizzazione con la Stanza Live. Riprova tra un istante.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmWithoutItem = async () => {
    if (busy) return;
    setBusy(true);
    setFeedbackMsg(null);
    try {
      await onComplete(
        `${request?.action === 'heal' ? 'Cura' : 'Oggetto'} confermata${selectedItem ? ` (${selectedItem.nameIt})` : ''}`,
      );
    } catch {
      setFeedbackMsg(
        'Errore di sincronizzazione con la Stanza Live. Riprova tra un istante.',
      );
    } finally {
      setBusy(false);
    }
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
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
      onClose={onClose}
      onClick={(e) => {
        if (!busy && e.target === e.currentTarget) onClose();
      }}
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
          disabled={busy}
          onClick={onClose}
          aria-label="Chiudi richiesta oggetto o riposo"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)] disabled:cursor-not-allowed disabled:opacity-40"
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
                disabled={busy}
                aria-pressed={restMode === 'camp'}
                onClick={() => setRestMode('camp')}
                className="min-h-11 rounded-xl border px-3 py-2 font-bold text-[var(--pr-text)] transition-colors disabled:cursor-not-allowed disabled:opacity-50"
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
                disabled={busy}
                aria-pressed={restMode === 'pokecenter'}
                onClick={() => setRestMode('pokecenter')}
                className="min-h-11 rounded-xl border px-3 py-2 font-bold text-[var(--pr-text)] transition-colors disabled:cursor-not-allowed disabled:opacity-50"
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
                  disabled={busy}
                  checked={consumeFood}
                  onChange={(e) => setConsumeFood(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--pr-accent-violet)]"
                />
                <span>Consuma razioni dallo Zaino (se disponibili)</span>
              </label>
            )}

            <div role="alert" className="empty:mb-0">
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
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleApplyRest()}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
              style={{ backgroundColor: 'var(--pr-accent-emerald)' }}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {busy
                ? 'Sincronizzazione...'
                : `Esegui ${restMode === 'camp' ? 'Riposo al Campo' : 'Cura al Centro Pokémon'}`}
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
                    disabled={busy}
                    value={targetPokemon?.instanceId ?? ''}
                    onChange={(e) => setTargetPokemonId(e.target.value)}
                    className="pr-input disabled:cursor-not-allowed disabled:opacity-60"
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
                  {usableItems.length > 0 ? (
                    <>
                      <select
                        id="mreq-item-select"
                        disabled={busy}
                        value={effectiveSelectedItemId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setSelectedItemId(nextId);
                          setConsumeFromBag(
                            isLiveNonMaster
                              ? true
                              : getInventoryCount(trainer, nextId) > 0,
                          );
                          setFeedbackMsg(null);
                        }}
                        className="pr-input disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {usableItems.map((it) => {
                          const qty = getInventoryCount(trainer, it.id);
                          return (
                            <option key={it.id} value={it.id}>
                              {it.nameIt}{' '}
                              {qty > 0 ? `(×${qty} nello Zaino)` : '(non in Zaino)'}
                            </option>
                          );
                        })}
                      </select>
                      {selectedItem && (
                        <p className="mt-1 text-[11px] text-[var(--pr-text-muted)]">
                          {selectedItem.effectIt}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-2 text-[var(--pr-text-muted)]">
                      Nessun oggetto curativo disponibile nello Zaino. Puoi
                      confermare senza consumare oggetti.
                    </p>
                  )}
                </div>

                {ownedQty > 0 &&
                  (isLiveNonMaster ? (
                    <p className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-2 text-[var(--pr-text)]">
                      Consumo automatico: verrà scalata 1 unità dallo Zaino
                      (disponibili: {ownedQty}).
                    </p>
                  ) : (
                    <label className="flex items-center gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-2 text-[var(--pr-text)]">
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={consumeFromBag}
                        onChange={(e) => setConsumeFromBag(e.target.checked)}
                        className="h-4 w-4 rounded accent-[var(--pr-accent-gold)]"
                      />
                      <span>
                        Scala 1 unità dallo Zaino (disponibili: {ownedQty})
                      </span>
                    </label>
                  ))}

                <div role="alert" className="empty:mb-0">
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
                </div>

                <button
                  type="button"
                  disabled={
                    busy ||
                    !selectedItem ||
                    !targetPokemon ||
                    (isLiveNonMaster && ownedQty <= 0)
                  }
                  onClick={() => void handleApplyItem()}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-40"
                  style={{ backgroundColor: 'var(--pr-accent-emerald)' }}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {busy
                    ? 'Sincronizzazione...'
                    : `Usa ${selectedItem?.nameIt ?? 'Oggetto'} su ${targetPokemon?.nickname ?? 'Pokémon'}`}
                </button>
              </>
            ) : (
              <p className="text-[var(--pr-text-muted)]">
                Nessun Pokémon in squadra su cui applicare un oggetto.
              </p>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirmWithoutItem()}
              className="min-h-10 w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Conferma senza consumare oggetti
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}

function AppShell() {
  const storageWarning = useStorageWarning();
  const storedTab = useGameStore((s) => s.activeTab);
  const uiRole = useGameStore((s) => s.uiRole);
  const setUiRole = useGameStore((s) => s.setUiRole);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const activeMasterRequest = useGameStore((s) => s.activeMasterRequest);
  const completeMasterRequest = useGameStore((s) => s.completeMasterRequest);
  const defenseMode = useGameStore((s) => s.defenseMode);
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
  const hasRoomDoc = useRoomStore((s) => Boolean(s.roomDoc));
  const roomDefenseMode = useRoomStore((s) => s.roomDoc?.defenseMode);
  const roomExtendedCheck = useRoomStore((s) => s.roomDoc?.extendedCheck);
  const hasHydratedRemoteSelf = useRoomStore((s) => s.hasHydratedRemoteSelf);
  const isOnline = useRoomStore((s) => s.isOnline);
  const playerId = useRoomStore((s) => s.playerId);
  const hostAuthMismatch = useRoomStore((s) => s.hostAuthMismatch);
  const leaveRoom = useRoomStore((s) => s.leaveRoom);
  const [dismissedHostMismatchRoom, setDismissedHostMismatchRoom] = useState<
    string | null
  >(null);
  const completeRoomMasterRequest = useRoomStore(
    (s) => s.completeRoomMasterRequest,
  );
  const advanceRoomExtendedCheckRound = useRoomStore(
    (s) => s.advanceRoomExtendedCheckRound,
  );
  const closeRoomExtendedCheck = useRoomStore((s) => s.closeRoomExtendedCheck);
  const clearRoomExtendedCheck = useRoomStore((s) => s.clearRoomExtendedCheck);

  const isRoomLive = Boolean(
    roomCode && (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const isWaitingForInitialRoomHydration =
    isRoomLive && !hasHydratedRemoteSelf;
  const isRoleLockedLive = isRoomLive;
  const expectedLiveRole: 'player' | 'master' =
    roomRole === 'master' ? 'master' : 'player';
  const effectiveUiRole: 'player' | 'master' | null = isRoleLockedLive
    ? expectedLiveRole
    : uiRole;

  const { data, loading, error, reload } = useGameData(
    effectiveUiRole !== null,
  );
  const canAccessMasterTab = isRoomLive
    ? roomRole === 'master'
    : effectiveUiRole === 'master';
  const activeTab =
    !canAccessMasterTab && storedTab === 'master' ? 'team' : storedTab;

  const isLive = Boolean(isRoomLive && hasRoomDoc);
  const activeDefenseMode: DefenseRuleMode =
    isLive && roomDefenseMode ? roomDefenseMode : defenseMode;
  const isLocalMaster = isRoleLockedLive
    ? expectedLiveRole === 'master'
    : uiRole === 'master';
  const isLocalPlayer = effectiveUiRole !== null && !isLocalMaster;
  const activeExtendedCheck = isLive
    ? (roomExtendedCheck ?? null)
    : localExtendedCheck;
  const canManageExtendedCheck = isLocalMaster || !isRoomLive;
  const isRequestPending =
    isLocalPlayer && isMasterRequestPendingFor(activeMasterRequest, playerId);

  const [dismissedRequestId, setDismissedRequestId] = useState<string | null>(
    null,
  );
  const [locallyCompletedRequestId, setLocallyCompletedRequestId] = useState<
    string | null
  >(null);
  const [manualSkillCheckOpen, setManualSkillCheckOpen] = useState(false);
  const [manualSkillPrefill, setManualSkillPrefill] = useState<{
    attribute?: string;
    skill?: string;
  } | null>(null);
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
  const [extBusy, setExtBusy] = useState(false);
  const completingRequestIdRef = useRef<string | null>(null);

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
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void useRoomStore.getState().flushPendingSync();
      }
    };
    const handlePageHide = () => {
      void useRoomStore.getState().flushPendingSync();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, []);

  useEffect(() => {
    if (pendingArenaRedirectId) {
      setActiveTab('arena');
    }
  }, [pendingArenaRedirectId, setActiveTab]);

  useEffect(() => {
    if (!isRoleLockedLive) return;
    if (uiRole !== expectedLiveRole) {
      setUiRole(expectedLiveRole);
    }
    if (!canAccessMasterTab && storedTab === 'master') {
      setActiveTab('team');
    }
  }, [
    isRoleLockedLive,
    expectedLiveRole,
    canAccessMasterTab,
    uiRole,
    storedTab,
    setUiRole,
    setActiveTab,
  ]);

  const handleOpenManualSkillCheck = useCallback(() => {
    setSkillRequestOpen(false);
    setExtendedDialogOpen(false);
    setSkillRequestSnapshot(null);
    setManualSkillPrefill(null);
    setManualSkillCheckOpen(true);
  }, []);

  const openRequestUi = (req: MasterActionRequest) => {
    if (req.kind === 'skill_check') {
      setManualSkillCheckOpen(false);
      setExtendedDialogOpen(false);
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
      skillRequestOpen ||
      skillRequestSnapshot !== null ||
      itemRestOpen ||
      pendingArenaRedirectId !== null
    ) {
      setLastHandledRequestId(null);
      setDismissedRequestId(null);
      setLocallyCompletedRequestId(null);
      setSkillRequestOpen(false);
      setSkillRequestSnapshot(null);
      setItemRestOpen(false);
      setPendingArenaRedirectId(null);
    }
  } else {
    if (
      (skillRequestOpen || skillRequestSnapshot !== null) &&
      (activeMasterRequest.kind !== 'skill_check' ||
        (skillRequestSnapshot !== null &&
          skillRequestSnapshot.id !== activeMasterRequest.id))
    ) {
      setSkillRequestOpen(false);
      setSkillRequestSnapshot(null);
    }
    if (itemRestOpen && activeMasterRequest.kind !== 'item_or_rest') {
      setItemRestOpen(false);
    }
    if (
      isEffectivePending &&
      dismissedRequestId !== activeMasterRequest.id &&
      lastHandledRequestId !== activeMasterRequest.id
    ) {
      setLastHandledRequestId(activeMasterRequest.id);
      if (activeMasterRequest.kind === 'skill_check') {
        setManualSkillCheckOpen(false);
        setExtendedDialogOpen(false);
        setSkillRequestSnapshot(activeMasterRequest);
        setSkillRequestOpen(true);
      } else if (activeMasterRequest.kind === 'item_or_rest') {
        setItemRestOpen(true);
      } else {
        setPendingArenaRedirectId(activeMasterRequest.id);
        setArenaFocusToken((t) => t + 1);
      }
    }
  }

  const handleCompleteMasterRequest = async (outcome: string) => {
    const requestSnapshot = activeMasterRequest;
    if (
      !requestSnapshot ||
      !isMasterRequestPendingFor(requestSnapshot, playerId) ||
      completingRequestIdRef.current === requestSnapshot.id
    ) {
      return;
    }
    const cleanOutcome = outcome.trim() || 'Completata';
    completingRequestIdRef.current = requestSnapshot.id;
    try {
      if (isLive) {
        useRoomStore.getState().clearError();
        await completeRoomMasterRequest(cleanOutcome);
        if (useRoomStore.getState().errorMessage) {
          return;
        }
      } else {
        completeMasterRequest(
          playerId,
          trainerName.trim() || 'Allenatore',
          cleanOutcome,
        );
      }
      setLocallyCompletedRequestId(requestSnapshot.id);
      setDismissedRequestId(null);
      if (requestSnapshot.kind === 'item_or_rest') {
        setItemRestOpen(false);
      } else if (requestSnapshot.kind === 'skill_check') {
        setSkillRequestOpen(false);
        setSkillRequestSnapshot(null);
      }
    } finally {
      if (completingRequestIdRef.current === requestSnapshot.id) {
        completingRequestIdRef.current = null;
      }
    }
  };

  const runExtendedCheckAction = async (
    action: () => unknown,
  ) => {
    if (extBusy) return;
    setExtBusy(true);
    try {
      await action();
    } finally {
      setExtBusy(false);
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

  const handleMainSafeRecover = () => {
    setManualSkillCheckOpen(false);
    setManualSkillPrefill(null);
    setSkillRequestOpen(false);
    setSkillRequestSnapshot(null);
    setExtendedDialogOpen(false);
    setItemRestOpen(false);
    setPrivacyOpen(false);
    performSafeUiRecovery();
  };

  return (
    <div className="pr-app-shell flex flex-col overflow-x-clip">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[var(--pr-accent-gold)] focus:px-3 focus:py-2 focus:text-sm focus:font-bold focus:text-[var(--pr-on-gold)]"
      >
        Vai al contenuto principale
      </a>

      <Navbar data={data} onOpenSkillCheck={handleOpenManualSkillCheck} />

      {storageWarning.active && !storageWarning.dismissed && storageWarning.messageIt && (
        <div
          role="status"
          aria-live="polite"
          data-testid="storage-warning-banner"
          className="border-b px-3 py-2 text-xs text-[var(--pr-text)]"
          style={{
            borderColor:
              'color-mix(in oklab, var(--pr-accent-crimson) 48%, var(--pr-border))',
            backgroundColor:
              'color-mix(in oklab, var(--pr-accent-crimson) 12%, var(--pr-surface))',
          }}
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-start gap-2">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pr-accent-crimson-text)]"
                aria-hidden="true"
              />
              <span className="font-medium">{storageWarning.messageIt}</span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  downloadGameBackupJson();
                }}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-xs font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Esporta backup JSON</span>
              </button>
              <button
                type="button"
                onClick={dismissStorageWarning}
                aria-label="Chiudi avviso salvataggio"
                className="pr-btn-ghost h-8 w-8 shrink-0 p-0"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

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
              className="min-h-8 shrink-0 rounded-lg px-3 py-1 text-xs font-extrabold text-[var(--pr-on-gold)] transition-opacity hover:opacity-90"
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
        <AppErrorBoundary
          scope="main"
          onSafeRecover={handleMainSafeRecover}
          onExportBackup={downloadGameBackupJson}
          onResetDefaults={() => useGameStore.getState().resetToDefaults()}
        >
        {effectiveUiRole === null && <WelcomeRoleScreen />}

        {effectiveUiRole !== null && !data && (loading || !error) && (
          <div
            role="status"
            aria-live="polite"
            className="flex min-h-[40dvh] flex-col items-center justify-center gap-3 text-[var(--pr-text-muted)]"
          >
            <PokeballIcon
              size={34}
              className="animate-pulse text-[var(--pr-accent-crimson-text)]"
            />
            <p className="text-sm font-medium">
              Caricamento dati ufficiali Pokérole 3.0...
            </p>
          </div>
        )}

        {effectiveUiRole !== null && !data && error && (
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
            <div className="flex items-center gap-2 font-bold text-[var(--pr-accent-crimson-text)]">
              <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>Errore nel caricamento del database Pokérole</span>
            </div>
            <p className="mt-2 text-xs text-[var(--pr-text-muted)]">{error}</p>
            <div className="mt-4">
              <button
                type="button"
                onClick={reload}
                className="pr-btn-primary text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Riprova</span>
              </button>
            </div>
          </div>
        )}

        {data && effectiveUiRole !== null && (
          <>
            {isRoomLive &&
              roomCode &&
              hostAuthMismatch &&
              dismissedHostMismatchRoom !== roomCode && (
                <div
                  role="status"
                  className="mb-4 flex items-start justify-between gap-3 rounded-xl border p-3.5 text-xs font-medium text-[var(--pr-text)]"
                  style={{
                    borderColor:
                      'color-mix(in oklab, var(--pr-accent-gold) 52%, var(--pr-border))',
                    backgroundColor:
                      'color-mix(in oklab, var(--pr-accent-gold) 12%, var(--pr-surface))',
                  }}
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      style={{ color: 'var(--pr-accent-gold)' }}
                      aria-hidden="true"
                    />
                    <span>{HOST_AUTH_MISMATCH_WARNING}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDismissedHostMismatchRoom(roomCode)}
                    aria-label="Chiudi avviso sessione Master"
                    className="pr-btn-ghost h-7 w-7 shrink-0 p-0"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

            {!isWaitingForInitialRoomHydration && activeExtendedCheck && (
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
                  const safeCurrentSuccesses =
                    typeof activeExtendedCheck.currentSuccesses === 'number' &&
                    Number.isFinite(activeExtendedCheck.currentSuccesses)
                      ? activeExtendedCheck.currentSuccesses
                      : 0;
                  const safeTargetSuccesses =
                    typeof activeExtendedCheck.targetSuccesses === 'number' &&
                    Number.isFinite(activeExtendedCheck.targetSuccesses)
                      ? Math.max(1, activeExtendedCheck.targetSuccesses)
                      : 1;
                  const pct = Math.min(
                    100,
                    Math.round((safeCurrentSuccesses / safeTargetSuccesses) * 100),
                  );
                  const safeContributions = Array.isArray(
                    activeExtendedCheck.contributions,
                  )
                    ? activeExtendedCheck.contributions
                    : [];
                  const orderedContribs = [...safeContributions].reverse();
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
                                        color: 'var(--pr-accent-crimson-text)',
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
                                setManualSkillCheckOpen(false);
                                setSkillRequestOpen(false);
                                setSkillRequestSnapshot(null);
                                setExtendedDialogToken((t) => t + 1);
                                setExtendedDialogOpen(true);
                              }}
                              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-extrabold text-[var(--pr-on-gold)] transition-opacity hover:opacity-90"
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
                                  disabled={extBusy}
                                  onClick={() => {
                                    void runExtendedCheckAction(() =>
                                      isLive
                                        ? advanceRoomExtendedCheckRound()
                                        : advanceLocalExtendedCheckRound(),
                                    );
                                  }}
                                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <PlusCircle
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>+1 Round</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={extBusy}
                                  onClick={() => {
                                    void runExtendedCheckAction(() =>
                                      isLive
                                        ? closeRoomExtendedCheck()
                                        : closeLocalExtendedCheck(),
                                    );
                                  }}
                                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-crimson-text)] transition-colors hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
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
                            <IconButton
                              label="Rimuovi barra"
                              labelMode="responsive"
                              labelBreakpoint="sm"
                              icon={<Trash2 className="h-3.5 w-3.5" />}
                              disabled={extBusy}
                              onClick={() => {
                                void runExtendedCheckAction(() =>
                                  isLive
                                    ? clearRoomExtendedCheck()
                                    : clearLocalExtendedCheck(),
                                );
                              }}
                              title="Rimuovi barra Prova Estesa"
                              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)] disabled:cursor-not-allowed disabled:opacity-50"
                            />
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

            {isWaitingForInitialRoomHydration ? (
              <section
                role="status"
                aria-live="polite"
                data-testid="live-room-hydration-wait"
                className="pr-card-editorial mx-auto my-6 max-w-xl p-6 text-center sm:p-8"
              >
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)]">
                  {isOnline ? (
                    <RefreshCw
                      className="h-6 w-6 animate-spin text-[var(--pr-accent-sky)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <WifiOff
                      className="h-6 w-6 text-[var(--pr-accent-gold)]"
                      aria-hidden="true"
                    />
                  )}
                </div>
                <h2 className="font-display text-lg font-extrabold text-[var(--pr-text)]">
                  In attesa di sincronizzazione Stanza Live
                </h2>
                <p className="mt-2 text-sm text-[var(--pr-text-muted)]">
                  {isOnline
                    ? `Riconnessione alla stanza ${roomCode ?? ''} in corso. I tuoi dati salvati su Firestore verranno caricati a breve.`
                    : `Sei offline durante la riconnessione alla stanza ${roomCode ?? ''}. La modifica è temporaneamente bloccata per proteggere i tuoi progressi salvati su Firestore.`}
                </p>
                <p className="mt-2 text-xs text-[var(--pr-text-subtle)]">
                  Attendi il ripristino della connessione oppure esci dalla
                  stanza per tornare in sicurezza al tuo salvataggio locale
                  offline.
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      void leaveRoom();
                    }}
                    className="pr-btn-secondary inline-flex items-center gap-2 text-xs font-bold"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Esci dalla stanza e torna alla modalità locale</span>
                  </button>
                </div>
              </section>
            ) : (
              <div
                id={`panel-${activeTab}`}
                role="tabpanel"
                aria-labelledby={`tab-${activeTab}`}
              >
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
                  {activeTab === 'map' && (
                    <MapTab
                      data={data}
                      onOpenSkillCheck={(prefill) => {
                        setSkillRequestOpen(false);
                        setExtendedDialogOpen(false);
                        setSkillRequestSnapshot(null);
                        setManualSkillPrefill(prefill ?? null);
                        setManualSkillCheckOpen(true);
                      }}
                    />
                  )}
                  {activeTab === 'contest' && <ContestView data={data} />}
                  {activeTab === 'master' && canAccessMasterTab && (
                    <MasterTab data={data} />
                  )}
                </Suspense>
              </div>
            )}
          </>
        )}
        </AppErrorBoundary>
      </main>

      {(manualSkillCheckOpen || skillRequestOpen || extendedDialogOpen) && (
        <Suspense fallback={null}>
          <SkillCheckDialog
            open={manualSkillCheckOpen || skillRequestOpen || extendedDialogOpen}
            onClose={() => {
              const wasMasterSkillRequest = skillRequestOpen;
              setManualSkillCheckOpen(false);
              setManualSkillPrefill(null);
              setSkillRequestOpen(false);
              setExtendedDialogOpen(false);
              if (
                wasMasterSkillRequest &&
                activeMasterRequest &&
                skillRequestSnapshot &&
                activeMasterRequest.id === skillRequestSnapshot.id &&
                isEffectivePending
              ) {
                setDismissedRequestId(activeMasterRequest.id);
              }
              setSkillRequestSnapshot(null);
            }}
            data={data}
            masterRequest={
              skillRequestOpen && !extendedDialogOpen && !manualSkillCheckOpen
                ? skillRequestSnapshot
                : null
            }
            masterRequestPending={Boolean(
              skillRequestOpen &&
                !extendedDialogOpen &&
                !manualSkillCheckOpen &&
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
                : manualSkillPrefill?.attribute
            }
            prefillSkill={
              extendedDialogOpen
                ? activeExtendedCheck?.suggestedSkill
                : manualSkillPrefill?.skill
            }
          />
        </Suspense>
      )}

      {itemRestOpen && (
        <MasterItemRestDialog
          open={itemRestOpen}
          request={
            activeMasterRequest?.kind === 'item_or_rest'
              ? activeMasterRequest
              : null
          }
          data={data}
          isLive={isRoomLive}
          isRoomMaster={roomRole === 'master'}
          activeDefenseMode={activeDefenseMode}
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
      )}

      {privacyOpen && (
        <Suspense fallback={null}>
          <PrivacyDialog
            open={privacyOpen}
            onClose={() => setPrivacyOpen(false)}
          />
        </Suspense>
      )}

      <footer className="border-t border-[var(--pr-border)] bg-[var(--pr-bg-elevated)] px-4 py-3 text-center text-xs text-[var(--pr-text-muted)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span>
            Pokérole 3.0 Companion GdR (<strong className="font-semibold text-[var(--pr-text)]">beta-1.0.S</strong>) • Salvataggio automatico su localStorage •{' '}
            {roomCode && (roomStatus === 'connected' || roomStatus === 'reconnecting')
              ? `Stanza Live ${roomCode} (${roomStatus === 'connected' ? 'Connesso' : 'Riconnessione...'})`
              : 'Formule conformi al Corebook v3'}
          </span>
          <span aria-hidden="true">•</span>
          <button
            type="button"
            onClick={() => setPrivacyOpen(true)}
            className="pr-target-min inline-flex min-h-6 items-center gap-1 px-1.5 font-semibold text-[var(--pr-accent-sky)] underline-offset-2 transition-opacity hover:opacity-80 hover:underline"
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Privacy &amp; Info</span>
          </button>
        </div>
      </footer>
    </div>
  );
}

export function App() {
  const [shellResetKey, setShellResetKey] = useState(0);

  const handleRootSafeRecover = () => {
    performSafeUiRecovery();
    setShellResetKey((k) => k + 1);
  };

  const handleRootResetDefaults = () => {
    useGameStore.getState().resetToDefaults();
    setShellResetKey((k) => k + 1);
  };

  return (
    <AppErrorBoundary
      scope="root"
      onSafeRecover={handleRootSafeRecover}
      onExportBackup={downloadGameBackupJson}
      onResetDefaults={handleRootResetDefaults}
    >
      <AppShell key={shellResetKey} />
    </AppErrorBoundary>
  );
}

export default App;
