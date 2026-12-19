import { Contrast } from 'lucide-react';
import { useTheme } from '../hooks/useTheme';

interface ThemeSwitchProps {
  className?: string;
}

export function ThemeSwitch({ className = '' }: ThemeSwitchProps) {
  const { isLight, toggleTheme } = useTheme();
  const isDark = !isLight;

  return (
    <div
      className={`inline-flex shrink-0 flex-col items-center gap-0.5 ${className}`}
    >
      <span
        aria-hidden="true"
        className="inline-flex items-center gap-1 text-[9px] font-bold leading-none uppercase tracking-wider text-[var(--pr-text-subtle)]"
      >
        <Contrast className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Tema</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        aria-label="Cambia tema Chiaro o Scuro"
        title={
          isDark
            ? 'Tema attivo: Scuro (clicca per Chiaro)'
            : 'Tema attivo: Chiaro (clicca per Scuro)'
        }
        onClick={toggleTheme}
        className="group inline-flex min-h-7 items-center gap-1.5 rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[10px] leading-none transition-colors hover:bg-[var(--pr-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pr-accent-sky)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--pr-bg-elevated)]"
      >
        <span
          className={`transition-colors ${
            isLight
              ? 'font-bold text-[var(--pr-text)]'
              : 'font-medium text-[var(--pr-text-subtle)]'
          }`}
        >
          Chiaro
        </span>
        <span
          aria-hidden="true"
          className="relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition-colors"
          style={{
            borderColor: isDark
              ? 'color-mix(in oklab, var(--pr-accent-sky) 55%, var(--pr-border-strong))'
              : 'color-mix(in oklab, var(--pr-accent-crimson) 45%, var(--pr-border-strong))',
            backgroundColor: isDark
              ? 'color-mix(in oklab, var(--pr-accent-sky) 28%, var(--pr-surface))'
              : 'color-mix(in oklab, var(--pr-accent-crimson) 18%, var(--pr-surface))',
          }}
        >
          <span
            className={`inline-block h-3 w-3 rounded-full shadow-xs transition-transform duration-150 ease-out ${
              isDark
                ? 'translate-x-3.5 bg-[var(--pr-accent-sky)]'
                : 'translate-x-0.5 bg-[var(--pr-accent-crimson)]'
            }`}
          />
        </span>
        <span
          className={`transition-colors ${
            isDark
              ? 'font-bold text-[var(--pr-text)]'
              : 'font-medium text-[var(--pr-text-subtle)]'
          }`}
        >
          Scuro
        </span>
      </button>
    </div>
  );
}
