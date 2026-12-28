import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import type {
  ArenaState,
  DetailedStatModifiers,
  StatModifiers,
} from '../../types';
import type { MasterUiCtx } from './masterUiTypes';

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
