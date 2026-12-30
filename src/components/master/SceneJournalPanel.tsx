import { memo, useDeferredValue, useMemo, useState } from 'react';
import {
  formatLocalizedDate,
  formatLocalizedNumber,
  useI18n,
} from '../../i18n';
import type { CampaignJournalEntry } from '../../types';
import { BookOpen, Pencil, Plus, Save, Search, Trash2, X } from 'lucide-react';
import { CheckboxField } from '../ui/CheckboxField';
import type { MasterTabCtx } from './useMasterTabController';

type JournalCategoryFilter = 'all' | CampaignJournalEntry['category'];

const JOURNAL_CATEGORY_KEYS = {
  note: 'master.scene.journal.cat.note',
  recap: 'master.scene.journal.cat.recap',
  npc: 'master.scene.journal.cat.npc',
  location: 'master.scene.journal.cat.location',
  quest: 'master.scene.journal.cat.quest',
} as const satisfies Record<
  CampaignJournalEntry['category'],
  | 'master.scene.journal.cat.note'
  | 'master.scene.journal.cat.recap'
  | 'master.scene.journal.cat.npc'
  | 'master.scene.journal.cat.location'
  | 'master.scene.journal.cat.quest'
>;

const PAGE_SIZE = 20;

const JOURNAL_CATEGORIES: ReadonlyArray<CampaignJournalEntry['category']> = [
  'note',
  'recap',
  'npc',
  'location',
  'quest',
];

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

export const SceneJournalPanel = memo(function SceneJournalPanel({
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
  const { lang, t } = useI18n();
  const [categoryFilter, setCategoryFilter] =
    useState<JournalCategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] =
    useState<CampaignJournalEntry['category']>('note');
  const [editBody, setEditBody] = useState('');

  const entries = activeCampaignJournal.entries;
  const categoryCounts = useMemo(() => {
    const counts: Record<CampaignJournalEntry['category'], number> = {
      note: 0,
      recap: 0,
      npc: 0,
      location: 0,
      quest: 0,
    };
    for (const entry of entries) {
      counts[entry.category] += 1;
    }
    return counts;
  }, [entries]);

  const categoryLabels = useMemo<Record<CampaignJournalEntry['category'], string>>(
    () => ({
      note: t(JOURNAL_CATEGORY_KEYS.note),
      recap: t(JOURNAL_CATEGORY_KEYS.recap),
      npc: t(JOURNAL_CATEGORY_KEYS.npc),
      location: t(JOURNAL_CATEGORY_KEYS.location),
      quest: t(JOURNAL_CATEGORY_KEYS.quest),
    }),
    [t],
  );

  const getCategoryLabel = (category: CampaignJournalEntry['category']): string =>
    categoryLabels[category] ?? category;

  const normalizedSearch = deferredSearchQuery.trim().toLowerCase();
  const hasActiveFilter = categoryFilter !== 'all' || normalizedSearch.length > 0;
  const filteredEntries = useMemo(() => {
    const lowerCategoryLabels: Record<CampaignJournalEntry['category'], string> = {
      note: categoryLabels.note.toLowerCase(),
      recap: categoryLabels.recap.toLowerCase(),
      npc: categoryLabels.npc.toLowerCase(),
      location: categoryLabels.location.toLowerCase(),
      quest: categoryLabels.quest.toLowerCase(),
    };
    return entries.filter((entry) => {
      if (categoryFilter !== 'all' && entry.category !== categoryFilter) {
        return false;
      }
      if (!normalizedSearch) {
        return true;
      }
      const categoryLabel =
        lowerCategoryLabels[entry.category] ?? entry.category.toLowerCase();
      return (
        entry.title.toLowerCase().includes(normalizedSearch) ||
        entry.body.toLowerCase().includes(normalizedSearch) ||
        categoryLabel.includes(normalizedSearch)
      );
    });
  }, [entries, categoryFilter, normalizedSearch, categoryLabels]);

  const visibleEntries = useMemo(
    () => filteredEntries.slice(0, visibleCount),
    [filteredEntries, visibleCount],
  );
  const remainingEntries = Math.max(
    0,
    filteredEntries.length - visibleEntries.length,
  );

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

  const handleCategoryFilterChange = (next: JournalCategoryFilter) => {
    setCategoryFilter(next);
    setVisibleCount(PAGE_SIZE);
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setVisibleCount(PAGE_SIZE);
  };

  const handleResetFilters = () => {
    setCategoryFilter('all');
    setSearchQuery('');
    setVisibleCount(PAGE_SIZE);
  };
  return (
    <>
      {/* Blocco 3.0-J (D): Diario & Bacheca di Sessione Condivisa */}
      <section
        aria-label={t('master.scene.journal.sectionAria')}
        className="space-y-4 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
              <BookOpen className="h-4 w-4 text-[var(--pr-accent-emerald)]" aria-hidden="true" />
              <span>{t('master.scene.journal.title')}</span>
            </h2>
            <p className="text-xs text-[var(--pr-text-muted)]">
              {t('master.scene.journal.subtitle')}
            </p>
          </div>
          <span className="rounded-full border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-emerald-text)]">
            {isLive
              ? t('master.scene.journal.badgeLive')
              : t('master.scene.journal.badgeLocal')}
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
                {t('master.scene.journal.pinnedLabel')}
              </label>
              {pinnedDraft !== null &&
                pinnedDraft !== activeCampaignJournal.pinnedSummary && (
                  <span className="text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                    {t('master.scene.journal.unsaved')}
                  </span>
                )}
            </div>
            <textarea
              id="master-journal-pinned"
              rows={3}
              value={effectivePinnedSummary}
              onChange={(e) => setPinnedDraft(e.target.value)}
              placeholder={t('master.scene.journal.pinnedPlaceholder')}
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
                <span>{t('master.scene.journal.saveBoardBtn')}</span>
              </button>
            </div>
          </div>

          {/* 2. Obiettivi Attivi */}
          <div className="space-y-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3.5 text-xs">
            <div className="font-bold text-[var(--pr-text)]">
              {t('master.scene.journal.objectivesHeading', {
                count: formatLocalizedNumber(
                  activeCampaignJournal.objectives.length,
                  undefined,
                  lang,
                ),
              })}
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
                placeholder={t('master.scene.journal.newObjectivePlaceholder')}
                aria-label={t('master.scene.journal.newObjectiveAria')}
                className="min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
              />
              <button
                type="button"
                disabled={isActionBusy('journal-obj-add')}
                onClick={() => void handleAddObjective()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--pr-chip-sky-bg)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('master.scene.journal.addObjectiveBtn')}</span>
              </button>
            </div>
            {activeCampaignJournal.objectives.length === 0 ? (
              <p className="text-[11px] text-[var(--pr-text-subtle)]">
                {t('master.scene.journal.noObjectives')}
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
                      aria-label={t('master.scene.journal.removeObjectiveAria', {
                        text: obj.text,
                      })}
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
              {t('master.scene.journal.entriesHeading', {
                count: formatLocalizedNumber(entries.length, undefined, lang),
              })}
            </div>
            {hasActiveFilter && entries.length > 0 && (
              <span className="font-mono-num text-[11px] font-semibold text-[var(--pr-text-muted)]">
                {t('master.scene.journal.filteredCount', {
                  shown: formatLocalizedNumber(
                    filteredEntries.length,
                    undefined,
                    lang,
                  ),
                  total: formatLocalizedNumber(entries.length, undefined, lang),
                })}
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
            <input
              type="text"
              value={newEntryTitle}
              onChange={(e) => setNewEntryTitle(e.target.value)}
              placeholder={t('master.scene.journal.newTitlePlaceholder')}
              aria-label={t('master.scene.journal.newTitleAria')}
              className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
            />
            <select
              aria-label={t('master.scene.journal.newCategoryAria')}
              value={newEntryCategory}
              onChange={(e) =>
                setNewEntryCategory(
                  e.target.value as CampaignJournalEntry['category'],
                )
              }
              className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
            >
              {JOURNAL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {getCategoryLabel(cat)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <textarea
              rows={2}
              value={newEntryBody}
              onChange={(e) => setNewEntryBody(e.target.value)}
              placeholder={t('master.scene.journal.bodyPlaceholder')}
              aria-label={t('master.scene.journal.newBodyAria')}
              className="min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-2 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
            />
            <button
              type="button"
              disabled={isActionBusy('journal-entry-add')}
              onClick={() => void handleAddJournalEntry()}
              className="inline-flex shrink-0 items-center justify-center gap-1 self-end rounded-lg bg-[var(--pr-accent-gold)] px-3 py-2 text-xs font-extrabold text-[var(--pr-on-gold)] hover:opacity-90 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('master.scene.journal.addEntryBtn')}</span>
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
                    onClick={() => handleCategoryFilterChange('all')}
                    className={`min-h-6 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      categoryFilter === 'all'
                        ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                        : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-alt)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {t('master.scene.journal.filterAll', {
                      count: formatLocalizedNumber(entries.length, undefined, lang),
                    })}
                  </button>
                  {JOURNAL_CATEGORIES.map((cat) => {
                    const isActive = categoryFilter === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => handleCategoryFilterChange(cat)}
                        className={`min-h-6 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          isActive
                            ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                            : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-alt)] hover:text-[var(--pr-text)]'
                        }`}
                      >
                        {getCategoryLabel(cat)} ({formatLocalizedNumber(categoryCounts[cat], undefined, lang)})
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
                    onChange={(e) => handleSearchChange(e.target.value)}
                    placeholder={t('master.scene.journal.searchPlaceholder')}
                    aria-label={t('master.scene.journal.searchAria')}
                    className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] py-1.5 pl-8 pr-7 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => handleSearchChange('')}
                      aria-label={t('master.scene.journal.clearSearchAria')}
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
                    {t('master.scene.journal.noMatches')}
                  </p>
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="pr-btn-secondary inline-flex min-h-6 items-center gap-1 px-3 py-1.5 text-xs"
                  >
                    {t('master.scene.journal.showAllBtn')}
                  </button>
                </div>
              ) : (
                <>
                  <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {visibleEntries.map((entry) => {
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
                              placeholder={t('master.scene.journal.editTitlePlaceholder')}
                              aria-label={t('master.scene.journal.editTitleAria')}
                              className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                            />
                            <select
                              aria-label={t('master.scene.journal.editCategoryAria')}
                              value={editCategory}
                              onChange={(e) =>
                                setEditCategory(
                                  e.target.value as CampaignJournalEntry['category'],
                                )
                              }
                              className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
                            >
                              {JOURNAL_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {getCategoryLabel(cat)}
                                </option>
                              ))}
                            </select>
                          </div>
                          <textarea
                            rows={2}
                            value={editBody}
                            onChange={(e) => setEditBody(e.target.value)}
                            placeholder={t('master.scene.journal.bodyPlaceholder')}
                            aria-label={t('master.scene.journal.editBodyAria')}
                            className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-2 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={isEntryBusy}
                              onClick={handleCancelEdit}
                              className="pr-btn-secondary min-h-6 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                            >
                              {t('common.cancel')}
                            </button>
                            <button
                              type="button"
                              disabled={isEntryBusy}
                              onClick={() => void handleSaveEdit(entry.id)}
                              className="inline-flex min-h-6 items-center gap-1 rounded-lg bg-[var(--pr-accent-gold)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--pr-on-gold)] hover:opacity-90 disabled:opacity-50"
                            >
                              {t('common.save')}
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
                              {getCategoryLabel(entry.category)}
                            </span>
                            <span className="font-bold text-[var(--pr-text)]">
                              {entry.title}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-num text-[10px] text-[var(--pr-text-subtle)]">
                              {formatLocalizedDate(entry.updatedAt, undefined, lang)}
                            </span>
                            <button
                              type="button"
                              disabled={isEntryBusy}
                              aria-label={t('master.scene.journal.editEntryAria', {
                                title: entry.title,
                              })}
                              onClick={() => handleStartEdit(entry)}
                              className="pr-btn-compact rounded p-1 text-[var(--pr-text-muted)] hover:bg-[var(--pr-chip-gold-bg)] hover:text-[var(--pr-accent-gold-text)] disabled:opacity-50"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={isEntryBusy}
                              aria-label={t('master.scene.journal.deleteEntryAria', {
                                title: entry.title,
                              })}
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
                  {remainingEntries > 0 && (
                    <div className="flex justify-center pt-1">
                      <button
                        type="button"
                        onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                        className="pr-btn-secondary min-h-9 w-full px-4 py-2 text-xs font-semibold"
                      >
                        {t('master.scene.journal.loadMore', {
                          step: formatLocalizedNumber(
                            Math.min(PAGE_SIZE, remainingEntries),
                            undefined,
                            lang,
                          ),
                          remaining: formatLocalizedNumber(
                            remainingEntries,
                            undefined,
                            lang,
                          ),
                        })}
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </section>
    </>
  );
});
