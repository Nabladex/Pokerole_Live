import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  ArrowRight,
  BookOpen,
  CloudSun,
  Compass,
  Crown,
  Dices,
  Flame,
  Gamepad2,
  Search,
  Swords,
  Target,
  X,
} from 'lucide-react';
import { useRovingTablist } from '../hooks/useRovingTablist';
import { useI18n } from '../i18n';
import {
  getHelpContentVersion,
  getLoadedHelpContent,
  loadHelpContent,
  subscribeHelpContent,
} from '../i18n/helpContent/loader';
import type {
  CheatEntryIconKind,
  CheatSectionContent,
  GuideGroup,
} from '../i18n/helpContent/types';
import { useGameStore } from '../store/useGameStore';
import {
  HELP_OPEN_EVENT,
  MASTER_SECTION_EVENT,
  type HelpCheatSection,
  type HelpGuideRole,
  type HelpMainTab,
  type HelpNavTarget,
  type HelpOpenEventDetail,
  type MasterSectionEventDetail,
} from './helpEvents';
import {
  ContestCategoryIcon,
  D6SuccessIcon,
  HpHeartIcon,
  MoveCategoryIcon,
  PokeballIcon,
  RankIcon,
  StatusIcon,
  WillShieldIcon,
} from './icons';

export {
  HELP_OPEN_EVENT,
  MASTER_SECTION_EVENT,
  type HelpCheatSection,
  type HelpGuideRole,
  type HelpMainTab,
  type HelpNavTarget,
  type HelpOpenEventDetail,
  type MasterSectionEventDetail,
};

interface HelpReferenceDialogProps {
  open: boolean;
  onClose: () => void;
  role: HelpGuideRole;
  initialTab?: HelpMainTab;
  initialCheatSection?: HelpCheatSection;
  initialGuideRole?: HelpGuideRole;
  openToken?: number;
  onNavigate: (target: HelpNavTarget) => void;
}

const CHEAT_SECTION_ICONS: Record<HelpCheatSection, typeof Dices> = {
  checks: Dices,
  statuses: Flame,
  combat: Swords,
  capture: Target,
  weather_ranks: CloudSun,
};

const CHEAT_SECTION_IDS: readonly HelpCheatSection[] = [
  'checks',
  'statuses',
  'combat',
  'capture',
  'weather_ranks',
];

const EMPTY_CHEAT_SECTIONS: CheatSectionContent[] = [];
const EMPTY_GUIDE_GROUPS: GuideGroup[] = [];

function getServerHelpContentVersion(): number {
  return 0;
}

function renderCheatEntryIcon(iconKind?: CheatEntryIconKind) {
  switch (iconKind) {
    case 'd6':
      return <D6SuccessIcon size={15} />;
    case 'hp':
      return <HpHeartIcon size={15} />;
    case 'will':
      return <WillShieldIcon size={15} />;
    case 'status-burn':
      return <StatusIcon status="burn1" size={16} />;
    case 'status-paralysis':
      return <StatusIcon status="paralysis" size={16} />;
    case 'status-poison':
      return <StatusIcon status="poison" size={16} />;
    case 'status-sleep':
      return <StatusIcon status="sleep" size={16} />;
    case 'status-confusion':
      return <StatusIcon status="confusion" size={16} />;
    case 'status-frozen':
      return <StatusIcon status="frozen" size={16} />;
    case 'status-flinch':
      return <StatusIcon status="flinch" size={16} />;
    case 'status-trapped':
      return <StatusIcon status="trapped" size={16} />;
    case 'move-physical':
      return <MoveCategoryIcon category="Physical" size={15} />;
    case 'move-support':
      return <MoveCategoryIcon category="Support" size={15} />;
    case 'move-special':
      return <MoveCategoryIcon category="Special" size={15} />;
    case 'contest-tough':
      return <ContestCategoryIcon category="tough" size={15} />;
    case 'contest-cool':
      return <ContestCategoryIcon category="cool" size={15} />;
    case 'contest-clever':
      return <ContestCategoryIcon category="clever" size={15} />;
    case 'pokeball':
      return <PokeballIcon size={15} />;
    case 'rank-master':
      return <RankIcon rank="master" size={16} />;
    default:
      return null;
  }
}

const HELP_MAIN_TABS: readonly HelpMainTab[] = ['cheatsheet', 'guide'];

export function HelpReferenceDialog({
  open,
  onClose,
  role,
  initialTab = 'cheatsheet',
  initialCheatSection = 'checks',
  initialGuideRole,
  openToken = 0,
  onNavigate,
}: HelpReferenceDialogProps) {
  const { lang, t } = useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const searchId = useId();
  const tabsBaseId = useId();

  const [mainTab, setMainTab] = useState<HelpMainTab>(initialTab);
  const [cheatSection, setCheatSection] =
    useState<HelpCheatSection>(initialCheatSection);
  const [guideRole, setGuideRole] = useState<HelpGuideRole>(
    initialGuideRole ?? role,
  );
  const [query, setQuery] = useState('');
  const [lastSyncKey, setLastSyncKey] = useState<string>('');

  const helpContentVersion = useSyncExternalStore(
    subscribeHelpContent,
    getHelpContentVersion,
    getServerHelpContentVersion,
  );

  const helpContent = useMemo(() => {
    void helpContentVersion;
    return getLoadedHelpContent(lang);
  }, [lang, helpContentVersion]);

  const syncKey = open
    ? `${openToken}:${initialTab}:${initialCheatSection}:${initialGuideRole ?? role}`
    : '';

  if (open && syncKey !== lastSyncKey) {
    setLastSyncKey(syncKey);
    setMainTab(initialTab);
    setCheatSection(initialCheatSection);
    setGuideRole(initialGuideRole ?? role);
    setQuery('');
  } else if (!open && lastSyncKey !== '') {
    setLastSyncKey('');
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

  useEffect(() => {
    if (!open) return;
    if (getLoadedHelpContent(lang) !== null) return;
    void loadHelpContent(lang);
  }, [open, lang]);

  const normalizedQuery = query.trim().toLowerCase();

  const mainTablist = useRovingTablist<HelpMainTab>({
    tabs: HELP_MAIN_TABS,
    activeTab: mainTab,
    onSelect: setMainTab,
    idPrefix: tabsBaseId,
  });

  const cheatTablist = useRovingTablist<HelpCheatSection>({
    tabs: CHEAT_SECTION_IDS,
    activeTab: cheatSection,
    onSelect: setCheatSection,
    idPrefix: `${tabsBaseId}-cheat`,
  });

  const cheatSections = helpContent?.cheatSections ?? EMPTY_CHEAT_SECTIONS;

  const filteredCheatSections = useMemo(() => {
    if (!normalizedQuery) {
      return cheatSections.filter((s) => s.id === cheatSection);
    }
    return cheatSections
      .map((sec) => ({
        ...sec,
        entries: sec.entries.filter(
          (entry) =>
            entry.title.toLowerCase().includes(normalizedQuery) ||
            entry.text.toLowerCase().includes(normalizedQuery) ||
            (entry.tag?.toLowerCase().includes(normalizedQuery) ?? false) ||
            (entry.bullets?.some((b) =>
              b.toLowerCase().includes(normalizedQuery),
            ) ??
              false),
        ),
      }))
      .filter((sec) => sec.entries.length > 0);
  }, [cheatSections, cheatSection, normalizedQuery]);

  const activeGuideGroups = helpContent
    ? guideRole === 'master'
      ? helpContent.masterGuideGroups
      : helpContent.playerGuideGroups
    : EMPTY_GUIDE_GROUPS;

  const filteredGuideGroups = useMemo(() => {
    if (!normalizedQuery) return activeGuideGroups;
    return activeGuideGroups
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) =>
            item.title.toLowerCase().includes(normalizedQuery) ||
            item.where.toLowerCase().includes(normalizedQuery) ||
            group.heading.toLowerCase().includes(normalizedQuery),
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [activeGuideGroups, normalizedQuery]);

  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target === dialogRef.current) {
      onClose();
    }
  };

  const handleGo = (target: HelpNavTarget) => {
    onClose();
    if (target.kind === 'tab' && target.masterSection) {
      useGameStore.getState().setPendingMasterSection(target.masterSection);
    }
    onNavigate(target);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={handleBackdropClick}
      className="pr-dialog max-h-[90dvh] w-[min(96vw,54rem)] max-w-[min(96vw,54rem)] overflow-hidden p-0"
    >
      <div className="flex max-h-[90dvh] flex-col">
        <div className="shrink-0 border-b border-[var(--pr-border)] bg-[var(--pr-surface-alt)]">
        <div
          className="h-[3px] w-full shrink-0"
          style={{
            background:
              'linear-gradient(90deg, var(--pr-accent-crimson) 0%, var(--pr-accent-gold) 52%, var(--pr-accent-sky) 100%)',
          }}
        />
        <div className="px-4 py-3 sm:px-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
                style={{
                  borderColor: 'color-mix(in oklab, var(--pr-accent-sky) 45%, transparent)',
                  backgroundColor: 'color-mix(in oklab, var(--pr-accent-sky) 14%, transparent)',
                  color: 'var(--pr-accent-sky)',
                }}
              >
                <BookOpen className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2
                  id={titleId}
                  className="font-display truncate text-base font-bold text-[var(--pr-text)] sm:text-lg"
                >
                  {t('help.title')}
                </h2>
                <p className="text-[11px] text-[var(--pr-text-muted)]">
                  {t('help.subtitle')}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={t('help.closeAria')}
              className="pr-btn-ghost h-8 w-8 shrink-0 p-0"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="tablist"
              aria-label={t('help.tabsAria')}
              className="pr-panel-inset grid grid-cols-2 gap-1 p-1"
            >
              <button
                type="button"
                {...mainTablist.getTabProps('cheatsheet')}
                onClick={() => setMainTab('cheatsheet')}
                className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors"
                style={
                  mainTab === 'cheatsheet'
                    ? {
                        backgroundColor: 'var(--pr-accent-crimson)',
                        color: 'var(--pr-on-crimson)',
                      }
                    : {
                        color: 'var(--pr-text-muted)',
                      }
                }
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{t('help.tab.cheatsheet')}</span>
              </button>
              <button
                type="button"
                {...mainTablist.getTabProps('guide')}
                onClick={() => setMainTab('guide')}
                className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors"
                style={
                  mainTab === 'guide'
                    ? {
                        backgroundColor: 'var(--pr-accent-gold)',
                        color: 'var(--pr-on-gold)',
                      }
                    : {
                        color: 'var(--pr-text-muted)',
                      }
                }
              >
                <Compass className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{t('help.tab.guide')}</span>
              </button>
            </div>

            <div className="relative sm:w-64">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pr-text-subtle)]"
                aria-hidden="true"
              />
              <label htmlFor={searchId} className="sr-only">
                {t('help.searchLabel')}
              </label>
              <input
                id={searchId}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  mainTab === 'cheatsheet'
                    ? t('help.searchPlaceholder.cheatsheet')
                    : t('help.searchPlaceholder.guide')
                }
                className="pr-input py-1.5 pl-8 pr-3 text-xs placeholder:text-[var(--pr-text-subtle)]"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
        {mainTab === 'cheatsheet' ? (
          <div
            {...mainTablist.getPanelProps('cheatsheet')}
            className="space-y-4"
          >
            {helpContent === null ? (
              <output className="pr-panel-inset block p-6 text-center text-xs text-[var(--pr-text-muted)]">
                {t('help.loading')}
              </output>
            ) : (
              <>
                {!normalizedQuery && (
                  <div
                    role="tablist"
                    aria-label={t('help.cheatTabsAria')}
                    className="flex flex-wrap gap-1.5"
                  >
                    {cheatSections.map((sec) => {
                      const Icon = CHEAT_SECTION_ICONS[sec.id];
                      const active = cheatSection === sec.id;
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          {...cheatTablist.getTabProps(sec.id)}
                          onClick={() => setCheatSection(sec.id)}
                          className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors"
                          style={
                            active
                              ? {
                                  borderColor: 'var(--pr-accent-sky)',
                                  backgroundColor: 'color-mix(in oklab, var(--pr-accent-sky) 16%, transparent)',
                                  color: 'var(--pr-accent-sky)',
                                }
                              : {
                                  borderColor: 'var(--pr-border)',
                                  backgroundColor: 'var(--pr-surface-alt)',
                                  color: 'var(--pr-text-muted)',
                                }
                          }
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="hidden sm:inline">{sec.label}</span>
                          <span className="sm:hidden">{sec.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {filteredCheatSections.length === 0 ? (
                  <div className="pr-panel-inset p-6 text-center text-xs text-[var(--pr-text-muted)]">
                    {t('help.emptyRules', { query: query.trim() })}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {filteredCheatSections.map((sec) => {
                      const Icon = CHEAT_SECTION_ICONS[sec.id];
                      const cheatPanelProps = !normalizedQuery
                        ? cheatTablist.getPanelProps(sec.id)
                        : undefined;
                      return (
                        <section
                          key={sec.id}
                          {...cheatPanelProps}
                          className="space-y-2.5"
                        >
                          {normalizedQuery && (
                            <h3
                              className="font-display flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider"
                              style={{ color: 'var(--pr-accent-sky)' }}
                            >
                              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>{sec.label}</span>
                            </h3>
                          )}
                          <div className="grid gap-3 sm:grid-cols-2">
                            {sec.entries.map((entry) => {
                              const entryIcon = renderCheatEntryIcon(entry.iconKind);
                              return (
                                <article
                                  key={entry.title}
                                  className="pr-card-editorial"
                                >
                                  <div className="p-3.5">
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                      <h4 className="font-display flex min-w-0 items-center gap-1.5 text-sm font-bold text-[var(--pr-text)]">
                                        {entryIcon && (
                                          <span
                                            className="shrink-0"
                                            style={{ color: 'var(--pr-accent-sky)' }}
                                          >
                                            {entryIcon}
                                          </span>
                                        )}
                                        <span>{entry.title}</span>
                                      </h4>
                                      {entry.tag && (
                                        <span
                                          className="font-mono-num shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold"
                                          style={{
                                            borderColor: 'color-mix(in oklab, var(--pr-accent-sky) 35%, transparent)',
                                            backgroundColor: 'color-mix(in oklab, var(--pr-accent-sky) 10%, transparent)',
                                            color: 'var(--pr-accent-sky)',
                                          }}
                                        >
                                          {entry.tag}
                                        </span>
                                      )}
                                    </div>
                                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--pr-text-muted)]">
                                      {entry.text}
                                    </p>
                                    {entry.bullets && (
                                      <ul className="mt-2 space-y-1 border-t border-[var(--pr-border)] pt-2 text-xs text-[var(--pr-text)]">
                                        {entry.bullets.map((b) => (
                                          <li key={b} className="flex items-start gap-1.5">
                                            <span
                                              className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                                              style={{ backgroundColor: 'var(--pr-accent-crimson)' }}
                                              aria-hidden="true"
                                            />
                                            <span>{b}</span>
                                          </li>
                                        ))}
                                      </ul>
                                    )}
                                  </div>
                                </article>
                              );
                            })}
                          </div>
                        </section>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <div
            {...mainTablist.getPanelProps('guide')}
            className="space-y-4"
          >
            {role === 'master' && (
              <div className="pr-panel-inset flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                <span className="text-xs font-medium text-[var(--pr-text-muted)]">
                  {t('help.guideRolePrompt')}
                </span>
                <div
                  role="group"
                  aria-label={t('help.guideRoleAria')}
                  className="inline-flex rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-0.5 text-xs"
                >
                  <button
                    type="button"
                    aria-pressed={guideRole === 'master'}
                    onClick={() => setGuideRole('master')}
                    className="inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 font-semibold transition-colors"
                    style={
                      guideRole === 'master'
                        ? {
                            backgroundColor: 'var(--pr-accent-gold)',
                            color: 'var(--pr-on-gold)',
                          }
                        : {
                            color: 'var(--pr-text-muted)',
                          }
                    }
                  >
                    <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('help.guideRole.master')}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={guideRole === 'player'}
                    onClick={() => setGuideRole('player')}
                    className="inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 font-semibold transition-colors"
                    style={
                      guideRole === 'player'
                        ? {
                            backgroundColor: 'var(--pr-accent-emerald)',
                            color: 'var(--pr-on-emerald)',
                          }
                        : {
                            color: 'var(--pr-text-muted)',
                          }
                    }
                  >
                    <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('help.guideRole.player')}</span>
                  </button>
                </div>
              </div>
            )}

            {helpContent === null ? (
              <output className="pr-panel-inset block p-6 text-center text-xs text-[var(--pr-text-muted)]">
                {t('help.loading')}
              </output>
            ) : filteredGuideGroups.length === 0 ? (
              <div className="pr-panel-inset p-6 text-center text-xs text-[var(--pr-text-muted)]">
                {t('help.emptyGuide', { query: query.trim() })}
              </div>
            ) : (
              <div className="space-y-4">
                {filteredGuideGroups.map((group) => (
                  <section key={group.heading} className="space-y-2">
                    <h3
                      className="font-display text-xs font-bold uppercase tracking-wider"
                      style={{ color: 'var(--pr-accent-gold)' }}
                    >
                      {group.heading}
                    </h3>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {group.items.map((item) => (
                        <div
                          key={item.title}
                          className="pr-panel-inset flex flex-col justify-between gap-2.5 p-3.5"
                        >
                          <div>
                            <h4 className="font-display text-sm font-bold text-[var(--pr-text)]">
                              {item.title}
                            </h4>
                            <p className="mt-1 text-xs leading-relaxed text-[var(--pr-text-muted)]">
                              {item.where}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleGo(item.target)}
                            className="pr-btn-secondary min-h-8 w-fit px-3 py-1 text-xs"
                          >
                            <span>{t('help.go')}</span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      </div>
    </dialog>
  );
}
