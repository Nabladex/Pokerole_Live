import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  Heart,
  Minus,
  Plus,
  Ribbon,
  RotateCcw,
  Sparkles,
  Star,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  POKEROLE_NATURES_IT,
  RANK_CONFIGS,
  RANK_ORDER,
  STATUS_LABELS_IT,
  TRAINER_AGE_CONFIGS,
  TRAINER_SKILL_GROUPS,
  calculateTrainerDerivedStats,
  evaluateTrainerRankPromotion,
  normalizeTrainer,
} from '../engine';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  RankId,
  SocialAttributeKey,
  StatusAilmentId,
  TrainerAgeGroup,
} from '../types';
import { DotTrack } from './DotTrack';
import { RankBadge } from './RankBadge';

interface TrainerDialogProps {
  open: boolean;
  onClose: () => void;
}

type TrainerTab = 'profile' | 'skills' | 'milestones';

const AGE_LIST: TrainerAgeGroup[] = ['child', 'teen', 'adult', 'senior'];

const SOCIAL_ATTRS: Array<{ key: SocialAttributeKey; label: string }> = [
  { key: 'tough', label: 'Grinta' },
  { key: 'cool', label: 'Classe' },
  { key: 'beauty', label: 'Bellezza' },
  { key: 'cute', label: 'Grazia' },
  { key: 'clever', label: 'Acume' },
];

const TRAINER_STATUS_OPTIONS: StatusAilmentId[] = [
  'burn1',
  'paralysis',
  'poison',
  'sleep',
  'confusion',
  'frozen',
];

export function TrainerDialog({ open, onClose }: TrainerDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const rawTrainer = useGameStore((s) => s.trainer);
  const team = useGameStore((s) => s.team);
  const box = useGameStore((s) => s.box);
  const uiRole = useGameStore((s) => s.uiRole);
  const updateTrainer = useGameStore((s) => s.updateTrainer);
  const awardLocalBadge = useGameStore((s) => s.awardLocalBadge);
  const awardLocalRibbon = useGameStore((s) => s.awardLocalRibbon);
  const defenseMode = useGameStore((s) => s.defenseMode);
  const setDefenseMode = useGameStore((s) => s.setDefenseMode);

  const roomStatus = useRoomStore((s) => s.status);
  const roomDoc = useRoomStore((s) => s.roomDoc);
  const roomPlayerId = useRoomStore((s) => s.playerId);
  const setRoomDefenseMode = useRoomStore((s) => s.setRoomDefenseMode);
  const awardRoomPlayerBadge = useRoomStore((s) => s.awardRoomPlayerBadge);
  const awardRoomPlayerRibbon = useRoomStore((s) => s.awardRoomPlayerRibbon);
  const isRoomLive = Boolean(
    roomDoc && (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const activeDefenseMode =
    isRoomLive && roomDoc ? roomDoc.defenseMode : defenseMode;
  const liveSelf = isRoomLive && roomDoc ? roomDoc.players?.[roomPlayerId] : null;

  const trainer = useMemo(() => {
    const base = normalizeTrainer(rawTrainer);
    if (!liveSelf) return base;
    return {
      ...base,
      badges:
        typeof liveSelf.badges === 'number'
          ? Math.max(base.badges, liveSelf.badges)
          : base.badges,
      badgeList:
        liveSelf.badgeList !== undefined ? liveSelf.badgeList : base.badgeList,
      ribbons: liveSelf.ribbons !== undefined ? liveSelf.ribbons : base.ribbons,
      pokedex: liveSelf.pokedex !== undefined ? liveSelf.pokedex : base.pokedex,
    };
  }, [rawTrainer, liveSelf]);
  const derived = useMemo(
    () => calculateTrainerDerivedStats(trainer, activeDefenseMode),
    [trainer, activeDefenseMode],
  );
  const promo = useMemo(
    () =>
      evaluateTrainerRankPromotion(
        trainer,
        liveSelf?.team ?? team,
        liveSelf?.pcBox ?? box,
      ),
    [trainer, liveSelf, team, box],
  );

  const [tab, setTab] = useState<TrainerTab>('profile');
  const [newExtraSkillName, setNewExtraSkillName] = useState('');
  const [newBadgeName, setNewBadgeName] = useState('');
  const [newRibbonName, setNewRibbonName] = useState('');
  const [newMilestoneLabel, setNewMilestoneLabel] = useState('');
  const [awardBusy, setAwardBusy] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const toggleTrainerStatus = (statusId: StatusAilmentId) => {
    const existing = trainer.statuses ?? [];
    const has = existing.some((s) => s.id === statusId);
    const next = has
      ? existing.filter((s) => s.id !== statusId)
      : [...existing, { id: statusId, roundsElapsed: 0, treatmentSuccesses: 0 }];
    updateTrainer({ statuses: next });
  };

  const handleAddExtraSkill = () => {
    const trimmed = newExtraSkillName.trim();
    if (!trimmed) return;
    const next = [
      ...(trainer.extraSkills ?? []),
      { id: `ex-${Date.now()}`, name: trimmed, value: 1 },
    ];
    updateTrainer({ extraSkills: next });
    setNewExtraSkillName('');
  };

  const handleAddBadge = async () => {
    const trimmed = newBadgeName.trim();
    if (!trimmed) return;
    if (isRoomLive) {
      setAwardBusy(true);
      try {
        const res = await awardRoomPlayerBadge(roomPlayerId, trimmed);
        if (res.added) {
          awardLocalBadge(trimmed);
        }
      } finally {
        setAwardBusy(false);
      }
    } else {
      awardLocalBadge(trimmed);
    }
    setNewBadgeName('');
  };

  const handleRemoveBadge = (badgeId: string) => {
    const nextList = (trainer.badgeList ?? []).filter((b) => b.id !== badgeId);
    updateTrainer({ badgeList: nextList, badges: nextList.length });
  };

  const handleAddRibbon = async () => {
    const trimmed = newRibbonName.trim();
    if (!trimmed) return;
    if (isRoomLive) {
      setAwardBusy(true);
      try {
        const res = await awardRoomPlayerRibbon(roomPlayerId, trimmed);
        if (res.added) {
          awardLocalRibbon(trimmed);
        }
      } finally {
        setAwardBusy(false);
      }
    } else {
      awardLocalRibbon(trimmed);
    }
    setNewRibbonName('');
  };

  const handleRemoveRibbon = (ribbonIndex: number) => {
    const nextRibbons = (trainer.ribbons ?? []).filter(
      (_, idx) => idx !== ribbonIndex,
    );
    updateTrainer({ ribbons: nextRibbons });
  };

  const handlePromoteRank = () => {
    if (!promo.nextRank) return;
    updateTrainer({ rank: promo.nextRank });
  };

  const handleAddMilestone = () => {
    const trimmed = newMilestoneLabel.trim();
    if (!trimmed) return;
    updateTrainer({
      milestones: [
        ...(trainer.milestones ?? []),
        { id: `ms-${Date.now()}`, label: trimmed, completed: false },
      ],
    });
    setNewMilestoneLabel('');
  };

  const completedMilestones = (trainer.milestones ?? []).filter(
    (m) => m.completed,
  ).length;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      className="max-h-[92dvh] w-[min(96vw,48rem)] overflow-y-auto"
    >
      <div className="sticky top-0 z-10 border-b border-[#283142] bg-[#1c222e]">
        <div className="flex items-center justify-between px-5 py-3.5">
          <div className="flex items-center gap-3">
            <h2 id={titleId} className="text-lg font-bold text-slate-100">
              Scheda Allenatore
            </h2>
            <RankBadge rank={trainer.rank} />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi scheda Allenatore"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#303a4f] bg-[#151922] text-slate-300 hover:bg-[#262f40] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Sezioni Scheda Allenatore"
          className="grid grid-cols-3 gap-1 border-t border-[#283142] bg-[#151922] p-1.5"
        >
          {(
            [
              { id: 'profile', label: 'Profilo & Salute' },
              {
                id: 'skills',
                label: 'Attributi & Abilità',
              },
              {
                id: 'milestones',
                label: 'Medaglie, Fiocchi & Traguardi',
              },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`min-h-9 rounded-lg px-2 py-1.5 text-[11px] font-semibold leading-tight transition-colors sm:text-xs ${
                tab === t.id
                  ? 'bg-[#e5484d] text-white'
                  : 'text-slate-300 hover:bg-[#1c222e] hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-5 p-5">
        {tab === 'profile' && (
          <>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="trainer-name"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Nome Allenatore
                </label>
                <input
                  id="trainer-name"
                  type="text"
                  value={trainer.name}
                  onChange={(e) => updateTrainer({ name: e.target.value })}
                  className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="trainer-concept"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Idea / Concetto
                </label>
                <input
                  id="trainer-concept"
                  type="text"
                  value={trainer.concept}
                  onChange={(e) => updateTrainer({ concept: e.target.value })}
                  className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="trainer-rank"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Rango Allenatore
                </label>
                <select
                  id="trainer-rank"
                  value={trainer.rank}
                  onChange={(e) =>
                    updateTrainer({ rank: e.target.value as RankId })
                  }
                  className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
                >
                  {RANK_ORDER.map((r) => (
                    <option key={r} value={r}>
                      {RANK_CONFIGS[r].nameIt} (Limite Abilità{' '}
                      {RANK_CONFIGS[r].skillLimit})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="trainer-age"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Fascia d&apos;Età
                </label>
                <select
                  id="trainer-age"
                  value={trainer.ageGroup}
                  onChange={(e) =>
                    updateTrainer({
                      ageGroup: e.target.value as TrainerAgeGroup,
                    })
                  }
                  className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
                >
                  {AGE_LIST.map((ageId) => (
                    <option key={ageId} value={ageId}>
                      {TRAINER_AGE_CONFIGS[ageId].labelIt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="trainer-nature"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Natura
                </label>
                <select
                  id="trainer-nature"
                  value={trainer.nature}
                  onChange={(e) => updateTrainer({ nature: e.target.value })}
                  className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
                >
                  {POKEROLE_NATURES_IT.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Vitals & Statuses */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#283142] bg-[#10141c] p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-300">
                    <Heart className="h-3.5 w-3.5 text-[#e5484d]" aria-hidden="true" />
                    PS Allenatore (4 + Vit)
                  </span>
                  <span className="font-mono-num text-sm font-bold text-slate-100">
                    {trainer.currentHp ?? derived.maxHp}/{derived.maxHp}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateTrainer({
                        currentHp: Math.max(
                          0,
                          (trainer.currentHp ?? derived.maxHp) - 1,
                        ),
                      })
                    }
                    aria-label="Riduci PS Allenatore"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#303a4f] bg-[#1c222e] text-slate-200 hover:bg-[#262f40]"
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateTrainer({
                        currentHp: Math.min(
                          derived.maxHp,
                          (trainer.currentHp ?? derived.maxHp) + 1,
                        ),
                      })
                    }
                    aria-label="Aumenta PS Allenatore"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#303a4f] bg-[#1c222e] text-slate-200 hover:bg-[#262f40]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateTrainer({
                        currentHp: derived.maxHp,
                        currentWill: derived.maxWill,
                        statuses: [],
                      })
                    }
                    className="ml-auto inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    Riposo
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400">
                  {derived.pain.labelIt} • Dif {derived.defense} / Dif.Sp{' '}
                  {derived.spDefense} • Iniz {derived.baseInitiative} • Evas{' '}
                  {derived.evasionPool}d6
                </p>
              </div>

              <div className="rounded-xl border border-[#283142] bg-[#10141c] p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-300">
                    <Zap className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                    Volontà (PV = 3 + Per)
                  </span>
                  <span className="font-mono-num text-sm font-bold text-slate-100">
                    {trainer.currentWill ?? derived.maxWill}/{derived.maxWill}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateTrainer({
                        currentWill: Math.max(
                          0,
                          (trainer.currentWill ?? derived.maxWill) - 1,
                        ),
                      })
                    }
                    aria-label="Riduci PV Allenatore"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#303a4f] bg-[#1c222e] text-slate-200 hover:bg-[#262f40]"
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateTrainer({
                        currentWill: Math.min(
                          derived.maxWill,
                          (trainer.currentWill ?? derived.maxWill) + 1,
                        ),
                      })
                    }
                    aria-label="Aumenta PV Allenatore"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#303a4f] bg-[#1c222e] text-slate-200 hover:bg-[#262f40]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {TRAINER_STATUS_OPTIONS.map((stId) => {
                    const active = (trainer.statuses ?? []).some(
                      (s) => s.id === stId,
                    );
                    return (
                      <button
                        key={stId}
                        type="button"
                        onClick={() => toggleTrainerStatus(stId)}
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                          active
                            ? 'border border-amber-400 bg-amber-500/25 text-amber-100'
                            : 'border border-[#283142] bg-[#151922] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {STATUS_LABELS_IT[stId]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Pokédollari & Cariche Pietrachiave */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-[#283142] bg-[#10141c] p-3">
                <label
                  htmlFor="trainer-money"
                  className="mb-1.5 block text-xs font-semibold text-slate-300"
                >
                  Pokédollari (₽)
                </label>
                <input
                  id="trainer-money"
                  type="number"
                  min={0}
                  step={100}
                  value={trainer.money}
                  onChange={(e) =>
                    updateTrainer({
                      money: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="font-mono-num w-full rounded-lg border border-[#303a4f] bg-[#151922] px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div className="rounded-xl border border-[#283142] bg-[#10141c] p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-300">
                    <Sparkles
                      className="h-3.5 w-3.5 text-purple-400"
                      aria-hidden="true"
                    />
                    Cariche Pietrachiave
                  </span>
                  <span className="font-mono-num text-sm font-bold text-slate-100">
                    {trainer.megaCharges ?? 10}/10
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateTrainer({
                        megaCharges: Math.max(0, (trainer.megaCharges ?? 10) - 1),
                      })
                    }
                    aria-label="Riduci Cariche Pietrachiave"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#303a4f] bg-[#1c222e] text-slate-200 hover:bg-[#262f40]"
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateTrainer({
                        megaCharges: Math.min(10, (trainer.megaCharges ?? 10) + 1),
                      })
                    }
                    aria-label="Aumenta Cariche Pietrachiave"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#303a4f] bg-[#1c222e] text-slate-200 hover:bg-[#262f40]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateTrainer({ megaCharges: 10 })}
                    className="ml-auto inline-flex items-center gap-1 rounded-md border border-purple-500/40 bg-purple-500/15 px-2.5 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-500/25"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    Ricarica 10/10
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {tab === 'skills' && (
          <div className="space-y-4">
            {/* Physical & Social Attributes */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold uppercase tracking-wider text-slate-300">
                    Attributi Fisici (1–5)
                  </span>
                  <span
                    className={`font-mono-num font-semibold ${
                      derived.attributeSpent > derived.attributeBudget
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    Spesi {derived.attributeSpent}/{derived.attributeBudget}
                  </span>
                </div>
                {(
                  [
                    { key: 'strength', label: 'Forza' },
                    { key: 'dexterity', label: 'Destrezza' },
                    { key: 'vitality', label: 'Vitalità' },
                    { key: 'insight', label: 'Percezione' },
                  ] as const
                ).map(({ key, label }) => (
                  <DotTrack
                    key={key}
                    label={label}
                    value={trainer[key]}
                    min={1}
                    max={5}
                    onDecrement={() =>
                      updateTrainer({ [key]: Math.max(1, trainer[key] - 1) })
                    }
                    onIncrement={() =>
                      updateTrainer({ [key]: Math.min(5, trainer[key] + 1) })
                    }
                  />
                ))}
              </div>

              <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold uppercase tracking-wider text-slate-300">
                    Attributi Sociali (1–5)
                  </span>
                  <span
                    className={`font-mono-num font-semibold ${
                      derived.socialSpent > derived.socialBudget
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    Spesi {derived.socialSpent}/{derived.socialBudget}
                  </span>
                </div>
                {SOCIAL_ATTRS.map(({ key, label }) => {
                  const cur = trainer.socialAttributes?.[key] ?? 1;
                  const baseSoc = trainer.socialAttributes ?? {
                    tough: 1,
                    cool: 1,
                    beauty: 1,
                    cute: 1,
                    clever: 1,
                  };
                  return (
                    <DotTrack
                      key={key}
                      label={label}
                      value={cur}
                      min={1}
                      max={5}
                      onDecrement={() =>
                        updateTrainer({
                          socialAttributes: {
                            ...baseSoc,
                            [key]: Math.max(1, cur - 1),
                          },
                        })
                      }
                      onIncrement={() =>
                        updateTrainer({
                          socialAttributes: {
                            ...baseSoc,
                            [key]: Math.min(5, cur + 1),
                          },
                        })
                      }
                    />
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-[#283142] bg-[#10141c] p-3">
              <label
                htmlFor="trainer-defense-mode"
                className="mb-1 block text-xs font-medium text-slate-300"
              >
                Regola Calcolo Difese (Corebook pag. 27)
              </label>
              <select
                id="trainer-defense-mode"
                value={activeDefenseMode}
                onChange={(e) => {
                  const mode = e.target.value as 'videogame' | 'tabletop';
                  setDefenseMode(mode);
                  if (isRoomLive) {
                    void setRoomDefenseMode(mode);
                  }
                }}
                className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-3 py-2 text-sm text-slate-100"
              >
                <option value="videogame">
                  Opzione Videogioco (Difesa = Vitalità, Dif. Sp. = Percezione)
                </option>
                <option value="tabletop">
                  Opzione da Tavolo (Difesa &amp; Dif. Sp. = Vitalità)
                </option>
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#283142] bg-[#10141c] px-3.5 py-2.5 text-xs">
              <span className="text-slate-300">
                Limite per Rango{' '}
                <strong>{RANK_CONFIGS[trainer.rank].nameIt}</strong>:{' '}
                <strong className="font-mono-num">{derived.skillLimit}</strong>{' '}
                punti per Abilità
              </span>
              <span
                className={`font-mono-num font-bold ${
                  derived.skillSpent > derived.skillBudget
                    ? 'text-amber-300'
                    : 'text-emerald-300'
                }`}
              >
                Punti Abilità: {derived.skillSpent} / {derived.skillBudget}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {TRAINER_SKILL_GROUPS.map((group) => (
                <div
                  key={group.title}
                  className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3.5"
                >
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    {group.title}
                  </h3>
                  {group.items.map((item) => {
                    const cur = trainer.skills?.[item.key] ?? 0;
                    return (
                      <DotTrack
                        key={item.key}
                        label={item.label}
                        value={cur}
                        min={0}
                        max={derived.skillLimit}
                        onDecrement={() => {
                          const next = Math.max(0, cur - 1);
                          updateTrainer({
                            skills: {
                              ...(trainer.skills ?? {}),
                              [item.key]: next,
                            },
                            ...(item.key === 'throw' ? { throwSkill: next } : {}),
                          });
                        }}
                        onIncrement={() => {
                          const next = Math.min(derived.skillLimit, cur + 1);
                          updateTrainer({
                            skills: {
                              ...(trainer.skills ?? {}),
                              [item.key]: next,
                            },
                            ...(item.key === 'throw' ? { throwSkill: next } : {}),
                          });
                        }}
                      />
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Extra Skills */}
            <div className="space-y-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Abilità Extra (pag. 26)
              </h3>
              {(trainer.extraSkills ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">
                  Nessuna abilità extra aggiunta (es. Cucina, Guida, Musica,
                  Fotografia).
                </p>
              ) : (
                <div className="space-y-2">
                  {(trainer.extraSkills ?? []).map((ex) => (
                    <div key={ex.id} className="flex items-center gap-2">
                      <div className="flex-1">
                        <DotTrack
                          label={ex.name}
                          value={ex.value}
                          min={0}
                          max={derived.skillLimit}
                          onDecrement={() =>
                            updateTrainer({
                              extraSkills: (trainer.extraSkills ?? []).map((s) =>
                                s.id === ex.id
                                  ? { ...s, value: Math.max(0, s.value - 1) }
                                  : s,
                              ),
                            })
                          }
                          onIncrement={() =>
                            updateTrainer({
                              extraSkills: (trainer.extraSkills ?? []).map((s) =>
                                s.id === ex.id
                                  ? {
                                      ...s,
                                      value: Math.min(
                                        derived.skillLimit,
                                        s.value + 1,
                                      ),
                                    }
                                  : s,
                              ),
                            })
                          }
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateTrainer({
                            extraSkills: (trainer.extraSkills ?? []).filter(
                              (s) => s.id !== ex.id,
                            ),
                          })
                        }
                        aria-label={`Rimuovi abilità ${ex.name}`}
                        className="rounded-md border border-[#303a4f] bg-[#1c222e] p-1.5 text-slate-400 hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={newExtraSkillName}
                  onChange={(e) => setNewExtraSkillName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddExtraSkill();
                    }
                  }}
                  placeholder="Nuova abilità extra (es. Cucina)..."
                  className="flex-1 rounded-lg border border-[#303a4f] bg-[#151922] px-3 py-1.5 text-xs text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleAddExtraSkill}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#262f40] px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-[#303a4f]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Aggiungi
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'milestones' && (
          <div className="space-y-4">
            <div className="max-w-xs">
              <label
                htmlFor="trainer-badges"
                className="mb-1 block text-xs font-medium text-slate-300"
              >
                Totale Medaglie
              </label>
              <input
                id="trainer-badges"
                type="number"
                min={0}
                max={18}
                value={trainer.badges}
                onChange={(e) =>
                  updateTrainer({
                    badges: Math.min(
                      18,
                      Math.max(0, Number(e.target.value) || 0),
                    ),
                  })
                }
                className="font-mono-num w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
              />
            </div>

            {/* Suggerimento Promozione Rango */}
            <div
              className={`space-y-2.5 rounded-xl border p-3.5 ${
                promo.canPromote && promo.nextRank
                  ? 'border-emerald-500/50 bg-emerald-500/10'
                  : 'border-[#283142] bg-[#10141c]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Star
                    className={`h-4 w-4 ${
                      promo.canPromote && promo.nextRank
                        ? 'text-amber-300'
                        : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                    Avanzamento Rango Allenatore
                  </h3>
                </div>
                {promo.canPromote && promo.nextRank && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    Pronto per il Rango{' '}
                    {RANK_CONFIGS[promo.nextRank]?.nameIt ?? promo.nextRank}!
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg border border-[#283142] bg-[#151922] px-2 py-1.5">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">
                    Medaglie
                  </div>
                  <div className="font-mono-num font-bold text-amber-300">
                    {promo.badgeCount}
                  </div>
                </div>
                <div className="rounded-lg border border-[#283142] bg-[#151922] px-2 py-1.5">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">
                    Fiocchi
                  </div>
                  <div className="font-mono-num font-bold text-pink-300">
                    {promo.ribbonCount}
                  </div>
                </div>
                <div className="rounded-lg border border-[#283142] bg-[#151922] px-2 py-1.5">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">
                    Catturati
                  </div>
                  <div className="font-mono-num font-bold text-emerald-300">
                    {promo.caughtCount}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] leading-relaxed text-slate-300">
                  {promo.reasonIt}
                </p>
                {promo.canPromote && promo.nextRank && (
                  <button
                    type="button"
                    onClick={handlePromoteRank}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-emerald-500"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Promuovi Rango
                  </button>
                )}
              </div>
            </div>

            {isRoomLive && uiRole === 'master' && (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">
                Nota Master: in Stanza Live puoi assegnare Medaglie e Fiocchi ai
                giocatori anche dal Pannello Master (blocco 3.0-J), oppure
                direttamente qui per il tuo profilo.
              </p>
            )}

            {/* Astuccio Medaglie */}
            <div className="space-y-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3.5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <Award className="h-4 w-4" aria-hidden="true" />
                  Medaglie di Palestra ({(trainer.badgeList ?? []).length})
                </h3>
                {isRoomLive && (
                  <span className="text-[10px] font-semibold text-emerald-300">
                    Live Sync
                  </span>
                )}
              </div>

              {(trainer.badgeList ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">
                  Nessuna medaglia nominata nell&apos;astuccio.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(trainer.badgeList ?? []).map((b) => (
                    <span
                      key={b.id}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-100"
                    >
                      <Award className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                      <span>
                        {b.name}
                        {b.gym ? ` (${b.gym})` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveBadge(b.id)}
                        aria-label={`Rimuovi ${b.name}`}
                        className="ml-0.5 text-amber-200/70 hover:text-red-300"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                <input
                  type="text"
                  value={newBadgeName}
                  onChange={(e) => setNewBadgeName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddBadge();
                    }
                  }}
                  placeholder="Nome Medaglia (es. Medaglia Sasso)..."
                  aria-label="Nome nuova medaglia"
                  className="flex-1 rounded-lg border border-[#303a4f] bg-[#151922] px-3 py-1.5 text-xs text-slate-100"
                />
                <button
                  type="button"
                  disabled={awardBusy || !newBadgeName.trim()}
                  onClick={() => void handleAddBadge()}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/30 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Aggiungi
                </button>
              </div>
            </div>

            {/* Bacheca Fiocchi Gara */}
            <div className="space-y-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3.5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-pink-300">
                  <Ribbon className="h-4 w-4" aria-hidden="true" />
                  Fiocchi Gara ({(trainer.ribbons ?? []).length})
                </h3>
                {isRoomLive && (
                  <span className="text-[10px] font-semibold text-emerald-300">
                    Live Sync
                  </span>
                )}
              </div>

              {(trainer.ribbons ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">
                  Nessun fiocco gara conquistato finora.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(trainer.ribbons ?? []).map((ribbon, idx) => (
                    <span
                      key={`${ribbon}-${idx}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-pink-500/40 bg-pink-500/15 px-2.5 py-1 text-xs font-semibold text-pink-100"
                    >
                      <Ribbon className="h-3.5 w-3.5 text-pink-300" aria-hidden="true" />
                      <span>{ribbon}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveRibbon(idx)}
                        aria-label={`Rimuovi ${ribbon}`}
                        className="ml-0.5 text-pink-200/70 hover:text-red-300"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                <input
                  type="text"
                  value={newRibbonName}
                  onChange={(e) => setNewRibbonName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddRibbon();
                    }
                  }}
                  placeholder="Nome Fiocco Gara (es. Fiocco Classe)..."
                  aria-label="Nome nuovo fiocco gara"
                  className="flex-1 rounded-lg border border-[#303a4f] bg-[#151922] px-3 py-1.5 text-xs text-slate-100"
                />
                <button
                  type="button"
                  disabled={awardBusy || !newRibbonName.trim()}
                  onClick={() => void handleAddRibbon()}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-pink-500/20 px-3 py-1.5 text-xs font-semibold text-pink-200 hover:bg-pink-500/30 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Aggiungi
                </button>
              </div>
            </div>

            {/* Traguardi */}
            <div className="space-y-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3.5">
              <div className="flex items-center justify-between text-xs">
                <h3 className="font-bold uppercase tracking-wider text-slate-300">
                  Traguardi Lega (pag. 30–31)
                </h3>
                <span className="font-mono-num text-emerald-300">
                  {completedMilestones}/{(trainer.milestones ?? []).length}{' '}
                  completati
                </span>
              </div>

              <ul className="space-y-1.5">
                {(trainer.milestones ?? []).map((ms) => (
                  <li
                    key={ms.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#202736] bg-[#151922] px-3 py-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        updateTrainer({
                          milestones: (trainer.milestones ?? []).map((m) =>
                            m.id === ms.id
                              ? { ...m, completed: !m.completed }
                              : m,
                          ),
                        })
                      }
                      className="flex flex-1 items-center gap-2 text-left"
                    >
                      <span
                        className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          ms.completed
                            ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                            : 'border-[#303a4f] bg-[#10141c]'
                        }`}
                      >
                        {ms.completed && <Check className="h-3 w-3" aria-hidden="true" />}
                      </span>
                      <span
                        className={
                          ms.completed
                            ? 'text-slate-400 line-through'
                            : 'text-slate-100'
                        }
                      >
                        {ms.label}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateTrainer({
                          milestones: (trainer.milestones ?? []).filter(
                            (m) => m.id !== ms.id,
                          ),
                        })
                      }
                      aria-label={`Rimuovi traguardo ${ms.label}`}
                      className="text-slate-500 hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>

              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={newMilestoneLabel}
                  onChange={(e) => setNewMilestoneLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddMilestone();
                    }
                  }}
                  placeholder="Nuovo traguardo personalizzato..."
                  className="flex-1 rounded-lg border border-[#303a4f] bg-[#151922] px-3 py-1.5 text-xs text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleAddMilestone}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#262f40] px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-[#303a4f]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Aggiungi
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-end border-t border-[#283142] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#e5484d] px-4 py-2 text-sm font-semibold text-white hover:bg-[#f2555a]"
          >
            Salva e Chiudi
          </button>
        </div>
      </div>
    </dialog>
  );
}
