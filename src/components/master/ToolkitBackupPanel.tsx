import { Download, HardDrive, Upload } from 'lucide-react';
import { FileUploadButton } from '../ui/FileUploadButton';
import { StatusMessage } from '../ui/StatusMessage';
import type { MasterTabCtx } from './useMasterTabController';

export type ToolkitBackupPanelProps = Pick<
  MasterTabCtx,
  | 'handleConfirmRestoreSnapshot'
  | 'handleExportRoomSnapshot'
  | 'handleSelectSnapshotFile'
  | 'isLive'
  | 'pendingSnapshot'
  | 'roomCode'
  | 'setPendingSnapshot'
  | 'snapshotExporting'
  | 'snapshotRestoring'
  | 'snapshotStatusMsg'
>;

export function ToolkitBackupPanel({
  handleConfirmRestoreSnapshot,
  handleExportRoomSnapshot,
  handleSelectSnapshotFile,
  isLive,
  pendingSnapshot,
  roomCode,
  setPendingSnapshot,
  snapshotExporting,
  snapshotRestoring,
  snapshotStatusMsg,
}: ToolkitBackupPanelProps) {
  return (
    <>
      {/* Blocco 3.0-J (E): Backup Campagna — Export / Import Snapshot JSON Stanza Live */}
      <section
        aria-label="Backup Campagna Snapshot Stanza Live"
        className="pr-card space-y-3 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
              <HardDrive
                className="h-4 w-4 text-[var(--pr-accent-sky)]"
                aria-hidden="true"
              />
              <span>Backup Campagna — Snapshot Stanza Live</span>
            </h2>
            <p className="text-xs text-[var(--pr-text-muted)]">
              Salva o ripristina l&apos;intero stato della Stanza Live (giocatori, squadre, selvatici, PNG, diario, prove estese e gara).
            </p>
          </div>
          {isLive && roomCode && (
            <span className="font-mono-num rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-sky-text)]">
              Stanza: {roomCode}
            </span>
          )}
        </div>

        {!isLive ? (
          <div className="pr-panel-inset p-3 text-xs text-[var(--pr-text-muted)]">
            ℹ️ Sei in modalità <strong className="text-[var(--pr-text)]">Locale</strong>: il backup completo della tua sessione locale è già disponibile nella barra di navigazione in alto con <strong className="text-[var(--pr-text)]">Esporta / Importa JSON</strong>. Connettiti a una Stanza Live come Master per esportare o ripristinare uno Snapshot di gruppo.
          </div>
        ) : (
          <div className="pr-panel-inset space-y-3 p-3.5 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={snapshotExporting || snapshotRestoring}
                onClick={() => void handleExportRoomSnapshot()}
                className="pr-btn-primary text-xs disabled:opacity-50"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>
                  {snapshotExporting
                    ? 'Esportazione in corso...'
                    : 'Esporta Snapshot Stanza Live (.json)'}
                </span>
              </button>

              <FileUploadButton
                accept=".json,application/json"
                disabled={snapshotExporting || snapshotRestoring}
                onChange={handleSelectSnapshotFile}
                className="pr-btn-secondary text-xs disabled:opacity-50"
              >
                <Upload
                  className="h-4 w-4 text-[var(--pr-accent-gold)]"
                  aria-hidden="true"
                />
                <span>Importa / Ripristina Snapshot (.json)</span>
              </FileUploadButton>
            </div>

            <StatusMessage
              as="div"
              variant={snapshotStatusMsg?.kind === 'error' ? 'error' : 'status'}
              className={
                snapshotStatusMsg
                  ? `rounded-lg border px-3 py-2 text-xs font-semibold ${
                      snapshotStatusMsg.kind === 'ok'
                        ? 'border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]'
                        : snapshotStatusMsg.kind === 'warn'
                          ? 'border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]'
                          : 'border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-chip-crimson-bg)] text-[var(--pr-accent-crimson-text)]'
                    }`
                  : undefined
              }
            >
              {snapshotStatusMsg?.text}
            </StatusMessage>

            {/* Anteprima & Conferma Esplicita Ripristino Snapshot */}
            {pendingSnapshot && (() => {
              const snap = pendingSnapshot.snapshot;
              const playersCount = Object.keys(snap.roomData.players ?? {}).length;
              const wildCount = snap.roomData.wildRoster?.length ?? 0;
              const npcCount = snap.roomData.npcRoster?.length ?? 0;
              const hasJournal = Boolean(
                snap.roomData.campaignJournal?.pinnedSummary ||
                  (snap.roomData.campaignJournal?.objectives?.length ?? 0) > 0 ||
                  (snap.roomData.campaignJournal?.entries?.length ?? 0) > 0,
              );
              const hasContest = Boolean(snap.roomData.activeContest);
              return (
                <div className="space-y-3 rounded-xl border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] p-3.5">
                  <div className="font-bold text-[var(--pr-accent-gold-text)]">
                    ⚠️ Anteprima Snapshot pronto per il ripristino
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 text-[11px] text-[var(--pr-text)] sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      Stanza origine:{' '}
                      <strong className="font-mono-num text-[var(--pr-accent-gold-text)]">
                        {snap.sourceRoomCode || 'N/D'}
                      </strong>
                    </div>
                    <div>
                      Data export:{' '}
                      <strong className="font-mono-num">
                        {new Date(snap.exportedAt).toLocaleString('it-IT')}
                      </strong>
                    </div>
                    <div>
                      Giocatori: <strong className="font-mono-num">{playersCount}</strong> •
                      Selvatici: <strong className="font-mono-num">{wildCount}</strong> •
                      PNG: <strong className="font-mono-num">{npcCount}</strong>
                    </div>
                    <div>
                      Diario Campagna:{' '}
                      <strong>{hasJournal ? 'Presente' : 'Vuoto'}</strong>
                    </div>
                    <div>
                      Gara Pokémon:{' '}
                      <strong>{hasContest ? 'Attiva nello snapshot' : 'Nessuna'}</strong>
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--pr-accent-gold-text)]">
                    Il ripristino sostituirà tutti i dati della stanza corrente mantenendo il codice stanza attuale (<strong>{roomCode}</strong>).
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={snapshotRestoring}
                      onClick={() => void handleConfirmRestoreSnapshot()}
                      className="rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--pr-on-emerald)] hover:opacity-90 disabled:opacity-50"
                    >
                      {snapshotRestoring
                        ? 'Ripristino in corso...'
                        : '✅ Conferma Ripristino Snapshot'}
                    </button>
                    <button
                      type="button"
                      disabled={snapshotRestoring}
                      onClick={() => setPendingSnapshot(null)}
                      className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                    >
                      Annulla
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </section>
    </>
  );
}
