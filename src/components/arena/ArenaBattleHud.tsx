import { memo, useEffect, useMemo, useState } from 'react';
import {
  CloudSun,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  COVER_CONFIGS,
  ENV_CHALLENGE_CONFIGS,
  calculateDerivedStats,
} from '../../engine';
import {
  getItalianFallbackLangProps,
  getLocalizedStatModifierLabel,
  getLocalizedStatModifierShortLabel,
  getLocalizedStatusLabel,
  getLocalizedTerrainLabel,
  getLocalizedWeatherLabel,
  useI18n,
} from '../../i18n';
import {
  getTypeRedirectAbility,
  hasTelepathyAbility,
} from '../../engine/abilities';
import type {
  BattleFormat,
  BattleSide,
  PokemonType,
  TargetRedirectionEffect,
} from '../../types';
import {
  D6SuccessIcon,
  HpHeartIcon,
  StatusIcon,
  WillShieldIcon,
} from '../icons';
import { PokemonSprite } from '../PokemonSprite';
import { RankBadge } from '../RankBadge';
import { TypeBadge } from '../TypeBadge';
import {
  BattlefieldQuickEditSheet,
  type BattlefieldQuickEditSection,
} from './BattlefieldQuickEditSheet';
import { CombatantQuickEditSheet } from './CombatantQuickEditSheet';
import {
  quickEditHelpers,
  type QuickEditAnchorRect,
} from './combatantQuickEditHelpers';
import {
  formatCombatantDisplayName,
  resolveCombatantOwnerBadge,
} from './helpers';
import type {
  ArenaBattleHudCtx,
  ArenaCombatLogSectionCtx,
} from './masterUiTypes';

export const ArenaCombatLogSection = memo(function ArenaCombatLogSection({
  ctx,
}: {
  ctx: ArenaCombatLogSectionCtx;
}) {
  const {
    isLive,
    activeArena,
    showCombatLogDrawer,
    setShowCombatLogDrawer,
    clearCombatLog,
    clearRoomLog,
  } = ctx;
  const { t } = useI18n();

  return (
    <section
      aria-label={t('masterArena.hud.logAria')}
      className="pr-card px-4 py-3 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1 overflow-hidden">
          {(() => {
            const latestLog = activeArena.combatLog[0];
            if (!latestLog) {
              return (
                <p className="text-[var(--pr-text-muted)]">
                  {t('masterArena.hud.logEmptyBefore')}{' '}
                  <strong className="text-[var(--pr-text)]">
                    {t('masterArena.hud.logEmptyFightTab')}
                  </strong>{' '}
                  {t('masterArena.hud.logEmptyAfter')}
                </p>
              );
            }
            return (
              <p className="break-words text-[var(--pr-text)]">
                <span className="font-mono-num mr-2 rounded bg-[var(--pr-surface-inset)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                  R{latestLog.round} {latestLog.timestamp}
                </span>
                <span>{latestLog.text}</span>
              </p>
            );
          })()}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowCombatLogDrawer((v) => !v)}
            aria-expanded={showCombatLogDrawer}
            className={`pr-target-min inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
              showCombatLogDrawer
                ? 'border-[var(--pr-accent-sky)]/60 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
            }`}
          >
            <D6SuccessIcon size={14} />
            <span>
              {t('masterArena.hud.logToggle', {
                count: activeArena.combatLog.length,
              })}
            </span>
          </button>
        </div>
      </div>

      {showCombatLogDrawer && (
        <div className="mt-3 space-y-2 border-t border-[var(--pr-border)] pt-3">
          <div className="flex items-center justify-between">
            <span className="font-display text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              {t('masterArena.hud.logFullHeading')}
            </span>
            <button
              type="button"
              onClick={() => {
                if (isLive) void clearRoomLog();
                else clearCombatLog();
              }}
              className="pr-target-min inline-flex items-center gap-1 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-[11px] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              <span>{t('masterArena.hud.logClear')}</span>
            </button>
          </div>
          {activeArena.combatLog.length === 0 ? (
            <p className="text-xs text-[var(--pr-text-muted)]">
              {t('masterArena.hud.logEmptyDrawer')}
            </p>
          ) : (
            <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1 text-xs">
              {activeArena.combatLog.map((entry) => (
                <li
                  key={entry.id}
                  className="pr-panel-inset flex items-start gap-2 px-3 py-1.5"
                >
                  <span className="font-mono-num shrink-0 text-[11px] text-[var(--pr-text-muted)]">
                    [R{entry.round}] {entry.timestamp}
                  </span>
                  <span className="text-[var(--pr-text)]">{entry.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
});

export const ArenaBattleHud = memo(function ArenaBattleHud({
  ctx,
  hideCombatLog = false,
}: {
  ctx: ArenaBattleHudCtx;
  hideCombatLog?: boolean;
}) {
  const {
    data,
    trainer,
    clearCombatLog,
    clearRoomLog,
    isLive,
    activeDefenseMode,
    activeArena,
    activeBattlefield,
    activeNpcRoster,
    npcByPokemonId,
    roomCombatants,
    roomCombatantByRefId,
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies,
    defenderSpecies,
    activeTurnTracker,
    activeTurnEntry,
    showCombatLogDrawer,
    setShowCombatLogDrawer,
    combatantsById,
    battleSides,
    activeRedirections,
    resolvedMoveTargets,
    attackerDerived,
    defenderDerived,
    addAllyRefId = '',
    setAddAllyRefId,
    addFoeRefId = '',
    setAddFoeRefId,
    allyBenchCandidates = [],
    foeBenchCandidates = [],
    handleChangeBattleFormat,
    handleAddSlotToSide,
    handleRemoveSlotFromSide,
    handleSelectSlotAsAttacker,
    handleToggleManualTarget,
  } = ctx;

  const { lang, t } = useI18n();
  const italianFallbackLangProps = getItalianFallbackLangProps(lang);
  const [showInlineAddSlots, setShowInlineAddSlots] = useState(false);
  const [quickEditRefId, setQuickEditRefId] = useState<string | null>(null);
  const [quickEditAnchorRect, setQuickEditAnchorRect] =
    useState<QuickEditAnchorRect | null>(null);
  const [battlefieldSheetOpen, setBattlefieldSheetOpen] = useState(false);
  const [battlefieldSheetSection, setBattlefieldSheetSection] =
    useState<BattlefieldQuickEditSection | null>(null);
  const [battlefieldSheetAnchorRect, setBattlefieldSheetAnchorRect] =
    useState<QuickEditAnchorRect | null>(null);

  const openBattlefieldSheet = (
    section: BattlefieldQuickEditSection | null,
    triggerEl?: HTMLElement | null,
  ) => {
    if (triggerEl && typeof triggerEl.getBoundingClientRect === 'function') {
      const rect = triggerEl.getBoundingClientRect();
      setBattlefieldSheetAnchorRect({
        top: rect.top,
        left: rect.left,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      });
    } else {
      setBattlefieldSheetAnchorRect(null);
    }
    setBattlefieldSheetSection(section);
    setBattlefieldSheetOpen(true);
  };

  const closeBattlefieldSheet = () => {
    setBattlefieldSheetOpen(false);
    setBattlefieldSheetSection(null);
    setBattlefieldSheetAnchorRect(null);
  };

  const openQuickEdit = (refId: string, triggerEl?: HTMLElement | null) => {
    if (triggerEl && typeof triggerEl.getBoundingClientRect === 'function') {
      const rect = triggerEl.getBoundingClientRect();
      setQuickEditAnchorRect({
        top: rect.top,
        left: rect.left,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
      });
    } else {
      setQuickEditAnchorRect(null);
    }
    setQuickEditRefId(refId);
  };

  const closeQuickEdit = () => {
    setQuickEditRefId(null);
    setQuickEditAnchorRect(null);
  };

  useEffect(() => {
    if (!quickEditRefId) return;
    const exists = Boolean(
      combatantsById[quickEditRefId] ||
        (quickEditRefId === attackerRefId && attacker) ||
        (quickEditRefId === defenderRefId && defender),
    );
    if (!exists) {
      setQuickEditRefId(null);
      setQuickEditAnchorRect(null);
    }
  }, [quickEditRefId, combatantsById, attackerRefId, defenderRefId, attacker, defender]);

  const activeWeatherId = ctx.activeWeather ?? 'none';
  const weatherRounds = activeBattlefield.weatherRoundsLeft ?? 0;
  const hasTerrain = Boolean(
    activeBattlefield.terrain && activeBattlefield.terrain !== 'none',
  );
  const terrainRounds =
    ctx.terrainRoundsLeft ?? activeBattlefield.terrainRoundsLeft ?? 0;
  const screensCount =
    activeBattlefield.attackerScreens.length +
    activeBattlefield.defenderScreens.length;
  const attackerHazardsCount = activeBattlefield.attackerHazards.length;
  const defenderHazardsCount = activeBattlefield.defenderHazards.length;
  const hazardsCount = attackerHazardsCount + defenderHazardsCount;
  const activeCover =
    activeBattlefield.defenderCover &&
    activeBattlefield.defenderCover !== 'none'
      ? activeBattlefield.defenderCover
      : null;
  const activeEnvChallenge =
    activeBattlefield.envChallenge && activeBattlefield.envChallenge !== 'none'
      ? activeBattlefield.envChallenge
      : null;
  const otherEffects: Array<{
    key: string;
    label: string;
    section: BattlefieldQuickEditSection;
  }> = [];
  if (activeBattlefield.attackerTailwindRounds) {
    otherEffects.push({
      key: 'atk-tailwind',
      label: t('masterArena.hud.tailwindAtk', {
        rounds: activeBattlefield.attackerTailwindRounds,
      }),
      section: 'tailwind',
    });
  }
  if (activeBattlefield.defenderTailwindRounds) {
    otherEffects.push({
      key: 'def-tailwind',
      label: t('masterArena.hud.tailwindDef', {
        rounds: activeBattlefield.defenderTailwindRounds,
      }),
      section: 'tailwind',
    });
  }
  if (ctx.trickRoomActive) {
    otherEffects.push({
      key: 'trick-room',
      label: t('masterArena.hud.trickRoom'),
      section: 'weather',
    });
  }
  const hasAnyCondition =
    activeWeatherId !== 'none' ||
    hasTerrain ||
    otherEffects.length > 0 ||
    screensCount > 0 ||
    hazardsCount > 0 ||
    Boolean(activeCover) ||
    Boolean(activeEnvChallenge);

  const isSingle1v1 =
    battleSides.format === '1v1' &&
    battleSides.allySideIds.length <= 1 &&
    battleSides.foeSideIds.length <= 1;

  const canAddAlly = battleSides.allySideIds.length < 4;
  const canAddFoe = battleSides.foeSideIds.length < 5;
  const showAddSlotBar =
    (canAddAlly || canAddFoe) && (!isSingle1v1 || showInlineAddSlots);

  const localTrainerName =
    trainer.name.trim() || t('masterArena.hud.trainerFallback');

  const single1v1Slots = useMemo(() => {
    if (!isSingle1v1) return [];
    const baseSlots = [
      {
        side: 'attacker' as const,
        pkmn: attacker,
        refId: attackerRefId,
        derived: attackerDerived,
        sp: attackerSpecies,
      },
      {
        side: 'defender' as const,
        pkmn: defender,
        refId: defenderRefId,
        derived: defenderDerived,
        sp: defenderSpecies,
      },
    ] as const;

    return baseSlots.map((slot) => {
      const isActing = slot.side === 'attacker';
      const ownerBadge = resolveCombatantOwnerBadge({
        pkmn: slot.pkmn,
        refId: slot.refId,
        isLive,
        roomCombatants,
        npcRoster: activeNpcRoster,
        activeNpcTrainerId: activeArena.activeNpcTrainerId,
        localTrainerName,
        npcByPokemonId,
        roomCombatantByRefId,
      });
      const displayName = formatCombatantDisplayName(
        slot.pkmn,
        ownerBadge.kind === 'npc',
      );
      const maxHp = Math.max(
        1,
        slot.derived?.maxHp ?? slot.pkmn?.currentHp ?? 1,
      );
      const hp = slot.pkmn?.currentHp ?? 0;
      const hpPct = Math.max(
        0,
        Math.min(100, Math.round((hp / maxHp) * 100)),
      );
      const isKo = Boolean(slot.pkmn && hp <= 0);
      const isTurnActive = Boolean(
        activeTurnTracker.active &&
          activeTurnEntry &&
          slot.refId &&
          activeTurnEntry.refId === slot.refId &&
          !isKo,
      );
      const isOutOfTurnActing = Boolean(
        activeTurnTracker.active &&
          activeTurnEntry &&
          isActing &&
          slot.refId &&
          activeTurnEntry.refId !== slot.refId &&
          !isKo,
      );
      const canFocus = Boolean(!isActing && slot.refId);
      const slotTransform =
        slot.side === 'attacker'
          ? activeBattlefield.attackerTransform
          : activeBattlefield.defenderTransform;
      const hudTypes: PokemonType[] =
        slotTransform?.kind === 'terastallize' && slotTransform.teraType
          ? [slotTransform.teraType]
          : slot.pkmn?.transformedState?.copiedTypes?.length
            ? slot.pkmn.transformedState.copiedTypes
            : (slot.sp?.types ?? []);
      const slotResolvedMods =
        quickEditHelpers.resolveCombatantModifiersForRef(
          activeArena,
          slot.refId,
          attackerRefId,
          defenderRefId,
        );
      const slotStageChips = quickEditHelpers.getActiveStatStageChips(
        slotResolvedMods.modifiers,
      );
      return {
        ...slot,
        isActing,
        ownerBadge,
        displayName,
        maxHp,
        hp,
        hpPct,
        isKo,
        isTurnActive,
        isOutOfTurnActing,
        canFocus,
        hudTypes,
        slotStageChips,
      };
    });
  }, [
    isSingle1v1,
    attacker,
    attackerRefId,
    attackerDerived,
    attackerSpecies,
    defender,
    defenderRefId,
    defenderDerived,
    defenderSpecies,
    isLive,
    roomCombatants,
    activeNpcRoster,
    activeArena,
    localTrainerName,
    npcByPokemonId,
    roomCombatantByRefId,
    activeTurnTracker.active,
    activeTurnEntry,
    activeBattlefield.attackerTransform,
    activeBattlefield.defenderTransform,
  ]);

  const multiBattleColumns = useMemo(() => {
    if (isSingle1v1) return [];
    const redirectionsByRefId = new Map<string, TargetRedirectionEffect[]>();
    for (const r of activeRedirections) {
      const list = redirectionsByRefId.get(r.refId);
      if (list) list.push(r);
      else redirectionsByRefId.set(r.refId, [r]);
    }
    const targetRefIdSet = new Set<string>(
      resolvedMoveTargets?.targetRefIds ?? [],
    );

    const buildColumnSlots = (ids: readonly string[]) =>
      ids.flatMap((slotRefId) => {
        const mon = combatantsById[slotRefId];
        if (!mon) return [];
        const sp = data.speciesMap[mon.speciesId];
        const derived = sp
          ? calculateDerivedStats(mon, sp, activeDefenseMode)
          : null;
        const maxHp = Math.max(1, derived?.maxHp ?? mon.currentHp);
        const hpPct = Math.max(
          0,
          Math.min(100, Math.round((mon.currentHp / maxHp) * 100)),
        );
        const isCurrentAttacker = slotRefId === attackerRefId;
        const isCurrentTarget = targetRefIdSet.has(slotRefId);
        const slotOwnerBadge = resolveCombatantOwnerBadge({
          pkmn: mon,
          refId: slotRefId,
          isLive,
          roomCombatants,
          npcRoster: activeNpcRoster,
          activeNpcTrainerId: activeArena.activeNpcTrainerId,
          localTrainerName,
          npcByPokemonId,
          roomCombatantByRefId,
        });
        const slotDisplayName = formatCombatantDisplayName(
          mon,
          slotOwnerBadge.kind === 'npc',
        );
        const slotRedirs = redirectionsByRefId.get(slotRefId) ?? [];
        const redirectAbility = getTypeRedirectAbility(mon);
        const telepathy = hasTelepathyAbility(mon);
        const isKo = mon.currentHp <= 0;
        const isTurnActive = Boolean(
          activeTurnTracker.active &&
            activeTurnEntry &&
            activeTurnEntry.refId === slotRefId &&
            !isKo,
        );
        const slotResolvedMods =
          quickEditHelpers.resolveCombatantModifiersForRef(
            activeArena,
            slotRefId,
            attackerRefId,
            defenderRefId,
          );
        const slotStageChips = quickEditHelpers.getActiveStatStageChips(
          slotResolvedMods.modifiers,
        );
        return [
          {
            slotRefId,
            mon,
            sp,
            maxHp,
            hpPct,
            isCurrentAttacker,
            isCurrentTarget,
            slotOwnerBadge,
            slotDisplayName,
            slotRedirs,
            redirectAbility,
            telepathy,
            isKo,
            isTurnActive,
            slotStageChips,
          },
        ];
      });

    return [
      {
        side: 'ally' as BattleSide,
        title: t('masterArena.hud.allySideTitle'),
        idsCount: battleSides.allySideIds.length,
        slots: buildColumnSlots(battleSides.allySideIds),
        borderClass: 'border-[var(--pr-accent-sky)]/30',
        headerClass: 'text-[var(--pr-accent-sky)]',
      },
      {
        side: 'foe' as BattleSide,
        title: t('masterArena.hud.foeSideTitle'),
        idsCount: battleSides.foeSideIds.length,
        slots: buildColumnSlots(battleSides.foeSideIds),
        borderClass: 'border-[var(--pr-accent-crimson)]/30',
        headerClass: 'text-[var(--pr-accent-crimson-text)]',
      },
    ];
  }, [
    isSingle1v1,
    activeRedirections,
    resolvedMoveTargets?.targetRefIds,
    battleSides.allySideIds,
    battleSides.foeSideIds,
    combatantsById,
    data.speciesMap,
    activeDefenseMode,
    attackerRefId,
    defenderRefId,
    isLive,
    roomCombatants,
    activeNpcRoster,
    activeArena,
    localTrainerName,
    npcByPokemonId,
    roomCombatantByRefId,
    activeTurnTracker.active,
    activeTurnEntry,
    t,
  ]);

  return (
    <>
      {/* SCHEDA GESTIONE LOTTA — Stitch Corebook 3.0 Battle Stage */}
      <section
        aria-label={t('masterArena.hud.stageAria')}
        className="overflow-hidden rounded-2xl border-2 border-[var(--pr-border-strong)] bg-[var(--pr-surface)] shadow-sm"
      >
        {/* Sleek Charcoal Header Bar with Interactive Formation Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#3C3C3B] px-3 py-1.5 text-white sm:px-4">
          <div className="flex items-center gap-2">
            <span className="font-display text-xs font-extrabold tracking-[0.08em] text-white">
              {t('masterArena.hud.stageTitle')}
            </span>
            <span className="font-mono-num rounded bg-[#232323]/60 px-1.5 py-0.5 text-[11px] font-extrabold text-[#F9EAC7]">
              {t('masterArena.hud.vsRatio', {
                allies: battleSides.allySideIds.length || 1,
                foes: battleSides.foeSideIds.length || 1,
              })}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <fieldset
              aria-label={t('masterArena.hud.formatGroupAria')}
              className="m-0 inline-flex items-center rounded-lg border border-white/15 bg-[#232323]/60 p-0.5"
            >
              {(
                [
                  { id: '1v1', label: '1v1' },
                  { id: '2v2', label: '2v2' },
                  { id: 'horde', label: t('masterArena.hud.formatHorde') },
                ] as Array<{ id: BattleFormat; label: string }>
              ).map((fmt) => {
                const active = battleSides.format === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      if (fmt.id === '1v1') {
                        setShowInlineAddSlots(false);
                      }
                      handleChangeBattleFormat?.(fmt.id);
                    }}
                    className={`pr-btn-compact rounded-md px-2 py-0.5 text-[11px] font-bold transition-colors ${
                      active
                        ? 'bg-[var(--pr-accent-sky)] text-[var(--pr-on-sky)]'
                        : 'text-[#F9EAC7] hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {fmt.label}
                  </button>
                );
              })}
            </fieldset>
            {isSingle1v1 && (canAddAlly || canAddFoe) && (
              <button
                type="button"
                aria-expanded={showInlineAddSlots}
                aria-label={t('masterArena.hud.addSlotAria')}
                title={t('masterArena.hud.addSlotTitle')}
                onClick={() => setShowInlineAddSlots((v) => !v)}
                className={`pr-btn-compact inline-flex items-center gap-0.5 rounded-md border px-2 py-0.5 text-[11px] font-bold transition-colors ${
                  showInlineAddSlots
                    ? 'border-[var(--pr-accent-sky)] bg-[var(--pr-accent-sky)] text-[var(--pr-on-sky)]'
                    : 'border-white/20 bg-[#232323]/60 text-[#F9EAC7] hover:bg-white/10 hover:text-white'
                }`}
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                <span>{t('masterArena.hud.addSlotButton')}</span>
              </button>
            )}
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={battlefieldSheetOpen}
              aria-label={t('masterArena.hud.editFieldAria')}
              title={t('masterArena.hud.editFieldTitle')}
              onClick={(e) => openBattlefieldSheet(null, e.currentTarget)}
              className={`pr-btn-compact inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold transition-colors ${
                battlefieldSheetOpen
                  ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)]'
                  : hasAnyCondition
                    ? 'border-[var(--pr-accent-gold)]/70 bg-[#232323]/80 text-[#F9EAC7] hover:bg-white/10 hover:text-white'
                    : 'border-white/20 bg-[#232323]/60 text-[#F9EAC7] hover:bg-white/10 hover:text-white'
              }`}
            >
              <CloudSun className="h-3 w-3" aria-hidden="true" />
              <span>{t('masterArena.hud.fieldButton')}</span>
            </button>
          </div>
        </div>

        {/* Compact Add-Slot Bar — open automatically for 2v2 / Orda or via inline + Slot toggle */}
        {showAddSlotBar && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pr-border)] bg-[var(--pr-surface-alt)]/65 px-3 py-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              {canAddAlly && (
                <select
                  aria-label={t('masterArena.hud.addAllyAria')}
                  value={addAllyRefId}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val) handleAddSlotToSide?.('ally', val);
                    else setAddAllyRefId?.('');
                  }}
                  disabled={allyBenchCandidates.length === 0}
                  className="min-h-7 rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-surface)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-sky-text)] disabled:opacity-45"
                >
                  <option value="">
                    {t('masterArena.hud.addAllyOption', {
                      count: battleSides.allySideIds.length,
                    })}
                  </option>
                  {allyBenchCandidates.map((cand) => (
                    <option key={cand.refId} value={cand.refId}>
                      {cand.label}
                    </option>
                  ))}
                </select>
              )}
              {canAddFoe && (
                <select
                  aria-label={t('masterArena.hud.addFoeAria')}
                  value={addFoeRefId}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val) handleAddSlotToSide?.('foe', val);
                    else setAddFoeRefId?.('');
                  }}
                  disabled={foeBenchCandidates.length === 0}
                  className="min-h-7 rounded-lg border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-surface)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-crimson-text)] disabled:opacity-45"
                >
                  <option value="">
                    {t('masterArena.hud.addFoeOption', {
                      count: battleSides.foeSideIds.length,
                    })}
                  </option>
                  {foeBenchCandidates.map((cand) => (
                    <option key={cand.refId} value={cand.refId}>
                      {cand.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <span className="font-mono-num text-[10px] font-semibold text-[var(--pr-text-muted)]">
              {t('masterArena.hud.sidesSummary', {
                allies: battleSides.allySideIds.length,
                foes: battleSides.foeSideIds.length,
              })}
            </span>
          </div>
        )}

        {/* Contextual Condition Bar — shown only when active; each badge opens BattlefieldQuickEditSheet */}
        {hasAnyCondition && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--pr-border)] bg-[var(--pr-surface-alt)]/65 px-3 py-2 text-[11px]">
            {activeWeatherId !== 'none' && (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={battlefieldSheetOpen}
                title={t('masterArena.hud.weatherTitle')}
                onClick={(e) =>
                  openBattlefieldSheet('weather', e.currentTarget)
                }
                className="pr-btn-compact pr-focus-ring inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1 font-bold text-[var(--pr-text)] transition-colors hover:border-[var(--pr-accent-gold)]/70 hover:bg-[var(--pr-surface-hover)]"
              >
                <span>
                  {t('masterArena.hud.weatherChip', {
                    weather: getLocalizedWeatherLabel(activeWeatherId, lang),
                  })}
                </span>
                {weatherRounds > 0 && (
                  <span
                    className="inline-flex items-center gap-0.5"
                    title={t('masterArena.hud.weatherRoundsTitle', {
                      rounds: weatherRounds,
                    })}
                  >
                    {Array.from({ length: 4 }, (_, i) => (
                      <span
                        key={i}
                        className={`inline-block h-2 w-2 rounded-full ${
                          i < weatherRounds
                            ? 'bg-[#D99B26]'
                            : 'bg-[var(--pr-border)]'
                        }`}
                      />
                    ))}
                  </span>
                )}
              </button>
            )}
            {hasTerrain && (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={battlefieldSheetOpen}
                title={t('masterArena.hud.terrainTitle')}
                onClick={(e) =>
                  openBattlefieldSheet('terrain', e.currentTarget)
                }
                className="pr-btn-compact pr-focus-ring cursor-pointer rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1 font-bold text-[var(--pr-accent-emerald-text)] transition-colors hover:border-[var(--pr-accent-emerald)]"
              >
                {terrainRounds > 0
                  ? t('masterArena.hud.terrainChipRounds', {
                      terrain: getLocalizedTerrainLabel(
                        activeBattlefield.terrain,
                        lang,
                      ),
                      rounds: terrainRounds,
                    })
                  : t('masterArena.hud.terrainChip', {
                      terrain: getLocalizedTerrainLabel(
                        activeBattlefield.terrain,
                        lang,
                      ),
                    })}
              </button>
            )}
            {otherEffects.map((eff) => (
              <button
                key={eff.key}
                type="button"
                aria-haspopup="dialog"
                aria-expanded={battlefieldSheetOpen}
                title={t('masterArena.hud.editConditionTitle', {
                  label: eff.label,
                })}
                onClick={(e) =>
                  openBattlefieldSheet(eff.section, e.currentTarget)
                }
                className="pr-btn-compact pr-focus-ring cursor-pointer rounded-lg border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-2.5 py-1 font-bold text-[var(--pr-accent-violet-text)] transition-colors hover:border-[var(--pr-accent-violet)]"
              >
                {eff.label}
              </button>
            ))}
            {screensCount > 0 && (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={battlefieldSheetOpen}
                title={t('masterArena.hud.screensTitle')}
                onClick={(e) =>
                  openBattlefieldSheet('screens', e.currentTarget)
                }
                className="pr-btn-compact pr-focus-ring cursor-pointer rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-2.5 py-1 font-bold text-[var(--pr-accent-sky-text)] transition-colors hover:border-[var(--pr-accent-sky)]"
              >
                {t('masterArena.hud.screensChip', { count: screensCount })}
              </button>
            )}
            {hazardsCount > 0 && (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={battlefieldSheetOpen}
                title={t('masterArena.hud.hazardsTitle', {
                  attacker: attackerHazardsCount,
                  defender: defenderHazardsCount,
                })}
                onClick={(e) =>
                  openBattlefieldSheet('hazards', e.currentTarget)
                }
                className="pr-btn-compact pr-focus-ring cursor-pointer rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1 font-bold text-[var(--pr-accent-gold-text)] transition-colors hover:border-[var(--pr-accent-gold)]"
              >
                {t('masterArena.hud.hazardsChip', { count: hazardsCount })}
              </button>
            )}
            {activeCover && (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={battlefieldSheetOpen}
                title={t('masterArena.hud.coverTitle')}
                onClick={(e) =>
                  openBattlefieldSheet('environment', e.currentTarget)
                }
                className="pr-btn-compact pr-focus-ring cursor-pointer rounded-lg border border-[var(--pr-accent-teal)]/45 bg-[var(--pr-chip-teal-bg)] px-2.5 py-1 font-bold text-[var(--pr-accent-teal-text)] transition-colors hover:border-[var(--pr-accent-teal)]"
              >
                {t('masterArena.hud.coverChipPrefix')}{' '}
                <span {...italianFallbackLangProps}>
                  {COVER_CONFIGS[activeCover].labelIt}
                </span>
              </button>
            )}
            {activeEnvChallenge && (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-expanded={battlefieldSheetOpen}
                title={ENV_CHALLENGE_CONFIGS[activeEnvChallenge].effectIt}
                onClick={(e) =>
                  openBattlefieldSheet('environment', e.currentTarget)
                }
                className="pr-btn-compact pr-focus-ring cursor-pointer rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-2.5 py-1 font-bold text-[var(--pr-accent-crimson-text)] transition-colors hover:border-[var(--pr-accent-crimson)]"
              >
                {t('masterArena.hud.envChallengeChipPrefix')}{' '}
                <span {...italianFallbackLangProps}>
                  {ENV_CHALLENGE_CONFIGS[activeEnvChallenge].labelIt}
                </span>
              </button>
            )}
          </div>
        )}

        <div className="space-y-3 p-3 sm:p-4">
        {isSingle1v1 ? (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_196px_1fr] lg:items-stretch">
            {single1v1Slots.map((slot, slotIdx) => {
              const {
                isActing,
                ownerBadge,
                displayName,
                maxHp,
                hp,
                hpPct,
                isKo,
                isTurnActive,
                isOutOfTurnActing,
                canFocus,
                hudTypes,
                slotStageChips,
              } = slot;

              return [
                <div
                  key={`hud-1v1-${slot.side}`}
                  className={`flex flex-col justify-between gap-2.5 rounded-2xl border p-3.5 transition-all ${
                    isTurnActive
                      ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)]/10 ring-2 ring-[var(--pr-accent-emerald)]/35'
                      : isOutOfTurnActing
                        ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/12 ring-2 ring-[var(--pr-accent-gold)]/45'
                        : isActing
                          ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/10 ring-2 ring-[var(--pr-accent-gold)]/35'
                          : `border-[var(--pr-border)] bg-[var(--pr-surface)] ${canFocus ? 'hover:border-[var(--pr-accent-teal)]/70 hover:bg-[var(--pr-surface-hover)]' : ''}`
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div
                      onClick={() => {
                        if (canFocus && slot.refId) {
                          handleSelectSlotAsAttacker(slot.refId);
                        }
                      }}
                      role={canFocus ? 'button' : undefined}
                      tabIndex={canFocus ? 0 : undefined}
                      onKeyDown={(e) => {
                        if (
                          canFocus &&
                          slot.refId &&
                          (e.key === 'Enter' || e.key === ' ')
                        ) {
                          e.preventDefault();
                          handleSelectSlotAsAttacker(slot.refId);
                        }
                      }}
                      className={`flex flex-1 flex-wrap items-center justify-between gap-1.5 ${
                        canFocus ? 'pr-focus-ring cursor-pointer rounded-md' : ''
                      }`}
                    >
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wide ${
                          ownerBadge.kind === 'npc'
                            ? 'border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]'
                            : ownerBadge.kind === 'wild'
                              ? 'border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                              : 'border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                        }`}
                      >
                        {ownerBadge.kind === 'npc'
                          ? `🎭 ${ownerBadge.label}`
                          : ownerBadge.kind === 'wild'
                            ? t('masterArena.hud.wildBadge')
                            : `👤 ${ownerBadge.label}`}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isTurnActive ? (
                          <span className="rounded-full bg-[var(--pr-accent-emerald)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-on-emerald)]">
                            {t('masterArena.hud.onTurnBadge')}
                          </span>
                        ) : isOutOfTurnActing ? (
                          <span
                            title={t('masterArena.hud.outOfTurnTitle')}
                            className="rounded-full border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]"
                          >
                            {t('masterArena.hud.outOfTurnBadge')}
                          </span>
                        ) : isActing ? (
                          <span className="rounded-full bg-[var(--pr-accent-gold)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-on-gold)]">
                            {t('masterArena.hud.actingBadge')}
                          </span>
                        ) : (
                          <span className="rounded-full border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-chip-teal-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-teal-text)]">
                            {t('masterArena.hud.targetBadge')}
                          </span>
                        )}
                      </div>
                    </div>
                    {canFocus && slot.refId && (
                      <button
                        type="button"
                        onClick={() => {
                          if (slot.refId) {
                            handleSelectSlotAsAttacker(slot.refId);
                          }
                        }}
                        title={
                          isTurnActive
                            ? t('masterArena.hud.returnToTurnTitle')
                            : t('masterArena.hud.actOutOfTurnTitle')
                        }
                        className={`pr-btn-compact shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                          isTurnActive
                            ? 'border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)] hover:text-[var(--pr-on-emerald)]'
                            : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                        }`}
                      >
                        {isTurnActive
                          ? t('masterArena.hud.returnToTurnButton')
                          : t('masterArena.hud.actButton')}
                      </button>
                    )}
                    {slot.pkmn && slot.refId && (
                      <button
                        type="button"
                        onClick={(e) =>
                          openQuickEdit(slot.refId!, e.currentTarget)
                        }
                        title={t('masterArena.hud.quickEditTitle', {
                          name: displayName,
                        })}
                        aria-label={t('masterArena.hud.quickEditAria', {
                          name: displayName,
                        })}
                        aria-haspopup="dialog"
                        aria-expanded={quickEditRefId === slot.refId}
                        className="pr-btn-compact inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-text)] transition-colors hover:border-[var(--pr-accent-gold)]/60 hover:bg-[var(--pr-surface-hover)]"
                      >
                        <SlidersHorizontal
                          className="h-3 w-3"
                          aria-hidden="true"
                        />
                        <span className="hidden sm:inline">
                          {t('masterArena.hud.editButton')}
                        </span>
                      </button>
                    )}
                  </div>

                  {slot.pkmn && slot.sp ? (
                    <>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <PokemonSprite
                            species={
                              slot.pkmn.transformedState
                                ? (data.speciesMap[
                                    slot.pkmn.transformedState.copiedSpeciesId
                                  ] ?? slot.sp)
                                : slot.sp
                            }
                            typeChart={data.typeChart}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="font-display truncate text-base font-bold text-[var(--pr-text)]">
                              {displayName}
                              {isKo && (
                                <span className="ml-1.5 rounded bg-[var(--pr-accent-crimson)]/25 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)]">
                                  {t('masterArena.hud.koBadge')}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1">
                              {hudTypes.map((tType) => (
                                <TypeBadge
                                  key={`${slot.side}-hud-t-${tType}`}
                                  type={tType}
                                  typeChart={data.typeChart}
                                  size="sm"
                                />
                              ))}
                              <RankBadge rank={slot.pkmn.rank} />
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <div className="font-mono-num inline-flex items-center justify-end gap-1 text-xs font-bold text-[var(--pr-text)]">
                            <HpHeartIcon size={13} className="text-[var(--pr-accent-crimson-text)]" />
                            <span>
                              {t('masterArena.hud.hpRatio', {
                                current: hp,
                                max: maxHp,
                              })}
                            </span>
                          </div>
                          <div className="font-mono-num flex items-center justify-end gap-1 text-[11px] font-semibold text-[var(--pr-accent-violet)]">
                            <WillShieldIcon size={12} className="text-[var(--pr-accent-violet)]" />
                            <span>
                              {t('masterArena.hud.willRatio', {
                                current: slot.pkmn.currentWill,
                                max: slot.derived?.maxWill ?? 0,
                              })}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="pr-hp-track">
                          <div
                            className="pr-hp-fill"
                            style={{
                              width: `${hpPct}%`,
                              backgroundColor:
                                hpPct <= 25
                                  ? 'var(--pr-hp-low)'
                                  : hpPct <= 50
                                    ? 'var(--pr-hp-mid)'
                                    : 'var(--pr-hp-high)',
                            }}
                          />
                        </div>
                        {(slot.pkmn.statuses.length > 0 ||
                          slot.pkmn.flinched ||
                          (slot.pkmn.substituteHp ?? 0) > 0 ||
                          slotStageChips.length > 0) && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {slot.pkmn.statuses.map((st) => (
                              <span
                                key={`${slot.side}-st-${st.id}`}
                                className="inline-flex items-center gap-1 rounded bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet-text)]"
                              >
                                <StatusIcon status={st.id} size={11} />
                                <span>{getLocalizedStatusLabel(st.id, lang)}</span>
                              </span>
                            ))}
                            {slot.pkmn.flinched && (
                              <span className="inline-flex items-center gap-1 rounded bg-[var(--pr-accent-crimson)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)]">
                                <StatusIcon status="flinch" size={11} />
                                <span>{t('masterArena.hud.flinchBadge')}</span>
                              </span>
                            )}
                            {(slot.pkmn.substituteHp ?? 0) > 0 && (
                              <span className="rounded bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky-text)]">
                                {t('masterArena.hud.substituteBadge', {
                                  hp: slot.pkmn.substituteHp ?? 0,
                                })}
                              </span>
                            )}
                            {slotStageChips.map((chip) => {
                              const stageShortLabel =
                                lang === 'en'
                                  ? getLocalizedStatModifierShortLabel(
                                      chip.key,
                                      lang,
                                    ).toUpperCase()
                                  : chip.shortLabel;
                              const stageFullLabel =
                                lang === 'en'
                                  ? getLocalizedStatModifierLabel(
                                      chip.key,
                                      lang,
                                    )
                                  : chip.fullLabel;
                              return (
                                <span
                                  key={`${slot.side}-stage-${chip.key}`}
                                  title={`${stageFullLabel}: ${chip.value > 0 ? `+${chip.value}` : chip.value}`}
                                  className={`font-mono-num inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                    chip.value > 0
                                      ? 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                                      : 'border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/15 text-[var(--pr-accent-crimson-text)]'
                                  }`}
                                >
                                  {stageShortLabel}{' '}
                                  {chip.value > 0 ? `+${chip.value}` : chip.value}
                                </span>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <p className="py-3 text-xs text-[var(--pr-text-muted)]">
                      {t('masterArena.hud.emptySlotBefore')}{' '}
                      <strong>{t('masterArena.hud.emptySlotTab')}</strong>.
                    </p>
                  )}
                </div>,
                slotIdx === 0 ? (
                  <div
                    key="stitch-stadium-pitch"
                    aria-hidden="true"
                    className="hidden lg:flex flex-col items-center justify-center rounded-2xl border-2 border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3 py-3 shadow-inner"
                  >
                    <span className="font-display mb-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--pr-text-muted)]">
                      {t('masterArena.hud.stadiumPitchTitle')}
                    </span>
                    <svg
                      viewBox="0 0 160 100"
                      className="h-24 w-full max-w-[172px] rounded-lg border-2 border-[#232323] shadow-sm"
                      fill="none"
                    >
                      <rect x="0" y="0" width="160" height="100" fill="#1E8A28" />
                      <rect x="0" y="0" width="160" height="100" fill="url(#grass-stripes)" opacity="0.16" />
                      <defs>
                        <pattern id="grass-stripes" width="20" height="100" patternUnits="userSpaceOnUse">
                          <rect x="0" y="0" width="10" height="100" fill="#FFFFFF" />
                        </pattern>
                      </defs>
                      <rect x="6" y="6" width="148" height="88" rx="4" stroke="#FFFFFF" strokeWidth="2.2" />
                      <line x1="80" y1="6" x2="80" y2="94" stroke="#FFFFFF" strokeWidth="2.2" />
                      <rect x="6" y="28" width="24" height="44" stroke="#FFFFFF" strokeWidth="1.8" />
                      <rect x="130" y="28" width="24" height="44" stroke="#FFFFFF" strokeWidth="1.8" />
                      <circle cx="80" cy="50" r="18" fill="#FFFFFF" stroke="#3C3C3B" strokeWidth="2.5" />
                      <line x1="62" y1="50" x2="98" y2="50" stroke="#3C3C3B" strokeWidth="2.5" />
                      <circle cx="80" cy="50" r="6" fill="#ECECE8" stroke="#3C3C3B" strokeWidth="2" />
                    </svg>
                    <p className="mt-2 text-[9px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      {t('masterArena.hud.targetCountLabel')}
                    </p>
                    <div className="mt-1 flex items-center gap-2 font-mono-num text-[11px] font-extrabold">
                      <span className="min-w-9 rounded-md border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-2 py-0.5 text-center text-[var(--pr-accent-emerald-text)]">
                        {battleSides.allySideIds.length || 1}
                      </span>
                      <span className="min-w-9 rounded-md border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-chip-crimson-bg)] px-2 py-0.5 text-center text-[var(--pr-accent-crimson-text)]">
                        {battleSides.foeSideIds.length || 1}
                      </span>
                    </div>
                  </div>
                ) : null,
              ];
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {multiBattleColumns.map((column) => (
              <div
                key={`hud-multi-${column.side}`}
                className={`space-y-2 rounded-xl border ${column.borderClass} bg-[var(--pr-surface-inset)]/80 p-2.5`}
              >
                <div
                  className={`flex items-center justify-between text-[11px] font-bold uppercase tracking-wider ${column.headerClass}`}
                >
                  <span>{column.title}</span>
                  <span>
                    {t('masterArena.hud.onFieldCount', {
                      count: column.idsCount,
                    })}
                  </span>
                </div>
                {column.idsCount === 0 ? (
                  <p className="text-[11px] text-[var(--pr-text-muted)]">
                    {t('masterArena.hud.emptySide')}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {column.slots.map((slot) => {
                      const {
                        slotRefId,
                        mon,
                        sp,
                        maxHp,
                        hpPct,
                        isCurrentAttacker,
                        isCurrentTarget,
                        slotOwnerBadge,
                        slotDisplayName,
                        slotRedirs,
                        redirectAbility,
                        telepathy,
                        isKo,
                        isTurnActive,
                        slotStageChips,
                      } = slot;

                      return (
                        <div
                          key={`hud-slot-${column.side}-${slotRefId}`}
                          className={`flex flex-col justify-between gap-2 rounded-xl border p-2.5 transition-all ${
                            isCurrentAttacker
                              ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/10 ring-2 ring-[var(--pr-accent-gold)]/40'
                              : isCurrentTarget
                                ? 'border-[var(--pr-accent-teal)] bg-[var(--pr-accent-teal)]/10 ring-2 ring-[var(--pr-accent-teal)]/35'
                                : 'border-[var(--pr-border)] bg-[var(--pr-surface)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <div className="flex min-w-0 flex-wrap items-center gap-1">
                              <span
                                className={`truncate rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  slotOwnerBadge.kind === 'npc'
                                    ? 'bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]'
                                    : slotOwnerBadge.kind === 'wild'
                                      ? 'bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                                      : 'bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                                }`}
                              >
                                {slotOwnerBadge.kind === 'npc'
                                  ? `🎭 ${slotOwnerBadge.label}`
                                  : slotOwnerBadge.kind === 'wild'
                                    ? t('masterArena.hud.wildBadge')
                                    : `👤 ${slotOwnerBadge.label}`}
                              </span>
                              {isTurnActive && (
                                <span className="shrink-0 rounded-full border border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-chip-emerald-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald-text)]">
                                  {t('masterArena.hud.onTurnBadge')}
                                </span>
                              )}
                            </div>
                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                title={t('masterArena.hud.quickEditTitle', {
                                  name: slotDisplayName,
                                })}
                                aria-label={t('masterArena.hud.quickEditAria', {
                                  name: slotDisplayName,
                                })}
                                aria-haspopup="dialog"
                                aria-expanded={quickEditRefId === slotRefId}
                                onClick={(e) =>
                                  openQuickEdit(slotRefId, e.currentTarget)
                                }
                                className="pr-btn-compact inline-flex items-center rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] p-0.5 text-[var(--pr-text)] transition-colors hover:border-[var(--pr-accent-gold)]/60 hover:bg-[var(--pr-surface-hover)]"
                              >
                                <SlidersHorizontal
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              </button>
                              <button
                                type="button"
                                title={t('masterArena.hud.removeSlotTitle')}
                                aria-label={t('masterArena.hud.removeSlotAria', {
                                  name: slotDisplayName,
                                })}
                                onClick={() =>
                                  handleRemoveSlotFromSide(column.side, slotRefId)
                                }
                                className="pr-btn-compact rounded p-0.5 text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {sp && (
                              <PokemonSprite
                                species={
                                  mon.transformedState
                                    ? (data.speciesMap[
                                        mon.transformedState.copiedSpeciesId
                                      ] ?? sp)
                                    : sp
                                }
                                size="sm"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="font-display truncate text-xs font-bold text-[var(--pr-text)]">
                                {slotDisplayName}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--pr-text-muted)]">
                                <span className="font-mono-num inline-flex items-center gap-0.5">
                                  <HpHeartIcon size={10} className="text-[var(--pr-accent-crimson-text)]" />
                                  {t('masterArena.hud.hpRatio', {
                                    current: mon.currentHp,
                                    max: maxHp,
                                  })}
                                </span>
                                <span className="font-mono-num inline-flex items-center gap-0.5 text-[var(--pr-accent-violet)]">
                                  <WillShieldIcon size={10} className="text-[var(--pr-accent-violet)]" />
                                  {t('masterArena.hud.willShort', {
                                    current: mon.currentWill,
                                  })}
                                </span>
                                {mon.statuses.slice(0, 2).map((st) => (
                                  <span
                                    key={st.id}
                                    title={getLocalizedStatusLabel(st.id, lang)}
                                    className="inline-flex items-center gap-0.5 rounded bg-[var(--pr-chip-violet-bg)] px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet-text)]"
                                  >
                                    <StatusIcon status={st.id} size={10} />
                                    {getLocalizedStatusLabel(st.id, lang)}
                                  </span>
                                ))}
                                {mon.statuses.length > 2 && (
                                  <span
                                    title={mon.statuses
                                      .map((s) =>
                                        getLocalizedStatusLabel(s.id, lang),
                                      )
                                      .join(', ')}
                                    className="inline-flex items-center rounded bg-[var(--pr-chip-violet-bg)] px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet-text)]"
                                  >
                                    +{mon.statuses.length - 2}
                                  </span>
                                )}
                                {slotStageChips.map((chip) => {
                                  const stageShortLabel =
                                    lang === 'en'
                                      ? getLocalizedStatModifierShortLabel(
                                          chip.key,
                                          lang,
                                        ).toUpperCase()
                                      : chip.shortLabel;
                                  const stageFullLabel =
                                    lang === 'en'
                                      ? getLocalizedStatModifierLabel(
                                          chip.key,
                                          lang,
                                        )
                                      : chip.fullLabel;
                                  return (
                                    <span
                                      key={`hud-multi-stage-${slotRefId}-${chip.key}`}
                                      title={`${stageFullLabel}: ${chip.value > 0 ? `+${chip.value}` : chip.value}`}
                                      className={`font-mono-num inline-flex items-center rounded border px-1 py-0.5 text-[9px] font-bold ${
                                        chip.value > 0
                                          ? 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                                          : 'border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/15 text-[var(--pr-accent-crimson-text)]'
                                      }`}
                                    >
                                      {stageShortLabel}{' '}
                                      {chip.value > 0
                                        ? `+${chip.value}`
                                        : chip.value}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          </div>

                          <div className="pr-hp-track">
                            <div
                              className="pr-hp-fill"
                              style={{
                                width: `${hpPct}%`,
                                backgroundColor:
                                  hpPct <= 25
                                    ? 'var(--pr-hp-low)'
                                    : hpPct <= 50
                                      ? 'var(--pr-hp-mid)'
                                      : 'var(--pr-hp-high)',
                              }}
                            />
                          </div>

                          {(isKo ||
                            slotRedirs.length > 0 ||
                            telepathy ||
                            redirectAbility) && (
                            <div className="flex flex-wrap gap-1">
                              {isKo && (
                                <span className="rounded bg-[var(--pr-accent-crimson)]/25 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)]">
                                  {t('masterArena.hud.koBadgeSkull')}
                                </span>
                              )}
                              {slotRedirs.map((r) => (
                                <span
                                  key={`hud-r-${r.refId}-${r.kind}`}
                                  className="rounded bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]"
                                >
                                  {r.kind === 'follow_me'
                                    ? t('masterArena.hud.followMeBadge')
                                    : r.kind === 'rage_powder'
                                      ? t('masterArena.hud.ragePowderBadge')
                                      : t('masterArena.hud.shieldAllyBadge')}
                                </span>
                              ))}
                              {telepathy && (
                                <span className="rounded bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-violet-text)]">
                                  {t('masterArena.hud.telepathyBadge')}
                                </span>
                              )}
                              {redirectAbility === 'lightning-rod' && (
                                <span className="rounded bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold-text)]">
                                  {t('masterArena.hud.lightningRodBadge')}
                                </span>
                              )}
                              {redirectAbility === 'storm-drain' && (
                                <span className="rounded bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-sky-text)]">
                                  {t('masterArena.hud.stormDrainBadge')}
                                </span>
                              )}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleSelectSlotAsAttacker(slotRefId)
                              }
                              className={`pr-target-min flex-1 rounded-md border px-2 py-1 text-[10px] font-bold transition-colors ${
                                isCurrentAttacker
                                  ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)]'
                                  : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                              }`}
                            >
                              {isCurrentAttacker
                                ? t('masterArena.hud.actingBadge')
                                : t('masterArena.hud.setActingButton')}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleManualTarget(slotRefId)
                              }
                              className={`pr-target-min flex-1 rounded-md border px-2 py-1 text-[10px] font-bold transition-colors ${
                                isCurrentTarget
                                  ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                                  : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                              }`}
                            >
                              {t('masterArena.hud.targetBadge')}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        </div>
      </section>

      {/* BOX DIALOGO / ULTIMO EVENTO + Cassetto Cronologia & Dadi */}
      {!hideCombatLog &&
        setShowCombatLogDrawer &&
        clearCombatLog &&
        clearRoomLog && (
          <ArenaCombatLogSection
            ctx={{
              isLive,
              activeArena,
              showCombatLogDrawer: Boolean(showCombatLogDrawer),
              setShowCombatLogDrawer,
              clearCombatLog,
              clearRoomLog,
            }}
          />
        )}
      <CombatantQuickEditSheet
        refId={quickEditRefId}
        anchorRect={quickEditAnchorRect}
        onClose={closeQuickEdit}
        ctx={ctx}
      />
      <BattlefieldQuickEditSheet
        open={battlefieldSheetOpen}
        initialSection={battlefieldSheetSection}
        anchorRect={battlefieldSheetAnchorRect}
        onClose={closeBattlefieldSheet}
        ctx={ctx}
      />
    </>
  );
});
