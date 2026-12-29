import { Suspense, lazy, useCallback, useEffect } from 'react';
import { Archive, Backpack, Plus, Radio, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import teamOneSketchImg from '../assets/corebook/sketches/team-1.webp';
import { useI18n } from '../i18n';
import { useGameStore } from '../store/useGameStore';
import { HpHeartIcon, PokeballIcon } from './icons';
import { PokemonEditorPanel } from './team/PokemonEditorPanel';
import { SquadraSubTab } from './team/SquadraSubTab';
import type { TeamTabProps } from './team/types';
import { useTeamTabController } from './team/useTeamTabController';
import type { SkillCheckPrefill } from './SkillCheckDialog';
import { SHOP_OPEN_EVENT, type ShopOpenEventDetail } from './shopEvents';
import { CheckboxField } from './ui/CheckboxField';

const loadAddPokemonModal = () => import('./team/AddPokemonModal');
const AddPokemonModal = lazy(() =>
  loadAddPokemonModal().then((m) => ({ default: m.AddPokemonModal })),
);
const loadManageMovesModal = () => import('./team/ManageMovesModal');
const ManageMovesModal = lazy(() =>
  loadManageMovesModal().then((m) => ({ default: m.ManageMovesModal })),
);
const loadEvolutionModal = () => import('./team/EvolutionModal');
const EvolutionModal = lazy(() =>
  loadEvolutionModal().then((m) => ({ default: m.EvolutionModal })),
);
const loadPcBoxSubTab = () => import('./team/PcBoxSubTab');
const PcBoxSubTab = lazy(() =>
  loadPcBoxSubTab().then((m) => ({ default: m.PcBoxSubTab })),
);
const loadEggsDaycareSubTab = () => import('./team/EggsDaycareSubTab');
const EggsDaycareSubTab = lazy(() =>
  loadEggsDaycareSubTab().then((m) => ({ default: m.EggsDaycareSubTab })),
);
const loadLiveCompanionsSubTab = () => import('./team/LiveCompanionsSubTab');
const LiveCompanionsSubTab = lazy(() =>
  loadLiveCompanionsSubTab().then((m) => ({ default: m.LiveCompanionsSubTab })),
);

const prefetchAddPokemonModal = () => {
  void loadAddPokemonModal();
};
const prefetchPcBoxSubTab = () => {
  void loadPcBoxSubTab();
};
const prefetchEggsDaycareSubTab = () => {
  void loadEggsDaycareSubTab();
};
const prefetchLiveCompanionsSubTab = () => {
  void loadLiveCompanionsSubTab();
};

export function TeamTab({
  data,
  onOpenSkillCheck,
}: TeamTabProps & {
  onOpenSkillCheck?: (prefill?: SkillCheckPrefill) => void;
}) {
  const { t } = useI18n();
  const pendingOpenAddPokemon = useGameStore((s) => s.pendingOpenAddPokemon);
  const setPendingOpenAddPokemon = useGameStore(
    (s) => s.setPendingOpenAddPokemon,
  );
  const ctx = useTeamTabController(data);
  const {
    addModalOpen,
    box,
    centerBusy,
    centerIncludePcBox,
    centerMasterOverride,
    centerNotice,
    centerOptionsOpen,
    centerRechargeKeyStone,
    effectiveSubTab,
    eggs,
    handleOpenAddModal,
    handlePokemonCenterHeal,
    handleSubTabKeyDown,
    injuredPokemonCount,
    isEvolveDialogOpen,
    isLive,
    isMasterControl,
    isMovesDialogOpen,
    isPokedexAddLocked,
    otherParticipantsCount,
    pcBoxNotice,
    readyEggsCount,
    setActiveSubTab,
    setCenterIncludePcBox,
    setCenterMasterOverride,
    setCenterNotice,
    setCenterOptionsOpen,
    setCenterRechargeKeyStone,
    setEggsPanelOpen,
    setPcBoxNotice,
    setSubTabRef,
    subTabsBaseId,
    visibleSubTabs,
    team,
  } = ctx;

  const handleOpenBag = useCallback((detail: ShopOpenEventDetail) => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent(SHOP_OPEN_EVENT, { detail }));
  }, []);

  useEffect(() => {
    if (!pendingOpenAddPokemon) return;
    setPendingOpenAddPokemon(false);
    if (team.length === 0 && !isPokedexAddLocked) {
      handleOpenAddModal();
    }
  }, [
    pendingOpenAddPokemon,
    setPendingOpenAddPokemon,
    team.length,
    isPokedexAddLocked,
    handleOpenAddModal,
  ]);

  const subTabFallback = (
    <output className="block rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface)] px-4 py-6 text-center text-xs text-[var(--pr-text-muted)]">
      {t('common.loading')}
    </output>
  );

  return (
    <div className="space-y-6 rounded-2xl p-1 sm:p-2">
      <img
        src={teamOneSketchImg}
        alt=""
        aria-hidden="true"
        className="pr-sketch-backdrop pr-sketch-backdrop-right"
      />
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#232323] bg-[#3C3C3B] px-4 py-3 text-white shadow-sm">
        <div>
          <h1 className="font-display flex items-center gap-2 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
            <PokeballIcon
              size={22}
              className="shrink-0 text-[#E04646]"
            />
            <span>{t('team.shell.title')}</span>
          </h1>
          <p className="text-xs text-[#D3D3CE]">
            {t('team.shell.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-stretch overflow-hidden rounded-[var(--pr-radius-btn)] border border-[#4ADE80]/45 bg-[#1E6B40]/35">
            <button
              type="button"
              disabled={centerBusy || (team.length === 0 && (!centerIncludePcBox || box.length === 0))}
              onClick={() => void handlePokemonCenterHeal()}
              className="inline-flex min-h-10 items-center gap-1.5 px-3 py-2 text-sm font-bold text-[#F1F1F3] transition-colors hover:bg-[#1E6B40]/60 disabled:cursor-not-allowed disabled:opacity-50"
              title={t('team.shell.pokemonCenterTitle')}
            >
              <HpHeartIcon size={15} className="shrink-0 text-[#4ADE80]" />
              <span>
                {centerBusy
                  ? t('team.shell.pokemonCenterHealing')
                  : t('team.shell.pokemonCenterButton')}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setCenterOptionsOpen((prev) => !prev)}
              aria-expanded={centerOptionsOpen}
              aria-label={t('team.shell.pokemonCenterOptionsAria')}
              title={t('team.shell.pokemonCenterOptionsTitle')}
              className="inline-flex min-h-10 items-center border-l border-[#4ADE80]/35 px-2.5 text-[#F1F1F3] transition-colors hover:bg-[#1E6B40]/60"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleOpenAddModal}
            onMouseEnter={prefetchAddPokemonModal}
            onFocus={prefetchAddPokemonModal}
            disabled={team.length >= 6 || isPokedexAddLocked}
            title={
              isPokedexAddLocked
                ? t('team.shell.pokedexAddLockedTitle')
                : undefined
            }
            className="pr-btn-primary min-h-10 text-sm"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>
              {isPokedexAddLocked
                ? t('team.shell.pokedexLockedButton', { count: team.length })
                : t('team.shell.addFromPokedexButton', { count: team.length })}
            </span>
          </button>
        </div>
      </div>

      {isPokedexAddLocked && (
        <div
          role="status"
          className="rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-4 py-2.5 text-xs font-medium text-[var(--pr-text)]"
        >
          {t('team.shell.pokedexLockedBanner')}
        </div>
      )}

      {/* Pokémon Center options mini-popover + out-of-combat micro-indicators */}
      {(centerOptionsOpen ||
        centerNotice ||
        injuredPokemonCount > 0 ||
        readyEggsCount > 0) && (
        <div className="space-y-2">
          {centerOptionsOpen && (
            <div className="pr-card flex flex-wrap items-center justify-between gap-3 border-[var(--pr-accent-emerald)]/40 px-3.5 py-2.5 text-xs text-[var(--pr-text)]">
              <div className="flex flex-wrap items-center gap-4">
                <CheckboxField
                  inline
                  checked={centerIncludePcBox}
                  onChange={(e) => setCenterIncludePcBox(e.target.checked)}
                  accentClassName="accent-[var(--pr-accent-emerald)]"
                >
                  <span>
                    {t('team.shell.centerIncludePcBox', { count: box.length })}
                  </span>
                </CheckboxField>
                <CheckboxField
                  inline
                  checked={centerRechargeKeyStone}
                  onChange={(e) =>
                    setCenterRechargeKeyStone(e.target.checked)
                  }
                  accentClassName="accent-[var(--pr-accent-emerald)]"
                >
                  <span>{t('team.shell.centerRechargeKeyStone')}</span>
                </CheckboxField>
                {isMasterControl && (
                  <CheckboxField
                    inline
                    checked={Boolean(centerMasterOverride)}
                    onChange={(e) =>
                      setCenterMasterOverride?.(e.target.checked)
                    }
                    accentClassName="accent-[var(--pr-accent-gold)]"
                    className="font-semibold text-[var(--pr-accent-gold-text)]"
                  >
                    <span>{t('team.shell.centerMasterOverride')}</span>
                  </CheckboxField>
                )}
              </div>
              <button
                type="button"
                disabled={
                  centerBusy ||
                  (team.length === 0 && (!centerIncludePcBox || box.length === 0))
                }
                onClick={() => void handlePokemonCenterHeal()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-3 py-1.5 font-semibold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25 disabled:opacity-50"
              >
                <HpHeartIcon size={13} className="shrink-0" />
                <span>{t('team.shell.centerHealNowButton')}</span>
              </button>
            </div>
          )}

          {(injuredPokemonCount > 0 || readyEggsCount > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              {injuredPokemonCount > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenSkillCheck?.({ mode: 'medicine' })}
                    className="pr-target-min inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-accent-crimson-text)] transition-colors hover:bg-[var(--pr-accent-crimson)]/20"
                    title={t('team.shell.openMedicineCheckTitle')}
                  >
                    <HpHeartIcon size={13} className="shrink-0" />
                    <span>
                      {injuredPokemonCount === 1
                        ? t('team.shell.injuredPokemonOne', {
                            count: injuredPokemonCount,
                          })
                        : t('team.shell.injuredPokemonMany', {
                            count: injuredPokemonCount,
                          })}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleOpenBag({
                        tab: 'bag',
                        category: 'healing',
                        contextTitle: null,
                      })
                    }
                    className="pr-target-min inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-chip-teal-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-accent-teal-text)] transition-colors hover:bg-[var(--pr-accent-teal)]/20"
                    title={t('team.shell.openBagHealingTitle')}
                  >
                    <Backpack className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t('team.shell.openBagHealing')}</span>
                  </button>
                </>
              )}
              {readyEggsCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveSubTab('uova');
                    setEggsPanelOpen(true);
                  }}
                  onMouseEnter={prefetchEggsDaycareSubTab}
                  onFocus={prefetchEggsDaycareSubTab}
                  className="pr-target-min inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-accent-gold-text)] transition-colors hover:bg-[var(--pr-accent-gold)]/25"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {readyEggsCount === 1
                      ? t('team.shell.readyEggOne', { count: readyEggsCount })
                      : t('team.shell.readyEggMany', { count: readyEggsCount })}
                  </span>
                </button>
              )}
            </div>
          )}

          {centerNotice && (() => {
            const warnings = centerNotice.warnings ?? [];
            const noticeTone = !centerNotice.ok
              ? 'error'
              : centerNotice.tone === 'warning' || warnings.length > 0
                ? 'warning'
                : 'ok';
            return (
              <div
                role="status"
                className={`flex items-start justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs ${
                  noticeTone === 'error'
                    ? 'border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)]'
                    : noticeTone === 'warning'
                      ? 'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-text)]'
                      : 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-text)]'
                }`}
              >
                <div className="space-y-1">
                  <p className="font-medium">{centerNotice.text}</p>
                  {warnings.length > 0 && (
                    <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-[var(--pr-text)]">
                      {warnings.map((warning, idx) => (
                        <li key={`${idx}-${warning}`}>{warning}</li>
                      ))}
                    </ul>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setCenterNotice(null)}
                  aria-label={t('team.shell.closeCenterNoticeAria')}
                  className="pr-btn-compact shrink-0 rounded p-0.5 opacity-75 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })()}
        </div>
      )}

      {/* Main TeamTab pill sub-tabs */}
      <div
        role="tablist"
        aria-label={t('team.shell.subTabsAria')}
        className="flex items-center gap-2 overflow-x-auto pb-1"
      >
        <button
          ref={(el) => {
            setSubTabRef(0, el);
          }}
          type="button"
          role="tab"
          id={`${subTabsBaseId}-tab-squadra`}
          aria-selected={effectiveSubTab === 'squadra'}
          aria-controls={`${subTabsBaseId}-panel-squadra`}
          tabIndex={effectiveSubTab === 'squadra' ? 0 : -1}
          onClick={() => setActiveSubTab('squadra')}
          onKeyDown={(e) => handleSubTabKeyDown(e, 'squadra')}
          className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
            effectiveSubTab === 'squadra'
              ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]'
              : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
          }`}
        >
          <PokeballIcon size={14} className="shrink-0" />
          <span>{t('team.shell.tabSquad')}</span>
          <span
            className={`font-mono-num rounded-full px-1.5 py-0.5 text-[10px] ${
              effectiveSubTab === 'squadra'
                ? 'bg-[var(--pr-surface)] text-[var(--pr-accent-crimson-text)]'
                : 'bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
            }`}
          >
            {team.length}/6
          </span>
        </button>

        <button
          ref={(el) => {
            setSubTabRef(1, el);
          }}
          type="button"
          role="tab"
          id={`${subTabsBaseId}-tab-box`}
          aria-selected={effectiveSubTab === 'box'}
          aria-controls={`${subTabsBaseId}-panel-box`}
          tabIndex={effectiveSubTab === 'box' ? 0 : -1}
          onClick={() => setActiveSubTab('box')}
          onMouseEnter={prefetchPcBoxSubTab}
          onFocus={prefetchPcBoxSubTab}
          onKeyDown={(e) => handleSubTabKeyDown(e, 'box')}
          className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
            effectiveSubTab === 'box'
              ? 'border-[var(--pr-accent-sky)] bg-[var(--pr-accent-sky)] text-[var(--pr-on-sky)]'
              : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
          }`}
        >
          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('team.shell.tabPcBox')}</span>
          <span
            className={`font-mono-num rounded-full px-1.5 py-0.5 text-[10px] ${
              effectiveSubTab === 'box'
                ? 'bg-[var(--pr-surface)] text-[var(--pr-accent-sky-text)]'
                : 'bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
            }`}
          >
            {box.length}
          </span>
        </button>

        <button
          ref={(el) => {
            setSubTabRef(2, el);
          }}
          type="button"
          role="tab"
          id={`${subTabsBaseId}-tab-uova`}
          aria-selected={effectiveSubTab === 'uova'}
          aria-controls={`${subTabsBaseId}-panel-uova`}
          tabIndex={effectiveSubTab === 'uova' ? 0 : -1}
          onClick={() => setActiveSubTab('uova')}
          onMouseEnter={prefetchEggsDaycareSubTab}
          onFocus={prefetchEggsDaycareSubTab}
          onKeyDown={(e) => handleSubTabKeyDown(e, 'uova')}
          className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
            effectiveSubTab === 'uova'
              ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)]'
              : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t('team.shell.tabEggsDaycare')}</span>
          <span
            className={`font-mono-num rounded-full px-1.5 py-0.5 text-[10px] ${
              effectiveSubTab === 'uova'
                ? 'bg-[var(--pr-surface)] text-[var(--pr-accent-gold-text)]'
                : readyEggsCount > 0
                  ? 'bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                  : 'bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
            }`}
          >
            {readyEggsCount > 0
              ? t('team.shell.readyEggsBadge', { count: readyEggsCount })
              : eggs.length}
          </span>
        </button>

        {isLive && (
          <button
            ref={(el) => {
              setSubTabRef(3, el);
            }}
            type="button"
            role="tab"
            id={`${subTabsBaseId}-tab-compagni`}
            aria-selected={effectiveSubTab === 'compagni'}
            aria-controls={`${subTabsBaseId}-panel-compagni`}
            tabIndex={effectiveSubTab === 'compagni' ? 0 : -1}
            onClick={() => setActiveSubTab('compagni')}
            onMouseEnter={prefetchLiveCompanionsSubTab}
            onFocus={prefetchLiveCompanionsSubTab}
            onKeyDown={(e) => handleSubTabKeyDown(e, 'compagni')}
            className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
              effectiveSubTab === 'compagni'
                ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
            }`}
          >
            <Radio className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('team.shell.tabLiveCompanions')}</span>
            <span
              className={`font-mono-num rounded-full px-1.5 py-0.5 text-[10px] ${
                effectiveSubTab === 'compagni'
                  ? 'bg-[var(--pr-surface)] text-[var(--pr-accent-emerald-text)]'
                  : 'bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
              }`}
            >
              {otherParticipantsCount}
            </span>
          </button>
        )}
      </div>

      {pcBoxNotice && (
        <div
          role="status"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs ${
            pcBoxNotice.ok
              ? 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-text)]'
              : 'border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)]'
          }`}
        >
          <span>{pcBoxNotice.text}</span>
          <div className="flex items-center gap-1.5">
            {pcBoxNotice.ok && effectiveSubTab === 'squadra' && (
              <button
                type="button"
                onClick={() => setActiveSubTab('box')}
                onMouseEnter={prefetchPcBoxSubTab}
                onFocus={prefetchPcBoxSubTab}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-surface)] px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-sky-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
              >
                <Archive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t('team.shell.openPcBoxButton')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setPcBoxNotice(null)}
              aria-label={t('team.shell.closePcBoxNoticeAria')}
              className="pr-btn-compact rounded p-0.5 opacity-75 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <div
        role="tabpanel"
        id={`${subTabsBaseId}-panel-${effectiveSubTab}`}
        aria-labelledby={`${subTabsBaseId}-tab-${effectiveSubTab}`}
        className="space-y-6"
      >
        {effectiveSubTab === 'squadra' && (
          <SquadraSubTab
            ctx={ctx}
            data={data}
            onOpenSkillCheck={onOpenSkillCheck}
            onOpenBag={handleOpenBag}
          />
        )}
        {effectiveSubTab === 'box' && (
          <Suspense fallback={subTabFallback}>
            <PcBoxSubTab ctx={ctx} data={data} />
          </Suspense>
        )}
        {effectiveSubTab === 'uova' && (
          <Suspense fallback={subTabFallback}>
            <EggsDaycareSubTab ctx={ctx} data={data} />
          </Suspense>
        )}
        <PokemonEditorPanel ctx={ctx} data={data} />
        {effectiveSubTab === 'compagni' && isLive && (
          <Suspense fallback={subTabFallback}>
            <LiveCompanionsSubTab ctx={ctx} data={data} />
          </Suspense>
        )}
      </div>
      {visibleSubTabs
        .filter((tabId) => tabId !== effectiveSubTab)
        .map((tabId) => (
          <div
            key={tabId}
            role="tabpanel"
            id={`${subTabsBaseId}-panel-${tabId}`}
            aria-labelledby={`${subTabsBaseId}-tab-${tabId}`}
            hidden
          />
        ))}

      {addModalOpen && (
        <Suspense fallback={null}>
          <AddPokemonModal ctx={ctx} data={data} />
        </Suspense>
      )}
      {isMovesDialogOpen && (
        <Suspense fallback={null}>
          <ManageMovesModal ctx={ctx} data={data} />
        </Suspense>
      )}
      {isEvolveDialogOpen && (
        <Suspense fallback={null}>
          <EvolutionModal ctx={ctx} data={data} />
        </Suspense>
      )}
    </div>
  );
}
