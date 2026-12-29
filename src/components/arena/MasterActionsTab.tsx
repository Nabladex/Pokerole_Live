import { memo, useMemo, useState } from 'react';
import { useItalianFallbackLangProps } from '../../i18n';
import { CheckboxField } from '../ui/CheckboxField';
import {
  AlertTriangle,
  Heart,
  Target,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  NEUTRAL_MANEUVERS,
  POKEBALL_CONFIGS,
  SCENE_ENVIRONMENT_LABELS_IT,
  STATUS_LABELS_IT,
  TIME_OF_DAY_LABELS_IT,
  calculateDerivedStats,
  canUseMoveAsPriorityReaction,
  checkEnvChallengeItemUseBlock,
  getInventoryCount,
  hasAbility,
  normalizeTrainer,
  recruitWildByFriendship,
  resolveHealingZoneAction,
  rollPokemonManeuver,
  rollTrainerManeuver,
  type NeutralManeuverId,
} from '../../engine';
import {
  applyItemToPokemon,
  formatItemStockLabel,
  hasUsableItemStock,
} from '../../engine/items';
import { applyTrainerItemToPokemon } from '../../store/useGameStore';
import { getHeldItemBattleMetadata } from '../../engine/heldItems';
import type {
  MoveData,
  PokeBallId,
  PokemonInstance,
  PokemonType,
} from '../../types';
import {
  D6SuccessIcon,
  HpHeartIcon,
  PokeballIcon,
  StatusIcon,
  WillShieldIcon,
} from '../icons';
import { DiceTray } from '../DiceTray';
import { RankBadge } from '../RankBadge';
import {
  BALL_IDS,
  formatCombatantDisplayName,
} from './helpers';
import { MultiHitTwoTurnButton } from './MasterFightTab';
import type { MasterActionsTabCtx } from './masterUiTypes';
import { replaceCombatantPokemonByMode } from './useArenaDerivedState';

export const MasterActionsTab = memo(function MasterActionsTab({
  ctx,
}: {
  ctx: MasterActionsTabCtx;
}) {
  const italianFallbackLangProps = useItalianFallbackLangProps();
  const [battleBagMasterOverride, setBattleBagMasterOverride] = useState(false);
  const [healingZoneCustomHp, setHealingZoneCustomHp] = useState<string>('');
  const [healingZoneStatusId, setHealingZoneStatusId] = useState<string>('');
  const [bagTargetSelection, setBagTargetSelection] = useState<{
    refId: string;
    forAttackerRefId: string | null;
  } | null>(null);
  const {
    data,
    trainer,
    normalizedTrainer,
    combatantsById,
    groupedRoomCombatants,
    groupedLocalCombatants,
    addCaughtOrObtainedPokemon,
    removeWildPokemon,
    addRoomCaughtPokemon,
    removeRoomWild,
    isLive,
    activeDefenseMode,
    activeSceneClock,
    activeTurnTracker,
    isTrackerAutoCounting,
    activeArena,
    masterBattleOptions,
    activeBattlefield,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    setLastCapturedWildInfo,
    effectiveAccuracyResult,
    effectiveReactionResult,
    effectiveBallId,
    effectiveThrowRollResult,
    effectiveCaptureResult,
    attackerIgnoredPain,
    selectedMove,
    resolveHitBusy,
    recruitBusy,
    setRecruitBusy,
    recruitInFlightRef,
    attackerDerived,
    defenderDerived,
    mutateCombatantPokemon,
    logCombatEvent,
    patchLiveBattle,
    handleCompleteBattleWithRewards,
    handleReaction,
    handleUseDefenderReactionMove,
    incrementCombatantActions,
    isNight,
    inCave,
    inWater,
    hasCaptureEnvOverride,
    setIsNightOverride,
    setInCaveOverride,
    setInWaterOverride,
    consumeBallFromBag,
    setConsumeBallFromBag,
    addedCaughtMsg,
    setAddedCaughtMsg,
    addCaughtBusy,
    ballFetchMsg,
    captureWildTargets,
    captureTargetRefId,
    captureTarget,
    captureTargetSpecies,
    setCaptureTargetRefId,
    captureParams,
    escapeMasterOverride,
    setEscapeMasterOverride,
    lastWildEscapeResult,
    handleRollTrainerThrow,
    handleAttemptCapture,
    handleAddCaughtToTeam,
    handleAttemptWildEscape,
    effectiveSceneIgnoredPain,
  } = ctx;

  const normTrainer = useMemo(
    () => normalizedTrainer ?? normalizeTrainer(trainer),
    [normalizedTrainer, trainer],
  );
  const wildCaptureOptions = captureWildTargets ?? [];
  const resolvedCaptureTarget = captureTarget ?? defender;
  const resolvedCaptureTargetRefId = captureTargetRefId ?? defenderRefId;
  const resolvedCaptureTargetSpecies = captureTargetSpecies ?? defenderSpecies;
  const resolvedCaptureTargetMaxHp = useMemo(() => {
    if (!resolvedCaptureTarget || !resolvedCaptureTargetSpecies) {
      return undefined;
    }
    if (
      resolvedCaptureTargetRefId &&
      resolvedCaptureTargetRefId === defenderRefId &&
      defenderDerived?.maxHp
    ) {
      return defenderDerived.maxHp;
    }
    return calculateDerivedStats(
      resolvedCaptureTarget,
      resolvedCaptureTargetSpecies,
      activeDefenseMode,
    ).maxHp;
  }, [
    resolvedCaptureTarget,
    resolvedCaptureTargetSpecies,
    resolvedCaptureTargetRefId,
    defenderRefId,
    defenderDerived?.maxHp,
    activeDefenseMode,
  ]);
  const usableBagItems = useMemo(
    () =>
      data.items.filter(
        (it) =>
          it.inBattleUsable &&
          (it.category === 'healing' ||
            it.category === 'status' ||
            it.category === 'berry') &&
          hasUsableItemStock(normTrainer, it.id),
      ),
    [data.items, normTrainer],
  );

  const bagTargetGroups = useMemo(() => {
    if (isLive) {
      return (groupedRoomCombatants ?? [])
        .filter((group) => group.items.length > 0)
        .map((group) => ({
          key: group.key,
          label: group.label,
          items: group.items.map((item) => ({
            refId: item.refId,
            pokemon: combatantsById?.[item.refId] ?? item.pokemon,
          })),
        }));
    }
    return (groupedLocalCombatants ?? [])
      .filter((group) => group.items.length > 0)
      .map((group) => ({
        key: group.key,
        label: group.label,
        items: group.items.map((pokemon) => ({
          refId: pokemon.instanceId,
          pokemon: combatantsById?.[pokemon.instanceId] ?? pokemon,
        })),
      }));
  }, [isLive, groupedRoomCombatants, groupedLocalCombatants, combatantsById]);

  const bagTargetEntries = useMemo(
    () => bagTargetGroups.flatMap((group) => group.items),
    [bagTargetGroups],
  );

  const bagTargetByRefId = useMemo(() => {
    const map = new Map<string, PokemonInstance>();
    for (const entry of bagTargetEntries) {
      map.set(entry.refId, entry.pokemon);
    }
    return map;
  }, [bagTargetEntries]);

  const effectiveBagTargetRefId = useMemo(() => {
    if (
      bagTargetSelection &&
      bagTargetSelection.forAttackerRefId === attackerRefId &&
      (bagTargetByRefId.has(bagTargetSelection.refId) ||
        Boolean(combatantsById?.[bagTargetSelection.refId]))
    ) {
      return bagTargetSelection.refId;
    }
    if (
      attackerRefId &&
      (bagTargetByRefId.has(attackerRefId) ||
        Boolean(combatantsById?.[attackerRefId]) ||
        Boolean(attacker))
    ) {
      return attackerRefId;
    }
    return bagTargetEntries[0]?.refId ?? null;
  }, [
    bagTargetSelection,
    attackerRefId,
    bagTargetByRefId,
    combatantsById,
    attacker,
    bagTargetEntries,
  ]);

  const bagTargetPokemon = effectiveBagTargetRefId
    ? (combatantsById?.[effectiveBagTargetRefId] ??
      bagTargetByRefId.get(effectiveBagTargetRefId) ??
      (effectiveBagTargetRefId === attackerRefId ? attacker : null))
    : null;

  const bagTargetSpecies = bagTargetPokemon
    ? (data.speciesMap[bagTargetPokemon.speciesId] ??
      (bagTargetPokemon === attacker ? attackerSpecies : undefined))
    : undefined;

  const isHealingZonesActive =
    activeBattlefield?.envChallenge === 'healing-zones';
  const healingZoneTargetStatuses = bagTargetPokemon?.statuses ?? [];
  const selectedHealingZoneStatusId =
    healingZoneTargetStatuses.find((s) => s.id === healingZoneStatusId)?.id ??
    healingZoneTargetStatuses[0]?.id;

  const handleMasterHealingZoneAction = (mode: 'heal_hp' | 'cure_status') => {
    if (
      !bagTargetPokemon ||
      !bagTargetSpecies ||
      !effectiveBagTargetRefId
    ) {
      return;
    }
    const res = resolveHealingZoneAction(
      activeBattlefield.envChallenge,
      bagTargetPokemon,
      bagTargetSpecies,
      mode,
      {
        defenseMode: activeDefenseMode,
        statusIdToCure:
          mode === 'cure_status' ? selectedHealingZoneStatusId : undefined,
        masterOverride: true,
      },
    );
    if (!res.ok) {
      logCombatEvent('info', res.messageIt);
      return;
    }

    let nextPokemon = res.updatedPokemon;
    let finalMessage = res.messageIt;
    if (mode === 'heal_hp') {
      const trimmed = healingZoneCustomHp.trim();
      if (trimmed.length > 0) {
        const parsed = Math.trunc(Number(trimmed));
        if (Number.isFinite(parsed) && parsed > 0 && parsed !== 2) {
          const maxHp = calculateDerivedStats(
            bagTargetPokemon,
            bagTargetSpecies,
            activeDefenseMode,
          ).maxHp;
          const customNextHp = Math.min(
            maxHp,
            bagTargetPokemon.currentHp + parsed,
          );
          const customHealed = Math.max(
            0,
            customNextHp - bagTargetPokemon.currentHp,
          );
          nextPokemon = {
            ...bagTargetPokemon,
            currentHp: customNextHp,
          };
          finalMessage = `💚 Zone di Cura (Override Master +${parsed} PS): ${bagTargetPokemon.nickname} recupera ${customHealed} PS (${customNextHp}/${maxHp}).`;
        }
      }
    }

    replaceCombatantPokemonByMode(isLive, effectiveBagTargetRefId, nextPokemon);
    const targetSide =
      effectiveBagTargetRefId === attackerRefId
        ? 'attacker'
        : effectiveBagTargetRefId === defenderRefId
          ? 'defender'
          : null;
    incrementCombatantActions(effectiveBagTargetRefId, targetSide, 1);
    const deactivationReminder =
      "Ricorda: questa Zona di Cura si disattiva dopo l'uso (Corebook v3.0 ITA, p. 95).";
    logCombatEvent('info', `${finalMessage} • ${deactivationReminder}`);
  };

  return (
    <>
      {/* TAB 3 — Reazioni Rapide, Spesa PV & Borsa in Lotta */}
        <section
          {...italianFallbackLangProps}
          id="arena-bag-section"
          aria-label="Azioni rapide, PV e Borsa"
          className="pr-card space-y-3 p-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display flex items-center gap-1.5 text-sm font-bold text-[var(--pr-text)]">
                <WillShieldIcon size={15} className="text-[var(--pr-accent-sky)]" />
                <span>Azioni, Reazioni, PV &amp; Borsa in Lotta</span>
              </h2>
              <p className="text-[11px] text-[var(--pr-text-muted)]">
                Reazioni difensive, spesa Punti Volontà e oggetti curativi dalla
                borsa.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {/* Reazioni rapide & PV */}
            <div className="pr-panel-inset space-y-2 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Reazioni Rapide &amp; Resisti al Dolore (PV)
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={
                    !effectiveAccuracyResult?.hit ||
                    Boolean(effectiveReactionResult) ||
                    Boolean(selectedMove?.neverMiss) ||
                    resolveHitBusy
                  }
                  onClick={() => handleReaction('evasion')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-sky)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-sky)] transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  <D6SuccessIcon size={13} />
                  <span>Schiva</span>
                </button>
                <button
                  type="button"
                  disabled={
                    !effectiveAccuracyResult?.hit ||
                    Boolean(effectiveReactionResult) ||
                    selectedMove?.category === 'Support' ||
                    !defender?.knownMoveIds.some(
                      (id) => data.movesMap[id]?.category !== 'Support',
                    ) ||
                    resolveHitBusy
                  }
                  onClick={() => handleReaction('clash')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-surface)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
                >
                  <D6SuccessIcon size={13} />
                  <span>Contrasta</span>
                </button>
                {attacker && attackerRefId && (() => {
                  const canIgnoreMorePain = Boolean(
                    attackerDerived &&
                      attackerDerived.pain.penalty > attackerIgnoredPain &&
                      attackerIgnoredPain < 3,
                  );
                  return (
                    <button
                      type="button"
                      disabled={attacker.currentWill <= 0}
                      onClick={() => {
                        mutateCombatantPokemon(attackerRefId, (p) => ({
                          ...p,
                          currentWill: Math.max(0, p.currentWill - 1),
                        }));
                        if (canIgnoreMorePain && attackerDerived) {
                          const nextIgnored = Math.min(3, attackerIgnoredPain + 1);
                          patchLiveBattle({
                            sceneIgnoredPain: {
                              ...effectiveSceneIgnoredPain,
                              [attacker.instanceId]: nextIgnored,
                            },
                          });
                          logCombatEvent(
                            'info',
                            `✨ ${formatCombatantDisplayName(attacker)} spende 1 PV per ignorare 1 Penalità da Dolore (${nextIgnored}/${attackerDerived.pain.penalty}).`,
                          );
                        } else {
                          logCombatEvent(
                            'info',
                            `✨ ${formatCombatantDisplayName(attacker)} spende 1 PV (Successo automatico / effetto mossa).`,
                          );
                        }
                      }}
                      className="rounded-lg border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/25 disabled:opacity-40"
                    >
                      {canIgnoreMorePain
                        ? `✨ Ignora Dolore −1 PV (${formatCombatantDisplayName(attacker)}: ${attacker.currentWill} PV)`
                        : `✨ Spendi 1 PV (${formatCombatantDisplayName(attacker)}: ${attacker.currentWill} PV)`}
                    </button>
                  );
                })()}
              </div>
            </div>

            {/* Borsa in lotta */}
            <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  🎒 Borsa in Lotta (su{' '}
                  {bagTargetPokemon
                    ? formatCombatantDisplayName(bagTargetPokemon)
                    : '—'}
                  )
                </div>
                <CheckboxField
                  checked={battleBagMasterOverride}
                  onChange={(e) => setBattleBagMasterOverride(e.target.checked)}
                  inline
                  gap="1.5"
                  accentClassName="accent-[var(--pr-accent-gold)]"
                  className="text-[11px] font-semibold text-[var(--pr-accent-gold)]"
                >
                  <span>Override Master</span>
                </CheckboxField>
              </div>
              {bagTargetGroups.length > 0 && (
                <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                  {bagTargetGroups.map((group) => (
                    <div key={`bag-target-grp-${group.key}`} className="space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                        {group.label}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {group.items.map((entry) => {
                          const selected =
                            entry.refId === effectiveBagTargetRefId;
                          const isKo = entry.pokemon.currentHp <= 0;
                          return (
                            <button
                              key={`bag-target-${group.key}-${entry.refId}`}
                              type="button"
                              aria-pressed={selected}
                              onClick={() =>
                                setBagTargetSelection({
                                  refId: entry.refId,
                                  forAttackerRefId: attackerRefId,
                                })
                              }
                              className={`pr-btn-compact inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                                selected
                                  ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-text)]'
                                  : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                              }`}
                            >
                              <HpHeartIcon
                                size={11}
                                className={`shrink-0 ${
                                  isKo
                                    ? 'text-[var(--pr-hp-low)]'
                                    : 'text-[var(--pr-hp-high)]'
                                }`}
                              />
                              <span>
                                {formatCombatantDisplayName(entry.pokemon)}
                              </span>
                              <span
                                className={`font-mono-num text-[10px] ${
                                  isKo
                                    ? 'text-[var(--pr-accent-crimson-text)]'
                                    : selected
                                      ? 'text-[var(--pr-accent-gold-text)]'
                                      : ''
                                }`}
                              >
                                ({isKo ? 'KO' : `${entry.pokemon.currentHp} PS`})
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {!bagTargetPokemon ||
              !bagTargetSpecies ||
              !effectiveBagTargetRefId ? (
                <p className="text-[11px] text-[var(--pr-text-muted)]">
                  Nessun Pokémon disponibile per usare oggetti dalla borsa.
                </p>
              ) : usableBagItems.length === 0 ? (
                <p className="text-[11px] text-[var(--pr-text-muted)]">
                  Nessun oggetto curativo o bacca disponibile nella borsa
                  dell&apos;Allenatore.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {usableBagItems.map((item) => (
                    <button
                      key={`tab3-bag-${item.id}`}
                      type="button"
                      onClick={() => {
                        const res = applyTrainerItemToPokemon({
                          applyItem: applyItemToPokemon,
                          checkItemUseBlock: checkEnvChallengeItemUseBlock,
                          pokemon: bagTargetPokemon,
                          species: bagTargetSpecies,
                          item,
                          defenseMode: activeDefenseMode,
                          inBattle: true,
                          consumeFromBag: true,
                          allowMasterOverride: battleBagMasterOverride,
                        });
                        if (res.ok) {
                          replaceCombatantPokemonByMode(
                            isLive,
                            effectiveBagTargetRefId,
                            res.updatedPokemon,
                          );
                          if (isTrackerAutoCounting) {
                            const actRef =
                              activeTurnTracker.activeTurnRefId ??
                              attackerRefId ??
                              effectiveBagTargetRefId;
                            const actSide =
                              actRef === attackerRefId
                                ? 'attacker'
                                : actRef === defenderRefId
                                  ? 'defender'
                                  : null;
                            incrementCombatantActions(actRef, actSide, 1);
                          }
                        }
                        const logText =
                          res.ok &&
                          res.warningIt &&
                          !res.messageIt.includes(res.warningIt)
                            ? `${res.messageIt} • ${res.warningIt}`
                            : res.messageIt;
                        logCombatEvent('info', logText);
                      }}
                      className="pr-btn-compact rounded-lg border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25"
                    >
                      {item.nameIt} ({formatItemStockLabel(normTrainer, item.id)}
                      )
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {isHealingZonesActive && (
            <div className="space-y-2 rounded-xl border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-surface-inset)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-accent-emerald-text)]">
                  <HpHeartIcon size={13} className="shrink-0" />
                  <span>
                    Zone di Cura (su{' '}
                    {bagTargetPokemon
                      ? formatCombatantDisplayName(bagTargetPokemon)
                      : '—'}
                    )
                  </span>
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--pr-accent-gold-text)]">
                  <span>Override PS Master</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    placeholder="2"
                    value={healingZoneCustomHp}
                    onChange={(e) => setHealingZoneCustomHp(e.target.value)}
                    className="pr-input font-mono-num min-h-9 !w-16 py-1.5 text-xs"
                  />
                </label>
              </div>
              <p className="text-[11px] text-[var(--pr-text-muted)]">
                Spende 1 Azione per recuperare 2 PS (o valore Override Master) o
                curare un Problema di Stato; la zona usata si disattiva (Corebook
                v3.0 ITA, p. 95).
              </p>
              {healingZoneTargetStatuses.length > 1 && (
                <label className="flex items-center justify-between gap-2 text-[11px] text-[var(--pr-text-muted)]">
                  <span>Stato da curare</span>
                  <select
                    value={selectedHealingZoneStatusId ?? ''}
                    onChange={(e) => setHealingZoneStatusId(e.target.value)}
                    className="pr-input min-h-9 !w-auto min-w-[140px] py-1.5 text-xs"
                  >
                    {healingZoneTargetStatuses.map((st) => (
                      <option key={st.id} value={st.id}>
                        {STATUS_LABELS_IT[st.id] ?? st.id}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={
                    !bagTargetPokemon ||
                    !bagTargetSpecies ||
                    !effectiveBagTargetRefId ||
                    bagTargetPokemon.currentHp <= 0
                  }
                  onClick={() => handleMasterHealingZoneAction('heal_hp')}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <HpHeartIcon size={13} className="shrink-0" />
                  <span>Usa Zona di Cura (+PS)</span>
                </button>
                <button
                  type="button"
                  disabled={
                    !bagTargetPokemon ||
                    !bagTargetSpecies ||
                    !effectiveBagTargetRefId ||
                    bagTargetPokemon.currentHp <= 0 ||
                    healingZoneTargetStatuses.length === 0
                  }
                  onClick={() => handleMasterHealingZoneAction('cure_status')}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-chip-teal-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-teal-text)] hover:bg-[var(--pr-accent-teal)]/25 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span>Zona di Cura (Cura Stato)</span>
                </button>
              </div>
            </div>
          )}
        </section>

      {/* Blocco 4: Multi-Colpo, 2 Turni, Reazioni & Fuga */}
      <details
        {...italianFallbackLangProps}
        open
        className="rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] px-4 py-3 text-xs"
      >
        <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 font-bold text-[var(--pr-text)]">
          <span>
            Azioni Speciali — Multi-Colpo, 2 Turni, Reazioni &amp; Fuga
          </span>
        </summary>

        <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[var(--pr-border)] pt-3 md:grid-cols-2">
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 md:col-span-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              Azioni Speciali (Multi-Colpo / 2 Turni / Reazioni / Fuga)
            </div>
            <MultiHitTwoTurnButton ctx={ctx} />
            {defender &&
              (() => {
                const attackerEffectiveTypes: PokemonType[] =
                  activeBattlefield.attackerTransform?.kind === 'terastallize' &&
                  activeBattlefield.attackerTransform.teraType
                    ? [activeBattlefield.attackerTransform.teraType]
                    : attacker?.transformedState?.copiedTypes?.length
                      ? attacker.transformedState.copiedTypes
                      : (attackerSpecies?.types ?? []);
                const reactEntries = defender.knownMoveIds
                  .map((id) => data.movesMap[id])
                  .filter((m): m is MoveData => Boolean(m))
                  .map((m) => ({
                    move: m,
                    pr: canUseMoveAsPriorityReaction(
                      { ...defender, maxHp: defenderDerived?.maxHp },
                      m,
                      attackerEffectiveTypes,
                    ),
                  }))
                  .filter(
                    ({ move: m, pr }) =>
                      Boolean(m.reaction || m.lateReaction || pr.canReact || pr.targetImmune),
                  );
                if (reactEntries.length === 0) return null;
                return (
                  <div className="flex flex-wrap gap-1">
                    {reactEntries.map(({ move: rm, pr }) => {
                      const hasNativeReaction = Boolean(rm.reaction || rm.lateReaction);
                      const priorityTag =
                        !hasNativeReaction && pr.abilityId === 'burla'
                          ? '[Burla]'
                          : !hasNativeReaction && pr.abilityId === 'aliraffica'
                            ? '[Aliraffica]'
                            : null;
                      return (
                        <button
                          key={rm.id}
                          type="button"
                          title={pr.reasonIt}
                          onClick={() => handleUseDefenderReactionMove(rm)}
                          className={`pr-btn-compact rounded border px-2 py-1 text-[11px] font-semibold ${
                            pr.targetImmune
                              ? 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25'
                              : 'border-[var(--pr-accent-sky)]/40 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25'
                          }`}
                        >
                          Reaz: {rm.nameIt}
                          {priorityTag ? ` ${priorityTag}` : ''}
                          {pr.targetImmune ? ' ⚠️ Buio immune' : ''}
                        </button>
                      );
                    })}
                  </div>
                );
              })()}

            <div className="space-y-1.5">
              {attacker && (attacker.trappedRounds ?? 0) > 0 && (
                <div className="rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1.5 text-[11px] text-[var(--pr-accent-gold-text)]">
                  <div className="font-bold">
                    🕸️ {attacker.nickname} è Intrappolato (
                    {attacker.trappedRounds}R)
                  </div>
                  <CheckboxField
                    checked={escapeMasterOverride}
                    onChange={(e) =>
                      setEscapeMasterOverride(e.target.checked)
                    }
                    gap="1.5"
                    accentClassName="accent-[var(--pr-accent-gold)]"
                    className="mt-1 text-[11px]"
                  >
                    <span>Override Master (consenti fuga)</span>
                  </CheckboxField>
                </div>
              )}

              {attacker &&
                (hasAbility(attacker.abilityId, 'run-away', 'fugafacile') ||
                  getHeldItemBattleMetadata(attacker.heldItem)
                    .smokeBallGuaranteedEscape) && (
                  <div className="rounded-lg border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1 text-[11px] text-[var(--pr-accent-emerald-text)]">
                    ✨ Fuga automatica attiva (
                    {hasAbility(attacker.abilityId, 'run-away', 'fugafacile')
                      ? 'Fugafacile'
                      : 'Palla Fumo'}
                    )
                  </div>
                )}

              <button
                type="button"
                disabled={!attacker || !defender}
                onClick={() => handleAttemptWildEscape()}
                className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
              >
                🏃 Tenta Fuga (Des + Atletica/Furtività)
              </button>

              {lastWildEscapeResult && (
                <div
                  role="status"
                  className={`space-y-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                    lastWildEscapeResult.escaped
                      ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                      : 'border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-accent-crimson)]/10 text-[var(--pr-accent-crimson-text)]'
                  }`}
                >
                  <div>{lastWildEscapeResult.summaryText}</div>
                  {lastWildEscapeResult.escaped && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleCompleteBattleWithRewards({
                          grantRewards: false,
                          cleanArena: true,
                          logMessage:
                            '🏃 Fuga riuscita: Arena pulita e Turn Tracker chiuso.',
                        })
                      }
                      className="pr-btn-compact w-full rounded-lg bg-[var(--pr-accent-emerald)] px-2.5 py-1 text-xs font-bold text-[var(--pr-on-emerald)] hover:bg-[var(--pr-accent-emerald)]/90"
                    >
                      🧹 Pulisci Arena dopo Fuga
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </details>

      {/* Blocco 2 (alpha-1.0.S): Manovre Neutrali */}
      {attacker && attackerSpecies && attackerRefId && (
        <details
          {...italianFallbackLangProps}
          open
          id="arena-maneuvers-section"
          className="rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold text-[var(--pr-text)]">
            <span className="inline-flex items-center gap-2">
              <Users className="h-4 w-4 text-[var(--pr-accent-sky)]" aria-hidden="true" />
              Manovre Neutrali (Pokémon / Allenatore)
            </span>
          </summary>

          <div className="mt-3 space-y-3 border-t border-[var(--pr-border)] pt-3">
            <div className="grid grid-cols-1 gap-3">
              <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  Manovre Neutrali (Pokémon / Allenatore)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(NEUTRAL_MANEUVERS) as NeutralManeuverId[]).map(
                    (mid) => (
                      <button
                        key={mid}
                        type="button"
                        onClick={() => {
                          const res = rollPokemonManeuver(
                            attacker,
                            attackerSpecies,
                            mid,
                            activeDefenseMode,
                            Math.random,
                            { actionNumber: Math.max(1, activeArena.attackerActionNumber) },
                          );
                          logCombatEvent('info', res.summaryText);
                          incrementCombatantActions(attackerRefId, 'attacker', 1);
                        }}
                        title={NEUTRAL_MANEUVERS[mid].effectIt}
                        className="pr-btn-compact rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2 py-1 text-left text-[11px] font-semibold text-[var(--pr-text)] hover:border-[var(--pr-accent-sky)]/45 hover:text-[var(--pr-accent-sky)]"
                      >
                        {NEUTRAL_MANEUVERS[mid].nameIt.split(' (')[0]}
                      </button>
                    ),
                  )}
                </div>
                <div className="flex flex-wrap gap-1 border-t border-[var(--pr-border)] pt-1.5">
                  <span className="text-[10px] text-[var(--pr-text-subtle)]">Allenatore:</span>
                  {(['body-shield', 'stabilize', 'help'] as NeutralManeuverId[]).map(
                    (mid) => (
                      <button
                        key={`tr-${mid}`}
                        type="button"
                        onClick={() => {
                          const res = rollTrainerManeuver(trainer, mid);
                          logCombatEvent('info', res.summaryText);
                        }}
                        className="pr-btn-compact rounded bg-[var(--pr-chip-violet-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/20"
                      >
                        {NEUTRAL_MANEUVERS[mid].nameIt.split(' (')[0]}
                      </button>
                    ),
                  )}
                </div>
              </div>
            </div>
          </div>
        </details>
      )}

      {/* Capture Calculator (Tab 3: Azioni, Reazioni & Cattura) */}
      {attacker &&
        attackerSpecies &&
        resolvedCaptureTarget &&
        resolvedCaptureTargetSpecies && (
          <div
            {...italianFallbackLangProps}
            className="grid grid-cols-1 gap-5 xl:grid-cols-12"
          >
          <section
            id="arena-capture-section"
            aria-label="Sezione Tenta Cattura"
            className="pr-card space-y-4 p-5 xl:col-span-12"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[var(--pr-text)]">
                <PokeballIcon size={20} className="text-[var(--pr-accent-crimson-text)]" />
                <span>Tenta Cattura</span>
              </h2>
              <RankBadge rank={resolvedCaptureTarget.rank} />
            </div>

            {wildCaptureOptions.length >= 2 && (
              <fieldset
                aria-label="Bersaglio cattura"
                className="m-0 space-y-1.5 border-0 p-0"
              >
                <legend className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  Bersaglio cattura
                </legend>
                <div className="flex flex-wrap gap-1.5">
                  {wildCaptureOptions.map((entry) => {
                    const selected = entry.refId === resolvedCaptureTargetRefId;
                    const isKo = entry.pokemon.currentHp <= 0;
                    const isUncatchable =
                      entry.pokemon.specialWildTag === 'uncatchable';
                    const entrySpecies =
                      entry.species ?? data.speciesMap[entry.pokemon.speciesId];
                    const entryMaxHp = entrySpecies
                      ? calculateDerivedStats(
                          entry.pokemon,
                          entrySpecies,
                          activeDefenseMode,
                        ).maxHp
                      : Math.max(1, entry.pokemon.currentHp);
                    const entryStatuses = entry.pokemon.statuses ?? [];
                    return (
                      <button
                        key={`capture-target-${entry.refId}`}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setCaptureTargetRefId?.(entry.refId)}
                        className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border-2 px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                          selected
                            ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/16 text-[var(--pr-text)]'
                            : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                        }`}
                      >
                        {selected ? (
                          <PokeballIcon
                            size={13}
                            className="shrink-0 text-[var(--pr-accent-gold-text)]"
                          />
                        ) : (
                          <HpHeartIcon
                            size={12}
                            className={`shrink-0 ${
                              isKo
                                ? 'text-[var(--pr-hp-low)]'
                                : 'text-[var(--pr-hp-high)]'
                            }`}
                          />
                        )}
                        <span>{formatCombatantDisplayName(entry.pokemon)}</span>
                        <span
                          className={`font-mono-num text-[11px] ${
                            isKo
                              ? 'text-[var(--pr-accent-crimson-text)]'
                              : ''
                          }`}
                        >
                          ({isKo ? 'KO' : `${entry.pokemon.currentHp}/${entryMaxHp} PS`})
                        </span>
                        {!isKo && entryStatuses.length > 0 && (
                          <span className="inline-flex items-center gap-0.5">
                            {entryStatuses.slice(0, 2).map((st) => (
                              <StatusIcon
                                key={st.id}
                                status={st.id}
                                size={12}
                                className="shrink-0 text-[var(--pr-accent-gold-text)]"
                                title={STATUS_LABELS_IT[st.id] ?? st.id}
                              />
                            ))}
                          </span>
                        )}
                        {isUncatchable && (
                          <span className="rounded bg-[var(--pr-chip-crimson-bg)] px-1 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)]">
                            Bloccato
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}

            {captureParams && (
              <div className="space-y-3">
                <div className="pr-panel-inset space-y-2 p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--pr-text-muted)]">Bersaglio:</span>
                    <span className="inline-flex flex-wrap items-center justify-end gap-1.5 font-semibold text-[var(--pr-text)]">
                      <span>{resolvedCaptureTarget.nickname}</span>
                      <span className="font-mono-num">
                        ({resolvedCaptureTarget.currentHp <= 0
                          ? 'KO'
                          : `${resolvedCaptureTarget.currentHp}/${resolvedCaptureTargetMaxHp} PS`})
                      </span>
                      {resolvedCaptureTarget.currentHp > 0 &&
                        (resolvedCaptureTarget.statuses ?? []).length > 0 && (
                          <span className="inline-flex items-center gap-0.5">
                            {(resolvedCaptureTarget.statuses ?? [])
                              .slice(0, 2)
                              .map((st) => (
                                <StatusIcon
                                  key={st.id}
                                  status={st.id}
                                  size={12}
                                  className="shrink-0 text-[var(--pr-accent-gold)]"
                                  title={STATUS_LABELS_IT[st.id] ?? st.id}
                                />
                              ))}
                          </span>
                        )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--pr-text-muted)]">Successi Richiesti:</span>
                    <span className="font-mono-num font-bold text-[var(--pr-accent-gold)]">
                      {captureParams.requiredSuccesses}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--pr-text-muted)]">Bonus Indebolimento:</span>
                    <span className="font-mono-num font-semibold text-[var(--pr-accent-emerald)]">
                      +{captureParams.bonusSuccesses} (PS +{captureParams.hpBonus}
                      , Stati +{captureParams.statusBonus})
                    </span>
                  </div>
                  {captureParams.faintedPenalty && (
                    <div className="flex items-center gap-1.5 rounded bg-[var(--pr-accent-crimson)]/15 px-2 py-1 text-[var(--pr-accent-crimson-text)]">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Bersaglio KO: tutti i bonus persi e Felicità/Lealtà 0 alla
                        cattura!
                      </span>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="capture-ball-select"
                    className="block text-xs font-medium text-[var(--pr-text-muted)]"
                  >
                    Tipo di Poké Ball
                  </label>
                  <select
                    id="capture-ball-select"
                    value={effectiveBallId}
                    onChange={(e) => {
                      setAddedCaughtMsg(null);
                      patchLiveBattle({
                        ballId: e.target.value as PokeBallId,
                        captureResult: null,
                      });
                    }}
                    className="pr-input py-2 text-sm"
                  >
                    {BALL_IDS.map((id) => {
                      const owned = getInventoryCount(normTrainer, id);
                      return (
                        <option key={id} value={id}>
                          {POKEBALL_CONFIGS[id].nameIt} (×{owned}) —{' '}
                          {POKEBALL_CONFIGS[id].descriptionIt}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-1.5 text-xs text-[var(--pr-text-muted)]">
                  <span>
                    Scena attiva:{' '}
                    <strong className="text-[var(--pr-text)]">
                      G{activeSceneClock.day} •{' '}
                      {TIME_OF_DAY_LABELS_IT[activeSceneClock.timeOfDay]} •{' '}
                      {SCENE_ENVIRONMENT_LABELS_IT[activeSceneClock.environment]}
                    </strong>
                  </span>
                  {hasCaptureEnvOverride && (
                    <button
                      type="button"
                      onClick={() => {
                        setInCaveOverride(null);
                        setIsNightOverride(null);
                        setInWaterOverride(null);
                      }}
                      className="pr-btn-compact rounded border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-gold-text)] hover:bg-[var(--pr-accent-gold)]/25"
                    >
                      Ripristina da Scena
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--pr-text-muted)]">
                  {masterBattleOptions.freePokeballs ? (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-emerald-text)]">
                      <PokeballIcon size={12} />
                      <span>Poké Ball illimitate (Override Master)</span>
                    </span>
                  ) : (
                    <CheckboxField
                      inline
                      gap="1.5"
                      inputSize="md"
                      checked={consumeBallFromBag}
                      onChange={(e) => setConsumeBallFromBag(e.target.checked)}
                      accentClassName="accent-[var(--pr-accent-emerald)]"
                    >
                      <span>Consuma Ball dallo Zaino</span>
                    </CheckboxField>
                  )}
                  {effectiveBallId === 'dusk-ball' && (
                    <>
                      <CheckboxField
                        inline
                        gap="1.5"
                        inputSize="md"
                        checked={inCave}
                        onChange={(e) => setInCaveOverride(e.target.checked)}
                        accentClassName="accent-[var(--pr-accent-gold)]"
                      >
                        <span>Caverna (+4)</span>
                      </CheckboxField>
                      <CheckboxField
                        inline
                        gap="1.5"
                        inputSize="md"
                        checked={isNight}
                        onChange={(e) => setIsNightOverride(e.target.checked)}
                        accentClassName="accent-[var(--pr-accent-gold)]"
                      >
                        <span>Notte (+5)</span>
                      </CheckboxField>
                    </>
                  )}
                  {effectiveBallId === 'dive-ball' && (
                    <CheckboxField
                      inline
                      gap="1.5"
                      inputSize="md"
                      checked={inWater}
                      onChange={(e) => setInWaterOverride(e.target.checked)}
                      accentClassName="accent-[var(--pr-accent-sky)]"
                    >
                      <span>In Acqua (+4 dadi)</span>
                    </CheckboxField>
                  )}
                </div>

                <div className="flex items-center justify-between rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-2 text-xs">
                  <span className="font-mono-num text-[var(--pr-text)]">
                    {captureParams.formulaText}
                  </span>
                  <span className="font-mono-num font-bold text-[var(--pr-accent-gold)]">
                    {Math.round(captureParams.probability * 100)}%
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleRollTrainerThrow}
                    className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3 py-2 text-xs font-medium text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    Tira Lancio ({Math.max(trainer.dexterity, trainer.strength)}
                    +{trainer.throwSkill} d6)
                  </button>

                  <button
                    type="button"
                    onClick={handleAttemptCapture}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[var(--pr-accent-gold)] px-4 py-2 text-sm font-bold text-[var(--pr-on-gold)] hover:bg-[var(--pr-accent-gold)]/90"
                  >
                    <Target className="h-4 w-4" aria-hidden="true" />
                    <span>
                      Lancia{' '}
                      {POKEBALL_CONFIGS[effectiveBallId]?.nameIt ?? 'Poké Ball'}
                      {wildCaptureOptions.length >= 2
                        ? ` su ${formatCombatantDisplayName(resolvedCaptureTarget)}`
                        : ''}
                    </span>
                  </button>

                  {resolvedCaptureTarget.isWild && (
                    <button
                      type="button"
                      disabled={recruitBusy}
                      onClick={async () => {
                        if (recruitInFlightRef.current) return;
                        recruitInFlightRef.current = true;
                        setRecruitBusy(true);
                        try {
                          const res = recruitWildByFriendship(
                            resolvedCaptureTarget,
                          );
                          if (!res.ok || !res.recruited) {
                            setAddedCaughtMsg(
                              res.errorIt ?? 'Reclutamento bloccato.',
                            );
                            return;
                          }
                          let destination: 'added_to_team' | 'sent_to_pc' =
                            'added_to_team';
                          if (isLive) {
                            const added = await addRoomCaughtPokemon(res.recruited);
                            if (!added.ok) {
                              setAddedCaughtMsg(
                                added.reason ?? 'Impossibile salvare il Pokémon reclutato.',
                              );
                              return;
                            }
                            destination = added.destination ?? 'added_to_team';
                            void removeRoomWild(resolvedCaptureTarget.instanceId);
                          } else {
                            const added = addCaughtOrObtainedPokemon(res.recruited);
                            destination = added.destination;
                            removeWildPokemon(resolvedCaptureTarget.instanceId);
                          }
                          setLastCapturedWildInfo({
                            pokemonId: resolvedCaptureTarget.instanceId,
                            name: resolvedCaptureTarget.nickname,
                            isBossOrAlpha: Boolean(
                              resolvedCaptureTarget.isAlpha ||
                                resolvedCaptureTarget.specialWildTag === 'boss',
                            ),
                            round: activeArena.round,
                          });
                          const msg =
                            destination === 'sent_to_pc'
                              ? `💚 Squadra piena (6/6): ${res.recruited.nickname} (Amicizia) è stato inviato al Box PC!`
                              : `💚 ${res.recruited.nickname} si unisce per Amicizia alla Squadra!`;
                          setAddedCaughtMsg(msg);
                          logCombatEvent('capture', msg);
                        } finally {
                          recruitInFlightRef.current = false;
                          setRecruitBusy(false);
                        }
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-3 py-2 text-xs font-bold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Heart className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Recluta per Amicizia</span>
                    </button>
                  )}
                </div>

                {addedCaughtMsg && (
                  <p className="rounded-lg border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-xs font-medium text-[var(--pr-accent-gold-text)]">
                    {addedCaughtMsg}
                  </p>
                )}

                <div aria-live="polite" className="space-y-2">
                  {effectiveThrowRollResult && (
                    <div className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                      <DiceTray
                        dice={effectiveThrowRollResult.dice}
                        label={`Lancio di ${effectiveThrowRollResult.throwerName || trainer.name}`}
                      />
                    </div>
                  )}

                  {effectiveCaptureResult && (
                    <div
                      className={`space-y-3 rounded-xl border p-4 ${
                        effectiveCaptureResult.outcome === 'caught'
                          ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/10'
                          : effectiveCaptureResult.outcome === 'critical_failure'
                            ? 'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/10'
                            : 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[var(--pr-text)]">
                          {effectiveCaptureResult.outcome === 'caught'
                            ? 'CATTURATO!'
                            : effectiveCaptureResult.outcome === 'critical_failure'
                              ? 'FALLIMENTO CRITICO!'
                              : 'QUASI CATTURATO!'}
                        </span>
                        <span className="font-mono-num text-xs font-bold text-[var(--pr-text)]">
                          {effectiveCaptureResult.totalSuccesses} /{' '}
                          {effectiveCaptureResult.parameters.requiredSuccesses}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--pr-text)]">
                        {effectiveCaptureResult.summaryText}
                      </p>

                      {effectiveCaptureResult.roll.dice.length > 0 && (
                        <DiceTray
                          dice={effectiveCaptureResult.roll.dice}
                          label="Sigillo Poké Ball"
                        />
                      )}

                      {ballFetchMsg && (
                        <p className="rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-3 py-2 text-xs font-semibold text-[var(--pr-accent-sky-text)]">
                          {ballFetchMsg}
                        </p>
                      )}

                      {effectiveCaptureResult.outcome === 'caught' &&
                        effectiveCaptureResult.caughtPokemon && (
                          <div className="space-y-2 pt-1">
                            <button
                              type="button"
                              onClick={() => void handleAddCaughtToTeam()}
                              disabled={addCaughtBusy}
                              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--pr-accent-emerald)] px-3 py-2 text-xs font-bold text-[var(--pr-on-emerald)] hover:bg-[var(--pr-accent-emerald)]/90 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              <UserPlus className="h-4 w-4" aria-hidden="true" />
                              <span>
                                {addCaughtBusy
                                  ? 'Aggiunta in corso...'
                                  : 'Aggiungi alla Squadra'}
                              </span>
                            </button>
                          </div>
                        )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
          </div>
        )}
    </>
  );
});
