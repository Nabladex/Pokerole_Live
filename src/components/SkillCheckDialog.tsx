import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CheckboxField } from './ui/CheckboxField';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Flag,
  Plus,
  Sparkles,
  Stethoscope,
  Swords,
  X,
} from 'lucide-react';
import {
  RANK_CONFIGS,
  STATUS_LABELS_IT,
  TRAINER_ATTR_LABELS_IT,
  TRAINER_SKILL_GROUPS,
  calculateDerivedStats,
  calculateTrainerDerivedStats,
  compareSkillCheckResults,
  evaluateMedicineCheck,
  getEffectivePhysicalAttribute,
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
  SocialAttributeKey,
  Trainer,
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
): string {
  if (!Array.isArray(statuses) || statuses.length === 0) return '';
  return statuses
    .map((s) => STATUS_LABELS_IT[s.id] ?? s.id)
    .filter(Boolean)
    .join(', ');
}

type TrainerAttrKey =
  | 'strength'
  | 'dexterity'
  | 'vitality'
  | 'insight'
  | SocialAttributeKey
  | 'will';

type OpposedSourceKind = 'trainer' | 'pokemon' | 'custom';

interface OpposedSideState {
  source: OpposedSourceKind;
  pokemonKey: string;
  trainerAttr: TrainerAttrKey;
  trainerSkill: string;
  pokemonAttr: AttributeOrTraitKey;
  pokemonSkill: PokemonSkillKey | 'none';
  extraDice: number;
  extraDiceDraft: string;
  spendWill: boolean;
  customName: string;
  customPool: number;
  customPoolDraft: string;
  customBonusSuccesses: number;
  customBonusSuccessesDraft: string;
}

interface RosterPokemonOption {
  key: string;
  label: string;
  pokemon: PokemonInstance;
  isLocalOwned: boolean;
}

const TRAINER_ATTR_LIST: TrainerAttrKey[] = [
  'strength',
  'dexterity',
  'vitality',
  'insight',
  'tough',
  'cool',
  'beauty',
  'cute',
  'clever',
  'will',
];

const POKEMON_ATTR_LIST: Array<{ key: AttributeOrTraitKey; label: string }> = [
  { key: 'strength', label: 'Forza' },
  { key: 'dexterity', label: 'Destrezza' },
  { key: 'vitality', label: 'Vitalità' },
  { key: 'special', label: 'Speciale' },
  { key: 'insight', label: 'Percezione' },
  { key: 'tough', label: 'Grinta' },
  { key: 'cool', label: 'Classe' },
  { key: 'beauty', label: 'Bellezza' },
  { key: 'cute', label: 'Grazia' },
  { key: 'clever', label: 'Acume' },
  { key: 'will', label: 'Volontà' },
];

const POKEMON_SKILL_LIST: Array<{ key: PokemonSkillKey; label: string }> = [
  { key: 'alert', label: 'Allerta' },
  { key: 'athletic', label: 'Atletica' },
  { key: 'nature', label: 'Natura' },
  { key: 'stealth', label: 'Furtività' },
  { key: 'charm', label: 'Fascino' },
  { key: 'etiquette', label: 'Etichetta' },
  { key: 'intimidate', label: 'Intimidire' },
  { key: 'perform', label: 'Esibire' },
  { key: 'brawl', label: 'Rissa' },
  { key: 'channel', label: 'Incanalare' },
  { key: 'clash', label: 'Contrasto' },
  { key: 'evasion', label: 'Evasione' },
];

const TRAINER_PRESETS: Array<{
  label: string;
  attr: TrainerAttrKey;
  skill: TrainerSkillKey;
}> = [
  { label: 'Esplorazione (Per + Allerta)', attr: 'insight', skill: 'alert' },
  { label: 'Furtività (Des + Furtività)', attr: 'dexterity', skill: 'stealth' },
  { label: 'Sopravvivenza (Per + Natura)', attr: 'insight', skill: 'nature' },
  { label: 'Primo Soccorso (Acume + Medicina)', attr: 'clever', skill: 'medicine' },
  { label: 'Ricerca (Acume + Scienza)', attr: 'clever', skill: 'science' },
  { label: 'Artigianato / Ball (Des + Artig.)', attr: 'dexterity', skill: 'crafts' },
  { label: 'Persuasione (Grazia + Empatia)', attr: 'cute', skill: 'empathy' },
  { label: 'Intimidire (Grinta + Intimidire)', attr: 'tough', skill: 'intimidate' },
];

export const POKEMON_PRESETS: Array<{
  label: string;
  attr: AttributeOrTraitKey;
  skill: PokemonSkillKey;
}> = [
  { label: 'Esplorazione (Per + Allerta)', attr: 'insight', skill: 'alert' },
  { label: 'Atletica (For + Atletica)', attr: 'strength', skill: 'athletic' },
  { label: 'Furtività (Des + Furtività)', attr: 'dexterity', skill: 'stealth' },
  { label: 'Natura (Per + Natura)', attr: 'insight', skill: 'nature' },
  { label: 'Intimidire (Grinta + Intimidire)', attr: 'tough', skill: 'intimidate' },
  { label: 'Fascino (Grazia + Fascino)', attr: 'cute', skill: 'charm' },
  { label: 'Esibizione (Classe + Esibire)', attr: 'cool', skill: 'perform' },
  { label: 'Schivata (Des + Evasione)', attr: 'dexterity', skill: 'evasion' },
];

export function getPokemonAttributeRating(
  pokemon: PokemonInstance | null,
  attr: AttributeOrTraitKey,
  derived: ReturnType<typeof calculateDerivedStats> | null,
): number {
  if (!pokemon) return 0;
  if (attr === 'will') {
    return derived?.maxWill ?? (pokemon.attributes.insight ?? 1) + 2;
  }
  if (
    attr === 'strength' ||
    attr === 'dexterity' ||
    attr === 'vitality' ||
    attr === 'special' ||
    attr === 'insight'
  ) {
    return pokemon.attributes[attr] ?? 1;
  }
  return pokemon.socialAttributes?.[attr] ?? 1;
}

export function computeStandardPoolPreview(params: {
  actorKind: 'trainer' | 'pokemon';
  trainer: Trainer;
  trainerDerived: ReturnType<typeof calculateTrainerDerivedStats>;
  trainerAttr: TrainerAttrKey;
  trainerSkill: string;
  pokemon: PokemonInstance | null;
  pokemonDerived: ReturnType<typeof calculateDerivedStats> | null;
  pokemonSpeciesId?: string;
  pokemonAttr: AttributeOrTraitKey;
  pokemonSkill: PokemonSkillKey | 'none';
  extraDice: number;
}): number {
  if (params.actorKind === 'trainer') {
    const { trainer, trainerDerived, trainerAttr, trainerSkill, extraDice } =
      params;
    const rankCfg = RANK_CONFIGS[trainer.rank] ?? RANK_CONFIGS.starter;
    const isParalyzed = (trainer.statuses ?? []).some(
      (s) => s.id === 'paralysis',
    );
    const effDex = isParalyzed
      ? Math.max(0, trainer.dexterity - 2)
      : trainer.dexterity;

    let attrValue = 1;
    if (trainerAttr === 'will') {
      attrValue = trainerDerived.maxWill;
    } else if (trainerAttr === 'dexterity') {
      attrValue = effDex;
    } else if (
      trainerAttr === 'strength' ||
      trainerAttr === 'vitality' ||
      trainerAttr === 'insight'
    ) {
      attrValue = trainer[trainerAttr];
    } else {
      attrValue = trainer.socialAttributes?.[trainerAttr] ?? 1;
    }

    let skillValue = 0;
    if (trainerSkill.startsWith('extra:')) {
      const extraSkillId = trainerSkill.slice(6);
      const found = (trainer.extraSkills ?? []).find(
        (s) => s.id === extraSkillId,
      );
      skillValue = found?.value ?? 0;
    } else if (trainerSkill !== 'none') {
      skillValue = trainer.skills?.[trainerSkill as TrainerSkillKey] ?? 0;
    }

    return Math.max(
      0,
      attrValue + skillValue + rankCfg.skillRollBonusDice + extraDice,
    );
  }

  const {
    pokemon,
    pokemonDerived,
    pokemonSpeciesId,
    pokemonAttr,
    pokemonSkill,
    extraDice,
  } = params;
  if (!pokemon) return 0;
  const rankCfg = RANK_CONFIGS[pokemon.rank] ?? RANK_CONFIGS.rookie;

  let attrValue = 1;
  if (pokemonAttr === 'will') {
    attrValue =
      pokemonDerived?.maxWill ?? (pokemon.attributes.insight ?? 1) + 2;
  } else if (
    pokemonAttr === 'strength' ||
    pokemonAttr === 'dexterity' ||
    pokemonAttr === 'vitality' ||
    pokemonAttr === 'special' ||
    pokemonAttr === 'insight'
  ) {
    attrValue = getEffectivePhysicalAttribute(pokemon, pokemonAttr, undefined, {
      speciesId: pokemonSpeciesId ?? pokemon.speciesId,
    });
  } else {
    attrValue = pokemon.socialAttributes?.[pokemonAttr] ?? 1;
  }

  const skillValue =
    pokemonSkill !== 'none' ? (pokemon.skills?.[pokemonSkill] ?? 0) : 0;

  return Math.max(
    0,
    attrValue + skillValue + rankCfg.skillRollBonusDice + extraDice,
  );
}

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

const POKEMON_SKILL_SET = new Set<string>(POKEMON_SKILL_LIST.map((s) => s.key));
const TRAINER_SKILL_SET = new Set<string>(
  TRAINER_SKILL_GROUPS.flatMap((g) => g.items.map((it) => it.key)),
);

function toTrainerAttr(attr?: AttributeOrTraitKey): TrainerAttrKey {
  if (!attr || attr === 'special') return 'insight';
  return attr;
}

export interface PrefillSelection {
  trainerAttr: TrainerAttrKey;
  trainerSkill: string;
  pokemonAttr: AttributeOrTraitKey;
  pokemonSkill: PokemonSkillKey | 'none';
}

export interface PrefillTokenUpdate {
  dialogView: 'skill' | 'medicine';
  checkMode: 'standard';
  attachToExtended: boolean;
  clearExtendedFeedback: boolean;
  selection: PrefillSelection | null;
}

export function resolvePrefillTrainerAttr(raw?: string): TrainerAttrKey {
  if (!raw) return 'insight';
  const normalized = raw.trim().toLowerCase();
  return TRAINER_ATTR_LIST.includes(normalized as TrainerAttrKey)
    ? (normalized as TrainerAttrKey)
    : 'insight';
}

export function resolvePrefillPokemonAttr(raw?: string): AttributeOrTraitKey {
  if (!raw) return 'vitality';
  const normalized = raw.trim().toLowerCase();
  return POKEMON_ATTR_LIST.some((a) => a.key === normalized)
    ? (normalized as AttributeOrTraitKey)
    : 'vitality';
}

export function resolvePrefillTrainerSkill(raw?: string): string {
  if (!raw) return 'alert';
  const normalized = raw.trim().toLowerCase();
  return TRAINER_SKILL_SET.has(normalized) ? normalized : 'alert';
}

export function resolvePrefillPokemonSkill(
  raw?: string,
): PokemonSkillKey | 'none' {
  if (!raw) return 'athletic';
  const normalized = raw.trim().toLowerCase();
  return POKEMON_SKILL_SET.has(normalized)
    ? (normalized as PokemonSkillKey)
    : 'athletic';
}

export function resolvePrefillSelection(
  prefillAttribute?: string,
  prefillSkill?: string,
): PrefillSelection {
  return {
    trainerAttr: resolvePrefillTrainerAttr(prefillAttribute),
    trainerSkill: resolvePrefillTrainerSkill(prefillSkill),
    pokemonAttr: resolvePrefillPokemonAttr(prefillAttribute),
    pokemonSkill: resolvePrefillPokemonSkill(prefillSkill),
  };
}

export function computePrefillTokenUpdate(params: {
  initialMode: 'standard' | 'extended' | 'medicine';
  hasMasterRequest: boolean;
  prefillAttribute?: string;
  prefillSkill?: string;
}): PrefillTokenUpdate {
  const isExtended = params.initialMode === 'extended';
  const shouldApplyPrefill =
    !params.hasMasterRequest &&
    (isExtended || params.initialMode === 'standard');
  return {
    dialogView: params.initialMode === 'medicine' ? 'medicine' : 'skill',
    checkMode: 'standard',
    attachToExtended: isExtended,
    clearExtendedFeedback: isExtended,
    selection: shouldApplyPrefill
      ? resolvePrefillSelection(params.prefillAttribute, params.prefillSkill)
      : null,
  };
}

export function SkillCheckDialog({
  open,
  onClose,
  data,
  masterRequest = null,
  masterRequestPending = false,
  onCompleteMasterRequest,
  initialMode = 'standard',
  extendedPrefillToken = 0,
  prefillAttribute,
  prefillSkill,
}: SkillCheckDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const rawTrainer = useGameStore((s) => s.trainer);
  const team = useGameStore((s) => s.team);
  const wildRoster = useGameStore((s) => s.wildRoster);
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
  const roomPlayerId = useRoomStore((s) => s.playerId);
  const appendRoomLog = useRoomStore((s) => s.appendRoomLog);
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

  const opposedPokemonOptions = useMemo<RosterPokemonOption[]>(() => {
    if (isLive) {
      return buildRoomCombatants(
        { players: roomPlayers ?? {}, wildRoster: roomWildRoster ?? [] },
        roomPlayerId,
      ).map((c) => ({
        key: c.refId,
        label: `${c.pokemon.nickname} (${c.ownerName})`,
        pokemon: c.pokemon,
        isLocalOwned: c.isLocalOwner,
      }));
    }
    const localTeamOpts: RosterPokemonOption[] = team.map((p) => ({
      key: `team:${p.instanceId}`,
      label: `${p.nickname} (Squadra)`,
      pokemon: p,
      isLocalOwned: true,
    }));
    const localWildOpts: RosterPokemonOption[] = wildRoster.map((w) => ({
      key: `wild:${w.instanceId}`,
      label: `${w.nickname} (Selvatico)`,
      pokemon: w,
      isLocalOwned: false,
    }));
    return [...localTeamOpts, ...localWildOpts];
  }, [isLive, roomPlayers, roomWildRoster, roomPlayerId, team, wildRoster]);

  const [dialogView, setDialogView] = useState<'skill' | 'medicine'>(
    initialMode === 'medicine' ? 'medicine' : 'skill',
  );
  const [checkMode, setCheckMode] = useState<'standard' | 'opposed'>('standard');
  const [actorKind, setActorKind] = useState<'trainer' | 'pokemon'>('trainer');
  const [selectedPokemonId, setSelectedPokemonId] = useState<string>(
    team[0]?.instanceId ?? '',
  );
  const [trainerAttr, setTrainerAttr] = useState<TrainerAttrKey>(() =>
    resolvePrefillTrainerAttr(prefillAttribute),
  );
  const [trainerSkill, setTrainerSkill] = useState<string>(() =>
    resolvePrefillTrainerSkill(prefillSkill),
  );
  const [pokemonAttr, setPokemonAttr] = useState<AttributeOrTraitKey>(() =>
    resolvePrefillPokemonAttr(prefillAttribute),
  );
  const [pokemonSkill, setPokemonSkill] = useState<PokemonSkillKey | 'none'>(
    () => resolvePrefillPokemonSkill(prefillSkill),
  );
  const [extraDice, setExtraDice] = useState<number>(0);
  const [extraDiceDraft, setExtraDiceDraft] = useState<string>('0');
  const [difficulty, setDifficulty] = useState<number>(1);
  const [difficultyDraft, setDifficultyDraft] = useState<string>('1');
  const [contextLabel, setContextLabel] = useState<string>('');
  const [spendWill, setSpendWill] = useState<boolean>(false);
  const [ignoredPainSuccesses, setIgnoredPainSuccesses] = useState<number>(0);
  const [history, setHistory] = useState<
    Array<{ result: SkillCheckResult; hasSkill: boolean }>
  >([]);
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

  if (extendedPrefillToken !== prevExtToken) {
    setPrevExtToken(extendedPrefillToken);
    const next = computePrefillTokenUpdate({
      initialMode,
      hasMasterRequest: Boolean(masterRequest),
      prefillAttribute,
      prefillSkill,
    });
    setDialogView(next.dialogView);
    setCheckMode(next.checkMode);
    setAttachToExtended(next.attachToExtended);
    if (next.clearExtendedFeedback) {
      setExtendedFeedback(null);
    }
    if (next.selection) {
      setTrainerAttr(next.selection.trainerAttr);
      setPokemonAttr(next.selection.pokemonAttr);
      setTrainerSkill(next.selection.trainerSkill);
      setPokemonSkill(next.selection.pokemonSkill);
    }
  }

  // Medicine guided mode state
  const [medicineTargetKey, setMedicineTargetKey] = useState<string>('');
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
    customName: 'Sfidante A',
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
    customName: 'Avversario / PNG',
    customPool: 4,
    customPoolDraft: '4',
    customBonusSuccesses: 0,
    customBonusSuccessesDraft: '0',
  }));

  const [opposedHistory, setOpposedHistory] = useState<
    OpposedSkillCheckResult[]
  >([]);

  const selectedPokemon = useMemo(
    () => team.find((p) => p.instanceId === selectedPokemonId) ?? team[0] ?? null,
    [team, selectedPokemonId],
  );

  const selectedPokemonDerived = useMemo(() => {
    if (!selectedPokemon || !data) return null;
    const sp = data.speciesMap[selectedPokemon.speciesId];
    if (!sp) return null;
    return calculateDerivedStats(selectedPokemon, sp, activeDefenseMode);
  }, [selectedPokemon, data, activeDefenseMode]);

  const activeAttr = actorKind === 'trainer' ? trainerAttr : pokemonAttr;
  const isPainImmuneAttr = activeAttr === 'vitality' || activeAttr === 'will';
  const activePainPenalty =
    actorKind === 'trainer'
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
    actorKind === 'trainer'
      ? (trainer.currentWill ?? trainerDerived.maxWill)
      : (selectedPokemon?.currentWill ?? 0);
  const plannedWillCost = (spendWill ? 1 : 0) + effectiveIgnoredPain;
  const hasInsufficientWill =
    plannedWillCost > 0 && activeCurWill < plannedWillCost;

  if (ignoredPainSuccesses > maxIgnorablePain) {
    setIgnoredPainSuccesses(maxIgnorablePain);
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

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
      masterRequest.subject === 'pokemon' && team.length > 0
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
    const firstTeamPokemon = team[0];
    if (effectiveSubject === 'pokemon' && firstTeamPokemon) {
      setSelectedPokemonId((prev) =>
        team.some((p) => p.instanceId === prev)
          ? prev
          : firstTeamPokemon.instanceId,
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
        customName: masterRequest.opposedLabel?.trim() || 'Avversario / Master',
        spendWill: false,
      }));
    } else {
      setCheckMode('standard');
    }
  }

  const handleRoll = async () => {
    if (submittingRef.current) return;
    let result: SkillCheckResult | null = null;
    const appliedIgnoredPain = Math.max(
      0,
      Math.min(ignoredPainSuccesses, maxIgnorablePain),
    );
    const willCost = (spendWill ? 1 : 0) + appliedIgnoredPain;

    if (actorKind === 'trainer') {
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
    } else if (selectedPokemon && data) {
      const sp = data.speciesMap[selectedPokemon.speciesId];
      if (!sp) return;
      const canPayWill = willCost === 0 || selectedPokemon.currentWill >= willCost;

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
        updatePokemon(selectedPokemon.instanceId, (p) => ({
          ...p,
          currentWill: Math.max(0, p.currentWill - willCost),
        }));
      }
    }

    if (!result) return;
    const hasSkill =
      actorKind === 'trainer'
        ? trainerSkill !== 'none'
        : pokemonSkill !== 'none';
    const rollId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setHistory((prev) => [{ result: result!, hasSkill }, ...prev.slice(0, 9)]);
    setLatestRollId(rollId);
    setExtendedFeedback(null);
    setSpendWill(false);
    setIgnoredPainSuccesses(0);

    if (isLive) {
      void appendRoomLog('check', result.summaryText);
    } else {
      appendCombatLog('check', result.summaryText);
    }

    const shouldSubmitExtended = Boolean(
      attachToExtended && activeExtendedCheck?.status === 'active',
    );
    const shouldCompleteMaster = Boolean(
      masterRequest && masterRequestPending && onCompleteMasterRequest,
    );

    if (!isLive) {
      if (shouldSubmitExtended) {
        const payload = {
          playerId: roomPlayerId || 'local',
          playerName: trainer.name.trim() || 'Allenatore',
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
          `Contributo inviato (+${result.netSuccesses} successi)`,
        );
      }
      if (shouldCompleteMaster && onCompleteMasterRequest) {
        const outcome = `${result.actorName}: ${result.netSuccesses}/${result.requiredSuccesses} succ. (${result.succeeded ? 'Riuscita' : 'Fallita'})`;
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
          playerName: trainer.name.trim() || 'Allenatore',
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
            `Contributo inviato (+${result.netSuccesses} successi)`,
          );
        } else {
          setExtendedFeedback(
            'Invio contributo Live non riuscito: riprova dal pulsante sotto.',
          );
        }
      }

      if (shouldCompleteMaster && onCompleteMasterRequest) {
        const outcome = `${result.actorName}: ${result.netSuccesses}/${result.requiredSuccesses} succ. (${result.succeeded ? 'Riuscita' : 'Fallita'})`;
        await Promise.resolve(onCompleteMasterRequest(outcome));
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSubmitExtendedContribution = async (
    rollId: string,
    result: SkillCheckResult,
  ) => {
    if (submittingRef.current) return;
    if (!activeExtendedCheck || activeExtendedCheck.status !== 'active') return;
    if (rollId in submittedRollIds) return;
    const payload = {
      playerId: roomPlayerId || 'local',
      playerName: trainer.name.trim() || 'Allenatore',
      actorName: result.actorName,
      successes: result.netSuccesses,
      diceRolled: result.dicePool,
      ...(contextLabel.trim() ? { note: contextLabel.trim() } : {}),
    };
    if (!isLive) {
      submitLocalExtendedCheckContribution(payload);
      setSubmittedRollIds((prev) => ({ ...prev, [rollId]: result.netSuccesses }));
      setExtendedFeedback(`Contributo inviato (+${result.netSuccesses} successi)`);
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
          `Contributo inviato (+${result.netSuccesses} successi)`,
        );
      } else {
        setExtendedFeedback(
          'Invio contributo Live non riuscito: riprova tra un istante.',
        );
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
          setExtendedFeedback('Impossibile avviare la Prova Estesa Live.');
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
        ownerName: trainer.name.trim() || 'Allenatore',
        isLocalOwner: true,
        pokemon: p,
        maxHp,
      };
    });
  }, [isLive, roomPlayers, roomWildRoster, roomPlayerId, isMasterOrLocal, team, data, activeDefenseMode, trainer.name]);

  const activeMedicineTarget = useMemo(
    () =>
      medicineTargetOptions.find((t) => t.key === medicineTargetKey) ??
      medicineTargetOptions[0] ??
      null,
    [medicineTargetOptions, medicineTargetKey],
  );

  const medicineInventoryOptions = useMemo(() => {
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
          label: meta?.nameIt ?? itemId,
          category: meta?.category ?? 'care',
          isMedical,
        };
      });
    items.sort((a, b) => {
      if (a.isMedical !== b.isMedical) return a.isMedical ? -1 : 1;
      return a.label.localeCompare(b.label, 'it');
    });
    return items;
  }, [trainer.inventory, data]);

  const standardPoolPreview = useMemo(
    () =>
      computeStandardPoolPreview({
        actorKind,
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
      }),
    [
      actorKind,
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
    setMedicineRoll(res);
    setMedicineResultMsg(null);
    if (isLive) {
      void appendRoomLog('check', res.summaryIt);
    } else {
      appendCombatLog('check', res.summaryIt);
    }
  };

  const handleApplyMedicine = async () => {
    if (medicineBusyRef.current) return;
    if (!activeMedicineTarget) {
      setMedicineResultMsg({
        ok: false,
        text: 'Seleziona un Pokémon bersaglio.',
      });
      return;
    }
    const successes = medicineRoll?.successes ?? 0;
    const consumedItemId = medicineItemId || undefined;
    const allowOverride = isMasterOrLocal && medicineOverride;
    const isReviveItem = consumedItemId
      ? Boolean(data?.itemsMap[consumedItemId]?.revive)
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
        });
        setMedicineResultMsg({ ok: res.ok, text: res.summaryIt });
        if (res.ok) {
          appendCombatLog('info', res.summaryIt);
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
      setMedicineResultMsg({ ok: res.ok, text: res.summaryIt });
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
    willSpentOnPokemonId: string | null;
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
        contender: skillCheckResultToOpposedContender(r),
        willSpentOnTrainer: canPayWill ? 1 : 0,
        willSpentOnPokemonId: null,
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
      const canPayWill = side.spendWill && opt.isLocalOwned && curPkmnWill >= 1;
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
        contender: skillCheckResultToOpposedContender(r, opt.pokemon.nickname),
        willSpentOnTrainer: 0,
        willSpentOnPokemonId: canPayWill ? opt.pokemon.instanceId : null,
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
        name: side.customName.trim() || 'Avversario',
        labelIt: `${safePool} d6${delta !== 0 ? ` (${delta > 0 ? '+' : ''}${delta} succ.)` : ''}`,
        dicePool: safePool,
        diceRoll,
        bonusSuccesses: bonus,
        penaltySuccesses: penalty,
        netSuccesses,
      },
      willSpentOnTrainer: 0,
      willSpentOnPokemonId: null,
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
          name: sideA.customName.trim() || 'Sfidante A',
          dicePool: sideA.customPool,
          bonusSuccesses: deltaA > 0 ? deltaA : 0,
          penaltySuccesses: deltaA < 0 ? Math.abs(deltaA) : 0,
        },
        sideB: {
          name: sideB.customName.trim() || 'Sfidante B',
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
      if (evalA.willSpentOnPokemonId) {
        const prevWill =
          remainingPokemonWillById.get(evalA.willSpentOnPokemonId) ?? 0;
        remainingPokemonWillById.set(
          evalA.willSpentOnPokemonId,
          Math.max(0, prevWill - 1),
        );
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
        const outcomeIt =
          winner === 'tie'
            ? `Pareggio (${evalA.contender.netSuccesses} a ${evalB.contender.netSuccesses}, margine 0)`
            : `Vince ${winnerName} (+${netMargin} ${netMargin === 1 ? 'successo netto' : 'successi netti'})!`;
        result = {
          contenderA: evalA.contender,
          contenderB: evalB.contender,
          winner,
          winnerName,
          netMargin,
          ...(contextLabel.trim() ? { contextLabel: contextLabel.trim() } : {}),
          summaryText: `⚔️ ${prefix}Tiro Contrapposto: ${evalA.contender.name} (${evalA.contender.dicePool} d6 → ${evalA.contender.netSuccesses} succ.) vs ${evalB.contender.name} (${evalB.contender.dicePool} d6 → ${evalB.contender.netSuccesses} succ.) → ${outcomeIt}`,
        };
      }

      const totalTrainerWill =
        evalA.willSpentOnTrainer + evalB.willSpentOnTrainer;
      if (totalTrainerWill > 0) {
        updateTrainer({
          currentWill: Math.max(0, initialTrainerWill - totalTrainerWill),
        });
      }

      const pokemonWillCostById = new Map<string, number>();
      if (evalA.willSpentOnPokemonId) {
        pokemonWillCostById.set(
          evalA.willSpentOnPokemonId,
          (pokemonWillCostById.get(evalA.willSpentOnPokemonId) ?? 0) + 1,
        );
      }
      if (evalB.willSpentOnPokemonId) {
        pokemonWillCostById.set(
          evalB.willSpentOnPokemonId,
          (pokemonWillCostById.get(evalB.willSpentOnPokemonId) ?? 0) + 1,
        );
      }
      for (const [pokemonId, cost] of pokemonWillCostById.entries()) {
        updatePokemon(pokemonId, (p) => ({
          ...p,
          currentWill: Math.max(0, p.currentWill - cost),
        }));
      }
    }

    if (!result) return;
    setOpposedHistory((prev) => [result!, ...prev.slice(0, 9)]);
    setSideA((s) => ({ ...s, spendWill: false }));
    setSideB((s) => ({ ...s, spendWill: false }));

    if (isLive) {
      void appendRoomLog('check', result.summaryText);
    } else {
      appendCombatLog('check', result.summaryText);
    }

    if (masterRequest && masterRequestPending && onCompleteMasterRequest) {
      const outcome =
        result.winner === 'tie'
          ? `${result.contenderA.name} (${result.contenderA.netSuccesses}) vs ${result.contenderB.name} (${result.contenderB.netSuccesses}) → Pareggio`
          : `${result.contenderA.name} (${result.contenderA.netSuccesses}) vs ${result.contenderB.name} (${result.contenderB.netSuccesses}) → Vince ${result.winnerName} (+${result.netMargin})`;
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

  const renderOpposedSideCard = (
    title: string,
    prefixId: string,
    side: OpposedSideState,
    setSide: React.Dispatch<React.SetStateAction<OpposedSideState>>,
  ) => {
    const activeOpt =
      opposedPokemonOptions.find((o) => o.key === side.pokemonKey) ??
      opposedPokemonOptions[0] ??
      null;

    const isSocialSideAttr =
      side.source === 'trainer'
        ? ['tough', 'cool', 'beauty', 'cute', 'clever'].includes(side.trainerAttr)
        : side.source === 'pokemon'
          ? ['tough', 'cool', 'beauty', 'cute', 'clever'].includes(side.pokemonAttr)
          : false;

    return (
      <div className="pr-panel-inset space-y-2.5 p-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-display font-bold text-[var(--pr-text)]">
            {title}
          </span>
          <div className="inline-flex rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-0.5">
            {(
              [
                { id: 'trainer', label: 'Allenatore' },
                { id: 'pokemon', label: 'Pokémon' },
                { id: 'custom', label: 'PNG / Pool' },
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
                  {tab.label}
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
                <span>Attributo ({trainer.name})</span>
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
                      {TRAINER_ATTR_LABELS_IT[k]} ({val})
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
                Abilità
              </label>
              <select
                id={`${prefixId}-tr-skill`}
                value={side.trainerSkill}
                onChange={(e) =>
                  setSide((s) => ({ ...s, trainerSkill: e.target.value }))
                }
                className="pr-input py-1.5 text-xs"
              >
                <option value="none">— Nessuna Abilità (0) —</option>
                {TRAINER_SKILL_GROUPS.map((g) => (
                  <optgroup key={g.title} label={g.title}>
                    {g.items.map((it) => (
                      <option key={it.key} value={it.key}>
                        {it.label} ({trainer.skills?.[it.key] ?? 0})
                      </option>
                    ))}
                  </optgroup>
                ))}
                {(trainer.extraSkills ?? []).length > 0 && (
                  <optgroup label="Abilità Extra">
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
                Pokémon Sfidante
              </label>
              <select
                id={`${prefixId}-pk-sel`}
                value={activeOpt?.key ?? ''}
                onChange={(e) =>
                  setSide((s) => ({ ...s, pokemonKey: e.target.value }))
                }
                className="pr-input py-1.5 text-xs"
              >
                {opposedPokemonOptions.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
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
                  <span>Attributo</span>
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
                  {POKEMON_ATTR_LIST.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor={`${prefixId}-pk-skill`}
                  className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]"
                >
                  Abilità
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
                  <option value="none">— Nessuna (0) —</option>
                  {POKEMON_SKILL_LIST.map((it) => (
                    <option key={it.key} value={it.key}>
                      {it.label} ({activeOpt?.pokemon.skills[it.key] ?? 0})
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
                Nome Sfidante / PNG
              </label>
              <input
                id={`${prefixId}-custom-name`}
                type="text"
                value={side.customName}
                onChange={(e) =>
                  setSide((s) => ({ ...s, customName: e.target.value }))
                }
                placeholder="Es. Guardia Rocket, Rivale, Masso..."
                className="pr-input py-1.5 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor={`${prefixId}-custom-pool`}
                  className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]"
                >
                  Pool Dadi (d6)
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
                  Mod. Successi (±)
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
              <span>Mod. Dadi:</span>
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
            {(side.source === 'trainer' || activeOpt?.isLocalOwned) && (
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
                <span>+1 succ. (1 PV)</span>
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
  const latestOpposed = opposedHistory[0] ?? null;
  const activeStdAttrIsSocial =
    actorKind === 'trainer'
      ? ['tough', 'cool', 'beauty', 'cute', 'clever'].includes(trainerAttr)
      : ['tough', 'cool', 'beauty', 'cute', 'clever'].includes(pokemonAttr);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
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
                Prove Fuori Combattimento
              </h2>
              <p className="text-[11px] text-white">
                Pool d6 Corebook 3.0 · 4+ = Successo
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi prove fuori combattimento"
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
                    ? 'Richiesta del Master — Prova precompilata'
                    : 'Richiesta del Master completata e inviata al Log'}
                </p>
                {masterRequest.reason.trim() && (
                  <p className="mt-0.5 text-[var(--pr-text-muted)]">
                    Nota: {masterRequest.reason.trim()}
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
                Chiudi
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
            <span className="truncate">Prova Standard</span>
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
            <span className="truncate">Contrapposto</span>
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
            <span className="truncate">Medicina</span>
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
                    {activeExtendedCheck.currentSuccesses} /{' '}
                    {activeExtendedCheck.targetSuccesses} successi
                  </span>
                  <span className="font-mono-num rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-2 py-0.5 text-[11px] text-[var(--pr-text-muted)]">
                    Round {activeExtendedCheck.currentRound}
                    {activeExtendedCheck.maxRounds
                      ? ` / ${activeExtendedCheck.maxRounds}`
                      : ''}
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
                <span>Somma questo tiro alla Prova Estesa attiva</span>
              </CheckboxField>
            </div>
          </div>
        )}

        {/* Collapsible Extended Check launcher (Master or Local, when none active) */}
        {dialogView === 'skill' &&
          isMasterOrLocal &&
          activeExtendedCheck?.status !== 'active' && (
            <details className="pr-panel-inset px-3.5 py-2.5 text-xs text-[var(--pr-text)]">
              <summary className="cursor-pointer font-bold text-[var(--pr-accent-gold)] hover:opacity-90">
                <Flag className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
                Avvia Nuova Prova Estesa
              </summary>
              <div className="mt-3 space-y-2.5">
                <div>
                  <label
                    htmlFor="new-ext-title"
                    className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]"
                  >
                    Titolo Prova Estesa
                  </label>
                  <input
                    id="new-ext-title"
                    type="text"
                    value={newExtTitle}
                    onChange={(e) => setNewExtTitle(e.target.value)}
                    placeholder="Es. Disinnescare il generatore, Scalata della torre..."
                    className="pr-input py-1.5 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div>
                    <label
                      htmlFor="new-ext-target"
                      className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]"
                    >
                      Target successi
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
                      Max round (opz.)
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
                      Attributo (opz.)
                    </label>
                    <input
                      id="new-ext-attr"
                      type="text"
                      value={newExtAttr}
                      onChange={(e) => setNewExtAttr(e.target.value)}
                      placeholder="es. insight"
                      className="pr-input py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="new-ext-skill"
                      className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]"
                    >
                      Abilità (opz.)
                    </label>
                    <input
                      id="new-ext-skill"
                      type="text"
                      value={newExtSkill}
                      onChange={(e) => setNewExtSkill(e.target.value)}
                      placeholder="es. science"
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
                      ? 'Avvio in corso...'
                      : `Avvia Prova Estesa${isLive ? ' (Live)' : ''}`}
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
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-1">
              <button
                type="button"
                aria-pressed={actorKind === 'trainer'}
                onClick={() => setActorKind('trainer')}
                className={`min-h-9 rounded-lg text-xs font-bold transition-colors ${
                  actorKind === 'trainer'
                    ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)] shadow-sm'
                    : 'text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                }`}
              >
                Allenatore ({trainer.name})
              </button>
              <button
                type="button"
                disabled={team.length === 0}
                aria-pressed={actorKind === 'pokemon'}
                onClick={() => setActorKind('pokemon')}
                className={`min-h-9 rounded-lg text-xs font-bold transition-colors disabled:opacity-40 ${
                  actorKind === 'pokemon'
                    ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)] shadow-sm'
                    : 'text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                }`}
              >
                Pokémon ({team.length})
              </button>
            </div>

            {/* Presets for Trainer & Pokémon */}
            {actorKind === 'trainer' ? (
              <div className="flex flex-wrap gap-1.5">
                {TRAINER_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setTrainerAttr(preset.attr);
                      setTrainerSkill(preset.skill);
                      setContextLabel(preset.label.split(' (')[0] ?? preset.label);
                    }}
                    className="pr-btn-compact rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-1 text-[11px] font-medium text-[var(--pr-text-muted)] transition-colors hover:border-[var(--pr-accent-gold)]/60 hover:text-[var(--pr-text)]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {POKEMON_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setPokemonAttr(preset.attr);
                      setPokemonSkill(preset.skill);
                      setContextLabel(preset.label.split(' (')[0] ?? preset.label);
                    }}
                    className="pr-btn-compact rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-1 text-[11px] font-medium text-[var(--pr-text-muted)] transition-colors hover:border-[var(--pr-accent-gold)]/60 hover:text-[var(--pr-text)]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            )}

            {/* Selectors */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {actorKind === 'pokemon' && (
                <div className="sm:col-span-2">
                  <label
                    htmlFor="check-pkmn"
                    className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                  >
                    Pokémon che effettua la prova
                  </label>
                  <select
                    id="check-pkmn"
                    value={selectedPokemon?.instanceId ?? ''}
                    onChange={(e) => setSelectedPokemonId(e.target.value)}
                    className="pr-input"
                  >
                    {team.map((p) => (
                      <option key={p.instanceId} value={p.instanceId}>
                        {p.nickname} (PV {p.currentWill})
                      </option>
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
                      category={actorKind === 'trainer' ? trainerAttr : pokemonAttr}
                      size={14}
                      className="text-[var(--pr-accent-teal)]"
                    />
                  )}
                  <span>Attributo / Tratto</span>
                </label>
                {actorKind === 'trainer' ? (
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
                          {TRAINER_ATTR_LABELS_IT[k]} ({val})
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
                          {item.label} ({val})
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
                  Abilità
                </label>
                {actorKind === 'trainer' ? (
                  <select
                    id="check-skill"
                    value={trainerSkill}
                    onChange={(e) => setTrainerSkill(e.target.value)}
                    className="pr-input"
                  >
                    <option value="none">— Nessuna Abilità (0) —</option>
                    {TRAINER_SKILL_GROUPS.map((g) => (
                      <optgroup key={g.title} label={g.title}>
                        {g.items.map((it) => (
                          <option key={it.key} value={it.key}>
                            {it.label} ({trainer.skills?.[it.key] ?? 0})
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    {(trainer.extraSkills ?? []).length > 0 && (
                      <optgroup label="Abilità Extra">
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
                      setPokemonSkill(e.target.value as PokemonSkillKey | 'none')
                    }
                    className="pr-input"
                  >
                    <option value="none">— Nessuna Abilità (0) —</option>
                    {POKEMON_SKILL_LIST.map((it) => (
                      <option key={it.key} value={it.key}>
                        {it.label} ({selectedPokemon?.skills[it.key] ?? 0})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label
                  htmlFor="check-diff"
                  className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                >
                  Difficoltà (Successi richiesti)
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

              <div>
                <label
                  htmlFor="check-mod"
                  className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                >
                  Dadi Extra / Penalità (−5..+5)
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

              <div className="sm:col-span-2">
                <label
                  htmlFor="check-context"
                  className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                >
                  Contesto / Azione (opzionale, appare nel Log)
                </label>
                <input
                  id="check-context"
                  type="text"
                  value={contextLabel}
                  onChange={(e) => setContextLabel(e.target.value)}
                  placeholder="Es. Esplorazione grotta, Allenamento resistenza, Cucina..."
                  className="pr-input"
                />
              </div>
            </div>

            {/* Will Point options */}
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
                  <span>Spendi 1 PV (+1 successo automatico)</span>
                </CheckboxField>

                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="check-ignore-pain"
                    className="inline-flex items-center gap-1.5 font-medium text-[var(--pr-text)]"
                  >
                    <span>Resisti al Dolore</span>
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
                          ? `0 PV — Immune (${activeAttr === 'vitality' ? 'Vitalità' : 'Volontà'})`
                          : '0 PV — Nessuna penalità'}
                      </option>
                    ) : (
                      <>
                        <option value={0}>0 PV (non ignorare)</option>
                        {Array.from(
                          { length: maxIgnorablePain },
                          (_, i) => i + 1,
                        ).map((n) => (
                          <option key={n} value={n}>
                            {n} PV (ignora −{n}
                            {n === activePainPenalty
                              ? ', totale'
                              : `, resta −${activePainPenalty - n}`}
                            )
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
                    PV insufficienti ({activeCurWill} disponibili, richiesti{' '}
                    {plannedWillCost} PV): riduci la spesa oppure tira comunque
                    senza scalare PV (override Master / roleplay).
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleRoll()}
              className="pr-btn-primary min-h-11 w-full rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50"
            >
              <D6SuccessIcon size={17} />
              <span>
                {submitting
                  ? 'Invio in corso...'
                  : `Tira Prova (${standardPoolPreview} d6)${isLive ? ' (invia al Log Live)' : ''}`}
              </span>
              {!submitting && netPainPenalty > 0 && (
                <span className="font-mono-num rounded-md border border-white/30 bg-black/25 px-1.5 py-0.5 text-[11px] font-bold text-white">
                  −{netPainPenalty} dolore
                </span>
              )}
            </button>

            {latest && (
              <div
                className={`pr-card-editorial space-y-2.5 p-4 ${
                  latest.succeeded
                    ? 'border-[var(--pr-accent-emerald)]/55'
                    : 'border-[var(--pr-accent-crimson)]/55'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-display font-bold text-[var(--pr-text)]">
                    {latest.actorName} — {latest.attributeLabel}
                    {latestHasSkill ? ` + ${latest.skillLabel}` : ''}
                  </span>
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
                    {latest.netSuccesses} / {latest.requiredSuccesses} succ.
                  </span>
                </div>
                <DiceTray dice={latest.diceRoll.dice} label="Risultato d6" />
                <p className="text-xs text-[var(--pr-text-muted)]">
                  {latest.summaryText}
                </p>
                {activeExtendedCheck?.status === 'active' && latestRollId && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--pr-border)] pt-2">
                    {latestRollId in submittedRollIds ? (
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-emerald-text)]">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          Contributo inviato (+{submittedRollIds[latestRollId]}{' '}
                          successi)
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
                            ? 'Invio...'
                            : `Invia +${latest.netSuccesses} successi alla Prova Estesa`}
                        </span>
                      </button>
                    )}
                    {extendedFeedback && (
                      <span className="text-[11px] font-semibold text-[var(--pr-accent-emerald)]">
                        {extendedFeedback}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {history.length > 1 && (
              <div className="space-y-1.5 border-t border-[var(--pr-border)] pt-3">
                <h3 className="font-display text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  Prove recenti
                </h3>
                <ul className="space-y-1 text-xs text-[var(--pr-text-muted)]">
                  {history.slice(1, 5).map((h, idx) => (
                    <li
                      key={idx}
                      className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5"
                    >
                      {h.result.summaryText}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {renderOpposedSideCard('Sfidante A', 'opp-a', sideA, setSideA)}
              {renderOpposedSideCard('Sfidante B', 'opp-b', sideB, setSideB)}
            </div>

            <div>
              <label
                htmlFor="opposed-context"
                className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
              >
                Contesto della Contesa (opzionale, appare nel Log)
              </label>
              <input
                id="opposed-context"
                type="text"
                value={contextLabel}
                onChange={(e) => setContextLabel(e.target.value)}
                placeholder="Es. Braccio di ferro, Furtività vs Allerta, Gara di scatto..."
                className="pr-input"
              />
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleOpposedRoll()}
              className="pr-btn-primary min-h-11 w-full rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-50"
            >
              <Swords className="h-4 w-4" aria-hidden="true" />
              <span>
                {submitting
                  ? 'Invio in corso...'
                  : `Tira Contrapposto (A vs B)${isLive ? ' — invia al Log Live' : ''}`}
              </span>
            </button>

            {latestOpposed && (
              <div
                role="status"
                aria-live="polite"
                className={`pr-card-editorial space-y-3 p-4 ${
                  latestOpposed.winner === 'tie'
                    ? 'border-[var(--pr-accent-gold)]/55'
                    : 'border-[var(--pr-accent-emerald)]/55'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-display font-bold text-[var(--pr-text)]">
                    {latestOpposed.contenderA.name} vs{' '}
                    {latestOpposed.contenderB.name}
                  </span>
                  <span
                    className={`rounded-md border px-2.5 py-0.5 font-extrabold ${
                      latestOpposed.winner === 'tie'
                        ? 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                        : 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                    }`}
                  >
                    {latestOpposed.winner === 'tie'
                      ? 'Pareggio (Margine 0)'
                      : `Vince ${latestOpposed.winnerName} (+${latestOpposed.netMargin} netti)`}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="pr-panel-inset p-2.5">
                    <DiceTray
                      dice={latestOpposed.contenderA.diceRoll.dice}
                      label={`${latestOpposed.contenderA.name} (${latestOpposed.contenderA.labelIt}) → ${latestOpposed.contenderA.netSuccesses} succ.`}
                    />
                  </div>
                  <div className="pr-panel-inset p-2.5">
                    <DiceTray
                      dice={latestOpposed.contenderB.diceRoll.dice}
                      label={`${latestOpposed.contenderB.name} (${latestOpposed.contenderB.labelIt}) → ${latestOpposed.contenderB.netSuccesses} succ.`}
                    />
                  </div>
                </div>

                <p className="text-xs text-[var(--pr-text-muted)]">
                  {latestOpposed.summaryText}
                </p>
              </div>
            )}

            {opposedHistory.length > 1 && (
              <div className="space-y-1.5 border-t border-[var(--pr-border)] pt-3">
                <h3 className="font-display text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  Contese recenti
                </h3>
                <ul className="space-y-1 text-xs text-[var(--pr-text-muted)]">
                  {opposedHistory.slice(1, 5).map((h, idx) => (
                    <li
                      key={idx}
                      className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5"
                    >
                      {h.summaryText}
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
                  Prova Guidata Medicina (Fuori Lotta)
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--pr-text-muted)]">
                  Usa Acume ({trainer.socialAttributes?.clever ?? 1}) + Medicina (
                  {trainer.skills?.medicine ?? 0}) + Bonus Rango (
                  {(RANK_CONFIGS[trainer.rank] ?? RANK_CONFIGS.starter).skillRollBonusDice})
                  {medicineBonusDice !== 0
                    ? ` ${medicineBonusDice > 0 ? '+' : ''}${medicineBonusDice}`
                    : ''}{' '}
                  ={' '}
                  <strong className="font-mono-num text-[var(--pr-text)]">
                    {medicinePoolPreview} d6
                  </strong>
                </p>
              </div>
            </div>

            {medicineTargetOptions.length === 0 ? (
              <div className="pr-panel-inset p-4 text-center text-xs text-[var(--pr-text-muted)]">
                Nessun Pokémon disponibile in squadra per applicare cure.
              </div>
            ) : (
              <>
                {/* 1. Target Pokémon */}
                <div>
                  <label
                    htmlFor="med-target"
                    className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                  >
                    1. Bersaglio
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
                      const statusLabels = formatStatusLabels(opt.pokemon.statuses);
                      const statusTxt = statusLabels
                        ? ` • Stati: ${statusLabels}`
                        : '';
                      const lethalTxt = lethal > 0 ? ` • Letali: ${lethal}` : '';
                      const ownerTxt =
                        isLive && isMasterOrLocal ? ` (${opt.ownerName})` : '';
                      return (
                        <option key={opt.key} value={opt.key}>
                          {opt.pokemon.nickname}
                          {ownerTxt} — PS {opt.pokemon.currentHp}/{opt.maxHp}
                          {lethalTxt}
                          {statusTxt}
                        </option>
                      );
                    })}
                  </select>
                  {activeMedicineTarget && (() => {
                    const targetStatuses = activeMedicineTarget.pokemon.statuses ?? [];
                    const targetStatusLabels = formatStatusLabels(targetStatuses);
                    return (
                    <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px]">
                      <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[var(--pr-text)]">
                        <HpHeartIcon
                          size={12}
                          className="text-[var(--pr-accent-crimson-text)]"
                        />
                        PS:{' '}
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
                        Danni Letali:{' '}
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
                        Stati: {targetStatusLabels || 'Nessuno'}
                      </span>
                    </div>
                    );
                  })()}
                </div>

                {/* 2. Treatment mode */}
                <div>
                  <span className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]">
                    2. Tipo di Trattamento
                  </span>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                    {(
                      [
                        {
                          id: 'hp',
                          label: 'Recupero PS',
                          desc: '+2 PS per successo',
                        },
                        {
                          id: 'lethal',
                          label: 'Danni Letali',
                          desc: '-1 Letale per successo',
                        },
                        {
                          id: 'status',
                          label: 'Stato Alterato',
                          desc: 'Rimuove 1 stato attivo',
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
                        <div className="font-bold">{m.label}</div>
                        <div className="text-[10px] opacity-80">{m.desc}</div>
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
                      3. Oggetto dallo Zaino (opzionale)
                    </label>
                    <select
                      id="med-item"
                      value={medicineItemId}
                      onChange={(e) => setMedicineItemId(e.target.value)}
                      className="pr-input text-xs"
                    >
                      <option value="">
                        Nessun oggetto — solo prova Medicina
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
                        Mod. Dadi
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
                        Difficoltà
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
                    <span>Override Master (applica cura anche con 0 successi / senza oggetto)</span>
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
                    <span>Tira Prova Medicina ({medicinePoolPreview} d6)</span>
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
                      {medicineBusy ? 'Applicazione...' : 'Applica Cura'}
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
                        Risultato Medicina ({medicineRoll.dicePool} d6)
                      </span>
                      <span
                        className={`font-mono-num rounded-md border px-2 py-0.5 font-bold ${
                          medicineRoll.succeeded
                            ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                            : 'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)]'
                        }`}
                      >
                        {medicineRoll.successes} / {medicineRoll.difficulty} succ.
                      </span>
                    </div>
                    <DiceTray dice={medicineRoll.roll.dice} label="Dadi Medicina" />
                    <p className="text-[var(--pr-text-muted)]">
                      {medicineRoll.summaryIt}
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

