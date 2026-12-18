import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { BellRing, CheckCircle2, Dices, Sparkles, Swords, X, Zap } from 'lucide-react';
import {
  TRAINER_ATTR_LABELS_IT,
  TRAINER_SKILL_GROUPS,
  calculateTrainerDerivedStats,
  compareSkillCheckResults,
  normalizeTrainer,
  resolveOpposedSkillCheck,
  rollDicePool,
  rollPokemonSkillCheck,
  rollTrainerSkillCheck,
  type OpposedContenderRoll,
  type OpposedSkillCheckResult,
  type SkillCheckResult,
} from '../engine';
import type { GameData } from '../hooks/useGameData';
import { buildRoomCombatants } from '../services/roomHelpers';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  AttributeOrTraitKey,
  MasterSkillCheckRequest,
  PokemonInstance,
  PokemonSkillKey,
  SkillKey,
  SocialAttributeKey,
  TrainerSkillKey,
} from '../types';
import { DiceTray } from './DiceTray';

interface SkillCheckDialogProps {
  open: boolean;
  onClose: () => void;
  data: GameData | null;
  masterRequest?: MasterSkillCheckRequest | null;
  masterRequestPending?: boolean;
  onCompleteMasterRequest?: (outcome: string) => void;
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
  spendWill: boolean;
  customName: string;
  customPool: number;
  customBonusSuccesses: number;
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
  medicine: { attribute: 'insight', skill: 'medicine' },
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

export function SkillCheckDialog({
  open,
  onClose,
  data,
  masterRequest = null,
  masterRequestPending = false,
  onCompleteMasterRequest,
}: SkillCheckDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const rawTrainer = useGameStore((s) => s.trainer);
  const team = useGameStore((s) => s.team);
  const wildRoster = useGameStore((s) => s.wildRoster);
  const defenseMode = useGameStore((s) => s.defenseMode);
  const updateTrainer = useGameStore((s) => s.updateTrainer);
  const updatePokemon = useGameStore((s) => s.updatePokemon);
  const appendCombatLog = useGameStore((s) => s.appendCombatLog);

  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const roomDoc = useRoomStore((s) => s.roomDoc);
  const roomPlayerId = useRoomStore((s) => s.playerId);
  const appendRoomLog = useRoomStore((s) => s.appendRoomLog);

  const isLive = Boolean(
    roomCode &&
      roomDoc &&
      (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const activeDefenseMode =
    isLive && roomDoc ? roomDoc.defenseMode : defenseMode;

  const trainer = useMemo(() => normalizeTrainer(rawTrainer), [rawTrainer]);
  const trainerDerived = useMemo(
    () => calculateTrainerDerivedStats(trainer, activeDefenseMode),
    [trainer, activeDefenseMode],
  );

  const opposedPokemonOptions = useMemo<RosterPokemonOption[]>(() => {
    if (isLive && roomDoc) {
      return buildRoomCombatants(roomDoc, roomPlayerId).map((c) => ({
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
  }, [isLive, roomDoc, roomPlayerId, team, wildRoster]);

  const [checkMode, setCheckMode] = useState<'standard' | 'opposed'>('standard');
  const [actorKind, setActorKind] = useState<'trainer' | 'pokemon'>('trainer');
  const [selectedPokemonId, setSelectedPokemonId] = useState<string>(
    team[0]?.instanceId ?? '',
  );
  const [trainerAttr, setTrainerAttr] = useState<TrainerAttrKey>('insight');
  const [trainerSkill, setTrainerSkill] = useState<string>('alert');
  const [pokemonAttr, setPokemonAttr] = useState<AttributeOrTraitKey>('vitality');
  const [pokemonSkill, setPokemonSkill] = useState<PokemonSkillKey | 'none'>(
    'athletic',
  );
  const [extraDice, setExtraDice] = useState<number>(0);
  const [difficulty, setDifficulty] = useState<number>(1);
  const [contextLabel, setContextLabel] = useState<string>('');
  const [spendWill, setSpendWill] = useState<boolean>(false);
  const [ignorePain, setIgnorePain] = useState<boolean>(false);
  const [history, setHistory] = useState<SkillCheckResult[]>([]);

  const [sideA, setSideA] = useState<OpposedSideState>(() => ({
    source: 'trainer',
    pokemonKey: '',
    trainerAttr: 'strength',
    trainerSkill: 'athletic',
    pokemonAttr: 'strength',
    pokemonSkill: 'athletic',
    extraDice: 0,
    spendWill: false,
    customName: 'Sfidante A',
    customPool: 4,
    customBonusSuccesses: 0,
  }));

  const [sideB, setSideB] = useState<OpposedSideState>(() => ({
    source: 'custom',
    pokemonKey: '',
    trainerAttr: 'insight',
    trainerSkill: 'alert',
    pokemonAttr: 'dexterity',
    pokemonSkill: 'stealth',
    extraDice: 0,
    spendWill: false,
    customName: 'Avversario / PNG',
    customPool: 4,
    customBonusSuccesses: 0,
  }));

  const [opposedHistory, setOpposedHistory] = useState<
    OpposedSkillCheckResult[]
  >([]);

  const selectedPokemon = useMemo(
    () => team.find((p) => p.instanceId === selectedPokemonId) ?? team[0] ?? null,
    [team, selectedPokemonId],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const lastPrefilledReqIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !masterRequest) return;
    if (lastPrefilledReqIdRef.current === masterRequest.id) return;
    lastPrefilledReqIdRef.current = masterRequest.id;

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
    if (effectiveSubject === 'pokemon' && team[0]) {
      setSelectedPokemonId((prev) =>
        team.some((p) => p.instanceId === prev) ? prev : team[0].instanceId,
      );
    }
    setTrainerAttr(nextTrainerAttr);
    setTrainerSkill(nextTrainerSkill);
    setPokemonAttr(resolvedAttr);
    setPokemonSkill(nextPokemonSkill);
    setExtraDice(mod);
    setDifficulty(1);
    setContextLabel(masterRequest.reason.trim());
    setSpendWill(false);
    setIgnorePain(false);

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
  }, [open, masterRequest, team, opposedPokemonOptions]);

  const handleRoll = () => {
    let result: SkillCheckResult | null = null;
    const willCost = (spendWill ? 1 : 0) + (ignorePain ? 1 : 0);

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
        ignorePainWithWill: ignorePain && canPayWill,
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
        ignorePainWithWill: ignorePain && canPayWill,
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
    setHistory((prev) => [result!, ...prev.slice(0, 9)]);
    setSpendWill(false);
    setIgnorePain(false);

    if (isLive) {
      void appendRoomLog('check', result.summaryText);
    } else {
      appendCombatLog('check', result.summaryText);
    }

    if (masterRequest && masterRequestPending && onCompleteMasterRequest) {
      const outcome = `${result.actorName}: ${result.netSuccesses}/${result.requiredSuccesses} succ. (${result.succeeded ? 'Riuscita' : 'Fallita'})`;
      onCompleteMasterRequest(outcome);
    }
  };

  const evaluateOpposedSide = (
    side: OpposedSideState,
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
      const curWill = trainer.currentWill ?? trainerDerived.maxWill;
      const canPayWill = !side.spendWill || curWill >= 1;
      const r = rollTrainerSkillCheck({
        trainer,
        attribute: side.trainerAttr,
        skill: stdSkill,
        extraSkillId,
        extraDice: side.extraDice,
        requiredSuccesses: 1,
        spendWillForSuccess: side.spendWill && canPayWill,
      });
      return {
        skillRes: r,
        contender: {
          name: r.actorName,
          labelIt:
            r.skillLabel !== 'Nessuna'
              ? `${r.attributeLabel} + ${r.skillLabel}`
              : r.attributeLabel,
          dicePool: r.dicePool,
          diceRoll: r.diceRoll,
          bonusSuccesses: r.bonusWillSuccess,
          penaltySuccesses: r.painPenalty + r.confusionPenalty,
          netSuccesses: r.netSuccesses,
        },
        willSpentOnTrainer: side.spendWill && canPayWill ? 1 : 0,
        willSpentOnPokemonId: null,
      };
    }

    if (side.source === 'pokemon') {
      if (!data || opposedPokemonOptions.length === 0) return null;
      const opt =
        opposedPokemonOptions.find((o) => o.key === side.pokemonKey) ??
        opposedPokemonOptions[0];
      const sp = data.speciesMap[opt.pokemon.speciesId];
      if (!sp) return null;
      const canPayWill =
        side.spendWill && opt.isLocalOwned && opt.pokemon.currentWill >= 1;
      const r = rollPokemonSkillCheck({
        pokemon: opt.pokemon,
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
        contender: {
          name: opt.pokemon.nickname,
          labelIt:
            r.skillLabel !== 'Nessuna'
              ? `${r.attributeLabel} + ${r.skillLabel}`
              : r.attributeLabel,
          dicePool: r.dicePool,
          diceRoll: r.diceRoll,
          bonusSuccesses: r.bonusWillSuccess,
          penaltySuccesses: r.painPenalty + r.confusionPenalty,
          netSuccesses: r.netSuccesses,
        },
        willSpentOnTrainer: 0,
        willSpentOnPokemonId: canPayWill ? opt.pokemon.instanceId : null,
      };
    }

    const safePool = Math.max(0, Math.min(30, Math.floor(side.customPool)));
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

  const handleOpposedRoll = () => {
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
      const evalA = evaluateOpposedSide(sideA);
      const evalB = evaluateOpposedSide(sideB);
      if (!evalA || !evalB) return;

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
        const curWill = trainer.currentWill ?? trainerDerived.maxWill;
        updateTrainer({
          currentWill: Math.max(0, curWill - totalTrainerWill),
        });
      }
      if (evalA.willSpentOnPokemonId) {
        updatePokemon(evalA.willSpentOnPokemonId, (p) => ({
          ...p,
          currentWill: Math.max(0, p.currentWill - 1),
        }));
      }
      if (
        evalB.willSpentOnPokemonId &&
        evalB.willSpentOnPokemonId !== evalA.willSpentOnPokemonId
      ) {
        updatePokemon(evalB.willSpentOnPokemonId, (p) => ({
          ...p,
          currentWill: Math.max(0, p.currentWill - 1),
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
      onCompleteMasterRequest(outcome);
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

    return (
      <div className="space-y-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-slate-100">{title}</span>
          <div className="inline-flex rounded-lg border border-[#303a4f] bg-[#151922] p-0.5">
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
                  className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                    active
                      ? 'bg-[#e5484d] text-white'
                      : 'text-slate-300 hover:text-white'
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
                className="mb-1 block text-[11px] font-medium text-slate-300"
              >
                Attributo ({trainer.name})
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
                className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100"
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
                className="mb-1 block text-[11px] font-medium text-slate-300"
              >
                Abilità
              </label>
              <select
                id={`${prefixId}-tr-skill`}
                value={side.trainerSkill}
                onChange={(e) =>
                  setSide((s) => ({ ...s, trainerSkill: e.target.value }))
                }
                className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100"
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
                className="mb-1 block text-[11px] font-medium text-slate-300"
              >
                Pokémon Sfidante
              </label>
              <select
                id={`${prefixId}-pk-sel`}
                value={activeOpt?.key ?? ''}
                onChange={(e) =>
                  setSide((s) => ({ ...s, pokemonKey: e.target.value }))
                }
                className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100"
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
                  className="mb-1 block text-[11px] font-medium text-slate-300"
                >
                  Attributo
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
                  className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1.5 text-xs text-slate-100"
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
                  className="mb-1 block text-[11px] font-medium text-slate-300"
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
                  className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1.5 text-xs text-slate-100"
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
                className="mb-1 block text-[11px] font-medium text-slate-300"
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
                className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor={`${prefixId}-custom-pool`}
                  className="mb-1 block text-[11px] font-medium text-slate-300"
                >
                  Pool Dadi (d6)
                </label>
                <input
                  id={`${prefixId}-custom-pool`}
                  type="number"
                  min={1}
                  max={25}
                  value={side.customPool}
                  onChange={(e) =>
                    setSide((s) => ({
                      ...s,
                      customPool: Math.max(
                        1,
                        Math.min(25, Math.trunc(Number(e.target.value) || 1)),
                      ),
                    }))
                  }
                  className="font-mono-num w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor={`${prefixId}-custom-bonus`}
                  className="mb-1 block text-[11px] font-medium text-slate-300"
                >
                  Mod. Successi (±)
                </label>
                <input
                  id={`${prefixId}-custom-bonus`}
                  type="number"
                  min={-5}
                  max={5}
                  value={side.customBonusSuccesses}
                  onChange={(e) =>
                    setSide((s) => ({
                      ...s,
                      customBonusSuccesses: Math.max(
                        -5,
                        Math.min(5, Math.trunc(Number(e.target.value) || 0)),
                      ),
                    }))
                  }
                  className="font-mono-num w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100"
                />
              </div>
            </div>
          </div>
        )}

        {side.source !== 'custom' && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label
              htmlFor={`${prefixId}-extra-dice`}
              className="inline-flex items-center gap-1.5 text-[11px] text-slate-300"
            >
              <span>Mod. Dadi:</span>
              <input
                id={`${prefixId}-extra-dice`}
                type="number"
                min={-5}
                max={5}
                value={side.extraDice}
                onChange={(e) =>
                  setSide((s) => ({
                    ...s,
                    extraDice: Math.max(
                      -5,
                      Math.min(5, Math.trunc(Number(e.target.value) || 0)),
                    ),
                  }))
                }
                className="font-mono-num w-14 rounded border border-[#303a4f] bg-[#151922] px-1.5 py-0.5 text-xs text-slate-100"
              />
            </label>
            {(side.source === 'trainer' || activeOpt?.isLocalOwned) && (
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-200">
                <input
                  type="checkbox"
                  checked={side.spendWill}
                  onChange={(e) =>
                    setSide((s) => ({ ...s, spendWill: e.target.checked }))
                  }
                  className="h-3.5 w-3.5 rounded accent-sky-400"
                />
                <span>+1 succ. (1 PV)</span>
              </label>
            )}
          </div>
        )}
      </div>
    );
  };

  const latest = history[0] ?? null;
  const latestOpposed = opposedHistory[0] ?? null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      className="max-h-[92dvh] w-[min(96vw,48rem)] overflow-y-auto"
    >
      <div className="flex items-center justify-between border-b border-[#283142] bg-[#1c222e] px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Dices className="h-5 w-5 text-amber-400" aria-hidden="true" />
          <h2 id={titleId} className="text-lg font-bold text-slate-100">
            Prove Fuori Combattimento
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Chiudi prove fuori combattimento"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#303a4f] bg-[#151922] text-slate-300 hover:bg-[#262f40] hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-4 p-5">
        {masterRequest && (
          <div
            role="status"
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
              masterRequestPending
                ? 'border-amber-400/50 bg-amber-500/12 text-amber-100'
                : 'border-emerald-500/45 bg-emerald-500/12 text-emerald-100'
            }`}
          >
            <div className="flex min-w-0 items-start gap-2">
              {masterRequestPending ? (
                <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <p className="font-bold">
                  {masterRequestPending
                    ? 'Richiesta del Master — Prova precompilata'
                    : 'Richiesta del Master completata e inviata al Log'}
                </p>
                {masterRequest.reason.trim() && (
                  <p className="mt-0.5 text-slate-200">
                    Nota: {masterRequest.reason.trim()}
                  </p>
                )}
              </div>
            </div>
            {!masterRequestPending && (
              <button
                type="button"
                onClick={onClose}
                className="min-h-8 shrink-0 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 text-xs font-bold text-emerald-100 hover:bg-emerald-500/30"
              >
                Chiudi
              </button>
            )}
          </div>
        )}

        {/* Mode switcher: Prova Standard vs Tiro Contrapposto */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#283142] bg-[#10141c] p-1">
          <button
            type="button"
            aria-pressed={checkMode === 'standard'}
            onClick={() => setCheckMode('standard')}
            className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
              checkMode === 'standard'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:bg-[#1c222e]'
            }`}
          >
            <Dices className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Prova Standard (vs Difficoltà)</span>
          </button>
          <button
            type="button"
            aria-pressed={checkMode === 'opposed'}
            onClick={() => setCheckMode('opposed')}
            className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
              checkMode === 'opposed'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:bg-[#1c222e]'
            }`}
          >
            <Swords className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tiro Contrapposto (A vs B)</span>
          </button>
        </div>

        {checkMode === 'standard' ? (
          <>
            {/* Actor switcher */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#283142] bg-[#10141c] p-1">
              <button
                type="button"
                aria-pressed={actorKind === 'trainer'}
                onClick={() => setActorKind('trainer')}
                className={`min-h-9 rounded-lg text-xs font-bold transition-colors ${
                  actorKind === 'trainer'
                    ? 'bg-[#e5484d] text-white'
                    : 'text-slate-300 hover:bg-[#1c222e]'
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
                    ? 'bg-[#e5484d] text-white'
                    : 'text-slate-300 hover:bg-[#1c222e]'
                }`}
              >
                Pokémon ({team.length})
              </button>
            </div>

            {/* Presets for Trainer */}
            {actorKind === 'trainer' && (
              <div className="flex flex-wrap gap-1.5">
                {TRAINER_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setTrainerAttr(preset.attr);
                      setTrainerSkill(preset.skill);
                      setContextLabel(preset.label.split(' (')[0]);
                    }}
                    className="rounded-md border border-[#303a4f] bg-[#151922] px-2 py-1 text-[11px] font-medium text-slate-300 hover:border-amber-400/50 hover:text-amber-200"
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
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    Pokémon che effettua la prova
                  </label>
                  <select
                    id="check-pkmn"
                    value={selectedPokemon?.instanceId ?? ''}
                    onChange={(e) => setSelectedPokemonId(e.target.value)}
                    className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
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
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Attributo / Tratto
                </label>
                {actorKind === 'trainer' ? (
                  <select
                    id="check-attr"
                    value={trainerAttr}
                    onChange={(e) =>
                      setTrainerAttr(e.target.value as TrainerAttrKey)
                    }
                    className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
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
                    className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
                  >
                    {POKEMON_ATTR_LIST.map((item) => (
                      <option key={item.key} value={item.key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label
                  htmlFor="check-skill"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Abilità
                </label>
                {actorKind === 'trainer' ? (
                  <select
                    id="check-skill"
                    value={trainerSkill}
                    onChange={(e) => setTrainerSkill(e.target.value)}
                    className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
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
                    className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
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
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Difficoltà (Successi richiesti)
                </label>
                <input
                  id="check-diff"
                  type="number"
                  min={1}
                  max={10}
                  value={difficulty}
                  onChange={(e) =>
                    setDifficulty(
                      Math.min(10, Math.max(1, Number(e.target.value) || 1)),
                    )
                  }
                  className="font-mono-num w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="check-mod"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Dadi Extra / Penalità (−5..+5)
                </label>
                <input
                  id="check-mod"
                  type="number"
                  min={-5}
                  max={5}
                  value={extraDice}
                  onChange={(e) =>
                    setExtraDice(
                      Math.min(5, Math.max(-5, Number(e.target.value) || 0)),
                    )
                  }
                  className="font-mono-num w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="check-context"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Contesto / Azione (opzionale, appare nel Log)
                </label>
                <input
                  id="check-context"
                  type="text"
                  value={contextLabel}
                  onChange={(e) => setContextLabel(e.target.value)}
                  placeholder="Es. Esplorazione grotta, Allenamento resistenza, Cucina..."
                  className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
                />
              </div>
            </div>

            {/* Will Point options */}
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[#283142] bg-[#10141c] px-3.5 py-2.5 text-xs">
              <label className="inline-flex items-center gap-1.5 text-slate-200">
                <input
                  type="checkbox"
                  checked={spendWill}
                  onChange={(e) => setSpendWill(e.target.checked)}
                  className="h-4 w-4 rounded accent-sky-400"
                />
                <Zap className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                <span>Spendi 1 PV (+1 successo automatico)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-slate-200">
                <input
                  type="checkbox"
                  checked={ignorePain}
                  onChange={(e) => setIgnorePain(e.target.checked)}
                  className="h-4 w-4 rounded accent-amber-400"
                />
                <span>Spendi 1 PV (ignora Dolore)</span>
              </label>
            </div>

            <button
              type="button"
              onClick={handleRoll}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#e5484d] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#f2555a]"
            >
              <Dices className="h-4 w-4" aria-hidden="true" />
              <span>Tira Prova{isLive ? ' (invia al Log Live)' : ''}</span>
            </button>

            {latest && (
              <div
                className={`space-y-2 rounded-xl border p-4 ${
                  latest.succeeded
                    ? 'border-emerald-500/45 bg-emerald-500/10'
                    : 'border-red-500/45 bg-red-500/10'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-100">
                    {latest.actorName} — {latest.attributeLabel}
                    {latest.skillLabel !== 'Nessuna'
                      ? ` + ${latest.skillLabel}`
                      : ''}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-bold ${
                      latest.succeeded
                        ? 'bg-emerald-500/25 text-emerald-200'
                        : 'bg-red-500/25 text-red-200'
                    }`}
                  >
                    {latest.isCriticalSuccess && (
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                    )}
                    {latest.netSuccesses} / {latest.requiredSuccesses} succ.
                  </span>
                </div>
                <DiceTray dice={latest.diceRoll.dice} label="Risultato d6" />
                <p className="text-xs text-slate-200">{latest.summaryText}</p>
              </div>
            )}

            {history.length > 1 && (
              <div className="space-y-1.5 border-t border-[#283142] pt-3">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Prove recenti
                </h3>
                <ul className="space-y-1 text-xs text-slate-300">
                  {history.slice(1, 5).map((h, idx) => (
                    <li
                      key={idx}
                      className="rounded-lg border border-[#202736] bg-[#10141c] px-2.5 py-1.5"
                    >
                      {h.summaryText}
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
                className="mb-1 block text-xs font-medium text-slate-300"
              >
                Contesto della Contesa (opzionale, appare nel Log)
              </label>
              <input
                id="opposed-context"
                type="text"
                value={contextLabel}
                onChange={(e) => setContextLabel(e.target.value)}
                placeholder="Es. Braccio di ferro, Furtività vs Allerta, Gara di scatto..."
                className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
              />
            </div>

            <button
              type="button"
              onClick={handleOpposedRoll}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#e5484d] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#f2555a]"
            >
              <Swords className="h-4 w-4" aria-hidden="true" />
              <span>
                Tira Contrapposto (A vs B)
                {isLive ? ' — invia al Log Live' : ''}
              </span>
            </button>

            {latestOpposed && (
              <div
                role="status"
                aria-live="polite"
                className={`space-y-3 rounded-xl border p-4 ${
                  latestOpposed.winner === 'tie'
                    ? 'border-amber-500/45 bg-amber-500/10'
                    : 'border-emerald-500/45 bg-emerald-500/10'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-100">
                    {latestOpposed.contenderA.name} vs{' '}
                    {latestOpposed.contenderB.name}
                  </span>
                  <span
                    className={`rounded-md px-2.5 py-0.5 font-extrabold ${
                      latestOpposed.winner === 'tie'
                        ? 'bg-amber-500/25 text-amber-200'
                        : 'bg-emerald-500/25 text-emerald-200'
                    }`}
                  >
                    {latestOpposed.winner === 'tie'
                      ? 'Pareggio (Margine 0)'
                      : `Vince ${latestOpposed.winnerName} (+${latestOpposed.netMargin} netti)`}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-lg border border-[#283142] bg-[#10141c] p-2.5">
                    <DiceTray
                      dice={latestOpposed.contenderA.diceRoll.dice}
                      label={`${latestOpposed.contenderA.name} (${latestOpposed.contenderA.labelIt}) → ${latestOpposed.contenderA.netSuccesses} succ.`}
                    />
                  </div>
                  <div className="rounded-lg border border-[#283142] bg-[#10141c] p-2.5">
                    <DiceTray
                      dice={latestOpposed.contenderB.diceRoll.dice}
                      label={`${latestOpposed.contenderB.name} (${latestOpposed.contenderB.labelIt}) → ${latestOpposed.contenderB.netSuccesses} succ.`}
                    />
                  </div>
                </div>

                <p className="text-xs text-slate-200">
                  {latestOpposed.summaryText}
                </p>
              </div>
            )}

            {opposedHistory.length > 1 && (
              <div className="space-y-1.5 border-t border-[#283142] pt-3">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Contese recenti
                </h3>
                <ul className="space-y-1 text-xs text-slate-300">
                  {opposedHistory.slice(1, 5).map((h, idx) => (
                    <li
                      key={idx}
                      className="rounded-lg border border-[#202736] bg-[#10141c] px-2.5 py-1.5"
                    >
                      {h.summaryText}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </dialog>
  );
}

