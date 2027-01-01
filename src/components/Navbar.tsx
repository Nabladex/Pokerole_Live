import {
  Suspense,
  lazy,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
  Map as MapIcon,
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
  getNarrativeAbilityReminders,
  normalizeSceneClock,
} from '../engine/sceneClock';
import { normalizePokedexTracker } from '../engine/trainerNormalize';
import type { GameData } from '../hooks/useGameData';
import {
  getLocalizedAbilityName,
  getLocalizedSceneEnvironmentLabel,
  getLocalizedTimeOfDayLabel,
  loadWithI18n,
  useI18n,
  type TranslationKey,
} from '../i18n';
import {
  AccessibleIconBadge,
  PokeballIcon,
  StatusDotIndicator,
} from './icons/CorebookSymbols';
import { IconButton } from './ui/IconButton';
import { useMenuKeyboard } from '../hooks/useMenuKeyboard';
import { useRovingTablist } from '../hooks/useRovingTablist';
import type { ItemCategory } from '../types';
import {
  normalizeCampaignJournalState,
} from '../services/roomHelpers/normalize';
import { buildRoomInviteUrl } from '../services/roomHelpers/shared';
import { useGameStore, type AppTab } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import {
  HELP_OPEN_EVENT,
  type HelpCheatSection,
  type HelpGuideRole,
  type HelpMainTab,
  type HelpNavTarget,
  type HelpOpenEventDetail,
} from './helpEvents';
import { SHOP_OPEN_EVENT, type ShopOpenEventDetail } from './shopEvents';
import type { SkillCheckPrefill } from './SkillCheckDialog';
import { LanguageSwitch } from './LanguageSwitch';
import { ThemeSwitch } from './ThemeSwitch';

const TrainerDialog = lazy(() =>
  loadWithI18n(['trainer', 'shared'], () =>
    import('./TrainerDialog').then((m) => ({ default: m.TrainerDialog })),
  ),
);
const PokedexDialog = lazy(() =>
  loadWithI18n(['pokedex', 'shared'], () =>
    import('./PokedexDialog').then((m) => ({ default: m.PokedexDialog })),
  ),
);
const CampaignJournalDialog = lazy(() =>
  loadWithI18n(['journal'], () =>
    import('./CampaignJournalDialog').then((m) => ({
      default: m.CampaignJournalDialog,
    })),
  ),
);
const ShopBagDialog = lazy(() =>
  loadWithI18n(['shopBag'], () =>
    import('./ShopBagDialog').then((m) => ({ default: m.ShopBagDialog })),
  ),
);
const LiveRoomDialog = lazy(() =>
  loadWithI18n(['shell'], () =>
    import('./LiveRoomDialog').then((m) => ({ default: m.LiveRoomDialog })),
  ),
);
const HelpReferenceDialog = lazy(() =>
  loadWithI18n(['help'], () =>
    import('./HelpReferenceDialog').then((m) => ({
      default: m.HelpReferenceDialog,
    })),
  ),
);

const NARRATIVE_ABILITY_NOTE_KEYS: Record<string, TranslationKey> = {
  raccolta: 'nav.abilityReminder.pickup',
  pickup: 'nav.abilityReminder.pickup',
  raccattapalle: 'nav.abilityReminder.ballFetch',
  'ball-fetch': 'nav.abilityReminder.ballFetch',
  mielincetta: 'nav.abilityReminder.honeyGather',
  'honey-gather': 'nav.abilityReminder.honeyGather',
  rigenergia: 'nav.abilityReminder.regenerator',
  regenerator: 'nav.abilityReminder.regenerator',
  'forza-chimica': 'nav.abilityReminder.powerOfAlchemy',
  'power-of-alchemy': 'nav.abilityReminder.powerOfAlchemy',
};

const NARRATIVE_ABILITY_FALLBACK_EN: Record<string, string> = {
  raccolta: 'Pickup',
  pickup: 'Pickup',
  raccattapalle: 'Ball Fetch',
  'ball-fetch': 'Ball Fetch',
  mielincetta: 'Honey Gather',
  'honey-gather': 'Honey Gather',
  rigenergia: 'Regenerator',
  regenerator: 'Regenerator',
  'forza-chimica': 'Power of Alchemy',
  'power-of-alchemy': 'Power of Alchemy',
};

const TABS: Array<{ id: AppTab; labelKey: TranslationKey; icon: typeof Users }> = [
  { id: 'team', labelKey: 'nav.tab.team', icon: Users },
  { id: 'arena', labelKey: 'nav.tab.arena', icon: Swords },
  { id: 'map', labelKey: 'nav.tab.map', icon: MapIcon },
  { id: 'contest', labelKey: 'nav.tab.contest', icon: Sparkles },
  { id: 'master', labelKey: 'nav.tab.master', icon: Crown },
];

interface NavbarProps {
  data: GameData | null;
  onOpenSkillCheck?: (prefill?: SkillCheckPrefill) => void;
}

export const Navbar = memo(function Navbar({ data, onOpenSkillCheck }: NavbarProps) {
  const { lang, t } = useI18n();
  const storedTab = useGameStore((s) => s.activeTab);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const uiRole = useGameStore((s) => s.uiRole);
  const setUiRole = useGameStore((s) => s.setUiRole);
  const roomOpen = useGameStore((s) => s.roomDialogOpen);
  const setRoomOpen = useGameStore((s) => s.setRoomDialogOpen);
  const trainerOpen = useGameStore((s) => s.trainerDialogOpen);
  const setTrainerOpen = useGameStore((s) => s.setTrainerDialogOpen);
  const defenseMode = useGameStore((s) => s.defenseMode);
  const setDefenseMode = useGameStore((s) => s.setDefenseMode);
  const localArenaBattleStatus = useGameStore((s) => s.arena.battleStatus);
  const localSceneClock = useGameStore((s) => s.sceneClock);
  const localHasActiveContest = useGameStore((s) => Boolean(s.activeContest));
  const localCampaignJournal = useGameStore((s) => s.campaignJournal);
  const trainerName = useGameStore((s) => s.trainer.name);
  const trainerPokedex = useGameStore((s) => s.trainer.pokedex);
  const team = useGameStore((s) => s.team);
  const exportStateJson = useGameStore((s) => s.exportStateJson);
  const importStateJson = useGameStore((s) => s.importStateJson);

  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const roomRole = useRoomStore((s) => s.role);
  const hasRoomDoc = useRoomStore((s) => Boolean(s.roomDoc));
  const roomHasActiveContest = useRoomStore((s) =>
    Boolean(s.roomDoc?.activeContest),
  );
  const roomArenaBattleStatus = useRoomStore(
    (s) => s.roomDoc?.arena?.battleStatus,
  );
  const roomDefenseMode = useRoomStore((s) => s.roomDoc?.defenseMode);
  const roomSceneClock = useRoomStore((s) => s.roomDoc?.sceneClock);
  const participantCount = useRoomStore((s) =>
    s.roomDoc?.players ? Object.keys(s.roomDoc.players).length : 0,
  );
  const roomPlayerPokedex = useRoomStore(
    (s) => s.roomDoc?.players?.[s.playerId]?.pokedex,
  );
  const roomCampaignJournal = useRoomStore((s) => s.roomDoc?.campaignJournal);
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
  const canAccessMasterTab = isRoomLive
    ? roomRole === 'master'
    : effectiveUiRole === 'master';
  const activeTab =
    !canAccessMasterTab && storedTab === 'master' ? 'team' : storedTab;
  const visibleTabs = useMemo(
    () =>
      effectiveUiRole === 'player'
        ? TABS.filter((t) => t.id !== 'master')
        : TABS,
    [effectiveUiRole],
  );
  const hasActiveContest = isRoomLive
    ? roomHasActiveContest
    : localHasActiveContest;
  const hasActiveBattle =
    (isRoomLive && hasRoomDoc
      ? roomArenaBattleStatus
      : localArenaBattleStatus) === 'active';
  const effectiveDefenseMode =
    isRoomLive && hasRoomDoc && roomDefenseMode ? roomDefenseMode : defenseMode;
  const effectiveSceneClock = useMemo(
    () =>
      isRoomLive && hasRoomDoc
        ? normalizeSceneClock(roomSceneClock)
        : normalizeSceneClock(localSceneClock),
    [isRoomLive, hasRoomDoc, roomSceneClock, localSceneClock],
  );
  const pokedexCaughtCount = useMemo(
    () =>
      normalizePokedexTracker(
        isRoomLive && roomPlayerPokedex ? roomPlayerPokedex : trainerPokedex,
      ).caughtSpeciesIds.length,
    [isRoomLive, roomPlayerPokedex, trainerPokedex],
  );
  const activeObjectivesCount = useMemo(
    () =>
      normalizeCampaignJournalState(
        isRoomLive && hasRoomDoc ? roomCampaignJournal : localCampaignJournal,
      ).objectives.filter((o) => !o.completed).length,
    [isRoomLive, hasRoomDoc, roomCampaignJournal, localCampaignJournal],
  );

  const headerRef = useRef<HTMLElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const copyTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);
  const [shopOpen, setShopOpen] = useState(false);
  const [shopInitialTab, setShopInitialTab] = useState<'bag' | 'shop' | 'craft'>('bag');
  const [shopInitialCategory, setShopInitialCategory] = useState<ItemCategory | 'all'>('all');
  const [shopContextTitle, setShopContextTitle] = useState<string | null>(null);
  const [shopOpenToken, setShopOpenToken] = useState(0);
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
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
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
    const handleOpenShop = (event: Event) => {
      const detail = (event as CustomEvent<ShopOpenEventDetail>).detail;
      setShopInitialTab(detail?.tab ?? 'shop');
      setShopInitialCategory(detail?.category ?? 'all');
      setShopContextTitle(detail?.contextTitle ?? null);
      setShopOpenToken((n) => n + 1);
      setShopOpen(true);
    };
    window.addEventListener(HELP_OPEN_EVENT, handleOpenHelp);
    window.addEventListener(SHOP_OPEN_EVENT, handleOpenShop);
    return () => {
      window.removeEventListener(HELP_OPEN_EVENT, handleOpenHelp);
      window.removeEventListener(SHOP_OPEN_EVENT, handleOpenShop);
    };
  }, []);

  const visibleTabIds = useMemo(
    () =>
      (effectiveUiRole === 'player'
        ? TABS.filter((t) => t.id !== 'master')
        : TABS
      ).map((t) => t.id),
    [effectiveUiRole],
  );
  const primaryTablist = useRovingTablist<AppTab>({
    tabs: visibleTabIds,
    activeTab,
    onSelect: setActiveTab,
    idPrefix: '',
  });

  const closeDataMenu = useCallback(() => {
    setDataMenuOpen(false);
    setResetConfirm(false);
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  }, []);

  const openDataMenu = useCallback(() => {
    setDataMenuOpen(true);
  }, []);

  const dataMenuKeyboard = useMenuKeyboard({
    isOpen: dataMenuOpen,
    onOpen: openDataMenu,
    onClose: closeDataMenu,
  });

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
  const isSceneReminderActive =
    effectiveSceneClock.sceneCount > 1 && dismissedSceneTag !== currentSceneTag;
  const shouldReadMasterRoomPlayers =
    isSceneReminderActive && effectiveUiRole === 'master' && isRoomLive;
  const masterRoomPlayers = useRoomStore((s) =>
    shouldReadMasterRoomPlayers ? s.roomDoc?.players : undefined,
  );
  const activeNarrativeReminders = useMemo(() => {
    if (!isSceneReminderActive) return [];
    const entries =
      effectiveUiRole === 'master' && isRoomLive && masterRoomPlayers
        ? Object.values(masterRoomPlayers).flatMap((p) =>
            (p.team ?? []).map((pokemon) => ({
              ownerName: p.trainerName,
              pokemon,
            })),
          )
        : team.map((pokemon) => ({ pokemon }));
    return getNarrativeAbilityReminders(
      entries,
      effectiveSceneClock.timeOfDay === 'day' && effectiveSceneClock.day > 1
        ? 'day'
        : 'scene',
    );
  }, [
    isSceneReminderActive,
    effectiveUiRole,
    isRoomLive,
    masterRoomPlayers,
    team,
    effectiveSceneClock.timeOfDay,
    effectiveSceneClock.day,
  ]);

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
    const inviteUrl = buildRoomInviteUrl(roomCode);
    let copied = false;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      copied = true;
    } catch {
      const previousFocus = document.activeElement as HTMLElement | null;
      const field = document.createElement('textarea');
      field.value = inviteUrl;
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
      showToast(
        'success',
        lang === 'en'
          ? `Invite link copied (${roomCode}).`
          : `Link invito copiato negli appunti (${roomCode}).`,
      );
      copyTimerRef.current = window.setTimeout(() => {
        setNavCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    } else {
      showToast('error', t('nav.toast.copyFailed'));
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
      useGameStore.getState().resetLocalSession({ preserveTrainerName: true });
      showToast('success', t('nav.toast.sessionReset'));
    } catch {
      showToast('error', t('nav.toast.resetError'));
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
    showToast('success', t('nav.toast.backupExported'));
  };

  const handleImportClick = () => {
    if (isRoomLive) {
      showToast('error', t('nav.liveImportBlocked'));
      return;
    }
    fileInputRef.current?.click();
  };

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    if (isRoomLive) {
      event.target.value = '';
      showToast('error', t('nav.liveImportBlocked'));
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
          t('nav.toast.importSuccess', { count: result.count }),
        );
      } else {
        showToast('error', result.error);
      }
    } catch {
      showToast('error', t('nav.toast.fileReadError'));
    }
  };

  const timeOfDayLabel = getLocalizedTimeOfDayLabel(
    effectiveSceneClock.timeOfDay,
    lang,
  );
  const environmentLabel = getLocalizedSceneEnvironmentLabel(
    effectiveSceneClock.environment,
    lang,
  );
  const defenseModeLockTitle = t('nav.defenseModeLockTitle');
  const liveImportBlockedMsg = t('nav.liveImportBlocked');

  useEffect(() => {
    const headerEl = headerRef.current;
    if (!headerEl || typeof document === 'undefined') return;
    const root = document.documentElement;
    const updateNavbarHeight = (height: number) => {
      if (height > 0) {
        root.style.setProperty('--pr-navbar-h', `${Math.ceil(height)}px`);
      }
    };
    updateNavbarHeight(headerEl.getBoundingClientRect().height);
    if (typeof ResizeObserver === 'undefined') {
      return () => {
        root.style.removeProperty('--pr-navbar-h');
      };
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      const boxHeight =
        entry?.borderBoxSize?.[0]?.blockSize ??
        headerEl.getBoundingClientRect().height;
      updateNavbarHeight(boxHeight);
    });
    observer.observe(headerEl, { box: 'border-box' });
    return () => {
      observer.disconnect();
      root.style.removeProperty('--pr-navbar-h');
    };
  }, []);

  return (
    <header
      ref={headerRef}
      className="relative z-30 border-b border-[#232323] bg-[#3C3C3B] text-[#F1F1F3] shadow-sm md:sticky md:top-0"
    >
      <div
        aria-hidden="true"
        className="h-[3px] w-full"
        style={{
          background:
            'linear-gradient(90deg, #B82525 0%, #D99B26 52%, #38B6C9 100%)',
        }}
      />
      {/* Top Tier — Brand, Live Room, Navigation Tabs, Role, Pokédex, Theme */}
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-1.5 px-3 py-1.5 sm:gap-2.5 sm:px-4 sm:py-2">
        <div className="flex w-full min-w-0 items-center justify-between gap-2 sm:w-auto sm:justify-start sm:gap-2.5">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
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

          <div className="flex shrink-0 items-center gap-1.5 sm:hidden">
            <button
              type="button"
              onClick={() => setRoomOpen(true)}
              className="inline-flex min-h-7 items-center gap-1 rounded-md border border-white/15 bg-[#2C2C2A] px-2 py-0.5 text-[11px] font-semibold text-[#F1F1F3]"
            >
              <Radio className="h-3 w-3 shrink-0 text-[#4ADE80]" aria-hidden="true" />
              <span className="max-w-[84px] truncate">
                {isRoomLive && roomCode ? roomCode : t('nav.liveShort')}
              </span>
            </button>
            {isRoomLive && roomCode && (
              <button
                type="button"
                onClick={handleCopyRoomCode}
                aria-label={lang === 'en' ? 'Copy invite link' : 'Copia link invito'}
                title={lang === 'en' ? 'Copy invite link' : 'Copia link invito'}
                className="pr-target-min inline-flex min-h-7 min-w-7 items-center justify-center rounded-md border border-[#2ea164]/50 bg-[#1E6B40]/30 px-1.5 text-white transition-colors hover:bg-white/10"
              >
                {navCopied ? (
                  <Check className="h-3 w-3 text-[#4ADE80]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3" aria-hidden="true" />
                )}
              </button>
            )}
            <button
              type="button"
              aria-expanded={mobileToolsOpen}
              aria-controls="navbar-utility-strip"
              onClick={() => setMobileToolsOpen((open) => !open)}
              className="inline-flex min-h-7 shrink-0 items-center gap-1 rounded-md border border-white/18 bg-[#2C2C2A] px-2 py-0.5 text-[11px] font-semibold text-[#F1F1F3] transition-colors hover:bg-[#4C4C4B]"
            >
              <span>{lang === 'en' ? 'Tools' : 'Strumenti'}</span>
              <ChevronDown
                className={`h-3 w-3 shrink-0 text-[#BDBDB8] transition-transform ${
                  mobileToolsOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
          </div>

          {isRoomLive && roomCode ? (
            <div className="hidden items-center overflow-hidden rounded-md border border-[#2ea164]/50 bg-[#1E6B40]/30 sm:inline-flex">
              <button
                type="button"
                onClick={() => setRoomOpen(true)}
                className="inline-flex min-h-7 items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-white/10"
                title={t('nav.manageLiveRoomTitle')}
              >
                <StatusDotIndicator
                  pulse={roomIsOnline && roomStatus === 'connected'}
                  dotClassName={`inline-flex h-2 w-2 shrink-0 rounded-full ${
                    roomIsOnline && roomStatus === 'connected'
                      ? 'bg-[#4ADE80] ring-2 ring-[#4ADE80]/40'
                      : 'bg-[#E8B13E] ring-2 ring-[#E8B13E]/35'
                  }`}
                />
                <span>{t('nav.liveRoomPrefix')}</span>
                <span className="font-mono-num font-bold">{roomCode}</span>
                {participantCount > 0 && (
                  <span className="font-mono-num rounded bg-white/15 px-1 text-[10px] font-bold text-[#F1F1F3]">
                    {participantCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={handleCopyRoomCode}
                aria-label={lang === 'en' ? 'Copy invite link' : 'Copia link invito'}
                title={lang === 'en' ? 'Copy invite link' : 'Copia link invito'}
                className="inline-flex min-h-7 min-w-7 items-center justify-center border-l border-[#2ea164]/40 px-1.5 text-white transition-colors hover:bg-white/10"
              >
                {navCopied ? (
                  <Check className="h-3 w-3 text-[#4ADE80]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3" aria-hidden="true" />
                )}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setRoomOpen(true)}
              className="hidden min-h-7 items-center gap-1.5 rounded-md border border-white/18 bg-[#2C2C2A] px-2.5 py-1 text-[11px] font-semibold text-[#F1F1F3] transition-colors hover:bg-[#4C4C4B] sm:inline-flex"
            >
              <Radio className="h-3 w-3 shrink-0 text-[#4ADE80]" aria-hidden="true" />
              <span>{t('nav.liveRoom')}</span>
            </button>
          )}
        </div>

        {effectiveUiRole !== null && (
          <nav
            aria-label={t('nav.primaryNavAria')}
            className="order-3 w-full md:order-2 md:w-auto"
          >
            <div
              role="tablist"
              aria-label={t('nav.primaryTabsAria')}
              className={`flex items-center gap-1 overflow-x-auto rounded-lg border border-white/15 bg-[#2A2A29] p-0.5 sm:grid md:flex ${visibleTabs.length >= 5 ? 'sm:grid-cols-5' : visibleTabs.length === 4 ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}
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
                    {...primaryTablist.getTabProps(tab.id)}
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative inline-flex min-h-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-bold transition-all sm:px-3.5 ${
                      selected
                        ? 'bg-[#B82525] text-white shadow-xs'
                        : 'text-[#BDBDB8] hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate leading-tight">
                      {t(tab.labelKey)}
                    </span>
                    {showLiveContestDot && (
                      <StatusDotIndicator
                        label={t('nav.contestActiveDot')}
                        pulse
                        dotClassName="inline-flex h-2 w-2 shrink-0 rounded-full bg-[#D99B26] ring-2 ring-[#D99B26]/45"
                      />
                    )}
                    {showLiveBattleDot && (
                      <StatusDotIndicator
                        label={t('nav.battleActiveDot')}
                        pulse
                        dotClassName={`inline-flex h-2 w-2 shrink-0 rounded-full ${
                          selected
                            ? 'bg-white ring-2 ring-white/45'
                            : 'bg-[#E04646] ring-2 ring-[#E04646]/45'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </nav>
        )}

        <div className="order-2 flex min-w-0 max-w-full flex-wrap items-center gap-1 sm:gap-1.5 md:order-3">
          {effectiveUiRole &&
            (isRoleLockedLive ? (
              <AccessibleIconBadge
                role="status"
                title={t('nav.roleLockedTitle')}
                label={t('nav.roleLockedAria', {
                  role:
                    effectiveUiRole === 'master'
                      ? t('welcome.roleMaster')
                      : t('welcome.rolePlayer'),
                })}
                icon={
                  <Lock className="h-3 w-3 shrink-0 text-[#E8B13E]" aria-hidden="true" />
                }
                visibleText={
                  effectiveUiRole === 'master'
                    ? t('nav.roleMasterLive')
                    : t('nav.rolePlayerLive')
                }
                visibleTextClassName="hidden sm:inline"
                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-white/20 bg-[#2C2C2A] px-2.5 text-[11px] font-bold text-white"
              />
            ) : (
              <div
                role="group"
                aria-label={t('nav.roleGroupAria')}
                className="inline-flex rounded-lg border border-white/15 bg-[#2A2A29] p-0.5 text-[11px]"
              >
                {(['player', 'master'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={effectiveUiRole === r}
                    onClick={() => setUiRole(r)}
                    className={`min-h-7 rounded-md px-1.5 font-bold transition-colors sm:px-2.5 ${
                      effectiveUiRole === r
                        ? 'bg-[#F1F1F3] text-[#232323] shadow-2xs'
                        : 'text-[#BDBDB8] hover:text-white'
                    }`}
                  >
                    {r === 'player'
                      ? t('welcome.rolePlayer')
                      : t('welcome.roleMaster')}
                  </button>
                ))}
              </div>
            ))}

          <IconButton
            label="Pokédex"
            labelMode="responsive"
            labelBreakpoint="sm"
            icon={<BookOpen className="h-3.5 w-3.5 shrink-0" />}
            onClick={() => setPokedexOpen(true)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#8C1818] bg-[#B82525] px-2 py-1 text-xs font-bold text-white transition-colors hover:bg-[#8C1818] sm:px-2.5"
          >
            {pokedexCaughtCount > 0 && (
              <span className="font-mono-num rounded bg-black/25 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {pokedexCaughtCount}
              </span>
            )}
          </IconButton>

          <LanguageSwitch />
          <ThemeSwitch />
        </div>
      </div>

      {/* Bottom Utility Strip — Clock, Defense Rule, Quick Tools */}
      <div
        id="navbar-utility-strip"
        className={`relative border-t border-white/10 bg-[#2C2C2B] sm:block ${
          mobileToolsOpen ? 'block' : 'hidden'
        }`}
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-1.5 sm:px-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <div
              title={t('nav.sceneClockTitle', {
                day: effectiveSceneClock.day,
                timeOfDay: timeOfDayLabel,
                environment: environmentLabel,
                sceneCount: effectiveSceneClock.sceneCount,
              })}
              className="inline-flex min-h-7 items-center gap-1.5 rounded-md border border-white/12 bg-[#3C3C3B] px-2 py-0.5 text-[11px] font-medium text-[#F1F1F3]"
            >
              {effectiveSceneClock.timeOfDay === 'night' ? (
                <Moon className="h-3 w-3 shrink-0 text-[#A76EC2]" aria-hidden="true" />
              ) : (
                <Sun className="h-3 w-3 shrink-0 text-[#E8B13E]" aria-hidden="true" />
              )}
              <span className="font-mono-num font-bold text-[#F9EAC7]">
                {t('nav.dayShort', { day: effectiveSceneClock.day })}
              </span>
              <span className="text-[#8E8E88]">•</span>
              <span>{timeOfDayLabel}</span>
              <span className="hidden text-[#8E8E88] sm:inline">•</span>
              <span className="hidden text-[#BDBDB8] sm:inline">
                {environmentLabel}
              </span>
            </div>

            <div
              title={isLiveReadOnlyDefenseMode ? defenseModeLockTitle : undefined}
              className="hidden items-center gap-1.5 rounded-md border border-white/12 bg-[#3C3C3B] px-2 py-0.5 lg:flex"
            >
              <Shield className="h-3 w-3 shrink-0 text-[#BDBDB8]" aria-hidden="true" />
              <label htmlFor="defense-rule-select" className="text-[11px] text-[#BDBDB8]">
                {t('nav.defenseLabel')}
              </label>
              <select
                id="defense-rule-select"
                value={effectiveDefenseMode}
                disabled={isLiveReadOnlyDefenseMode}
                title={isLiveReadOnlyDefenseMode ? defenseModeLockTitle : undefined}
                onChange={(e) => {
                  if (isLiveReadOnlyDefenseMode) return;
                  const mode = e.target.value as 'videogame' | 'tabletop';
                  setDefenseMode(mode);
                  if (isRoomLive) {
                    void setRoomDefenseMode(mode);
                  }
                }}
                className="pr-focus-ring min-h-6 rounded-sm bg-transparent text-[11px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
              >
                <option value="videogame" className="bg-[#262625] text-[#F1F1F3]">
                  {t('nav.defenseVideogame')}
                </option>
                <option value="tabletop" className="bg-[#262625] text-[#F1F1F3]">
                  {t('nav.defenseTabletop')}
                </option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setJournalOpen(true)}
              className="inline-flex min-h-7 items-center gap-1 rounded-md border border-white/12 bg-[#3C3C3B] px-2 py-0.5 text-[11px] font-semibold text-[#F1F1F3] transition-colors hover:bg-[#4C4C4B]"
              title={t('nav.journalTitle')}
            >
              <ScrollText className="h-3 w-3 shrink-0 text-[#E8B13E]" aria-hidden="true" />
              <span>{t('nav.journal')}</span>
              {activeObjectivesCount > 0 && (
                <span className="font-mono-num rounded bg-[#D99B26]/25 px-1 text-[10px] font-bold text-[#F9EAC7]">
                  {activeObjectivesCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setShopInitialTab('bag');
                setShopInitialCategory('all');
                setShopContextTitle(null);
                setShopOpenToken((n) => n + 1);
                setShopOpen(true);
              }}
              className="inline-flex min-h-7 items-center gap-1 rounded-md border border-white/12 bg-[#3C3C3B] px-2 py-0.5 text-[11px] font-semibold text-[#F1F1F3] transition-colors hover:bg-[#4C4C4B]"
            >
              <Backpack className="h-3 w-3 shrink-0 text-[#38B6C9]" aria-hidden="true" />
              <span>{t('nav.bagAndShop')}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenSkillCheck?.()}
              className="inline-flex min-h-7 items-center gap-1 rounded-md border border-white/12 bg-[#3C3C3B] px-2 py-0.5 text-[11px] font-semibold text-[#F1F1F3] transition-colors hover:bg-[#4C4C4B]"
            >
              <Dices className="h-3 w-3 shrink-0 text-[#E8B13E]" aria-hidden="true" />
              <span>{t('nav.checks')}</span>
            </button>

            <button
              type="button"
              onClick={() => setTrainerOpen(true)}
              className="inline-flex min-h-7 items-center gap-1 rounded-md border border-white/12 bg-[#3C3C3B] px-2 py-0.5 text-[11px] font-semibold text-[#F1F1F3] transition-colors hover:bg-[#4C4C4B]"
            >
              <User className="h-3 w-3 shrink-0 text-[#E04646]" aria-hidden="true" />
              <span className="max-w-[96px] truncate">{trainerName}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setHelpInitialTab('cheatsheet');
                setHelpInitialGuideRole(undefined);
                setHelpOpenToken((n) => n + 1);
                setHelpOpen(true);
              }}
              className="inline-flex min-h-7 items-center gap-1 rounded-md border border-[#38B6C9]/45 bg-[#38B6C9]/18 px-2 py-0.5 text-[11px] font-semibold text-[#E6F8FB] transition-colors hover:bg-[#38B6C9]/28"
              title={t('nav.helpTitle')}
            >
              <HelpCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{t('nav.rulesAndGuide')}</span>
              <span className="sm:hidden">{t('nav.guideShort')}</span>
            </button>

            <div
              ref={dataMenuKeyboard.containerRef}
              onBlur={dataMenuKeyboard.onContainerBlur}
              className="sm:relative"
            >
              <button
                ref={dataMenuKeyboard.triggerRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={dataMenuOpen}
                onKeyDown={dataMenuKeyboard.onTriggerKeyDown}
                onClick={() => {
                  if (dataMenuOpen) {
                    closeDataMenu();
                  } else {
                    openDataMenu();
                  }
                }}
                className="inline-flex min-h-7 items-center gap-1 rounded-md border border-white/12 bg-[#3C3C3B] px-2 py-0.5 text-[11px] font-semibold text-[#F1F1F3] transition-colors hover:bg-[#4C4C4B]"
              >
                <Database className="h-3 w-3 shrink-0 text-[#BDBDB8]" aria-hidden="true" />
                <span>{t('nav.data')}</span>
                <ChevronDown
                  className={`h-3 w-3 shrink-0 text-[#BDBDB8] transition-transform ${
                    dataMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {dataMenuOpen && (
                <div
                  ref={dataMenuKeyboard.menuRef}
                  role="menu"
                  aria-label={t('nav.dataMenuAria')}
                  onKeyDown={dataMenuKeyboard.onMenuKeyDown}
                  className="absolute left-3 top-full z-40 mt-1.5 w-56 max-w-[calc(100vw-1.5rem)] rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-1.5 text-[var(--pr-text)] shadow-xl sm:left-auto sm:right-0"
                >
                  <button
                    type="button"
                    role="menuitem"
                    tabIndex={dataMenuKeyboard.menuItemTabIndex}
                    onClick={() => {
                      closeDataMenu();
                      handleExport();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
                  >
                    <Download
                      className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-emerald)]"
                      aria-hidden="true"
                    />
                    <span>{t('nav.exportJson')}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    tabIndex={dataMenuKeyboard.menuItemTabIndex}
                    disabled={isRoomLive}
                    title={isRoomLive ? liveImportBlockedMsg : undefined}
                    onClick={() => {
                      if (isRoomLive) return;
                      closeDataMenu();
                      handleImportClick();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Upload
                      className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-sky)]"
                      aria-hidden="true"
                    />
                    <span>{t('nav.importJson')}</span>
                  </button>
                  {isRoomLive && (
                    <p className="px-2.5 pb-1.5 text-[10px] leading-snug text-[var(--pr-text-muted)]">
                      {liveImportBlockedMsg}
                    </p>
                  )}

                  <div
                    className="my-1 border-t border-[var(--pr-border)]"
                    role="separator"
                  />

                  <button
                    type="button"
                    role="menuitem"
                    tabIndex={dataMenuKeyboard.menuItemTabIndex}
                    disabled={resetBusy}
                    onClick={() => {
                      if (resetBusy) return;
                      if (resetConfirm) {
                        closeDataMenu();
                      }
                      void handleResetLocal();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                    style={{
                      backgroundColor: resetConfirm
                        ? 'color-mix(in oklab, var(--pr-accent-crimson) 20%, transparent)'
                        : 'transparent',
                      color: 'var(--pr-accent-crimson-text)',
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {resetBusy
                        ? t('nav.resetting')
                        : resetConfirm
                          ? t('nav.confirmReset')
                          : t('nav.resetSession')}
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
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
            />
          </div>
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
                {t('nav.abilityReminderHeader', { day: effectiveSceneClock.day })}
              </span>
              <span>
                {activeNarrativeReminders
                  .map((r) => {
                    const rawId = (r.abilityId ?? '').trim().toLowerCase();
                    const abilityRecord = data?.abilities.find(
                      (a) => a.id.toLowerCase() === rawId,
                    );
                    const abilityLabel = getLocalizedAbilityName(
                      abilityRecord ?? {
                        id: r.abilityId,
                        name:
                          NARRATIVE_ABILITY_FALLBACK_EN[rawId] ??
                          r.abilityNameIt,
                        nameIt: r.abilityNameIt,
                      },
                      lang,
                    );
                    const noteKey = NARRATIVE_ABILITY_NOTE_KEYS[rawId];
                    const noteLabel = noteKey ? t(noteKey) : r.noteIt;
                    return `${r.pokemonNickname}${r.ownerName ? ` (${r.ownerName})` : ''} [${abilityLabel}: ${noteLabel}]`;
                  })
                  .join(' • ')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDismissedSceneTag(currentSceneTag)}
              aria-label={t('nav.closeAbilityReminderAria')}
              className="pr-btn-compact shrink-0 rounded p-0.5 text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
        {toast && (
          <div className="pointer-events-none fixed inset-x-3 bottom-4 z-50 flex justify-center pb-[env(safe-area-inset-bottom)] sm:inset-x-auto sm:right-5 sm:bottom-5 sm:justify-end">
            <div
              role={toast.kind === 'error' ? 'alert' : 'status'}
              aria-live={toast.kind === 'error' ? 'assertive' : 'polite'}
              className="pointer-events-auto flex w-full max-w-md items-center justify-between gap-2 rounded-xl border bg-[var(--pr-surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--pr-text)] shadow-lg"
              style={
                toast.kind === 'success'
                  ? {
                      borderColor:
                        'color-mix(in oklab, var(--pr-accent-emerald) 50%, var(--pr-border))',
                      backgroundColor:
                        'color-mix(in oklab, var(--pr-accent-emerald) 14%, var(--pr-surface))',
                    }
                  : {
                      borderColor:
                        'color-mix(in oklab, var(--pr-accent-crimson) 60%, var(--pr-border))',
                      backgroundColor:
                        'color-mix(in oklab, var(--pr-accent-crimson) 14%, var(--pr-surface))',
                    }
              }
            >
              <span className="flex min-w-0 items-center gap-2">
                {toast.kind === 'success' ? (
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-[var(--pr-accent-emerald)]"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertCircle
                    className="h-4 w-4 shrink-0 text-[var(--pr-accent-crimson-text)]"
                    aria-hidden="true"
                  />
                )}
                <span className="break-words">{toast.text}</span>
              </span>
              <button
                type="button"
                aria-label="Chiudi notifica"
                onClick={() => setToast(null)}
                className="pr-btn-compact shrink-0 rounded p-1 text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>

      {trainerOpen && (
        <Suspense fallback={null}>
          <TrainerDialog
            open={trainerOpen}
            onClose={() => setTrainerOpen(false)}
            onOpenSkillCheck={onOpenSkillCheck}
          />
        </Suspense>
      )}
      {pokedexOpen && (
        <Suspense fallback={null}>
          <PokedexDialog
            open={pokedexOpen}
            onClose={() => setPokedexOpen(false)}
            data={data}
          />
        </Suspense>
      )}
      {journalOpen && (
        <Suspense fallback={null}>
          <CampaignJournalDialog
            open={journalOpen}
            onClose={() => setJournalOpen(false)}
          />
        </Suspense>
      )}
      {shopOpen && (
        <Suspense fallback={null}>
          <ShopBagDialog
            open={shopOpen}
            onClose={() => setShopOpen(false)}
            data={data}
            initialTab={shopInitialTab}
            initialCategory={shopInitialCategory}
            shopContextTitle={shopContextTitle}
            openToken={shopOpenToken}
          />
        </Suspense>
      )}
      {roomOpen && (
        <Suspense fallback={null}>
          <LiveRoomDialog open={roomOpen} onClose={() => setRoomOpen(false)} />
        </Suspense>
      )}
      {helpOpen && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}
    </header>
  );
});
