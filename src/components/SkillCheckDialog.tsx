import { useId, useMemo, useRef, useState } from 'react';
import { CheckboxField } from './ui/CheckboxField';
import { StatusMessage } from './ui/StatusMessage';
import { useModalDialog } from './ui/useModalDialog';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Eye,
  EyeOff,
  Flag,
  Plus,
  Sparkles,
  Stethoscope,
  Swords,
  X,
} from 'lucide-react';
import {
  RANK_CONFIGS,
  TRAINER_SKILL_GROUPS,
  calculateDerivedStats,
  calculateTrainerDerivedStats,
  compareSkillCheckResults,
  evaluateMedicineCheck,
  normalizeTrainer,
  resolveOpposedSkillCheck,
  rollDicePool,
  rollPokemonSkillCheck,
  rollTrainerSkillCheck,
  skillCheckResultToOpposedContender,
  type OpposedContenderRoll,
  type OpposedSkillCheckResult,
  type SkillCheckResult,
} from '../engine';
import {
  compareLocalizedText,
  getLocalizedAttributeLabel,
  getLocalizedItemName,
  getLocalizedSkillLabel,
  getLocalizedStatusLabel,
  useI18n,
  type AppLanguage,
  type TranslationKey,
} from '../i18n';
import type { GameData } from '../hooks/useGameData';
import { buildRoomCombatants } from '../services/roomHelpers';
import {
  applyLocalMedicineTreatment,
  startLocalExtendedCheck,
  submitLocalExtendedCheckContribution,
} from '../store/actions/progressionActions';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  AttributeOrTraitKey,
  MasterSkillCheckRequest,
  PokemonInstance,
  PokemonSkillKey,
  SkillKey,
  TrainerSkillKey,
} from '../types';
import {
  ContestCategoryIcon,
  D6SuccessIcon,
  HpHeartIcon,
  StatusIcon,
  WillShieldIcon,
} from './icons';
import { DiceTray } from './DiceTray';
import {
  POKEMON_ATTR_LIST,
  POKEMON_PRESETS,
  POKEMON_SKILL_LIST,
  POKEMON_SKILL_SET,
  TRAINER_ATTR_LIST,
  TRAINER_SKILL_SET,
  buildSkillCheckPokemonRoster,
  computeOpposedSidePoolPreview,
  computePrefillTokenUpdate,
  computeStandardPoolPreview,
  getPokemonAttributeRating,
  groupRosterPokemonOptions,
  resolvePrefillSelection,
  rollCustomPoolSkillCheck,
  type OpposedSideState,
  type RosterPokemonOption,
  type StandardActorKind,
  type StandardSkillCheckResult,
  type TrainerAttrKey,
} from './skillCheckHelpers';
import {
  formatMedicineRollSummary,
  formatMedicineTreatmentFeedback,
} from './skillCheckMedicineFormat';

export interface SkillCheckPrefill {
  mode?: 'standard' | 'medicine';
  actorKind?: 'trainer' | 'pokemon';
  pokemonId?: string;
  attribute?: string;
  skill?: string;
}

interface SkillCheckDialogProps {
  open: boolean;
  onClose: () => void;
  data: GameData | null;
  masterRequest?: MasterSkillCheckRequest | null;
  masterRequestPending?: boolean;
  onCompleteMasterRequest?: (outcome: string) => void | Promise<void>;
  initialMode?: 'standard' | 'extended' | 'medicine';
  extendedPrefillToken?: number;
  prefillAttribute?: string;
  prefillSkill?: string;
  prefillActorKind?: 'trainer' | 'pokemon';
  prefillPokemonId?: string;
}

function clampInt(
  raw: string,
  min: number,
  max: number,
  fallback: number,
): number {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-') return fallback;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(parsed)));
}

function formatStatusLabels(
  statuses: PokemonInstance['statuses'] | undefined,
  lang: AppLanguage,
): string {
  if (!Array.isArray(statuses) || statuses.length === 0) return '';
  return statuses
    .map((s) => getLocalizedStatusLabel(s.id, lang))
    .filter(Boolean)
    .join(', ');
}

interface StandardHistoryEntry {
  id: string;
  result: StandardSkillCheckResult;
  hasSkill: boolean;
  isSecret: boolean;
  revealed: boolean;
}

interface OpposedHistoryEntry {
  id: string;
  result: OpposedSkillCheckResult;
  isSecret: boolean;
  revealed: boolean;
}

const TRAINER_SKILL_GROUP_KEYS = [
  'combat',
  'survival',
  'social',
  'knowledge',
] as const;

const TRAINER_PRESETS: Array<{
  labelKey: TranslationKey;
  attr: TrainerAttrKey;
  skill: TrainerSkillKey;
}> = [
  { labelKey: 'skillCheck.preset.trainer.explore', attr: 'insight', skill: 'alert' },
  { labelKey: 'skillCheck.preset.trainer.stealth', attr: 'dexterity', skill: 'stealth' },
  { labelKey: 'skillCheck.preset.trainer.survival', attr: 'insight', skill: 'nature' },
  { labelKey: 'skillCheck.preset.trainer.firstAid', attr: 'clever', skill: 'medicine' },
  { labelKey: 'skillCheck.preset.trainer.research', attr: 'clever', skill: 'science' },
  { labelKey: 'skillCheck.preset.trainer.crafting', attr: 'dexterity', skill: 'crafts' },
  { labelKey: 'skillCheck.preset.trainer.persuasion', attr: 'cute', skill: 'empathy' },
  { labelKey: 'skillCheck.preset.trainer.intimidate', attr: 'tough', skill: 'intimidate' },
];

const MASTER_SKILL_CHECK_PRESETS: Record<
  string,
  { attribute: AttributeOrTraitKey; skill?: SkillKey }
> = {
  alert: { attribute: 'insight', skill: 'alert' },
  athletic: { attribute: 'strength', skill: 'athletic' },
  stealth: { attribute: 'dexterity', skill: 'stealth' },
  nature: { attribute: 'insight', skill: 'nature' },
  will: { attribute: 'will' },
  throw: { attribute: 'dexterity', skill: 'throw' },
  medicine: { attribute: 'clever', skill: 'medicine' },
  empathy: { attribute: 'insight', skill: 'empathy' },
};

function toTrainerAttr(attr?: AttributeOrTraitKey): TrainerAttrKey {
  if (!attr || attr === 'special') return 'insight';
  return attr;
}

export function SkillCheckDialog({
  open,
  onClose: onCloseProp,
  data,
  masterRequest = null,
  masterRequestPending = false,
  onCompleteMasterRequest,
  initialMode = 'standard',
  extendedPrefillToken = 0,
  prefillAttribute,
  prefillSkill,
  prefillActorKind,
  prefillPokemonId,
}: SkillCheckDialogProps) {
  const { lang, dataOverlayVersion, t } = useI18n();
  const {
    dialogRef,
    requestClose: onClose,
    handleCancel,
    handleClose,
  } = useModalDialog({ open, onClose: onCloseProp });
  const titleId = useId();
  const secretToggleLabelId = useId();

  const rawTrainer = useGameStore((s) => s.trainer);
  const team = useGameStore((s) => s.team);
  const wildRoster = useGameStore((s) => s.wildRoster);
  const npcRoster = useGameStore((s) => s.npcRoster);
  const defenseMode = useGameStore((s) => s.defenseMode);
  const localExtendedCheck = useGameStore((s) => s.extendedCheck);
  const updateTrainer = useGameStore((s) => s.updateTrainer);
  const updatePokemon = useGameStore((s) => s.updatePokemon);
  const appendCombatLog = useGameStore((s) => s.appendCombatLog);

  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const roomRole = useRoomStore((s) => s.role);
  const hasRoomDoc = useRoomStore((s) => Boolean(s.roomDoc));
  const roomExtendedCheck = useRoomStore((s) => s.roomDoc?.extendedCheck);
  const roomDefenseMode = useRoomStore((s) => s.roomDoc?.defenseMode);
  const roomPlayers = useRoomStore((s) => s.roomDoc?.players);
  const roomWildRoster = useRoomStore((s) => s.roomDoc?.wildRoster);
  const roomNpcRoster = useRoomStore((s) => s.roomDoc?.npcRoster);
  const roomPlayerId = useRoomStore((s) => s.playerId);
  const appendRoomLog = useRoomStore((s) => s.appendRoomLog);
  const addRoomWild = useRoomStore((s) => s.addRoomWild);
  const saveRoomWildBatch = useRoomStore((s) => s.saveRoomWildBatch);
  const saveRoomNpcTrainer = useRoomStore((s) => s.saveRoomNpcTrainer);
  const applyRoomMedicineTreatment = useRoomStore(
    (s) => s.applyRoomMedicineTreatment,
  );
  const startRoomExtendedCheck = useRoomStore((s) => s.startRoomExtendedCheck);
  const submitRoomExtendedCheckContribution = useRoomStore(
    (s) => s.submitRoomExtendedCheckContribution,
  );

  const isRoomActive = Boolean(
    roomCode && (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const isLive = Boolean(isRoomActive && hasRoomDoc);
  const isMasterOrLocal = isRoomActive ? roomRole === 'master' : true;
  const activeExtendedCheck = isLive
    ? (roomExtendedCheck ?? null)
    : localExtendedCheck;
  const activeDefenseMode =
    isLive && roomDefenseMode ? roomDefenseMode : defenseMode;

  const trainer = useMemo(() => normalizeTrainer(rawTrainer), [rawTrainer]);
  const trainerDerived = useMemo(
    () => calculateTrainerDerivedStats(trainer, activeDefenseMode),
    [trainer, activeDefenseMode],
  );

  const unifiedPokemonOptions = useMemo(
    () =>
      buildSkillCheckPokemonRoster({
        isLive,
        isMasterOrLocal,
        roomPlayers,
        roomWildRoster,
        roomNpcRoster,
        roomPlayerId,
        localTeam: team,
        localWildRoster: wildRoster,
        localNpcRoster: npcRoster,
        labels: {
          team: t('skillCheck.roster.team'),
          wild: t('skillCheck.roster.wild'),
          npcFallback: t('skillCheck.roster.npcFallback'),
        },
      }),
    [
      isLive,
      isMasterOrLocal,
      roomPlayers,
      roomWildRoster,
      roomNpcRoster,
      roomPlayerId,
      team,
      wildRoster,
      npcRoster,
      t,
    ],
  );
  const groupedPokemonOptions = useMemo(
    () => groupRosterPokemonOptions(unifiedPokemonOptions),
    [unifiedPokemonOptions],
  );
  const opposedPokemonOptions = unifiedPokemonOptions;

  const [dialogView, setDialogView] = useState<'skill' | 'medicine'>(
    initialMode === 'medicine' ? 'medicine' : 'skill',
  );
  const [checkMode, setCheckMode] = useState<'standard' | 'opposed'>('standard');
  const [actorKind, setActorKind] = useState<StandardActorKind>(() =>
    prefillActorKind === 'pokemon' && unifiedPokemonOptions.length > 0
      ? 'pokemon'
      : 'trainer',
  );
  const [selectedPokemonId, setSelectedPokemonId] = useState<string>(() => {
    if (
      prefillPokemonId &&
      unifiedPokemonOptions.some((o) => o.pokemon.instanceId === prefillPokemonId)
    ) {
      return prefillPokemonId;
    }
    return unifiedPokemonOptions[0]?.pokemon.instanceId ?? '';
  });
  const [customPoolLabel, setCustomPoolLabel] = useState<string>('');
  const [customPoolDice, setCustomPoolDice] = useState<number>(4);
  const [customPoolDiceDraft, setCustomPoolDiceDraft] = useState<string>('4');
  const [customPoolBonus, setCustomPoolBonus] = useState<number>(0);
  const [customPoolBonusDraft, setCustomPoolBonusDraft] = useState<string>('0');
  const [secretRoll, setSecretRoll] = useState<boolean>(false);
  const revealedRollIdsRef = useRef<Set<string>>(new Set());
  const [trainerAttr, setTrainerAttr] = useState<TrainerAttrKey>(
    () => resolvePrefillSelection(prefillAttribute, prefillSkill).trainerAttr,
  );
  const [trainerSkill, setTrainerSkill] = useState<string>(
    () => resolvePrefillSelection(prefillAttribute, prefillSkill).trainerSkill,
  );
  const [pokemonAttr, setPokemonAttr] = useState<AttributeOrTraitKey>(
    () => resolvePrefillSelection(prefillAttribute, prefillSkill).pokemonAttr,
  );
  const [pokemonSkill, setPokemonSkill] = useState<PokemonSkillKey | 'none'>(
    () => resolvePrefillSelection(prefillAttribute, prefillSkill).pokemonSkill,
  );
  const [extraDice, setExtraDice] = useState<number>(0);
  const [extraDiceDraft, setExtraDiceDraft] = useState<string>('0');
  const [difficulty, setDifficulty] = useState<number>(1);
  const [difficultyDraft, setDifficultyDraft] = useState<string>('1');
  const [contextLabel, setContextLabel] = useState<string>('');
  const [spendWill, setSpendWill] = useState<boolean>(false);
  const [ignoredPainSuccesses, setIgnoredPainSuccesses] = useState<number>(0);
  const [history, setHistory] = useState<StandardHistoryEntry[]>([]);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const submittingRef = useRef<boolean>(false);

  // Extended Check state
  const [attachToExtended, setAttachToExtended] = useState<boolean>(
    initialMode === 'extended',
  );
  const [latestRollId, setLatestRollId] = useState<string | null>(null);
  const [submittedRollIds, setSubmittedRollIds] = useState<Record<string, number>>(
    {},
  );
  const [extendedFeedback, setExtendedFeedback] = useState<string | null>(null);
  const [newExtTitle, setNewExtTitle] = useState<string>('');
  const [newExtTarget, setNewExtTarget] = useState<number>(5);
  const [newExtTargetDraft, setNewExtTargetDraft] = useState<string>('5');
  const [newExtMaxRounds, setNewExtMaxRounds] = useState<string>('');
  const [newExtAttr, setNewExtAttr] = useState<string>('');
  const [newExtSkill, setNewExtSkill] = useState<string>('');
  const [prevExtToken, setPrevExtToken] = useState<number>(extendedPrefillToken);
  // Medicine guided mode state
  const [medicineTargetKey, setMedicineTargetKey] = useState<string>('');

  if (extendedPrefillToken !== prevExtToken) {
    setPrevExtToken(extendedPrefillToken);
    const next = computePrefillTokenUpdate({
      initialMode,
      hasMasterRequest: Boolean(masterRequest),
      prefillAttribute,
      prefillSkill,
      prefillActorKind,
      prefillPokemonId,
    });
    setDialogView(next.dialogView);
    setCheckMode(next.checkMode);
    setAttachToExtended(next.attachToExtended);
    if (next.clearExtendedFeedback) {
      setExtendedFeedback(null);
    }
    if (next.actorKind) {
      setActorKind(
        next.actorKind === 'pokemon' && unifiedPokemonOptions.length > 0
          ? 'pokemon'
          : 'trainer',
      );
    }
    if (
      next.pokemonId &&
      unifiedPokemonOptions.some((o) => o.pokemon.instanceId === next.pokemonId)
    ) {
      setSelectedPokemonId(next.pokemonId);
    }
    if (next.dialogView === 'medicine') {
      setMedicineTargetKey('');
    }
    if (next.selection) {
      setTrainerAttr(next.selection.trainerAttr);
      setPokemonAttr(next.selection.pokemonAttr);
      setTrainerSkill(next.selection.trainerSkill);
      setPokemonSkill(next.selection.pokemonSkill);
    }
  }

  const [medicineMode, setMedicineMode] = useState<'lethal' | 'status' | 'hp'>(
    'hp',
  );
  const [medicineItemId, setMedicineItemId] = useState<string>('');
  const [medicineBonusDice, setMedicineBonusDice] = useState<number>(0);
  const [medicineBonusDiceDraft, setMedicineBonusDiceDraft] =
    useState<string>('0');
  const [medicineDifficulty, setMedicineDifficulty] = useState<number>(1);
  const [medicineDifficultyDraft, setMedicineDifficultyDraft] =
    useState<string>('1');
  const [medicineOverride, setMedicineOverride] = useState<boolean>(false);
  const [medicineBusy, setMedicineBusy] = useState<boolean>(false);
  const medicineBusyRef = useRef<boolean>(false);
  const [medicineRoll, setMedicineRoll] = useState<ReturnType<
    typeof evaluateMedicineCheck
  > | null>(null);
  const [medicineResultMsg, setMedicineResultMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [sideA, setSideA] = useState<OpposedSideState>(() => ({
    source: 'trainer',
    pokemonKey: '',
    trainerAttr: 'strength',
    trainerSkill: 'athletic',
    pokemonAttr: 'strength',
    pokemonSkill: 'athletic',
    extraDice: 0,
    extraDiceDraft: '0',
    spendWill: false,
    customName: t('skillCheck.opposed.sideA'),
    customPool: 4,
    customPoolDraft: '4',
    customBonusSuccesses: 0,
    customBonusSuccessesDraft: '0',
  }));

  const [sideB, setSideB] = useState<OpposedSideState>(() => ({
    source: 'custom',
    pokemonKey: '',
    trainerAttr: 'insight',
    trainerSkill: 'alert',
    pokemonAttr: 'dexterity',
    pokemonSkill: 'stealth',
    extraDice: 0,
    extraDiceDraft: '0',
    spendWill: false,
    customName: t('skillCheck.opposed.defaultSideB'),
    customPool: 4,
    customPoolDraft: '4',
    customBonusSuccesses: 0,
    customBonusSuccessesDraft: '0',
  }));

  const [opposedHistory, setOpposedHistory] = useState<OpposedHistoryEntry[]>(
    [],
  );

  const effectiveActorKind: StandardActorKind =
    !isMasterOrLocal && actorKind === 'custom' ? 'trainer' : actorKind;
  const effectiveSecretRoll = isMasterOrLocal && secretRoll;

  const selectedPokemonOption = useMemo(
    () =>
      unifiedPokemonOptions.find(
        (o) => o.pokemon.instanceId === selectedPokemonId,
      ) ??
      unifiedPokemonOptions[0] ??
      null,
    [unifiedPokemonOptions, selectedPokemonId],
  );
  const selectedPokemon = selectedPokemonOption?.pokemon ?? null;

  const selectedPokemonDerived = useMemo(() => {
    if (!selectedPokemon || !data) return null;
    const sp = data.speciesMap[selectedPokemon.speciesId];
    if (!sp) return null;
    return calculateDerivedStats(selectedPokemon, sp, activeDefenseMode);
  }, [selectedPokemon, data, activeDefenseMode]);

  const activeAttr =
    effectiveActorKind === 'trainer' ? trainerAttr : pokemonAttr;
  const isPainImmuneAttr =
    effectiveActorKind === 'custom' ||
    activeAttr === 'vitality' ||
    activeAttr === 'will';
  const activePainPenalty =
    effectiveActorKind === 'custom'
      ? 0
      : effectiveActorKind === 'trainer'
        ? trainerDerived.pain.penalty
        : (selectedPokemonDerived?.pain.penalty ?? 0);
  const maxIgnorablePain = isPainImmuneAttr
    ? 0
    : Math.min(3, activePainPenalty);
  const effectiveIgnoredPain = Math.max(
    0,
    Math.min(ignoredPainSuccesses, maxIgnorablePain),
  );
  const netPainPenalty = isPainImmuneAttr
    ? 0
    : Math.max(0, activePainPenalty - effectiveIgnoredPain);
  const activeCurWill =
    effectiveActorKind === 'custom'
      ? 0
      : effectiveActorKind === 'trainer'
        ? (trainer.currentWill ?? trainerDerived.maxWill)
        : (selectedPokemon?.currentWill ?? 0);
  const canEditStandardActorWill =
    effectiveActorKind === 'trainer' ||
    (effectiveActorKind === 'pokemon' &&
      Boolean(selectedPokemonOption?.isLocallyEditable));
  const plannedWillCost = !canEditStandardActorWill
    ? 0
    : (spendWill ? 1 : 0) + effectiveIgnoredPain;
  const hasInsufficientWill =
    plannedWillCost > 0 && activeCurWill < plannedWillCost;

  if (!canEditStandardActorWill && (spendWill || ignoredPainSuccesses > 0)) {
    setSpendWill(false);
    setIgnoredPainSuccesses(0);
  } else if (ignoredPainSuccesses > maxIgnorablePain) {
    setIgnoredPainSuccesses(maxIgnorablePain);
  }

  const [lastPrefilledReqId, setLastPrefilledReqId] = useState<string | null>(
    null,
  );

  if (open && masterRequest && lastPrefilledReqId !== masterRequest.id) {
    setLastPrefilledReqId(masterRequest.id);

    const preset = masterRequest.presetId
      ? MASTER_SKILL_CHECK_PRESETS[masterRequest.presetId]
      : undefined;
    const resolvedAttr: AttributeOrTraitKey =
      masterRequest.attribute ?? preset?.attribute ?? 'insight';
    const resolvedSkill: SkillKey | undefined =
      masterRequest.skill ?? preset?.skill;
    const mod = Math.max(-5, Math.min(5, Math.trunc(masterRequest.modifier ?? 0)));
    const effectiveSubject: 'trainer' | 'pokemon' =
      masterRequest.subject === 'pokemon' && unifiedPokemonOptions.length > 0
        ? 'pokemon'
        : 'trainer';
    const nextTrainerAttr = toTrainerAttr(resolvedAttr);
    const nextTrainerSkill =
      resolvedSkill && TRAINER_SKILL_SET.has(resolvedSkill)
        ? resolvedSkill
        : 'none';
    const nextPokemonSkill: PokemonSkillKey | 'none' =
      resolvedSkill && POKEMON_SKILL_SET.has(resolvedSkill)
        ? (resolvedSkill as PokemonSkillKey)
        : 'none';

    setActorKind(effectiveSubject);
    const firstRosterPokemon =
      unifiedPokemonOptions.find((o) => o.isLocalOwned)?.pokemon ??
      unifiedPokemonOptions[0]?.pokemon;
    if (effectiveSubject === 'pokemon' && firstRosterPokemon) {
      setSelectedPokemonId((prev) =>
        unifiedPokemonOptions.some((o) => o.pokemon.instanceId === prev)
          ? prev
          : firstRosterPokemon.instanceId,
      );
    }
    setTrainerAttr(nextTrainerAttr);
    setTrainerSkill(nextTrainerSkill);
    setPokemonAttr(resolvedAttr);
    setPokemonSkill(nextPokemonSkill);
    setExtraDice(mod);
    setExtraDiceDraft(String(mod));
    setDifficulty(1);
    setDifficultyDraft('1');
    setContextLabel(masterRequest.reason.trim());
    setSpendWill(false);
    setIgnoredPainSuccesses(0);
    setDialogView('skill');

    if (masterRequest.opposed) {
      setCheckMode('opposed');
      const localPkmnOpt =
        opposedPokemonOptions.find((o) => o.isLocalOwned) ??
        opposedPokemonOptions[0];
      setSideA((prev) => ({
        ...prev,
        source:
          effectiveSubject === 'pokemon' && opposedPokemonOptions.length > 0
            ? 'pokemon'
            : 'trainer',
        pokemonKey: localPkmnOpt?.key ?? prev.pokemonKey,
        trainerAttr: nextTrainerAttr,
        trainerSkill: nextTrainerSkill,
        pokemonAttr: resolvedAttr,
        pokemonSkill: nextPokemonSkill,
        extraDice: mod,
        extraDiceDraft: String(mod),
        spendWill: false,
      }));
      setSideB((prev) => ({
        ...prev,
        source: 'custom',
        customName:
          masterRequest.opposedLabel?.trim() ||
          t('skillCheck.opposed.defaultMasterOpponent'),
        spendWill: false,
      }));
    } else {
      setCheckMode('standard');
    }
  }

  const publishCheckSummary = (summaryText: string) => {
    if (isLive) {
      void appendRoomLog('check', summaryText);
    } else {
      appendCombatLog('check', summaryText);
    }
  };

  const deductPokemonWill = (
    entries: ReadonlyArray<{ option: RosterPokemonOption; cost: number }>,
  ) => {
    const costByInstanceId = new Map<
      string,
      { option: RosterPokemonOption; cost: number }
    >();
    for (const entry of entries) {
      if (!entry.option.isLocallyEditable || entry.cost <= 0) continue;
      const instanceId = entry.option.pokemon.instanceId;
      const prev = costByInstanceId.get(instanceId);
      if (prev) {
        prev.cost += entry.cost;
      } else {
        costByInstanceId.set(instanceId, {
          option: entry.option,
          cost: entry.cost,
        });
      }
    }
    if (costByInstanceId.size === 0) return;

    if (!isLive) {
      for (const [pokemonId, { cost }] of costByInstanceId.entries()) {
        updatePokemon(pokemonId, (p) => ({
          ...p,
          currentWill: Math.max(0, p.currentWill - cost),
        }));
      }
      return;
    }

    const wildUpdates: PokemonInstance[] = [];
    const npcCostsByTrainerId = new Map<string, Map<string, number>>();

    for (const [pokemonId, { option, cost }] of costByInstanceId.entries()) {
      if (option.source === 'team') {
        updatePokemon(pokemonId, (p) => ({
          ...p,
          currentWill: Math.max(0, p.currentWill - cost),
        }));
      } else if (option.source === 'wild') {
        const baseWild =
          (roomWildRoster ?? []).find((w) => w.instanceId === pokemonId) ??
          option.pokemon;
        wildUpdates.push({
          ...baseWild,
          currentWill: Math.max(0, baseWild.currentWill - cost),
        });
      } else if (option.source === 'npc') {
        const npcId = option.npcId;
        if (!npcId) continue;
        let pkmnCosts = npcCostsByTrainerId.get(npcId);
        if (!pkmnCosts) {
          pkmnCosts = new Map<string, number>();
          npcCostsByTrainerId.set(npcId, pkmnCosts);
        }
        pkmnCosts.set(pokemonId, (pkmnCosts.get(pokemonId) ?? 0) + cost);
      }
    }

    if (wildUpdates.length === 1 && wildUpdates[0]) {
      void addRoomWild(wildUpdates[0]);
    } else if (wildUpdates.length > 1) {
      void saveRoomWildBatch(wildUpdates);
    }

    for (const [npcId, pkmnCosts] of npcCostsByTrainerId.entries()) {
      const npc = (roomNpcRoster ?? []).find((n) => n.id === npcId);
      if (!npc) continue;
      const updatedNpc = {
        ...npc,
        team: (npc.team ?? []).map((pkmn) => {
          const cost = pkmnCosts.get(pkmn.instanceId);
          if (!cost) return pkmn;
          return {
            ...pkmn,
            currentWill: Math.max(0, pkmn.currentWill - cost),
          };
        }),
      };
      void saveRoomNpcTrainer(updatedNpc);
    }
  };

  const handleRevealStandardRoll = (rollId: string) => {
    if (revealedRollIdsRef.current.has(rollId)) return;
    const entry = history.find((item) => item.id === rollId);
    if (!entry || !entry.isSecret || entry.revealed) return;
    revealedRollIdsRef.current.add(rollId);
    publishCheckSummary(entry.result.summaryText);
    setHistory((prev) =>
      prev.map((item) =>
        item.id === rollId ? { ...item, revealed: true } : item,
      ),
    );
  };

  const handleRevealOpposedRoll = (rollId: string) => {
    if (revealedRollIdsRef.current.has(rollId)) return;
    const entry = opposedHistory.find((item) => item.id === rollId);
    if (!entry || !entry.isSecret || entry.revealed) return;
    revealedRollIdsRef.current.add(rollId);
    publishCheckSummary(entry.result.summaryText);
    setOpposedHistory((prev) =>
      prev.map((item) =>
        item.id === rollId ? { ...item, revealed: true } : item,
      ),
    );
  };

  const handleRoll = async () => {
    if (submittingRef.current) return;
    let result: StandardSkillCheckResult | null = null;
    const appliedIgnoredPain = Math.max(
      0,
      Math.min(ignoredPainSuccesses, maxIgnorablePain),
    );
    const willCost = (spendWill ? 1 : 0) + appliedIgnoredPain;

    if (effectiveActorKind === 'custom') {
      result = rollCustomPoolSkillCheck({
        label: customPoolLabel,
        dicePool: customPoolDice,
        bonusSuccesses: customPoolBonus,
        requiredSuccesses: difficulty,
        contextLabel: contextLabel.trim() || undefined,
        labels: {
          defaultActor: t('skillCheck.customPool.defaultLabel'),
          succShort: t('skillCheck.succShort'),
          succeeded: t('skillCheck.outcome.succeeded'),
          failed: t('skillCheck.outcome.failed'),
          critSucceeded: t('skillCheck.outcome.critSucceeded'),
          critFailed: t('skillCheck.outcome.critFailed'),
          formatSummary: (p) => t('skillCheck.customPool.summaryText', p),
        },
      });
    } else if (effectiveActorKind === 'trainer') {
      const isExtra = trainerSkill.startsWith('extra:');
      const extraSkillId = isExtra ? trainerSkill.slice(6) : undefined;
      const stdSkill = !isExtra
        ? (trainerSkill as TrainerSkillKey | 'none')
        : 'none';
      const curWill = trainer.currentWill ?? trainerDerived.maxWill;
      const canPayWill = willCost === 0 || curWill >= willCost;

      result = rollTrainerSkillCheck({
        trainer,
        attribute: trainerAttr,
        skill: stdSkill,
        extraSkillId,
        extraDice,
        requiredSuccesses: difficulty,
        spendWillForSuccess: spendWill && canPayWill,
        ignoredPainSuccesses: canPayWill ? appliedIgnoredPain : 0,
        contextLabel: contextLabel.trim() || undefined,
      });

      if (willCost > 0 && canPayWill) {
        updateTrainer({ currentWill: Math.max(0, curWill - willCost) });
      }
    } else if (selectedPokemon && selectedPokemonOption && data) {
      const sp = data.speciesMap[selectedPokemon.speciesId];
      if (!sp) return;
      const canPayWill =
        selectedPokemonOption.isLocallyEditable &&
        (willCost === 0 || selectedPokemon.currentWill >= willCost);

      result = rollPokemonSkillCheck({
        pokemon: selectedPokemon,
        species: sp,
        defenseMode: activeDefenseMode,
        attribute: pokemonAttr,
        skill: pokemonSkill,
        extraDice,
        requiredSuccesses: difficulty,
        spendWillForSuccess: spendWill && canPayWill,
        ignoredPainSuccesses: canPayWill ? appliedIgnoredPain : 0,
        contextLabel: contextLabel.trim() || undefined,
      });

      if (willCost > 0 && canPayWill) {
        deductPokemonWill([{ option: selectedPokemonOption, cost: willCost }]);
      }
    }

    if (!result) return;
    const hasSkill =
      effectiveActorKind === 'trainer'
        ? trainerSkill !== 'none'
        : effectiveActorKind === 'pokemon'
          ? pokemonSkill !== 'none'
          : false;
    const rollId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setHistory((prev) => [
      {
        id: rollId,
        result: result!,
        hasSkill,
        isSecret: effectiveSecretRoll,
        revealed: false,
      },
      ...prev.slice(0, 9),
    ]);
    setLatestRollId(rollId);
    setExtendedFeedback(null);
    setSpendWill(false);
    setIgnoredPainSuccesses(0);

    if (!effectiveSecretRoll) {
      publishCheckSummary(result.summaryText);
    }

    const shouldSubmitExtended = Boolean(
      !effectiveSecretRoll &&
        attachToExtended &&
        activeExtendedCheck?.status === 'active',
    );
    const shouldCompleteMaster = Boolean(
      masterRequest && masterRequestPending && onCompleteMasterRequest,
    );

    if (!isLive) {
      if (shouldSubmitExtended) {
        const payload = {
          playerId: roomPlayerId || 'local',
          playerName: trainer.name.trim() || t('skillCheck.trainerFallback'),
          actorName: result.actorName,
          successes: result.netSuccesses,
          diceRolled: result.dicePool,
          ...(contextLabel.trim() ? { note: contextLabel.trim() } : {}),
        };
        submitLocalExtendedCheckContribution(payload);
        setSubmittedRollIds((prev) => ({
          ...prev,
          [rollId]: result!.netSuccesses,
        }));
        setExtendedFeedback(
          t('skillCheck.extended.contributionSent', {
            count: result.netSuccesses,
          }),
        );
      }
      if (shouldCompleteMaster && onCompleteMasterRequest) {
        const outcome = t('skillCheck.masterOutcome.standard', {
          actor: result.actorName,
          net: result.netSuccesses,
          required: result.requiredSuccesses,
          status: result.succeeded
            ? t('skillCheck.outcome.succeeded')
            : t('skillCheck.outcome.failed'),
        });
        await Promise.resolve(onCompleteMasterRequest(outcome));
      }
      return;
    }

    if (!shouldSubmitExtended && !shouldCompleteMaster) return;

    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (shouldSubmitExtended) {
        const payload = {
          playerId: roomPlayerId || 'local',
          playerName: trainer.name.trim() || t('skillCheck.trainerFallback'),
          actorName: result.actorName,
          successes: result.netSuccesses,
          diceRolled: result.dicePool,
          ...(contextLabel.trim() ? { note: contextLabel.trim() } : {}),
        };
        const updated = await submitRoomExtendedCheckContribution(payload);
        if (updated) {
          setSubmittedRollIds((prev) => ({
            ...prev,
            [rollId]: result!.netSuccesses,
          }));
          setExtendedFeedback(
            t('skillCheck.extended.contributionSent', {
              count: result.netSuccesses,
            }),
          );
        } else {
          setExtendedFeedback(t('skillCheck.extended.contributionLiveError'));
        }
      }

      if (shouldCompleteMaster && onCompleteMasterRequest) {
        const outcome = t('skillCheck.masterOutcome.standard', {
          actor: result.actorName,
          net: result.netSuccesses,
          required: result.requiredSuccesses,
          status: result.succeeded
            ? t('skillCheck.outcome.succeeded')
            : t('skillCheck.outcome.failed'),
        });
        await Promise.resolve(onCompleteMasterRequest(outcome));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSubmitExtendedContribution = async (
    rollId: string,
    result: StandardSkillCheckResult,
  ) => {
    if (submittingRef.current) return;
    if (!activeExtendedCheck || activeExtendedCheck.status !== 'active') return;
    if (rollId in submittedRollIds) return;
    const payload = {
      playerId: roomPlayerId || 'local',
      playerName: trainer.name.trim() || t('skillCheck.trainerFallback'),
      actorName: result.actorName,
      successes: result.netSuccesses,
      diceRolled: result.dicePool,
      ...(contextLabel.trim() ? { note: contextLabel.trim() } : {}),
    };
    if (!isLive) {
      submitLocalExtendedCheckContribution(payload);
      setSubmittedRollIds((prev) => ({ ...prev, [rollId]: result.netSuccesses }));
      setExtendedFeedback(
        t('skillCheck.extended.contributionSent', {
          count: result.netSuccesses,
        }),
      );
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const updated = await submitRoomExtendedCheckContribution(payload);
      if (updated) {
        setSubmittedRollIds((prev) => ({
          ...prev,
          [rollId]: result.netSuccesses,
        }));
        setExtendedFeedback(
          t('skillCheck.extended.contributionSent', {
            count: result.netSuccesses,
          }),
        );
      } else {
        setExtendedFeedback(t('skillCheck.extended.contributionLiveRetry'));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleStartNewExtendedCheck = async () => {
    if (submittingRef.current) return;
    if (!isMasterOrLocal) return;
    const cleanTitle = newExtTitle.trim();
    if (!cleanTitle) return;
    const safeTarget = clampInt(newExtTargetDraft, 1, 50, newExtTarget);
    const trimmedMaxRounds = newExtMaxRounds.trim();
    const parsedMaxRounds = trimmedMaxRounds
      ? clampInt(trimmedMaxRounds, 1, 30, 0)
      : 0;
    const input = {
      title: cleanTitle,
      targetSuccesses: safeTarget,
      ...(parsedMaxRounds > 0 ? { maxRounds: parsedMaxRounds } : {}),
      ...(newExtAttr.trim() ? { suggestedAttribute: newExtAttr.trim() } : {}),
      ...(newExtSkill.trim() ? { suggestedSkill: newExtSkill.trim() } : {}),
    };
    if (isLive) {
      submittingRef.current = true;
      setSubmitting(true);
      try {
        const created = await startRoomExtendedCheck(input);
        if (!created) {
          setExtendedFeedback(t('skillCheck.extended.startLiveError'));
          return;
        }
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    } else {
      startLocalExtendedCheck(input);
    }
    setNewExtTitle('');
    setNewExtTarget(5);
    setNewExtTargetDraft('5');
    setNewExtMaxRounds('');
    setNewExtAttr('');
    setNewExtSkill('');
    setAttachToExtended(true);
    setExtendedFeedback(null);
  };

  const medicineTargetOptions = useMemo(() => {
    if (isLive) {
      return buildRoomCombatants(
        { players: roomPlayers ?? {}, wildRoster: roomWildRoster ?? [] },
        roomPlayerId,
      )
        .filter((c) => c.ownerId !== 'wild' && (isMasterOrLocal || c.isLocalOwner))
        .map((c) => {
          const sp = data?.speciesMap[c.pokemon.speciesId];
          const maxHp = sp
            ? calculateDerivedStats(c.pokemon, sp, activeDefenseMode).maxHp
            : Math.max(c.pokemon.currentHp, 1);
          return {
            key: c.refId,
            refId: c.refId,
            ownerId: c.ownerId,
            ownerName: c.ownerName,
            isLocalOwner: c.isLocalOwner,
            pokemon: c.pokemon,
            maxHp,
          };
        });
    }
    return team.map((p) => {
      const sp = data?.speciesMap[p.speciesId];
      const maxHp = sp
        ? calculateDerivedStats(p, sp, activeDefenseMode).maxHp
        : Math.max(p.currentHp, 1);
      return {
        key: p.instanceId,
        refId: p.instanceId,
        ownerId: 'local',
        ownerName: trainer.name.trim() || t('skillCheck.trainerFallback'),
        isLocalOwner: true,
        pokemon: p,
        maxHp,
      };
    });
  }, [isLive, roomPlayers, roomWildRoster, roomPlayerId, isMasterOrLocal, team, data, activeDefenseMode, trainer.name, t]);

  const activeMedicineTarget = useMemo(() => {
    const byKey = medicineTargetOptions.find((t) => t.key === medicineTargetKey);
    if (byKey) return byKey;
    if (prefillPokemonId) {
      const byPrefill = medicineTargetOptions.find(
        (t) => t.pokemon.instanceId === prefillPokemonId,
      );
      if (byPrefill) return byPrefill;
    }
    const firstInjured = medicineTargetOptions.find(
      (t) =>
        (t.pokemon.lethalDamage ?? 0) > 0 ||
        (t.pokemon.statuses ?? []).length > 0 ||
        t.pokemon.currentHp < t.maxHp,
    );
    return firstInjured ?? medicineTargetOptions[0] ?? null;
  }, [medicineTargetOptions, medicineTargetKey, prefillPokemonId]);

  const medicineInventoryOptions = useMemo(() => {
    void dataOverlayVersion;
    const inv = trainer.inventory ?? {};
    const medicalCategories = new Set(['healing', 'status', 'berry', 'drink', 'care']);
    const items = Object.entries(inv)
      .filter(([, qty]) => qty > 0)
      .map(([itemId, qty]) => {
        const meta = data?.itemsMap[itemId];
        const isMedical = meta ? medicalCategories.has(meta.category) : true;
        return {
          itemId,
          qty,
          label: meta ? getLocalizedItemName(meta, lang) : itemId,
          category: meta?.category ?? 'care',
          isMedical,
        };
      });
    items.sort((a, b) => {
      if (a.isMedical !== b.isMedical) return a.isMedical ? -1 : 1;
      return compareLocalizedText(a.label, b.label, lang);
    });
    return items;
  }, [trainer.inventory, data, lang, dataOverlayVersion]);

  const standardPoolPreview = useMemo(
    () =>
      computeStandardPoolPreview({
        actorKind: effectiveActorKind,
        trainer,
        trainerDerived,
        trainerAttr,
        trainerSkill,
        pokemon: selectedPokemon,
        pokemonDerived: selectedPokemonDerived,
        pokemonSpeciesId: selectedPokemon
          ? data?.speciesMap[selectedPokemon.speciesId]?.id ??
            selectedPokemon.speciesId
          : undefined,
        pokemonAttr,
        pokemonSkill,
        extraDice,
        customPool: customPoolDice,
      }),
    [
      effectiveActorKind,
      trainer,
      trainerDerived,
      trainerAttr,
      trainerSkill,
      selectedPokemon,
      selectedPokemonDerived,
      data,
      pokemonAttr,
      pokemonSkill,
      extraDice,
      customPoolDice,
    ],
  );

  const medicinePoolPreview = useMemo(() => {
    const rankCfg = RANK_CONFIGS[trainer.rank] ?? RANK_CONFIGS.starter;
    const clever = trainer.socialAttributes?.clever ?? 1;
    const medSkill = trainer.skills?.medicine ?? 0;
    return Math.max(
      1,
      clever + medSkill + rankCfg.skillRollBonusDice + Math.trunc(medicineBonusDice),
    );
  }, [trainer.rank, trainer.socialAttributes?.clever, trainer.skills?.medicine, medicineBonusDice]);

  const handleRollMedicine = () => {
    const res = evaluateMedicineCheck({
      trainer,
      bonusDice: medicineBonusDice,
      difficulty: medicineDifficulty,
    });
    const localizedSummary = formatMedicineRollSummary(res, t);
    setMedicineRoll(res);
    setMedicineResultMsg(null);
    if (isLive) {
      void appendRoomLog('check', localizedSummary);
    } else {
      appendCombatLog('check', localizedSummary);
    }
  };

  const handleApplyMedicine = async () => {
    if (medicineBusyRef.current) return;
    if (!activeMedicineTarget) {
      setMedicineResultMsg({
        ok: false,
        text: t('skillCheck.medicine.selectTargetError'),
      });
      return;
    }
    const successes = medicineRoll?.successes ?? 0;
    const consumedItemId = medicineItemId || undefined;
    const consumedItemMeta = consumedItemId
      ? data?.itemsMap[consumedItemId]
      : undefined;
    const consumedItemLabel = consumedItemId
      ? consumedItemMeta
        ? getLocalizedItemName(consumedItemMeta, lang)
        : consumedItemId
      : undefined;
    const inventoryQty = consumedItemId
      ? (trainer.inventory?.[consumedItemId] ?? 0)
      : undefined;
    const allowOverride = isMasterOrLocal && medicineOverride;
    const isReviveItem = consumedItemId
      ? Boolean(consumedItemMeta?.revive)
      : undefined;

    medicineBusyRef.current = true;
    setMedicineBusy(true);
    try {
      if (!isLive) {
        const res = applyLocalMedicineTreatment({
          pokemonId: activeMedicineTarget.pokemon.instanceId,
          targetMaxHp: activeMedicineTarget.maxHp,
          successes,
          mode: medicineMode,
          consumedItemId,
          allowMasterOverride: allowOverride,
          ...(isReviveItem !== undefined ? { isReviveItem } : {}),
        });
        const feedbackText = formatMedicineTreatmentFeedback(
          {
            ok: res.ok,
            mode: medicineMode,
            target: activeMedicineTarget.pokemon,
            targetMaxHp: activeMedicineTarget.maxHp,
            successes,
            consumedItemId,
            consumedItemLabel,
            inventoryQty,
            allowMasterOverride: allowOverride,
            isReviveItem,
          },
          t,
        );
        setMedicineResultMsg({ ok: res.ok, text: feedbackText });
        if (res.ok) {
          appendCombatLog('info', feedbackText);
        }
        return;
      }

      const res = await applyRoomMedicineTreatment({
        actorPlayerId: roomPlayerId,
        targetPlayerId: activeMedicineTarget.ownerId,
        pokemonId: activeMedicineTarget.pokemon.instanceId,
        targetMaxHp: activeMedicineTarget.maxHp,
        successes,
        mode: medicineMode,
        ...(consumedItemId ? { consumedItemId } : {}),
        allowMasterOverride: allowOverride,
        ...(isReviveItem !== undefined ? { isReviveItem } : {}),
      });
      const feedbackText = formatMedicineTreatmentFeedback(
        {
          ok: res.ok,
          mode: medicineMode,
          target: activeMedicineTarget.pokemon,
          targetMaxHp: activeMedicineTarget.maxHp,
          successes,
          consumedItemId,
          consumedItemLabel,
          inventoryQty,
          allowMasterOverride: allowOverride,
          isReviveItem,
        },
        t,
      );
      setMedicineResultMsg({ ok: res.ok, text: feedbackText });
    } finally {
      medicineBusyRef.current = false;
      setMedicineBusy(false);
    }
  };

  const evaluateOpposedSide = (
    side: OpposedSideState,
    willBudget?: {
      trainerWill: number;
      pokemonWillById: Map<string, number>;
    },
  ): {
    skillRes: SkillCheckResult | null;
    contender: OpposedContenderRoll;
    willSpentOnTrainer: number;
    willSpentOnPokemonOption: RosterPokemonOption | null;
  } | null => {
    if (side.source === 'trainer') {
      const isExtra = side.trainerSkill.startsWith('extra:');
      const extraSkillId = isExtra ? side.trainerSkill.slice(6) : undefined;
      const stdSkill = !isExtra
        ? (side.trainerSkill as TrainerSkillKey | 'none')
        : 'none';
      const curWill = willBudget
        ? willBudget.trainerWill
        : (trainer.currentWill ?? trainerDerived.maxWill);
      const canPayWill = side.spendWill && curWill >= 1;
      const r = rollTrainerSkillCheck({
        trainer: { ...trainer, currentWill: curWill },
        attribute: side.trainerAttr,
        skill: stdSkill,
        extraSkillId,
        extraDice: side.extraDice,
        requiredSuccesses: 1,
        spendWillForSuccess: canPayWill,
      });
      return {
        skillRes: r,
        contender: skillCheckResultToOpposedContender(r, undefined, {
          attributeKey: side.trainerAttr,
          skillKey: stdSkill !== 'none' ? stdSkill : undefined,
        }),
        willSpentOnTrainer: canPayWill ? 1 : 0,
        willSpentOnPokemonOption: null,
      };
    }

    if (side.source === 'pokemon') {
      if (!data || opposedPokemonOptions.length === 0) return null;
      const opt =
        opposedPokemonOptions.find((o) => o.key === side.pokemonKey) ??
        opposedPokemonOptions[0];
      if (!opt) return null;
      const sp = data.speciesMap[opt.pokemon.speciesId];
      if (!sp) return null;
      const curPkmnWill =
        willBudget?.pokemonWillById.get(opt.pokemon.instanceId) ??
        opt.pokemon.currentWill;
      const canPayWill =
        side.spendWill && opt.isLocallyEditable && curPkmnWill >= 1;
      const r = rollPokemonSkillCheck({
        pokemon: { ...opt.pokemon, currentWill: curPkmnWill },
        species: sp,
        defenseMode: activeDefenseMode,
        attribute: side.pokemonAttr,
        skill: side.pokemonSkill,
        extraDice: side.extraDice,
        requiredSuccesses: 1,
        spendWillForSuccess: canPayWill,
      });
      return {
        skillRes: r,
        contender: skillCheckResultToOpposedContender(r, opt.pokemon.nickname, {
          attributeKey: side.pokemonAttr,
          skillKey: side.pokemonSkill !== 'none' ? side.pokemonSkill : undefined,
        }),
        willSpentOnTrainer: 0,
        willSpentOnPokemonOption: canPayWill ? opt : null,
      };
    }

    const safePool = Math.max(0, Math.min(30, Math.trunc(side.customPool)));
    const delta = Math.trunc(side.customBonusSuccesses);
    const bonus = delta > 0 ? delta : 0;
    const penalty = delta < 0 ? Math.abs(delta) : 0;
    const diceRoll = rollDicePool(safePool);
    const netSuccesses = Math.max(0, diceRoll.successes + bonus - penalty);
    return {
      skillRes: null,
      contender: {
        name: side.customName.trim() || t('skillCheck.opposed.opponentFallback'),
        labelIt: `${safePool} d6${delta !== 0 ? ` (${delta > 0 ? '+' : ''}${delta} ${t('skillCheck.succShort')})` : ''}`,
        dicePool: safePool,
        diceRoll,
        bonusSuccesses: bonus,
        penaltySuccesses: penalty,
        netSuccesses,
      },
      willSpentOnTrainer: 0,
      willSpentOnPokemonOption: null,
    };
  };

  const handleOpposedRoll = async () => {
    if (submittingRef.current) return;
    let result: OpposedSkillCheckResult | null = null;

    if (sideA.source === 'custom' && sideB.source === 'custom') {
      const deltaA = Math.trunc(sideA.customBonusSuccesses);
      const deltaB = Math.trunc(sideB.customBonusSuccesses);
      result = resolveOpposedSkillCheck({
        sideA: {
          name: sideA.customName.trim() || t('skillCheck.opposed.sideA'),
          dicePool: sideA.customPool,
          bonusSuccesses: deltaA > 0 ? deltaA : 0,
          penaltySuccesses: deltaA < 0 ? Math.abs(deltaA) : 0,
        },
        sideB: {
          name: sideB.customName.trim() || t('skillCheck.opposed.sideB'),
          dicePool: sideB.customPool,
          bonusSuccesses: deltaB > 0 ? deltaB : 0,
          penaltySuccesses: deltaB < 0 ? Math.abs(deltaB) : 0,
        },
        contextLabel: contextLabel.trim() || undefined,
      });
    } else {
      const initialTrainerWill = trainer.currentWill ?? trainerDerived.maxWill;
      const pokemonWillById = new Map<string, number>();
      for (const opt of opposedPokemonOptions) {
        pokemonWillById.set(opt.pokemon.instanceId, opt.pokemon.currentWill);
      }

      const evalA = evaluateOpposedSide(sideA, {
        trainerWill: initialTrainerWill,
        pokemonWillById,
      });
      if (!evalA) return;

      const remainingTrainerWill = Math.max(
        0,
        initialTrainerWill - evalA.willSpentOnTrainer,
      );
      const remainingPokemonWillById = new Map(pokemonWillById);
      if (evalA.willSpentOnPokemonOption) {
        const spentId = evalA.willSpentOnPokemonOption.pokemon.instanceId;
        const prevWill = remainingPokemonWillById.get(spentId) ?? 0;
        remainingPokemonWillById.set(spentId, Math.max(0, prevWill - 1));
      }

      const evalB = evaluateOpposedSide(sideB, {
        trainerWill: remainingTrainerWill,
        pokemonWillById: remainingPokemonWillById,
      });
      if (!evalB) return;

      if (evalA.skillRes && evalB.skillRes) {
        result = compareSkillCheckResults(
          evalA.skillRes,
          evalB.skillRes,
          contextLabel.trim() || undefined,
        );
      } else {
        const diff =
          evalA.contender.netSuccesses - evalB.contender.netSuccesses;
        const winner: 'A' | 'B' | 'tie' =
          diff > 0 ? 'A' : diff < 0 ? 'B' : 'tie';
        const winnerName =
          winner === 'A'
            ? evalA.contender.name
            : winner === 'B'
              ? evalB.contender.name
              : null;
        const netMargin = Math.abs(diff);
        const prefix = contextLabel.trim()
          ? `[${contextLabel.trim()}] `
          : '';
        const outcomeText =
          winner === 'tie'
            ? t('skillCheck.opposed.tieOutcome', {
                succA: evalA.contender.netSuccesses,
                succB: evalB.contender.netSuccesses,
              })
            : netMargin === 1
              ? t('skillCheck.opposed.winOutcomeOne', {
                  winner: winnerName ?? '',
                  margin: netMargin,
                })
              : t('skillCheck.opposed.winOutcomeMany', {
                  winner: winnerName ?? '',
                  margin: netMargin,
                });
        result = {
          contenderA: evalA.contender,
          contenderB: evalB.contender,
          winner,
          winnerName,
          netMargin,
          ...(contextLabel.trim() ? { contextLabel: contextLabel.trim() } : {}),
          summaryText: t('skillCheck.opposed.summaryText', {
            prefix,
            nameA: evalA.contender.name,
            poolA: evalA.contender.dicePool,
            succA: evalA.contender.netSuccesses,
            nameB: evalB.contender.name,
            poolB: evalB.contender.dicePool,
            succB: evalB.contender.netSuccesses,
            outcome: outcomeText,
          }),
        };
      }

      const totalTrainerWill =
        evalA.willSpentOnTrainer + evalB.willSpentOnTrainer;
      if (totalTrainerWill > 0) {
        updateTrainer({
          currentWill: Math.max(0, initialTrainerWill - totalTrainerWill),
        });
      }

      const pokemonWillEntries: Array<{
        option: RosterPokemonOption;
        cost: number;
      }> = [];
      if (evalA.willSpentOnPokemonOption) {
        pokemonWillEntries.push({
          option: evalA.willSpentOnPokemonOption,
          cost: 1,
        });
      }
      if (evalB.willSpentOnPokemonOption) {
        pokemonWillEntries.push({
          option: evalB.willSpentOnPokemonOption,
          cost: 1,
        });
      }
      deductPokemonWill(pokemonWillEntries);
    }

    if (!result) return;
    const opposedRollId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setOpposedHistory((prev) => [
      {
        id: opposedRollId,
        result: result!,
        isSecret: effectiveSecretRoll,
        revealed: false,
      },
      ...prev.slice(0, 9),
    ]);
    setSideA((s) => ({ ...s, spendWill: false }));
    setSideB((s) => ({ ...s, spendWill: false }));

    if (!effectiveSecretRoll) {
      publishCheckSummary(result.summaryText);
    }

    if (masterRequest && masterRequestPending && onCompleteMasterRequest) {
      const outcome =
        result.winner === 'tie'
          ? t('skillCheck.masterOutcome.opposedTie', {
              nameA: result.contenderA.name,
              succA: result.contenderA.netSuccesses,
              nameB: result.contenderB.name,
              succB: result.contenderB.netSuccesses,
            })
          : t('skillCheck.masterOutcome.opposedWin', {
              nameA: result.contenderA.name,
              succA: result.contenderA.netSuccesses,
              nameB: result.contenderB.name,
              succB: result.contenderB.netSuccesses,
              winner: result.winnerName ?? '',
              margin: result.netMargin,
            });
      submittingRef.current = true;
      setSubmitting(true);
      try {
        await Promise.resolve(onCompleteMasterRequest(outcome));
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  };

  const getOpposedSideContext = (side: OpposedSideState) => {
    const activeOpt =
      opposedPokemonOptions.find((o) => o.key === side.pokemonKey) ??
      opposedPokemonOptions[0] ??
      null;
    const activeSpecies =
      activeOpt && data ? data.speciesMap[activeOpt.pokemon.speciesId] : undefined;
    const activeDerived =
      activeOpt && activeSpecies
        ? calculateDerivedStats(activeOpt.pokemon, activeSpecies, activeDefenseMode)
        : null;
    const poolPreview = computeOpposedSidePoolPreview({
      side,
      trainer,
      trainerDerived,
      pokemon: activeOpt?.pokemon ?? null,
      pokemonDerived: activeDerived,
      pokemonSpeciesId: activeOpt
        ? (activeSpecies?.id ?? activeOpt.pokemon.speciesId)
        : undefined,
    });
    return { activeOpt, activeDerived, poolPreview };
  };

  const sideAContext = getOpposedSideContext(sideA);
  const sideBContext = getOpposedSideContext(sideB);

  const renderOpposedSideCard = (
    title: string,
    prefixId: string,
    side: OpposedSideState,
    setSide: React.Dispatch<React.SetStateAction<OpposedSideState>>,
    sideCtx: ReturnType<typeof getOpposedSideContext>,
  ) => {
    const { activeOpt, activeDerived, poolPreview } = sideCtx;

    const isSocialSideAttr =
      side.source === 'trainer'
        ? ['tough', 'cool', 'beauty', 'cute', 'clever'].includes(side.trainerAttr)
        : side.source === 'pokemon'
          ? ['tough', 'cool', 'beauty', 'cute', 'clever'].includes(side.pokemonAttr)
          : false;

    return (
      <div className="pr-panel-inset space-y-2.5 p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="font-display font-bold text-[var(--pr-text)]">
              {title}
            </span>
            <span className="font-mono-num inline-flex items-center rounded-md border border-[var(--pr-accent-teal)]/40 bg-[var(--pr-surface)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-teal)]">
              {poolPreview} d6
            </span>
          </div>
          <div className="inline-flex rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-0.5">
            {(
              [
                { id: 'trainer', labelKey: 'skillCheck.opposed.sourceTrainer' as const },
                { id: 'pokemon', labelKey: 'skillCheck.opposed.sourcePokemon' as const },
                { id: 'custom', labelKey: 'skillCheck.opposed.sourceCustom' as const },
              ] as const
            ).map((tab) => {
              const disabled =
                tab.id === 'pokemon' && opposedPokemonOptions.length === 0;
              const active = side.source === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  disabled={disabled}
                  aria-pressed={active}
                  onClick={() => setSide((s) => ({ ...s, source: tab.id }))}
                  className={`pr-btn-compact rounded-md px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                    active
                      ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)] shadow-sm'
                      : 'text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                  }`}
                >
                  {t(tab.labelKey)}
                </button>
              );
            })}
          </div>
        </div>

        {side.source === 'trainer' && (
          <div className="space-y-2">
            <div>
              <label
                htmlFor={`${prefixId}-tr-attr`}
                className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--pr-text-muted)]"
              >
                {isSocialSideAttr && (
                  <ContestCategoryIcon
                    category={side.trainerAttr}
                    size={13}
                    className="text-[var(--pr-accent-teal)]"
                  />
                )}
                <span>{t('skillCheck.attributeNamedLabel', { name: trainer.name })}</span>
              </label>
              <select
                id={`${prefixId}-tr-attr`}
                value={side.trainerAttr}
                onChange={(e) =>
                  setSide((s) => ({
                    ...s,
                    trainerAttr: e.target.value as TrainerAttrKey,
                  }))
                }
                className="pr-input py-1.5 text-xs"
              >
                {TRAINER_ATTR_LIST.map((k) => {
                  const val =
                    k === 'will'
                      ? trainerDerived.maxWill
                      : k === 'strength' ||
                          k === 'dexterity' ||
                          k === 'vitality' ||
                          k === 'insight'
                        ? trainer[k]
                        : (trainer.socialAttributes?.[k] ?? 1);
                  return (
                    <option key={k} value={k}>
                      {getLocalizedAttributeLabel(k, lang)} ({val})
                    </option>
                  );
                })}
              </select>
            </div>
            <div>
              <label
                htmlFor={`${prefixId}-tr-skill`}
                className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]"
              >
                {t('skillCheck.skillLabel')}
              </label>
              <select
                id={`${prefixId}-tr-skill`}
                value={side.trainerSkill}
                onChange={(e) =>
                  setSide((s) => ({ ...s, trainerSkill: e.target.value }))
                }
                className="pr-input py-1.5 text-xs"
              >
                <option value="none">{t('skillCheck.noSkillOption')}</option>
                {TRAINER_SKILL_GROUPS.map((g, groupIdx) => {
                  const groupKey = TRAINER_SKILL_GROUP_KEYS[groupIdx];
                  const groupTitle = groupKey
                    ? t(`trainer.skillGroup.${groupKey}`)
                    : g.title;
                  return (
                    <optgroup key={g.title} label={groupTitle}>
                      {g.items.map((it) => (
                        <option key={it.key} value={it.key}>
                          {getLocalizedSkillLabel(it.key, lang)} ({trainer.skills?.[it.key] ?? 0})
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
                {(trainer.extraSkills ?? []).length > 0 && (
                  <optgroup label={t('skillCheck.extraSkillsGroup')}>
                    {(trainer.extraSkills ?? []).map((ex) => (
                      <option key={ex.id} value={`extra:${ex.id}`}>
                        {ex.name} ({ex.value})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
          </div>
        )}

        {side.source === 'pokemon' && (
          <div className="space-y-2">
            <div>
              <label
                htmlFor={`${prefixId}-pk-sel`}
                className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]"
              >
                {t('skillCheck.opposed.pokemonLabel')}
              </label>
              <select
                id={`${prefixId}-pk-sel`}
                value={activeOpt?.key ?? ''}
                onChange={(e) =>
                  setSide((s) => ({ ...s, pokemonKey: e.target.value }))
                }
                className="pr-input py-1.5 text-xs"
              >
                {groupedPokemonOptions.map((group) => (
                  <optgroup key={group.groupKey} label={group.groupLabel}>
                    {group.options.map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor={`${prefixId}-pk-attr`}
                  className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-[var(--pr-text-muted)]"
                >
                  {isSocialSideAttr && (
                    <ContestCategoryIcon
                      category={side.pokemonAttr}
                      size={12}
                      className="text-[var(--pr-accent-teal)]"
                    />
                  )}
                  <span>{t('skillCheck.attributeLabel')}</span>
                </label>
                <select
                  id={`${prefixId}-pk-attr`}
                  value={side.pokemonAttr}
                  onChange={(e) =>
                    setSide((s) => ({
                      ...s,
                      pokemonAttr: e.target.value as AttributeOrTraitKey,
                    }))
                  }
                  className="pr-input px-2 py-1.5 text-xs"
                >
                  {POKEMON_ATTR_LIST.map((item) => {
                    const val = getPokemonAttributeRating(
                      activeOpt?.pokemon ?? null,
                      item.key,
                      activeDerived,
                    );
                    return (
                      <option key={item.key} value={item.key}>
                        {getLocalizedAttributeLabel(item.key, lang)} ({val})
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label
                  htmlFor={`${prefixId}-pk-skill`}
                  className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]"
                >
                  {t('skillCheck.skillLabel')}
                </label>
                <select
                  id={`${prefixId}-pk-skill`}
                  value={side.pokemonSkill}
                  onChange={(e) =>
                    setSide((s) => ({
                      ...s,
                      pokemonSkill: e.target.value as PokemonSkillKey | 'none',
                    }))
                  }
                  className="pr-input px-2 py-1.5 text-xs"
                >
                  <option value="none">{t('skillCheck.noSkillShortOption')}</option>
                  {POKEMON_SKILL_LIST.map((it) => (
                    <option key={it.key} value={it.key}>
                      {getLocalizedSkillLabel(it.key, lang)} ({activeOpt?.pokemon.skills[it.key] ?? 0})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {side.source === 'custom' && (
          <div className="space-y-2">
            <div>
              <label
                htmlFor={`${prefixId}-custom-name`}
                className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]"
              >
                {t('skillCheck.opposed.customNameLabel')}
              </label>
              <input
                id={`${prefixId}-custom-name`}
                type="text"
                value={side.customName}
                onChange={(e) =>
                  setSide((s) => ({ ...s, customName: e.target.value }))
                }
                placeholder={t('skillCheck.opposed.customNamePlaceholder')}
                className="pr-input py-1.5 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor={`${prefixId}-custom-pool`}
                  className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]"
                >
                  {t('skillCheck.opposed.customPoolLabel')}
                </label>
                <input
                  id={`${prefixId}-custom-pool`}
                  type="number"
                  min={1}
                  max={25}
                  value={side.customPoolDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setSide((s) => ({
                      ...s,
                      customPoolDraft: raw,
                      customPool:
                        raw.trim() === ''
                          ? s.customPool
                          : clampInt(raw, 1, 25, s.customPool),
                    }));
                  }}
                  onBlur={() =>
                    setSide((s) => {
                      const next = clampInt(s.customPoolDraft, 1, 25, 1);
                      return {
                        ...s,
                        customPool: next,
                        customPoolDraft: String(next),
                      };
                    })
                  }
                  className="pr-input font-mono-num py-1.5 text-xs font-bold"
                />
              </div>
              <div>
                <label
                  htmlFor={`${prefixId}-custom-bonus`}
                  className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]"
                >
                  {t('skillCheck.opposed.customBonusLabel')}
                </label>
                <input
                  id={`${prefixId}-custom-bonus`}
                  type="number"
                  min={-5}
                  max={5}
                  value={side.customBonusSuccessesDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setSide((s) => ({
                      ...s,
                      customBonusSuccessesDraft: raw,
                      customBonusSuccesses:
                        raw.trim() === '' || raw.trim() === '-'
                          ? s.customBonusSuccesses
                          : clampInt(raw, -5, 5, s.customBonusSuccesses),
                    }));
                  }}
                  onBlur={() =>
                    setSide((s) => {
                      const next = clampInt(
                        s.customBonusSuccessesDraft,
                        -5,
                        5,
                        0,
                      );
                      return {
                        ...s,
                        customBonusSuccesses: next,
                        customBonusSuccessesDraft: String(next),
                      };
                    })
                  }
                  className="pr-input font-mono-num py-1.5 text-xs font-bold"
                />
              </div>
            </div>
          </div>
        )}

        {side.source !== 'custom' && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label
              htmlFor={`${prefixId}-extra-dice`}
              className="inline-flex items-center gap-1.5 text-[11px] text-[var(--pr-text-muted)]"
            >
              <span>{t('skillCheck.opposed.diceModLabel')}</span>
              <input
                id={`${prefixId}-extra-dice`}
                type="number"
                min={-5}
                max={5}
                value={side.extraDiceDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setSide((s) => ({
                    ...s,
                    extraDiceDraft: raw,
                    extraDice:
                      raw.trim() === '' || raw.trim() === '-'
                        ? s.extraDice
                        : clampInt(raw, -5, 5, s.extraDice),
                  }));
                }}
                onBlur={() =>
                  setSide((s) => {
                    const next = clampInt(s.extraDiceDraft, -5, 5, 0);
                    return {
                      ...s,
                      extraDice: next,
                      extraDiceDraft: String(next),
                    };
                  })
                }
                className="pr-input font-mono-num w-14 px-1.5 py-0.5 text-xs"
              />
            </label>
            {(side.source === 'trainer' || activeOpt?.isLocallyEditable) && (
              <CheckboxField
                inline
                gap="1.5"
                checked={side.spendWill}
                onChange={(e) =>
                  setSide((s) => ({ ...s, spendWill: e.target.checked }))
                }
                accentClassName="accent-[var(--pr-accent-sky)]"
                className="text-[11px] font-medium text-[var(--pr-text)]"
              >
                <span>{t('skillCheck.opposed.spendWillShort')}</span>
              </CheckboxField>
            )}
          </div>
        )}
      </div>
    );
  };

  const latestEntry = history[0] ?? null;
  const latest = latestEntry?.result ?? null;
  const latestHasSkill = latestEntry?.hasSkill ?? false;
  const latestOpposedEntry = opposedHistory[0] ?? null;
  const latestOpposed = latestOpposedEntry?.result ?? null;
  const activeStdAttrIsSocial =
    effectiveActorKind === 'trainer'
      ? ['tough', 'cool', 'beauty', 'cute', 'clever'].includes(trainerAttr)
      : effectiveActorKind === 'pokemon'
        ? ['tough', 'cool', 'beauty', 'cute', 'clever'].includes(pokemonAttr)
        : false;

  const renderSecretRollToggle = () => {
    if (!isMasterOrLocal) return null;
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2 text-[var(--pr-accent-violet-text)]">
          <EyeOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span
            id={secretToggleLabelId}
            className="truncate text-xs font-semibold"
          >
            {t('skillCheck.secret.toggleLabel')}
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={effectiveSecretRoll}
          aria-labelledby={secretToggleLabelId}
          onClick={() => setSecretRoll((prev) => !prev)}
          className={`relative inline-flex min-h-6 h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors ${
            effectiveSecretRoll
              ? 'bg-[var(--pr-accent-violet)]'
              : 'bg-[var(--pr-border-strong)]'
          }`}
        >
          <span
            aria-hidden="true"
            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
              effectiveSecretRoll ? 'translate-x-5' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>
    );
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClose={handleClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="pr-dialog max-h-[92dvh] w-[min(96vw,48rem)] max-w-[min(96vw,48rem)] overflow-hidden p-0"
    >
      <div className="flex max-h-[92dvh] flex-col">
        <div className="shrink-0 border-b border-[var(--pr-border)] bg-[var(--pr-surface-alt)]">
        {/* Corebook 3.0 Teal / Gold Dice Ribbon */}
        <div
          className="h-1 w-full"
          style={{
            background:
              'linear-gradient(90deg, var(--pr-accent-teal) 0%, var(--pr-accent-gold) 55%, var(--pr-accent-crimson) 100%)',
          }}
          aria-hidden="true"
        />
        <div className="flex items-center justify-between gap-2 bg-[#267D73] px-4 py-3 text-white sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <D6SuccessIcon
              size={22}
              className="shrink-0 text-[#F9EAC7]"
            />
            <div className="min-w-0">
              <h2
                id={titleId}
                className="font-display truncate text-base font-extrabold text-white sm:text-lg"
              >
                {t('skillCheck.title')}
              </h2>
              <p className="text-[11px] text-white">
                {t('skillCheck.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('skillCheck.closeAria')}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/25 bg-black/20 text-white transition-colors hover:bg-black/35"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
        {masterRequest && (
          <div
            role="status"
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
              masterRequestPending
                ? 'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-text)]'
                : 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-text)]'
            }`}
          >
            <div className="flex min-w-0 items-start gap-2">
              {masterRequestPending ? (
                <BellRing
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
                  aria-hidden="true"
                />
              ) : (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pr-accent-emerald)]"
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0">
                <p className="font-bold">
                  {masterRequestPending
                    ? t('skillCheck.masterBanner.pending')
                    : t('skillCheck.masterBanner.completed')}
                </p>
                {masterRequest.reason.trim() && (
                  <p className="mt-0.5 text-[var(--pr-text-muted)]">
                    {t('skillCheck.masterBanner.note', {
                      reason: masterRequest.reason.trim(),
                    })}
                  </p>
                )}
              </div>
            </div>
            {!masterRequestPending && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-8 shrink-0 rounded-lg border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25"
              >
                {t('common.close')}
              </button>
            )}
          </div>
        )}

        {/* Consolidated 3-way top mode switcher: Prova Standard, Contrapposto, Medicina */}
        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-1">
          <button
            type="button"
            aria-pressed={dialogView === 'skill' && checkMode === 'standard'}
            onClick={() => {
              setDialogView('skill');
              setCheckMode('standard');
            }}
            className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors ${
              dialogView === 'skill' && checkMode === 'standard'
                ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)] shadow-sm'
                : 'text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
            }`}
          >
            <D6SuccessIcon size={14} className="shrink-0" />
            <span className="truncate">{t('skillCheck.mode.standard')}</span>
          </button>
          <button
            type="button"
            aria-pressed={dialogView === 'skill' && checkMode === 'opposed'}
            onClick={() => {
              setDialogView('skill');
              setCheckMode('opposed');
            }}
            className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors ${
              dialogView === 'skill' && checkMode === 'opposed'
                ? 'bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)] shadow-sm'
                : 'text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
            }`}
          >
            <Swords className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t('skillCheck.mode.opposed')}</span>
          </button>
          <button
            type="button"
            aria-pressed={dialogView === 'medicine'}
            onClick={() => setDialogView('medicine')}
            className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-bold transition-colors ${
              dialogView === 'medicine'
                ? 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)] shadow-sm'
                : 'text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
            }`}
          >
            <Stethoscope className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t('skillCheck.mode.medicine')}</span>
          </button>
        </div>

        {/* Extended Check active banner */}
        {dialogView === 'skill' && activeExtendedCheck?.status === 'active' && (
          <div className="pr-card-editorial">
            <div className="space-y-2.5 p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <D6SuccessIcon
                    size={16}
                    className="shrink-0 text-[var(--pr-accent-gold)]"
                  />
                  <span className="font-display font-bold text-[var(--pr-text)]">
                    {activeExtendedCheck.title}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono-num rounded-md border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold-text)]">
                    {t('skillCheck.extended.progress', {
                      current: activeExtendedCheck.currentSuccesses,
                      target: activeExtendedCheck.targetSuccesses,
                    })}
                  </span>
                  <span className="font-mono-num rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-0.5 text-[11px] text-[var(--pr-text-muted)]">
                    {activeExtendedCheck.maxRounds
                      ? t('skillCheck.extended.roundWithMax', {
                          current: activeExtendedCheck.currentRound,
                          max: activeExtendedCheck.maxRounds,
                        })
                      : t('skillCheck.extended.round', {
                          current: activeExtendedCheck.currentRound,
                        })}
                  </span>
                </div>
              </div>
              <div className="h-2 overflow-hidden rounded-full border border-[var(--pr-border)] bg-[var(--pr-surface-inset)]">
                <div
                  className="h-full rounded-full bg-[var(--pr-accent-gold)] transition-all duration-300"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (activeExtendedCheck.currentSuccesses /
                          Math.max(1, activeExtendedCheck.targetSuccesses)) *
                          100,
                      ),
                    )}%`,
                  }}
                />
              </div>
              <CheckboxField
                inline
                inputSize="md"
                checked={attachToExtended}
                onChange={(e) => setAttachToExtended(e.target.checked)}
                accentClassName="accent-[var(--pr-accent-gold)]"
                className="text-[11px] font-semibold text-[var(--pr-text)]"
              >
                <span>{t('skillCheck.extended.attachCheckbox')}</span>
              </CheckboxField>
            </div>
          </div>
        )}

        {/* Collapsible Extended Check launcher (Master or Local, when none active) */}
        {dialogView === 'skill' &&
          isMasterOrLocal &&
          activeExtendedCheck?.status !== 'active' && (
            <details className="pr-panel-inset px-3.5 py-2.5 text-xs text-[var(--pr-text)]">
              <summary className="cursor-pointer font-bold text-[var(--pr-accent-gold-text)] hover:underline">
                <Flag className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
                {t('skillCheck.extended.startHeading')}
              </summary>
              <div className="mt-3 space-y-2.5">
                <div>
                  <label
                    htmlFor="new-ext-title"
                    className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]"
                  >
                    {t('skillCheck.extended.titleLabel')}
                  </label>
                  <input
                    id="new-ext-title"
                    type="text"
                    value={newExtTitle}
                    onChange={(e) => setNewExtTitle(e.target.value)}
                    placeholder={t('skillCheck.extended.titlePlaceholder')}
                    className="pr-input py-1.5 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div>
                    <label
                      htmlFor="new-ext-target"
                      className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]"
                    >
                      {t('skillCheck.extended.targetLabel')}
                    </label>
                    <input
                      id="new-ext-target"
                      type="number"
                      min={1}
                      max={50}
                      value={newExtTargetDraft}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setNewExtTargetDraft(raw);
                        if (raw.trim() !== '') {
                          setNewExtTarget(clampInt(raw, 1, 50, newExtTarget));
                        }
                      }}
                      onBlur={() => {
                        const next = clampInt(newExtTargetDraft, 1, 50, 5);
                        setNewExtTarget(next);
                        setNewExtTargetDraft(String(next));
                      }}
                      className="pr-input font-mono-num py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="new-ext-rounds"
                      className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]"
                    >
                      {t('skillCheck.extended.maxRoundsLabel')}
                    </label>
                    <input
                      id="new-ext-rounds"
                      type="number"
                      min={1}
                      max={30}
                      value={newExtMaxRounds}
                      onChange={(e) => setNewExtMaxRounds(e.target.value)}
                      onBlur={() => {
                        if (!newExtMaxRounds.trim()) {
                          setNewExtMaxRounds('');
                          return;
                        }
                        const clamped = clampInt(newExtMaxRounds, 1, 30, 1);
                        setNewExtMaxRounds(String(clamped));
                      }}
                      placeholder="∞"
                      className="pr-input font-mono-num py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="new-ext-attr"
                      className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]"
                    >
                      {t('skillCheck.extended.attrLabel')}
                    </label>
                    <input
                      id="new-ext-attr"
                      type="text"
                      value={newExtAttr}
                      onChange={(e) => setNewExtAttr(e.target.value)}
                      placeholder={t('skillCheck.extended.attrPlaceholder')}
                      className="pr-input py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="new-ext-skill"
                      className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]"
                    >
                      {t('skillCheck.extended.skillLabel')}
                    </label>
                    <input
                      id="new-ext-skill"
                      type="text"
                      value={newExtSkill}
                      onChange={(e) => setNewExtSkill(e.target.value)}
                      placeholder={t('skillCheck.extended.skillPlaceholder')}
                      className="pr-input py-1.5 text-xs"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!newExtTitle.trim() || submitting}
                  onClick={() => void handleStartNewExtendedCheck()}
                  className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1.5 text-xs font-extrabold text-[var(--pr-on-gold)] transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {submitting
                      ? t('skillCheck.extended.starting')
                      : isLive
                        ? t('skillCheck.extended.startBtnLive')
                        : t('skillCheck.extended.startBtn')}
                  </span>
                </button>
              </div>
            </details>
          )}

        {dialogView === 'skill' && (
          <>
        {checkMode === 'standard' ? (
          <>
            {/* Actor switcher */}
            <div
              className={`grid gap-1.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-1 ${
                isMasterOrLocal ? 'grid-cols-3' : 'grid-cols-2'
              }`}
            >
              <button
                type="button"
                aria-pressed={effectiveActorKind === 'trainer'}
                onClick={() => setActorKind('trainer')}
                className={`min-h-9 truncate rounded-lg px-2 text-xs font-bold transition-colors ${
                  effectiveActorKind === 'trainer'
                    ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)] shadow-sm'
                    : 'text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                }`}
              >
                {t('skillCheck.actor.trainer', { name: trainer.name })}
              </button>
              <button
                type="button"
                disabled={unifiedPokemonOptions.length === 0}
                aria-pressed={effectiveActorKind === 'pokemon'}
                onClick={() => setActorKind('pokemon')}
                className={`min-h-9 truncate rounded-lg px-2 text-xs font-bold transition-colors disabled:opacity-40 ${
                  effectiveActorKind === 'pokemon'
                    ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)] shadow-sm'
                    : 'text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                }`}
              >
                {t('skillCheck.actor.pokemon', {
                  count: unifiedPokemonOptions.length,
                })}
              </button>
              {isMasterOrLocal && (
                <button
                  type="button"
                  aria-pressed={effectiveActorKind === 'custom'}
                  onClick={() => setActorKind('custom')}
                  className={`min-h-9 truncate rounded-lg px-2 text-xs font-bold transition-colors ${
                    effectiveActorKind === 'custom'
                      ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)] shadow-sm'
                      : 'text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                  }`}
                >
                  {t('skillCheck.actor.customPool')}
                </button>
              )}
            </div>

            {/* Presets for Trainer & Pokémon */}
            {effectiveActorKind === 'trainer' && (
              <div className="flex flex-wrap gap-1.5">
                {TRAINER_PRESETS.map((preset) => {
                  const presetLabel = t(preset.labelKey);
                  return (
                    <button
                      key={preset.labelKey}
                      type="button"
                      onClick={() => {
                        setTrainerAttr(preset.attr);
                        setTrainerSkill(preset.skill);
                        setContextLabel(
                          presetLabel.split(' (')[0] ?? presetLabel,
                        );
                      }}
                      className="pr-btn-compact rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-1 text-[11px] font-medium text-[var(--pr-text-muted)] transition-colors hover:border-[var(--pr-accent-gold)]/60 hover:text-[var(--pr-text)]"
                    >
                      {presetLabel}
                    </button>
                  );
                })}
              </div>
            )}
            {effectiveActorKind === 'pokemon' && (
              <div className="flex flex-wrap gap-1.5">
                {POKEMON_PRESETS.map((preset) => {
                  const presetLabel = t(preset.labelKey);
                  return (
                    <button
                      key={preset.labelKey}
                      type="button"
                      onClick={() => {
                        setPokemonAttr(preset.attr);
                        setPokemonSkill(preset.skill);
                        setContextLabel(
                          presetLabel.split(' (')[0] ?? presetLabel,
                        );
                      }}
                      className="pr-btn-compact rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-1 text-[11px] font-medium text-[var(--pr-text-muted)] transition-colors hover:border-[var(--pr-accent-gold)]/60 hover:text-[var(--pr-text)]"
                    >
                      {presetLabel}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Selectors */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {effectiveActorKind === 'custom' ? (
                <>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="check-custom-label"
                      className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                    >
                      {t('skillCheck.customPool.labelField')}
                    </label>
                    <input
                      id="check-custom-label"
                      type="text"
                      value={customPoolLabel}
                      onChange={(e) => setCustomPoolLabel(e.target.value)}
                      placeholder={t('skillCheck.customPool.labelPlaceholder')}
                      className="pr-input"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="check-custom-pool"
                      className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                    >
                      {t('skillCheck.customPool.diceLabel')}
                    </label>
                    <input
                      id="check-custom-pool"
                      type="number"
                      min={1}
                      max={20}
                      value={customPoolDiceDraft}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setCustomPoolDiceDraft(raw);
                        if (raw.trim() !== '') {
                          setCustomPoolDice(
                            clampInt(raw, 1, 20, customPoolDice),
                          );
                        }
                      }}
                      onBlur={() => {
                        const next = clampInt(customPoolDiceDraft, 1, 20, 4);
                        setCustomPoolDice(next);
                        setCustomPoolDiceDraft(String(next));
                      }}
                      className="pr-input font-mono-num font-bold"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="check-custom-bonus"
                      className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                    >
                      {t('skillCheck.customPool.bonusLabel')}
                    </label>
                    <input
                      id="check-custom-bonus"
                      type="number"
                      min={-5}
                      max={5}
                      value={customPoolBonusDraft}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setCustomPoolBonusDraft(raw);
                        if (raw.trim() !== '' && raw.trim() !== '-') {
                          setCustomPoolBonus(
                            clampInt(raw, -5, 5, customPoolBonus),
                          );
                        }
                      }}
                      onBlur={() => {
                        const next = clampInt(customPoolBonusDraft, -5, 5, 0);
                        setCustomPoolBonus(next);
                        setCustomPoolBonusDraft(String(next));
                      }}
                      className="pr-input font-mono-num font-bold"
                    />
                  </div>
                </>
              ) : (
                <>
                  {effectiveActorKind === 'pokemon' && (
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="check-pkmn"
                        className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                      >
                        {t('skillCheck.pokemonSelectorLabel')}
                      </label>
                      <select
                        id="check-pkmn"
                        value={selectedPokemon?.instanceId ?? ''}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setSelectedPokemonId(nextId);
                          const nextOpt = unifiedPokemonOptions.find(
                            (o) => o.pokemon.instanceId === nextId,
                          );
                          if (!nextOpt?.isLocallyEditable) {
                            setSpendWill(false);
                            setIgnoredPainSuccesses(0);
                          }
                        }}
                        className="pr-input"
                      >
                        {groupedPokemonOptions.map((group) => (
                          <optgroup
                            key={group.groupKey}
                            label={group.groupLabel}
                          >
                            {group.options.map((o) => {
                              const baseOptionLabel = t(
                                'skillCheck.pokemonOptionWill',
                                {
                                  name: o.pokemon.nickname,
                                  will: o.pokemon.currentWill,
                                },
                              );
                              const displayOptionLabel =
                                o.source === 'team'
                                  ? baseOptionLabel
                                  : `${o.groupLabel} · ${baseOptionLabel}`;
                              return (
                                <option
                                  key={o.key}
                                  value={o.pokemon.instanceId}
                                >
                                  {displayOptionLabel}
                                </option>
                              );
                            })}
                          </optgroup>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="check-attr"
                      className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[var(--pr-text-muted)]"
                    >
                      {activeStdAttrIsSocial && (
                        <ContestCategoryIcon
                          category={
                            effectiveActorKind === 'trainer'
                              ? trainerAttr
                              : pokemonAttr
                          }
                          size={14}
                          className="text-[var(--pr-accent-teal)]"
                        />
                      )}
                      <span>{t('skillCheck.attributeTraitLabel')}</span>
                    </label>
                    {effectiveActorKind === 'trainer' ? (
                      <select
                        id="check-attr"
                        value={trainerAttr}
                        onChange={(e) =>
                          setTrainerAttr(e.target.value as TrainerAttrKey)
                        }
                        className="pr-input"
                      >
                        {TRAINER_ATTR_LIST.map((k) => {
                          const val =
                            k === 'will'
                              ? trainerDerived.maxWill
                              : k === 'strength' ||
                                  k === 'dexterity' ||
                                  k === 'vitality' ||
                                  k === 'insight'
                                ? trainer[k]
                                : (trainer.socialAttributes?.[k] ?? 1);
                          return (
                            <option key={k} value={k}>
                              {getLocalizedAttributeLabel(k, lang)} ({val})
                            </option>
                          );
                        })}
                      </select>
                    ) : (
                      <select
                        id="check-attr"
                        value={pokemonAttr}
                        onChange={(e) =>
                          setPokemonAttr(e.target.value as AttributeOrTraitKey)
                        }
                        className="pr-input"
                      >
                        {POKEMON_ATTR_LIST.map((item) => {
                          const val = getPokemonAttributeRating(
                            selectedPokemon,
                            item.key,
                            selectedPokemonDerived,
                          );
                          return (
                            <option key={item.key} value={item.key}>
                              {getLocalizedAttributeLabel(item.key, lang)} ({val})
                            </option>
                          );
                        })}
                      </select>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="check-skill"
                      className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                    >
                      {t('skillCheck.skillLabel')}
                    </label>
                    {effectiveActorKind === 'trainer' ? (
                      <select
                        id="check-skill"
                        value={trainerSkill}
                        onChange={(e) => setTrainerSkill(e.target.value)}
                        className="pr-input"
                      >
                        <option value="none">
                          {t('skillCheck.noSkillOption')}
                        </option>
                        {TRAINER_SKILL_GROUPS.map((g, groupIdx) => {
                          const groupKey = TRAINER_SKILL_GROUP_KEYS[groupIdx];
                          const groupTitle = groupKey
                            ? t(`trainer.skillGroup.${groupKey}`)
                            : g.title;
                          return (
                            <optgroup key={g.title} label={groupTitle}>
                              {g.items.map((it) => (
                                <option key={it.key} value={it.key}>
                                  {getLocalizedSkillLabel(it.key, lang)} (
                                  {trainer.skills?.[it.key] ?? 0})
                                </option>
                              ))}
                            </optgroup>
                          );
                        })}
                        {(trainer.extraSkills ?? []).length > 0 && (
                          <optgroup label={t('skillCheck.extraSkillsGroup')}>
                            {(trainer.extraSkills ?? []).map((ex) => (
                              <option key={ex.id} value={`extra:${ex.id}`}>
                                {ex.name} ({ex.value})
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    ) : (
                      <select
                        id="check-skill"
                        value={pokemonSkill}
                        onChange={(e) =>
                          setPokemonSkill(
                            e.target.value as PokemonSkillKey | 'none',
                          )
                        }
                        className="pr-input"
                      >
                        <option value="none">
                          {t('skillCheck.noSkillOption')}
                        </option>
                        {POKEMON_SKILL_LIST.map((it) => (
                          <option key={it.key} value={it.key}>
                            {getLocalizedSkillLabel(it.key, lang)} (
                            {selectedPokemon?.skills[it.key] ?? 0})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </>
              )}

              <div
                className={
                  effectiveActorKind === 'custom' ? 'sm:col-span-2' : undefined
                }
              >
                <label
                  htmlFor="check-diff"
                  className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                >
                  {t('skillCheck.difficultyLabel')}
                </label>
                <input
                  id="check-diff"
                  type="number"
                  min={1}
                  max={10}
                  value={difficultyDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setDifficultyDraft(raw);
                    if (raw.trim() !== '') {
                      setDifficulty(clampInt(raw, 1, 10, difficulty));
                    }
                  }}
                  onBlur={() => {
                    const next = clampInt(difficultyDraft, 1, 10, 1);
                    setDifficulty(next);
                    setDifficultyDraft(String(next));
                  }}
                  className="pr-input font-mono-num font-bold"
                />
              </div>

              {effectiveActorKind !== 'custom' && (
                <div>
                  <label
                    htmlFor="check-mod"
                    className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                  >
                    {t('skillCheck.extraDiceLabel')}
                  </label>
                  <input
                    id="check-mod"
                    type="number"
                    min={-5}
                    max={5}
                    value={extraDiceDraft}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setExtraDiceDraft(raw);
                      if (raw.trim() !== '' && raw.trim() !== '-') {
                        setExtraDice(clampInt(raw, -5, 5, extraDice));
                      }
                    }}
                    onBlur={() => {
                      const next = clampInt(extraDiceDraft, -5, 5, 0);
                      setExtraDice(next);
                      setExtraDiceDraft(String(next));
                    }}
                    className="pr-input font-mono-num font-bold"
                  />
                </div>
              )}

              <div className="sm:col-span-2">
                <label
                  htmlFor="check-context"
                  className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                >
                  {t('skillCheck.contextLabel')}
                </label>
                <input
                  id="check-context"
                  type="text"
                  value={contextLabel}
                  onChange={(e) => setContextLabel(e.target.value)}
                  placeholder={t('skillCheck.contextPlaceholder')}
                  className="pr-input"
                />
              </div>
            </div>

            {/* Will Point options */}
            {canEditStandardActorWill && (
              <div className="pr-panel-inset space-y-2.5 px-3.5 py-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <CheckboxField
                    inline
                    gap="1.5"
                    inputSize="md"
                    checked={spendWill}
                    onChange={(e) => setSpendWill(e.target.checked)}
                    accentClassName="accent-[var(--pr-accent-sky)]"
                    className="font-medium text-[var(--pr-text)]"
                  >
                    <WillShieldIcon
                      size={14}
                      className="text-[var(--pr-accent-sky)]"
                    />
                    <span>{t('skillCheck.spendWillLabel')}</span>
                  </CheckboxField>

                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      htmlFor="check-ignore-pain"
                      className="inline-flex items-center gap-1.5 font-medium text-[var(--pr-text)]"
                    >
                      <span>{t('skillCheck.endurePainLabel')}</span>
                      {activePainPenalty > 0 && !isPainImmuneAttr && (
                        <span className="font-mono-num rounded border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)]">
                          −{activePainPenalty}
                        </span>
                      )}
                    </label>
                    <select
                      id="check-ignore-pain"
                      value={effectiveIgnoredPain}
                      disabled={maxIgnorablePain === 0}
                      onChange={(e) =>
                        setIgnoredPainSuccesses(
                          clampInt(e.target.value, 0, maxIgnorablePain, 0),
                        )
                      }
                      className="pr-input min-h-8 w-auto py-1 text-xs disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {maxIgnorablePain === 0 ? (
                        <option value={0}>
                          {isPainImmuneAttr
                            ? t('skillCheck.endurePainImmune', {
                                attr: getLocalizedAttributeLabel(
                                  activeAttr,
                                  lang,
                                ),
                              })
                            : t('skillCheck.endurePainNone')}
                        </option>
                      ) : (
                        <>
                          <option value={0}>
                            {t('skillCheck.endurePainZero')}
                          </option>
                          {Array.from(
                            { length: maxIgnorablePain },
                            (_, i) => i + 1,
                          ).map((n) => (
                            <option key={n} value={n}>
                              {n === activePainPenalty
                                ? t('skillCheck.endurePainFull', { cost: n })
                                : t('skillCheck.endurePainPartial', {
                                    cost: n,
                                    remaining: activePainPenalty - n,
                                  })}
                            </option>
                          ))}
                        </>
                      )}
                    </select>
                  </div>
                </div>

                {hasInsufficientWill && (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-lg border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] px-2.5 py-2 text-[11px] text-[var(--pr-text)]"
                  >
                    <AlertTriangle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-gold)]"
                      aria-hidden="true"
                    />
                    <span>
                      {t('skillCheck.insufficientWill', {
                        available: activeCurWill,
                        required: plannedWillCost,
                      })}
                    </span>
                  </div>
                )}
              </div>
            )}

            {renderSecretRollToggle()}

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleRoll()}
              className="pr-btn-primary min-h-11 w-full rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50"
            >
              {effectiveSecretRoll ? (
                <EyeOff className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <D6SuccessIcon size={17} />
              )}
              <span>
                {submitting
                  ? t('skillCheck.sending')
                  : effectiveSecretRoll
                    ? t('skillCheck.secret.rollButton', {
                        pool: standardPoolPreview,
                      })
                    : isLive
                      ? t('skillCheck.rollButtonLive', {
                          pool: standardPoolPreview,
                        })
                      : t('skillCheck.rollButton', {
                          pool: standardPoolPreview,
                        })}
              </span>
              {!submitting && netPainPenalty > 0 && (
                <span className="font-mono-num rounded-md border border-white/30 bg-black/25 px-1.5 py-0.5 text-[11px] font-bold text-white">
                  {t('skillCheck.painPenaltyBadge', { penalty: netPainPenalty })}
                </span>
              )}
            </button>

            {latest && latestEntry && (
              <div
                className={`pr-card-editorial space-y-2.5 p-4 ${
                  latestEntry.isSecret
                    ? 'border-[var(--pr-accent-violet)]/55'
                    : latest.succeeded
                      ? 'border-[var(--pr-accent-emerald)]/55'
                      : 'border-[var(--pr-accent-crimson)]/55'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-display font-bold text-[var(--pr-text)]">
                      {latest.actorName} — {latest.attributeLabel}
                      {latestHasSkill ? ` + ${latest.skillLabel}` : ''}
                    </span>
                    {latestEntry.isSecret && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet-text)]">
                        <EyeOff className="h-3 w-3" aria-hidden="true" />
                        <span>{t('skillCheck.secret.badge')}</span>
                      </span>
                    )}
                  </div>
                  <span
                    className={`font-mono-num inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-bold ${
                      latest.succeeded
                        ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                        : 'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)]'
                    }`}
                  >
                    {latest.isCriticalSuccess && (
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                    )}
                    {latest.netSuccesses} / {latest.requiredSuccesses}{' '}
                    {t('skillCheck.succShort')}
                  </span>
                </div>
                <DiceTray
                  dice={latest.diceRoll.dice}
                  label={t('skillCheck.diceResultLabel')}
                />
                <p className="text-xs text-[var(--pr-text-muted)]">
                  {latest.summaryText}
                </p>
                {latestEntry.isSecret && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--pr-border)] pt-2">
                    {latestEntry.revealed ? (
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-emerald-text)]">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('skillCheck.secret.revealedBadge')}</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRevealStandardRoll(latestEntry.id)}
                        className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-violet)]/55 bg-[var(--pr-chip-violet-bg)] px-3 py-1 text-[11px] font-bold text-[var(--pr-accent-violet-text)] transition-colors hover:bg-[var(--pr-accent-violet)]/20"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('skillCheck.secret.revealButton')}</span>
                      </button>
                    )}
                  </div>
                )}
                {activeExtendedCheck?.status === 'active' &&
                  latestRollId &&
                  !latestEntry.isSecret && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--pr-border)] pt-2">
                      {latestRollId in submittedRollIds ? (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-emerald-text)]">
                          <CheckCircle2
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>
                            {t('skillCheck.extended.contributionSent', {
                              count: submittedRollIds[latestRollId] ?? 0,
                            })}
                          </span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() =>
                            void handleSubmitExtendedContribution(
                              latestRollId,
                              latest,
                            )
                          }
                          className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1 text-[11px] font-extrabold text-[var(--pr-on-gold)] hover:opacity-90 disabled:opacity-50"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {submitting
                              ? t('skillCheck.extended.sendingShort')
                              : t('skillCheck.extended.sendBtn', {
                                  count: latest.netSuccesses,
                                })}
                          </span>
                        </button>
                      )}
                      <StatusMessage
                        as="span"
                        variant="status"
                        className="text-[11px] font-semibold text-[var(--pr-accent-emerald)]"
                      >
                        {extendedFeedback}
                      </StatusMessage>
                    </div>
                  )}
              </div>
            )}

            {history.length > 1 && (
              <div className="space-y-1.5 border-t border-[var(--pr-border)] pt-3">
                <h3 className="font-display text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  {t('skillCheck.recentChecks')}
                </h3>
                <ul className="space-y-1 text-xs text-[var(--pr-text-muted)]">
                  {history.slice(1, 5).map((h) => (
                    <li
                      key={h.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5"
                    >
                      <span className="min-w-0 flex-1">{h.result.summaryText}</span>
                      {h.isSecret &&
                        (h.revealed ? (
                          <span className="shrink-0 rounded border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald-text)]">
                            {t('skillCheck.secret.revealedBadge')}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleRevealStandardRoll(h.id)}
                            className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/20"
                          >
                            <Eye className="h-3 w-3" aria-hidden="true" />
                            <span>{t('skillCheck.secret.revealButton')}</span>
                          </button>
                        ))}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {renderOpposedSideCard(
                t('skillCheck.opposed.sideA'),
                'opp-a',
                sideA,
                setSideA,
                sideAContext,
              )}
              {renderOpposedSideCard(
                t('skillCheck.opposed.sideB'),
                'opp-b',
                sideB,
                setSideB,
                sideBContext,
              )}
            </div>

            <div>
              <label
                htmlFor="opposed-context"
                className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
              >
                {t('skillCheck.opposed.contextLabel')}
              </label>
              <input
                id="opposed-context"
                type="text"
                value={contextLabel}
                onChange={(e) => setContextLabel(e.target.value)}
                placeholder={t('skillCheck.opposed.contextPlaceholder')}
                className="pr-input"
              />
            </div>

            {renderSecretRollToggle()}

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleOpposedRoll()}
              className="pr-btn-primary min-h-11 w-full rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50"
            >
              {effectiveSecretRoll ? (
                <EyeOff className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <Swords className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {submitting
                  ? t('skillCheck.sending')
                  : effectiveSecretRoll
                    ? t('skillCheck.secret.opposedRollButton')
                    : isLive
                      ? t('skillCheck.opposed.rollButtonLive')
                      : t('skillCheck.opposed.rollButton')}
              </span>
              {!submitting && (
                <span className="font-mono-num rounded-md border border-white/30 bg-black/25 px-1.5 py-0.5 text-[11px] font-bold text-white">
                  {sideAContext.poolPreview} d6 vs {sideBContext.poolPreview} d6
                </span>
              )}
            </button>

            {latestOpposed && latestOpposedEntry && (
              <div
                role="status"
                aria-live="polite"
                className={`pr-card-editorial space-y-3 p-4 ${
                  latestOpposedEntry.isSecret
                    ? 'border-[var(--pr-accent-violet)]/55'
                    : latestOpposed.winner === 'tie'
                      ? 'border-[var(--pr-accent-gold)]/55'
                      : 'border-[var(--pr-accent-emerald)]/55'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-display font-bold text-[var(--pr-text)]">
                      {latestOpposed.contenderA.name} vs{' '}
                      {latestOpposed.contenderB.name}
                    </span>
                    {latestOpposedEntry.isSecret && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet-text)]">
                        <EyeOff className="h-3 w-3" aria-hidden="true" />
                        <span>{t('skillCheck.secret.badge')}</span>
                      </span>
                    )}
                  </div>
                  <span
                    className={`rounded-md border px-2.5 py-0.5 font-extrabold ${
                      latestOpposed.winner === 'tie'
                        ? 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                        : 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                    }`}
                  >
                    {latestOpposed.winner === 'tie'
                      ? t('skillCheck.opposed.tieBadge')
                      : t('skillCheck.opposed.winBadge', {
                          winner: latestOpposed.winnerName ?? '',
                          margin: latestOpposed.netMargin,
                        })}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {[latestOpposed.contenderA, latestOpposed.contenderB].map(
                    (contender, idx) => {
                      const contenderLabel = contender.attributeKey
                        ? contender.skillKey
                          ? `${getLocalizedAttributeLabel(contender.attributeKey, lang)} + ${getLocalizedSkillLabel(contender.skillKey, lang)}`
                          : contender.customSkillLabel
                            ? `${getLocalizedAttributeLabel(contender.attributeKey, lang)} + ${contender.customSkillLabel}`
                            : getLocalizedAttributeLabel(
                                contender.attributeKey,
                                lang,
                              )
                        : contender.labelIt;
                      return (
                        <div key={idx} className="pr-panel-inset p-2.5">
                          <DiceTray
                            dice={contender.diceRoll.dice}
                            label={`${contender.name} (${contenderLabel}) → ${contender.netSuccesses} ${t('skillCheck.succShort')}`}
                          />
                        </div>
                      );
                    },
                  )}
                </div>

                <p className="text-xs text-[var(--pr-text-muted)]">
                  {latestOpposed.summaryText}
                </p>

                {latestOpposedEntry.isSecret && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--pr-border)] pt-2">
                    {latestOpposedEntry.revealed ? (
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-emerald-text)]">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('skillCheck.secret.revealedBadge')}</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          handleRevealOpposedRoll(latestOpposedEntry.id)
                        }
                        className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--pr-accent-violet)]/55 bg-[var(--pr-chip-violet-bg)] px-3 py-1 text-[11px] font-bold text-[var(--pr-accent-violet-text)] transition-colors hover:bg-[var(--pr-accent-violet)]/20"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('skillCheck.secret.revealButton')}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {opposedHistory.length > 1 && (
              <div className="space-y-1.5 border-t border-[var(--pr-border)] pt-3">
                <h3 className="font-display text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  {t('skillCheck.opposed.recentContests')}
                </h3>
                <ul className="space-y-1 text-xs text-[var(--pr-text-muted)]">
                  {opposedHistory.slice(1, 5).map((h) => (
                    <li
                      key={h.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5"
                    >
                      <span className="min-w-0 flex-1">
                        {h.result.summaryText}
                      </span>
                      {h.isSecret &&
                        (h.revealed ? (
                          <span className="shrink-0 rounded border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald-text)]">
                            {t('skillCheck.secret.revealedBadge')}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleRevealOpposedRoll(h.id)}
                            className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet-text)] hover:bg-[var(--pr-accent-violet)]/20"
                          >
                            <Eye className="h-3 w-3" aria-hidden="true" />
                            <span>{t('skillCheck.secret.revealButton')}</span>
                          </button>
                        ))}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
          </>
        )}

        {dialogView === 'medicine' && (
          <div className="space-y-4">
            <div className="pr-card-editorial">
              <div className="px-3.5 py-2.5 text-xs">
                <p className="font-display flex items-center gap-1.5 font-bold text-[var(--pr-accent-emerald)]">
                  <Stethoscope className="h-4 w-4" aria-hidden="true" />
                  {t('skillCheck.medicine.title')}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--pr-text-muted)]">
                  {t('skillCheck.medicine.formulaPrefix', {
                    cleverLabel: getLocalizedAttributeLabel('clever', lang),
                    clever: trainer.socialAttributes?.clever ?? 1,
                    medicineLabel: getLocalizedSkillLabel('medicine', lang),
                    medicine: trainer.skills?.medicine ?? 0,
                    rankBonus: (RANK_CONFIGS[trainer.rank] ?? RANK_CONFIGS.starter)
                      .skillRollBonusDice,
                    mod:
                      medicineBonusDice !== 0
                        ? ` ${medicineBonusDice > 0 ? '+' : ''}${medicineBonusDice}`
                        : '',
                  })}{' '}
                  <strong className="font-mono-num text-[var(--pr-text)]">
                    {medicinePoolPreview} d6
                  </strong>
                </p>
              </div>
            </div>

            {medicineTargetOptions.length === 0 ? (
              <div className="pr-panel-inset p-4 text-center text-xs text-[var(--pr-text-muted)]">
                {t('skillCheck.medicine.emptyTeam')}
              </div>
            ) : (
              <>
                {/* 1. Target Pokémon */}
                <div>
                  <label
                    htmlFor="med-target"
                    className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                  >
                    {t('skillCheck.medicine.stepTarget')}
                  </label>
                  <select
                    id="med-target"
                    value={activeMedicineTarget?.key ?? ''}
                    onChange={(e) => {
                      setMedicineTargetKey(e.target.value);
                      setMedicineResultMsg(null);
                    }}
                    className="pr-input"
                  >
                    {medicineTargetOptions.map((opt) => {
                      const lethal = opt.pokemon.lethalDamage ?? 0;
                      const statusLabels = formatStatusLabels(
                        opt.pokemon.statuses,
                        lang,
                      );
                      const statusTxt = statusLabels
                        ? t('skillCheck.medicine.statusOptionSuffix', {
                            labels: statusLabels,
                          })
                        : '';
                      const lethalTxt =
                        lethal > 0
                          ? t('skillCheck.medicine.lethalOptionSuffix', {
                              count: lethal,
                            })
                          : '';
                      const ownerTxt =
                        isLive && isMasterOrLocal ? ` (${opt.ownerName})` : '';
                      return (
                        <option key={opt.key} value={opt.key}>
                          {opt.pokemon.nickname}
                          {ownerTxt} — {t('skillCheck.medicine.hpShort')}{' '}
                          {opt.pokemon.currentHp}/{opt.maxHp}
                          {lethalTxt}
                          {statusTxt}
                        </option>
                      );
                    })}
                  </select>
                  {activeMedicineTarget && (() => {
                    const targetStatuses = activeMedicineTarget.pokemon.statuses ?? [];
                    const targetStatusLabels = formatStatusLabels(
                      targetStatuses,
                      lang,
                    );
                    return (
                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[var(--pr-text)]">
                        <HpHeartIcon
                          size={12}
                          className="text-[var(--pr-accent-crimson-text)]"
                        />
                        {t('skillCheck.medicine.hpShort')}:{' '}
                        <strong className="font-mono-num">
                          {activeMedicineTarget.pokemon.currentHp}/
                          {activeMedicineTarget.maxHp}
                        </strong>
                      </span>
                      <span
                        className={`rounded-md border px-2 py-0.5 font-medium ${
                          (activeMedicineTarget.pokemon.lethalDamage ?? 0) > 0
                            ? 'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)]'
                            : 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
                        }`}
                      >
                        {t('skillCheck.medicine.lethalBadgeLabel')}{' '}
                        <strong className="font-mono-num">
                          {activeMedicineTarget.pokemon.lethalDamage ?? 0}
                        </strong>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium ${
                          targetStatuses.length > 0
                            ? 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                            : 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
                        }`}
                      >
                        {targetStatuses[0] && (
                          <StatusIcon
                            status={targetStatuses[0].id}
                            size={12}
                          />
                        )}
                        {t('skillCheck.medicine.statusBadgeLabel')}{' '}
                        {targetStatusLabels || t('common.none')}
                      </span>
                    </div>
                    );
                  })()}
                </div>

                {/* 2. Treatment mode */}
                <div>
                  <span className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]">
                    {t('skillCheck.medicine.stepTreatment')}
                  </span>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                    {(
                      [
                        {
                          id: 'hp',
                          labelKey: 'skillCheck.medicine.modeHpLabel' as const,
                          descKey: 'skillCheck.medicine.modeHpDesc' as const,
                        },
                        {
                          id: 'lethal',
                          labelKey: 'skillCheck.medicine.modeLethalLabel' as const,
                          descKey: 'skillCheck.medicine.modeLethalDesc' as const,
                        },
                        {
                          id: 'status',
                          labelKey: 'skillCheck.medicine.modeStatusLabel' as const,
                          descKey: 'skillCheck.medicine.modeStatusDesc' as const,
                        },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={medicineMode === m.id}
                        onClick={() => {
                          setMedicineMode(m.id);
                          setMedicineResultMsg(null);
                        }}
                        className={`rounded-lg border p-2.5 text-left text-xs transition-colors ${
                          medicineMode === m.id
                            ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-text)]'
                            : 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:border-[var(--pr-border-strong)] hover:text-[var(--pr-text)]'
                        }`}
                      >
                        <div className="font-bold">{t(m.labelKey)}</div>
                        <div className="text-[10px] opacity-80">{t(m.descKey)}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 3. Optional backpack item & dice modifiers */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="med-item"
                      className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                    >
                      {t('skillCheck.medicine.stepItem')}
                    </label>
                    <select
                      id="med-item"
                      value={medicineItemId}
                      onChange={(e) => setMedicineItemId(e.target.value)}
                      className="pr-input text-xs"
                    >
                      <option value="">
                        {t('skillCheck.medicine.noItemOption')}
                      </option>
                      {medicineInventoryOptions.map((it) => (
                        <option key={it.itemId} value={it.itemId}>
                          {it.label} (x{it.qty})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label
                        htmlFor="med-bonus"
                        className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                      >
                        {t('skillCheck.medicine.diceModLabel')}
                      </label>
                      <input
                        id="med-bonus"
                        type="number"
                        min={-5}
                        max={5}
                        value={medicineBonusDiceDraft}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setMedicineBonusDiceDraft(raw);
                          if (raw.trim() !== '' && raw.trim() !== '-') {
                            setMedicineBonusDice(
                              clampInt(raw, -5, 5, medicineBonusDice),
                            );
                          }
                        }}
                        onBlur={() => {
                          const next = clampInt(medicineBonusDiceDraft, -5, 5, 0);
                          setMedicineBonusDice(next);
                          setMedicineBonusDiceDraft(String(next));
                        }}
                        className="pr-input font-mono-num px-2 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="med-diff"
                        className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                      >
                        {t('skillCheck.medicine.difficultyLabel')}
                      </label>
                      <input
                        id="med-diff"
                        type="number"
                        min={1}
                        max={10}
                        value={medicineDifficultyDraft}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setMedicineDifficultyDraft(raw);
                          if (raw.trim() !== '') {
                            setMedicineDifficulty(
                              clampInt(raw, 1, 10, medicineDifficulty),
                            );
                          }
                        }}
                        onBlur={() => {
                          const next = clampInt(medicineDifficultyDraft, 1, 10, 1);
                          setMedicineDifficulty(next);
                          setMedicineDifficultyDraft(String(next));
                        }}
                        className="pr-input font-mono-num px-2 text-xs font-bold"
                      />
                    </div>
                  </div>
                </div>

                {isMasterOrLocal && (
                  <CheckboxField
                    inline
                    inputSize="md"
                    checked={medicineOverride}
                    onChange={(e) => setMedicineOverride(e.target.checked)}
                    accentClassName="accent-[var(--pr-accent-gold)]"
                    className="text-xs font-semibold text-[var(--pr-accent-gold)]"
                  >
                    <span>{t('skillCheck.medicine.overrideLabel')}</span>
                  </CheckboxField>
                )}

                {/* 4. Action buttons */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={medicineBusy}
                    onClick={handleRollMedicine}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--pr-accent-gold)] px-4 py-2.5 text-sm font-extrabold text-[var(--pr-on-gold)] transition-opacity hover:opacity-90 disabled:opacity-40"
                  >
                    <D6SuccessIcon size={16} />
                    <span>
                      {t('skillCheck.medicine.rollButton', {
                        pool: medicinePoolPreview,
                      })}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={
                      medicineBusy ||
                      (!medicineRoll && !(isMasterOrLocal && medicineOverride))
                    }
                    onClick={() => void handleApplyMedicine()}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--pr-accent-emerald)] px-4 py-2.5 text-sm font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90 disabled:opacity-40"
                  >
                    <Stethoscope className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {medicineBusy
                        ? t('skillCheck.medicine.applying')
                        : t('skillCheck.medicine.applyButton')}
                    </span>
                  </button>
                </div>

                {/* Roll preview */}
                {medicineRoll && (
                  <div
                    role="status"
                    className={`pr-card-editorial space-y-2 p-3.5 text-xs ${
                      medicineRoll.succeeded
                        ? 'border-[var(--pr-accent-emerald)]/55'
                        : 'border-[var(--pr-accent-crimson)]/55'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display font-bold text-[var(--pr-text)]">
                        {t('skillCheck.medicine.resultTitle', {
                          pool: medicineRoll.dicePool,
                        })}
                      </span>
                      <span
                        className={`font-mono-num rounded-md border px-2 py-0.5 font-bold ${
                          medicineRoll.succeeded
                            ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                            : 'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)]'
                        }`}
                      >
                        {medicineRoll.successes} / {medicineRoll.difficulty}{' '}
                        {t('skillCheck.succShort')}
                      </span>
                    </div>
                    <DiceTray
                      dice={medicineRoll.roll.dice}
                      label={t('skillCheck.medicine.diceLabel')}
                    />
                    <p className="text-[var(--pr-text-muted)]">
                      {formatMedicineRollSummary(medicineRoll, t)}
                    </p>
                  </div>
                )}

                {/* Apply feedback */}
                {medicineResultMsg && (
                  <div
                    role="status"
                    className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                      medicineResultMsg.ok
                        ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                        : 'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)]'
                    }`}
                  >
                    {medicineResultMsg.text}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
      </div>
    </dialog>
  );
}

