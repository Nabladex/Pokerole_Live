import { useMemo, useRef, useState } from 'react';
import { CheckboxField } from './ui/CheckboxField';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Crown,
  Flame,
  Gift,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  CONTEST_CATEGORIES_META,
  RANK_CONFIGS,
  RANK_ORDER,
  buildContestRibbonName,
  computeContestStandings,
  createContestState,
  getMoveContestCategory,
} from '../engine';
import type { GameData } from '../hooks/useGameData';
import {
  getLocalizedContestCategoryDescription,
  getLocalizedContestCategoryLabel,
  getLocalizedMoveName,
  getLocalizedPokemonDisplayName,
  getLocalizedRankLabel,
  getLocalizedSpeciesName,
  useI18n,
  type AppLanguage,
} from '../i18n';
import {
  awardLocalContestRibbon,
  rollLocalContestAppeal,
  rollLocalContestIntro,
} from '../store/actions/contestActions';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  ContestCategory,
  ContestParticipant,
  ContestState,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  RankId,
} from '../types';
import { PokemonSprite } from './PokemonSprite';
import { RankBadge } from './RankBadge';
import { SpeciesPicker } from './SpeciesPicker';
import { TypeBadge } from './TypeBadge';
import {
  ContestCategoryIcon,
  ContestRibbonIcon,
  D6SuccessIcon,
  MoveCategoryIcon,
} from './icons';
import {
  buildContestAppealScopeKey,
  createScopedAppealState,
  createScopedIntroState,
  resolveScopedAppealState,
  resolveScopedIntroState,
  updateScopedAppealState,
  updateScopedIntroState,
  type AppealFormFields,
  type IntroBonusFields,
  type ScopedAppealFormState,
  type ScopedIntroBonusState,
} from './contestFormState';
import {
  formatAppealFeedback,
  formatContestOrdinal,
  formatLocalizedAppealNote,
  formatLocalizedContestRibbonName,
  localizeContestErrorMessage,
  matchesContestMoveSearch,
} from './contestI18nHelpers';

const CATEGORY_ORDER: ContestCategory[] = [
  'cool',
  'beauty',
  'cute',
  'clever',
  'tough',
];

const ROUND_OPTIONS = [2, 3, 4, 5] as const;

interface DraftParticipant {
  key: string;
  refId: string;
  name: string;
  speciesId: string;
  ownerPlayerId?: string;
  ownerName: string;
  socialStats: Record<ContestCategory, number>;
  performSkill: number;
  sourceLabel: string;
}

function getCategoryMeta(cat: ContestCategory | string | undefined) {
  if (cat && cat in CONTEST_CATEGORIES_META) {
    return CONTEST_CATEGORIES_META[cat as ContestCategory];
  }
  return CONTEST_CATEGORIES_META.beauty;
}

function getRankConfig(rankId: RankId | string | undefined) {
  if (rankId && rankId in RANK_CONFIGS) {
    return RANK_CONFIGS[rankId as RankId];
  }
  return RANK_CONFIGS.starter;
}

function getDefaultSocialForRank(rank: RankId): Record<ContestCategory, number> {
  const tier = getRankConfig(rank).tier ?? 1;
  const base = Math.max(1, Math.min(4, Math.ceil(tier / 2)));
  const bonus = Math.min(5, base + (tier >= 4 ? 1 : 0));
  return {
    cool: base,
    beauty: base,
    cute: base,
    clever: base,
    tough: bonus,
  };
}

function getDefaultPerformForRank(rank: RankId): number {
  const tier = getRankConfig(rank).tier ?? 1;
  return Math.max(0, Math.min(5, Math.floor(tier / 2)));
}

function normalizeSocialStats(
  raw?: Partial<Record<ContestCategory, number>>,
): Record<ContestCategory, number> {
  return {
    cool: Math.max(1, Math.min(5, raw?.cool ?? 1)),
    beauty: Math.max(1, Math.min(5, raw?.beauty ?? 1)),
    cute: Math.max(1, Math.min(5, raw?.cute ?? 1)),
    clever: Math.max(1, Math.min(5, raw?.clever ?? 1)),
    tough: Math.max(1, Math.min(5, raw?.tough ?? 1)),
  };
}

function clampStat(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, Math.trunc(val)));
}

function parseClampedDraft(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (raw === undefined) return clampStat(fallback, min, max);
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === '-' || trimmed === '+') {
    return clampStat(fallback, min, max);
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return clampStat(fallback, min, max);
  }
  return clampStat(parsed, min, max);
}

function reconcileContestRoundAfterAppeal(
  prevContest: ContestState,
  updatedContest: ContestState,
): ContestState {
  const performedAfter = new Set(
    updatedContest.appeals
      .filter((entry) => entry.round === prevContest.currentRound)
      .map((entry) => entry.participantId),
  );
  const remainingIndices: number[] = [];
  updatedContest.participants.forEach((p, idx) => {
    if (!performedAfter.has(p.id)) {
      remainingIndices.push(idx);
    }
  });

  if (remainingIndices.length > 0) {
    const preferredNext =
      remainingIndices.find((idx) => idx >= updatedContest.activeTurnIndex) ??
      remainingIndices[0] ??
      0;
    if (
      updatedContest.phase === 'results' ||
      updatedContest.currentRound !== prevContest.currentRound
    ) {
      const restContest: ContestState = { ...updatedContest };
      delete restContest.winnerParticipantId;
      delete restContest.awardedRibbonName;
      return {
        ...restContest,
        phase: 'appeal',
        currentRound: prevContest.currentRound,
        activeTurnIndex: preferredNext,
        updatedAt: Date.now(),
      };
    }
    if (updatedContest.activeTurnIndex !== preferredNext) {
      return {
        ...updatedContest,
        activeTurnIndex: preferredNext,
        updatedAt: Date.now(),
      };
    }
    return updatedContest;
  }

  if (
    updatedContest.phase === 'appeal' &&
    updatedContest.currentRound === prevContest.currentRound
  ) {
    if (prevContest.currentRound >= prevContest.maxRounds) {
      const finalStandings = computeContestStandings(updatedContest);
      const winnerId = finalStandings[0]?.id;
      const ribbonName = buildContestRibbonName(
        updatedContest.title,
        updatedContest.category,
        updatedContest.rank,
      );
      return {
        ...updatedContest,
        phase: 'results',
        activeTurnIndex: 0,
        ...(winnerId ? { winnerParticipantId: winnerId } : {}),
        awardedRibbonName: ribbonName,
        updatedAt: Date.now(),
      };
    }
    return {
      ...updatedContest,
      currentRound: prevContest.currentRound + 1,
      activeTurnIndex: 0,
      updatedAt: Date.now(),
    };
  }

  return updatedContest;
}

function getParticipantDisplayName(
  pokemon: PokemonInstance,
  speciesMap: Record<string, PokemonSpecies>,
  lang: AppLanguage,
): string {
  return getLocalizedPokemonDisplayName(
    pokemon,
    speciesMap[pokemon.speciesId],
    lang,
  );
}

export function ContestView({ data }: { data: GameData | null }) {
  const { lang, t } = useI18n();
  const trainer = useGameStore((s) => s.trainer);
  const localTeam = useGameStore((s) => s.team);
  const wildRoster = useGameStore((s) => s.wildRoster);
  const npcRoster = useGameStore((s) => s.npcRoster);
  const localActiveContest = useGameStore((s) => s.activeContest);
  const setLocalActiveContest = useGameStore((s) => s.setLocalActiveContest);
  const setActiveTab = useGameStore((s) => s.setActiveTab);

  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const hasRoomDoc = useRoomStore((s) => Boolean(s.roomDoc));
  const roomActiveContest = useRoomStore((s) => s.roomDoc?.activeContest);
  const roomPlayers = useRoomStore((s) => s.roomDoc?.players);
  const roomWildRoster = useRoomStore((s) => s.roomDoc?.wildRoster);
  const roomNpcRoster = useRoomStore((s) => s.roomDoc?.npcRoster);
  const roomRole = useRoomStore((s) => s.role);
  const myPlayerId = useRoomStore((s) => s.playerId);
  const setRoomActiveContest = useRoomStore((s) => s.setRoomActiveContest);
  const rollRoomContestIntro = useRoomStore((s) => s.rollRoomContestIntro);
  const rollRoomContestAppeal = useRoomStore((s) => s.rollRoomContestAppeal);
  const awardRoomContestRibbon = useRoomStore((s) => s.awardRoomContestRibbon);

  const isLive = Boolean(
    roomCode &&
      hasRoomDoc &&
      (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const canManage = !isLive || roomRole === 'master';
  const activeContest: ContestState | null = isLive
    ? (roomActiveContest ?? null)
    : localActiveContest;
  const activeContestId = activeContest?.id ?? '';
  const poolScopeKey = isLive ? `live:${roomCode ?? ''}` : 'local';
  const safeTurnIndex =
    activeContest && activeContest.participants.length > 0
      ? Math.max(
          0,
          Math.min(
            activeContest.participants.length - 1,
            Number.isFinite(activeContest.activeTurnIndex)
              ? Math.trunc(activeContest.activeTurnIndex)
              : 0,
          ),
        )
      : -1;
  const activeParticipant =
    activeContest && activeContest.phase === 'appeal' && safeTurnIndex >= 0
      ? (activeContest.participants[safeTurnIndex] ?? null)
      : null;
  const appealScopeKey = buildContestAppealScopeKey(
    activeContestId,
    activeParticipant?.id,
  );

  const speciesMap = useMemo(() => data?.speciesMap ?? {}, [data]);
  const movesMap = useMemo(() => data?.movesMap ?? {}, [data]);
  const allMoves = useMemo(() => data?.moves ?? [], [data]);
  const typeChart = data?.typeChart;

  // --- Setup State ---
  const [titleInput, setTitleInput] = useState<string | null>(null);
  const title = titleInput ?? t('contest.setup.defaultTitle');
  const [category, setCategory] = useState<ContestCategory>('beauty');
  const [rank, setRank] = useState<RankId>('rookie');
  const [maxRounds, setMaxRounds] = useState<number>(3);
  const [draftState, setDraftState] = useState<{
    scopeKey: string;
    items: DraftParticipant[];
  }>({ scopeKey: poolScopeKey, items: [] });
  const draftParticipants =
    draftState.scopeKey === poolScopeKey ? draftState.items : [];
  const updateDraftParticipants = (
    updater: (prev: DraftParticipant[]) => DraftParticipant[],
  ) => {
    setDraftState((prev) => {
      const base = prev.scopeKey === poolScopeKey ? prev.items : [];
      return { scopeKey: poolScopeKey, items: updater(base) };
    });
  };
  const [rivalSpeciesId, setRivalSpeciesId] = useState<string>('');
  const [rivalName, setRivalName] = useState('');
  const [rivalOwnerInput, setRivalOwnerInput] = useState<string | null>(null);
  const rivalOwnerName =
    rivalOwnerInput ?? t('contest.rival.defaultOwnerName');
  const [rivalSocialStats, setRivalSocialStats] = useState<Record<ContestCategory, number>>(() =>
    getDefaultSocialForRank('rookie'),
  );
  const [rivalSocialDrafts, setRivalSocialDrafts] = useState<
    Partial<Record<ContestCategory, string>>
  >({});
  const [rivalPerform, setRivalPerform] = useState<number>(() => getDefaultPerformForRank('rookie'));
  const [rivalPerformDraft, setRivalPerformDraft] = useState<string | null>(null);
  const [draftPerformDrafts, setDraftPerformDrafts] = useState<Record<string, string>>({});

  // --- Active Contest UI State ---
  const [busyAction, setBusyAction] = useState(false);
  const busyActionRef = useRef(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'info' | 'success' | 'error'; text: string } | null>(null);
  const [introBonusState, setIntroBonusState] = useState<ScopedIntroBonusState>(() =>
    createScopedIntroState(activeContestId),
  );
  const { bonusById: introBonusById, draftById: introBonusDraftById } =
    resolveScopedIntroState(introBonusState, activeContestId);
  const updateIntroBonusState = (
    updater: (prev: IntroBonusFields) => IntroBonusFields,
  ) => {
    setIntroBonusState((prev) =>
      updateScopedIntroState(prev, activeContestId, updater),
    );
  };
  const resetIntroBonusState = () => {
    setIntroBonusState(createScopedIntroState(''));
  };

  // Appeal panel state (scoped to activeContestId + activeParticipant.id so stale turn inputs reset automatically)
  const [appealFormState, setAppealFormState] = useState<ScopedAppealFormState>(() =>
    createScopedAppealState(appealScopeKey),
  );
  const resolvedAppealForm = useMemo(
    () => resolveScopedAppealState(appealFormState, appealScopeKey),
    [appealFormState, appealScopeKey],
  );
  const {
    selectedMoveId,
    overrideCategory,
    jamTargetId,
    appealBonusDice,
    appealBonusDraft,
    moveSearch,
    moveCategoryFilter,
    showAllMovesSearch,
  } = resolvedAppealForm;
  const updateAppealForm = (
    updater: (prev: AppealFormFields) => AppealFormFields,
  ) => {
    setAppealFormState((prev) =>
      updateScopedAppealState(prev, appealScopeKey, updater),
    );
  };
  const resetAppealForm = () => {
    setAppealFormState(createScopedAppealState(''));
  };

  // Results award target (scoped to activeContestId so stale choices reset cleanly)
  const [awardTargetState, setAwardTargetState] = useState<{
    contestId: string;
    playerId: string;
  }>({ contestId: '', playerId: '' });
  const awardTargetPlayerId =
    awardTargetState.contestId === activeContestId ? awardTargetState.playerId : '';
  const setAwardTargetPlayerId = (playerId: string) => {
    setAwardTargetState({ contestId: activeContestId, playerId });
  };
  const [localNpcAwardState, setLocalNpcAwardState] = useState<{
    contestId: string;
    allowed: boolean;
  }>({ contestId: '', allowed: false });
  const localNpcAwardAllowed =
    localNpcAwardState.contestId === activeContestId && localNpcAwardState.allowed;

  const runBusyAction = async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    if (busyActionRef.current) return null;
    busyActionRef.current = true;
    setBusyAction(true);
    try {
      return await fn();
    } finally {
      busyActionRef.current = false;
      setBusyAction(false);
    }
  };

  // --- Candidate Pokémon lookup ---
  const playerPokemonPool = useMemo(() => {
    if (isLive && roomPlayers) {
      return Object.values(roomPlayers)
        .filter((player) => Boolean(player?.playerId))
        .flatMap((player) =>
          (player.team ?? []).map((pokemon) => ({
            key: `player-${player.playerId}-${pokemon.instanceId}`,
            refId: pokemon.instanceId,
            pokemon,
            ownerPlayerId: player.playerId,
            ownerName: player.trainerName || t('contest.pool.trainerFallback'),
            performSkill:
              pokemon.skills?.perform ??
              (player.playerId === myPlayerId ? (trainer.skills?.perform ?? 0) : 0),
            sourceLabel:
              player.role === 'master'
                ? t('contest.pool.masterLabel')
                : t('contest.pool.playerLabel'),
          })),
        );
    }
    return localTeam.map((pokemon) => ({
      key: `local-${pokemon.instanceId}`,
      refId: pokemon.instanceId,
      pokemon,
      ownerPlayerId: 'local-player',
      ownerName: trainer.name || t('contest.pool.trainerFallback'),
      performSkill: pokemon.skills?.perform ?? trainer.skills?.perform ?? 0,
      sourceLabel: t('contest.pool.teamLabel'),
    }));
  }, [isLive, roomPlayers, myPlayerId, localTeam, trainer.name, trainer.skills?.perform, t]);

  const rosterNpcPool = useMemo(() => {
    const sourceWild = isLive ? (roomWildRoster ?? []) : wildRoster;
    const sourceNpc = isLive ? (roomNpcRoster ?? []) : npcRoster;
    const fromWild = sourceWild.map((pokemon) => ({
      key: `wild-${pokemon.instanceId}`,
      refId: pokemon.instanceId,
      pokemon,
      ownerName: t('contest.pool.wildNpcOwner'),
      performSkill: pokemon.skills?.perform ?? 0,
      sourceLabel: t('contest.pool.wildRosterLabel'),
    }));
    const fromNpc = sourceNpc.flatMap((npc) =>
      (npc.team ?? []).map((pokemon) => ({
        key: `npc-${npc.id}-${pokemon.instanceId}`,
        refId: pokemon.instanceId,
        pokemon,
        ownerName: npc.name || t('contest.pool.npcTrainerFallback'),
        performSkill: pokemon.skills?.perform ?? 1,
        sourceLabel: npc.title || t('contest.pool.npcLabel'),
      })),
    );
    return [...fromNpc, ...fromWild];
  }, [isLive, roomWildRoster, roomNpcRoster, wildRoster, npcRoster, t]);

  const myOwnLiveTeam = useMemo(() => {
    if (isLive && roomPlayers?.[myPlayerId]?.team) {
      return roomPlayers[myPlayerId].team;
    }
    return localTeam;
  }, [isLive, roomPlayers, myPlayerId, localTeam]);

  const findPokemonByRefId = (
    refId: string,
    ownerPlayerId?: string,
  ): PokemonInstance | null => {
    if (isLive) {
      if (ownerPlayerId) {
        const owned = (roomPlayers?.[ownerPlayerId]?.team ?? []).find(
          (poke) => poke.instanceId === refId,
        );
        if (owned) return owned;
      }
      for (const p of Object.values(roomPlayers ?? {})) {
        const found = (p.team ?? []).find((poke) => poke.instanceId === refId);
        if (found) return found;
      }
      return (
        (roomWildRoster ?? []).find((poke) => poke.instanceId === refId) ??
        (roomNpcRoster ?? [])
          .flatMap((n) => n.team ?? [])
          .find((poke) => poke.instanceId === refId) ??
        null
      );
    }
    return (
      localTeam.find((poke) => poke.instanceId === refId) ??
      wildRoster.find((poke) => poke.instanceId === refId) ??
      npcRoster.flatMap((n) => n.team ?? []).find((poke) => poke.instanceId === refId) ??
      null
    );
  };

  // --- Computed Contest View Models (needed by handlers) ---
  const performedIdsInCurrentRound = useMemo(() => {
    if (!activeContest || activeContest.phase !== 'appeal') {
      return new Set<string>();
    }
    return new Set(
      activeContest.appeals
        .filter((entry) => entry.round === activeContest.currentRound)
        .map((entry) => entry.participantId),
    );
  }, [activeContest]);

  const standings = useMemo(
    () => (activeContest ? computeContestStandings(activeContest) : []),
    [activeContest],
  );

  // --- Helper: check ownership ---
  const isOwnerOfParticipant = (p: ContestParticipant): boolean => {
    if (!isLive) return true;
    return Boolean(p.ownerPlayerId && p.ownerPlayerId === myPlayerId);
  };

  // --- Handlers: Setup ---
  const handleRankChange = (nextRank: RankId) => {
    setRank(nextRank);
    setRivalSocialStats(getDefaultSocialForRank(nextRank));
    setRivalSocialDrafts({});
    setRivalPerform(getDefaultPerformForRank(nextRank));
    setRivalPerformDraft(null);
  };

  const toggleDraftCandidate = (candidate: DraftParticipant) => {
    updateDraftParticipants((prev) => {
      const exists = prev.some((p) => p.key === candidate.key);
      if (exists) return prev.filter((p) => p.key !== candidate.key);
      return [...prev, candidate];
    });
  };

  const updateDraftPerform = (key: string, nextPerform: number) => {
    updateDraftParticipants((prev) =>
      prev.map((p) =>
        p.key === key ? { ...p, performSkill: clampStat(nextPerform, 0, 5) } : p,
      ),
    );
  };

  const handleAddQuickRival = () => {
    if (!canManage) return;
    const sp = rivalSpeciesId ? speciesMap[rivalSpeciesId] : null;
    if (!sp) {
      setFeedback({ kind: 'error', text: t('contest.feedback.selectRivalSpecies') });
      return;
    }
    const committedSocial: Record<ContestCategory, number> = {
      cool: parseClampedDraft(rivalSocialDrafts.cool, rivalSocialStats.cool, 1, 5),
      beauty: parseClampedDraft(rivalSocialDrafts.beauty, rivalSocialStats.beauty, 1, 5),
      cute: parseClampedDraft(rivalSocialDrafts.cute, rivalSocialStats.cute, 1, 5),
      clever: parseClampedDraft(rivalSocialDrafts.clever, rivalSocialStats.clever, 1, 5),
      tough: parseClampedDraft(rivalSocialDrafts.tough, rivalSocialStats.tough, 1, 5),
    };
    const committedPerform = parseClampedDraft(
      rivalPerformDraft ?? undefined,
      rivalPerform,
      0,
      5,
    );
    setRivalSocialStats(committedSocial);
    setRivalSocialDrafts({});
    setRivalPerform(committedPerform);
    setRivalPerformDraft(null);

    const nowId = `rival-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const displayName = rivalName.trim() || getLocalizedSpeciesName(sp, lang);
    const defaultOwnerName = t('contest.rival.defaultOwnerName');
    const candidate: DraftParticipant = {
      key: nowId,
      refId: nowId,
      name: displayName,
      speciesId: sp.id,
      ownerName: rivalOwnerName.trim() || defaultOwnerName,
      socialStats: normalizeSocialStats(committedSocial),
      performSkill: committedPerform,
      sourceLabel: defaultOwnerName,
    };
    updateDraftParticipants((prev) => [...prev, candidate]);
    setRivalName('');
    setFeedback({
      kind: 'info',
      text: t('contest.feedback.rivalAdded', { name: displayName }),
    });
  };

  const handleStartContest = async () => {
    if (!canManage) return;
    if (draftParticipants.length === 0) {
      setFeedback({ kind: 'error', text: t('contest.feedback.minOneParticipant') });
      return;
    }
    await runBusyAction(async () => {
      setFeedback(null);
      const resolvedParticipants = draftParticipants.map((p) => ({
        refId: p.refId,
        name: p.name,
        speciesId: p.speciesId,
        ...(p.ownerPlayerId ? { ownerPlayerId: p.ownerPlayerId } : {}),
        ownerName: p.ownerName,
        socialStats: p.socialStats,
        performSkill: parseClampedDraft(
          draftPerformDrafts[p.key],
          p.performSkill,
          0,
          5,
        ),
      }));
      const created = createContestState({
        title: title.trim() || t('contest.setup.defaultTitle'),
        category,
        rank,
        maxRounds,
        initialPhase: 'introduction',
        participants: resolvedParticipants,
      });

      let saved: ContestState | null = null;
      let errorText: string | undefined;
      if (isLive) {
        const res = await setRoomActiveContest(created);
        if (!res.ok || !res.contest) {
          errorText = res.errorIt;
        } else {
          saved = res.contest;
        }
      } else {
        saved = setLocalActiveContest(created);
      }

      if (!saved) {
        setFeedback({
          kind: 'error',
          text: localizeContestErrorMessage(
            errorText,
            'contest.feedback.startFailed',
            lang,
            t,
          ),
        });
        return;
      }
      setDraftPerformDrafts({});
      resetIntroBonusState();
      setAwardTargetState({ contestId: '', playerId: '' });
      setLocalNpcAwardState({ contestId: '', allowed: false });
      setConfirmClose(false);
      resetAppealForm();
      setFeedback({
        kind: 'success',
        text: t('contest.feedback.started', { title: saved.title }),
      });
    });
  };

  const handleCloseContest = async () => {
    if (!canManage) return;
    await runBusyAction(async () => {
      if (isLive) {
        const res = await setRoomActiveContest(null);
        if (!res.ok) {
          setFeedback({
            kind: 'error',
            text: localizeContestErrorMessage(
              res.errorIt,
              'contest.feedback.closeFailed',
              lang,
              t,
            ),
          });
          return;
        }
      } else {
        setLocalActiveContest(null);
      }
      setConfirmClose(false);
      setAwardTargetState({ contestId: '', playerId: '' });
      setLocalNpcAwardState({ contestId: '', allowed: false });
      resetIntroBonusState();
      resetAppealForm();
      setFeedback({ kind: 'info', text: t('contest.feedback.closed') });
    });
  };

  const handleRollIntro = async (participant: ContestParticipant) => {
    if (!activeContest) return;
    if (!canManage && !isOwnerOfParticipant(participant)) return;
    if (activeContest.phase !== 'introduction' || participant.introCompleted) return;
    const bonus = parseClampedDraft(
      introBonusDraftById[participant.id],
      introBonusById[participant.id] ?? 0,
      -4,
      6,
    );
    updateIntroBonusState((prev) => {
      const nextDraftById = { ...prev.draftById };
      delete nextDraftById[participant.id];
      return {
        bonusById: { ...prev.bonusById, [participant.id]: bonus },
        draftById: nextDraftById,
      };
    });

    await runBusyAction(async () => {
      setFeedback(null);
      let updated: ContestState | null = null;
      let errorText: string | undefined;
      if (isLive) {
        const res = await rollRoomContestIntro(participant.id, bonus, true);
        if (!res.ok || !res.contest) {
          errorText = res.errorIt;
        } else {
          updated = res.contest;
        }
      } else {
        updated = rollLocalContestIntro(participant.id, bonus, true);
      }

      if (!updated) {
        setFeedback({
          kind: 'error',
          text: localizeContestErrorMessage(
            errorText,
            'contest.feedback.introError',
            lang,
            t,
          ),
        });
        return;
      }
      const rolled = updated.participants.find((p) => p.id === participant.id);
      if (updated.phase === 'appeal') {
        setFeedback({
          kind: 'success',
          text: t('contest.feedback.introRolledAllDone', {
            name: participant.name,
            score: rolled?.introScore ?? 0,
          }),
        });
      } else {
        setFeedback({
          kind: 'success',
          text: t('contest.feedback.introRolled', {
            name: participant.name,
            score: rolled?.introScore ?? 0,
          }),
        });
      }
    });
  };

  const handleAdvanceToAppeal = async () => {
    if (!activeContest || !canManage) return;
    if (activeContest.participants.length === 0) {
      setFeedback({ kind: 'error', text: t('contest.feedback.noParticipants') });
      return;
    }
    await runBusyAction(async () => {
      const sortedParticipants = [...activeContest.participants].sort(
        (a, b) => b.introScore - a.introScore,
      );
      const nextContest: ContestState = {
        ...activeContest,
        phase: 'appeal',
        participants: sortedParticipants,
        activeTurnIndex: 0,
        updatedAt: Date.now(),
      };
      if (isLive) {
        const res = await setRoomActiveContest(nextContest);
        if (!res.ok) {
          setFeedback({
            kind: 'error',
            text: localizeContestErrorMessage(
              res.errorIt,
              'contest.feedback.advanceFailed',
              lang,
              t,
            ),
          });
          return;
        }
      } else {
        const saved = setLocalActiveContest(nextContest);
        if (!saved) {
          setFeedback({ kind: 'error', text: t('contest.feedback.advanceFailed') });
          return;
        }
      }
      setFeedback({ kind: 'success', text: t('contest.feedback.advanceSuccess') });
    });
  };

  const handleChangeActiveTurn = async (nextIndex: number) => {
    if (!activeContest || !canManage || activeContest.participants.length === 0) return;
    if (!Number.isFinite(nextIndex)) return;
    const bounded = Math.max(
      0,
      Math.min(activeContest.participants.length - 1, Math.trunc(nextIndex)),
    );
    const target = activeContest.participants[bounded];
    if (!target) return;
    if (performedIdsInCurrentRound.has(target.id)) {
      setFeedback({
        kind: 'error',
        text: t('contest.feedback.alreadyPerformed', { name: target.name }),
      });
      return;
    }
    const nextContest: ContestState = {
      ...activeContest,
      activeTurnIndex: bounded,
      updatedAt: Date.now(),
    };
    await runBusyAction(async () => {
      if (isLive) {
        const res = await setRoomActiveContest(nextContest);
        if (!res.ok) {
          setFeedback({
            kind: 'error',
            text: localizeContestErrorMessage(
              res.errorIt,
              'contest.feedback.changeTurnFailed',
              lang,
              t,
            ),
          });
          return;
        }
      } else {
        const saved = setLocalActiveContest(nextContest);
        if (!saved) {
          setFeedback({ kind: 'error', text: t('contest.feedback.changeTurnFailed') });
          return;
        }
      }
      resetAppealForm();
    });
  };

  const handleRollAppeal = async (actor: ContestParticipant, move: MoveData) => {
    if (!activeContest) return;
    if (!canManage && !isOwnerOfParticipant(actor)) return;
    if (activeContest.phase !== 'appeal' || activeContest.participants.length === 0) return;
    if (performedIdsInCurrentRound.has(actor.id)) {
      setFeedback({
        kind: 'error',
        text: t('contest.feedback.alreadyPerformed', { name: actor.name }),
      });
      return;
    }

    const committedBonus = parseClampedDraft(
      appealBonusDraft ?? undefined,
      appealBonusDice,
      -2,
      4,
    );
    updateAppealForm((prev) => ({
      ...prev,
      appealBonusDice: committedBonus,
      appealBonusDraft: null,
    }));

    await runBusyAction(async () => {
      setFeedback(null);
      const input = {
        participantId: actor.id,
        move,
        ...(overrideCategory ? { overrideCategory } : {}),
        ...(jamTargetId ? { applyJamToParticipantId: jamTargetId } : {}),
        bonusDice: committedBonus,
      };
      let updated: ContestState | null = null;
      let errorText: string | undefined;
      if (isLive) {
        const res = await rollRoomContestAppeal(input);
        if (!res.ok || !res.contest) {
          errorText = res.errorIt;
        } else {
          updated = res.contest;
        }
      } else {
        const prevContest = activeContest;
        const localUpdated = rollLocalContestAppeal(input);
        if (localUpdated && localUpdated.appeals.length > prevContest.appeals.length) {
          const reconciled = reconcileContestRoundAfterAppeal(prevContest, localUpdated);
          updated = reconciled !== localUpdated ? setLocalActiveContest(reconciled) : localUpdated;
        } else {
          errorText = t('contest.feedback.notTurnOrEnded');
        }
      }

      if (!updated) {
        setFeedback({
          kind: 'error',
          text: localizeContestErrorMessage(
            errorText,
            'contest.feedback.appealError',
            lang,
            t,
          ),
        });
        return;
      }
      const lastEntry = updated.appeals[updated.appeals.length - 1];
      resetAppealForm();

      if (lastEntry) {
        const localizedMoveName = getLocalizedMoveName(
          movesMap[lastEntry.moveId] ?? move,
          lang,
        );
        setFeedback({
          kind: 'success',
          text: formatAppealFeedback(
            actor.name,
            lastEntry,
            updated,
            localizedMoveName || lastEntry.moveName,
            lang,
            t,
          ),
        });
      }
    });
  };

  const handleAwardRibbon = async (
    targetPlayerId: string | undefined,
    isNpcWin: boolean,
  ) => {
    if (!activeContest || !canManage) return;
    if (isLive && isNpcWin && !targetPlayerId) {
      setFeedback({
        kind: 'error',
        text: t('contest.feedback.npcAwardLiveRequired'),
      });
      return;
    }
    if (!isLive && isNpcWin && !localNpcAwardAllowed) {
      setFeedback({
        kind: 'error',
        text: t('contest.feedback.npcAwardLocalRequired'),
      });
      return;
    }

    await runBusyAction(async () => {
      setFeedback(null);
      const res = isLive
        ? await awardRoomContestRibbon(targetPlayerId)
        : awardLocalContestRibbon();
      if (!res.ok) {
        const errText = 'errorIt' in res && typeof res.errorIt === 'string' ? res.errorIt : undefined;
        setFeedback({
          kind: 'error',
          text: localizeContestErrorMessage(
            errText,
            'contest.feedback.awardFailed',
            lang,
            t,
          ),
        });
        return;
      }
      setAwardTargetState({ contestId: '', playerId: '' });
      setLocalNpcAwardState({ contestId: '', allowed: false });
      const displayRibbon = formatLocalizedContestRibbonName(
        activeContest.title,
        activeContest.category,
        activeContest.rank,
        lang,
        t,
        res.ribbonName || activeContest.awardedRibbonName,
      );
      setFeedback({
        kind: 'success',
        text: t('contest.feedback.awarded', {
          ribbon: displayRibbon || t('contest.ribbon.fallbackName'),
        }),
      });
    });
  };

  const activePokemonInstance = activeParticipant
    ? findPokemonByRefId(activeParticipant.refId, activeParticipant.ownerPlayerId)
    : null;

  const activeKnownMoves: MoveData[] = useMemo(() => {
    if (!activePokemonInstance) return [];
    return (activePokemonInstance.knownMoveIds ?? [])
      .map((id) => movesMap[id])
      .filter((m): m is MoveData => Boolean(m));
  }, [activePokemonInstance, movesMap]);

  const filteredAllMoves = useMemo(() => {
    return allMoves
      .filter((m) => {
        if (moveCategoryFilter !== 'all' && getMoveContestCategory(m) !== moveCategoryFilter) {
          return false;
        }
        return matchesContestMoveSearch(m, moveSearch, lang);
      })
      .slice(0, 24);
  }, [allMoves, moveSearch, moveCategoryFilter, lang]);

  const selectedMove: MoveData | null = selectedMoveId ? (movesMap[selectedMoveId] ?? null) : null;

  // --- Render: Setup / Empty State ---
  if (!activeContest || activeContest.phase === 'setup') {
    if (!canManage) {
      return (
        <section className="mx-auto max-w-4xl space-y-5 px-3 py-5 sm:px-6">
          <h1 className="sr-only">{t('contest.srTitle')}</h1>
          <div className="pr-card-editorial">
            <div className="p-6 text-center">
              <div
                className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border"
                style={{
                  borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 45%, transparent)',
                  backgroundColor: 'var(--pr-chip-gold-bg)',
                  color: 'var(--pr-accent-gold-text)',
                }}
              >
                <ContestRibbonIcon size={26} />
              </div>
              <h2 className="font-display text-lg font-bold text-[var(--pr-text)] sm:text-xl">
                {t('contest.empty.title')}
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-[var(--pr-text-muted)]">
                {t('contest.empty.description')}
              </p>
            </div>
          </div>

          <div className="pr-card p-4 sm:p-5">
            <h3 className="font-display mb-3 flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
              <Users
                className="h-4 w-4 shrink-0"
                style={{ color: 'var(--pr-accent-gold)' }}
                aria-hidden="true"
              />
              {t('contest.empty.teamSocialHeading')}
            </h3>
            {myOwnLiveTeam.length === 0 ? (
              <div className="pr-panel-inset flex flex-col items-start gap-3 p-4">
                <p className="text-xs text-[var(--pr-text-muted)]">
                  {t('contest.empty.noPokemon')}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('team')}
                  className="pr-btn-secondary inline-flex min-h-9 items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold"
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('contest.empty.goToTeam')}</span>
                </button>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {myOwnLiveTeam.map((poke) => {
                  const sp = speciesMap[poke.speciesId];
                  const displayName = getParticipantDisplayName(poke, speciesMap, lang);
                  const social = normalizeSocialStats(poke.socialAttributes);
                  return (
                    <div
                      key={poke.instanceId}
                      className="pr-panel-inset flex items-center gap-3 p-3"
                    >
                      <PokemonSprite
                        species={sp}
                        speciesId={poke.speciesId}
                        name={displayName}
                        typeChart={typeChart}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-display truncate text-sm font-semibold text-[var(--pr-text)]">
                          {displayName}
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {CATEGORY_ORDER.map((cat) => {
                            const meta = getCategoryMeta(cat);
                            return (
                              <span
                                key={cat}
                                className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--pr-text)]"
                              >
                                <span style={{ color: meta.textColorVar }}>
                                  <ContestCategoryIcon category={cat} size={12} />
                                </span>
                                <span style={{ color: meta.textColorVar }}>
                                  {getLocalizedContestCategoryLabel(cat, lang)}
                                </span>
                                <span className="font-mono-num font-bold text-[var(--pr-text)]">
                                  {social[cat]}
                                </span>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      );
    }

    const setupCatMeta = getCategoryMeta(category);
    const setupCategoryLabel = getLocalizedContestCategoryLabel(category, lang);

    return (
      <section className="mx-auto max-w-5xl space-y-5 px-3 py-5 sm:px-6">
        <h1 className="sr-only">{t('contest.srTitle')}</h1>
        <div className="pr-card-editorial">
          <div className="p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[var(--pr-text)] sm:text-xl">
                  <span style={{ color: 'var(--pr-accent-gold)' }}>
                    <ContestRibbonIcon size={22} />
                  </span>
                  <span>{t('contest.setup.title')}</span>
                </h2>
                <p className="mt-1 text-xs text-[var(--pr-text-muted)]">
                  {t('contest.setup.subtitle')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold"
                  style={{
                    borderColor: setupCatMeta.color,
                    color: setupCatMeta.textColorVar,
                    backgroundColor: `${setupCatMeta.color}1f`,
                  }}
                >
                  <ContestCategoryIcon category={category} size={14} />
                  {setupCategoryLabel}
                </span>
                <RankBadge rank={rank} />
              </div>
            </div>

            {feedback && (
              <div
                role="status"
                className="mt-4 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium"
                style={
                  feedback.kind === 'error'
                    ? {
                        borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                        backgroundColor: 'var(--pr-chip-crimson-bg)',
                        color: 'var(--pr-accent-crimson-text)',
                      }
                    : feedback.kind === 'success'
                      ? {
                          borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 45%, transparent)',
                          backgroundColor: 'var(--pr-chip-emerald-bg)',
                          color: 'var(--pr-accent-emerald-text)',
                        }
                      : {
                          borderColor: 'color-mix(in oklab, var(--pr-accent-sky) 45%, transparent)',
                          backgroundColor: 'var(--pr-chip-sky-bg)',
                          color: 'var(--pr-accent-sky-text)',
                        }
                }
              >
                <span>{feedback.text}</span>
                <button
                  type="button"
                  aria-label={t('contest.closeNoticeAria')}
                  onClick={() => setFeedback(null)}
                  className="pr-btn-compact rounded p-0.5 transition-opacity hover:opacity-75"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Title, Rank, Rounds */}
            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <label className="block sm:col-span-1">
                <span className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]">
                  {t('contest.setup.titleLabel')}
                </span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder={t('contest.setup.defaultTitle')}
                  className="pr-input placeholder:text-[var(--pr-text-subtle)]"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]">
                  {t('contest.setup.rankLabel')}
                </span>
                <select
                  value={rank}
                  onChange={(e) => handleRankChange(e.target.value as RankId)}
                  aria-label={t('contest.setup.rankLabel')}
                  className="pr-input"
                >
                  {RANK_ORDER.map((r) => (
                    <option key={r} value={r}>
                      {getLocalizedRankLabel(r, lang)}
                    </option>
                  ))}
                </select>
              </label>

              <div>
                <span className="mb-1 block text-xs font-semibold text-[var(--pr-text-muted)]">
                  {t('contest.setup.roundsLabel')}
                </span>
                <div className="flex gap-1.5">
                  {ROUND_OPTIONS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={maxRounds === r}
                      aria-label={t('contest.setup.roundsAria', { rounds: r })}
                      onClick={() => setMaxRounds(r)}
                      className="font-mono-num min-h-9 flex-1 rounded-xl border px-2 py-2 text-xs font-bold transition-colors"
                      style={
                        maxRounds === r
                          ? {
                              borderColor: 'var(--pr-accent-gold)',
                              backgroundColor: 'var(--pr-chip-gold-bg)',
                              color: 'var(--pr-accent-gold-text)',
                            }
                          : {
                              borderColor: 'var(--pr-border)',
                              backgroundColor: 'var(--pr-surface-inset)',
                              color: 'var(--pr-text-muted)',
                            }
                      }
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Category Picker */}
            <div className="mt-5">
              <span className="mb-2 block text-xs font-semibold text-[var(--pr-text-muted)]">
                {t('contest.setup.categoryLabel')}
              </span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {CATEGORY_ORDER.map((cat) => {
                  const meta = getCategoryMeta(cat);
                  const catLabel = getLocalizedContestCategoryLabel(cat, lang);
                  const selected = category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={selected}
                      aria-label={t('contest.setup.selectCategoryAria', {
                        category: catLabel,
                      })}
                      onClick={() => setCategory(cat)}
                      style={{
                        borderColor: selected ? meta.color : 'var(--pr-border)',
                        backgroundColor: selected ? `${meta.color}22` : 'var(--pr-surface-inset)',
                        color: selected ? meta.textColorVar : 'var(--pr-text-muted)',
                      }}
                      className="flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-center transition-colors"
                    >
                      <ContestCategoryIcon category={cat} size={22} />
                      <span className="font-display text-xs font-bold">{catLabel}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[11px] text-[var(--pr-text-muted)]">
                {getLocalizedContestCategoryDescription(category, lang)}
              </p>
            </div>
          </div>
        </div>

        {/* Participant Selection */}
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="min-w-0 space-y-4">
            {/* Player / Local team pool */}
            <div className="pr-card p-4">
              <h3 className="font-display mb-3 flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                <Users
                  className="h-4 w-4 shrink-0"
                  style={{ color: 'var(--pr-accent-sky)' }}
                  aria-hidden="true"
                />
                {isLive
                  ? t('contest.setup.roomPoolHeading')
                  : t('contest.setup.localPoolHeading')}
              </h3>
              {playerPokemonPool.length === 0 ? (
                <p className="text-xs text-[var(--pr-text-muted)]">
                  {t('contest.setup.noPokemonAvailable')}
                </p>
              ) : (
                <div className="space-y-2">
                  {playerPokemonPool.map((item) => {
                    const sp = speciesMap[item.pokemon.speciesId];
                    const name = getParticipantDisplayName(item.pokemon, speciesMap, lang);
                    const social = normalizeSocialStats(item.pokemon.socialAttributes);
                    const isAdded = draftParticipants.some((p) => p.key === item.key);
                    const draftItem: DraftParticipant = {
                      key: item.key,
                      refId: item.refId,
                      name,
                      speciesId: item.pokemon.speciesId,
                      ownerPlayerId: item.ownerPlayerId,
                      ownerName: item.ownerName,
                      socialStats: social,
                      performSkill: clampStat(item.performSkill, 0, 5),
                      sourceLabel: item.sourceLabel,
                    };
                    return (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-2 rounded-xl border p-2.5 transition-colors"
                        style={
                          isAdded
                            ? {
                                borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 55%, transparent)',
                                backgroundColor: 'var(--pr-chip-emerald-bg)',
                              }
                            : {
                                borderColor: 'var(--pr-border)',
                                backgroundColor: 'var(--pr-surface-inset)',
                              }
                        }
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <PokemonSprite
                            species={sp}
                            speciesId={item.pokemon.speciesId}
                            name={name}
                            typeChart={typeChart}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="font-display truncate text-xs font-bold text-[var(--pr-text)]">
                              {name}{' '}
                              <span className="font-sans font-normal text-[var(--pr-text-muted)]">
                                — {item.ownerName}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1 text-[10px] text-[var(--pr-text-muted)]">
                              {CATEGORY_ORDER.map((cat) => (
                                <span
                                  key={cat}
                                  className="font-mono-num inline-flex items-center gap-0.5 rounded px-1 py-0.5"
                                  style={
                                    cat === category
                                      ? {
                                          backgroundColor: 'var(--pr-chip-gold-bg)',
                                          color: 'var(--pr-accent-gold-text)',
                                          fontWeight: 700,
                                        }
                                      : {
                                          backgroundColor: 'var(--pr-surface-alt)',
                                          color: 'var(--pr-text-muted)',
                                        }
                                  }
                                >
                                  <ContestCategoryIcon category={cat} size={10} />
                                  {social[cat]}
                                </span>
                              ))}
                              <span className="font-mono-num rounded bg-[var(--pr-surface-alt)] px-1 py-0.5 text-[var(--pr-text)]">
                                {t('contest.setup.performShort')} {item.performSkill}
                              </span>
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-pressed={isAdded}
                          aria-label={
                            isAdded
                              ? t('contest.setup.removeAddedParticipantAria', { name })
                              : t('contest.setup.addParticipantAria', { name })
                          }
                          onClick={() => toggleDraftCandidate(draftItem)}
                          className="pr-btn-secondary min-h-8 shrink-0 px-2.5 py-1.5 text-xs"
                          style={
                            isAdded
                              ? {
                                  borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 48%, transparent)',
                                  backgroundColor: 'var(--pr-chip-emerald-bg)',
                                  color: 'var(--pr-accent-emerald-text)',
                                }
                              : undefined
                          }
                        >
                          {isAdded ? (
                            <>
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('contest.setup.added')}
                            </>
                          ) : (
                            <>
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('contest.setup.add')}
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Add NPC / Rival */}
            <div className="pr-card p-4">
              <h3 className="font-display mb-3 flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                <Plus
                  className="h-4 w-4 shrink-0"
                  style={{ color: 'var(--pr-accent-gold)' }}
                  aria-hidden="true"
                />
                {t('contest.setup.addNpcHeading')}
              </h3>

              {rosterNpcPool.length > 0 && (
                <div className="mb-4">
                  <div className="mb-1.5 text-[11px] font-semibold text-[var(--pr-text-muted)]">
                    {t('contest.setup.fromRosterLabel')}
                  </div>
                  <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                    {rosterNpcPool.map((item) => {
                      const sp = speciesMap[item.pokemon.speciesId];
                      const name = getParticipantDisplayName(item.pokemon, speciesMap, lang);
                      const social = normalizeSocialStats(item.pokemon.socialAttributes);
                      const isAdded = draftParticipants.some((p) => p.key === item.key);
                      const draftItem: DraftParticipant = {
                        key: item.key,
                        refId: item.refId,
                        name,
                        speciesId: item.pokemon.speciesId,
                        ownerName: item.ownerName,
                        socialStats: social,
                        performSkill: clampStat(item.performSkill, 0, 5),
                        sourceLabel: item.sourceLabel,
                      };
                      return (
                        <div
                          key={item.key}
                          className="pr-panel-inset flex items-center justify-between gap-2 px-2.5 py-1.5"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <PokemonSprite
                              species={sp}
                              speciesId={item.pokemon.speciesId}
                              name={name}
                              typeChart={typeChart}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-[var(--pr-text)]">
                                {name}
                              </div>
                              <div className="truncate text-[10px] text-[var(--pr-text-muted)]">
                                {item.ownerName} • {setupCategoryLabel}:{' '}
                                <span className="font-mono-num font-bold text-[var(--pr-text)]">
                                  {social[category]}
                                </span>
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-pressed={isAdded}
                            aria-label={
                              isAdded
                                ? t('contest.setup.removeParticipantFromContestAria', {
                                    name,
                                  })
                                : t('contest.setup.addParticipantAria', { name })
                            }
                            onClick={() => toggleDraftCandidate(draftItem)}
                            className="pr-btn-compact shrink-0 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors"
                            style={
                              isAdded
                                ? {
                                    borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 48%, transparent)',
                                    backgroundColor: 'var(--pr-chip-emerald-bg)',
                                    color: 'var(--pr-accent-emerald-text)',
                                  }
                                : {
                                    borderColor: 'var(--pr-border-strong)',
                                    backgroundColor: 'var(--pr-surface-alt)',
                                    color: 'var(--pr-text)',
                                  }
                            }
                          >
                            {isAdded ? '✓' : t('contest.setup.addCompact')}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quick rival creator */}
              <div className="pr-panel-inset space-y-3 p-3">
                <div className="text-xs font-semibold text-[var(--pr-text)]">
                  {t('contest.setup.quickRivalHeading')}
                </div>
                {data ? (
                  <SpeciesPicker
                    pokedex={data.pokedex}
                    typeChart={data.typeChart}
                    selectedSpeciesId={rivalSpeciesId}
                    onSelect={(sp) => setRivalSpeciesId(sp.id)}
                    idPrefix="contest-rival"
                    label={t('contest.setup.speciesLabel')}
                  />
                ) : (
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    {t('contest.setup.loadingPokedex')}
                  </p>
                )}

                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={rivalName}
                    onChange={(e) => setRivalName(e.target.value)}
                    placeholder={t('contest.setup.rivalNicknamePlaceholder')}
                    aria-label={t('contest.setup.rivalNicknameAria')}
                    className="pr-input py-1.5 text-xs placeholder:text-[var(--pr-text-subtle)]"
                  />
                  <input
                    type="text"
                    value={rivalOwnerName}
                    onChange={(e) => setRivalOwnerInput(e.target.value)}
                    placeholder={t('contest.setup.rivalOwnerPlaceholder')}
                    aria-label={t('contest.setup.rivalOwnerAria')}
                    className="pr-input py-1.5 text-xs placeholder:text-[var(--pr-text-subtle)]"
                  />
                </div>

                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                  {CATEGORY_ORDER.map((cat) => {
                    const catInfo = getCategoryMeta(cat);
                    const catLabel = getLocalizedContestCategoryLabel(cat, lang);
                    return (
                      <label key={cat} className="block min-w-0">
                        <span className="inline-flex max-w-full items-center gap-0.5 truncate text-[10px] text-[var(--pr-text-muted)]">
                          <span style={{ color: catInfo.textColorVar }}>
                            <ContestCategoryIcon category={cat} size={10} />
                          </span>
                          <span className="truncate">{catLabel}</span>
                        </span>
                        <input
                          type="number"
                          min={1}
                          max={5}
                          aria-label={t('contest.setup.rivalSocialAria', {
                            category: catLabel,
                          })}
                          value={rivalSocialDrafts[cat] ?? String(rivalSocialStats[cat])}
                          onChange={(e) =>
                            setRivalSocialDrafts((prev) => ({
                              ...prev,
                              [cat]: e.target.value,
                            }))
                          }
                          onBlur={() => {
                            const committed = parseClampedDraft(
                              rivalSocialDrafts[cat],
                              rivalSocialStats[cat],
                              1,
                              5,
                            );
                            setRivalSocialStats((prev) => ({
                              ...prev,
                              [cat]: committed,
                            }));
                            setRivalSocialDrafts((prev) => {
                              const next = { ...prev };
                              delete next[cat];
                              return next;
                            });
                          }}
                          className="pr-input font-mono-num mt-0.5 px-2 py-1 text-xs font-bold"
                        />
                      </label>
                    );
                  })}
                  <label className="block min-w-0">
                    <span className="inline-flex max-w-full items-center gap-0.5 truncate text-[10px] text-[var(--pr-text-muted)]">
                      <Sparkles className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                      <span>{t('contest.setup.performLabel')}</span>
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={5}
                      aria-label={t('contest.setup.rivalPerformAria')}
                      value={rivalPerformDraft ?? String(rivalPerform)}
                      onChange={(e) => setRivalPerformDraft(e.target.value)}
                      onBlur={() => {
                        const committed = parseClampedDraft(
                          rivalPerformDraft ?? undefined,
                          rivalPerform,
                          0,
                          5,
                        );
                        setRivalPerform(committed);
                        setRivalPerformDraft(null);
                      }}
                      className="pr-input font-mono-num mt-0.5 px-2 py-1 text-xs font-bold"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  onClick={handleAddQuickRival}
                  className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition-opacity hover:opacity-85"
                  style={{
                    borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 48%, transparent)',
                    backgroundColor: 'var(--pr-chip-gold-bg)',
                    color: 'var(--pr-accent-gold-text)',
                  }}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('contest.setup.addRivalButton')}
                </button>
              </div>
            </div>
          </div>

          {/* Selected Participants & Launch */}
          <div className="pr-card flex min-w-0 flex-col justify-between p-4">
            <div>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-display flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                  <Trophy
                    className="h-4 w-4 shrink-0"
                    style={{ color: 'var(--pr-accent-gold)' }}
                    aria-hidden="true"
                  />
                  {t('contest.setup.participantsHeading', {
                    count: draftParticipants.length,
                  })}
                </h3>
                <span className="text-[11px] text-[var(--pr-text-muted)]">
                  {t('contest.setup.recommendedCount')}
                </span>
              </div>

              {draftParticipants.length === 0 ? (
                <div className="pr-panel-inset border-dashed border-[var(--pr-border-strong)] p-6 text-center text-xs text-[var(--pr-text-muted)]">
                  {t('contest.setup.noParticipantsSelected')}
                </div>
              ) : (
                <div className="space-y-2">
                  {draftParticipants.map((p) => {
                    const sp = speciesMap[p.speciesId];
                    return (
                      <div
                        key={p.key}
                        className="pr-panel-inset flex items-center justify-between gap-2 p-2.5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <PokemonSprite
                            species={sp}
                            speciesId={p.speciesId}
                            name={p.name}
                            typeChart={typeChart}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="font-display truncate text-xs font-bold text-[var(--pr-text)]">
                              {p.name}
                            </div>
                            <div className="truncate text-[10px] text-[var(--pr-text-muted)]">
                              {p.ownerName} • {setupCategoryLabel}:{' '}
                              <span
                                className="font-mono-num font-bold"
                                style={{ color: 'var(--pr-accent-gold)' }}
                              >
                                {p.socialStats?.[category] ?? 1}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="flex items-center gap-1 text-[10px] text-[var(--pr-text-muted)]">
                            <span>{t('contest.setup.performShort')}</span>
                            <input
                              type="number"
                              min={0}
                              max={5}
                              aria-label={t('contest.setup.participantPerformAria', {
                                name: p.name,
                              })}
                              value={draftPerformDrafts[p.key] ?? String(p.performSkill)}
                              onChange={(e) =>
                                setDraftPerformDrafts((prev) => ({
                                  ...prev,
                                  [p.key]: e.target.value,
                                }))
                              }
                              onBlur={() => {
                                const committed = parseClampedDraft(
                                  draftPerformDrafts[p.key],
                                  p.performSkill,
                                  0,
                                  5,
                                );
                                updateDraftPerform(p.key, committed);
                                setDraftPerformDrafts((prev) => {
                                  const next = { ...prev };
                                  delete next[p.key];
                                  return next;
                                });
                              }}
                              className="pr-input font-mono-num w-12 px-1.5 py-0.5 text-center text-xs font-bold"
                            />
                          </label>
                          <button
                            type="button"
                            aria-label={t('contest.setup.removeParticipantAria', {
                              name: p.name,
                            })}
                            onClick={() => {
                              updateDraftParticipants((prev) =>
                                prev.filter((item) => item.key !== p.key),
                              );
                              setDraftPerformDrafts((prev) => {
                                const next = { ...prev };
                                delete next[p.key];
                                return next;
                              });
                            }}
                            className="pr-btn-ghost rounded-lg p-1.5 hover:text-[var(--pr-accent-crimson-text)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="mt-5 border-t border-[var(--pr-border)] pt-4">
              <div className="pr-panel-inset mb-3 flex items-center gap-2 px-3 py-2 text-[11px] text-[var(--pr-text-muted)]">
                <span style={{ color: 'var(--pr-accent-gold)' }}>
                  <ContestRibbonIcon size={15} />
                </span>
                <span>
                  {t('contest.setup.prizeRibbonLabel')}{' '}
                  <strong style={{ color: 'var(--pr-accent-gold)' }}>
                    {formatLocalizedContestRibbonName(title, category, rank, lang, t)}
                  </strong>
                </span>
              </div>
              <button
                type="button"
                disabled={busyAction || draftParticipants.length === 0}
                onClick={handleStartContest}
                className="pr-btn-primary w-full min-w-0 flex-wrap py-3 text-center text-sm font-bold whitespace-normal"
              >
                <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('contest.setup.startButton')}</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // --- Active Contest (introduction / appeal / results) ---
  const catMeta = getCategoryMeta(activeContest.category);
  const activeCategoryLabel = getLocalizedContestCategoryLabel(
    activeContest.category,
    lang,
  );
  const phases: Array<{ id: 'introduction' | 'appeal' | 'results'; label: string }> = [
    { id: 'introduction', label: t('contest.phase.introduction') },
    { id: 'appeal', label: t('contest.phase.appeal') },
    { id: 'results', label: t('contest.phase.results') },
  ];
  const allIntroDone =
    activeContest.participants.length > 0 &&
    activeContest.participants.every((p) => Boolean(p.introCompleted));
  const winnerParticipant =
    standings.find((p) => p.id === activeContest.winnerParticipantId) ?? standings[0] ?? null;
  const ribbonName = formatLocalizedContestRibbonName(
    activeContest.title,
    activeContest.category,
    activeContest.rank,
    lang,
    t,
    activeContest.awardedRibbonName,
  );

  const livePlayersList = isLive && roomPlayers ? Object.values(roomPlayers) : [];
  const winnerOwnerPlayerId = isLive
    ? winnerParticipant?.ownerPlayerId &&
      roomPlayers?.[winnerParticipant.ownerPlayerId]
      ? winnerParticipant.ownerPlayerId
      : ''
    : winnerParticipant &&
        (winnerParticipant.ownerPlayerId === 'local-player' ||
          localTeam.some((poke) => poke.instanceId === winnerParticipant.refId))
      ? 'local-player'
      : '';
  const isNpcWinner = Boolean(winnerParticipant && !winnerOwnerPlayerId);
  const effectiveAwardTargetId = isLive
    ? winnerOwnerPlayerId || awardTargetPlayerId
    : winnerOwnerPlayerId;

  return (
    <section className="mx-auto max-w-6xl space-y-5 px-3 py-4 sm:px-6 sm:py-5">
      <h1 className="sr-only">{t('contest.srTitle')}</h1>
      {/* Persistent Contest Status Bar */}
      <div className="pr-card-editorial pr-paper-surface overflow-hidden">
        <div className="flex items-center justify-between gap-2 bg-[#3C3C3B] px-4 py-1.5 text-white">
          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#F9EAC7]">
            {t('contest.bannerTitle')}
          </span>
          <span className="text-[10px] font-semibold text-[#D3D3CE]">
            {activeCategoryLabel}
          </span>
        </div>
        <div className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span style={{ color: 'var(--pr-accent-gold)' }}>
                  <ContestRibbonIcon size={22} />
                </span>
                <h2 className="font-display text-lg font-bold text-[var(--pr-text)] sm:text-xl">
                  {activeContest.title}
                </h2>
                <span
                  className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold"
                  style={{
                    borderColor: catMeta.color,
                    color: catMeta.textColorVar,
                    backgroundColor: `${catMeta.color}1f`,
                  }}
                >
                  <ContestCategoryIcon category={activeContest.category} size={13} />
                  {activeCategoryLabel}
                </span>
                <RankBadge rank={activeContest.rank} />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {phases.map((ph, idx) => {
                  const isCurrent = activeContest.phase === ph.id;
                  const currentIdx = phases.findIndex((x) => x.id === activeContest.phase);
                  const isPast = idx < currentIdx;
                  return (
                    <div key={ph.id} className="inline-flex items-center gap-1.5">
                      <span
                        className="font-display rounded-lg border px-2.5 py-1 text-[11px] font-bold"
                        style={
                          isCurrent
                            ? {
                                borderColor: 'var(--pr-accent-gold)',
                                backgroundColor: 'var(--pr-chip-gold-bg)',
                                color: 'var(--pr-accent-gold-text)',
                              }
                            : isPast
                              ? {
                                  borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 38%, transparent)',
                                  backgroundColor: 'var(--pr-chip-emerald-bg)',
                                  color: 'var(--pr-accent-emerald-text)',
                                }
                              : {
                                  borderColor: 'var(--pr-border)',
                                  backgroundColor: 'var(--pr-surface-inset)',
                                  color: 'var(--pr-text-subtle)',
                                }
                        }
                      >
                        {ph.label}
                      </span>
                      {idx < phases.length - 1 && (
                        <ChevronRight
                          className="h-3.5 w-3.5 text-[var(--pr-text-subtle)]"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {canManage && (
              <div className="flex items-center gap-2">
                {confirmClose ? (
                  <>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handleCloseContest}
                      className="pr-btn-primary px-3 py-1.5 text-xs"
                    >
                      {t('contest.header.confirmClose')}
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => setConfirmClose(false)}
                      className="pr-btn-secondary px-2.5 py-1.5 text-xs"
                    >
                      {t('contest.header.cancel')}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busyAction}
                    aria-label={t('contest.header.closeContestAria')}
                    onClick={() => setConfirmClose(true)}
                    className="pr-btn-secondary px-3 py-1.5 text-xs hover:text-[var(--pr-accent-crimson-text)]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('contest.header.closeContestButton')}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Round & Crowd Hype Bar during Appeal */}
          {activeContest.phase === 'appeal' && (
            <div className="pr-panel-inset mt-4 flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5">
              <div className="font-display text-xs font-bold text-[var(--pr-text)]">
                {t('contest.header.roundLabel')}{' '}
                <span className="font-mono-num" style={{ color: 'var(--pr-accent-gold)' }}>
                  {activeContest.currentRound} / {activeContest.maxRounds}
                </span>
              </div>

              <div
                className="flex flex-wrap items-center gap-2"
                title={t('contest.header.crowdHypeTitle')}
              >
                <span className="flex items-center gap-1 text-xs font-semibold text-[var(--pr-text-muted)]">
                  <Flame
                    className="h-4 w-4"
                    style={{ color: 'var(--pr-accent-crimson-text)' }}
                    aria-hidden="true"
                  />
                  {t('contest.header.crowdHypeLabel')}
                </span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((level) => {
                    const active = level <= activeContest.crowdHype;
                    return (
                      <Star
                        key={level}
                        className="h-4 w-4"
                        style={{
                          color: active ? 'var(--pr-accent-gold)' : 'var(--pr-border-strong)',
                          fill: active ? 'var(--pr-accent-gold)' : 'transparent',
                        }}
                        aria-hidden="true"
                      />
                    );
                  })}
                  <span
                    className="font-mono-num ml-1 text-xs font-bold"
                    style={{ color: 'var(--pr-accent-gold)' }}
                  >
                    {activeContest.crowdHype}/5
                  </span>
                </div>
                <span className="hidden text-[10px] text-[var(--pr-text-muted)] md:inline">
                  {t('contest.header.crowdHypeHint')}
                </span>
              </div>
            </div>
          )}

          {feedback && (
            <div
              role="status"
              className="mt-3 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium"
              style={
                feedback.kind === 'error'
                  ? {
                      borderColor: 'color-mix(in oklab, var(--pr-accent-crimson) 45%, transparent)',
                      backgroundColor: 'var(--pr-chip-crimson-bg)',
                      color: 'var(--pr-accent-crimson-text)',
                    }
                  : feedback.kind === 'success'
                    ? {
                        borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 45%, transparent)',
                        backgroundColor: 'var(--pr-chip-emerald-bg)',
                        color: 'var(--pr-accent-emerald-text)',
                      }
                    : {
                        borderColor: 'color-mix(in oklab, var(--pr-accent-sky) 45%, transparent)',
                        backgroundColor: 'var(--pr-chip-sky-bg)',
                        color: 'var(--pr-accent-sky-text)',
                      }
              }
            >
              <span>{feedback.text}</span>
              <button
                type="button"
                aria-label={t('contest.closeNoticeAria')}
                onClick={() => setFeedback(null)}
                className="pr-btn-compact rounded p-0.5 transition-opacity hover:opacity-75"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* PHASE 1: INTRODUCTION */}
      {activeContest.phase === 'introduction' && (
        <div className="space-y-4">
          <div className="pr-card flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-[var(--pr-text-muted)]">
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <D6SuccessIcon size={14} />
              <span>
                {t('contest.intro.rulePrefix')}{' '}
                <strong className="text-[var(--pr-text)]">
                  {t('contest.intro.ruleFormula', {
                    category: activeCategoryLabel,
                  })}
                </strong>
                {t('contest.intro.ruleSuffix')}
              </span>
            </span>
            {canManage && (
              <button
                type="button"
                disabled={busyAction || activeContest.participants.length === 0}
                onClick={handleAdvanceToAppeal}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold transition-opacity hover:opacity-85 disabled:opacity-50"
                style={
                  allIntroDone
                    ? {
                        borderColor: 'var(--pr-accent-emerald)',
                        backgroundColor: 'var(--pr-accent-emerald)',
                        color: 'var(--pr-on-emerald)',
                      }
                    : {
                        borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 48%, transparent)',
                        backgroundColor: 'var(--pr-chip-gold-bg)',
                        color: 'var(--pr-accent-gold-text)',
                      }
                }
              >
                {t('contest.intro.advanceButton')}
              </button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {activeContest.participants.map((p) => {
              const sp = speciesMap[p.speciesId];
              const canRollThis = !p.introCompleted && (canManage || isOwnerOfParticipant(p));
              const bonusVal = introBonusById[p.id] ?? 0;
              return (
                <div
                  key={p.id}
                  className="pr-card p-4"
                  style={
                    p.introCompleted
                      ? {
                          borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 48%, transparent)',
                        }
                      : undefined
                  }
                >
                  <div className="flex items-center gap-3">
                    <PokemonSprite
                      species={sp}
                      speciesId={p.speciesId}
                      name={p.name}
                      typeChart={typeChart}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                        {p.name}
                      </div>
                      <div className="truncate text-xs text-[var(--pr-text-muted)]">
                        {p.ownerName}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                        <span className="pr-panel-inset inline-flex items-center gap-1 px-1.5 py-0.5 text-[var(--pr-text-muted)]">
                          <span style={{ color: catMeta.textColorVar }}>
                            <ContestCategoryIcon category={activeContest.category} size={11} />
                          </span>
                          {activeCategoryLabel}:{' '}
                          <strong className="font-mono-num text-[var(--pr-text)]">
                            {p.socialStats?.[activeContest.category] ?? 1}
                          </strong>
                        </span>
                        <span className="pr-panel-inset px-1.5 py-0.5 text-[var(--pr-text-muted)]">
                          {t('contest.setup.performLabel')}:{' '}
                          <strong className="font-mono-num text-[var(--pr-text)]">
                            {p.performSkill}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3">
                    {p.introCompleted ? (
                      <div
                        className="flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold"
                        style={{
                          borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 45%, transparent)',
                          backgroundColor: 'var(--pr-chip-emerald-bg)',
                          color: 'var(--pr-accent-emerald-text)',
                        }}
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {t('contest.intro.completedBadge', {
                            score: p.introScore,
                          })}
                        </span>
                      </div>
                    ) : canRollThis ? (
                      <div className="flex items-center gap-2">
                        <label className="pr-panel-inset flex items-center gap-1 px-2 py-1.5 text-[11px] text-[var(--pr-text-muted)]">
                          <span>{t('contest.intro.bonusLabel')}</span>
                          <input
                            type="number"
                            min={-4}
                            max={6}
                            value={introBonusDraftById[p.id] ?? String(bonusVal)}
                            onChange={(e) =>
                              updateIntroBonusState((prev) => ({
                                ...prev,
                                draftById: {
                                  ...prev.draftById,
                                  [p.id]: e.target.value,
                                },
                              }))
                            }
                            onBlur={() => {
                              const committed = parseClampedDraft(
                                introBonusDraftById[p.id],
                                bonusVal,
                                -4,
                                6,
                              );
                              updateIntroBonusState((prev) => {
                                const nextDraftById = { ...prev.draftById };
                                delete nextDraftById[p.id];
                                return {
                                  bonusById: {
                                    ...prev.bonusById,
                                    [p.id]: committed,
                                  },
                                  draftById: nextDraftById,
                                };
                              });
                            }}
                            aria-label={t('contest.intro.bonusAria', {
                              name: p.name,
                            })}
                            className="pr-focus-ring font-mono-num w-10 rounded-sm bg-transparent text-center font-bold text-[var(--pr-text)]"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleRollIntro(p)}
                          className="pr-btn-primary min-h-9 flex-1 px-3 py-2 text-xs font-bold"
                        >
                          <D6SuccessIcon size={14} />
                          <span>{t('contest.intro.rollButton')}</span>
                        </button>
                      </div>
                    ) : (
                      <div className="pr-panel-inset flex items-center justify-center gap-1.5 py-2 text-xs text-[var(--pr-text-muted)]">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('contest.intro.waiting')}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* PHASE 2: APPEAL */}
      {activeContest.phase === 'appeal' && !activeParticipant && (
        <div className="pr-card p-6 text-center text-sm text-[var(--pr-text-muted)]">
          {t('contest.appeal.noActiveParticipant')}
        </div>
      )}
      {activeContest.phase === 'appeal' && activeParticipant && (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {/* Active Turn Banner */}
            <div
              className="pr-card-editorial"
              style={{ borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 50%, transparent)' }}
            >
              <div className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <PokemonSprite
                      species={speciesMap[activeParticipant.speciesId]}
                      speciesId={activeParticipant.speciesId}
                      name={activeParticipant.name}
                      typeChart={typeChart}
                      size="md"
                    />
                    <div>
                      <div
                        className="text-[11px] font-bold uppercase tracking-wider"
                        style={{ color: 'var(--pr-accent-gold)' }}
                      >
                        {t('contest.appeal.activeTurn')}
                      </div>
                      <div className="font-display text-lg font-bold text-[var(--pr-text)]">
                        {activeParticipant.name}
                      </div>
                      <div className="text-xs text-[var(--pr-text-muted)]">
                        {activeParticipant.ownerName} • {t('contest.appeal.totalLabel')}{' '}
                        <strong
                          className="font-mono-num"
                          style={{ color: 'var(--pr-accent-gold)' }}
                        >
                          {t('contest.appeal.pointsValue', {
                            points: activeParticipant.totalScore,
                          })}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {canManage && (
                    <label className="block text-[11px] text-[var(--pr-text-muted)]">
                      <span className="mb-1 block">{t('contest.appeal.changeTurnLabel')}</span>
                      <select
                        value={safeTurnIndex >= 0 ? safeTurnIndex : ''}
                        disabled={busyAction || activeContest.participants.length === 0}
                        aria-label={t('contest.appeal.changeTurnAria')}
                        onChange={(e) => handleChangeActiveTurn(Number(e.target.value))}
                        className="pr-input py-1.5 text-xs font-semibold disabled:opacity-50"
                      >
                        {activeContest.participants.map((p, idx) => {
                          const alreadyDone = performedIdsInCurrentRound.has(p.id);
                          return (
                            <option key={p.id} value={idx} disabled={alreadyDone}>
                              {idx + 1}. {p.name} ({p.ownerName})
                              {alreadyDone
                                ? t('contest.appeal.alreadyPerformedOption')
                                : ''}
                            </option>
                          );
                        })}
                      </select>
                    </label>
                  )}
                </div>

                {activeParticipant.isJammed && (
                  <div
                    className="mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 50%, transparent)',
                      backgroundColor: 'var(--pr-chip-gold-bg)',
                      color: 'var(--pr-accent-gold-text)',
                    }}
                  >
                    <Zap className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {t('contest.appeal.jammedWarning')}
                  </div>
                )}
              </div>
            </div>

            {/* Appeal Execution Panel */}
            {canManage || isOwnerOfParticipant(activeParticipant) ? (
              <div className="pr-card space-y-4 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-[var(--pr-text)]">
                    {t('contest.appeal.chooseMoveHeading')}
                  </h3>
                  {activeKnownMoves.length > 0 && (
                    <button
                      type="button"
                      aria-pressed={showAllMovesSearch}
                      onClick={() =>
                        updateAppealForm((prev) => ({
                          ...prev,
                          showAllMovesSearch: !prev.showAllMovesSearch,
                        }))
                      }
                      className="pr-btn-secondary min-h-8 px-2.5 py-1 text-[11px]"
                    >
                      <Search className="h-3 w-3" aria-hidden="true" />
                      {showAllMovesSearch
                        ? t('contest.appeal.showMovesetOnly')
                        : t('contest.appeal.searchOtherMove')}
                    </button>
                  )}
                </div>

                {/* Known Moveset */}
                {activeKnownMoves.length > 0 && !showAllMovesSearch && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {activeKnownMoves.map((move) => {
                      const detectedCat = getMoveContestCategory(move);
                      const detectedMeta = getCategoryMeta(detectedCat);
                      const detectedCatLabel = getLocalizedContestCategoryLabel(
                        detectedCat,
                        lang,
                      );
                      const matchesContest = detectedCat === activeContest.category;
                      const isRepeated = move.id === activeParticipant.lastMoveId;
                      const isSelected = selectedMoveId === move.id;
                      return (
                        <button
                          key={move.id}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => {
                            updateAppealForm((prev) => ({
                              ...prev,
                              selectedMoveId: move.id,
                              overrideCategory: '',
                            }));
                          }}
                          className="flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition-colors"
                          style={
                            isSelected
                              ? {
                                  borderColor: 'var(--pr-accent-gold)',
                                  backgroundColor: 'var(--pr-chip-gold-bg)',
                                }
                              : {
                                  borderColor: 'var(--pr-border)',
                                  backgroundColor: 'var(--pr-surface-inset)',
                                }
                          }
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-bold text-[var(--pr-text)]">
                              <span className="shrink-0 text-[var(--pr-text-muted)]">
                                <MoveCategoryIcon category={move.category} size={13} />
                              </span>
                              <span className="truncate">
                                {getLocalizedMoveName(move, lang)}
                              </span>
                            </span>
                            <TypeBadge type={move.type} typeChart={typeChart} size="sm" />
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span
                              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold"
                              style={{
                                color: detectedMeta.textColorVar,
                                backgroundColor: `${detectedMeta.color}20`,
                              }}
                            >
                              <ContestCategoryIcon category={detectedCat} size={11} />
                              {detectedCatLabel}
                            </span>
                            {matchesContest && (
                              <span
                                className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-bold"
                                style={{
                                  backgroundColor: 'var(--pr-chip-emerald-bg)',
                                  color: 'var(--pr-accent-emerald-text)',
                                }}
                              >
                                <Star className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                                {t('contest.appeal.inCategory')}
                              </span>
                            )}
                            {isRepeated && (
                              <span
                                className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-bold"
                                style={{
                                  backgroundColor: 'var(--pr-chip-crimson-bg)',
                                  color: 'var(--pr-accent-crimson-text)',
                                }}
                              >
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                {t('contest.appeal.repeatedPenalty')}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Search all moves fallback / toggle */}
                {(activeKnownMoves.length === 0 || showAllMovesSearch) && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap gap-2">
                      <div className="relative min-w-[180px] flex-1">
                        <Search
                          className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--pr-text-subtle)]"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={moveSearch}
                          onChange={(e) =>
                            updateAppealForm((prev) => ({
                              ...prev,
                              moveSearch: e.target.value,
                            }))
                          }
                          placeholder={t('contest.appeal.searchMovePlaceholder')}
                          aria-label={t('contest.appeal.searchMoveAria')}
                          className="pr-input py-2 pl-8 pr-3 text-xs placeholder:text-[var(--pr-text-subtle)]"
                        />
                      </div>
                      <select
                        value={moveCategoryFilter}
                        onChange={(e) =>
                          updateAppealForm((prev) => ({
                            ...prev,
                            moveCategoryFilter: e.target.value as ContestCategory | 'all',
                          }))
                        }
                        aria-label={t('contest.appeal.filterCategoryAria')}
                        className="pr-input w-auto py-2 text-xs"
                      >
                        <option value="all">{t('contest.appeal.allCategories')}</option>
                        {CATEGORY_ORDER.map((cat) => (
                          <option key={cat} value={cat}>
                            {getLocalizedContestCategoryLabel(cat, lang)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid max-h-56 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                      {filteredAllMoves.map((move) => {
                        const detectedCat = getMoveContestCategory(move);
                        const detectedMeta = getCategoryMeta(detectedCat);
                        const detectedCatLabel = getLocalizedContestCategoryLabel(
                          detectedCat,
                          lang,
                        );
                        const isSelected = selectedMoveId === move.id;
                        const matchesContest = detectedCat === activeContest.category;
                        const isRepeated = move.id === activeParticipant.lastMoveId;
                        return (
                          <button
                            key={move.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => {
                              updateAppealForm((prev) => ({
                                ...prev,
                                selectedMoveId: move.id,
                                overrideCategory: '',
                              }));
                            }}
                            className="flex flex-col items-start gap-1 rounded-lg border p-2 text-left text-xs transition-colors"
                            style={
                              isSelected
                                ? {
                                    borderColor: 'var(--pr-accent-gold)',
                                    backgroundColor: 'var(--pr-chip-gold-bg)',
                                  }
                                : {
                                    borderColor: 'var(--pr-border)',
                                    backgroundColor: 'var(--pr-surface-inset)',
                                  }
                            }
                          >
                            <div className="flex w-full items-center justify-between gap-1">
                              <span className="inline-flex min-w-0 items-center gap-1 font-bold text-[var(--pr-text)]">
                                <span className="shrink-0 text-[var(--pr-text-muted)]">
                                  <MoveCategoryIcon category={move.category} size={12} />
                                </span>
                                <span className="truncate">
                                  {getLocalizedMoveName(move, lang)}
                                </span>
                              </span>
                              <TypeBadge type={move.type} typeChart={typeChart} size="sm" />
                            </div>
                            <div className="flex flex-wrap items-center gap-1 text-[10px]">
                              <span
                                className="inline-flex items-center gap-0.5 font-semibold"
                                style={{ color: detectedMeta.textColorVar }}
                              >
                                <ContestCategoryIcon category={detectedCat} size={10} />
                                {detectedCatLabel}
                              </span>
                              {matchesContest && (
                                <span
                                  className="font-bold"
                                  style={{ color: 'var(--pr-accent-emerald)' }}
                                >
                                  {t('contest.appeal.inCategoryShort')}
                                </span>
                              )}
                              {isRepeated && (
                                <span
                                  className="inline-flex items-center gap-0.5 font-bold"
                                  style={{ color: 'var(--pr-accent-crimson-text)' }}
                                >
                                  <AlertTriangle className="h-2.5 w-2.5" aria-hidden="true" />
                                  {t('contest.appeal.repeatedShort')}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Optional controls */}
                <div className="pr-panel-inset grid gap-3 p-3 sm:grid-cols-3">
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]">
                      {t('contest.appeal.overrideCategoryLabel')}
                    </span>
                    <select
                      value={overrideCategory}
                      aria-label={t('contest.appeal.overrideCategoryAria')}
                      onChange={(e) =>
                        updateAppealForm((prev) => ({
                          ...prev,
                          overrideCategory: e.target.value as ContestCategory | '',
                        }))
                      }
                      className="pr-input py-1.5 text-xs"
                    >
                      <option value="">
                        {t('contest.appeal.autoCategory', {
                          category: selectedMove
                            ? getLocalizedContestCategoryLabel(
                                getMoveContestCategory(selectedMove),
                                lang,
                              )
                            : t('contest.appeal.detectedCategory'),
                        })}
                      </option>
                      {CATEGORY_ORDER.map((cat) => (
                        <option key={cat} value={cat}>
                          {getLocalizedContestCategoryLabel(cat, lang)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]">
                      {t('contest.appeal.jamRivalLabel')}
                    </span>
                    <select
                      value={jamTargetId}
                      aria-label={t('contest.appeal.jamRivalAria')}
                      onChange={(e) =>
                        updateAppealForm((prev) => ({
                          ...prev,
                          jamTargetId: e.target.value,
                        }))
                      }
                      className="pr-input py-1.5 text-xs"
                    >
                      <option value="">{t('contest.appeal.jamNone')}</option>
                      {activeContest.participants
                        .filter((p) => p.id !== activeParticipant.id)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.ownerName})
                          </option>
                        ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold text-[var(--pr-text-muted)]">
                      {t('contest.appeal.bonusDiceLabel')}
                    </span>
                    <input
                      type="number"
                      min={-2}
                      max={4}
                      aria-label={t('contest.appeal.bonusDiceAria')}
                      value={appealBonusDraft ?? String(appealBonusDice)}
                      onChange={(e) =>
                        updateAppealForm((prev) => ({
                          ...prev,
                          appealBonusDraft: e.target.value,
                        }))
                      }
                      onBlur={() => {
                        const committed = parseClampedDraft(
                          appealBonusDraft ?? undefined,
                          appealBonusDice,
                          -2,
                          4,
                        );
                        updateAppealForm((prev) => ({
                          ...prev,
                          appealBonusDice: committed,
                          appealBonusDraft: null,
                        }));
                      }}
                      className="pr-input font-mono-num py-1.5 text-xs font-bold"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  disabled={
                    busyAction ||
                    !selectedMove ||
                    performedIdsInCurrentRound.has(activeParticipant.id)
                  }
                  onClick={() => selectedMove && handleRollAppeal(activeParticipant, selectedMove)}
                  className="pr-btn-primary w-full py-3 text-sm font-bold"
                >
                  <D6SuccessIcon size={16} />
                  <span>
                    {performedIdsInCurrentRound.has(activeParticipant.id)
                      ? t('contest.appeal.alreadyPerformedCta', {
                          name: activeParticipant.name,
                        })
                      : selectedMove
                        ? t('contest.appeal.executeMoveCta', {
                            move: getLocalizedMoveName(selectedMove, lang),
                          })
                        : t('contest.appeal.selectMoveCta')}
                  </span>
                </button>
              </div>
            ) : (
              <div className="pr-card p-6 text-center text-sm text-[var(--pr-text-muted)]">
                {t('contest.appeal.waitingForOwner', {
                  owner: activeParticipant.ownerName,
                  name: activeParticipant.name,
                })}
              </div>
            )}
          </div>

          {/* Right Column: Standings & Log */}
          <div className="space-y-4">
            <div className="pr-card p-4">
              <h3 className="font-display mb-3 flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                <Trophy
                  className="h-4 w-4 shrink-0"
                  style={{ color: 'var(--pr-accent-gold)' }}
                  aria-hidden="true"
                />
                {t('contest.standings.liveHeading')}
              </h3>
              <div className="space-y-2">
                {standings.map((p, idx) => {
                  const isTurn = p.id === activeParticipant.id;
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-xl border p-2"
                      style={
                        isTurn
                          ? {
                              borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 55%, transparent)',
                              backgroundColor: 'var(--pr-chip-gold-bg)',
                            }
                          : {
                              borderColor: 'var(--pr-border)',
                              backgroundColor: 'var(--pr-surface-inset)',
                            }
                      }
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="font-mono-num w-5 text-center text-xs font-black"
                          style={{ color: 'var(--pr-accent-gold-text)' }}
                        >
                          {formatContestOrdinal(idx + 1, lang)}
                        </span>
                        <PokemonSprite
                          species={speciesMap[p.speciesId]}
                          speciesId={p.speciesId}
                          name={p.name}
                          typeChart={typeChart}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="font-display flex items-center gap-1.5 truncate text-xs font-bold text-[var(--pr-text)]">
                            <span className="truncate">{p.name}</span>
                            {performedIdsInCurrentRound.has(p.id) && (
                              <span
                                className="shrink-0 rounded px-1 py-0.5 text-[9px] font-bold"
                                style={{
                                  backgroundColor: 'var(--pr-accent-emerald)',
                                  color: 'var(--pr-on-emerald)',
                                }}
                              >
                                {t('contest.standings.alreadyPerformedBadge')}
                              </span>
                            )}
                          </div>
                          <div className="font-mono-num text-[10px] text-[var(--pr-text-muted)]">
                            {t('contest.standings.scoreBreakdownShort', {
                              intro: p.introScore,
                              appeal: p.appealScore,
                            })}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono-num text-sm font-black text-[var(--pr-text)]">
                          {p.totalScore}
                        </div>
                        <div className="text-[9px] uppercase text-[var(--pr-text-subtle)]">
                          {t('contest.standings.pointsUnit')}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pr-card p-4">
              <h3 className="font-display mb-3 text-sm font-bold text-[var(--pr-text)]">
                {t('contest.log.heading')}
              </h3>
              {activeContest.appeals.length === 0 ? (
                <p className="text-xs text-[var(--pr-text-muted)]">
                  {t('contest.log.empty')}
                </p>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {[...activeContest.appeals].reverse().map((entry) => {
                    const actor = activeContest.participants.find(
                      (p) => p.id === entry.participantId,
                    );
                    const mMeta = getCategoryMeta(entry.moveCategory);
                    const entryMove = movesMap[entry.moveId];
                    const entryMoveName = entryMove
                      ? getLocalizedMoveName(entryMove, lang)
                      : entry.moveName;
                    const entryNote = formatLocalizedAppealNote(
                      entry,
                      activeContest,
                      lang,
                      t,
                    );
                    return (
                      <div
                        key={entry.id}
                        className="pr-panel-inset p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display font-bold text-[var(--pr-text)]">
                            R{entry.round} • {actor?.name ?? t('contest.log.contestantFallback')}
                          </span>
                          <span
                            className="font-mono-num font-black"
                            style={{ color: 'var(--pr-accent-emerald)' }}
                          >
                            {t('contest.log.pointsGain', {
                              points: entry.totalPoints,
                            })}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--pr-text-muted)]">
                          <span
                            className="inline-flex items-center gap-1 font-semibold"
                            style={{ color: mMeta.textColorVar }}
                          >
                            <ContestCategoryIcon category={entry.moveCategory} size={11} />
                            {entryMoveName}
                          </span>
                          <span className="text-[var(--pr-border-strong)]">•</span>
                          <span className="font-mono-num inline-flex items-center gap-1">
                            <D6SuccessIcon size={11} />
                            {t('contest.log.successesShort', {
                              count: entry.successes,
                            })}
                          </span>
                          {entry.hypeAfter !== entry.hypeBefore && (
                            <span
                              className="font-mono-num font-semibold"
                              style={{ color: 'var(--pr-accent-gold)' }}
                            >
                              {t('contest.log.hypeChange', {
                                before: entry.hypeBefore,
                                after: entry.hypeAfter,
                              })}
                            </span>
                          )}
                          {entry.crowdBonus > 0 && (
                            <span
                              className="font-mono-num rounded px-1 py-0.5 text-[10px] font-bold"
                              style={{
                                backgroundColor: 'var(--pr-chip-gold-bg)',
                                color: 'var(--pr-accent-gold-text)',
                              }}
                            >
                              {t('contest.log.applauseBadge', {
                                bonus: entry.crowdBonus,
                              })}
                            </span>
                          )}
                        </div>
                        {entryNote && (
                          <div className="mt-1 text-[10px] text-[var(--pr-text-muted)]">
                            {entryNote}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PHASE 3: RESULTS */}
      {activeContest.phase === 'results' && (
        <div className="space-y-5">
          {/* Winner & Ribbon Award Card */}
          <div
            className="pr-card-editorial"
            style={{ borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 52%, transparent)' }}
          >
            <div
              className="p-5"
              style={{
                background:
                  'linear-gradient(135deg, color-mix(in oklab, var(--pr-accent-gold) 12%, var(--pr-surface)) 0%, var(--pr-surface) 60%, var(--pr-surface-alt) 100%)',
              }}
            >
              <div className="flex flex-col items-center gap-3 text-center sm:flex-row sm:text-left">
                <div
                  className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border"
                  style={{
                    borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 55%, transparent)',
                    backgroundColor: 'var(--pr-chip-gold-bg)',
                    color: 'var(--pr-accent-gold-text)',
                  }}
                >
                  <ContestRibbonIcon size={30} />
                </div>
                <div className="flex-1">
                  <div
                    className="text-xs font-bold uppercase tracking-wider"
                    style={{ color: 'var(--pr-accent-gold-text)' }}
                  >
                    {t('contest.results.finalAwardsHeading')}
                  </div>
                  <h3 className="font-display text-xl font-black text-[var(--pr-text)]">
                    {winnerParticipant
                      ? t('contest.results.winnerHeadline', {
                          name: winnerParticipant.name,
                        })
                      : t('contest.results.contestEnded')}
                  </h3>
                  <p className="mt-0.5 text-sm text-[var(--pr-text-muted)]">
                    {t('contest.setup.prizeRibbonLabel')}{' '}
                    <strong style={{ color: 'var(--pr-accent-gold-text)' }}>{ribbonName}</strong>
                  </p>
                </div>
                {winnerParticipant && (
                  <PokemonSprite
                    species={speciesMap[winnerParticipant.speciesId]}
                    speciesId={winnerParticipant.speciesId}
                    name={winnerParticipant.name}
                    typeChart={typeChart}
                    size="lg"
                  />
                )}
              </div>

              <div className="mt-4 border-t border-[var(--pr-border)] pt-4">
                {activeContest.ribbonAwarded ? (
                  <div
                    className="flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold"
                    style={{
                      borderColor: 'color-mix(in oklab, var(--pr-accent-emerald) 45%, transparent)',
                      backgroundColor: 'var(--pr-chip-emerald-bg)',
                      color: 'var(--pr-accent-emerald-text)',
                    }}
                  >
                    <ContestRibbonIcon size={18} />
                    <span>{t('contest.results.ribbonAwardedBanner')}</span>
                  </div>
                ) : canManage ? (
                  <div className="space-y-3">
                    {isNpcWinner && (
                      <div
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs text-[var(--pr-text)]"
                        style={{
                          borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 45%, transparent)',
                          backgroundColor: 'var(--pr-chip-gold-bg)',
                        }}
                      >
                        <div className="flex items-start gap-2">
                          <AlertTriangle
                            className="mt-0.5 h-4 w-4 shrink-0"
                            style={{ color: 'var(--pr-accent-gold)' }}
                            aria-hidden="true"
                          />
                          <span>
                            {isLive
                              ? t('contest.results.npcLiveWarning')
                              : t('contest.results.npcLocalWarning')}
                          </span>
                        </div>
                        {isLive ? (
                          <select
                            value={awardTargetPlayerId}
                            disabled={busyAction}
                            aria-label={t('contest.results.selectRecipientAria')}
                            onChange={(e) => setAwardTargetPlayerId(e.target.value)}
                            className="pr-input w-auto py-1 text-xs disabled:opacity-50"
                          >
                            <option value="">
                              {t('contest.results.selectRecipientPlaceholder')}
                            </option>
                            {livePlayersList.map((pl) => (
                              <option key={pl.playerId} value={pl.playerId}>
                                {pl.trainerName}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <CheckboxField
                            inline
                            inputSize="md"
                            checked={localNpcAwardAllowed}
                            disabled={busyAction}
                            onChange={(e) =>
                              setLocalNpcAwardState({
                                contestId: activeContestId,
                                allowed: e.target.checked,
                              })
                            }
                            className="text-xs font-semibold text-[var(--pr-text)]"
                          >
                            <span>{t('contest.results.assignLocalNpcCheckbox')}</span>
                          </CheckboxField>
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={
                        busyAction ||
                        (isLive
                          ? !effectiveAwardTargetId
                          : isNpcWinner && !localNpcAwardAllowed)
                      }
                      onClick={() =>
                        handleAwardRibbon(effectiveAwardTargetId || undefined, isNpcWinner)
                      }
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--pr-accent-gold)',
                        color: 'var(--pr-on-gold)',
                      }}
                    >
                      <Gift className="h-4 w-4" aria-hidden="true" />
                      <span>{t('contest.results.awardRibbonButton')}</span>
                      <ContestRibbonIcon size={16} />
                    </button>
                  </div>
                ) : (
                  <div className="pr-panel-inset px-4 py-2.5 text-center text-xs text-[var(--pr-text-muted)]">
                    {t('contest.results.waitingForMaster')}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Final Standings */}
          <div className="pr-card p-4 sm:p-5">
            <h3 className="font-display mb-3 flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
              <Crown
                className="h-4 w-4 shrink-0"
                style={{ color: 'var(--pr-accent-gold)' }}
                aria-hidden="true"
              />
              {t('contest.results.finalStandingsHeading')}
            </h3>
            <div className="space-y-2.5">
              {standings.map((p, idx) => {
                const isWinner = p.id === winnerParticipant?.id;
                return (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"
                    style={
                      isWinner
                        ? {
                            borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 55%, transparent)',
                            backgroundColor: 'var(--pr-chip-gold-bg)',
                          }
                        : {
                            borderColor: 'var(--pr-border)',
                            backgroundColor: 'var(--pr-surface-inset)',
                          }
                    }
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="font-mono-num flex h-7 w-7 items-center justify-center rounded-lg text-xs font-black"
                        style={
                          idx === 0
                            ? {
                                backgroundColor: 'var(--pr-accent-gold)',
                                color: 'var(--pr-on-gold)',
                              }
                            : idx === 1
                              ? {
                                  backgroundColor: 'var(--pr-accent-sky)',
                                  color: 'var(--pr-on-sky)',
                                }
                              : idx === 2
                                ? {
                                    backgroundColor: 'var(--pr-accent-violet)',
                                    color: 'var(--pr-on-violet)',
                                  }
                                : {
                                    backgroundColor: 'var(--pr-surface-alt)',
                                    color: 'var(--pr-text-muted)',
                                  }
                        }
                      >
                        {formatContestOrdinal(idx + 1, lang)}
                      </span>
                      <PokemonSprite
                        species={speciesMap[p.speciesId]}
                        speciesId={p.speciesId}
                        name={p.name}
                        typeChart={typeChart}
                        size="sm"
                      />
                      <div>
                        <div className="font-display flex items-center gap-1.5 text-sm font-bold text-[var(--pr-text)]">
                          <span>{p.name}</span>
                          {isWinner && (
                            <span style={{ color: 'var(--pr-accent-gold)' }}>
                              <ContestRibbonIcon size={15} />
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[var(--pr-text-muted)]">{p.ownerName}</div>
                      </div>
                    </div>

                    <div className="font-mono-num flex flex-wrap items-center gap-2 text-xs sm:gap-3">
                      <span className="text-[var(--pr-text-muted)]">
                        {t('contest.results.introShort')}{' '}
                        <strong className="text-[var(--pr-text)]">{p.introScore}</strong>
                      </span>
                      <span className="text-[var(--pr-text-subtle)]">+</span>
                      <span className="text-[var(--pr-text-muted)]">
                        {t('contest.results.appealLabel')}{' '}
                        <strong className="text-[var(--pr-text)]">{p.appealScore}</strong>
                      </span>
                      <span className="text-[var(--pr-text-subtle)]">=</span>
                      <span
                        className="rounded-lg border px-2.5 py-1 text-sm font-black"
                        style={{
                          borderColor: 'color-mix(in oklab, var(--pr-accent-gold) 45%, transparent)',
                          backgroundColor: 'var(--pr-chip-gold-bg)',
                          color: 'var(--pr-accent-gold-text)',
                        }}
                      >
                        {t('contest.appeal.pointsValue', {
                          points: p.totalScore,
                        })}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {canManage && (
              <div className="mt-5 border-t border-[var(--pr-border)] pt-4">
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleCloseContest}
                  className="pr-btn-secondary w-full py-2.5 text-sm font-bold"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  {t('contest.results.endAndNewButton')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
