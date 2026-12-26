import { useEffect, type KeyboardEvent, type Ref } from 'react';
import {
  areMoveDetailsLoaded,
  ensureMoveDetails,
} from '../../hooks/useGameData';
import type { MoveData, MoveTarget, PokemonType, TypeChart } from '../../types';
import {
  COREBOOK_TYPE_COLORS,
  MoveCategoryIcon,
  MoveEffectIcon,
  MoveTargetIcon,
  WillShieldIcon,
  normalizeMoveTargetId,
} from '../icons';
import { TypeBadge } from '../TypeBadge';

export interface MoveBadgeItem {
  key: string;
  label: string;
  title?: string;
  className: string;
}

export interface MoveEffectivenessBadge {
  label: string;
  tone: 'super' | 'not_very' | 'immune' | 'neutral';
}

export interface MoveFormulaPill {
  kind: 'formula' | 'dynamic';
  text: string;
}

const CATEGORY_LABELS_IT: Record<MoveData['category'], string> = {
  Physical: 'Fisico',
  Special: 'Speciale',
  Support: 'Supporto',
};

const TARGET_LABELS_IT: Record<MoveTarget, string> = {
  single: 'Singolo',
  allFoes: 'Tutti i nemici',
  self: 'Sé stesso',
  ally: 'Alleato',
  allies: 'Alleati',
  area: 'Area',
  battlefield: 'Campo',
};

function getMoveTypeColor(type: PokemonType, typeChart: TypeChart): string {
  return COREBOOK_TYPE_COLORS[type] ?? typeChart[type]?.color ?? '#7D8591';
}

function getMoveEffectIcons(move: MoveData) {
  const isRanged = move.category === 'Special' || Boolean(move.isRanged);
  const chanceDiceCount =
    move.chanceEffects?.reduce((max, ce) => Math.max(max, ce.dice ?? 0), 0) ?? 0;
  const hasChance = chanceDiceCount > 0;
  const hasStatUp = Boolean(move.statChanges?.some((sc) => sc.delta > 0));
  const hasStatDown = Boolean(move.statChanges?.some((sc) => sc.delta < 0));

  const icons: Array<{
    key: string;
    effect: 'ranged' | 'neverMiss' | 'chance' | 'statDown' | 'statUp';
    title: string;
  }> = [];

  if (move.neverMiss) {
    icons.push({ key: 'neverMiss', effect: 'neverMiss', title: 'Infallibile' });
  }
  if (isRanged) {
    icons.push({ key: 'ranged', effect: 'ranged', title: 'A Distanza' });
  }
  if (hasChance) {
    icons.push({
      key: 'chance',
      effect: 'chance',
      title: `Dadi Opportunità: ${chanceDiceCount}`,
    });
  }
  if (hasStatUp) {
    icons.push({ key: 'statUp', effect: 'statUp', title: 'Aumenta Statistica' });
  }
  if (hasStatDown) {
    icons.push({ key: 'statDown', effect: 'statDown', title: 'Riduce Statistica' });
  }

  return icons;
}

function getMechanicalTraitPills(move: MoveData): Array<{
  key: string;
  label: string;
  className: string;
}> {
  const pills: Array<{ key: string; label: string; className: string }> = [];
  const baseChip =
    'rounded border border-[var(--pr-border-strong)]/60 bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-text)]';

  if (move.neverMiss) {
    pills.push({
      key: 'neverMiss',
      label: 'Infallibile',
      className:
        'rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text)]',
    });
  } else if (move.lowAccuracy) {
    pills.push({
      key: 'lowAccuracy',
      label: `Prec −${move.lowAccuracy}`,
      className:
        'font-mono-num rounded border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/12 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)]',
    });
  }
  if (move.highCritical) {
    pills.push({
      key: 'highCritical',
      label: 'Critico Alto',
      className:
        'rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/12 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]',
    });
  }
  if (move.category === 'Special' || move.isRanged) {
    pills.push({ key: 'ranged', label: 'A Distanza', className: baseChip });
  }
  if (move.reaction && move.reaction > 0) {
    pills.push({
      key: 'priority',
      label: `Priorità +${move.reaction}`,
      className:
        'font-mono-num rounded border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/12 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky)]',
    });
  }
  if (move.lateReaction && move.lateReaction > 0) {
    pills.push({
      key: 'late',
      label: `Ritardata −${move.lateReaction}`,
      className:
        'font-mono-num rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)]',
    });
  }
  if (move.costsWillPoint) {
    pills.push({
      key: 'will',
      label: 'Costa 1 PV',
      className:
        'rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/14 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet)]',
    });
  }
  if (move.isShield) {
    pills.push({
      key: 'shield',
      label: move.shieldReduction
        ? `Scudo (−${move.shieldReduction})`
        : 'Scudo',
      className:
        'rounded border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-accent-teal)]/14 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-teal)]',
    });
  }
  if (move.healHp && move.healHp > 0) {
    pills.push({
      key: 'heal',
      label: `Cura +${move.healHp} PS`,
      className:
        'font-mono-num rounded border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/14 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald)]',
    });
  }
  const chanceDiceCount =
    move.chanceEffects?.reduce((max, ce) => Math.max(max, ce.dice ?? 0), 0) ?? 0;
  if (chanceDiceCount > 0) {
    pills.push({
      key: 'chance',
      label: `Dadi Opp. (${chanceDiceCount}d6)`,
      className:
        'font-mono-num rounded border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-text)]',
    });
  }
  if (move.isSound) pills.push({ key: 'sound', label: 'Suono', className: baseChip });
  if (move.isPunch) pills.push({ key: 'punch', label: 'Pugno', className: baseChip });
  if (move.isBite) pills.push({ key: 'bite', label: 'Morso', className: baseChip });
  if (move.isCutter) pills.push({ key: 'cutter', label: 'Taglio', className: baseChip });
  if (move.isBullet) pills.push({ key: 'bullet', label: 'Proiettile', className: baseChip });
  if (move.isPowder) pills.push({ key: 'powder', label: 'Polvere', className: baseChip });
  if (move.isWind) pills.push({ key: 'wind', label: 'Vento', className: baseChip });
  if (move.isLethal) {
    pills.push({
      key: 'lethal',
      label: 'Letale',
      className:
        'rounded border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/14 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)]',
    });
  }

  return pills;
}

export interface ArenaMoveCardProps {
  move: MoveData;
  effectiveType: PokemonType;
  typeChart: TypeChart;
  selected: boolean;
  onSelect: () => void;
  role?: 'radio' | 'button';
  displayName?: string;
  powerLabel?: string;
  multiHitCount?: number;
  isZCompatible?: boolean;
  isZDimmed?: boolean;
  badges?: MoveBadgeItem[];
  tabIndex?: number;
  onKeyDown?: (event: KeyboardEvent<HTMLButtonElement>) => void;
  buttonRef?: Ref<HTMLButtonElement>;
}

export function ArenaMoveCard({
  move,
  effectiveType,
  typeChart,
  selected,
  onSelect,
  role = 'button',
  displayName,
  powerLabel,
  multiHitCount,
  isZCompatible = false,
  isZDimmed = false,
  badges = [],
  tabIndex,
  onKeyDown,
  buttonRef,
}: ArenaMoveCardProps) {
  const color = getMoveTypeColor(effectiveType, typeChart);
  const title = displayName ?? move.nameIt;
  const resolvedPower =
    powerLabel ?? (move.category === 'Support' ? 'SUPP' : `POT ${move.power}`);
  const targetIconId = normalizeMoveTargetId(move.target);
  const effectIcons = getMoveEffectIcons(move).slice(0, 3);
  const ariaProps =
    role === 'radio'
      ? { role: 'radio' as const, 'aria-checked': selected }
      : { 'aria-pressed': selected };

  return (
    <button
      ref={buttonRef}
      type="button"
      {...ariaProps}
      tabIndex={tabIndex}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      style={{
        borderColor: isZCompatible
          ? 'var(--pr-pokedex-gold)'
          : selected
            ? 'var(--pr-pokedex-red)'
            : `color-mix(in oklab, ${color} 58%, var(--pr-border-strong))`,
        backgroundColor: selected
          ? `color-mix(in oklab, ${color} 16%, var(--pr-surface))`
          : `color-mix(in oklab, ${color} 7%, var(--pr-surface))`,
      }}
      className={`pr-target-min group flex w-full flex-col overflow-hidden rounded-xl border-2 text-left transition-all ${
        isZCompatible
          ? 'ring-2 ring-[var(--pr-pokedex-gold)]/55'
          : selected
            ? 'shadow-md ring-2 ring-[var(--pr-pokedex-red)]/30'
            : 'hover:shadow-sm'
      } ${isZDimmed ? 'opacity-50' : ''}`}
    >
      {/* Compact Charcoal Header Strip */}
      <div className="flex w-full items-center justify-between gap-2 bg-[#3C3C3B] px-2.5 py-1.5 text-white">
        <span className="font-display inline-flex min-w-0 items-center gap-1.5 truncate text-[13px] font-bold tracking-tight text-white">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/40"
            style={{ backgroundColor: color }}
            aria-hidden="true"
          />
          <span className="truncate">{title}</span>
        </span>
        <div className="flex shrink-0 items-center gap-1">
          {move.costsWillPoint && (
            <span
              title="Costa 1 Punto Volontà"
              className="inline-flex items-center gap-0.5 rounded bg-[#844294] px-1 py-0.5 font-mono-num text-[9px] font-extrabold text-white"
            >
              <WillShieldIcon size={9} className="shrink-0" />
              −1
            </span>
          )}
          {isZCompatible && (
            <span className="rounded bg-[#D99B26] px-1 py-0.5 text-[9px] font-black text-[#1C1C1B]">
              Z
            </span>
          )}
          <span className="font-mono-num text-[10px] font-extrabold tracking-wide text-[#F1F1F3]">
            {resolvedPower}
          </span>
          <MoveCategoryIcon
            category={move.category}
            size={15}
            className="shrink-0 rounded-[2px] border border-white/25"
            title={CATEGORY_LABELS_IT[move.category] ?? move.category}
          />
        </div>
      </div>

      {/* Body */}
      <div className="flex w-full flex-1 flex-col gap-1.5 px-2.5 py-2">
        {/* Row 1: Type + inline trait chips | Corebook Target & Effect icons */}
        <div className="flex w-full items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            <TypeBadge type={effectiveType} typeChart={typeChart} size="xs" />
            {move.neverMiss ? (
              <span className="rounded bg-[#D99B26]/20 px-1 py-0.5 text-[10px] font-bold text-[var(--pr-text)]">
                Infallibile
              </span>
            ) : move.lowAccuracy ? (
              <span className="font-mono-num rounded bg-[var(--pr-chip-crimson-bg)] px-1 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson-text)]">
                Prec −{move.lowAccuracy}
              </span>
            ) : null}
            {move.reaction && move.reaction > 0 && (
              <span className="font-mono-num rounded bg-[var(--pr-accent-sky)]/16 px-1 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky)]">
                Priorità +{move.reaction}
              </span>
            )}
            {multiHitCount && multiHitCount > 1 && (
              <span className="font-mono-num rounded bg-[var(--pr-surface-alt)] px-1 py-0.5 text-[10px] font-bold text-[var(--pr-text)]">
                ×{multiHitCount}
              </span>
            )}
            {move.highCritical && (
              <span className="rounded bg-[var(--pr-accent-gold)]/20 px-1 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]">
                Crit+
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <MoveTargetIcon
              target={targetIconId}
              size={18}
              title={`Bersaglio: ${TARGET_LABELS_IT[move.target] ?? move.target}`}
            />
            {effectIcons.map((ic) => (
              <MoveEffectIcon
                key={ic.key}
                effect={ic.effect}
                size={17}
                title={ic.title}
              />
            ))}
          </div>
        </div>

        {/* Row 2: 1-line scannable effect preview */}
        {move.effectIt && (
          <p className="line-clamp-1 text-[11px] leading-snug text-[var(--pr-text-muted)]">
            {move.effectIt}
          </p>
        )}

        {/* Row 3: Contextual badges (only when present) */}
        {badges.length > 0 && (
          <div className="flex w-full flex-wrap items-center gap-1 pt-0.5">
            {badges.map((b) => (
              <span key={b.key} title={b.title} className={b.className}>
                {b.label}
              </span>
            ))}
          </div>
        )}
      </div>
    </button>
  );
}

export interface SelectedMoveInspectorProps {
  move: MoveData;
  effectiveType: PokemonType;
  typeChart: TypeChart;
  displayName?: string;
  powerLabel?: string;
  effectivenessBadge?: MoveEffectivenessBadge | null;
  extraNotes?: MoveBadgeItem[];
  formulaPills?: MoveFormulaPill[];
  accuracyFormula?: string;
  damageFormula?: string;
}

export function SelectedMoveInspector({
  move,
  effectiveType,
  typeChart,
  displayName,
  powerLabel,
  effectivenessBadge = null,
  extraNotes = [],
  formulaPills = [],
  accuracyFormula,
  damageFormula,
}: SelectedMoveInspectorProps) {
  useEffect(() => {
    if (areMoveDetailsLoaded()) return;
    void ensureMoveDetails().catch(() => {});
  }, []);

  const color = getMoveTypeColor(effectiveType, typeChart);
  const title = displayName ?? move.nameIt;
  const resolvedPower =
    powerLabel ?? (move.category === 'Support' ? 'Supporto' : `POT ${move.power}`);
  const targetIconId = normalizeMoveTargetId(move.target);
  const targetLabel = TARGET_LABELS_IT[move.target] ?? move.target;
  const traitPills = getMechanicalTraitPills(move);
  const hasFormulaStrip = Boolean(
    accuracyFormula || damageFormula || formulaPills.length > 0,
  );

  const effToneClass =
    effectivenessBadge?.tone === 'super'
      ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/15 text-[var(--pr-accent-emerald)]'
      : effectivenessBadge?.tone === 'not_very'
        ? 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 text-[var(--pr-accent-gold)]'
        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]';

  return (
    <article
      aria-label={`Dettaglio mossa ${title}`}
      style={{ borderLeftColor: color, borderLeftWidth: '4px' }}
      className="overflow-hidden rounded-xl border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)]/55"
    >
      {/* Top Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pr-border)] bg-[var(--pr-surface)]/80 px-3 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <h3 className="font-display text-sm font-extrabold text-[var(--pr-text)]">
            {title}
          </h3>
          <TypeBadge type={effectiveType} typeChart={typeChart} size="xs" />
          <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text)]">
            <MoveCategoryIcon category={move.category} size={12} />
            <span>{CATEGORY_LABELS_IT[move.category] ?? move.category}</span>
          </span>
          <span className="font-mono-num rounded border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text)]">
            {resolvedPower}
          </span>
          <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-border)] bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)]">
            <MoveTargetIcon target={targetIconId} size={14} />
            <span>{targetLabel}</span>
          </span>
        </div>

        {effectivenessBadge && (
          <span
            className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${effToneClass}`}
          >
            {effectivenessBadge.label}
          </span>
        )}
      </div>

      {/* Effect Body */}
      <div className="space-y-2 px-3 py-2.5">
        {move.effectIt && (
          <p className="text-xs leading-relaxed text-[var(--pr-text)]">
            {move.effectIt}
          </p>
        )}
        {move.flavorIt && (
          <p className="text-[11px] italic text-[var(--pr-text-muted)]">
            {move.flavorIt}
          </p>
        )}

        {(traitPills.length > 0 || extraNotes.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {traitPills.map((p) => (
              <span key={p.key} className={p.className}>
                {p.label}
              </span>
            ))}
            {extraNotes.map((n) => (
              <span key={n.key} title={n.title} className={n.className}>
                {n.label}
              </span>
            ))}
          </div>
        )}

        {hasFormulaStrip && (
          <div className="space-y-1.5 border-t border-[var(--pr-border)] pt-2">
            {(accuracyFormula || damageFormula) && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {accuracyFormula && (
                  <div className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      Precisione
                    </div>
                    <div className="font-mono-num mt-0.5 text-[11px] font-medium text-[var(--pr-text)]">
                      {accuracyFormula}
                    </div>
                  </div>
                )}
                {damageFormula && (
                  <div className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      Danno stimato
                    </div>
                    <div className="font-mono-num mt-0.5 text-[11px] font-medium text-[var(--pr-text)]">
                      {damageFormula}
                    </div>
                  </div>
                )}
              </div>
            )}

            {formulaPills.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {formulaPills.map((pill) => (
                  <span
                    key={`${pill.kind}-${pill.text}`}
                    className="rounded-md border border-[var(--pr-accent-violet)]/40 bg-[var(--pr-accent-violet)]/10 px-2 py-0.5 text-[10px] font-medium text-[var(--pr-accent-violet)]"
                  >
                    {pill.kind === 'formula'
                      ? '📐 Formula Speciale: '
                      : '⚡ Bonus Dinamico: '}
                    {pill.text}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
