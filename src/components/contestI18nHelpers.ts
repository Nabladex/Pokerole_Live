import { buildContestRibbonName } from '../engine';
import {
  getLocalizedContestCategoryLabel,
  getLocalizedMoveName,
  getLocalizedRankLabel,
  type AppLanguage,
  type TranslationKey,
  type TranslationParams,
} from '../i18n';
import type {
  ContestAppealEntry,
  ContestCategory,
  ContestState,
  MoveData,
  RankId,
} from '../types';

export type ContestTranslateFn = (
  key: TranslationKey,
  params?: TranslationParams,
) => string;

export function formatLocalizedContestRibbonName(
  title: string,
  category: ContestCategory,
  rank: RankId,
  lang: AppLanguage,
  t: ContestTranslateFn,
  persistedRibbonName?: string | null,
): string {
  const defaultItalian = buildContestRibbonName(title, category, rank);
  const trimmedPersisted = persistedRibbonName?.trim();
  if (trimmedPersisted && trimmedPersisted !== defaultItalian) {
    return trimmedPersisted;
  }
  if (lang === 'it') {
    return trimmedPersisted || defaultItalian;
  }
  const cleanTitle = title.trim() || t('contest.ribbon.defaultTitle');
  const categoryLabel = getLocalizedContestCategoryLabel(category, lang);
  const rankLabel = getLocalizedRankLabel(rank, lang);
  return t('contest.ribbon.format', {
    category: categoryLabel,
    title: cleanTitle,
    rank: rankLabel,
  });
}

export function formatLocalizedAppealNote(
  entry: ContestAppealEntry,
  contest: Pick<ContestState, 'category'>,
  lang: AppLanguage,
  t: ContestTranslateFn,
): string {
  if (lang === 'it') {
    return entry.noteIt;
  }

  const notes: string[] = [];
  if (entry.moveCategory === contest.category) {
    notes.push(t('contest.note.inCategory'));
  }
  if (entry.repeatPenalty) {
    notes.push(t('contest.note.repeated'));
  }
  if (entry.noteIt.includes('Intralciato (-1 dado)')) {
    notes.push(t('contest.note.jammed'));
  }
  if (entry.crowdBonus > 0) {
    notes.push(t('contest.note.applause', { bonus: entry.crowdBonus }));
  }
  if (entry.jamApplied > 0) {
    const targetMatch = entry.noteIt.match(/Intralcia\s+(.+?)!/);
    const rawTarget = targetMatch?.[1]?.trim();
    const target =
      !rawTarget || rawTarget === 'il rivale'
        ? t('contest.note.jamRivalFallback')
        : rawTarget;
    notes.push(t('contest.note.jamTarget', { target }));
  }

  return notes.join(' · ') || t('contest.note.regular');
}

export function formatAppealFeedback(
  actorName: string,
  entry: ContestAppealEntry,
  contest: Pick<ContestState, 'category' | 'phase'>,
  moveDisplayName: string,
  lang: AppLanguage,
  t: ContestTranslateFn,
): string {
  const prefix =
    contest.phase === 'results'
      ? t('contest.feedback.appealFinishedPrefix')
      : '';
  const applause =
    entry.crowdBonus > 0
      ? t('contest.feedback.appealApplauseSegment', {
          bonus: entry.crowdBonus,
        })
      : '';
  const note = formatLocalizedAppealNote(entry, contest, lang, t);

  return t('contest.feedback.appealSummary', {
    prefix,
    actor: actorName,
    move: moveDisplayName,
    successes: entry.successes,
    applause,
    total: entry.totalPoints,
    note,
  });
}

const KNOWN_ITALIAN_CONTEST_ERRORS: ReadonlyArray<{
  match: RegExp;
  key: TranslationKey;
}> = [
  {
    match: /Nessuna Gara attiva nella stanza/i,
    key: 'contest.error.noActiveContest',
  },
  {
    match: /La Gara richiede almeno 1 partecipante/i,
    key: 'contest.feedback.minOneParticipant',
  },
  {
    match: /Fase Gara non valida/i,
    key: 'contest.error.invalidPhase',
  },
  {
    match: /La Gara non è nella fase Introduzione/i,
    key: 'contest.error.notIntroPhase',
  },
  {
    match: /La Gara non è nella fase Esibizione/i,
    key: 'contest.error.notAppealPhase',
  },
  {
    match: /La Gara è già conclusa/i,
    key: 'contest.error.alreadyEnded',
  },
  {
    match: /Nessun partecipante registrato nella Gara/i,
    key: 'contest.feedback.noParticipants',
  },
  {
    match: /Partecipante non trovato/i,
    key: 'contest.error.participantNotFound',
  },
  {
    match: /ha già completato l['’]Introduzione/i,
    key: 'contest.error.alreadyIntroCompleted',
  },
  {
    match: /si è già esibito nel round corrente/i,
    key: 'contest.error.alreadyPerformedRound',
  },
  {
    match: /Non è il turno di questo partecipante|Nessun partecipante attivo per questo turno/i,
    key: 'contest.feedback.notTurnOrEnded',
  },
  {
    match: /Il Fiocco può essere consegnato solo nella fase Premiazione/i,
    key: 'contest.error.ribbonPhaseOnly',
  },
  {
    match: /Il Fiocco di questa Gara è già stato consegnato/i,
    key: 'contest.error.ribbonAlreadyAwarded',
  },
  {
    match: /Nessun giocatore destinatario valido selezionato per il Fiocco/i,
    key: 'contest.error.invalidRecipient',
  },
  {
    match: /servizi Stanza Live/i,
    key: 'contest.error.liveRuntimeLoad',
  },
];

export function localizeContestErrorMessage(
  errorIt: string | undefined,
  fallbackKey: TranslationKey,
  lang: AppLanguage,
  t: ContestTranslateFn,
): string {
  const trimmed = errorIt?.trim();
  if (!trimmed) {
    return t(fallbackKey);
  }
  if (lang === 'it') {
    return trimmed;
  }
  for (const entry of KNOWN_ITALIAN_CONTEST_ERRORS) {
    if (entry.match.test(trimmed)) {
      return t(entry.key);
    }
  }
  return t(fallbackKey);
}

export function matchesContestMoveSearch(
  move: Pick<MoveData, 'id' | 'name' | 'nameIt'>,
  rawQuery: string,
  lang: AppLanguage,
): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  return (
    getLocalizedMoveName(move, lang).toLowerCase().includes(q) ||
    (move.nameIt ?? '').toLowerCase().includes(q) ||
    (move.name ?? '').toLowerCase().includes(q) ||
    move.id.toLowerCase().includes(q)
  );
}

export function formatContestOrdinal(
  position: number,
  lang: AppLanguage,
): string {
  if (lang === 'it') {
    return `${position}°`;
  }
  const mod100 = position % 100;
  if (mod100 >= 11 && mod100 <= 13) {
    return `${position}th`;
  }
  switch (position % 10) {
    case 1:
      return `${position}st`;
    case 2:
      return `${position}nd`;
    case 3:
      return `${position}rd`;
    default:
      return `${position}th`;
  }
}
