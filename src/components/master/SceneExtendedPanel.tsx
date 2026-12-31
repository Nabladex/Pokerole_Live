import { memo, useState, type FormEvent } from 'react';
import { formatLocalizedNumber, useI18n } from '../../i18n';
import { D6SuccessIcon } from '../icons';
import type { MasterTabCtx } from './useMasterTabController';

const QUICK_CONTRIBUTION_DELTAS = [1, 2, 3] as const;

export type SceneExtendedPanelProps = Pick<
  MasterTabCtx,
  | 'activeExtendedCheck'
  | 'extCheckPanelOpen'
  | 'extDescription'
  | 'extMaxRounds'
  | 'extSuggestedAttr'
  | 'extSuggestedSkill'
  | 'extTargetSuccesses'
  | 'extTitle'
  | 'handleAddExtendedCheckContribution'
  | 'handleAdvanceExtendedCheckRound'
  | 'handleClearExtendedCheck'
  | 'handleCloseExtendedCheck'
  | 'handleStartExtendedCheck'
  | 'isActionBusy'
  | 'isLive'
  | 'setExtCheckPanelOpen'
  | 'setExtDescription'
  | 'setExtMaxRounds'
  | 'setExtSuggestedAttr'
  | 'setExtSuggestedSkill'
  | 'setExtTargetSuccesses'
  | 'setExtTitle'
>;

export const SceneExtendedPanel = memo(function SceneExtendedPanel({
  activeExtendedCheck,
  extCheckPanelOpen,
  extDescription,
  extMaxRounds,
  extSuggestedAttr,
  extSuggestedSkill,
  extTargetSuccesses,
  extTitle,
  handleAddExtendedCheckContribution,
  handleAdvanceExtendedCheckRound,
  handleClearExtendedCheck,
  handleCloseExtendedCheck,
  handleStartExtendedCheck,
  isActionBusy,
  isLive,
  setExtCheckPanelOpen,
  setExtDescription,
  setExtMaxRounds,
  setExtSuggestedAttr,
  setExtSuggestedSkill,
  setExtTargetSuccesses,
  setExtTitle,
}: SceneExtendedPanelProps) {
  const { lang, t } = useI18n();
  const [contribActor, setContribActor] = useState<string>('');
  const [contribSuccesses, setContribSuccesses] = useState<string>('1');
  const [contribDice, setContribDice] = useState<string>('');
  const [contribNote, setContribNote] = useState<string>('');

  const handleQuickContribution = async (delta: number) => {
    const ok = await handleAddExtendedCheckContribution({
      actorName: contribActor.trim() || 'Master',
      successes: delta,
      diceRolled: 0,
      ...(contribNote.trim() ? { note: contribNote.trim() } : {}),
    });
    if (ok && contribNote.trim()) {
      setContribNote('');
    }
  };

  const handleCustomContributionSubmit = async (
    event: FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    const parsedSuccesses = Number.parseInt(contribSuccesses.trim(), 10);
    const successes = Number.isFinite(parsedSuccesses)
      ? Math.max(1, Math.min(30, parsedSuccesses))
      : 1;
    const trimmedDice = contribDice.trim();
    const parsedDice = trimmedDice ? Number.parseInt(trimmedDice, 10) : 0;
    const diceRolled =
      Number.isFinite(parsedDice) && parsedDice > 0
        ? Math.min(30, parsedDice)
        : 0;
    const ok = await handleAddExtendedCheckContribution({
      actorName: contribActor.trim() || 'Master',
      successes,
      diceRolled,
      ...(contribNote.trim() ? { note: contribNote.trim() } : {}),
    });
    if (ok) {
      setContribDice('');
      setContribNote('');
    }
  };

  return (
    <>
      {/* Blocco 3.0-J (C): Controllo Prove Estese di Gruppo Live */}
      <section
        aria-label={t('master.scene.extended.sectionAria')}
        className="pr-card space-y-3 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <D6SuccessIcon
              size={17}
              className="text-[var(--pr-accent-sky)]"
            />
            <h2 className="font-display text-base font-bold text-[var(--pr-text)]">
              {isLive
                ? t('master.scene.extended.titleLive')
                : t('master.scene.extended.titleLocal')}
            </h2>
            {activeExtendedCheck && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  activeExtendedCheck.status === 'succeeded'
                    ? 'bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                    : activeExtendedCheck.status === 'failed'
                      ? 'bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)]'
                      : 'bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]'
                }`}
              >
                {activeExtendedCheck.status === 'succeeded'
                  ? t('master.scene.extended.statusSucceeded')
                  : activeExtendedCheck.status === 'failed'
                    ? t('master.scene.extended.statusFailed')
                    : t('master.scene.extended.statusActive')}
              </span>
            )}
          </div>
          <button
            type="button"
            aria-expanded={extCheckPanelOpen}
            onClick={() => setExtCheckPanelOpen((v) => !v)}
            className="pr-btn-secondary px-2.5 py-1 text-xs"
          >
            {extCheckPanelOpen
              ? t('master.scene.extended.hide')
              : t('master.scene.extended.expand')}
          </button>
        </div>

        {extCheckPanelOpen && (
          !activeExtendedCheck ? (
            <div className="space-y-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3.5 text-xs">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <input
                  type="text"
                  value={extTitle}
                  onChange={(e) => setExtTitle(e.target.value)}
                  placeholder={t('master.scene.extended.titlePlaceholder')}
                  aria-label={t('master.scene.extended.titleAria')}
                  className="sm:col-span-2 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                />
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--pr-text-muted)]">
                  <span className="shrink-0">
                    {t('master.scene.extended.targetSuccesses')}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={extTargetSuccesses}
                    onChange={(e) =>
                      setExtTargetSuccesses(
                        Math.max(1, Math.min(99, Math.trunc(Number(e.target.value) || 6))),
                      )
                    }
                    className="font-mono-num w-16 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1.5 text-xs text-[var(--pr-text)]"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--pr-text-muted)]">
                  <span className="shrink-0">
                    {t('master.scene.extended.roundLimit')}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={extMaxRounds}
                    onChange={(e) => setExtMaxRounds(e.target.value)}
                    onBlur={() => {
                      const trimmed = extMaxRounds.trim();
                      if (!trimmed) return;
                      const n = Number.parseInt(trimmed, 10);
                      if (!Number.isFinite(n) || n <= 0) {
                        setExtMaxRounds('');
                      } else {
                        setExtMaxRounds(String(Math.max(1, Math.min(50, n))));
                      }
                    }}
                    placeholder={t('master.scene.extended.optShort')}
                    className="font-mono-num w-16 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={extDescription}
                  onChange={(e) => setExtDescription(e.target.value)}
                  placeholder={t('master.scene.extended.descPlaceholder')}
                  aria-label={t('master.scene.extended.descAria')}
                  className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                />
                <input
                  type="text"
                  value={extSuggestedAttr}
                  onChange={(e) => setExtSuggestedAttr(e.target.value)}
                  placeholder={t('master.scene.extended.attrPlaceholder')}
                  aria-label={t('master.scene.extended.attrAria')}
                  className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                />
                <input
                  type="text"
                  value={extSuggestedSkill}
                  onChange={(e) => setExtSuggestedSkill(e.target.value)}
                  placeholder={t('master.scene.extended.skillPlaceholder')}
                  aria-label={t('master.scene.extended.skillAria')}
                  className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isActionBusy('ext-start')}
                  onClick={() => void handleStartExtendedCheck()}
                  className="rounded-lg bg-[var(--pr-accent-sky)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--pr-on-sky)] hover:opacity-90 disabled:opacity-50"
                >
                  {t('master.scene.extended.startBtn')}
                </button>
              </div>
            </div>
          ) : (() => {
            const pct = Math.min(
              100,
              Math.round(
                (activeExtendedCheck.currentSuccesses /
                  Math.max(1, activeExtendedCheck.targetSuccesses)) *
                  100,
              ),
            );
            return (
              <div className="space-y-3 rounded-xl border border-[var(--pr-accent-sky)]/35 bg-[var(--pr-surface-inset)] p-3.5 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-[var(--pr-text)]">
                      {activeExtendedCheck.title}
                    </div>
                    {activeExtendedCheck.description && (
                      <p className="text-xs text-[var(--pr-text-muted)]">
                        {activeExtendedCheck.description}
                      </p>
                    )}
                    {(activeExtendedCheck.suggestedAttribute ||
                      activeExtendedCheck.suggestedSkill) && (
                      <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] text-[var(--pr-accent-sky-text)]">
                        {activeExtendedCheck.suggestedAttribute && (
                          <span className="rounded bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5">
                            {t('master.scene.extended.attrChip', {
                              value: activeExtendedCheck.suggestedAttribute,
                            })}
                          </span>
                        )}
                        {activeExtendedCheck.suggestedSkill && (
                          <span className="rounded bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5">
                            {t('master.scene.extended.skillChip', {
                              value: activeExtendedCheck.suggestedSkill,
                            })}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="font-mono-num flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded bg-[var(--pr-surface)] px-2 py-1 font-bold text-[var(--pr-accent-gold)]">
                      {activeExtendedCheck.maxRounds
                        ? t('master.scene.extended.roundBadgeMax', {
                            current: formatLocalizedNumber(
                              activeExtendedCheck.currentRound,
                              undefined,
                              lang,
                            ),
                            max: formatLocalizedNumber(
                              activeExtendedCheck.maxRounds,
                              undefined,
                              lang,
                            ),
                          })
                        : t('master.scene.extended.roundBadge', {
                            current: formatLocalizedNumber(
                              activeExtendedCheck.currentRound,
                              undefined,
                              lang,
                            ),
                          })}
                    </span>
                    <span className="rounded bg-[var(--pr-chip-sky-bg)] px-2 py-1 font-extrabold text-[var(--pr-accent-sky-text)]">
                      {t('master.scene.extended.successesBadge', {
                        current: formatLocalizedNumber(
                          activeExtendedCheck.currentSuccesses,
                          undefined,
                          lang,
                        ),
                        target: formatLocalizedNumber(
                          activeExtendedCheck.targetSuccesses,
                          undefined,
                          lang,
                        ),
                      })}
                    </span>
                  </div>
                </div>

                {/* Barra progressi */}
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--pr-surface-alt)]">
                  <div
                    className={`h-full transition-all ${
                      activeExtendedCheck.status === 'failed'
                        ? 'bg-[var(--pr-accent-crimson)]'
                        : activeExtendedCheck.status === 'succeeded'
                          ? 'bg-[var(--pr-accent-emerald)]'
                          : 'bg-[var(--pr-accent-sky)]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {/* Contributo rapido Master (solo quando la prova è attiva) */}
                {activeExtendedCheck.status === 'active' && (() => {
                  const contribDisabled =
                    activeExtendedCheck.status !== 'active' ||
                    isActionBusy('ext-contrib');
                  return (
                    <form
                      onSubmit={(e) => void handleCustomContributionSubmit(e)}
                      className="space-y-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5"
                    >
                      <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--pr-text-muted)]">
                        {t('master.scene.extended.quickContribTitle')}
                      </div>
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="flex shrink-0 items-center gap-1.5">
                          {QUICK_CONTRIBUTION_DELTAS.map((delta) => (
                            <button
                              key={delta}
                              type="button"
                              disabled={contribDisabled}
                              aria-label={
                                delta === 1
                                  ? t('master.scene.extended.addOneSuccessAria')
                                  : t('master.scene.extended.addManySuccessesAria', {
                                      count: delta,
                                    })
                              }
                              onClick={() => void handleQuickContribution(delta)}
                              className="min-h-7 rounded-md bg-[var(--pr-accent-emerald)] px-2.5 py-1.5 text-xs font-extrabold text-[var(--pr-on-emerald)] hover:opacity-90 disabled:opacity-40"
                            >
                              +{delta}
                            </button>
                          ))}
                        </div>
                        <div className="flex flex-1 flex-wrap items-end gap-2">
                          <label className="flex min-w-[150px] flex-1 flex-col gap-0.5">
                            <span className="text-[10px] font-semibold text-[var(--pr-text-muted)]">
                              {t('master.scene.extended.actorLabel')}
                            </span>
                            <input
                              type="text"
                              value={contribActor}
                              onChange={(e) => setContribActor(e.target.value)}
                              placeholder={t('master.players.role.master')}
                              disabled={contribDisabled}
                              className="rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)] disabled:opacity-50"
                            />
                          </label>
                          <label className="flex w-16 flex-col gap-0.5">
                            <span className="text-[10px] font-semibold text-[var(--pr-text-muted)]">
                              {t('master.scene.extended.successesLabel')}
                            </span>
                            <input
                              type="number"
                              min={1}
                              max={30}
                              value={contribSuccesses}
                              onChange={(e) => setContribSuccesses(e.target.value)}
                              onBlur={() => {
                                const n = Number.parseInt(
                                  contribSuccesses.trim(),
                                  10,
                                );
                                setContribSuccesses(
                                  String(
                                    Number.isFinite(n)
                                      ? Math.max(1, Math.min(30, n))
                                      : 1,
                                  ),
                                );
                              }}
                              disabled={contribDisabled}
                              className="font-mono-num rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-1 text-xs text-[var(--pr-text)] disabled:opacity-50"
                            />
                          </label>
                          <label className="flex w-20 flex-col gap-0.5">
                            <span className="text-[10px] font-semibold text-[var(--pr-text-muted)]">
                              {t('master.scene.extended.diceLabel')}
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={30}
                              value={contribDice}
                              onChange={(e) => setContribDice(e.target.value)}
                              onBlur={() => {
                                const trimmed = contribDice.trim();
                                if (!trimmed) return;
                                const n = Number.parseInt(trimmed, 10);
                                if (!Number.isFinite(n) || n <= 0) {
                                  setContribDice('');
                                } else {
                                  setContribDice(
                                    String(Math.max(0, Math.min(30, n))),
                                  );
                                }
                              }}
                              placeholder="0"
                              disabled={contribDisabled}
                              className="font-mono-num rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-1 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)] disabled:opacity-50"
                            />
                          </label>
                          <label className="flex min-w-[160px] flex-1 flex-col gap-0.5">
                            <span className="text-[10px] font-semibold text-[var(--pr-text-muted)]">
                              {t('master.scene.extended.noteLabel')}
                            </span>
                            <input
                              type="text"
                              value={contribNote}
                              onChange={(e) => setContribNote(e.target.value)}
                              placeholder={t('master.scene.extended.notePlaceholder')}
                              disabled={contribDisabled}
                              className="rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)] disabled:opacity-50"
                            />
                          </label>
                          <button
                            type="submit"
                            disabled={contribDisabled}
                            className="min-h-7 whitespace-nowrap rounded-md bg-[var(--pr-accent-sky)] px-3 py-1.5 text-xs font-extrabold text-[var(--pr-on-sky)] hover:opacity-90 disabled:opacity-40"
                          >
                            {t('master.scene.extended.submitContribBtn')}
                          </button>
                        </div>
                      </div>
                    </form>
                  );
                })()}

                {/* Pulsanti Master */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={
                      activeExtendedCheck.status !== 'active' ||
                      isActionBusy('ext-round')
                    }
                    onClick={() => void handleAdvanceExtendedCheckRound()}
                    className="rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-chip-sky-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-sky-text)] hover:bg-[var(--pr-accent-sky)]/25 disabled:opacity-40"
                  >
                    {t('master.scene.extended.nextRoundBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={
                      activeExtendedCheck.status === 'succeeded' ||
                      isActionBusy('ext-close')
                    }
                    onClick={() => void handleCloseExtendedCheck('succeeded')}
                    className="rounded-lg border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-chip-emerald-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-emerald-text)] hover:bg-[var(--pr-accent-emerald)]/25 disabled:opacity-40"
                  >
                    {t('master.scene.extended.markSucceededBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={
                      activeExtendedCheck.status === 'failed' ||
                      isActionBusy('ext-close')
                    }
                    onClick={() => void handleCloseExtendedCheck('failed')}
                    className="rounded-lg border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-chip-crimson-bg)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-crimson-text)] hover:bg-[var(--pr-accent-crimson)]/25 disabled:opacity-40"
                  >
                    {t('master.scene.extended.markFailedBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={isActionBusy('ext-clear')}
                    onClick={() => void handleClearExtendedCheck()}
                    className="ml-auto rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
                  >
                    {t('master.scene.extended.removeBtn')}
                  </button>
                </div>

                {/* Elenco contributi ricevuti */}
                {(activeExtendedCheck.contributions ?? []).length > 0 ? (
                  <div className="space-y-1 border-t border-[var(--pr-border)] pt-2">
                    <div className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                      {t('master.scene.extended.contribListHeading', {
                        count: formatLocalizedNumber(
                          (activeExtendedCheck.contributions ?? []).length,
                          undefined,
                          lang,
                        ),
                      })}
                    </div>
                    <ul className="max-h-40 space-y-1 overflow-y-auto pr-1">
                      {(activeExtendedCheck.contributions ?? []).map((c) => (
                        <li
                          key={c.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1 text-[11px]"
                        >
                          <span className="text-[var(--pr-text)]">
                            <strong>{c.actorName}</strong>{' '}
                            <span className="text-[var(--pr-text-muted)]">({c.playerName})</span>
                            {c.note ? ` — ${c.note}` : ''}
                          </span>
                          <span className="font-mono-num font-bold text-[var(--pr-accent-emerald)]">
                            {t('master.scene.extended.contribSummary', {
                              successes: formatLocalizedNumber(
                                c.successes,
                                undefined,
                                lang,
                              ),
                              source:
                                c.diceRolled > 0
                                  ? `${c.diceRolled}d6`
                                  : t('master.scene.extended.manualSource'),
                              round: formatLocalizedNumber(
                                c.round,
                                undefined,
                                lang,
                              ),
                            })}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--pr-text-subtle)]">
                    {t('master.scene.extended.noContrib')}
                  </p>
                )}
              </div>
            );
          })()
        )}
      </section>
    </>
  );
});
