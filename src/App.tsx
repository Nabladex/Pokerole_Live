import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BellRing,
  Dices,
  Download,
  LogOut,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Trophy,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import { AppErrorFallback } from './components/AppErrorFallback';
import {
  D6SuccessIcon,
  PokeballIcon,
  StatusDotIndicator,
} from './components/icons/CorebookSymbols';
import { IconButton } from './components/ui/IconButton';
import { Navbar } from './components/Navbar';
import type { SkillCheckPrefill } from './components/SkillCheckDialog';
import { ThemeSwitch } from './components/ThemeSwitch';
import { WelcomeRoleScreen } from './components/WelcomeRoleScreen';
import { useGameData } from './hooks/useGameData';
import {
  getLocalizedAttributeLabel,
  getLocalizedSkillLabel,
  loadWithI18n,
  useI18n,
  type TranslationKey,
  type TranslationParams,
} from './i18n';
import { isMasterRequestPendingFor } from './services/roomHelpers/requests';
import {
  extractRoomInviteCode,
  normalizeRoomCode,
} from './services/roomHelpers/shared';
import { useGameStore } from './store/useGameStore';
import { useRoomStore } from './store/useRoomStore';
import {
  dismissStorageWarning,
  useStorageWarning,
  type StorageWarningReason,
} from './store/safeStorage';
import {
  downloadGameBackupJson,
  performSafeUiRecovery,
} from './store/recoveryHelpers';
import type {
  DefenseRuleMode,
  MasterActionRequest,
  MasterSkillCheckRequest,
} from './types';

const ArenaTab = lazy(() =>
  loadWithI18n(['arena', 'shared'], () =>
    import('./components/ArenaTab').then((m) => ({ default: m.ArenaTab })),
  ),
);
const MapTab = lazy(() =>
  loadWithI18n(['map', 'master', 'shared'], () =>
    import('./components/MapTab').then((m) => ({ default: m.MapTab })),
  ),
);
const ContestView = lazy(() =>
  loadWithI18n(['contest', 'shared'], () =>
    import('./components/ContestView').then((m) => ({ default: m.ContestView })),
  ),
);
const MasterTab = lazy(() =>
  loadWithI18n(['master', 'trainer', 'shared'], () =>
    import('./components/MasterTab').then((m) => ({ default: m.MasterTab })),
  ),
);
const TeamTab = lazy(() =>
  loadWithI18n(['team', 'trainer', 'shared'], () =>
    import('./components/TeamTab').then((m) => ({ default: m.TeamTab })),
  ),
);
const SkillCheckDialog = lazy(() =>
  loadWithI18n(['skillCheck', 'shared'], () =>
    import('./components/SkillCheckDialog').then((m) => ({
      default: m.SkillCheckDialog,
    })),
  ),
);
const MasterItemRestDialog = lazy(() =>
  loadWithI18n(['master'], () =>
    import('./components/MasterItemRestDialog').then((m) => ({
      default: m.MasterItemRestDialog,
    })),
  ),
);
const PrivacyDialog = lazy(() =>
  loadWithI18n(['privacy'], () =>
    import('./components/PrivacyDialog').then((m) => ({
      default: m.PrivacyDialog,
    })),
  ),
);

function ViewFallback() {
  const { t } = useI18n();
  // Default Italian copy: Caricamento vista...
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
      <span className="text-xs font-medium">{t('shell.loadingView')}</span>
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
      errorMessage: error instanceof Error ? error.message : '',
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
      const isRepeatedCrash =
        this.state.recoveryAttempted || this.state.crashCount > 1;
      return (
        <AppErrorFallback
          scope={this.props.scope}
          errorMessage={this.state.errorMessage}
          isRepeatedCrash={isRepeatedCrash}
          backupStatus={this.state.backupStatus}
          onReload={this.handleReload}
          onSafeRecover={this.handleSafeRecover}
          onExportBackup={this.handleExportBackup}
          onResetDefaults={
            this.props.onResetDefaults ? this.handleResetDefaults : undefined
          }
        />
      );
    }
    return this.props.children;
  }
}

const STORAGE_WARNING_KEYS: Record<StorageWarningReason, TranslationKey> = {
  quota: 'shell.storageWarning.quota',
  security: 'shell.storageWarning.security',
  unavailable: 'shell.storageWarning.unavailable',
  unknown: 'shell.storageWarning.unknown',
};

function describeMasterRequest(
  req: MasterActionRequest,
  t: (key: TranslationKey, params?: TranslationParams) => string,
): string {
  const subject =
    req.subject === 'trainer'
      ? t('shell.request.subjectTrainer')
      : t('shell.request.subjectPokemon');
  if (req.kind === 'skill_check') {
    return t(
      req.opposed
        ? 'shell.request.skillCheckOpposed'
        : 'shell.request.skillCheck',
      { subject },
    );
  }
  if (req.kind === 'arena_reaction') {
    const map: Record<typeof req.reaction, TranslationKey> = {
      dodge: 'shell.request.dodge',
      clash: 'shell.request.clash',
      reaction: 'shell.request.reaction',
      arena_action: 'shell.request.arenaAction',
    };
    return t(map[req.reaction], { subject });
  }
  if (req.kind === 'item_or_rest') {
    const map: Record<typeof req.action, TranslationKey> = {
      item: 'shell.request.item',
      heal: 'shell.request.heal',
      rest: 'shell.request.rest',
    };
    return t(map[req.action], { subject });
  }
  return t(
    req.action === 'deploy' ? 'shell.request.deploy' : 'shell.request.switch',
    { subject },
  );
}

type InviteConflictTransition =
  | { action: 'none' }
  | { action: 'show'; activeRoomCode: string; inviteCode: string }
  | { action: 'promote'; inviteCode: string }
  | { action: 'clear' };

function resolveInviteConflictTransition(
  inviteConflictCode: string | null,
  roomCode: string | null,
  savedRoomCode: string | null,
): InviteConflictTransition {
  if (!inviteConflictCode) {
    return { action: 'none' };
  }
  const activeRoomCode = roomCode ?? savedRoomCode;
  if (!activeRoomCode) {
    return { action: 'promote', inviteCode: inviteConflictCode };
  }
  if (normalizeRoomCode(activeRoomCode) === inviteConflictCode) {
    return { action: 'clear' };
  }
  return {
    action: 'show',
    activeRoomCode,
    inviteCode: inviteConflictCode,
  };
}

function AppShell() {
  const { lang, t } = useI18n();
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
  const clearLocalExtendedCheck = useGameStore(
    (s) => s.clearLocalExtendedCheck,
  );

  const roomCode = useRoomStore((s) => s.roomCode);
  const savedRoomCode = useRoomStore((s) => s.savedRoomCode);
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
  const [manualSkillPrefill, setManualSkillPrefill] =
    useState<SkillCheckPrefill | null>(null);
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
  const [inviteConflictCode, setInviteConflictCode] = useState<string | null>(
    null,
  );
  const [pendingConflictPromotion, setPendingConflictPromotion] = useState<{
    code: string;
  } | null>(null);
  const lastPromotedConflictRef = useRef<{ code: string } | null>(null);
  const completingRequestIdRef = useRef<string | null>(null);

  const inviteConflictTransition = resolveInviteConflictTransition(
    inviteConflictCode,
    roomCode,
    savedRoomCode,
  );
  if (inviteConflictTransition.action === 'clear') {
    setInviteConflictCode(null);
  } else if (inviteConflictTransition.action === 'promote') {
    setInviteConflictCode(null);
    setPendingConflictPromotion({
      code: inviteConflictTransition.inviteCode,
    });
  }

  useEffect(() => {
    if (
      !pendingConflictPromotion ||
      lastPromotedConflictRef.current === pendingConflictPromotion
    ) {
      return;
    }
    lastPromotedConflictRef.current = pendingConflictPromotion;
    const gameState = useGameStore.getState();
    gameState.setPendingInviteRoomCode(pendingConflictPromotion.code);
    if (gameState.uiRole !== null) {
      gameState.setRoomDialogIntent('join');
      gameState.setRoomDialogOpen(true);
    }
  }, [pendingConflictPromotion]);

  const isEffectivePending =
    isRequestPending &&
    activeMasterRequest !== null &&
    locallyCompletedRequestId !== activeMasterRequest.id;

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location?.search) {
      const inviteCode = extractRoomInviteCode(window.location.search);
      if (inviteCode) {
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete('room');
          window.history.replaceState(
            window.history.state,
            '',
            `${url.pathname}${url.search}${url.hash}`,
          );
        } catch {
          // Ignore restricted history origins
        }
        const roomState = useRoomStore.getState();
        const activeCode = roomState.roomCode ?? roomState.savedRoomCode;
        if (activeCode) {
          if (normalizeRoomCode(activeCode) !== inviteCode) {
            setInviteConflictCode(inviteCode);
          }
        } else {
          const gameState = useGameStore.getState();
          gameState.setPendingInviteRoomCode(inviteCode);
          if (gameState.uiRole !== null) {
            gameState.setRoomDialogIntent('join');
            gameState.setRoomDialogOpen(true);
          }
        }
      }
    }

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

  const handleOpenManualSkillCheck = useCallback(
    (prefill?: SkillCheckPrefill) => {
      setSkillRequestOpen(false);
      setExtendedDialogOpen(false);
      setSkillRequestSnapshot(null);
      setManualSkillPrefill(prefill ?? null);
      setExtendedDialogToken((t) => t + 1);
      setManualSkillCheckOpen(true);
    },
    [],
  );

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
        {t('shell.skipToMain')}
      </a>

      {effectiveUiRole !== null ? (
        <Navbar data={data} onOpenSkillCheck={handleOpenManualSkillCheck} />
      ) : (
        <header className="relative z-30 border-b border-[#232323] bg-[#3C3C3B] text-[#F1F1F3] shadow-sm">
          <div
            aria-hidden="true"
            className="h-[3px] w-full"
            style={{
              background:
                'linear-gradient(90deg, #B82525 0%, #D99B26 52%, #38B6C9 100%)',
            }}
          />
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-1.5 sm:px-4 sm:py-2">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#FFFFFF]/20 bg-[#B82525] text-white shadow-xs sm:h-8 sm:w-8">
                <PokeballIcon size={16} className="shrink-0" />
              </div>
              <div className="min-w-0 leading-tight">
                <span className="font-display block truncate text-sm font-extrabold tracking-tight text-white sm:text-[15px]">
                  Pokérole 3.0
                </span>
                <span className="hidden truncate text-[10px] font-medium text-[#BDBDB8] sm:block">
                  {t('nav.brandSubtitle')}
                </span>
              </div>
            </div>
            <ThemeSwitch />
          </div>
        </header>
      )}

      {inviteConflictTransition.action === 'show' && (
        <output
          aria-live="polite"
          className="block border-b px-3 py-2 text-xs text-[var(--pr-text)]"
          style={{
            borderColor:
              'color-mix(in oklab, var(--pr-accent-gold) 48%, var(--pr-border))',
            backgroundColor:
              'color-mix(in oklab, var(--pr-accent-gold) 14%, var(--pr-surface))',
          }}
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <AlertTriangle
                className="h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
                aria-hidden="true"
              />
              <span className="font-medium">
                {lang === 'en'
                  ? `You are already in room ${inviteConflictTransition.activeRoomCode}. Leave it first to join ${inviteConflictTransition.inviteCode}.`
                  : `Sei già nella stanza ${inviteConflictTransition.activeRoomCode}. Esci prima dalla stanza attiva per unirti a ${inviteConflictTransition.inviteCode}.`}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  useGameStore.getState().setRoomDialogOpen(true);
                }}
                className="min-h-8 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-xs font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
              >
                {t('nav.liveRoom')}
              </button>
              <button
                type="button"
                onClick={() => setInviteConflictCode(null)}
                aria-label={t('common.close')}
                className="pr-btn-ghost h-8 w-8 shrink-0 p-0"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </output>
      )}

      {storageWarning.active && !storageWarning.dismissed && storageWarning.reason && (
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
              <span className="font-medium">
                {t(STORAGE_WARNING_KEYS[storageWarning.reason])}
              </span>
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
                <span>{t('errorBoundary.exportBackup')}</span>
              </button>
              <button
                type="button"
                onClick={dismissStorageWarning}
                aria-label={t('shell.closeStorageWarningAria')}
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
                {t('shell.masterRequestBanner', {
                  summary: describeMasterRequest(activeMasterRequest, t),
                })}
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
              {t('shell.reopen')}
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
            {/* Default Italian copy: Caricamento dati ufficiali Pokérole 3.0... */}
            <p className="text-sm font-medium">
              {t('shell.loadingDatabase')}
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
              <span>{t('shell.databaseErrorTitle')}</span>
            </div>
            <p className="mt-2 text-xs text-[var(--pr-text-muted)]">{error}</p>
            <div className="mt-4">
              <button
                type="button"
                onClick={reload}
                className="pr-btn-primary text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('shell.retry')}</span>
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
                    <span>{t('liveRoom.hostAuthMismatchWarning')}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDismissedHostMismatchRoom(roomCode)}
                    aria-label={t('shell.closeHostMismatchAria')}
                    className="pr-btn-ghost h-7 w-7 shrink-0 p-0"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

            {!isWaitingForInitialRoomHydration && activeExtendedCheck && (
              <section
                aria-label={t('shell.extendedCheck.sectionAria')}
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
                                  <StatusDotIndicator
                                    pulse
                                    dotClassName="inline-flex h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--pr-accent-emerald)] ring-2 ring-[var(--pr-accent-emerald)]/35"
                                  />
                                  {t('shell.extendedCheck.statusActive')}
                                </>
                              ) : activeExtendedCheck.status === 'succeeded' ? (
                                <>
                                  <Trophy className="h-3 w-3" aria-hidden="true" />
                                  {t('shell.extendedCheck.statusSucceeded')}
                                </>
                              ) : (
                                <>
                                  <XCircle className="h-3 w-3" aria-hidden="true" />
                                  {t('shell.extendedCheck.statusFailed')}
                                </>
                              )}
                            </span>
                            <span className="font-mono-num rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-text-muted)]">
                              {activeExtendedCheck.maxRounds
                                ? t('shell.extendedCheck.roundOf', {
                                    current: activeExtendedCheck.currentRound,
                                    max: activeExtendedCheck.maxRounds,
                                  })
                                : t('shell.extendedCheck.round', {
                                    current: activeExtendedCheck.currentRound,
                                  })}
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
                                {t('shell.extendedCheck.suggested', {
                                  suggestion: [
                                    activeExtendedCheck.suggestedAttribute
                                      ? getLocalizedAttributeLabel(
                                          activeExtendedCheck.suggestedAttribute,
                                          lang,
                                        )
                                      : '',
                                    activeExtendedCheck.suggestedSkill
                                      ? getLocalizedSkillLabel(
                                          activeExtendedCheck.suggestedSkill,
                                          lang,
                                        )
                                      : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' + '),
                                })}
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
                              <span>{t('shell.extendedCheck.contribute')}</span>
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
                                        : import(
                                            './store/actions/progressionActions'
                                          ).then((m) =>
                                            m.advanceLocalExtendedCheckRound(),
                                          ),
                                    );
                                  }}
                                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <PlusCircle
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  <span>{t('shell.extendedCheck.addRound')}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={extBusy}
                                  onClick={() => {
                                    void runExtendedCheckAction(() =>
                                      isLive
                                        ? closeRoomExtendedCheck()
                                        : import(
                                            './store/actions/progressionActions'
                                          ).then((m) =>
                                            m.closeLocalExtendedCheck(),
                                          ),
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
                                  <span>{t('common.close')}</span>
                                </button>
                              </>
                            )}

                          {canManageExtendedCheck && (
                            <>
                              {/* Default Italian copy: label="Rimuovi barra" */}
                              <IconButton
                                label={t('shell.extendedCheck.removeBar')}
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
                              title={t('shell.extendedCheck.removeBarTitle')}
                                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)] disabled:cursor-not-allowed disabled:opacity-50"
                              />
                            </>
                          )}
                        </div>
                      </div>

                      {/* Animated progress bar */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-semibold">
                          <span className="text-[var(--pr-text-muted)]">
                            {t('shell.extendedCheck.groupProgress')}
                          </span>
                          <span
                            className="font-mono-num font-bold"
                            style={{
                              color:
                                'color-mix(in oklab, var(--pr-accent-gold) 78%, var(--pr-text))',
                            }}
                          >
                            {t('shell.extendedCheck.successesProgress', {
                              current: activeExtendedCheck.currentSuccesses,
                              target: activeExtendedCheck.targetSuccesses,
                              pct,
                            })}
                          </span>
                        </div>
                        <div
                          className="h-2.5 w-full overflow-hidden rounded-full border border-[var(--pr-border)] bg-[var(--pr-surface-inset)]"
                          role="progressbar"
                          aria-valuenow={activeExtendedCheck.currentSuccesses}
                          aria-valuemin={0}
                          aria-valuemax={activeExtendedCheck.targetSuccesses}
                          aria-label={t('shell.extendedCheck.progressAria', {
                            current: activeExtendedCheck.currentSuccesses,
                            target: activeExtendedCheck.targetSuccesses,
                          })}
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
                                {t('shell.extendedCheck.successesWord')}{' '}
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
                                {t('shell.extendedCheck.showAllContributions', {
                                  count: orderedContribs.length,
                                })}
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
                                    {t('shell.extendedCheck.successesWord')}{' '}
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
                  {t('shell.hydration.title')}
                </h2>
                <p className="mt-2 text-sm text-[var(--pr-text-muted)]">
                  {isOnline
                    ? t('shell.hydration.onlineDesc', {
                        roomCode: roomCode ?? '',
                      })
                    : t('shell.hydration.offlineDesc', {
                        roomCode: roomCode ?? '',
                      })}
                </p>
                <p className="mt-2 text-xs text-[var(--pr-text-subtle)]">
                  {t('shell.hydration.hint')}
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
                    <span>{t('shell.hydration.leaveAndReturnLocal')}</span>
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
                  {activeTab === 'team' && (
                    <TeamTab
                      data={data}
                      onOpenSkillCheck={handleOpenManualSkillCheck}
                    />
                  )}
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
                        setExtendedDialogToken((t) => t + 1);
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
            initialMode={
              extendedDialogOpen
                ? 'extended'
                : (manualSkillPrefill?.mode ?? 'standard')
            }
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
            prefillActorKind={
              extendedDialogOpen ? undefined : manualSkillPrefill?.actorKind
            }
            prefillPokemonId={
              extendedDialogOpen ? undefined : manualSkillPrefill?.pokemonId
            }
          />
        </Suspense>
      )}

      {itemRestOpen && (
        <Suspense fallback={null}>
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
        </Suspense>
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
            {t('shell.footer.appName')} (
            <strong className="font-semibold text-[var(--pr-text)]">
              beta-1.0.S
            </strong>
            ) • {t('shell.footer.autoSave')} •{' '}
            {roomCode &&
            (roomStatus === 'connected' || roomStatus === 'reconnecting')
              ? t('shell.footer.liveRoomStatus', {
                  roomCode,
                  status:
                    roomStatus === 'connected'
                      ? t('shell.footer.connected')
                      : t('shell.footer.reconnecting'),
                })
              : t('shell.footer.corebookFormulas')}
          </span>
          <span aria-hidden="true">•</span>
          <button
            type="button"
            onClick={() => setPrivacyOpen(true)}
            className="pr-target-min inline-flex min-h-6 items-center gap-1 px-1.5 font-semibold text-[var(--pr-accent-sky-text)] underline-offset-2 transition-colors hover:underline"
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t('shell.footer.privacyInfo')}</span>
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
