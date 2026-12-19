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
import { normalizeCampaignJournalState } from '../services/roomHelpers';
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
import { LiveRoomDialog } from './LiveRoomDialog';
import { PokedexDialog } from './PokedexDialog';
import { ShopBagDialog } from './ShopBagDialog';
import { SkillCheckDialog } from './SkillCheckDialog';
import { TrainerDialog } from './TrainerDialog';

const TABS: Array<{ id: AppTab; label: string; icon: typeof Users }> = [
  { id: 'team', label: 'Squadra & Schede', icon: Users },
  { id: 'arena', label: 'Arena', icon: Swords },
  { id: 'contest', label: 'Gare', icon: Sparkles },
  { id: 'master', label: 'Pannello Master', icon: Crown },
];

export function Navbar({ data }: { data: GameData | null }) {
  const activeTab = useGameStore((s) => s.activeTab);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const uiRole = useGameStore((s) => s.uiRole);
  const setUiRole = useGameStore((s) => s.setUiRole);
  const roomOpen = useGameStore((s) => s.roomDialogOpen);
  const setRoomOpen = useGameStore((s) => s.setRoomDialogOpen);
  const defenseMode = useGameStore((s) => s.defenseMode);
  const setDefenseMode = useGameStore((s) => s.setDefenseMode);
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

  const isRoleLockedLive = roomStatus === 'connected';
  const effectiveUiRole: 'player' | 'master' | null = isRoleLockedLive
    ? roomRole === 'master'
      ? 'master'
      : 'player'
    : uiRole;
  const visibleTabs =
    effectiveUiRole === 'player' ? TABS.filter((t) => t.id !== 'master') : TABS;

  const isRoomLive = Boolean(
    roomCode && (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const hasActiveContest = Boolean(
    isRoomLive ? roomDoc?.activeContest : localActiveContest,
  );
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
  const [trainerOpen, setTrainerOpen] = useState(false);
  const [checksOpen, setChecksOpen] = useState(false);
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
  const [dismissedSceneTag, setDismissedSceneTag] = useState<string>('');
  const [toast, setToast] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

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
        setChecksOpen(true);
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
    setToast({ kind, text });
    window.setTimeout(() => {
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
    if (!resetConfirm) {
      setResetConfirm(true);
      window.setTimeout(() => setResetConfirm(false), 5000);
      return;
    }
    setResetConfirm(false);
    // Disconnette soltanto il client: la Stanza Live su Firestore non viene toccata.
    await useRoomStore.getState().leaveRoom();
    useGameStore.getState().resetLocalSession();
    showToast('success', 'Sessione locale azzerata. Le Stanze Live non sono state toccate.');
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
    fileInputRef.current?.click();
  };

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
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
    <header className="sticky top-0 z-30 border-b border-[#283142] bg-[#151922]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#303a4f] bg-[#1c222e]">
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
              <circle
                cx="12"
                cy="12"
                r="10"
                fill="#10141c"
                stroke="#e5484d"
                strokeWidth="1.5"
              />
              <path d="M2.5 12a9.5 9.5 0 0 1 19 0h-19Z" fill="#e5484d" />
              <rect x="2" y="11" width="20" height="2" fill="#0d1015" />
              <circle cx="12" cy="12" r="3" fill="#0d1015" />
              <circle cx="12" cy="12" r="1.6" fill="#f1f5f9" />
            </svg>
          </div>
          <div>
            <span className="font-display block text-base font-bold tracking-tight text-slate-100">
              Pokérole 3.0
            </span>
            <span className="block text-[11px] text-slate-400">
              Companion GdR • alpha-3.1.S
            </span>
          </div>
        </div>

        <nav aria-label="Principale" className="order-3 w-full md:order-2 md:w-auto">
          <div
            role="tablist"
            aria-label="Sezioni principali"
            className={`grid gap-1 rounded-xl border border-[#283142] bg-[#10141c] p-1 md:flex ${visibleTabs.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}
          >
            {visibleTabs.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              const showLiveDot = tab.id === 'contest' && hasActiveContest;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  id={`tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative inline-flex flex-col items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors sm:flex-row sm:gap-2 sm:px-3 sm:py-2 sm:text-sm ${
                    selected
                      ? 'bg-[#e5484d] text-white'
                      : 'text-slate-300 hover:bg-[#1c222e] hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="leading-tight text-center">{tab.label}</span>
                  {showLiveDot && (
                    <span
                      className="inline-flex h-2 w-2 shrink-0 rounded-full bg-amber-300 ring-2 ring-amber-400/40 animate-pulse"
                      title="Gara Pokémon in corso"
                      aria-label="Gara Pokémon in corso"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        {effectiveUiRole &&
          (isRoleLockedLive ? (
            <div
              title="Il ruolo è bloccato finché sei in una Stanza Live"
              aria-label={`Ruolo bloccato: ${effectiveUiRole === 'master' ? 'Master' : 'Giocatore'} (Live)`}
              className={`order-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold md:order-3 ${
                effectiveUiRole === 'master'
                  ? 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                  : 'border-sky-500/45 bg-sky-500/15 text-sky-200'
              }`}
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
              className="order-2 flex rounded-lg border border-[#283142] bg-[#10141c] p-0.5 text-xs md:order-3"
            >
              {(['player', 'master'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={effectiveUiRole === r}
                  onClick={() => setUiRole(r)}
                  className={`min-h-9 rounded-md px-3 font-semibold transition-colors ${
                    effectiveUiRole === r
                      ? 'bg-[#303a4f] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {r === 'player' ? 'Giocatore' : 'Master'}
                </button>
              ))}
            </div>
          ))}

        <div className="order-2 flex flex-wrap items-center gap-2 md:order-3">
          <div
            title={`Giorno ${effectiveSceneClock.day} • ${TIME_OF_DAY_LABELS_IT[effectiveSceneClock.timeOfDay]} • Ambiente: ${SCENE_ENVIRONMENT_LABELS_IT[effectiveSceneClock.environment]} (Scena ${effectiveSceneClock.sceneCount})`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#283142] bg-[#10141c] px-2.5 py-1.5 text-xs font-medium text-slate-200"
          >
            {effectiveSceneClock.timeOfDay === 'night' ? (
              <Moon className="h-3.5 w-3.5 text-indigo-300" aria-hidden="true" />
            ) : (
              <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            )}
            <span className="font-mono-num font-bold text-amber-200">
              G{effectiveSceneClock.day}
            </span>
            <span className="text-slate-400">•</span>
            <span>{TIME_OF_DAY_LABELS_IT[effectiveSceneClock.timeOfDay]}</span>
            <span className="hidden text-slate-400 sm:inline">•</span>
            <span className="hidden text-sky-200 sm:inline">
              {SCENE_ENVIRONMENT_LABELS_IT[effectiveSceneClock.environment]}
            </span>
          </div>

          <div className="hidden items-center gap-1.5 rounded-lg border border-[#283142] bg-[#10141c] px-2.5 py-1.5 lg:flex">
            <Shield className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <label
              htmlFor="defense-rule-select"
              className="text-xs text-slate-400"
            >
              Difese:
            </label>
            <select
              id="defense-rule-select"
              value={effectiveDefenseMode}
              onChange={(e) => {
                const mode = e.target.value as 'videogame' | 'tabletop';
                setDefenseMode(mode);
                if (isRoomLive) {
                  void setRoomDefenseMode(mode);
                }
              }}
              className="bg-transparent text-xs font-medium text-slate-100 focus:outline-none"
            >
              <option value="videogame" className="bg-[#151922]">
                Videogioco (Vit / Per)
              </option>
              <option value="tabletop" className="bg-[#151922]">
                Tavolo (Vit / Vit)
              </option>
            </select>
          </div>

          {isRoomLive && roomCode ? (
            <div className="inline-flex items-center overflow-hidden rounded-lg border border-emerald-500/45 bg-emerald-500/10">
              <button
                type="button"
                onClick={() => setRoomOpen(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/20"
                title="Gestisci Stanza Live"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    roomIsOnline && roomStatus === 'connected'
                      ? 'bg-emerald-400 animate-pulse'
                      : 'bg-amber-400'
                  }`}
                  aria-hidden="true"
                />
                <span>Stanza</span>
                <span className="font-mono-num font-bold">{roomCode}</span>
                {participantCount > 0 && (
                  <span className="rounded bg-emerald-500/20 px-1 text-[10px] text-emerald-200">
                    {participantCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={handleCopyRoomCode}
                aria-label="Copia codice stanza"
                title="Copia codice stanza"
                className="inline-flex min-h-7 min-w-7 items-center justify-center border-l border-emerald-500/35 px-2 py-1.5 text-emerald-200 transition-colors hover:bg-emerald-500/20"
              >
                {navCopied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setRoomOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#1c222e] px-2.5 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:bg-[#262f40]"
            >
              <Radio className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>Stanza Live</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setPokedexOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#1c222e] px-2.5 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:bg-[#262f40]"
          >
            <BookOpen className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            <span>Pokédex</span>
            {pokedexCaughtCount > 0 && (
              <span className="font-mono-num rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                {pokedexCaughtCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setJournalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#1c222e] px-2.5 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:bg-[#262f40]"
            title="Apri Diario e Bacheca di Campagna"
          >
            <ScrollText className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            <span>Diario</span>
            {activeObjectivesCount > 0 && (
              <span className="font-mono-num rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
                {activeObjectivesCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShopOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#1c222e] px-2.5 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:bg-[#262f40]"
          >
            <Backpack className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            <span>Zaino &amp; Shop</span>
          </button>

          <button
            type="button"
            onClick={() => setChecksOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#1c222e] px-2.5 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:bg-[#262f40]"
          >
            <Dices className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            <span>Prove</span>
          </button>

          <button
            type="button"
            onClick={() => setTrainerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#1c222e] px-2.5 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:bg-[#262f40]"
          >
            <User className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            <span>{trainer.name}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setHelpInitialTab('cheatsheet');
              setHelpInitialGuideRole(undefined);
              setHelpOpenToken((n) => n + 1);
              setHelpOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1.5 text-xs font-medium text-sky-100 transition-colors hover:bg-sky-500/20"
            title="Apri Cheat-Sheet Pokérole 3.0 e Guida Rapida"
          >
            <HelpCircle className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
            <span>Regole &amp; Guida</span>
          </button>

          <div ref={dataMenuRef} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={dataMenuOpen}
              onClick={() => {
                setDataMenuOpen((prev) => {
                  if (prev) setResetConfirm(false);
                  return !prev;
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#1c222e] px-2.5 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:bg-[#262f40]"
            >
              <Database className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
              <span>Dati</span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                  dataMenuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {dataMenuOpen && (
              <div
                role="menu"
                aria-label="Gestione dati locali"
                className="absolute right-0 z-40 mt-1.5 w-52 rounded-xl border border-[#283142] bg-[#161c28] p-1.5 shadow-xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setDataMenuOpen(false);
                    handleExport();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-100 transition-colors hover:bg-[#262f40]"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Esporta JSON</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setDataMenuOpen(false);
                    handleImportClick();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-100 transition-colors hover:bg-[#262f40]"
                >
                  <Upload className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                  <span>Importa JSON</span>
                </button>

                <div className="my-1 border-t border-[#283142]" role="separator" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    if (resetConfirm) {
                      setDataMenuOpen(false);
                    }
                    void handleResetLocal();
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                    resetConfirm
                      ? 'bg-red-500/20 text-red-100 hover:bg-red-500/30'
                      : 'text-red-200 hover:bg-red-500/15'
                  }`}
                >
                  <RotateCcw className="h-3.5 w-3.5 text-red-400" aria-hidden="true" />
                  <span>
                    {resetConfirm ? 'Conferma reset?' : 'Reset Sessione'}
                  </span>
                </button>
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChange}
            className="sr-only"
            aria-label="Seleziona file JSON da importare"
          />
        </div>
      </div>

      <div aria-live="polite" className="mx-auto max-w-7xl px-4">
        {activeNarrativeReminders.length > 0 && (
          <div
            role="status"
            className="mb-3 flex items-start justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <Sparkles
                className="h-4 w-4 shrink-0 text-amber-400"
                aria-hidden="true"
              />
              <span className="font-bold text-amber-200">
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
              className="shrink-0 rounded p-0.5 text-amber-200/80 hover:bg-amber-500/20 hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
        {toast && (
          <div
            role="status"
            className={`mb-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
              toast.kind === 'success'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-red-500/40 bg-red-500/10 text-red-200'
            }`}
          >
            {toast.kind === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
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
      <SkillCheckDialog
        open={checksOpen}
        onClose={() => setChecksOpen(false)}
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
