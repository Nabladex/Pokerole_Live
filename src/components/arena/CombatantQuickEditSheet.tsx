import { useEffect, useState } from 'react';
import { AlertTriangle, RotateCcw, ShieldAlert, X } from 'lucide-react';
import { useModalDialog } from '../ui/useModalDialog';
import {
  STATUS_LABELS_IT,
  calculateDerivedStats,
  inflictStatus,
  rollStatusRecovery,
} from '../../engine';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import type {
  ArenaState,
  DetailedStatModifiers,
  StatModifiers,
  StatusAilmentId,
} from '../../types';
import { HpHeartIcon, StatusIcon, WillShieldIcon } from '../icons';
import { PokemonSprite } from '../PokemonSprite';
import {
  formatCombatantDisplayName,
  resolveCombatantOwnerBadge,
  resolveCombatantTailwindActive,
  resolveCombatantTransform,
} from './helpers';
import type {
  CombatantQuickEditSheetCtx,
  MasterUiCtx,
} from './masterUiTypes';
import { replaceCombatantPokemonByMode } from './useArenaDerivedState';

export const QUICK_EDIT_HP_STEPS = [-5, -3, -1, 1, 3, 5] as const;

export const QUICK_EDIT_STAT_KEYS: ReadonlyArray<{
  key: keyof StatModifiers;
  shortLabel: string;
  fullLabel: string;
}> = [
  { key: 'strength', shortLabel: 'FOR', fullLabel: 'Forza' },
  { key: 'defense', shortLabel: 'DIF', fullLabel: 'Difesa' },
  { key: 'special', shortLabel: 'SPE', fullLabel: 'Speciale' },
  { key: 'spDefense', shortLabel: 'DIF.S', fullLabel: 'Dif. Sp.' },
  { key: 'dexterity', shortLabel: 'DES', fullLabel: 'Destrezza' },
  { key: 'accuracy', shortLabel: 'PREC', fullLabel: 'Precisione' },
];

export const QUICK_EDIT_STATUS_OPTIONS: ReadonlyArray<StatusAilmentId> = [
  'burn1',
  'burn2',
  'burn3',
  'paralysis',
  'poison',
  'badlyPoisoned',
  'sleep',
  'frozen',
  'confusion',
  'infatuation',
];

const RECOVERY_ROLL_STATUSES = new Set<StatusAilmentId>([
  'burn1',
  'burn2',
  'burn3',
  'sleep',
  'confusion',
  'infatuation',
]);

export interface QuickEditAnchorRect {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface ActiveStatStageChip {
  key: keyof StatModifiers;
  shortLabel: string;
  fullLabel: string;
  value: number;
}

export interface ResolvedCombatantModifiers {
  modifiers: StatModifiers;
  channels: DetailedStatModifiers;
}

export const quickEditHelpers = {
  resolveCombatantModifiersForRef(
    arena: Pick<
      ArenaState,
      | 'attackerModifiers'
      | 'attackerModifierChannels'
      | 'defenderModifiers'
      | 'defenderModifierChannels'
      | 'modifiersByRefId'
      | 'modifierChannelsByRefId'
    >,
    refId: string | null | undefined,
    attackerRefId: string | null | undefined,
    defenderRefId: string | null | undefined,
  ): ResolvedCombatantModifiers {
    if (!refId) {
      return { modifiers: {}, channels: {} };
    }
    const mappedMods = arena.modifiersByRefId?.[refId];
    const mappedChannels = arena.modifierChannelsByRefId?.[refId];
    if (attackerRefId && refId === attackerRefId) {
      const hasPrimaryMods =
        arena.attackerModifiers &&
        Object.keys(arena.attackerModifiers).length > 0;
      const hasPrimaryCh =
        arena.attackerModifierChannels &&
        Object.keys(arena.attackerModifierChannels).length > 0;
      return {
        modifiers: hasPrimaryMods
          ? arena.attackerModifiers
          : (mappedMods ?? arena.attackerModifiers ?? {}),
        channels: hasPrimaryCh
          ? (arena.attackerModifierChannels ?? {})
          : (mappedChannels ?? arena.attackerModifierChannels ?? {}),
      };
    }
    if (defenderRefId && refId === defenderRefId) {
      const hasPrimaryMods =
        arena.defenderModifiers &&
        Object.keys(arena.defenderModifiers).length > 0;
      const hasPrimaryCh =
        arena.defenderModifierChannels &&
        Object.keys(arena.defenderModifierChannels).length > 0;
      return {
        modifiers: hasPrimaryMods
          ? arena.defenderModifiers
          : (mappedMods ?? arena.defenderModifiers ?? {}),
        channels: hasPrimaryCh
          ? (arena.defenderModifierChannels ?? {})
          : (mappedChannels ?? arena.defenderModifierChannels ?? {}),
      };
    }
    return {
      modifiers: mappedMods ?? {},
      channels: mappedChannels ?? {},
    };
  },

  getActiveStatStageChips(
    modifiers: StatModifiers | undefined,
  ): ActiveStatStageChip[] {
    if (!modifiers) return [];
    const chips: ActiveStatStageChip[] = [];
    for (const stat of QUICK_EDIT_STAT_KEYS) {
      const value = modifiers[stat.key] ?? 0;
      if (value !== 0) {
        chips.push({
          key: stat.key,
          shortLabel: stat.shortLabel,
          fullLabel: stat.fullLabel,
          value,
        });
      }
    }
    return chips;
  },

  updateCombatantStatStage(params: {
    refId: string;
    key: keyof StatModifiers;
    nextValue: number;
    ctx: Pick<
      MasterUiCtx,
      | 'isLive'
      | 'activeArena'
      | 'attackerRefId'
      | 'defenderRefId'
      | 'setArenaModifier'
      | 'setRoomModifier'
    >;
  }): {
    clamped: number;
    nextModifiersForRef: StatModifiers;
    nextChannelsForRef: DetailedStatModifiers;
  } {
    const { refId, key, nextValue, ctx } = params;
    const {
      isLive,
      activeArena,
      attackerRefId,
      defenderRefId,
      setArenaModifier,
      setRoomModifier,
    } = ctx;
    const clamped = Math.min(3, Math.max(-3, Math.trunc(nextValue)));
    const resolved = quickEditHelpers.resolveCombatantModifiersForRef(
      activeArena,
      refId,
      attackerRefId,
      defenderRefId,
    );
    const nextModifiersForRef: StatModifiers = {
      ...resolved.modifiers,
      [key]: clamped,
    };
    const nextChannelsForRef: DetailedStatModifiers = {
      ...resolved.channels,
      [key]: {
        buff: Math.max(0, clamped),
        debuff: Math.max(0, -clamped),
      },
    };
    const nextModsByRef: Record<string, StatModifiers> = {
      ...(activeArena.modifiersByRefId ?? {}),
      ...(attackerRefId
        ? {
            [attackerRefId]: {
              ...(activeArena.modifiersByRefId?.[attackerRefId] ?? {}),
              ...(activeArena.attackerModifiers ?? {}),
            },
          }
        : {}),
      ...(defenderRefId
        ? {
            [defenderRefId]: {
              ...(activeArena.modifiersByRefId?.[defenderRefId] ?? {}),
              ...(activeArena.defenderModifiers ?? {}),
            },
          }
        : {}),
      [refId]: nextModifiersForRef,
    };
    const nextChByRef: Record<string, DetailedStatModifiers> = {
      ...(activeArena.modifierChannelsByRefId ?? {}),
      ...(attackerRefId
        ? {
            [attackerRefId]: {
              ...(activeArena.modifierChannelsByRefId?.[attackerRefId] ?? {}),
              ...(activeArena.attackerModifierChannels ?? {}),
            },
          }
        : {}),
      ...(defenderRefId
        ? {
            [defenderRefId]: {
              ...(activeArena.modifierChannelsByRefId?.[defenderRefId] ?? {}),
              ...(activeArena.defenderModifierChannels ?? {}),
            },
          }
        : {}),
      [refId]: nextChannelsForRef,
    };

    const isPrimaryAttacker = Boolean(attackerRefId && refId === attackerRefId);
    const isPrimaryDefender = Boolean(defenderRefId && refId === defenderRefId);

    if (isLive) {
      if (isPrimaryAttacker) {
        void setRoomModifier('attacker', key, clamped);
      }
      if (isPrimaryDefender) {
        void setRoomModifier('defender', key, clamped);
      }
      const roomState = useRoomStore.getState();
      if (roomState.roomCode && roomState.role === 'master') {
        void import('../../services/roomService').then(
          ({ updateRoomFieldsTransaction }) =>
            updateRoomFieldsTransaction(roomState.roomCode!, {
              'arena.modifiersByRefId': nextModsByRef,
              'arena.modifierChannelsByRefId': nextChByRef,
            }),
        );
      }
    } else {
      if (isPrimaryAttacker) {
        setArenaModifier('attacker', key, clamped);
      }
      if (isPrimaryDefender) {
        setArenaModifier('defender', key, clamped);
      }
      useGameStore.setState((state) => ({
        arena: {
          ...state.arena,
          modifiersByRefId: nextModsByRef,
          modifierChannelsByRefId: nextChByRef,
          ...(isPrimaryAttacker
            ? {
                attackerModifiers: nextModifiersForRef,
                attackerModifierChannels: nextChannelsForRef,
              }
            : {}),
          ...(isPrimaryDefender
            ? {
                defenderModifiers: nextModifiersForRef,
                defenderModifierChannels: nextChannelsForRef,
              }
            : {}),
        },
      }));
    }

    return { clamped, nextModifiersForRef, nextChannelsForRef };
  },

  resetCombatantStatStages(params: {
    refId: string;
    ctx: Pick<
      MasterUiCtx,
      | 'isLive'
      | 'activeArena'
      | 'attackerRefId'
      | 'defenderRefId'
      | 'resetArenaModifiers'
      | 'resetRoomModifiers'
    >;
  }): void {
    const { refId, ctx } = params;
    const {
      isLive,
      activeArena,
      attackerRefId,
      defenderRefId,
      resetArenaModifiers,
      resetRoomModifiers,
    } = ctx;

    const nextModsByRef: Record<string, StatModifiers> = {
      ...(activeArena.modifiersByRefId ?? {}),
      [refId]: {},
    };
    const nextChByRef: Record<string, DetailedStatModifiers> = {
      ...(activeArena.modifierChannelsByRefId ?? {}),
      [refId]: {},
    };
    const isPrimaryAttacker = Boolean(attackerRefId && refId === attackerRefId);
    const isPrimaryDefender = Boolean(defenderRefId && refId === defenderRefId);

    if (isLive) {
      if (isPrimaryAttacker) {
        void resetRoomModifiers('attacker');
      }
      if (isPrimaryDefender) {
        void resetRoomModifiers('defender');
      }
      const roomState = useRoomStore.getState();
      if (roomState.roomCode && roomState.role === 'master') {
        void import('../../services/roomService').then(
          ({ updateRoomFieldsTransaction }) =>
            updateRoomFieldsTransaction(roomState.roomCode!, {
              'arena.modifiersByRefId': nextModsByRef,
              'arena.modifierChannelsByRefId': nextChByRef,
            }),
        );
      }
    } else {
      if (isPrimaryAttacker) {
        resetArenaModifiers('attacker');
      }
      if (isPrimaryDefender) {
        resetArenaModifiers('defender');
      }
      useGameStore.setState((state) => ({
        arena: {
          ...state.arena,
          modifiersByRefId: nextModsByRef,
          modifierChannelsByRefId: nextChByRef,
          ...(isPrimaryAttacker
            ? { attackerModifiers: {}, attackerModifierChannels: {} }
            : {}),
          ...(isPrimaryDefender
            ? { defenderModifiers: {}, defenderModifierChannels: {} }
            : {}),
        },
      }));
    }
  },
};

export interface CombatantQuickEditSheetProps {
  refId: string | null;
  anchorRect?: QuickEditAnchorRect | null;
  onClose: () => void;
  ctx: CombatantQuickEditSheetCtx;
}

export function CombatantQuickEditSheet({
  refId,
  anchorRect,
  onClose,
  ctx,
}: CombatantQuickEditSheetProps) {
  const {
    data,
    trainer,
    isLive,
    activeDefenseMode,
    activeWeather,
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
    combatantsById,
    battleSides,
    mutateCombatantPokemon,
    logCombatEvent,
    applyHeldBerryCheck,
  } = ctx;

  const pkmn = refId
    ? (combatantsById[refId] ??
      (refId === attackerRefId
        ? attacker
        : refId === defenderRefId
          ? defender
          : null))
    : null;
  const sp = pkmn ? data.speciesMap[pkmn.speciesId] : undefined;

  const [blockedStatusWarning, setBlockedStatusWarning] = useState<{
    statusId: StatusAilmentId;
    reason: string;
  } | null>(null);
  const [hpInputDraft, setHpInputDraft] = useState<string>(
    pkmn ? String(pkmn.currentHp) : '0',
  );
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : false,
  );
  const isOpen = Boolean(refId && pkmn && sp);
  const {
    dialogRef,
    requestClose,
    handleCancel,
    handleClose,
  } = useModalDialog({
    open: isOpen,
    onClose,
  });

  useEffect(() => {
    setBlockedStatusWarning(null);
  }, [refId]);

  useEffect(() => {
    if (pkmn) {
      setHpInputDraft(String(pkmn.currentHp));
    }
  }, [pkmn?.currentHp, refId]);

  useEffect(() => {
    if (!refId || typeof window === 'undefined') return;
    const updateViewport = () => {
      setIsDesktop(window.innerWidth >= 768);
    };
    updateViewport();
    window.addEventListener('resize', updateViewport);
    return () => {
      window.removeEventListener('resize', updateViewport);
    };
  }, [refId]);

  if (!refId || !pkmn || !sp) {
    return null;
  }

  const resolvedMods = quickEditHelpers.resolveCombatantModifiersForRef(
    activeArena,
    refId,
    attackerRefId,
    defenderRefId,
  );
  const slotTransform = resolveCombatantTransform({
    battlefield: activeBattlefield,
    refId,
    attackerRefId,
    defenderRefId,
  });
  const tailwindActive = resolveCombatantTailwindActive({
    battlefield: activeBattlefield,
    targetRefId: refId,
    attackerRefId,
    defenderRefId,
    allySideIds: battleSides.allySideIds,
    foeSideIds: battleSides.foeSideIds,
  });
  const derived = calculateDerivedStats(
    pkmn,
    sp,
    activeDefenseMode,
    resolvedMods.modifiers,
    {
      weather: activeWeather,
      terrain: activeBattlefield.terrain,
      tailwindActive,
    },
  );
  const displaySpecies = pkmn.transformedState
    ? (data.speciesMap[pkmn.transformedState.copiedSpeciesId] ?? sp)
    : sp;
  const ownerBadge = resolveCombatantOwnerBadge({
    pkmn,
    refId,
    isLive,
    roomCombatants,
    npcRoster: activeNpcRoster,
    activeNpcTrainerId: activeArena.activeNpcTrainerId,
    localTrainerName: trainer.name.trim() || 'Allenatore',
    npcByPokemonId,
    roomCombatantByRefId,
  });
  const displayName = formatCombatantDisplayName(
    pkmn,
    ownerBadge.kind === 'npc',
  );
  const dynamaxExtraHp =
    typeof pkmn.dynamaxExtraHp === 'number' && pkmn.dynamaxExtraHp > 0
      ? Math.floor(pkmn.dynamaxExtraHp)
      : 0;
  const isLegacyDynamaxHp = Boolean(
    typeof pkmn.dynamaxExtraHp !== 'number' &&
      pkmn.currentHp > derived.maxHp &&
      (slotTransform?.kind === 'dynamax' || slotTransform?.kind === 'gigamax'),
  );
  const effectiveMaxHp =
    derived.maxHp +
    (isLegacyDynamaxHp ? (slotTransform?.dynamaxHpBonus ?? 0) : 0);
  const hpPct =
    effectiveMaxHp > 0
      ? Math.min(100, Math.max(0, Math.round((pkmn.currentHp / effectiveMaxHp) * 100)))
      : 0;

  const applyHpDelta = (delta: number) => {
    mutateCombatantPokemon(refId, (p) => ({
      ...p,
      currentHp: Math.max(0, Math.min(effectiveMaxHp, p.currentHp + delta)),
    }));
  };

  const commitNumericHp = (rawValue: string) => {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      setHpInputDraft(String(pkmn.currentHp));
      return;
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (!Number.isFinite(parsed)) {
      setHpInputDraft(String(pkmn.currentHp));
      return;
    }
    const clamped = Math.max(0, Math.min(effectiveMaxHp, parsed));
    setHpInputDraft(String(clamped));
    if (clamped !== pkmn.currentHp) {
      mutateCombatantPokemon(refId, (p) => ({
        ...p,
        currentHp: clamped,
      }));
    }
  };

  const handleFullHeal = () => {
    mutateCombatantPokemon(refId, {
      currentHp: derived.maxHp,
      currentWill: derived.maxWill,
      statuses: [],
      flinched: false,
    });
    setBlockedStatusWarning(null);
    logCombatEvent(
      'info',
      `💚 ${displayName}: Cura completa (${derived.maxHp} PS, ${derived.maxWill} PV, stati rimossi).`,
    );
  };

  const handleSetKo = () => {
    mutateCombatantPokemon(refId, (p) => ({
      ...p,
      currentHp: 0,
      ...(typeof p.dynamaxExtraHp === 'number' && p.dynamaxExtraHp > 0
        ? { dynamaxExtraHp: 0 }
        : {}),
    }));
    logCombatEvent('info', `💀 ${displayName} impostato a K.O. (0 PS) dal Master.`);
  };

  const handleAdjustWill = (delta: number) => {
    mutateCombatantPokemon(refId, (p) => ({
      ...p,
      currentWill: Math.max(0, Math.min(derived.maxWill, p.currentWill + delta)),
    }));
  };

  const handleToggleStatusChip = (statusId: StatusAilmentId) => {
    const alreadyActive = pkmn.statuses.some((s) => s.id === statusId);
    if (alreadyActive) {
      mutateCombatantPokemon(refId, (p) => ({
        ...p,
        statuses: p.statuses.filter((s) => s.id !== statusId),
      }));
      if (blockedStatusWarning?.statusId === statusId) {
        setBlockedStatusWarning(null);
      }
      logCombatEvent(
        'status',
        `${displayName}: rimosso stato ${STATUS_LABELS_IT[statusId]}.`,
      );
      return;
    }

    const res = inflictStatus(pkmn, sp, statusId, {
      terrain: activeBattlefield.terrain,
      weather: activeWeather,
      activeTransform: slotTransform,
    });
    if (res.blockedReason) {
      setBlockedStatusWarning({ statusId, reason: res.blockedReason });
      logCombatEvent('status', res.blockedReason);
      return;
    }

    setBlockedStatusWarning(null);
    const berry = applyHeldBerryCheck(res.updatedPokemon, sp);
    replaceCombatantPokemonByMode(isLive, refId, berry.pokemon);
    logCombatEvent(
      'status',
      `${displayName} affetto da ${STATUS_LABELS_IT[res.appliedId ?? statusId]}${
        res.immediateDamage > 0 ? ` (−${res.immediateDamage} PS)` : ''
      }.${berry.logText ? ` • ${berry.logText}` : ''}`,
    );
  };

  const handleForceBlockedStatus = (statusId: StatusAilmentId) => {
    const res = inflictStatus(pkmn, sp, statusId, {
      terrain: activeBattlefield.terrain,
      weather: activeWeather,
      activeTransform: slotTransform,
      masterOverride: true,
    });
    const nextPokemon = res.applied
      ? res.updatedPokemon
      : {
          ...pkmn,
          statuses: pkmn.statuses.some((s) => s.id === statusId)
            ? pkmn.statuses
            : [
                ...pkmn.statuses,
                { id: statusId, roundsElapsed: 0, treatmentSuccesses: 0 },
              ],
        };
    const berry = applyHeldBerryCheck(nextPokemon, sp);
    replaceCombatantPokemonByMode(isLive, refId, berry.pokemon);
    setBlockedStatusWarning(null);
    logCombatEvent(
      'status',
      `${displayName} affetto da ${STATUS_LABELS_IT[res.appliedId ?? statusId]} (Override Master)${
        res.immediateDamage > 0 ? ` (−${res.immediateDamage} PS)` : ''
      }.${berry.logText ? ` • ${berry.logText}` : ''}`,
    );
  };

  const handleToggleFlinch = () => {
    const nextFlinched = !pkmn.flinched;
    mutateCombatantPokemon(refId, (p) => ({
      ...p,
      flinched: nextFlinched,
    }));
    logCombatEvent(
      'status',
      nextFlinched
        ? `${displayName} è in Tentennamento.`
        : `${displayName}: rimosso Tentennamento.`,
    );
  };

  const handleStepStat = (key: keyof StatModifiers, delta: number) => {
    const currentVal = resolvedMods.modifiers[key] ?? 0;
    const { clamped } = quickEditHelpers.updateCombatantStatStage({
      refId,
      key,
      nextValue: currentVal + delta,
      ctx,
    });
    if (clamped !== currentVal) {
      const statInfo = QUICK_EDIT_STAT_KEYS.find((s) => s.key === key);
      logCombatEvent(
        'info',
        `${displayName}: ${statInfo?.fullLabel ?? key} ${clamped > 0 ? `+${clamped}` : clamped} (Override Master).`,
      );
    }
  };

  const handleResetStats = () => {
    quickEditHelpers.resetCombatantStatStages({ refId, ctx });
    logCombatEvent(
      'info',
      `🔄 Modificatori di ${displayName} azzerati dal Master.`,
    );
  };

  // Compute contextual desktop popover coordinates clamped inside viewport
  let desktopPopoverStyle: React.CSSProperties | undefined;
  if (isDesktop && typeof window !== 'undefined') {
    const popoverWidth = 432;
    const margin = 16;
    const maxPopoverHeight = Math.min(680, window.innerHeight - margin * 2);
    if (anchorRect) {
      const preferredLeft = anchorRect.right - popoverWidth;
      const clampedLeft = Math.min(
        Math.max(margin, preferredLeft),
        Math.max(margin, window.innerWidth - popoverWidth - margin),
      );
      const fitsBelow =
        anchorRect.bottom + 8 + maxPopoverHeight <= window.innerHeight - margin;
      const preferredTop = fitsBelow
        ? anchorRect.bottom + 8
        : Math.max(margin, window.innerHeight - maxPopoverHeight - margin);
      desktopPopoverStyle = {
        top: `${Math.round(preferredTop)}px`,
        left: `${Math.round(clampedLeft)}px`,
      };
    } else {
      desktopPopoverStyle = {
        top: `${margin}px`,
        left: `${Math.max(margin, Math.round((window.innerWidth - popoverWidth) / 2))}px`,
      };
    }
  }

  return (
    <dialog
      ref={dialogRef}
      role="dialog"
      aria-labelledby="quick-edit-sheet-title"
      style={desktopPopoverStyle}
      onCancel={handleCancel}
      onClose={handleClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) requestClose();
      }}
      className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85vh] w-full max-w-none overflow-hidden rounded-t-2xl rounded-b-none border-x-0 border-b-0 border-t-2 border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-0 text-[var(--pr-text)] shadow-2xl backdrop:bg-black/45 backdrop:backdrop-blur-[1px] md:inset-x-auto md:bottom-auto md:max-h-[calc(100vh-32px)] md:w-[432px] md:max-w-[432px] md:rounded-2xl md:border-2"
    >
      <div className="flex max-h-[85vh] flex-col overflow-hidden md:max-h-[calc(100vh-32px)]">
        {/* Mobile sheet drag handle */}
        <div className="flex justify-center pt-2 md:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-[var(--pr-border-strong)]" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[var(--pr-border)] bg-[var(--pr-surface-alt)]/80 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <PokemonSprite
              species={displaySpecies}
              typeChart={data.typeChart}
              size="sm"
            />
            <div className="min-w-0">
              <h2
                id="quick-edit-sheet-title"
                className="font-display truncate text-sm font-bold text-[var(--pr-text)]"
              >
                {displayName}
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-[var(--pr-text-muted)]">
                <span>
                  {ownerBadge.kind === 'npc'
                    ? `🎭 ${ownerBadge.label}`
                    : ownerBadge.kind === 'wild'
                      ? '🌿 Selvatico'
                      : `👤 ${ownerBadge.label}`}
                </span>
                <span>•</span>
                <span className="font-mono-num text-[var(--pr-text)]">
                  {pkmn.currentHp}/{effectiveMaxHp} PS
                </span>
                <span>•</span>
                <span className="font-mono-num text-[var(--pr-accent-violet)]">
                  {pkmn.currentWill}/{derived.maxWill} PV
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={requestClose}
            aria-label="Chiudi modifica rapida"
            className="pr-btn-compact inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="space-y-3.5 overflow-y-auto p-4 text-xs">
          {/* HP & PV Section */}
          <div className="pr-panel-inset space-y-2.5 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-[var(--pr-text)]">
                <HpHeartIcon
                  size={14}
                  className="text-[var(--pr-accent-crimson-text)]"
                />
                <span>Punti Salute (PS)</span>
                {dynamaxExtraHp > 0 && (
                  <span className="rounded bg-[var(--pr-accent-crimson)]/20 px-1 py-0.5 font-mono-num text-[10px] font-bold text-[var(--pr-accent-crimson-text)]">
                    +{dynamaxExtraHp} Max
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <label htmlFor="quick-edit-hp-input" className="sr-only">
                  PS attuali di {displayName}
                </label>
                <input
                  id="quick-edit-hp-input"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={effectiveMaxHp}
                  value={hpInputDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setHpInputDraft(val);
                    const parsed = Number.parseInt(val, 10);
                    if (Number.isFinite(parsed)) {
                      const clamped = Math.max(
                        0,
                        Math.min(effectiveMaxHp, parsed),
                      );
                      mutateCombatantPokemon(refId, (p) => ({
                        ...p,
                        currentHp: clamped,
                      }));
                    }
                  }}
                  onBlur={(e) => commitNumericHp(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      commitNumericHp(e.currentTarget.value);
                    }
                  }}
                  className="font-mono-num w-14 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-center text-xs font-bold text-[var(--pr-text)]"
                />
                <span className="font-mono-num text-[11px] font-semibold text-[var(--pr-text-muted)]">
                  / {effectiveMaxHp} PS
                </span>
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

            <div className="grid grid-cols-6 gap-1">
              {QUICK_EDIT_HP_STEPS.map((step) => (
                <button
                  key={`qe-hp-${step}`}
                  type="button"
                  onClick={() => applyHpDelta(step)}
                  aria-label={`${step > 0 ? `Aggiungi ${step}` : `Sottrai ${Math.abs(step)}`} PS`}
                  className={`pr-target-min font-mono-num rounded-md border px-1.5 py-1 text-xs font-bold transition-colors ${
                    step < 0
                      ? 'border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-accent-crimson)]/10 text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/20'
                      : 'border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/20'
                  }`}
                >
                  {step > 0 ? `+${step}` : `−${Math.abs(step)}`}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleFullHeal}
                  className="pr-target-min rounded-md border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25"
                >
                  Cura
                </button>
                <button
                  type="button"
                  onClick={handleSetKo}
                  className="pr-target-min rounded-md border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/15 px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/25"
                >
                  KO
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 font-mono-num text-[11px] font-bold text-[var(--pr-accent-violet)]">
                  <WillShieldIcon
                    size={12}
                    className="text-[var(--pr-accent-violet)]"
                  />
                  PV {pkmn.currentWill}/{derived.maxWill}
                </span>
                <button
                  type="button"
                  onClick={() => handleAdjustWill(-1)}
                  aria-label="Riduci PV di 1"
                  className="pr-btn-compact inline-flex h-6 w-7 items-center justify-center rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] font-mono-num text-xs font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  −1
                </button>
                <button
                  type="button"
                  onClick={() => handleAdjustWill(1)}
                  aria-label="Aumenta PV di 1"
                  className="pr-btn-compact inline-flex h-6 w-7 items-center justify-center rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] font-mono-num text-xs font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  +1
                </button>
              </div>
            </div>

            {(derived.pain.fainted || derived.pain.penalty > 0) && (
              <div className="flex items-center gap-1 text-[11px] font-semibold text-[var(--pr-accent-gold)]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{derived.pain.labelIt}</span>
              </div>
            )}
          </div>

          {/* Statuses Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-display text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Stati Alterati
              </span>
              <span className="text-[10px] text-[var(--pr-text-muted)]">
                Tocca per attivare o rimuovere
              </span>
            </div>

            {(pkmn.statuses.length > 0 || pkmn.flinched) && (
              <div className="flex flex-wrap gap-1.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-2">
                {pkmn.statuses.map((st) => {
                  const canRollRecovery = RECOVERY_ROLL_STATUSES.has(st.id);
                  return (
                    <div
                      key={`qe-active-${st.id}`}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-gold-text)]"
                    >
                      <StatusIcon status={st.id} size={12} />
                      <span>{STATUS_LABELS_IT[st.id]}</span>
                      {canRollRecovery && (
                        <button
                          type="button"
                          onClick={() => {
                            const rec = rollStatusRecovery(pkmn, st.id);
                            replaceCombatantPokemonByMode(
                              isLive,
                              refId,
                              rec.updatedPokemon,
                            );
                            logCombatEvent('status', rec.messageIt);
                          }}
                          title="Tira per curare/superare lo stato"
                          className="pr-btn-compact ml-0.5 rounded bg-[var(--pr-accent-gold)]/30 px-1.5 py-0.5 text-[10px] font-bold hover:bg-[var(--pr-accent-gold)]/45"
                        >
                          Tira
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          mutateCombatantPokemon(refId, (p) => ({
                            ...p,
                            statuses: p.statuses.filter((s) => s.id !== st.id),
                          }));
                          logCombatEvent(
                            'status',
                            `${displayName}: rimosso stato ${STATUS_LABELS_IT[st.id]}.`,
                          );
                        }}
                        aria-label={`Rimuovi ${STATUS_LABELS_IT[st.id]}`}
                        className="pr-btn-compact ml-0.5 rounded px-0.5 text-[var(--pr-accent-gold)] hover:text-[var(--pr-text)]"
                      >
                        ×
                      </button>
                    </div>
                  );
                })}
                {pkmn.flinched && (
                  <div className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-crimson-text)]">
                    <StatusIcon status="flinch" size={12} />
                    <span>Tentennamento</span>
                    <button
                      type="button"
                      onClick={() => {
                        mutateCombatantPokemon(refId, (p) => ({
                          ...p,
                          flinched: false,
                        }));
                        logCombatEvent(
                          'status',
                          `${displayName}: rimosso Tentennamento.`,
                        );
                      }}
                      aria-label="Rimuovi Tentennamento"
                      className="pr-btn-compact ml-0.5 rounded px-0.5 text-[var(--pr-accent-crimson-text)] hover:text-[var(--pr-text)]"
                    >
                      ×
                    </button>
                  </div>
                )}
              </div>
            )}

            {blockedStatusWarning && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-accent-gold)]/15 p-2.5 text-[11px] text-[var(--pr-text)]"
              >
                <div className="flex min-w-0 flex-1 items-start gap-1.5">
                  <ShieldAlert
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
                    aria-hidden="true"
                  />
                  <span>{blockedStatusWarning.reason}</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleForceBlockedStatus(blockedStatusWarning.statusId)
                  }
                  className="pr-target-min shrink-0 rounded-md border border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-on-gold)] hover:opacity-90"
                >
                  Forza (Master)
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {QUICK_EDIT_STATUS_OPTIONS.map((statusId) => {
                const active = pkmn.statuses.some((s) => s.id === statusId);
                return (
                  <button
                    key={`qe-chip-${statusId}`}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleToggleStatusChip(statusId)}
                    className={`pr-target-min inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-[var(--pr-accent-violet)] bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                    }`}
                  >
                    <StatusIcon status={statusId} size={12} />
                    <span>{STATUS_LABELS_IT[statusId]}</span>
                  </button>
                );
              })}
              <button
                type="button"
                aria-pressed={Boolean(pkmn.flinched)}
                onClick={handleToggleFlinch}
                className={`pr-target-min inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                  pkmn.flinched
                    ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson-text)]'
                    : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                }`}
              >
                <StatusIcon status="flinch" size={12} />
                <span>Tentennamento</span>
              </button>
            </div>
          </div>

          {/* Stat Stages Section */}
          <div className="space-y-2 border-t border-[var(--pr-border)] pt-3">
            <div className="flex items-center justify-between">
              <span className="font-display text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Stadi Statistiche (−3 / +3)
              </span>
              <button
                type="button"
                onClick={handleResetStats}
                className="pr-btn-compact inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] underline hover:text-[var(--pr-text)]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Azzera</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {QUICK_EDIT_STAT_KEYS.map(({ key, shortLabel, fullLabel }) => {
                const val = resolvedMods.modifiers[key] ?? 0;
                const ch = resolvedMods.channels[key];
                const hasDualChannel = Boolean(ch && ch.buff > 0 && ch.debuff > 0);
                return (
                  <div
                    key={`qe-stat-${key}`}
                    title={
                      hasDualChannel && ch
                        ? `${fullLabel}: Aumento ↑${ch.buff} e Riduzione ↓${ch.debuff} (netto ${val > 0 ? `+${val}` : val})`
                        : fullLabel
                    }
                    className="flex flex-col items-center rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-1.5 py-1.5"
                  >
                    <span className="text-[10px] font-bold tracking-wide text-[var(--pr-text-muted)]">
                      {shortLabel}
                    </span>
                    <div className="mt-1 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleStepStat(key, -1)}
                        disabled={val <= -3}
                        aria-label={`Riduci ${fullLabel}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded bg-[var(--pr-surface-alt)] text-xs font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
                      >
                        −
                      </button>
                      <span
                        className={`font-mono-num min-w-[1.5rem] text-center text-xs font-bold ${
                          val > 0
                            ? 'text-[var(--pr-accent-emerald)]'
                            : val < 0
                              ? 'text-[var(--pr-accent-crimson-text)]'
                              : 'text-[var(--pr-text-muted)]'
                        }`}
                      >
                        {val > 0 ? `+${val}` : val}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleStepStat(key, 1)}
                        disabled={val >= 3}
                        aria-label={`Aumenta ${fullLabel}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded bg-[var(--pr-surface-alt)] text-xs font-bold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
