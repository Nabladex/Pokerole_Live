import type { CampaignJournalEntry } from '../../types';
import { BookOpen, Plus, Save, Trash2, X } from 'lucide-react';
import { CheckboxField } from '../ui/CheckboxField';
import type { MasterTabCtx } from './useMasterTabController';

export type SceneJournalPanelProps = Pick<
  MasterTabCtx,
  | 'activeCampaignJournal'
  | 'effectivePinnedSummary'
  | 'handleAddJournalEntry'
  | 'handleAddObjective'
  | 'handleRemoveJournalEntry'
  | 'handleRemoveObjective'
  | 'handleSavePinnedSummary'
  | 'handleToggleObjective'
  | 'isActionBusy'
  | 'isLive'
  | 'newEntryBody'
  | 'newEntryCategory'
  | 'newEntryTitle'
  | 'newObjectiveText'
  | 'pinnedDraft'
  | 'setNewEntryBody'
  | 'setNewEntryCategory'
  | 'setNewEntryTitle'
  | 'setNewObjectiveText'
  | 'setPinnedDraft'
>;

export function SceneJournalPanel({
  activeCampaignJournal,
  effectivePinnedSummary,
  handleAddJournalEntry,
  handleAddObjective,
  handleRemoveJournalEntry,
  handleRemoveObjective,
  handleSavePinnedSummary,
  handleToggleObjective,
  isActionBusy,
  isLive,
  newEntryBody,
  newEntryCategory,
  newEntryTitle,
  newObjectiveText,
  pinnedDraft,
  setNewEntryBody,
  setNewEntryCategory,
  setNewEntryTitle,
  setNewObjectiveText,
  setPinnedDraft,
}: SceneJournalPanelProps) {
  return (
    <>
      {/* Blocco 3.0-J (D): Diario & Bacheca di Sessione Condivisa */}
      <section
        aria-label="Diario e Bacheca di Sessione"
        className="space-y-4 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
              <BookOpen className="h-4 w-4 text-[var(--pr-accent-emerald)]" aria-hidden="true" />
              <span>📖 Diario &amp; Bacheca di Sessione</span>
            </h2>
            <p className="text-xs text-[var(--pr-text-muted)]">
              Luogo attuale, obiettivi attivi e note di campagna condivise con il tavolo.
            </p>
          </div>
          <span className="rounded-full border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-emerald-text)]">
            {isLive
              ? '👁️ Visibile a tutti i giocatori in Stanza Live'
              : '💾 Salvato nella sessione locale'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* 1. Riepilogo / Luogo Attuale Fissato */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="master-journal-pinned"
                className="font-bold text-[var(--pr-text)]"
              >
                Riepilogo / Luogo Attuale Fissato
              </label>
              {pinnedDraft !== null &&
                pinnedDraft !== activeCampaignJournal.pinnedSummary && (
                  <span className="text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                    Modifiche non salvate
                  </span>
                )}
            </div>
            <textarea
              id="master-journal-pinned"
              rows={3}
              value={effectivePinnedSummary}
              onChange={(e) => setPinnedDraft(e.target.value)}
              placeholder="Es. Accampamento fuori da Plumbeopoli — domani sfida in Palestra contro Brock..."
              className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-2.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={isActionBusy('journal-pinned')}
                onClick={() => void handleSavePinnedSummary()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3 py-1.5 text-xs font-extrabold text-[var(--pr-on-emerald)] hover:opacity-90 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Salva Bacheca</span>
              </button>
            </div>
          </div>

          {/* 2. Obiettivi Attivi */}
          <div className="space-y-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3.5 text-xs">
            <div className="font-bold text-[var(--pr-text)]">
              Obiettivi Attivi ({activeCampaignJournal.objectives.length})
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newObjectiveText}
                onChange={(e) => setNewObjectiveText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddObjective();
                  }
                }}
                placeholder="Nuovo obiettivo di sessione..."
                aria-label="Nuovo obiettivo"
                className="min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
              />
              <button
                type="button"
                disabled={isActionBusy('journal-obj-add')}
                onClick={() => void handleAddObjective()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--pr-chip-sky-bg)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Aggiungi obiettivo</span>
              </button>
            </div>
            {activeCampaignJournal.objectives.length === 0 ? (
              <p className="text-[11px] text-[var(--pr-text-subtle)]">
                Nessun obiettivo attivo al momento.
              </p>
            ) : (
              <ul className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                {activeCampaignJournal.objectives.map((obj) => (
                  <li
                    key={obj.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5"
                  >
                    <CheckboxField
                      disabled={isActionBusy(`journal-obj-toggle:${obj.id}`)}
                      checked={obj.completed}
                      onChange={() => void handleToggleObjective(obj.id)}
                      accentClassName="accent-[var(--pr-accent-emerald)]"
                      className="min-w-0 flex-1"
                    >
                      <span
                        className={`truncate ${
                          obj.completed
                            ? 'text-[var(--pr-text-subtle)] line-through'
                            : 'text-[var(--pr-text)]'
                        }`}
                      >
                        {obj.text}
                      </span>
                    </CheckboxField>
                    <button
                      type="button"
                      disabled={isActionBusy(`journal-obj-del:${obj.id}`)}
                      aria-label={`Rimuovi obiettivo ${obj.text}`}
                      onClick={() => void handleRemoveObjective(obj.id)}
                      className="pr-btn-compact rounded p-0.5 text-[var(--pr-text-muted)] hover:bg-[var(--pr-accent-crimson)]/20 hover:text-[var(--pr-accent-crimson-text)] disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* 3. Voci del Diario */}
        <div className="space-y-3 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3.5 text-xs">
          <div className="font-bold text-[var(--pr-text)]">
            Voci del Diario ({activeCampaignJournal.entries.length})
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
            <input
              type="text"
              value={newEntryTitle}
              onChange={(e) => setNewEntryTitle(e.target.value)}
              placeholder="Titolo nuova voce (es. Incontro col Prof. Oak)"
              aria-label="Titolo voce diario"
              className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
            />
            <select
              aria-label="Categoria voce diario"
              value={newEntryCategory}
              onChange={(e) =>
                setNewEntryCategory(
                  e.target.value as CampaignJournalEntry['category'],
                )
              }
              className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
            >
              <option value="note">Nota</option>
              <option value="recap">Recap</option>
              <option value="npc">PNG</option>
              <option value="location">Luogo</option>
              <option value="quest">Quest</option>
            </select>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <textarea
              rows={2}
              value={newEntryBody}
              onChange={(e) => setNewEntryBody(e.target.value)}
              placeholder="Testo della voce..."
              aria-label="Testo voce diario"
              className="min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-2 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
            />
            <button
              type="button"
              disabled={isActionBusy('journal-entry-add')}
              onClick={() => void handleAddJournalEntry()}
              className="inline-flex shrink-0 items-center justify-center gap-1 self-end rounded-lg bg-[var(--pr-accent-gold)] px-3 py-2 text-xs font-extrabold text-[var(--pr-on-gold)] hover:opacity-90 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Nuova voce</span>
            </button>
          </div>

          {activeCampaignJournal.entries.length > 0 && (
            <ul className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {activeCampaignJournal.entries.map((entry) => {
                const catLabel: Record<CampaignJournalEntry['category'], string> = {
                  note: 'Nota',
                  recap: 'Recap',
                  npc: 'PNG',
                  location: 'Luogo',
                  quest: 'Quest',
                };
                return (
                  <li
                    key={entry.id}
                    className="space-y-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--pr-accent-gold-text)]">
                          {catLabel[entry.category] ?? entry.category}
                        </span>
                        <span className="font-bold text-[var(--pr-text)]">
                          {entry.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-[10px] text-[var(--pr-text-subtle)]">
                          {new Date(entry.updatedAt).toLocaleDateString('it-IT')}
                        </span>
                        <button
                          type="button"
                          disabled={isActionBusy(`journal-entry-del:${entry.id}`)}
                          aria-label={`Elimina voce ${entry.title}`}
                          onClick={() => void handleRemoveJournalEntry(entry.id)}
                          className="pr-btn-compact rounded p-1 text-[var(--pr-text-muted)] hover:bg-[var(--pr-accent-crimson)]/20 hover:text-[var(--pr-accent-crimson-text)] disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    {entry.body && (
                      <p className="whitespace-pre-wrap text-[11px] text-[var(--pr-text-muted)]">
                        {entry.body}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}
