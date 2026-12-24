import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Backpack,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Crown,
  Database,
  Dices,
  Download,
  HelpCircle,
  Lock,
  Moon,
  Radio,
  RotateCcw,
  ScrollText,
  Shield,
  Sparkles,
  Sun,
  Swords,
  Upload,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  SCENE_ENVIRONMENT_LABELS_IT,
  TIME_OF_DAY_LABELS_IT,
  getNarrativeAbilityReminders,
  normalizePokedexTracker,
  normalizeSceneClock,
} from '../engine';
import type { GameData } from '../hooks/useGameData';
import {
  normalizeArenaState,
  normalizeCampaignJournalState,
} from '../services/roomHelpers';
import { useGameStore, type AppTab } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import { CampaignJournalDialog } from './CampaignJournalDialog';
import {
  HELP_OPEN_EVENT,
  HelpReferenceDialog,
  type HelpCheatSection,
  type HelpGuideRole,
  type HelpMainTab,
  type HelpNavTarget,
  type HelpOpenEventDetail,
} from './HelpReferenceDialog';
import { PokeballIcon } from './icons';
import { LiveRoomDialog } from './LiveRoomDialog';
import { PokedexDialog } from './PokedexDialog';
import { ShopBagDialog } from './ShopBagDialog';
import { ThemeSwitch } from './ThemeSwitch';
import { TrainerDialog } from './TrainerDialog';

const LIVE_DEFENSE_MODE_LOCK_TITLE =
  'Solo il Master può cambiare la regola Difese in Stanza Live';
const LIVE_IMPORT_BLOCKED_MSG =
  'Disabilitato in Stanza Live: esci dalla stanza per importare un backup locale oppure usa Ripristina Snapshot nel Pannello Master.';

const TABS: Array<{ id: AppTab; label: string; icon: typeof Users }> = [
  { id: 'team', label: 'Squadra & Schede', icon: Users },
  { id: 'arena', label: 'Arena', icon: Swords },
  { id: 'contest', label: 'Gare', icon: Sparkles },
  { id: 'master', label: 'Pannello Master', icon: Crown },
];

interface NavbarProps {
  data: GameData | null;
  onOpenSkillCheck?: () => void;
}

export function Navbar({ data, onOpenSkillCheck }: NavbarProps) {
  const activeTab = useGameStore((s) => s.activeTab);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const uiRole = useGameStore((s) => s.uiRole);
  const setUiRole = useGameStore((s) => s.setUiRole);
  const roomOpen = useGameStore((s) => s.roomDialogOpen);
  const setRoomOpen = useGameStore((s) => s.setRoomDialogOpen);
  const defenseMode = useGameStore((s) => s.defenseMode);
  const setDefenseMode = useGameStore((s) => s.setDefenseMode);
  const localArena = useGameStore((s) => s.arena);
  const localSceneClock = useGameStore((s) => s.sceneClock);
  const localActiveContest = useGameStore((s) => s.activeContest);
  const localCampaignJournal = useGameStore((s) => s.campaignJournal);
  const trainer = useGameStore((s) => s.trainer);
  const team = useGameStore((s) => s.team);
  const exportStateJson = useGameStore((s) => s.exportStateJson);
  const importStateJson = useGameStore((s) => s.importStateJson);

  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const roomRole = useRoomStore((s) => s.role);
  const roomDoc = useRoomStore((s) => s.roomDoc);
  const roomPlayerId = useRoomStore((s) => s.playerId);
  const roomIsOnline = useRoomStore((s) => s.isOnline);
  const setRoomDefenseMode = useRoomStore((s) => s.setRoomDefenseMode);

  const isRoomLive = Boolean(
    roomCode && (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const isRoleLockedLive = isRoomLive;
  const isLiveReadOnlyDefenseMode = isRoomLive && roomRole !== 'master';
  const effectiveUiRole: 'player' | 'master' | null = isRoleLockedLive
    ? roomRole === 'master'
      ? 'master'
      : 'player'
    : uiRole;
  const visibleTabs =
    effectiveUiRole === 'player' ? TABS.filter((t) => t.id !== 'master') : TABS;
  const hasActiveContest = Boolean(
    isRoomLive ? roomDoc?.activeContest : localActiveContest,
  );
  const hasActiveBattle =
    normalizeArenaState(isRoomLive && roomDoc ? roomDoc.arena : localArena)
      .battleStatus === 'active';
  const effectiveDefenseMode =
    isRoomLive && roomDoc ? roomDoc.defenseMode : defenseMode;
  const effectiveSceneClock =
    isRoomLive && roomDoc
      ? normalizeSceneClock(roomDoc.sceneClock)
      : normalizeSceneClock(localSceneClock);
  const participantCount = roomDoc
    ? Object.keys(roomDoc.players ?? {}).length
    : 0;
  const pokedexCaughtCount = normalizePokedexTracker(
    isRoomLive && roomDoc?.players?.[roomPlayerId]?.pokedex
      ? roomDoc.players[roomPlayerId].pokedex
      : trainer.pokedex,
  ).caughtSpeciesIds.length;
  const activeObjectivesCount = normalizeCampaignJournalState(
    isRoomLive && roomDoc ? roomDoc.campaignJournal : localCampaignJournal,
  ).objectives.filter((o) => !o.completed).length;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dataMenuRef = useRef<HTMLDivElement>(null);
  const copyTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);
  const [trainerOpen, setTrainerOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [pokedexOpen, setPokedexOpen] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpInitialTab, setHelpInitialTab] = useState<HelpMainTab>('cheatsheet');
  const [helpInitialCheatSection, setHelpInitialCheatSection] =
    useState<HelpCheatSection>('checks');
  const [helpInitialGuideRole, setHelpInitialGuideRole] = useState<
    HelpGuideRole | undefined
  >(undefined);
  const [helpOpenToken, setHelpOpenToken] = useState(0);
  const [dataMenuOpen, setDataMenuOpen] = useState(false);
  const [navCopied, setNavCopied] = useState(false);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [dismissedSceneTag, setDismissedSceneTag] = useState<string>('');
  const [toast, setToast] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const handleOpenHelp = (event: Event) => {
      const detail = (event as CustomEvent<HelpOpenEventDetail>).detail;
      setHelpInitialTab(detail?.tab ?? 'cheatsheet');
      setHelpInitialCheatSection(detail?.cheatSection ?? 'checks');
      setHelpInitialGuideRole(detail?.guideRole);
      setHelpOpenToken((n) => n + 1);
      setHelpOpen(true);
    };
    window.addEventListener(HELP_OPEN_EVENT, handleOpenHelp);
    return () => {
      window.removeEventListener(HELP_OPEN_EVENT, handleOpenHelp);
    };
  }, []);

  useEffect(() => {
    if (!dataMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        dataMenuRef.current &&
        !dataMenuRef.current.contains(event.target as Node)
      ) {
        setDataMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDataMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [dataMenuOpen]);

  const handleHelpNavigate = (target: HelpNavTarget) => {
    if (target.kind === 'tab') {
      if (target.tab === 'master' && effectiveUiRole === 'player') {
        setActiveTab('team');
        return;
      }
      setActiveTab(target.tab);
      return;
    }
    switch (target.dialog) {
      case 'trainer':
        setTrainerOpen(true);
        break;
      case 'pokedex':
        setPokedexOpen(true);
        break;
      case 'journal':
        setJournalOpen(true);
        break;
      case 'shop':
        setShopOpen(true);
        break;
      case 'checks':
        onOpenSkillCheck?.();
        break;
      case 'room':
        setRoomOpen(true);
        break;
    }
  };

  const currentSceneTag = `${effectiveSceneClock.day}-${effectiveSceneClock.sceneCount}`;
  const activeNarrativeReminders =
    effectiveSceneClock.sceneCount > 1 && dismissedSceneTag !== currentSceneTag
      ? getNarrativeAbilityReminders(
          effectiveUiRole === 'master' && isRoomLive && roomDoc
            ? Object.values(roomDoc.players ?? {}).flatMap((p) =>
                (p.team ?? []).map((pokemon) => ({
                  ownerName: p.trainerName,
                  pokemon,
                })),
              )
            : team.map((pokemon) => ({ pokemon })),
          effectiveSceneClock.timeOfDay === 'day' && effectiveSceneClock.day > 1
            ? 'day'
            : 'scene',
        )
      : [];

  const showToast = (kind: 'success' | 'error', text: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ kind, text });
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast((current) => (current?.text === text ? null : current));
    }, 4500);
  };

  const handleCopyRoomCode = async () => {
    if (!roomCode) return;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    let copied = false;
    try {
      await navigator.clipboard.writeText(roomCode);
      copied = true;
    } catch {
      const previousFocus = document.activeElement as HTMLElement | null;
      const field = document.createElement('textarea');
      field.value = roomCode;
      field.setAttribute('readonly', '');
      field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
      document.body.append(field);
      field.select();
      try {
        copied = document.execCommand('copy');
      } finally {
        field.remove();
        previousFocus?.focus({ preventScroll: true });
      }
    }

    if (copied) {
      setNavCopied(true);
      showToast('success', `Codice stanza ${roomCode} copiato negli appunti.`);
      copyTimerRef.current = window.setTimeout(() => {
        setNavCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    } else {
      showToast('error', 'Impossibile copiare automaticamente il codice.');
    }
  };

  const handleResetLocal = async () => {
    if (resetBusy) return;
    if (!resetConfirm) {
      setResetConfirm(true);
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
      resetTimerRef.current = window.setTimeout(() => {
        resetTimerRef.current = null;
        setResetConfirm(false);
      }, 5000);
      return;
    }
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    setResetConfirm(false);
    setResetBusy(true);
    try {
      // Disconnette soltanto il client: la Stanza Live su Firestore non viene toccata.
      await useRoomStore.getState().leaveRoom();
      useGameStore.getState().resetLocalSession();
      showToast(
        'success',
        'Sessione locale azzerata. Le Stanze Live non sono state toccate.',
      );
    } catch {
      showToast('error', 'Errore durante il reset della sessione locale.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleExport = () => {
    const json = exportStateJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    anchor.href = url;
    anchor.download = `pokerole-3-backup-${dateStamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    showToast('success', 'Backup JSON esportato con successo.');
  };

  const handleImportClick = () => {
    if (isRoomLive) {
      showToast('error', LIVE_IMPORT_BLOCKED_MSG);
      return;
    }
    fileInputRef.current?.click();
  };

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    if (isRoomLive) {
      event.target.value = '';
      showToast('error', LIVE_IMPORT_BLOCKED_MSG);
      return;
    }
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const content = await file.text();
      const result = importStateJson(content);
      if (result.ok) {
        showToast(
          'success',
          `Importati ${result.count} Pokémon e scheda Allenatore.`,
        );
      } else {
        showToast('error', result.error);
      }
    } catch {
      showToast('error', 'Impossibile leggere il file selezionato.');
    }
  };

  return (
    <header
      className="sticky top-0 z-30 border-b border-[var(--pr-border)] backdrop-blur-md"
      style={{
        backgroundColor:
          'color-mix(in oklab, var(--pr-bg-elevated) 94%, transparent)',
      }}
    >
      <div
        aria-hidden="true"
        className="h-0.5 w-full"
        style={{
          background:
            'linear-gradient(90deg, var(--pr-accent-crimson) 0%, var(--pr-accent-gold) 52%, var(--pr-accent-sky) 100%)',
        }}
      />
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-[var(--pr-accent-crimson)] shadow-xs"
            style={{
              backgroundColor:
                'color-mix(in oklab, var(--pr-accent-crimson) 12%, var(--pr-surface))',
              borderColor:
                'color-mix(in oklab, var(--pr-accent-crimson) 38%, var(--pr-border))',
            }}
          >
            <PokeballIcon size={21} className="shrink-0" />
          </div>
          <div className="min-w-0">
            <span className="font-display block truncate text-base font-extrabold tracking-tight text-[var(--pr-text)]">
              Pokérole 3.0
            </span>
            <span className="block truncate text-[11px] font-medium text-[var(--pr-text-muted)]">
              Companion GdR • alpha-4.3.S
            </span>
          </div>
        </div>

        {effectiveUiRole !== null && (
          <nav aria-label="Principale" className="order-3 w-full md:order-2 md:w-auto">
            <div
              role="tablist"
              aria-label="Sezioni principali"
              className={`grid gap-1 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-1 md:flex ${visibleTabs.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}
            >
              {visibleTabs.map((tab) => {
                const Icon = tab.icon;
                const selected = activeTab === tab.id;
                const showLiveContestDot = tab.id === 'contest' && hasActiveContest;
                const showLiveBattleDot = tab.id === 'arena' && hasActiveBattle;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    id={`tab-${tab.id}`}
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative inline-flex min-h-9 flex-col items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-all sm:flex-row sm:gap-2 sm:px-3 sm:py-2 sm:text-sm ${
                      selected
                        ? 'bg-[var(--pr-accent-crimson)] text-white shadow-xs'
                        : 'text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="text-center leading-tight">{tab.label}</span>
                    {selected && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-2.5 bottom-0.5 hidden h-0.5 rounded-full bg-[var(--pr-accent-gold)] sm:block"
                      />
                    )}
                    {showLiveContestDot && (
                      <span
                        className="inline-flex h-2 w-2 shrink-0 rounded-full bg-[var(--pr-accent-gold)] ring-2 ring-[var(--pr-accent-gold)]/40 animate-pulse"
                        title="Gara Pokémon in corso"
                        aria-label="Gara Pokémon in corso"
                      />
                    )}
                    {showLiveBattleDot && (
                      <span
                        className={`inline-flex h-2 w-2 shrink-0 rounded-full bg-[var(--pr-accent-crimson)] ring-2 animate-pulse ${
                          selected
                            ? 'ring-white/80'
                            : 'ring-[var(--pr-accent-crimson)]/40'
                        }`}
                        title="Battaglia in corso"
                        aria-label="Battaglia in corso"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </nav>
        )}

        <div className="order-2 flex items-center md:order-2">
          <ThemeSwitch />
        </div>

        {effectiveUiRole &&
          (isRoleLockedLive ? (
            <div
              title="Il ruolo è bloccato finché sei in una Stanza Live"
              aria-label={`Ruolo bloccato: ${effectiveUiRole === 'master' ? 'Master' : 'Giocatore'} (Live)`}
              className="order-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-bold md:order-3"
              style={
                effectiveUiRole === 'master'
                  ? {
                      borderColor:
                        'color-mix(in oklab, var(--pr-accent-gold) 50%, var(--pr-border))',
                      backgroundColor:
                        'color-mix(in oklab, var(--pr-accent-gold) 15%, var(--pr-surface))',
                      color:
                        'color-mix(in oklab, var(--pr-accent-gold) 72%, var(--pr-text))',
                    }
                  : {
                      borderColor:
                        'color-mix(in oklab, var(--pr-accent-sky) 50%, var(--pr-border))',
                      backgroundColor:
                        'color-mix(in oklab, var(--pr-accent-sky) 15%, var(--pr-surface))',
                      color:
                        'color-mix(in oklab, var(--pr-accent-sky) 75%, var(--pr-text))',
                    }
              }
            >
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {effectiveUiRole === 'master'
                  ? 'Master (Live)'
                  : 'Giocatore (Live)'}
              </span>
            </div>
          ) : (
            <div
              role="group"
              aria-label="Ruolo"
              className="order-2 flex rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-0.5 text-xs md:order-3"
            >
              {(['player', 'master'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={effectiveUiRole === r}
                  onClick={() => setUiRole(r)}
                  className={`min-h-8 rounded-md px-2.5 font-semibold transition-colors sm:min-h-9 sm:px-3 ${
                    effectiveUiRole === r
                      ? 'border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text)] shadow-xs'
                      : 'border border-transparent text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                  }`}
                >
                  {r === 'player' ? 'Giocatore' : 'Master'}
                </button>
              ))}
            </div>
          ))}

        <div className="order-2 flex flex-wrap items-center gap-1.5 sm:gap-2 md:order-3">
          <div
            title={`Giorno ${effectiveSceneClock.day} • ${TIME_OF_DAY_LABELS_IT[effectiveSceneClock.timeOfDay]} • Ambiente: ${SCENE_ENVIRONMENT_LABELS_IT[effectiveSceneClock.environment]} (Scena ${effectiveSceneClock.sceneCount})`}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-1 text-xs font-medium text-[var(--pr-text)] sm:px-2.5 sm:py-1.5"
          >
            {effectiveSceneClock.timeOfDay === 'night' ? (
              <Moon
                className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-violet)]"
                aria-hidden="true"
              />
            ) : (
              <Sun
                className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-gold)]"
                aria-hidden="true"
              />
            )}
            <span
              className="font-mono-num font-bold"
              style={{
                color:
                  'color-mix(in oklab, var(--pr-accent-gold) 78%, var(--pr-text))',
              }}
            >
              G{effectiveSceneClock.day}
            </span>
            <span className="text-[var(--pr-text-subtle)]">•</span>
            <span>{TIME_OF_DAY_LABELS_IT[effectiveSceneClock.timeOfDay]}</span>
            <span className="hidden text-[var(--pr-text-subtle)] sm:inline">•</span>
            <span
              className="hidden sm:inline"
              style={{
                color:
                  'color-mix(in oklab, var(--pr-accent-sky) 78%, var(--pr-text))',
              }}
            >
              {SCENE_ENVIRONMENT_LABELS_IT[effectiveSceneClock.environment]}
            </span>
          </div>

          <div
            title={
              isLiveReadOnlyDefenseMode
                ? LIVE_DEFENSE_MODE_LOCK_TITLE
                : undefined
            }
            className="hidden items-center gap-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 lg:flex"
          >
            <Shield
              className="h-3.5 w-3.5 shrink-0 text-[var(--pr-text-muted)]"
              aria-hidden="true"
            />
            <label
              htmlFor="defense-rule-select"
              className="text-xs text-[var(--pr-text-muted)]"
            >
              Difese:
            </label>
            <select
              id="defense-rule-select"
              value={effectiveDefenseMode}
              disabled={isLiveReadOnlyDefenseMode}
              title={
                isLiveReadOnlyDefenseMode
                  ? LIVE_DEFENSE_MODE_LOCK_TITLE
                  : undefined
              }
              onChange={(e) => {
                if (isLiveReadOnlyDefenseMode) return;
                const mode = e.target.value as 'videogame' | 'tabletop';
                setDefenseMode(mode);
                if (isRoomLive) {
                  void setRoomDefenseMode(mode);
                }
              }}
              className="bg-transparent text-xs font-semibold text-[var(--pr-text)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
            >
              <option
                value="videogame"
                className="bg-[var(--pr-surface)] text-[var(--pr-text)]"
              >
                Videogioco (Vit / Per)
              </option>
              <option
                value="tabletop"
                className="bg-[var(--pr-surface)] text-[var(--pr-text)]"
              >
                Tavolo (Vit / Vit)
              </option>
            </select>
          </div>

          {isRoomLive && roomCode ? (
            <div
              className="inline-flex min-h-8 items-center overflow-hidden rounded-lg border"
              style={{
                borderColor:
                  'color-mix(in oklab, var(--pr-accent-emerald) 48%, var(--pr-border))',
                backgroundColor:
                  'color-mix(in oklab, var(--pr-accent-emerald) 12%, var(--pr-surface))',
              }}
            >
              <button
                type="button"
                onClick={() => setRoomOpen(true)}
                className="inline-flex min-h-8 items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
                title="Gestisci Stanza Live"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    roomIsOnline && roomStatus === 'connected'
                      ? 'bg-[var(--pr-accent-emerald)] animate-pulse'
                      : 'bg-[var(--pr-accent-gold)]'
                  }`}
                  aria-hidden="true"
                />
                <span>Stanza</span>
                <span className="font-mono-num font-bold">{roomCode}</span>
                {participantCount > 0 && (
                  <span
                    className="font-mono-num rounded px-1 text-[10px] font-bold"
                    style={{
                      backgroundColor:
                        'color-mix(in oklab, var(--pr-accent-emerald) 22%, transparent)',
                      color:
                        'color-mix(in oklab, var(--pr-accent-emerald) 78%, var(--pr-text))',
                    }}
                  >
                    {participantCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={handleCopyRoomCode}
                aria-label="Copia codice stanza"
                title="Copia codice stanza"
                className="inline-flex min-h-8 min-w-8 items-center justify-center border-l px-2 py-1 text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
                style={{
                  borderColor:
                    'color-mix(in oklab, var(--pr-accent-emerald) 38%, var(--pr-border))',
                }}
              >
                {navCopied ? (
                  <Check
                    className="h-3.5 w-3.5 text-[var(--pr-accent-emerald)]"
                    aria-hidden="true"
                  />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setRoomOpen(true)}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1.5 text-xs font-medium text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
            >
              <Radio
                className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-emerald)]"
                aria-hidden="true"
              />
              <span>Stanza Live</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setPokedexOpen(true)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1.5 text-xs font-medium text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
          >
            <BookOpen
              className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-sky)]"
              aria-hidden="true"
            />
            <span>Pokédex</span>
            {pokedexCaughtCount > 0 && (
              <span
                className="font-mono-num rounded px-1.5 py-0.5 text-[10px] font-bold"
                style={{
                  backgroundColor:
                    'color-mix(in oklab, var(--pr-accent-emerald) 18%, transparent)',
                  color:
                    'color-mix(in oklab, var(--pr-accent-emerald) 78%, var(--pr-text))',
                }}
              >
                {pokedexCaughtCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setJournalOpen(true)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1.5 text-xs font-medium text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
            title="Apri Diario e Bacheca di Campagna"
          >
            <ScrollText
              className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-gold)]"
              aria-hidden="true"
            />
            <span>Diario</span>
            {activeObjectivesCount > 0 && (
              <span
                className="font-mono-num rounded px-1.5 py-0.5 text-[10px] font-bold"
                style={{
                  backgroundColor:
                    'color-mix(in oklab, var(--pr-accent-gold) 20%, transparent)',
                  color:
                    'color-mix(in oklab, var(--pr-accent-gold) 78%, var(--pr-text))',
                }}
              >
                {activeObjectivesCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShopOpen(true)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1.5 text-xs font-medium text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
          >
            <Backpack
              className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-teal)]"
              aria-hidden="true"
            />
            <span>Zaino &amp; Shop</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenSkillCheck?.()}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1.5 text-xs font-medium text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
          >
            <Dices
              className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-gold)]"
              aria-hidden="true"
            />
            <span>Prove</span>
          </button>

          <button
            type="button"
            onClick={() => setTrainerOpen(true)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1.5 text-xs font-medium text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
          >
            <User
              className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-crimson)]"
              aria-hidden="true"
            />
            <span className="max-w-[110px] truncate">{trainer.name}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setHelpInitialTab('cheatsheet');
              setHelpInitialGuideRole(undefined);
              setHelpOpenToken((n) => n + 1);
              setHelpOpen(true);
            }}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors hover:bg-[var(--pr-surface-hover)]"
            style={{
              borderColor:
                'color-mix(in oklab, var(--pr-accent-sky) 46%, var(--pr-border))',
              backgroundColor:
                'color-mix(in oklab, var(--pr-accent-sky) 12%, var(--pr-surface))',
              color:
                'color-mix(in oklab, var(--pr-accent-sky) 75%, var(--pr-text))',
            }}
            title="Apri Cheat-Sheet Pokérole 3.0 e Guida Rapida"
          >
            <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Regole &amp; Guida</span>
          </button>

          <div ref={dataMenuRef} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={dataMenuOpen}
              onClick={() => {
                setDataMenuOpen((prev) => {
                  if (prev) {
                    setResetConfirm(false);
                    if (resetTimerRef.current !== null) {
                      window.clearTimeout(resetTimerRef.current);
                      resetTimerRef.current = null;
                    }
                  }
                  return !prev;
                });
              }}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1.5 text-xs font-medium text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
            >
              <Database
                className="h-3.5 w-3.5 shrink-0 text-[var(--pr-text-muted)]"
                aria-hidden="true"
              />
              <span>Dati</span>
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-[var(--pr-text-muted)] transition-transform ${
                  dataMenuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {dataMenuOpen && (
              <div
                role="menu"
                aria-label="Gestione dati locali"
                className="absolute right-0 z-40 mt-1.5 w-56 rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-1.5 shadow-xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setDataMenuOpen(false);
                    handleExport();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
                >
                  <Download
                    className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-emerald)]"
                    aria-hidden="true"
                  />
                  <span>Esporta JSON</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  disabled={isRoomLive}
                  title={isRoomLive ? LIVE_IMPORT_BLOCKED_MSG : undefined}
                  onClick={() => {
                    if (isRoomLive) return;
                    setDataMenuOpen(false);
                    handleImportClick();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Upload
                    className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-sky)]"
                    aria-hidden="true"
                  />
                  <span>Importa JSON</span>
                </button>
                {isRoomLive && (
                  <p className="px-2.5 pb-1.5 text-[10px] leading-snug text-[var(--pr-text-muted)]">
                    Disabilitato in Stanza Live: esci dalla stanza per importare
                    un backup locale oppure usa Ripristina Snapshot nel Pannello
                    Master.
                  </p>
                )}

                <div
                  className="my-1 border-t border-[var(--pr-border)]"
                  role="separator"
                />

                <button
                  type="button"
                  role="menuitem"
                  disabled={resetBusy}
                  onClick={() => {
                    if (resetBusy) return;
                    if (resetConfirm) {
                      setDataMenuOpen(false);
                    }
                    void handleResetLocal();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                  style={{
                    backgroundColor: resetConfirm
                      ? 'color-mix(in oklab, var(--pr-accent-crimson) 20%, transparent)'
                      : 'transparent',
                    color: 'var(--pr-accent-crimson)',
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {resetBusy
                      ? 'Azzeramento...'
                      : resetConfirm
                        ? 'Conferma reset?'
                        : 'Reset Sessione'}
                  </span>
                </button>
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            disabled={isRoomLive}
            onChange={handleFileChange}
            className="sr-only"
            aria-label="Seleziona file JSON da importare"
          />
        </div>
      </div>

      <div aria-live="polite" className="mx-auto max-w-7xl px-3 sm:px-4">
        {activeNarrativeReminders.length > 0 && (
          <div
            role="status"
            className="mb-3 flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-xs text-[var(--pr-text)]"
            style={{
              borderColor:
                'color-mix(in oklab, var(--pr-accent-gold) 45%, var(--pr-border))',
              backgroundColor:
                'color-mix(in oklab, var(--pr-accent-gold) 12%, var(--pr-surface))',
            }}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <Sparkles
                className="h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
                aria-hidden="true"
              />
              <span
                className="font-bold"
                style={{
                  color:
                    'color-mix(in oklab, var(--pr-accent-gold) 75%, var(--pr-text))',
                }}
              >
                Promemoria Scena / Giorno {effectiveSceneClock.day}:
              </span>
              <span>
                {activeNarrativeReminders
                  .map(
                    (r) =>
                      `${r.pokemonNickname}${r.ownerName ? ` (${r.ownerName})` : ''} [${r.abilityNameIt}: ${r.noteIt}]`,
                  )
                  .join(' • ')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDismissedSceneTag(currentSceneTag)}
              aria-label="Chiudi promemoria abilità"
              className="shrink-0 rounded p-0.5 text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
        {toast && (
          <div
            role="status"
            className="mb-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium text-[var(--pr-text)]"
            style={
              toast.kind === 'success'
                ? {
                    borderColor:
                      'color-mix(in oklab, var(--pr-accent-emerald) 45%, var(--pr-border))',
                    backgroundColor:
                      'color-mix(in oklab, var(--pr-accent-emerald) 12%, var(--pr-surface))',
                  }
                : {
                    borderColor:
                      'color-mix(in oklab, var(--pr-accent-crimson) 45%, var(--pr-border))',
                    backgroundColor:
                      'color-mix(in oklab, var(--pr-accent-crimson) 12%, var(--pr-surface))',
                  }
            }
          >
            {toast.kind === 'success' ? (
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-[var(--pr-accent-emerald)]"
                aria-hidden="true"
              />
            ) : (
              <AlertCircle
                className="h-4 w-4 shrink-0 text-[var(--pr-accent-crimson)]"
                aria-hidden="true"
              />
            )}
            <span>{toast.text}</span>
          </div>
        )}
      </div>

      <TrainerDialog open={trainerOpen} onClose={() => setTrainerOpen(false)} />
      <PokedexDialog
        open={pokedexOpen}
        onClose={() => setPokedexOpen(false)}
        data={data}
      />
      <CampaignJournalDialog
        open={journalOpen}
        onClose={() => setJournalOpen(false)}
      />
      <ShopBagDialog
        open={shopOpen}
        onClose={() => setShopOpen(false)}
        data={data}
      />
      <LiveRoomDialog open={roomOpen} onClose={() => setRoomOpen(false)} />
      <HelpReferenceDialog
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        role={effectiveUiRole === 'master' ? 'master' : 'player'}
        initialTab={helpInitialTab}
        initialCheatSection={helpInitialCheatSection}
        initialGuideRole={helpInitialGuideRole}
        openToken={helpOpenToken}
        onNavigate={handleHelpNavigate}
      />
    </header>
  );
}
