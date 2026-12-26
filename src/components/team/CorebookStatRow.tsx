import { Minus, Plus } from 'lucide-react';
import { StatDots } from '../icons';
import type { CorebookStatRowProps } from './types';

export function CorebookStatRow({
  label,
  value,
  min,
  max,
  bonus = 0,
  helperText,
  icon,
  canIncrement,
  onIncrement,
  onDecrement,
  onSelect,
}: CorebookStatRowProps) {
  const canDec = value > min;
  const canInc = canIncrement && value < max;
  const baseDotValue = Math.max(0, value - bonus);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
        {icon && <span className="shrink-0">{icon}</span>}
        <span className="truncate text-sm font-medium text-[var(--pr-text)]">
          {label}
        </span>
        {helperText && (
          <span className="shrink-0 rounded-full border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold-text)]">
            {helperText}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        <StatDots
          value={baseDotValue}
          max={max}
          bonus={bonus}
          totalSlots={Math.max(5, max, value)}
          size="sm"
          interactive={Boolean(onSelect)}
          onSelect={onSelect}
          ariaLabel={`${label}: ${value} su ${max}`}
        />

        <span className="font-mono-num w-8 text-right text-xs font-semibold text-[var(--pr-text-muted)]">
          {value}/{max}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!canDec}
            onClick={onDecrement}
            aria-label={`Diminuisci ${label}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!canInc}
            onClick={onIncrement}
            aria-label={`Aumenta ${label}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
