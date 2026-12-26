import {
  getLocalizedSceneEnvironmentLabel,
  getLocalizedTimeOfDayLabel,
  useI18n,
} from '../i18n';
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
import { useMasterTabController } from './master/useMasterTabController';
import type { MasterTabProps } from './master/types';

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
    handleTabListKeyDown,
    highlightedAccordion,
    inspectedPlayer,
    inspectorTarget,
    isLive,
    lockManualPokedexAdd,
    npcSubTab,
    openAccordions,
    playersSubTab,
    roomParticipants,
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
            <div
              role="tablist"
              aria-label="Sotto-sezioni Campagna, Scena e Diario"
              className="flex flex-wrap gap-2"
            >
              {(
                [
                  ['clock', 'Orologio & Nuovo Giorno'],
                  ['extended', 'Prove Estese'],
                  ['journal', 'Diario Condiviso'],
                ] as const
              ).map(([tabId, label]) => {
                const selected = sceneSubTab === tabId;
                return (
                  <button
                    key={tabId}
                    id={`${tabIdPrefix}-scene-tab-${tabId}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`${tabIdPrefix}-scene-panel-${tabId}`}
                    tabIndex={selected ? 0 : -1}
                    onKeyDown={(e) =>
                      handleTabListKeyDown(
                        e,
                        'scene',
                        ['clock', 'extended', 'journal'] as const,
                        tabId,
                        setSceneSubTab,
                      )
                    }
                    onClick={() => setSceneSubTab(tabId)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                      selected
                        ? 'border-[var(--pr-accent-gold)] bg-amber-500/15 text-[var(--pr-accent-gold)]'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {sceneSubTab === 'clock' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-scene-panel-clock`}
                aria-labelledby={`${tabIdPrefix}-scene-tab-clock`}
                className="space-y-4"
              >
                <SceneClockPanel {...ctrl} />
              </div>
            )}

            {sceneSubTab === 'extended' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-scene-panel-extended`}
                aria-labelledby={`${tabIdPrefix}-scene-tab-extended`}
                className="space-y-4"
              >
                <SceneExtendedPanel {...ctrl} />
              </div>
            )}

            {sceneSubTab === 'journal' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-scene-panel-journal`}
                aria-labelledby={`${tabIdPrefix}-scene-tab-journal`}
                className="space-y-4"
              >
                <SceneJournalPanel {...ctrl} />
              </div>
            )}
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
            <div
              role="tablist"
              aria-label="Sotto-sezioni Pokémon Selvatici e Habitat"
              className="flex flex-wrap gap-2"
            >
              {(
                [
                  ['manual', 'Generatore Manuale'],
                  ['habitat', 'Habitat & Orde'],
                  ['saved', `Selvatici Salvati (${activeWildRoster.length})`],
                ] as const
              ).map(([tabId, label]) => {
                const selected = wildSubTab === tabId;
                return (
                  <button
                    key={tabId}
                    id={`${tabIdPrefix}-wild-tab-${tabId}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`${tabIdPrefix}-wild-panel-${tabId}`}
                    tabIndex={selected ? 0 : -1}
                    onKeyDown={(e) =>
                      handleTabListKeyDown(
                        e,
                        'wild',
                        ['manual', 'habitat', 'saved'] as const,
                        tabId,
                        setWildSubTab,
                      )
                    }
                    onClick={() => setWildSubTab(tabId)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                      selected
                        ? 'border-[var(--pr-accent-emerald)] bg-emerald-500/15 text-[var(--pr-accent-emerald)]'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {wildSubTab === 'manual' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-wild-panel-manual`}
                aria-labelledby={`${tabIdPrefix}-wild-tab-manual`}
                className="space-y-4"
              >
                <WildManualPanel {...ctrl} />
              </div>
            )}

            {wildSubTab === 'habitat' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-wild-panel-habitat`}
                aria-labelledby={`${tabIdPrefix}-wild-tab-habitat`}
                className="space-y-4"
              >
                <WildHabitatPanel {...ctrl} />
              </div>
            )}

            {wildSubTab === 'saved' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-wild-panel-saved`}
                aria-labelledby={`${tabIdPrefix}-wild-tab-saved`}
                className="space-y-4"
              >
                <WildSavedPanel {...ctrl} />
              </div>
            )}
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
            <div
              role="tablist"
              aria-label="Sotto-sezioni Allenatori PNG e Squadre"
              className="flex flex-wrap gap-2"
            >
              <button
                id={`${tabIdPrefix}-npc-tab-roster`}
                type="button"
                role="tab"
                aria-selected={npcSubTab === 'roster'}
                aria-controls={`${tabIdPrefix}-npc-panel-roster`}
                tabIndex={npcSubTab === 'roster' ? 0 : -1}
                onKeyDown={(e) =>
                  handleTabListKeyDown(
                    e,
                    'npc',
                    ['roster', 'editor'] as const,
                    'roster',
                    setNpcSubTab,
                  )
                }
                onClick={() => setNpcSubTab('roster')}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                  npcSubTab === 'roster'
                    ? 'border-[var(--pr-accent-gold)] bg-amber-500/15 text-[var(--pr-accent-gold)]'
                    : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                }`}
              >
                Roster &amp; Schieramento ({activeNpcRoster.length})
              </button>
              <button
                id={`${tabIdPrefix}-npc-tab-editor`}
                type="button"
                role="tab"
                aria-selected={npcSubTab === 'editor'}
                aria-controls={`${tabIdPrefix}-npc-panel-editor`}
                tabIndex={npcSubTab === 'editor' ? 0 : -1}
                onKeyDown={(e) =>
                  handleTabListKeyDown(
                    e,
                    'npc',
                    ['roster', 'editor'] as const,
                    'editor',
                    setNpcSubTab,
                  )
                }
                onClick={() => setNpcSubTab('editor')}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                  npcSubTab === 'editor'
                    ? 'border-[var(--pr-accent-gold)] bg-amber-500/15 text-[var(--pr-accent-gold)]'
                    : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                }`}
              >
                {editingNpcId ? 'Modifica PNG selezionato' : 'Crea / Modifica PNG'}
              </button>
            </div>

                <NpcRosterPanel {...ctrl} />

                <NpcEditorPanel {...ctrl} />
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
            <div
              role="tablist"
              aria-label="Sotto-sezioni Toolkit Rapido e Backup"
              className="flex flex-wrap gap-2"
            >
              {(
                [
                  ['requests', 'Richieste Rapide'],
                  ['generators', 'Generatori & Tiro Segreto'],
                  ['backup', 'Backup JSON'],
                ] as const
              ).map(([tabId, label]) => {
                const selected = toolkitSubTab === tabId;
                return (
                  <button
                    key={tabId}
                    id={`${tabIdPrefix}-toolkit-tab-${tabId}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`${tabIdPrefix}-toolkit-panel-${tabId}`}
                    tabIndex={selected ? 0 : -1}
                    onKeyDown={(e) =>
                      handleTabListKeyDown(
                        e,
                        'toolkit',
                        ['requests', 'generators', 'backup'] as const,
                        tabId,
                        setToolkitSubTab,
                      )
                    }
                    onClick={() => setToolkitSubTab(tabId)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                      selected
                        ? 'border-[var(--pr-accent-violet)] bg-purple-500/15 text-[var(--pr-accent-violet)]'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {toolkitSubTab === 'requests' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-toolkit-panel-requests`}
                aria-labelledby={`${tabIdPrefix}-toolkit-tab-requests`}
                className="space-y-4"
              >
                <ToolkitRequestsPanel {...ctrl} />
              </div>
            )}

            {toolkitSubTab === 'generators' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-toolkit-panel-generators`}
                aria-labelledby={`${tabIdPrefix}-toolkit-tab-generators`}
                className="space-y-4"
              >
                <ToolkitGeneratorsPanel {...ctrl} />
              </div>
            )}

            {toolkitSubTab === 'backup' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-toolkit-panel-backup`}
                aria-labelledby={`${tabIdPrefix}-toolkit-tab-backup`}
                className="space-y-4"
              >
                <ToolkitBackupPanel {...ctrl} />
              </div>
            )}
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
                        {roomParticipants.length}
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
            <div
              role="tablist"
              aria-label="Sotto-sezioni Giocatori, Schede e Regali"
              className="flex flex-wrap gap-2"
            >
              {(
                [
                  ['roster', 'Squadre & Schede Giocatori'],
                  ['gift', 'Regala Pokémon'],
                  ['rewards', 'Ricompense, Medaglie, Uova & Scambi'],
                ] as const
              ).map(([tabId, label]) => {
                const selected = playersSubTab === tabId;
                return (
                  <button
                    key={tabId}
                    id={`${tabIdPrefix}-players-tab-${tabId}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`${tabIdPrefix}-players-panel-${tabId}`}
                    tabIndex={selected ? 0 : -1}
                    onKeyDown={(e) =>
                      handleTabListKeyDown(
                        e,
                        'players',
                        ['roster', 'gift', 'rewards'] as const,
                        tabId,
                        setPlayersSubTab,
                      )
                    }
                    onClick={() => setPlayersSubTab(tabId)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                      selected
                        ? 'border-[var(--pr-accent-sky)] bg-sky-500/15 text-[var(--pr-accent-sky)]'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {playersSubTab === 'roster' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-players-panel-roster`}
                aria-labelledby={`${tabIdPrefix}-players-tab-roster`}
                className="space-y-4"
              >
                <PlayersRosterPanel {...ctrl} />
              </div>
            )}

                <PlayersGiftPanel {...ctrl} />

            {playersSubTab === 'rewards' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-players-panel-rewards`}
                aria-labelledby={`${tabIdPrefix}-players-tab-rewards`}
                className="space-y-4"
              >
                <PlayersRewardsPanel {...ctrl} />
                <LiveTradeSection {...ctrl} />
              </div>
            )}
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

