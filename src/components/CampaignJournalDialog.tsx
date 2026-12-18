import { useEffect, useId, useRef } from 'react';
import {
  CheckCircle2,
  Circle,
  MapPin,
  ScrollText,
  Target,
  X,
} from 'lucide-react';
import { normalizeCampaignJournalState } from '../services/roomHelpers';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type { CampaignJournalEntry } from '../types';

interface CampaignJournalDialogProps {
  open: boolean;
  onClose: () => void;
}

const CATEGORY_META: Record<
  CampaignJournalEntry['category'],
  { label: string; className: string }
> = {
  note: {
    label: 'Nota',
    className: 'border-slate-500/40 bg-slate-500/15 text-slate-200',
  },
  recap: {
    label: 'Recap',
    className: 'border-sky-500/40 bg-sky-500/15 text-sky-200',
  },
  npc: {
    label: 'PNG',
    className: 'border-purple-500/40 bg-purple-500/15 text-purple-200',
  },
  location: {
    label: 'Luogo',
    className: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200',
  },
  quest: {
    label: 'Quest',
    className: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
  },
};

function formatJournalDate(timestamp: number): string {
  if (!timestamp || !Number.isFinite(timestamp)) return '';
  try {
    return new Intl.DateTimeFormat('it-IT', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

export function CampaignJournalDialog({
  open,
  onClose,
}: CampaignJournalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const localJournal = useGameStore((s) => s.campaignJournal);
  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const roomDoc = useRoomStore((s) => s.roomDoc);

  const isRoomLive = Boolean(
    roomCode && (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const journal = normalizeCampaignJournalState(
    isRoomLive && roomDoc ? roomDoc.campaignJournal : localJournal,
  );

  const activeObjectives = journal.objectives.filter((o) => !o.completed);
  const completedObjectives = journal.objectives.filter((o) => o.completed);
  const isEmpty =
    !journal.pinnedSummary.trim() &&
    journal.objectives.length === 0 &&
    journal.entries.length === 0;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="max-h-[90dvh] w-[min(95vw,42rem)] overflow-hidden rounded-2xl border border-[#283142] bg-[#151922] p-0 text-slate-100 shadow-2xl backdrop:bg-black/75"
    >
      <div className="flex max-h-[90dvh] flex-col">
        <div className="flex items-center justify-between border-b border-[#283142] bg-[#1c222e] px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-500/35 bg-amber-500/15">
              <ScrollText className="h-5 w-5 text-amber-300" aria-hidden="true" />
            </div>
            <div>
              <h2 id={titleId} className="text-base font-bold text-slate-100">
                Diario &amp; Bacheca di Campagna
              </h2>
              <p className="text-[11px] text-slate-400">
                {isRoomLive && roomCode
                  ? `Stanza Live ${roomCode} • Sola lettura`
                  : 'Sessione Locale • Sola lettura'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi diario di campagna"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#303a4f] bg-[#151922] text-slate-300 transition-colors hover:bg-[#262f40] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-sm">
          {isEmpty ? (
            <div className="rounded-xl border border-dashed border-[#303a4f] bg-[#10141c] px-5 py-10 text-center">
              <ScrollText
                className="mx-auto mb-3 h-9 w-9 text-slate-500"
                aria-hidden="true"
              />
              <h3 className="text-sm font-bold text-slate-200">
                Il Diario è ancora vuoto
              </h3>
              <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-slate-400">
                Quando il Master fisserà il luogo attuale, aggiungerà obiettivi o
                pubblicherà recap e note dal Pannello Master, li troverai qui in
                tempo reale.
              </p>
            </div>
          ) : (
            <>
              {journal.pinnedSummary.trim() && (
                <section
                  aria-label="Bacheca e luogo attuale"
                  className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5"
                >
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Bacheca / Luogo Attuale</span>
                  </div>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-amber-50">
                    {journal.pinnedSummary.trim()}
                  </p>
                </section>
              )}

              {journal.objectives.length > 0 && (
                <section
                  aria-label="Obiettivi di campagna"
                  className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                      <Target className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      <span>Obiettivi</span>
                    </h3>
                    <span className="font-mono-num text-[11px] text-slate-400">
                      {activeObjectives.length} attiv
                      {activeObjectives.length === 1 ? 'o' : 'i'} •{' '}
                      {completedObjectives.length} completat
                      {completedObjectives.length === 1 ? 'o' : 'i'}
                    </span>
                  </div>
                  <ul className="space-y-1.5">
                    {[...activeObjectives, ...completedObjectives].map((obj) => (
                      <li
                        key={obj.id}
                        className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                          obj.completed
                            ? 'border-[#283142]/70 bg-[#151922]/60 text-slate-400'
                            : 'border-[#303a4f] bg-[#151922] text-slate-100'
                        }`}
                      >
                        {obj.completed ? (
                          <CheckCircle2
                            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                            aria-hidden="true"
                          />
                        ) : (
                          <Circle
                            className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
                            aria-hidden="true"
                          />
                        )}
                        <span
                          className={`leading-relaxed ${
                            obj.completed ? 'line-through' : 'font-medium'
                          }`}
                        >
                          {obj.text}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {journal.entries.length > 0 && (
                <section aria-label="Voci del diario" className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Voci del Diario ({journal.entries.length})
                  </h3>
                  <div className="space-y-2.5">
                    {journal.entries.map((entry) => {
                      const meta = CATEGORY_META[entry.category] ?? CATEGORY_META.note;
                      const formattedDate = formatJournalDate(entry.updatedAt);
                      return (
                        <article
                          key={entry.id}
                          className="rounded-xl border border-[#283142] bg-[#10141c] p-3.5"
                        >
                          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${meta.className}`}
                              >
                                {meta.label}
                              </span>
                              <h4 className="text-sm font-bold text-slate-100">
                                {entry.title}
                              </h4>
                            </div>
                            {formattedDate && (
                              <span className="font-mono-num text-[11px] text-slate-400">
                                {formattedDate}
                              </span>
                            )}
                          </div>
                          {entry.body.trim() && (
                            <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-300">
                              {entry.body.trim()}
                            </p>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#283142] bg-[#10141c] px-4 py-2.5 text-[11px] text-slate-400">
          <span>
            Il Master aggiorna bacheca, obiettivi e voci dal Pannello Master.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#303a4f] bg-[#1c222e] px-3 py-1.5 text-xs font-semibold text-slate-100 transition-colors hover:bg-[#262f40]"
          >
            Chiudi
          </button>
        </div>
      </div>
    </dialog>
  );
}
