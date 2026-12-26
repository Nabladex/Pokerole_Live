import { memo } from 'react';
import {
  getLocalizedSceneEnvironmentLabel,
  getLocalizedTimeOfDayLabel,
  useI18n,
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
  const { lang } = useI18n();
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
                Campagna, Scena &amp; Diario
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-sans text-[11px] font-normal text-[var(--pr-text-muted)]">
                <span className="rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 font-medium text-[var(--pr-text)]">
                  Giorno{' '}
                  <span className="font-mono-num font-bold">
                    {activeSceneClock.day}
                  </span>{' '}
                  • {getLocalizedTimeOfDayLabel(activeSceneClock.timeOfDay, lang)} •{' '}
                  {getLocalizedSceneEnvironmentLabel(activeSceneClock.environment, lang)}
                </span>
                {activeExtendedCheck && activeExtendedCheck.status === 'active' && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/50 bg-amber-500/15 px-2 py-0.5 font-bold text-[var(--pr-accent-gold)]">
                    <D6SuccessIcon size={12} />
                    <span>
                      Prova Estesa:{' '}
                      <span className="font-mono-num">
                        {activeExtendedCheck.currentSuccesses}/
                        {activeExtendedCheck.targetSuccesses}
                      </span>
                    </span>
                  </span>
                )}
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1 font-sans text-xs font-semibold text-[var(--pr-text)]">
            <span>{openAccordions.scene ? 'Chiudi' : 'Apri'}</span>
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
              ariaLabel="Sotto-sezioni Campagna, Scena e Diario"
              activeTab={sceneSubTab}
              onSelect={setSceneSubTab}
              className="flex flex-wrap gap-2"
              tabClassName={MASTER_TAB_BASE_CLASS}
              activeTabClassName="border-[var(--pr-accent-gold)] bg-amber-500/15 text-[var(--pr-accent-gold)]"
              inactiveTabClassName={MASTER_TAB_INACTIVE_CLASS}
              tabs={[
                { id: 'clock', label: 'Orologio & Nuovo Giorno' },
                { id: 'extended', label: 'Prove Estese' },
                { id: 'journal', label: 'Diario Condiviso' },
              ]}
            />

            <TabPanel
              idPrefix={`${tabIdPrefix}-scene`}
              tabId="clock"
              activeTab={sceneSubTab}
              className="space-y-4"
            >
              <SceneClockPanel {...ctrl} />
            </TabPanel>

            <TabPanel
              idPrefix={`${tabIdPrefix}-scene`}
              tabId="extended"
              activeTab={sceneSubTab}
              className="space-y-4"
            >
              <SceneExtendedPanel {...ctrl} />
            </TabPanel>

            <TabPanel
              idPrefix={`${tabIdPrefix}-scene`}
              tabId="journal"
              activeTab={sceneSubTab}
              className="space-y-4"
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
                Pokémon Selvatici &amp; Habitat
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-sans text-[11px] font-normal text-[var(--pr-text-muted)]">
                <span className="rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 font-medium text-[var(--pr-accent-emerald)]">
                  <span className="font-mono-num font-bold">
                    {activeWildRoster.length}
                  </span>{' '}
                  salvati • <span className="font-mono-num font-bold">8</span> habitat
                </span>
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1 font-sans text-xs font-semibold text-[var(--pr-text)]">
            <span>{openAccordions.wild ? 'Chiudi' : 'Apri'}</span>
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
              ariaLabel="Sotto-sezioni Pokémon Selvatici e Habitat"
              activeTab={wildSubTab}
              onSelect={setWildSubTab}
              className="flex flex-wrap gap-2"
              tabClassName={MASTER_TAB_BASE_CLASS}
              activeTabClassName="border-[var(--pr-accent-emerald)] bg-emerald-500/15 text-[var(--pr-accent-emerald)]"
              inactiveTabClassName={MASTER_TAB_INACTIVE_CLASS}
              tabs={[
                { id: 'manual', label: 'Generatore Manuale' },
                { id: 'habitat', label: 'Habitat & Orde' },
                { id: 'saved', label: `Selvatici Salvati (${activeWildRoster.length})` },
              ]}
            />

            <TabPanel
              idPrefix={`${tabIdPrefix}-wild`}
              tabId="manual"
              activeTab={wildSubTab}
              className="space-y-4"
            >
              <WildManualPanel {...ctrl} />
            </TabPanel>

            <TabPanel
              idPrefix={`${tabIdPrefix}-wild`}
              tabId="habitat"
              activeTab={wildSubTab}
              className="space-y-4"
            >
              <WildHabitatPanel {...ctrl} />
            </TabPanel>

            <TabPanel
              idPrefix={`${tabIdPrefix}-wild`}
              tabId="saved"
              activeTab={wildSubTab}
              className="space-y-4"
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
                Allenatori PNG &amp; Squadre
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-sans text-[11px] font-normal text-[var(--pr-text-muted)]">
                <span className="rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 font-medium text-[var(--pr-accent-gold)]">
                  <span className="font-mono-num font-bold">
                    {activeNpcRoster.length}
                  </span>{' '}
                  PNG pronti
                </span>
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1 font-sans text-xs font-semibold text-[var(--pr-text)]">
            <span>{openAccordions.npc ? 'Chiudi' : 'Apri'}</span>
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
              ariaLabel="Sotto-sezioni Allenatori PNG e Squadre"
              activeTab={npcSubTab}
              onSelect={setNpcSubTab}
              className="flex flex-wrap gap-2"
              tabClassName={MASTER_TAB_BASE_CLASS}
              activeTabClassName="border-[var(--pr-accent-gold)] bg-amber-500/15 text-[var(--pr-accent-gold)]"
              inactiveTabClassName={MASTER_TAB_INACTIVE_CLASS}
              tabs={[
                {
                  id: 'roster',
                  label: `Roster & Schieramento (${activeNpcRoster.length})`,
                },
                {
                  id: 'editor',
                  label: editingNpcId
                    ? 'Modifica PNG selezionato'
                    : 'Crea / Modifica PNG',
                },
              ]}
            />

            <TabPanel
              idPrefix={`${tabIdPrefix}-npc`}
              tabId="roster"
              activeTab={npcSubTab}
            >
              <NpcRosterPanel {...ctrl} />
            </TabPanel>

            <TabPanel
              idPrefix={`${tabIdPrefix}-npc`}
              tabId="editor"
              activeTab={npcSubTab}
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
                Toolkit Rapido &amp; Backup
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-sans text-[11px] font-normal text-[var(--pr-text-muted)]">
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium ${
                    activeMasterRequest
                      ? 'border-[var(--pr-accent-gold)]/55 bg-amber-500/15 font-bold text-[var(--pr-accent-gold)]'
                      : 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
                  }`}
                >
                  {activeMasterRequest ? (
                    <>
                      <BellRing className="h-3 w-3" aria-hidden="true" />
                      <span>Richiesta attiva</span>
                    </>
                  ) : (
                    <span>Strumenti &amp; Backup</span>
                  )}
                </span>
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1 font-sans text-xs font-semibold text-[var(--pr-text)]">
            <span>{openAccordions.toolkit ? 'Chiudi' : 'Apri'}</span>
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
              ariaLabel="Sotto-sezioni Toolkit Rapido e Backup"
              activeTab={toolkitSubTab}
              onSelect={setToolkitSubTab}
              className="flex flex-wrap gap-2"
              tabClassName={MASTER_TAB_BASE_CLASS}
              activeTabClassName="border-[var(--pr-accent-violet)] bg-purple-500/15 text-[var(--pr-accent-violet)]"
              inactiveTabClassName={MASTER_TAB_INACTIVE_CLASS}
              tabs={[
                { id: 'requests', label: 'Richieste Rapide' },
                { id: 'generators', label: 'Generatori & Tiro Segreto' },
                { id: 'backup', label: 'Backup JSON' },
              ]}
            />

            <TabPanel
              idPrefix={`${tabIdPrefix}-toolkit`}
              tabId="requests"
              activeTab={toolkitSubTab}
              className="space-y-4"
            >
              <ToolkitRequestsPanel {...ctrl} />
            </TabPanel>

            <TabPanel
              idPrefix={`${tabIdPrefix}-toolkit`}
              tabId="generators"
              activeTab={toolkitSubTab}
              className="space-y-4"
            >
              <ToolkitGeneratorsPanel {...ctrl} />
            </TabPanel>

            <TabPanel
              idPrefix={`${tabIdPrefix}-toolkit`}
              tabId="backup"
              activeTab={toolkitSubTab}
              className="space-y-4"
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
                Giocatori, Schede &amp; Regali
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-sans text-[11px] font-normal text-[var(--pr-text-muted)]">
                <span className="rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 font-medium text-[var(--pr-accent-sky)]">
                  {isLive ? (
                    <>
                      <span className="font-mono-num font-bold">
                        {roomParticipantsCount}
                      </span>{' '}
                      Giocatori
                    </>
                  ) : (
                    'Sessione Locale'
                  )}{' '}
                  • {lockManualPokedexAdd ? 'Pokédex bloccato' : 'Pokédex libero'}
                </span>
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1 font-sans text-xs font-semibold text-[var(--pr-text)]">
            <span>{openAccordions.players ? 'Chiudi' : 'Apri'}</span>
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
              ariaLabel="Sotto-sezioni Giocatori, Schede e Regali"
              activeTab={playersSubTab}
              onSelect={setPlayersSubTab}
              className="flex flex-wrap gap-2"
              tabClassName={MASTER_TAB_BASE_CLASS}
              activeTabClassName="border-[var(--pr-accent-sky)] bg-sky-500/15 text-[var(--pr-accent-sky)]"
              inactiveTabClassName={MASTER_TAB_INACTIVE_CLASS}
              tabs={[
                { id: 'roster', label: 'Squadre & Schede Giocatori' },
                { id: 'gift', label: 'Regala Pokémon' },
                { id: 'rewards', label: 'Ricompense, Medaglie, Uova & Scambi' },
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

