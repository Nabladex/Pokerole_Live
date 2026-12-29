import { useCallback, useId, useMemo, useRef, useState } from 'react';
import {
  Check,
  Dices,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  X,
} from 'lucide-react';
import {
  POKEROLE_NATURES_IT,
  RANK_CONFIGS,
  RANK_ORDER,
  TRAINER_SKILL_GROUPS,
  calculateTrainerDerivedStats,
  evaluateTrainerRankPromotion,
  getTrainerAttributeCap,
  normalizeTrainer,
} from '../engine';
import {
  getLocalizedAttributeLabel,
  getLocalizedNatureLabel,
  getLocalizedRankLabel,
  getLocalizedSkillLabel,
  getLocalizedStatusLabel,
  useI18n,
} from '../i18n';
import { useRovingTablist } from '../hooks/useRovingTablist';
import { FileUploadButton } from './ui/FileUploadButton';
import { FormField } from './ui/FormField';
import { StatusMessage } from './ui/StatusMessage';
import { useModalDialog } from './ui/useModalDialog';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import {
  compressAvatarImageFile,
  validateTrainerAvatarRoomBudget,
} from '../utils/mapImage';
import type {
  RankId,
  SocialAttributeKey,
  StatusAilmentId,
  TrainerAgeGroup,
} from '../types';
import {
  ContestCategoryIcon,
  ContestRibbonIcon,
  GymBadgeIcon,
  HpHeartIcon,
  PokeballIcon,
  RankIcon,
  StatDots,
  StatusIcon,
  WillShieldIcon,
} from './icons';
import { RankBadge } from './RankBadge';
import type { SkillCheckPrefill } from './SkillCheckDialog';

interface TrainerDialogProps {
  open: boolean;
  onClose: () => void;
  onOpenSkillCheck?: (prefill?: SkillCheckPrefill) => void;
}

type TrainerTab = 'profile' | 'skills' | 'milestones';

const AGE_LIST: TrainerAgeGroup[] = ['child', 'teen', 'adult', 'senior'];

const PHYSICAL_ATTR_KEYS = [
  'strength',
  'dexterity',
  'vitality',
  'insight',
] as const;

const SOCIAL_ATTR_KEYS: readonly SocialAttributeKey[] = [
  'tough',
  'cool',
  'beauty',
  'cute',
  'clever',
];

const SKILL_GROUP_KEYS = [
  'combat',
  'survival',
  'social',
  'knowledge',
] as const;

const PROMO_THRESHOLDS: Partial<
  Record<RankId, { minBadges: number; minSeen: number; altMinCaught?: number }>
> = {
  rookie: { minBadges: 0, minSeen: 0 },
  standard: { minBadges: 1, minSeen: 0, altMinCaught: 6 },
  advanced: { minBadges: 4, minSeen: 30 },
  expert: { minBadges: 8, minSeen: 50 },
  ace: { minBadges: 0, minSeen: 80 },
  master: { minBadges: 0, minSeen: 150 },
  champion: { minBadges: 0, minSeen: 0 },
};

const TRAINER_STATUS_OPTIONS: StatusAilmentId[] = [
  'burn1',
  'paralysis',
  'poison',
  'sleep',
  'confusion',
  'frozen',
];

interface CorebookStatRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  icon?: React.ReactNode;
  onChange: (next: number) => void;
  onRoll?: () => void;
}

function CorebookStatRow({
  label,
  value,
  min,
  max,
  icon,
  onChange,
  onRoll,
}: CorebookStatRowProps) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-2">
      <div className="flex min-w-0 items-center gap-1.5">
        {icon}
        <span className="truncate text-xs font-semibold text-[var(--pr-text)]">
          {label}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          aria-label={t('trainer.decreaseStatAria', { label })}
          className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
        >
          <Minus className="h-3 w-3" aria-hidden="true" />
        </button>
        <div className="flex min-w-[7.5rem] items-center justify-center">
          <StatDots
            value={value}
            max={max}
            size="sm"
            interactive
            onSelect={(next) => onChange(Math.max(min, Math.min(max, next)))}
            ariaLabel={label}
          />
        </div>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          aria-label={t('trainer.increaseStatAria', { label })}
          className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
        >
          <Plus className="h-3 w-3" aria-hidden="true" />
        </button>
        <span className="font-mono-num w-4 text-right text-xs font-bold text-[var(--pr-text)]">
          {value}
        </span>
        {onRoll && (
          <button
            type="button"
            onClick={onRoll}
            aria-label={t('trainer.rollCheckAria', { label })}
            title={t('trainer.rollCheckTitle', { label })}
            className="pr-btn-compact ml-1 inline-flex h-6 w-6 items-center justify-center rounded-md border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-surface-alt)] text-[var(--pr-accent-teal)] transition-colors hover:bg-[var(--pr-accent-teal)] hover:text-[var(--pr-on-teal)]"
          >
            <Dices className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

const MAX_TRAINER_MONEY = 99_999_999;
const TRAINER_TAB_IDS: readonly TrainerTab[] = [
  'profile',
  'skills',
  'milestones',
];

function clampInt(
  raw: string,
  min: number,
  max: number,
  fallback: number,
): number {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(parsed)));
}

export function TrainerDialog({
  open,
  onClose: onCloseProp,
  onOpenSkillCheck,
}: TrainerDialogProps) {
  const { t, lang } = useI18n();
  const {
    dialogRef,
    requestClose: onClose,
    handleCancel,
    handleClose,
  } = useModalDialog({ open, onClose: onCloseProp });
  const handleQuickRoll = useCallback(
    (prefill: SkillCheckPrefill) => {
      if (!onOpenSkillCheck) return;
      onClose();
      onOpenSkillCheck({
        actorKind: 'trainer',
        ...prefill,
      });
    },
    [onClose, onOpenSkillCheck],
  );
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const titleId = useId();
  const tabsId = useId();
  const rawTrainer = useGameStore((s) => s.trainer);
  const team = useGameStore((s) => s.team);
  const box = useGameStore((s) => s.box);
  const uiRole = useGameStore((s) => s.uiRole);
  const updateTrainer = useGameStore((s) => s.updateTrainer);
  const awardLocalBadge = useGameStore((s) => s.awardLocalBadge);
  const awardLocalRibbon = useGameStore((s) => s.awardLocalRibbon);
  const defenseMode = useGameStore((s) => s.defenseMode);
  const setDefenseMode = useGameStore((s) => s.setDefenseMode);

  const roomCode = useRoomStore((s) => s.roomCode);
  const roomStatus = useRoomStore((s) => s.status);
  const roomRole = useRoomStore((s) => s.role);
  const hasRoomDoc = useRoomStore((s) => Boolean(s.roomDoc));
  const roomDefenseMode = useRoomStore((s) => s.roomDoc?.defenseMode);
  const roomSelfEntry = useRoomStore((s) => s.roomDoc?.players?.[s.playerId]);
  const roomPlayerId = useRoomStore((s) => s.playerId);
  const setRoomDefenseMode = useRoomStore((s) => s.setRoomDefenseMode);
  const awardRoomPlayerBadge = useRoomStore((s) => s.awardRoomPlayerBadge);
  const awardRoomPlayerRibbon = useRoomStore((s) => s.awardRoomPlayerRibbon);
  const isRoomActive = Boolean(
    roomCode && (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const isRoomLive = Boolean(hasRoomDoc && isRoomActive);
  const isMaster = isRoomActive ? roomRole === 'master' : uiRole === 'master';
  const isLiveReadOnlyDefenseMode = isRoomActive && roomRole !== 'master';
  const activeDefenseMode =
    isRoomLive && roomDefenseMode ? roomDefenseMode : defenseMode;
  const liveSelf = isRoomLive ? (roomSelfEntry ?? null) : null;

  const trainer = useMemo(() => {
    const base = normalizeTrainer(rawTrainer);
    if (!liveSelf) return base;
    return {
      ...base,
      badges:
        typeof liveSelf.badges === 'number' ? liveSelf.badges : base.badges,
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
  const attrCap = getTrainerAttributeCap(trainer.rank);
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
  const trainerTablist = useRovingTablist<TrainerTab>({
    tabs: TRAINER_TAB_IDS,
    activeTab: tab,
    onSelect: setTab,
    idPrefix: tabsId,
  });
  const [newExtraSkillName, setNewExtraSkillName] = useState('');
  const [newBadgeName, setNewBadgeName] = useState('');
  const [newRibbonName, setNewRibbonName] = useState('');
  const [newMilestoneLabel, setNewMilestoneLabel] = useState('');
  const [awardBusy, setAwardBusy] = useState(false);
  const awardBusyRef = useRef(false);
  const [moneyDraft, setMoneyDraft] = useState<string | null>(null);
  const [badgesDraft, setBadgesDraft] = useState<string | null>(null);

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
    if (awardBusyRef.current) return;
    const trimmed = newBadgeName.trim();
    if (!trimmed) return;
    if (isRoomLive) {
      awardBusyRef.current = true;
      setAwardBusy(true);
      try {
        const res = await awardRoomPlayerBadge(roomPlayerId, trimmed);
        if (res.ok) {
          setNewBadgeName('');
        }
      } finally {
        awardBusyRef.current = false;
        setAwardBusy(false);
      }
      return;
    }
    awardLocalBadge(trimmed);
    setNewBadgeName('');
  };

  const handleRemoveBadge = (badgeId: string) => {
    const nextList = (trainer.badgeList ?? []).filter((b) => b.id !== badgeId);
    updateTrainer({ badgeList: nextList, badges: nextList.length });
  };

  const handleAddRibbon = async () => {
    if (awardBusyRef.current) return;
    const trimmed = newRibbonName.trim();
    if (!trimmed) return;
    if (isRoomLive) {
      awardBusyRef.current = true;
      setAwardBusy(true);
      try {
        const res = await awardRoomPlayerRibbon(roomPlayerId, trimmed);
        if (res.ok) {
          setNewRibbonName('');
        }
      } finally {
        awardBusyRef.current = false;
        setAwardBusy(false);
      }
      return;
    }
    awardLocalRibbon(trimmed);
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

  const painLabel = derived.pain.fainted
    ? t('trainer.pain.fainted')
    : derived.pain.penalty >= 3
      ? t('trainer.pain.oneHp')
      : derived.pain.penalty >= 1
        ? t('trainer.pain.halfHp')
        : t('trainer.pain.none');

  const promoReasonText = (() => {
    if (!promo.nextRank) {
      return t('trainer.promo.maxRank');
    }
    const nextRankLabel = getLocalizedRankLabel(promo.nextRank, lang);
    const req = PROMO_THRESHOLDS[promo.nextRank] ?? { minBadges: 0, minSeen: 0 };
    const metParts: string[] = [];
    const missingParts: string[] = [];
    if (req.minBadges > 0) {
      if (promo.badgeCount >= req.minBadges) {
        metParts.push(
          t('trainer.promo.metBadges', {
            current: promo.badgeCount,
            required: req.minBadges,
          }),
        );
      } else if (
        (req.altMinCaught ?? 0) > 0 &&
        promo.caughtCount >= (req.altMinCaught ?? 0)
      ) {
        metParts.push(
          t('trainer.promo.metCaughtAlt', {
            current: promo.caughtCount,
            required: req.altMinCaught ?? 0,
          }),
        );
      } else {
        missingParts.push(
          t('trainer.promo.missingBadges', {
            required: req.minBadges,
            current: promo.badgeCount,
          }),
        );
      }
    }
    if (req.minSeen > 0) {
      const seenCount = promo.seenCount ?? 0;
      if (seenCount >= req.minSeen) {
        metParts.push(
          t('trainer.promo.metSeen', {
            current: seenCount,
            required: req.minSeen,
          }),
        );
      } else {
        missingParts.push(
          t('trainer.promo.missingSeen', {
            required: req.minSeen,
            current: seenCount,
          }),
        );
      }
    }
    if (promo.canPromote) {
      return t('trainer.promo.met', {
        rank: nextRankLabel,
        criteria: metParts.join(' · ') || t('trainer.promo.metDefault'),
      });
    }
    return t('trainer.promo.missing', {
      rank: nextRankLabel,
      criteria: missingParts.join(t('trainer.promo.andJoin')),
    });
  })();

  const trainerTabs: ReadonlyArray<{ id: TrainerTab; label: string }> = [
    { id: 'profile', label: t('trainer.tab.profile') },
    { id: 'skills', label: t('trainer.tab.skills') },
    { id: 'milestones', label: t('trainer.tab.milestones') },
  ];

  const trainerDisplayName = trainer.name || t('trainer.defaultName');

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
        <div className="shrink-0 border-b border-[#232323] bg-[#3C3C3B] text-white">
        {/* Corebook 3.0 Chapter Ribbon */}
        <div
          className="h-[3px] w-full"
          style={{
            background:
              'linear-gradient(90deg, #B82525 0%, #D99B26 52%, #267D73 100%)',
          }}
          aria-hidden="true"
        />
        <div className="flex items-center justify-between gap-2 px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <PokeballIcon
              size={22}
              className="shrink-0 text-[#E04646]"
            />
            <div className="min-w-0">
              <h2
                id={titleId}
                className="font-display truncate text-base font-extrabold text-white sm:text-lg"
              >
                {t('trainer.title')}
              </h2>
              <p className="text-[11px] text-[#D3D3CE]">
                {t('trainer.subtitle', { name: trainerDisplayName })}
              </p>
            </div>
            <RankBadge rank={trainer.rank} />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('trainer.closeAria')}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] transition-colors hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label={t('trainer.tabsAria')}
          className="grid grid-cols-3 gap-1 border-t border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-1.5"
        >
          {trainerTabs.map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              {...trainerTablist.getTabProps(tabItem.id)}
              onClick={() => setTab(tabItem.id)}
              className={`min-h-9 rounded-lg px-2 py-1.5 text-[11px] font-semibold leading-tight transition-colors sm:text-xs ${
                tab === tabItem.id
                  ? 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)] shadow-sm'
                  : 'text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
              }`}
            >
              {tabItem.label}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
        {tab === 'profile' && (
          <div
            {...trainerTablist.getPanelProps('profile')}
            className="space-y-5"
          >
            <div className="pr-card-editorial">
              <div className="pr-sheet-header text-xs uppercase tracking-wider">
                <span>{t('trainer.identityHeading')}</span>
                <span className="font-mono-num text-[11px] font-semibold text-[var(--pr-accent-crimson-text)]">
                  p. 650
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 border-b border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3.5 py-2.5">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[#267D73] bg-[var(--pr-surface)]">
                  {trainer.avatarUrl ? (
                    <img
                      src={trainer.avatarUrl}
                      alt={trainerDisplayName}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <UserRound className="h-7 w-7 text-[var(--pr-text-muted)]" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-bold text-[var(--pr-text)]">
                    {t('trainer.avatarTitle')}
                  </p>
                  <p className="text-[11px] text-[var(--pr-text-muted)]">
                    {t('trainer.avatarHint')}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <FileUploadButton
                      accept="image/*"
                      disabled={avatarBusy}
                      onFileSelect={async (file) => {
                        setAvatarBusy(true);
                        setAvatarError(null);
                        try {
                          const res = await compressAvatarImageFile(file);
                          const currentRoomDoc = useRoomStore.getState().roomDoc;
                          if (isRoomLive && currentRoomDoc) {
                            const budgetError = validateTrainerAvatarRoomBudget(
                              currentRoomDoc,
                              roomPlayerId,
                              res.dataUrl,
                            );
                            if (budgetError) {
                              setAvatarError(budgetError);
                              return;
                            }
                          }
                          updateTrainer({ avatarUrl: res.dataUrl });
                        } catch (err) {
                          setAvatarError(
                            err instanceof Error
                              ? err.message
                              : t('trainer.avatarLoadError'),
                          );
                        } finally {
                          setAvatarBusy(false);
                        }
                      }}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#267D73] px-2.5 text-[11px] font-bold text-white hover:opacity-95 disabled:opacity-50"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {avatarBusy
                          ? t('trainer.avatarCompressing')
                          : t('trainer.avatarUpload')}
                      </span>
                    </FileUploadButton>
                    {trainer.avatarUrl && (
                      <button
                        type="button"
                        onClick={() => updateTrainer({ avatarUrl: undefined })}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] px-2 text-[11px] font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/20"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        <span>{t('trainer.avatarRemove')}</span>
                      </button>
                    )}
                  </div>
                  <StatusMessage
                    variant="error"
                    className="text-[11px] font-semibold text-[var(--pr-accent-crimson-text)]"
                  >
                    {avatarError}
                  </StatusMessage>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3.5 p-3.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="trainer-name"
                    className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                  >
                    {t('trainer.field.name')}
                  </label>
                  <input
                    id="trainer-name"
                    type="text"
                    value={trainer.name}
                    onChange={(e) => updateTrainer({ name: e.target.value })}
                    className="pr-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="trainer-concept"
                    className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                  >
                    {t('trainer.field.concept')}
                  </label>
                  <input
                    id="trainer-concept"
                    type="text"
                    value={trainer.concept}
                    onChange={(e) => updateTrainer({ concept: e.target.value })}
                    className="pr-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="trainer-rank"
                    className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                  >
                    {t('trainer.field.rank')}
                  </label>
                  <select
                    id="trainer-rank"
                    value={trainer.rank}
                    onChange={(e) =>
                      updateTrainer({ rank: e.target.value as RankId })
                    }
                    className="pr-input"
                  >
                    {RANK_ORDER.map((r) => {
                      const cfg = RANK_CONFIGS[r] ?? RANK_CONFIGS.starter;
                      return (
                        <option key={r} value={r}>
                          {t('trainer.rankOption', {
                            rank: getLocalizedRankLabel(r, lang),
                            limit: cfg.skillLimit,
                          })}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="trainer-age"
                    className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                  >
                    {t('trainer.field.age')}
                  </label>
                  <select
                    id="trainer-age"
                    value={trainer.ageGroup}
                    onChange={(e) =>
                      updateTrainer({
                        ageGroup: e.target.value as TrainerAgeGroup,
                      })
                    }
                    className="pr-input"
                  >
                    {AGE_LIST.map((ageId) => (
                      <option key={ageId} value={ageId}>
                        {t(`trainer.age.${ageId}`)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="trainer-nature"
                    className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]"
                  >
                    {t('trainer.field.nature')}
                  </label>
                  <select
                    id="trainer-nature"
                    value={trainer.nature}
                    onChange={(e) => updateTrainer({ nature: e.target.value })}
                    className="pr-input"
                  >
                    {POKEROLE_NATURES_IT.map((n) => (
                      <option key={n} value={n}>
                        {getLocalizedNatureLabel(n, lang)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Vitals & Statuses */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="pr-panel-inset p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-[var(--pr-text)]">
                    <HpHeartIcon
                      size={15}
                      className="text-[var(--pr-accent-crimson-text)]"
                    />
                    {t('trainer.hpTitle')}
                  </span>
                  <span className="font-mono-num text-sm font-bold text-[var(--pr-text)]">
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
                    aria-label={t('trainer.decreaseHpAria')}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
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
                    aria-label={t('trainer.increaseHpAria')}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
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
                    className="ml-auto inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-accent-emerald-text)] transition-colors hover:bg-[var(--pr-accent-emerald)]/25"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    {t('trainer.rest')}
                  </button>
                </div>
                <p className="mt-2 text-[11px] text-[var(--pr-text-muted)]">
                  {t('trainer.vitalsSummary', {
                    pain: painLabel,
                    def: derived.defense,
                    spDef: derived.spDefense,
                    init: derived.baseInitiative,
                    evasion: derived.evasionPool,
                  })}
                </p>
              </div>

              <div className="pr-panel-inset p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-[var(--pr-text)]">
                    <WillShieldIcon
                      size={15}
                      className="text-[var(--pr-accent-sky)]"
                    />
                    {t('trainer.willTitle')}
                  </span>
                  <span className="font-mono-num text-sm font-bold text-[var(--pr-text)]">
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
                    aria-label={t('trainer.decreaseWillAria')}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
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
                    aria-label={t('trainer.increaseWillAria')}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {TRAINER_STATUS_OPTIONS.map((stId) => {
                    const active = (trainer.statuses ?? []).some(
                      (s) => s.id === stId,
                    );
                    return (
                      <button
                        key={stId}
                        type="button"
                        onClick={() => toggleTrainerStatus(stId)}
                        className={`pr-target-min inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-semibold transition-colors ${
                          active
                            ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                            : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:border-[var(--pr-border-strong)] hover:text-[var(--pr-text)]'
                        }`}
                      >
                        <StatusIcon status={stId} size={12} />
                        {getLocalizedStatusLabel(stId, lang)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Pokédollari & Cariche Pietrachiave */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="pr-panel-inset p-3.5">
                <label
                  htmlFor="trainer-money"
                  className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--pr-text)]"
                >
                  <span className="font-mono-num text-[var(--pr-accent-gold)]">
                    ₽
                  </span>
                  {t('trainer.moneyLabel')}
                </label>
                <input
                  id="trainer-money"
                  type="number"
                  min={0}
                  max={MAX_TRAINER_MONEY}
                  step={100}
                  value={moneyDraft ?? String(trainer.money)}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setMoneyDraft(raw);
                    if (raw.trim() !== '') {
                      updateTrainer({
                        money: clampInt(
                          raw,
                          0,
                          MAX_TRAINER_MONEY,
                          trainer.money,
                        ),
                      });
                    }
                  }}
                  onBlur={() => {
                    if (moneyDraft !== null) {
                      updateTrainer({
                        money: clampInt(moneyDraft, 0, MAX_TRAINER_MONEY, 0),
                      });
                      setMoneyDraft(null);
                    }
                  }}
                  className="pr-input font-mono-num font-bold text-[var(--pr-accent-gold)]"
                />
              </div>

              <div className="pr-panel-inset p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-[var(--pr-text)]">
                    <Sparkles
                      className="h-3.5 w-3.5 text-[var(--pr-accent-violet)]"
                      aria-hidden="true"
                    />
                    {t('trainer.megaChargesTitle')}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--pr-accent-violet)]/40 bg-[var(--pr-chip-violet-bg)] px-2 py-0.5 font-mono-num text-xs font-bold text-[var(--pr-accent-violet-text)]">
                    <PokeballIcon size={12} />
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
                    aria-label={t('trainer.decreaseMegaAria')}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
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
                    aria-label={t('trainer.increaseMegaAria')}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateTrainer({ megaCharges: 10 })}
                    className="ml-auto inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-accent-violet-text)] transition-colors hover:bg-[var(--pr-accent-violet)]/25"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    {t('trainer.rechargeMega')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'skills' && (
          <div
            {...trainerTablist.getPanelProps('skills')}
            className="space-y-4"
          >
            {/* Physical & Social Attributes */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="overflow-hidden rounded-2xl border-2 border-[#267D73] bg-[var(--pr-surface)] shadow-xs">
                <div className="flex items-center justify-between gap-2 bg-[#267D73] px-3.5 py-2 text-xs text-white">
                  <span className="font-display font-extrabold uppercase tracking-wider">
                    {t('trainer.physicalAttrsHeading')}
                  </span>
                  <span
                    className={`font-mono-num rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      derived.attributeSpent > derived.attributeBudget
                        ? 'bg-[#D99B26] text-[#1C1C1B]'
                        : 'bg-black/20 text-white'
                    }`}
                  >
                    {t('trainer.spentBudget', {
                      spent: derived.attributeSpent,
                      budget: derived.attributeBudget,
                    })}
                  </span>
                </div>
                <div className="space-y-2 p-3">
                  {PHYSICAL_ATTR_KEYS.map((key) => (
                    <CorebookStatRow
                      key={key}
                      label={getLocalizedAttributeLabel(key, lang)}
                      value={trainer[key]}
                      min={1}
                      max={attrCap}
                      onChange={(next) => updateTrainer({ [key]: next })}
                      onRoll={
                        onOpenSkillCheck
                          ? () =>
                              handleQuickRoll({ attribute: key, skill: 'none' })
                          : undefined
                      }
                    />
                  ))}
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border-2 border-[#5D732D] bg-[var(--pr-surface)] shadow-xs">
                <div className="flex items-center justify-between gap-2 bg-[#5D732D] px-3.5 py-2 text-xs text-white">
                  <span className="font-display font-extrabold uppercase tracking-wider">
                    {t('trainer.socialAttrsHeading')}
                  </span>
                  <span
                    className={`font-mono-num rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      derived.socialSpent > derived.socialBudget
                        ? 'bg-[#D99B26] text-[#1C1C1B]'
                        : 'bg-black/20 text-white'
                    }`}
                  >
                    {t('trainer.spentBudget', {
                      spent: derived.socialSpent,
                      budget: derived.socialBudget,
                    })}
                  </span>
                </div>
                <div className="space-y-2 p-3">
                  {SOCIAL_ATTR_KEYS.map((key) => {
                    const cur = trainer.socialAttributes?.[key] ?? 1;
                    const baseSoc = trainer.socialAttributes ?? {
                      tough: 1,
                      cool: 1,
                      beauty: 1,
                      cute: 1,
                      clever: 1,
                    };
                    return (
                      <CorebookStatRow
                        key={key}
                        label={getLocalizedAttributeLabel(key, lang)}
                        value={cur}
                        min={1}
                        max={attrCap}
                        icon={
                          <ContestCategoryIcon
                            category={key}
                            size={15}
                            className="shrink-0 text-[var(--pr-accent-teal)]"
                          />
                        }
                        onChange={(next) =>
                          updateTrainer({
                            socialAttributes: {
                              ...baseSoc,
                              [key]: next,
                            },
                          })
                        }
                        onRoll={
                          onOpenSkillCheck
                            ? () =>
                                handleQuickRoll({
                                  attribute: key,
                                  skill: 'none',
                                })
                            : undefined
                        }
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pr-panel-inset p-3.5">
              <label
                htmlFor="trainer-defense-mode"
                className="mb-1.5 block text-xs font-semibold text-[var(--pr-text-muted)]"
              >
                {t('trainer.defenseRuleLabel')}
              </label>
              <select
                id="trainer-defense-mode"
                value={activeDefenseMode}
                disabled={isLiveReadOnlyDefenseMode}
                title={
                  isLiveReadOnlyDefenseMode
                    ? t('trainer.defenseRuleMasterOnly')
                    : undefined
                }
                onChange={(e) => {
                  if (isLiveReadOnlyDefenseMode) return;
                  const mode = e.target.value as 'videogame' | 'tabletop';
                  setDefenseMode(mode);
                  if (isRoomLive) {
                    void setRoomDefenseMode(mode);
                  }
                }}
                className="pr-input disabled:cursor-not-allowed disabled:opacity-60"
              >
                <option value="videogame">
                  {t('trainer.defenseRuleVideogame')}
                </option>
                <option value="tabletop">
                  {t('trainer.defenseRuleTabletop')}
                </option>
              </select>
              {isLiveReadOnlyDefenseMode && (
                <p className="mt-1.5 text-[11px] text-[var(--pr-text-muted)]">
                  {t('trainer.defenseRuleMasterOnly')}.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3.5 py-2.5 text-xs">
              <span className="text-[var(--pr-text-muted)]">
                {t('trainer.rankSkillLimitBefore')}{' '}
                <strong className="text-[var(--pr-text)]">
                  {getLocalizedRankLabel(trainer.rank, lang)}
                </strong>
                :{' '}
                <strong className="font-mono-num text-[var(--pr-text)]">
                  {derived.skillLimit}
                </strong>{' '}
                {t('trainer.rankSkillLimitAfter')}
              </span>
              <span
                className={`font-mono-num font-bold ${
                  derived.skillSpent > derived.skillBudget
                    ? 'text-[var(--pr-accent-gold)]'
                    : 'text-[var(--pr-accent-emerald)]'
                }`}
              >
                {t('trainer.skillPointsSummary', {
                  spent: derived.skillSpent,
                  budget: derived.skillBudget,
                })}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {TRAINER_SKILL_GROUPS.map((group, groupIdx) => {
                const groupKey = SKILL_GROUP_KEYS[groupIdx];
                const groupTitle = groupKey
                  ? t(`trainer.skillGroup.${groupKey}`)
                  : group.title;
                return (
                <div
                  key={group.title}
                  className="pr-panel-inset space-y-2 p-3.5"
                >
                  <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                    {groupTitle}
                  </h3>
                  {group.items.map((item) => {
                    const cur = trainer.skills?.[item.key] ?? 0;
                    return (
                      <CorebookStatRow
                        key={item.key}
                        label={getLocalizedSkillLabel(item.key, lang)}
                        value={cur}
                        min={0}
                        max={derived.skillLimit}
                        onChange={(next) => {
                          updateTrainer({
                            skills: {
                              ...(trainer.skills ?? {}),
                              [item.key]: next,
                            },
                            ...(item.key === 'throw' ? { throwSkill: next } : {}),
                          });
                        }}
                        onRoll={
                          onOpenSkillCheck
                            ? () => handleQuickRoll({ skill: item.key })
                            : undefined
                        }
                      />
                    );
                  })}
                </div>
                );
              })}
            </div>

            {/* Extra Skills */}
            <div className="pr-panel-inset space-y-2.5 p-3.5">
              <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                {t('trainer.extraSkillsHeading')}
              </h3>
              {(trainer.extraSkills ?? []).length === 0 ? (
                <p className="text-xs text-[var(--pr-text-subtle)]">
                  {t('trainer.extraSkillsEmpty')}
                </p>
              ) : (
                <div className="space-y-2">
                  {(trainer.extraSkills ?? []).map((ex) => (
                    <div key={ex.id} className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <CorebookStatRow
                          label={ex.name}
                          value={ex.value}
                          min={0}
                          max={derived.skillLimit}
                          onChange={(next) =>
                            updateTrainer({
                              extraSkills: (trainer.extraSkills ?? []).map((s) =>
                                s.id === ex.id ? { ...s, value: next } : s,
                              ),
                            })
                          }
                          onRoll={
                            onOpenSkillCheck
                              ? () =>
                                  handleQuickRoll({ skill: `extra:${ex.id}` })
                              : undefined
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
                        aria-label={t('trainer.removeSkillAria', { name: ex.name })}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] transition-colors hover:border-[var(--pr-accent-crimson)]/50 hover:text-[var(--pr-accent-crimson-text)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex gap-2 pt-1">
                {/* Default Italian copy: label="Nuova abilità extra" */}
                <FormField label={t('trainer.newExtraSkillLabel')} labelMode="sr-only" noWrapper>
                  {({ id }) => (
                    <input
                      id={id}
                      type="text"
                      value={newExtraSkillName}
                      onChange={(e) => setNewExtraSkillName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddExtraSkill();
                        }
                      }}
                      placeholder={t('trainer.newExtraSkillPlaceholder')}
                      className="pr-input flex-1 text-xs"
                    />
                  )}
                </FormField>
                <button
                  type="button"
                  onClick={handleAddExtraSkill}
                  className="pr-btn-secondary shrink-0 px-3 py-1.5 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('trainer.add')}
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'milestones' && (
          <div
            {...trainerTablist.getPanelProps('milestones')}
            className="space-y-4"
          >
            <div className="pr-panel-inset max-w-xs p-3">
              <label
                htmlFor="trainer-badges"
                className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[var(--pr-text-muted)]"
              >
                <GymBadgeIcon
                  size={14}
                  className="text-[var(--pr-accent-gold)]"
                />
                {t('trainer.totalBadgesLabel')}
              </label>
              <input
                id="trainer-badges"
                type="number"
                min={0}
                max={18}
                value={badgesDraft ?? String(trainer.badges)}
                onChange={(e) => {
                  const raw = e.target.value;
                  setBadgesDraft(raw);
                  if (raw.trim() !== '') {
                    updateTrainer({
                      badges: clampInt(raw, 0, 18, trainer.badges),
                    });
                  }
                }}
                onBlur={() => {
                  if (badgesDraft !== null) {
                    updateTrainer({
                      badges: clampInt(badgesDraft, 0, 18, 0),
                    });
                    setBadgesDraft(null);
                  }
                }}
                className="pr-input font-mono-num font-bold"
              />
            </div>

            {/* Suggerimento Promozione Rango */}
            <div
              className={`pr-card-editorial ${
                promo.canPromote && promo.nextRank
                  ? 'border-[var(--pr-accent-emerald)]/60'
                  : ''
              }`}
            >
              <div className="pr-sheet-header text-xs">
                <div className="flex items-center gap-2">
                  <RankIcon
                    rank={promo.nextRank ?? trainer.rank}
                    size={16}
                    className={
                      promo.canPromote && promo.nextRank
                        ? 'text-[var(--pr-accent-gold)]'
                        : 'text-[var(--pr-text-muted)]'
                    }
                  />
                  <h3 className="font-display uppercase tracking-wider">
                    {t('trainer.promotionHeading')}
                  </h3>
                </div>
                {promo.canPromote && promo.nextRank && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold-text)]">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    {t('trainer.readyForRank', {
                      rank: getLocalizedRankLabel(promo.nextRank, lang),
                    })}
                  </span>
                )}
              </div>

              <div className="space-y-3 p-3.5">
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="pr-panel-inset px-2 py-2">
                    <div className="flex items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      <GymBadgeIcon
                        size={12}
                        className="text-[var(--pr-accent-gold)]"
                      />
                      {t('trainer.statBadges')}
                    </div>
                    <div className="font-mono-num mt-0.5 text-sm font-bold text-[var(--pr-accent-gold)]">
                      {promo.badgeCount}
                    </div>
                  </div>
                  <div className="pr-panel-inset px-2 py-2">
                    <div className="flex items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      <ContestRibbonIcon
                        size={12}
                        className="text-[var(--pr-accent-violet)]"
                      />
                      {t('trainer.statRibbons')}
                    </div>
                    <div className="font-mono-num mt-0.5 text-sm font-bold text-[var(--pr-accent-violet)]">
                      {promo.ribbonCount}
                    </div>
                  </div>
                  <div className="pr-panel-inset px-2 py-2">
                    <div className="flex items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      <PokeballIcon
                        size={12}
                        className="text-[var(--pr-accent-emerald)]"
                      />
                      {t('trainer.statCaught')}
                    </div>
                    <div className="font-mono-num mt-0.5 text-sm font-bold text-[var(--pr-accent-emerald)]">
                      {promo.caughtCount}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] leading-relaxed text-[var(--pr-text-muted)]">
                    {promoReasonText}
                  </p>
                  {promo.canPromote && promo.nextRank && (
                    <button
                      type="button"
                      onClick={handlePromoteRank}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('trainer.promoteRank')}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {isRoomLive && isMaster && (
              <p className="rounded-lg border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-chip-gold-bg)] px-3 py-2 text-[11px] font-medium text-[var(--pr-text)]">
                {t('trainer.masterLiveNote')}
              </p>
            )}

            {/* Astuccio Medaglie */}
            <div className="pr-panel-inset space-y-2.5 p-3.5">
              <div className="flex items-center justify-between">
                <h3 className="font-display flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--pr-accent-gold)]">
                  <GymBadgeIcon size={16} />
                  {t('trainer.badgesHeading', {
                    count: (trainer.badgeList ?? []).length,
                  })}
                </h3>
                {isRoomLive && (
                  <span className="text-[10px] font-semibold text-[var(--pr-accent-emerald)]">
                    {t('trainer.liveSyncTag')}
                  </span>
                )}
              </div>

              {(trainer.badgeList ?? []).length === 0 ? (
                <p className="text-xs text-[var(--pr-text-subtle)]">
                  {t('trainer.badgesEmpty')}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(trainer.badgeList ?? []).map((b) => (
                    <span
                      key={b.id}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-text)]"
                    >
                      <GymBadgeIcon
                        size={14}
                        className="text-[var(--pr-accent-gold-text)]"
                      />
                      <span>
                        {b.name}
                        {b.gym ? ` (${b.gym})` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveBadge(b.id)}
                        aria-label={t('trainer.removeItemAria', { name: b.name })}
                        className="pr-btn-compact ml-0.5 text-[var(--pr-text-muted)] hover:text-[var(--pr-accent-crimson-text)]"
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
                      if (awardBusy) return;
                      void handleAddBadge();
                    }
                  }}
                  placeholder={t('trainer.newBadgePlaceholder')}
                  aria-label={t('trainer.newBadgeAria')}
                  className="pr-input flex-1 text-xs"
                />
                <button
                  type="button"
                  disabled={awardBusy || !newBadgeName.trim()}
                  onClick={() => void handleAddBadge()}
                  className="inline-flex shrink-0 items-center justify-center gap-1 rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-gold-text)] transition-colors hover:bg-[var(--pr-accent-gold)]/25 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('trainer.add')}
                </button>
              </div>
            </div>

            {/* Bacheca Fiocchi Gara */}
            <div className="pr-panel-inset space-y-2.5 p-3.5">
              <div className="flex items-center justify-between">
                <h3 className="font-display flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--pr-accent-violet)]">
                  <ContestRibbonIcon size={16} />
                  {t('trainer.ribbonsHeading', {
                    count: (trainer.ribbons ?? []).length,
                  })}
                </h3>
                {isRoomLive && (
                  <span className="text-[10px] font-semibold text-[var(--pr-accent-emerald)]">
                    {t('trainer.liveSyncTag')}
                  </span>
                )}
              </div>

              {(trainer.ribbons ?? []).length === 0 ? (
                <p className="text-xs text-[var(--pr-text-subtle)]">
                  {t('trainer.ribbonsEmpty')}
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(trainer.ribbons ?? []).map((ribbon, idx) => (
                    <span
                      key={`${ribbon}-${idx}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-text)]"
                    >
                      <ContestRibbonIcon
                        size={14}
                        className="text-[var(--pr-accent-violet-text)]"
                      />
                      <span>{ribbon}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveRibbon(idx)}
                        aria-label={t('trainer.removeItemAria', { name: ribbon })}
                        className="pr-btn-compact ml-0.5 text-[var(--pr-text-muted)] hover:text-[var(--pr-accent-crimson-text)]"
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
                      if (awardBusy) return;
                      void handleAddRibbon();
                    }
                  }}
                  placeholder={t('trainer.newRibbonPlaceholder')}
                  aria-label={t('trainer.newRibbonAria')}
                  className="pr-input flex-1 text-xs"
                />
                <button
                  type="button"
                  disabled={awardBusy || !newRibbonName.trim()}
                  onClick={() => void handleAddRibbon()}
                  className="inline-flex shrink-0 items-center justify-center gap-1 rounded-lg border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-violet-text)] transition-colors hover:bg-[var(--pr-accent-violet)]/25 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('trainer.add')}
                </button>
              </div>
            </div>

            {/* Traguardi */}
            <div className="pr-panel-inset space-y-2.5 p-3.5">
              <div className="flex items-center justify-between text-xs">
                <h3 className="font-display font-bold uppercase tracking-wider text-[var(--pr-text)]">
                  {t('trainer.milestonesHeading')}
                </h3>
                <span className="font-mono-num font-semibold text-[var(--pr-accent-emerald)]">
                  {t('trainer.milestonesProgress', {
                    completed: completedMilestones,
                    total: (trainer.milestones ?? []).length,
                  })}
                </span>
              </div>

              <ul className="space-y-1.5">
                {(trainer.milestones ?? []).map((ms) => (
                  <li
                    key={ms.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-3 py-2 text-xs"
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
                      className="pr-target-min flex flex-1 items-center gap-2 text-left"
                    >
                      <span
                        className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          ms.completed
                            ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]'
                            : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)]'
                        }`}
                      >
                        {ms.completed && (
                          <Check className="h-3 w-3" aria-hidden="true" />
                        )}
                      </span>
                      <span
                        className={
                          ms.completed
                            ? 'text-[var(--pr-text-muted)] line-through'
                            : 'text-[var(--pr-text)]'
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
                      aria-label={t('trainer.removeMilestoneAria', {
                        label: ms.label,
                      })}
                      className="pr-btn-compact text-[var(--pr-text-subtle)] hover:text-[var(--pr-accent-crimson-text)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>

              <div className="flex gap-2 pt-1">
                {/* Default Italian copy: label="Nuovo traguardo personalizzato" */}
                <FormField
                  label={t('trainer.newMilestoneLabel')}
                  labelMode="sr-only"
                  noWrapper
                >
                  {({ id }) => (
                    <input
                      id={id}
                      type="text"
                      value={newMilestoneLabel}
                      onChange={(e) => setNewMilestoneLabel(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddMilestone();
                        }
                      }}
                      placeholder={t('trainer.newMilestonePlaceholder')}
                      className="pr-input flex-1 text-xs"
                    />
                  )}
                </FormField>
                <button
                  type="button"
                  onClick={handleAddMilestone}
                  className="pr-btn-secondary shrink-0 px-3 py-1.5 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('trainer.add')}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-end border-t border-[var(--pr-border)] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="pr-btn-primary px-4 py-2 text-sm"
          >
            {t('trainer.saveAndClose')}
          </button>
        </div>
      </div>
      </div>
    </dialog>
  );
}
