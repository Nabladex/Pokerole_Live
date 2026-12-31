import { memo } from 'react';
import { Download, HardDrive, Upload } from 'lucide-react';
import { formatLocalizedDate, useI18n, type AppLanguage } from '../../i18n';
import { FileUploadButton } from '../ui/FileUploadButton';
import { StatusMessage } from '../ui/StatusMessage';
import type { MasterTabCtx } from './useMasterTabController';

function formatSnapshotExportDate(
  exportedAt: Date | number | string,
  lang: AppLanguage,
  fallback: string,
): string {
  try {
    return formatLocalizedDate(
      exportedAt,
      { dateStyle: 'short', timeStyle: 'medium' },
      lang,
    );
  } catch {
    return fallback;
  }
}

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

export const ToolkitBackupPanel = memo(function ToolkitBackupPanel({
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
  const { lang, t } = useI18n();

  return (
    <>
      {/* Blocco 3.0-J (E): Backup Campagna — Export / Import Snapshot JSON Stanza Live */}
      <section
        aria-label={t('master.toolkit.backup.sectionAria')}
        className="pr-card space-y-3 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
              <HardDrive
                className="h-4 w-4 text-[var(--pr-accent-sky)]"
                aria-hidden="true"
              />
              <span>{t('master.toolkit.backup.title')}</span>
            </h2>
            <p className="text-xs text-[var(--pr-text-muted)]">
              {t('master.toolkit.backup.subtitle')}
            </p>
          </div>
          {isLive && roomCode && (
            <span className="font-mono-num rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-sky-text)]">
              {t('master.toolkit.backup.roomBadge', { code: roomCode })}
            </span>
          )}
        </div>

        {!isLive ? (
          <div className="pr-panel-inset p-3 text-xs text-[var(--pr-text-muted)]">
            {t('master.toolkit.backup.localNoticeStart')}
            <strong className="text-[var(--pr-text)]">
              {t('master.toolkit.backup.localNoticeMode')}
            </strong>
            {t('master.toolkit.backup.localNoticeMid')}
            <strong className="text-[var(--pr-text)]">
              {t('master.toolkit.backup.localNoticeAction')}
            </strong>
            {t('master.toolkit.backup.localNoticeEnd')}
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
                    ? t('master.toolkit.backup.exportingBtn')
                    : t('master.toolkit.backup.exportBtn')}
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
                <span>{t('master.toolkit.backup.importBtn')}</span>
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
              const naLabel = t('master.toolkit.backup.na');
              return (
                <div className="space-y-3 rounded-xl border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-chip-gold-bg)] p-3.5">
                  <div className="font-bold text-[var(--pr-accent-gold-text)]">
                    {t('master.toolkit.backup.previewTitle')}
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 text-[11px] text-[var(--pr-text)] sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      {t('master.toolkit.backup.sourceRoomLabel')}{' '}
                      <strong className="font-mono-num text-[var(--pr-accent-gold-text)]">
                        {snap.sourceRoomCode || naLabel}
                      </strong>
                    </div>
                    <div>
                      {t('master.toolkit.backup.exportDateLabel')}{' '}
                      <strong className="font-mono-num">
                        {formatSnapshotExportDate(snap.exportedAt, lang, naLabel)}
                      </strong>
                    </div>
                    <div>
                      {t('master.toolkit.backup.playersLabel')}{' '}
                      <strong className="font-mono-num">{playersCount}</strong> •{' '}
                      {t('master.toolkit.backup.wildLabel')}{' '}
                      <strong className="font-mono-num">{wildCount}</strong> •{' '}
                      {t('master.toolkit.backup.npcLabel')}{' '}
                      <strong className="font-mono-num">{npcCount}</strong>
                    </div>
                    <div>
                      {t('master.toolkit.backup.journalLabel')}{' '}
                      <strong>
                        {hasJournal
                          ? t('master.toolkit.backup.journalPresent')
                          : t('master.toolkit.backup.journalEmpty')}
                      </strong>
                    </div>
                    <div>
                      {t('master.toolkit.backup.contestLabel')}{' '}
                      <strong>
                        {hasContest
                          ? t('master.toolkit.backup.contestActive')
                          : t('master.toolkit.backup.contestNone')}
                      </strong>
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--pr-accent-gold-text)]">
                    {t('master.toolkit.backup.restoreWarningStart')}
                    <strong>{roomCode}</strong>
                    {t('master.toolkit.backup.restoreWarningEnd')}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={snapshotRestoring}
                      onClick={() => void handleConfirmRestoreSnapshot()}
                      className="rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--pr-on-emerald)] hover:opacity-90 disabled:opacity-50"
                    >
                      {snapshotRestoring
                        ? t('master.toolkit.backup.restoringBtn')
                        : t('master.toolkit.backup.confirmRestoreBtn')}
                    </button>
                    <button
                      type="button"
                      disabled={snapshotRestoring}
                      onClick={() => setPendingSnapshot(null)}
                      className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                    >
                      {t('master.toolkit.backup.cancelBtn')}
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
});
