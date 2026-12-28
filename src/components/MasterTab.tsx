import { memo } from 'react';
import {
  formatLocalizedNumber,
  getLocalizedSceneEnvironmentLabel,
  getLocalizedTimeOfDayLabel,
  useI18n,
  useItalianFallbackLangProps,
} from '../i18n';
import { useRoomStore } from '../store/useRoomStore';
import salamenceSketchImg from '../assets/corebook/sketches/salamence.webp';
import { MasterPlayerInspectorDialog } from './MasterPlayerInspectorDialog';
import { D6SuccessIcon, GymBadgeIcon, PokeballIcon, RankIcon } from './icons';
import { BellRing, ChevronDown } from 'lucide-react';
import { SceneClockPanel } from './master/SceneClockPanel';
import { SceneExtendedPanel } from './master/SceneExtendedPanel';
import { SceneJournalPanel } from './master/SceneJournalPanel';
import { WildManualPanel } from './master/WildManualPanel';
import { WildHabitatPanel } from './master/WildHabitatPanel';
import { WildSavedPanel } from './master/WildSavedPanel';
import { NpcRosterPanel } from './master/NpcRosterPanel';
import { NpcEditorPanel } from './master/NpcEditorPanel';
import { ToolkitRequestsPanel } from './master/ToolkitRequestsPanel';
import { ToolkitGeneratorsPanel } from './master/ToolkitGeneratorsPanel';
import { ToolkitBackupPanel } from './master/ToolkitBackupPanel';
import { PlayersRosterPanel } from './master/PlayersRosterPanel';
import { PlayersGiftPanel } from './master/PlayersGiftPanel';
import { PlayersRewardsPanel } from './master/PlayersRewardsPanel';
import { LiveTradeSection } from './master/LiveTradeSection';
import { MasterStickyHeader } from './master/MasterStickyHeader';
import {
  useMasterParticipantDerivations,
  useMasterTabController,
  type MasterTabCtx,
} from './master/useMasterTabController';
import type { MasterTabProps } from './master/types';
import { TabList } from './ui/TabList';
import { TabPanel } from './ui/TabPanel';

const LivePlayersRosterPanel = memo(function LivePlayersRosterPanel({
  ctrl,
}: {
  ctrl: MasterTabCtx;
}) {
  const roomPlayers = useRoomStore((s) => s.roomDoc?.players);
  const { roomParticipants, livingParticipantPokemonCount } =
    useMasterParticipantDerivations({
      roomPlayers: ctrl.isLive ? roomPlayers : undefined,
      isLive: ctrl.isLive,
      team: ctrl.team,
      selectedRewardPlayerIds: null,
      tickSelectedPlayerIds: null,
      reqTargetIds: [],
      awardTargetId: 'all',
    });
  return (
    <PlayersRosterPanel
      {...ctrl}
      roomParticipants={roomParticipants}
      livingParticipantPokemonCount={livingParticipantPokemonCount}
    />
  );
});

const LivePlayersGiftPanel = memo(function LivePlayersGiftPanel({
  ctrl,
}: {
  ctrl: MasterTabCtx;
}) {
  const roomPlayers = useRoomStore((s) => s.roomDoc?.players);
  const { roomParticipants } = useMasterParticipantDerivations({
    roomPlayers: ctrl.isLive ? roomPlayers : undefined,
    isLive: ctrl.isLive,
    team: ctrl.team,
    selectedRewardPlayerIds: null,
    tickSelectedPlayerIds: null,
    reqTargetIds: [],
    awardTargetId: 'all',
  });
  const liveGiftCandidates = ctrl.isLive ? roomParticipants : [];
  const resolvedGiftTargetPlayer = ctrl.isLive
    ? (liveGiftCandidates.find(
        (p) => p.playerId === ctrl.giftTargetPlayerId,
      ) ??
      liveGiftCandidates.find((p) => p.role !== 'master') ??
      liveGiftCandidates[0] ??
      null)
    : null;
  const giftTargetTeamLength = ctrl.isLive
    ? (resolvedGiftTargetPlayer?.team ?? []).length
    : ctrl.team.length;
  const giftWillGoToPc = giftTargetTeamLength >= 6;
  return (
    <PlayersGiftPanel
      {...ctrl}
      liveGiftCandidates={liveGiftCandidates}
      resolvedGiftTargetPlayer={resolvedGiftTargetPlayer}
      giftTargetTeamLength={giftTargetTeamLength}
      giftWillGoToPc={giftWillGoToPc}
    />
  );
});

const LiveTradeSectionBridge = memo(function LiveTradeSectionBridge({
  ctrl,
}: {
  ctrl: MasterTabCtx;
}) {
  const roomPlayers = useRoomStore((s) => s.roomDoc?.players);
  return <LiveTradeSection {...ctrl} roomPlayers={roomPlayers} />;
});

const MASTER_TAB_BASE_CLASS =
  'rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors';
const MASTER_TAB_INACTIVE_CLASS =
  'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]';

export function MasterTab({ data }: MasterTabProps) {
  const { lang, t } = useI18n();
  const italianFallbackLangProps = useItalianFallbackLangProps();
  const ctrl = useMasterTabController(data);
  const {
    setAccordionRef,
    activeDefenseMode,
    activeExtendedCheck,
    activeMasterRequest,
    activeNpcRoster,
    activeSceneClock,
    activeWildRoster,
    editingNpcId,
    highlightedAccordion,
    inspectedPlayer,
    inspectorTarget,
    isLive,
    lockManualPokedexAdd,
    npcSubTab,
    openAccordions,
    playersSubTab,
    roomParticipantsCount,
    sceneSubTab,
    setInspectorTarget,
    setNpcSubTab,
    setPlayersSubTab,
    setSceneSubTab,
    setToolkitSubTab,
    setWildSubTab,
    tabIdPrefix,
    toggleAccordion,
    toolkitSubTab,
    wildSubTab,
  } = ctrl;

  return (
    <div className="space-y-4 rounded-2xl p-1 sm:p-2">
      <img
        src={salamenceSketchImg}
        alt=""
        aria-hidden="true"
        className="pr-sketch-backdrop pr-sketch-backdrop-right"
      />
      <MasterStickyHeader {...ctrl} />


      {/* ===================================================================== */}
      {/* TENDINA 1: Campagna, Scena & Diario                                   */}
      {/* ===================================================================== */}
      <div
        ref={(el) => {
          setAccordionRef('scene', el);
        }}
        className={`pr-card-editorial transition-all ${
          highlightedAccordion === 'scene'
            ? 'ring-2 ring-[var(--pr-accent-gold)] ring-offset-2 ring-offset-[var(--pr-bg)]'
            : ''
        }`}
      >
        <button
          type="button"
          aria-expanded={openAccordions.scene}
          onClick={() => toggleAccordion('scene')}
          className="pr-sheet-header w-full flex-wrap px-4 py-3.5 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-surface)] text-[var(--pr-accent-gold)]"
              aria-hidden="true"
            >
              <D6SuccessIcon size={18} />
            </span>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-[var(--pr-text)] sm:text-base">
                {t('master.accordion.scene.title')}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-sans text-[11px] font-normal text-[var(--pr-text-muted)]">
                <span className="rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 font-medium text-[var(--pr-text)]">
                  {t('master.accordion.scene.dayLabel')}{' '}
                  <span className="font-mono-num font-bold">
                    {formatLocalizedNumber(activeSceneClock.day, undefined, lang)}
                  </span>{' '}
                  • {getLocalizedTimeOfDayLabel(activeSceneClock.timeOfDay, lang)} •{' '}
                  {getLocalizedSceneEnvironmentLabel(activeSceneClock.environment, lang)}
                </span>
                {activeExtendedCheck && activeExtendedCheck.status === 'active' && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 font-bold text-[var(--pr-accent-gold-text)]">
                    <D6SuccessIcon size={12} />
                    <span>
                      {t('master.accordion.scene.extendedCheckLabel')}{' '}
                      <span className="font-mono-num">
                        {formatLocalizedNumber(
                          activeExtendedCheck.currentSuccesses,
                          undefined,
                          lang,
                        )}
                        /
                        {formatLocalizedNumber(
                          activeExtendedCheck.targetSuccesses,
                          undefined,
                          lang,
                        )}
                      </span>
                    </span>
                  </span>
                )}
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1 font-sans text-xs font-semibold text-[var(--pr-text)]">
            <span>
              {openAccordions.scene
                ? t('common.close')
                : t('master.accordion.open')}
            </span>
            <ChevronDown
              className={`h-4 w-4 text-[var(--pr-accent-gold)] transition-transform duration-200 ${
                openAccordions.scene ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        {openAccordions.scene && (
          <div className="space-y-4 bg-[var(--pr-surface-inset)]/45 p-3.5 sm:p-4">
            <TabList
              idPrefix={`${tabIdPrefix}-scene`}
              ariaLabel={t('master.accordion.scene.tabsAria')}
              activeTab={sceneSubTab}
              onSelect={setSceneSubTab}
              className="flex flex-wrap gap-2"
              tabClassName={MASTER_TAB_BASE_CLASS}
              activeTabClassName="border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]"
              inactiveTabClassName={MASTER_TAB_INACTIVE_CLASS}
              tabs={[
                { id: 'clock', label: t('master.accordion.scene.tabClock') },
                {
                  id: 'extended',
                  label: t('master.accordion.scene.tabExtended'),
                },
                {
                  id: 'journal',
                  label: t('master.accordion.scene.tabJournal'),
                },
              ]}
            />

            <TabPanel
              idPrefix={`${tabIdPrefix}-scene`}
              tabId="clock"
              activeTab={sceneSubTab}
              className="space-y-4"
              {...italianFallbackLangProps}
            >
              <SceneClockPanel {...ctrl} />
            </TabPanel>

            <TabPanel
              idPrefix={`${tabIdPrefix}-scene`}
              tabId="extended"
              activeTab={sceneSubTab}
              className="space-y-4"
              {...italianFallbackLangProps}
            >
              <SceneExtendedPanel {...ctrl} />
            </TabPanel>

            <TabPanel
              idPrefix={`${tabIdPrefix}-scene`}
              tabId="journal"
              activeTab={sceneSubTab}
              className="space-y-4"
              {...italianFallbackLangProps}
            >
              <SceneJournalPanel {...ctrl} />
            </TabPanel>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* TENDINA 2: Pokémon Selvatici & Habitat                                */}
      {/* ===================================================================== */}
      <div
        ref={(el) => {
          setAccordionRef('wild', el);
        }}
        className={`pr-card-editorial transition-all ${
          highlightedAccordion === 'wild'
            ? 'ring-2 ring-[var(--pr-accent-gold)] ring-offset-2 ring-offset-[var(--pr-bg)]'
            : ''
        }`}
      >
        <button
          type="button"
          aria-expanded={openAccordions.wild}
          onClick={() => toggleAccordion('wild')}
          className="pr-sheet-header w-full flex-wrap px-4 py-3.5 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-surface)] text-[var(--pr-accent-emerald)]"
              aria-hidden="true"
            >
              <PokeballIcon size={19} />
            </span>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-[var(--pr-text)] sm:text-base">
                {t('master.accordion.wild.title')}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-sans text-[11px] font-normal text-[var(--pr-text-muted)]">
                <span className="rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 font-medium text-[var(--pr-accent-emerald)]">
                  <span className="font-mono-num font-bold">
                    {formatLocalizedNumber(
                      activeWildRoster.length,
                      undefined,
                      lang,
                    )}
                  </span>{' '}
                  {t('master.accordion.wild.savedWord')} •{' '}
                  <span className="font-mono-num font-bold">8</span>{' '}
                  {t('master.accordion.wild.habitatsWord')}
                </span>
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1 font-sans text-xs font-semibold text-[var(--pr-text)]">
            <span>
              {openAccordions.wild
                ? t('common.close')
                : t('master.accordion.open')}
            </span>
            <ChevronDown
              className={`h-4 w-4 text-[var(--pr-accent-emerald)] transition-transform duration-200 ${
                openAccordions.wild ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        {openAccordions.wild && (
          <div className="space-y-4 bg-[var(--pr-surface-inset)]/45 p-3.5 sm:p-4">
            <TabList
              idPrefix={`${tabIdPrefix}-wild`}
              ariaLabel={t('master.accordion.wild.tabsAria')}
              activeTab={wildSubTab}
              onSelect={setWildSubTab}
              className="flex flex-wrap gap-2"
              tabClassName={MASTER_TAB_BASE_CLASS}
              activeTabClassName="border-[var(--pr-accent-emerald)] bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]"
              inactiveTabClassName={MASTER_TAB_INACTIVE_CLASS}
              tabs={[
                { id: 'manual', label: t('master.accordion.wild.tabManual') },
                { id: 'habitat', label: t('master.accordion.wild.tabHabitat') },
                {
                  id: 'saved',
                  label: t('master.accordion.wild.tabSaved', {
                    count: formatLocalizedNumber(
                      activeWildRoster.length,
                      undefined,
                      lang,
                    ),
                  }),
                },
              ]}
            />

            <TabPanel
              idPrefix={`${tabIdPrefix}-wild`}
              tabId="manual"
              activeTab={wildSubTab}
              className="space-y-4"
              {...italianFallbackLangProps}
            >
              <WildManualPanel {...ctrl} />
            </TabPanel>

            <TabPanel
              idPrefix={`${tabIdPrefix}-wild`}
              tabId="habitat"
              activeTab={wildSubTab}
              className="space-y-4"
              {...italianFallbackLangProps}
            >
              <WildHabitatPanel {...ctrl} />
            </TabPanel>

            <TabPanel
              idPrefix={`${tabIdPrefix}-wild`}
              tabId="saved"
              activeTab={wildSubTab}
              className="space-y-4"
              {...italianFallbackLangProps}
            >
              <WildSavedPanel {...ctrl} />
            </TabPanel>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* TENDINA 3: Allenatori PNG & Squadre                                   */}
      {/* ===================================================================== */}
      <div
        ref={(el) => {
          setAccordionRef('npc', el);
        }}
        className={`pr-card-editorial transition-all ${
          highlightedAccordion === 'npc'
            ? 'ring-2 ring-[var(--pr-accent-gold)] ring-offset-2 ring-offset-[var(--pr-bg)]'
            : ''
        }`}
      >
        <button
          type="button"
          aria-expanded={openAccordions.npc}
          onClick={() => toggleAccordion('npc')}
          className="pr-sheet-header w-full flex-wrap px-4 py-3.5 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-surface)] text-[var(--pr-accent-crimson-text)]"
              aria-hidden="true"
            >
              <RankIcon rank="ace" size={20} />
            </span>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-[var(--pr-text)] sm:text-base">
                {t('master.accordion.npc.title')}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-sans text-[11px] font-normal text-[var(--pr-text-muted)]">
                <span className="rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 font-medium text-[var(--pr-accent-gold)]">
                  <span className="font-mono-num font-bold">
                    {formatLocalizedNumber(
                      activeNpcRoster.length,
                      undefined,
                      lang,
                    )}
                  </span>{' '}
                  {t('master.accordion.npc.readyWord')}
                </span>
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1 font-sans text-xs font-semibold text-[var(--pr-text)]">
            <span>
              {openAccordions.npc
                ? t('common.close')
                : t('master.accordion.open')}
            </span>
            <ChevronDown
              className={`h-4 w-4 text-[var(--pr-accent-crimson-text)] transition-transform duration-200 ${
                openAccordions.npc ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        {openAccordions.npc && (
          <div className="space-y-4 bg-[var(--pr-surface-inset)]/45 p-3.5 sm:p-4">
            <TabList
              idPrefix={`${tabIdPrefix}-npc`}
              ariaLabel={t('master.accordion.npc.tabsAria')}
              activeTab={npcSubTab}
              onSelect={setNpcSubTab}
              className="flex flex-wrap gap-2"
              tabClassName={MASTER_TAB_BASE_CLASS}
              activeTabClassName="border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]"
              inactiveTabClassName={MASTER_TAB_INACTIVE_CLASS}
              tabs={[
                {
                  id: 'roster',
                  label: t('master.accordion.npc.tabRoster', {
                    count: formatLocalizedNumber(
                      activeNpcRoster.length,
                      undefined,
                      lang,
                    ),
                  }),
                },
                {
                  id: 'editor',
                  label: editingNpcId
                    ? t('master.accordion.npc.tabEditSelected')
                    : t('master.accordion.npc.tabCreateOrEdit'),
                },
              ]}
            />

            <TabPanel
              idPrefix={`${tabIdPrefix}-npc`}
              tabId="roster"
              activeTab={npcSubTab}
              {...italianFallbackLangProps}
            >
              <NpcRosterPanel {...ctrl} />
            </TabPanel>

            <TabPanel
              idPrefix={`${tabIdPrefix}-npc`}
              tabId="editor"
              activeTab={npcSubTab}
              {...italianFallbackLangProps}
            >
              <NpcEditorPanel {...ctrl} />
            </TabPanel>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* TENDINA 4: Toolkit Rapido & Backup                                    */}
      {/* ===================================================================== */}
      <div
        ref={(el) => {
          setAccordionRef('toolkit', el);
        }}
        className={`pr-card-editorial transition-all ${
          highlightedAccordion === 'toolkit'
            ? 'ring-2 ring-[var(--pr-accent-gold)] ring-offset-2 ring-offset-[var(--pr-bg)]'
            : ''
        }`}
      >
        <button
          type="button"
          aria-expanded={openAccordions.toolkit}
          onClick={() => toggleAccordion('toolkit')}
          className="pr-sheet-header w-full flex-wrap px-4 py-3.5 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-surface)] text-[var(--pr-accent-violet)]"
              aria-hidden="true"
            >
              <D6SuccessIcon size={18} />
            </span>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-[var(--pr-text)] sm:text-base">
                {t('master.accordion.toolkit.title')}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-sans text-[11px] font-normal text-[var(--pr-text-muted)]">
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium ${
                    activeMasterRequest
                      ? 'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] font-bold text-[var(--pr-accent-gold-text)]'
                      : 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
                  }`}
                >
                  {activeMasterRequest ? (
                    <>
                      <BellRing className="h-3 w-3" aria-hidden="true" />
                      <span>{t('master.accordion.toolkit.activeRequest')}</span>
                    </>
                  ) : (
                    <span>{t('master.accordion.toolkit.toolsAndBackup')}</span>
                  )}
                </span>
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1 font-sans text-xs font-semibold text-[var(--pr-text)]">
            <span>
              {openAccordions.toolkit
                ? t('common.close')
                : t('master.accordion.open')}
            </span>
            <ChevronDown
              className={`h-4 w-4 text-[var(--pr-accent-violet)] transition-transform duration-200 ${
                openAccordions.toolkit ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        {openAccordions.toolkit && (
          <div className="space-y-4 bg-[var(--pr-surface-inset)]/45 p-3.5 sm:p-4">
            <TabList
              idPrefix={`${tabIdPrefix}-toolkit`}
              ariaLabel={t('master.accordion.toolkit.tabsAria')}
              activeTab={toolkitSubTab}
              onSelect={setToolkitSubTab}
              className="flex flex-wrap gap-2"
              tabClassName={MASTER_TAB_BASE_CLASS}
              activeTabClassName="border-[var(--pr-accent-violet)] bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]"
              inactiveTabClassName={MASTER_TAB_INACTIVE_CLASS}
              tabs={[
                {
                  id: 'requests',
                  label: t('master.accordion.toolkit.tabRequests'),
                },
                {
                  id: 'generators',
                  label: t('master.accordion.toolkit.tabGenerators'),
                },
                {
                  id: 'backup',
                  label: t('master.accordion.toolkit.tabBackup'),
                },
              ]}
            />

            <TabPanel
              idPrefix={`${tabIdPrefix}-toolkit`}
              tabId="requests"
              activeTab={toolkitSubTab}
              className="space-y-4"
              {...italianFallbackLangProps}
            >
              <ToolkitRequestsPanel {...ctrl} />
            </TabPanel>

            <TabPanel
              idPrefix={`${tabIdPrefix}-toolkit`}
              tabId="generators"
              activeTab={toolkitSubTab}
              className="space-y-4"
              {...italianFallbackLangProps}
            >
              <ToolkitGeneratorsPanel {...ctrl} />
            </TabPanel>

            <TabPanel
              idPrefix={`${tabIdPrefix}-toolkit`}
              tabId="backup"
              activeTab={toolkitSubTab}
              className="space-y-4"
              {...italianFallbackLangProps}
            >
              <ToolkitBackupPanel {...ctrl} />
            </TabPanel>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* TENDINA 5: Giocatori, Schede & Regali                                 */}
      {/* ===================================================================== */}
      <div
        ref={(el) => {
          setAccordionRef('players', el);
        }}
        className={`pr-card-editorial transition-all ${
          highlightedAccordion === 'players'
            ? 'ring-2 ring-[var(--pr-accent-gold)] ring-offset-2 ring-offset-[var(--pr-bg)]'
            : ''
        }`}
      >
        <button
          type="button"
          aria-expanded={openAccordions.players}
          onClick={() => toggleAccordion('players')}
          className="pr-sheet-header w-full flex-wrap px-4 py-3.5 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-surface)] text-[var(--pr-accent-sky)]"
              aria-hidden="true"
            >
              <GymBadgeIcon size={19} />
            </span>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-[var(--pr-text)] sm:text-base">
                {t('master.accordion.players.title')}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-sans text-[11px] font-normal text-[var(--pr-text-muted)]">
                <span className="rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 font-medium text-[var(--pr-accent-sky)]">
                  {isLive ? (
                    <>
                      <span className="font-mono-num font-bold">
                        {formatLocalizedNumber(
                          roomParticipantsCount,
                          undefined,
                          lang,
                        )}
                      </span>{' '}
                      {t('master.accordion.players.playersWord')}
                    </>
                  ) : (
                    t('master.accordion.players.localSession')
                  )}{' '}
                  •{' '}
                  {lockManualPokedexAdd
                    ? t('master.accordion.players.pokedexLocked')
                    : t('master.accordion.players.pokedexUnlocked')}
                </span>
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1 font-sans text-xs font-semibold text-[var(--pr-text)]">
            <span>
              {openAccordions.players
                ? t('common.close')
                : t('master.accordion.open')}
            </span>
            <ChevronDown
              className={`h-4 w-4 text-[var(--pr-accent-sky)] transition-transform duration-200 ${
                openAccordions.players ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        {openAccordions.players && (
          <div className="space-y-4 bg-[var(--pr-surface-inset)]/45 p-3.5 sm:p-4">
            <TabList
              idPrefix={`${tabIdPrefix}-players`}
              ariaLabel={t('master.accordion.players.tabsAria')}
              activeTab={playersSubTab}
              onSelect={setPlayersSubTab}
              className="flex flex-wrap gap-2"
              tabClassName={MASTER_TAB_BASE_CLASS}
              activeTabClassName="border-[var(--pr-accent-sky)] bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]"
              inactiveTabClassName={MASTER_TAB_INACTIVE_CLASS}
              tabs={[
                {
                  id: 'roster',
                  label: t('master.accordion.players.tabRoster'),
                },
                { id: 'gift', label: t('master.accordion.players.tabGift') },
                {
                  id: 'rewards',
                  label: t('master.accordion.players.tabRewards'),
                },
              ]}
            />

            <TabPanel
              idPrefix={`${tabIdPrefix}-players`}
              tabId="roster"
              activeTab={playersSubTab}
              className="space-y-4"
            >
              <LivePlayersRosterPanel ctrl={ctrl} />
            </TabPanel>

            <TabPanel
              idPrefix={`${tabIdPrefix}-players`}
              tabId="gift"
              activeTab={playersSubTab}
            >
              <LivePlayersGiftPanel ctrl={ctrl} />
            </TabPanel>

            <TabPanel
              idPrefix={`${tabIdPrefix}-players`}
              tabId="rewards"
              activeTab={playersSubTab}
              className="space-y-4"
            >
              <PlayersRewardsPanel {...ctrl} />
              <LiveTradeSectionBridge ctrl={ctrl} />
            </TabPanel>
          </div>
        )}
      </div>

      {/* Modale Ispezione / Modifica Master di Giocatore Live */}
      {Boolean(inspectorTarget && inspectedPlayer) && (
        <MasterPlayerInspectorDialog
          open
          onClose={() => setInspectorTarget(null)}
          player={inspectedPlayer}
          initialTab={inspectorTarget?.initialTab ?? 'team'}
          data={data}
          defenseMode={activeDefenseMode}
        />
      )}
    </div>
  );
}

