import { Contrast } from 'lucide-react';
import { useTheme } from '../hooks/useTheme';

interface ThemeSwitchProps {
  className?: string;
}

export function ThemeSwitch({ className = '' }: ThemeSwitchProps) {
  const { isLight, toggleTheme } = useTheme();
  const isDark = !isLight;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label="Cambia tra Light Mode e Dark Mode"
      title={
        isDark
          ? 'Tema attivo: Dark Mode (clicca per Light Mode)'
          : 'Tema attivo: Light Mode (clicca per Dark Mode)'
      }
      onClick={toggleTheme}
      className={`inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--pr-pokedex-gold)] ${
        isDark
          ? 'border-[#5a5a58] bg-[#2c2c2a] text-[#f1f1f3] hover:bg-[#383836]'
          : 'border-[#d3d3ce] bg-[#f5f5f2] text-[#232323] hover:bg-white'
      } ${className}`}
    >
      <Contrast
        className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
          isDark ? 'rotate-180 text-[#e8b13e]' : 'text-[#b82525]'
        }`}
        aria-hidden="true"
      />
      <span className="hidden sm:inline">
        {isDark ? 'Dark Mode' : 'Light Mode'}
      </span>
      <span className="sm:hidden">{isDark ? 'Dark' : 'Light'}</span>
    </button>
  );
}
