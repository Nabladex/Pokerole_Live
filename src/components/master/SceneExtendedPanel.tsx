import { useState, type FormEvent } from 'react';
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

export function SceneExtendedPanel({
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
        aria-label="Prove Estese di Gruppo"
        className="pr-card space-y-3 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <D6SuccessIcon
              size={17}
              className="text-[var(--pr-accent-sky)]"
            />
            <h2 className="font-display text-base font-bold text-[var(--pr-text)]">
              Prove Estese di Gruppo {isLive ? 'Live' : '(Locale)'}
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
                  ? 'Riuscita'
                  : activeExtendedCheck.status === 'failed'
                    ? 'Fallita'
                    : 'In corso'}
              </span>
            )}
          </div>
          <button
            type="button"
            aria-expanded={extCheckPanelOpen}
            onClick={() => setExtCheckPanelOpen((v) => !v)}
            className="pr-btn-secondary px-2.5 py-1 text-xs"
          >
            {extCheckPanelOpen ? 'Nascondi' : 'Espandi'}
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
                  placeholder="Titolo prova (es. Attraversare la Bufera)"
                  aria-label="Titolo Prova Estesa"
                  className="sm:col-span-2 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                />
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--pr-text-muted)]">
                  <span className="shrink-0">Target successi:</span>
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
                  <span className="shrink-0">Limite round:</span>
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
                    placeholder="Opz."
                    className="font-mono-num w-16 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={extDescription}
                  onChange={(e) => setExtDescription(e.target.value)}
                  placeholder="Descrizione breve (opz.)"
                  aria-label="Descrizione Prova Estesa"
                  className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                />
                <input
                  type="text"
                  value={extSuggestedAttr}
                  onChange={(e) => setExtSuggestedAttr(e.target.value)}
                  placeholder="Attributo suggerito (opz. es. Intuito)"
                  aria-label="Attributo suggerito Prova Estesa"
                  className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                />
                <input
                  type="text"
                  value={extSuggestedSkill}
                  onChange={(e) => setExtSuggestedSkill(e.target.value)}
                  placeholder="Abilità suggerita (opz. es. Sopravvivenza)"
                  aria-label="Abilità suggerita Prova Estesa"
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
                  🏁 Avvia Prova Estesa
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
                            Attributo: {activeExtendedCheck.suggestedAttribute}
                          </span>
                        )}
                        {activeExtendedCheck.suggestedSkill && (
                          <span className="rounded bg-[var(--pr-chip-sky-bg)] px-1.5 py-0.5">
                            Abilità: {activeExtendedCheck.suggestedSkill}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="font-mono-num flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded bg-[var(--pr-surface)] px-2 py-1 font-bold text-[var(--pr-accent-gold)]">
                      Round {activeExtendedCheck.currentRound}
                      {activeExtendedCheck.maxRounds
                        ? ` / ${activeExtendedCheck.maxRounds}`
                        : ''}
                    </span>
                    <span className="rounded bg-[var(--pr-chip-sky-bg)] px-2 py-1 font-extrabold text-[var(--pr-accent-sky-text)]">
                      {activeExtendedCheck.currentSuccesses} /{' '}
                      {activeExtendedCheck.targetSuccesses} successi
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
                        Contributo rapido Master
                      </div>
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="flex shrink-0 items-center gap-1.5">
                          {QUICK_CONTRIBUTION_DELTAS.map((delta) => (
                            <button
                              key={delta}
                              type="button"
                              disabled={contribDisabled}
                              aria-label={`Aggiungi +${delta} success${delta === 1 ? 'o' : 'i'}`}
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
                              Attore / PNG
                            </span>
                            <input
                              type="text"
                              value={contribActor}
                              onChange={(e) => setContribActor(e.target.value)}
                              placeholder="Master"
                              disabled={contribDisabled}
                              className="rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)] disabled:opacity-50"
                            />
                          </label>
                          <label className="flex w-16 flex-col gap-0.5">
                            <span className="text-[10px] font-semibold text-[var(--pr-text-muted)]">
                              Successi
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
                              Dadi (opz.)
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
                              Nota (opz.)
                            </span>
                            <input
                              type="text"
                              value={contribNote}
                              onChange={(e) => setContribNote(e.target.value)}
                              placeholder="Dadi fisici o azione PNG"
                              disabled={contribDisabled}
                              className="rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)] disabled:opacity-50"
                            />
                          </label>
                          <button
                            type="submit"
                            disabled={contribDisabled}
                            className="min-h-7 whitespace-nowrap rounded-md bg-[var(--pr-accent-sky)] px-3 py-1.5 text-xs font-extrabold text-[var(--pr-on-sky)] hover:opacity-90 disabled:opacity-40"
                          >
                            Registra contributo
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
                    +1 Round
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
                    Segna Riuscita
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
                    Segna Fallita
                  </button>
                  <button
                    type="button"
                    disabled={isActionBusy('ext-clear')}
                    onClick={() => void handleClearExtendedCheck()}
                    className="ml-auto rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
                  >
                    Rimuovi Prova
                  </button>
                </div>

                {/* Elenco contributi ricevuti */}
                {(activeExtendedCheck.contributions ?? []).length > 0 ? (
                  <div className="space-y-1 border-t border-[var(--pr-border)] pt-2">
                    <div className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                      Contributi ricevuti ({(activeExtendedCheck.contributions ?? []).length}):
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
                            +{c.successes} succ. ({c.diceRolled > 0 ? `${c.diceRolled}d6` : 'Manuale'} • R{c.round})
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--pr-text-subtle)]">
                    Nessun contributo ancora inviato dai giocatori.
                  </p>
                )}
              </div>
            );
          })()
        )}
      </section>
    </>
  );
}
