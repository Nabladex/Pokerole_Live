import { useId } from 'react';
import {
  CheckCircle2,
  Circle,
  MapPin,
  ScrollText,
  Target,
  X,
} from 'lucide-react';
import {
  formatLocalizedDate,
  useI18n,
  type AppLanguage,
  type TranslationKey,
} from '../i18n';
import { normalizeCampaignJournalState } from '../services/roomHelpers/normalize';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type { CampaignJournalEntry } from '../types';
import {
  ContestRibbonIcon,
  D6SuccessIcon,
  GymBadgeIcon,
  PokeballIcon,
} from './icons';
import { useModalDialog } from './ui/useModalDialog';

interface CampaignJournalDialogProps {
  open: boolean;
  onClose: () => void;
}

const CATEGORY_META: Record<
  CampaignJournalEntry['category'],
  { labelKey: TranslationKey; color: string }
> = {
  note: {
    labelKey: 'journal.category.note',
    color: 'var(--pr-text-muted)',
  },
  recap: {
    labelKey: 'journal.category.recap',
    color: 'var(--pr-accent-sky)',
  },
  npc: {
    labelKey: 'journal.category.npc',
    color: 'var(--pr-accent-violet)',
  },
  location: {
    labelKey: 'journal.category.location',
    color: 'var(--pr-accent-emerald)',
  },
  quest: {
    labelKey: 'journal.category.quest',
    color: 'var(--pr-accent-gold)',
  },
};

function CategoryIcon({ category }: { category: CampaignJournalEntry['category'] }) {
  if (category === 'quest') return <GymBadgeIcon size={12} />;
  if (category === 'recap') return <ContestRibbonIcon size={12} />;
  if (category === 'location') return <MapPin className="h-3 w-3" aria-hidden="true" />;
  if (category === 'npc') return <PokeballIcon size={12} />;
  return <D6SuccessIcon size={12} />;
}

function formatJournalDate(timestamp: number, lang: AppLanguage): string {
  if (!timestamp || !Number.isFinite(timestamp)) return '';
  try {
    return formatLocalizedDate(
      timestamp,
      {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      },
      lang,
    );
  } catch {
    return '';
  }
}

export function CampaignJournalDialog({
  open,
  onClose: onCloseProp,
}: CampaignJournalDialogProps) {
  const { lang, t } = useI18n();
  const {
    dialogRef,
    requestClose: onClose,
    handleCancel,
    handleClose,
  } = useModalDialog({ open, onClose: onCloseProp });
  const titleId = useId();

  const localJournal = useGameStore((s) => s.campaignJournal);
  const uiRole = useGameStore((s) => s.uiRole);
  const setActiveTab = useGameStore((s) => s.setActiveTab);
  const setPendingMasterSection = useGameStore(
    (s) => s.setPendingMasterSection,
  );
  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const roomRole = useRoomStore((s) => s.role);
  const hasRoomDoc = useRoomStore((s) => Boolean(s.roomDoc));
  const roomCampaignJournal = useRoomStore((s) => s.roomDoc?.campaignJournal);

  const isRoomLive = Boolean(
    roomCode && (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const isMaster = isRoomLive ? roomRole === 'master' : uiRole === 'master';
  const handleOpenMasterJournal = () => {
    onClose();
    setPendingMasterSection('journal');
    setActiveTab('master');
  };
  const journal = normalizeCampaignJournalState(
    isRoomLive && hasRoomDoc ? roomCampaignJournal : localJournal,
  );

  const activeObjectives = journal.objectives.filter((o) => !o.completed);
  const completedObjectives = journal.objectives.filter((o) => o.completed);
  const isEmpty =
    !journal.pinnedSummary.trim() &&
    journal.objectives.length === 0 &&
    journal.entries.length === 0;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClose={handleClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="pr-dialog max-h-[90dvh] w-[min(95vw,42rem)] overflow-hidden p-0"
    >
      <div className="flex max-h-[90dvh] flex-col">
        <div
          className="h-[3px] w-full shrink-0"
          style={{
            background:
              'linear-gradient(90deg, var(--pr-accent-gold) 0%, var(--pr-accent-crimson) 55%, var(--pr-accent-sky) 100%)',
          }}
        />
        <div className="flex items-center justify-between gap-2 border-b border-[#232323] bg-[#3C3C3B] px-4 py-3 text-white">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E8B13E]/50 bg-[#D99B26]/20 text-[#F9EAC7]">
              <ScrollText className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id={titleId}
                className="font-display truncate text-base font-extrabold text-white"
              >
                {t('journal.title')}
              </h2>
              <p className="font-mono-num text-[11px] font-medium text-[var(--pr-on-dark-muted)]">
                {isRoomLive && roomCode
                  ? t('journal.subtitleLive', { roomCode })
                  : t('journal.subtitleLocal')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('journal.closeAriaLabel')}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--pr-radius-btn)] text-[var(--pr-on-dark-muted)] transition-colors hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 text-sm">
          {isEmpty ? (
            <div className="pr-panel-inset border-dashed border-[var(--pr-border-strong)] px-5 py-10 text-center">
              <div
                className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border"
                style={{
                  borderColor: 'var(--pr-border-strong)',
                  backgroundColor: 'var(--pr-surface-alt)',
                  color: 'var(--pr-text-subtle)',
                }}
              >
                <PokeballIcon size={24} />
              </div>
              <h3 className="font-display text-sm font-bold text-[var(--pr-text)]">
                {t('journal.emptyTitle')}
              </h3>
              <p className="mx-auto mt-1.5 max-w-sm text-xs leading-relaxed text-[var(--pr-text-muted)]">
                {t('journal.emptyDescription')}
              </p>
              {isMaster && (
                <button
                  type="button"
                  onClick={handleOpenMasterJournal}
                  className="pr-btn-primary mt-4 inline-flex min-h-9 items-center gap-1.5 px-4 py-2 text-xs"
                >
                  <ScrollText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Apri Diario nel Pannello Master</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {journal.pinnedSummary.trim() && (
                <section
                  aria-label={t('journal.pinnedAriaLabel')}
                  className="pr-card-editorial"
                >
                  <div
                    className="p-3.5"
                    style={{
                      backgroundColor: 'color-mix(in oklab, var(--pr-accent-gold) 8%, var(--pr-surface))',
                    }}
                  >
                    <div
                      className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider"
                      style={{ color: 'var(--pr-accent-gold)' }}
                    >
                      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{t('journal.pinnedTitle')}</span>
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--pr-text)]">
                      {journal.pinnedSummary.trim()}
                    </p>
                  </div>
                </section>
              )}

              {journal.objectives.length > 0 && (
                <section
                  aria-label={t('journal.objectivesAriaLabel')}
                  className="pr-panel-inset space-y-2.5 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--pr-text)]">
                      <Target
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: 'var(--pr-accent-emerald)' }}
                        aria-hidden="true"
                      />
                      <span>{t('journal.objectivesTitle')}</span>
                    </h3>
                    <span className="font-mono-num inline-flex items-center gap-1.5 text-[11px] text-[var(--pr-text-muted)]">
                      <D6SuccessIcon size={12} />
                      <span>
                        {t(
                          activeObjectives.length === 1
                            ? 'journal.objectivesActiveOne'
                            : 'journal.objectivesActiveMany',
                          { count: activeObjectives.length },
                        )}{' '}
                        •{' '}
                        {t(
                          completedObjectives.length === 1
                            ? 'journal.objectivesCompletedOne'
                            : 'journal.objectivesCompletedMany',
                          { count: completedObjectives.length },
                        )}
                      </span>
                    </span>
                  </div>
                  <ul className="space-y-1.5">
                    {[...activeObjectives, ...completedObjectives].map((obj) => (
                      <li
                        key={obj.id}
                        className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                          obj.completed
                            ? 'border-[var(--pr-border)] bg-[var(--pr-surface-alt)]/60 text-[var(--pr-text-muted)]'
                            : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text)]'
                        }`}
                      >
                        {obj.completed ? (
                          <CheckCircle2
                            className="mt-0.5 h-4 w-4 shrink-0"
                            style={{ color: 'var(--pr-accent-emerald)' }}
                            aria-hidden="true"
                          />
                        ) : (
                          <Circle
                            className="mt-0.5 h-4 w-4 shrink-0"
                            style={{ color: 'var(--pr-accent-gold)' }}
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
                <section aria-label={t('journal.entriesAriaLabel')} className="space-y-2.5">
                  <h3 className="font-display flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                    <ScrollText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{t('journal.entriesTitle', { count: journal.entries.length })}</span>
                  </h3>
                  <div className="space-y-2.5">
                    {journal.entries.map((entry) => {
                      const meta = CATEGORY_META[entry.category] ?? CATEGORY_META.note;
                      const formattedDate = formatJournalDate(entry.updatedAt, lang);
                      return (
                        <article
                          key={entry.id}
                          className="pr-card-editorial"
                        >
                          <div className="p-3.5">
                            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                                  style={{
                                    borderColor: `color-mix(in oklab, ${meta.color} 45%, transparent)`,
                                    backgroundColor: `color-mix(in oklab, ${meta.color} 14%, transparent)`,
                                    color: meta.color,
                                  }}
                                >
                                  <CategoryIcon category={entry.category} />
                                  <span>{t(meta.labelKey)}</span>
                                </span>
                                <h4 className="font-display text-sm font-bold text-[var(--pr-text)]">
                                  {entry.title}
                                </h4>
                              </div>
                              {formattedDate && (
                                <span className="font-mono-num text-[11px] text-[var(--pr-text-subtle)]">
                                  {formattedDate}
                                </span>
                              )}
                            </div>
                            {entry.body.trim() && (
                              <p className="whitespace-pre-wrap text-xs leading-relaxed text-[var(--pr-text-muted)]">
                                {entry.body.trim()}
                              </p>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-4 py-2.5 text-[11px] text-[var(--pr-text-muted)]">
          <span>
            {t('journal.footerHint')}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="pr-btn-secondary px-3 py-1.5 text-xs"
          >
            {t('common.close')}
          </button>
        </div>
      </div>
    </dialog>
  );
}
