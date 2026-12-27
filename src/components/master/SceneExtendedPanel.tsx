import { D6SuccessIcon } from '../icons';
import type { MasterTabCtx } from './useMasterTabController';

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
                    aria-label="Target successi Prova Estesa"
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
                    aria-label="Limite round Prova Estesa"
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
                            +{c.successes} succ. ({c.diceRolled}d6 • R{c.round})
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
