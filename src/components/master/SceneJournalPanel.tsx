import { useState } from 'react';
import type { CampaignJournalEntry } from '../../types';
import { BookOpen, Pencil, Plus, Save, Search, Trash2, X } from 'lucide-react';
import { CheckboxField } from '../ui/CheckboxField';
import type { MasterTabCtx } from './useMasterTabController';

type JournalCategoryFilter = 'all' | CampaignJournalEntry['category'];

const JOURNAL_CATEGORIES: ReadonlyArray<{
  value: CampaignJournalEntry['category'];
  label: string;
}> = [
  { value: 'note', label: 'Nota' },
  { value: 'recap', label: 'Recap' },
  { value: 'npc', label: 'PNG' },
  { value: 'location', label: 'Luogo' },
  { value: 'quest', label: 'Quest' },
];

const CATEGORY_LABELS: Record<CampaignJournalEntry['category'], string> = {
  note: 'Nota',
  recap: 'Recap',
  npc: 'PNG',
  location: 'Luogo',
  quest: 'Quest',
};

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
  | 'handleUpdateJournalEntry'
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
  handleUpdateJournalEntry,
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
  const [categoryFilter, setCategoryFilter] =
    useState<JournalCategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] =
    useState<CampaignJournalEntry['category']>('note');
  const [editBody, setEditBody] = useState('');

  const entries = activeCampaignJournal.entries;
  const categoryCounts: Record<CampaignJournalEntry['category'], number> = {
    note: 0,
    recap: 0,
    npc: 0,
    location: 0,
    quest: 0,
  };
  for (const entry of entries) {
    categoryCounts[entry.category] += 1;
  }

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const hasActiveFilter = categoryFilter !== 'all' || normalizedSearch.length > 0;
  const filteredEntries = entries.filter((entry) => {
    if (categoryFilter !== 'all' && entry.category !== categoryFilter) {
      return false;
    }
    if (!normalizedSearch) {
      return true;
    }
    const categoryLabel = (CATEGORY_LABELS[entry.category] ?? entry.category).toLowerCase();
    return (
      entry.title.toLowerCase().includes(normalizedSearch) ||
      entry.body.toLowerCase().includes(normalizedSearch) ||
      categoryLabel.includes(normalizedSearch)
    );
  });

  const handleStartEdit = (entry: CampaignJournalEntry) => {
    setEditingEntryId(entry.id);
    setEditTitle(entry.title);
    setEditCategory(entry.category);
    setEditBody(entry.body);
  };

  const handleCancelEdit = () => {
    setEditingEntryId(null);
    setEditTitle('');
    setEditCategory('note');
    setEditBody('');
  };

  const handleSaveEdit = async (entryId: string) => {
    const ok = await handleUpdateJournalEntry(entryId, {
      title: editTitle,
      category: editCategory,
      body: editBody,
    });
    if (ok) {
      handleCancelEdit();
    }
  };

  const handleResetFilters = () => {
    setCategoryFilter('all');
    setSearchQuery('');
  };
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-[var(--pr-text)]">
              Voci del Diario ({entries.length})
            </div>
            {hasActiveFilter && entries.length > 0 && (
              <span className="font-mono-num text-[11px] font-semibold text-[var(--pr-text-muted)]">
                {filteredEntries.length} di {entries.length}
              </span>
            )}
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
              {JOURNAL_CATEGORIES.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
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

          {entries.length > 0 && (
            <>
              {/* Barra filtri categoria e ricerca testuale */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    aria-pressed={categoryFilter === 'all'}
                    onClick={() => setCategoryFilter('all')}
                    className={`min-h-6 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      categoryFilter === 'all'
                        ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                        : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-alt)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    Tutte ({entries.length})
                  </button>
                  {JOURNAL_CATEGORIES.map((cat) => {
                    const isActive = categoryFilter === cat.value;
                    return (
                      <button
                        key={cat.value}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => setCategoryFilter(cat.value)}
                        className={`min-h-6 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          isActive
                            ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                            : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-alt)] hover:text-[var(--pr-text)]'
                        }`}
                      >
                        {cat.label} ({categoryCounts[cat.value]})
                      </button>
                    );
                  })}
                </div>
                <div className="relative w-full sm:w-56">
                  <Search
                    className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pr-text-subtle)]"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cerca nelle voci..."
                    aria-label="Cerca nelle voci del diario"
                    className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] py-1.5 pl-8 pr-7 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Pulisci ricerca"
                      className="pr-btn-compact absolute right-1 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-alt)] hover:text-[var(--pr-text)]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              {filteredEntries.length === 0 ? (
                <div className="space-y-2 rounded-lg border border-dashed border-[var(--pr-border-strong)] bg-[var(--pr-surface)]/70 px-4 py-5 text-center">
                  <p className="text-xs text-[var(--pr-text-muted)]">
                    Nessuna voce corrisponde ai filtri attivi.
                  </p>
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="pr-btn-secondary inline-flex min-h-6 items-center gap-1 px-3 py-1.5 text-xs"
                  >
                    Mostra tutte le voci
                  </button>
                </div>
              ) : (
                <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
                  {filteredEntries.map((entry) => {
                    const isEditing = editingEntryId === entry.id;
                    const isEntryBusy =
                      isActionBusy(`journal-entry-edit:${entry.id}`) ||
                      isActionBusy(`journal-entry-del:${entry.id}`);
                    if (isEditing) {
                      return (
                        <li
                          key={entry.id}
                          className="space-y-2 rounded-lg border-2 border-[var(--pr-accent-gold)] bg-[var(--pr-surface)] p-3"
                        >
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
                            <input
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              placeholder="Titolo voce diario"
                              aria-label="Modifica titolo voce diario"
                              className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                            />
                            <select
                              aria-label="Modifica categoria voce diario"
                              value={editCategory}
                              onChange={(e) =>
                                setEditCategory(
                                  e.target.value as CampaignJournalEntry['category'],
                                )
                              }
                              className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
                            >
                              {JOURNAL_CATEGORIES.map((cat) => (
                                <option key={cat.value} value={cat.value}>
                                  {cat.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <textarea
                            rows={2}
                            value={editBody}
                            onChange={(e) => setEditBody(e.target.value)}
                            placeholder="Testo della voce..."
                            aria-label="Modifica testo voce diario"
                            className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-2 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={isEntryBusy}
                              onClick={handleCancelEdit}
                              className="pr-btn-secondary min-h-6 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                            >
                              Annulla
                            </button>
                            <button
                              type="button"
                              disabled={isEntryBusy}
                              onClick={() => void handleSaveEdit(entry.id)}
                              className="inline-flex min-h-6 items-center gap-1 rounded-lg bg-[var(--pr-accent-gold)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--pr-on-gold)] hover:opacity-90 disabled:opacity-50"
                            >
                              Salva
                            </button>
                          </div>
                        </li>
                      );
                    }
                    return (
                      <li
                        key={entry.id}
                        className="space-y-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--pr-accent-gold-text)]">
                              {CATEGORY_LABELS[entry.category] ?? entry.category}
                            </span>
                            <span className="font-bold text-[var(--pr-text)]">
                              {entry.title}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-num text-[10px] text-[var(--pr-text-subtle)]">
                              {new Date(entry.updatedAt).toLocaleDateString('it-IT')}
                            </span>
                            <button
                              type="button"
                              disabled={isEntryBusy}
                              aria-label={`Modifica voce ${entry.title}`}
                              onClick={() => handleStartEdit(entry)}
                              className="pr-btn-compact rounded p-1 text-[var(--pr-text-muted)] hover:bg-[var(--pr-chip-gold-bg)] hover:text-[var(--pr-accent-gold-text)] disabled:opacity-50"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={isEntryBusy}
                              aria-label={`Elimina voce ${entry.title}`}
                              onClick={() => {
                                if (editingEntryId === entry.id) {
                                  handleCancelEdit();
                                }
                                void handleRemoveJournalEntry(entry.id);
                              }}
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
            </>
          )}
        </div>
      </section>
    </>
  );
}
