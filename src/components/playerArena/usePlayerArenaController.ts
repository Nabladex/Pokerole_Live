import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useModalDialog } from '../ui/useModalDialog';
import {
  advanceTurn,
  calculateAccuracyPool,
  calculateDamagePool,
  canUseMoveAsPriorityReaction,
  canUserAdvanceTurn,
  canUserRespondToPendingReaction,
  detectMoveMultiHit,
  getAvailableTransformations,
  getDefenderShieldReduction,
  getEffectiveAvailableMoveIds,
  getNextActionNumberForEntry,
  resolveArenaTurnBannerState,
  resolveDynamicMoveBonus,
  resolveSpecialDamageFormula,
  sortTurnEntries,
} from '../../engine';
import { getHeldItemWarnings } from '../../engine/heldItems';
import { hasUsableItemStock } from '../../engine/items';
import type { MultiKoReplacementSlot } from '../../engine/multiBattle';
import {
  getLocalizedDynamaxMoveName,
  getLocalizedMoveName,
  useI18n,
} from '../../i18n';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import { buildAccuracyInput } from '../arena/helpers';
import type {
  CombatLogEntry,
  MoveData,
  PendingReactionPrompt,
  PokemonInstance,
} from '../../types';
import type {
  Side,
  Panel,
  PlayerBattleSlotInfo,
  PlayerArenaViewProps,
} from './types';
import {
  ENEMY_HIDDEN_DYNAMIC_MOVE_IDS,
  resolveEffectivePokemonTypes,
  resolveEffectiveMaxHpForPokemon,
  formatDisplayName,
  resolvePlayerViewOwnerBadge,
  getArenaReactionLabel,
  getSwitchPokemonLabel,
} from './helpers';

export function usePlayerArenaController(p: PlayerArenaViewProps) {
  const { lang, t } = useI18n();
  const [panel, setPanel] = useState<Panel>(null);
  const [teamSide, setTeamSide] = useState<Side>('attacker');
  const [bagTargetRefId, setBagTargetRefId] = useState<string>('');
  const [bagFeedbackState, setBagFeedbackState] = useState<{
    scopeKey: string;
    kind: 'success' | 'error' | 'info';
    message: string;
  } | null>(null);
  const [multiHitSelection, setMultiHitSelection] = useState<{
    key: string;
    count: number;
  } | null>(null);
  const [lastHandledReqKey, setLastHandledReqKey] = useState<string | null>(
    null,
  );
  const [hitExceptionsOpenScope, setHitExceptionsOpenScope] = useState<
    string | null
  >(null);
  const [playerMultiKoSelectionState, setPlayerMultiKoSelectionState] =
    useState<{ scopeKey: string; selections: Record<string, string> }>({
      scopeKey: '',
      selections: {},
    });
  const [lastAutoTeamKey, setLastAutoTeamKey] = useState<string | null>(null);
  const lastAutoFightKeyRef = useRef<string | null>(null);
  const inlineOutcomeRef = useRef<HTMLElement | null>(null);
  const pendingOutcomeScrollRef = useRef(false);
  const [outcomeScrollTick, setOutcomeScrollTick] = useState(0);
  const requestInlineOutcomeScroll = useCallback(() => {
    pendingOutcomeScrollRef.current = true;
    setOutcomeScrollTick((n) => n + 1);
  }, []);
  const [isAddingCaught, setIsAddingCaught] = useState(false);
  const addingCaughtRef = useRef(false);
  const [rolledMoveMeta, setRolledMoveMeta] = useState<{
    resultKey: string | null;
    moveLabel: string;
  }>({ resultKey: null, moveLabel: '' });
  const [historyOpen, setHistoryOpen] = useState(false);
  const openHistoryDialog = useCallback(() => setHistoryOpen(true), []);
  const handleCloseHistory = useCallback(() => setHistoryOpen(false), []);
  const {
    dialogRef: historyRef,
    requestClose: requestCloseHistory,
    handleCancel: handleHistoryCancel,
    handleClose: handleHistoryClose,
  } = useModalDialog({
    open: historyOpen,
    onClose: handleCloseHistory,
  });

  const handleAddCaughtClick = async () => {
    if (
      addingCaughtRef.current ||
      isAddingCaught ||
      !p.captureResult?.caughtPokemon
    ) {
      return;
    }
    addingCaughtRef.current = true;
    setIsAddingCaught(true);
    try {
      await Promise.resolve(p.onAddCaught());
    } finally {
      addingCaughtRef.current = false;
      setIsAddingCaught(false);
    }
  };

  const allSpecies = useMemo(
    () =>
      p.data.pokedex.length > 0
        ? p.data.pokedex
        : Object.values(p.data.speciesMap),
    [p.data.pokedex, p.data.speciesMap],
  );

  const isLiveNonMaster = Boolean(p.isLive && !p.isRoomMaster);
  const ownTeamRefIdSet = useMemo(
    () => new Set(p.ownTeam.map((it) => it.refId)),
    [p.ownTeam],
  );
  const isRefOwnedByLocalPlayer = useCallback(
    (refId: string | null | undefined): boolean =>
      Boolean(refId && ownTeamRefIdSet.has(refId)),
    [ownTeamRefIdSet],
  );
  const controlsAttacker = Boolean(
    !p.isLive || p.isRoomMaster || isRefOwnedByLocalPlayer(p.attackerRefId),
  );
  const isEnemyDetailsHiddenForRef = useCallback(
    (refId: string | null | undefined, pk?: PokemonInstance | null): boolean =>
      Boolean(
        p.hideEnemyDetails &&
          !p.isRoomMaster &&
          (pk || refId) &&
          !isRefOwnedByLocalPlayer(refId),
      ),
    [p.hideEnemyDetails, p.isRoomMaster, isRefOwnedByLocalPlayer],
  );
  const hideCombatBreakdownDetails = Boolean(
    !p.isRoomMaster &&
      (Boolean(p.hideEnemyDetails) ||
        Boolean(p.masterBattleOptions.hideMoveEffectiveness)),
  );

  const currentReqKey = p.pendingMasterRequest
    ? `${p.pendingMasterRequest.id}:${p.masterRequestFocusToken}`
    : null;
  if (p.pendingMasterRequest && currentReqKey !== lastHandledReqKey) {
    setLastHandledReqKey(currentReqKey);
    if (p.pendingMasterRequest.kind === 'switch_pokemon') {
      setTeamSide('attacker');
      setPanel('team');
    } else if (p.pendingMasterRequest.kind === 'arena_reaction') {
      setPanel(
        p.pendingMasterRequest.reaction === 'arena_action' ? 'fight' : 'actions',
      );
    }
  } else if (!currentReqKey && lastHandledReqKey !== null) {
    setLastHandledReqKey(null);
  }

  const isAttackerKo = Boolean(p.attacker && p.attacker.currentHp <= 0);
  const hasPivot = Boolean(p.pendingPivotSwitch);
  const ownsPivotSource = Boolean(
    hasPivot &&
      p.pendingPivotSwitch &&
      controlsAttacker &&
      isRefOwnedByLocalPlayer(p.pendingPivotSwitch.fromRefId),
  );
  const ownsKoAttacker = Boolean(
    isAttackerKo &&
      controlsAttacker &&
      isRefOwnedByLocalPlayer(p.attackerRefId),
  );

  const selectedMoveMaxHits = Math.max(
    1,
    p.selectedMove ? detectMoveMultiHit(p.selectedMove) : 1,
  );
  const multiHitKey = `${p.attackerRefId ?? ''}:${p.activeMoveId}`;
  const rawMultiHitCount =
    multiHitSelection?.key === multiHitKey
      ? multiHitSelection.count
      : selectedMoveMaxHits > 1
        ? selectedMoveMaxHits
        : 1;
  const multiHitCount = Math.max(
    1,
    Math.min(selectedMoveMaxHits, rawMultiHitCount),
  );
  const hitExceptionsScopeKey = `${p.arena.round}:${p.attackerRefId ?? ''}:${p.activeMoveId}:${
    p.accuracyResult
      ? `${p.accuracyResult.diceRoll.dice.join(',')}:${p.accuracyResult.netSuccesses}`
      : 'none'
  }`;
  const showHitExceptions = hitExceptionsOpenScope === hitExceptionsScopeKey;

  // Keep bag target pointing at a valid Pokémon in the player's own team
  const effectiveBagTargetRefId = useMemo(() => {
    if (
      bagTargetRefId &&
      p.ownTeam.some((it) => it.refId === bagTargetRefId)
    ) {
      return bagTargetRefId;
    }
    if (
      p.attackerRefId &&
      p.ownTeam.some((it) => it.refId === p.attackerRefId)
    ) {
      return p.attackerRefId;
    }
    return p.ownTeam[0]?.refId ?? '';
  }, [bagTargetRefId, p.ownTeam, p.attackerRefId]);
  const bagFeedbackScopeKey = `${p.arena.round}:${effectiveBagTargetRefId}`;
  const bagFeedback =
    effectiveBagTargetRefId &&
    bagFeedbackState?.scopeKey === bagFeedbackScopeKey
      ? {
          kind: bagFeedbackState.kind,
          message: bagFeedbackState.message,
        }
      : null;

  const togglePanel = (next: Exclude<Panel, null>) =>
    setPanel((cur) => (cur === next ? null : next));

  const hit = p.accuracyResult?.hit ?? false;
  const canApplyDamage =
    Boolean(p.damageResult) && hit && !p.damageApplied;
  const canApplyEffects =
    hit &&
    !p.effectsApplied &&
    (p.selectedMove?.category === 'Support' || p.damageApplied);
  const isSelectedMoveNeverMiss = Boolean(
    p.selectedMove?.neverMiss || p.arena.pendingReaction?.isNeverMiss,
  );
  const rawCanReact = Boolean(
    p.accuracyResult &&
      hit &&
      !p.damageApplied &&
      !p.reactionResult &&
      p.arena.pendingReaction?.status !== 'resolved',
  );

  const attackerTransform = p.battlefield.attackerTransform;
  const isAttackerDynamax =
    attackerTransform?.kind === 'dynamax' ||
    attackerTransform?.kind === 'gigamax';
  const isAttackerGigamax = attackerTransform?.kind === 'gigamax';

  const moves = useMemo(
    () =>
      p.attacker
        ? Array.from(
            new Set(getEffectiveAvailableMoveIds(p.attacker, attackerTransform)),
          )
        : [],
    [p.attacker, attackerTransform],
  );
  const knownMovesData = useMemo(
    () =>
      moves
        .map((id) => p.data.movesMap[id])
        .filter((m): m is MoveData => Boolean(m)),
    [moves, p.data.movesMap],
  );

  const availTransforms = useMemo(() => {
    if (p.isLive && !controlsAttacker) return null;
    if (!p.attacker || !p.attackerSpecies) return null;
    return getAvailableTransformations(
      p.trainer,
      p.attacker,
      p.attackerSpecies,
      knownMovesData,
      {
        currentTransform: attackerTransform,
        battlefield: p.battlefield,
        trainerId: (p.isLive ? p.roomPlayerId : undefined) ?? 'local-player',
        zMoveUsedToday: Boolean(p.trainer.zMoveUsedToday),
        allowFreeTransformations: p.masterBattleOptions.allowFreeTransformations,
        dynamaxSpotActive: p.masterBattleOptions.dynamaxSpotActive,
        allSpecies,
        itemsMap: p.data.itemsMap,
      },
    );
  }, [
    p.isLive,
    p.roomPlayerId,
    controlsAttacker,
    p.trainer,
    p.attacker,
    p.attackerSpecies,
    knownMovesData,
    attackerTransform,
    p.battlefield,
    p.masterBattleOptions.allowFreeTransformations,
    p.masterBattleOptions.dynamaxSpotActive,
    allSpecies,
    p.data.itemsMap,
  ]);

  const usableBagItems = useMemo(
    () =>
      p.data.items.filter(
        (it) =>
          it.inBattleUsable &&
          it.category !== 'pokeball' &&
          hasUsableItemStock(p.trainer, it.id),
      ),
    [p.data.items, p.trainer],
  );

  const selectedMoveWarnings = useMemo(() => {
    if (!p.attacker || !p.selectedMove) return [];
    return getHeldItemWarnings(p.attacker, p.selectedMove, p.data.itemsMap);
  }, [p.attacker, p.selectedMove, p.data.itemsMap]);

  const reactionMoveEntries = useMemo(() => {
    const entries: Array<{
      side: Side;
      ownerName: string;
      move: MoveData;
      priorityTag?: string;
      targetImmune?: boolean;
      immuneReason?: string;
    }> = [];
    const seen = new Set<string>();
    const addSide = (
      side: Side,
      refId: string | null,
      pk: PokemonInstance | null,
    ) => {
      if (!pk) return;
      if (isLiveNonMaster && !isRefOwnedByLocalPlayer(refId)) return;
      const ownSpecies =
        side === 'defender' ? p.defenderSpecies : p.attackerSpecies;
      const ownDerivedMaxHp =
        side === 'defender'
          ? p.defenderDerived?.maxHp
          : p.attackerDerived?.maxHp;
      const ownTransform =
        side === 'defender'
          ? p.battlefield.defenderTransform
          : p.battlefield.attackerTransform;
      const maxHp = resolveEffectiveMaxHpForPokemon(
        pk,
        ownSpecies,
        ownDerivedMaxHp,
        ownTransform,
      );
      const targetPk = side === 'defender' ? p.attacker : p.defender;
      const targetTransform =
        side === 'defender'
          ? p.battlefield.attackerTransform
          : p.battlefield.defenderTransform;
      const targetSpecies =
        side === 'defender' ? p.attackerSpecies : p.defenderSpecies;
      const targetTypes = resolveEffectivePokemonTypes(
        targetPk,
        targetSpecies,
        allSpecies,
        p.data.speciesMap,
        targetTransform,
      );
      for (const id of Array.from(new Set(pk.knownMoveIds ?? []))) {
        const mv = p.data.movesMap[id];
        if (!mv) continue;
        const pr = canUseMoveAsPriorityReaction(
          { ...pk, maxHp },
          mv,
          targetTypes,
        );
        const isNativeReaction = Boolean(mv.reaction || mv.lateReaction);
        const isAbilityReaction =
          pr.canReact || (pr.abilityId === 'burla' && pr.targetImmune);
        if (!isNativeReaction && !isAbilityReaction) continue;
        const key = `${side}:${mv.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        entries.push({
          side,
          ownerName: pk.nickname,
          move: mv,
          priorityTag:
            pr.abilityId === 'burla'
              ? t('playerArena.ability.prankster')
              : pr.abilityId === 'aliraffica'
                ? t('playerArena.ability.galeWings')
                : undefined,
          targetImmune: pr.targetImmune,
          immuneReason: pr.targetImmune
            ? lang === 'en'
              ? t('playerArena.pranksterDarkImmune')
              : (pr.reasonIt ?? t('playerArena.pranksterDarkImmune'))
            : undefined,
        });
      }
    };
    if (rawCanReact) {
      addSide('defender', p.defenderRefId, p.defender);
    }
    if (p.attacker && p.attackerRefId !== p.defenderRefId) {
      addSide('attacker', p.attackerRefId, p.attacker);
    }
    if (!rawCanReact && p.defender && p.defenderRefId !== p.attackerRefId) {
      addSide('defender', p.defenderRefId, p.defender);
    }
    return entries;
  }, [
    isLiveNonMaster,
    isRefOwnedByLocalPlayer,
    p.attacker,
    p.defender,
    p.attackerRefId,
    p.defenderRefId,
    p.attackerDerived?.maxHp,
    p.defenderDerived?.maxHp,
    p.attackerSpecies,
    p.defenderSpecies,
    p.battlefield.attackerTransform,
    p.battlefield.defenderTransform,
    p.data.movesMap,
    p.data.speciesMap,
    allSpecies,
    rawCanReact,
    lang,
    t,
  ]);

  const localDefenseMode = useGameStore((s) => s.defenseMode);
  const roomDefenseMode = useRoomStore((s) => s.roomDoc?.defenseMode);
  const activeDefenseMode =
    p.isLive && roomDefenseMode ? roomDefenseMode : localDefenseMode;

  const selectedMoveFormulaPills = useMemo(() => {
    if (panel !== 'fight' || !p.selectedMove || !p.attacker || !p.defender) {
      return [];
    }
    const isDefenderHidden = isEnemyDetailsHiddenForRef(
      p.defenderRefId,
      p.defender,
    );
    const pills: Array<{ kind: 'formula' | 'dynamic'; text: string }> = [];
    const special = resolveSpecialDamageFormula({
      move: p.selectedMove,
      attacker: p.attacker,
      defender: p.defender,
      defenderMaxHp: p.defenderDerived?.maxHp,
      defenderSpecies: p.defenderSpecies,
    });
    if (special) {
      const hidesTargetHp =
        isDefenderHidden &&
        (special.kind === 'fractional' ||
          special.kind === 'endeavor' ||
          special.kind === 'ohko');
      pills.push({
        kind: 'formula',
        text: hidesTargetHp
          ? t('playerArena.formula.hiddenTargetHp', {
              move: getLocalizedMoveName(p.selectedMove, lang),
            })
          : special.labelIt,
      });
    }
    if (p.attackerDerived && p.defenderDerived) {
      const dynamic = resolveDynamicMoveBonus({
        move: p.selectedMove,
        attacker: p.attacker,
        defender: p.defender,
        attackerSpecies: p.attackerSpecies,
        defenderSpecies: p.defenderSpecies,
        attackerDexterity: p.attackerDerived.effectiveDexterity,
        defenderDexterity: p.defenderDerived.effectiveDexterity,
        attackerModifiers: p.arena.attackerModifiers,
        defenderModifiers: p.arena.defenderModifiers,
        weather: p.activeWeather,
        itemsMap: p.data.itemsMap,
      });
      const hidesDynamicInfo =
        isDefenderHidden &&
        (ENEMY_HIDDEN_DYNAMIC_MOVE_IDS.has(p.selectedMove.id.toLowerCase()) ||
          dynamic.knockOffDefenderItem);
      if (
        !hidesDynamicInfo &&
        (dynamic.bonusDice !== 0 ||
          dynamic.notes.length > 0 ||
          dynamic.knockOffDefenderItem)
      ) {
        const desc =
          dynamic.notes.length > 0
            ? dynamic.notes.join(' • ')
            : `${dynamic.bonusDice > 0 ? `+${dynamic.bonusDice}` : dynamic.bonusDice} d6`;
        pills.push({ kind: 'dynamic', text: desc });
      }
    }
    return pills;
  }, [
    panel,
    p.selectedMove,
    p.attacker,
    p.defender,
    p.defenderRefId,
    isEnemyDetailsHiddenForRef,
    p.attackerSpecies,
    p.defenderSpecies,
    p.attackerDerived,
    p.defenderDerived,
    p.arena.attackerModifiers,
    p.arena.defenderModifiers,
    p.activeWeather,
    p.data.itemsMap,
    lang,
    t,
  ]);

  const effectiveAttackerActionNumber = useMemo(() => {
    const tracker = p.arena.turnTracker;
    if (tracker?.active && !tracker.freeplayPaused && p.attackerRefId) {
      const entry = tracker.entries.find((e) => e.refId === p.attackerRefId);
      if (entry) return getNextActionNumberForEntry(entry);
    }
    return p.arena.attackerActionNumber;
  }, [p.arena.turnTracker, p.attackerRefId, p.arena.attackerActionNumber]);

  const isDefenderDetailsHidden = isEnemyDetailsHiddenForRef(
    p.defenderRefId,
    p.defender,
  );

  const accuracyPreview = useMemo(() => {
    if (
      panel !== 'fight' ||
      !p.attacker ||
      !p.attackerSpecies ||
      !p.selectedMove
    ) {
      return null;
    }
    return calculateAccuracyPool(
      buildAccuracyInput({
        attacker: p.attacker,
        attackerSpecies: p.attackerSpecies,
        move: p.selectedMove,
        defender: isDefenderDetailsHidden ? undefined : p.defender,
        actionNumber: effectiveAttackerActionNumber,
        defenseMode: activeDefenseMode,
        battlefield: p.battlefield,
        weather: p.activeWeather,
        attackerRefId: p.attackerRefId,
        defenderRefId: isDefenderDetailsHidden ? null : p.defenderRefId,
        attackerModifiers: p.arena.attackerModifiers,
        ignoredPainSuccesses: p.attackerIgnoredPain,
        extraDice: p.extraDice,
      }),
    );
  }, [
    panel,
    p.attacker,
    p.attackerSpecies,
    p.selectedMove,
    isDefenderDetailsHidden,
    p.defender,
    effectiveAttackerActionNumber,
    activeDefenseMode,
    p.battlefield,
    p.activeWeather,
    p.attackerRefId,
    p.defenderRefId,
    p.arena.attackerModifiers,
    p.attackerIgnoredPain,
    p.extraDice,
  ]);

  const damagePreview = useMemo(() => {
    if (
      panel !== 'fight' ||
      hideCombatBreakdownDetails ||
      !p.attacker ||
      !p.attackerSpecies ||
      !p.defender ||
      !p.defenderSpecies ||
      !p.selectedMove ||
      p.selectedMove.category === 'Support'
    ) {
      return null;
    }
    return calculateDamagePool(
      {
        attacker: p.attacker,
        attackerSpecies: p.attackerSpecies,
        defender: p.defender,
        defenderSpecies: p.defenderSpecies,
        move: p.selectedMove,
        defenseMode: activeDefenseMode,
        isCriticalHit: p.accuracyResult?.isCriticalHit ?? false,
        attackerModifiers: p.arena.attackerModifiers,
        defenderModifiers: p.arena.defenderModifiers,
        ignoredPainSuccesses: p.attackerIgnoredPain,
        holdBackHalf: p.holdBackHalf,
        shieldReduction: p.shieldActive
          ? getDefenderShieldReduction(p.defender, p.data.movesMap)
          : 0,
        weather: p.activeWeather,
        terrain: p.battlefield.terrain,
        defenderScreens: p.battlefield.defenderScreens,
        attackerTransform: p.battlefield.attackerTransform,
        defenderTransform: p.battlefield.defenderTransform,
        useZMove:
          p.useZMoveNext && !p.battlefield.attackerTransform?.zMoveUsed,
        defenderCover: p.battlefield.defenderCover,
        envChallenge: p.battlefield.envChallenge,
        itemsMap: p.data.itemsMap,
      },
      p.data.typeChart,
    );
  }, [
    panel,
    hideCombatBreakdownDetails,
    p.attacker,
    p.attackerSpecies,
    p.defender,
    p.defenderSpecies,
    p.selectedMove,
    activeDefenseMode,
    p.accuracyResult?.isCriticalHit,
    p.arena.attackerModifiers,
    p.arena.defenderModifiers,
    p.attackerIgnoredPain,
    p.holdBackHalf,
    p.shieldActive,
    p.activeWeather,
    p.battlefield.terrain,
    p.battlefield.defenderScreens,
    p.battlefield.attackerTransform,
    p.battlefield.defenderTransform,
    p.battlefield.defenderCover,
    p.battlefield.envChallenge,
    p.useZMoveNext,
    p.data.itemsMap,
    p.data.movesMap,
    p.data.typeChart,
  ]);

  const accuracyResultKey = p.accuracyResult
    ? `${p.accuracyResult.summaryText}|${p.accuracyResult.netSuccesses}|${p.accuracyResult.diceRoll.dice.join(',')}`
    : null;
  const pendingReactionMoveLabel =
    p.arena.pendingReaction?.moveName ??
    p.arena.pendingReactions?.[0]?.moveName ??
    null;
  const currentSelectedMoveLabel = p.selectedMove
    ? isAttackerDynamax
      ? getLocalizedDynamaxMoveName(
          p.selectedMove.type,
          p.selectedMove.category,
          lang,
        )
      : getLocalizedMoveName(p.selectedMove, lang)
    : '';
  if (accuracyResultKey && rolledMoveMeta.resultKey !== accuracyResultKey) {
    setRolledMoveMeta({
      resultKey: accuracyResultKey,
      moveLabel: pendingReactionMoveLabel ?? currentSelectedMoveLabel,
    });
  } else if (!accuracyResultKey && rolledMoveMeta.resultKey !== null) {
    setRolledMoveMeta({ resultKey: null, moveLabel: '' });
  }

  const message = (() => {
    if (p.captureResult) return p.captureResult.summaryText;
    if (p.accuracyResult && p.attacker) {
      const moveLabel =
        pendingReactionMoveLabel ??
        (rolledMoveMeta.resultKey === accuracyResultKey
          ? rolledMoveMeta.moveLabel
          : currentSelectedMoveLabel);
      const base = moveLabel
        ? t('playerArena.message.usesMove', {
            pokemon: p.attacker.nickname,
            move: moveLabel,
          })
        : t('playerArena.message.attacks', {
            pokemon: p.attacker.nickname,
          });
      if (!hit) return t('playerArena.message.missed', { base });
      const crit = p.accuracyResult.isCriticalHit
        ? t('playerArena.message.criticalHit')
        : '';
      const succ =
        p.accuracyResult.netSuccesses === 1
          ? t('playerArena.message.successOne', {
              count: p.accuracyResult.netSuccesses,
            })
          : t('playerArena.message.successMany', {
              count: p.accuracyResult.netSuccesses,
            });
      const dmg = p.damageResult
        ? p.damageApplied
          ? t('playerArena.message.damageDealt', {
              damage: p.damageResult.finalDamage,
            })
          : t('playerArena.message.damagePending', {
              damage: p.damageResult.finalDamage,
            })
        : '';
      const react = p.reactionResult
        ? ` ${p.reactionResult.summaryText}`
        : '';
      return `${base} ${succ}${dmg}!${crit}${react}`;
    }
    const last: CombatLogEntry | undefined = p.arena.combatLog[0];
    if (last) return last.text;
    return t('playerArena.message.pickMovePrompt');
  })();

  const pain =
    p.attackerDerived && p.attacker
      ? Math.max(0, p.attackerDerived.pain.penalty - p.attackerIgnoredPain)
      : 0;

  const actionBtn =
    'font-display inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-2 text-sm font-extrabold tracking-wide transition-all';
  const menuBtn = (id: Exclude<Panel, null>, activeClasses: string) =>
    `${actionBtn} ${
      panel === id
        ? `${activeClasses} shadow-sm`
        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
    }`;

  const masterReq = p.pendingMasterRequest ?? null;
  const masterReqLabel = masterReq
    ? masterReq.kind === 'arena_reaction'
      ? getArenaReactionLabel(masterReq.reaction, lang)
      : getSwitchPokemonLabel(masterReq.action, lang)
    : '';

  const turnTracker = p.arena.turnTracker;
  const trickRoomActive = Boolean(
    p.trickRoomActive ?? p.battlefield.trickRoomActive,
  );

  const combatantByRefId = useMemo(() => {
    const map = new Map<string, PokemonInstance>();
    for (const g of p.groups) {
      for (const it of g.items) {
        map.set(it.refId, it.pokemon);
      }
    }
    if (p.attackerRefId && p.attacker) map.set(p.attackerRefId, p.attacker);
    if (p.defenderRefId && p.defender) map.set(p.defenderRefId, p.defender);
    return map;
  }, [p.groups, p.attackerRefId, p.attacker, p.defenderRefId, p.defender]);

  const attackerOwnerBadge = useMemo(
    () => resolvePlayerViewOwnerBadge(p.attackerRefId, p.groups, lang),
    [p.attackerRefId, p.groups, lang],
  );
  const defenderOwnerBadge = useMemo(
    () => resolvePlayerViewOwnerBadge(p.defenderRefId, p.groups, lang),
    [p.defenderRefId, p.groups, lang],
  );
  const attackerShortName = p.attacker
    ? formatDisplayName(p.attacker.nickname)
    : null;
  const defenderShortName = p.defender
    ? formatDisplayName(p.defender.nickname)
    : null;
  const attackerSlotLabel = attackerShortName
    ? t('playerArena.slot.attacker', {
        name: attackerShortName,
        owner: attackerOwnerBadge.label,
      })
    : t('playerArena.slot.attackerNone');
  const defenderSlotLabel = defenderShortName
    ? t('playerArena.slot.defender', {
        name: defenderShortName,
        owner: defenderOwnerBadge.label,
      })
    : t('playerArena.slot.defenderNone');

  const hpByRefId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const [refId, pk] of combatantByRefId.entries()) {
      map[refId] = pk.currentHp;
    }
    return map;
  }, [combatantByRefId]);

  const sortedTurnEntries = useMemo(
    () =>
      turnTracker?.active
        ? sortTurnEntries(turnTracker.entries, { trickRoomActive })
        : [],
    [turnTracker, trickRoomActive],
  );

  const activeTurnEntry = useMemo(
    () =>
      turnTracker?.active && turnTracker.activeTurnRefId
        ? (turnTracker.entries.find(
            (e) => e.refId === turnTracker.activeTurnRefId,
          ) ?? null)
        : null,
    [turnTracker],
  );

  const isLocalPlayersTurn = Boolean(
    turnTracker?.active &&
      activeTurnEntry &&
      (!p.isLive ||
        (Boolean(p.roomPlayerId) &&
          activeTurnEntry.ownerId === p.roomPlayerId)),
  );

  const canAdvanceTurn = Boolean(
    turnTracker?.active &&
      !turnTracker.freeplayPaused &&
      canUserAdvanceTurn({
        isLive: p.isLive,
        uiRole: 'player',
        isRoomMaster: Boolean(p.isRoomMaster),
        currentPlayerId: p.roomPlayerId ?? null,
        activeEntry: activeTurnEntry,
      }),
  );

  const nextTurnPreview = useMemo(() => {
    if (!turnTracker?.active) return null;
    return advanceTurn(turnTracker, hpByRefId, { trickRoomActive });
  }, [turnTracker, hpByRefId, trickRoomActive]);

  const nextTurnCombatantName = useMemo(() => {
    if (!nextTurnPreview?.nextActiveRefId) return null;
    return (
      sortedTurnEntries.find((e) => e.refId === nextTurnPreview.nextActiveRefId)
        ?.displayName ?? null
    );
  }, [nextTurnPreview, sortedTurnEntries]);

  const activeTurnPokemon = activeTurnEntry
    ? (combatantByRefId.get(activeTurnEntry.refId) ?? null)
    : null;
  const activeTurnIsFlinched = Boolean(activeTurnPokemon?.flinched);
  const activeTurnIsRecharging = Boolean(
    activeTurnEntry &&
      ((activeTurnEntry.refId === p.attackerRefId &&
        p.battlefield.attackerMustRecharge) ||
        (activeTurnEntry.refId === p.defenderRefId &&
          p.battlefield.defenderMustRecharge)),
  );
  const activeTurnBlockingLabel = [
    activeTurnIsFlinched ? t('playerArena.blocking.flinched') : null,
    activeTurnIsRecharging ? t('playerArena.blocking.recharging') : null,
  ]
    .filter(Boolean)
    .join(' / ');

  const slotByRefId = useMemo(() => {
    const map = new Map<string, PlayerBattleSlotInfo>();
    for (const s of p.combatantSlots ?? []) map.set(s.refId, s);
    return map;
  }, [p.combatantSlots]);

  const pendingReaction =
    p.arena.pendingReaction?.status === 'pending'
      ? p.arena.pendingReaction
      : null;
  const pendingDefenderPokemon = pendingReaction
    ? (combatantByRefId.get(pendingReaction.defenderRefId) ?? null)
    : null;
  const pendingDefenderReactionMoves = useMemo(() => {
    if (!pendingReaction || !pendingDefenderPokemon) return [];
    const defRefId = pendingReaction.defenderRefId;
    const defSpecies = p.data.speciesMap[pendingDefenderPokemon.speciesId];
    const defKnownMaxHp =
      slotByRefId.get(defRefId)?.maxHp ??
      (defRefId === p.defenderRefId
        ? p.defenderDerived?.maxHp
        : defRefId === p.attackerRefId
          ? p.attackerDerived?.maxHp
          : undefined);
    const defTransform =
      defRefId === p.defenderRefId
        ? p.battlefield.defenderTransform
        : defRefId === p.attackerRefId
          ? p.battlefield.attackerTransform
          : undefined;
    const maxHp = resolveEffectiveMaxHpForPokemon(
      pendingDefenderPokemon,
      defSpecies,
      defKnownMaxHp,
      defTransform,
    );
    const atkRefId = pendingReaction.attackerRefId;
    const pendingAttackerPokemon = combatantByRefId.get(atkRefId) ?? null;
    const pendingAttackerSpecies = pendingAttackerPokemon
      ? p.data.speciesMap[pendingAttackerPokemon.speciesId]
      : undefined;
    const atkTransform =
      atkRefId === p.attackerRefId
        ? p.battlefield.attackerTransform
        : atkRefId === p.defenderRefId
          ? p.battlefield.defenderTransform
          : undefined;
    const targetTypes = resolveEffectivePokemonTypes(
      pendingAttackerPokemon,
      pendingAttackerSpecies,
      allSpecies,
      p.data.speciesMap,
      atkTransform,
    );
    const results: Array<{
      move: MoveData;
      priorityTag?: string;
      targetImmune?: boolean;
      immuneReason?: string;
    }> = [];
    for (const id of Array.from(
      new Set(pendingDefenderPokemon.knownMoveIds ?? []),
    )) {
      const m = p.data.movesMap[id];
      if (!m) continue;
      const pr = canUseMoveAsPriorityReaction(
        { ...pendingDefenderPokemon, maxHp },
        m,
        targetTypes,
      );
      const isNative = Boolean(m.reaction || m.lateReaction);
      const isAbility =
        pr.canReact || (pr.abilityId === 'burla' && pr.targetImmune);
      if (!isNative && !isAbility) continue;
      results.push({
        move: m,
        priorityTag:
          pr.abilityId === 'burla'
            ? t('playerArena.ability.prankster')
            : pr.abilityId === 'aliraffica'
              ? t('playerArena.ability.galeWings')
              : undefined,
        targetImmune: pr.targetImmune,
        immuneReason: pr.targetImmune
          ? lang === 'en'
            ? t('playerArena.pranksterDarkImmune')
            : (pr.reasonIt ?? t('playerArena.pranksterDarkImmune'))
          : undefined,
      });
    }
    return results;
  }, [
    pendingDefenderPokemon,
    pendingReaction,
    combatantByRefId,
    slotByRefId,
    p.attackerRefId,
    p.defenderRefId,
    p.attackerDerived?.maxHp,
    p.defenderDerived?.maxHp,
    p.battlefield.attackerTransform,
    p.battlefield.defenderTransform,
    p.data.movesMap,
    p.data.speciesMap,
    allSpecies,
    lang,
    t,
  ]);

  // Blocco 2.4-D: Derivazioni Lotte Multiple 2v2 & Orde
  const isMultiBattle = Boolean(
    p.battleSides &&
      (p.battleSides.format !== '1v1' ||
        p.battleSides.allySideIds.length > 1 ||
        p.battleSides.foeSideIds.length > 1),
  );
  const foeSlots = useMemo(
    () => (p.combatantSlots ?? []).filter((s) => s.side === 'foe'),
    [p.combatantSlots],
  );
  const allySlots = useMemo(
    () => (p.combatantSlots ?? []).filter((s) => s.side === 'ally'),
    [p.combatantSlots],
  );
  const activeTargetIds = useMemo(
    () =>
      p.selectedTargetIds ??
      p.moveTargetResolution?.targetRefIds ??
      (p.defenderRefId ? [p.defenderRefId] : []),
    [p.selectedTargetIds, p.moveTargetResolution?.targetRefIds, p.defenderRefId],
  );
  const activeTargetIdSet = useMemo(
    () => new Set(activeTargetIds),
    [activeTargetIds],
  );
  const manualTargetIdSet = useMemo(
    () => new Set(p.manualTargetIds ?? []),
    [p.manualTargetIds],
  );
  const activeRedirections = p.activeRedirections ?? [];

  const isPromptDefenderNpcOrWild = useCallback(
    (prompt: PendingReactionPrompt): boolean => {
      if (prompt.defenderRefId.startsWith('wild:')) return true;
      const normOwner = prompt.defenderOwnerId?.trim();
      if (normOwner === 'wild' || normOwner === 'npc') return true;
      const pk = combatantByRefId.get(prompt.defenderRefId);
      if (pk?.isWild) return true;
      const group = p.groups.find((g) =>
        g.items.some((it) => it.refId === prompt.defenderRefId),
      );
      if (group) {
        return group.key.startsWith('npc:') || group.key === 'wild';
      }
      return !normOwner;
    },
    [combatantByRefId, p.groups],
  );

  const resolveOwnerLabelForBanner = useCallback(
    (ownerId?: string, refId?: string): string | null => {
      if (refId) {
        const group = p.groups.find((g) =>
          g.items.some((it) => it.refId === refId),
        );
        if (group) {
          return resolvePlayerViewOwnerBadge(refId, p.groups, lang).label;
        }
        if (refId.startsWith('wild:')) return t('playerArena.owner.wild');
      }
      const normOwner = ownerId?.trim();
      if (!normOwner) return null;
      if (normOwner === 'wild') return t('playerArena.owner.wild');
      if (normOwner === 'npc') return t('playerArena.owner.master');
      if (p.roomPlayerId && normOwner === p.roomPlayerId) {
        return p.trainer.name?.trim() || t('playerArena.owner.you');
      }
      const matchingSlot = (p.combatantSlots ?? []).find(
        (s) => s.ownerId === normOwner,
      );
      if (matchingSlot) {
        const group = p.groups.find((g) =>
          g.items.some((it) => it.refId === matchingSlot.refId),
        );
        if (group) {
          return resolvePlayerViewOwnerBadge(matchingSlot.refId, p.groups, lang)
            .label;
        }
      }
      return null;
    },
    [p.groups, p.roomPlayerId, p.trainer.name, p.combatantSlots, lang, t],
  );

  const allBatchReactions = useMemo<PendingReactionPrompt[]>(() => {
    if (p.pendingReactions && p.pendingReactions.length > 0) {
      return p.pendingReactions;
    }
    if (p.arena.pendingReactions && p.arena.pendingReactions.length > 0) {
      return p.arena.pendingReactions;
    }
    return pendingReaction ? [pendingReaction] : [];
  }, [p.pendingReactions, p.arena.pendingReactions, pendingReaction]);

  const evaluatedPendingReactions = useMemo(
    () =>
      allBatchReactions
        .filter((pr) => pr.status === 'pending')
        .map((prompt) => {
          const defenderOwnerName = resolveOwnerLabelForBanner(
            prompt.defenderOwnerId,
            prompt.defenderRefId,
          );
          const permission = canUserRespondToPendingReaction({
            prompt,
            isLive: p.isLive,
            isMaster: Boolean(p.isRoomMaster),
            localPlayerId: p.roomPlayerId,
            isDefenderNpcOrWild: isPromptDefenderNpcOrWild(prompt),
            defenderOwnerName,
          });
          return { prompt, permission };
        }),
    [
      allBatchReactions,
      p.isLive,
      p.isRoomMaster,
      p.roomPlayerId,
      isPromptDefenderNpcOrWild,
      resolveOwnerLabelForBanner,
    ],
  );

  const respondablePendingReactions = useMemo(
    () => evaluatedPendingReactions.filter((entry) => entry.permission.canRespond),
    [evaluatedPendingReactions],
  );

  const waitingPendingReactions = useMemo(
    () =>
      evaluatedPendingReactions.filter((entry) => !entry.permission.canRespond),
    [evaluatedPendingReactions],
  );

  const primaryWaitingReaction = waitingPendingReactions[0] ?? null;

  const controlsDefenderInLive = Boolean(
    !p.isLive ||
      p.isRoomMaster ||
      (p.defenderRefId &&
        p.ownTeam.some((it) => it.refId === p.defenderRefId)),
  );

  const canReact = Boolean(
    rawCanReact &&
      (evaluatedPendingReactions.length > 0
        ? respondablePendingReactions.length > 0
        : controlsDefenderInLive),
  );

  const hasParallelPendingReactionsToResolve = Boolean(
    p.onResolvePendingReactionById && evaluatedPendingReactions.length > 0,
  );
  const showGlobalReactionButtons =
    canReact && !hasParallelPendingReactionsToResolve;

  const hasParallelReactionSummary = useMemo(() => {
    if (allBatchReactions.length >= 2) return true;
    return false;
  }, [allBatchReactions]);

  const resolvedBatchReactionsCount = useMemo(
    () => allBatchReactions.filter((pr) => pr.status !== 'pending').length,
    [allBatchReactions],
  );

  const activeCombatantCount = useMemo(() => {
    if (p.combatantSlots && p.combatantSlots.length > 0) {
      return p.combatantSlots.length;
    }
    const refs = new Set<string>();
    if (p.attackerRefId) refs.add(p.attackerRefId);
    if (p.defenderRefId) refs.add(p.defenderRefId);
    if (turnTracker?.active) {
      for (const e of turnTracker.entries) refs.add(e.refId);
    }
    return refs.size;
  }, [p.combatantSlots, p.attackerRefId, p.defenderRefId, turnTracker]);

  const attackerOwnerIdForBanner = useMemo(() => {
    if (!p.attackerRefId) return null;
    const fromSlot = slotByRefId.get(p.attackerRefId)?.ownerId;
    if (fromSlot) return fromSlot;
    const fromTracker = turnTracker?.entries.find(
      (e) => e.refId === p.attackerRefId,
    )?.ownerId;
    if (fromTracker) return fromTracker;
    if (p.ownTeam.some((it) => it.refId === p.attackerRefId)) {
      return p.roomPlayerId ?? null;
    }
    if (p.attackerRefId.startsWith('wild:') || p.attacker?.isWild) {
      return 'wild';
    }
    return null;
  }, [
    p.attackerRefId,
    p.attacker?.isWild,
    p.ownTeam,
    p.roomPlayerId,
    slotByRefId,
    turnTracker,
  ]);

  const turnBanner = useMemo(
    () =>
      resolveArenaTurnBannerState({
        combatantCount: activeCombatantCount,
        turnTracker: turnTracker ?? {
          active: false,
          freeplayPaused: false,
          round: p.arena.round,
          activeTurnRefId: null,
          entries: [],
        },
        isLive: p.isLive,
        isMaster: Boolean(p.isRoomMaster),
        localPlayerId: p.roomPlayerId,
        pendingReaction: p.arena.pendingReaction,
        pendingReactions: allBatchReactions,
        resolveOwnerName: resolveOwnerLabelForBanner,
        isDefenderNpcOrWild: isPromptDefenderNpcOrWild,
        accuracyHit: hit && !(p.reactionResult?.succeeded ?? false),
        hitResolved: Boolean(p.hitResolved),
        attackerRefId: p.attackerRefId,
        attackerOwnerId: attackerOwnerIdForBanner,
        blockingStatusLabel: activeTurnBlockingLabel || null,
        shouldEndRound: Boolean(nextTurnPreview?.shouldEndRound),
        currentAttackerRefId: p.attackerRefId,
      }),
    [
      activeCombatantCount,
      turnTracker,
      p.arena.round,
      p.arena.pendingReaction,
      p.isLive,
      p.isRoomMaster,
      p.roomPlayerId,
      allBatchReactions,
      resolveOwnerLabelForBanner,
      isPromptDefenderNpcOrWild,
      hit,
      p.reactionResult?.succeeded,
      p.hitResolved,
      p.attackerRefId,
      attackerOwnerIdForBanner,
      activeTurnBlockingLabel,
      nextTurnPreview?.shouldEndRound,
    ],
  );

  const playerMultiKoSlots = useMemo<MultiKoReplacementSlot[]>(() => {
    if (!isMultiBattle) return [];
    const queue = p.multiKoQueue ?? [];
    if (p.isLive) {
      return queue.filter(
        (slot) =>
          slot.side === 'ally' &&
          p.ownTeam.some((it) => it.refId === slot.koRefId) &&
          slot.candidateRefIds.length > 0,
      );
    }
    return queue.filter(
      (slot) => slot.side === 'ally' && slot.candidateRefIds.length > 0,
    );
  }, [isMultiBattle, p.multiKoQueue, p.isLive, p.ownTeam]);

  const autoTeamKey =
    playerMultiKoSlots.length > 0
      ? null
      : ownsPivotSource
        ? `pivot:${p.pendingPivotSwitch!.fromRefId}:${p.pendingPivotSwitch!.moveNameIt}`
        : ownsKoAttacker && p.attackerRefId
          ? `ko:${p.attackerRefId}`
          : null;
  if (autoTeamKey && lastAutoTeamKey !== autoTeamKey) {
    setLastAutoTeamKey(autoTeamKey);
    setTeamSide('attacker');
    setPanel('team');
  } else if (!autoTeamKey && lastAutoTeamKey !== null) {
    setLastAutoTeamKey(null);
  }

  const playerMultiKoScopeKey = useMemo(
    () => playerMultiKoSlots.map((slot) => slot.koRefId).join('|'),
    [playerMultiKoSlots],
  );
  if (
    !playerMultiKoScopeKey &&
    (playerMultiKoSelectionState.scopeKey !== '' ||
      Object.keys(playerMultiKoSelectionState.selections).length > 0)
  ) {
    setPlayerMultiKoSelectionState({ scopeKey: '', selections: {} });
  }
  const playerMultiKoSelections = useMemo(
    () =>
      playerMultiKoScopeKey &&
      playerMultiKoSelectionState.scopeKey === playerMultiKoScopeKey
        ? playerMultiKoSelectionState.selections
        : {},
    [playerMultiKoScopeKey, playerMultiKoSelectionState],
  );

  const effectivePlayerMultiKoSelections = useMemo(() => {
    const result: Record<string, string> = {};
    const used = new Set<string>();
    // Pass 1: lock explicit valid user choices across all slots first
    for (const slot of playerMultiKoSlots) {
      const explicit = playerMultiKoSelections[slot.koRefId];
      if (explicit === '__none__') {
        result[slot.koRefId] = '__none__';
        continue;
      }
      if (
        explicit &&
        slot.candidateRefIds.includes(explicit) &&
        !used.has(explicit)
      ) {
        result[slot.koRefId] = explicit;
        used.add(explicit);
      }
    }
    // Pass 2: auto-assign remaining free candidates to undecided slots
    for (const slot of playerMultiKoSlots) {
      if (slot.koRefId in result) continue;
      const autoCand = slot.candidateRefIds.find((id) => !used.has(id));
      if (autoCand) {
        result[slot.koRefId] = autoCand;
        used.add(autoCand);
      } else {
        result[slot.koRefId] = '__none__';
      }
    }
    return result;
  }, [playerMultiKoSlots, playerMultiKoSelections]);

  const hasAnyPlayerMultiKoReplacement = playerMultiKoSlots.some((slot) => {
    const chosen = effectivePlayerMultiKoSelections[slot.koRefId];
    return Boolean(chosen && chosen !== '__none__');
  });

  const getDefenderReactionMovesForPrompt = (
    prompt: PendingReactionPrompt,
  ): Array<{
    move: MoveData;
    priorityTag?: string;
    targetImmune?: boolean;
    immuneReason?: string;
  }> => {
    const defMon = combatantByRefId.get(prompt.defenderRefId) ?? null;
    if (!defMon) return [];
    const defSpecies = p.data.speciesMap[defMon.speciesId];
    const defKnownMaxHp =
      slotByRefId.get(prompt.defenderRefId)?.maxHp ??
      (prompt.defenderRefId === p.defenderRefId
        ? p.defenderDerived?.maxHp
        : prompt.defenderRefId === p.attackerRefId
          ? p.attackerDerived?.maxHp
          : undefined);
    const defTransform =
      prompt.defenderRefId === p.defenderRefId
        ? p.battlefield.defenderTransform
        : prompt.defenderRefId === p.attackerRefId
          ? p.battlefield.attackerTransform
          : undefined;
    const maxHp = resolveEffectiveMaxHpForPokemon(
      defMon,
      defSpecies,
      defKnownMaxHp,
      defTransform,
    );
    const atkMon = combatantByRefId.get(prompt.attackerRefId) ?? null;
    const atkSp = atkMon ? p.data.speciesMap[atkMon.speciesId] : undefined;
    const atkTransform =
      prompt.attackerRefId === p.attackerRefId
        ? p.battlefield.attackerTransform
        : prompt.attackerRefId === p.defenderRefId
          ? p.battlefield.defenderTransform
          : undefined;
    const targetTypes = resolveEffectivePokemonTypes(
      atkMon,
      atkSp,
      allSpecies,
      p.data.speciesMap,
      atkTransform,
    );
    const results: Array<{
      move: MoveData;
      priorityTag?: string;
      targetImmune?: boolean;
      immuneReason?: string;
    }> = [];
    for (const id of Array.from(new Set(defMon.knownMoveIds ?? []))) {
      const m = p.data.movesMap[id];
      if (!m) continue;
      const pr = canUseMoveAsPriorityReaction(
        { ...defMon, maxHp },
        m,
        targetTypes,
      );
      const isNative = Boolean(m.reaction || m.lateReaction);
      const isAbility =
        pr.canReact || (pr.abilityId === 'burla' && pr.targetImmune);
      if (!isNative && !isAbility) continue;
      results.push({
        move: m,
        priorityTag:
          pr.abilityId === 'burla'
            ? t('playerArena.ability.prankster')
            : pr.abilityId === 'aliraffica'
              ? t('playerArena.ability.galeWings')
              : undefined,
        targetImmune: pr.targetImmune,
        immuneReason: pr.targetImmune
          ? lang === 'en'
            ? t('playerArena.pranksterDarkImmune')
            : (pr.reasonIt ?? t('playerArena.pranksterDarkImmune'))
          : undefined,
      });
    }
    return results;
  };

  const isLocalEmergencyPivot = Boolean(
    p.pendingEmergencyPivot &&
      (!p.isLive ||
        p.ownTeam.some(
          (it) =>
            it.refId === p.pendingEmergencyPivot!.fromRefId ||
            it.pokemon.instanceId === p.pendingEmergencyPivot!.pokemonId,
        )),
  );
  const emergencyPivotCandidates = useMemo(() => {
    const pivot = p.pendingEmergencyPivot;
    if (!pivot || !isLocalEmergencyPivot) return [];
    const matchingGroup = !p.isLive
      ? p.groups.find((g) =>
          g.items.some(
            (it) =>
              it.refId === pivot.fromRefId ||
              it.pokemon.instanceId === pivot.pokemonId,
          ),
        )
      : undefined;
    const source = matchingGroup ? matchingGroup.items : p.ownTeam;
    return source.filter(
      (it) =>
        it.refId !== pivot.fromRefId &&
        it.pokemon.instanceId !== pivot.pokemonId &&
        it.pokemon.currentHp > 0,
    );
  }, [p.pendingEmergencyPivot, p.isLive, p.groups, p.ownTeam, isLocalEmergencyPivot]);

  const isSupportOrZeroPowerMove = Boolean(
    !p.selectedMove ||
      p.selectedMove.category === 'Support' ||
      p.selectedMove.power === 0,
  );
  const isLocalTrainerTurn = Boolean(
    isLocalPlayersTurn && activeTurnEntry?.entityKind === 'trainer',
  );

  const autoFightKey =
    turnTracker?.active &&
    turnBanner.phase === 'active_turn' &&
    turnBanner.isMyControlledActor &&
    controlsAttacker &&
    !turnBanner.needsAttackerSync &&
    !isLocalTrainerTurn &&
    Boolean(p.attacker) &&
    !p.pendingMasterRequest &&
    !autoTeamKey &&
    !isAttackerKo &&
    !hasPivot &&
    playerMultiKoSlots.length === 0 &&
    !isLocalEmergencyPivot
      ? `${turnTracker.round}:${turnTracker.activeTurnRefId ?? turnBanner.actorRefId ?? p.attackerRefId ?? ''}`
      : null;
  const turnTrackerActive = Boolean(turnTracker?.active);
  useEffect(() => {
    if (autoFightKey && lastAutoFightKeyRef.current !== autoFightKey) {
      lastAutoFightKeyRef.current = autoFightKey;
      setPanel('fight');
    } else if (!turnTrackerActive && lastAutoFightKeyRef.current !== null) {
      lastAutoFightKeyRef.current = null;
    }
  }, [autoFightKey, turnTrackerActive]);

  useEffect(() => {
    if (!pendingOutcomeScrollRef.current) return;
    const el = inlineOutcomeRef.current;
    if (!el) return;
    pendingOutcomeScrollRef.current = false;
    if (typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [
    outcomeScrollTick,
    accuracyResultKey,
    p.hitResolved,
    p.reactionResult,
    showGlobalReactionButtons,
    hasParallelReactionSummary,
    primaryWaitingReaction,
    panel,
  ]);
  const attackerPendingTwoTurn =
    controlsAttacker && p.attacker
      ? (p.attacker.chargingMove ?? p.attacker.outOfRange ?? null)
      : null;
  const attackerIsOutOfRange = Boolean(
    controlsAttacker && p.attacker?.outOfRange,
  );
  const pendingEntryAbilities = p.pendingEntryAbilities ?? [];
  const moveRequiresTarget = (mv?: MoveData): boolean =>
    Boolean(mv && mv.target !== 'self' && mv.target !== 'battlefield');
  const hasValidTarget = isMultiBattle
    ? activeTargetIds.some((id) => {
        const mon = combatantByRefId.get(id);
        return Boolean(mon && mon.currentHp > 0);
      })
    : Boolean(p.defender && p.defender.currentHp > 0);


  return {
    panel,
    setPanel,
    teamSide,
    setTeamSide,
    setBagTargetRefId,
    setBagFeedbackState,
    setMultiHitSelection,
    setHitExceptionsOpenScope,
    setPlayerMultiKoSelectionState,
    isAddingCaught,
    setRolledMoveMeta,
    historyRef,
    historyOpen,
    openHistoryDialog,
    requestCloseHistory,
    handleHistoryCancel,
    handleHistoryClose,
    handleAddCaughtClick,
    allSpecies,
    isLiveNonMaster,
    isRefOwnedByLocalPlayer,
    controlsAttacker,
    isEnemyDetailsHiddenForRef,
    hideCombatBreakdownDetails,
    isAttackerKo,
    hasPivot,
    ownsPivotSource,
    ownsKoAttacker,
    selectedMoveMaxHits,
    multiHitKey,
    multiHitCount,
    hitExceptionsScopeKey,
    showHitExceptions,
    effectiveBagTargetRefId,
    bagFeedbackScopeKey,
    bagFeedback,
    togglePanel,
    hit,
    canApplyDamage,
    canApplyEffects,
    isSelectedMoveNeverMiss,
    attackerTransform,
    isAttackerDynamax,
    isAttackerGigamax,
    moves,
    availTransforms,
    usableBagItems,
    selectedMoveWarnings,
    reactionMoveEntries,
    selectedMoveFormulaPills,
    accuracyPreview,
    damagePreview,
    message,
    pain,
    menuBtn,
    masterReq,
    masterReqLabel,
    turnTracker,
    trickRoomActive,
    combatantByRefId,
    attackerOwnerBadge,
    defenderOwnerBadge,
    attackerShortName,
    defenderShortName,
    attackerSlotLabel,
    defenderSlotLabel,
    hpByRefId,
    sortedTurnEntries,
    activeTurnEntry,
    canAdvanceTurn,
    nextTurnPreview,
    nextTurnCombatantName,
    activeTurnBlockingLabel,
    pendingDefenderReactionMoves,
    isMultiBattle,
    foeSlots,
    allySlots,
    activeTargetIds,
    activeTargetIdSet,
    manualTargetIdSet,
    activeRedirections,
    allBatchReactions,
    evaluatedPendingReactions,
    primaryWaitingReaction,
    canReact,
    hasParallelPendingReactionsToResolve,
    showGlobalReactionButtons,
    hasParallelReactionSummary,
    resolvedBatchReactionsCount,
    turnBanner,
    playerMultiKoSlots,
    playerMultiKoScopeKey,
    effectivePlayerMultiKoSelections,
    hasAnyPlayerMultiKoReplacement,
    getDefenderReactionMovesForPrompt,
    isLocalEmergencyPivot,
    emergencyPivotCandidates,
    isSupportOrZeroPowerMove,
    isLocalTrainerTurn,
    attackerPendingTwoTurn,
    attackerIsOutOfRange,
    pendingEntryAbilities,
    moveRequiresTarget,
    hasValidTarget,
    inlineOutcomeRef,
    requestInlineOutcomeScroll,
  };
}

export type PlayerArenaCtx = ReturnType<typeof usePlayerArenaController>;
