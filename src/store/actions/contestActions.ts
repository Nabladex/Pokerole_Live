import {
  buildContestRibbonName,
  rollContestAppeal,
  rollContestIntroduction,
  type ContestAppealInput,
} from '../../engine/contests';
import { awardTrainerRibbon, normalizeTrainer } from '../../engine/trainer';
import { PLAYER_BOUNDS } from '../../services/roomHelpers/shared';
import type { ContestState } from '../../types';
import { useGameStore } from '../useGameStore';

export function rollLocalContestIntro(
  participantId: string,
  bonusDice?: number,
  advancePhaseWhenAllDone?: boolean,
): ContestState | null {
  const contest = useGameStore.getState().activeContest;
  if (!contest) return null;
  if (contest.phase !== 'introduction') return null;
  if (!Array.isArray(contest.participants) || contest.participants.length === 0) {
    return null;
  }
  const targetParticipant = contest.participants.find(
    (p) => p.id === participantId,
  );
  if (!targetParticipant || targetParticipant.introCompleted) {
    return null;
  }
  let res: ReturnType<typeof rollContestIntroduction>;
  try {
    res = rollContestIntroduction(contest, participantId, {
      bonusDice,
      advancePhaseWhenAllDone,
    });
  } catch {
    return null;
  }
  useGameStore.setState({ activeContest: res.contest });
  return res.contest;
}

export function rollLocalContestAppeal(
  input: ContestAppealInput,
): ContestState | null {
  const contest = useGameStore.getState().activeContest;
  if (!contest) return null;
  if (contest.phase !== 'appeal') return null;
  if (!Array.isArray(contest.participants) || contest.participants.length === 0) {
    return null;
  }
  const targetParticipant = contest.participants.find(
    (p) => p.id === input.participantId,
  );
  if (!targetParticipant) return null;
  const alreadyPerformedThisRound = (contest.appeals ?? []).some(
    (entry) =>
      entry.round === contest.currentRound &&
      entry.participantId === input.participantId,
  );
  if (alreadyPerformedThisRound) return null;
  let res: ReturnType<typeof rollContestAppeal>;
  try {
    res = rollContestAppeal(contest, input);
  } catch {
    return null;
  }
  if (res.ok === false) return null;
  useGameStore.setState({ activeContest: res.contest });
  return res.contest;
}

export function awardLocalContestRibbon(): {
  ok: boolean;
  ribbonName?: string;
  reason?: string;
  errorIt?: string;
} {
  const state = useGameStore.getState();
  const contest = state.activeContest;
  if (!contest || !Array.isArray(contest.participants)) {
    const reason = 'Nessuna Gara attiva.';
    return { ok: false, reason, errorIt: reason };
  }
  if (contest.phase !== 'results') {
    const reason =
      'Il Fiocco può essere consegnato solo nella fase Premiazione.';
    return { ok: false, reason, errorIt: reason };
  }
  if (contest.ribbonAwarded) {
    const reason = 'Il Fiocco di questa Gara è già stato consegnato.';
    return { ok: false, reason, errorIt: reason };
  }
  const ribbonName =
    contest.awardedRibbonName ||
    buildContestRibbonName(contest.title, contest.category, contest.rank);
  const res = awardTrainerRibbon(
    normalizeTrainer(state.trainer),
    ribbonName,
    PLAYER_BOUNDS.ribbons,
  );
  if (res.capped) {
    const reason = `Limite massimo di fiocchi raggiunto (${PLAYER_BOUNDS.ribbons}).`;
    return { ok: false, reason, errorIt: reason };
  }
  useGameStore.setState({
    trainer: { ...res.trainer, pcBox: state.box },
    activeContest: {
      ...contest,
      awardedRibbonName: ribbonName,
      ribbonAwarded: true,
      updatedAt: Date.now(),
    },
  });
  return { ok: true, ribbonName };
}
