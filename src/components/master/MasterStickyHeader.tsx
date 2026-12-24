import { RankIcon } from '../icons';
import { AlertCircle, BookOpen, CheckCircle2, Compass, Eye, EyeOff, Radio, Users, X } from 'lucide-react';
import type { MasterTabCtx } from './useMasterTabController';

export type MasterStickyHeaderProps = Pick<
  MasterTabCtx,
  | 'collapseAllAccordions'
  | 'expandAllAccordions'
  | 'getLiveError'
  | 'isActionBusy'
  | 'isLive'
  | 'masterToast'
  | 'openHelpDialog'
  | 'roomCode'
  | 'roomDoc'
  | 'roomParticipants'
  | 'runBusyAction'
  | 'setMasterToast'
  | 'setRoomDialogOpen'
  | 'setRoomHideEnemyDetails'
  | 'showMasterToast'
>;

export function MasterStickyHeader({
  collapseAllAccordions,
  expandAllAccordions,
  getLiveError,
  isActionBusy,
  isLive,
  masterToast,
  openHelpDialog,
  roomCode,
  roomDoc,
  roomParticipants,
  runBusyAction,
  setMasterToast,
  setRoomDialogOpen,
  setRoomHideEnemyDetails,
  showMasterToast,
}: MasterStickyHeaderProps) {
  return (
    <>
      {/* A. Barra Fissa in Cima al Pannello Master */}
      <div className="pr-card-editorial sticky top-0 z-20 backdrop-blur-md">
        <div className="space-y-2.5 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-surface-alt)] text-[var(--pr-accent-gold)] shadow-sm"
                aria-hidden="true"
              >
                <RankIcon rank="champion" size={24} />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display truncate text-xl font-bold tracking-tight text-[var(--pr-text)] sm:text-2xl">
                    Pannello Master
                  </h1>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-surface-alt)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--pr-accent-crimson)]">
                    Corebook 3.0
                  </span>
                </div>
                <p className="text-xs text-[var(--pr-text-muted)]">
                  5 tendine tematiche ordinate per dirigere campagna, incontri, PNG,
                  toolkit e giocatori.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openHelpDialog('cheatsheet')}
                className="pr-btn-secondary min-h-9 px-3 py-1.5 text-xs"
              >
                <BookOpen
                  className="h-3.5 w-3.5 text-[var(--pr-accent-sky)]"
                  aria-hidden="true"
                />
                <span>Cheat-Sheet Corebook</span>
              </button>
              <button
                type="button"
                onClick={() => openHelpDialog('guide')}
                className="pr-btn-secondary min-h-9 px-3 py-1.5 text-xs"
              >
                <Compass
                  className="h-3.5 w-3.5 text-[var(--pr-accent-gold)]"
                  aria-hidden="true"
                />
                <span>Guida Master</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--pr-border)] pt-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {isLive && roomCode ? (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-surface-alt)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-text)]">
                  <Radio
                    className="h-3.5 w-3.5 animate-pulse text-[var(--pr-accent-emerald)]"
                    aria-hidden="true"
                  />
                  <span>Live:</span>
                  <span className="font-mono-num font-bold text-[var(--pr-accent-gold)]">
                    {roomCode}
                  </span>
                  <span className="text-[var(--pr-text-subtle)]">•</span>
                  <Users
                    className="h-3 w-3 text-[var(--pr-text-muted)]"
                    aria-hidden="true"
                  />
                  <span className="font-mono-num font-bold text-[var(--pr-text)]">
                    {roomParticipants.length}
                  </span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setRoomDialogOpen(true)}
                  className="pr-btn-primary min-h-8 px-3 py-1 text-xs"
                >
                  <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Crea Stanza Live</span>
                </button>
              )}

              {isLive && roomDoc && (
                <button
                  type="button"
                  disabled={isActionBusy('toggle-hide-enemy')}
                  aria-pressed={roomDoc.hideEnemyDetails}
                  onClick={() => {
                    void runBusyAction('toggle-hide-enemy', async () => {
                      const ok = await setRoomHideEnemyDetails(
                        !roomDoc.hideEnemyDetails,
                      );
                      if (!ok) {
                        showMasterToast(
                          getLiveError(
                            'Impossibile aggiornare la visibilità dei nemici.',
                          ),
                          'error',
                        );
                      }
                    });
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
                    roomDoc.hideEnemyDetails
                      ? 'border-[var(--pr-accent-violet)]/60 bg-purple-500/15 text-[var(--pr-accent-violet)]'
                      : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                  }`}
                >
                  {roomDoc.hideEnemyDetails ? (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {roomDoc.hideEnemyDetails
                      ? 'PS/PV Nemici Nascosti'
                      : 'Nascondi PS/PV Nemici'}
                  </span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={expandAllAccordions}
                className="pr-btn-secondary px-2.5 py-1 text-xs"
              >
                Espandi tutto
              </button>
              <button
                type="button"
                onClick={collapseAllAccordions}
                className="pr-btn-ghost px-2.5 py-1 text-xs"
              >
                Comprimi tutto
              </button>
            </div>
          </div>
        </div>
      </div>

      {masterToast && (
        <div
          role={masterToast.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-2 rounded-xl border bg-[var(--pr-surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--pr-text)] shadow-sm ${
            masterToast.kind === 'error'
              ? 'border-[var(--pr-accent-crimson)]/60'
              : 'border-[var(--pr-accent-emerald)]/50'
          }`}
          style={{
            backgroundColor:
              masterToast.kind === 'error'
                ? 'color-mix(in oklab, var(--pr-accent-crimson) 14%, var(--pr-surface))'
                : 'color-mix(in oklab, var(--pr-accent-emerald) 14%, var(--pr-surface))',
          }}
        >
          <span className="flex items-center gap-2">
            {masterToast.kind === 'error' ? (
              <AlertCircle
                className="h-4 w-4 shrink-0 text-[var(--pr-accent-crimson)]"
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-[var(--pr-accent-emerald)]"
                aria-hidden="true"
              />
            )}
            <span>{masterToast.text}</span>
          </span>
          <button
            type="button"
            aria-label="Chiudi notifica Master"
            onClick={() => setMasterToast(null)}
            className="rounded p-1 text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
