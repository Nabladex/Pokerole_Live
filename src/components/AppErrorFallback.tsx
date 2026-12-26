import {
  AlertCircle,
  Download,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../i18n';

export interface AppErrorFallbackProps {
  scope?: 'root' | 'main';
  errorMessage: string | null;
  isRepeatedCrash: boolean;
  backupStatus: 'idle' | 'ok' | 'error';
  onReload: () => void;
  onSafeRecover: () => void;
  onExportBackup: () => void;
  onResetDefaults?: () => void;
}

export function AppErrorFallback({
  scope,
  errorMessage,
  isRepeatedCrash,
  backupStatus,
  onReload,
  onSafeRecover,
  onExportBackup,
  onResetDefaults,
}: AppErrorFallbackProps) {
  const { t } = useI18n();
  const isRoot = scope === 'root';
  const displayErrorMessage =
    errorMessage === null
      ? null
      : errorMessage.trim().length > 0
        ? errorMessage
        : t('errorBoundary.unexpectedRuntime');

  return (
    <div
      className={
        isRoot
          ? 'pr-app-shell flex min-h-dvh items-center justify-center px-4 py-8'
          : ''
      }
    >
      <div
        role="alert"
        data-testid="app-error-boundary-fallback"
        className="pr-card mx-auto my-8 max-w-xl p-6 text-sm text-[var(--pr-text)]"
      >
        <div className="flex items-center gap-2 font-bold text-[var(--pr-accent-crimson-text)]">
          <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{t('errorBoundary.title')}</span>
        </div>
        <p className="mt-2 text-xs text-[var(--pr-text-muted)]">
          {t('errorBoundary.description')}
        </p>
        {isRepeatedCrash && (
          <p
            className="mt-2 rounded-lg border px-3 py-2 text-xs font-medium text-[var(--pr-text)]"
            style={{
              borderColor:
                'color-mix(in oklab, var(--pr-accent-gold) 52%, var(--pr-border))',
              backgroundColor:
                'color-mix(in oklab, var(--pr-accent-gold) 12%, var(--pr-surface))',
            }}
          >
            {t('errorBoundary.repeatedCrash')}
          </p>
        )}
        {displayErrorMessage && (
          <p className="font-mono-num mt-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-2 text-[11px] text-[var(--pr-text-muted)]">
            {displayErrorMessage}
          </p>
        )}
        {backupStatus === 'ok' && (
          <p className="mt-2 text-xs font-semibold text-[var(--pr-accent-emerald)]">
            {t('errorBoundary.backupSuccess')}
          </p>
        )}
        {backupStatus === 'error' && (
          <p className="mt-2 text-xs font-semibold text-[var(--pr-accent-crimson-text)]">
            {t('errorBoundary.backupError')}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onReload}
            className="pr-btn-primary text-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('errorBoundary.reload')}</span>
          </button>
          <button
            type="button"
            onClick={onSafeRecover}
            className="pr-btn-secondary text-xs"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('errorBoundary.safeRecover')}</span>
          </button>
          <button
            type="button"
            onClick={onExportBackup}
            className="pr-btn-secondary text-xs"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('errorBoundary.exportBackup')}</span>
          </button>
          {onResetDefaults && (
            <button
              type="button"
              onClick={onResetDefaults}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-crimson-text)] transition-colors hover:bg-[var(--pr-surface-hover)]"
              style={{
                borderColor:
                  'color-mix(in oklab, var(--pr-accent-crimson) 48%, var(--pr-border))',
                backgroundColor: isRepeatedCrash
                  ? 'color-mix(in oklab, var(--pr-accent-crimson) 16%, transparent)'
                  : 'color-mix(in oklab, var(--pr-accent-crimson) 8%, transparent)',
              }}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('errorBoundary.resetDefaults')}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
