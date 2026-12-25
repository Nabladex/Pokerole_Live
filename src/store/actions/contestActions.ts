import {
  buildContestRibbonName,
  rollContestAppeal,
  rollContestIntroduction,
  type ContestAppealInput,
} from '../../engine/contests';
import { awardTrainerRibbon, normalizeTrainer } from '../../engine/trainer';
import type { ContestState } from '../../types';
import { useGameStore } from '../useGameStore';

export function rollLocalContestIntro(
  participantId: string,
  bonusDice?: number,
  advancePhaseWhenAllDone?: boolean,
): ContestState | null {
  const contest = useGameStore.getState().activeContest;
  if (!contest) return null;
  const res = rollContestIntroduction(contest, participantId, {
    bonusDice,
    advancePhaseWhenAllDone,
  });
  useGameStore.setState({ activeContest: res.contest });
  return res.contest;
}

export function rollLocalContestAppeal(
  input: ContestAppealInput,
): ContestState | null {
  const contest = useGameStore.getState().activeContest;
  if (!contest) return null;
  const res = rollContestAppeal(contest, input);
  useGameStore.setState({ activeContest: res.contest });
  return res.contest;
}

export function awardLocalContestRibbon(): {
  ok: boolean;
  ribbonName?: string;
} {
  const state = useGameStore.getState();
  const contest = state.activeContest;
  if (!contest) return { ok: false };
  const ribbonName =
    contest.awardedRibbonName ||
    buildContestRibbonName(contest.title, contest.category, contest.rank);
  const res = awardTrainerRibbon(normalizeTrainer(state.trainer), ribbonName);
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
