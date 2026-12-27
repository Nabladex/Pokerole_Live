import { Globe } from 'lucide-react';
import { useI18n } from '../i18n';

interface LanguageSwitchProps {
  className?: string;
}

export function LanguageSwitch({ className = '' }: LanguageSwitchProps) {
  const { lang, toggleLanguage, t } = useI18n();
  const isIt = lang === 'it';

  return (
    <button
      type="button"
      onClick={toggleLanguage}
      aria-label={t('lang.switchLabel')}
      title={isIt ? t('lang.switchToEn') : t('lang.switchToIt')}
      className={`inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-bg-elevated)] px-2 py-1 text-xs font-semibold leading-none text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface)] ${className}`}
    >
      <Globe
        className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-teal)]"
        aria-hidden="true"
      />
      <span
        className={
          isIt
            ? 'rounded bg-[var(--pr-primary)] px-1 py-0.5 text-[11px] font-bold text-[var(--pr-on-primary)]'
            : 'hidden px-0.5 text-[11px] font-medium text-[var(--pr-text-muted)] sm:inline'
        }
      >
        IT
      </span>
      <span className="hidden text-[10px] text-[var(--pr-text-subtle)] sm:inline" aria-hidden="true">
        /
      </span>
      <span
        className={
          !isIt
            ? 'rounded bg-[var(--pr-primary)] px-1 py-0.5 text-[11px] font-bold text-[var(--pr-on-primary)]'
            : 'hidden px-0.5 text-[11px] font-medium text-[var(--pr-text-muted)] sm:inline'
        }
      >
        EN
      </span>
    </button>
  );
}
