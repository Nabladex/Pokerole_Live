import { Users } from 'lucide-react';
import { memo, useState } from 'react';
import {
  COVER_CONFIGS,
  ENV_CHALLENGE_CONFIGS,
  applyTerrainActivationToCombatants,
  resolveArenaSwitchInHazards,
} from '../../engine';
import {
  getLocalizedCoverLabel,
  getLocalizedEnvChallengeEffect,
  getLocalizedEnvChallengeLabel,
  getLocalizedHazardLabel,
  getLocalizedScreenLabel,
  getLocalizedTerrainLabel,
  useI18n,
} from '../../i18n';
import type {
  CoverLevel,
  EntryHazardId,
  EnvChallengeId,
  MasterBattleOptions,
  ScreenId,
  TerrainId,
} from '../../types';
import { RankIcon } from '../icons';
import { CombatantCard } from './CombatantCard';
import type { MasterControlsTabCtx } from './masterUiTypes';
import { replaceCombatantPokemonByMode } from './useArenaDerivedState';

export const MasterControlsTab = memo(function MasterControlsTab({
  ctx,
}: {
  ctx: MasterControlsTabCtx;
}) {
  const { lang, t } = useI18n();
  const [confirmingReset, setConfirmingReset] = useState(false);
  const {
    data,
    applyArenaMoveStatChange,
    applyRoomMoveStatChange,
    isLive,
    activeDefenseMode,
    activeArena,
    masterBattleOptions,
    activeBattlefield,
    patchBattlefield,
    patchMasterOptionsUnified,
    attackerCombatant,
    defenderCombatant,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    effectiveAttackerActionNumber,
    effectiveDefenderActionNumber,
    effectiveAttackerInit,
    effectiveDefenderInit,
    terrainRoundsLeft,
    screenRoundsLeft,
    attackerDerived,
    defenderDerived,
    logCombatEvent,
    applyHeldBerryCheck,
    handleResetEncounterUnified,
  } = ctx;

  const handleApplyTerrain = (nextTerrain: TerrainId) => {
    patchBattlefield({
      terrain: nextTerrain,
      terrainRoundsLeft: nextTerrain === 'none' ? 0 : 5,
      grassyTerrainOwnerSide: undefined,
    });
    const terrainAct = applyTerrainActivationToCombatants(
      nextTerrain,
      [
        ...(attacker && attackerRefId
          ? [
              {
                refId: attackerRefId,
                pokemon: attacker,
                species: attackerSpecies,
                activeTransform: activeBattlefield.attackerTransform,
                fieldContext: defender ? { opponents: [defender] } : undefined,
              },
            ]
          : []),
        ...(defender && defenderRefId && defenderRefId !== attackerRefId
          ? [
              {
                refId: defenderRefId,
                pokemon: defender,
                species: defenderSpecies,
                activeTransform: activeBattlefield.defenderTransform,
                fieldContext: attacker ? { opponents: [attacker] } : undefined,
              },
            ]
          : []),
      ],
      { itemsMap: data.itemsMap },
    );
    for (const [refId, updatedMon] of Object.entries(terrainAct.updatedByRefId)) {
      replaceCombatantPokemonByMode(isLive, refId, updatedMon);
    }
    if (terrainAct.summariesIt.length > 0) {
      logCombatEvent('status', terrainAct.summariesIt.join(' • '));
    }
  };

  const handleApplySideHazards = (side: 'attacker' | 'defender') => {
    const targetMon = side === 'attacker' ? attacker : defender;
    const targetRefId = side === 'attacker' ? attackerRefId : defenderRefId;
    const targetSpecies = side === 'attacker' ? attackerSpecies : defenderSpecies;
    const opponentMon = side === 'attacker' ? defender : attacker;
    const sideHazards =
      side === 'attacker'
        ? activeBattlefield.attackerHazards
        : activeBattlefield.defenderHazards;
    const activeTransform =
      side === 'attacker'
        ? activeBattlefield.attackerTransform
        : activeBattlefield.defenderTransform;

    if (!targetMon || !targetRefId || !targetSpecies) return;
    const { triggered, result: res } = resolveArenaSwitchInHazards({
      pokemon: targetMon,
      species: targetSpecies,
      sideHazards,
      typeChart: data.typeChart,
      defenseMode: activeDefenseMode,
      terrain: activeBattlefield.terrain,
      envChallenge: activeBattlefield.envChallenge,
      itemsMap: data.itemsMap,
      activeTransform,
      fieldContext: opponentMon ? { opponents: [opponentMon] } : undefined,
      masterOverride: Boolean(masterBattleOptions?.allowFreeTransformations),
    });
    if (!triggered) return;
    const berryRes = applyHeldBerryCheck(res.updatedPokemon, targetSpecies);
    replaceCombatantPokemonByMode(isLive, targetRefId, berryRes.pokemon);
    if (res.dexModifierDelta < 0) {
      if (isLive) {
        void applyRoomMoveStatChange(side, 'dexterity', -1);
      } else {
        applyArenaMoveStatChange(side, 'dexterity', -1);
      }
    }
    const hzEvents = [
      ...res.events,
      ...(berryRes.logText ? [berryRes.logText] : []),
    ];
    if (hzEvents.length > 0) {
      logCombatEvent('status', hzEvents.join(' • '));
    }
  };

  return (
    <>
      {/* TAB 4 — Override Rapidi Master & Controlli Meteo/Reset */}
        <section
          aria-label={t('masterArena.controls.quickOverridesAria')}
          className="pr-card space-y-3 p-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-display inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              <RankIcon rank="master" size={16} className="text-[var(--pr-accent-gold)]" />
              {t('masterArena.controls.quickOverridesTitle')}
            </span>
            {confirmingReset ? (
              <fieldset
                aria-label={t('masterArena.controls.confirmResetAria')}
                className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-accent-crimson)]/12 px-2.5 py-1"
              >
                <span className="text-[11px] font-semibold text-[var(--pr-accent-crimson-text)]">
                  {t('masterArena.controls.confirmResetPrompt')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmingReset(false);
                    handleResetEncounterUnified();
                  }}
                  className="pr-btn-compact rounded-md bg-[var(--pr-accent-crimson)] px-2.5 py-1 text-xs font-extrabold text-[var(--pr-on-crimson)] hover:opacity-90"
                >
                  {t('masterArena.confirmReset')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingReset(false)}
                  className="pr-btn-compact rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                >
                  {t('common.cancel')}
                </button>
              </fieldset>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingReset(true)}
                className="pr-btn-compact rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/15 px-3 py-1 text-xs font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/25"
              >
                {t('masterArena.controls.resetArena')}
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                {
                  key: 'allowFreeTransformations',
                  label: t('masterArena.controls.optFreeTransformations'),
                  activeClass:
                    'border-[var(--pr-accent-violet)]/60 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]',
                },
                {
                  key: 'dynamaxSpotActive',
                  label: t('masterArena.controls.optDynamaxSpot'),
                  activeClass:
                    'border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson-text)]',
                },
                {
                  key: 'hideMoveEffectiveness',
                  label: t('masterArena.controls.optHideMoveEffectiveness'),
                  activeClass:
                    'border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]',
                },
                {
                  key: 'freePokeballs',
                  label: t('masterArena.controls.optFreePokeballs'),
                  activeClass:
                    'border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]',
                },
              ] as Array<{
                key: keyof MasterBattleOptions;
                label: string;
                activeClass: string;
              }>
            ).map((opt) => {
              const active = Boolean(masterBattleOptions[opt.key]);
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="switch"
                  aria-checked={active}
                  onClick={() =>
                    patchMasterOptionsUnified({ [opt.key]: !active })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? opt.activeClass
                      : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      active ? 'bg-current' : 'bg-[var(--pr-border-strong)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>

      {/* Blocco 4: Campo, Barriere & Trappole */}
      <details open className="rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] px-4 py-3 text-xs">
        <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 font-bold text-[var(--pr-text)]">
          <span>
            {t('masterArena.controls.fieldScreensHazardsTitle')}
          </span>
          <span className="text-[11px] font-normal text-[var(--pr-text-muted)]">
            {getLocalizedTerrainLabel(activeBattlefield.terrain, lang)}
            {activeBattlefield.terrain !== 'none' && terrainRoundsLeft > 0
              ? ` (${terrainRoundsLeft}R)`
              : ''}
            {(activeBattlefield.attackerTailwindRounds ?? 0) > 0
              ? ` • 🍃 ${t('masterArena.controls.tailwindAttackerSummary', {
                  rounds: activeBattlefield.attackerTailwindRounds ?? 0,
                })}`
              : ''}
            {(activeBattlefield.defenderTailwindRounds ?? 0) > 0
              ? ` • 🍃 ${t('masterArena.controls.tailwindDefenderSummary', {
                  rounds: activeBattlefield.defenderTailwindRounds ?? 0,
                })}`
              : ''}
            {activeBattlefield.attackerScreens.length +
              activeBattlefield.defenderScreens.length >
            0
              ? ` • ${t('masterArena.hud.screensChip', {
                  count:
                    activeBattlefield.attackerScreens.length +
                    activeBattlefield.defenderScreens.length,
                })}`
              : ''}
            {activeBattlefield.attackerHazards.length +
              activeBattlefield.defenderHazards.length >
            0
              ? ` • ${t('masterArena.hud.hazardsChip', {
                  count:
                    activeBattlefield.attackerHazards.length +
                    activeBattlefield.defenderHazards.length,
                })}`
              : ''}
          </span>
        </summary>

        <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[var(--pr-border)] pt-3 md:grid-cols-2">
          {/* Terrain & Screens */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
            <label
              htmlFor="arena-terrain"
              className="block text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]"
            >
              {t('masterArena.controls.activeTerrainLabel')}
              {activeBattlefield.terrain !== 'none' && terrainRoundsLeft > 0
                ? ` • ${terrainRoundsLeft}R`
                : ''}
            </label>
            <select
              id="arena-terrain"
              value={activeBattlefield.terrain}
              onChange={(e) => {
                handleApplyTerrain(e.target.value as TerrainId);
              }}
              className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
            >
              {(['none', 'grassy', 'electric', 'psychic', 'misty'] as TerrainId[]).map(
                (terrainId) => (
                  <option key={terrainId} value={terrainId}>
                    {getLocalizedTerrainLabel(terrainId, lang)}
                  </option>
                ),
              )}
            </select>

            <div className="pt-1">
              <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                {t('masterArena.controls.tailwindHeading')}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    {
                      side: 'attacker' as const,
                      label: t('masterArena.controls.sideAttackerShort'),
                      rounds: activeBattlefield.attackerTailwindRounds ?? 0,
                      key: 'attackerTailwindRounds' as const,
                    },
                    {
                      side: 'defender' as const,
                      label: t('masterArena.controls.sideDefenderShort'),
                      rounds: activeBattlefield.defenderTailwindRounds ?? 0,
                      key: 'defenderTailwindRounds' as const,
                    },
                  ]
                ).map((tw) => (
                  <div
                    key={tw.key}
                    className="flex items-center justify-between gap-1 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        patchBattlefield({
                          [tw.key]: tw.rounds > 0 ? 0 : 4,
                        })
                      }
                      className={`pr-btn-compact text-left text-[11px] font-semibold ${
                        tw.rounds > 0 ? 'text-[var(--pr-accent-teal)]' : 'text-[var(--pr-text-muted)]'
                      }`}
                    >
                      🍃 {tw.label} {tw.rounds > 0 ? `(${tw.rounds}R)` : 'Off'}
                    </button>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        aria-label={t('masterArena.controls.decreaseTailwindAria', {
                          side: tw.label,
                        })}
                        onClick={() =>
                          patchBattlefield({
                            [tw.key]: Math.max(0, tw.rounds - 1),
                          })
                        }
                        className="pr-btn-compact rounded bg-[var(--pr-surface-alt)] px-1 text-[10px] font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                      >
                        −
                      </button>
                      <button
                        type="button"
                        aria-label={t('masterArena.controls.increaseTailwindAria', {
                          side: tw.label,
                        })}
                        onClick={() =>
                          patchBattlefield({
                            [tw.key]: tw.rounds + 1,
                          })
                        }
                        className="pr-btn-compact rounded bg-[var(--pr-surface-alt)] px-1 text-[10px] font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-1">
              <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                {t('masterArena.controls.defenderScreensHeading')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['reflect', 'light-screen', 'aurora-veil'] as ScreenId[]).map(
                  (sc) => {
                    const active = activeBattlefield.defenderScreens.includes(sc);
                    const roundsLeft = screenRoundsLeft.defender[sc];
                    return (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => {
                          const next = active
                            ? activeBattlefield.defenderScreens.filter((x) => x !== sc)
                            : [...activeBattlefield.defenderScreens, sc];
                          if (active && sc in screenRoundsLeft.defender) {
                            const nextDef = { ...screenRoundsLeft.defender };
                            delete nextDef[sc];
                            patchBattlefield({
                              defenderScreens: next,
                              screenRoundsLeft: {
                                attacker: { ...screenRoundsLeft.attacker },
                                defender: nextDef,
                              },
                            });
                          } else {
                            patchBattlefield({ defenderScreens: next });
                          }
                        }}
                        className={`pr-btn-compact rounded-md px-2 py-1 text-[11px] font-semibold ${
                          active
                            ? 'border border-[var(--pr-accent-sky)] bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                            : 'border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                        }`}
                      >
                        {getLocalizedScreenLabel(sc, lang)}
                        {active && roundsLeft ? ` (${roundsLeft}R)` : ''}
                      </button>
                    );
                  },
                )}
              </div>
            </div>

            <div className="pt-1">
              <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                {t('masterArena.controls.attackerScreensHeading')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['reflect', 'light-screen', 'aurora-veil'] as ScreenId[]).map(
                  (sc) => {
                    const active = activeBattlefield.attackerScreens.includes(sc);
                    const roundsLeft = screenRoundsLeft.attacker[sc];
                    return (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => {
                          const next = active
                            ? activeBattlefield.attackerScreens.filter((x) => x !== sc)
                            : [...activeBattlefield.attackerScreens, sc];
                          if (active && sc in screenRoundsLeft.attacker) {
                            const nextAtk = { ...screenRoundsLeft.attacker };
                            delete nextAtk[sc];
                            patchBattlefield({
                              attackerScreens: next,
                              screenRoundsLeft: {
                                attacker: nextAtk,
                                defender: { ...screenRoundsLeft.defender },
                              },
                            });
                          } else {
                            patchBattlefield({ attackerScreens: next });
                          }
                        }}
                        className={`pr-btn-compact rounded-md px-2 py-1 text-[11px] font-semibold ${
                          active
                            ? 'border border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                            : 'border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                        }`}
                      >
                        {getLocalizedScreenLabel(sc, lang)}
                        {active && roundsLeft ? ` (${roundsLeft}R)` : ''}
                      </button>
                    );
                  },
                )}
              </div>
            </div>
          </div>

          {/* Entry Hazards — entrambi i lati */}
          <div className="space-y-3 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                {t('masterArena.controls.attackerHazardsHeading')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  ['stealth-rock', 'spikes', 'toxic-spikes', 'sticky-web'] as EntryHazardId[]
                ).map((hz) => {
                  const active = activeBattlefield.attackerHazards.includes(hz);
                  return (
                    <button
                      key={`atk-hz-${hz}`}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        const next = active
                          ? activeBattlefield.attackerHazards.filter((x) => x !== hz)
                          : [...activeBattlefield.attackerHazards, hz];
                        patchBattlefield({ attackerHazards: next });
                      }}
                      className={`pr-btn-compact rounded-md px-2 py-1 text-[11px] font-semibold ${
                        active
                          ? 'border border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                          : 'border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                      }`}
                    >
                      {getLocalizedHazardLabel(hz, lang)}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={
                  !attacker ||
                  !attackerRefId ||
                  !attackerSpecies ||
                  (activeBattlefield.attackerHazards.length === 0 &&
                    activeBattlefield.envChallenge !== 'minefield')
                }
                onClick={() => handleApplySideHazards('attacker')}
                className="w-full rounded-lg border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25 disabled:opacity-40"
              >
                {t('masterArena.controls.applyAttackerHazards')}
              </button>
            </div>

            <div className="space-y-2 border-t border-[var(--pr-border)] pt-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                {t('masterArena.controls.defenderHazardsHeading')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  ['stealth-rock', 'spikes', 'toxic-spikes', 'sticky-web'] as EntryHazardId[]
                ).map((hz) => {
                  const active = activeBattlefield.defenderHazards.includes(hz);
                  return (
                    <button
                      key={`def-hz-${hz}`}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        const next = active
                          ? activeBattlefield.defenderHazards.filter((x) => x !== hz)
                          : [...activeBattlefield.defenderHazards, hz];
                        patchBattlefield({ defenderHazards: next });
                      }}
                      className={`pr-btn-compact rounded-md px-2 py-1 text-[11px] font-semibold ${
                        active
                          ? 'border border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                          : 'border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                      }`}
                    >
                      {getLocalizedHazardLabel(hz, lang)}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                disabled={
                  !defender ||
                  !defenderRefId ||
                  !defenderSpecies ||
                  (activeBattlefield.defenderHazards.length === 0 &&
                    activeBattlefield.envChallenge !== 'minefield')
                }
                onClick={() => handleApplySideHazards('defender')}
                className="w-full rounded-lg border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25 disabled:opacity-40"
              >
                {t('masterArena.controls.applyDefenderHazards')}
              </button>
            </div>
          </div>
        </div>
      </details>

      {/* Blocco 2 (alpha-1.0.S): Riparo (Cover) & Sfide Ambientali */}
      {attacker && attackerSpecies && attackerRefId && (
        <details
          open
          id="arena-maneuvers-section"
          className="rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold text-[var(--pr-text)]">
            <span className="inline-flex items-center gap-2">
              <Users className="h-4 w-4 text-[var(--pr-accent-sky)]" aria-hidden="true" />
              {t('masterArena.controls.coverAndEnvSummary')}
            </span>
            <span className="text-[11px] font-normal text-[var(--pr-text-muted)]">
              {(activeBattlefield.extraDefenderIds?.length ?? 0) > 0
                ? `${t('masterArena.controls.extraTargetsSummary', {
                    count: activeBattlefield.extraDefenderIds?.length ?? 0,
                  })} · `
                : ''}
              {activeBattlefield.defenderCover && activeBattlefield.defenderCover !== 'none'
                ? `${getLocalizedCoverLabel(activeBattlefield.defenderCover, lang)} · `
                : ''}
              {activeBattlefield.envChallenge && activeBattlefield.envChallenge !== 'none'
                ? getLocalizedEnvChallengeLabel(activeBattlefield.envChallenge, lang)
                : t('masterArena.controls.envChallengeStandard')}
            </span>
          </summary>

          <div className="mt-3 space-y-3 border-t border-[var(--pr-border)] pt-3">
            <div className="grid grid-cols-1 gap-3">
              <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  {t('masterArena.controls.coverAndEnvHeading')}
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[11px] text-[var(--pr-text-muted)]">
                    {t('masterArena.controls.defenderCoverLabel')}
                    <select
                      value={activeBattlefield.defenderCover ?? 'none'}
                      onChange={(e) =>
                        patchBattlefield({
                          defenderCover: e.target.value as CoverLevel,
                        })
                      }
                      className="mt-0.5 min-h-6 w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                    >
                      {(Object.keys(COVER_CONFIGS) as CoverLevel[]).map((cid) => (
                        <option key={cid} value={cid}>
                          {getLocalizedCoverLabel(cid, lang)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-[11px] text-[var(--pr-text-muted)]">
                    {t('masterArena.controls.envChallengeLabel')}
                    <select
                      value={activeBattlefield.envChallenge ?? 'none'}
                      onChange={(e) =>
                        patchBattlefield({
                          envChallenge: e.target.value as EnvChallengeId,
                        })
                      }
                      className="mt-0.5 min-h-6 w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                    >
                      {(Object.keys(ENV_CHALLENGE_CONFIGS) as EnvChallengeId[]).map(
                        (eid) => (
                          <option key={eid} value={eid}>
                            {getLocalizedEnvChallengeLabel(eid, lang)}
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                  {activeBattlefield.envChallenge &&
                    activeBattlefield.envChallenge !== 'none' && (
                      <p className="text-[10px] text-[var(--pr-accent-emerald)]">
                        {getLocalizedEnvChallengeEffect(
                          activeBattlefield.envChallenge,
                          lang,
                        )}
                      </p>
                    )}
                </div>
              </div>
            </div>
          </div>
        </details>
      )}

      {/* Combatant Cards (Controlli Manuali PS/PV/Stati/Modificatori — Tab 4: Controlli Master & Campo) */}
      <div
        id="arena-combatants-section"
        className="grid grid-cols-1 gap-4 lg:grid-cols-2"
      >
        <CombatantCard
          side="attacker"
          pkmn={attacker}
          combatantRefId={attackerRefId}
          ownerLabel={
            attackerCombatant
              ? attackerCombatant.ownerId === 'wild'
                ? t('masterArena.controls.ownerWild')
                : attackerCombatant.isLocalOwner
                  ? t('masterArena.controls.ownerYourTeam')
                  : t('masterArena.controls.ownerOf', {
                      name: attackerCombatant.ownerName,
                    })
              : null
          }
          derived={attackerDerived}
          initRoll={effectiveAttackerInit}
          actionNumber={effectiveAttackerActionNumber}
          modifiers={activeArena.attackerModifiers}
          modifierChannels={activeArena.attackerModifierChannels}
          ctx={ctx}
        />
        <CombatantCard
          side="defender"
          pkmn={defender}
          combatantRefId={defenderRefId}
          ownerLabel={
            defenderCombatant
              ? defenderCombatant.ownerId === 'wild'
                ? t('masterArena.controls.ownerWild')
                : defenderCombatant.isLocalOwner
                  ? t('masterArena.controls.ownerYourTeam')
                  : t('masterArena.controls.ownerOf', {
                      name: defenderCombatant.ownerName,
                    })
              : null
          }
          derived={defenderDerived}
          initRoll={effectiveDefenderInit}
          actionNumber={effectiveDefenderActionNumber}
          modifiers={activeArena.defenderModifiers}
          modifierChannels={activeArena.defenderModifierChannels}
          ctx={ctx}
        />
      </div>
    </>
  );
});
