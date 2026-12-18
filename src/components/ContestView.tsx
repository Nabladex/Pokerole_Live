import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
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

function getDefaultSocialForRank(rank: RankId): Record<ContestCategory, number> {
  const tier = RANK_CONFIGS[rank]?.tier ?? 1;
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
  const tier = RANK_CONFIGS[rank]?.tier ?? 1;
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
  return Math.max(min, Math.min(max, Math.floor(val)));
}

function getParticipantDisplayName(pokemon: PokemonInstance, speciesMap: Record<string, PokemonSpecies>): string {
  const trimmed = pokemon.nickname?.trim();
  if (trimmed) return trimmed;
  const sp = speciesMap[pokemon.speciesId];
  return sp?.name || pokemon.speciesId;
}

export function ContestView({ data }: { data: GameData | null }) {
  const trainer = useGameStore((s) => s.trainer);
  const localTeam = useGameStore((s) => s.team);
  const wildRoster = useGameStore((s) => s.wildRoster);
  const npcRoster = useGameStore((s) => s.npcRoster);
  const localActiveContest = useGameStore((s) => s.activeContest);
  const setLocalActiveContest = useGameStore((s) => s.setLocalActiveContest);
  const rollLocalContestIntro = useGameStore((s) => s.rollLocalContestIntro);
  const rollLocalContestAppeal = useGameStore((s) => s.rollLocalContestAppeal);
  const awardLocalContestRibbon = useGameStore((s) => s.awardLocalContestRibbon);

  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const roomDoc = useRoomStore((s) => s.roomDoc);
  const roomRole = useRoomStore((s) => s.role);
  const myPlayerId = useRoomStore((s) => s.playerId);
  const setRoomActiveContest = useRoomStore((s) => s.setRoomActiveContest);
  const rollRoomContestIntro = useRoomStore((s) => s.rollRoomContestIntro);
  const rollRoomContestAppeal = useRoomStore((s) => s.rollRoomContestAppeal);
  const awardRoomContestRibbon = useRoomStore((s) => s.awardRoomContestRibbon);

  const isLive = Boolean(
    roomCode && (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const canManage = !isLive || roomRole === 'master';
  const activeContest: ContestState | null = isLive
    ? (roomDoc?.activeContest ?? null)
    : localActiveContest;

  const speciesMap = useMemo(() => data?.speciesMap ?? {}, [data]);
  const movesMap = useMemo(() => data?.movesMap ?? {}, [data]);
  const allMoves = useMemo(() => data?.moves ?? [], [data]);
  const typeChart = data?.typeChart;

  // --- Setup State ---
  const [title, setTitle] = useState('Coppa Smeraldo');
  const [category, setCategory] = useState<ContestCategory>('beauty');
  const [rank, setRank] = useState<RankId>('rookie');
  const [maxRounds, setMaxRounds] = useState<number>(3);
  const [draftParticipants, setDraftParticipants] = useState<DraftParticipant[]>([]);
  const [rivalSpeciesId, setRivalSpeciesId] = useState<string>('');
  const [rivalName, setRivalName] = useState('');
  const [rivalOwnerName, setRivalOwnerName] = useState('Rivale PNG');
  const [rivalSocialStats, setRivalSocialStats] = useState<Record<ContestCategory, number>>(() =>
    getDefaultSocialForRank('rookie'),
  );
  const [rivalPerform, setRivalPerform] = useState<number>(() => getDefaultPerformForRank('rookie'));

  // --- Active Contest UI State ---
  const [busyAction, setBusyAction] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'info' | 'success' | 'error'; text: string } | null>(null);
  const [introBonusById, setIntroBonusById] = useState<Record<string, number>>({});

  // Appeal panel state
  const [selectedMoveId, setSelectedMoveId] = useState<string>('');
  const [overrideCategory, setOverrideCategory] = useState<ContestCategory | ''>('');
  const [jamTargetId, setJamTargetId] = useState<string>('');
  const [appealBonusDice, setAppealBonusDice] = useState<number>(0);
  const [moveSearch, setMoveSearch] = useState('');
  const [moveCategoryFilter, setMoveCategoryFilter] = useState<ContestCategory | 'all'>('all');
  const [showAllMovesSearch, setShowAllMovesSearch] = useState(false);

  // Results award target (for NPC wins in Live)
  const [awardTargetPlayerId, setAwardTargetPlayerId] = useState<string>('');

  // --- Candidate Pokémon lookup ---
  const playerPokemonPool = useMemo(() => {
    if (isLive && roomDoc) {
      return Object.values(roomDoc.players ?? {}).flatMap((player) =>
        (player.team ?? []).map((pokemon) => ({
          key: `player-${player.playerId}-${pokemon.instanceId}`,
          refId: pokemon.instanceId,
          pokemon,
          ownerPlayerId: player.playerId,
          ownerName: player.trainerName || 'Allenatore',
          performSkill:
            pokemon.skills?.perform ??
            (player.playerId === myPlayerId ? (trainer.skills?.perform ?? 0) : 0),
          sourceLabel: player.role === 'master' ? 'Master' : 'Giocatore',
        })),
      );
    }
    return localTeam.map((pokemon) => ({
      key: `local-${pokemon.instanceId}`,
      refId: pokemon.instanceId,
      pokemon,
      ownerPlayerId: undefined,
      ownerName: trainer.name || 'Allenatore',
      performSkill: pokemon.skills?.perform ?? trainer.skills?.perform ?? 0,
      sourceLabel: 'Squadra',
    }));
  }, [isLive, roomDoc, myPlayerId, localTeam, trainer.name, trainer.skills?.perform]);

  const rosterNpcPool = useMemo(() => {
    const fromWild = wildRoster.map((pokemon) => ({
      key: `wild-${pokemon.instanceId}`,
      refId: pokemon.instanceId,
      pokemon,
      ownerName: 'Selvatico / PNG',
      performSkill: pokemon.skills?.perform ?? 0,
      sourceLabel: 'Roster Selvatici',
    }));
    const fromNpc = npcRoster.flatMap((npc) =>
      (npc.team ?? []).map((pokemon) => ({
        key: `npc-${npc.id}-${pokemon.instanceId}`,
        refId: pokemon.instanceId,
        pokemon,
        ownerName: npc.name || 'Allenatore PNG',
        performSkill: pokemon.skills?.perform ?? 1,
        sourceLabel: npc.title || 'PNG',
      })),
    );
    return [...fromNpc, ...fromWild];
  }, [wildRoster, npcRoster]);

  const myOwnLiveTeam = useMemo(() => {
    if (isLive && roomDoc?.players?.[myPlayerId]?.team) {
      return roomDoc.players[myPlayerId].team;
    }
    return localTeam;
  }, [isLive, roomDoc, myPlayerId, localTeam]);

  const findPokemonByRefId = (refId: string): PokemonInstance | null => {
    if (isLive && roomDoc) {
      for (const p of Object.values(roomDoc.players ?? {})) {
        const found = (p.team ?? []).find((poke) => poke.instanceId === refId);
        if (found) return found;
      }
    }
    return (
      localTeam.find((poke) => poke.instanceId === refId) ??
      wildRoster.find((poke) => poke.instanceId === refId) ??
      npcRoster.flatMap((n) => n.team ?? []).find((poke) => poke.instanceId === refId) ??
      null
    );
  };

  // --- Handlers: Setup ---
  const handleRankChange = (nextRank: RankId) => {
    setRank(nextRank);
    setRivalSocialStats(getDefaultSocialForRank(nextRank));
    setRivalPerform(getDefaultPerformForRank(nextRank));
  };

  const toggleDraftCandidate = (candidate: DraftParticipant) => {
    setDraftParticipants((prev) => {
      const exists = prev.some((p) => p.key === candidate.key);
      if (exists) return prev.filter((p) => p.key !== candidate.key);
      return [...prev, candidate];
    });
  };

  const updateDraftPerform = (key: string, nextPerform: number) => {
    setDraftParticipants((prev) =>
      prev.map((p) =>
        p.key === key ? { ...p, performSkill: clampStat(nextPerform, 0, 5) } : p,
      ),
    );
  };

  const handleAddQuickRival = () => {
    const sp = rivalSpeciesId ? speciesMap[rivalSpeciesId] : null;
    if (!sp) {
      setFeedback({ kind: 'error', text: 'Seleziona una specie per il rivale PNG.' });
      return;
    }
    const nowId = `rival-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const displayName = rivalName.trim() || sp.name;
    const candidate: DraftParticipant = {
      key: nowId,
      refId: nowId,
      name: displayName,
      speciesId: sp.id,
      ownerName: rivalOwnerName.trim() || 'Rivale PNG',
      socialStats: normalizeSocialStats(rivalSocialStats),
      performSkill: clampStat(rivalPerform, 0, 5),
      sourceLabel: 'Rivale PNG',
    };
    setDraftParticipants((prev) => [...prev, candidate]);
    setRivalName('');
    setFeedback({ kind: 'info', text: `${displayName} aggiunto ai partecipanti.` });
  };

  const handleStartContest = async () => {
    if (draftParticipants.length === 0) {
      setFeedback({ kind: 'error', text: 'Aggiungi almeno 1 partecipante per avviare la Gara.' });
      return;
    }
    setBusyAction(true);
    setFeedback(null);
    const created = createContestState({
      title: title.trim() || 'Coppa Smeraldo',
      category,
      rank,
      maxRounds,
      initialPhase: 'introduction',
      participants: draftParticipants.map((p) => ({
        refId: p.refId,
        name: p.name,
        speciesId: p.speciesId,
        ownerPlayerId: p.ownerPlayerId,
        ownerName: p.ownerName,
        socialStats: p.socialStats,
        performSkill: p.performSkill,
      })),
    });

    const saved = isLive
      ? await setRoomActiveContest(created)
      : setLocalActiveContest(created);

    setBusyAction(false);
    if (!saved) {
      setFeedback({ kind: 'error', text: 'Impossibile avviare la Gara. Riprova.' });
      return;
    }
    setConfirmClose(false);
    setSelectedMoveId('');
    setOverrideCategory('');
    setJamTargetId('');
    setAppealBonusDice(0);
    setShowAllMovesSearch(false);
    setFeedback({
      kind: 'success',
      text: `Gara "${saved.title}" avviata! Fase Introduzione aperta.`,
    });
  };

  const handleCloseContest = async () => {
    setBusyAction(true);
    const res = isLive
      ? await setRoomActiveContest(null)
      : (setLocalActiveContest(null), null);
    void res;
    setBusyAction(false);
    setConfirmClose(false);
    setFeedback({ kind: 'info', text: 'Gara chiusa.' });
  };

  const handleRollIntro = async (participant: ContestParticipant) => {
    const bonus = clampStat(introBonusById[participant.id] ?? 0, -4, 6);
    setBusyAction(true);
    setFeedback(null);
    const updated = isLive
      ? await rollRoomContestIntro(participant.id, bonus, true)
      : rollLocalContestIntro(participant.id, bonus, true);
    setBusyAction(false);

    if (!updated) {
      setFeedback({ kind: 'error', text: 'Errore nel tiro di Introduzione.' });
      return;
    }
    const rolled = updated.participants.find((p) => p.id === participant.id);
    if (updated.phase === 'appeal') {
      setFeedback({
        kind: 'success',
        text: `Introduzione di ${participant.name}: ${rolled?.introScore ?? 0} pt! Tutte le introduzioni completate → Fase Esibizione!`,
      });
    } else {
      setFeedback({
        kind: 'success',
        text: `Introduzione di ${participant.name}: ${rolled?.introScore ?? 0} pt.`,
      });
    }
  };

  const handleAdvanceToAppeal = async () => {
    if (!activeContest) return;
    setBusyAction(true);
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
    const saved = isLive
      ? await setRoomActiveContest(nextContest)
      : setLocalActiveContest(nextContest);
    setBusyAction(false);
    if (saved) {
      setFeedback({ kind: 'success', text: 'Fase Esibizione avviata manualmente!' });
    }
  };

  const handleChangeActiveTurn = async (nextIndex: number) => {
    if (!activeContest || !canManage) return;
    const bounded = Math.max(0, Math.min(activeContest.participants.length - 1, nextIndex));
    const nextContest: ContestState = {
      ...activeContest,
      activeTurnIndex: bounded,
      updatedAt: Date.now(),
    };
    setBusyAction(true);
    const saved = isLive
      ? await setRoomActiveContest(nextContest)
      : setLocalActiveContest(nextContest);
    setBusyAction(false);
    if (saved) {
      setSelectedMoveId('');
      setOverrideCategory('');
      setJamTargetId('');
    }
  };

  const handleRollAppeal = async (actor: ContestParticipant, move: MoveData) => {
    if (!activeContest) return;
    setBusyAction(true);
    setFeedback(null);
    const input = {
      participantId: actor.id,
      move,
      overrideCategory: overrideCategory || undefined,
      applyJamToParticipantId: jamTargetId || undefined,
      bonusDice: clampStat(appealBonusDice, -4, 6),
    };
    const updated = isLive
      ? await rollRoomContestAppeal(input)
      : rollLocalContestAppeal(input);
    setBusyAction(false);

    if (!updated) {
      setFeedback({ kind: 'error', text: 'Errore durante l’esibizione.' });
      return;
    }
    const lastEntry = updated.appeals[updated.appeals.length - 1];
    setJamTargetId('');
    setOverrideCategory('');
    setAppealBonusDice(0);
    setSelectedMoveId('');
    setShowAllMovesSearch(false);

    if (lastEntry) {
      const prefix = updated.phase === 'results' ? 'Gara conclusa! ' : '';
      setFeedback({
        kind: 'success',
        text: `${prefix}${actor.name} usa ${lastEntry.moveName}: ${lastEntry.successes} succ.${
          lastEntry.crowdBonus > 0 ? ` + ${lastEntry.crowdBonus} Applauso!` : ''
        } (${lastEntry.totalPoints} pt totali). ${lastEntry.noteIt}`,
      });
    }
  };

  const handleAwardRibbon = async (targetPlayerId?: string) => {
    if (!activeContest) return;
    setBusyAction(true);
    setFeedback(null);
    const res = isLive
      ? await awardRoomContestRibbon(targetPlayerId)
      : awardLocalContestRibbon();
    setBusyAction(false);
    if (!res.ok) {
      setFeedback({ kind: 'error', text: 'Impossibile consegnare il Fiocco al momento.' });
      return;
    }
    setFeedback({
      kind: 'success',
      text: `Fiocco consegnato: ${res.ribbonName || activeContest.awardedRibbonName || 'Fiocco Gara'}!`,
    });
  };

  // --- Helper: check ownership ---
  const isOwnerOfParticipant = (p: ContestParticipant): boolean => {
    if (!isLive) return true;
    return Boolean(p.ownerPlayerId && p.ownerPlayerId === myPlayerId);
  };

  // --- Computed Contest View Models ---
  const standings = useMemo(
    () => (activeContest ? computeContestStandings(activeContest) : []),
    [activeContest],
  );

  const activeParticipant =
    activeContest && activeContest.phase === 'appeal'
      ? activeContest.participants[activeContest.activeTurnIndex] ?? activeContest.participants[0] ?? null
      : null;

  const activePokemonInstance = activeParticipant
    ? findPokemonByRefId(activeParticipant.refId)
    : null;

  const activeKnownMoves: MoveData[] = useMemo(() => {
    if (!activePokemonInstance) return [];
    return (activePokemonInstance.knownMoveIds ?? [])
      .map((id) => movesMap[id])
      .filter((m): m is MoveData => Boolean(m));
  }, [activePokemonInstance, movesMap]);

  const filteredAllMoves = useMemo(() => {
    const q = moveSearch.trim().toLowerCase();
    return allMoves
      .filter((m) => {
        if (moveCategoryFilter !== 'all' && getMoveContestCategory(m) !== moveCategoryFilter) {
          return false;
        }
        if (!q) return true;
        return (
          (m.nameIt ?? '').toLowerCase().includes(q) ||
          (m.name ?? '').toLowerCase().includes(q) ||
          m.id.toLowerCase().includes(q)
        );
      })
      .slice(0, 24);
  }, [allMoves, moveSearch, moveCategoryFilter]);

  const selectedMove: MoveData | null = selectedMoveId ? (movesMap[selectedMoveId] ?? null) : null;

  // --- Render: Setup / Empty State ---
  if (!activeContest || activeContest.phase === 'setup') {
    if (!canManage) {
      return (
        <section className="mx-auto max-w-4xl space-y-5 px-3 py-5 sm:px-6">
          <div className="rounded-2xl border border-[#283142] bg-[#141923] p-6 text-center shadow-lg">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/30 bg-amber-500/10 text-amber-300">
              <Sparkles className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="text-lg font-bold text-white sm:text-xl">
              Nessuna Gara Pokémon in corso
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-300">
              Quando il Master avvierà una Gara la vedrai qui in tempo reale! Nel frattempo,
              controlla gli Attributi Sociali della tua squadra per prepararti.
            </p>
          </div>

          <div className="rounded-2xl border border-[#283142] bg-[#141923] p-4 sm:p-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-100">
              <Users className="h-4 w-4 text-amber-300" aria-hidden="true" />
              Attributi Sociali della tua squadra
            </h3>
            {myOwnLiveTeam.length === 0 ? (
              <p className="text-xs text-slate-400">Nessun Pokémon nella tua squadra.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {myOwnLiveTeam.map((poke) => {
                  const sp = speciesMap[poke.speciesId];
                  const social = normalizeSocialStats(poke.socialAttributes);
                  return (
                    <div
                      key={poke.instanceId}
                      className="flex items-center gap-3 rounded-xl border border-[#283142] bg-[#10141c] p-3"
                    >
                      <PokemonSprite
                        species={sp}
                        speciesId={poke.speciesId}
                        name={getParticipantDisplayName(poke, speciesMap)}
                        typeChart={typeChart}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-white">
                          {getParticipantDisplayName(poke, speciesMap)}
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {CATEGORY_ORDER.map((cat) => {
                            const meta = CONTEST_CATEGORIES_META[cat];
                            return (
                              <span
                                key={cat}
                                className="inline-flex items-center gap-1 rounded-md border border-[#283142] bg-[#1b212d] px-1.5 py-0.5 text-[11px] font-medium text-slate-200"
                              >
                                <span aria-hidden="true">{meta.icon}</span>
                                <span style={{ color: meta.color }}>{meta.labelIt}</span>
                                <span className="font-bold text-white">{social[cat]}</span>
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

    return (
      <section className="mx-auto max-w-5xl space-y-5 px-3 py-5 sm:px-6">
        <div className="rounded-2xl border border-[#283142] bg-[#141923] p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-bold text-white sm:text-xl">
                <Sparkles className="h-5 w-5 text-amber-300" aria-hidden="true" />
                Configura Nuova Gara
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Corebook Pokérole 3.0 — Fase Introduzione, Esibizione con Emozione del Pubblico e
                premiazione con Fiocco in Bacheca.
              </p>
            </div>
            <RankBadge rank={rank} />
          </div>

          {feedback && (
            <div
              role="status"
              className={`mt-4 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                feedback.kind === 'error'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                  : feedback.kind === 'success'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : 'border-sky-500/40 bg-sky-500/10 text-sky-200'
              }`}
            >
              <span>{feedback.text}</span>
              <button
                type="button"
                aria-label="Chiudi avviso"
                onClick={() => setFeedback(null)}
                className="rounded p-0.5 hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Title, Rank, Rounds */}
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <label className="block sm:col-span-1">
              <span className="mb-1 block text-xs font-semibold text-slate-300">Titolo Gara</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Coppa Smeraldo"
                className="w-full rounded-xl border border-[#283142] bg-[#10141c] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-300">Rango Gara</span>
              <select
                value={rank}
                onChange={(e) => handleRankChange(e.target.value as RankId)}
                className="w-full rounded-xl border border-[#283142] bg-[#10141c] px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
              >
                {RANK_ORDER.map((r) => (
                  <option key={r} value={r}>
                    {RANK_CONFIGS[r].nameIt}
                  </option>
                ))}
              </select>
            </label>

            <div>
              <span className="mb-1 block text-xs font-semibold text-slate-300">
                Round di Esibizione
              </span>
              <div className="flex gap-1.5">
                {ROUND_OPTIONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={maxRounds === r}
                    onClick={() => setMaxRounds(r)}
                    className={`flex-1 rounded-xl border px-2 py-2 text-xs font-bold transition-colors ${
                      maxRounds === r
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-[#283142] bg-[#10141c] text-slate-300 hover:bg-[#1b212d]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Category Picker */}
          <div className="mt-5">
            <span className="mb-2 block text-xs font-semibold text-slate-300">
              Categoria Sociale
            </span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {CATEGORY_ORDER.map((cat) => {
                const meta = CONTEST_CATEGORIES_META[cat];
                const selected = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setCategory(cat)}
                    style={{
                      borderColor: selected ? meta.color : undefined,
                      backgroundColor: selected ? `${meta.color}22` : undefined,
                    }}
                    className={`flex flex-col items-center gap-1 rounded-xl border px-3 py-2.5 text-center transition-colors ${
                      selected
                        ? 'text-white shadow-sm'
                        : 'border-[#283142] bg-[#10141c] text-slate-300 hover:bg-[#1b212d]'
                    }`}
                  >
                    <span className="text-lg" aria-hidden="true">
                      {meta.icon}
                    </span>
                    <span className="text-xs font-bold" style={{ color: selected ? meta.color : undefined }}>
                      {meta.labelIt}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-slate-400">
              {CONTEST_CATEGORIES_META[category].descriptionIt}
            </p>
          </div>
        </div>

        {/* Participant Selection */}
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            {/* Player / Local team pool */}
            <div className="rounded-2xl border border-[#283142] bg-[#141923] p-4">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
                <Users className="h-4 w-4 text-sky-300" aria-hidden="true" />
                {isLive ? 'Pokémon dei Giocatori in Stanza' : 'Pokémon della Squadra Locale'}
              </h3>
              {playerPokemonPool.length === 0 ? (
                <p className="text-xs text-slate-400">Nessun Pokémon disponibile.</p>
              ) : (
                <div className="space-y-2">
                  {playerPokemonPool.map((item) => {
                    const sp = speciesMap[item.pokemon.speciesId];
                    const name = getParticipantDisplayName(item.pokemon, speciesMap);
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
                        className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 transition-colors ${
                          isAdded
                            ? 'border-emerald-500/50 bg-emerald-500/10'
                            : 'border-[#283142] bg-[#10141c]'
                        }`}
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
                            <div className="truncate text-xs font-bold text-white">
                              {name} <span className="font-normal text-slate-400">— {item.ownerName}</span>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1 text-[10px] text-slate-300">
                              {CATEGORY_ORDER.map((cat) => (
                                <span
                                  key={cat}
                                  className={`rounded px-1 py-0.5 ${
                                    cat === category
                                      ? 'bg-amber-500/20 font-bold text-amber-200'
                                      : 'bg-[#1b212d]'
                                  }`}
                                >
                                  {CONTEST_CATEGORIES_META[cat].icon} {social[cat]}
                                </span>
                              ))}
                              <span className="rounded bg-[#1b212d] px-1 py-0.5 text-slate-200">
                                Esib. {item.performSkill}
                              </span>
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleDraftCandidate(draftItem)}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                            isAdded
                              ? 'bg-emerald-600/30 text-emerald-200 hover:bg-rose-500/30 hover:text-rose-200'
                              : 'bg-[#1f2937] text-slate-100 hover:bg-amber-500/30 hover:text-amber-100'
                          }`}
                        >
                          {isAdded ? (
                            <>
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              Aggiunto
                            </>
                          ) : (
                            <>
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                              Aggiungi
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
            <div className="rounded-2xl border border-[#283142] bg-[#141923] p-4">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
                <Plus className="h-4 w-4 text-amber-300" aria-hidden="true" />
                Aggiungi Concorrente PNG / Rivale
              </h3>

              {rosterNpcPool.length > 0 && (
                <div className="mb-4">
                  <div className="mb-1.5 text-[11px] font-semibold text-slate-400">
                    Da Roster Selvatici / PNG
                  </div>
                  <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                    {rosterNpcPool.map((item) => {
                      const sp = speciesMap[item.pokemon.speciesId];
                      const name = getParticipantDisplayName(item.pokemon, speciesMap);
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
                          className="flex items-center justify-between gap-2 rounded-lg border border-[#283142] bg-[#10141c] px-2.5 py-1.5"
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
                              <div className="truncate text-xs font-semibold text-white">{name}</div>
                              <div className="truncate text-[10px] text-slate-400">
                                {item.ownerName} • {CONTEST_CATEGORIES_META[category].labelIt}:{' '}
                                {social[category]}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleDraftCandidate(draftItem)}
                            className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                              isAdded
                                ? 'bg-emerald-500/20 text-emerald-200'
                                : 'bg-[#1b212d] text-slate-200 hover:bg-amber-500/20'
                            }`}
                          >
                            {isAdded ? '✓' : '+ Aggiungi'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quick rival creator */}
              <div className="space-y-3 rounded-xl border border-[#283142] bg-[#10141c] p-3">
                <div className="text-xs font-semibold text-slate-200">
                  Crea Rivale Rapido
                </div>
                {data ? (
                  <SpeciesPicker
                    pokedex={data.pokedex}
                    typeChart={data.typeChart}
                    selectedSpeciesId={rivalSpeciesId}
                    onSelect={(sp) => setRivalSpeciesId(sp.id)}
                    idPrefix="contest-rival"
                    label="Specie Pokémon"
                  />
                ) : (
                  <p className="text-xs text-slate-400">Caricamento Pokédex...</p>
                )}

                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={rivalName}
                    onChange={(e) => setRivalName(e.target.value)}
                    placeholder="Soprannome rivale (opz.)"
                    aria-label="Soprannome rivale"
                    className="rounded-lg border border-[#283142] bg-[#141923] px-2.5 py-1.5 text-xs text-white placeholder-slate-500"
                  />
                  <input
                    type="text"
                    value={rivalOwnerName}
                    onChange={(e) => setRivalOwnerName(e.target.value)}
                    placeholder="Nome Allenatore PNG"
                    aria-label="Nome Allenatore PNG"
                    className="rounded-lg border border-[#283142] bg-[#141923] px-2.5 py-1.5 text-xs text-white placeholder-slate-500"
                  />
                </div>

                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                  {CATEGORY_ORDER.map((cat) => (
                    <label key={cat} className="block">
                      <span className="block truncate text-[10px] text-slate-400">
                        {CONTEST_CATEGORIES_META[cat].icon} {CONTEST_CATEGORIES_META[cat].labelIt}
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={5}
                        value={rivalSocialStats[cat]}
                        onChange={(e) =>
                          setRivalSocialStats((prev) => ({
                            ...prev,
                            [cat]: clampStat(Number(e.target.value), 1, 5),
                          }))
                        }
                        className="mt-0.5 w-full rounded-md border border-[#283142] bg-[#141923] px-2 py-1 text-xs font-bold text-white"
                      />
                    </label>
                  ))}
                  <label className="block">
                    <span className="block truncate text-[10px] text-slate-400">🎭 Esibire</span>
                    <input
                      type="number"
                      min={0}
                      max={5}
                      value={rivalPerform}
                      onChange={(e) => setRivalPerform(clampStat(Number(e.target.value), 0, 5))}
                      className="mt-0.5 w-full rounded-md border border-[#283142] bg-[#141923] px-2 py-1 text-xs font-bold text-white"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  onClick={handleAddQuickRival}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200 transition-colors hover:bg-amber-500/25"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Aggiungi Rivale alla Gara
                </button>
              </div>
            </div>
          </div>

          {/* Selected Participants & Launch */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#283142] bg-[#141923] p-4">
            <div>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                  <Trophy className="h-4 w-4 text-amber-300" aria-hidden="true" />
                  Partecipanti ({draftParticipants.length})
                </h3>
                <span className="text-[11px] text-slate-400">Consigliati 2–6</span>
              </div>

              {draftParticipants.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#303a4f] bg-[#10141c] p-6 text-center text-xs text-slate-400">
                  Nessun concorrente selezionato. Aggiungi almeno un Pokémon dalla colonna accanto.
                </div>
              ) : (
                <div className="space-y-2">
                  {draftParticipants.map((p) => {
                    const sp = speciesMap[p.speciesId];
                    return (
                      <div
                        key={p.key}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#283142] bg-[#10141c] p-2.5"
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
                            <div className="truncate text-xs font-bold text-white">{p.name}</div>
                            <div className="truncate text-[10px] text-slate-400">
                              {p.ownerName} • {CONTEST_CATEGORIES_META[category].labelIt}:{' '}
                              <span className="font-bold text-amber-200">
                                {p.socialStats[category]}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="flex items-center gap-1 text-[10px] text-slate-400">
                            <span>Esib.</span>
                            <input
                              type="number"
                              min={0}
                              max={5}
                              value={p.performSkill}
                              onChange={(e) => updateDraftPerform(p.key, Number(e.target.value))}
                              className="w-11 rounded border border-[#283142] bg-[#141923] px-1.5 py-0.5 text-center text-xs font-bold text-white"
                            />
                          </label>
                          <button
                            type="button"
                            aria-label={`Rimuovi ${p.name}`}
                            onClick={() =>
                              setDraftParticipants((prev) => prev.filter((item) => item.key !== p.key))
                            }
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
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

            <div className="mt-5 border-t border-[#283142] pt-4">
              <div className="mb-3 rounded-xl bg-[#10141c] px-3 py-2 text-[11px] text-slate-300">
                Fiocco in palio:{' '}
                <strong className="text-amber-200">
                  {buildContestRibbonName(title, category, rank)}
                </strong>
              </div>
              <button
                type="button"
                disabled={busyAction || draftParticipants.length === 0}
                onClick={handleStartContest}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#e5484d] px-4 py-3 text-sm font-bold text-white shadow-md transition-colors hover:bg-[#d13b40] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Avvia Gara (Fase Introduzione)
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // --- Active Contest (introduction / appeal / results) ---
  const catMeta = CONTEST_CATEGORIES_META[activeContest.category];
  const phases: Array<{ id: 'introduction' | 'appeal' | 'results'; label: string }> = [
    { id: 'introduction', label: '1. Introduzione' },
    { id: 'appeal', label: '2. Esibizione' },
    { id: 'results', label: '3. Premiazione' },
  ];
  const allIntroDone = activeContest.participants.every((p) => Boolean(p.introCompleted));
  const winnerParticipant =
    standings.find((p) => p.id === activeContest.winnerParticipantId) ?? standings[0] ?? null;
  const ribbonName =
    activeContest.awardedRibbonName ||
    buildContestRibbonName(activeContest.title, activeContest.category, activeContest.rank);

  const livePlayersList = isLive && roomDoc ? Object.values(roomDoc.players ?? {}) : [];
  const effectiveAwardTargetId =
    awardTargetPlayerId || winnerParticipant?.ownerPlayerId || '';

  return (
    <section className="mx-auto max-w-6xl space-y-5 px-3 py-4 sm:px-6 sm:py-5">
      {/* Persistent Contest Status Bar */}
      <div className="rounded-2xl border border-[#283142] bg-[#141923] p-4 shadow-lg">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-white sm:text-xl">{activeContest.title}</h2>
              <span
                className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold"
                style={{
                  borderColor: catMeta.color,
                  color: catMeta.color,
                  backgroundColor: `${catMeta.color}1f`,
                }}
              >
                <span aria-hidden="true">{catMeta.icon}</span>
                {catMeta.labelIt}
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
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                        isCurrent
                          ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/50'
                          : isPast
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-[#10141c] text-slate-500'
                      }`}
                    >
                      {ph.label}
                    </span>
                    {idx < phases.length - 1 && (
                      <ChevronRight className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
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
                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500"
                  >
                    Conferma chiusura
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClose(false)}
                    className="rounded-lg border border-[#303a4f] bg-[#1b212d] px-2.5 py-1.5 text-xs font-semibold text-slate-300"
                  >
                    Annulla
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClose(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:border-rose-500/50 hover:text-rose-200"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Chiudi / Annulla Gara
                </button>
              )}
            </div>
          )}
        </div>

        {/* Round & Crowd Hype Bar during Appeal */}
        {activeContest.phase === 'appeal' && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#283142] bg-[#10141c] px-3.5 py-2.5">
            <div className="text-xs font-bold text-slate-100">
              Round{' '}
              <span className="text-amber-300">
                {activeContest.currentRound} / {activeContest.maxRounds}
              </span>
            </div>

            <div
              className="flex flex-wrap items-center gap-2"
              title="A 5/5 scatta l'Applauso del Pubblico (+2 punti) e l'emozione si azzera!"
            >
              <span className="flex items-center gap-1 text-xs font-semibold text-slate-300">
                <Flame className="h-4 w-4 text-orange-400" aria-hidden="true" />
                Emozione del Pubblico:
              </span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((level) => {
                  const active = level <= activeContest.crowdHype;
                  return (
                    <Star
                      key={level}
                      className={`h-4 w-4 ${
                        active ? 'fill-amber-400 text-amber-400' : 'text-slate-600'
                      }`}
                      aria-hidden="true"
                    />
                  );
                })}
                <span className="ml-1 text-xs font-bold text-amber-200">
                  {activeContest.crowdHype}/5
                </span>
              </div>
              <span className="hidden text-[10px] text-slate-400 md:inline">
                (A 5/5: Applauso del Pubblico +2 pt!)
              </span>
            </div>
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className={`mt-3 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
              feedback.kind === 'error'
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                : feedback.kind === 'success'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : 'border-sky-500/40 bg-sky-500/10 text-sky-200'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              aria-label="Chiudi avviso"
              onClick={() => setFeedback(null)}
              className="rounded p-0.5 hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* PHASE 1: INTRODUCTION */}
      {activeContest.phase === 'introduction' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#283142] bg-[#141923] px-4 py-3 text-xs text-slate-300">
            <span>
              Ogni concorrente tira{' '}
              <strong className="text-white">
                {catMeta.labelIt} + Esibire (+ bonus dadi)
              </strong>
              . Al completamento di tutte le introduzioni si passa automaticamente alla fase
              Esibizione.
            </span>
            {canManage && (
              <button
                type="button"
                disabled={busyAction}
                onClick={handleAdvanceToAppeal}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  allIntroDone
                    ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                    : 'border border-amber-400/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                }`}
              >
                Passa a Esibizione →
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
                  className={`rounded-2xl border p-4 ${
                    p.introCompleted
                      ? 'border-emerald-500/40 bg-[#141923]'
                      : 'border-[#283142] bg-[#141923]'
                  }`}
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
                      <div className="truncate text-sm font-bold text-white">{p.name}</div>
                      <div className="truncate text-xs text-slate-400">{p.ownerName}</div>
                      <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                        <span className="rounded bg-[#10141c] px-1.5 py-0.5 text-slate-200">
                          {catMeta.icon} {catMeta.labelIt}:{' '}
                          <strong className="text-white">
                            {p.socialStats[activeContest.category]}
                          </strong>
                        </span>
                        <span className="rounded bg-[#10141c] px-1.5 py-0.5 text-slate-200">
                          Esibire: <strong className="text-white">{p.performSkill}</strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3">
                    {p.introCompleted ? (
                      <div className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 py-2 text-xs font-bold text-emerald-200">
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        Intro completata ({p.introScore} pt)
                      </div>
                    ) : canRollThis ? (
                      <div className="flex items-center gap-2">
                        <label className="flex items-center gap-1 rounded-lg border border-[#283142] bg-[#10141c] px-2 py-1.5 text-[11px] text-slate-300">
                          <span>Bonus</span>
                          <input
                            type="number"
                            min={-4}
                            max={6}
                            value={bonusVal}
                            onChange={(e) =>
                              setIntroBonusById((prev) => ({
                                ...prev,
                                [p.id]: clampStat(Number(e.target.value), -4, 6),
                              }))
                            }
                            aria-label={`Bonus dadi per ${p.name}`}
                            className="w-10 bg-transparent text-center font-bold text-white focus:outline-none"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleRollIntro(p)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#e5484d] px-3 py-2 text-xs font-bold text-white hover:bg-[#d13b40] disabled:opacity-50"
                        >
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          Tira Introduzione
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center gap-1.5 rounded-xl border border-[#283142] bg-[#10141c] py-2 text-xs text-slate-400">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        In attesa...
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
      {activeContest.phase === 'appeal' && activeParticipant && (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {/* Active Turn Banner */}
            <div className="rounded-2xl border border-amber-400/40 bg-[#141923] p-4 shadow-md">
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
                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                      Turno Attivo
                    </div>
                    <div className="text-lg font-bold text-white">{activeParticipant.name}</div>
                    <div className="text-xs text-slate-400">
                      {activeParticipant.ownerName} • Totale:{' '}
                      <strong className="text-amber-200">{activeParticipant.totalScore} pt</strong>
                    </div>
                  </div>
                </div>

                {canManage && (
                  <label className="block text-[11px] text-slate-400">
                    <span className="mb-1 block">Cambia turno (Master)</span>
                    <select
                      value={activeContest.activeTurnIndex}
                      onChange={(e) => handleChangeActiveTurn(Number(e.target.value))}
                      className="rounded-lg border border-[#283142] bg-[#10141c] px-2.5 py-1.5 text-xs font-semibold text-white"
                    >
                      {activeContest.participants.map((p, idx) => (
                        <option key={p.id} value={idx}>
                          {idx + 1}. {p.name} ({p.ownerName})
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              {activeParticipant.isJammed && (
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200">
                  <Zap className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Intralciato! (-1 dado a questa esibizione)
                </div>
              )}
            </div>

            {/* Appeal Execution Panel */}
            {canManage || isOwnerOfParticipant(activeParticipant) ? (
              <div className="space-y-4 rounded-2xl border border-[#283142] bg-[#141923] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-white">Scegli Mossa per l’Esibizione</h3>
                  {activeKnownMoves.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAllMovesSearch((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#303a4f] bg-[#10141c] px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:text-white"
                    >
                      <Search className="h-3 w-3" aria-hidden="true" />
                      {showAllMovesSearch ? 'Mostra solo moveset' : 'Cerca altra mossa'}
                    </button>
                  )}
                </div>

                {/* Known Moveset */}
                {activeKnownMoves.length > 0 && !showAllMovesSearch && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {activeKnownMoves.map((move) => {
                      const detectedCat = getMoveContestCategory(move);
                      const detectedMeta = CONTEST_CATEGORIES_META[detectedCat];
                      const matchesContest = detectedCat === activeContest.category;
                      const isRepeated = move.id === activeParticipant.lastMoveId;
                      const isSelected = selectedMoveId === move.id;
                      return (
                        <button
                          key={move.id}
                          type="button"
                          onClick={() => {
                            setSelectedMoveId(move.id);
                            setOverrideCategory('');
                          }}
                          className={`flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition-colors ${
                            isSelected
                              ? 'border-amber-400 bg-amber-500/15'
                              : 'border-[#283142] bg-[#10141c] hover:bg-[#1b212d]'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="text-xs font-bold text-white">
                              {move.nameIt || move.name}
                            </span>
                            <TypeBadge type={move.type} typeChart={typeChart} size="sm" />
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span
                              className="rounded px-1.5 py-0.5 font-semibold"
                              style={{
                                color: detectedMeta.color,
                                backgroundColor: `${detectedMeta.color}20`,
                              }}
                            >
                              {detectedMeta.icon} {detectedMeta.labelIt}
                            </span>
                            {matchesContest && (
                              <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-bold text-emerald-200">
                                ⭐ In Categoria
                              </span>
                            )}
                            {isRepeated && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-rose-500/20 px-1.5 py-0.5 font-bold text-rose-200">
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                Ripetuta (-2 dadi)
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
                      <div className="relative flex-1 min-w-[180px]">
                        <Search
                          className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={moveSearch}
                          onChange={(e) => setMoveSearch(e.target.value)}
                          placeholder="Cerca mossa per nome..."
                          className="w-full rounded-lg border border-[#283142] bg-[#10141c] py-2 pl-8 pr-3 text-xs text-white placeholder-slate-500"
                        />
                      </div>
                      <select
                        value={moveCategoryFilter}
                        onChange={(e) =>
                          setMoveCategoryFilter(e.target.value as ContestCategory | 'all')
                        }
                        aria-label="Filtra mosse per categoria"
                        className="rounded-lg border border-[#283142] bg-[#10141c] px-2.5 py-2 text-xs text-white"
                      >
                        <option value="all">Tutte le categorie</option>
                        {CATEGORY_ORDER.map((cat) => (
                          <option key={cat} value={cat}>
                            {CONTEST_CATEGORIES_META[cat].icon}{' '}
                            {CONTEST_CATEGORIES_META[cat].labelIt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid max-h-56 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                      {filteredAllMoves.map((move) => {
                        const detectedCat = getMoveContestCategory(move);
                        const detectedMeta = CONTEST_CATEGORIES_META[detectedCat];
                        const isSelected = selectedMoveId === move.id;
                        const matchesContest = detectedCat === activeContest.category;
                        const isRepeated = move.id === activeParticipant.lastMoveId;
                        return (
                          <button
                            key={move.id}
                            type="button"
                            onClick={() => {
                              setSelectedMoveId(move.id);
                              setOverrideCategory('');
                            }}
                            className={`flex flex-col items-start gap-1 rounded-lg border p-2 text-left text-xs ${
                              isSelected
                                ? 'border-amber-400 bg-amber-500/15'
                                : 'border-[#283142] bg-[#10141c] hover:bg-[#1b212d]'
                            }`}
                          >
                            <div className="flex w-full items-center justify-between gap-1">
                              <span className="truncate font-bold text-white">
                                {move.nameIt || move.name}
                              </span>
                              <TypeBadge type={move.type} typeChart={typeChart} size="sm" />
                            </div>
                            <div className="flex flex-wrap gap-1 text-[10px]">
                              <span style={{ color: detectedMeta.color }}>
                                {detectedMeta.icon} {detectedMeta.labelIt}
                              </span>
                              {matchesContest && (
                                <span className="font-bold text-emerald-300">⭐ In Cat.</span>
                              )}
                              {isRepeated && (
                                <span className="font-bold text-rose-300">⚠️ Ripetuta</span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Optional controls */}
                <div className="grid gap-3 rounded-xl border border-[#283142] bg-[#10141c] p-3 sm:grid-cols-3">
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold text-slate-300">
                      Override Categoria
                    </span>
                    <select
                      value={overrideCategory}
                      onChange={(e) => setOverrideCategory(e.target.value as ContestCategory | '')}
                      className="w-full rounded-lg border border-[#283142] bg-[#141923] px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="">
                        Auto (
                        {selectedMove
                          ? CONTEST_CATEGORIES_META[getMoveContestCategory(selectedMove)].labelIt
                          : 'Rilevata'}
                        )
                      </option>
                      {CATEGORY_ORDER.map((cat) => (
                        <option key={cat} value={cat}>
                          {CONTEST_CATEGORIES_META[cat].icon} {CONTEST_CATEGORIES_META[cat].labelIt}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-[11px] font-semibold text-slate-300">
                      Intralcia Rivale (Jam)
                    </span>
                    <select
                      value={jamTargetId}
                      onChange={(e) => setJamTargetId(e.target.value)}
                      className="w-full rounded-lg border border-[#283142] bg-[#141923] px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="">Nessuno</option>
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
                    <span className="mb-1 block text-[11px] font-semibold text-slate-300">
                      Bonus / Malus Dadi
                    </span>
                    <input
                      type="number"
                      min={-2}
                      max={4}
                      value={appealBonusDice}
                      onChange={(e) => setAppealBonusDice(clampStat(Number(e.target.value), -2, 4))}
                      className="w-full rounded-lg border border-[#283142] bg-[#141923] px-2.5 py-1.5 text-xs font-bold text-white"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  disabled={busyAction || !selectedMove}
                  onClick={() => selectedMove && handleRollAppeal(activeParticipant, selectedMove)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#e5484d] px-4 py-3 text-sm font-bold text-white shadow-md transition-colors hover:bg-[#d13b40] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  {selectedMove
                    ? `Esegui Esibizione con ${selectedMove.nameIt || selectedMove.name}!`
                    : 'Seleziona una mossa per esibirti'}
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#283142] bg-[#141923] p-6 text-center text-sm text-slate-300">
                In attesa che <strong>{activeParticipant.ownerName}</strong> si esibisca con{' '}
                <strong>{activeParticipant.name}</strong>...
              </div>
            )}
          </div>

          {/* Right Column: Standings & Log */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#283142] bg-[#141923] p-4">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
                <Trophy className="h-4 w-4 text-amber-300" aria-hidden="true" />
                Classifica Giudici Live
              </h3>
              <div className="space-y-2">
                {standings.map((p, idx) => {
                  const isTurn = p.id === activeParticipant.id;
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border p-2 ${
                        isTurn
                          ? 'border-amber-400/50 bg-amber-500/10'
                          : 'border-[#283142] bg-[#10141c]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="w-5 text-center text-xs font-black text-amber-300">
                          {idx + 1}°
                        </span>
                        <PokemonSprite
                          species={speciesMap[p.speciesId]}
                          speciesId={p.speciesId}
                          name={p.name}
                          typeChart={typeChart}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-white">{p.name}</div>
                          <div className="text-[10px] text-slate-400">
                            Intro {p.introScore} + Esib. {p.appealScore}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm font-black text-white">{p.totalScore}</div>
                        <div className="text-[9px] uppercase text-slate-400">pt</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-[#283142] bg-[#141923] p-4">
              <h3 className="mb-3 text-sm font-bold text-white">Registro Esibizioni</h3>
              {activeContest.appeals.length === 0 ? (
                <p className="text-xs text-slate-400">Nessuna esibizione ancora registrata.</p>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {[...activeContest.appeals].reverse().map((entry) => {
                    const actor = activeContest.participants.find(
                      (p) => p.id === entry.participantId,
                    );
                    const mMeta = CONTEST_CATEGORIES_META[entry.moveCategory];
                    return (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-[#283142] bg-[#10141c] p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-white">
                            R{entry.round} • {actor?.name ?? 'Concorrente'}
                          </span>
                          <span className="font-black text-emerald-300">
                            +{entry.totalPoints} pt
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-300">
                          <span style={{ color: mMeta.color }}>
                            {mMeta.icon} {entry.moveName}
                          </span>
                          <span className="text-slate-500">•</span>
                          <span>{entry.successes} succ.</span>
                          {entry.hypeAfter !== entry.hypeBefore && (
                            <span className="text-amber-300">
                              Emozione {entry.hypeBefore}→{entry.hypeAfter}
                            </span>
                          )}
                          {entry.crowdBonus > 0 && (
                            <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[10px] font-bold text-amber-200">
                              Applauso +{entry.crowdBonus}!
                            </span>
                          )}
                        </div>
                        {entry.noteIt && (
                          <div className="mt-1 text-[10px] text-slate-400">{entry.noteIt}</div>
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
          <div className="rounded-2xl border border-amber-400/40 bg-gradient-to-br from-[#1b1922] via-[#141923] to-[#10141c] p-5 shadow-lg">
            <div className="flex flex-col items-center gap-3 text-center sm:flex-row sm:text-left">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-amber-400/50 bg-amber-500/20 text-amber-300">
                <Trophy className="h-7 w-7" aria-hidden="true" />
              </div>
              <div className="flex-1">
                <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  Premiazione Finale
                </div>
                <h3 className="text-xl font-black text-white">
                  {winnerParticipant ? `Vince ${winnerParticipant.name}!` : 'Gara conclusa!'}
                </h3>
                <p className="mt-0.5 text-sm text-slate-300">
                  Fiocco in palio: <strong className="text-amber-200">{ribbonName}</strong>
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

            <div className="mt-4 border-t border-[#283142] pt-4">
              {activeContest.ribbonAwarded ? (
                <div className="flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-sm font-bold text-emerald-200">
                  <Award className="h-5 w-5" aria-hidden="true" />
                  Fiocco consegnato e salvato in Bacheca!
                </div>
              ) : canManage ? (
                <div className="space-y-3">
                  {isLive && winnerParticipant && !winnerParticipant.ownerPlayerId && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100">
                      <span>
                        Vittoria del rivale PNG — oppure assegna comunque il Fiocco a un giocatore:
                      </span>
                      <select
                        value={awardTargetPlayerId}
                        onChange={(e) => setAwardTargetPlayerId(e.target.value)}
                        className="rounded-lg border border-[#303a4f] bg-[#10141c] px-2.5 py-1 text-xs text-white"
                      >
                        <option value="">Seleziona giocatore...</option>
                        {livePlayersList.map((pl) => (
                          <option key={pl.playerId} value={pl.playerId}>
                            {pl.trainerName}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={
                      busyAction || (isLive && !effectiveAwardTargetId)
                    }
                    onClick={() => handleAwardRibbon(effectiveAwardTargetId || undefined)}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Gift className="h-4 w-4" aria-hidden="true" />
                    Consegna Fiocco al Vincitore
                  </button>
                </div>
              ) : (
                <div className="rounded-xl border border-[#283142] bg-[#10141c] px-4 py-2.5 text-center text-xs text-slate-300">
                  In attesa che il Master consegni il Fiocco al vincitore.
                </div>
              )}
            </div>
          </div>

          {/* Final Standings */}
          <div className="rounded-2xl border border-[#283142] bg-[#141923] p-4 sm:p-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
              <Crown className="h-4 w-4 text-amber-300" aria-hidden="true" />
              Classifica Finale Giudici
            </h3>
            <div className="space-y-2.5">
              {standings.map((p, idx) => {
                const isWinner = p.id === winnerParticipant?.id;
                return (
                  <div
                    key={p.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 ${
                      isWinner
                        ? 'border-amber-400/50 bg-amber-500/10'
                        : 'border-[#283142] bg-[#10141c]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs font-black ${
                          idx === 0
                            ? 'bg-amber-400 text-slate-950'
                            : idx === 1
                              ? 'bg-slate-300 text-slate-950'
                              : idx === 2
                                ? 'bg-orange-500/80 text-white'
                                : 'bg-[#1b212d] text-slate-300'
                        }`}
                      >
                        {idx + 1}°
                      </span>
                      <PokemonSprite
                        species={speciesMap[p.speciesId]}
                        speciesId={p.speciesId}
                        name={p.name}
                        typeChart={typeChart}
                        size="sm"
                      />
                      <div>
                        <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                          {p.name}
                          {isWinner && (
                            <Trophy className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                          )}
                        </div>
                        <div className="text-xs text-slate-400">{p.ownerName}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                      <span className="text-slate-400">
                        Intro <strong className="text-slate-200">{p.introScore}</strong>
                      </span>
                      <span className="text-slate-500">+</span>
                      <span className="text-slate-400">
                        Esibizione <strong className="text-slate-200">{p.appealScore}</strong>
                      </span>
                      <span className="text-slate-500">=</span>
                      <span className="rounded-lg bg-[#1b212d] px-2.5 py-1 text-sm font-black text-amber-200">
                        {p.totalScore} pt
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {canManage && (
              <div className="mt-5 border-t border-[#283142] pt-4">
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleCloseContest}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#303a4f] bg-[#1b212d] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#252d3d]"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Termina & Nuova Gara
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
