import { Minus, Plus } from 'lucide-react';
import { StatDots } from './icons';

interface DotTrackProps {
  label: string;
  value: number;
  min: number;
  max: number;
  canIncrement?: boolean;
  canDecrement?: boolean;
  onIncrement?: () => void;
  onDecrement?: () => void;
  readOnly?: boolean;
  helperText?: string;
}

export function DotTrack({
  label,
  value,
  min,
  max,
  canIncrement = true,
  canDecrement = true,
  onIncrement,
  onDecrement,
  readOnly = false,
  helperText,
}: DotTrackProps) {
  const baseValue = min > 0 ? Math.min(min, value) : value;
  const allocatedBonus = min > 0 ? Math.max(0, value - min) : 0;

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-3 py-2 shadow-2xs">
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="font-display truncate text-sm font-bold tracking-tight text-[var(--pr-text)]">
            {label}
          </span>
          {helperText && (
            <span className="text-[11px] font-medium text-[var(--pr-text-muted)]">
              {helperText}
            </span>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center">
          <StatDots
            value={baseValue}
            max={max}
            bonus={allocatedBonus}
            size="sm"
            ariaLabel={`${label}: ${value} su ${max} (base ${min})`}
          />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {!readOnly && (
          <button
            type="button"
            onClick={onDecrement}
            disabled={!canDecrement || value <= min}
            aria-label={`Diminuisci ${label}`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        <span className="font-mono-num min-w-[2.6rem] rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-center text-xs font-bold text-[var(--pr-text)]">
          {value}/{max}
        </span>
        {!readOnly && (
          <button
            type="button"
            onClick={onIncrement}
            disabled={!canIncrement || value >= max}
            aria-label={`Aumenta ${label}`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text)] transition-colors hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
