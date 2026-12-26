import {
  buildContestRibbonName,
  computeContestStandings,
  rollContestAppeal,
  rollContestIntroduction,
  type ContestAppealInput,
} from '../../engine';
import type {
  ArenaState,
  ContestState,
} from '../../types';
import {
  normalizeContestState,
  normalizeRoomDocument,
} from './normalize';
import {
  applyAwardRibbonInRoomDoc,
} from './progression';
import {
  VALID_CONTEST_PHASES,
  generatePatchId,
  makeLocalLogEntry,
  stripUndefined,
  type RoomDocument,
} from './shared';

export function applyContestStateInRoomDoc(
  _roomDoc: RoomDocument,
  contest: ContestState | null,
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  activeContest: ContestState | null;
  firestoreFields?: Record<string, unknown>;
} {
  if (contest === null) {
    return {
      ok: true,
      activeContest: null,
      firestoreFields: stripUndefined({
        activeContest: null,
        updatedAt: now,
      }),
    };
  }
  if (!Array.isArray(contest.participants) || contest.participants.length === 0) {
    return {
      ok: false,
      reason: 'La Gara richiede almeno 1 partecipante.',
      activeContest: null,
    };
  }
  if (!VALID_CONTEST_PHASES.has(contest.phase)) {
    return {
      ok: false,
      reason: 'Fase Gara non valida.',
      activeContest: null,
    };
  }
  const normalizedContest = normalizeContestState(contest);
  if (!normalizedContest || normalizedContest.participants.length === 0) {
    return {
      ok: false,
      reason: 'La Gara richiede almeno 1 partecipante.',
      activeContest: null,
    };
  }
  const boundedTurnIndex = Math.max(
    0,
    Math.min(
      normalizedContest.participants.length - 1,
      Number.isFinite(normalizedContest.activeTurnIndex)
        ? Math.trunc(normalizedContest.activeTurnIndex)
        : 0,
    ),
  );
  const next: ContestState = {
    ...normalizedContest,
    activeTurnIndex: boundedTurnIndex,
    updatedAt: now,
  };
  return {
    ok: true,
    activeContest: next,
    firestoreFields: stripUndefined({
      activeContest: next,
      updatedAt: now,
    }),
  };
}

export function applyContestIntroInRoomDoc(
  roomDoc: RoomDocument,
  participantId: string,
  options: { bonusDice?: number; advancePhaseWhenAllDone?: boolean; rng?: () => number } = {},
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  activeContest: ContestState | null;
  summaryIt?: string;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const current = normalized.activeContest;
  if (!current) {
    return {
      ok: false,
      reason: 'Nessuna Gara attiva nella stanza.',
      activeContest: null,
    };
  }
  if (current.phase !== 'introduction') {
    return {
      ok: false,
      reason: 'La Gara non è nella fase Introduzione.',
      activeContest: current,
    };
  }
  if (!Array.isArray(current.participants) || current.participants.length === 0) {
    return {
      ok: false,
      reason: 'Nessun partecipante registrato nella Gara.',
      activeContest: current,
    };
  }
  const targetParticipant = current.participants.find((p) => p.id === participantId);
  if (!targetParticipant) {
    return {
      ok: false,
      reason: 'Partecipante non trovato nella Gara.',
      activeContest: current,
    };
  }
  if (targetParticipant.introCompleted) {
    return {
      ok: false,
      reason: `${targetParticipant.name} ha già completato l'Introduzione.`,
      activeContest: current,
    };
  }
  let res: ReturnType<typeof rollContestIntroduction>;
  try {
    res = rollContestIntroduction(current, participantId, {
      ...options,
      now,
    });
  } catch (err) {
    return {
      ok: false,
      reason:
        err instanceof Error
          ? err.message
          : 'Impossibile eseguire il tiro di introduzione della Gara.',
      activeContest: current,
    };
  }
  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    res.summaryIt,
    now,
  );
  const nextArena: ArenaState = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };
  return {
    ok: true,
    activeContest: res.contest,
    summaryIt: res.summaryIt,
    firestoreFields: stripUndefined({
      activeContest: res.contest,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export function applyContestAppealInRoomDoc(
  roomDoc: RoomDocument,
  input: ContestAppealInput,
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  activeContest: ContestState | null;
  finished?: boolean;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const current = normalized.activeContest;
  if (!current) {
    return {
      ok: false,
      reason: 'Nessuna Gara attiva nella stanza.',
      activeContest: null,
    };
  }
  if (current.phase !== 'appeal') {
    return {
      ok: false,
      reason:
        current.phase === 'results'
          ? 'La Gara è già conclusa: non è possibile registrare altri appelli.'
          : 'La Gara non è nella fase Esibizione.',
      activeContest: current,
    };
  }
  if (!Array.isArray(current.participants) || current.participants.length === 0) {
    return {
      ok: false,
      reason: 'Nessun partecipante registrato nella Gara.',
      activeContest: current,
    };
  }
  const alreadyPerformedThisRound = current.appeals.some(
    (entry) =>
      entry.round === current.currentRound &&
      entry.participantId === input.participantId,
  );
  if (alreadyPerformedThisRound) {
    return {
      ok: false,
      reason: 'Questo partecipante si è già esibito nel round corrente.',
      activeContest: current,
    };
  }
  let res: ReturnType<typeof rollContestAppeal>;
  try {
    res = rollContestAppeal(current, { ...input, now });
  } catch (err) {
    return {
      ok: false,
      reason:
        err instanceof Error
          ? err.message
          : 'Impossibile eseguire il turno di esibizione della Gara.',
      activeContest: current,
    };
  }
  if (res.ok === false) {
    return {
      ok: false,
      reason:
        res.errorIt ??
        'Impossibile eseguire il turno di esibizione della Gara.',
      activeContest: current,
    };
  }

  // P8-C13: riconcilia l'avanzamento del turno/round rispetto ai partecipanti già esibiti nel round corrente
  let finalContest: ContestState = res.contest;
  let finalFinished = res.finished;
  const performedAfter = new Set(
    finalContest.appeals
      .filter((entry) => entry.round === current.currentRound)
      .map((entry) => entry.participantId),
  );
  const remainingIndices: number[] = [];
  finalContest.participants.forEach((p, idx) => {
    if (!performedAfter.has(p.id)) {
      remainingIndices.push(idx);
    }
  });

  if (remainingIndices.length > 0) {
    const preferredNext =
      remainingIndices.find((idx) => idx >= finalContest.activeTurnIndex) ??
      remainingIndices[0] ??
      0;
    if (
      finalContest.phase === 'results' ||
      finalContest.currentRound !== current.currentRound
    ) {
      const restContest: ContestState = { ...finalContest };
      delete restContest.winnerParticipantId;
      delete restContest.awardedRibbonName;
      finalContest = {
        ...restContest,
        phase: 'appeal',
        currentRound: current.currentRound,
        activeTurnIndex: preferredNext,
        updatedAt: now,
      };
      finalFinished = false;
    } else if (finalContest.activeTurnIndex !== preferredNext) {
      finalContest = {
        ...finalContest,
        activeTurnIndex: preferredNext,
        updatedAt: now,
      };
    }
  } else if (
    finalContest.phase === 'appeal' &&
    finalContest.currentRound === current.currentRound
  ) {
    if (current.currentRound >= current.maxRounds) {
      const standings = computeContestStandings(finalContest);
      const winnerId = standings[0]?.id;
      const ribbonName = buildContestRibbonName(
        finalContest.title,
        finalContest.category,
        finalContest.rank,
      );
      finalContest = {
        ...finalContest,
        phase: 'results',
        activeTurnIndex: 0,
        ...(winnerId ? { winnerParticipantId: winnerId } : {}),
        awardedRibbonName: ribbonName,
        updatedAt: now,
      };
      finalFinished = true;
    } else {
      finalContest = {
        ...finalContest,
        currentRound: current.currentRound + 1,
        activeTurnIndex: 0,
        updatedAt: now,
      };
    }
  }

  const logEntry = makeLocalLogEntry(
    normalized.arena.round,
    'info',
    `🎀 ${res.entry.noteIt}`,
    now,
  );
  const nextArena: ArenaState = {
    ...normalized.arena,
    combatLog: [logEntry, ...(normalized.arena.combatLog ?? [])].slice(0, 40),
  };
  return {
    ok: true,
    activeContest: finalContest,
    finished: finalFinished,
    firestoreFields: stripUndefined({
      activeContest: finalContest,
      arena: nextArena,
      updatedAt: now,
    }),
  };
}

export function applyAwardContestRibbonInRoomDoc(
  roomDoc: RoomDocument,
  targetPlayerId?: string,
  patchId: string = generatePatchId(),
  now: number = Date.now(),
): {
  ok: boolean;
  reason?: string;
  ribbonName?: string;
  firestoreFields?: Record<string, unknown>;
} {
  const normalized = normalizeRoomDocument(roomDoc);
  const contest = normalized.activeContest;
  if (!contest || !Array.isArray(contest.participants)) {
    return { ok: false, reason: 'Nessuna Gara attiva nella stanza.' };
  }
  if (contest.phase !== 'results') {
    return {
      ok: false,
      reason: 'Il Fiocco può essere consegnato solo nella fase Premiazione.',
    };
  }
  if (contest.ribbonAwarded) {
    return {
      ok: false,
      reason: 'Il Fiocco di questa Gara è già stato consegnato.',
    };
  }
  const winner =
    contest.participants.find((p) => p.id === contest.winnerParticipantId) ??
    computeContestStandings(contest)[0];
  // P8-C11: winner.ownerPlayerId (se presente e valido) ha sempre priorità su eventuali target manuali
  const winnerPid =
    winner?.ownerPlayerId && normalized.players[winner.ownerPlayerId]
      ? winner.ownerPlayerId
      : undefined;
  const pid = winnerPid ?? targetPlayerId;
  if (!pid || !normalized.players[pid]) {
    return {
      ok: false,
      reason: 'Nessun giocatore destinatario valido selezionato per il Fiocco.',
    };
  }

  const ribbonName =
    contest.awardedRibbonName ||
    buildContestRibbonName(contest.title, contest.category, contest.rank);
  const badgeRes = applyAwardRibbonInRoomDoc(normalized, pid, ribbonName, patchId, now);
  const nextContest: ContestState = {
    ...contest,
    awardedRibbonName: ribbonName,
    ribbonAwarded: true,
    updatedAt: now,
  };
  return {
    ok: true,
    ribbonName,
    firestoreFields: stripUndefined({
      ...(badgeRes.firestoreFields ?? {}),
      activeContest: nextContest,
      updatedAt: now,
    }),
  };
}

// --- Export / Import Snapshot JSON della Stanza Live ---
